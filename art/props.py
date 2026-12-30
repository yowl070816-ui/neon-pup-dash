"""Everything that stands on the road or hangs over it, on two shared atlases, and the wet asphalt itself.

Meaning comes first, and light carries it: red light is danger (jump, duck or dodge), gold is a snack box, mint green is a hungry owl's window, the blue of the board is a ramp.
Each hazard wears the colours of what it is, never gold, mint or that blue; its lit edges and the marks before it are always red.
Lanes are 2.3 m apart, so whatever stands in one keeps within 1.13 m of its middle.
Run: blender -b --factory-startup -P art/props.py [-- things | stalls | road]
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio
from kit import SLOT, Kit
from paint import MATERIALS, metal, plain, wood
from sculpt import blend, curve, noise, rgb, smoothstep, vec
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


def nori(p, n, seed):
    """Seaweed: nearly black, pressed in fine ribs."""
    rib = 0.8 + 0.35 * np.sin(p[:, 0] * 90) ** 2
    return plain('#2a3a3c', 0.30, 0.15)(p, n, seed) * rib[:, None]


def rice(p, n, seed):
    """Grains, packed."""
    grain = np.sin(p[:, 1] * 95 + np.sin(p[:, 2] * 60) * 2) * np.sin(p[:, 2] * 88 + np.sin(p[:, 1] * 52) * 2)
    return plain('#fff6ea', 0.05, 0.03)(p, n, seed) * (0.84 + 0.16 * smoothstep(-0.6, 0.3, grain))[:, None]


def crab_shell(p, n, seed):
    """Boiled orange on top, wine red toward the rim, with cream freckles."""
    out = blend(plain('#a81a3c', 0.10, 0.06)(p, n, seed), rgb('#ff6a14'), smoothstep(0.74, 1.10, p[:, 2]))
    freckles = smoothstep(0.66, 0.72, noise(p, 7, 2)) * smoothstep(0.35, 0.8, n[:, 2])
    return blend(out, rgb('#ffe2b0'), 0.85 * freckles)


def crab_claw(p, n, seed):
    """Wine red, to a pale tip: from afar the pincers part a crab from a row of cones."""
    return blend(plain('#a3123a', 0.10, 0.06)(p, n, seed), rgb('#fff0dc'), smoothstep(0.52, 0.64, np.abs(p[:, 2])))


def facets(p, n, seed):
    x, z = p[:, 0] * 17.0, p[:, 2] * 19.0
    x = x + 0.5 * (np.floor(z) % 2)
    cell = np.hypot(x % 1 - 0.5, z % 1 - 0.5)
    return blend(plain('#100b1c', 0.04, 0.02)(p, n, seed), rgb('#472845'), 0.65 * smoothstep(0.34, 0.51, cell))


def bamboo_weave(p, n, seed):
    """Natural toasted bamboo woven over and under, kept earthy rather than gold."""
    round_, up = np.arctan2(p[:, 1], p[:, 0]) / math.tau * 30, p[:, 2] / 0.052
    over = (np.floor(round_) + np.floor(up)) % 2
    bulge = np.where(over > 0, np.abs(round_ % 1 - 0.5), np.abs(up % 1 - 0.5)) * 2
    return blend(rgb('#c89c68'), rgb('#7d5430'), over * 0.78) * (1.06 - 0.52 * bulge ** 2)[:, None]


def bamboo_hoop(p, n, seed):
    """Pale split bamboo strips wound around the steamer rim and base."""
    line = np.abs((p[:, 2] / 0.028) % 1 - 0.5) * 2
    return plain('#dab684', 0.14, 0.06)(p, n, seed) * (0.64 + 0.36 * smoothstep(0.95, 0.55, line))[:, None]


def arcade_talon(p, n, seed):
    """Brushed arcade steel tapering to a mirror-bright tip along the prong."""
    return blend(metal('#ced8ec', -0.25)(p, n, seed), rgb('#f4f8ff'), smoothstep(0.50, 0.68, np.abs(p[:, 2])))


def snake_skin(p, n, seed):
    """Lime scales in rows, with ink-black saddles across the back."""
    scale = np.maximum(np.abs(np.sin(p[:, 0] * 52 + p[:, 2] * 40)), np.abs(np.sin(p[:, 0] * 52 - p[:, 2] * 40)))
    out = plain('#a4e010', 0.10, 0.06)(p, n, seed) * (0.70 + 0.30 * smoothstep(1.0, 0.80, scale))[:, None]
    saddle = np.sin(p[:, 0] * 15 + 1.2 * np.sin(p[:, 2] * 6)) * smoothstep(-0.7, 0.2, n[:, 2] - 0.3 * n[:, 1])
    return blend(out, rgb('#1a1030'), 0.96 * smoothstep(0.42, 0.56, saddle))


def shingles(p, n, seed):
    """Rows of round tiles, dark in the gaps."""
    row = p[:, 2] / 0.085
    along = np.where(np.abs(n[:, 0]) > np.abs(n[:, 1]), p[:, 1], p[:, 0]) / 0.115 + 0.5 * (np.floor(row) % 2)
    gap = np.abs(along % 1 - 0.5) * 1.1 + (1 - row % 1) * 0.6
    return plain('#25a184', 0.14, 0.08)(p, n, seed) * (1.12 - 0.62 * smoothstep(0.62, 0.95, gap))[:, None]


def bark(p, n, seed):
    """Deep furrows, running up."""
    furrow = np.sin(np.arctan2(p[:, 1] - 0.18, p[:, 0]) * 17 + 2.5 * noise(p, 5, 2))
    return plain('#6b5a86', 0.18, 0.10)(p, n, seed) * (0.62 + 0.38 * smoothstep(-0.7, 0.3, furrow))[:, None]


def log_end(p, n, seed):
    """Rings of a sawn log, about the middle of the sign that hangs on the bird house."""
    far = np.hypot(p[:, 0], p[:, 2] + 0.62) * (1 + 0.06 * noise(p, 4, 2))
    return plain('#573a3e', 0.10, 0.06)(p, n, seed) * (0.78 + 0.34 * smoothstep(-0.3, 0.8, np.sin(far * 74)))[:, None]


def leafage(p, n, seed):
    return blend(plain('#1f9a72', 0.15, 0.10)(p, n, seed), rgb('#9dffd8'), 0.65 * smoothstep(0.50, 0.75, noise(p, 9, 2)))


def tuna(p, n, seed):
    """Pale, curved seams of fat across the fillet."""
    a = np.arctan2(p[:, 2], -p[:, 1])
    seam = np.cos(20 * p[:, 0] + 3.2 * np.sin(a + 0.4))
    flesh = plain('#ed191f', 0.10, 0.05)(p, n, seed)
    return blend(flesh, rgb('#ffad99'), smoothstep(0.78, 0.96, seam) * smoothstep(0.4, 1.1, a))


MATERIALS.update({
    'octopus': (plain('#ff6f9c', 0.10, 0.06), 0.2, 0.02), 'cart wood': (wood('#a8683c'), 0.5, 0), 'wasp': (plain('#f4ea1e', 0.06, 0.04), 0.24, 0.05), 'compound': (facets, 0.075, 0.18),
    'shingle': (shingles, 0.32, 0.05), 'bark': (bark, 0.8, 0), 'leafage': (leafage, 0.6, 0), 'lilac': (plain('#a48df2', 0.08, 0.05), 0.32, 0),
    'gun metal': (metal('#3d3f58', -0.1), 0.22, 0.75), 'cone': (plain('#ff5c08', 0.08, 0.05), 0.36, 0), 'snake': (snake_skin, 0.24, 0.05),
    'tongue': (plain('#ff5a78', 0.10, 0.06), 0.3, 0),
    'midnight': (plain('#34347e', 0.10, 0.06), 0.35, 0.1), 'timber': (wood('#7a5046'), 0.6, 0), 'log end': (log_end, 0.6, 0), 'ink': (plain('#2b1f56', 0.10, 0.06), 0.28, 0.1), 'postal': (metal('#176e60', -0.05), 0.28, 0.2),
    'taro': (plain('#b79cf6', 0.06, 0.04), 0.30, 0), 'plum': (plain('#5a3f9e', 0.10, 0.06), 0.30, 0.05), 'jelly': (plain('#8dffd4', 0.05, 0.02), 0.12, 0), 'jade': (metal('#3aa58a', -0.05), 0.25, 0.4), 'lantern paper': (plain('#b4668f', 0.08, 0.05), 0.7, 0),
    'tuna': (tuna, 0.26, 0.02),
    'chrome': (metal('#c9d2e6', -0.2), 0.14, 0.9),
    'shell': (crab_shell, 0.16, 0.05), 'crab limb': (plain('#7a1034', 0.12, 0.10), 0.26, 0.05), 'claw': (crab_claw, 0.16, 0.05), 'belly': (plain('#ffb98a', 0.12, 0.10), 0.38, 0),
    'stripes': (hazard_stripes, 0.4, 0.1), 'box card': (box_card, 0.45, 0), 'plumage': (plumage('#8e79e8', '#d9ccff'), 0.85, 0), 'down': (plumage('#fff1dc', '#ffffff'), 0.9, 0), 'beak': (plain('#ff9a3c', 0.08, 0.05), 0.35, 0), 'eye white': (plain('#fffaf0', 0.03, 0), 0.15, 0), 'eye dark': (plain('#170a24', 0.05, 0), 0.06, 0), 'truck body': (truck_side, 0.32, 0.25), 'truck door': (metal('#241a40', -0.1), 0.3, 0.2), 'airship skin': (metal('#f3f1f7', -0.1), 0.35, 0.1),
    'monster': (metal('#d8130f', -0.1), 0.26, 0.1), 'tooth': (plain('#fff6e2', 0.05, 0.05), 0.22, 0), 'brow': (metal('#5a0a24', -0.1), 0.3, 0.2), 'throat': (plain('#7a0a1c', 0.10, 0.05), 0.5, 0), 'dark throat': (plain('#2a0214', 0.10, 0.05), 0.5, 0),
    'dough': (plain('#fff0dc', 0.06, 0.05), 0.4, 0), 'nori': (nori, 0.34, 0.05), 'rice': (rice, 0.6, 0), 'salmon': (plain('#ff7a4a', 0.10, 0.08), 0.3, 0),
    'truck red': (metal('#d41f3f', -0.1), 0.3, 0.15), 'red paint': (metal('#d9264a', 0.05), 0.35, 0.2), 'dark metal': (metal('#2a2740', 0.1), 0.45, 0.5), 'mint gloss': (metal('#1f8f74', 0.03), 0.3, 0.2),
    # Dedicated paints for food and machine hazards so they stay independent of shared creature materials.
    'bamboo weave': (bamboo_weave, 0.52, 0), 'bamboo hoop': (bamboo_hoop, 0.54, 0), 'bamboo tie': (plain('#4a2d1b', 0.12, 0.06), 0.56, 0),
    'steamer dough': (plain('#fff3e2', 0.05, 0.03), 0.42, 0), 'chili glaze': (plain('#d61c12', 0.08, 0.03), 0.14, 0.02),
    'arcade silver': (metal('#dce4f2', -0.25), 0.16, 0.90), 'arcade magenta': (metal('#c8106e', -0.18), 0.22, 0.38), 'arcade talon': (arcade_talon, 0.14, 0.92),
    'drone ceramic': (plain('#dce4f2', 0.04, 0.02), 0.24, 0.06), 'drone graphite': (metal('#1d202c', -0.2), 0.34, 0.45),
    'kabuki red': (plain('#dc1c22', 0.06, 0.02), 0.24, 0),
})


def arrow(kit, at, right, size, way, slot, power=2.2, radius=0.05, stand=0.05):
    s = 1 if way == 'up' else -1
    outline(kit, [(-0.42, 0.02 * s), (0, 0.44 * s), (0.42, 0.02 * s)], at, right, size, slot, power, radius, stand)
    outline(kit, [(0, 0.40 * s), (0, -0.46 * s)], at, right, size, slot, power, radius, stand)


def way_sign(kit, way):
    """A round lit sign about its own middle: over it, or under it. The game shows it larger the farther off it is."""
    kit.lathe([(0.0, 0.0), (0.255, 0.0), (0.285, -0.02), (0.285, -0.08)], (0, 0, 0), 'panel', 32, axis=TOWARD, share=0.6)
    kit.tube([(math.cos(a) * 0.262, -0.01, math.sin(a) * 0.262) for a in np.linspace(0, math.tau, 31)], 0.018, 'neon', 6, glow=('danger', 1.7), share=0.12)
    arrow(kit, vec(0, 0, 0), BACK, 0.42, way, 'white', 2.8, 0.044, 0.03)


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


def blob(kit, at, wide, deep, tall, mat, sides=28, **rest):
    """A ball squeezed three ways: half its size along x, y and z."""
    size, verts, normals = np.array([wide, deep, tall], float), [], []
    rows = sides // 2 + 1
    for up in np.linspace(-math.pi / 2, math.pi / 2, rows):
        for k in range(sides):
            a = k / sides * math.tau
            n = np.array([math.cos(up) * math.cos(a), math.cos(up) * math.sin(a), math.sin(up)])
            verts.append(np.asarray(at, float) + n * size)
            normals.append(n / size / np.linalg.norm(n / size))
    kit.add(verts, [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(rows - 1) for k in range(sides)], mat, normals=normals, **rest)


def swell(kit, wide, low, high, y, out, deep, mat, square=5.0, **rest):
    """A front that swells toward the pup, round at the corners, `deep` m to its back edge. Gives back where a point of it is, for a grin to follow."""
    middle, tall = (low + high) / 2, (high - low) / 2
    far = lambda x, z: (abs(x / wide) ** square + abs((z - middle) / tall) ** square) ** (1 / square)
    front = lambda x, z: y - out * (1 - min(far(x, z), 1) ** 2.4)
    def facing(x, z):
        e = 1e-3
        n = vec((front(x + e, z) - front(x - e, z)) / (2 * e), -1, (front(x, z + e) - front(x, z - e)) / (2 * e))
        return n / np.linalg.norm(n)
    n, rows = 48, [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.73, 0.83, 0.91, 0.97]
    corner = lambda v: math.copysign(abs(v) ** (2 / square), v)
    edge = [(wide * corner(math.cos(a)), tall * corner(math.sin(a))) for a in np.arange(n) / n * math.tau]
    verts = [vec(x * s, front(x * s, middle + z * s), middle + z * s) for s in rows for x, z in edge]
    normals = [facing(x * s, middle + z * s) for s in rows for x, z in edge]
    outward = [vec(x / wide ** 2, 0, z / tall ** 2) for x, z in edge]
    outward = [vec(math.copysign(abs(v[0] * wide) ** (square - 1), v[0]), 0, math.copysign(abs(v[2] * tall) ** (square - 1), v[2])) for v in outward]
    outward = [v / np.linalg.norm(v) for v in outward]
    for back, lean in ((0.03, 0.5), (deep, 0.0)):
        verts += [vec(x, y + back, middle + z) for x, z in edge]
        normals += [(v + vec(0, -lean, 0)) / np.linalg.norm(v + vec(0, -lean, 0)) for v in outward]
    kit.add(verts, [(i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n) for i in range(len(rows) + 1) for k in range(n)], mat, normals=normals, **rest)
    return lambda x, z, off: vec(x, front(x, z) - off, z)


def low_barrier(kit):
    """Jump it. A gang of road cones, masked up to the eyes, holding a bar across the lane. The way over is a sign of its own."""
    for x, y, tall, lean in ((-0.70, 0.02, 0.98, 0.05), (0.70, 0.02, 0.98, -0.05), (0.0, 0.20, 1.12, 0.0)):
        kept = kit.move.copy()
        c, s = math.cos(lean), math.sin(lean)
        kit.move = kept @ np.array([[c, 0, s, x], [0, 1, 0, y], [-s, 0, c, 0], [0, 0, 0, 1.0]])
        kit.box((-0.33, -0.30, 0.0), (0.33, 0.30, 0.085), 'rubber', bevel=0.03, share=0.6)
        q = lambda z: 0.275 - (0.275 - 0.075) * (z - 0.08) / (tall - 0.08)
        for z0, z1, mat in ((0.08, 0.22, 'cone'), (0.22, 0.46, 'airship skin'), (0.46, tall, 'cone')):
            kit.lathe([(q(z0), z0), (q(z1), z1)], (0, 0, 0), mat, 30, share=1.0)
        kit.lathe([(0.075, tall), (0.060, tall + 0.03), (0.0, tall + 0.035)], (0, 0, 0), 'cone', 20, share=0.2)
        # The mask, knotted behind, and two sly slits of light in it.
        z = tall - 0.30
        kit.lathe([(q(z - 0.09) + 0.004, z - 0.09), (q(z - 0.07) + 0.022, z - 0.07), (q(z + 0.07) + 0.022, z + 0.07), (q(z + 0.09) + 0.004, z + 0.09)], (0, 0, 0), 'panel', 30, share=0.6)
        for side in (-1, 1):
            r = q(z) + 0.03
            slit = [vec(math.sin(a) * r, -math.cos(a) * r, z + h) for a, h in ((side * 0.16, -0.022), (side * 0.40, 0.0), (side * 0.66, 0.040))]
            kit.tube(curve(slit, 7), np.array([0.010, 0.026, 0.034, 0.036, 0.032, 0.022, 0.008]), 'lamp', 8, glow=('white', 2.6), share=0.12)
            kit.tube([(side * 0.02, r, z), (side * 0.10, r + 0.06, z - 0.13)], [0.030, 0.045], 'panel', 7, share=0.1)
        kit.lathe([(0.0, 0.0), (0.062, 0.01), (0.072, 0.05), (0.055, 0.10), (0.0, 0.125)], (0, 0, tall + 0.02), 'lamp', 14, glow=('danger', 2.8), share=0.2)
        kit.move = kept
    kit.box((-1.04, -0.36, 0.28), (1.04, -0.29, 0.47), 'stripes', bevel=0.025, share=1.2)
    kit.tube([(-1.04, -0.375, 0.49), (1.04, -0.375, 0.49)], 0.022, 'neon', 6, glow=('danger', 2.8), share=0.15)
    kit.tube([(-1.04, -0.375, 0.26), (1.04, -0.375, 0.26)], 0.022, 'neon', 6, glow=('danger', 2.8), share=0.15)


def high_gantry(kit):
    """Duck it. A sign frame that has sagged to head height, with a great snake wound along it, its neck hanging in wait. The head is a thing of its own."""
    low = 1.42
    for x in (-1.03, 1.03):
        kit.box((x - 0.06, 0.02, 0), (x + 0.06, 0.16, 3.0), 'dark metal', bevel=0.015, share=0.6)
        kit.box((x - 0.10, -0.25, 0), (x + 0.10, 0.43, 0.07), 'rubber', bevel=0.02, share=0.5)
        kit.tube([(x, 0.005, 0.25), (x, 0.005, 2.9)], 0.02, 'neon', 5, glow=('danger', 1.8), share=0.15)
    kit.box((-1.11, 0.0, 2.90), (1.11, 0.16, 3.04), 'dark metal', bevel=0.02, share=0.5)
    kit.box((-0.90, 0.02, low + 0.14), (0.90, 0.14, 2.62), 'panel', bevel=0.04, share=1.0)
    kit.box((-1.08, -0.03, low), (1.08, 0.18, low + 0.17), 'stripes', bevel=0.025, share=1.0)
    kit.tube([(-1.06, -0.05, low - 0.015), (1.06, -0.05, low - 0.015)], 0.026, 'neon', 6, glow=('danger', 2.8), share=0.15)
    # Over the bar, behind it, and over again; then down the right side, and the neck comes forward.
    path = [(-0.98, -0.12, 1.86), (-1.00, -0.13, 2.28), (-0.93, -0.12, 2.74), (-0.74, 0.06, 3.14), (-0.52, 0.30, 2.98), (-0.34, 0.14, 2.74), (-0.10, -0.13, 2.86), (0.12, 0.06, 3.16), (0.32, 0.30, 2.98), (0.50, 0.12, 2.72), (0.74, -0.14, 2.86), (0.92, -0.18, 2.66), (0.90, -0.20, 2.36), (0.66, -0.24, 2.24), (0.50, -0.27, 2.06)]
    line = curve(path, 90)
    thick = np.interp(np.linspace(0, 1, 90), [0, 0.12, 0.3, 0.8, 0.93, 1], [0.012, 0.075, 0.135, 0.150, 0.125, 0.135])
    kit.tube(line, thick, 'snake', 16, share=1.8)
    kit.tube([p + vec(0, -q - 0.006, -0.02) for p, q in zip(line[70:88], thick[70:88])], 0.014, 'neon', 5, glow=('danger', 2.4), share=0.1)


def snake_head(kit):
    """About its own middle."""
    kept, head = kit.move.copy(), vec(0, 0, 0)
    kit.move = kept @ np.diag([1.42, 1.2, 1.42, 1.0])
    blob(kit, head, 0.27, 0.20, 0.17, 'snake', 26, share=1.0)
    blob(kit, head + vec(0, -0.10, -0.085), 0.21, 0.19, 0.085, 'belly', 20, share=0.5)  # the pale jaw
    for s in (-1, 1):
        eye = head + vec(s * 0.155, -0.125, 0.085)
        kit.ball(eye, 0.082, 'lamp', 16, glow=('white', 1.0), share=0.2)
        blob(kit, eye + vec(s * 0.004, -0.066, -0.004), 0.014, 0.022, 0.058, 'eye dark', 10, share=0.1)  # a slit, like a cat's
        blob(kit, eye + vec(0, -0.005, 0.045), 0.098, 0.092, 0.050, 'snake', 14, share=0.2)
        kit.ball(head + vec(s * 0.05, -0.195, 0.03), 0.014, 'dark throat', 6, share=0.05)
        kit.lathe([(0.026, 0.0), (0.018, 0.06), (0.0, 0.125)], head + vec(s * 0.10, -0.235, -0.06), 'tooth', 10, axis=(0, -0.1, -1), share=0.1)
    kit.move = kept


def forked_tongue(kit):
    """From the lips outward and down; the game lets it flick."""
    kit.tube(curve([(0, 0.04, 0.02), (0, -0.07, -0.05), (0, -0.13, -0.17)], 7), 0.030, 'neon', 8, glow=('danger', 3.0), share=0.2)
    for s in (-1, 1):
        kit.tube(curve([(0, -0.13, -0.16), (s * 0.035, -0.155, -0.25), (s * 0.125, -0.165, -0.36)], 7), np.linspace(0.027, 0.007, 7), 'neon', 7, glow=('danger', 3.0), share=0.2)


def truck(kit):
    """Go round it. The back of a delivery truck, 7 m of it, and that back is a steel bull: horns, a ring in its nose, and for a mouth the roll-up door, torn open in points."""
    w, h, floor_ = 1.05, 3.0, 0.62
    kit.box((-w, 0.14, floor_), (w, 5.2, h), 'truck body', bevel=0.12, share=1.2)
    for z in (0.95, 1.12):
        kit.box((-w - 0.006, 0.30, z), (w + 0.006, 5.05, z + 0.09), 'truck red', skip='zZyY', share=0.5)
    place = swell(kit, 1.06, 0.60, 3.03, 0.12, 0.22, 0.30, 'monster', share=1.8)
    # The hole, then the door's slats hanging torn over it, and what is left of them standing up from below.
    hole = [(x, z) for x in np.linspace(-0.86, 0.86, 17) for z in np.linspace(0.70, 1.50, 7)]
    kit.add([place(x, z, 0.012) for x, z in hole], [(i, i + 7, i + 8, i + 1) for i in range(16 * 7) if i % 7 != 6], 'dark throat', share=0.9)
    for z in (0.98, 1.10):  # a furnace glows behind
        kit.tube([place(x, z, 0.012) for x in np.linspace(-0.70, 0.70, 13)], 0.026, 'neon', 6, glow=('danger', 2.2), share=0.15)
    def torn(root, tips, wide_):
        n = len(tips)
        for i, tip in enumerate(tips):
            a, b = -wide_ + 2 * wide_ * i / n, -wide_ + 2 * wide_ * (i + 1) / n
            m = (a + b) / 2
            front_ = [place(a, root, 0.05), place(b, root, 0.05), place(m, tip, 0.10), place(m, (root * 2 + tip) / 3, 0.11)]
            faces = [(0, 1, 3), (1, 2, 3), (2, 0, 3)]
            kit.add(front_, [face[::-1] if tip < root else face for face in faces], 'chrome', share=0.6)
            kit.add([v + vec(0, 0.045, 0) for v in front_], [face if tip < root else face[::-1] for face in faces], 'dark metal', share=0.1)
    torn(1.49, (1.16, 1.00, 1.18, 0.96, 1.18, 1.00, 1.16), 0.87)
    torn(0.70, (0.90, 0.99, 0.88, 0.88, 0.99, 0.90), 0.84)
    for z, deep_ in ((1.52, 0.055), (0.68, 0.05)):
        kit.tube([place(x, z, 0.03) for x in np.linspace(-0.92, 0.92, 17)], deep_, 'dark metal', 9, share=0.4)
    kit.tube([place(x, z, 0.075) for x, z in [*[(x, 1.55) for x in np.linspace(-0.95, 0.95, 13)], (0.95, 1.1), *[(x, 0.65) for x in np.linspace(0.95, -0.95, 13)], (-0.95, 1.1), (-0.95, 1.55)]], 0.024, 'neon', 6, glow=('danger', 2.8), share=0.2)
    nose = place(0.0, 1.72, 0.0)
    blob(kit, nose + vec(0, -0.02, 0), 0.30, 0.13, 0.13, 'brow', 20, share=0.5)
    for s in (-1, 1):
        blob(kit, nose + vec(s * 0.13, -0.125, 0.0), 0.055, 0.03, 0.04, 'dark throat', 12, share=0.1)
    kit.tube([nose + vec(math.sin(a) * 0.13, -0.15, -0.10 - math.cos(a) * 0.13) for a in np.linspace(-2.7, 2.7, 19)], 0.024, 'chrome', 8, share=0.2)
    angry_eyes(kit, (0, place(0.46, 2.26, 0)[1] + 0.03, 2.26), 0.48, 0.36)
    for s in (-1, 1):
        kit.lathe([(0.17, -0.06), (0.185, 0.0), (0.17, 0.07), (0.13, 0.09)], (s * 0.76, 0.42, h - 0.02), 'brow', 16, axis=(s * 0.5, 0, 1), share=0.3)
        kit.tube(curve([(s * 0.76, 0.42, h), (s * 0.95, 0.40, h + 0.20), (s * 1.02, 0.34, h + 0.42), (s * 0.90, 0.26, h + 0.66)], 13), np.linspace(0.135, 0.008, 13), 'tooth', 14, share=0.6)
        for y in (0.9, 1.5, 5.7):
            kit.lathe([(0.0, -0.13), (0.20, -0.13), (0.22, -0.09), (0.36, -0.13), (0.42, -0.08), (0.42, 0.10), (0.30, 0.13)], (s * 0.90, y, 0.42), 'rubber', 18, axis=(-s, 0, 0), share=0.4)
        kit.box((min(s * 0.62, s * 1.02), 0.02, 0.14), (max(s * 0.62, s * 1.02), 0.05, 0.60), 'rubber', share=0.3)
        lamp = vec(s * 0.86, -0.20, 0.50)
        kit.lathe([(0.0, -0.06), (0.135, -0.05), (0.145, 0.0), (0.12, 0.04), (0.10, 0.03)], lamp, 'chrome', 20, axis=TOWARD, share=0.3)
        kit.lathe([(0.105, 0.02), (0.07, 0.05), (0.0, 0.06)], lamp, 'lamp', 16, axis=TOWARD, glow=('tail', 2.8), share=0.2)
    kit.box((-0.74, -0.20, 0.40), (0.74, 0.10, 0.60), 'stripes', bevel=0.05, share=1.0)
    kit.box((-1.02, -0.13, 0.42), (1.02, 0.16, 0.58), 'chrome', bevel=0.04, share=0.5)
    kit.box((-0.95, 0.1, 0.45), (0.95, 5.2, 0.62), 'dark metal', skip='Z', share=0.3)
    bulbs(kit, [(x, 0.16, h + 0.05) for x in (-0.36, -0.18, 0, 0.18, 0.36)], 'tail', 0.05, 2.4)
    # The cab, lower than the box.
    kit.box((-0.98, 5.35, 0.45), (0.98, 7.0, 2.35), 'truck red', bevel=0.12, share=0.7)
    for s in (-1, 1):
        x = s * 0.985
        kit.quad(*[(x, y, z) for y, z in ((5.75, 1.45), (6.65, 1.45), (6.5, 2.1), (5.8, 2.1))][::s], 'glass', share=0.4)
        kit.box((min(s * 0.98, s * 1.10), 6.42, 1.5), (max(s * 0.98, s * 1.10), 6.70, 1.95), 'dark metal', bevel=0.02, share=0.2)
        for i in range(3):  # three claw marks
            y = 2.15 + 0.42 * i
            kit.tube(curve([(s * (w + 0.02), y, 2.62), (s * (w + 0.03), y + 0.16, 2.1), (s * (w + 0.02), y + 0.46, 1.58)], 9), np.array([0.008, 0.03, 0.045, 0.05, 0.05, 0.045, 0.036, 0.02, 0.006]), 'neon', 6, glow=('danger', 2.4), share=0.25)
        # Seen close by, the side has frames, a lamp strip top and bottom, and small red marker lamps.
        for y in (0.36, 1.32, 3.98, 5.04):
            kit.box((min(s * w, s * (w + 0.03)), y - 0.04, floor_ + 0.10), (max(s * w, s * (w + 0.03)), y + 0.04, h - 0.12), 'steel', share=0.4)
        for z in (1.32, h - 0.16):
            kit.tube([(s * (w + 0.045), 0.32, z), (s * (w + 0.045), 5.0, z)], 0.02, 'neon', 5, glow=('danger', 2.0), share=0.15)
        for y in (0.7, 2.0, 3.4, 4.6):
            kit.box((min(s * w, s * (w + 0.05)), y - 0.07, 0.76), (max(s * w, s * (w + 0.05)), y + 0.07, 0.84), 'lamp', glow=('tail', 1.8), share=0.15)


def cart(kit):
    """An octopus cook, with two arms on the griddle and two wound round the poles."""
    kit.box((-0.94, 0.12, 0.26), (0.94, 2.20, 1.08), 'cart wood', bevel=0.05)
    kit.box((-1.018, -0.084, 1.05), (1.018, 2.27, 1.17), 'chrome', bevel=0.034)
    kit.box((-0.89, 0.03, 0.3), (0.89, 0.15, 0.99), 'dark metal', bevel=0.035)
    for x in np.linspace(-0.72, 0.72, 5):
        kit.box((x - 0.145, 0.002, 0.36), (x + 0.145, 0.065, 0.92), 'cart wood', bevel=0.025)
    kit.tube([(-0.92, -0.096, 1.09), (0.92, -0.096, 1.09)], 0.022, 'neon', 7, glow=('danger', 2.4))
    blob(kit, (0, 0.68, 1.67), 0.733, 0.638, 0.704, 'octopus', 32, share=2.0)
    # Puckered siphon, dark inside.
    kit.lathe([(0.146, 0), (0.125, 0.125), (0.162, 0.209), (0.146, 0.24), (0.094, 0.24), (0.083, 0.155)], (0, -0.012, 1.416), 'tongue', 22, axis=TOWARD)
    kit.lathe([(0.095, 0), (0, 0)], (0, -0.20, 1.416), 'dark throat', 20, axis=TOWARD)
    for s in (-1, 1):
        for y in (0.16, 2.10):
            kit.tube([(s * 0.90, y, 1.12), (s * 0.90, y, 2.48)], 0.041, 'chrome', 8)
        blob(kit, (s * 0.315, 0.091, 1.78), 0.233, 0.132, 0.224, 'dough', 18, share=1.2)
        blob(kit, (s * 0.315, -0.028, 1.78), 0.193, 0.046, 0.071, 'eye dark', 14)
        kit.ball((s * 0.315 - 0.065, -0.073, 1.80), 0.033, 'lamp', 7, glow=('white', 1.2))
        coil = [(s * (0.90 + 0.111 * math.cos(a)), 0.16 + 0.111 * math.sin(a), 1.31 + i * 0.039)
                for i, a in enumerate(np.linspace(-math.pi, math.pi * 1.69, 22))]
        kit.tube([(s * 0.47, 0.35, 1.25), *coil], np.linspace(0.112, 0.033, 23), 'octopus', 9)
        arm = curve([(s * 0.47, 0.44, 1.41), (s * 0.56, 0.055, 1.31), (s * 0.54, -0.112, 1.16),
                     (s * 0.37, -0.11, 0.81), (s * 0.44, -0.102, 0.57), (s * 0.67, -0.09, 0.56), (s * 0.73, -0.09, 0.72)], 25)
        radii = np.linspace(0.177, 0.043, len(arm))
        kit.tube(arm[:9], radii[:9], 'octopus', 11, share=0.6)  # the rest of it moves: see tentacle()
        for x, y in [(0.06, 0.0), (0.23, 0.055)]:
            kit.ball((s * x, y, 1.23), 0.099, 'belly', 9)
        # Tall wheels with spokes, as hand carts have.
        hub, turns = vec(s * 1.02, 1.15, 0.48), np.linspace(0, math.tau, 29)
        kit.tube([hub + vec(0, math.cos(a) * 0.42, math.sin(a) * 0.42) for a in turns], 0.052, 'rubber', 8, share=0.4)
        kit.tube([hub + vec(s * 0.03, math.cos(a) * 0.35, math.sin(a) * 0.35) for a in turns], 0.018, 'neon', 5, glow=('danger', 2.0), share=0.15)
        for i in range(4):
            a = i / 4 * math.pi + 0.3
            kit.tube([hub + vec(0, math.cos(a) * q, math.sin(a) * q) for q in (-0.38, 0.38)], 0.022, 'chrome', 6, share=0.15)
        kit.lathe([(0.0, 0.07), (0.06, 0.06), (0.09, 0.0), (0.09, -0.06)], hub, 'chrome', 14, axis=(s, 0, 0), share=0.2)
    # The roof: canvas in stripes hanging from its ridge, each stripe with a round flap.
    half = [(-0.24, 2.36), (0.10, 2.44), (0.45, 2.58), (0.80, 2.78), (1.05, 3.02)]
    line = half + [(2.10 - y, z) for y, z in half[::-1][1:]]
    for i in range(8):
        x0, x1 = -1.10 + i * 0.275, -1.10 + (i + 1) * 0.275
        cloth, seed = 'truck red' if i % 2 else 'airship skin', kit.rng.random()
        rows = [(x, y, z) for y, z in line for x in (x0, x1)]
        kit.add(rows, [f for k in range(len(line) - 1) for f in ((2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2), (2 * k + 2, 2 * k + 3, 2 * k + 1, 2 * k))], cloth, share=0.7, seed=seed)
        turns = np.linspace(math.pi, math.tau, 9)
        flap = [(x1, -0.24, 2.36), (x0, -0.24, 2.36), *[((x0 + x1) / 2 + math.cos(a) * 0.1375, -0.26, 2.25 + math.sin(a) * 0.115) for a in turns]]
        kit.add(flap, [tuple(range(len(flap))), tuple(range(len(flap)))[::-1]], cloth, share=0.5, seed=seed)
    kit.tube([(-1.10, -0.26, 2.36), (1.10, -0.26, 2.36)], 0.026, 'neon', 6, glow=('danger', 2.6), share=0.15)
    for x in (-1.09, 1.09):
        kit.tube([(x, y, z) for y, z in line], 0.022, 'neon', 5, glow=('danger', 2.0), share=0.15)
    kit.tube([(-1.10, 1.1, 3.03), (1.10, 1.1, 3.03)], 0.043, 'chrome', 8, share=0.3)
    kit.box((-0.80, -0.06, 0.18), (0.80, 0.16, 0.33), 'gun metal', bevel=0.04, share=0.8)


def tentacle(kit):
    """One link of an octopus arm, 0.185 m down from its joint. The game hangs eight in a row, each 0.83 the size of the one before."""
    kit.ball((0, 0, 0), 0.130, 'octopus', 14, share=0.6)
    kit.tube([(0, 0, 0), (0, 0, -0.0925), (0, 0, -0.185)], [0.130, 0.121, 0.112], 'octopus', 14, share=1.0)
    r = 0.121
    kit.lathe([(r * 0.50, 0), (r * 0.62, 0.03), (r * 0.42, 0.036), (r * 0.26, 0.014)], (0, -r * 0.90, -0.0925), 'dough', 12, axis=TOWARD, share=0.5)


def wing(kit, s):
    """A pearl wing with a dark leading edge, about its root. s: which side."""
    root, tip = vec(0, 0, 0), vec(s * 0.706, 0.654, 0.494)
    edge = curve([root, (s * 0.40, 0.104, 0.435), (s * 0.61, 0.374, 0.576), tip], 14)
    back = curve([root, (s * 0.38, 0.514, 0.05), (s * 0.637, 0.738, 0.25), tip], 14)
    kit.add([*edge, *back], [f for i in range(13) for f in ((i, i + 1, i + 15, i + 14), (i + 14, i + 15, i + 1, i))], 'airship skin', glow=('white', 0.18))
    kit.tube(edge, 0.021, 'gun metal', 6)
    kit.tube([root, (edge[6] + back[6]) * 0.5, tip], 0.015, 'gun metal', 6)
    kit.tube(back, 0.015, 'chrome', 6)


def scooter(kit):
    """Jump it or go round. A hover scooter that is all wasp: eyes for headlamps, feelers for a handlebar, a sting. Its wings are things of their own."""
    hull = [(0, -0.40, 0.40), (0, 0.05, 0.34), (0, 0.45, 0.46), (0, 0.85, 0.62), (0, 1.08, 0.68)]
    kit.tube(curve(hull, 13), np.interp(np.linspace(0, 1, 13), [0, 0.3, 0.6, 0.85, 1], [0.16, 0.17, 0.28, 0.22, 0.07]), 'gun metal', 16, share=0.8)
    for y, r in ((-0.50, 0.35), (0.62, 0.33)):  # what it hovers on
        kit.lathe([(r * 0.62, -0.10), (r, -0.08), (r * 1.06, 0.0), (r * 0.94, 0.08), (r * 0.5, 0.13), (0.0, 0.14)], (0, y, 0.20), 'dark metal', 26, share=0.5)
        kit.tube([(math.cos(a) * r * 1.05, y + math.sin(a) * r * 1.05, 0.20) for a in np.linspace(0, math.tau, 27)], 0.022, 'neon', 6, glow=('danger', 2.6), share=0.12)
        kit.lathe([(0.0, -0.02), (r * 0.6, -0.02), (r * 0.9, 0.0)], (0, y, 0.11), 'lamp', 18, glow=('danger', 2.6), share=0.2)
    # A narrow shield rises from the hovering footboard.
    kit.box((-0.267, -0.58, 0.29), (0.267, 0.89, 0.42), 'gun metal', bevel=0.055)
    blob(kit, (0, -0.46, 0.65), 0.29, 0.209, 0.38, 'rubber', 20)
    blob(kit, (0, 0.19, 0.64), 0.23, 0.33, 0.115, 'rubber', 16)
    blob(kit, (0, -0.42, 1.018), 0.407, 0.295, 0.309, 'wasp', 24)
    for z, width in [(0.47, 0.193), (0.61, 0.215)]:
        kit.tube([(u * width, -0.46 - 0.208 * math.sqrt(1 - (width * u / 0.29) ** 2 - ((z - 0.65) / 0.38) ** 2), z + 0.045 * u * u) for u in np.linspace(-1, 1, 11)], 0.039, 'wasp', 8)
    # Striped abdomen and sting behind the saddle.
    for i, (y, r) in enumerate([(0.33, 0.236), (0.475, 0.272), (0.618, 0.26), (0.76, 0.209), (0.879, 0.144)]):
        blob(kit, (0, y, 0.752 + y * 0.226), r, 0.142, r, 'rubber' if i % 2 == 0 else 'wasp', 14)
    kit.lathe([(0.086, 0), (0.0, 0.252)], (0, 0.93, 0.966), 'gun metal', 12, axis=(0, 1, 0.29))
    for s in (-1, 1):
        kit.tube([(s * 0.164, -0.45, 1.18), (s * 0.305, -0.448, 1.412), (s * 0.54, -0.445, 1.44)], 0.028, 'gun metal', 9)
        kit.tube([(s * 0.41, -0.444, 1.427), (s * 0.65, -0.442, 1.449)], 0.045, 'rubber', 10)
        kit.ball((s * 0.65, -0.442, 1.449), 0.049, 'neon', 9, glow=('danger', 2.3))
        blob(kit, (s * 0.238, -0.664, 1.018), 0.214, 0.17, 0.254, 'compound', 22, share=1.55)
        blob(kit, (s * 0.238 - 0.055, -0.803, 1.117), 0.061, 0.02, 0.056, 'lamp', 10, glow=('white', 0.8))
        kit.tube(curve([(s * 0.195, -0.623, 0.797), (s * 0.151, -0.773, 0.70), (s * 0.059, -0.82, 0.716)], 7), np.linspace(0.065, 0.009, 7), 'gun metal', 8)
        kit.tube([(s * 0.253, -0.54, 0.60), (s * 0.226, -0.58, 0.461), (0, -0.664, 0.371)], 0.024, 'neon', 6, glow=('danger', 2.1))


# What the drone's screen can show. o: white, the rest red.
MOODS = {
    'glare': ('X.........X', 'XX.......XX', 'oXX.....XXo', 'ooXX...XXoo', '.ooo...ooo.', '...........', '..X.X.X.X..', '.X.X.X.X.X.'),
    'blink': ('...........', '...........', '...........', 'XXXX...XXXX', '...........', '...........', '..X.X.X.X..', '.X.X.X.X.X.'),
    'laugh': ('..X.....X..', '.X.X...X.X.', 'X...X.X...X', '...........', 'XXXXXXXXXXX', '.XoXoXoXoX.', '..XXXXXXX..', '...........'),
    'roar': ('XX.......XX', 'oXX.....XXo', '.oo.....oo.', '...........', '.XXXXXXXXX.', '.Xo.o.o.oX.', '.X.o.o.o.X.', '.XXXXXXXXX.'),
}


def mood(kit, dots):
    """A face in dots of light, about the middle of the screen."""
    for row, line in enumerate(dots):
        for column, dot in enumerate(line):
            if dot != '.':
                x, z = (column - 5) * 0.074, 0.255 - row * 0.070
                kit.box((x - 0.031, -0.010, z - 0.029), (x + 0.031, 0.010, z + 0.029), 'lamp', skip='Y', glow=('white' if dot == 'o' else 'danger', 0.95 if dot == 'o' else 1.5), share=0.08)


def drone(kit):
    """Duck it. A cargo drone, all black box and bent wings, its temper drawn in dots on a screen: see MOODS. The game lets it bob, and hangs a lit sign on the crate."""
    low = 1.46
    middle = low + 0.80
    kit.box((-0.50, -0.30, middle - 0.33), (0.50, 0.36, middle + 0.33), 'drone graphite', bevel=0.11, share=1.4)
    kit.box((-0.46, -0.37, middle - 0.29), (0.46, -0.27, middle + 0.29), 'eye dark', bevel=0.05, share=0.8)
    rim = [(-0.49, -0.27), (0.49, -0.27), (0.49, 0.27), (0.44, 0.32), (-0.44, 0.32), (-0.49, 0.27), (-0.49, -0.27)]
    kit.tube([(x, -0.35, middle + z) for x, z in rim], 0.018, 'neon', 6, glow=('danger', 2.4), share=0.15)
    for s in (-1, 1):  # aerials, laid back like ears
        kit.tube([(s * 0.30, 0.05, middle + 0.30), (s * 0.40, 0.12, middle + 0.60)], [0.026, 0.010], 'chrome', 7, share=0.1)
        kit.ball((s * 0.40, 0.12, middle + 0.62), 0.036, 'lamp', 9, glow=('danger', 3.2), share=0.1)
        # One arm a side, bent like a gull's wing, a wide fan at its end.
        fan = vec(s * 0.74, 0.03, middle + 0.13)
        kit.add([(s * x, y, z) for x, y, z in ((0.46, -0.16, middle + 0.05), (0.46, 0.22, middle + 0.05), (0.46, 0.22, middle + 0.20), (0.46, -0.16, middle + 0.20), (0.62, -0.06, fan[2] - 0.05), (0.62, 0.12, fan[2] - 0.05), (0.62, 0.12, fan[2] + 0.04), (0.62, -0.06, fan[2] + 0.04))],
                [face[::s] for face in ((0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0))], 'drone ceramic', share=0.4)
        turns = np.linspace(0, math.tau, 31)
        kit.lathe([(0.265, -0.06), (0.30, -0.075), (0.325, -0.02), (0.325, 0.03), (0.30, 0.065), (0.275, 0.055), (0.265, -0.06)], fan, 'drone ceramic', 32, share=0.7)
        kit.tube([fan + vec(math.cos(a) * 0.295, math.sin(a) * 0.295, 0.07) for a in turns], 0.020, 'neon', 6, glow=('danger', 2.4), share=0.12)
        kit.lathe([(0.0, -0.08), (0.075, -0.06), (0.08, 0.03), (0.04, 0.08), (0.0, 0.09)], fan, 'chrome', 14, share=0.2)
        for i in range(4):
            a = i / 4 * math.tau + 0.4
            kit.add([fan + vec(math.cos(a + d) * q, math.sin(a + d) * q, 0.01 + 0.04 * d) for d, q in ((-0.5, 0.06), (-0.22, 0.26), (0.22, 0.26), (0.5, 0.06))], [(0, 1, 2, 3), (3, 2, 1, 0)], 'drone graphite', share=0.15)
        kit.box((min(s * 0.30, s * 0.36), -0.06, low + 0.36), (max(s * 0.30, s * 0.36), 0.12, middle - 0.28), 'chrome', bevel=0.01, share=0.2)
    kit.box((-0.44, -0.30, low), (0.44, 0.34, low + 0.40), 'stripes', bevel=0.05, share=0.9)
    kit.tube([(-0.42, -0.32, low - 0.01), (0.42, -0.32, low - 0.01)], 0.024, 'neon', 6, glow=('danger', 2.8), share=0.15)


def grin(kit, place, wide, lip, deep, fangs, under, edge=0.026):
    """An open mouth that follows a round body, deepest in the middle. place(a, z, out): the point on the body, a: angle from straight ahead."""
    n = 22
    rise = lambda t: lip + 0.117 * deep * t * t
    turns = np.linspace(-1, 1, n)
    top = [place(t * wide, rise(t), 0.018) for t in turns]
    low = [place(t * wide, rise(t) - deep * (1 - abs(t) ** 2.6), 0.004) for t in turns]
    kit.add(top + low, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], 'throat', share=0.9)
    kit.tube([*top, *low[::-1][1:-1], top[0]], edge, 'neon', 7, glow=('danger', 2.6), share=0.3)
    r = 0.46 * np.linalg.norm(place(wide * 2 / fangs, lip, 0) - place(0, lip, 0))
    for i in range(fangs):
        t = (i - (fangs - 1) / 2) / (fangs / 2)
        long = 0.57 * deep * (1 - 0.45 * t * t)
        kit.lathe([(0.0, 0.0), (r, 0.0), (r * 0.95, long * 0.3), (r * 0.46, long * 0.8), (0.0, long)], place(t * wide, rise(t) + 0.01, 0.025), 'tooth', 12, axis=(0, 0, -1), glow=('white', 0.04), share=0.4)
    for i in range(under):
        t = (i - (under - 1) / 2) / (fangs / 2)
        kit.lathe([(0.0, 0.0), (r * 0.84, 0.0), (r * 0.4, 0.23 * deep), (0.0, 0.33 * deep)], place(t * wide, lip - 0.97 * deep + 0.33 * deep * t * t, 0.015), 'tooth', 12, axis=(0, 0, 1), glow=('white', 0.04), share=0.3)


def basket(kit):
    """A bamboo steamer, 0.48 m tall, about the middle of its floor. Five stand in a pile with a bun on top, and the pile falls over: jump it."""
    turns = np.linspace(0, math.tau, 37)
    ring = lambda r, z: [(math.cos(a) * r, math.sin(a) * r, z) for a in turns]
    kit.lathe([(0.0, 0.0), (0.46, 0.0), (0.462, 0.06), (0.462, 0.42), (0.43, 0.44), (0.42, 0.36), (0.0, 0.34)], (0, 0, 0), 'bamboo weave', 36, share=1.3)
    for z in (0.0, 0.345):  # a stout hoop at the foot and at the rim
        kit.lathe([(0.46, z), (0.492, z + 0.008), (0.503, z + 0.055), (0.492, z + 0.102), (0.46, z + 0.112)], (0, 0, 0), 'bamboo hoop', 36, share=0.7)
        for i in range(8):  # and what they are bound with
            a = (i + 0.5 * (z > 0)) / 8 * math.tau
            c, s = math.cos(a), math.sin(a)
            for lean in (-0.035, 0.035):
                kit.tube([(c * 0.503 + s * lean, s * 0.503 - c * lean, z), (c * 0.518, s * 0.518, z + 0.056), (c * 0.503 - s * lean, s * 0.503 + c * lean, z + 0.112)], 0.013, 'bamboo tie', 5, share=0.08)
    kit.tube(ring(0.476, 0.135), 0.017, 'neon', 6, glow=('danger', 2.2), share=0.12)
    for i in range(3):  # dumplings, folded at the top, look over the edge
        a = i / 3 * math.tau + 0.5
        at = vec(math.cos(a) * 0.215, math.sin(a) * 0.215, 0.36)
        kit.lathe([(0.17, -0.02), (0.195, 0.05), (0.180, 0.095)], at, 'steamer dough', 18, share=0.3)
        kit.lathe([(0.188, 0.085), (0.165, 0.13), (0.085, 0.19), (0.04, 0.22), (0.055, 0.25), (0.0, 0.26)], at, 'chili glaze', 18, share=0.4)  # dipped in chili
        for k in range(5):
            b = k / 5 * math.tau
            kit.tube([at + vec(math.cos(b + 0.5 * h) * rr, math.sin(b + 0.5 * h) * rr, zz) for h, rr, zz in ((0, 0.178, 0.10), (0.5, 0.125, 0.165), (1, 0.05, 0.225))], np.array([0.004, 0.024, 0.016]), 'chili glaze', 7, share=0.1)


BUN = [(0.0, -0.47), (0.28, -0.465), (0.42, -0.37), (0.495, -0.16), (0.50, 0.02), (0.44, 0.21), (0.32, 0.35), (0.17, 0.44), (0.09, 0.46), (0.05, 0.43), (0.0, 0.41)]


def bun(kit):
    """A steamed dumpling boiling over: chili oil runs down it, and its eyes glow like coals."""
    kit.lathe([(0.883 * r, z) for r, z in BUN], (0, 0, 0), 'steamer dough', 40, share=1.75)
    heights, widths = [z for _, z in BUN[1:8]], [0.883 * r for r, _ in BUN[1:8]]

    def on(a, z, off):
        r = np.interp(z, heights, widths) + off
        return vec(r * math.sin(a), -r * math.cos(a), z)

    # The oil hangs low between the eyes, like a frown, and drips on either side of them.
    drips = [(0.0, 0.085, 0.15), (1.02, 0.12, 0.34), (-1.12, 0.14, 0.46), (1.62, 0.11, 0.20), (-1.80, 0.12, 0.26), (2.35, 0.14, 0.40), (-2.55, 0.12, 0.30), (3.05, 0.12, 0.24)]
    turns = np.linspace(-math.pi, math.pi, 121)
    edge = [0.185 + 0.11 * min(1, abs(a) / 0.72) - sum(deep * math.exp(-((a - at) / wide) ** 4) for at, wide, deep in drips) for a in turns]
    rows = 7
    coat = [on(a, low + (0.44 - low) * k / rows, 0.020) for a, low in zip(turns, edge) for k in range(rows + 1)]
    kit.add(coat, [(i * 8 + k, i * 8 + k + 8, i * 8 + k + 9, i * 8 + k + 1) for i in range(120) for k in range(rows)], 'chili glaze', share=1.5)
    kit.tube([on(a, low, 0.010) for a, low in zip(turns, edge)], 0.024, 'chili glaze', 7, share=0.5)
    kit.tube([on(a, low - 0.026, 0.010) for a, low in zip(turns, edge)], 0.011, 'neon', 5, glow=('danger', 3.0), share=0.2)
    for i in range(10):
        a = i * math.tau / 10
        ridge = [(r * math.sin(a + twist), -r * math.cos(a + twist), z)
                 for r, z, twist in ((0.383, 0.16, 0), (0.364, 0.235, 0.065), (0.262, 0.35, 0.19), (0.133, 0.42, 0.38), (0.055, 0.44, 0.63))]
        kit.tube(curve(ridge[1:], 11), np.interp(np.linspace(0, 1, 11), [0, 0.38, 0.7, 1], [0.022, 0.066, 0.054, 0.024]), 'chili glaze', 9, share=0.5)
    blob(kit, (0, 0, 0.452), 0.095, 0.095, 0.038, 'lamp', 14, glow=('danger', 3.4))
    for s in (-1, 1):
        blob(kit, (s * 0.205, -0.26, -0.094), 0.156, 0.164, 0.161, 'steamer dough', 18)
        slant = [(s * 0.20, 0.050), (s * 0.40, 0.088), (s * 0.62, 0.140), (s * 0.80, 0.196)]
        kit.tube(curve([on(a, z, 0.004) for a, z in slant], 12), np.interp(np.linspace(0, 1, 12), [0, 0.4, 1], [0.030, 0.066, 0.022]), 'eye dark', 10, share=0.5)
        kit.tube(curve([on(a, z, 0.050) for a, z in slant], 12), np.interp(np.linspace(0, 1, 12), [0, 0.45, 1], [0.010, 0.034, 0.006]), 'neon', 8, glow=('danger', 1.5), share=0.2)
    # Teeth clenched: a jagged seam from cheek to cheek.
    jag = [on(a, -0.150 + (0.030 if i % 2 else -0.030), 0.022 + 0.05 * abs(a)) for i, a in enumerate(np.linspace(-0.42, 0.42, 9))]
    kit.tube(jag, 0.021, 'eye dark', 7, share=0.4)
    kit.tube([(0.411 * math.sin(a), -0.411 * math.cos(a), -0.302) for a in np.linspace(0, math.tau, 35)], 0.019, 'neon', 6, glow=('danger', 2.6))


def crab(kit):
    """Go round it. A crab as big as a car, out of the harbour: a broad shell over a pale belly with the mouth in it. Its claws are things of their own."""
    middle = (0, 0.95, 0)
    kit.lathe([(0.0, 0.20), (0.50, 0.22), (0.70, 0.32), (0.79, 0.50), (0.81, 0.74)], middle, 'belly', 48, share=1.5)
    kit.lathe([(0.79, 0.70), (0.87, 0.74), (0.88, 0.80), (0.85, 0.88), (0.75, 1.04), (0.57, 1.18), (0.32, 1.27), (0.0, 1.30)], middle, 'shell', 48, share=2.4)
    around = lambda a, r, z: vec(math.sin(a) * r, 0.95 - math.cos(a) * r, z)  # a: from straight ahead
    kit.tube([around(a, 0.885, 0.735) for a in np.linspace(-1.5, 1.5, 31)], 0.021, 'neon', 6, glow=('danger', 2.8), share=0.2)
    for s in (-1, 1):
        for a in (0.62, 0.90, 1.18, 1.46, 1.76):  # thorns along the rim
            out = vec(math.sin(s * a), -math.cos(a), 0.30)
            kit.lathe([(0.062, -0.03), (0.045, 0.05), (0.0, 0.15)], around(s * a, 0.835, 0.84), 'tooth', 10, axis=out, share=0.2)
    grin(kit, lambda a, z, out: around(a, 0.80 + out, z), 0.70, 0.655, 0.30, 7, 4)
    for s in (-1, 1):  # each eye on a stalk of its own
        kit.tube(curve([(s * 0.25, 0.50, 1.08), (s * 0.29, 0.26, 1.26), (s * 0.31, 0.13, 1.46)], 8), np.linspace(0.115, 0.085, 8), 'shell', 12, share=0.4)
        kit.ball((s * 0.31, 0.14, 1.55), 0.225, 'shell', 20, share=0.6)
        kit.tube(curve([(s * 0.62, 0.40, 0.60), (s * 0.92, 0.16, 0.58), (s * 0.94, -0.06, 0.70), (s * 0.80, -0.17, 0.90)], 11), np.linspace(0.115, 0.095, 11), 'crab limb', 13, share=0.6)
        for i, (y, out) in enumerate(((0.42, 0.80), (0.86, 0.95), (1.34, 1.03))):  # legs, each wider than the one before it: thigh, knee, shin, a pale point
            knee = vec(s * out, y - 0.05, 0.46 + 0.10 * i)
            kit.tube(curve([(s * (out - 0.36), y + 0.05, 0.36), (s * (out - 0.15), y, 0.44 + 0.09 * i), knee], 7), np.linspace(0.105, 0.085, 7), 'crab limb', 11, share=0.4)
            kit.ball(knee, 0.092, 'shell', 12, share=0.2)
            kit.tube(curve([knee, (s * (out + 0.03), y - 0.05, 0.28), (s * (out + 0.01), y - 0.04, 0.15)], 7), np.linspace(0.080, 0.054, 7), 'crab limb', 10, share=0.3)
            kit.tube([(s * (out + 0.01), y - 0.04, 0.16), (s * (out - 0.02), y - 0.02, 0.0)], [0.054, 0.012], 'tooth', 10, share=0.2)
    for s in (-1, 1):  # black beads under heavy lids
        eye = vec(s * 0.31, 0.10, 1.55)
        blob(kit, eye + vec(0, -0.075, -0.015), 0.20, 0.17, 0.20, 'eye dark', 24, share=0.8)
        blob(kit, eye + vec(-0.065, -0.225, 0.045), 0.048, 0.02, 0.055, 'lamp', 12, glow=('white', 2.4), share=0.1)
        blob(kit, eye + vec(0.06, -0.215, -0.085), 0.022, 0.015, 0.022, 'lamp', 8, glow=('danger', 2.6), share=0.05)
        inner, outer = eye + vec(-s * 0.20, -0.17, 0.03), eye + vec(s * 0.22, -0.10, 0.20)
        kit.tube(curve([inner, (inner + outer) / 2 + vec(0, -0.075, 0.035), outer], 9), np.linspace(0.075, 0.055, 9), 'shell', 12, share=0.3)


def jaw(kit):
    """One finger of a crab's claw, 0.78 m, from its joint up, bulging to +x, its tip pale. A big one and a small one, turned about, snap."""
    kit.ball((0.0, 0, 0.0), 0.15, 'claw', 16, share=0.4)
    line = curve([(0.02, 0, -0.02), (0.16, 0, 0.13), (0.215, 0, 0.35), (0.14, 0, 0.58), (-0.03, 0, 0.78)], 19)
    kit.tube(line, np.interp(np.linspace(0, 1, 19), [0, 0.22, 0.5, 0.8, 0.95, 1], [0.13, 0.175, 0.150, 0.095, 0.045, 0.008]), 'claw', 18, share=1.0)


