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
from mocap import facing, length, medley, mix, real, rotation
from pup import AJAR, AT, BONE, BONES, palm_side, vec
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
    hips=(-0.01, -0.03, 0.425), hips_turn=(-58, 10, 0), spine=(8, 9, 3), chest=(18, 8, 3), neck=(12, -6, -2), head=(20, -8, -3),
    foot_l=(0.01, 0.31, -66), foot_r=(-0.01, -0.30, -84), lift_l=0.0, lift_r=0.0,
    knee_l=(0.55, 0.85, 0.1), knee_r=(0.95, -0.25, 0.1),
    hand_l=(-0.46, 0.16, 0.74), elbow_l=(-1.0, 0.15, -0.2), palm_l=(0, 10, -20),
    hand_r=(0.56, 0.05, 0.84), elbow_r=(0.5, -0.5, -0.9),  # low, so that his elbow has room to bend under the tray
    board=(0, 0, 0), board_turn=(0, 0, 0), root_turn=(0, 0, 0), root=(0, 0, 0),
    show=0.0, open_l=0.0, open_r=0.0, tray=1.0, tray_turn=(0, 0, 0), tray_lift=0.0, toss=0.0, flipped=False, stack=5, jaw=4.0, eyes=1.0, happy=0.0, ears=(0, 0), tail=(0, 0),
)


def pose(base=RIDE, **changes):
    out = dict(base)
    out.update(changes)
    return out


def add(value, *more):
    return tuple(np.add(value, more))


def blink(t, *at):
    return min([1.0] + [max(0.06, min(1.0, abs(t - x) / 0.07)) for x in at])


def pump(t, period, lag=0.0):
    """How far down in his knees: he drops into a turn quickly and rises out of it slowly. 0 to 1."""
    u = (t / period - lag) % 1.0
    return key(u, (0, 0), (0.30, 1), (0.45, 0.85), (1, 0)) if u < 1 else 0.0


def ridden(base, now, tilt=1.0, much=1.0, **changes):
    """A pose with the skater's body in it. The board leans the way his weight goes."""
    now = {n: v * much for n, v in now.items()}
    lean = float(np.clip(now['hips_at'][0] * 150, -13, 13)) * tilt
    p = pose(base, real=now, **changes)
    return pose(p, board_turn=add(p['board_turn'], -0.5 * lean, 0, lean))


# take, from, to, seconds: his turns to one side and the other, as they came
CRUISE = [('134_15', 0.45, 2.10, 1.60), ('134_03', 0.35, 2.10, 1.45), ('134_08', 1.20, 2.12, 0.95), ('134_02', 1.62, 2.15, 0.85)]
HURRY = [('134_07', 1.30, 2.45, 1.00), ('134_09', 0.80, 1.64, 0.90)]
SURF = [('134_07', 1.35, 2.40, 1.05), ('134_08', 1.25, 2.10, 0.90), ('134_15', 0.40, 1.50, 1.05)]


def ride(t):
    """Rolling along, leaning into long turns."""
    look = key(t, (0, 0), (1.25, 0), (1.55, 1), (2.15, 1), (2.45, 0), (length(CRUISE), 0))
    return ridden(RIDE, medley(t, CRUISE), much=1.35, neck=add(RIDE['neck'], 10 * look, 0, 0), head=add(RIDE['head'], 26 * look, 2 * look, -7 * look),
                  eyes=blink(t, 1.32, 2.4), jaw=7 + 3 * swing(t, 0.9), ears=(14 * key(t, (0, 0), (1.6, 0), (1.66, 1), (1.76, -0.4), (1.86, 0), (length(CRUISE), 0)), 3), tail=(16 * swing(t, length(CRUISE) / 4), 0))


FAST = pose(
    hips=(0.0, -0.08, 0.350), hips_turn=(-62, 16, 0), spine=(8, 16, 2), chest=(18, 14, 2), neck=(12, -12, -1), head=(20, -18, -2),
    foot_l=(0.01, 0.36, -62), foot_r=(-0.01, -0.36, -86), hand_l=(-0.50, -0.10, 0.72), elbow_l=(-0.9, 0.0, -0.1), palm_l=(0, 40, -10),
    hand_r=(0.55, 0.06, 0.78), open_l=-0.6, jaw=12.0,
)


def fast(t):
    return ridden(FAST, medley(t, HURRY, 0.3), much=1.25, jaw=12 + 3 * swing(t, 0.65), ears=(3 * swing(t, 0.325), -12), tail=(12 * swing(t, 0.65), 0))


EASE = 0.18  # seconds


def swerve(t, side):
    """His own turn, at the pace of the game: weight out over the edge, arms after it, and up again."""
    lean = key(t, (0, 0), (0.09, 24), (0.20, 26), (0.34, -6), (0.44, 2), (0.5, 0)) * side
    nose = key(t, (0, 0), (0.07, -20), (0.17, -12), (0.30, 6), (0.5, 0)) * side
    low = key(t, (0, 0), (0.12, -0.07), (0.28, 0), (0.5, 0))
    take, a, b = ('134_07', 1.50, 2.42) if side > 0 else ('134_08', 1.30, 2.10)
    follow = 0.15 + 0.85 * float(smoothstep(0.0, EASE, np.array(t)))  # the board goes at once, he and his arms swing after it
    return pose(real=real(take, a + (b - a) * t / 0.5, 1.45 * follow), hips=add(RIDE['hips'], 0.004 * lean, 0, low), hips_turn=add(RIDE['hips_turn'], nose * 0.6, 0, lean * 0.35),
                chest=add(RIDE['chest'], 0, 0, lean * 0.15), head=add(RIDE['head'], nose * 0.4, 0, -lean * 0.3), board_turn=(nose, 0, lean), jaw=4 + 10 * abs(lean) / 26)


def air(t):
    """0 on the ground, 1 at the top of the 0.6 second jump."""
    return max(0.0, 4 * (t / 0.6) * (1 - t / 0.6))


LAND = 0.60


def landing(t):
    return key(t, (0, 0), (LAND - 0.03, 0), (LAND + 0.07, 1), (LAND + 0.17, 0.35), (LAND + 0.26, -0.12), (0.95, 0))


def leap(t):
    """He crouches, throws his arms up and is in the air with his knees drawn in; the landing goes down into them."""
    up = real('134_05', key(t, (0, 2.04), (0.10, 2.22), (0.56, 2.69), (1, 2.69)), 1.0)
    up['hips_at'] = up['hop_at']
    down = real('134_01', key(t, (0, 1.70), (0.54, 1.72), (0.70, 1.98), (0.76, 2.35), (0.95, 2.80), (1, 2.85)), 0.62)
    return mix(up, down, float(smoothstep(0.50, 0.64, np.array(t))))


def jump(t, **changes):
    push = key(t, (0, 0), (0.05, 1), (0.15, 0), (1, 0))
    high = key(t, (0, 0), (0.10, 0.1), (0.28, 1), (0.42, 0.9), (0.56, 0), (1, 0))
    p = dict(real=leap(t), hips=add(RIDE['hips'], 0, 0, -0.05 * high), board_turn=(0, -16 * push + 9 * high, 0), jaw=5 + 18 * high, ears=(0, -20 * push + 12 * landing(t)), open_l=0.9 * high - 0.6 * push, high=high)
    p.update(changes)
    return p


