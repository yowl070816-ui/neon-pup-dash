"""Wonton's moves: each clip is a pose, given as targets for hips, chest, head, hands, feet and board, with what a real
skateboarder does (mocap.py) added on top. It is solved into bone rotations (elbows and knees by inverse kinematics,
nothing through anything) and saved at 30 frames a second.

Run after pup.py: blender -b --factory-startup -P art/moves.py -- [clip,clip,...] to also photograph those clips.
"""
import json
import math
import os
import struct
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
from mocap import length, medley, mix, real, rotation
from pup import AJAR, AT, BONE, BONES, PACK, PACK_HALF, palm_side, vec
from sculpt import profile, smoothstep

FPS = 30
TAU = math.tau
sin, cos = math.sin, math.cos


# ---- rotations (degrees in, 3x3 out). yaw turns left, pitch bows toward +y, roll leans toward +x ----

def yaw(a):
    c, s = cos(math.radians(a)), sin(math.radians(a))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


def pitch(a):
    c, s = cos(math.radians(-a)), sin(math.radians(-a))
    return np.array([[1.0, 0, 0], [0, c, -s], [0, s, c]])


def roll(a):
    c, s = cos(math.radians(a)), sin(math.radians(a))
    return np.array([[c, 0, s], [0, 1.0, 0], [-s, 0, c]])


def turn(y=0, p=0, r=0):
    return yaw(y) @ pitch(p) @ roll(r)


def norm(v):
    return v / max(np.linalg.norm(v), 1e-9)


def frame(along, toward):
    x = norm(along)
    z = norm(np.cross(x, toward))
    return np.stack([x, np.cross(z, x), z], axis=1)


def hinged(along, axle):
    """Like frame(), but told the axle the joint turns on: that one never changes sides, wherever the bone points."""
    x = norm(along)
    z = norm(axle - x * (axle @ x))
    return np.stack([x, np.cross(z, x), z], axis=1)


def about(axis, degrees):
    c, s = cos(math.radians(degrees)), sin(math.radians(degrees))
    x, y, z = axis
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * (k @ k)


