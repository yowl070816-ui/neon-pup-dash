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
from kit import SLOT, Kit
from paint import MATERIALS
from sculpt import curve, vec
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
        kit.quad((x, y, z), (x, y + w, z), (x + sway, y + w * 0.96, z - h), (x + sway, y + w * 0.04, z - h), 'laundry', seed=seed, share=0.5)
        kit.quad((x, y + w, z), (x, y, z), (x + sway, y + w * 0.04, z - h), (x + sway, y + w * 0.96, z - h), 'laundry', seed=seed, share=0.5)
        y += w + 0.06


def cooler(kit, y, z, x=0.0):
    """An air conditioner on its brackets, with a grille, a fan and a hose."""
    kit.box((x - 0.42, y, z), (x - 0.06, y + 0.85, z + 0.6), 'machine', bevel=0.025, share=0.7)
    kit.lathe([(0.23, 0.0), (0.25, 0.02), (0.23, 0.03), (0.21, 0.01), (0.05, -0.01), (0.0, 0.02)], (x - 0.425, y + 0.33, z + 0.3), 'iron', 14, axis=(-1, 0, 0), share=0.5)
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
        kit.add(ring, [tuple(range(7))], mat, share=0.7, seed=seed)
        kit.add(ring, [tuple(range(6, -1, -1))], mat, share=0.4, seed=seed)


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
    for front, right in ((y0, BACK), (y1, STREET)):
        out = np.cross(right, UP)
        f = front + out[1] * 0.045
        for m in {'ring': (0.09,), 'double': (0.07, 0.15)}.get(border, ()):
            kit.tube([(x0 + m, f, low + m), (x1 - m, f, low + m), (x1 - m, f, high - m), (x0 + m, f, high - m), (x0 + m, f, low + m)], 0.024, 'neon', 5, glow=(edge, 1.0), share=0.25)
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
            kit.words(text, (middle, front, top), right, UP, letter, face, how, slot, power, second, down=True)
            continue
        for i, char in enumerate(text):
            size = letter * (0.82 if how == 'discs' else 0.92)
            kit.words(char, (middle, front, top - (letter - size) / 2 - i * step_), right, UP, size, face, 'dark', stand=0.10, thick=0.02)


def outline(kit, points, at, right, size, slot, power=1.2, radius=0.035, stand=0.05, closed=False):
    """A neon drawing from points in a box one unit wide."""
    out = np.cross(right, UP)
    points = np.asarray(points, float)
    if closed:
        points = np.concatenate([points, points[:1]])
    kit.tube([at + right * (px * size) + UP * (py * size) + out * stand for px, py in points], radius, 'neon', 5, glow=(slot, power), share=0.25)


def bowl_icon(kit, at, right, size):
    turns = np.linspace(math.pi, math.tau, 11)
    outline(kit, np.stack([np.cos(turns) * 0.46, np.sin(turns) * 0.40], axis=1), at, right, size, 'sign', closed=True)
    for shift in (-0.2, 0.0, 0.2):
        outline(kit, curve([(shift, 0.08), (shift + 0.06, 0.2), (shift - 0.05, 0.32), (shift + 0.03, 0.44)], 7), at, right, size, 'white', 0.9, 0.022)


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


def dumpling_icon(kit, at, right, size):
    turns = np.linspace(0.05, math.pi - 0.05, 11)
    outline(kit, np.concatenate([np.stack([np.cos(turns) * 0.46, np.sin(turns) * 0.42 - 0.2], axis=1), [(-0.3, -0.33), (0.3, -0.33)]]), at, right, size, 'sign', closed=True)
    for x in (-0.18, 0.0, 0.18):
        outline(kit, [(x * 0.7, 0.14), (x * 1.2, -0.06)], at, right, size, 'white', 1.0, 0.022)


def light_box(kit, y0, y1, z0, z1, slot='sign', x=-0.32, body='panel'):
    """The band over a shop front, framed in tube."""
    kit.box((x, y0, z0), (0.02, y1, z1), body, bevel=0.04, skip='X', share=1.0)
    m = 0.08
    kit.tube([(x - 0.045, y0 + m, z0 + m), (x - 0.045, y1 - m, z0 + m), (x - 0.045, y1 - m, z1 - m), (x - 0.045, y0 + m, z1 - m), (x - 0.045, y0 + m, z0 + m)], 0.028, 'neon', 5, glow=(slot, 1.3), share=0.25)


