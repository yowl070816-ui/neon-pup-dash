"""Everything that stands on the road or hangs over it, on one shared picture, and the wet asphalt itself.

Meaning comes first: red is danger (jump, duck or dodge), gold is a snack box, mint green is a hungry owl's window, the blue of the board is a ramp.
Lanes are 2.3 m apart, so whatever stands in one keeps within 1.13 m of its middle.
Run: blender -b --factory-startup -P art/props.py
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
from kit import SLOT, Kit
from paint import MATERIALS, metal, plain
from sculpt import curve, rgb, smoothstep, vec
from shops import AHEAD, BACK, LEFT, STREET, UP, bone_icon, bulbs, glowing, lantern, outline, painted, paw_icon, shade_over, spread, surface_maps
from studio import step

SIZE, LIGHT = 2048, 1024
TOWARD = vec(0, -1, 0)  # the side of a thing the pup sees first; reading direction there is +x


def truck_side(p, n, seed):
    """Pressed steel in upright ribs, dark red, with road dirt creeping up from below."""
    wave = (p[:, 1] / 0.17) % 1
    shade = 0.70 + 0.42 * np.sin(np.pi * wave) ** 0.7 - 0.30 * smoothstep(0.10, 0.0, wave)
    dirt = 1 - 0.55 * smoothstep(1.5, 0.6, p[:, 2])
    return metal('#8a1534', -0.1)(p, n, seed) * (shade * dirt)[:, None]


def hazard_stripes(p, n, seed):
    band = ((p[:, 0] + p[:, 2] * 1.0) / 0.30) % 1
    out = np.where((band < 0.5)[:, None], rgb('#ffffff'), rgb('#f0203c'))
    return metal('#ffffff', 0.05)(p, n, seed) * out


def box_card(p, n, seed):
    """The takeaway box: gold card, a red paw on every side."""
    out = plain('#ffc02e', 0.12, 0.05)(p, n, seed)
    u = np.where(np.abs(n[:, 0]) > np.abs(n[:, 1]), p[:, 1], p[:, 0])
    v = p[:, 2] - 0.24
    paw = np.hypot(u / 1.15, v + 0.035) - 0.062
    for tx, tz in ((-0.095, 0.03), (-0.035, 0.075), (0.035, 0.075), (0.095, 0.03)):
        paw = np.minimum(paw, np.hypot((u - tx) * 1.15, v - tz) - 0.027)
    side = np.abs(n[:, 2]) < 0.6
    out = np.where((side & (paw < 0))[:, None], rgb('#d81e4a'), out)
    trim = side & ((p[:, 2] < 0.045) | (p[:, 2] > 0.425))
    return np.where(trim[:, None], rgb('#fff3d0'), out)


def plumage(color, tips):
    """Rows of round feathers, each darker toward its end."""
    def paint(p, n, seed):
        row = p[:, 2] / 0.062
        turn = np.arctan2(p[:, 0], -p[:, 1]) * 4.2 + 0.5 * (np.floor(row) % 2)
        low = np.abs(turn % 1 - 0.5) * 0.9 + (1 - row % 1) * 0.8
        return plain(color, 0.15, 0.05)(p, n, seed) * (1 - smoothstep(0.72, 0.95, low) * 0.5)[:, None] + rgb(tips) * (smoothstep(0.30, 0.10, low) * 0.12)[:, None]
    return paint

MATERIALS.update({
    'stripes': (hazard_stripes, 0.4, 0.1), 'box card': (box_card, 0.45, 0), 'plumage': (plumage('#8e79e8', '#d9ccff'), 0.85, 0), 'down': (plumage('#fff1dc', '#ffffff'), 0.9, 0), 'beak': (plain('#ff9a3c', 0.08, 0.05), 0.35, 0), 'eye white': (plain('#fffaf0', 0.03, 0), 0.15, 0), 'eye dark': (plain('#170a24', 0.05, 0), 0.06, 0), 'truck body': (truck_side, 0.32, 0.25), 'truck door': (metal('#241a40', -0.1), 0.3, 0.2), 'airship skin': (metal('#f3f1f7', -0.1), 0.35, 0.1),
    'monster': (metal('#d8130f', -0.1), 0.26, 0.1), 'tooth': (plain('#fff6e2', 0.05, 0.05), 0.22, 0), 'brow': (metal('#5a0a24', -0.1), 0.3, 0.2), 'throat': (plain('#7a0a1c', 0.10, 0.05), 0.5, 0), 'dark throat': (plain('#2a0214', 0.10, 0.05), 0.5, 0),
    'truck red': (metal('#d41f3f', -0.1), 0.3, 0.15), 'red paint': (metal('#d9264a', 0.05), 0.35, 0.2), 'dark metal': (metal('#2a2740', 0.1), 0.45, 0.5), 'mint gloss': (metal('#1f8f74', 0.03), 0.3, 0.2),
})


def arrow(kit, at, right, size, way, slot, power=2.2, radius=0.05, stand=0.05):
    s = 1 if way == 'up' else -1
    outline(kit, [(-0.42, 0.02 * s), (0, 0.44 * s), (0.42, 0.02 * s)], at, right, size, slot, power, radius, stand)
    outline(kit, [(0, 0.40 * s), (0, -0.46 * s)], at, right, size, slot, power, radius, stand)


def angry_eyes(kit, at, apart, size):
    """Two eyes that mean it, on the side the pup comes from: white and bulging, small pupils, brows down in the middle. size: their radius."""
    for s in (-1, 1):
        middle = np.asarray(at, float) + vec(s * apart, 0, 0)
        kit.lathe([(1.16 * size, -0.02), (1.16 * size, 0.10 * size), (0.98 * size, 0.20 * size)], middle, 'brow', 24, axis=TOWARD, share=0.5)
        kit.lathe([(1.0 * size, 0.0), (0.90 * size, 0.26 * size), (0.55 * size, 0.42 * size), (0.0, 0.48 * size)], middle, 'eye white', 26, axis=TOWARD, glow=('white', 0.55), share=0.9)
        pupil = middle + vec(-s * 0.26 * size, -0.36 * size, -0.20 * size)
        kit.lathe([(0.46 * size, -0.10 * size), (0.42 * size, 0.06 * size), (0.22 * size, 0.13 * size), (0.0, 0.15 * size)], pupil, 'eye dark', 20, axis=(-s * 0.16, -1, -0.12), share=0.4)
        kit.ball(pupil + vec(0.13, -0.16, 0.16) * size, 0.085 * size, 'lamp', 8, glow=('white', 2.4), share=0.1)
        # The lid comes down over the eye, heavier toward the nose.
        inner, outer = middle + vec(-s * 1.12, -0.34, 0.34) * size, middle + vec(s * 1.24, -0.20, 1.16) * size
        kit.tube(curve([inner, (inner + outer) / 2 + vec(0, -0.12, 0.06) * size, outer], 9), np.linspace(0.40, 0.22, 9) * size, 'brow', 10, share=0.5)


def teeth(kit, x0, x1, z, y, long, wide, down=True, bent=0.0):
    """A row of fangs from x0 to x1 with their roots at z, the middle ones longest. bent: how far the row arches up."""
    count = max(2, round((x1 - x0) / wide))
    r = (x1 - x0) / count * 0.46
    for i in range(count):
        t = (i + 0.5) / count
        arch = math.sin(math.pi * t)
        far = long * (0.72 + 0.28 * arch) * (1 if i % 2 else 0.84)
        shape = [(0.0, 0.0), (r * 0.92, 0.0), (r, far * 0.10), (r * 0.66, far * 0.55), (r * 0.16, far * 0.95), (0.0, far)]
        kit.lathe(shape, (x0 + (x1 - x0) * t, y, z + bent * arch), 'tooth', 10, axis=(0, 0, -1 if down else 1), glow=('white', 0.04), share=0.35)


def maw(kit, lip, y):
    """An open mouth on a wall: an outline of (x, z) points, a dark throat, light round the lips."""
    lip = np.asarray(lip, float)
    middle, n = lip.mean(axis=0), len(lip)
    ring = lambda size, y_: [(x, y_, z) for x, z in middle + (lip - middle) * size]
    kit.add(ring(1.0, y) + ring(0.80, y - 0.002), [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'dark throat', share=0.5)
    kit.add(ring(0.80, y - 0.002) + [(middle[0], y - 0.002, middle[1])], [(i, (i + 1) % n, n) for i in range(n)], 'throat', share=0.5)
    edge = ring(1.03, y - 0.03)
    kit.tube([*edge, edge[0]], 0.034, 'neon', 7, glow=('danger', 2.8), share=0.2)


def low_barrier(kit):
    """Jump it. A road barrier across one lane, its arrow pointing the way over."""
    kit.box((-1.02, -0.09, 0.44), (1.02, 0.09, 0.98), 'stripes', bevel=0.025, share=1.6)
    for x in (-0.84, 0.84):
        kit.box((x - 0.055, -0.07, 0.05), (x + 0.055, 0.07, 1.06), 'dark metal', bevel=0.012, share=0.6)
        kit.box((x - 0.10, -0.42, 0.0), (x + 0.10, 0.42, 0.075), 'rubber', bevel=0.02, share=0.6)
        kit.lathe([(0.0, 0.0), (0.105, 0.01), (0.12, 0.05), (0.12, 0.10), (0.08, 0.17), (0.0, 0.19)], (x, 0, 1.05), 'lamp', 12, glow=('danger', 2.4), share=0.3)
    kit.box((-0.33, -0.15, 0.37), (0.33, -0.09, 1.05), 'panel', bevel=0.03, share=0.8)
    arrow(kit, vec(0, -0.15, 0.71), BACK, 0.54, 'up', 'white', 2.4, 0.034, 0.03)
    angry_eyes(kit, (0, -0.12, 0.86), 0.66, 0.17)
    for x0, x1 in ((-0.98, -0.36), (0.36, 0.98)):
        teeth(kit, x0, x1, 0.60, -0.11, 0.17, 0.125)
    ring = [(-0.30, -0.18, 0.40), (0.30, -0.18, 0.40), (0.30, -0.18, 1.02), (-0.30, -0.18, 1.02), (-0.30, -0.18, 0.40)]
    kit.tube(ring, 0.016, 'neon', 5, glow=('danger', 2.4), share=0.15)
    kit.tube([(-1.0, -0.12, 1.02), (-0.34, -0.12, 1.02)], 0.022, 'neon', 5, glow=('danger', 2.6), share=0.15)
    kit.tube([(0.34, -0.12, 1.02), (1.0, -0.12, 1.02)], 0.022, 'neon', 5, glow=('danger', 2.6), share=0.15)
    kit.box((-1.0, 0.05, 0.12), (1.0, 0.09, 0.28), 'stripes', share=0.8)


def high_gantry(kit):
    """Duck it. A sign frame that has sagged to head height, hazard drapes hanging from it."""
    low = 1.42
    for x in (-1.03, 1.03):
        kit.box((x - 0.06, -0.07, 0), (x + 0.06, 0.07, 3.0), 'dark metal', bevel=0.015, share=0.6)
        kit.box((x - 0.10, -0.34, 0), (x + 0.10, 0.34, 0.07), 'rubber', bevel=0.02, share=0.5)
        kit.tube([(x, -0.085, 0.25), (x, -0.085, 2.9)], 0.02, 'neon', 5, glow=('danger', 1.8), share=0.15)
    kit.box((-1.09, -0.17, low), (1.09, 0.17, 2.72), 'panel', bevel=0.05, share=1.3)
    for z0 in (low + 0.0, 2.55):
        kit.box((-1.11, -0.19, z0), (1.11, 0.19, z0 + 0.19), 'stripes', bevel=0.02, share=1.0)
    arrow(kit, vec(0, -0.17, 2.08), BACK, 0.82, 'down', 'white', 2.4, 0.045, 0.05)
    angry_eyes(kit, (0, -0.18, 2.12), 0.70, 0.25)
    teeth(kit, -1.06, 1.06, low + 0.22, -0.22, 0.25, 0.19)  # to be ducked under
    kit.tube([(-1.08, -0.21, low - 0.02), (1.08, -0.21, low - 0.02)], 0.026, 'neon', 6, glow=('danger', 2.8), share=0.15)
    for x in (-0.9, 0, 0.9):
        kit.box((x - 0.03, -0.03, 2.72), (x + 0.03, 0.03, 3.0), 'dark metal', share=0.2)
    kit.box((-1.11, -0.05, 2.96), (1.11, 0.05, 3.06), 'dark metal', bevel=0.015, share=0.4)


def truck(kit):
    """Go round it. The back of a delivery truck, 7 m of it."""
    w, h, floor_ = 1.05, 3.0, 0.62
    kit.box((-w, 0.0, floor_), (w, 5.2, h), 'truck body', bevel=0.05, share=1.2)
    for z in (0.95, 1.12):
        kit.box((-w - 0.006, 0.08, z), (w + 0.006, 5.15, z + 0.09), 'truck red', skip='zZyY', share=0.5)
    # Its back is a face: whoever rides up to it had better go round.
    kit.box((-w + 0.05, -0.06, floor_ + 0.02), (w - 0.05, 0.0, h - 0.08), 'monster', bevel=0.04, skip='Y', share=1.6)
    maw(kit, [(-0.93, 1.60), (-0.88, 1.16), (-0.66, 0.80), (-0.25, 0.70), (0.25, 0.70), (0.66, 0.80), (0.88, 1.16), (0.93, 1.60), (0.48, 1.70), (0.0, 1.66), (-0.48, 1.70)], -0.065)
    teeth(kit, -0.84, 0.84, 1.62, -0.12, 0.33, 0.28, bent=0.05)
    teeth(kit, -0.60, 0.60, 0.80, -0.12, 0.20, 0.24, down=False, bent=-0.05)
    angry_eyes(kit, (0, -0.05, 2.20), 0.48, 0.37)
    for s in (-1, 1):
        kit.box((min(s * 0.80, s * 1.03), -0.09, 0.62), (max(s * 0.80, s * 1.03), 0.0, 0.76), 'lamp', bevel=0.02, glow=('tail', 2.6), share=0.3)
        kit.lathe([(0.0, -0.02), (0.13, 0.0), (0.12, 0.12), (0.055, 0.34), (0.0, 0.46)], (s * 0.80, 0.30, h - 0.01), 'tooth', 12, axis=(s * 0.35, 0, 1), share=0.4)  # horns
        for y in (0.9, 1.5, 5.7):
            kit.lathe([(0.0, -0.13), (0.20, -0.13), (0.22, -0.09), (0.36, -0.13), (0.42, -0.08), (0.42, 0.10), (0.30, 0.13)], (s * 0.90, y, 0.42), 'rubber', 18, axis=(-s, 0, 0), share=0.4)
        kit.box((min(s * 0.62, s * 1.02), -0.02, 0.16), (max(s * 0.62, s * 1.02), 0.0, 0.62), 'rubber', share=0.3)
        kit.tube([(s * (w + 0.0), -0.06, floor_ + 0.12), (s * (w + 0.0), -0.06, h - 0.06)], 0.024, 'neon', 5, glow=('danger', 2.2), share=0.15)
    kit.tube([(-w, -0.06, h - 0.04), (w, -0.06, h - 0.04)], 0.024, 'neon', 5, glow=('danger', 2.2), share=0.15)
    kit.box((-1.04, -0.16, 0.44), (1.04, 0.02, 0.60), 'stripes', bevel=0.02, share=1.0)
    kit.box((-0.95, 0.1, 0.45), (0.95, 5.2, 0.62), 'dark metal', skip='Z', share=0.3)
    bulbs(kit, [(x, 0.05, h + 0.03) for x in (-0.7, -0.35, 0, 0.35, 0.7)], 'snack', 0.045, 2.0)
    # The cab, lower than the box.
    kit.box((-0.98, 5.35, 0.45), (0.98, 7.0, 2.35), 'truck red', bevel=0.12, share=0.7)
    for s in (-1, 1):
        x = s * 0.985
        kit.quad(*[(x, y, z) for y, z in ((5.75, 1.45), (6.65, 1.45), (6.5, 2.1), (5.8, 2.1))][::s], 'glass', share=0.4)
        kit.box((min(s * 0.98, s * 1.10), 6.42, 1.5), (max(s * 0.98, s * 1.10), 6.70, 1.95), 'dark metal', bevel=0.02, share=0.2)
        paw_icon(kit, vec(s * 1.04, 2.7, 2.0), AHEAD * s, 1.3, 'snack')
        # Seen close by, the side has frames, a lamp strip top and bottom, and small red marker lamps.
        for y in (0.12, 1.32, 3.98, 5.08):
            kit.box((min(s * w, s * (w + 0.03)), y - 0.04, floor_ + 0.02), (max(s * w, s * (w + 0.03)), y + 0.04, h - 0.03), 'steel', share=0.4)
        for z in (1.32, h - 0.14):
            kit.tube([(s * (w + 0.045), 0.15, z), (s * (w + 0.045), 5.05, z)], 0.02, 'neon', 5, glow=('danger', 2.0), share=0.15)
        for y in (0.7, 2.0, 3.4, 4.6):
            kit.box((min(s * w, s * (w + 0.05)), y - 0.07, 0.72), (max(s * w, s * (w + 0.05)), y + 0.07, 0.80), 'lamp', glow=('snack', 1.8), share=0.15)


def cross(kit, at, size, power=2.6):
    """No way through: the same sign on everything that must be gone round."""
    for a, b in (((-0.46, -0.46), (0.46, 0.46)), ((-0.46, 0.46), (0.46, -0.46))):
        outline(kit, [a, b], at, BACK, size, 'danger', power, 0.05 * size + 0.008, 0.05)
    turns = np.linspace(0, math.tau, 21)
    outline(kit, np.stack([np.cos(turns) * 0.66, np.sin(turns) * 0.66], axis=1), at, BACK, size, 'danger', power * 0.7, 0.022 * size + 0.006, 0.04)


def cart(kit):
    """Go round it. A noodle cart somebody left standing: counter, steaming pots, a striped roof."""
    kit.box((-0.98, 0.05, 0.42), (0.98, 2.2, 1.12), 'truck body', bevel=0.05, share=1.0)
    kit.box((-1.06, -0.04, 1.10), (1.06, 2.28, 1.19), 'dark metal', bevel=0.03, share=0.7)
    for x in (-0.90, 0.90):
        for y in (0.12, 2.12):
            kit.tube([(x, y, 1.15), (x, y, 2.46)], 0.032, 'steel', 6, share=0.3)
        for y in (0.55, 1.75):
            kit.lathe([(0.0, -0.07), (0.30, -0.07), (0.36, -0.03), (0.36, 0.05), (0.0, 0.07)], (x * 1.09, y, 0.36), 'rubber', 16, axis=(x, 0, 0), share=0.4)
            kit.lathe([(0.19, 0.05), (0.16, 0.075), (0.0, 0.08)], (x * 1.09, y, 0.36), 'steel', 12, axis=(x, 0, 0), glow=('danger', 1.6), share=0.2)
    # The roof: canvas in stripes, a scalloped edge, a string of lamps.
    for i in range(8):
        x0, x1 = -1.10 + i * 0.275, -1.10 + (i + 1) * 0.275
        cloth = 'truck red' if i % 2 else 'airship skin'
        front, ridge, back = -0.16, 1.1, 2.36
        for (y0, z0), (y1, z1) in (((front, 2.40), (ridge, 2.92)), ((ridge, 2.92), (back, 2.40)), ((front, 2.20), (front, 2.40))):
            kit.add([(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], [(0, 1, 2, 3), (3, 2, 1, 0)], cloth, share=0.7)
    kit.tube([(-1.10, -0.19, 2.19), (1.10, -0.19, 2.19)], 0.024, 'neon', 5, glow=('danger', 2.6), share=0.15)
    for x in (-1.10, 1.10):
        kit.tube([(x, -0.16, 2.40), (x, 1.1, 2.92), (x, 2.36, 2.40)], 0.022, 'neon', 5, glow=('danger', 2.0), share=0.15)
    for x in (-0.62, 0.62):
        lantern(kit, (x, -0.02, 1.86), 0.17, 'danger', 1.5)
    # Pots, bowls and a menu lit from behind.
    for x, y, r in ((-0.45, 0.75, 0.26), (0.32, 0.70, 0.31), (0.0, 1.5, 0.28)):
        kit.lathe([(r * 0.86, 0), (r, 0.05), (r, 0.30), (r * 1.06, 0.32), (r * 0.9, 0.33), (r * 0.86, 0.26), (0, 0.26)], (x, y, 1.19), 'steel', 16, share=0.5)
        kit.lathe([(r * 0.84, 0.27), (0.0, 0.275)], (x, y, 1.19), 'lamp', 12, glow=('warm', 1.3), share=0.15)
    for i in range(3):
        kit.lathe([(0.05, 0), (0.11, 0.07), (0.10, 0.07), (0.0, 0.03)], (0.78, 0.35, 1.19 + i * 0.05), 'airship skin', 12, share=0.2)
    kit.box((-0.60, -0.10, 0.44), (0.60, 0.06, 1.08), 'panel', bevel=0.03, share=0.7)
    kit.quad((-0.57, -0.104, 0.47), (0.57, -0.104, 0.47), (0.57, -0.104, 1.05), (-0.57, -0.104, 1.05), 'throat', share=0.4)
    teeth(kit, -0.56, 0.56, 1.04, -0.14, 0.24, 0.16)
    teeth(kit, -0.50, 0.50, 0.50, -0.14, 0.20, 0.16, down=False)
    kit.box((-0.92, -0.06, 1.22), (0.92, 0.02, 2.02), 'truck red', bevel=0.03, share=0.7)  # over the counter, where a cook would look out
    angry_eyes(kit, (0, -0.06, 1.62), 0.46, 0.30)
    kit.box((-1.0, -0.10, 0.24), (1.0, 0.04, 0.40), 'stripes', bevel=0.02, share=0.8)
    for x in (-0.80, 0.80):
        kit.box((x - 0.13, -0.05, 0.60), (x + 0.13, 0.05, 0.92), 'lamp', bevel=0.02, glow=('tail', 1.8), share=0.2)


def scooter(kit):
    """Jump it or go round. A courier robot on a hover scooter, coming the other way: its face is toward the pup."""
    hull = [(0, -0.92, 0.42), (0, -0.70, 0.50), (0, -0.25, 0.36), (0, 0.35, 0.40), (0, 0.80, 0.56), (0, 1.0, 0.62)]
    kit.tube(curve(hull, 15), np.interp(np.linspace(0, 1, 15), [0, 0.12, 0.4, 0.7, 1], [0.06, 0.20, 0.17, 0.23, 0.10]), 'truck red', 12, share=0.8)
    for y in (-0.62, 0.62):  # what it hovers on
        kit.lathe([(0.17, -0.09), (0.27, -0.07), (0.29, 0.02), (0.20, 0.09), (0.0, 0.10)], (0, y, 0.24), 'dark metal', 18, share=0.5)
        kit.lathe([(0.0, -0.02), (0.18, -0.02), (0.24, 0.0)], (0, y, 0.155), 'lamp', 16, glow=('danger', 2.4), share=0.2)
    # Shield, handlebar and one great headlamp.
    kit.add([(-0.27, -0.66, 0.46), (0.27, -0.66, 0.46), (0.21, -0.56, 1.02), (-0.21, -0.56, 1.02), (-0.24, -0.58, 0.46), (0.24, -0.58, 0.46), (0.18, -0.50, 1.02), (-0.18, -0.50, 1.02)],
            [(0, 1, 2, 3), (5, 4, 7, 6), (1, 5, 6, 2), (4, 0, 3, 7), (3, 2, 6, 7)], 'truck red', share=0.8)
    kit.tube(curve([(-0.46, -0.36, 1.10), (-0.26, -0.50, 1.04), (0, -0.54, 1.02), (0.26, -0.50, 1.04), (0.46, -0.36, 1.10)], 13), 0.024, 'dark metal', 6, share=0.3)
    kit.lathe([(0.15, -0.08), (0.15, 0.0), (0.12, 0.04), (0.0, 0.05)], (0, -0.66, 0.80), 'lamp', 16, axis=(0, -1, 0.1), glow=('white', 3.4), share=0.3)
    kit.tube([(-0.28, -0.68, 0.47), (-0.215, -0.585, 1.03), (0.215, -0.585, 1.03), (0.28, -0.68, 0.47)], 0.018, 'neon', 5, glow=('danger', 2.8), share=0.15)
    # The robot: round shell, a visor with two angry eyes, an aerial, a snack crate behind.
    kit.lathe([(0.0, -0.24), (0.15, -0.20), (0.20, -0.02), (0.17, 0.16), (0.08, 0.22), (0.0, 0.22)], (0, 0.02, 0.78), 'airship skin', 16, share=0.6)
    kit.ball((0, -0.03, 1.13), 0.205, 'airship skin', 18, squash=0.86, share=0.7)
    kit.box((-0.155, -0.245, 1.06), (0.155, -0.12, 1.20), 'panel', bevel=0.04, share=0.4)
    for s in (-1, 1):
        kit.tube([(s * 0.115, -0.252, 1.165), (s * 0.04, -0.258, 1.115)], 0.018, 'neon', 5, glow=('danger', 3.0), share=0.1)
        kit.tube(curve([(s * 0.17, 0.0, 0.92), (s * 0.34, -0.10, 0.88), (s * 0.40, -0.34, 1.07)], 9), 0.036, 'dark metal', 7, share=0.3)
        kit.ball((s * 0.21, -0.02, 1.13), 0.055, 'dark metal', 9, share=0.1)
        kit.tube(curve([(s * 0.10, 0.02, 0.58), (s * 0.27, -0.12, 0.60), (s * 0.24, -0.34, 0.40)], 9), 0.045, 'dark metal', 7, share=0.3)
    kit.tube([(0.10, 0.02, 1.27), (0.13, 0.05, 1.42)], 0.010, 'steel', 4, share=0.1)
    kit.ball((0.13, 0.05, 1.43), 0.030, 'lamp', 7, glow=('danger', 3.0), share=0.1)
    kit.box((-0.24, 0.42, 0.66), (0.24, 0.92, 1.06), 'truck body', bevel=0.04, share=0.6)
    kit.box((-0.25, 0.40, 0.84), (0.25, 0.94, 0.88), 'lamp', glow=('danger', 1.8), share=0.2)


def drone(kit):
    """Duck it. A cargo drone hanging at head height; the game lets it bob."""
    low = 1.46
    kit.box((-0.52, -0.40, low + 0.26), (0.52, 0.40, low + 0.72), 'truck door', bevel=0.12, share=1.0)
    kit.box((-0.40, -0.30, low + 0.70), (0.40, 0.30, low + 0.80), 'dark metal', bevel=0.04, share=0.5)
    # The crate it carries, dark, so that the arrow on it can be read from far away: down.
    kit.box((-0.44, -0.34, low), (0.44, 0.34, low + 0.25), 'dark metal', bevel=0.03, share=0.9)
    for s in (-1, 1):
        kit.tube(curve([(s * 0.46, 0, low + 0.55), (s * 0.66, 0, low + 0.80), (s * 0.80, 0, low + 0.82)], 7), 0.035, 'dark metal', 7, share=0.3)
        for y in (-0.36, 0.36):
            at = (s * 0.80, y, low + 0.84)
            kit.tube([(s * 0.66, y * 0.5, low + 0.78), at], 0.026, 'dark metal', 6, share=0.2)
            kit.lathe([(0.0, -0.05), (0.06, -0.04), (0.05, 0.05), (0.0, 0.055)], at, 'steel', 9, share=0.2)
            turns = np.linspace(0, math.tau, 19)
            kit.tube([(at[0] + math.cos(a) * 0.29, at[1] + math.sin(a) * 0.29, at[2]) for a in turns], 0.024, 'neon', 5, glow=('danger', 2.2), share=0.12)
            for a in (0.4, 0.4 + math.tau / 3, 0.4 + 2 * math.tau / 3):
                kit.add([(at[0] + math.cos(a + d) * r, at[1] + math.sin(a + d) * r, at[2] + 0.055) for d, r in ((-0.6, 0.05), (-0.12, 0.27), (0.12, 0.27), (0.6, 0.05))], [(0, 1, 2, 3), (3, 2, 1, 0)], 'steel', share=0.15)
    arrow(kit, vec(0, -0.43, low + 0.30), BACK, 0.58, 'down', 'white', 2.8, 0.036, 0.03)
    angry_eyes(kit, (0, -0.41, low + 0.54), 0.30, 0.150)
    for s in (-1, 1):
        teeth(kit, s * 0.38 - 0.07, s * 0.38 + 0.07, low + 0.28, -0.40, 0.17, 0.07)
    rim = [(-0.50, 0.30), (0.50, 0.30), (0.50, 0.62), (0.42, 0.70), (-0.42, 0.70), (-0.50, 0.62), (-0.50, 0.30)]
    kit.tube([(x, -0.41, low + z) for x, z in rim], 0.018, 'neon', 5, glow=('danger', 2.4), share=0.12)
    # One red eye on a gimbal, and lamps along the belly.
    kit.ball((0, -0.36, low + 0.86), 0.12, 'dark metal', 12, share=0.3)
    kit.lathe([(0.075, 0.0), (0.06, 0.02), (0.0, 0.03)], (0, -0.47, low + 0.86), 'lamp', 12, axis=(0, -1, 0), glow=('danger', 3.4), share=0.15)
    kit.tube([(-0.46, -0.37, low - 0.02), (0.46, -0.37, low - 0.02)], 0.026, 'neon', 6, glow=('danger', 2.8), share=0.15)
    for s in (-1, 1):
        kit.tube([(s * 0.30, 0.1, low + 0.80), (s * 0.34, 0.16, low + 1.12)], 0.009, 'steel', 4, share=0.1)


def beam(kit):
    """Jump it. Three beams of red light from kerb to kerb: no way round."""
    for s in (-1, 1):
        x = s * 3.62
        kit.box((x - 0.20, -0.26, 0), (x + 0.20, 0.26, 0.12), 'rubber', bevel=0.03, share=0.6)
        kit.box((x - 0.14, -0.18, 0.10), (x + 0.14, 0.18, 1.18), 'truck door', bevel=0.04, share=0.9)
        for z in (0.12, 1.02):
            kit.box((x - 0.16, -0.20, z), (x + 0.16, 0.20, z + 0.12), 'stripes', bevel=0.02, share=0.5)
        kit.lathe([(0.0, 0.0), (0.12, 0.01), (0.14, 0.06), (0.12, 0.15), (0.0, 0.21)], (x, 0, 1.18), 'lamp', 12, glow=('danger', 2.6), share=0.3)
        for z in (0.32, 0.58, 0.84):
            kit.lathe([(0.09, 0.0), (0.075, 0.08), (0.03, 0.10)], (x - s * 0.14, 0, z), 'steel', 12, axis=(-s, 0, 0), share=0.2)
    for z, r in ((0.32, 0.020), (0.58, 0.024), (0.84, 0.030)):
        kit.tube(np.stack([np.linspace(-3.46, 3.46, 9), np.zeros(9), np.full(9, z)], axis=1), r, 'neon', 6, glow=('danger', 3.4), share=0.12)
    # Each lane has its arrow on the asphalt before it, drawn in light.
    for x in (-2.3, 0, 2.3):
        for y in (-1.1, -1.75):
            kit.tube([(x - 0.42, y - 0.30, 0.03), (x, y, 0.03), (x + 0.42, y - 0.30, 0.03)], 0.034, 'neon', 5, glow=('white', 1.8), share=0.12)


def boom(kit):
    """Duck it. The arm of a barrier across the whole street, about its hinge; the game brings it down."""
    long = 8.45
    kit.box((-long, -0.06, -0.02), (0.55, 0.06, 0.20), 'stripes', bevel=0.02, share=0.9)
    kit.box((0.45, -0.17, -0.16), (0.95, 0.17, 0.34), 'dark metal', bevel=0.04, share=0.4)
    kit.tube([(-long, -0.075, -0.035), (0.3, -0.075, -0.035)], 0.026, 'neon', 6, glow=('danger', 3.0), share=0.12)
    for x in np.arange(-long + 0.35, 0.1, 0.98):
        kit.lathe([(0.08, 0.0), (0.065, 0.04), (0.0, 0.05)], (x, -0.06, 0.09), 'lamp', 10, axis=(0, -1, 0), glow=('danger', 3.0), share=0.12)
    for x in (-6.52, -4.22, -1.92):  # one over each lane
        kit.box((x - 0.36, -0.05, 0.24), (x + 0.36, 0.05, 0.92), 'panel', bevel=0.03, share=0.6)
        ring = [(x + dx * 0.36, -0.07, 0.58 + dz * 0.34) for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]
        kit.tube(ring, 0.018, 'neon', 5, glow=('danger', 2.2), share=0.12)
        arrow(kit, vec(x, -0.05, 0.58), BACK, 0.50, 'down', 'white', 2.6, 0.032, 0.03)


def post(kit):
    """What the barrier's arm turns on, and the fork it drops into on the far kerb."""
    kit.box((3.95, -0.30, 0.13), (4.50, 0.30, 0.26), 'rubber', bevel=0.03, share=0.6)
    kit.box((4.02, 0.08, 0.2), (4.42, 0.40, 1.95), 'truck door', bevel=0.06, share=0.9)
    kit.box((4.0, 0.06, 1.62), (4.44, 0.42, 1.76), 'stripes', bevel=0.02, share=0.5)
    kit.lathe([(0.0, -0.34), (0.13, -0.34), (0.16, -0.28), (0.16, 0.12), (0.0, 0.12)], (4.22, 0.0, 1.54), 'steel', 16, axis=(0, 1, 0), share=0.3)
    kit.lathe([(0.0, 0.0), (0.13, 0.01), (0.15, 0.07), (0.12, 0.17), (0.0, 0.23)], (4.22, 0.24, 1.95), 'lamp', 12, glow=('danger', 2.8), share=0.3)
    kit.box((-4.30, -0.22, 0.13), (-3.98, 0.22, 0.24), 'rubber', bevel=0.03, share=0.4)
    kit.tube([(-4.14, 0, 0.2), (-4.14, 0, 1.28)], 0.06, 'dark metal', 8, share=0.4)