def grab(t):
    """The plain one: his arm goes up, the board tips and turns under him."""
    p = jump(t)
    high = p.pop('high')
    return pose(**p | dict(board_turn=add(p['board_turn'], -20 * high, 0, -15 * high)))


def spin(t):
    """A full turn."""
    p = jump(t, root_turn=(360 * float(smoothstep(0.03, 0.56, np.array(t))), 0, 0))
    high = p.pop('high')
    return pose(**p | dict(head=add(RIDE['head'], 22 * high, 0, 0), hand_l=add(RIDE['hand_l'], 0, 0.30 * high, 0.05 * high)))  # in front of him: scarf and tail fly out behind


def shuffle(t):
    """The board spins once under his feet while he hangs above it."""
    clear = key(t, (0, 0), (0.09, 0.2), (0.22, 1), (0.38, 1), (0.50, 0), (1, 0))
    p = jump(t, lift_l=0.17 * clear, lift_r=0.19 * clear, board=(0, 0, -0.05 * clear))
    p.pop('high')
    p.update(hips=add(RIDE['hips'], 0, 0, 0.10 * clear), head=add(RIDE['head'], 0, 10 * clear, 0),
             board_turn=(-360 * float(smoothstep(0.07, 0.47, np.array(t))), key(t, (0, 0), (0.07, -16), (0.2, 0), (1, 0)), 12 * sin(TAU * min(1, t / 0.5)) * clear))
    return pose(**p)


def slide(t):
    """Down on his haunches and up again, the tray leaning back beside him."""
    down = key(t, (0, 0), (0.09, 1.06), (0.18, 1), (0.50, 1), (0.66, -0.06), (0.8, 0))
    to = lambda a, b: tuple(np.array(a) + (np.array(b) - np.array(a)) * down)
    return pose(
        real=real('134_01', key(t, (0, 1.55), (0.10, 1.98), (0.50, 2.24), (0.66, 2.62), (0.8, 2.85)), 0.95),
        hips=add(RIDE['hips'], -0.03 * down, -0.05 * down, -0.09 * down), head=add(RIDE['head'], 0, -10 * down, 0), hand_l=add(RIDE['hand_l'], -0.10 * down, 0, 0.02 * down),
        foot_l=to(RIDE['foot_l'], (0.02, 0.38, -56)), foot_r=to(RIDE['foot_r'], (-0.02, -0.32, -92)),
        hand_r=to(RIDE['hand_r'], (0.56, 0.05, 0.62)), stack=2, elbow_r=to(RIDE['elbow_r'], (0.6, 0.2, -0.8)), tray_turn=to((0, 0, 0), (0, -58, 0)),  # the stack lies back, under the gantry
        board=(0, 0, -0.05 * down), board_turn=to((0, 0, 0), (-10, 0, -9)), jaw=5 + 10 * down, eyes=1 - 0.35 * down, ears=(0, -30 * down), open_l=0.7 * down,
    )


def crash(t):
    """Thrown forward off his feet, arms windmilling, then a shaken head."""
    hit = key(t, (0, 0.3), (0.05, 1), (0.16, 0.7), (0.34, 0), (1, 0))
    fly = key(t, (0, 0), (0.12, 1), (0.24, 0.5), (0.36, 0), (1, 0))
    sag = key(t, (0, 0), (0.30, 0), (0.42, 1), (0.60, 0.4), (0.78, -0.1), (0.9, 0))
    mill = TAU * 2.4 * min(t, 0.62)
    loose = key(t, (0, 0), (0.05, 1), (0.50, 1), (0.72, 0), (1, 0))
    shake = key(t, (0, 0), (0.36, 0), (0.44, 1), (0.7, 0.7), (0.88, 0)) * 26 * swing(t, 0.15)
    hand_l = np.array(RIDE['hand_l']) * (1 - loose) + np.array((-0.60, 0.10 + 0.20 * sin(mill), 0.92 + 0.24 * cos(mill))) * loose
    hand_r = np.array(RIDE['hand_r']) * (1 - loose) + np.array((0.68, -0.02 + 0.10 * sin(mill + 2.4), 0.82 + 0.14 * cos(mill + 2.4))) * loose
    return pose(
        root_turn=(18 * fly, 0, 0),
        hips=add(RIDE['hips'], 0, 0.10 * hit, 0.16 * fly - 0.12 * sag), hips_turn=add(RIDE['hips_turn'], 10 * hit, 30 * hit + 8 * sag, 12 * swing(t, 0.36) * loose),
        spine=add(RIDE['spine'], 0, 26 * hit + 6 * sag, 0), chest=add(RIDE['chest'], 0, 22 * hit + 8 * sag, -10 * swing(t, 0.36, 0.2) * loose),
        head=add(RIDE['head'], shake, -34 * hit + 12 * sag, -abs(9 * swing(t, 0.36, 0.3)) * loose),
        lift_l=0.16 * fly, lift_r=0.24 * fly, hand_l=tuple(hand_l), hand_r=tuple(hand_r), palm_l=(0, 0, -40 * loose),
        board_turn=(14 * swing(t, 0.30) * loose, -22 * fly, 20 * swing(t, 0.26) * loose), tray_turn=(0, 22 * sin(mill) * loose, 18 * cos(mill) * loose),
        jaw=5 + 26 * loose, eyes=1 - 0.93 * max(hit, 0.9 * (shake != 0) * (t < 0.72)), ears=(shake * 0.6, 26 * sag - 20 * fly), open_l=loose, open_r=loose,
    )


def deliver(t):
    """The tray goes out toward the door, then the other paw flies up and he grins back over his shoulder."""
    throw = key(t, (0, 0), (0.05, -0.3), (0.14, 1.05), (0.24, 0.9), (0.44, 0), (1, 0))
    back = key(t, (0, 0), (0.16, 0), (0.34, 1.04), (0.60, 1), (0.82, 0), (1, 0))
    now = real('134_05', key(t, (0, 1.95), (0.22, 2.18), (0.42, 2.52), (0.62, 2.62), (0.85, 2.30)), 0.85)
    now['hips_at'] = now['hop_at']
    return pose(
        real=now, chest=add(RIDE['chest'], 10 * throw - 12 * back, 8 * throw, 0), neck=add(RIDE['neck'], -26 * back, 0, 0), head=add(RIDE['head'], -56 * back, 0, 5 * back),
        hand_r=tuple(np.array(RIDE['hand_r']) + np.array((-0.02, 0.32, -0.06)) * throw + np.array((0.06, 0.04, -0.02)) * back), stack=2, tray_turn=(0, 24 * max(0, throw), 0),
        board_turn=(6 * throw, 0, 6 * back), jaw=5 + 26 * back, happy=1.0 if 0.28 < t < 0.72 else 0.0, ears=(0, -10 * throw), tail=(18 * swing(t, 0.18) * back, 0), open_l=0.9 * back,
    )