def claw(kit):
    """Duck it. The claw of an arcade machine let down over the street, about the middle of its underside: a round steel head with a single eye, a camera's, that has found you. Its fingers are things of their own."""
    turns = np.linspace(0, math.tau, 41)
    ring = lambda r, z: [(math.cos(a) * r, math.sin(a) * r, z) for a in turns]
    dome = [(0.555, 0.08), (0.58, 0.16), (0.58, 0.32), (0.525, 0.52), (0.40, 0.68), (0.22, 0.78), (0.0, 0.81)]
    kit.lathe(dome, (0, 0, 0), 'arcade silver', 44, share=2.0)
    for z in (0.17, 0.62):  # anodized arcade bands above and below the eye
        q = np.interp(z, [z for _, z in dome], [r for r, _ in dome])
        kit.lathe([(q + 0.004, z - 0.045), (q + 0.022, z - 0.03), (q + 0.018, z + 0.03), (q - 0.012, z + 0.045)], (0, 0, 0), 'arcade magenta', 44, share=0.5)
    kit.lathe([(0.0, 0.0), (0.42, 0.0), (0.555, -0.02), (0.60, 0.01), (0.60, 0.075), (0.565, 0.10), (0.54, 0.10)], (0, 0, 0), 'chrome', 44, share=0.9)
    for i in range(12):
        a = (i + 0.5) / 12 * math.tau
        kit.ball((math.cos(a) * 0.60, math.sin(a) * 0.60, 0.042), 0.026, 'dark metal', 8, share=0.06)
    kit.tube(ring(0.50, -0.022), 0.028, 'neon', 6, glow=('danger', 3.0), share=0.2)
    eye, look = vec(0, -0.50, 0.385), vec(0, -1, -0.16)
    kit.lathe([(0.34, -0.10), (0.35, 0.06), (0.325, 0.11), (0.29, 0.10)], eye, 'chrome', 36, axis=look, share=0.8)
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        kit.ball(eye + vec(math.cos(a) * 0.318, -0.105, math.sin(a) * 0.318 + 0.018), 0.020, 'dark metal', 7, share=0.05)
    kit.lathe([(0.295, 0.05), (0.28, 0.12), (0.22, 0.17), (0.0, 0.215)], eye, 'eye dark', 34, axis=look, share=0.8)
    for q, high, thick, power in ((0.225, 0.172, 0.026, 3.4), (0.145, 0.200, 0.014, 2.4)):
        kit.tube([eye + look / np.linalg.norm(look) * high + vec(math.cos(a) * q, 0, math.sin(a) * q) for a in turns], thick, 'neon', 7, glow=('danger', power), share=0.2)
    kit.ball(eye + vec(0, -0.205, -0.03), 0.072, 'lamp', 16, glow=('danger', 4.0), share=0.2)
    blob(kit, eye + vec(0.115, -0.185, 0.115), 0.035, 0.015, 0.028, 'lamp', 10, glow=('white', 2.2), share=0.1)
    # Its lid is a steel hood, pulled down hard.
    kit.add([eye + vec(math.cos(a) * q, y, math.sin(a) * q * 0.98 + drop) for q, y, drop in ((0.375, 0.02, 0.0), (0.375, -0.20, 0.0), (0.33, -0.205, -0.01)) for a in np.linspace(0.42, math.pi - 0.42, 15)],
            [f for i in range(2) for k in range(14) for f in ((i * 15 + k, i * 15 + k + 1, i * 15 + k + 16, i * 15 + k + 15), (i * 15 + k + 15, i * 15 + k + 16, i * 15 + k + 1, i * 15 + k))], 'arcade magenta', share=0.6)
    for s in (-1, 1):
        # A lamp on each side, where the head hangs in its joint.
        kit.lathe([(0.0, 0.10), (0.085, 0.095), (0.135, 0.07), (0.15, 0.02), (0.15, -0.08)], (s * 0.565, 0, 0.36), 'chrome', 20, axis=(s, 0, 0), share=0.3)
        kit.tube([(s * 0.655, math.cos(a) * 0.075, 0.36 + math.sin(a) * 0.075) for a in turns[::4]], 0.018, 'neon', 6, glow=('danger', 3.0), share=0.08)
    # Over it the winch, where the game hangs the sign that says down.
    kit.lathe([(0.0, 0.78), (0.27, 0.80), (0.31, 0.84), (0.31, 0.91), (0.27, 0.94), (0.27, 1.34), (0.31, 1.37), (0.31, 1.44), (0.24, 1.49), (0.08, 1.56), (0.0, 1.56)], (0, 0, 0), 'chrome', 30, share=0.9)
    kit.lathe([(0.275, 0.95), (0.285, 0.96), (0.285, 1.32), (0.275, 1.33)], (0, 0, 0), 'arcade magenta', 30, share=0.6)
    for phase in (0, math.pi):  # a cable of two strands
        kit.tube([(math.cos(z * 11 + phase) * 0.032, math.sin(z * 11 + phase) * 0.032, z) for z in np.linspace(1.5, 7.7, 90)], 0.034, 'steel', 6, share=0.15)
    for s in (-1, 1):
        kit.tube([(s * 0.11, 0, 1.46), (s * 0.11, 0, 7.7)], 0.014, 'neon', 5, glow=('danger', 1.6), share=0.08)