def lit_tile(kit, char, y, z, size, slot='sign', x=-0.32, power=0.75, face='brush'):
    """One dark character on a square lamp."""
    kit.box((x - 0.07, y - size / 2, z - size / 2), (x, y + size / 2, z + size / 2), 'lamp', bevel=0.02, skip='X', glow=(slot, power), share=0.5)
    kit.words(char, (x - 0.07, y, z + size * 0.38), LEFT, UP, size * 0.76, face, 'dark', stand=0.05, thick=0.02)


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


def street_lamp(kit, y, x=-2.05, slot='trim'):
    z = FLOOR
    kit.lathe([(0.14, 0), (0.14, 0.12), (0.09, 0.2), (0.065, 0.9), (0.055, 1.0)], (x, y, z), 'iron', 10, share=0.5)
    kit.tube(np.concatenate([[(x, y, z + 0.9)], curve([(x, y, 4.4), (x - 0.15, y, 5.0), (x - 0.75, y, 5.3), (x - 1.25, y, 5.25)], 9)]), 0.05, 'iron', 7, share=0.4)
    kit.box((x - 1.75, y - 0.12, 5.17), (x - 1.1, y + 0.12, 5.30), 'iron', bevel=0.03, share=0.4)
    kit.box((x - 1.70, y - 0.09, 5.13), (x - 1.15, y + 0.09, 5.17), 'lamp', skip='Z', glow=('white', 2.4), share=0.2)
    kit.tube([(x - 0.075, y, z + 1.2), (x - 0.075, y, z + 3.6)], 0.022, 'neon', 5, glow=(slot, 1.0), share=0.2)


def lantern(kit, at, r=0.24, slot='sign', power=1.0):
    x, y, z = at
    kit.lathe([(r * 0.45, -r * 0.92), (r * 0.80, -r * 0.62), (r, 0), (r * 0.80, r * 0.62), (r * 0.45, r * 0.92)], at, 'paper', 12, glow=(slot, power), share=0.3)
    for s in (-1, 1):
        kit.lathe([(r * 0.42, -0.03), (r * 0.48, 0), (r * 0.42, 0.04)], (x, y, z + s * r * 0.95), 'dark wood', 8, share=0.2)
    kit.tube([(x, y, z + r), (x, y, z + r + 0.25)], 0.01, 'cable', 4, share=0.1)
    kit.tube([(x, y, z - r), (x, y, z - r - 0.22)], [0.03, 0.05], 'cloth', 5, share=0.1)


def noren(kit, y0, y1, z, drop, x=-0.06, mat='cloth'):
    kit.tube([(x, y0 - 0.1, z), (x, y1 + 0.1, z)], 0.025, 'dark wood', 6, share=0.2)
    n = max(2, round((y1 - y0) / 0.62))
    for i in range(n):
        a, b = y0 + (y1 - y0) * i / n + 0.015, y0 + (y1 - y0) * (i + 1) / n - 0.015
        bow = kit.rng.uniform(-0.06, 0.03)
        for f in (1, -1):
            v = [(x, a, z), (x, b, z), (x + bow * 0.6, b, z - drop * 0.6), (x + bow * 0.6, a, z - drop * 0.6), (x + bow, b, z - drop), (x + bow, a, z - drop)]
            kit.add(v, [(0, 1, 2, 3)[::f], (3, 2, 4, 5)[::f]], mat, seed=0.1, share=0.7)


def bulbs(kit, points, slot='warm', r=0.045, power=2.0):
    for p in points:
        kit.ball(p, r, 'lamp', 6, glow=(slot, power), share=0.08)