def twirl(t):
    """Sends the empty tray up spinning like a pizza, watches it, and has it back on his paw."""
    dip = key(t, (0, 0), (0.08, 1), (0.18, -0.5), (0.34, 0), (0.62, 0), (0.70, 0.9), (0.80, 0), (0.9, 0))
    up = key(t, (0, 0), (0.10, 0), (0.22, 0.6), (0.40, 1), (0.56, 0.6), (0.68, 0), (0.9, 0))
    watch = key(t, (0, 0), (0.12, 0.2), (0.24, 1), (0.56, 1), (0.74, 0), (0.9, 0))
    return pose(
        hips=add(RIDE['hips'], 0.03 * watch, 0, -0.07 * dip), hips_turn=add(RIDE['hips_turn'], -8 * watch, 6 * dip, 5 * watch),
        spine=add(RIDE['spine'], -4 * watch, 6 * dip - 5 * watch, 0), chest=add(RIDE['chest'], -8 * watch, 6 * dip - 4 * watch, -7 * watch),
        neck=add(RIDE['neck'], -12 * watch, 0, -8 * watch), head=add(RIDE['head'], -34 * watch, -8 * watch + 6 * dip, -16 * watch), stack=1,
        hand_r=tuple(np.array(RIDE['hand_r']) + np.array((0.06, 0.02, 0.30)) * watch - np.array((-0.03, 0, 0.06)) * max(0, dip)),
        tray_lift=0.42 * max(0.0, up), tray_turn=(-1080 * float(smoothstep(0.08, 0.72, np.array(t))), 7 * swing(t, 0.2) * up, 7 * swing(t, 0.2, 0.25) * up),
        hand_l=tuple(np.array(RIDE['hand_l']) + np.array((-0.16, -0.10, 0.26)) * watch), palm_l=(0, 10, -20 - 60 * watch),
        board_turn=(-5 * watch, 0, 6 * watch), jaw=5 + 20 * watch, ears=(0, -12 * watch), tail=(20 * swing(t, 0.2) * watch, 0), open_l=0.8 * watch,
    )


def whew(t, side):
    """That was close: he sways away from it and looks after it."""
    stare = key(t, (0, 0), (0.06, 0.3), (0.16, 1), (0.38, 1), (0.62, 0), (0.8, 0))
    flinch = key(t, (0, 0), (0.07, 1), (0.20, 0.7), (0.40, 0), (0.8, 0))
    take, a, b = ('134_15', 0.35, 1.45) if side < 0 else ('134_09', 0.75, 1.60)
    return ridden(RIDE, real(take, a + (b - a) * t / 0.8), much=1.3, hips=add(RIDE['hips'], -0.04 * side * flinch, 0, -0.05 * flinch), neck=add(RIDE['neck'], -20 * side * stare, 0, 0),
                  head=add(RIDE['head'], -42 * side * stare, 3 * stare, 5 * side * stare), jaw=5 + 18 * flinch, happy=1.0 if t > 0.40 else 0.0, ears=(0, 34 * flinch), tail=(0, 30 * flinch), open_l=0.9 * flinch)


def howl(t):
    """The combo is full: down into the knees, then up on the tail of the board, his nose to the moon. In profile, or nobody behind would know."""
    load = key(t, (0, 0), (0.12, 1), (0.24, -0.1), (0.4, 0), (1.15, 0))
    up = key(t, (0, 0), (0.12, 0), (0.28, 1.08), (0.38, 1), (0.88, 1), (1.05, 0), (1.15, 0))
    punch = key(t, (0, 0), (0.14, -0.4), (0.27, 1), (0.42, 0.55), (0.54, 1), (0.68, 0.55), (0.80, 1), (1.02, 0), (1.15, 0))
    shake = swing(t, 0.13) * up
    low = key(t, (0, 0), (0.10, 1), (0.46, 1), (0.66, 0.45), (0.80, 0.5), (0.90, 0.9), (1.15, 0))  # his tail, while the free arm swings up past it and comes down again
    return pose(
        hips=add(RIDE['hips'], 0, -0.10 * up, -0.14 * load + 0.03 * up), hips_turn=add(RIDE['hips_turn'], 0, 14 * load - 6 * up, 0),
        spine=add(RIDE['spine'], 8 * up, 14 * load - 5 * up, -7 * up), chest=add(RIDE['chest'], 14 * up, 12 * load - 6 * up, 1.5 * shake),
        neck=add(RIDE['neck'], 26 * up, 6 * load, 10 * up), head=add(RIDE['head'], 46 * up, 8 * load + 4 * up, 15 * up + 1.5 * shake),
        hand_l=tuple(np.array(RIDE['hand_l']) * (1 - max(0, punch)) + np.array((-0.64, 0.02, 0.98)) * max(0, punch) + np.array((0, 0, 0.3)) * min(0, punch)), elbow_l=(-0.7, -0.5, -0.3), palm_l=(0, 30 * max(0, punch), -50 * max(0, punch)),
        hand_r=tuple(np.array(RIDE['hand_r']) + np.array((0.07, 0.08, -0.05)) * up - np.array((0, 0, 0.12)) * load), stack=1,
        board_turn=(0, -17 * up + 5 * load, 2 * shake), board=(0, 0, 0.05 * up), jaw=5 + 32 * up, happy=1.0 if 0.2 < t < 1.0 else 0.0, ears=(0, -26 * up + 14 * load), tail=(24 * swing(t, 0.19) * up, -10 * up + 45 * low), open_l=-0.9 * max(0, punch),
    )


def mirrored(p):
    """The same pose with left and right changed over."""
    flip = lambda v, *signs: tuple(np.multiply(v, signs))
    out = dict(p)
    for name in ('hips_turn', 'spine', 'chest', 'neck', 'head', 'board_turn', 'root_turn', 'tray_turn'):
        out[name] = flip(p[name], -1, 1, -1)
    for name in ('hips', 'board', 'root'):
        out[name] = flip(p[name], -1, 1, 1)
    for a, b in ('lr', 'rl'):
        x, y, facing = p[f'foot_{b}']
        out[f'foot_{a}'], out[f'lift_{a}'], out[f'open_{a}'] = (-x, y, -facing), p[f'lift_{b}'], p[f'open_{b}']
        for name in ('hand', 'elbow', 'knee'):
            out[f'{name}_{a}'] = flip(p[f'{name}_{b}'], -1, 1, 1)
    out.update(toss=1 - p['toss'], flipped=False)
    return out


TOSS_FROM, TOSS_TO, SWAP_SECONDS = 0.14, 0.60, 0.8
RELEASE = (0.62, 0.02, 1.16)