def prong(kit):
    """A finger of that claw, 0.77 m down from its hinge: an arm out to the knuckle, then a talon turned in to -x, its tip pale."""
    kit.lathe([(0.0, -0.10), (0.085, -0.10), (0.095, -0.08), (0.095, 0.08), (0.085, 0.10), (0.0, 0.10)], (0, 0, 0), 'chrome', 16, axis=(0, 1, 0), share=0.3)
    knuckle = vec(0.235, 0, -0.27)
    kit.tube([(0.02, 0, -0.02), (0.15, 0, -0.13), knuckle], [0.085, 0.080, 0.090], 'arcade magenta', 14, share=0.5)
    line = curve([knuckle, (0.285, 0, -0.42), (0.20, 0, -0.60), (0.02, 0, -0.72), (-0.13, 0, -0.76)], 17)
    kit.tube(line, np.interp(np.linspace(0, 1, 17), [0, 0.3, 0.6, 0.9, 1], [0.105, 0.120, 0.095, 0.040, 0.008]), 'arcade talon', 16, share=0.9)
    kit.lathe([(0.0, -0.125), (0.10, -0.125), (0.118, -0.10), (0.118, 0.10), (0.10, 0.125), (0.0, 0.125)], knuckle, 'chrome', 18, axis=(0, 1, 0), share=0.35)
    for s in (-1, 1):
        kit.tube([knuckle + vec(math.cos(a) * 0.068, s * 0.128, math.sin(a) * 0.068) for a in np.linspace(0, math.tau, 13)], 0.014, 'neon', 5, glow=('danger', 3.2), share=0.06)
    kit.tube([p + vec(0.085, -0.085, -0.02) for p in line[2:9]], 0.020, 'neon', 6, glow=('danger', 3.2), share=0.08)