# ---- the six shops ----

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
    kit.words('Noodles', (-0.32, 4.5, 4.33), LEFT, UP, 0.84, 'hand', slot='sign', power=0.95, second='trim')
    kit.tube([(-0.38, 6.0, 3.50), (-0.38, 4.6, 3.46), (-0.38, 3.1, 3.55), (-0.38, 2.7, 3.72)], 0.022, 'neon', 5, glow=('white', 1.1), share=0.15)
    for char, y in (('拉', 8.75), ('面', 7.85)):
        lit_tile(kit, char, y, 3.9, 0.80)
    kit.words('OPEN', (-0.32, 1.5, 4.06), LEFT, UP, 0.40, 'lamps', 'dots', 'warm', 1.2, gap=1.3)
    for y in (0.45, 2.3, 9.62):
        lantern(kit, (-0.62, y, 2.75), 0.27, 'sign', 1.1)
    # The bowl.
    c = vec(-1.27, 6.9, 4.58)
    kit.box((-1.75, 6.5, 4.46), (0, 7.3, 4.58), 'iron', bevel=0.02, skip='X', share=0.3)
    kit.lathe([(0.45, 0.0), (0.5, 0.06), (0.95, 0.42), (1.18, 0.85), (1.2, 0.92), (1.12, 0.92), (1.05, 0.80)], c, 'red paint', 22, share=0.8)
    kit.lathe([(1.12, 0.80), (0.6, 0.95), (0.0, 1.0)], c, 'food', 18, share=0.6)
    for k in range(7):
        t = np.linspace(0, 1, 9)
        a = k * 0.9
        kit.tube(np.stack([c[0] + np.cos(a + t * 3) * (0.35 + 0.4 * t), c[1] + np.sin(a + t * 3) * (0.35 + 0.4 * t), c[2] + 1.0 + 0.1 * np.sin(t * 9 + k)], axis=1), 0.05, 'food', 5, share=0.2)
    for s in (-0.1, 0.12):
        kit.tube([c + vec(0.2, 0.2 + s, 0.95), c + vec(-0.35, -1.0 + s * 2, 2.5)], [0.045, 0.06], 'dark wood', 6, share=0.3)
    kit.tube([c + vec(math.cos(a) * 1.21, math.sin(a) * 1.21, 0.90) for a in np.linspace(0, math.tau, 25)], 0.032, 'neon', 5, glow=('sign', 1.4), share=0.2)
    blade_sign(kit, '拉面', 1.3, 5.6, 'brush', 'solid', letter=0.98, wide=1.35, icon=bowl_icon)
    pipes(kit, 9.5, 4.5, 13.4)
    string_room(kit)
    upper_floors(kit, 'rose plaster', 4.4, 13.4)
    parapet(kit, 'rose plaster', 13.4)
    side_walls(kit, 'brick', 13.4)
    cables(kit, 4.6, 7.5, 3)
    crates(kit, -0.55, 0.35, 4)
    street_lamp(kit, 5.2)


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
    kit.words('ARCADE', (-1.35, 5.0, 4.50), LEFT, UP, 0.90, 'lamps', 'solid', 'sign', 1.0, gap=1.9, stand=0.02)
    edge = [(-1.40, y, z) for z in (3.47, 4.63) for y in np.arange(0.72, 9.4, 0.36)]
    bulbs(kit, edge, 'warm', 0.05, 2.2)
    bulbs(kit, [(x, y, 3.33) for x in (-1.1, -0.7, -0.3) for y in np.arange(0.9, 9.3, 0.75)], 'warm', 0.05, 1.8)
    for side, right in ((0.5, BACK), (9.5, STREET)):
        kit.words('PLAY', (-0.67, side, 4.24), right, UP, 0.36, 'lamps', 'solid', 'trim', 1.0, gap=1.3, stand=0.02)
    blade_sign(kit, 'GAMES', 8.7, 5.3, 'blade', 'glitch', 'trim', 0.9, 'sign', letter=0.70, wide=1.15, border='corners', edge='sign')
    # A joystick high on the wall, all tube.
    kit.box((-0.50, 1.7, 7.7), (0.0, 4.5, 10.3), 'panel', bevel=0.04, skip='X', share=0.8)
    c = vec(-0.50, 3.1, 9.0)
    t = np.linspace(0, math.tau, 13)
    outline(kit, np.stack([np.cos(t) * 0.17 + 0.10, np.sin(t) * 0.17 + 0.27], axis=1), c, LEFT, 2.3, 'sign', 1.5, 0.05)
    outline(kit, [(0.05, 0.10), (-0.03, -0.18)], c, LEFT, 2.3, 'white', 1.3, 0.045)
    outline(kit, [(-0.42, -0.45), (-0.34, -0.18), (0.34, -0.18), (0.42, -0.45)], c, LEFT, 2.3, 'sign', 1.5, 0.05, closed=True)
    for s in (-0.17, 0.0, 0.17):
        outline(kit, np.stack([np.cos(t) * 0.05 + s, np.sin(t) * 0.05 - 0.32], axis=1), c, LEFT, 2.3, 'trim', 1.4, 0.03)
    pipes(kit, 0.2, 5.0, 14.0)
    string_room(kit)
    upper_floors(kit, 'blue plaster', 5.0, 14.0, lit=0.45, columns=4, balcony=0.15)
    parapet(kit, 'blue plaster', 14.0)
    side_walls(kit, 'dark brick', 14.0)
    cables(kit, 5.0, 8.0, 3)
    vending(kit, 0.05, 'red paint', x=-0.75)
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