def swap(t):
    """He throws the tray over his head, ducks and hops round under it, and catches it in the other paw: his own mirror image."""
    a, b = RIDE, mirrored(RIDE)
    k = float(smoothstep(0.16, 0.58, np.array(t)))
    duck = key(t, (0, 0), (0.07, 0.7), (0.15, 0.1), (0.30, 1), (0.44, 1), (0.59, 0.1), (0.67, 0.7), (0.8, 0))
    hop = key(t, (0, 0), (0.20, 0), (0.37, 1), (0.54, 0), (0.8, 0))
    near, angle = sin(math.pi * k), math.pi * k
    out = pose(a, **{name: tuple(np.array(a[name]) * (1 - k) + np.array(b[name]) * k) for name in ('hips', 'hips_turn', 'spine', 'chest', 'neck', 'head', 'knee_l', 'knee_r', 'elbow_l', 'elbow_r')})
    out['hand_r'] = key(t, (0, a['hand_r']), (0.06, add(a['hand_r'], 0, 0, -0.06)), (TOSS_FROM, RELEASE), (0.21, add(RELEASE, -0.06, 0, 0.12)), (0.50, b['hand_r']), (0.8, b['hand_r']))
    caught = mirrored(pose(hand_r=RELEASE))['hand_l']
    out['hand_l'] = key(t, (0, a['hand_l']), (0.28, a['hand_l']), (0.53, add(caught, 0.06, 0, 0.12)), (TOSS_TO, caught), (0.71, add(b['hand_l'], 0, 0, -0.05)), (0.8, b['hand_l']))
    out.update(
        # Feet change places round the middle of the board, high enough to miss each other.
        foot_l=(-0.20 * near, 0.31 * cos(angle), a['foot_l'][2] * (1 - k) + b['foot_l'][2] * k), foot_r=(0.20 * near, -0.30 * cos(angle), a['foot_r'][2] * (1 - k) + b['foot_r'][2] * k),
        lift_l=0.09 * hop, lift_r=0.09 * hop, hips=add(out['hips'], 0, 0, 0.05 * hop - 0.13 * duck), spine=add(out['spine'], 0, 8 * duck, 0), head=add(out['head'], 0, 8 * duck, 0),
        toss=min(1.0, max(0.0, (t - TOSS_FROM) / (TOSS_TO - TOSS_FROM))), flipped=t >= SWAP_SECONDS / 2 - 0.03,
        board_turn=(0, 5 * duck - 9 * hop, 8 * swing(t, 0.8) * near), jaw=5 + 18 * near, happy=1.0 if 0.24 < t < 0.7 else 0.0, ears=(0, -14 * duck), tail=(20 * swing(t, 0.4) * near, 0),
    )
    return out


def push(t):
    """One long stride to go faster: his back foot leaves the board, treads the air behind it, and comes home."""
    now = real('134_02', key(t, (0, 0.42), (1.15, 1.72)), 1.0)
    p = ridden(RIDE, now, tilt=0.5, step=1.0, jaw=8.0, ears=(0, -8), open_l=-0.5)
    return p


def surf(t):
    """Nothing in the way: arms out, rocking the board from edge to edge."""
    on = key(t, (0, 0), (0.2, 1), (0.9, 1), (1.1, 0))
    return ridden(RIDE, real('134_15', 0.30 + 1.3 * t / 1.1), much=1.6, tilt=1.3, board_turn=(0, 0, 9 * swing(t, 0.55) * on), jaw=5 + 14 * on, happy=1.0 if 0.2 < t < 0.95 else 0.0, tail=(15 * swing(t, 0.44) * on, 0), open_l=0.8 * on)


HOT = pose(FAST, hips=(0.0, -0.06, 0.365), hand_l=(-0.56, 0.02, 0.92), elbow_l=(-0.7, -0.3, -0.7), palm_l=(0, 10, -50), open_l=0.6, hand_r=(0.59, 0.04, 0.84), jaw=20.0)


def hot(t):
    """Riding with a full combo: wide turns, the free paw high, nothing can touch him."""
    return ridden(HOT, medley(t, SURF, 0.3), much=1.5, jaw=20 + 5 * swing(t, 0.7), ears=(0, -16), tail=(22 * swing(t, 0.42), -8))


STAND = pose(
    hips=(0.05, 0.0, 0.535), hips_turn=(0, 0, 5), spine=(0, -3, -4), chest=(0, -3, -6), neck=(0, 2, 2), head=(0, 2, 8),
    foot_l=(-0.29, 0.0, 14), foot_r=(0.29, -0.01, -12), knee_l=(-0.35, 1, 0), knee_r=(0.35, 1, 0),
    hand_l=(-0.42, 0.22, 0.88), elbow_l=(-0.8, -0.4, -0.3), palm_l=(0, 10, 10), hand_r=(0.47, 0.16, 1.18), elbow_r=(0.7, -0.3, -0.9),
    board_turn=(90, 0, 0), jaw=16.0,
)


IDLE = [('134_02', 1.60, 2.15, 1.4), ('134_03', 0.40, 1.60, 2.1), ('134_15', 1.40, 2.10, 1.7)]


def title(t):
    """Four seconds of showing off: weight from foot to foot, a wave, a wink, never quite still."""
    s, c, beat = swing(t, 4), swing(t, 4, 0.08), swing(t, 1, 0.1)
    wave = float(smoothstep(1.25, 1.85, np.array(t)) * smoothstep(3.55, 2.95, np.array(t)))  # up to 1 and no farther
    sway = facing(medley(t, IDLE, 0.4), 58)
    now = mix(sway, real('141_16', key(t, (0, 0.05), (1.3, 0.05), (3.5, 2.2), (4, 2.4))), 1.6 * wave)
    now['hips_at'] = sway['hips_at'] * 0.8
    now['carry_at'] = now['carry_at'] * 0.2
    return pose(
        STAND, real=now, hips=add(STAND['hips'], -0.045 + 0.03 * s, 0, -0.012), hips_turn=add(STAND['hips_turn'], 3 * s, 0, -4 + 3 * s),
        spine=add(STAND['spine'], 0, 0, 2 - 2 * c), chest=add(STAND['chest'], 0, 0, 3 - 3 * c), head=add(STAND['head'], 6 * swing(t, 4, 0.2), 0, -2 - 5 * wave),
        hand_l=(-0.42 + (0.19 * swing(t, 0.5) - 0.17) * wave, 0.12, 0.72 + 0.05 * swing(t, 0.5) * wave), palm_l=(0, 10 * wave, 10 + 20 * swing(t, 0.5, 0.2) * wave),  # out from his cheek and back
        show=wave * float(smoothstep(3.10, 2.55, np.array(t))), elbow_l=(-0.9, -0.3, -0.4),
        hand_r=add(STAND['hand_r'], 0.11, 0, 0.012 * swing(t, 2, 0.25)),
        board=(0, 0, 0.022 * swing(t, 2)), board_turn=(90 + 1.5 * c, 3 * s, 1.5 * swing(t, 2, 0.2)), root=(0, 0, 0.02 * swing(t, 2)),
        jaw=15 + 5 * beat, eyes=blink(t, 0.7, 3.55), ears=(key(t, (0, 0), (1.0, 0), (1.06, 22), (1.14, -6), (1.2, 16), (1.3, 0), (4, 0)), 3 * beat), tail=(16 * swing(t, 0.5), 0),
    )