def ramp(kit):
    """Ride up it and fly. The one thing on the road in the board's own blue: it helps."""
    side = lambda t: 0.62 * t ** 1.7  # how high it is, `t` of the way up
    ts = np.linspace(0, 1, 9)
    ys, zs = -2.0 + ts * 2.0, 0.03 + side(ts)
    for i in range(8):
        a, b = (ys[i], zs[i]), (ys[i + 1], zs[i + 1])
        kit.quad((-0.98, *a), (0.98, *a), (0.98, *b), (-0.98, *b), 'truck door', share=1.0, seed=0.3)
        for s in (-1, 1):
            corners = [(s * 0.98, a[0], 0), (s * 0.98, b[0], 0), (s * 0.98, *b), (s * 0.98, *a)]
            kit.quad(*corners[::s], 'panel', share=0.6)
    kit.quad((0.98, 0, 0), (-0.98, 0, 0), (-0.98, 0, zs[-1]), (0.98, 0, zs[-1]), 'panel', share=0.6)
    for s in (-1, 1):
        kit.tube([(s * 0.99, y, z + 0.02) for y, z in zip(ys, zs)], 0.036, 'neon', 6, glow=('sign', 2.6), share=0.15)
        kit.tube([(s * 0.99, -1.7, 0.05), (s * 0.99, 0.0, 0.05), (s * 0.99, 0.0, 0.62)], 0.018, 'neon', 5, glow=('trim', 1.6), share=0.12)
    kit.tube([(-0.99, 0, zs[-1] + 0.02), (0.99, 0, zs[-1] + 0.02)], 0.044, 'neon', 6, glow=('sign', 3.0), share=0.15)
    # Three arrowheads running up it.
    for i, t in enumerate((0.28, 0.54, 0.80)):
        y, z = -2.0 + 2.0 * t, 0.03 + side(t) + 0.035
        back = t - 0.16
        kit.tube([(-0.52, -2.0 + 2.0 * back, 0.065 + side(back)), (0, y, z), (0.52, -2.0 + 2.0 * back, 0.065 + side(back))], 0.044, 'neon', 6, glow=('white' if i == 2 else 'sign', 2.4), share=0.15)