def roller(kit):
    """A rolling maki, cut back at both ends to show rice, tuna and cucumber."""
    kit.lathe([(0.42, -0.82), (0.49, -0.75), (0.51, -0.66), (0.51, 0.66), (0.49, 0.75), (0.42, 0.82)], (0, 0, 0), 'nori', 40, axis=(1, 0, 0), share=1.4)
    for s in (-1, 1):
        axis = (s, 0, 0)
        kit.lathe([(0.475, 0.75), (0.465, 0.82), (0.39, 0.928), (0.31, 0.967), (0.19, 0.97), (0.0, 0.952)], (0, 0, 0), 'rice', 32, axis=axis, share=1.2)
        for y, z, r, mat in [(-0.09, 0.04, 0.171, 'tuna'), (0.12, 0.09, 0.092, 'plum'), (0.09, -0.12, 0.110, 'salmon')]:
            kit.lathe([(r, 0.93), (r, 0.995), (0.8 * r, 1.023), (0.0, 1.029)], (0, y, z), mat, 14, axis=axis, share=0.45)
        # Rice at the cut edge and sesame on the turning seaweed.
        for i in range(14):
            a = i * math.tau / 14 + s * 0.5
            kit.ball((s * (0.885 + 0.014 * math.sin(3 * a)), 0.391 * math.cos(a), 0.391 * math.sin(a)), 0.064, 'rice', 7, squash=0.84, share=0.15)
        for i in range(7):
            a = i * math.tau / 7 + 0.37 * s
            kit.ball((s * 0.694, 0.493 * math.cos(a), 0.493 * math.sin(a)), 0.032, 'rice', 7, squash=0.73, share=0.15)