def cheer(t):
    """Two hops and a whoop."""
    hop = abs(sin(TAU * t / 1.4))
    squat = max(0.0, 1 - hop * 3.2)
    s = swing(t, 1.4)
    shake = 0.055 * swing(t, 0.35)
    left = np.array((-0.45 - 0.05 * s + shake, 0.10, 1.34 + 0.08 * hop - 0.18 * squat))
    right = np.array((0.45 - 0.05 * s + shake, 0.10, 1.34 + 0.08 * hop - 0.18 * squat))
    return pose(
        STAND, root=(0, 0, 0.0), hips=(0.03 * s, 0, 0.545 + 0.17 * hop - 0.11 * squat), hips_turn=(7 * s, 4 * squat, 5 * s),
        spine=(0, 5 * squat - 4 * hop, -3 * s), chest=(0, 5 * squat - 5 * hop, -5 * s), neck=(0, 0, 0), head=(6 * s, 8 * squat - 8 * hop, 8 * swing(t, 1.4, 0.08)),
        lift_l=0.14 * hop, lift_r=0.14 * hop, hand_l=tuple(left), hand_r=tuple(right), elbow_l=(-1, 0.2, -0.3), elbow_r=(1, 0.2, -0.3),
        palm_l=(0, 0, 14 * swing(t, 0.35)), show=1.0, board=(0, 0, -0.03 * squat), board_turn=(90, 3 * s, 0), tray=0.0,
        jaw=22 + 8 * hop, happy=1.0, ears=(0, -20 * hop + 16 * squat), tail=(24 * swing(t, 0.35), 0),
    )


def sorry(t):
    """A bad night: ears down, one paw behind his head."""
    s, sigh = swing(t, 3), swing(t, 3, 0.2)
    busy = float(smoothstep(0.5, 0.7, np.array(t % 3)) * smoothstep(2.0, 1.8, np.array(t % 3)))
    scratch = 0.022 * swing(t, 0.3) * busy
    return pose(
        STAND, hips=(0.04 * s, -0.01, 0.51 + 0.008 * sigh), hips_turn=(0, 2, 4 * s), spine=(0, 6 - 2 * sigh, -2 * s), chest=(0, 7 - 3 * sigh, -3 * s), neck=(0, -4, 0),
        head=(-12 + 5 * s, -5 + 4 * sigh, 11), hand_l=(-0.35 - 0.03 * s, 0.10 + 0.03 * sigh, 0.60 + 0.02 * sigh), palm_l=(0, 9 * sigh, 14 + 7 * s), open_l=-0.35 + 0.35 * swing(t, 1.5), hand_r=(0.40, -0.16 + scratch, 1.34), elbow_r=(1, -0.1, 0.1), open_r=busy * (0.9 * swing(t, 0.3, 0.2) - 0.3),
        tray=0.0, jaw=8.0, eyes=min(0.72, blink(t, 1.0, 2.5)), ears=(0, 44), board_turn=(90, 2 * s, 0), board=(0, 0, 0.01 * sigh), tail=(5 * s, 26),
    )


CLIPS = {  # name: (choreography, seconds, loops)
    'ride': (ride, length(CRUISE), True), 'fast': (fast, length(HURRY, 0.3), True),
    'left': (lambda t: swerve(t, -1), 0.5, False), 'right': (lambda t: swerve(t, 1), 0.5, False),
    'grab': (grab, 0.95, False), 'spin': (spin, 0.95, False), 'shuffle': (shuffle, 0.95, False),
    'slide': (slide, 0.8, False), 'crash': (crash, 0.9, False), 'deliver': (deliver, 0.85, False),
    'twirl': (twirl, 0.9, False), 'whewL': (lambda t: whew(t, -1), 0.8, False), 'whewR': (lambda t: whew(t, 1), 0.8, False),
    'howl': (howl, 1.15, False), 'swap': (swap, SWAP_SECONDS, False), 'push': (push, 1.15, False), 'surf': (surf, 1.1, False), 'hot': (hot, length(SURF, 0.3), True),
    'title': (title, 4.0, True), 'cheer': (cheer, 1.4, True), 'sorry': (sorry, 3.0, True),
}


# ---- nothing may run through his head ----

TRAY_SIZE = 0.82  # the tray was made for five boxes side by side; one stack needs less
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


# His jacket, shorts, thighs, knees and shoes, for whatever his arms and the tray must go round. The shoulders are left out: arms grow there.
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


TURNS = np.linspace(0, TAU, 20, endpoint=False)
DISC = np.concatenate([np.stack([np.cos(TURNS) * r, np.sin(TURNS) * r, 0 * TURNS], axis=1) for r in (0.10, 0.20, 0.34 * TRAY_SIZE)])
STACK = np.array([(x, y, z) for x in (-0.13, 0.13) for y in (-0.13, 0.13) for z in (0.1, 0.3, 0.5, 0.7)])  # as far up as his head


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


def palm_up(base):
    return base @ yaw(-30) @ roll(-122)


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
ELBOW = 2  # degrees above the tray's plane, seen from the wrist


def at_wrist(forearm, hand, side):
    """The hand as near to that as a wrist allows, and how far the arm must turn with it."""
    axis = norm(AT[f'hand{side}'][0] - AT[f'arm{side}2'][0])
    way, bent, spin = swing_twist(forearm.T @ hand, axis)
    if bent > WRIST * 0.6:
        bent = WRIST * 0.6 + WRIST * 0.4 * math.tanh((bent - WRIST * 0.6) / (WRIST * 0.8))
    return forearm @ about(way, bent) @ about(axis, spin), spin


def tipped(p, base, fore):
    """How the tray leans with the arm: an elbow that comes up beside it tips it over, or the sleeve would cut through its rim."""
    level, along = base @ turn(*p['tray_turn']), norm(fore)
    above = math.degrees(math.asin(np.clip(along @ level[:, 2], -1, 1))) - ELBOW
    return about(norm(np.cross(along, level[:, 2])), 5 * math.log1p(math.exp(above / 5))) if above > -30 else np.eye(3)


def under_tray(p, base, tip):
    """The paw leans with the tray it holds up."""
    return tip @ base @ turn(0, *p['tray_turn'][1:]) @ palm_up(np.eye(3))


def underside(far):
    """How high the tray's bottom is, that far from its middle: it stands on a small round foot."""
    return -0.021 + 0.021 * smoothstep(0.090, 0.104, far)


def tray_on(p, base, wrist, hand, tip=np.eye(3)):
    """The tray lies on the paw: as high as whatever stands highest under it, paw, knuckles or fingertips."""
    up = hand @ norm(AT['handR'][1] - AT['handR'][0])
    flat = tip @ base @ turn(*p['tray_turn'])
    held = (HELD[:, :3] @ hand.T - up * 0.164) @ flat
    high = held[:, 2] + HELD[:, 3] - underside(np.linalg.norm(held[:, :2], axis=1) - 0.015)
    high = 0.003 * np.log(np.exp(high / 0.003).sum())
    return flat, wrist + up * 0.164 + flat[:, 2] * high + base @ vec(0, 0, p['tray_lift'])


# How far each finger is curled into the palm, in degrees: at ease, spread wide, and under the tray, which stands on their tips.
FINGERS = dict(index=(18, -8, 6, 1), middle=(26, -6, 4, 0), ring=(34, -8, 6, -1), thumb=(14, -6, 0, 1.2))