def snack_box(kit):
    """The thing to catch, 0.5 m tall: a takeaway box, a wire handle, chopsticks, light round its rim."""
    b, t, h = 0.20, 0.265, 0.46
    v = [(-b, -b, 0), (b, -b, 0), (b, b, 0), (-b, b, 0), (-t, -t, h), (t, -t, h), (t, t, h), (-t, t, h)]
    kit.add(v, [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'box card', share=2.2, seed=0.5)
    top = 0.60
    kit.add([(-t, -t, h), (t, -t, h), (t, t, h), (-t, t, h), (-0.12, -0.05, top), (0.12, -0.05, top), (0.12, 0.05, top), (-0.12, 0.05, top)],
            [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], 'box card', share=1.4, seed=0.5)
    kit.tube([(-t, -t, h), (t, -t, h), (t, t, h), (-t, t, h), (-t, -t, h)], 0.020, 'neon', 5, glow=('snack', 1.6), share=0.2)
    kit.tube(curve([(-t, 0, h * 0.9), (-t * 0.95, 0, 0.66), (0, 0, 0.80), (t * 0.95, 0, 0.66), (t, 0, h * 0.9)], 13), 0.012, 'steel', 5, share=0.2)
    for s in (-0.03, 0.03):
        kit.tube([(0.02 + s, -0.18, 0.44), (0.16 + s * 2, 0.10, 0.92)], [0.014, 0.018], 'red paint', 6, share=0.2)


def window(kit):
    """Throw it in here: a night window on the kerb, 1.2 m wide, lit mint green, a paw over its roof."""
    kit.box((-0.60, 0.0, 0.15), (0.60, 0.52, 1.04), 'mint gloss', bevel=0.035, share=0.9)
    kit.box((-0.64, -0.03, 0.15), (0.64, 0.55, 0.29), 'dark metal', bevel=0.02, share=0.4)
    for x in np.linspace(-0.48, 0.48, 7):  # a boarded front
        kit.box((x - 0.062, -0.022, 0.34), (x + 0.062, 0.0, 0.97), 'mint gloss', bevel=0.012, skip='Y', share=0.5)
    paw_icon(kit, vec(0, -0.03, 0.66), BACK, 0.50, 'door')
    kit.box((-0.72, -0.24, 1.04), (0.72, 0.52, 1.11), 'white paint', bevel=0.02, share=0.8)
    kit.tube([(-0.72, -0.25, 1.075), (0.72, -0.25, 1.075)], 0.022, 'neon', 6, glow=('door', 3.0), share=0.15)
    # The room behind it: one glowing wall, and shelves of nothing much.
    kit.quad((-0.55, 0.48, 1.11), (0.55, 0.48, 1.11), (0.55, 0.48, 2.42), (-0.55, 0.48, 2.42), 'lamp', glow=('door', 0.55), share=0.6)
    for s in (-1, 1):
        kit.box((s * 0.60 - 0.06, 0.0, 1.11), (s * 0.60 + 0.06, 0.52, 2.44), 'mint gloss', bevel=0.02, share=0.6)
        lantern(kit, (s * 0.76, -0.16, 2.12), 0.13, 'door', 1.5)
    kit.box((-0.70, -0.06, 2.42), (0.70, 0.56, 2.56), 'mint gloss', bevel=0.03, share=0.6)
    turns = np.linspace(0, math.pi, 13)
    for out, size, power in ((0.0, 0.032, 3.2), (0.10, 0.020, 2.0)):
        arch = [(-0.53 - out, -0.03, 1.13)] + [(-math.cos(a) * (0.53 + out), -0.03, 2.10 + out + math.sin(a) * 0.26) for a in turns] + [(0.53 + out, -0.03, 1.13)]
        kit.tube(arch, size, 'neon', 6, glow=('door', power), share=0.2)
    kit.quad((-0.56, -0.012, 2.12), (0.56, -0.012, 2.12), (0.56, -0.012, 2.44), (-0.56, -0.012, 2.44), 'mint gloss', share=0.3)
    # Its awning, turned from the shops' way of facing to this one's.
    kept = kit.move.copy()
    kit.move = kept @ np.array([[0, -1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]])
    shade_over(kit, -0.74, 0.74, 2.60, 0.46, 'mint awning', 0.20)
    kit.move = kept
    # The sign everyone sees from the far end of the street.
    middle = vec(0, 0.20, 3.12)
    kit.lathe([(0.0, -0.05), (0.50, -0.05), (0.54, 0.0), (0.50, 0.05), (0.0, 0.05)], middle, 'panel', 26, axis=(0, -1, 0), share=0.8)
    round_ = np.linspace(0, math.tau, 27)
    kit.tube([middle + vec(math.cos(a) * 0.53, -0.05, math.sin(a) * 0.53) for a in round_], 0.034, 'neon', 6, glow=('door', 3.2), share=0.2)
    paw_icon(kit, middle + vec(0, -0.03, 0), BACK, 0.80, 'door')
    paw_icon(kit, middle + vec(0, 0.0, 0), BACK, 0.80, 'door')


def owl(kit):
    """Who sits in it, 0.85 m tall, both wings up: here, over here!"""
    kit.lathe([(0.0, 0.0), (0.19, 0.01), (0.27, 0.10), (0.305, 0.24), (0.29, 0.40), (0.25, 0.50), (0.0, 0.56)], (0, 0, 0), 'plumage', 22, share=1.2)
    kit.lathe([(0.0, 0.0), (0.13, 0.02), (0.205, 0.10), (0.215, 0.18), (0.16, 0.28), (0.0, 0.34)], (0, -0.115, 0.07), 'down', 20, share=0.9)
    kit.ball((0, -0.01, 0.62), 0.285, 'plumage', 24, squash=0.86, share=1.3)
    for s in (-1, 1):
        # A round face, two ear tufts and eyes that take up most of it.
        kit.lathe([(0.10, -0.06), (0.152, -0.03), (0.148, 0.015), (0.10, 0.045), (0.0, 0.055)], (s * 0.118, -0.222, 0.63), 'down', 20, axis=(s * 0.30, -1, 0.06), share=0.6)
        kit.lathe([(0.105, -0.01), (0.092, 0.020), (0.055, 0.042), (0.0, 0.050)], (s * 0.125, -0.268, 0.64), 'eye white', 20, axis=(s * 0.28, -1, 0.08), glow=('white', 0.35), share=0.6)
        kit.lathe([(0.044, -0.02), (0.042, 0.004), (0.026, 0.019), (0.0, 0.024)], (s * 0.112, -0.306, 0.645), 'eye dark', 16, axis=(s * 0.20, -1, 0.10), share=0.4)
        kit.ball((s * 0.112 - 0.014, -0.328, 0.663), 0.010, 'lamp', 8, glow=('white', 2.0), share=0.1)
        kit.tube([(s * 0.14, -0.06, 0.80), (s * 0.205, -0.075, 0.92), (s * 0.285, -0.06, 1.02)], [0.085, 0.052, 0.008], 'plumage', 10, share=0.5)
        # Three long feathers a wing.
        root = vec(s * 0.25, -0.02, 0.36)
        for spread_, long, thick in ((0.20, 0.44, 0.062), (0.52, 0.42, 0.058), (0.86, 0.34, 0.050)):
            way = vec(s * math.sin(spread_ + 0.45), -0.12, math.cos(spread_ + 0.45))
            kit.tube(curve([root, root + way * long * 0.5 + vec(s * 0.03, 0, 0), root + way * long], 6), [0.075, thick * 1.35, thick * 1.35, thick * 1.2, thick, 0.022], 'plumage', 9, share=0.5)
        kit.ball((s * 0.10, -0.20, 0.025), 0.050, 'beak', 9, squash=0.6, share=0.2)
    kit.tube([(0, -0.27, 0.585), (0, -0.345, 0.56), (0, -0.352, 0.505)], [0.050, 0.036, 0.008], 'beak', 9, share=0.3)

def lantern_string(kit):
    """Hung from roof to roof, 13 m across."""
    x = np.linspace(-6.2, 6.2, 23)
    sag = lambda x: 6.6 + (x / 6.6) ** 2 * 1.7
    kit.tube(np.stack([x, 0 * x, sag(x)], axis=1), 0.022, 'cable', 4, share=0.1)
    for i, at in enumerate(np.linspace(-4.3, 4.3, 7)):
        lantern(kit, (at, 0, sag(at) - 0.57), 0.31, 'sign' if i % 2 else 'warm', 1.0)
    for at in np.arange(-5.98, 6.1, 0.52):
        kit.ball((at, 0, sag(at) - 0.07), 0.045, 'lamp', 5, glow=('trim', 1.6), share=0.05)


def airship(kit):
    """A noodle advertisement drifting over the roofs."""
    t = np.linspace(0, 1, 15)
    r = 3.0 * np.sin(np.pi * t) ** 0.62 * (1 - 0.18 * t)
    kit.lathe(np.stack([np.maximum(r, 0.0), (t - 0.5) * 15], axis=1), (0, 0, 0), 'airship skin', 22, axis=(1, 0, 0), share=0.35)
    kit.box((-1.8, -0.7, -4.0), (1.6, 0.7, -2.7), 'dark metal', bevel=0.25, share=0.3)
    for a in (0.5, 2.6, 4.71):
        out = vec(0, math.cos(a), math.sin(a))
        c = vec(6.2, 0, 0)
        kit.add([c + out * 0.8, c + out * 3.3 + vec(0.9, 0, 0), c + out * 3.3 + vec(2.2, 0, 0), c + out * 0.8 + vec(1.6, 0, 0)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'truck red', share=0.2)
    for x in (-4.4, 4.0):
        rr = float(np.interp(x / 15 + 0.5, t, r)) + 0.05
        kit.tube([(x, math.cos(a) * rr, math.sin(a) * rr) for a in np.linspace(0, math.tau, 25)], 0.09, 'neon', 5, glow=('sign', 1.6), share=0.05)
    # A screen of lamps on its flank.
    kit.box((-5.0, -3.16, -1.15), (5.0, -2.6, 1.15), 'panel', bevel=0.08, share=0.2)
    kit.words('WONTON', (0, -3.16, 0.78), BACK, UP, 1.55, 'lamps', 'solid', 'trim', 1.1, gap=1.6, stand=0.02)


def gate(kit):
    """Stands where a district begins: two posts on the kerbs, a roofed board across the road. The name is a thing of its own."""
    for x in (-4.45, 4.45):
        s = 1 if x > 0 else -1
        kit.box((x - 0.24, -0.24, 0.15), (x + 0.24, 0.24, 6.5), 'panel', bevel=0.05, share=0.8)
        kit.box((x - 0.38, -0.38, 0.15), (x + 0.38, 0.38, 0.75), 'steel', bevel=0.06, share=0.6)
        for side in (-0.17, 0.17):
            kit.tube([(x + side, -0.27, 0.9), (x + side, -0.27, 4.5)], 0.028, 'neon', 5, glow=('sign', 2.2), share=0.1)
        for z in (1.5, 2.5, 3.5):
            kit.box((x - 0.27, -0.27, z), (x + 0.27, 0.27, z + 0.07), 'steel', share=0.2)
        lantern(kit, (x - s * 0.62, -0.1, 4.0), 0.30, 'trim', 1.3)
        kit.tube([(x - s * 0.62, -0.1, 4.3), (x - s * 0.62, -0.1, 4.7)], 0.015, 'cable', 4, share=0.05)
    kit.box((-4.9, -0.17, 4.70), (4.9, 0.17, 6.16), 'panel', bevel=0.05, share=0.9)
    frame_ = [(-4.75, -0.20, 4.83), (4.75, -0.20, 4.83), (4.75, -0.20, 6.03), (-4.75, -0.20, 6.03), (-4.75, -0.20, 4.83)]
    kit.tube(frame_, 0.034, 'neon', 6, glow=('sign', 2.4), share=0.1)
    # Eaves that sweep up at both ends.
    x = np.linspace(-5.8, 5.8, 25)
    rise = lambda x: 0.95 * np.abs(x / 5.8) ** 3.2
    for y, z, size, mat, glow in ((0, 6.42, 0.17, 'mint gloss', None), (-0.22, 6.36, 0.034, 'neon', ('trim', 2.4)), (-0.12, 6.72, 0.034, 'neon', ('sign', 2.4))):
        kit.tube(np.stack([x, 0 * x + y, z + rise(x)], axis=1), size, mat, 7, glow=glow, share=0.5 if glow is None else 0.1)
    bulbs(kit, [(at, -0.16, 4.63) for at in np.arange(-4.6, 4.61, 0.4)], 'trim', 0.05, 2.0)
    paw_icon(kit, vec(0, -0.1, 7.15), BACK, 0.95, 'sign')


def gate_name(text, top=5.83, size=0.80, *how, **more):
    return lambda kit: kit.words(text, (0, -0.17, top), BACK, UP, size, *how, **more)


def finish(kit):
    """Where the minute ends: a banner low enough to be read under the clock, and a chequered line of light across the road."""
    kit.box((-3.3, -0.12, 3.42), (3.3, 0.0, 4.66), 'panel', bevel=0.05, share=0.9)
    kit.words('FINISH!', (0, -0.13, 4.42), BACK, UP, 0.96, 'rush', 'both', 'trim', 1.6)
    for s in (-1, 1):
        kit.tube([(s * 3.0, 0.0, 4.6), (s * 3.0, 0.0, 4.9)], 0.05, 'steel', 6, share=0.1)
    kit.tube([(-3.3, -0.14, 3.42), (3.3, -0.14, 3.42)], 0.035, 'neon', 6, glow=('snack', 2.6), share=0.2)
    side = 7.6 / 10
    for row in range(4):
        for i in range(10):
            x, y = -3.8 + i * side, -1.5 + row * side
            on = (i + row) % 2 == 0
            kit.quad((x, y, 0.02), (x + side, y, 0.02), (x + side, y + side, 0.02), (x, y + side, 0.02), 'lamp' if on else 'panel', share=0.1, **(dict(glow=('white', 1.5)) if on else {}))


# Every district writes its name its own way: by hand, sprayed on a crate, in pixels, as a setting sun, at full speed.
NAMES = [
    gate_name('Lantern Row', 5.90, 0.92, 'hand', slot='trim', power=2.6, second='sign'),
    gate_name('NOODLE DOCKS', 5.80, 0.74, 'stencil', 'solid', 'trim', 1.3),
    gate_name('ARCADE HILL', 5.82, 0.80, 'lamps', 'solid', 'trim', 1.4, gap=1.8),
    gate_name('SUNRISE LINE', 5.82, 0.78, 'sunset', 'solid', 'trim', 1.3),
    gate_name('FINAL SPRINT', 5.82, 0.78, 'rush', 'both', 'trim', 1.2),
    finish,
]
THINGS = [('low', low_barrier, 'danger'), ('high', high_gantry, 'danger'), ('truck', truck, 'danger'), ('box', snack_box, 'snack'), ('window', window, 'door'), ('owl', owl, 'door'),
    ('cart', cart, 'danger'), ('scooter', scooter, 'danger'), ('drone', drone, 'danger'), ('beam', beam, 'danger'), ('boom', boom, 'danger'), ('post', post, 'danger'), ('ramp', ramp, 'sign'), ('lanterns', lantern_string, 'sign'), ('airship', airship, 'trim'),
    ('gate', gate, 'sign'), *((f'name{i}', build, 'trim') for i, build in enumerate(NAMES)),
]


def props():
    kit = Kit(seed=7)
    ranges, start = {}, 0
    for i, (name, build, slot) in enumerate(THINGS):
        # Far apart, so none throws light or shade on another. The game wants each at its own origin.
        kit.move[:3, 3] = (i * 30, 0, 0)
        build(kit)
        for k in range(start, len(kit.faces)):
            if kit.power[k] == 0:
                kit.slots[k] = SLOT[slot]  # dark faces remember whose light falls on them
        ranges[name] = (start, len(kit.faces))
        start = len(kit.faces)
    thing = kit.object('props')
    shares = np.sqrt(np.array(kit.shares))
    where_x = np.array([ranges_index(ranges, k) for k in range(len(kit.faces))])
    scales = {'truck': 0.70, 'box': 1.5, 'low': 1.0, 'high': 1.0, 'window': 1.0, 'owl': 1.5, 'cart': 0.8, 'scooter': 1.0, 'drone': 0.95, 'beam': 0.6, 'boom': 0.6, 'post': 0.5, 'ramp': 0.8}
    smaller = np.array([scales.get(name, 0.35) for name in ranges])[where_x]
    studio.unwrap(thing, margin=0.0012, angle=50, scale=lambda f: shares[f] * smaller[f])
    # Paint in each thing's own space: 30 m steps are taken off again.
    maps = surface_maps_near(thing)
    filled = maps['filled']
    mat = np.where(filled, np.round(maps['values'][..., 0]).astype(int), -1)
    color = painted(maps['where'], maps['facing'], mat, maps['values'][..., 1], kit.names)
    step('painted')
    clay = studio.material('clay', lambda nodes, links, output: links.new(nodes.new('ShaderNodeBsdfDiffuse').outputs[0], output.inputs[0]))
    thing.data.materials.clear()
    thing.data.materials.append(clay)
    ground = studio.mesh_object('ground', [(-20, -20, 0), (len(THINGS) * 30, -20, 0), (len(THINGS) * 30, 20, 0), (-20, 20, 0)], [(0, 1, 2, 3)])
    ground.data.materials.append(clay)
    bpy.context.scene.world = None
    occlusion = studio.bake([thing], 'AO', LIGHT, 'ao', samples=64, margin=0)[..., 0]
    occlusion = np.repeat(np.repeat(occlusion, SIZE // LIGHT, 0), SIZE // LIGHT, 1)
    shade = np.where(maps['values'][..., 2] > 0.01, 1, 0.30 + 0.70 * np.clip(occlusion, 0, 1) ** 0.8)
    color_image = studio.picture_from('colour', np.clip(color, 0, 1))
    small = filled[::SIZE // LIGHT, ::SIZE // LIGHT]
    lights = []
    for slots in ([SLOT[s] for s in ('danger', 'snack', 'door', 'sign', 'trim')], [SLOT[s] for s in ('white', 'warm', 'tail')]):
        thing.data.materials.clear()
        thing.data.materials.append(glowing(color_image, slots, 9))
        light = studio.bake([thing], 'DIFFUSE', LIGHT, 'light', samples=256, margin=4, pass_filter={'DIRECT', 'INDIRECT'})[..., :3].mean(axis=2, keepdims=True)
        lights.append(studio.smooth_noise_out(light, small, 1)[..., 0])
        step(f'light {slots}: average {lights[-1][small].mean():.3f}')
    lights.append(occlusion[::SIZE // LIGHT, ::SIZE // LIGHT] * 3.0)
    art = lambda name: os.path.join(studio.GAME_ART, name)
    studio.save_picture(spread(color * shade[..., None], filled), art('props.webp'), quality=86)
    studio.save_picture(np.sqrt(np.clip(spread(np.stack(lights, axis=2), small) / 3.0, 0, 1)), art('props-light.webp'), srgb=False, quality=86)

    # One index range for each thing, each about its own origin.
    offsets = np.array([i * 30 for i in where_x], float)
    of_vertex = np.zeros(kit.count)
    for face, x in zip(kit.faces, offsets):
        of_vertex[face] = x
    at = np.concatenate(kit.verts)
    at[:, 0] -= of_vertex
    thing.data.vertices.foreach_set('co', at.astype(np.float32).ravel())
    pack = studio.Pack()
    kit.export(thing, pack, lambda name: MATERIALS[name][1:])
    thing.data.calc_loop_triangles()
    polys = np.empty(len(thing.data.loop_triangles), np.int32)
    thing.data.loop_triangles.foreach_get('polygon_index', polys)
    pack.info['things'] = {name: {'first': int((polys < a).sum() * 3), 'count': int(((polys >= a) & (polys < b)).sum() * 3)} for name, (a, b) in ranges.items()}
    pack.save(art('props.bin'))
    step(str(pack.info['things']))


def ranges_index(ranges, face):
    for i, (a, b) in enumerate(ranges.values()):
        if a <= face < b:
            return i


def surface_maps_near(thing):
    maps = surface_maps(thing, SIZE)
    maps['filled'] = maps['where'][..., 0] > -19
    maps['where'][..., 0] = np.where(maps['filled'], (maps['where'][..., 0] + 15) % 30 - 15, 0)
    return maps


# ---- asphalt: noise that repeats without a seam, made in frequency space ----

def periodic(size, slope, seed, low=0, stretch=1.0):
    rng = np.random.default_rng(seed)
    fx, fy = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.fftfreq(size) * size * stretch)
    far = np.hypot(fx, fy)
    power = np.where(far > low, np.maximum(far, 1) ** -slope, 0)
    wave = np.fft.ifft2(np.fft.fft2(rng.normal(size=(size, size))) * power).real
    ranks = np.argsort(np.argsort(wave.ravel())).reshape(size, size)
    return ranks / ranks.max()


def asphalt():
    """8 m of road, repeating. Picture 1: height slopes, wetness, grit. Picture 2: colour."""
    n, metres = 1024, 8.0
    grit = periodic(n, 0.35, 1, 60)
    stones = smoothstep(0.55, 0.95, periodic(n, 0.7, 2, 40))
    patches = periodic(n, 1.7, 3)
    dips = periodic(n, 2.1, 4)
    cracks = np.abs(periodic(n, 1.45, 5) - 0.5)
    crack = smoothstep(0.012, 0.0, cracks) * smoothstep(0.45, 0.7, periodic(n, 1.9, 6))
    puddle = smoothstep(0.60, 0.70, dips + 0.05 * (periodic(n, 1.2, 8) - 0.5))
    height = 0.004 * stones + 0.0025 * grit - 0.008 * crack + 0.02 * (0.5 - dips)
    height = np.where(puddle > 0, height * (1 - puddle) - 0.004 * puddle, height)
    cell = metres / n
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * cell)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * cell)
    slopes = np.stack([dx, dy], axis=2) * 1.1
    slopes = np.clip(slopes, -1, 1) * 0.5 + 0.5
    studio.save_picture(np.concatenate([slopes, puddle[..., None]], axis=2), os.path.join(studio.GAME_ART, 'road-relief.webp'), srgb=False, quality=92)
    base = np.stack([rgb('#5d5a70')[i] * (0.62 + 0.38 * patches) * (0.75 + 0.5 * grit) for i in range(3)], axis=2)
    base = base * (1 + 0.35 * (stones - 0.3))[..., None] * (1 - 0.7 * crack)[..., None]
    oil = smoothstep(0.80, 0.92, periodic(n, 2.0, 9))
    base = base * (1 - 0.35 * oil)[..., None]
    studio.save_picture(base, os.path.join(studio.GAME_ART, 'road.webp'), quality=88)
    step('asphalt')


if __name__ == '__main__':
    studio.fresh_scene(64)
    asphalt()
    props()