def tea_house(kit):
    """2: bubble tea: pink tiles, a round window, a cup as tall as a person."""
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
    kit.words('MILK TEA', (-0.02, 6.85, 4.22), LEFT, UP, 0.50, 'balloon', 'both', 'sign', 0.75, 'white')
    # The big cup stands on a bracket over the door.
    c = vec(-0.95, 1.7, 3.25)
    kit.lathe([(0.0, 0.0), (0.42, 0.0), (0.45, 0.03), (0.62, 1.55), (0.66, 1.58), (0.66, 1.68), (0.60, 1.70)], c, 'white paint', 20, share=1.0)
    kit.lathe([(0.60, 1.70), (0.45, 1.95), (0.0, 2.05)], c, 'glass', 16, share=0.5)
    kit.tube([c + vec(0.1, 0, 1.9), c + vec(-0.12, 0.25, 2.9)], 0.075, 'red paint', 8, share=0.3)
    kit.tube([c + vec(math.cos(a) * 0.68, math.sin(a) * 0.68, 1.63) for a in np.linspace(0, math.tau, 21)], 0.03, 'neon', 5, glow=('sign', 1.4), share=0.2)
    kit.tube([c + vec(math.cos(a) * 0.47, math.sin(a) * 0.47, 0.03) for a in np.linspace(0, math.tau, 17)], 0.03, 'neon', 5, glow=('trim', 1.4), share=0.2)
    paw_icon(kit, c + vec(-0.54, 0, 0.85), LEFT, 0.75, 'sign')
    paw_icon(kit, c + vec(0, -0.54, 0.85), BACK, 0.75, 'sign')
    kit.box((-1.2, 1.5, 3.12), (0, 1.9, 3.24), 'iron', skip='X', share=0.3)
    parapet(kit, 'teal plaster', 10.2)
    side_walls(kit, 'grey concrete', 10.2)
    blade_sign(kit, '奶茶', 9.2, 4.9, 'brush', 'hollow', 'trim', 1.2, letter=0.9, wide=1.25, icon=cup_icon, border='double', edge='sign')
    # A sign on the roof, on its own scaffold.
    for y in (2.2, 4.4, 6.6, 7.8):
        kit.tube([(0.5, y, 10.9), (0.5, y, 13.3)], 0.045, 'iron', 5, share=0.2)
    for z in (11.5, 13.1):
        kit.tube([(0.5, 1.9, z), (0.5, 8.1, z)], 0.04, 'iron', 5, share=0.2)
    kit.words('BOBA', (0.42, 5.0, 13.2), LEFT, UP, 1.7, 'balloon', 'both', 'trim', 0.65, 'white', gap=2.5)
    pipes(kit, 0.15, 4.2, 10.2)
    string_room(kit)
    upper_floors(kit, 'teal plaster', 4.2, 10.2, lit=0.6, balcony=0.6)
    cables(kit, 4.4, 7.0, 3)
    for y in (0.5, 3.6, 9.6):
        plant(kit, (-0.45, y, FLOOR), 0.42)
    for k in range(2):
        table(kit, -1.15, 5.4 + k * 2.4)
    street_lamp(kit, 3.6)