def roller_face(kit):
    """A kabuki actor in white rice and red."""
    def wrap(x, angle, r):
        return vec(x, -r * math.cos(angle), r * math.sin(angle))

    # Round the edges back into the roll. The headband sits on top.
    rows = [(-0.635, 0.484), (-0.60, 0.54), (-0.54, 0.583), (-0.43, 0.60),
            (0.43, 0.60), (0.54, 0.583), (0.60, 0.54), (0.635, 0.484)]
    strip = [(-0.53, -0.11), (-0.51, -0.04)] + [(a, 0) for a in np.linspace(-0.43, 2.25, 24)] + [(2.33, -0.04), (2.35, -0.11)]
    pts = [wrap(x, a + 0.12 * x * x, r + d) for x, r in rows for a, d in strip]
    k = len(strip)
    kit.add(pts, [(i, i + k, i + k + 1, i + 1) for i in range(len(pts) - k) if (i + 1) % k], 'rice', share=2.2)
    # Kumadori brushwork follows the white rice across the brow and cheeks.
    def stroke(points, width, ink):
        kit.tube([wrap(x, a, 0.609 - 0.31 * max(0, abs(x) - 0.43)) for x, a in points], width, ink, 10, share=0.6)

    for s in (-1, 1):
        def line(points, widths, color):
            stroke([(s * x, a) for x, a in points], widths, color)
        line([(0.056, 0.38), (0.17, 0.66), (0.234, 0.99), (0.454, 1.22)], [0.023, 0.074, 0.06, 0.009], 'kabuki red')
        line([(0.05, 0.281), (0.206, 0.451), (0.37, 0.532), (0.55, 0.887)], [0.035, 0.09, 0.085, 0.025], 'kabuki red')
        line([(0.097, 0.193), (0.259, 0.179), (0.449, 0.304), (0.551, 0.513)], [0.031, 0.053, 0.071, 0.013], 'kabuki red')
        line([(0.185, -0.31), (0.268, -0.04), (0.422, 0.14)], [0.016, 0.049, 0.011], 'kabuki red')
        kit.tube([wrap(s * x, a, 0.661) for x, a in [(0.063, 0.255), (0.232, 0.32), (0.36, 0.398), (0.481, 0.54)]], [0.02, 0.048, 0.031, 0.005], 'eye dark', 10)
    kit.tube([wrap(x, -0.137, 0.623) for x in (-0.16, -0.10, 0.10, 0.16)], [0.015, 0.03, 0.03, 0.015], 'eye dark', 10)
    kit.tube([wrap(x, -0.435, 0.603 - 0.26 * max(0, abs(x) - 0.44)) for x in np.linspace(-0.58, 0.58, 15)], 0.023, 'neon', 7, glow=('danger', 2.5))
    blob(kit, (0, -0.045, 0.581), 0.566, 0.23, 0.093, 'nori', 22)
    blob(kit, (0, 0.075, 0.639), 0.254, 0.183, 0.095, 'eye dark', 16)
    kit.tube([(-0.55, 0.046, 0.64), (0.55, 0.046, 0.64)], 0.025, 'kabuki red', 8)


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
    for x in (-6.52, -4.22, -1.92):  # what holds the sign over each lane
        kit.box((x - 0.05, -0.04, 0.18), (x + 0.05, 0.04, 0.60), 'dark metal', bevel=0.01, share=0.2)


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
    """Throw it in here: a night kiosk on the kerb, 1.2 m wide, lit mint green, under a moon of its own."""
    kit.box((-0.60, 0.0, 0.15), (0.60, 0.52, 1.04), 'midnight', bevel=0.035, share=0.9)
    kit.box((-0.64, -0.03, 0.15), (0.64, 0.55, 0.29), 'dark metal', bevel=0.02, share=0.4)
    for x in np.linspace(-0.48, 0.48, 7):  # a boarded front
        kit.box((x - 0.062, -0.022, 0.34), (x + 0.062, 0.0, 0.97), 'midnight', bevel=0.012, skip='Y', share=0.5)
    for x, z, size in ((-0.36, 0.78, 0.13), (0.02, 0.56, 0.17), (0.38, 0.80, 0.11), (-0.22, 0.42, 0.08), (0.30, 0.46, 0.09)):
        slab(kit, star(size), vec(x, -0.05, z), 0.025, 'dough', glow=('white', 0.5), share=0.15)
    kit.box((-0.72, -0.24, 1.04), (0.72, 0.52, 1.11), 'white paint', bevel=0.02, share=0.8)
    kit.tube([(-0.72, -0.25, 1.075), (0.72, -0.25, 1.075)], 0.022, 'neon', 6, glow=('door', 3.0), share=0.15)
    # The room behind it: one glowing wall, and shelves of nothing much.
    kit.quad((-0.55, 0.48, 1.11), (0.55, 0.48, 1.11), (0.55, 0.48, 2.42), (-0.55, 0.48, 2.42), 'lamp', glow=('door', 0.55), share=0.6)
    for s in (-1, 1):
        kit.box((s * 0.60 - 0.06, 0.0, 1.11), (s * 0.60 + 0.06, 0.52, 2.44), 'midnight', bevel=0.02, share=0.6)
        lantern(kit, (s * 0.76, -0.16, 2.12), 0.13, 'door', 1.5)
    kit.box((-0.70, -0.06, 2.42), (0.70, 0.56, 2.56), 'midnight', bevel=0.03, share=0.6)
    turns = np.linspace(0, math.pi, 13)
    for out, size, power in ((0.0, 0.032, 3.2), (0.10, 0.020, 2.0)):
        arch = [(-0.53 - out, -0.03, 1.13)] + [(-math.cos(a) * (0.53 + out), -0.03, 2.10 + out + math.sin(a) * 0.26) for a in turns] + [(0.53 + out, -0.03, 1.13)]
        kit.tube(arch, size, 'neon', 6, glow=('door', power), share=0.2)
    kit.quad((-0.56, -0.012, 2.12), (0.56, -0.012, 2.12), (0.56, -0.012, 2.44), (-0.56, -0.012, 2.44), 'midnight', share=0.3)
    # Its awning, turned from the shops' way of facing to this one's.
    kept = kit.move.copy()
    kit.move = kept @ np.array([[0, -1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]])
    shade_over(kit, -0.74, 0.74, 2.60, 0.46, 'mint awning', 0.20)
    kit.move = kept
    kit.tube([(0, 0.20, 2.5), (0, 0.20, 2.70)], 0.05, 'panel', 8, share=0.1)


# ---- the stalls' signs, each about the point it hangs from or stands on. All show the same green paw: that is what one looks for from afar ----

def neon_paw(kit, middle, size=0.80):
    for y in (0.0, -0.03):
        paw_icon(kit, np.asarray(middle, float) + vec(0, y, 0), BACK, size, 'door')


