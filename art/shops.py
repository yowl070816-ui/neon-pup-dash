"""Six buildings for the delivery round, modelled in full and lit by their own signs.

A plot is 10 m along the street (y) and the street lies toward -x: pavement to x = -2.4, then the road.
Run one shop: blender -b --factory-startup -P art/shops.py -- 0
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
from kit import SLOT, Kit, frame, moving
from paint import MATERIALS, flat, grime, metal, plain
from sculpt import blend, curve, fbm, noise, rgb, smoothstep, vec
from studio import step

PLOT = 10.0
FLOOR = 0.15
COLORS, LIGHTS = 2048, 1024
STREET, BACK = vec(-1, 0, 0), vec(1, 0, 0)
AHEAD, UP = vec(0, 1, 0), vec(0, 0, 1)
LEFT = vec(0, -1, 0)  # the reader's right, when they face a shop front


# ---- things a street is full of ----

def pane(kit, at, u0, v0, u1, v1, depth, mat, **rest):
    kit.quad(at(u0, v0, depth), at(u1, v0, depth), at(u1, v1, depth), at(u0, v1, depth), mat, **rest)


def upper_floors(kit, wall, low, high, trim='frame', lit=0.55, columns=3, balcony=0.35, ledge=True):
    """Homes over the shop: recessed windows with frames and sills, balconies, air conditioners, washing."""
    rng = kit.rng
    floors = max(1, round((high - low) / 3.0))
    tall = (high - low) / floors
    holes, wide = [], PLOT / columns
    for f in range(floors):
        for c in range(columns):
            w = rng.uniform(1.35, 1.9)
            u = wide * (c + 0.5) - w / 2
            holes.append((u, f * tall + 0.95, u + w, f * tall + 2.45))
    # Seen from the street, "right" along a shop front runs toward -y.
    at = kit.wall((0, PLOT, low), LEFT, UP, PLOT, high - low, holes, 0.22, wall, share=0.8)
    for u0, v0, u1, v1 in holes:
        on = rng.random() < lit
        seed = rng.random()
        pane(kit, at, u0, v0, u1, v1, 0.20, 'window' if on else 'glass', glow=('warm', rng.uniform(0.35, 0.9)) if on else None, seed=seed, share=0.7)
        y0, y1, z0, z1 = PLOT - u1, PLOT - u0, low + v0, low + v1
        for y in (y0, (y0 + y1) / 2 - 0.02, y1 - 0.05):
            kit.box((0.10, y, z0), (0.17, y + 0.05, z1), trim, skip='XzZ', share=0.4)
        kit.box((0.10, y0, (z0 + z1) / 2 + 0.2), (0.16, y1, (z0 + z1) / 2 + 0.25), trim, skip='XyY', share=0.4)
        kit.box((-0.10, y0 - 0.08, z0 - 0.09), (0.05, y1 + 0.08, z0), 'grey concrete', skip='X', share=0.5)
        # Only where nothing else hangs already: signs and pipes come first.
        kind = rng.random()
        if kind < balcony and kit.free((-0.95, y0 - 0.32, z0 - 1.0), (0, y1 + 0.32, z0 + 0.7)):
            kit.box((-0.75, y0 - 0.25, z0 - 0.98), (0.0, y1 + 0.25, z0 - 0.86), 'grey concrete', bevel=0.02, skip='X', share=0.6)
            rail(kit, y0 - 0.22, y1 + 0.22, z0 - 0.86, -0.70)
            spots = rng.permutation(3)[:rng.integers(1, 4)]
            for k in spots:
                plant(kit, (-0.36, y0 + (y1 - y0) * (k + 0.5) / 3, z0 - 0.86), rng.uniform(0.18, 0.24))
            if rng.random() < 0.6 and kit.free((-0.72, y0 - 0.15, z1 - 0.9), (-0.55, y1 + 0.15, z1)):
                washing(kit, y0 - 0.1, y1 + 0.1, z1 - 0.1, -0.62)
            continue
        side = y0 + rng.uniform(-0.2, 0.5)
        if kind < 0.77 and kit.free((-0.46, side - 0.04, z0 - 0.84), (0, side + 1.05, z0 - 0.11)):
            cooler(kit, side, z0 - 0.75)
        elif kind > 0.62 and kit.free((-0.6, y0 - 0.12, z1 - 0.3), (0, y1 + 0.12, z1 + 0.2)):
            shade_over(kit, y0 - 0.1, y1 + 0.1, z1 + 0.18, 0.55)
    if ledge:
        for f in range(1, floors):
            kit.box((-0.09, 0, low + f * tall - 0.06), (0.0, PLOT, low + f * tall + 0.08), wall, skip='XyY', share=0.5)


def rail(kit, y0, y1, z, x, tall=0.85):
    for h in (0.05, tall):
        kit.tube([(0, y0, z + h), (x, y0, z + h), (x, y1, z + h), (0, y1, z + h)], 0.022, 'iron', 4, share=0.3)
    for y in np.arange(y0 + 0.1, y1, 0.16):
        kit.box((x - 0.008, y - 0.008, z), (x + 0.008, y + 0.008, z + tall), 'iron', skip='zZX', share=0.12)


def plant(kit, at, size):
    x, y, z = at
    kit.lathe([(size * 0.32, 0), (size * 0.46, size * 0.62), (size * 0.38, size * 0.62)], at, 'clay pot', 8, share=0.4)
    for _ in range(9):
        turn, out = kit.rng.uniform(0, math.tau), kit.rng.uniform(0.3, 1.0)
        tip = vec(x + math.cos(turn) * size * out, y + math.sin(turn) * size * out, z + size * (1.9 - 0.6 * out))
        root = vec(x, y, z + size * 0.55)
        across = vec(-math.sin(turn), math.cos(turn), 0) * size * 0.2
        middle = (root + tip) / 2 + UP * size * 0.25
        for flip in (1, -1):
            kit.quad(root, middle + across * flip, tip, middle - across * flip, 'leaf', share=0.25)


def washing(kit, y0, y1, z, x):
    kit.tube([(x, y0, z), (x, y1, z)], 0.015, 'steel', 4, share=0.2)
    y = y0 + 0.08
    while y < y1 - 0.3:
        w, h = kit.rng.uniform(0.25, 0.42), kit.rng.uniform(0.4, 0.75)
        seed = kit.rng.random()
        sway = kit.rng.uniform(-0.05, 0.05)
        blows = moving('cloth', [(0, 0), (1, 0), (1, 1), (0, 1)], seed)
        kit.quad((x, y, z), (x, y + w, z), (x + sway, y + w * 0.96, z - h), (x + sway, y + w * 0.04, z - h), 'laundry', seed=seed, share=0.5, move=blows)
        kit.quad((x, y + w, z), (x, y, z), (x + sway, y + w * 0.04, z - h), (x + sway, y + w * 0.96, z - h), 'laundry', seed=seed, share=0.5, move=blows)
        y += w + 0.06


def cooler(kit, y, z, x=0.0):
    """An air conditioner on its brackets, with a grille, a fan and a hose."""
    kit.box((x - 0.42, y, z), (x - 0.06, y + 0.85, z + 0.6), 'machine', bevel=0.025, share=0.7)
    kit.lathe([(0.23, 0.0), (0.25, 0.02), (0.23, 0.03), (0.21, 0.01), (0.05, -0.01), (0.0, 0.02)], (x - 0.425, y + 0.33, z + 0.3), 'iron', 14, axis=(-1, 0, 0), share=0.5)
    ring = [(x - 0.452, y + 0.33 + a * 0.205, z + 0.3 + b * 0.205) for a, b in ((1, -1), (-1, -1), (-1, 1), (1, 1))]
    kit.quad(*ring, 'fan', share=0.1, move=moving('fan', [(0, 0), (1, 0), (1, 1), (0, 1)], kit.rng.random()))
    for k in range(5):
        kit.box((x - 0.43, y + 0.63, z + 0.12 + k * 0.085), (x - 0.42, y + 0.80, z + 0.15 + k * 0.085), 'iron', skip='X', share=0.2)
    for side in (0.12, 0.7):
        kit.box((x - 0.42, y + side, z - 0.05), (x, y + side + 0.04, z), 'iron', share=0.2)
    kit.tube(curve([(x - 0.2, y + 0.85, z + 0.2), (x - 0.15, y + 1.0, z + 0.05), (x - 0.03, y + 0.99, z - 0.3), (x - 0.03, y + 0.98, z - 0.6)], 7), 0.022, 'pipe', 5, share=0.2)


def shade_over(kit, y0, y1, z, out, mat='mint awning', drop=0.28):
    rows = [(0, z), (-out * 0.5, z - drop * 0.35), (-out, z - drop)]
    for (xa, za), (xb, zb) in zip(rows[:-1], rows[1:]):
        kit.quad((xa, y1, za), (xb, y1, zb), (xb, y0, zb), (xa, y0, za), mat, share=0.7)
        kit.quad((xa, y0, za - 0.012), (xb, y0, zb - 0.012), (xb, y1, zb - 0.012), (xa, y1, za - 0.012), mat, share=0.4)
    x, z = rows[-1]
    n = max(3, round((y1 - y0) / 0.21))
    for i in range(n):  # a scalloped edge
        a, b = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
        m, low = (a + b) / 2, z - 0.17
        ring = [(x, b, z), (x, b, z - 0.09), (x, m + (b - m) * 0.6, z - 0.15), (x, m, low), (x, a + (m - a) * 0.4, z - 0.15), (x, a, z - 0.09), (x, a, z)]
        seed = kit.rng.random()
        blows = moving('cloth', [(0, 0), (0, 0.3), (0, 0.5), (0, 0.6), (0, 0.5), (0, 0.3), (0, 0)], i / n)
        kit.add(ring, [tuple(range(7))], mat, share=0.7, seed=seed, move=blows)
        kit.add(ring, [tuple(range(6, -1, -1))], mat, share=0.4, seed=seed, move=blows)


def awning(kit, y0, y1, z, out, mat, drop=0.75):
    shade_over(kit, y0, y1, z, out, mat, drop)
    for y in (y0 + 0.05, y1 - 0.05):
        kit.tube([(0, y, z - drop - 0.05), (-out, y, z - drop)], 0.02, 'steel', 5, share=0.3)


def pipes(kit, y, low, high):
    for k in range(kit.rng.integers(1, 4)):
        r = kit.rng.uniform(0.035, 0.07)
        x = -0.03 - r
        kit.tube([(x, y, low), (x, y, high)], r, 'pipe', 7, share=0.5, caps=False)
        for z in np.arange(low + 0.7, high, 2.1):
            kit.lathe([(r, -0.05), (r + 0.018, -0.04), (r + 0.018, 0.04), (r, 0.05)], (x, y, z), 'iron', 7, share=0.25)
        y += r * 2 + 0.07


def cables(kit, low, high, count=4):
    """Slack lines from one end of the house to the other, wherever nothing is in their way."""
    t = np.linspace(0, 1, 13)
    for _ in range(count * 12):
        a, b = kit.rng.uniform(low, high, 2)
        sag, out = kit.rng.uniform(0.15, 0.6), kit.rng.uniform(0.13, 0.2)
        line = np.stack([-out * np.minimum(1, 14 * t * (1 - t)), PLOT * t, a + (b - a) * t - sag * 4 * t * (1 - t)], axis=1)
        if all(kit.free(np.minimum(p, q) - 0.03, np.maximum(p, q) + 0.03) for p, q in zip(line[:-1], line[1:])):
            kit.tube(line, 0.016, 'cable', 4, share=0.12, caps=False)
            count -= 1
        if not count:
            return


def parapet(kit, wall, z, tall=0.7):
    kit.box((-0.14, 0, z), (0.25, PLOT, z + tall), wall, skip='zX', share=0.6)
    kit.box((-0.22, 0, z + tall), (0.3, PLOT, z + tall + 0.12), 'grey concrete', skip='X', share=0.4)
    for _ in range(2):
        y = kit.rng.uniform(1, 9)
        kit.tube([(1, y, z + tall), (1, y, z + tall + kit.rng.uniform(1.4, 2.8))], 0.025, 'iron', 4, share=0.1)
    y = kit.rng.uniform(1.5, 7)
    kit.lathe([(0.75, 0.6), (0.78, 1.0), (0.78, 2.1), (0.4, 2.5), (0.0, 2.55)], (1.6, y, z + tall), 'steel', 12, share=0.3)


def side_walls(kit, wall, high):
    """The ends of the building, seen past lower neighbours."""
    for y, turn in ((0, 1), (PLOT, -1)):
        a, b = (6, y, 0), (0, y, 0)
        ring = [b, a, (6, y, high), (0, y, high)]
        kit.quad(*(ring if turn > 0 else ring[::-1]), wall, share=0.45)


def blade_sign(kit, text, y, low, face='brush', how='solid', slot='sign', power=0.8, second='white', wide=1.15, letter=0.78, icon=None, x=-0.35, border='ring', edge='trim'):
    """The tall sign that hangs out over the pavement, lettered on both sides. how: as for words(), or 'panel': dark letters
    on lit plates, or 'discs': each on a round lamp. border: 'ring', 'double', 'corners' or 'bars'."""
    step_ = letter * 7.7 / 6
    tall = step_ * len(text) + (wide * 1.0 if icon else 0) + 0.35
    x0, x1, high = x - wide, x, low + tall
    y0, y1 = y - 0.13, y + 0.13
    kit.box((x0, y0, low), (x1, y1, high), 'panel', bevel=0.05, share=1.1)
    for z in (low - 0.05, high):
        kit.box((x0 - 0.03, y0 - 0.02, z), (x1 + 0.03, y1 + 0.02, z + 0.05), 'steel', share=0.3)
    for z in (low + 0.3, high - 0.3):
        kit.tube([(x1, y, z), (0.02, y, z)], 0.04, 'iron', 6, share=0.3)
        kit.tube([(x1, y, z), (0.02, y, z + 0.4)], 0.02, 'iron', 4, share=0.2)
    # What feeds it: a box of windings on the wall, a cable that sags across, and the bolts of its frame.
    kit.box((-0.16, y - 0.16, low + 0.42), (0.0, y + 0.16, low + 0.80), 'machine', bevel=0.02, skip='X', share=0.3)
    kit.tube(curve([(-0.12, y, low + 0.44), (-0.22, y, low + 0.22), (x1 + 0.02, y, low + 0.36)], 7), 0.014, 'cable', 5, share=0.05)
    for xb in (x0 + 0.035, x1 - 0.035):
        for zb in np.arange(low + 0.12, high, 0.62):
            for s in (-1, 1):
                kit.lathe([(0.022, 0.0), (0.018, 0.012), (0.0, 0.014)], (xb, y + s * 0.13, zb), 'steel', 6, axis=(0, s, 0), share=0.02)
    for front, right in ((y0, BACK), (y1, STREET)):
        out = np.cross(right, UP)
        f = front + out[1] * 0.045
        for m in {'ring': (0.09,), 'double': (0.07, 0.15)}.get(border, ()):
            kit.tube([(x0 + m, f, low + m), (x1 - m, f, low + m), (x1 - m, f, high - m), (x0 + m, f, high - m), (x0 + m, f, low + m)], 0.024, 'neon', 5, glow=(edge, 1.0), share=0.25, flow=('chase', m))
        if border == 'corners':
            for a, da in ((x0 + 0.08, 1), (x1 - 0.08, -1)):
                for b, db in ((low + 0.08, 1), (high - 0.08, -1)):
                    kit.tube([(a + da * wide * 0.28, f, b), (a, f, b), (a, f, b + db * wide * 0.5)], 0.028, 'neon', 5, glow=(edge, 1.1), share=0.2)
        if border == 'bars':
            for b in (low + 0.07, low + 0.15, high - 0.07, high - 0.15):
                kit.tube([(x0 + 0.06, f, b), (x1 - 0.06, f, b)], 0.028, 'neon', 5, glow=(edge, 1.2), share=0.2)
        top, middle = high - 0.24, (x0 + x1) / 2
        if icon:
            icon(kit, vec(middle, front, top - wide * 0.42), right, wide * 0.78)
            top -= wide * 1.0
        for i in range(len(text) if how in ('panel', 'discs') else 0):
            c = vec(middle, front, top - letter / 2 - i * step_)
            if how == 'discs':
                r = letter * 0.66
                kit.lathe([(r, 0.0), (r, 0.03), (r * 0.94, 0.045), (0.0, 0.05)], c, 'lamp', 20, axis=tuple(out), glow=(slot, power), share=0.4)
            else:
                half = vec(wide / 2 - 0.13, 0, step_ / 2 - 0.02)
                a, b = c - half, c + half + out * 0.05
                kit.box(np.minimum(a, b), np.maximum(a, b), 'lamp', glow=(slot, power), share=0.4)
        if how not in ('panel', 'discs'):
            kit.words(text, (middle, front, top), right, UP, letter, face, how, slot, power, second, down=True, in_turn=True)
            continue
        for i, char in enumerate(text):
            size = letter * (0.82 if how == 'discs' else 0.92)
            kit.words(char, (middle, front, top - (letter - size) / 2 - i * step_), right, UP, size, face, 'dark', stand=0.10, thick=0.02)


def blade_screen(kit, y, low, wide=1.5, tall=3.4, x=-0.30, phase=0.0):
    """A screen on edge to the wall, with something on for both ways along the street. phase: what it shows first."""
    x0, x1, high = x - wide, x, low + tall
    kit.box((x0 - 0.07, y - 0.12, low - 0.07), (x1 + 0.07, y + 0.12, high + 0.07), 'panel', bevel=0.03, share=0.6)
    for z in (low + 0.4, high - 0.4):
        kit.tube([(x1, y, z), (0.02, y, z)], 0.045, 'iron', 6, share=0.2)
    for front, a, b in ((y - 0.128, x0, x1), (y + 0.128, x1, x0)):
        kit.quad((a, front, low), (b, front, low), (b, front, high), (a, front, high), 'lamp', glow=('sign', 1.0), share=0.5, move=moving('screen', [(0, 0), (1, 0), (1, 1), (0, 1)], phase))
        kit.tube([(x0, front, low - 0.03), (x1, front, low - 0.03), (x1, front, high + 0.03), (x0, front, high + 0.03), (x0, front, low - 0.03)], 0.022, 'neon', 5, glow=('trim', 1.3), share=0.1, flow=('chase', phase))


def wall_screen(kit, y0, y1, z0, z1, x=-0.22, phase=0.0):
    """A wide screen flat on the house, over the road."""
    kit.box((x, y0 - 0.1, z0 - 0.1), (0.0, y1 + 0.1, z1 + 0.1), 'panel', bevel=0.04, skip='X', share=0.6)
    kit.quad((x - 0.008, y1, z0), (x - 0.008, y0, z0), (x - 0.008, y0, z1), (x - 0.008, y1, z1), 'lamp', glow=('sign', 1.0), share=0.6, move=moving('screen', [(0, 0), (1, 0), (1, 1), (0, 1)], phase))


def ticker(kit, z, x, message, y0=0.4, y1=9.6, tall=0.40):
    """A line of lamps along the front, with words running through it. message: 0 to 2."""
    kit.box((x, y0 - 0.04, z - 0.03), (0.0, y1 + 0.04, z + tall + 0.03), 'panel', bevel=0.02, skip='X', share=0.4)
    kit.quad((x - 0.008, y1, z), (x - 0.008, y0, z), (x - 0.008, y0, z + tall), (x - 0.008, y1, z + tall), 'lamp', glow=('trim', 0.5), share=0.4, move=moving('ticker', [(0, 0), (1, 0), (1, 1), (0, 1)], message / 3 + 0.1))


def hung(kit, x, y, top, reach):
    """The arm and the shaft for a sign that turns."""
    kit.tube([(0.02, y, top + 0.18), (x, y, top + 0.18)], 0.045, 'iron', 6, share=0.2)
    kit.tube([(0.02, y, top + 0.55), (x * 0.75, y, top + 0.18)], 0.02, 'iron', 4, share=0.1)
    kit.tube([(x, y, top + 0.20), (x, y, top)], 0.035, 'steel', 6, share=0.1)
    kit.claim((x - reach, y - reach, top - 2 * reach), (0, y + reach, top + 0.6))


def outline(kit, points, at, right, size, slot, power=1.2, radius=0.035, stand=0.05, closed=False, move=None):
    """A neon drawing from points in a box one unit wide."""
    out = np.cross(right, UP)
    points = np.asarray(points, float)
    if closed:
        points = np.concatenate([points, points[:1]])
    kit.tube([at + right * (px * size) + UP * (py * size) + out * stand for px, py in points], radius, 'neon', 5, glow=(slot, power), share=0.25, move=move)


def paw_icon(kit, at, right, size, slot='trim'):
    turns = np.linspace(0, math.tau, 13)
    outline(kit, np.stack([np.cos(turns) * 0.27, np.sin(turns) * 0.21 - 0.18], axis=1), at, right, size, slot)
    for x, y in ((-0.36, 0.08), (-0.14, 0.30), (0.14, 0.30), (0.36, 0.08)):
        outline(kit, np.stack([np.cos(turns) * 0.085 + x, np.sin(turns) * 0.115 + y], axis=1), at, right, size, slot)


def cup_icon(kit, at, right, size):
    outline(kit, [(-0.30, 0.18), (-0.21, -0.46), (0.21, -0.46), (0.30, 0.18)], at, right, size, 'sign', closed=True)
    outline(kit, [(0.05, 0.2), (0.17, 0.52)], at, right, size, 'white')
    for x, y in ((-0.12, -0.33), (0.02, -0.36), (0.13, -0.30), (-0.03, -0.22)):
        turns = np.linspace(0, math.tau, 7)
        outline(kit, np.stack([np.cos(turns) * 0.045 + x, np.sin(turns) * 0.045 + y], axis=1), at, right, size, 'trim', 1.0, 0.018)


def bone_icon(kit, at, right, size, slot='white'):
    points = []
    for cx, cy, a0, a1 in ((0.33, 0.10, -0.6, 2.5), (-0.33, 0.10, 0.6, 3.7), (-0.33, -0.10, 2.5, 5.6), (0.33, -0.10, 3.8, 6.9)):
        for t in np.linspace(a0, a1, 7):
            points.append((cx + math.cos(t) * 0.12, cy + math.sin(t) * 0.12))
    outline(kit, points, at, right, size, slot, closed=True)


# ---- the marks of the six houses, each in a box one unit wide ----

def arc(x, y, r, a, b, n=9):
    turns = np.radians(np.linspace(a, b, n))
    return [(x + math.cos(t) * r, y + math.sin(t) * r) for t in turns]


CLOUD = [*arc(0.27, -0.03, 0.17, -90, 62), *arc(0.02, 0.10, 0.23, 22, 158), *arc(-0.27, -0.03, 0.17, 118, 270)]
BITTEN = [(-0.42, -0.42), (0.42, -0.42), (0.42, 0.06), *arc(0.36, 0.17, 0.11, -60, -190, 5), *arc(0.16, 0.24, 0.10, -50, -200, 5), (0.02, 0.42), (-0.42, 0.42)]
STEPPED = [(-0.36, -0.5), (0.36, -0.5), (0.36, -0.36), (0.5, -0.36), (0.5, 0.36), (0.36, 0.36), (0.36, 0.5), (-0.36, 0.5), (-0.36, 0.36), (-0.5, 0.36), (-0.5, -0.36), (-0.36, -0.36)]
SCALLOP = [(math.cos(a) * (0.47 + 0.04 * math.cos(a * 8)), math.sin(a) * (0.47 + 0.04 * math.cos(a * 8))) for a in np.linspace(0, math.tau, 48, endpoint=False)]
PIXEL_PUP = (  # two steps of a dance
    ('.##.....##.', '.###...###.', '..#######..', '.##.###.##.', '###########', '#.##.#.##.#', '#.#.....#.#', '...##.##...'),
    ('##.......##', '.##.....##.', '..#######..', '.##.###.##.', '###########', '..##.#.##..', '.#.#...#.#.', '#.........#'),
)


def slurp_mark(kit, at, right, size):
    """A pup with a mouth full of noodles."""
    outline(kit, [(-0.30, 0.16), (-0.37, 0.46), (-0.14, 0.33), (0.14, 0.33), (0.37, 0.46), (0.30, 0.16), (0.25, -0.05), (0.11, -0.15), (-0.11, -0.15), (-0.25, -0.05)], at, right, size, 'sign', 1.5, 0.034, closed=True)
    for s in (-1, 1):
        outline(kit, [(s * 0.19, 0.11), (s * 0.13, 0.17), (s * 0.07, 0.11)], at, right, size, 'white', 1.4, 0.026)
    outline(kit, arc(0, 0.02, 0.035, 0, 360, 7), at, right, size, 'white', 1.4, 0.02)
    for k, x in enumerate((-0.09, 0.0, 0.09)):
        outline(kit, curve([(x, -0.15), (x + 0.04, -0.25), (x - 0.03, -0.35), (x + 0.03, -0.46)], 7), at, right, size, 'warm', 1.5, 0.024)


def pixel_mark(kit, at, right, size):
    unit, out = size * 0.86 / 11, np.cross(right, UP)
    for k, rows in enumerate(PIXEL_PUP):
        for r, row in enumerate(rows):
            for c, on in enumerate(row):
                if on == '#':
                    a = at + right * ((c - 5.5 + 0.06) * unit) + UP * ((3.5 - r + 0.06) * unit) + out * 0.03
                    b = a + (right + UP) * unit * 0.88 + out * 0.03
                    same = PIXEL_PUP[1 - k][r][c] == '#'
                    if not same or k == 0:
                        kit.box(np.minimum(a, b), np.maximum(a, b), 'lamp', glow=('sign', 1.2), share=0.05, move=None if same else frame(k, 2))


def cloud_mark(kit, at, right, size):
    """It rains tapioca."""
    outline(kit, [(x, y + 0.14) for x, y in CLOUD], at, right, size, 'white', 1.3, 0.034, closed=True)
    for k in range(3):
        for i, x in enumerate((-0.24, 0.0, 0.24)):
            outline(kit, arc(x, -0.18 - 0.12 * ((k + i) % 3), 0.045, 0, 360, 8), at, right, size, 'trim', 1.5, 0.026, move=frame(k, 3))


def nibble_mark(kit, at, right, size):
    outline(kit, BITTEN, at, right, size, 'trim', 1.4, 0.032, closed=True)
    outline(kit, [(-0.20, -0.24), (-0.20, 0.20), (0.17, -0.24), (0.17, 0.02)], at, right, size, 'sign', 1.6, 0.055)
    for x, y in ((0.30, 0.36), (0.43, 0.27)):
        outline(kit, arc(x, y, 0.022, 0, 360, 6), at, right, size, 'white', 1.4, 0.018)


def bros_mark(kit, at, right, size):
    """Two buns, one pleased with the other."""
    for x, y, r in ((-0.19, 0.02, 0.24), (0.20, -0.08, 0.22)):
        outline(kit, [*arc(x, y, r, -28, 80, 8), (x, y + r * 1.16), *arc(x, y, r, 100, 208, 8)], at, right, size, 'sign', 1.4, 0.032, closed=True)
        for s in (-1, 1):
            outline(kit, [(x + s * 0.03, y + r * 0.86), (x + s * 0.10, y + r * 0.42)], at, right, size, 'trim', 1.2, 0.02)
            outline(kit, arc(x + s * 0.08, y + 0.02, 0.018, 0, 360, 6), at, right, size, 'white', 1.4, 0.018)
        outline(kit, arc(x, y - 0.01, 0.05, 200, 340, 5), at, right, size, 'white', 1.4, 0.018)
    for x in (-0.19, 0.20):
        outline(kit, curve([(x, 0.30), (x + 0.04, 0.36), (x - 0.03, 0.42), (x + 0.02, 0.48)], 6), at, right, size, 'white', 1.0, 0.018)


def coin_mark(kit, at, right, size):
    outline(kit, arc(0, 0, 0.45, 0, 360, 25), at, right, size, 'trim', 1.4, 0.034)
    outline(kit, arc(0, 0, 0.37, 0, 360, 21), at, right, size, 'sign', 1.0, 0.018)
    paw_icon(kit, at, right, size * 0.62, 'sign')


def shingle(kit, y, z, shape, mark, size=1.0, x=-0.25, slot='trim', swings=True):
    """A small board cut to a shape of its own, on edge to the wall and low, where a rider looks. It hangs from an arm by
    two hooks. z: its middle. swings: not for a mark with pictures lit in turns, a part has only one way to move."""
    top = z + size * 0.60
    kit.tube([(x - size * 0.95, y, top), (0.02, y, top)], 0.030, 'iron', 7, share=0.2)
    kit.tube(curve([(x - size * 0.80, y, top), (x - size * 0.30, y, top + 0.05), (0.01, y, top + 0.42)], 7), 0.016, 'iron', 5, share=0.1)
    kit.lathe([(0.0, 0.0), (0.085, 0.0), (0.085, 0.025), (0.0, 0.035)], (0.0, y, top), 'iron', 10, axis=(-1, 0, 0), share=0.1)
    kit.ball((x - size * 0.97, y, top), 0.045, 'steel', 8, share=0.05)
    if swings:
        with kit.swinging(y, top, abs(y * 0.37) % 1):
            _board(kit, y, z, top, shape, mark, size, x, slot)
    else:
        _board(kit, y, z, top, shape, mark, size, x, slot)


def _board(kit, y, z, top, shape, mark, size, x, slot):
    shape, n = np.array(shape, float) * size, len(shape)
    middle = vec(x - size / 2, y, z)
    for along in (-0.24, 0.24):
        reach = max(b for a, b in shape if abs(a - along * size) < 0.3 * size)
        kit.tube([(middle[0] + along * size, y, top), (middle[0] + along * size, y, z + reach * 0.9)], 0.012, 'steel', 5, share=0.05)
    for right in (BACK, STREET):
        out = np.cross(right, UP)
        face = [middle + right * a + UP * b + out * 0.06 for a, b in shape]
        kit.add(face, [tuple(range(n))], 'panel', normals=np.tile(out, (n, 1)), share=0.5)
        kit.tube([*(p + out * 0.02 for p in face), face[0] + out * 0.02], 0.024, 'neon', 5, glow=(slot, 1.3), share=0.2)
        mark(kit, middle + out * 0.06, right, size * 0.80)
    edge = [middle + BACK * a + UP * b + vec(0, s * 0.06, 0) for s in (-1, 1) for a, b in shape]
    kit.add(edge, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'steel', share=0.2)


def light_box(kit, y0, y1, z0, z1, slot='sign', x=-0.32, body='panel'):
    """The band over a shop front, framed in tube."""
    kit.box((x, y0, z0), (0.02, y1, z1), body, bevel=0.04, skip='X', share=1.0)
    m = 0.08
    kit.tube([(x - 0.045, y0 + m, z0 + m), (x - 0.045, y1 - m, z0 + m), (x - 0.045, y1 - m, z1 - m), (x - 0.045, y0 + m, z1 - m), (x - 0.045, y0 + m, z0 + m)], 0.028, 'neon', 5, glow=(slot, 1.3), share=0.25, flow=('chase', 0))


def string_room(kit):
    """The street's lantern strings are tied here, in the middle of every house."""
    kit.claim((-3, 4.75, 7.2), (0, 5.25, 8.7))