def quat(m):
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2
        return np.array([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(m)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = math.sqrt(max(1 + m[i, i] - m[j, j] - m[k, k], 1e-12)) * 2
    q = np.zeros(4)
    q[i], q[j], q[k], q[3] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s, (m[k, j] - m[j, k]) / s
    return q


# ---- timing ----

def key(t, *points):
    """A smooth curve through (time, value) points; values may be numbers or tuples."""
    times = [p[0] for p in points]
    values = np.array([np.atleast_1d(p[1]) for p in points], float)
    out = np.array([profile(np.array([t]), times, values[:, i])[0] for i in range(values.shape[1])])
    return out if out.size > 1 else float(out[0])


def swing(t, period, lag=0.0):
    return sin(TAU * (t / period - lag))


# ---- one pose: numbers a person would give an actor ----

RIDE = dict(
    hips=(-0.01, -0.03, 0.425), hips_turn=(-58, 10, 0), spine=(13, 9, 3), chest=(47, 8, 3), neck=(3, -6, -2), head=(4, -8, -6),
    foot_l=(0.01, 0.31, -66), foot_r=(-0.01, -0.30, -84), lift_l=0.0, lift_r=0.0,
    knee_l=(0.55, 0.85, 0.1), knee_r=(0.95, -0.25, 0.1),
    # Arms as anyone would describe them: the upper arm raised so far from hanging, toward there; the forearm raised so far, toward there.
    # Degrees, seen from his own chest: 0 is straight out to that side, 90 ahead of him, below 0 behind him.
    arm_l=(54, -20, 56, 60), arm_r=(60, -38, 52, 50),  # ready, as in any sport: elbows out and a little back, forearms ahead and low, never level; the left one leads, the right one balances behind it
    hand_l=(0, 0, 0), elbow_l=(-0.3, -0.5, -1.0), palm_l=(0, 0, 0), hand_r=(0, 0, 0), elbow_r=(0.3, -0.5, -1.0),  # or simply where a hand is and the way its elbow points
    strap_l=0.0, strap_r=0.0, edge_r=0.0,  # how far a paw has gone to the strap on his chest, or to the edge of the board
    board=(0, 0, 0), board_turn=(0, 0, 0), root_turn=(0, 0, 0), root=(0, 0, 0),
    arms_real=0.9,  # how much of what the skater's arms do goes into his
    stretch_l=0.0, stretch_r=0.0,  # 1: this arm may go nearly straight, as in a throw
    show=0.0, wave=0.0,  # the palms turned to whoever is before him; his left palm turned to whoever is behind him
    open_l=-0.35, open_r=-0.35, jaw=4.0, eyes=1.0, happy=0.0, shock=0.0, ears=(0, 0), tail=(0, 0),
)


def pose(base=RIDE, **changes):
    out = dict(base)
    out.update(changes)
    for side in 'lr':
        if f'hand_{side}' in changes and f'arm_{side}' not in changes:
            out[f'arm_{side}'] = None
    return out


def add(value, *more):
    return tuple(np.add(value, more))


def blink(t, *at):
    return min([1.0] + [max(0.06, min(1.0, abs(t - x) / 0.07)) for x in at])


def ridden(base, now, tilt=1.0, much=1.0, **changes):
    """A pose with the skater's body in it. The board leans the way his weight goes."""
    now = {n: v * much for n, v in now.items()}
    lean = float(np.clip(now['hips_at'][0] * 150, -13, 13)) * tilt
    p = pose(base, real=now, **changes)
    return pose(p, board_turn=add(p['board_turn'], -0.5 * lean, 0, lean))


# How his arms move: one act, one gesture. They go out, stay there for as long as it matters, and sink back, as a pair and a little after his chest.
# No swing the other way first, none past the middle afterwards: an act lasts half a second and the next one is waiting, so every extra swing reads as flapping.
# For the same reason only a little of what the skater's own arms did goes into an act (CALM_ARMS), and not much more into a long ride (EASY_ARMS).
CALM_ARMS = 0.15
EASY_ARMS = 0.2


# take, from, to, seconds: his turns to one side and the other, as they came
CRUISE = [('134_15', 0.45, 2.10, 1.60), ('134_03', 0.35, 2.10, 1.45), ('134_08', 1.20, 2.12, 0.95), ('134_02', 1.62, 2.15, 0.85)]
HURRY = [('134_07', 1.30, 2.45, 1.00), ('134_09', 0.80, 1.64, 0.90)]
SURF = [('134_07', 1.35, 2.40, 1.05), ('134_08', 1.25, 2.10, 0.90), ('134_15', 0.40, 1.50, 1.05)]


def alive(base, t, period, much=1.0):
    """What nobody riding a board can help: his weight wanders from foot to foot, his chest breathes, and the arms come after."""
    shift, after, late_, breath = swing(t, period), swing(t, period, 0.14), swing(t, period, 0.22), swing(t, period / 2, 0.2)
    return dict(
        hips=add(base['hips'], 0, 0.030 * shift * much, 0.010 * breath * much), spine=add(base['spine'], 0, -2.5 * shift * much, 0), chest=add(base['chest'], 4 * after * much, -2.2 * breath, 0),
        arm_l=add(base['arm_l'], 6 * after * much, -10 * after * much, 11 * late_ * much, -12 * late_ * much), arm_r=add(base['arm_r'], -6 * after * much, 9 * after * much, -10 * late_ * much, 11 * late_ * much),
    )


def ride(t):
    """Rolling along, leaning into long turns."""
    look = key(t, (0, 0), (1.25, 0), (1.55, 1), (2.15, 1), (2.45, 0), (length(CRUISE), 0))
    return ridden(RIDE, medley(t, CRUISE), much=1.35, arms_real=EASY_ARMS, **alive(RIDE, t, length(CRUISE) / 2), neck=add(RIDE['neck'], 10 * look, 0, 0), head=add(RIDE['head'], 26 * look, 2 * look, -7 * look),
                  eyes=blink(t, 1.32, 2.4), jaw=7 + 3 * swing(t, 0.9), ears=(14 * key(t, (0, 0), (1.6, 0), (1.66, 1), (1.76, -0.4), (1.86, 0), (length(CRUISE), 0)), 3), tail=(16 * swing(t, length(CRUISE) / 4), 0))


FAST = pose(
    hips=(0.0, -0.08, 0.350), hips_turn=(-62, 16, 0), spine=(13, 15, 2), chest=(46, 12, 2), neck=(5, -12, -1), head=(7, -18, -2),
    foot_l=(0.01, 0.36, -62), foot_r=(-0.01, -0.36, -86), arm_l=(59, -28, 60, 64), arm_r=(66, -44, 54, 54),
    open_l=-0.5, open_r=-0.5, jaw=12.0,
)


def fast(t):
    return ridden(FAST, medley(t, HURRY, 0.3), much=1.25, arms_real=EASY_ARMS, **alive(FAST, t, length(HURRY, 0.3), 0.7), jaw=12 + 3 * swing(t, 0.65), ears=(3 * swing(t, 0.325), -12), tail=(12 * swing(t, 0.65), 0))


def swerve(t, side):
    """A carve, one part of him after another: eyes, shoulders, weight, arms. The board answers at once, for the player's sake; then it all comes back."""
    lean = key(t, (0, 0), (0.08, 24), (0.16, 27), (0.27, 5), (0.35, -9), (0.44, -2), (0.5, 0)) * side
    nose = key(t, (0, 0), (0.06, -20), (0.15, -14), (0.27, 9), (0.37, 4), (0.5, 0)) * side
    look = key(t, (0, 0), (0.05, 0.8), (0.12, 1), (0.22, 0.7), (0.36, 0), (0.5, 0)) * side
    twist = key(t, (0, 0), (0.07, 0.5), (0.16, 1), (0.34, -0.15), (0.5, 0)) * side
    weight = key(t, (0, 0), (0.05, 0.3), (0.13, 1), (0.21, 0.6), (0.35, -0.25), (0.5, 0)) * side
    low = key(t, (0, 0), (0.11, -0.085), (0.20, -0.05), (0.31, 0.03), (0.41, -0.02), (0.5, 0))
    arm = key(t, (0, 0), (0.20, 1), (0.29, 0.92), (0.5, 0))  # last of all, against the turn
    take, a, b = ('134_07', 1.50, 2.42) if side > 0 else ('134_08', 1.30, 2.10)
    outer, inner = np.array((14, 16, 20, -22)) * arm, np.array((-4, -10, 4, 20)) * arm  # the arm on the outside of the turn opens and reaches out, the other one folds: elbows that never change are a doll's
    left, right = (outer, inner) if side > 0 else (inner, outer)
    calm = 0.45 if side > 0 else 1.0  # turned far to the right, his bag would swing in front of his left paw
    return pose(
        arms_real=CALM_ARMS, real=real(take, a + (b - a) * t / 0.5, 0.8 * float(smoothstep(0.0, 0.14, np.array(t)))), hips=add(RIDE['hips'], 0.055 * weight, 0, low),
        hips_turn=add(RIDE['hips_turn'], nose * 0.5, 0, 10 * weight), spine=add(RIDE['spine'], -5 * twist * calm, 0, 4 * weight * calm), chest=add(RIDE['chest'], -12 * twist * calm, -60 * low, 5 * weight * calm),
        neck=add(RIDE['neck'], -9 * look, 0, 0), head=add(RIDE['head'], -20 * look, 0, -4 * weight),
        arm_l=tuple(np.array(RIDE['arm_l']) + left), arm_r=tuple(np.array(RIDE['arm_r']) + right), open_l=0.4 * arm - 0.35, open_r=0.4 * arm - 0.35, stretch_l=0.6 * arm * (side > 0), stretch_r=0.6 * arm * (side < 0),
        board_turn=(nose, 0, lean), jaw=5 + 11 * abs(look), ears=(-10 * twist, 0),
    )

def air(t):
    """0 on the ground, 1 at the top of the 0.6 second jump."""
    return max(0.0, 4 * (t / 0.6) * (1 - t / 0.6))


LAND = 0.60


def landing(t):
    """1 at the bottom of it: he goes down into his knees, comes up a little too far, and is back."""
    return key(t, (0, 0), (LAND - 0.03, 0), (LAND + 0.06, 1), (LAND + 0.15, 0.4), (LAND + 0.24, -0.22), (0.95, 0))


def leap(t):
    """He crouches, throws his arms up and is in the air with his knees drawn in; the landing goes down into them."""
    up = real('134_05', key(t, (0, 2.04), (0.10, 2.22), (0.56, 2.69), (1, 2.69)), 1.0)
    up['hips_at'] = up['hop_at']
    down = real('134_01', key(t, (0, 1.70), (0.54, 1.72), (0.70, 1.98), (0.76, 2.35), (0.95, 2.80), (1, 2.85)), 0.62)
    return mix(up, down, float(smoothstep(0.50, 0.64, np.array(t))))


def jump(t, much=1.0, **changes):
    """Legs push, body opens, knees come up to it; then the legs reach for the road and fold again when they have it."""
    push = key(t, (0, 0), (0.05, 1), (0.15, 0), (1, 0))
    high = key(t, (0, 0), (0.10, 0.1), (0.28, 1), (0.42, 0.9), (0.56, 0), (1, 0))
    tuck = key(t, (0, 0), (0.08, -0.45), (0.23, 1), (0.36, 0.9), (0.51, -0.35), (0.59, 0), (1, 0)) * much
    down, late_down = landing(t), landing(t - 0.035)
    wide = key(t, (0, 0), (0.21, 1), (0.42, 0.9), (0.76, 0), (1, 0))  # both arms rise with him and float down after him
    p = dict(
        arms_real=CALM_ARMS, real=leap(t), hips=add(RIDE['hips'], 0, -0.03 * tuck, -0.12 * tuck - 0.075 * down), hips_turn=add(RIDE['hips_turn'], 14 * high, 0, 0),
        spine=add(RIDE['spine'], -6 * high, -6 * push + 5 * tuck + 4 * down, 0), chest=add(RIDE['chest'], -10 * high, -10 * push + 5 * tuck + 4 * late_down, 0),
        head=add(RIDE['head'], -6 * high, 6 * push - 12 * tuck + key(t, (0, 0), (0.34, 0), (0.50, 7), (0.60, 0), (1, 0)) - 8 * late_down, 0),  # he looks where he will land
        arm_l=add(RIDE['arm_l'], 20 * wide, 4 * wide, 24 * wide, 0), arm_r=add(RIDE['arm_r'], 24 * wide, 6 * wide, 26 * wide, -6 * wide),
        board_turn=(0, -16 * push + 9 * high, 0), jaw=5 + 18 * high, ears=(0, -20 * push + 14 * down), open_l=0.9 * high - 0.6 * push, open_r=0.9 * high - 0.6 * push, high=high,
    )
    p.update(changes)
    return p


def grab(t):
    """The board comes up to him, his rear paw takes it by the edge, the other arm goes out."""
    p = jump(t)
    high = p.pop('high')
    hold = key(t, (0, 0), (0.06, 0), (0.24, 1), (0.40, 1), (0.60, 0), (1, 0))
    return pose(**p | dict(
        edge_r=hold, open_r=-0.7 * hold, board=(0.02 * hold, 0, 0.19 * hold), board_turn=add(p['board_turn'], -16 * high, 0, -24 * hold), hips=add(p['hips'], -0.03 * hold, -0.02 * hold, 0.01 * hold),
        spine=add(p['spine'], -10 * hold, 15 * hold, 13 * hold), chest=add(p['chest'], -8 * hold, 12 * hold, 10 * hold), head=add(p['head'], 8 * hold, -14 * hold, -10 * hold), arm_r=RIDE['arm_r'],
    ))

def spin(t):
    """A full turn. His paws fly to the straps of the bag, for a body with its arms in turns faster; both arms open again to catch the landing."""
    p = jump(t, root_turn=(360 * float(smoothstep(0.03, 0.56, np.array(t))), 0, 0))
    high = p.pop('high')
    tight, wide = key(t, (0, 0), (0.05, 0.1), (0.17, 1), (0.36, 1), (0.52, 0), (1, 0)), key(t, (0, 0), (0.36, 0), (0.56, 1), (0.66, 0.9), (0.95, 0))
    return pose(**p | dict(head=add(p['head'], 28 * high, 0, 0), strap_l=0.9 * tight, strap_r=0.9 * tight, arm_l=add(RIDE['arm_l'], 18 * wide, 4 * wide, 30 * wide, 6 * wide), arm_r=add(RIDE['arm_r'], 28 * wide, 6 * wide, 34 * wide, -6 * wide), open_l=0.7 * wide - 0.7 * tight, open_r=0.7 * wide - 0.7 * tight))


def shuffle(t):
    """The board spins once under his feet while he hangs above it."""
    clear = max(0.0, key(t, (0, 0), (0.07, 0.2), (0.17, 1), (0.40, 1), (0.50, 0), (1, 0)))  # a curve may swing past 0, his feet may not
    p = jump(t, 0.0, lift_l=0.20 * clear, lift_r=0.22 * clear, board=(0, 0, -0.09 * clear))
    p.pop('high')
    p.update(hips=add(p['hips'], 0, 0, 0.10 * clear), head=add(p['head'], 0, 10 * clear, 0),
             board_turn=(-360 * float(smoothstep(0.10, 0.45, np.array(t))), key(t, (0, 0), (0.07, -16), (0.2, 0), (0.3, 0), (1, 0)), 12 * sin(TAU * min(1, t / 0.5)) * clear))
    return pose(**p)


def slide(t):
    """He drops onto his haunches and drifts: the tail of the board swings out and back, one paw trails over the road, the other arm keeps the balance."""
    down = key(t, (0, 0), (0.09, 1.10), (0.17, 0.96), (0.30, 1.03), (0.50, 0.98), (0.66, -0.10), (0.8, 0))
    drift = key(t, (0, 0), (0.12, 0.2), (0.30, 1), (0.48, 0.45), (0.66, -0.25), (0.8, 0))
    reach, trail = key(t, (0, 0), (0.17, 1), (0.48, 1), (0.8, 0)), key(t, (0, 0), (0.08, 0), (0.28, 1), (0.46, 0.9), (0.8, 0))
    arm = lambda name, low: tuple(np.array(RIDE[name]) + (np.array(low) - RIDE[name]) * reach)
    to = lambda a, b: tuple(np.array(a) + (np.array(b) - np.array(a)) * down)
    return pose(
        arms_real=CALM_ARMS, real=real('134_01', key(t, (0, 1.55), (0.10, 1.98), (0.50, 2.24), (0.66, 2.62), (0.8, 2.85)), 0.95),
        hips=add(RIDE['hips'], -0.03 * down - 0.03 * drift, -0.05 * down, -0.09 * down), hips_turn=add(RIDE['hips_turn'], -10 * drift, 0, -5 * drift),
        spine=add(RIDE['spine'], 3 * drift, 5 * drift, -3 * drift), chest=add(RIDE['chest'], 9 * drift, 0, -4 * drift), head=add(RIDE['head'], 2 * drift, -10 * down - 5 * drift, 5 * drift),
        arm_l=tuple(np.array(arm('arm_l', (54, 4, 56, 40))) + np.array((0, -24, 4, -30)) * trail),
        foot_l=to(RIDE['foot_l'], (0.02, 0.38, -56)), foot_r=to(RIDE['foot_r'], (-0.02, -0.32, -92)),
        arm_r=tuple(np.array(arm('arm_r', (54, 14, 92, 54))) + np.array((4, 0, 4, -6)) * trail),
        board=(0, 0, -0.05 * down), board_turn=tuple(np.array(to((0, 0, 0), (-6, 0, -6))) + np.array((-13, 0, -5)) * drift), jaw=5 + 10 * down, eyes=1 - 0.35 * down, ears=(0, -30 * down), open_l=0.7 * down, open_r=0.6 * down,
    )


def crash(t):
    """Thrown forward off his feet, both arms round once for balance, then a shaken head."""
    hit = key(t, (0, 0.3), (0.05, 1), (0.16, 0.7), (0.34, 0), (1, 0))
    fly = key(t, (0, 0), (0.12, 1), (0.24, 0.5), (0.36, 0), (1, 0))
    sag = key(t, (0, 0), (0.30, 0), (0.42, 1), (0.60, 0.4), (0.78, -0.1), (0.9, 0))
    mill = TAU * float(smoothstep(0.0, 0.62, np.array(t)))
    loose = key(t, (0, 0), (0.10, 1), (0.36, 1), (0.68, 0), (1, 0))
    shake = key(t, (0, 0), (0.36, 0), (0.44, 1), (0.7, 0.7), (0.88, 0)) * 26 * swing(t, 0.15)
    hand_l = np.array(RIDE['hand_l']) * (1 - loose) + np.array((-0.50, 0.12 + 0.17 * sin(mill), 0.86 + 0.20 * cos(mill))) * loose
    hand_r = np.array(RIDE['hand_r']) * (1 - loose) + np.array((0.52, -0.02 + 0.17 * sin(mill + 1.2), 0.80 + 0.18 * cos(mill + 1.2))) * loose
    return pose(
        root_turn=(18 * fly, 0, 0),
        hips=add(RIDE['hips'], 0, 0.10 * hit, 0.16 * fly - 0.12 * sag), hips_turn=add(RIDE['hips_turn'], 10 * hit, 30 * hit + 8 * sag, 12 * swing(t, 0.36) * loose),
        spine=add(RIDE['spine'], 0, 26 * hit + 6 * sag, 0), chest=add(RIDE['chest'], 0, 22 * hit + 8 * sag, -10 * swing(t, 0.36, 0.2) * loose),
        head=add(RIDE['head'], shake, -34 * hit + 12 * sag, -abs(9 * swing(t, 0.36, 0.3)) * loose),
        lift_l=0.28 * max(0.0, fly), lift_r=0.32 * max(0.0, fly), hand_l=tuple(hand_l), hand_r=tuple(hand_r), palm_l=(0, 0, -40 * loose),
        board_turn=(14 * swing(t, 0.30) * loose, -22 * fly, 20 * swing(t, 0.26) * loose),
        jaw=5 + 26 * loose, eyes=1 - 0.93 * max(hit, 0.9 * (shake != 0) * (t < 0.72)), ears=(shake * 0.6, 26 * sag - 20 * fly), open_l=loose, open_r=loose,
    )


def deliver(t):
    """They are fed: one paw flies up and he grins back over his shoulder."""
    throw = key(t, (0, 0), (0.05, -0.3), (0.14, 1.05), (0.24, 0.9), (0.44, 0), (1, 0))
    back = key(t, (0, 0), (0.16, 0), (0.34, 1.04), (0.60, 1), (0.82, 0), (1, 0))
    now = real('134_05', key(t, (0, 1.95), (0.22, 2.18), (0.42, 2.52), (0.62, 2.62), (0.85, 2.30)), 0.85)
    now['hips_at'] = now['hop_at']
    return pose(
        arms_real=CALM_ARMS, real=now, chest=add(RIDE['chest'], 10 * throw - 12 * back, 8 * throw, 0), neck=add(RIDE['neck'], -26 * back, 0, 0), head=add(RIDE['head'], -56 * back, 0, 5 * back),
        arm_r=tuple(np.array(RIDE['arm_r']) + np.array((10, 0, 14, 0)) * back), arm_l=tuple(np.array(RIDE['arm_l']) + np.array((34, 1, 98, 16)) * back),
        board_turn=(6 * throw, 0, 6 * back), jaw=5 + 26 * back, happy=1.0 if 0.28 < t < 0.72 else 0.0, ears=(0, -10 * throw), tail=(18 * swing(t, 0.18) * back, 0), open_l=0.9 * back,
    )


def throw(t, side):
    """A snack flies out to the side: the arm winds across his chest, whips out and up after it and hangs there a moment, his eyes after it. Only his upper half is used."""
    wind = key(t, (0, 0), (0.045, 0.55), (0.12, 0), (0.2, 0), (0.5, 0))
    out = key(t, (0, 0), (0.04, 0.15), (0.11, 1), (0.31, 0.97), (0.5, 0))
    S, O = ('r', 'l') if side > 0 else ('l', 'r')
    mix_ = lambda name, *ways: tuple(np.array(RIDE[name]) + sum((np.array(way) - RIDE[name]) * share for way, share in ways))
    return pose(**{
        f'arm_{S}': mix_(f'arm_{S}', ((50, 62, 80, 88), wind), ((96, 10, 118, 2), out)), f'arm_{O}': mix_(f'arm_{O}', ((62, -8, 80, 8), out)),
        f'stretch_{S}': out, f'open_{S}': 1.0 * max(0, out) - 0.7 * max(0, wind), 'spine': add(RIDE['spine'], -7 * side * out + 6 * side * wind, 0, 4 * side * out), 'chest': add(RIDE['chest'], -17 * side * out + 14 * side * wind, 0, 6 * side * out),
        'neck': add(RIDE['neck'], -12 * side * out, 0, 0), 'head': add(RIDE['head'], -34 * side * out, -2 * out, 3 * side * out), 'jaw': 5 + 20 * max(0, out), 'ears': (12 * side * out, -10 * out),
    })


def pump(t):
    """Yes! A fist drawn down past his ribs."""
    pull = key(t, (0, 0), (0.17, -1), (0.34, 1), (0.58, 0.9), (0.9, 0))
    on = key(t, (0, 0), (0.16, 1), (0.56, 1), (0.9, 0))
    down = max(0.0, pull)
    return pose(
        hips=add(RIDE['hips'], 0, 0, -0.06 * pull * on), hips_turn=add(RIDE['hips_turn'], -6 * on, 0, 0), spine=add(RIDE['spine'], -5 * on, 7 * pull, 0), chest=add(RIDE['chest'], -8 * on, 8 * pull, 5 * down),
        neck=add(RIDE['neck'], -10 * on, 0, 0), head=add(RIDE['head'], -22 * on, -10 * on + 9 * pull, 0),
        arm_r=tuple(np.array(RIDE['arm_r']) + (np.array((27, 50, 86, 48)) + np.array((-26, -46, -22, 0)) * (pull + 1) / 2) * on), open_r=-1.0 * on,
        arm_l=tuple(np.array(RIDE['arm_l']) + np.array((12, -8, 4, -22)) * on), open_l=-0.4 * on,
        board_turn=(-5 * on, -3 * pull, 3 * on), jaw=5 + 22 * down, happy=1.0 if 0.2 < t < 0.7 else 0.0, ears=(0, 14 * pull), tail=(20 * swing(t, 0.2) * on, 0),
    )


def hitch(t):
    """The bag has slipped a little: a paw to its strap, a small hop with the shoulders, and it sits again. The other arm stays out: with both in front, from behind he has none."""
    hold = key(t, (0, 0), (0.20, 1), (0.72, 1), (0.95, 0), (1.0, 0))
    heave = key(t, (0, 0), (0.24, 0), (0.34, -1), (0.46, 1), (0.58, -0.35), (0.70, 0), (1.0, 0))
    return pose(
        hips=add(RIDE['hips'], 0, -0.02 * hold, 0.05 * hold + 0.035 * heave), spine=add(RIDE['spine'], 0, 2 * hold - 5 * heave, 0), chest=add(RIDE['chest'], 0, 4 * hold - 7 * heave, 0), head=add(RIDE['head'], -10 * hold, -6 * hold + 7 * heave, 0),
        strap_l=hold, open_l=-0.6 * hold, open_r=0.4 * hold, arm_r=add(RIDE['arm_r'], 14 * hold, 6 * hold, 14 * hold, -16 * hold), board_turn=(0, -2 * heave, 0), jaw=6 + 6 * hold, ears=(0, -10 * heave), tail=(12 * swing(t, 0.33) * hold, 0),
    )

def whew(t, side):
    """That was close: he sways away from it and looks after it, then breathes out: ears, shoulders, arms, all of him sinks."""
    stare = key(t, (0, 0), (0.05, 0.4), (0.12, 1), (0.24, 0.9), (0.42, 0), (0.9, 0))
    flinch = key(t, (0, 0), (0.07, 1), (0.16, 0.8), (0.30, 0), (0.9, 0))
    ward = key(t, (0, 0), (0.11, 1), (0.18, 0.95), (0.38, -0.35), (0.60, -0.35), (0.9, 0))
    sigh = key(t, (0, 0), (0.16, 0), (0.36, 1), (0.60, 1), (0.9, 0))
    take, a, b = ('134_15', 0.35, 1.45) if side < 0 else ('134_09', 0.75, 1.60)
    return ridden(RIDE, real(take, a + (b - a) * t / 0.9), much=1.3, arms_real=CALM_ARMS, hips=add(RIDE['hips'], -0.04 * side * flinch, 0, -0.02 * flinch - 0.095 * sigh), spine=add(RIDE['spine'], 0, 10 * sigh - 4 * flinch, 0), chest=add(RIDE['chest'], 0, 15 * sigh - 8 * flinch, 0), neck=add(RIDE['neck'], -20 * side * stare, 0, 0),
                  head=add(RIDE['head'], -42 * side * stare, 3 * stare + 12 * sigh, 5 * side * stare), jaw=5 + 18 * flinch + 9 * sigh, happy=1.0 if 0.28 < t < 0.82 else 0.0, ears=(0, 46 * sigh - 14 * flinch), tail=(0, 30 * flinch + 16 * sigh), open_l=0.9 * flinch, open_r=0.9 * flinch, arm_l=add(RIDE['arm_l'], 16 * ward, 2 * ward, 52 * ward, 14 * ward), arm_r=add(RIDE['arm_r'], 30 * ward, 4 * ward, 64 * ward, 2 * ward))


def howl(t):
    """The combo is full: down into the knees, then up on the tail of the board, his nose to the moon. In profile, or nobody behind would know."""
    load = key(t, (0, 0), (0.12, 1), (0.24, -0.1), (0.4, 0), (1.15, 0))
    up = key(t, (0, 0), (0.12, 0), (0.28, 1.08), (0.38, 1), (0.88, 1), (1.05, 0), (1.15, 0))
    punch = key(t, (0, 0), (0.10, 0), (0.29, 1), (0.82, 0.96), (1.12, 0), (1.15, 0))
    shake = swing(t, 0.13) * up
    low = key(t, (0, 0), (0.10, 1), (0.46, 1), (0.66, 0.45), (0.80, 0.5), (0.90, 0.9), (1.15, 0))  # his tail, while his arm swings up past it and comes down again
    return pose(
        hips=add(RIDE['hips'], 0, -0.10 * up, -0.14 * load + 0.03 * up), hips_turn=add(RIDE['hips_turn'], 0, 14 * load - 6 * up, 0),
        spine=add(RIDE['spine'], 8 * up, 14 * load - 5 * up, -7 * up), chest=add(RIDE['chest'], 14 * up, 12 * load - 6 * up, 1.5 * shake),
        neck=add(RIDE['neck'], 26 * up, 6 * load, 10 * up), head=add(RIDE['head'], 46 * up, 8 * load + 4 * up, 15 * up + 1.5 * shake),
        arm_l=tuple(np.array(RIDE['arm_l']) + np.array((56, 7, 102, 16)) * max(0, punch)),
        arm_r=tuple(np.array(RIDE['arm_r']) + np.array((3, -30, 50, 52)) * up), open_r=-1.0 * max(0, up),
        board_turn=(0, -17 * up + 5 * load, 2 * shake), board=(0, 0, 0.05 * up), jaw=5 + 32 * up, happy=1.0 if 0.2 < t < 1.0 else 0.0, ears=(0, -26 * up + 14 * load), tail=(24 * swing(t, 0.19) * up, -10 * up + 45 * low), open_l=-0.9 * max(0, punch),
    )


def push(t):
    """One long stride to go faster: his back foot leaves the board, treads the air behind it, and comes home."""
    now = real('134_02', key(t, (0, 0.42), (1.15, 1.72)), 1.0)
    p = ridden(RIDE, now, tilt=0.5, step=1.0, arms_real=0.45, jaw=8.0, ears=(0, -8), open_l=-0.4, open_r=-0.4)
    return p


def surf(t):
    """Nothing in the way: arms out, rocking the board from edge to edge."""
    on = key(t, (0, 0), (0.2, 1), (0.9, 1), (1.1, 0))
    return ridden(RIDE, real('134_15', 0.30 + 1.3 * t / 1.1), much=1.6, tilt=1.3, arms_real=0.3, board_turn=(0, 0, 9 * swing(t, 0.55) * on), jaw=5 + 14 * on, happy=1.0 if 0.2 < t < 0.95 else 0.0, tail=(15 * swing(t, 0.44) * on, 0), open_l=0.6 * on, open_r=0.6 * on, arm_l=add(RIDE['arm_l'], 12 * on, 2 * on, 32 * on, 8 * on), arm_r=add(RIDE['arm_r'], 22 * on, 4 * on, 28 * on, -12 * on))


HOT = pose(FAST, hips=(0.0, -0.06, 0.365), arm_l=(66, -22, 84, 48), open_l=0.0, arm_r=(68, -40, 74, 30), open_r=0.0, jaw=20.0)


def hot(t):
    """Riding with a full combo: wide turns, his arms out like a surfer's, nothing can touch him."""
    return ridden(HOT, medley(t, SURF, 0.3), much=1.5, arms_real=EASY_ARMS, jaw=20 + 5 * swing(t, 0.7), ears=(0, -16), tail=(22 * swing(t, 0.42), -8))


STAND = pose(
    hips=(0.05, 0.0, 0.535), hips_turn=(16, 0, 5), spine=(8, -3, -4), chest=(16, -3, -6), neck=(-12, 2, 2), head=(-24, 2, 8),  # turned a little, or nobody would see the bag
    foot_l=(-0.29, 0.0, 14), foot_r=(0.29, -0.01, -12), knee_l=(-0.35, 1, 0), knee_r=(0.35, 1, 0),
    arm_l=(31, 8, 42, 62), arm_r=(31, -10, 42, 48),
    board_turn=(90, 0, 0), jaw=16.0,
)


def title(t):
    """Something is right behind him: straight at us, low over a shaking board, arms in the air, all eyes and mouth."""
    shiver, bob, sway, flail = swing(t, 0.2), swing(t, 0.5), swing(t, 2), swing(t, 0.5, 0.15)
    return pose(
        hips=(0.03 * sway, -0.05, 0.40 + 0.022 * bob), hips_turn=(-44, 8, 4 * sway), spine=(10, 4, 3), chest=(22 + 3 * sway, 0, 4 - 3 * sway), neck=(8, -4, 0), head=(6 + 4 * sway, -6 + 2 * bob, -7 + 1.2 * shiver),
        arm_l=(92 + 9 * flail, 30, 138 + 12 * flail, 40), arm_r=(94 - 9 * flail, 8, 142 - 12 * flail, 30), palm_l=(0, 0, 6 * flail), show=1.0,
        board_turn=(16 + 5 * sway, 7 + 2 * bob, 6 * swing(t, 1)), shock=1 + 0.035 * shiver, jaw=47 + 4 * shiver, ears=(5 * bob, 34 + 5 * bob), tail=(34 + 14 * swing(t, 0.4), 8),
    )


def cheer(t):
    """Two hops and a whoop."""
    hop = abs(sin(TAU * t / 1.4))
    squat = max(0.0, 1 - hop * 3.2)
    s = swing(t, 1.4)
    shake = 10 * swing(t, 0.35)
    # Upper arms out, forearms up: with elbows to be seen, and room for his cheeks between them. One paw leads the other.
    arms = lambda side: (90 + 10 * hop - 30 * squat + 5 * side, 12 - 8 * side, 150 + 12 * hop - 34 * squat + 0.8 * side * shake, 24 - 10 * side)
    return pose(
        STAND, root=(0, 0, 0.0), hips=(0.03 * s, 0, 0.545 + 0.17 * hop - 0.11 * squat), hips_turn=(12 + 7 * s, 4 * squat, 5 * s),
        spine=(7, 5 * squat - 4 * hop, -3 * s), chest=(14, 5 * squat - 5 * hop, -5 * s), neck=(-10, 0, 0), head=(-20 + 6 * s, 8 * squat - 8 * hop, 8 * swing(t, 1.4, 0.08)),
        lift_l=0.14 * hop, lift_r=0.14 * hop, arm_l=arms(-1), arm_r=arms(1),
        palm_l=(0, 0, 8 * swing(t, 0.35, 0.2)), show=1.0, board=(0, 0, -0.03 * squat), board_turn=(90, 3 * s, 0),
        jaw=22 + 8 * hop, happy=1.0, ears=(0, -20 * hop + 16 * squat), tail=(64 + 14 * swing(t, 0.35), 2),
    )


def hello(t):
    """A turbo: nothing can stop him, so he has time for us. He rides on, turns head and shoulders, smiles, waves twice and looks at the road again."""
    hips = key(t, (0, 0), (0.34, 1), (1.36, 1), (1.76, 0), (1.8, 0))
    body = key(t, (0, 0), (0.04, 0), (0.42, 1), (1.32, 1), (1.74, 0), (1.8, 0))
    look = key(t, (0, 0), (0.40, 1), (1.30, 1), (1.72, 0), (1.8, 0))  # his eyes are there first and stay longest
    lift = key(t, (0, 0), (0.12, 0), (0.46, 1), (1.24, 1), (1.62, 0), (1.8, 0))
    beat = swing(t - 0.46, 0.39) * key(t, (0, 0), (0.44, 0), (0.54, 1), (1.14, 1), (1.24, 0), (1.8, 0))
    to = lambda name, pose_: tuple(np.array(RIDE[name]) + (np.array(pose_) - RIDE[name]) * lift)
    return pose(
        hips=add(RIDE['hips'], -0.03 * body, 0, 0.04 * body), hips_turn=add(RIDE['hips_turn'], -20 * hips, -4 * hips, 0), spine=add(RIDE['spine'], -20 * body, -5 * body, 0), chest=add(RIDE['chest'], -36 * body, -6 * body, -2 * beat),
        neck=add(RIDE['neck'], -28 * look, 2 * look, 0), head=add(RIDE['head'], -30 * look, 4 * look, -11 * look + 2 * beat),
        arm_l=add(to('arm_l', (84, 98, 112, 84)), 4 * beat, 0, 26 * beat, 0), stretch_l=lift,  # beside his cheek: his arms are too short to wave above that head
        arm_r=to('arm_r', (34, 10, 58, 40)), wave=lift, open_l=lift, open_r=0.2 * lift,
        jaw=5 + 21 * look, happy=1.0 if 0.24 < t < 1.42 else 0.0, ears=(0, -12 * look), tail=(20 * swing(t, 0.3) * body, 0),
    )


def sorry(t):
    """A bad night: ears down, shoulders up, both paws open. What can you do?"""
    s, sigh = swing(t, 3), swing(t, 3, 0.2)
    return pose(
        STAND, hips=(0.04 * s, -0.01, 0.51 + 0.008 * sigh), hips_turn=(12, 2, 4 * s), spine=(6, 6 - 2 * sigh, -2 * s), chest=(12, 7 - 3 * sigh, -3 * s), neck=(-10, -4, 0),
        head=(-24 + 5 * s, -5 + 4 * sigh, 11), arm_l=(40 + 3 * sigh, -8, 104 + 5 * sigh, 24), arm_r=(36 + 3 * sigh, -8, 94 + 5 * sigh, 28), palm_l=(0, 0, 3 * s), show=1.0,
        jaw=8.0, eyes=min(0.72, blink(t, 1.0, 2.5)), ears=(0, 44), board_turn=(90, 2 * s, 0), board=(0, 0, 0.01 * sigh), tail=(5 * s, 26),
    )


CLIPS = {  # name: (choreography, seconds, loops)
    'ride': (ride, length(CRUISE), True), 'fast': (fast, length(HURRY, 0.3), True),
    'left': (lambda t: swerve(t, -1), 0.5, False), 'right': (lambda t: swerve(t, 1), 0.5, False),
    'grab': (grab, 0.95, False), 'spin': (spin, 0.95, False), 'shuffle': (shuffle, 0.95, False),
    'slide': (slide, 0.8, False), 'crash': (crash, 0.9, False), 'deliver': (deliver, 0.85, False),
    'throwL': (lambda t: throw(t, -1), 0.5, False), 'throwR': (lambda t: throw(t, 1), 0.5, False),
    'pump': (pump, 0.9, False), 'hitch': (hitch, 1.0, False), 'whewL': (lambda t: whew(t, -1), 0.9, False), 'whewR': (lambda t: whew(t, 1), 0.9, False),
    'howl': (howl, 1.15, False), 'push': (push, 1.15, False), 'surf': (surf, 1.1, False), 'hot': (hot, length(SURF, 0.3), True),
    'title': (title, 4.0, True), 'cheer': (cheer, 1.4, True), 'hello': (hello, 1.8, False), 'sorry': (sorry, 3.0, True),
}


# ---- nothing may run through his head ----

ROUND_HEAD = [(vec(0, 0, 1.41), vec(0.405, 0.375, 0.365)), (vec(-0.23, 0.05, 1.29), vec(0.205, 0.20, 0.155)), (vec(0.23, 0.05, 1.29), vec(0.205, 0.20, 0.155)), (vec(0, 0.36, 1.32), vec(0.13, 0.14, 0.11)), (vec(-0.25, 0, 1.76), vec(0.12, 0.09, 0.18)), (vec(0.25, 0, 1.76), vec(0.12, 0.09, 0.18))]


def out_of_head(points, R, X, room, level=False):
    """The way the deepest of these points must go to be clear of head, muzzle and ears by `room`; level: without rising."""
    worst, way = 0.0, np.zeros(3)
    for center, size in ROUND_HEAD:
        local = (points - X['head']) @ R['head'] - (center - AT['head'][0])
        size = size + room
        far = np.linalg.norm(local / size, axis=1)
        k = int(np.argmin(far))
        if far[k] >= 1:
            continue
        out = R['head'] @ local[k]
        if level:
            out[2] = 0
        push = norm(out) * (1 - far[k]) * size.min() * 1.15
        if np.linalg.norm(push) > worst:
            worst, way = np.linalg.norm(push), push
    return way


def shape(bone, center, size):
    return bone, vec(*center), vec(*size)


# His jacket, shorts, thighs, knees and shoes, and the bag on his back, for whatever his arms must go round. The shoulders are left out: arms grow there.
TORSO = [shape('chest', (0, 0, 0.90), (0.245, 0.235, 0.16)), shape('spine', (0, 0, 0.76), (0.275, 0.268, 0.17)), shape('hips', (0, 0, 0.60), (0.255, 0.235, 0.14))]
LIMBS = [shape(f'leg{side}{n}', AT[f'leg{side}{n}'][0] * (1 - k) + AT[f'leg{side}2' if n == 1 else f'foot{side}'][0] * k, (r, r, r)) for side in 'LR' for n, k, r in ((1, 0.45, 0.12), (2, 0.0, 0.115), (2, 0.55, 0.095))]
LIMBS += [shape(f'foot{side}', AT[f'foot{side}'][0] + vec(0, 0.06, -0.03), (0.09, 0.16, 0.09)) for side in 'LR']


def out_of(shapes, points, R, X, room, level=False):
    """The way the deepest of these points must go to be clear of those shapes by `room`."""
    worst, way = 0.0, np.zeros(3)
    for bone, center, size in shapes:
        local = (points - X[bone]) @ R[bone] - (center - AT[bone][0])
        size = size + room
        far = np.linalg.norm(local / size, axis=1)
        k = int(np.argmin(far))
        if far[k] >= 1:
            continue
        out = R[bone] @ local[k]
        if level:
            out[2] = 0
        push = norm(out) * (1 - far[k]) * size.min() * 1.1
        if np.linalg.norm(push) > worst:
            worst, way = np.linalg.norm(push), push
    return way


BAG = [('pack', PACK + vec(x, 0, 0), PACK_HALF * (0.75, 1.15, 1.15)) for x in (-0.10, 0.10)]


# The front of the bag's rim, the part his head comes near.
BAG_RIM = PACK + np.array([(x * PACK_HALF[0], PACK_HALF[1], PACK_HALF[2]) for x in np.linspace(-0.95, 0.95, 9)])


def in_head(points, R, X):
    local = ((points - X['head']) @ R['head'] - vec(0, 0.022, 0.246)) / vec(0.43, 0.375, 0.366)
    return bool((np.linalg.norm(local, axis=1) < 1).any())


# ---- from targets to bones ----

def two_bones(start, end, first, second, pole):
    """Where the elbow or knee goes so two lengths join start and end, bending toward the pole."""
    to = end - start
    far = np.linalg.norm(to)
    reach = min(far, (first + second) * 0.998)
    line = norm(to)
    bent = norm(pole - line * (pole @ line))
    a = (first ** 2 - second ** 2 + reach ** 2) / (2 * reach)
    return start + line * a + bent * math.sqrt(max(first ** 2 - a ** 2, 0)), start + line * reach


def laid(S, along, palm):
    """The rotation that points a paw along there with its palm that way."""
    axis = norm(AT[f'hand{S}'][1] - AT[f'hand{S}'][0])
    basis = lambda a, b: np.stack([norm(a), norm(b - norm(a) * (norm(a) @ b)), np.cross(norm(a), norm(b - norm(a) * (norm(a) @ b)))], axis=1)
    return basis(np.array(along, float), np.array(palm, float)) @ basis(axis, palm_side(S)).T


def swing_twist(m, axis):
    """How far a rotation tips an axis (as axis and degrees), and how far it turns about it."""
    tipped = m @ axis
    side = np.cross(axis, tipped)
    angle = math.degrees(math.atan2(np.linalg.norm(side), axis @ tipped))
    way = norm(side) if angle > 0.01 else norm(np.cross(axis, (0.3, 1, 0.2)))
    spun = about(way, angle).T @ m
    across = norm(np.cross(axis, (0, 1, 0)))
    return way, angle, math.degrees(math.atan2(np.cross(across, spun @ across) @ axis, across @ spun @ across))


WRIST = 48  # degrees his wrist bends before it feels like one


def at_wrist(forearm, hand, side):
    """The hand as near to that as a wrist allows, and how far the arm must turn with it."""
    axis = norm(AT[f'hand{side}'][0] - AT[f'arm{side}2'][0])
    way, bent, spin = swing_twist(forearm.T @ hand, axis)
    if bent > WRIST * 0.6:
        bent = WRIST * 0.6 + WRIST * 0.4 * math.tanh((bent - WRIST * 0.6) / (WRIST * 0.8))
    return forearm @ about(way, bent) @ about(axis, spin), spin


# How far each finger is curled into the palm, in degrees: at ease and spread wide.
FINGERS = dict(index=(30, -8, 1), middle=(38, -6, 0), ring=(46, -8, -1), thumb=(22, -6, 1.2))


def fingers(R, base, S, open_, trail):
    """Rotations of one paw's fingers. trail: how fast the paw moved a moment ago, finger by finger; what is limp stays behind."""
    hand, inward = R[f'hand{S}'], palm_side(S)
    axis = norm(AT[f'hand{S}'][1] - AT[f'hand{S}'][0])
    closes, spreads = np.cross(axis, inward), np.cross(axis, vec(0, 1, 0))
    palm = base.T @ hand @ inward
    for i, (name, (ease, wide, aside)) in enumerate(FINGERS.items()):
        splay = 3 + 12 * max(0.0, open_) + 4 * math.tanh(np.linalg.norm(trail[i]))
        curl = ease + (wide - ease) * open_ - 28 * math.tanh((trail[i] @ palm) * 0.75)
        yield name + S, hand @ about(spreads, splay * aside) @ about(closes, min(78.0, max(-30.0, curl)))

def between(a, b, k):
    """A rotation `k` of the way from a to b."""
    u, _s, v = np.linalg.svd(a * (1 - k) + b * k)
    return u @ v


UPPER, FORE = (float(np.linalg.norm(AT[b][0] - AT[a][0])) for a, b in (('armL1', 'armL2'), ('armL2', 'handL')))
STRAP = vec(0.185, 0.285, 0.850)  # where a paw holds a strap


def hanging(raised, toward, side):
    a, b = math.radians(raised), math.radians(toward)
    return vec((1 if side == 'r' else -1) * sin(a) * cos(b), sin(a) * sin(b), -cos(a))


def pointing(arm, side, now, much):
    """Which way upper arm and forearm point, seen from his chest: as the pose says, and on top of it so `much` of what the skater's own did."""
    out = []
    for part, raised, toward, most in (('upper', arm[0], arm[1], 66), ('fore', arm[2], arm[3], 104)):
        way = hanging(raised, toward, side)
        if now:
            way = norm(way + now[f'{part}_{side}_at'] * much)
            # He throws his arms up to keep his balance. On a small round pup that is a surrender: they only come near this.
            most = max(most, raised + 8)
            up = math.degrees(math.acos(np.clip(-way[2], -1, 1)))
            to = most - 6 * math.log1p(math.exp((most - up) / 6))
            level = norm(way * (1, 1, 0))
            way = level * sin(math.radians(to)) - vec(0, 0, cos(math.radians(to)))
        out.append(way)
    # Wonton is wider than his shoulders: the upper arm has to clear the jacket.
    s, lean = (1 if side == 'r' else -1), out[0]
    aside = 0.41 + 0.06 * math.log1p(math.exp((s * lean[0] - 0.41) / 0.06)) if lean[2] < 0 else s * lean[0]
    out[0] = norm(vec(s * aside, lean[1], lean[2]))
    if now:  # and a forearm across his belly is a sleeve without a paw to whoever rides behind him
        fore = out[1]
        out[1] = norm(vec(s * (0.22 + 0.10 * math.log1p(math.exp((s * fore[0] - 0.22) / 0.10))), fore[1], fore[2]))
    return out


def solve(p):
    """World rotation and position of every bone for one pose."""
    R, X = {}, {}

    def hang(name, rotation, at=None):
        parent = BONES[BONE[name]][1]
        R[name] = rotation
        X[name] = at if at is not None else X[parent] + R[parent] @ (AT[name][0] - AT[parent][0])

    hang('root', turn(*p['root_turn']), np.array(p['root'], float))
    base = R['root']
    board = base @ turn(*p['board_turn'])
    hang('board', board, X['root'] + base @ (np.array(p['board'], float) + AT['board'][0]))
    hips = base @ yaw(p['hips_turn'][0]) @ yaw(-p['hips_turn'][0]) @ roll(p['hips_turn'][2]) @ pitch(p['hips_turn'][1]) @ yaw(p['hips_turn'][0])
    now = p.get('real')
    hang('hips', hips, X['root'] + base @ np.array(p['hips'], float))

    def bend(yaw_, bow, lean, parent):
        """Bows and leans are given in the pup's direction of travel, whichever way the body is turned."""
        up = base.T @ R[parent]
        facing = math.degrees(math.atan2(-up[0, 1], up[1, 1]))
        level = yaw(-facing)
        return R[parent] @ level @ roll(lean) @ pitch(bow) @ level.T @ yaw(yaw_)

    hang('spine', bend(*p['spine'], 'hips'))
    hang('chest', bend(*p['chest'], 'spine'))
    hang('neck', bend(*p['neck'], 'chest'))
    hang('head', bend(*p['head'], 'neck'))
    if now:  # everything he does is told in the directions of the ride, so it goes on from outside
        for name, r in {name: R[name] for name in ('hips', 'spine', 'chest', 'neck', 'head')}.items():
            hang(name, base @ rotation(now[name]) @ base.T @ r, X['hips'] + base @ now['hips_at'] if name == 'hips' else None)
    # A man in a crouch throws his head far back. Wonton has a big head and hardly a neck: past a point he looks up with his eyes.
    up = R['chest'].T @ R['head'][:, 2]
    back = math.degrees(math.atan2(-up[1], up[2]))
    if back > 17:
        over = back - 17 - 9 * math.tanh((back - 17) / 9)
        for name, share in (('neck', 0.5), ('head', 1.0)):
            hang(name, R['chest'] @ pitch(over * share) @ R['chest'].T @ R[name])
    # The straps give: a head that leans back tips the bag away.
    tip, step = 0.0, 8.0
    while step > 0.1:
        hang('pack', R['chest'] @ pitch(-tip - step))
        if in_head(X['pack'] + (BAG_RIM - AT['pack'][0]) @ R['pack'].T, R, X) or tip + step > 14:
            tip += step if tip + step <= 14 else 0
        step /= 2
    if not in_head(X['pack'] + (BAG_RIM - AT['pack'][0]) @ R['chest'].T, R, X):
        tip = 0.0
    hang('pack', R['chest'] @ pitch(-tip))
    hang('jaw', R['head'] @ pitch(p['jaw'] - AJAR))
    hang('shock', R['head'])
    for side in 'LR':
        hang(f'eye{side}', R['head'])
        hang(f'happy{side}', R['head'])
        s = -1 if side == 'L' else 1
        flick, droop = p['ears']
        hang(f'ear{side}1', R['head'] @ roll(s * (droop * 0.9) + flick * (0.4 if s < 0 else 0.15)) @ pitch(-droop * 0.35))
        hang(f'ear{side}2', R[f'ear{side}1'] @ roll(s * droop * 0.7 + flick * 0.4))
    wag, drop = p['tail']
    for i in (1, 2, 3, 4):
        parent = 'hips' if i == 1 else f'tail{i - 1}'
        aside = -0.85 * p['hips_turn'][0] if i == 1 else 0  # he rides side on, but his tail stays behind him
        under = (44, 34, 16, 0)[i - 1]  # out below the bag before it curls up
        hang(f'tail{i}', R[parent] @ yaw(wag * (0.6 if i == 1 else 0.45) + aside) @ pitch(-drop * 0.8 - under))

    def limb(upper, lower, last, target, pole, rest_pole):
        start = X[BONES[BONE[upper]][1]] + R[BONES[BONE[upper]][1]] @ (AT[upper][0] - AT[BONES[BONE[upper]][1]][0])
        a, b, c = AT[upper][0], AT[lower][0], AT[last][0]
        joint, end = two_bones(start, target, np.linalg.norm(b - a), np.linalg.norm(c - b), norm(pole))
        axle = np.cross(end - start, pole)
        hang(upper, hinged(joint - start, axle) @ frame(b - a, rest_pole).T, start)
        hang(lower, hinged(end - joint, axle) @ frame(c - b, rest_pole).T, joint)
        return end

    for side in 'lr':
        S = side.upper()
        x, y, ahead = p[f'foot_{side}']
        # Feet belong to the board: they tip, turn and lift with it.
        flat = turn(*p['board_turn'])
        if abs(p['board_turn'][0]) > 100 or p[f'lift_{side}'] > 0.02 and abs(p['board_turn'][0]) > 30 and p['board_turn'][0] != 90:
            flat = np.eye(3)  # the board is spinning free of them
        if p['board_turn'][0] and p['hips_turn'][0] > -30:
            flat = flat @ yaw(-p['board_turn'][0])
        deck = X['root'] + base @ (np.array(p['board'], float) + AT['board'][0])
        foot = base @ flat @ yaw(ahead)
        sole = deck + base @ flat @ (vec(x, y, p[f'lift_{side}']) - AT['board'][0])
        if p.get('step') and side == 'r':  # the foot he pushes with is off the board: beside it when it is low
            by, off = now['foot_at'] * p['step'], float(smoothstep(0.02, 0.09, np.array(np.linalg.norm(now['foot_at'][1:]))))
            low = max(0.0, 0.06 - by[2]) * off
            sole = sole + base @ (by + vec(min(0.26, low * 5), 0, 0))
            foot = base @ rotation(now['foot'] * 0.8 * p['step'] * off) @ base.T @ foot
            # Whatever part of the shoe is over the deck stays on top of it.
            under = np.array([(a, b, 0.0) for a in (-0.09, 0.0, 0.09) for b in (-0.16, 0.0, 0.17)])
            local = (sole + under @ foot.T - deck) @ (base @ flat) + AT['board'][0]
            over = 1 - smoothstep(0.23, 0.29, np.abs(local[:, 0]))
            sole = sole + base @ flat @ vec(0, 0, max(0.0, float((-local[:, 2] * over).max())))
        ankle0, sole0 = AT[f'foot{S}'][0], vec(AT[f'foot{S}'][0][0], 0.04, 0.0)
        ankle = sole + foot @ (ankle0 - sole0)
        limb(f'leg{S}1', f'leg{S}2', f'foot{S}', ankle, base @ np.array(p[f'knee_{side}'], float), vec(0, 1, 0))
        # Off the board a foot hangs from its ankle, in line with the shin.
        limp = 0.0 if p.get('step') else 0.6 * float(smoothstep(0.03, 0.14, np.array(p[f'lift_{side}'])))
        if limp:
            shin = R[f'leg{S}2'] @ norm(AT[f'leg{S}2'][0] - AT[f'foot{S}'][0])
            up = foot @ norm(AT[f'leg{S}2'][0] - AT[f'foot{S}'][0])
            axle = np.cross(up, shin)
            if np.linalg.norm(axle) > 1e-4:
                foot = about(norm(axle), math.degrees(math.asin(min(1.0, np.linalg.norm(axle)))) * limp) @ foot
        hang(f'foot{S}', foot)

    found = p['found'] = {}  # how each arm reaches from its shoulder, for steady() to smooth
    paws = p['paws'] = {}  # and where in his ride the paw is
    told = p.get('arms') or {}

    def turn_arm(S, paw, known=None):
        """A paw turns with the whole arm: most in the forearm, some from the shoulder, a little in the wrist. The sleeve is round, it does not show."""
        fore, upper = R[f'arm{S}2'], R[f'arm{S}1']
        hand, spin = at_wrist(fore, paw, S)
        if S in found:
            found[S] += (spin,)
        spin = spin if known is None else known
        R[f'arm{S}1'] = upper @ about(norm(AT[f'arm{S}2'][0] - AT[f'arm{S}1'][0]), spin * 0.35)
        R[f'arm{S}2'] = fore @ about(norm(AT[f'hand{S}'][0] - AT[f'arm{S}2'][0]), spin * 0.75)
        hang(f'hand{S}', hand, X[f'hand{S}'] if f'hand{S}' in X else None)

    def shoulder_of(S, s, way):
        """An upper arm that points there (seen from his chest) has lifted its shoulder, or drawn it ahead."""
        raised = math.degrees(math.acos(np.clip(-way[2], -1, 1)))
        hang(f'clav{S}', R['chest'] @ about(vec(0, 0, s), 12 * way[1]) @ about(vec(0, -s, 0), 21 * float(smoothstep(35, 120, np.array(raised)))))
        return X[f'clav{S}'] + R[f'clav{S}'] @ (AT[f'arm{S}1'][0] - AT[f'clav{S}'][0])

    def shoulder_at(S, s):
        hang(f'clav{S}', R['chest'])
        return X[f'clav{S}'] + R[f'clav{S}'] @ (AT[f'arm{S}1'][0] - AT[f'clav{S}'][0])

    def beside_bag(hand, shoulder, s, most):
        """A paw is where the one riding behind him can see it: past the side of the bag, and that near side comes round when he turns. But never at the cost of a straight elbow."""
        corners = X['pack'] + (PACK + np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * PACK_HALF - AT['pack'][0]) @ R['pack'].T
        side = max(s * (corners - X['root']) @ base[:, 0]) + 0.035
        short = 0.05 * math.log1p(math.exp((side - s * (hand - X['root']) @ base[:, 0]) / 0.05))
        to = hand + base @ vec(s * short, 0, -0.25 * short) - shoulder
        far = np.linalg.norm(to)
        return shoulder + to * min(1.0, most / far)

    # The way his chest looks, seen from above: his arms go with it.
    look = base.T @ R['chest'] @ vec(0, 1, 0)
    ahead = base @ yaw(math.degrees(math.atan2(-look[0], look[1])))
    for side in 'lr':
        S, s = side.upper(), 1 if side == 'r' else -1
        most = (0.88 + 0.11 * float(np.clip(p[f'stretch_{side}'], 0, 1))) * (UPPER + FORE)
        if p[f'arm_{side}']:
            upper, fore = pointing(p[f'arm_{side}'], side, now, p['arms_real'])
            shoulder = shoulder_of(S, s, R['chest'].T @ ahead @ upper)
            hand, pole = shoulder + ahead @ (upper * UPPER + fore * FORE), ahead @ (upper + vec(0, -0.05, -0.05))
            far = max(most, np.linalg.norm(upper * UPPER + fore * FORE)) if p['show'] else most
            if not p['show']:
                hand = hand + (beside_bag(hand, shoulder, s, most) - hand) * (1 - float(np.clip(p['wave'], 0, 1)))
        else:
            hand, pole = X['root'] + base @ np.array(p[f'hand_{side}'], float), base @ np.array(p[f'elbow_{side}'], float)
            far = max(most, np.linalg.norm(hand - shoulder_at(S, s)))
        holds = float(np.clip(p[f'strap_{side}'], 0, 1)), float(np.clip(p['edge_r'], 0, 1)) if side == 'r' else 0.0  # a curve may swing past its ends, a grip may not
        on_strap = X['chest'] + R['chest'] @ (STRAP * (s, 1, 1) - AT['chest'][0])
        on_edge = X['board'] + R['board'] @ vec(0.255, -0.06, 0.055)
        for hold, place, elbow in ((holds[0], on_strap, R['chest'] @ vec(1.0 * s, 0.35, -0.30)), (holds[1], on_edge, ahead @ vec(0.7 * s, -0.5, 0.1))):
            hand, pole = hand + (place - hand) * hold, norm(pole) + (elbow - norm(pole)) * hold
        pole = norm(pole)
        sunk = 0.0
        if S in told:
            hand, pole = shoulder_at(S, s) + base @ told[S][0], base @ told[S][1]
        # Dodging head, belly or bag may move his arm, not pull it straight.
        far = min(0.998 * (UPPER + FORE), far + (UPPER + FORE - far) * max(holds))
        for _ in range(24):
            hang(f'clav{S}', R['chest'])
            limb(f'arm{S}1', f'arm{S}2', f'hand{S}', hand, pole, vec(0, -1, 0))
            shoulder = shoulder_of(S, s, R['chest'].T @ norm(X[f'arm{S}2'] - X[f'arm{S}1']))
            hand = shoulder + (base @ told[S][0] if S in told else (hand - shoulder) * min(1.0, far / np.linalg.norm(hand - shoulder)))
            wrist = limb(f'arm{S}1', f'arm{S}2', f'hand{S}', hand, pole, vec(0, -1, 0))
            if S in told:
                break
            elbow = X[f'arm{S}2']
            way = out_of_head(np.array([elbow + (wrist - elbow) * t for t in (0.0, 0.3, 0.65, 1.0, 1.3)]), R, X, 0.085)
            fore = np.array([elbow + (wrist - elbow) * t for t in (0.25, 0.5, 0.75, 1.0, 1.2, 1.4)])
            way = max(way, out_of(TORSO, fore, R, X, 0.092 - 0.055 * holds[0]), out_of(LIMBS, fore, R, X, 0.07 - 0.06 * holds[1]), out_of(BAG, np.concatenate([[elbow], fore]), R, X, 0.07), key=np.linalg.norm)
            if not way.any():
                break
            pole = norm(pole + way * 2.5)  # the elbow swings clear along with the hand
            # Out of reach, the hand cannot go further that way: it sinks, and the arm swings wide.
            short = max(0.0, np.linalg.norm(hand + way - X[f'arm{S}1']) - UPPER - FORE)
            sink = min(short * 0.5, 0.12 - sunk)
            sunk += sink
            hand = wrist + way - vec(0, 0, sink)
        line = norm(wrist - X[f'arm{S}1'])
        found[S] = base.T @ (wrist - X[f'arm{S}1']), base.T @ (pole - line * (pole @ line))
        paws[S] = base.T @ (wrist - X['root'])
        fore = R[f'arm{S}2']
        # A loose paw: its palm to his side, the thumb ahead. Palms to the ground are a sleepwalker's.
        axis = fore @ norm(AT[f'hand{S}'][0] - AT[f'arm{S}2'][0])

        def facing_to(to, most=None):
            palm, to = fore @ palm_side(S), norm(to - axis * (to @ axis))
            spin = math.degrees(math.atan2(np.cross(palm, to) @ axis, palm @ to))
            return about(axis, spin if most is None else most * math.tanh(spin / most)) @ fore @ turn(*p['palm_l'])
        paw = facing_to(ahead @ vec(-0.88 * s, -0.25, -0.40), 70)
        level = np.cross(axis, base @ vec(0, 0, 1))
        if np.linalg.norm(level) > 0.05:  # held up a little: a wrist that drops looks tired
            paw = about(norm(level), 5 * np.linalg.norm(level)) @ paw
        if 'drag' in p:  # a loose wrist: the paw hangs behind wherever the arm goes
            point = base.T @ paw @ norm(AT[f'hand{S}'][1] - AT[f'hand{S}'][0])
            behind = np.cross(point, -p['drag'][S][0]) * 8  # a little: a wrist that flaps is a wet glove
            far = np.linalg.norm(behind)
            paw = base @ rotation(norm(behind) * math.radians(12 * math.tanh(far / 12))) @ base.T @ paw
        if p['show']:  # the palm turned to whoever is looking
            paw = between(paw, facing_to(base @ vec(0, 1, 0)), p['show'])
        if side == 'l' and p['wave']:
            paw = between(paw, facing_to(base @ vec(0, -1, 0)), float(np.clip(p['wave'], 0, 1)))
        for hold, where, along_, palm in ((holds[0], 'chest', (-0.42 * s, 0.10, 0.90), (-0.15 * s, -1, 0.1)), (holds[1], 'board', (-0.45, 0, -0.9), (-0.9, 0, 0.45))):
            if hold:
                paw = between(paw, R[where] @ laid(S, along_, palm), hold)
        turn_arm(S, paw, told[S][2] if S in told else None)
    for S in 'LR':
        drag = p['drag'][S] if 'drag' in p else np.zeros((5, 3))
        for name, turned in fingers(R, base, S, max(p[f'open_{S.lower()}'], p['show'] * (1 - p[f'strap_{S.lower()}'])) if p['show'] else p[f'open_{S.lower()}'], drag[1:]):
            hang(name, turned)
    return R, X


def sizes(p):
    out = np.ones(len(BONES))
    for side in 'LR':
        shut = p['happy'] > 0.5 or p['eyes'] < 0.5
        out[BONE[f'eye{side}']] = 0.0 if shut or p['shock'] else 1.0
        out[BONE[f'happy{side}']] = 1.0 if shut else 0.0
    out[BONE['shock']] = p['shock']
    return out


def settle_hands():
    """Where the paws of the plain poses are, for the few moves that are told in places."""
    for p in (RIDE, FAST, HOT, STAND):
        _R, X = solve(p)
        p.update(hand_l=tuple(X['handL']), hand_r=tuple(X['handR']))


# Nothing in a body arrives together: the hips lead, and what hangs on them follows, the farther out the later. Seconds.
LATE = dict(spine=0.012, chest=0.026, neck=0.036, head=0.050, hand_r=0.03, arm_r=0.03, hand_l=0.03, arm_l=0.03, palm_l=0.03, ears=0.05, tail=0.06)
# In the game every bone here is on a spring of its own (radians a second), so that no move ever starts, ends or blends with a jolt.
# All of an arm answers as fast: a forearm slower than its upper arm, and a hand slower still, make a noodle of it.
LOOSE = dict(hips=46, spine=42, chest=36, neck=32, head=27)
LOOSE.update({name + side: 60 for name in ('clav', 'hand', 'index', 'middle', 'ring', 'thumb') for side in 'LR'})
LOOSE.update({f'arm{side}{part}': 60 for side in 'LR' for part in (1, 2)})
SWINGING = [  # chain, stiffness, damping, how much the wind takes it, weight
    (('earL1', 'earL2'), 260, 13, 0.10, 0.3), (('earR1', 'earR2'), 260, 13, 0.10, 0.3),
    (('tail1', 'tail2', 'tail3', 'tail4'), 150, 9, 0.12, 0.4),
]


settle_hands()


def late(name):
    """The clip with every part of him that little bit behind the hips."""
    move, seconds, loops = CLIPS[name]

    def moved(t):
        p = move(t)
        for part, lag in LATE.items():
            if 'real' in p and part not in ('ears', 'tail'):
                continue  # a real body needs no help
            p[part] = move((t - lag) % seconds if loops else max(0.0, t - lag))[part]
        return p
    return moved


def smooth(track, loops, width):
    """A track of numbers, each moment averaged with its neighbours."""
    reach = math.ceil(width * 3)
    weigh = np.exp(-0.5 * (np.arange(-reach, reach + 1) / width) ** 2)
    n = len(track)
    at = np.arange(n)[:, None] + np.arange(-reach, reach + 1)
    at = at % (n - 1) if loops else np.clip(at, 0, n - 1)
    return np.tensordot(track[at], weigh / weigh.sum(), axes=([1], [0]))


def unbroken(angles):
    """The same angles, counted so that none of them jumps from 180 to -180: the circle is cut where he never goes."""
    round_ = np.sort(angles % 360)
    gaps = np.diff(np.append(round_, round_[0] + 360))
    cut = round_[np.argmax(gaps)] + gaps.max() / 2
    out = (angles - cut) % 360 + cut
    return out - 360 * np.round(out.mean() / 360)


def trailing(poses, loops):
    """Tells every pose how fast its paws have just been going, for wrist and fingers to hang behind: the farther out, the later."""
    n = len(poses)
    late_by = (0.3, 1.0, 1.5, 2.0, 1.0)  # frames: wrist, index, middle, ring, thumb
    speeds = {}
    for S in 'LR':
        place = np.array([p['paws'][S] for p in poses])
        ends = (place[[-2]], place[[1]]) if loops else (place[[0]], place[[-1]])
        speed = smooth(np.gradient(np.concatenate([ends[0], place, ends[1]]), axis=0)[1:-1] * FPS, loops, 1.0)
        at = np.arange(n)[:, None] - np.array(late_by)
        at = at % (n - 1) if loops else np.maximum(at, 0)
        low = np.minimum(at.astype(int), n - 2)
        speeds[S] = speed[low] + (speed[low + 1] - speed[low]) * (at - low)[..., None]
    for i, p in enumerate(poses):
        p['drag'] = {S: speeds[S][i] for S in 'LR'}


STEADY = dict(title=1.7, ride=1.8, right=1.6)  # frames


def steady(name, poses, loops):
    """Every moment dodges head and bag on its own, so two in a row may dodge differently: the arms are smoothed along the clip."""
    width = STEADY.get(name, 1.2)
    for p in poses:
        solve(p)
    paths = {S: [smooth(np.array([p['found'][S][k] for p in poses]), loops, width) for k in (0, 1)] for S in 'LR'}
    for i, p in enumerate(poses):
        p['arms'] = {S: (*[track[i] for track in paths[S]], None) for S in 'LR'}
        solve(p)
    spins = {S: smooth(unbroken(np.array([p['found'][S][2] for p in poses])), loops, width) for S in 'LR'}
    for i, p in enumerate(poses):
        p['arms'] = {S: (*p['arms'][S][:2], spins[S][i]) for S in 'LR'}
    trailing(poses, loops)


def record(name):
    _move, seconds, loops = CLIPS[name]
    move = late(name)
    count = round(seconds * FPS) + 1
    turns, places, scales = [], [], []
    poses = [move(min(i / FPS, seconds) if not loops else (i / FPS) % seconds) for i in range(count)]
    steady(name, poses, loops)
    for p in poses:
        R, X = solve(p)
        local_q, local_x = [], []
        for bone, parent, *_ in BONES:
            if parent is None:
                local_q.append(quat(R[bone]))
                local_x.append(X[bone])
            else:
                local_q.append(quat(R[parent].T @ R[bone]))
                local_x.append(R[parent].T @ (X[bone] - X[parent]))
        if turns:  # keep neighbours on the same side, so blending takes the short way
            local_q = [q if q @ old >= 0 else -q for q, old in zip(local_q, turns[-1])]
        turns.append(np.array(local_q))
        places.append(np.array(local_x))
        scales.append(sizes(p))
    return np.array(turns), np.array(places), np.array(scales)


# His face for the game, seen from his neck: head, cheek and muzzle, each its middle and half size, with room for a thumb.
FACE = [((0, 0.022, 0.246), (0.43, 0.384, 0.366)), ((0.23, 0.05, 0.17), (0.225, 0.225, 0.18)), ((0, 0.36, 0.19), (0.19, 0.19, 0.16))]
TIPS = [(name, *(AT[name + 'R'][1] - AT[name + 'R'][0]).round(4).tolist()) for name in ('thumb', 'index', 'ring')] * 2  # from joint to fingertip; gone over twice

MOVING = ['root', 'board', 'hips']
SCALED = ['eyeL', 'eyeR', 'happyL', 'happyR', 'shock']


def main():
    studio.fresh_scene(24)
    pack = studio.Pack()
    pack.info.update(fps=FPS, moving=[BONE[n] for n in MOVING], scaled=[BONE[n] for n in SCALED], loose=[LOOSE.get(name, 0) for name, *_ in BONES], swinging=[(*swing, (AT[swing[0][-1]][1] - AT[swing[0][-1]][0]).round(4).tolist()) for swing in SWINGING], face=FACE, tips=TIPS, clips={})
    turns, places, scales, at = [], [], [], 0
    clips = {}
    for name, (_move, seconds, loops) in CLIPS.items():
        q, x, s = record(name)
        clips[name] = (q, x, s)
        pack.info['clips'][name] = {'at': at, 'frames': len(q), 'seconds': seconds, 'loops': loops}
        turns.append(q)
        places.append(x[:, [BONE[n] for n in MOVING]])
        scales.append(s[:, [BONE[n] for n in SCALED]])
        at += len(q)
    pack.add('turns', np.round(np.concatenate(turns) * 32767).astype(np.int16), 4)
    pack.add('places', np.concatenate(places).astype(np.float32), 3)
    pack.add('scales', np.concatenate(scales).astype(np.float32), 1)
    pack.save(os.path.join(studio.GAME_ART, 'moves.bin'))
    wanted = sys.argv[sys.argv.index('--') + 1].split(',') if '--' in sys.argv else []
    if wanted:
        contact_sheet(clips, wanted)


# ---- photographs of the moves: one row a clip, seen from behind as in the game, then from the front ----

def read_pack(file):
    data = open(file, 'rb').read()
    size, = struct.unpack_from('<I', data)
    info = json.loads(data[4:4 + size])
    kinds = {'f32': np.float32, 'u32': np.uint32, 'u16': np.uint16, 'i16': np.int16, 'u8': np.uint8, 'i8': np.int8}
    return info, {name: np.frombuffer(data, kinds[a['type']], a['count'] * a['per'], 4 + size + a['at']).reshape(-1, a['per']) for name, a in info['arrays'].items()}


def skinned(verts, bones, weights, q, x, s):
    world = []
    for i, (name, parent, *_rest) in enumerate(BONES):
        a, b, c, w = q[i]
        m = np.array([[1 - 2 * (b * b + c * c), 2 * (a * b - c * w), 2 * (a * c + b * w)],
                      [2 * (a * b + c * w), 1 - 2 * (a * a + c * c), 2 * (b * c - a * w)],
                      [2 * (a * c - b * w), 2 * (b * c + a * w), 1 - 2 * (a * a + b * b)]])
        if parent is None:
            world.append((m, x[i]))
        else:
            pm, px = world[BONE[parent]]
            world.append((pm @ m, px + pm @ x[i]))
    out = np.zeros_like(verts, dtype=np.float64)
    M = np.array([m for m, _ in world])
    T = np.array([t for _, t in world])
    H = np.array([AT[name][0] for name, *_ in BONES])
    for k in range(4):
        b = bones[:, k]
        stretch = np.ones((len(verts), 3)) * s[b][:, None]
        eyes = np.isin(b, [BONE['eyeL'], BONE['eyeR']]) & (s[b] > 0)
        stretch[eyes, :2] = 1
        out += weights[:, k:k + 1] * (np.einsum('nij,nj->ni', M[b], (verts - H[b]) * stretch) + T[b])
    return out


def contact_sheet(clips, wanted, columns=7):
    info, data = read_pack(os.path.join(studio.GAME_ART, 'pup.bin'))
    verts, weights = data['position'].astype(float), data['weights'] / 255.0
    weights = weights / weights.sum(axis=1, keepdims=True)
    faces = data['index'].reshape(-1, 3)
    pictures = {n: bpy.data.images.load(os.path.join(studio.GAME_ART, f'pup-{n}.webp')) for n in ('skin', 'surface')}
    pictures['surface'].colorspace_settings.name = 'Non-Color'

    def build(nodes, links, output):
        shader = nodes.new('ShaderNodeBsdfPrincipled')
        skin = nodes.new('ShaderNodeTexImage')
        skin.image = pictures['skin']
        links.new(skin.outputs[0], shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value = 0.6
        links.new(shader.outputs[0], output.inputs[0])
    skin = studio.material('pup', build)
    floor = studio.material('floor', lambda nodes, links, output: links.new(nodes.new('ShaderNodeBsdfDiffuse').outputs[0], output.inputs[0]))
    gap, row_gap = 2.0, 2.3
    for view, spin_by in (('behind', 0), ('front', 180)):
        for thing in list(bpy.data.objects):
            bpy.data.objects.remove(thing)
        for r, name in enumerate(wanted):
            q, x, s = clips[name]
            loops = CLIPS[name][2]
            for c in range(columns):
                i = round(c * (len(q) - 1) / (columns - (0 if loops else 1)))
                v = skinned(verts, data['bones'], weights, q[i], x[i], s[i])
                height = 2.1 * air(i / FPS) * 0.35 if name in ('grab', 'spin', 'shuffle') else 0
                v = v @ yaw(spin_by).T + vec(c * gap, 0, height)
                pup = studio.mesh_object('pup', v + vec(0, 0, -r * row_gap), faces)
                uv = pup.data.uv_layers.new()
                uv.data.foreach_set('uv', (data['uv'][faces.ravel()] / 65535.0).astype(np.float32).ravel())
                pup.data.materials.append(skin)
            z = -r * row_gap - 0.27
            plank = studio.mesh_object('floor', [(-1, -0.6, z), (columns * gap - 1, -0.6, z), (columns * gap - 1, 0.6, z), (-1, 0.6, z)], [(0, 1, 2, 3)])
            plank.data.materials.append(floor)
        studio.backdrop((0.35, 0.33, 0.45), 1.0)
        sun = studio.lamp('SUN', (4, -9, 9), (0, 0, 0), 2.6)
        middle = vec((columns - 1) * gap / 2, 0, -(len(wanted) - 1) * row_gap / 2 + 0.85)
        camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
        bpy.context.collection.objects.link(camera)
        bpy.context.scene.camera = camera
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = max(columns * gap, len(wanted) * row_gap * 1.0)
        bpy.context.scene.view_settings.view_transform = 'Standard'
        wide = 1680
        studio.photograph(f'moves-{view}.png', middle + vec(0, -30, 9), middle, 50, (wide, int(wide * len(wanted) * row_gap / (columns * gap))), 12)


if __name__ == '__main__':
    main()