def finger(name, S):
    """Where a finger ends, seen from its knuckle, and the axle it closes on."""
    a, b = AT[f'hand{S}']
    axis, inward = norm(b - a), palm_side(S)
    out, across, bow = dict(index=(0.122, 0.060, 0.012), middle=(0.138, 0, 0.012), ring=(0.122, -0.060, 0.012), thumb=(0.080, 0.106, 0.022))[name]
    return a + axis * out + vec(0, across, 0) + inward * bow - AT[name + S][0], np.cross(axis, inward)


def propped():
    """What of the right paw can bear a tray, seen from the wrist: x, y, z and thickness. The fingers half bent, so they can still give."""
    a, b = AT['handR']
    axis = norm(b - a)
    solid = [(axis * out + vec(0, across, 0), r) for out, across, r in ((-0.04, 0, 0.070), (0.0, 0, 0.056), (0.050, 0, 0.072), (0.080, 0.042, 0.032), (0.080, 0, 0.032), (0.080, -0.042, 0.032), (0.030, 0.055, 0.030))]
    for name in FINGERS:
        tip, axle = finger(name, 'R')
        solid.append((AT[name + 'R'][0] - a + about(axle, 26) @ tip, 0.031))
    return np.array([(*at, r) for at, r in solid])


def touching(R, X, name, S, turned):
    """How far a finger must close to have its tip against the bottom of the tray."""
    tip, axle = finger(name, S)
    curls = np.arange(75, -31, -3.0)
    flat, knuckle = R['tray'], X[f'hand{S}'] + R[f'hand{S}'] @ (AT[name + S][0] - AT[f'hand{S}'][0]) - X['tray']
    tips = np.array([(knuckle + turned @ about(axle, c) @ tip) @ flat for c in curls])
    over = tips[:, 2] + 0.031 - underside(np.linalg.norm(tips[:, :2], axis=1) - 0.015)
    if (over >= 0).any() and over[0] < 0:
        k = int(np.argmax(over >= 0))
        return curls[k - 1] - 3.0 * over[k - 1] / (over[k - 1] - over[k])
    return 75.0 if over[0] >= 0 else float(curls[np.argmax(over)])


def fingers(R, base, S, open_, grip, trail, roll, X=None):
    """Rotations of one paw's fingers. trail: how fast the paw moved a moment ago, finger by finger; what is limp stays behind."""
    hand, inward = R[f'hand{S}'], palm_side(S)
    axis = norm(AT[f'hand{S}'][1] - AT[f'hand{S}'][0])
    closes, spreads = np.cross(axis, inward), np.cross(axis, vec(0, 1, 0))
    palm = base.T @ hand @ inward
    for i, (name, (ease, wide, under, aside)) in enumerate(FINGERS.items()):
        splay = (3 + 12 * max(0.0, open_) + 4 * math.tanh(np.linalg.norm(trail[i]))) * (1 - grip) + 17 * grip
        spread = hand @ about(spreads, splay * aside)
        if X and grip and name != 'thumb':
            under = touching(R, X, name, S, spread) + 3 + 0.6 * roll[i]  # they take turns to give a little
        curl = (ease + (wide - ease) * open_ - 28 * math.tanh((trail[i] @ palm) * 0.75)) * (1 - grip) + under * grip
        yield name + S, spread @ about(closes, min(78.0, max(-30.0, curl)))


HELD = propped()


def left_right(m):
    return m * np.array([[1, -1, -1], [-1, 1, 1], [-1, 1, 1]])