def slab(kit, points, middle, deep, mat, **rest):
    """A flat shape cut out of a board. points: [x, z] about its middle, against the clock, every one in sight of the middle."""
    n = len(points)
    verts = [middle + vec(x, y, z) for y in (0.0, deep) for x, z in (*points, (0, 0))]
    faces = []
    for i in range(n):
        j, back = (i + 1) % n, n + 1
        faces += [(n, i, j), (back + n, back + j, back + i), (i, back + i, back + j, j)]
    kit.add(verts, faces, mat, **rest)


def star(size):
    return [(math.sin(-a) * size * (1 if i % 2 == 0 else 0.45), math.cos(a) * size * (1 if i % 2 == 0 else 0.45)) for i, a in enumerate(np.linspace(0, math.tau, 11)[:-1])]


def moon_sign(kit):
    """A crescent with the paw in its arms and a star on a thread."""
    middle, toward = vec(0, 0, 0.62), 0.54
    outer = [(math.cos(a) * 0.64, math.sin(a) * 0.64) for a in np.linspace(toward + 0.86, toward + math.tau - 0.86, 30)]
    inner = [(0.20 + math.cos(a) * 0.50, 0.12 + math.sin(a) * 0.50) for a in np.linspace(toward + 1.22, toward + math.tau - 1.22, 30)]
    n = 30
    verts = [middle + vec(x, y, z) for y in (-0.07, 0.07) for x, z in (*outer, *inner)]
    faces = []
    for i in range(n - 1):
        a, b, back = i, i + 1, 2 * n
        faces += [(n + a, a, b, n + b), (back + n + b, back + b, back + a, back + n + a), (a, back + a, back + b, b), (n + b, back + n + b, back + n + a, n + a)]
    kit.add(verts, faces, 'dough', glow=('white', 0.45), share=0.9)
    kit.tube([middle + vec(x * 1.03, -0.07, z * 1.03) for x, z in outer], 0.026, 'neon', 6, glow=('door', 2.8), share=0.2)
    kit.tube([middle + vec(0.44, 0, 0.45), middle + vec(0.44, 0, 0.30)], 0.008, 'cable', 4, share=0.02)
    kit.lathe([(0.0, -0.02), (0.50, -0.02), (0.50, 0.03), (0.0, 0.03)], middle + vec(0.20, 0.03, 0.12), 'midnight', 30, axis=TOWARD, share=0.5)  # the dark of the night in its arms
    neon_paw(kit, middle + vec(0.19, 0.0, 0.10), 0.76)


def noodle_sign(kit):
    """Chopsticks that lift a bunch of noodles out of the bowl, the paw being on the bowl itself."""
    for lift, y in ((0.0, -0.06), (0.10, 0.08)):
        kit.tube([(-0.16, y, 0.40 + lift), (0.86, y, 0.78 + lift)], [0.024, 0.040], 'plum', 8, share=0.3)
        kit.tube([(0.70, y, 0.72 + lift), (0.80, y, 0.757 + lift)], 0.043, 'mint gloss', 8, share=0.1)
    for i in range(7):
        x = -0.12 + 0.075 * i
        top = 0.43 + 0.028 * i
        kit.tube(curve([(x, -0.09, -0.35), (x + 0.03, -0.10, 0.10), (x - 0.02, -0.09, top), (x, 0.0, top + 0.09), (x + 0.02, 0.10, top), (x - 0.02, 0.11, -0.35)], 14), 0.034, 'dough', 6, share=0.3)


def log_sign(kit):
    """A slice of a log on two ropes."""
    middle = vec(0, 0, -0.62)
    for s in (-1, 1):
        kit.tube([(s * 0.02, 0, 0.0), (s * 0.33, 0, -0.30)], 0.020, 'dough', 6, share=0.1)
    kit.lathe([(0.0, -0.05), (0.45, -0.05), (0.47, -0.035)], middle, 'log end', 30, axis=TOWARD, share=0.9)
    kit.lathe([(0.0, -0.06), (0.47, -0.06), (0.52, -0.03), (0.52, 0.03), (0.47, 0.05), (0.45, 0.05)], middle, 'bark', 22, axis=TOWARD, share=0.5)
    kit.lathe([(0.45, 0.05), (0.0, 0.05)], middle, 'log end', 30, axis=TOWARD, share=0.9)
    neon_paw(kit, middle + vec(0, -0.03, 0), 0.76)
    for x, z in ((-0.40, -0.26), (-0.28, -0.34), (0.44, 0.24)):
        blob(kit, middle + vec(x, -0.06, z), 0.12, 0.07, 0.09, 'leafage', 12, share=0.15)


def jelly_sign(kit):
    """A paw of mint jelly on the lid of the cup."""
    middle = vec(0, 0, 0.60)
    parts = [(0, -0.20, 0.33, 0.27), (-0.45, 0.11, 0.15, 0.19), (-0.17, 0.37, 0.155, 0.20), (0.17, 0.37, 0.155, 0.20), (0.45, 0.11, 0.15, 0.19)]
    for x, z, wide, tall in parts:
        blob(kit, middle + vec(x, 0, z), wide, 0.15, tall, 'jelly', 22, glow=('door', 0.85), share=0.6)
        blob(kit, middle + vec(x - wide * 0.38, -0.115, z + tall * 0.42), wide * 0.26, 0.05, tall * 0.18, 'lamp', 10, glow=('white', 1.4), share=0.05)
    for x in (-0.36, -0.14, 0.12, 0.35):
        blob(kit, vec(x, -0.02, 0.06), 0.18, 0.18, 0.11, 'white paint', 14, share=0.2)


PAW_PIXELS = ('..XX.XX..', '..XX.XX..', 'XX.....XX', 'XX.XXX.XX', '..XXXXX..', '.XXXXXXX.', '.XXX.XXX.')


def pixel_sign(kit):
    """A lamp board on the arcade machine: the paw in big square dots."""
    kit.box((-0.70, -0.06, 0.06), (0.70, 0.12, 1.02), 'panel', bevel=0.03, share=0.6)
    for x in (-0.45, 0.45):
        kit.box((x - 0.06, -0.02, -0.06), (x + 0.06, 0.08, 0.08), 'steel', bevel=0.01, share=0.1)
    kit.tube([(-0.68, -0.08, 0.08), (0.68, -0.08, 0.08), (0.68, -0.08, 1.0), (-0.68, -0.08, 1.0), (-0.68, -0.08, 0.08)], 0.026, 'neon', 6, glow=('door', 2.6), share=0.2)
    for row, line in enumerate(PAW_PIXELS):
        for column, dot in enumerate(line):
            x, z = (column - 4) * 0.108, 0.87 - row * 0.110
            if dot == 'X':
                kit.box((x - 0.046, -0.115, z - 0.046), (x + 0.046, -0.06, z + 0.046), 'lamp', skip='Y', glow=('door', 2.3), share=0.08)
    for s in (-1, 1):  # a lamp to each side, like a high score
        for z in (0.24, 0.54, 0.84):
            kit.box((s * 0.585 - 0.035, -0.10, z - 0.035), (s * 0.585 + 0.035, -0.06, z + 0.035), 'lamp', skip='Y', glow=('white', 1.3), share=0.04)


def lantern_sign(kit):
    """The upper half of the great paper lantern, the paw shining through the paper."""
    profile = [(0.86, 0.0), (0.84, 0.28), (0.74, 0.70), (0.57, 1.00), (0.38, 1.14), (0.0, 1.14)]
    kit.lathe([(0.0, 0.0), (0.86, 0.0)], (0, 0, 0), 'lantern paper', 32, share=0.3)
    flat = kit.move.copy()
    kit.move = flat @ np.diag([1.0, 0.59, 1.0, 1.0])
    kit.lathe(profile, (0, 0, 0), 'lantern paper', 32, share=1.2)
    for z in (0.02, 0.24, 0.46, 0.68, 0.88, 1.04):
        r = np.interp(z, [v[1] for v in profile], [v[0] for v in profile])
        kit.tube([(r * math.sin(a), -r * math.cos(a), z) for a in np.linspace(0, math.tau, 33)], 0.017, 'plum', 4, share=0.2)
    kit.lathe([(0.40, 1.10), (0.44, 1.13), (0.44, 1.26), (0.0, 1.26)], (0, 0, 0), 'plum', 20, share=0.3)
    kit.move = flat
    kit.tube(curve([(-0.12, 0, 1.24), (-0.10, 0, 1.44), (0.10, 0, 1.44), (0.12, 0, 1.24)], 9), 0.026, 'plum', 7, share=0.1)
    neon_paw(kit, vec(0, -0.50, 0.52), 0.84)


def plaque_sign(kit):
    """A name board on two short chains under the upper roof, a bell to each side."""
    for s in (-1, 1):
        kit.tube([(s * 0.28, 0, 0.0), (s * 0.28, 0, -0.10)], 0.016, 'steel', 6, share=0.05)
        kit.tube([(s * 0.47, 0, -0.12), (s * 0.47, 0, -0.30)], 0.009, 'cable', 4, share=0.02)
        kit.lathe([(0.075, -0.13), (0.055, -0.10), (0.045, -0.02), (0.0, 0.01)], (s * 0.47, 0, -0.31), 'jade', 14, share=0.1)
    kit.box((-0.40, -0.03, -0.80), (0.40, 0.04, -0.10), 'plum', bevel=0.025, share=0.4)
    kit.box((-0.345, -0.045, -0.745), (0.345, -0.02, -0.155), 'panel', bevel=0.01, share=0.4)
    neon_paw(kit, vec(0, -0.03, -0.45), 0.66)


def stamp_sign(kit):
    """A postage stamp as big as an owl's bed, holes along its edge."""
    points = []
    for (ax, az), (bx, bz), many in (((-0.50, -0.54), (0.50, -0.54), 7), ((0.50, -0.54), (0.50, 0.54), 7), ((0.50, 0.54), (-0.50, 0.54), 7), ((-0.50, 0.54), (-0.50, -0.54), 7)):
        way = np.array([bx - ax, bz - az]) / many
        inward = np.array([-way[1], way[0]]) / np.hypot(*way)
        for i in range(many):
            for t, d in ((0.0, 0.0), (0.24, 0.0), (0.36, 0.042), (0.50, 0.056), (0.64, 0.042), (0.76, 0.0)):
                points.append(tuple(np.array([ax, az]) + way * (i + t) + inward * d))
    middle = vec(0, 0, 0.56)
    slab(kit, points, middle, 0.06, 'dough', share=0.8)
    kit.box(middle + vec(-0.39, -0.02, -0.43), middle + vec(0.39, 0.01, 0.43), 'panel', bevel=0.008, share=0.5)
    neon_paw(kit, middle + vec(0, -0.01, 0.0), 0.72)
    for i in range(3):  # a postmark over one corner
        kit.tube([middle + vec(0.16 + 0.10 * k, -0.03, 0.47 - 0.055 * i + 0.012 * math.sin(k * 2.2)) for k in range(5)], 0.010, 'lilac', 4, share=0.05)


def stand_hatch(kit):
    """What every stall has: counter, lit room and frame. The whole flight path stays open, even above the owl's ears."""
    kit.box((-0.69, -0.245, 1.025), (0.69, 0.52, 1.11), 'white paint', bevel=0.018, share=0.7)
    kit.quad((-0.57, 0.48, 1.11), (0.57, 0.48, 1.11), (0.57, 0.48, 2.34), (-0.57, 0.48, 2.34), 'lamp', glow=('door', 0.55), share=0.6)
    for s in (-1, 1):
        kit.box((s * 0.597 - 0.055, -0.18, 1.11), (s * 0.597 + 0.055, 0.50, 2.34), 'mint gloss', bevel=0.012, share=0.5)
    kit.box((-0.65, -0.18, 2.315), (0.65, 0.51, 2.39), 'mint gloss', share=0.3)
    kit.tube([(-0.68, -0.253, 1.066), (0.68, -0.253, 1.066)], 0.024, 'neon', 6, glow=('door', 3.0), share=0.15)
    kit.tube([(-0.595, -0.20, 1.1), (-0.595, -0.20, 2.325), (-0.53, -0.20, 2.38),
              (0.53, -0.20, 2.38), (0.595, -0.20, 2.325), (0.595, -0.20, 1.1)], 0.031, 'neon', 7, glow=('door', 2.7), share=0.2)


def stand_turn(kit, profile, mat, depth=0.62, **rest):
    # Flatten the back-to-front dimension to fit the pavement.
    old = kit.move
    kit.move = old @ np.diag([1.0, depth, 1.0, 1.0])
    kit.lathe(profile, (0, 0.18 / depth, 0), mat, 32, **rest)
    kit.move = old


def stand_sides(kit, profile, mat, depth):
    # Open a wedge toward the player. The remaining arc wraps behind the lit wall.
    n = 25
    verts = []
    for r, z in profile:
        cut = math.asin(0.568 / r)
        verts.extend((r * math.sin(a), 0.18 - depth * r * math.cos(a), z) for a in np.linspace(cut, math.tau - cut, n))
    kit.add(verts, [(i, i + 1, i + 1 + n, i + n) for i in range(len(verts) - n) if (i + 1) % n], mat, share=1.1)


def stand_noodles(kit):
    """A noodle stall under its own bowl."""
    stand_hatch(kit)
    kit.box((-0.68, -0.11, 0), (0.68, 0.58, 1.04), 'mint gloss', bevel=0.04)
    for x in np.linspace(-0.55, 0.55, 6):
        kit.box((x - 0.091, -0.15, 0.10), (x + 0.091, -0.10, 0.95), 'plum', bevel=0.015, share=0.45)
    for s in (-1, 1):
        kit.box((s * 0.705 - 0.055, -0.16, 0), (s * 0.705 + 0.055, 0.12, 2.47), 'panel', bevel=0.018)
        kit.box((s * 0.73 - 0.09, -0.263, 1.79), (s * 0.73 + 0.09, -0.225, 2.47), 'mint paint', bevel=0.014)
        for z in (1.88, 1.97):
            kit.box((s * 0.73 - 0.087, -0.27, z), (s * 0.73 + 0.087, -0.26, z + 0.032), 'white paint')
    kit.box((-0.93, -0.31, 2.435), (0.93, 0.65, 2.52), 'panel', bevel=0.02)
    for i in range(7):
        x = (i - 3) * 0.25
        kit.box((x - 0.115, -0.33, 2.31), (x + 0.115, -0.29, 2.47), 'mint gloss' if i % 2 else 'white paint', bevel=0.015)
    # Porcelain foot, flared bowl and raised lip.
    stand_turn(kit, [(0.36, 2.51), (0.38, 2.60), (0.62, 2.66), (0.82, 2.84), (0.93, 3.12), (0.95, 3.38), (0.91, 3.40), (0.0, 3.38)], 'ink')
    stand_turn(kit, [(0.93, 3.28), (0.975, 3.30), (0.975, 3.40), (0.90, 3.43)], 'dough')
    stand_turn(kit, [(0.36, 2.50), (0.40, 2.52), (0.41, 2.60), (0.38, 2.62)], 'dough')
    for i in range(5):
        kit.tube([(x, -0.12 + i * 0.13, 3.40 + 0.10 * (1 - (x / 0.79) ** 2) + 0.047 * math.sin(16 * x + i * 2)) for x in np.linspace(-0.77, 0.77, 23)], 0.044, 'dough', 6, share=0.38)
    # Half an egg and a slice of fish cake lean on the rim.
    blob(kit, (-0.60, -0.10, 3.47), 0.19, 0.09, 0.17, 'white paint', 18, share=0.3)
    blob(kit, (-0.60, -0.18, 3.48), 0.095, 0.04, 0.085, 'beak', 14, share=0.1)
    kit.lathe([(0.0, -0.03), (0.17, -0.03), (0.18, 0.0), (0.17, 0.03), (0.0, 0.03)], (-0.28, -0.13, 3.52), 'white paint', 16, axis=TOWARD, share=0.2)
    kit.tube([(-0.28 + math.cos(a) * a * 0.012, -0.17, 3.52 + math.sin(a) * a * 0.012) for a in np.linspace(1.5, 11, 24)], 0.013, 'lilac', 5, share=0.06)
    neon_paw(kit, (0, -0.42, 3.00), 0.80)