def room(kit, y0, y1, high, deep, wall='inner wall', floor='floor tile', light=2.4, slot='warm', lamps=3):
    """A shop's inside: three walls, a floor, a ceiling and its lights."""
    z0 = FLOOR + 0.02
    kit.quad((0, y0, z0), (deep, y0, z0), (deep, y1, z0), (0, y1, z0), floor, share=0.6)
    kit.quad((0, y1, high), (deep, y1, high), (deep, y0, high), (0, y0, high), wall, share=0.4)
    kit.quad((deep, y1, z0), (deep, y0, z0), (deep, y0, high), (deep, y1, high), wall, share=0.8)
    kit.quad((0, y0, z0), (0, y0, high), (deep, y0, high), (deep, y0, z0), wall, share=0.6)
    kit.quad((0, y1, z0), (deep, y1, z0), (deep, y1, high), (0, y1, high), wall, share=0.6)
    for i in range(lamps):
        y = y0 + (y1 - y0) * (i + 0.5) / lamps
        kit.box((deep * 0.35, y - 0.55, high - 0.07), (deep * 0.35 + 0.16, y + 0.55, high - 0.01), 'lamp', skip='Z', glow=(slot, light), share=0.2)
    # A strip along the back wall, so that what stands before it shows.
    kit.box((deep - 0.10, y0 + 0.2, high - 0.16), (deep - 0.03, y1 - 0.2, high - 0.09), 'lamp', skip='X', glow=(slot, light * 0.6), share=0.2)