def between(a, b, k):
    """A rotation `k` of the way from a to b."""
    u, _s, v = np.linalg.svd(a * (1 - k) + b * k)
    return u @ v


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
    moved = dict.fromkeys('LR', np.zeros(3))
    if now:  # everything he does is told in the directions of the ride, so it goes on from outside
        shoulders = lambda: {side: X['chest'] + R['chest'] @ (AT[f'arm{side}1'][0] - AT['chest'][0]) for side in 'LR'}
        before, plain = shoulders(), {name: R[name] for name in ('hips', 'spine', 'chest', 'neck', 'head')}
        # Toward the tray he leans less: his head would push it off his paw.
        now = {n: v * (1, min(1.0, {'head': 0.10, 'neck': 0.08}.get(n, 0.35) / max(v[1], 1e-6)), 1) if n in plain and v[1] > 0 else v for n, v in now.items()}
        for name, r in plain.items():
            hang(name, base @ rotation(now[name]) @ base.T @ r, X['hips'] + base @ now['hips_at'] if name == 'hips' else None)
        # A man in a crouch throws his head far back. Wonton has a big head and hardly a neck: past a point he looks up with his eyes.
        up = R['chest'].T @ R['head'][:, 2]
        back = math.degrees(math.atan2(-up[1], up[2]))
        if back > 17:
            over = back - 17 - 9 * math.tanh((back - 17) / 9)
            for name, share in (('neck', 0.5), ('head', 1.0)):
                hang(name, R['chest'] @ pitch(over * share) @ R['chest'].T @ R[name])
        moved = {side: x - before[side] for side, x in shoulders().items()}
    hang('jaw', R['head'] @ pitch(p['jaw'] - AJAR))
    for side in 'LR':
        hang(f'eye{side}', R['head'])
        hang(f'happy{side}', R['head'])
        s = -1 if side == 'L' else 1
        flick, droop = p['ears']
        hang(f'ear{side}1', R['head'] @ roll(s * (droop * 0.9) + flick * (0.4 if s < 0 else 0.15)) @ pitch(-droop * 0.35))
        hang(f'ear{side}2', R[f'ear{side}1'] @ roll(s * droop * 0.7 + flick * 0.4))
    for i in (1, 2, 3):
        hang(f'scarf{i}', R['chest'] @ yaw(20) if i == 1 else R[f'scarf{i - 1}'])  # clear of the tail
    wag, drop = p['tail']
    for i in (1, 2, 3, 4):
        parent = 'hips' if i == 1 else f'tail{i - 1}'
        hang(f'tail{i}', R[parent] @ yaw(wag * (0.6 if i == 1 else 0.45)) @ pitch(-drop * 0.8 - (36 if i == 1 else 0)))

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
        ankle0, sole0 = AT[f'foot{S}'][0], vec(AT[f'foot{S}'][0][0], 0.04, 0.0)
        ankle = sole + foot @ (ankle0 - sole0)
        limb(f'leg{S}1', f'leg{S}2', f'foot{S}', ankle, base @ np.array(p[f'knee_{side}'], float), vec(0, 1, 0))
        hang(f'foot{S}', foot)

    found = p['found'] = {}  # where each arm ended up, for steady() to smooth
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

    for side in 'lr':
        S = side.upper()
        hand = X['root'] + base @ np.array(p[f'hand_{side}'], float)
        pole = base @ np.array(p[f'elbow_{side}'], float)
        if now and side == 'l':
            hand = base.T @ (hand + moved['L'] + base @ now['arm_at'] - X['root'])
            # A man's arm hangs along his side; Wonton is wider than his shoulders, and his cheeks are wider still.
            side_ = -key(float(hand[2]), (0.2, 0.44), (0.5, 0.44), (0.9, 0.47), (1.15, 0.56), (1.6, 0.56))
            over = max(0.0, hand[0] - side_)
            hand[0] -= over * 0.9
            hand = X['root'] + base @ hand
            pole = norm(pole) + base @ now['elbow_at'] * 4
        elif now:  # he keeps the tray quieter than himself
            hand = hand + np.clip(moved['R'] * (0.6, 0.6, 0.35) + base @ now['carry_at'] * (0.12, 0.12, 0.10), -0.10, 0.10)
        pole = norm(pole)
        sunk = 0.0
        if S in told:
            hand, pole = X['root'] + base @ told[S][0], base @ told[S][1]
        for _ in range(24):
            wrist = limb(f'arm{S}1', f'arm{S}2', f'hand{S}', hand, pole, vec(0, -1, 0))
            if S in told:
                break
            elbow = X[f'arm{S}2']
            way = out_of_head(np.array([elbow + (wrist - elbow) * t for t in (0.0, 0.3, 0.65, 1.0, 1.3)]), R, X, 0.085)
            if side == 'r' and p['tray'] > 0.5 and not 0 < p['toss'] < 1:
                tip = tipped(p, base, elbow - wrist)
                flat, middle = tray_on(p, base, wrist, at_wrist(R['armR2'], under_tray(p, base, tip), 'R')[0], tip)
                level = out_of_head(middle + np.concatenate([DISC, STACK[STACK[:, 2] < p['stack'] * 0.262 - 0.1]]) @ flat.T, R, X, 0.040, level=True)
                aside = out_of(TORSO + LIMBS, middle + DISC @ flat.T, R, X, 0.02, level=True)
                way = max(way, level, aside, key=np.linalg.norm)
                # The arm belongs under the tray, never across it.
                local = (elbow + (wrist - elbow) * np.array([[0.0], [0.35], [0.6]]) - middle) @ flat
                over = np.where(np.linalg.norm(local[:, :2], axis=1) < 0.34 * TRAY_SIZE + 0.06, local[:, 2] + 0.075, 0).max()
                if over > 0:
                    pole = norm(pole - flat[:, 2] * min(0.5, over * 4))
            fore = np.array([elbow + (wrist - elbow) * t for t in (0.25, 0.5, 0.75, 1.0, 1.2, 1.4)])
            way = max(way, out_of(TORSO, fore, R, X, 0.075), out_of(LIMBS, fore, R, X, 0.07), key=np.linalg.norm)
            if not way.any():
                break
            pole = norm(pole + way * 2.5)  # the elbow swings clear along with the hand
            # Out of reach, the hand cannot go further that way: it sinks, and the arm swings wide.
            short = max(0.0, np.linalg.norm(hand + way - X[f'arm{S}1']) - 0.500)
            sink = min(short * 0.5, 0.12 - sunk)
            sunk += sink
            hand = wrist + way - vec(0, 0, sink)
        line = norm(wrist - X[f'arm{S}1'])
        found[S] = base.T @ (wrist - X['root']), base.T @ (pole - line * (pole @ line))
        fore = R[f'arm{S}2']
        if side == 'r' and p['tray'] > 0.5:
            tip = tipped(p, base, X['armR2'] - wrist)
            paw = under_tray(p, base, tip)
        else:
            paw = fore @ turn(*p['palm_l']) if side == 'l' else fore
            if 'drag' in p:  # a loose wrist: the paw hangs behind wherever the arm goes
                point = base.T @ paw @ norm(AT[f'hand{S}'][1] - AT[f'hand{S}'][0])
                behind = np.cross(point, -p['drag'][S][0]) * 24
                far = np.linalg.norm(behind)
                paw = base @ rotation(norm(behind) * math.radians(36 * math.tanh(far / 36))) @ base.T @ paw
            if p['show']:  # the palm turned to whoever is looking
                axis = fore @ norm(AT[f'hand{S}'][0] - AT[f'arm{S}2'][0])
                palm, to = fore @ palm_side(S), base @ vec(0, 1, 0)
                to = norm(to - axis * (to @ axis))
                spin = math.degrees(math.atan2(np.cross(palm, to) @ axis, palm @ to))
                spin = (spin - 60) % 360 - 300 if side == 'l' else (spin + 60) % 360 - 60  # always round the same way
                paw = about(axis, spin * p['show']) @ paw
        turn_arm(S, paw, told[S][2] if S in told else None)
    grip, borne = dict(L=0.0, R=float(p['tray'] > 0.5)), True
    if 0 < p['toss'] < 1:
        # In the air: straight up, across over his ears, and down. The paw that threw it relaxes, the other opens for it.
        u = p['toss']
        open_ = float(smoothstep(0.0, 0.5, np.array(u)))
        yaw_, bow, lean = p['palm_l']
        turn_arm('R', between(R['handR'], R['armR2'] @ turn(-yaw_, bow, -lean), open_))
        turn_arm('L', between(R['handL'], left_right(palm_up(np.eye(3))), open_))
        grip, borne = dict(L=open_, R=1 - open_), False
        flat, start = tray_on(p, base, X['root'] + base @ np.array(RELEASE), palm_up(base))
        across = float(smoothstep(0.17, 0.83, np.array(u)))
        hang('tray', flat @ yaw(360 * u), start * (1 - 2 * across, 1, 1) + vec(0, 0, 0.62 * (1 - abs(2 * u - 1) ** 3)))
    elif p['tray'] > 0.5:
        hang('tray', *tray_on(p, base, X['handR'], R['handR'], tip))
    else:
        hang('tray', base, X['handR'])
    lying = {**X, 'tray': X['tray'] - base @ vec(0, 0, p['tray_lift'])}  # his fingers wait where it will land
    for S in 'LR':
        drag = p['drag'][S] if 'drag' in p else np.zeros((5, 3))
        for name, turned in fingers(R, base, S, max(p[f'open_{S.lower()}'], p['show']), grip[S], drag[1:], p.get('roll', np.zeros(4)), lying if borne else None):
            hang(name, turned)
    return R, X


def sizes(p):
    out = np.ones(len(BONES))
    out[BONE['tray']] = TRAY_SIZE if p['tray'] > 0.5 else 0.0
    for side in 'LR':
        shut = p['happy'] > 0.5 or p['eyes'] < 0.5
        out[BONE[f'eye{side}']] = 0.0 if shut else 1.0
        out[BONE[f'happy{side}']] = 1.0 if shut else 0.0
    return out


PARTNER = [BONE[name[:-2] + 'LR'[name[-2] == 'L'] + name[-1]] if name[-1] in '12' and name[-2] in 'LR' else BONE[name[:-1] + 'LR'[name[-1] == 'L']] if name[-1] in 'LR' else i for i, (name, *_rest) in enumerate(BONES)]