def table(kit, x, y):
    z = FLOOR
    kit.lathe([(0.0, 0.74), (0.38, 0.74), (0.40, 0.72), (0.38, 0.70), (0.0, 0.70)], (x, y, z), 'white paint', 16, share=0.5)
    kit.tube([(x, y, z), (x, y, z + 0.7)], 0.03, 'steel', 6, share=0.2)
    kit.lathe([(0.24, 0), (0.22, 0.03), (0.0, 0.05)], (x, y, z), 'steel', 10, share=0.2)
    stool(kit, x + 0.1, y - 0.6, 'mint paint')
    stool(kit, x + 0.1, y + 0.6, 'mint paint')
    kit.lathe([(0.05, 0), (0.065, 0.18), (0.0, 0.2)], (x - 0.1, y + 0.05, z + 0.74), 'food', 8, share=0.2)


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
    kit.words('24H', (x - 0.05, 7.7, 3.95), LEFT, UP, 0.50, 'digital', 'solid', 'trim', 1.1, thick=0.02)
    kit.words('SNACKS', (x, 4.2, 3.97), LEFT, UP, 0.52, 'rush', 'solid', 'sign', 0.9)
    vending(kit, 0.25, 'blue paint')
    vending(kit, 1.35, 'red paint')
    blade_sign(kit, '24H', 6.4, 5.0, 'digital', 'solid', 'sign', 1.1, letter=0.92, wide=1.3, icon=bone_icon, border='bars')
    blade_sign(kit, '便利', 1.0, 5.4, 'brush', 'panel', 'trim', 0.6, letter=1.0, wide=1.4, border='none')
    kit.box((-0.95, 8.6, FLOOR), (-0.4, 9.5, 1.05), 'plastic', bevel=0.04, share=0.5)
    boxes_heap(kit, -0.62, 6.0)
    pipes(kit, 9.6, 4.3, 16.3)
    string_room(kit)
    upper_floors(kit, 'grey concrete', 4.3, 16.3, lit=0.5, columns=4, balcony=0.45)
    parapet(kit, 'grey concrete', 16.3)
    side_walls(kit, 'grey concrete', 16.3)
    cables(kit, 4.5, 9.0, 5)
    street_lamp(kit, 5.4, slot='sign')


def dumpling_house(kit):
    """4: steam baskets in the window, tiles, a row of lanterns."""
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
    light_box(kit, 0.3, 9.7, 3.6, 4.6, 'trim', x=-0.35)
    kit.words('DUMPLINGS', (-0.35, 5.0, 4.45), LEFT, UP, 0.70, 'slab', 'hollow', 'sign', 1.5, thick=0.09)
    for y in np.linspace(0.5, 9.5, 8):
        lantern(kit, (-1.38, y, 2.55 if 7.8 < y else 2.45), 0.21, 'sign', 1.2)
    kit.tube([(-1.38, 0.2, 2.92), (-1.38, 9.8, 2.92)], 0.012, 'cable', 4, share=0.1)
    blade_sign(kit, '大包', 2.0, 5.5, 'brush', 'discs', 'sign', 0.7, letter=1.0, wide=1.45, icon=dumpling_icon, border='corners')
    blade_sign(kit, 'BAO', 8.6, 5.1, 'deco', 'triple', 'trim', 1.4, letter=0.85, wide=1.05, border='bars', edge='sign')
    crates(kit, -0.6, 8.0, 6, 'red paint')
    pipes(kit, 0.12, 4.6, 13.6)
    string_room(kit)
    upper_floors(kit, 'ochre plaster', 4.6, 13.6, lit=0.6, balcony=0.4)
    parapet(kit, 'ochre plaster', 13.6)
    side_walls(kit, 'brick', 13.6)
    cables(kit, 4.8, 8.0, 4)
    street_lamp(kit, 4.7)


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
    kit.words('PAWN+PLAY', (-0.14, 5.0, 4.06), LEFT, UP, 0.42, 'lamps', 'dots', 'warm', 1.4, gap=2.4, stand=0.01)
    fire_stairs(kit, 6.6, 4.3, 3)
    blade_sign(kit, 'HOTEL', 3.0, 5.0, 'deco', 'triple', 'trim', 1.5, letter=0.86, wide=1.05, border='double', edge='sign')
    kit.box((-0.12, 3.6, 8.9), (0.0, 5.8, 11.1), 'panel', bevel=0.04, skip='X', share=0.7)
    paw_icon(kit, vec(-0.12, 4.7, 10.0), LEFT, 1.9, 'sign')
    scooter(kit, -1.15, 6.2)
    boxes_heap(kit, -0.62, 8.2)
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
STRENGTH = [16, 16, 13]  # a thin tube must shine far brighter than a wide panel to light as much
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