def shelves(kit, x, y0, y1, z0, rows, gap=0.46, deep=0.3):
    for r in range(rows):
        z = z0 + r * gap
        kit.box((x, y0, z), (x + deep, y1, z + 0.03), 'frame', skip='X', share=0.4)
        if r < rows - 1:
            y = y0 + 0.03
            while y < y1 - 0.2:
                w = kit.rng.uniform(0.35, 0.8)
                w = min(w, y1 - y - 0.03)
                kit.box((x + 0.03, y, z + 0.03), (x + deep, y + w - 0.03, z + kit.rng.uniform(0.24, 0.38)), 'goods', skip='Xz', share=0.7)
                y += w


def stool(kit, x, y, mat='red paint'):
    z = FLOOR
    kit.lathe([(0.0, 0.62), (0.17, 0.62), (0.19, 0.59), (0.18, 0.55), (0.0, 0.55)], (x, y, z), mat, 12, share=0.5)
    kit.tube([(x, y, z), (x, y, z + 0.56)], 0.025, 'steel', 6, share=0.2)
    kit.lathe([(0.17, 0), (0.15, 0.03), (0.0, 0.05)], (x, y, z), 'steel', 10, share=0.2)


def vending(kit, y, mat='blue paint', x=-0.85, slot='white'):
    z = FLOOR
    kit.box((x, y, z + 0.05), (0, y + 1.05, z + 1.95), mat, bevel=0.03, skip='X', share=1.0)
    f = x - 0.004
    kit.box((x - 0.02, y + 0.10, z + 0.80), (x + 0.01, y + 0.95, z + 1.78), 'panel', skip='X', share=0.4)
    for r in range(3):
        zr = z + 0.86 + r * 0.31
        kit.quad((f - 0.022, y + 0.93, zr - 0.03), (f - 0.022, y + 0.12, zr - 0.03), (f - 0.022, y + 0.12, zr + 0.24), (f - 0.022, y + 0.93, zr + 0.24), 'lamp', glow=(slot, 0.75), share=0.3)
        for k in range(7):
            yk = y + 0.17 + k * 0.118
            kit.lathe([(0.036, 0), (0.038, 0.12), (0.03, 0.16), (0.014, 0.18), (0.014, 0.2), (0, 0.2)], (f - 0.05, yk, zr), 'goods', 6, share=0.25)
    kit.box((x - 0.03, y + 0.2, z + 0.25), (x + 0.01, y + 0.85, z + 0.45), 'rubber', skip='X', share=0.3)
    kit.box((x - 0.012, y + 0.78, z + 0.55), (x + 0.01, y + 0.92, z + 0.72), 'steel', skip='X', share=0.3)


def crates(kit, x, y, count=4, mat='plastic'):
    z = FLOOR
    for i in range(count):
        col, row = i % 2, i // 2
        a, b, c = x + kit.rng.uniform(-0.03, 0.03), y + col * 0.56, z + row * 0.32
        kit.wall((a, b + 0.5, c), LEFT, UP, 0.5, 0.3, [(0.14, 0.17, 0.36, 0.24)], 0.03, mat, share=0.5)
        kit.wall((a, b, c), BACK, UP, 0.4, 0.3, [(0.10, 0.17, 0.3, 0.24)], 0.03, mat, share=0.5)
        kit.wall((a + 0.4, b + 0.5, c), STREET, UP, 0.4, 0.3, [(0.10, 0.17, 0.3, 0.24)], 0.03, mat, share=0.4)
        kit.box((a + 0.02, b + 0.02, c + 0.2), (a + 0.38, b + 0.48, c + 0.27), 'food', skip='z', share=0.3)


def boxes_heap(kit, x, y):
    for dx, dy, dz, sx, sy, sz in ((0, 0, 0, 0.5, 0.6, 0.45), (0.05, 0.65, 0, 0.45, 0.45, 0.38), (0.04, 0.12, 0.45, 0.4, 0.45, 0.3)):
        kit.box((x + dx, y + dy, FLOOR + dz), (x + dx + sx, y + dy + sy, FLOOR + dz + sz), 'cardboard', skip='Xz', share=0.5)
        kit.box((x + dx - 0.002, y + dy + sy * 0.42, FLOOR + dz), (x + dx + sx, y + dy + sy * 0.58, FLOOR + dz + sz + 0.003), 'paper', skip='Xz', share=0.2)


# ---- what gathers on a pavement; all of it stays within 1.3 m of the wall, the owls' stalls need the kerb ----

def bicycle(kit, x, y, mat='dull blue', lean=0.10):
    """Leaned against the wall, front wheel toward +y."""
    z = FLOOR
    at = lambda along, up, off=0.0: (x + lean * up + off, y + along, z + up)
    turns = np.linspace(0, math.tau, 21)
    for hub in (-0.52, 0.52):
        kit.tube([at(hub + math.cos(a) * 0.32, 0.34 + math.sin(a) * 0.32) for a in turns], 0.022, 'rubber', 5, share=0.2)
        kit.tube([at(hub + math.cos(a) * 0.29, 0.34 + math.sin(a) * 0.29) for a in turns], 0.010, 'steel', 4, share=0.1)
        for a in np.arange(6) / 6 * math.pi:
            kit.tube([at(hub + math.cos(a) * 0.29, 0.34 + math.sin(a) * 0.29), at(hub - math.cos(a) * 0.29, 0.34 - math.sin(a) * 0.29)], 0.004, 'steel', 3, share=0.03)
    crank, seat, head = (-0.05, 0.30), (-0.20, 0.80), (0.36, 0.86)
    for a, b in ((crank, seat), (crank, head), ((-0.17, 0.72), (0.33, 0.78)), (crank, (-0.52, 0.34)), (seat, (-0.52, 0.34)), (head, (0.52, 0.34))):
        kit.tube([at(*a), at(*b)], 0.018, mat, 6, share=0.2)
    kit.tube([at(0.36, 0.86), at(0.33, 0.98), at(0.40, 1.02)], 0.014, 'steel', 5, share=0.05)
    kit.tube([at(0.38, 1.0, -0.24), at(0.40, 1.02), at(0.38, 1.0, 0.10)], 0.014, 'rubber', 5, share=0.1)
    kit.tube([at(-0.34, 0.83), at(-0.20, 0.85), at(-0.08, 0.82)], [0.055, 0.05, 0.022], 'dark wood', 7, share=0.15)
    for up in (0.62, 0.70, 0.78):
        kit.tube([at(0.50, up, -0.13), at(0.72, up, -0.13), at(0.72, up, 0.13), at(0.50, up, 0.13), at(0.50, up, -0.13)], 0.008, 'steel', 4, share=0.05)
    kit.box(at(0.50, 0.60, -0.13), at(0.72, 0.62, 0.13), 'steel', share=0.05)
    kit.lathe([(0.0, 0), (0.045, 0.004), (0.0, 0.012)], at(-0.86, 0.52), 'lamp', 8, axis=(0, -1, 0), glow=('warm', 0.5), share=0.05)


def menu_board(kit, x, y):
    """A folding board that tells what is good tonight."""
    z = FLOOR
    for way in (-1, 1):
        foot, top = vec(x, y + way * 0.26, z), vec(x, y + way * 0.03, z + 1.0)
        a, b = (foot, top)
        half = vec(0.27, 0, 0)
        ring = [a - half, a + half, b + half, b - half]
        kit.quad(*(ring if way < 0 else ring[::-1]), 'dark wood', share=0.4)
        kit.quad(*(ring[::-1] if way < 0 else ring), 'dark wood', share=0.2)
        lift = vec(0, way * 0.012, 0)
        inner = [a * 0.86 + b * 0.14 - half * 0.84 + lift, a * 0.86 + b * 0.14 + half * 0.84 + lift, a * 0.07 + b * 0.93 + half * 0.84 + lift, a * 0.07 + b * 0.93 - half * 0.84 + lift]
        kit.quad(*(inner if way < 0 else inner[::-1]), 'menu', glow=('warm', 0.22), share=1.0)
    kit.tube([(x - 0.27, y, z + 1.01), (x + 0.27, y, z + 1.01)], 0.02, 'steel', 5, share=0.1)


def bins(kit, x, y, mats=('dull blue', 'bin green', 'enamel')):
    """Bottles, tins and the rest."""
    z = FLOOR
    for i, mat in enumerate(mats):
        a = y + i * 0.50
        kit.box((x, a, z + 0.03), (x + 0.42, a + 0.45, z + 0.86), mat, bevel=0.03, share=0.6)
        kit.box((x - 0.02, a - 0.01, z + 0.86), (x + 0.44, a + 0.46, z + 0.93), 'iron', bevel=0.02, share=0.3)
        kit.lathe([(0.085, 0.0), (0.085, 0.012), (0.06, 0.012), (0.06, -0.02), (0.0, -0.02)], (x - 0.001, a + 0.225, z + 0.70), 'rubber', 12, axis=(-1, 0, 0), share=0.15)
        kit.box((x - 0.006, a + 0.13, z + 0.32), (x, a + 0.32, z + 0.50), 'paper', skip='X', share=0.2)


def sacks(kit, x, y, count=3):
    """Bin bags, tied, waiting for the morning."""
    for i in range(count):
        r = kit.rng.uniform(0.20, 0.27)
        at = vec(x + kit.rng.uniform(-0.05, 0.10), y + i * 0.40, FLOOR)
        kit.lathe([(0.0, 0.0), (r * 0.85, 0.02), (r, r * 0.7), (r * 0.80, r * 1.35), (r * 0.30, r * 1.75), (r * 0.12, r * 1.85), (r * 0.26, r * 2.15), (0.0, r * 2.05)], at, 'sack', 10, share=0.35)


def planter(kit, x, y0, y1, tall=0.5):
    """A long concrete box, thick with leaves."""
    kit.box((x, y0, FLOOR), (x + 0.36, y1, FLOOR + 0.34), 'terrazzo', bevel=0.03, share=0.5)
    y = y0 + 0.14
    while y < y1 - 0.08:
        size = tall * kit.rng.uniform(0.42, 0.66)
        plant(kit, (x + 0.18, y, FLOOR + 0.34 - size * 0.5), size)
        y += 0.24