def other_way(R, X):
    """The whole pup as in a mirror, for riding with the tray in his left paw."""
    names = [name for name, *_rest in BONES]
    turned = {name: left_right(R[names[PARTNER[i]]]) for i, name in enumerate(names)}
    placed = {name: X[names[PARTNER[i]]] * (-1, 1, 1) for i, name in enumerate(names)}
    for name, parent, *_rest in BONES:  # the scarf's knot stays where it is sewn
        if name.startswith('scarf'):
            placed[name] = placed[parent] + turned[parent] @ (AT[name][0] - AT[parent][0])
    return turned, placed


def solve_either(p):
    if not p['flipped']:
        return solve(p)
    turned = mirrored(p)
    out = other_way(*solve(turned))
    p['found'] = turned['found']
    return out


# Nothing in a body arrives together: the hips lead, and what hangs on them follows, the farther out the later. Seconds.
LATE = dict(spine=0.012, chest=0.026, neck=0.036, head=0.050, hand_r=0.020, hand_l=0.045, palm_l=0.075, ears=0.05, tail=0.06)
# In the game every bone here is on a spring of its own (radians a second), so that no move ever starts, ends or blends with a jolt.
LOOSE = dict(hips=46, spine=42, chest=36, neck=32, head=27, armL1=34, armL2=30, handL=26, armR1=38, armR2=36, handR=34)
LOOSE.update({name + side: pull for name, pull in dict(index=26, middle=23, ring=20, thumb=24).items() for side in 'LR'})
SWINGING = [  # chain, stiffness, damping, how much the wind takes it, weight
    (('earL1', 'earL2'), 260, 13, 0.10, 0.3), (('earR1', 'earR2'), 260, 13, 0.10, 0.3),
    (('tail1', 'tail2', 'tail3', 'tail4'), 150, 9, 0.12, 0.4), (('scarf1', 'scarf2', 'scarf3'), 46, 5, 1.0, 1.1),
]


def late(name):
    """The clip with every part of him that little bit behind the hips."""
    move, seconds, loops = CLIPS[name]

    def moved(t):
        p = move(t)
        for part, lag in LATE.items():
            if name == 'swap' and 'hand' in part or 'real' in p and part not in ('ears', 'tail'):
                continue  # a throw and a catch are to the frame, and a real body needs no help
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
    n, other = len(poses), dict(L='R', R='L')
    mirror = np.array([-1.0, 1, 1])
    late_by = (0.3, 1.0, 1.5, 2.0, 1.0)  # frames: wrist, index, middle, ring, thumb
    speeds = {}
    for S in 'LR':
        place = np.array([p['found'][other[S]][0] * mirror if p['flipped'] else p['found'][S][0] for p in poses])
        ends = (place[[-2]], place[[1]]) if loops else (place[[0]], place[[-1]])
        speed = smooth(np.gradient(np.concatenate([ends[0], place, ends[1]]), axis=0)[1:-1] * FPS, loops, 1.0)
        at = np.arange(n)[:, None] - np.array(late_by)
        at = at % (n - 1) if loops else np.maximum(at, 0)
        low = np.minimum(at.astype(int), n - 2)
        speeds[S] = speed[low] + (speed[low + 1] - speed[low]) * (at - low)[..., None]
    rolls = max(1, round((n - 1) / FPS / 0.8))
    for i, p in enumerate(poses):
        p['drag'] = {S: speeds[other[S]][i] * mirror if p['flipped'] else speeds[S][i] for S in 'LR'}
        p['roll'] = np.array([5 * sin(TAU * (rolls * i / (n - 1) - lag)) for lag in (0, 0.18, 0.36, 0.6)])  # the tray is balanced, all the time


STEADY = dict(title=1.7, ride=1.8, right=1.6)  # frames


def steady(name, poses, loops):
    """Every moment dodges head and tray on its own, so two in a row may dodge differently: the arms are smoothed along the clip."""
    width = STEADY.get(name, 1.2)
    for p in poses:
        solve_either(p)
    if name == 'swap':  # hand to hand, to the frame
        return trailing(poses, loops)
    paths = {S: [smooth(np.array([p['found'][S][k] for p in poses]), loops, width) for k in (0, 1)] for S in 'LR'}
    for i, p in enumerate(poses):
        p['arms'] = {S: (*[track[i] for track in paths[S]], None) for S in 'LR'}
        solve_either(p)
    spins = {S: smooth(unbroken(np.array([p['found'][S][2] for p in poses])), loops, width) for S in 'LR'}
    for i, p in enumerate(poses):
        p['arms'] = {S: (*p['arms'][S][:2], spins[S][i]) for S in 'LR'}
    trailing(poses, loops)


def record(name, mirror=False):
    _move, seconds, loops = CLIPS[name]
    move = late(name)
    count = round(seconds * FPS) + 1
    turns, places, scales = [], [], []
    poses = [move(min(i / FPS, seconds) if not loops else (i / FPS) % seconds) for i in range(count)]
    steady(name, poses, loops)
    for p in poses:
        R, X = other_way(*solve_either(p)) if mirror else solve_either(p)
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
        local_x += [R['root'].T @ (X[hand] - X['root']) for hand in HOLDING]
        places.append(np.array(local_x))
        scales.append(sizes(p))
    return np.array(turns), np.array(places), np.array(scales)


# His face for the game, seen from his neck: head, cheek and muzzle, each its middle and half size, with room for a thumb.
FACE = [((0, 0.022, 0.246), (0.43, 0.384, 0.366)), ((0.23, 0.05, 0.17), (0.225, 0.225, 0.18)), ((0, 0.36, 0.19), (0.19, 0.19, 0.16))]
TIPS = [(name, *(AT[name + 'R'][1] - AT[name + 'R'][0]).round(4).tolist()) for name in ('thumb', 'index', 'ring')] * 2  # from joint to fingertip; gone over twice

MOVING = ['root', 'board', 'hips', 'tray']
HOLDING = ['handL', 'handR']  # as seen from the root like the tray, so the game can keep it on the paw when it blends clips
SCALED = ['eyeL', 'eyeR', 'happyL', 'happyR', 'tray']


def main():
    studio.fresh_scene(24)
    pack = studio.Pack()
    pack.info.update(fps=FPS, moving=[BONE[n] for n in MOVING] + HOLDING, scaled=[BONE[n] for n in SCALED], loose=[LOOSE.get(name, 0) for name, *_ in BONES], swinging=SWINGING, face=FACE, tips=TIPS, clips={})
    turns, places, scales, at = [], [], [], 0
    clips = {}
    # Every clip but the title's twice. What leans left leans right in the mirror, so those two change names.
    names = [(name, name, False) for name in CLIPS]
    names += [(name, {'left': 'right', 'right': 'left', 'whewL': 'whewR', 'whewR': 'whewL'}.get(name, name) + "'", True) for name in CLIPS if name != 'title']
    for source, name, mirror in names:
        _move, seconds, loops = CLIPS[source]
        q, x, s = record(source, mirror)
        clips[name] = (q, x, s)
        pack.info['clips'][name] = {'at': at, 'frames': len(q), 'seconds': seconds, 'loops': loops}
        turns.append(q)
        places.append(x[:, [BONE[n] for n in MOVING] + [len(BONES), len(BONES) + 1]])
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
            loops = CLIPS.get(name.rstrip("'"), (0, 0, False))[2]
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