def stand_tea(kit):
    """A cup of bubble tea, as big as a hut."""
    stand_hatch(kit)
    stand_turn(kit, [(0.52, 0), (0.60, 0.06), (0.708, 1.11)], 'taro', 0.645)
    stand_sides(kit, [(0.708, 1.11), (0.83, 2.33)], 'taro', 0.645)
    stand_turn(kit, [(0.83, 2.33), (0.842, 2.48), (0.0, 2.48)], 'taro', 0.645)
    # Boba suspended in a band of milk.
    stand_turn(kit, [(0.60, 0.075), (0.679, 0.76), (0.664, 0.8)], 'dough', 0.65)
    for i in range(2):
        for a in np.linspace(-1.42, 1.42, 7) + 0.16 * i:
            r = 0.595 + 0.028 * i
            kit.ball((r * math.sin(a), 0.18 - r * 0.65 * math.cos(a), 0.25 + i * 0.265 + 0.039 * math.sin(6 * a)), 0.123, 'panel', 9, share=0.65)
    stand_turn(kit, [(0.81, 2.44), (0.915, 2.44), (0.925, 2.57), (0.84, 2.62), (0.76, 2.64), (0.71, 2.73), (0, 2.73)], 'white paint', 0.60)
    stand_turn(kit, [(0.92, 2.47), (0.932, 2.49), (0.932, 2.55), (0.91, 2.56)], 'mint gloss', 0.60)
    end = vec(0.78, 0.08, 3.86)
    direction = vec(0.37, 0, 1.2)
    kit.lathe([(0.135, 0), (0.135, 1.25), (0.103, 1.25), (0.103, 1.11)], end - direction / np.linalg.norm(direction) * 1.25, 'plum', 16, axis=direction)
    kit.lathe([(0.105, 0), (0, 0)], end - vec(0.01, 0, 0.03), 'panel', 16, axis=direction)


def stand_lantern(kit):
    """A paper lantern on a foot, bamboo hoops and all."""
    stand_hatch(kit)
    stand_turn(kit, [(0.52, 0), (0.55, 0.075), (0.48, 0.16), (0.21, 0.2), (0.21, 0.57), (0.50, 0.60), (0.53, 0.71), (0.0, 0.71)], 'panel')
    lower = [(0.43, 0.67), (0.599, 0.80), (0.75, 1.11)]
    middle = [(0.75, 1.11), (0.89, 1.46), (0.91, 1.71), (0.89, 2.03), (0.86, 2.36)]
    stand_turn(kit, lower, 'lantern paper', 0.59)
    stand_sides(kit, middle, 'lantern paper', 0.59)
    # Bent bamboo laths and horizontal hoops stop at the window.
    profile = lower[:-1] + middle
    for z in np.linspace(0.81, 2.21, 8):
        r = np.interp(z, [v[1] for v in profile], [v[0] for v in profile])
        cut = math.asin(0.58 / r) if 1.08 < z < 2.33 else 0
        kit.tube([(r * math.sin(a), 0.18 - 0.59 * r * math.cos(a), z) for a in np.linspace(cut, math.tau - cut, 19)], 0.019, 'plum', 4, share=0.22)
    for s in (-1, 1):
        for angle in (0.96, 1.72):
            kit.tube([(s * r * math.sin(angle), 0.18 - 0.59 * r * math.cos(angle), z) for r, z in profile], 0.029, 'panel', 6)
        # Silk knots with flared tassels.
        x = s * 0.55
        kit.tube([(x, -0.07, 1.02), (x, -0.07, 0.53)], 0.027, 'mint gloss', 6)
        kit.ball((x, -0.07, 0.57), 0.082, 'dough', 9)
        kit.lathe([(0.12, 0.145), (0.128, 0.19), (0.082, 0.44), (0.036, 0.534)], (x, -0.07, 0), 'mint paint', 12)


def stand_post(kit):
    """A round old letter box."""
    stand_hatch(kit)
    stand_turn(kit, [(0.78, 0), (0.82, 0.07), (0.82, 0.19), (0.755, 0.26)], 'panel')
    stand_turn(kit, [(0.744, 0.23), (0.744, 1.11)], 'postal')
    stand_sides(kit, [(0.744, 1.11), (0.744, 2.33)], 'postal', 0.62)
    stand_turn(kit, [(0.744, 2.33), (0.744, 2.78), (0.86, 2.82), (0.86, 2.94), (0.77, 2.97)], 'postal', 0.56)
    stand_turn(kit, [(0.88, 2.88), (0.88, 2.94), (0.78, 2.97)], 'white paint', 0.56)
    stand_turn(kit, [(0.78, 2.94), (0.72, 3.04), (0.52, 3.13), (0.26, 3.18), (0, 3.19)], 'postal')
    # Recessed letter slot with a rain hood.
    kit.box((-0.469, -0.326, 2.411), (0.469, -0.014, 2.672), 'white paint', bevel=0.035)
    kit.box((-0.397, -0.346, 2.465), (0.397, -0.316, 2.61), 'panel', bevel=0.022)
    kit.box((-0.49, -0.424, 2.62), (0.49, -0.07, 2.69), 'mint paint', bevel=0.021)
    kit.box((-0.465, -0.311, 0.255), (0.465, 0, 1.02), 'panel', bevel=0.044)
    kit.box((-0.422, -0.329, 0.302), (0.422, -0.285, 0.972), 'mint paint', bevel=0.018)
    for z in (0.43, 0.83):
        kit.box((-0.47, -0.36, z - 0.05), (-0.36, -0.28, z + 0.05), 'panel', bevel=0.015)
    kit.tube([(0.31, -0.30, 0.52), (0.31, -0.404, 0.54), (0.31, -0.404, 0.73), (0.31, -0.30, 0.75)], 0.033, 'panel', 8)
    kit.box((-0.316, -0.347, 0.46), (0.186, -0.321, 0.81), 'dough', bevel=0.012)
    kit.tube([(-0.303, -0.352, 0.788), (-0.065, -0.352, 0.602), (0.173, -0.352, 0.788)], 0.022, 'mint gloss', 6)


def stand_nest(kit):
    """A bird house on a tree stump, its round door just wide enough for two wings."""
    middle, r, y = vec(0, 0, 1.70), 0.585, -0.12
    corners = [(0.74, 0.98), (0.74, 2.42), (0.0, 3.60), (-0.74, 2.42), (-0.74, 0.98)]
    turns = sorted([i / 40 * math.tau for i in range(40)] + [math.atan2(z - 1.70, x) % math.tau for x, z in corners])
    def edge(a):  # from the middle of the door outward to the wall's edge
        best = 9.0
        for (x0, z0), (x1, z1) in zip(corners, corners[1:] + corners[:1]):
            nx, nz = z1 - z0, x0 - x1
            along = nx * math.cos(a) + nz * math.sin(a)
            if along > 1e-9:
                best = min(best, (nx * x0 + nz * (z0 - 1.70)) / along)
        return best
    n = len(turns)
    ring = lambda q, depth: [middle + vec(math.cos(a) * (q or edge(a)), depth, math.sin(a) * (q or edge(a))) for a in turns]
    around = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    kit.add(ring(r, y) + ring(0, y), [face[::-1] for face in around], 'timber', share=1.0)
    kit.add(ring(r, y) + ring(r, 0.48), around, 'timber', share=0.5)
    kit.add(ring(0, y) + ring(0, 0.56), [face[::-1] for face in around], 'timber', share=0.5)
    kit.quad((-0.60, 0.48, 1.05), (0.60, 0.48, 1.05), (0.60, 0.48, 2.34), (-0.60, 0.48, 2.34), 'lamp', glow=('door', 0.55), share=0.6)
    circle = np.linspace(0, math.tau, 37)
    for q, thick, power in ((0.605, 0.034, 3.2), (0.70, 0.018, 1.8)):
        kit.tube([middle + vec(math.cos(a) * q, y - 0.03, math.sin(a) * q) for a in circle], thick, 'neon', 7, glow=('door', power), share=0.2)
    kit.box((-0.46, -0.245, 1.03), (0.46, -0.08, 1.105), 'white paint', bevel=0.02, share=0.4)
    kit.tube([(0, -0.12, 0.86), (0, -0.40, 0.86)], 0.036, 'white paint', 9, share=0.2)
    kit.ball((0, -0.41, 0.86), 0.052, 'lilac', 10, share=0.1)
    # The roof: rows of shingles, each over the one below it.
    low, top = vec(0.95, 0, 2.16), vec(0.0, 0, 3.80)
    lean = vec(top[2] - low[2], 0, low[0] - top[0]) / np.linalg.norm(top - low)
    for s in (-1, 1):
        flip = np.array([s, 1, 1])
        for i in range(5):
            a, b = low + (top - low) * i / 5, low + (top - low) * min(1, (i + 1.12) / 5)
            block = [(q + lean * h + vec(0, d, 0)) * flip for d in (-0.34, 0.70) for q, h in ((a, 0.0), (b, 0.0), (b, 0.055), (a, 0.095))]
            faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
            kit.add(block, [face[::s] for face in faces], 'shingle', share=0.7)
        kit.tube([(q + lean * 0.05 + vec(0, -0.36, 0)) * flip for q in (low, top)], 0.026, 'neon', 6, glow=('door', 2.4), share=0.2)
    kit.lathe([(0.52, 0.0), (0.40, 0.10), (0.31, 0.34), (0.29, 0.70), (0.40, 0.96), (0.0, 0.98)], (0, 0.18, 0), 'bark', 18, share=0.9)
    for a in (0.5, 1.7, 2.7, 3.9, 5.5):
        out = vec(math.cos(a), math.sin(a) * 0.7, 0)
        kit.tube([vec(0, 0.18, 0.30) + out * 0.24, vec(0, 0.18, 0.12) + out * 0.44, vec(0, 0.18, 0.03) + out * 0.66], [0.11, 0.09, 0.03], 'bark', 8, share=0.3)
    for s in (-1, 1):
        kit.tube(curve([(s * 0.20, 0.12, 0.45), (s * 0.50, 0.08, 0.55), (s * 0.68, 0.04, 0.76)], 7), np.linspace(0.075, 0.035, 7), 'bark', 8, share=0.2)
        for x, y_, z, q in ((0.70, 0.02, 0.78, 0.19), (0.56, -0.10, 0.62, 0.15), (0.78, 0.14, 0.60, 0.14)):
            blob(kit, (s * x, y_, z), q, q, q * 0.82, 'leafage', 14, share=0.4)


OWL_PIXELS = ('X.......X', 'XX.....XX', 'XXXXXXXXX', 'X..XXX..X', 'X.oXXXo.X', 'XXXX.XXXX', '.XXXXXXX.', '..X...X..')


def stand_arcade(kit):
    """An arcade machine with somebody living in the screen."""
    stand_hatch(kit)
    kit.box((-0.72, -0.06, 0.0), (0.72, 0.56, 1.02), 'panel', bevel=0.02, share=0.9)
    side = [(0.60, 0.0), (-0.12, 0.0), (-0.12, 0.76), (-0.42, 0.92), (-0.43, 1.02), (-0.25, 1.14), (-0.17, 2.36), (-0.36, 2.60), (-0.36, 2.88), (0.60, 2.88)]
    n = len(side)
    for s in (-1, 1):
        x0, x1 = s * 0.71, s * 0.81
        around = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n)), *[face[::-1] for face in around]]
        kit.add([(x0, y, z) for y, z in side] + [(x1, y, z) for y, z in side], [face[::-s] for face in faces], 'ink', share=1.0)
        kit.tube([(s * 0.76, y - 0.018, z) for y, z in side[1:9]], 0.026, 'neon', 6, glow=('door', 2.8), share=0.2)
        for i in range(3):  # stripes down its flank
            kit.tube([(s * 0.815, y, z) for y, z in ((0.52 - 0.16 * i, 2.70), (0.52 - 0.16 * i, 1.5), (0.40 - 0.16 * i, 0.95))], 0.030, 'mint gloss' if i % 2 else 'white paint', 6, share=0.2)
        coin = vec(s * 0.50, -0.075, 0.24)
        kit.box(coin + vec(-0.09, -0.02, -0.13), coin + vec(0.09, 0.02, 0.13), 'steel', bevel=0.02, share=0.2)
        kit.box(coin + vec(-0.012, -0.03, -0.06), coin + vec(0.012, -0.01, 0.06), 'lamp', glow=('door', 2.4), share=0.05)
    for row, line in enumerate(OWL_PIXELS):
        for column, dot in enumerate(line):
            if dot != '.':
                x, z = (column - 4) * 0.074, 0.80 - row * 0.074
                kit.box((x - 0.035, -0.085, z - 0.035), (x + 0.035, -0.055, z + 0.035), 'lamp', skip='Y', glow=('white' if dot == 'o' else 'door', 1.7), share=0.08)
    # The desk slopes to the player: a stick, and buttons to hit.
    kit.add([(-0.71, -0.25, 1.09), (0.71, -0.25, 1.09), (0.71, -0.42, 0.99), (-0.71, -0.42, 0.99), (-0.71, -0.42, 0.90), (0.71, -0.42, 0.90), (0.71, -0.12, 0.74), (-0.71, -0.12, 0.74)], [(3, 2, 1, 0), (4, 5, 2, 3), (7, 6, 5, 4)], 'ink', share=0.6)
    kit.lathe([(0.075, 0.0), (0.07, 0.025), (0.0, 0.03)], (-0.42, -0.34, 1.035), 'panel', 14, axis=(0, -0.5, 1), share=0.1)
    kit.tube([(-0.42, -0.34, 1.03), (-0.45, -0.37, 1.20)], 0.018, 'steel', 7, share=0.1)
    kit.ball((-0.455, -0.375, 1.24), 0.068, 'lilac', 14, share=0.2)
    for i in range(4):
        kit.lathe([(0.052, -0.01), (0.050, 0.02), (0.035, 0.032), (0.0, 0.035)], (0.16 + 0.135 * i, -0.33 - 0.03 * (i % 2), 1.045 - 0.018 * (i % 2)), 'lamp', 12, axis=(0, -0.5, 1), glow=('door' if i % 2 else 'white', 1.5), share=0.1)
    # The header, with the sign standing on it.
    kit.box((-0.72, -0.32, 2.46), (0.72, 0.58, 2.88), 'panel', bevel=0.02, share=0.6)
    bulbs(kit, [(x, -0.35, 2.67) for x in np.linspace(-0.58, 0.58, 7)], 'white', 0.050, 2.6)