def toy_machines(kit, x, y, count=3):
    """Turn the knob, get a paw in a ball: small machines, two high."""
    z = FLOOR
    for i in range(count):
        a = y + i * 0.50
        kit.box((x, a, z), (x + 0.40, a + 0.47, z + 1.36), 'enamel', bevel=0.02, share=0.6)
        for row in (0, 1):
            low = z + 0.10 + row * 0.63
            kit.box((x - 0.012, a + 0.05, low + 0.24), (x, a + 0.42, low + 0.56), 'lamp', skip='X', glow=('white', 0.30), share=0.2)
            for k in range(8):
                kit.ball((x - 0.03, a + 0.10 + (k % 4) * 0.09, low + 0.30 + (k // 4) * 0.10), 0.042, ('cloth', 'dull blue', 'enamel', 'food')[(k * 3 + i) % 4], 6, share=0.08)
            kit.box((x - 0.05, a + 0.05, low), (x, a + 0.42, low + 0.22), ('dull blue', 'red paint', 'bin green')[(i + row) % 3], bevel=0.015, share=0.3)
            kit.lathe([(0.055, 0.0), (0.05, 0.03), (0.0, 0.035)], (x - 0.05, a + 0.16, low + 0.12), 'steel', 10, axis=(-1, 0, 0), share=0.1)


def meters(kit, y, z, count=3):
    """Electric meters and the pipes between them."""
    for i in range(count):
        a = y + i * 0.34
        kit.box((-0.14, a, z), (0.0, a + 0.27, z + 0.42), 'enamel', bevel=0.02, skip='X', share=0.4)
        kit.lathe([(0.085, 0.0), (0.085, 0.02), (0.0, 0.03)], (-0.14, a + 0.135, z + 0.28), 'glass', 10, axis=(-1, 0, 0), share=0.15)
        kit.tube([(-0.05, a + 0.135, z), (-0.05, a + 0.135, z - 0.5)], 0.018, 'pipe', 5, share=0.1)
    kit.tube([(-0.05, y, z - 0.5), (-0.05, y + count * 0.34, z - 0.5)], 0.024, 'pipe', 6, share=0.1)


def power_pole(kit, y, x=-1.18):
    """Wood gone grey, three drums of a transformer, and every wire in the street."""
    kit.tube([(x, y, FLOOR), (x, y, 9.4)], [0.12, 0.09], 'terrazzo', 10, share=0.8)
    for z in (0.7, 1.0):
        kit.lathe([(0.123, 0), (0.128, 0.01), (0.128, 0.19), (0.123, 0.2)], (x, y, z), 'poster', 10, share=0.3)
    for z, half in ((8.9, 0.75), (8.3, 0.75), (6.5, 0.45)):
        kit.box((x - 0.05, y - half, z), (x + 0.05, y + half, z + 0.09), 'iron', share=0.2)
        for k in np.linspace(-half + 0.08, half - 0.08, 4):
            kit.lathe([(0.03, 0.0), (0.05, 0.04), (0.03, 0.07), (0.05, 0.11), (0.0, 0.15)], (x, y + k, z + 0.09), 'white paint', 7, share=0.08)
    for k in (-0.34, 0.34):
        kit.lathe([(0.0, 0.0), (0.21, 0.02), (0.23, 0.08), (0.23, 0.72), (0.20, 0.80), (0.0, 0.84)], (x + 0.02, y + k, 6.75), 'machine', 14, share=0.4)
    kit.tube(curve([(x, y + 0.34, 7.6), (x, y + 0.6, 7.9), (x, y + 0.5, 8.3)], 7), 0.018, 'cable', 4, share=0.05)
    t = np.linspace(0, 1, 11)
    for k in np.linspace(-0.6, 0.6, 5):  # to the house, one slack loop each
        drop = kit.rng.uniform(0.3, 0.9)
        kit.tube(np.stack([x + (0.0 - x) * t, y + k * (1 - t) + (0.4 + k) * t, 8.4 + (6.3 + k * 0.5 - 8.4) * t - drop * 4 * t * (1 - t) * 0.5], axis=1), 0.014, 'cable', 4, share=0.05, caps=False)


def street_lamp(kit, y, x=-2.05, slot='trim'):
    z = FLOOR
    kit.lathe([(0.14, 0), (0.14, 0.12), (0.09, 0.2), (0.065, 0.9), (0.055, 1.0)], (x, y, z), 'iron', 10, share=0.5)
    kit.tube(np.concatenate([[(x, y, z + 0.9)], curve([(x, y, 4.4), (x - 0.15, y, 5.0), (x - 0.75, y, 5.3), (x - 1.25, y, 5.25)], 9)]), 0.05, 'iron', 7, share=0.4)
    kit.box((x - 1.75, y - 0.12, 5.17), (x - 1.1, y + 0.12, 5.30), 'iron', bevel=0.03, share=0.4)
    kit.box((x - 1.70, y - 0.09, 5.13), (x - 1.15, y + 0.09, 5.17), 'lamp', skip='Z', glow=('white', 2.4), share=0.2)
    kit.tube([(x - 0.075, y, z + 1.2), (x - 0.075, y, z + 3.6)], 0.022, 'neon', 5, glow=(slot, 1.0), share=0.2)


def lantern(kit, at, r=0.24, slot='sign', power=1.0):
    x, y, z = at
    turns = np.linspace(-1.16, 1.16, 9)
    swing = moving('hang', (0, 1), kit.rng.random())
    kit.lathe(np.stack([np.cos(turns) ** 0.8 * r, np.sin(turns) * r], axis=1), at, 'lit paper', 14, glow=(slot, power * 1.25), share=0.6, move=swing)
    for s in (-1, 1):
        kit.lathe([(r * 0.42, -0.03), (r * 0.48, 0), (r * 0.42, 0.04)], (x, y, z + s * r * 0.95), 'dark wood', 8, share=0.2, move=swing)
    kit.tube([(x, y, z + r + 0.25), (x, y, z + r)], 0.01, 'cable', 4, share=0.1, flow=('hang', swing[0, 3] / 255))
    kit.tube([(x, y, z - r), (x, y, z - r - 0.22)], [0.03, 0.05], 'cloth', 5, share=0.1, move=swing)


def noren(kit, y0, y1, z, drop, x=-0.06, mat='cloth'):
    kit.tube([(x, y0 - 0.1, z), (x, y1 + 0.1, z)], 0.025, 'dark wood', 6, share=0.2)
    n = max(2, round((y1 - y0) / 0.62))
    for i in range(n):
        a, b = y0 + (y1 - y0) * i / n + 0.015, y0 + (y1 - y0) * (i + 1) / n - 0.015
        bow = kit.rng.uniform(-0.06, 0.03)
        for f in (1, -1):
            v = [(x, a, z), (x, b, z), (x + bow * 0.6, b, z - drop * 0.6), (x + bow * 0.6, a, z - drop * 0.6), (x + bow, b, z - drop), (x + bow, a, z - drop)]
            kit.add(v, [(0, 1, 2, 3)[::f], (3, 2, 4, 5)[::f]], mat, seed=0.1, share=0.7, move=moving('cloth', [(0, 0), (1, 0), (1, 0.45), (0, 0.45), (1, 1), (0, 1)], i / n))


def bulbs(kit, points, slot='warm', r=0.045, power=2.0):
    for i, p in enumerate(points):
        kit.ball(p, r, 'lamp', 6, glow=(slot, power), share=0.08, move=moving('chase', (0, 0), i / 4 % 1))


# ---- the six shops ----

BOWL = vec(-1.22, 7.20, 4.86)  # the foot of the great bowl over the noodle bar


def lean(way, angle):
    """Turns the upright toward the level direction `way`."""
    a, b = np.array(way, float) / np.linalg.norm(way), vec(0, 0, 1)
    axis = np.cross(b, a)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k


TIPPED = lean((-0.62, -0.78, 0), math.radians(27))  # toward the street and whoever comes along it


def bowl_glaze(p, n, seed):
    """Red glaze, worn at the rim, with a cream band of square waves and hairline cracks."""
    q = (p - BOWL) @ TIPPED
    turn, up = np.arctan2(q[:, 1], q[:, 0]) / math.tau * 22 % 1, q[:, 2]
    out = plain('#b3182c', 0.16, 0.08)(p, n, seed)
    wave = ((turn < 0.62) & (np.abs(up - 0.93) < 0.030)) | ((np.abs(turn - 0.06) < 0.07) & (np.abs(up - 0.84) < 0.115)) | ((np.abs(turn - 0.56) < 0.07) & (np.abs(up - 0.86) < 0.09)) | ((turn > 0.30) & (turn < 0.62) & (np.abs(up - 0.77) < 0.028))
    band = np.abs(up - 0.85) < 0.155
    out = np.where(band[:, None], plain('#f3e6cc', 0.12, 0.10)(p, n, seed), out)
    out = np.where((band & wave)[:, None], rgb('#c2203a'), out)
    out = np.where(((np.abs(np.abs(up - 0.85) - 0.165) < 0.014))[:, None], rgb('#e0a63a'), out)
    crack = np.abs(fbm(p, 2.6, 4, 21) - 0.5)
    out = out * (1 - 0.35 * smoothstep(0.007, 0.0, crack))[:, None]
    chip = smoothstep(0.69, 0.71, noise(p, 9, 6)) * smoothstep(1.02, 1.10, up)
    return blend(out, rgb('#efe2cd'), chip)


def broth(p, n, seed):
    """Amber soup with rings of oil on it."""
    x, y = (((p - BOWL) @ TIPPED)[:, :2] * 5.5).T
    ix, iy = np.floor(x), np.floor(y)
    cell = np.stack([ix + 0.5, iy + 0.5, 0 * x], axis=1)
    size = 0.16 + 0.26 * noise(cell, 1.0, 3)
    far = np.hypot(x - ix - 0.5, y - iy - 0.5)
    ring = smoothstep(0.05, 0.0, np.abs(far - size))
    return blend(plain('#b8641c', 0.22, 0.10)(p, n, seed), rgb('#ffd27a'), 0.75 * ring + 0.25 * (far < size))


def noodle(p, n, seed):
    return plain('#ffdf94', 0.10, 0.06)(p, n, seed)


def egg(p, n, seed):
    return plain('#fff6e4', 0.06, 0.03)(p, n, seed)


MATERIALS.update({'bowl glaze': (bowl_glaze, 0.12, 0.0), 'broth': (broth, 0.08, 0.0), 'noodle': (noodle, 0.30, 0.0), 'boiled egg': (egg, 0.32, 0.0), 'yolk': (plain('#ff9a1e', 0.18, 0.05), 0.18, 0.0), 'seaweed': (plain('#16302a', 0.35, 0.2), 0.35, 0.0)})


def great_bowl(kit):
    """A bowl of noodles 2.7 m wide. Chopsticks lift a strand out of it, and let it down again."""
    c = BOWL
    kit.box((-1.9, 6.70, 4.42), (0, 7.70, 4.56), 'iron', bevel=0.02, skip='X', share=0.4)
    for y in (6.80, 7.60):
        kit.tube([(-1.75, y, 4.44), (0.02, y, 3.55)], 0.045, 'iron', 6, share=0.2)
        for x in (-1.9, -1.0, -0.2):
            kit.lathe([(0.04, 0.0), (0.034, 0.02), (0.0, 0.024)], (x, y, 4.56), 'steel', 6, share=0.03)
    kit.lathe([(0.30, -0.36), (0.30, -0.10), (0.36, -0.04)], c, 'iron', 16, share=0.2)
    kit.move[:3, :3], kit.move[:3, 3] = TIPPED, c - TIPPED @ c
    kit.lathe([(0.0, -0.10), (0.40, -0.10), (0.54, 0.02)], c, 'steel', 24, share=0.2)
    kit.lathe([(0.50, 0.0), (0.56, 0.02), (0.58, 0.10), (0.66, 0.14), (1.02, 0.40), (1.27, 0.76), (1.345, 1.06), (1.35, 1.12), (1.31, 1.14), (1.26, 1.10), (1.20, 0.94)], c, 'bowl glaze', 40, share=2.4)
    kit.lathe([(1.22, 0.98), (0.6, 0.985), (0.0, 0.99)], c, 'broth', 34, share=1.3)
    turns = np.linspace(0, math.tau, 33)
    kit.tube(np.stack([c[0] + np.cos(turns) * 1.36, c[1] + np.sin(turns) * 1.36, 0 * turns + c[2] + 1.13], axis=1), 0.030, 'neon', 6, glow=('sign', 1.5), share=0.2, flow=('chase', 0.0))
    # A lamp hidden under the rim lights the soup.
    kit.tube(np.stack([c[0] + np.cos(turns) * 1.17, c[1] + np.sin(turns) * 1.17, 0 * turns + c[2] + 1.06], axis=1), 0.022, 'lamp', 5, glow=('warm', 2.2), share=0.1)
    # What swims in it.
    t = np.linspace(0, 1, 13)
    for k in range(9):
        a = k * 0.70
        far = 0.34 + 0.62 * t
        kit.tube(np.stack([c[0] + np.cos(a + t * 2.6) * far, c[1] + np.sin(a + t * 2.6) * far, c[2] + 0.99 + 0.05 * np.sin(t * 11 + k)], axis=1), 0.042, 'noodle', 7, share=0.25, glow=('warm', 0.42))
    for x, y, tilt in ((-0.72, -0.62, 0.35), (-0.95, -0.12, 0.25)):  # an egg, cut in two
        axis = (-tilt, -tilt * 0.6, 1)
        kit.lathe([(0.0, -0.17), (0.17, -0.12), (0.25, -0.02), (0.255, 0.02), (0.235, 0.035), (0.0, 0.035)], c + vec(x, y, 1.08), 'boiled egg', 18, axis=axis, share=0.4, glow=('white', 0.30))
        kit.lathe([(0.135, 0.030), (0.115, 0.075), (0.0, 0.09)], c + vec(x, y, 1.08), 'yolk', 14, axis=axis, share=0.2, glow=('warm', 0.55))
    fish = c + vec(-0.62, 0.62, 1.10)
    ripple = [(math.cos(a) * (0.24 + 0.022 * math.cos(a * 12)), math.sin(a) * (0.24 + 0.022 * math.cos(a * 12))) for a in np.linspace(0, math.tau, 48, endpoint=False)]
    kit.add([fish + vec(x, y, -0.25 * x + h) for h in (0.0, 0.06) for x, y in ripple], [tuple(range(48, 96)), *((i, (i + 1) % 48, (i + 1) % 48 + 48, i + 48) for i in range(48))], 'boiled egg', share=0.4, glow=('white', 0.30))
    spiral = np.linspace(0.6, 9.5, 26)
    kit.tube(np.stack([fish[0] + np.cos(spiral) * spiral * 0.019, fish[1] + np.sin(spiral) * spiral * 0.019, fish[2] + 0.068 - 0.25 * np.cos(spiral) * spiral * 0.019], axis=1), 0.017, 'neon', 5, glow=('sign', 0.9), share=0.1)
    for k in range(2):
        kit.box(c + vec(0.42 + 0.12 * k, -0.95, 0.75), c + vec(0.45 + 0.12 * k, -0.35, 1.62 - 0.12 * k), 'seaweed', bevel=0.004, share=0.4)
    for k in range(16):
        a, far = kit.rng.uniform(0, math.tau), kit.rng.uniform(0.25, 1.05)
        kit.lathe([(0.026, 0.0), (0.034, 0.02), (0.026, 0.035), (0.014, 0.02)], c + vec(math.cos(a) * far, math.sin(a) * far, 1.01), 'leaf', 8, share=0.03)
    # The catch: a loop of noodles over two sticks, long enough to stay in the soup when it is lifted.
    with kit.bobbing(0.16, 0.50, 0.1):
        grip = c + vec(-0.20, 0.10, 1.62)
        for s in (-1, 1):
            kit.tube([grip + vec(-0.42, s * 0.035 - 0.12, -0.05), grip + vec(0.55, s * 0.10 + 0.62, 0.66)], [0.026, 0.050], 'dark wood', 8, share=0.3)
            kit.tube([grip + vec(0.36, s * 0.087 + 0.482, 0.52), grip + vec(0.44, s * 0.092 + 0.542, 0.58)], 0.052, 'yellow paint', 8, share=0.05)
        for k in range(8):
            x = -0.30 + k * 0.075
            sway = 0.05 * math.sin(k * 2.1)
            kit.tube(curve([grip + vec(x, -0.15 + sway, -1.30), grip + vec(x + 0.03, -0.17, -0.75), grip + vec(x, -0.13, -0.18), grip + vec(x, -0.02, 0.09), grip + vec(x, 0.12, -0.16), grip + vec(x - 0.03, 0.15 - sway, -0.80), grip + vec(x, 0.12, -1.25)], 21), 0.036, 'noodle', 7, share=0.3, glow=('warm', 0.50))
    kit.move = np.eye(4)


def noodle_bar(kit):
    """0: an open counter, stools, steam and a giant bowl over the door."""
    kit.wall((0, PLOT, 0), LEFT, UP, PLOT, 4.4, [(0.5, 0.95, 7.3, 3.0), (8.0, 0.15, 9.4, 2.9)], 0.18, 'dark wood', share=1.2)
    room(kit, 0.3, 9.7, 3.1, 2.8, lamps=3, light=2.2)
    kit.box((-0.38, 2.6, 0.95), (0.30, 9.6, 1.05), 'wood', bevel=0.02, share=1.0)
    for i in range(12):
        kit.box((-0.02, 2.72 + i * 0.57, FLOOR), (0.01, 2.72 + i * 0.57 + 0.5, 0.95), 'wood', skip='XzZ', share=0.8)
    for y in np.linspace(3.1, 9.1, 6):
        stool(kit, -0.72, y)
        if kit.rng.random() < 0.8:
            kit.lathe([(0.07, 0), (0.14, 0.09), (0.15, 0.1), (0.13, 0.09), (0.0, 0.07)], (-0.18, y, 1.05), 'white paint', 10, share=0.4)
            kit.lathe([(0.12, 0.085), (0.0, 0.10)], (-0.18, y, 1.05), 'food', 8, share=0.2)
    for y in (3.6, 5.4, 7.6):
        kit.lathe([(0.26, 0), (0.29, 0.05), (0.29, 0.42), (0.27, 0.44), (0.0, 0.45)], (1.1, y, 1.0), 'steel', 14, share=0.5)
    kit.box((0.8, 2.8, 0.17), (1.6, 9.5, 1.0), 'steel', skip='Xz', share=0.6)
    shelves(kit, 2.45, 0.6, 9.4, 1.35, 4)
    for i, y in enumerate(np.linspace(3.2, 8.8, 7)):
        kit.quad((0.75, y + 0.33, 2.35), (0.75, y - 0.33, 2.35), (0.75, y - 0.33, 2.98), (0.75, y + 0.33, 2.98), 'menu', glow=('warm', 0.35), share=0.9)
    noren(kit, 2.7, 9.5, 3.02, 0.55)
    noren(kit, 0.65, 1.95, 2.9, 0.95)
    light_box(kit, 0.35, 9.65, 3.35, 4.45)
    kit.words('SLURP!', (-0.32, 4.40, 4.32), LEFT, UP, 0.84, 'noodle', 'strands', 'sign', 1.5)
    shingle(kit, 4.55, 2.74, arc(0, 0, 0.5, 0, 345, 24), slurp_mark, x=-0.42)
    # One noodle has got away: it runs along under the name and up into the bowl.
    kit.tube(curve([(-0.38, 0.62, 3.62), (-0.40, 0.95, 4.14), (-0.40, 1.28, 3.86), (-0.38, 1.10, 3.52), (-0.38, 1.7, 3.40), (-0.38, 3.4, 3.43), (-0.38, 5.2, 3.40), (-0.38, 6.9, 3.44), (-0.40, 7.45, 3.72), (-0.70, 7.62, 4.20), (-1.10, 7.90, 4.66)], 60), 0.026, 'neon', 6, glow=('warm', 1.5), share=0.25, flow=('chase', 0.2))
    for y in (0.45, 9.62):
        lantern(kit, (-0.62, y, 2.75), 0.27, 'sign', 1.1)
    great_bowl(kit)
    blade_sign(kit, '拉面', 1.3, 5.6, 'brush', 'solid', letter=0.98, wide=1.35, icon=slurp_mark)
    pipes(kit, 9.5, 4.5, 13.4)
    string_room(kit)
    upper_floors(kit, 'rose plaster', 4.4, 13.4)
    parapet(kit, 'rose plaster', 13.4)
    side_walls(kit, 'brick', 13.4)
    cables(kit, 4.6, 7.5, 3)
    crates(kit, -0.55, 0.35, 4)
    menu_board(kit, -0.95, 2.35)
    meters(kit, 2.05, 1.6, 1)
    street_lamp(kit, 5.2)


def wall_cradle(kit, y, z):
    """Triangular wall brackets and a fused supply under a projecting display."""
    for side in (-1, 1):
        u = y + side * 1.12
        kit.box((-0.14, u - 0.11, z - 0.84), (0, u + 0.11, z), 'iron', share=0.25)
        kit.tube([(-0.11, u, z - 0.71), (-1.44, u, z), (0, u, z)], 0.072, 'steel', 7, share=0.3)
        for h in (0.14, 0.77):
            kit.ball((-0.15, u, z - h), 0.045, 'steel', 6, share=0.1)
    kit.box((-0.34, y - 0.36, z - 0.48), (0, y + 0.36, z), 'machine', bevel=0.04, share=0.4)
    kit.tube([(-0.19, y, z - 0.42), (-0.23, y, z - 0.66), (-0.25, y + 0.34, z - 0.70),
              (-0.32, y + 0.70, z - 0.48), (-0.44, y + 0.76, z)], 0.027, 'cable', 6, share=0.12)


def self_lit(kit, start, paints, slot, power):
    """Paint that shines a little by itself, as if a lamp stood before it. start: the first face of the thing."""
    for k in range(start, len(kit.faces)):
        if kit.names[kit.mats[k]] in paints and kit.power[k] == 0:
            kit.slots[k], kit.power[k] = SLOT[slot], power


def pit_stick(kit):
    """The top of an arcade machine, big enough for a giant: a stick that is pushed about, two buttons that jump, lamps below."""
    start = len(kit.faces)
    kit.move[2, 3] = -0.62
    wall_cradle(kit, 4.65, 5.84)
    kit.box((-1.95, 2.56, 5.80), (0, 6.74, 6.60), 'blue paint', bevel=0.17, share=1.0)
    for i in range(6):  # whoever rides by sees it from below
        kit.box((-1.62, 2.98 + i * 0.60, 5.775), (-0.55, 3.30 + i * 0.60, 5.81), 'lamp', bevel=0.01, skip='Z', glow=('trim', 0.8), share=0.2)
    kit.quad((-1.955, 6.50, 5.98), (-1.955, 2.80, 5.98), (-1.955, 2.80, 6.10), (-1.955, 6.50, 6.10), 'white paint', share=0.2)
    for y in (2.84, 6.46):
        kit.box((-1.97, y - 0.06, 5.96), (-0.04, y + 0.06, 6.44), 'steel', bevel=0.03, share=0.25)
    for y in (3.3, 4.12):
        kit.lathe([(0.37, 0), (0.39, 0.08), (0.36, 0.15), (0, 0.15)], (-1.2, y, 6.58), 'iron', 16)
        with kit.bobbing(0, 0.14, 0.3 if y < 4 else 0.58):
            kit.lathe([(0.30, 0), (0.30, 0.25), (0.25, 0.30), (0, 0.30)], (-1.2, y, 6.53), 'lamp', 16, glow=('trim', 0.95))
    base = (-1.10, 5.58, 6.60)
    kit.lathe([(0.62, 0), (0.63, 0.10), (0.48, 0.16), (0.48, 0.28), (0.33, 0.36), (0, 0.36)], base, 'rubber', 24)
    with kit.swinging(5.58, 6.72 - 0.62, 0.31):
        kit.tube([base, (-1.10, 5.58, 8.69)], 0.16, 'steel', 12)
        kit.ball((-1.10, 5.58, 8.82), 0.85, 'cream glaze', 24, glow=('sign', 0.42))
        kit.lathe([(0.84, -0.09), (0.86, -0.05), (0.86, 0.05), (0.84, 0.09)], (-1.10, 5.58, 8.82), 'lamp', 24, glow=('sign', 1.6))
    for i in range(3):
        kit.tube([(-1.97, 3.42 + i, 6.3), (-1.97, 3.91 + i, 6.3)], 0.052, 'neon', 6, glow=('sign', 1.1), move=frame(i, 3))
    self_lit(kit, start, ('blue paint',), 'white', 0.16)
    kit.move = np.eye(4)


def arcade(kit):
    """1: cabinets glowing in the dark behind a wide front, and a marquee of bulbs."""
    kit.wall((0, PLOT, 0), LEFT, UP, PLOT, 5.0, [(0.55, 0.15, 9.45, 3.25)], 0.3, 'inner dark', share=1.2)
    room(kit, 0.4, 9.6, 3.3, 3.4, 'inner dark', 'inner dark', 0.8, 'trim', 4)
    for y in (2.6, 5.0, 7.4):
        kit.box((-0.05, y - 0.05, FLOOR), (0.06, y + 0.05, 3.25), 'steel', skip='zZX', share=0.5)
    for i, y in enumerate(np.linspace(0.9, 8.6, 7)):
        cabinet(kit, 0.9 + 0.35 * (i % 2), y, ['red paint', 'blue paint', 'mint paint', 'yellow paint'][i % 4])
    for i in range(3):
        cabinet(kit, 2.5, 1.6 + i * 2.7, 'blue paint')
    for k in range(5):
        z = 0.6 + k * 0.55
        kit.tube([(3.36, 0.5, z), (3.36, 9.5, z + 0.25 * math.sin(k * 2))], 0.025, 'neon', 5, glow=('sign' if k % 2 else 'trim', 0.8), share=0.1)
    # The marquee leans out over the pavement.
    kit.box((-1.35, 0.5, 3.35), (0.0, 9.5, 4.75), 'panel', bevel=0.06, skip='X', share=1.1)
    kit.words('PIXEL PIT', (-1.35, 5.0, 4.48), LEFT, UP, 0.86, 'lamps', 'solid', 'sign', 1.0, gap=1.8, stand=0.02)
    shingle(kit, 5.0, 2.78, STEPPED, pixel_mark, x=-0.35, swings=False)
    for y in (0.76, 9.24):
        kit.tube([(-1.38, y, 3.58), (-1.38, y, 4.52)], 0.04, 'neon', 7, glow=('trim', 1.1))
        for z in (3.54, 4.56):
            kit.ball((-1.38, y, z), 0.073, 'steel', 8)
    pit_stick(kit)
    blade_sign(kit, 'GAMES', 8.7, 5.3, 'blade', 'glitch', 'trim', 0.9, 'sign', letter=0.70, wide=1.15, icon=pixel_mark, border='corners', edge='sign')
    pipes(kit, 0.2, 5.0, 14.0)
    string_room(kit)
    upper_floors(kit, 'blue plaster', 5.0, 14.0, lit=0.45, columns=4, balcony=0.15)
    parapet(kit, 'blue plaster', 14.0)
    side_walls(kit, 'dark brick', 14.0)
    cables(kit, 5.0, 8.0, 3)
    vending(kit, 0.05, 'red paint', x=-0.75)
    toy_machines(kit, -0.50, 7.95, 3)
    street_lamp(kit, 5.0, slot='sign')


def cabinet(kit, x, y, mat):
    z = FLOOR + 0.02
    outline_ = [(0, 0), (0, 0.85), (-0.22, 0.95), (-0.22, 1.03), (0.03, 1.10), (0.16, 1.62), (-0.08, 1.70), (-0.08, 1.95), (0.55, 1.95), (0.55, 0)]
    pts = [(x + a, z + b) for a, b in outline_]
    n = len(pts)
    w = 0.72
    for i in range(n - 2):
        (x0, z0), (x1, z1) = pts[i], pts[i + 1]
        kind, glow, share = mat, None, 0.6
        if i == 4:
            kind, glow, share = 'screen', ('white', 0.9), 1.0
        if i == 6:
            kind, glow, share = 'screen', ('sign', 1.1), 0.7
        kit.quad((x0, y + w, z0), (x0, y, z0), (x1, y, z1), (x1, y + w, z1), kind, glow=glow, share=share)
    for yy, flip in ((y, 1), (y + w, -1)):
        ring = [(a, yy, b) for a, b in pts]
        kit.add(ring, [tuple(range(n))[::-flip]], mat, share=0.6)
    for k in range(3):
        kit.ball((x - 0.12, y + 0.36 + k * 0.11, z + 1.06), 0.028, 'lamp', 5, glow=('snack' if k % 2 else 'danger', 1.2), share=0.05)
    kit.tube([(x - 0.13, y + 0.18, z + 1.02), (x - 0.15, y + 0.18, z + 1.16)], 0.012, 'steel', 4, share=0.05)
    kit.ball((x - 0.15, y + 0.18, z + 1.17), 0.033, 'red paint', 6, share=0.05)


def tea_mount_box(kit, y, z, x=-0.16):
    """A weathered neon transformer box with wall plate, bolts and power conduit."""
    kit.box((-0.03, y - 0.05, z - 0.04), (0.01, y + 0.31, z + 0.36), 'iron', skip='X', share=0.2)
    kit.box((x, y, z), (-0.02, y + 0.26, z + 0.32), 'machine', bevel=0.018, skip='X', share=0.3)
    kit.box((x - 0.01, y + 0.04, z + 0.19), (x + 0.01, y + 0.22, z + 0.26), 'enamel', skip='X', share=0.1)
    for dy in (-0.02, 0.28):
        for dz in (-0.01, 0.33):
            kit.ball((-0.032, y + dy, z + dz), 0.016, 'steel', 6, share=0.04)
    kit.tube(curve([(x * 0.6, y + 0.13, z), (x * 0.5, y + 0.13, z - 0.22), (-0.04, y + 0.13, z - 0.38)], 6), 0.016, 'pipe', 5, share=0.08)


def tea_shingle(kit, y, z, shape, mark, size=1.08, x=-0.24, slot='trim'):
    """A cloud-shaped side sign hung by two steel rings from an iron bracket, swinging in the wind."""
    hook_z = z + size * 0.56
    # Static bolted wall plate, bracket arm, diagonal brace and feeder wire.
    kit.box((-0.04, y - 0.12, hook_z - 0.16), (0.02, y + 0.12, hook_z + 0.34), 'iron', skip='X', share=0.2)
    for dy in (-0.08, 0.08):
        for dz in (-0.11, 0.29):
            kit.ball((-0.044, y + dy, hook_z + dz), 0.016, 'steel', 6, share=0.03)
    kit.tube([(x - size - 0.14, y, hook_z), (0.02, y, hook_z)], 0.028, 'iron', 6, share=0.15)
    kit.ball((x - size - 0.16, y, hook_z), 0.042, 'iron', 8, share=0.06)
    kit.tube([(x - size * 0.68, y, hook_z), (0.02, y, hook_z + 0.28)], 0.020, 'iron', 5, share=0.12)
    kit.tube(curve([(-0.04, y + 0.04, hook_z - 0.08), (x - size * 0.25, y + 0.04, hook_z - 0.06), (x - size * 0.45, y, hook_z - 0.02)], 6), 0.010, 'cable', 4, share=0.05)
    # Swinging board and twin suspension links hanging from the rod.
    shape_arr, n = np.array(shape, float) * size, len(shape)
    middle = vec(x - size / 2, y, z)
    with kit.swinging(y, hook_z, 0.25):
        for rx in (x - size * 0.28, x - size * 0.72):
            kit.tube([(rx, y, hook_z - 0.01), (rx, y, z + size * 0.26)], 0.014, 'steel', 5, share=0.08)
            kit.ball((rx, y, hook_z), 0.026, 'steel', 6, share=0.04)
        for right in (BACK, STREET):
            out = np.cross(right, UP)
            face = [middle + right * a + UP * b + out * 0.06 for a, b in shape_arr]
            kit.add(face, [tuple(range(n))], 'panel', normals=np.tile(out, (n, 1)), share=0.5)
            kit.tube([*(p + out * 0.02 for p in face), face[0] + out * 0.02], 0.024, 'neon', 5, glow=(slot, 1.3), share=0.2)
            mark(kit, middle + out * 0.06, right, size * 0.76)
        edge = [middle + BACK * a + UP * b + vec(0, s * 0.06, 0) for s in (-1, 1) for a, b in shape_arr]
        kit.add(edge, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'steel', share=0.2)


def tea_hero_cup(kit, c):
    """A giant spinning bubble-tea cup with pearls rising up the straw beneath a raining 3D cloud."""
    # Bolted steel shelf, twin diagonal knee braces and transformer box.
    kit.box((-0.05, c[1] - 0.44, c[2] - 0.62), (0.02, c[1] + 0.44, c[2] + 0.14), 'iron', skip='X', share=0.3)
    kit.box((c[0] - 0.56, c[1] - 0.34, c[2] - 0.14), (0.02, c[1] + 0.34, c[2] - 0.02), 'iron', bevel=0.02, skip='X', share=0.4)
    for dy in (-0.28, 0.28):
        kit.tube([(c[0] - 0.34, c[1] + dy, c[2] - 0.14), (0.0, c[1] + dy, c[2] - 0.58)], 0.032, 'iron', 6, share=0.2)
        for dz in (-0.54, 0.06):
            kit.ball((-0.055, c[1] + dy * 1.25, c[2] + dz), 0.020, 'steel', 6, share=0.04)
    tea_mount_box(kit, c[1] + 0.48, c[2] - 0.18)
    kit.tube(curve([(-0.12, c[1] + 0.54, c[2] - 0.02), (c[0] * 0.45, c[1] + 0.38, c[2] - 0.24), (c[0], c[1] + 0.12, c[2] - 0.06)], 7), 0.016, 'cable', 5, share=0.08)
    # Slow-spinning cup body, pearls at the base, transparent dome lid and neon ribs.
    with kit.spinning(c[0], c[1], 0.8):
        kit.lathe([(0.44, -0.02), (0.48, 0.0), (0.48, 0.07), (0.44, 0.09)], c, 'steel', 18, share=0.3)
        kit.lathe([(0.0, 0.0), (0.42, 0.0), (0.46, 0.04), (0.64, 1.58), (0.68, 1.62), (0.68, 1.72), (0.62, 1.75)], c, 'white paint', 22, share=1.0)
        kit.lathe([(0.62, 1.75), (0.48, 2.02), (0.18, 2.13), (0.0, 2.15)], c, 'glass', 18, share=0.55)
        for k in range(8):
            a = k * math.tau / 8 + 0.25
            r = 0.46 + 0.02 * (k % 2)
            kit.ball(c + vec(math.cos(a) * r, math.sin(a) * r, 0.22 + 0.13 * (k % 2)), 0.085, 'panel', 8, share=0.14)
        kit.tube([c + vec(math.cos(a) * 0.70, math.sin(a) * 0.70, 1.67) for a in np.linspace(0, math.tau, 25)], 0.032, 'neon', 5, glow=('sign', 1.45), share=0.2)
        kit.tube([c + vec(math.cos(a) * 0.49, math.sin(a) * 0.49, 0.06) for a in np.linspace(0, math.tau, 19)], 0.030, 'neon', 5, glow=('trim', 1.4), share=0.2)
        for k in range(4):
            a = k * math.tau / 4 + math.pi / 4
            p0 = c + vec(math.cos(a) * 0.48, math.sin(a) * 0.48, 0.14)
            p1 = c + vec(math.cos(a) * 0.65, math.sin(a) * 0.65, 1.56)
            kit.tube([p0, p1], 0.018, 'neon', 5, glow=('trim', 1.15), share=0.1)
            for end in (p0, p1):
                kit.ball(end, 0.026, 'rubber', 6, share=0.04)
        for right in (LEFT, BACK, STREET, -LEFT):
            paw_icon(kit, c + np.cross(right, UP) * 0.57 + UP * 0.96, right, 0.74, 'sign')
    # Centered straw with five pearls rising sequentially along its shaft (single motion per part).
    straw_top = c + vec(0.0, 0.0, 3.08)
    kit.tube([c + vec(0.0, 0.0, 1.98), straw_top], 0.088, 'glass', 10, share=0.25)
    for side in (-0.095, 0.095):
        kit.tube([c + vec(side, 0.0, 2.04), straw_top + vec(side, 0.0, -0.02)], 0.016, 'neon', 5, glow=('sign', 1.2), share=0.1)
    kit.tube([straw_top, straw_top + vec(-0.08, 0.12, 0.22)], 0.082, 'red paint', 8, share=0.15)
    for k in range(5):
        pz = 2.18 + k * 0.20
        kit.ball(c + vec(0.0, 0.0, pz), 0.068, 'lamp', 8, glow=('trim', 1.75), share=0.08, move=frame(k, 5))
    # Fluffy 3D cloud canopy hovering above the cup, raining animated tapioca droplets.
    cloud_z = c[2] + 3.55
    kit.tube([(c[0] + 0.12, c[1], cloud_z + 0.05), (0.02, c[1], cloud_z + 0.05)], 0.032, 'iron', 6, share=0.15)
    kit.tube([(c[0] + 0.22, c[1], cloud_z + 0.05), (0.02, c[1], cloud_z + 0.36)], 0.020, 'iron', 5, share=0.10)
    kit.box((-0.04, c[1] - 0.16, cloud_z - 0.12), (0.02, c[1] + 0.16, cloud_z + 0.42), 'iron', skip='X', share=0.12)
    for dx, dy, dz, r in ((0.0, 0.0, 0.16, 0.44), (-0.18, -0.36, 0.02, 0.34), (-0.16, 0.36, 0.04, 0.35), (0.14, -0.22, 0.06, 0.32), (0.14, 0.22, 0.06, 0.32)):
        kit.ball(vec(c[0] + dx, c[1] + dy, cloud_z + dz), r, 'white paint', 12, squash=0.78, share=0.3)
    for right in (BACK, STREET):
        outline(kit, CLOUD, vec(c[0], c[1], cloud_z + 0.10) + np.cross(right, UP) * 0.40, right, 1.35, 'white', 1.2, 0.026, closed=True)
    for k in range(3):
        for i, (dx, dy) in enumerate(((-0.24, -0.36), (-0.34, 0.0), (-0.22, 0.36))):
            drop_z = cloud_z - 0.34 - 0.26 * ((k + i) % 3)
            kit.ball(vec(c[0] + dx, c[1] + dy, drop_z), 0.058, 'lamp', 8, glow=('trim', 1.65), share=0.06, move=frame(k, 3))
    kit.claim((c[0] - 0.85, c[1] - 0.88, c[2] - 0.65), (0.0, c[1] + 0.90, cloud_z + 0.68))


def tea_house(kit):
    """2: bubble tea: pink tiles, a round window, a spinning boba cup under a raining cloud."""
    kit.wall((0, PLOT, 0), LEFT, UP, PLOT, 4.2, [(0.7, 0.9, 5.6, 2.9), (6.6, 0.15, 8.0, 2.8)], 0.22, 'pink tile', share=1.2)
    room(kit, 0.4, 9.6, 3.0, 2.6, 'inner wall', 'floor tile', 2.6, 'warm', 3)
    kit.box((-0.35, 4.3, 0.92), (0.45, 9.4, 1.0), 'white paint', bevel=0.02, share=0.8)
    kit.box((0.5, 4.4, 0.2), (0.9, 9.3, 1.05), 'mint paint', skip='Xz', share=0.6)
    for y in np.arange(4.8, 9.2, 0.42):
        z = 1.05
        kit.lathe([(0.075, 0), (0.10, 0.28), (0.10, 0.3), (0.0, 0.33)], (0.7, y, z), 'food', 9, share=0.3)
        kit.tube([(0.7, y, z + 0.3), (0.74, y + 0.03, z + 0.45)], 0.012, 'cloth', 4, share=0.05)
    for y in (4.9, 6.2, 7.5, 8.8):
        kit.quad((1.4, y + 0.55, 2.05), (1.4, y - 0.55, 2.05), (1.4, y - 0.55, 2.85), (1.4, y + 0.55, 2.85), 'menu', glow=('warm', 0.8), share=1.0)
    shelves(kit, 2.25, 0.6, 9.4, 1.2, 4)
    awning(kit, 4.1, 9.7, 3.55, 1.35, 'mint awning')
    # Sign 1: main fascia store name on a bolted channel rail with transformer box.
    kit.box((-0.14, 4.25, 3.66), (0.02, 9.45, 4.32), 'panel', bevel=0.025, skip='X', share=0.7)
    for z in (3.65, 4.31):
        kit.box((-0.17, 4.22, z), (-0.01, 9.48, z + 0.035), 'steel', skip='X', share=0.25)
    for y in (4.35, 6.85, 9.35):
        kit.tube([(-0.14, y, 3.99), (0.02, y, 3.99)], 0.024, 'iron', 5, share=0.08)
        kit.ball((-0.155, y, 3.74), 0.016, 'steel', 6, share=0.03)
    kit.words('CLOUD TEA', (-0.16, 6.85, 4.22), LEFT, UP, 0.50, 'balloon', 'both', 'sign', 0.75, 'white')
    tea_mount_box(kit, 9.52, 3.78)
    # Sign 2: low swinging cloud-cup shingle on an iron scroll bracket.
    tea_shingle(kit, 3.45, 3.10, [(x * 1.15, y * 1.35) for x, y in CLOUD], lambda kit, at, right, size: cup_icon(kit, at - UP * 0.02, right, size * 0.72), 1.08)
    # Sign 3: giant 3D spinning boba cup with rising straw pearls and a raining cloud canopy.
    tea_hero_cup(kit, vec(-1.02, 1.92, 3.55))
    # Sign 4: single tall vertical blade sign with wall plates, leaving upper floors open and calm.
    blade_sign(kit, '奶茶', 9.05, 5.05, 'brush', 'hollow', 'trim', 1.2, letter=0.92, wide=1.28, icon=cloud_mark, border='double', edge='sign')
    for z in (5.35, 8.15):
        kit.box((-0.04, 8.90, z - 0.14), (0.02, 9.20, z + 0.14), 'iron', skip='X', share=0.12)
        for dy in (-0.10, 0.10):
            kit.ball((-0.046, 9.05 + dy, z), 0.016, 'steel', 6, share=0.03)
    tea_mount_box(kit, 9.26, 5.20)
    parapet(kit, 'teal plaster', 10.2)
    side_walls(kit, 'grey concrete', 10.2)
    pipes(kit, 0.15, 4.2, 10.2)
    string_room(kit)
    upper_floors(kit, 'teal plaster', 4.2, 10.2, lit=0.6, balcony=0.6)
    cables(kit, 4.4, 7.0, 3)
    for y in (0.5, 3.6, 9.6):
        plant(kit, (-0.45, y, FLOOR), 0.42)
    for k in range(2):
        table(kit, -1.15, 5.4 + k * 2.4)
    planter(kit, -0.42, 0.75, 3.2)
    menu_board(kit, -0.95, 3.75)
    street_lamp(kit, 3.6)


def table(kit, x, y):
    z = FLOOR
    kit.lathe([(0.0, 0.74), (0.38, 0.74), (0.40, 0.72), (0.38, 0.70), (0.0, 0.70)], (x, y, z), 'white paint', 16, share=0.5)
    kit.tube([(x, y, z), (x, y, z + 0.7)], 0.03, 'steel', 6, share=0.2)
    kit.lathe([(0.24, 0), (0.22, 0.03), (0.0, 0.05)], (x, y, z), 'steel', 10, share=0.2)
    stool(kit, x + 0.1, y - 0.6, 'mint paint')
    stool(kit, x + 0.1, y + 0.6, 'mint paint')
    kit.lathe([(0.05, 0), (0.065, 0.18), (0.0, 0.2)], (x - 0.1, y + 0.05, z + 0.74), 'food', 8, share=0.2)


def donut_dough(p, n, seed):
    """Fried, darker where it swam in the oil, pale round the middle."""
    return blend(plain('#c98a48', 0.25, 0.12)(p, n, seed), rgb('#f2cf97'), 0.7 * smoothstep(0.10, 0.02, np.abs(p[:, 1] - DONUT[1])))


def crumb(p, n, seed):
    holes = noise(p, 26, 4)
    return plain('#f7dfae', 0.12, 0.10)(p, n, seed) * (1 - 0.45 * smoothstep(0.58, 0.72, holes))[:, None]


DONUT = vec(-1.36, 6.45, 6.15)
MATERIALS.update({'dough': (donut_dough, 0.55, 0.0), 'crumb': (crumb, 0.85, 0.0), 'pink icing': (plain('#ff6fb4', 0.10, 0.05), 0.10, 0.0), 'lilac icing': (plain('#a884ff', 0.10, 0.05), 0.10, 0.0)})


def great_donut(kit):
    """A ring of dough 2.4 m high with a bite gone, turning on a shaft: pink icing on one side, lilac on the other, sprinkles that are lamps."""
    c, big, small = DONUT, 0.80, 0.37
    first, last = math.radians(68), math.radians(68 + 304)  # the bite is up on the right
    def skin(rows, grow, span, mat, share):
        """A part of the ring's surface. span(turn): from where to where round the dough, 0 is toward the pup."""
        turns = np.linspace(first, last, 61)
        verts, normals = [], []
        for turn in turns:
            a, b = span(turn)
            for at in np.linspace(a, b, rows):
                out = vec(math.cos(turn), 0, math.sin(turn)) * math.sin(at) + vec(0, -1, 0) * math.cos(at)
                verts.append(c + vec(math.cos(turn), 0, math.sin(turn)) * big + out * (small * vec(1, 0.86, 1) + grow))
                normals.append(out)
        kit.add(verts, [(i * rows + k, i * rows + k + 1, (i + 1) * rows + k + 1, (i + 1) * rows + k) for i in range(60) for k in range(rows - 1)], mat, normals=normals, share=share, glow=('white', 0.26 if 'icing' in mat else 0.14))
    drip = lambda turn, seed: 1.18 + 0.20 * math.sin(turn * 7 + seed) + 0.13 * math.sin(turn * 12 + seed * 3)
    hung(kit, c[0], c[1], c[2] + big + small + 0.02, big + small)
    with kit.spinning(c[0], c[1], 0.2):
        skin(25, 0.0, lambda turn: (0.0, math.tau), 'dough', 2.0)
        skin(13, 0.028, lambda turn: (-drip(turn, 0.4), drip(turn, 2.0)), 'pink icing', 1.4)
        skin(13, 0.028, lambda turn: (math.pi - drip(turn, 5.0), math.pi + drip(turn, 1.1)), 'lilac icing', 1.4)
        for turn, s in ((first, 1), (last, -1)):  # where the teeth went in: two hollows with a ridge between
            around, along = vec(math.cos(turn), 0, math.sin(turn)), vec(math.sin(turn), 0, -math.cos(turn)) * s
            rings = []
            for far in (1.0, 0.8, 0.55, 0.28, 0.0):
                for at in np.linspace(0, math.tau, 24, endpoint=False):
                    up, side = math.sin(at) * far, math.cos(at) * far
                    hollow = 0.16 * (1 - far ** 2) * (0.55 + 0.45 * abs(math.cos(up * 4.2)))
                    rings.append(c + around * (big + up * small) + vec(0, -side * small * 0.86, 0) - along * hollow)
            faces = [(i * 24 + k, i * 24 + (k + 1) % 24, (i + 1) * 24 + (k + 1) % 24, (i + 1) * 24 + k) for i in range(4) for k in range(24)]
            kit.add(rings, [f if s < 0 else f[::-1] for f in faces], 'crumb', normals=np.tile(along, (len(rings), 1)), share=0.8)
        for k in range(58):  # sprinkles
            turn, at = kit.rng.uniform(first + 0.15, last - 0.15), kit.rng.uniform(-0.85, 0.85) + (math.pi if k % 2 else 0.0)
            out = vec(math.cos(turn), 0, math.sin(turn)) * math.sin(at) + vec(0, -1, 0) * math.cos(at)
            spot = c + vec(math.cos(turn), 0, math.sin(turn)) * big + out * (small * vec(1, 0.86, 1) + 0.034)
            way = np.cross(out, kit.rng.normal(size=3))
            way *= 0.055 / np.linalg.norm(way)
            kit.tube([spot - way, spot + way], 0.017, 'lamp', 6, glow=(('trim', 'white', 'sign')[k % 3], 1.5), share=0.05)


def corner_store(kit):
    """3: the all-night shop, white light spilling out over the machines."""
    kit.wall((0, PLOT, 0), LEFT, UP, PLOT, 4.3, [(0.35, 0.45, 5.9, 2.95), (6.2, 0.15, 7.9, 2.95)], 0.16, 'white tile', share=1.2)
    room(kit, 0.2, 9.8, 3.05, 3.2, 'inner wall', 'floor tile', 3.0, 'white', 4)
    for y in (4.1, 5.95, 7.8, 9.65):
        kit.box((0.02, y - 0.03, 0.45), (0.09, y + 0.03, 2.95), 'steel', skip='zZX', share=0.4)
    for x in (0.7, 1.9):
        shelves(kit, x, 4.3, 9.5, FLOOR + 0.05, 4, 0.42)
    shelves(kit, 2.85, 0.4, 9.6, FLOOR + 0.05, 6, 0.46)
    for y in (4.6, 6.1, 7.3, 8.8):
        kit.quad((0.05, y + 0.4, 0.6), (0.05, y - 0.4, 0.6), (0.05, y - 0.4, 1.5), (0.05, y + 0.4, 1.5), 'poster', share=1.0)
    x = -0.55
    kit.box((x, 0.0, 3.1), (0.0, PLOT, 4.2), 'white paint', bevel=0.03, skip='X', share=1.0)
    for z0, z1, slot in ((3.14, 3.24, 'trim'), (3.27, 3.33, 'sign'), (4.08, 4.16, 'trim')):
        kit.box((x - 0.02, 0.08, z0), (x, PLOT - 0.08, z1), 'lamp', skip='X', glow=(slot, 1.1), share=0.25)
    kit.box((x - 0.05, 6.75, 3.37), (x, 8.65, 4.05), 'panel', bevel=0.02, skip='X', share=0.5)
    kit.words('24H', (x - 0.05, 7.6, 3.98), LEFT, UP, 0.50, 'corp', 'solid', 'trim', 1.1, thick=0.02)
    kit.words('NIBBLe', (x, 4.75, 3.98), LEFT, UP, 0.56, 'corp', 'solid', 'sign', 1.0)
    # The end of the band is a window of lamps: a pup eats its way along a row of crumbs.
    kit.box((x - 0.04, 0.35, 3.40), (x, 2.75, 4.02), 'panel', bevel=0.02, skip='X', share=0.4)
    for k in range(4):
        at = vec(x - 0.04, 2.42 - k * 0.56, 3.71)
        gape = 0.16 if k % 2 else 0.05
        outline(kit, [(0.30, gape), (0.0, 0.0), (0.30, -gape), (0.20, -0.30), (-0.22, -0.30), (-0.34, 0.0), (-0.30, 0.18), (-0.26, 0.46), (-0.08, 0.26), (0.14, 0.26)], at, LEFT, 0.50, 'sign', 1.6, 0.022, closed=True, move=frame(k, 4))
        kit.ball(at + vec(-0.05, -0.33, -0.01), 0.030, 'lamp', 6, glow=('warm', 1.8), share=0.03)
    shingle(kit, 6.25, 2.55, [(a * 1.16, b * 1.16) for a, b in BITTEN], nibble_mark, x=-0.30, slot='sign')
    vending(kit, 0.25, 'blue paint')
    vending(kit, 1.35, 'red paint')
    wall_screen(kit, 6.75, 9.55, 4.9, 10.6, phase=0.25)
    great_donut(kit)
    kit.box((-0.95, 8.6, FLOOR), (-0.4, 9.5, 1.05), 'plastic', bevel=0.04, share=0.5)
    bicycle(kit, -0.62, 3.55)
    boxes_heap(kit, -0.62, 6.0)
    bins(kit, -0.48, 4.55, ('dull blue', 'bin green'))
    pipes(kit, 9.6, 4.3, 16.3)
    string_room(kit)
    upper_floors(kit, 'grey concrete', 4.3, 16.3, lit=0.5, columns=4, balcony=0.45)
    parapet(kit, 'grey concrete', 16.3)
    side_walls(kit, 'grey concrete', 16.3)
    cables(kit, 4.5, 9.0, 5)
    street_lamp(kit, 5.4, slot='sign')


def bao_mount_box(kit, y, z, x=-0.18):
    """A wall-bolted neon transformer housing and conduit pipe for the dumpling shop."""
    kit.box((-0.03, y - 0.05, z - 0.04), (0.01, y + 0.31, z + 0.36), 'iron', skip='X', share=0.2)
    kit.box((x, y, z), (-0.02, y + 0.26, z + 0.32), 'machine', bevel=0.018, skip='X', share=0.3)
    kit.box((x - 0.01, y + 0.04, z + 0.19), (x + 0.01, y + 0.22, z + 0.26), 'enamel', skip='X', share=0.1)
    for dy in (-0.02, 0.28):
        for dz in (-0.01, 0.33):
            kit.ball((-0.032, y + dy, z + dz), 0.016, 'steel', 6, share=0.04)
    kit.tube(curve([(x * 0.6, y + 0.13, z), (x * 0.5, y + 0.13, z - 0.20), (-0.04, y + 0.13, z - 0.36)], 6), 0.016, 'pipe', 5, share=0.08)


def bao_shingle(kit, y, z, shape, mark, size=0.96, x=-0.22, slot='trim'):
    """A scalloped side sign suspended on twin steel links so it sways gently along the street."""
    hook_z = z + size * 0.56
    kit.box((-0.04, y - 0.11, hook_z - 0.14), (0.02, y + 0.11, hook_z + 0.30), 'iron', skip='X', share=0.2)
    for dy in (-0.07, 0.07):
        for dz in (-0.09, 0.25):
            kit.ball((-0.044, y + dy, hook_z + dz), 0.015, 'steel', 6, share=0.03)
    kit.tube([(x - size - 0.12, y, hook_z), (0.02, y, hook_z)], 0.026, 'iron', 6, share=0.15)
    kit.ball((x - size - 0.14, y, hook_z), 0.040, 'iron', 8, share=0.06)
    kit.tube([(x - size * 0.65, y, hook_z), (0.02, y, hook_z + 0.26)], 0.019, 'iron', 5, share=0.12)
    kit.tube(curve([(-0.04, y - 0.04, hook_z - 0.06), (x - size * 0.28, y - 0.04, hook_z - 0.05), (x - size * 0.45, y, hook_z - 0.01)], 6), 0.010, 'cable', 4, share=0.05)
    shape_arr, n = np.array(shape, float) * size, len(shape)
    middle = vec(x - size / 2, y, z)
    with kit.swinging(y, hook_z, 0.65):
        for rx in (x - size * 0.28, x - size * 0.72):
            kit.tube([(rx, y, hook_z - 0.01), (rx, y, z + size * 0.38)], 0.014, 'steel', 5, share=0.08)
            kit.ball((rx, y, hook_z), 0.025, 'steel', 6, share=0.04)
        for right in (BACK, STREET):
            out = np.cross(right, UP)
            face = [middle + right * a + UP * b + out * 0.06 for a, b in shape_arr]
            kit.add(face, [tuple(range(n))], 'panel', normals=np.tile(out, (n, 1)), share=0.5)
            kit.tube([*(p + out * 0.02 for p in face), face[0] + out * 0.02], 0.024, 'neon', 5, glow=(slot, 1.3), share=0.2)
            mark(kit, middle + out * 0.06, right, size * 0.78)
        edge = [middle + BACK * a + UP * b + vec(0, s * 0.06, 0) for s in (-1, 1) for a, b in shape_arr]
        kit.add(edge, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'steel', share=0.2)


def bao_hero_steamers(kit, x, y_mid, z_base):
    """Twin 3D bamboo steamer towers whose lids lift on steam while the two bao brothers take turns peeking out."""
    # Heavy bolted shelf bracket, three knee braces, transformer housing and power cables.
    kit.box((-0.05, y_mid - 1.45, z_base - 0.56), (0.02, y_mid + 1.45, z_base + 0.08), 'iron', skip='X', share=0.35)
    kit.box((x - 0.64, y_mid - 1.38, z_base - 0.14), (0.02, y_mid + 1.38, z_base), 'iron', bevel=0.022, skip='X', share=0.5)
    for dy in (-1.12, 0.0, 1.12):
        kit.tube([(x - 0.42, y_mid + dy, z_base - 0.14), (0.0, y_mid + dy, z_base - 0.52)], 0.032, 'iron', 6, share=0.2)
        for dz in (-0.46, 0.02):
            kit.ball((-0.056, y_mid + dy, z_base + dz), 0.020, 'steel', 6, share=0.04)
    bao_mount_box(kit, y_mid + 1.48, z_base + 0.06)
    kit.tube(curve([(-0.14, y_mid + 1.54, z_base + 0.12), (x * 0.5, y_mid + 1.25, z_base - 0.18), (x, y_mid + 0.64, z_base - 0.04)], 7), 0.016, 'cable', 5, share=0.08)
    turns = np.linspace(0, math.tau, 25)
    for brother, (dy, phase) in enumerate(((-0.66, 0.0), (0.66, 0.5))):
        c = vec(x, y_mid + dy, z_base)
        # Two stacked bamboo steamer tiers with dark wood rims and glowing warm steam interior.
        for tier in range(2):
            tz = c[2] + tier * 0.35
            kit.lathe([(0.0, 0.0), (0.52, 0.0), (0.54, 0.04), (0.54, 0.31), (0.50, 0.34), (0.46, 0.28), (0.0, 0.26)], (c[0], c[1], tz), 'steam basket', 22, share=0.8)
            for rim in (0.01, 0.29):
                kit.lathe([(0.54, rim), (0.57, rim + 0.01), (0.57, rim + 0.05), (0.54, rim + 0.06)], (c[0], c[1], tz), 'dark wood', 22, share=0.35)
        kit.tube([vec(c[0] + math.cos(a) * 0.58, c[1] + math.sin(a) * 0.58, c[2] + 0.36) for a in turns], 0.024, 'neon', 5, glow=('sign', 1.35), share=0.18)
        kit.lathe([(0.44, 0.0), (0.0, 0.02)], (c[0], c[1], c[2] + 0.66), 'lamp', 16, glow=('warm', 1.1), share=0.2)
        # Domed bamboo lid lifting up 0.46 m on steam and settling back down.
        lid_z = c[2] + 0.70
        with kit.bobbing(0.0, 0.46, phase):
            kit.lathe([(0.54, 0.0), (0.57, 0.02), (0.57, 0.09), (0.50, 0.16), (0.32, 0.27), (0.14, 0.32), (0.0, 0.33)], (c[0], c[1], lid_z), 'steam basket', 22, share=0.7)
            kit.lathe([(0.56, 0.0), (0.59, 0.01), (0.59, 0.06), (0.56, 0.07)], (c[0], c[1], lid_z), 'dark wood', 22, share=0.3)
            kit.tube(curve([(c[0], c[1] - 0.14, lid_z + 0.30), (c[0], c[1], lid_z + 0.41), (c[0], c[1] + 0.14, lid_z + 0.30)], 7), 0.028, 'dark wood', 6, share=0.15)
            kit.tube([vec(c[0] + math.cos(a) * 0.60, c[1] + math.sin(a) * 0.60, lid_z + 0.03) for a in turns], 0.022, 'neon', 5, glow=('trim', 1.35), share=0.16)
        # Smiling bao brother peeking out into the steam gap as its lid rises.
        bun_z = c[2] + 0.46
        with kit.bobbing(0.0, 0.32, phase):
            kit.lathe([(0.0, 0.0), (0.32, 0.02), (0.38, 0.15), (0.34, 0.29), (0.20, 0.39), (0.07, 0.43), (0.0, 0.41)], (c[0], c[1], bun_z), 'cream glaze', 20, share=0.7)
            kit.ball((c[0], c[1], bun_z + 0.42), 0.052, 'lamp', 8, glow=('sign', 1.5), share=0.06)
            for face_dir in (vec(-1.0, 0.0, 0.0), vec(0.0, -1.0, 0.0)):
                side_vec = np.cross(UP, face_dir)
                for s in (-1, 1):
                    eye_at = vec(c[0], c[1], bun_z + 0.23) + face_dir * 0.35 + side_vec * (s * 0.11)
                    kit.ball(eye_at, 0.032, 'panel', 8, share=0.05)
                    cheek_at = vec(c[0], c[1], bun_z + 0.16) + face_dir * 0.36 + side_vec * (s * 0.16)
                    kit.ball(cheek_at, 0.036, 'lamp', 7, glow=('sign', 1.25), share=0.05)
                smile = [vec(c[0], c[1], bun_z + 0.15 - 0.025 * math.cos(t * math.pi)) + face_dir * 0.37 + side_vec * (t * 0.08) for t in np.linspace(-1, 1, 5)]
                kit.tube(smile, 0.014, 'panel', 5, share=0.04)
        # Rising three-frame neon steam wisps positioned below the street lantern string height.
        for k in range(3):
            wz = c[2] + 1.48 + k * 0.20
            wisp = curve([(c[0] - 0.10, c[1] - 0.14 + 0.08 * brother, wz), (c[0] - 0.12, c[1] - 0.02 + 0.08 * brother, wz + 0.10), (c[0] - 0.10, c[1] + 0.10 + 0.08 * brother, wz + 0.18)], 6)
            kit.tube(wisp, 0.020, 'neon', 5, glow=('white', 1.25), share=0.08, move=frame(k, 3))
    kit.claim((x - 0.72, y_mid - 1.50, z_base - 0.60), (0.0, y_mid + 1.85, z_base + 2.20))


def dumpling_house(kit):
    """4: steam baskets in the window, tiles, a row of lanterns, and two animated bao brothers."""
    kit.wall((0, PLOT, 0), LEFT, UP, PLOT, 4.6, [(0.6, 0.15, 2.1, 2.9), (2.7, 1.0, 9.4, 2.9)], 0.24, 'green tile', share=1.2)
    room(kit, 0.4, 9.6, 3.1, 2.8, 'inner wall', 'floor tile', 2.6, 'warm', 3)
    kit.box((-0.30, 0.5, 0.95), (0.5, 7.4, 1.04), 'steel', bevel=0.015, share=0.7)
    for y in np.arange(0.95, 7.1, 0.72):
        for r in range(kit.rng.integers(2, 6)):
            z = 1.04 + r * 0.17
            kit.lathe([(0.27, 0), (0.29, 0.02), (0.29, 0.13), (0.27, 0.15), (0.24, 0.13), (0.0, 0.12)], (0.08, y, z), 'steam basket', 14, share=0.5)
        for k in range(5):
            a = k * math.tau / 5
            kit.ball((0.08 + math.cos(a) * 0.14, y + math.sin(a) * 0.14, z + 0.17), 0.075, 'food', 7, 0.7, share=0.15)
    shelves(kit, 2.45, 0.6, 9.4, 1.3, 4)
    for y in np.linspace(1.4, 6.8, 5):
        kit.quad((0.9, y + 0.4, 2.2), (0.9, y - 0.4, 2.2), (0.9, y - 0.4, 2.9), (0.9, y + 0.4, 2.9), 'menu', glow=('warm', 0.5), share=0.9)
    awning(kit, 0.3, 7.6, 3.45, 1.15, 'red awning', 0.6)
    # Sign 1: main fascia light-box with bolted end-clamps and transformer housing.
    light_box(kit, 0.3, 9.7, 3.6, 4.6, 'trim', x=-0.35)
    for y in (0.27, 9.70):
        kit.box((-0.38, y, 3.57), (0.02, y + 0.06, 4.63), 'iron', skip='X', share=0.2)
        for z in (3.68, 4.52):
            kit.ball((-0.39, y + 0.03, z), 0.018, 'steel', 6, share=0.03)
    kit.words('BAO BROS', (-0.35, 5.6, 4.44), LEFT, UP, 0.68, 'inline', 'both', 'sign', 0.8, 'trim', thick=0.09)
    bros_mark(kit, vec(-0.35, 1.7, 4.10), LEFT, 0.95)
    bao_mount_box(kit, 9.46, 4.68)
    # Sign 2: low swinging scalloped side sign.
    bao_shingle(kit, 8.25, 2.62, SCALLOP, bros_mark, 0.96, x=-0.22)
    for y in np.linspace(0.6, 7.0, 5):
        lantern(kit, (-1.38, y, 2.45), 0.21, 'sign', 1.2)
    kit.tube([(-1.38, 0.2, 2.92), (-1.38, 9.8, 2.92)], 0.012, 'cable', 4, share=0.1)
    # Sign 3: giant twin 3D bamboo steamer stacks with bobbing lids and peeking bao brothers.
    start = len(kit.faces)
    bao_hero_steamers(kit, -0.98, 5.55, 4.96)
    self_lit(kit, start, ('steam basket', 'cream glaze', 'dark wood'), 'warm', 0.24)
    # Sign 4: single tall vertical blade sign with wall plates, keeping upper floors clean.
    blade_sign(kit, '大包', 1.95, 5.45, 'brush', 'discs', 'sign', 0.7, letter=1.0, wide=1.45, icon=bros_mark, border='corners')
    for z in (5.75, 8.75):
        kit.box((-0.04, 1.80, z - 0.14), (0.02, 2.10, z + 0.14), 'iron', skip='X', share=0.12)
        for dy in (-0.10, 0.10):
            kit.ball((-0.046, 1.95 + dy, z), 0.016, 'steel', 6, share=0.03)
    bao_mount_box(kit, 1.48, 5.60)
    crates(kit, -0.6, 8.0, 6, 'dull blue')
    menu_board(kit, -0.95, 7.75)
    pipes(kit, 0.12, 4.6, 13.6)
    string_room(kit)
    upper_floors(kit, 'ochre plaster', 4.6, 13.6, lit=0.6, balcony=0.4)
    parapet(kit, 'ochre plaster', 13.6)
    side_walls(kit, 'brick', 13.6)
    cables(kit, 4.8, 8.0, 4)
    street_lamp(kit, 4.7)


MATERIALS.update({'cream glaze': (plain('#fff0da', 0.07, 0.10), 0.10, 0.0), 'ginger glaze': (plain('#e8913a', 0.10, 0.10), 0.10, 0.0)})


def lucky_dog(kit):
    """A glazed shop guardian. The waving paw slides over a fixed sleeve."""
    start = len(kit.faces)
    kit.move[2, 3] = -0.55
    wall_cradle(kit, 4.67, 5.38)
    kit.box((-2.05, 3.12, 5.34), (0, 6.24, 5.68), 'dark wood', bevel=0.09)
    kit.tube([(-2.06, 3.28, 5.53), (-2.06, 6.08, 5.53)], 0.04, 'neon', 7, glow=('trim', 1.1))
    kit.ball((-0.95, 4.72, 6.49), 0.91, 'cream glaze', 20, squash=1.14)
    kit.ball((-1.04, 4.72, 7.90), 1.05, 'cream glaze', 24, squash=0.92)
    kit.lathe([(0.75, -0.14), (0.80, 0), (0.75, 0.14)], (-1, 4.72, 7.16), 'red paint', 22)
    kit.ball((-1.85, 4.72, 7.05), 0.17, 'lamp', 12, glow=('warm', 1.3))
    for side in (-1, 1):
        y = 4.72 + side * 0.68
        kit.lathe([(0.40, 0), (0.34, 0.36), (0.08, 1.02), (0, 1.05)], (-1, y, 8.27), 'ginger glaze', 12, axis=(0, side * 0.27, 1))
        kit.ball((-1.48, y, 5.87), 0.37, 'cream glaze', 12, squash=0.72)
        kit.tube([(-1.94, 4.72 + side * 0.20, 7.99), (-2.02, 4.72 + side * 0.35, 8.13),
                  (-1.88, 4.72 + side * 0.54, 8.0)], 0.068, 'rubber', 8)
        kit.ball((-2.01, 4.72 + side * 0.17, 7.71), 0.265, 'cream glaze', 14, squash=0.76)
    kit.ball((-2.24, 4.72, 7.82), 0.135, 'rubber', 12, squash=0.76)
    kit.ball((-1.54, 5.36, 6.49), 0.38, 'cream glaze', 14, squash=1.25)
    kit.tube([(-1.27, 4.22, 6.24), (-1.43, 3.57, 6.60), (-1.54, 3.50, 7.02)], 0.33, 'cream glaze', 14)
    with kit.bobbing(0.26, 0.38, 0.66):
        kit.ball((-1.66, 3.50, 7.18), 0.45, 'cream glaze', 16, squash=1.24)
        kit.ball((-2.08, 3.50, 7.17), 0.21, 'lamp', 12, glow=('sign', 0.8))
        for i in (-1, 0, 1):
            kit.ball((-1.99, 3.50 + i * 0.21, 7.48 - abs(i) * 0.08), 0.092, 'lamp', 8, glow=('sign', 1.2))
    # Two lamps on the shelf light it from below.
    for y in (3.75, 5.75):
        kit.lathe([(0.10, 0.0), (0.13, 0.10), (0.115, 0.13)], (-1.88, y, 5.68), 'iron', 10, axis=(0.5, 0, 1), share=0.1)
        kit.lathe([(0.11, 0.115), (0.0, 0.12)], (-1.88, y, 5.68), 'lamp', 10, axis=(0.5, 0, 1), glow=('warm', 3.0), share=0.1)
    self_lit(kit, start, ('cream glaze', 'ginger glaze'), 'white', 0.24)
    kit.move = np.eye(4)


def back_lane(kit):
    """5: a closed garage with a painted shutter, a scooter, stairs, too many air conditioners."""
    kit.wall((0, PLOT, 0), LEFT, UP, PLOT, 4.2, [(2.6, 0.15, 7.4, 3.0), (8.3, 0.15, 9.35, 2.5)], 0.25, 'brick', share=1.3)
    kit.quad((0.22, 7.4, 0.15), (0.22, 2.6, 0.15), (0.22, 2.6, 3.0), (0.22, 7.4, 3.0), 'graffiti', share=1.6)
    kit.box((0.18, 0.65, 0.15), (0.24, 1.7, 2.5), 'mint paint', skip='XzZ', share=0.8)
    kit.box((0.10, 0.76, 1.1), (0.18, 0.80, 1.3), 'steel', share=0.1)
    kit.box((-0.3, 2.4, 3.05), (0.0, 7.6, 3.35), 'iron', bevel=0.03, skip='X', share=0.5)
    kit.box((-0.35, 4.3, 3.42), (-0.05, 5.7, 3.5), 'iron', share=0.2)
    kit.box((-0.33, 4.35, 3.37), (-0.08, 5.65, 3.42), 'lamp', skip='Z', glow=('white', 2.6), share=0.2)
    for y, z, w, h in ((8.0, 1.0, 0.7, 1.0), (8.75, 1.2, 0.65, 0.9), (9.3, 0.75, 0.6, 0.85), (1.95, 1.3, 0.5, 0.75), (8.3, 2.15, 0.9, 0.6)):
        seed = kit.rng.random()
        kit.box((-0.012, y, z), (0.0, y + w, z + h), 'poster', skip='X', seed=seed, share=1.2)
    kit.box((-0.14, 2.45, 3.56), (0, 7.55, 4.16), 'panel', bevel=0.02, skip='X', share=0.6)
    kit.words('LUCKY PAW', (-0.14, 5.0, 4.10), LEFT, UP, 0.48, 'blade', 'glitch', 'trim', 1.1, 'sign')
    shingle(kit, 2.25, 2.62, arc(0, 0, 0.5, 30, 330, 6), coin_mark)
    fire_stairs(kit, 6.6, 4.3, 3)
    blade_screen(kit, 9.55, 5.2, 1.85, 4.3, phase=0.75)
    lucky_dog(kit)
    scooter(kit, -1.15, 6.2)
    boxes_heap(kit, -0.62, 8.2)
    bins(kit, -0.48, 0.35, ('bin green', 'dull blue'))
    sacks(kit, -0.42, 2.45, 3)
    bicycle(kit, -0.60, 4.1, 'enamel')
    meters(kit, 7.5, 2.6, 2)
    power_pole(kit, 1.55)
    kit.lathe([(0.24, 0), (0.28, 0.06), (0.30, 0.8), (0.33, 0.82), (0.33, 0.88), (0.1, 0.96), (0.0, 0.97)], (-0.45, 2.0, FLOOR), 'pipe', 14, share=0.6)
    pipes(kit, 7.7, 0.2, 4.2)
    pipes(kit, 0.12, 0.2, 13.2)
    string_room(kit)
    upper_floors(kit, 'dark brick', 4.2, 13.2, lit=0.55, columns=3, balcony=0.2)
    for z, y in ((4.4, 0.6), (4.4, 3.4), (7.4, 3.5), (10.4, 0.6), (7.4, 0.6), (10.4, 2.2), (4.4, 1.7)):
        if kit.free((-0.46, y - 0.04, z - 0.1), (0, y + 1.05, z + 0.62)):
            cooler(kit, y, z)
    parapet(kit, 'dark brick', 13.2)
    side_walls(kit, 'dark brick', 13.2)
    cables(kit, 4.3, 9.0, 6)
    street_lamp(kit, 5.0)


def fire_stairs(kit, y, low, floors):
    for f in range(floors):
        z = low + 0.55 + f * 3.0
        kit.box((-1.0, y, z), (0, y + 2.6, z + 0.06), 'iron', skip='X', share=0.5)
        rail(kit, y, y + 2.6, z + 0.06, -0.98, 0.9)
        if f < floors - 1:
            for k in range(12):
                t = k / 12
                kit.box((-0.85, y + 0.25 + t * 1.9, z + 0.1 + t * 2.95), (-0.35, y + 0.45 + t * 1.9, z + 0.13 + t * 2.95), 'iron', share=0.15)
            for x in (-0.87, -0.33):
                kit.tube([(x, y + 0.3, z + 0.05), (x, y + 2.3, z + 3.05)], 0.03, 'iron', 4, share=0.2)


def scooter(kit, x, y):
    """A delivery scooter on its stand, a snack box on the back."""
    z = FLOOR
    for dy in (-0.62, 0.62):
        kit.lathe([(0.14, -0.05), (0.25, -0.06), (0.27, 0.0), (0.25, 0.06), (0.14, 0.05)], (x, y + dy, z + 0.27), 'rubber', 16, axis=(1, 0, 0), share=0.4)
        kit.lathe([(0.0, -0.045), (0.13, -0.04), (0.15, 0.0), (0.13, 0.04), (0.0, 0.045)], (x, y + dy, z + 0.27), 'steel', 12, axis=(1, 0, 0), share=0.3)
    kit.tube(curve([(x, y + 0.55, z + 0.42), (x, y + 0.40, z + 0.32), (x, y, z + 0.28), (x, y - 0.3, z + 0.45), (x, y - 0.62, z + 0.55)], 11), [0.10, 0.13, 0.14, 0.14, 0.14, 0.15, 0.17, 0.19, 0.19, 0.17, 0.12], 'mint paint', 10, share=0.7)
    kit.tube(curve([(x, y + 0.60, z + 0.34), (x, y + 0.52, z + 0.72), (x, y + 0.42, z + 1.02)], 7), [0.09, 0.12, 0.13, 0.12, 0.10, 0.08, 0.06], 'mint paint', 10, share=0.6)
    kit.tube([(x - 0.3, y + 0.36, z + 1.05), (x, y + 0.43, z + 1.03), (x + 0.3, y + 0.36, z + 1.05)], 0.022, 'rubber', 6, share=0.2)
    kit.ball((x, y + 0.56, z + 0.93), 0.085, 'lamp', 8, glow=('warm', 1.6), share=0.15)
    kit.tube(curve([(x, y - 0.55, z + 0.76), (x, y - 0.2, z + 0.75), (x, y + 0.02, z + 0.70)], 6), [0.08, 0.13, 0.14, 0.13, 0.12, 0.06], 'dark wood', 9, share=0.4)
    kit.box((x - 0.24, y - 0.95, z + 0.72), (x + 0.24, y - 0.48, z + 1.2), 'red paint', bevel=0.04, share=0.8)
    paw_icon(kit, vec(x - 0.24, y - 0.715, z + 0.96), LEFT, 0.34, 'white')
    kit.box((x - 0.08, y - 0.86, z + 0.55), (x + 0.08, y - 0.82, z + 0.62), 'lamp', glow=('tail', 1.4), share=0.1)


SHOPS = [noodle_bar, arcade, tea_house, corner_store, dumpling_house, back_lane]


# ---- unwrap, bake, paint, save ----

def painted(pixels_at, facing, mat, seed, names):
    color = np.zeros(mat.shape + (3,), np.float32)
    for i, name in enumerate(names):
        at = mat == i
        if at.any():
            color[at] = np.clip(MATERIALS[name][0](pixels_at[at].astype(float), facing[at].astype(float), seed[at].astype(float)), 0, 1)
    return color


def spread(image, known, rounds=8):
    image, known = image.copy(), known.copy()
    for _ in range(rounds):
        for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            near = np.roll(known, shift, axis) & ~known
            image[near] = np.roll(image, shift, axis)[near]
            known |= near
    return image


def surface_maps(thing, size):
    """Where is every texel, which way does it face, and what is it made of?"""
    def emit(source, shift):
        def build(nodes, links, output):
            glow = nodes.new('ShaderNodeEmission')
            links.new(glow.outputs[0], output.inputs[0])
            add = nodes.new('ShaderNodeVectorMath')
            add.inputs[1].default_value = (shift,) * 3
            links.new(source(nodes), add.inputs[0])
            links.new(add.outputs[0], glow.inputs[0])
        return build

    def values(nodes):
        join = nodes.new('ShaderNodeCombineXYZ')
        tree = join.id_data
        for i, name in enumerate(('mat', 'seed', 'power')):
            node = nodes.new('ShaderNodeAttribute')
            node.attribute_name = name
            tree.links.new(node.outputs['Fac'], join.inputs[i])
        return join.outputs[0]
    out = {}
    for name, source, shift in (('where', lambda nodes: nodes.new('ShaderNodeNewGeometry').outputs['Position'], 20), ('facing', lambda nodes: nodes.new('ShaderNodeNewGeometry').outputs['Normal'], 2), ('values', values, 1)):
        thing.data.materials.clear()
        thing.data.materials.append(studio.material(name, emit(source, shift)))
        out[name] = studio.bake([thing], 'EMIT', size, name, samples=1, margin=0)[..., :3] - shift
    out['filled'] = out['where'][..., 0] > -19
    return out


def glowing(color_image, slots, strength):
    """The shop with only some of its lights on. slots: numbers of the light slots to switch on."""
    def build(nodes, links, output):
        shader = nodes.new('ShaderNodeBsdfDiffuse')
        look = nodes.new('ShaderNodeTexImage')
        look.image = color_image
        links.new(look.outputs[0], shader.inputs[0])
        light = nodes.new('ShaderNodeEmission')
        links.new(look.outputs[0], light.inputs[0])
        slot, power = nodes.new('ShaderNodeAttribute'), nodes.new('ShaderNodeAttribute')
        slot.attribute_name, power.attribute_name = 'slot', 'power'
        total = None
        for s in slots:
            same = nodes.new('ShaderNodeMath')
            same.operation = 'COMPARE'
            same.inputs[1].default_value, same.inputs[2].default_value = s, 0.3
            links.new(slot.outputs['Fac'], same.inputs[0])
            if total is None:
                total = same
            else:
                both = nodes.new('ShaderNodeMath')
                links.new(total.outputs[0], both.inputs[0])
                links.new(same.outputs[0], both.inputs[1])
                total = both
        for value in (power.outputs['Fac'], None):
            times = nodes.new('ShaderNodeMath')
            times.operation = 'MULTIPLY'
            links.new(total.outputs[0], times.inputs[0])
            if value is None:
                times.inputs[1].default_value = strength
            else:
                links.new(value, times.inputs[1])
            total = times
        links.new(total.outputs[0], light.inputs[1])
        both = nodes.new('ShaderNodeAddShader')
        links.new(shader.outputs[0], both.inputs[0])
        links.new(light.outputs[0], both.inputs[1])
        links.new(both.outputs[0], output.inputs[0])
    return studio.material('lit', build)


LIGHT_PASSES = [[SLOT['sign']], [SLOT['trim']], [SLOT['warm'], SLOT['white'], SLOT['danger'], SLOT['snack'], SLOT['tail']]]
STRENGTH = [16, 16, 22]  # a thin tube must shine far brighter than a wide panel to light as much
RANGE = 3.0  # light above this is cut off in the pictures


def pack_light(light):
    return np.sqrt(np.clip(light / RANGE, 0, 1))


def main():
    number = int(sys.argv[sys.argv.index('--') + 1])
    quick = 'quick' in sys.argv
    size, light_size = (1024, 512) if quick else (COLORS, LIGHTS)
    studio.fresh_scene(64)
    kit = Kit(seed=100 + number)
    SHOPS[number](kit)
    shop = kit.object('shop')
    step(f'{SHOPS[number].__name__}: {len(kit.faces)} faces')
    shares = np.sqrt(np.array(kit.shares))
    studio.unwrap(shop, margin=0.0012, angle=50, scale=lambda f: shares[f])
    step('unwrapped')
    maps = surface_maps(shop, size)
    filled = maps['filled']
    mat = np.where(filled, np.round(maps['values'][..., 0]).astype(int), -1)
    color = painted(maps['where'], maps['facing'], mat, maps['values'][..., 1], kit.names)
    step('painted')

    shop.data.materials.clear()
    shop.data.materials.append(studio.material('clay', lambda nodes, links, output: links.new(nodes.new('ShaderNodeBsdfDiffuse').outputs[0], output.inputs[0])))
    ground = studio.mesh_object('ground', [(-10, -PLOT, FLOOR), (0, -PLOT, FLOOR), (0, 2 * PLOT, FLOOR), (-10, 2 * PLOT, FLOOR)], [(0, 1, 2, 3)])
    ground.data.materials.append(shop.data.materials[0])
    uv = ground.data.uv_layers.new()
    uv.data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
    bpy.context.scene.world = None
    occlusion = studio.bake([shop], 'AO', light_size, 'ao', samples=64, margin=0)[..., 0]
    occlusion = np.repeat(np.repeat(occlusion, size // light_size, 0), size // light_size, 1)
    glowing_at = maps['values'][..., 2] > 0.01
    shade = np.where(glowing_at, 1, 0.30 + 0.70 * np.clip(occlusion, 0, 1) ** 0.8)
    color_image = studio.picture_from('shop colour', np.clip(color, 0, 1))
    step('occlusion')

    # The neighbours stand in for the rest of the street, so light runs on from plot to plot.
    others = []
    for shift in (-PLOT, PLOT):
        twin = bpy.data.objects.new('twin', shop.data)
        twin.location = (0, shift, 0)
        bpy.context.collection.objects.link(twin)
        others.append(twin)
    lights, pools = [], []
    small = maps['filled'][::size // light_size, ::size // light_size]
    for slots, strength in zip(LIGHT_PASSES, STRENGTH):
        shop.data.materials.clear()
        shop.data.materials.append(glowing(color_image, slots, strength))
        for twin in others:
            twin.hide_render = False
        light = studio.bake([shop], 'DIFFUSE', light_size, 'light', samples=64 if quick else 320, margin=4, pass_filter={'DIRECT', 'INDIRECT'})[..., :3].mean(axis=2, keepdims=True)
        lights.append(studio.smooth_noise_out(light, small, 1)[..., 0])
        for twin in others:
            twin.hide_render = True
        pool = studio.bake([ground], 'DIFFUSE', (128, 384), 'pool', samples=512, margin=0, pass_filter={'DIRECT', 'INDIRECT'})[..., :3].mean(axis=2)
        pools.append(studio.smooth_noise_out(pool[..., None], np.ones(pool.shape, bool), 2)[..., 0])
        step(f'light {slots}: average {lights[-1][small].mean():.3f}, on the ground {pool.mean():.3f}, most {pool.max():.2f}')

    known = maps['filled']
    art = lambda name: os.path.join(studio.GAME_ART, name)
    studio.save_picture(spread(color * shade[..., None], known), art(f'shop{number}.webp'), quality=84)
    studio.save_picture(pack_light(spread(np.stack(lights, axis=2), small)), art(f'shop{number}-light.webp'), srgb=False, quality=86)
    studio.save_picture(pack_light(np.stack(pools, axis=2)), art(f'shop{number}-pool.webp'), srgb=False, quality=92)
    pack = studio.Pack()
    triangles = kit.export(shop, pack, lambda name: MATERIALS[name][1:])
    pack.save(art(f'shop{number}.bin'))
    step(f'{triangles} triangles')
    if 'look' in sys.argv:
        look(shop, others, color_image, ground, number)


def look(shop, others, color_image, ground, number):
    tint = {'sign': (1, 0.18, 0.62), 'trim': (0.1, 0.8, 1), 'warm': (1, 0.62, 0.3), 'white': (0.85, 0.93, 1), 'danger': (1, 0.1, 0.1), 'snack': (1, 0.7, 0.1), 'tail': (1, 0.05, 0.05)}

    def build(nodes, links, output):
        shader = nodes.new('ShaderNodeBsdfPrincipled')
        image = nodes.new('ShaderNodeTexImage')
        image.image = color_image
        links.new(image.outputs[0], shader.inputs['Base Color'])
        slot, power = nodes.new('ShaderNodeAttribute'), nodes.new('ShaderNodeAttribute')
        slot.attribute_name, power.attribute_name = 'slot', 'power'
        ramp = nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.interpolation = 'CONSTANT'
        for name, i in SLOT.items():
            if i == 0:
                continue
            spot = ramp.color_ramp.elements.new((i - 0.5) / 10)
            spot.color = (*tint.get(name, (0, 1, 0.6)), 1)
        divide = nodes.new('ShaderNodeMath')
        divide.operation = 'DIVIDE'
        divide.inputs[1].default_value = 10
        links.new(slot.outputs['Fac'], divide.inputs[0])
        links.new(divide.outputs[0], ramp.inputs[0])
        mix = nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1
        links.new(ramp.outputs[0], mix.inputs[1])
        links.new(image.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], shader.inputs['Emission Color'])
        times = nodes.new('ShaderNodeMath')
        times.operation = 'MULTIPLY'
        times.inputs[1].default_value = 9
        links.new(power.outputs['Fac'], times.inputs[0])
        links.new(times.outputs[0], shader.inputs['Emission Strength'])
        links.new(shader.outputs[0], output.inputs[0])
    shop.data.materials.clear()
    shop.data.materials.append(studio.material('look', build))
    for twin in others:
        twin.hide_render = False
    studio.backdrop((0.05, 0.03, 0.14), 1.0)
    studio.photograph(f'shop{number}.png', (-8.5, -4.5, 3.6), (0.0, 5.2, 4.2), 24, (1200, 1000), 96)


if __name__ == '__main__':
    main()