def tiled_roof(kit, y, wide, deep, z, rise, lift, top):
    """Four slopes that hollow toward the eaves, corners turned up. top: how much of the width is left where it ends."""
    n, rows = 8, 6
    verts = []
    for i in range(rows):
        s = 1 - (1 - top) * i / (rows - 1)
        for (x0, y0), (x1, y1) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            for k in range(n):
                a = k / n
                up = z + rise * ((1 - s) / (1 - top)) ** 1.5 + lift * s ** 5 * abs(2 * a - 1) ** 3
                verts.append(vec((x0 + (x1 - x0) * a) * wide * s, y + (y0 + (y1 - y0) * a) * deep * s, up))
    m = 4 * n
    for i in range(rows - 1):  # each row of tiles laps over the next
        kit.add([v + vec(0, 0, 0.0 if j < m else 0.022) for j, v in enumerate(verts[i * m:(i + 2) * m])], [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)], 'shingle', share=0.7)
    eave = verts[:m]
    kit.add([v - vec(0, 0, 0.05) for v in eave] + eave, [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)], 'white paint', share=0.3)
    kit.add([v - vec(0, 0, 0.05) for v in eave] + [vec(0, y, z)], [((k + 1) % m, k, m) for k in range(m)], 'mint gloss', share=0.3)
    kit.tube([v + vec(0, 0, -0.03) for v in (*eave, eave[0])], 0.024, 'neon', 6, glow=('door', 2.6), share=0.2)
    for c in range(4):
        kit.tube([verts[i * m + c * n] + vec(0, 0, 0.03) for i in range(rows)], np.linspace(0.045, 0.030, rows), 'white paint', 7, share=0.2)


def stand_pagoda(kit):
    """A little tower with two roofs, their corners in the air."""
    stand_hatch(kit)
    for i, z in enumerate((0.0, 0.10)):
        kit.box((-0.93 + 0.08 * i, -0.40 + 0.08 * i, z), (0.93 - 0.08 * i, 0.72 - 0.06 * i, z + 0.10), 'panel', bevel=0.02, share=0.4)
    kit.box((-0.70, -0.08, 0.20), (0.70, 0.55, 1.03), 'white paint', bevel=0.02, share=0.8)
    for x0, x1, z0, z1 in ((-0.62, 0.62, 0.30, 0.36), (-0.62, 0.62, 0.90, 0.96), (-0.44, 0.44, 0.44, 0.49), (-0.44, 0.44, 0.77, 0.82), (-0.62, -0.56, 0.36, 0.90), (0.56, 0.62, 0.36, 0.90), (-0.30, -0.25, 0.36, 0.90), (0.25, 0.30, 0.36, 0.90), (-0.44, -0.39, 0.49, 0.77), (0.39, 0.44, 0.49, 0.77)):
        kit.box((x0, -0.125, z0), (x1, -0.07, z1), 'mint gloss', bevel=0.01, share=0.2)  # a lattice
    for s in (-1, 1):
        for y in (-0.24, 0.60):
            kit.tube([(s * 0.77, y, 0.20), (s * 0.77, y, 2.46)], 0.058, 'plum', 12, share=0.4)
            kit.lathe([(0.085, 0.0), (0.09, 0.05), (0.06, 0.09)], (s * 0.77, y, 0.20), 'white paint', 12, share=0.1)
        lantern(kit, (s * 0.84, -0.33, 2.06), 0.105, 'door', 1.7)
    tiled_roof(kit, 0.17, 0.90, 0.56, 2.44, 0.36, 0.13, 0.46)
    kit.box((-0.40, -0.09, 2.72), (0.40, 0.43, 3.30), 'white paint', bevel=0.02, share=0.5)
    tiled_roof(kit, 0.17, 0.80, 0.46, 3.22, 0.44, 0.13, 0.08)
    kit.lathe([(0.075, 0.0), (0.09, 0.04), (0.04, 0.09), (0.065, 0.14), (0.04, 0.19), (0.0, 0.27)], (0, 0.17, 3.67), 'lilac', 14, share=0.2)


# ---- what each owl wears, about the owl's own feet: its head is round, 0.29 m, and ends at 0.86 ----

def night_cap(kit):
    kit.lathe([(0.20, -0.03), (0.235, 0.0), (0.235, 0.05), (0.20, 0.075)], (0, 0.0, 0.775), 'down', 20, share=0.3)
    kit.tube(curve([(0, 0.0, 0.80), (0.01, 0.0, 0.98), (0.13, -0.02, 1.10), (0.27, -0.06, 1.02), (0.31, -0.08, 0.88)], 12), np.linspace(0.205, 0.030, 12), 'mint gloss', 16, share=0.6)
    kit.ball((0.315, -0.08, 0.84), 0.062, 'down', 12, share=0.2)


def chef_hat(kit):
    kit.lathe([(0.185, 0.0), (0.18, 0.17), (0.0, 0.17)], (0, 0, 0.79), 'white paint', 20, share=0.3)
    for i in range(6):
        a = i / 6 * math.tau
        blob(kit, (math.cos(a) * 0.13, math.sin(a) * 0.13, 1.03), 0.125, 0.125, 0.115, 'white paint', 12, share=0.2)
    blob(kit, (0, 0, 1.09), 0.17, 0.17, 0.10, 'white paint', 14, share=0.2)


def big_bow(kit):
    for s in (-1, 1):
        blob(kit, (s * 0.135, -0.09, 0.93), 0.13, 0.06, 0.105, 'mint gloss', 16, share=0.4)
        kit.tube([(s * 0.03, -0.10, 0.90), (s * 0.10, -0.15, 0.80)], [0.030, 0.042], 'mint gloss', 8, share=0.1)
    kit.ball((0, -0.12, 0.92), 0.058, 'white paint', 12, share=0.1)


def head_band(kit):
    kit.tube([(math.cos(a) * 0.268, -0.01 + math.sin(a) * 0.268, 0.755 - 0.02 * math.sin(a)) for a in np.linspace(0, math.tau, 25)], 0.034, 'white paint', 8, share=0.3)
    kit.ball((0.10, -0.24, 0.80), 0.050, 'mint gloss', 10, share=0.1)
    for way in ((0.10, -0.04, 0.17), (0.20, -0.03, 0.09)):
        kit.tube([(0.10, -0.24, 0.80), vec(0.10, -0.24, 0.80) + vec(*way)], [0.022, 0.046], 'white paint', 8, share=0.1)


def post_cap(kit):
    kit.lathe([(0.20, 0.0), (0.20, 0.07), (0.275, 0.14), (0.27, 0.17), (0.16, 0.20), (0.0, 0.205)], (0, 0, 0.78), 'panel', 24, share=0.5)
    kit.lathe([(0.205, 0.0), (0.21, 0.02), (0.205, 0.045)], (0, 0, 0.785), 'white paint', 22, share=0.2)
    blob(kit, (0, -0.21, 0.785), 0.17, 0.13, 0.018, 'panel', 16, share=0.2)
    kit.lathe([(0.052, 0.0), (0.045, 0.02), (0.0, 0.025)], (0, -0.245, 0.90), 'lamp', 14, axis=(0, -1, 0.35), glow=('door', 2.4), share=0.1)


def sprout(kit):
    kit.tube(curve([(0, 0, 0.84), (0.01, 0, 0.94), (0, -0.01, 1.03)], 5), 0.018, 'leafage', 7, share=0.1)
    for s in (-1, 1):
        kit.tube(curve([(0, -0.01, 1.02), (s * 0.09, -0.02, 1.10), (s * 0.20, -0.03, 1.10), (s * 0.27, -0.04, 1.05)], 8), [0.012, 0.040, 0.058, 0.062, 0.056, 0.042, 0.022, 0.004], 'leafage', 9, share=0.2)


def headphones(kit):
    kit.tube([(math.cos(a) * 0.315, 0.0, 0.62 + math.sin(a) * 0.30) for a in np.linspace(0, math.pi, 17)], 0.030, 'panel', 8, share=0.3)
    for s in (-1, 1):
        kit.lathe([(0.0, -0.04), (0.10, -0.035), (0.115, 0.0), (0.105, 0.045), (0.06, 0.06), (0.0, 0.062)], (s * 0.295, -0.01, 0.62), 'panel', 18, axis=(s, 0, 0), share=0.3)
        kit.tube([(s * 0.352, -0.01 + math.cos(a) * 0.072, 0.62 + math.sin(a) * 0.072) for a in np.linspace(0, math.tau, 15)], 0.014, 'neon', 5, glow=('door', 3.0), share=0.08)


def straw_hat(kit):
    kit.lathe([(0.0, 0.02), (0.36, -0.02), (0.375, 0.0), (0.36, 0.02), (0.19, 0.13), (0.03, 0.23), (0.0, 0.235)], (0, 0, 0.83), 'dough', 26, share=0.6)
    kit.lathe([(0.255, 0.092), (0.265, 0.105), (0.205, 0.140), (0.20, 0.130)], (0, 0, 0.83), 'mint gloss', 26, share=0.2)


def owl(kit):
    """Who sits in it, 0.85 m tall. The game gives it its wings, feather by feather: see feather."""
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
        kit.ball((s * 0.235, -0.02, 0.36), 0.088, 'plumage', 12, share=0.3)  # a shoulder, for the feathers to turn in
        kit.ball((s * 0.10, -0.20, 0.025), 0.050, 'beak', 9, squash=0.6, share=0.2)
    kit.tube([(0, -0.27, 0.585), (0, -0.345, 0.56), (0, -0.352, 0.505)], [0.050, 0.036, 0.008], 'beak', 9, share=0.3)


FEATHERS = [(0.45, 0.060), (0.43, 0.058), (0.35, 0.050)]  # how long and how thick, from the top one down


def feather(kit, long, thick):
    """One long feather of an owl's wing, straight up from where it grows."""
    kit.tube([(0, 0, long * t) for t in (0.0, 0.16, 0.36, 0.58, 0.78, 0.92, 1.0)], [0.058, thick * 1.10, thick * 1.36, thick * 1.36, thick * 1.12, thick * 0.72, 0.016], 'plumage', 10, share=0.6)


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
THINGS = [('low', low_barrier, 'danger'), ('high', high_gantry, 'danger'), ('truck', truck, 'danger'), ('box', snack_box, 'snack'), ('owl', owl, 'door'),
    *((f'feather{i}', lambda kit, long=long, thick=thick: feather(kit, long, thick), 'door') for i, (long, thick) in enumerate(FEATHERS)),
    ('cart', cart, 'danger'), ('scooter', scooter, 'danger'), ('drone', drone, 'danger'), ('beam', beam, 'danger'), ('boom', boom, 'danger'), ('post', post, 'danger'), ('ramp', ramp, 'sign'),
    ('basket', basket, 'danger'), ('bun', bun, 'danger'), ('crab', crab, 'danger'), ('jaw', jaw, 'danger'), ('claw', claw, 'danger'), ('prong', prong, 'danger'), ('roller', roller, 'danger'), ('rollerFace', roller_face, 'danger'),
    ('jumpSign', lambda kit: way_sign(kit, 'up'), 'danger'), ('slideSign', lambda kit: way_sign(kit, 'down'), 'danger'),
    ('tentacle', tentacle, 'danger'), ('leftWing', lambda kit: wing(kit, -1), 'danger'), ('rightWing', lambda kit: wing(kit, 1), 'danger'), ('snakeHead', snake_head, 'danger'), ('forkedTongue', forked_tongue, 'danger'),
    *((name, lambda kit, dots=dots: mood(kit, dots), 'danger') for name, dots in MOODS.items()),
    ('lanterns', lantern_string, 'sign'), ('airship', airship, 'trim'),
    ('gate', gate, 'sign'), *((f'name{i}', build, 'trim') for i, build in enumerate(NAMES)),
]
# How much of the picture each deserves.
SCALES = {'truck': 0.75, 'box': 1.5, 'low': 1.0, 'high': 1.0, 'owl': 1.5, 'feather0': 1.3, 'feather1': 1.3, 'feather2': 1.3, 'cart': 0.85, 'scooter': 1.0, 'drone': 1.0, 'beam': 0.6, 'boom': 0.6, 'post': 0.5, 'ramp': 0.8,
    'basket': 0.8, 'bun': 1.05, 'crab': 0.9, 'jaw': 0.8, 'claw': 0.95, 'prong': 0.7, 'roller': 0.95, 'rollerFace': 1.15,
    'jumpSign': 0.9, 'slideSign': 0.9, 'tentacle': 1.0, 'leftWing': 0.8, 'rightWing': 0.8, 'snakeHead': 1.1, 'forkedTongue': 0.6, **{name: 0.5 for name in MOODS}}
# Where the owls wait for their snacks, the hat and the sign of each. All share the height of the counter, the size of the window, the light round it and the green paw.
STALLS = [
    ('window', window, night_cap, moon_sign), ('noodles', stand_noodles, chef_hat, noodle_sign), ('nest', stand_nest, sprout, log_sign), ('tea', stand_tea, big_bow, jelly_sign),
    ('arcade', stand_arcade, headphones, pixel_sign), ('lantern', stand_lantern, head_band, lantern_sign), ('pagoda', stand_pagoda, straw_hat, plaque_sign), ('letterbox', stand_post, post_cap, stamp_sign),
]


def sheet(title, things, scales):
    """Builds things side by side and bakes them on one picture."""
    studio.fresh_scene(64)
    kit = Kit(seed=7)
    ranges, start = {}, 0
    for i, (name, build, slot) in enumerate(things):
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
    ground = studio.mesh_object('ground', [(-20, -20, 0), (len(things) * 30, -20, 0), (len(things) * 30, 20, 0), (-20, 20, 0)], [(0, 1, 2, 3)])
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
    studio.save_picture(spread(color * shade[..., None], filled), art(f'{title}.webp'), quality=86)
    studio.save_picture(np.sqrt(np.clip(spread(np.stack(lights, axis=2), small) / 3.0, 0, 1)), art(f'{title}-light.webp'), srgb=False, quality=86)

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
    pack.save(art(f'{title}.bin'))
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
    wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['things', 'stalls', 'road']
    if 'road' in wanted:
        asphalt()
    if 'things' in wanted:
        sheet('props', THINGS, SCALES)
    if 'stalls' in wanted:
        sheet('stalls', [*((name, stall, 'door') for name, stall, _, _ in STALLS), *((name + 'Hat', hat, 'door') for name, _, hat, _ in STALLS), *((name + 'Sign', sign, 'door') for name, _, _, sign in STALLS)],
            {name + end: size for name, *_ in STALLS for end, size in (('', 1.0), ('Hat', 1.2), ('Sign', 1.0))})
