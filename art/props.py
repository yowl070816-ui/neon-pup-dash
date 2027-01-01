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
from kit import SLOT, Kit, moving
from paint import MATERIALS, cloth, flat, metal, plain, wood
from sculpt import blend, curve, fbm, noise, rgb, smoothstep, vec
from shops import AHEAD, BACK, LEFT, STREET, UP, bone_icon, bulbs, glowing, lantern, outline, painted, paw_icon, shade_over, spread, surface_maps
from studio import step

# Pixels along a side of a picture: its colours, and the light on it. The hazards come closest, and share one sheet.
SIZES = {'props': (4096, 2048), 'stalls': (2048, 1024), 'chaser': (2048, 1024)}
TOWARD = vec(0, -1, 0)  # the side of a thing the pup sees first; reading direction there is +x


def truck_side(p, n, seed):
    """Pressed steel in upright ribs, dark red, with road dirt creeping up from below."""
    wave = (p[:, 1] / 0.17) % 1
    shade = 0.70 + 0.42 * np.sin(np.pi * wave) ** 0.7 - 0.30 * smoothstep(0.10, 0.0, wave)
    dirt = 1 - 0.55 * smoothstep(1.5, 0.6, p[:, 2])
    out = metal('#8a1534', 0.12)(p, n, seed)
    runs = fbm(np.stack([p[:, 1] * 9, p[:, 2] * 0.7, 0 * wave], axis=1), 1.0, 4, 5)
    out = blend(out, rgb('#3c1410'), 0.6 * smoothstep(0.55, 0.72, runs))
    return out * (shade * dirt)[:, None]


def hazard_stripes(p, n, seed):
    band = ((p[:, 0] + p[:, 2] * 1.0) / 0.30) % 1
    red = smoothstep(0.485, 0.515, band) * smoothstep(1.0, 0.97, band)  # soft by half a texel, or the slant has steps
    return metal('#ffffff', 0.05)(p, n, seed) * blend(np.broadcast_to(rgb('#ffffff'), p.shape), rgb('#f0203c'), red)


def box_card(p, n, seed):
    """The takeaway box: gold card, a red paw on every side."""
    out = plain('#ffc02e', 0.12, 0.05)(p, n, seed)
    # Card has a grain, its corners are rubbed, and a little sauce came through below.
    out = out * (0.95 + 0.07 * noise(p * np.array([1, 1, 5.0]), 60, 3))[:, None]
    half = 0.20 + 0.065 * np.clip(p[:, 2] / 0.46, 0, 1)
    rubbed = smoothstep(0.020, 0.004, half - np.minimum(np.abs(p[:, 0]), np.abs(p[:, 1]))) * (p[:, 2] < 0.455)
    out = blend(out, rgb('#ffe9ae'), 0.7 * rubbed)
    out = blend(out, rgb('#c9731a'), 0.55 * smoothstep(0.60, 0.68, fbm(p, 6, 4, 11)) * smoothstep(0.17, 0.05, p[:, 2]))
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
    out = blend(plain('#a81a3c', 0.14, 0.10)(p, n, seed), rgb('#ff6a14'), smoothstep(0.74, 1.10, p[:, 2]))
    # Growth rings follow the rim, and the whole of it is pitted.
    ring = np.sin(np.hypot(p[:, 0], p[:, 1] - 0.95) * 42 + 4 * fbm(p, 3, 3, 8))
    pits = noise(p, 34, 6)
    out = out * (0.90 + 0.10 * smoothstep(-0.3, 0.5, ring) - 0.22 * smoothstep(0.62, 0.80, pits))[:, None]
    freckles = smoothstep(0.66, 0.72, noise(p, 7, 2)) * smoothstep(0.35, 0.8, n[:, 2])
    out = blend(out, rgb('#ffe2b0'), 0.85 * freckles)
    # A cannery's armour is bolted over one shoulder; the shell is broken round it.
    return torn_open(out, p, n, seed, 0.40 - np.hypot(p[:, 0] - 0.46, (p[:, 1] - 0.50) * 0.8) + 0.12 * (fbm(p, 7, 3, 9) - 0.5), 0.02)


def crab_claw(p, n, seed):
    """Wine red, to a pale tip: from afar the pincers part a crab from a row of cones."""
    ridge = np.sin(p[:, 2] * 46 + 3 * fbm(p, 5, 3, 4))
    out = blend(plain('#a3123a', 0.14, 0.10)(p, n, seed), rgb('#ff5a2a'), 0.5 * smoothstep(0.62, 0.78, noise(p, 13, 5)))
    out = out * (0.88 + 0.12 * smoothstep(-0.4, 0.4, ridge))[:, None]
    return blend(out, rgb('#fff0dc'), smoothstep(0.50, 0.66, np.abs(p[:, 2]) + 0.05 * (noise(p, 30, 1) - 0.5)))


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
    'shell': (crab_shell, 0.16, 0.05), 'crab limb': (plain('#7a1034', 0.12, 0.10), 0.26, 0.05), 'claw': (crab_claw, 0.16, 0.05), 'belly': (plain('#ffb98a', 0.12, 0.10), 0.38, 0), 'barnacle': (plain('#d9d3e6', 0.25, 0.35), 0.7, 0), 'eyelid': (plain('#ff6418', 0.24, 0.16), 0.18, 0.05),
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


def angry_eyes(kit, at, apart, size, pupils=True, sides=(-1, 1)):
    """Two eyes that mean it, on the side the pup comes from: white and bulging, small pupils, brows down in the middle. size: their radius."""
    for s in sides:
        middle = np.asarray(at, float) + vec(s * apart, 0, 0)
        kit.lathe([(1.16 * size, -0.02), (1.16 * size, 0.10 * size), (0.98 * size, 0.20 * size)], middle, 'brow', 24, axis=TOWARD, share=0.5)
        kit.lathe([(1.0 * size, 0.0), (0.90 * size, 0.26 * size), (0.55 * size, 0.42 * size), (0.0, 0.48 * size)], middle, 'eye white', 26, axis=TOWARD, glow=('white', 0.55), share=0.9)
        if pupils:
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


# ---- what every hazard has had done to it: one part of each is a machine ----

def circuit(p, n, seed):
    """What lies under torn paint and skin: black board with copper tracks, a solder pad here and there."""
    u, v, level = flat(p, n)
    x, y = u / 0.066, v / 0.066
    cell = np.stack([np.floor(x) + 0.5, np.floor(y) + 0.5, 0 * x], axis=1)
    pick = noise(cell, 1.0, 17)
    a, b = np.abs(x % 1 - 0.5), np.abs(y % 1 - 0.5)
    track = np.where(pick < 0.42, b, np.where(pick < 0.80, a, np.minimum(a, b)))
    pad = (pick > 0.66) & (np.hypot(a, b) < 0.27)
    out = metal('#171426', -0.1)(p, n, seed)
    out = blend(out, rgb('#c98a4e'), 0.85 * smoothstep(0.13, 0.07, track))
    return np.where(pad[:, None], rgb('#e0a878'), out)


def carbon(p, n, seed):
    """Woven black fibre under lacquer."""
    u, v, level = flat(p, n)
    x, y = u / 0.030, v / 0.030
    over = (np.floor(x) + np.floor(y)) % 2 > 0
    thread = np.where(over, np.sin(np.pi * (x % 1)), np.sin(np.pi * (y % 1)))
    return plain('#2b2a3d', 0.10, 0.10)(p, n, seed) * (0.55 + 0.75 * thread)[:, None]


MATERIALS.update({'circuit': (circuit, 0.30, 0.45), 'carbon': (carbon, 0.16, 0.25), 'gun plate': (metal('#6d7294', -0.05), 0.26, 0.75), 'hose': (plain('#25213a', 0.15, 0.10), 0.42, 0.15), 'black glass': (plain('#0b0716', 0.05, 0.02), 0.04, 0.10)})


def optic(kit, at, size, axis=TOWARD, bolts=6, light=True):
    """A machine's eye: a steel collar with bolts, black glass in steps, a red ring and a white point deep in it. size: its radius.
    light: False where the ring and the point are a thing of their own, to look about."""
    at, axis = np.asarray(at, float), np.asarray(axis, float) / np.linalg.norm(axis)
    side = np.cross(axis, UP) / np.linalg.norm(np.cross(axis, UP))
    up = np.cross(side, axis)
    kit.lathe([(1.0, -0.20), (1.0, 0.16), (0.90, 0.26), (0.78, 0.26), (0.72, 0.12)] * np.array([size, size]), at, 'gun plate', 26, axis=axis, share=0.6)
    kit.lathe([(0.73, 0.12), (0.60, 0.20), (0.36, 0.25), (0.0, 0.27)] * np.array([size, size]), at, 'black glass', 24, axis=axis, share=0.4)
    for i in range(bolts):
        a = math.tau * (i + 0.5) / bolts
        kit.lathe([(0.075 * size, 0.0), (0.06 * size, 0.05 * size), (0.0, 0.065 * size)], at + (side * math.cos(a) + up * math.sin(a)) * size * 0.86 + axis * size * 0.24, 'steel', 6, axis=axis, share=0.02)
    if light:
        kit.move, kept = kit.move @ np.block([[np.column_stack([side, -axis, up]), (at + axis * size * 0.27)[:, None]], [np.zeros((1, 3)), 1]]), kit.move
        optic_light(kit, size)
        kit.move = kept


def optic_light(kit, size):
    """The ring and the point of an optic, about the middle of its glass, looking toward the pup."""
    kit.tube([(math.cos(a) * 0.44 * size, 0.0, math.sin(a) * 0.44 * size) for a in np.linspace(0, math.tau, 25)], 0.055 * size, 'neon', 6, glow=('danger', 2.6), share=0.1)
    kit.lathe([(0.20 * size, -0.02 * size), (0.15 * size, 0.05 * size), (0.0, 0.08 * size)], (0, 0, 0), 'lamp', 12, axis=TOWARD, glow=('white', 2.2), share=0.05)


def hose(kit, points, radius=0.03, ends=True):
    """A ribbed cable along a smooth curve, with a steel sleeve at each end."""
    long = sum(np.linalg.norm(np.subtract(b, a)) for a, b in zip(points, points[1:]))
    n = max(9, min(41, round(long / (radius * 0.95))))
    line = curve(points, n)
    kit.tube(line, radius * (1 + 0.16 * np.cos(np.arange(n) * math.pi)), 'hose', 8, share=0.15)
    if ends:
        for a, b in ((line[0], line[1]), (line[-1], line[-2])):
            way = (b - a) / np.linalg.norm(b - a)
            kit.tube([a - way * radius * 0.6, a + way * radius * 1.5], radius * 1.35, 'steel', 9, share=0.04)


def ram(kit, a, b, radius=0.035):
    """A hydraulic ram from a to b: a dark barrel, a bright rod, a collar where they meet."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    m = a + (b - a) * 0.58
    way = (b - a) / np.linalg.norm(b - a)
    kit.tube([a, m], radius, 'gun plate', 10, share=0.12)
    kit.tube([m - way * radius * 0.5, m + way * radius * 0.5], radius * 1.25, 'steel', 10, share=0.04)
    kit.tube([m, b], radius * 0.55, 'chrome', 8, share=0.06)
    for end in (a, b):
        kit.ball(end, radius * 1.15, 'steel', 8, share=0.04)


def seam(kit, points, power=1.7, radius=0.012):
    """A thin line of red light where two plates meet."""
    kit.tube(points, radius, 'neon', 5, glow=('danger', power), share=0.06)


def torn_open(out, p, n, seed, where, soft=0.03):
    """Paint `out`, ripped away where `where` is over 0: a pale edge, then what lies under it."""
    out = blend(out, rgb('#cfd3e6'), smoothstep(-soft, 0.0, where))
    return np.where((where > 0)[:, None], circuit(p, n, seed), out)


def cone_plastic(p, n, seed):
    """Orange plastic that has been run over: grey from exhaust below, black smears of tyre, pale where it was scraped."""
    out = plain('#ff5c08', 0.12, 0.05)(p, n, seed)
    around = np.arctan2(p[:, 0], -p[:, 1])
    smear = smoothstep(0.62, 0.70, fbm(np.stack([around * 1.1, p[:, 2] * 7 + around * 1.4, 0 * around], axis=1), 1.3, 4, 12))
    out = blend(out, rgb('#241c26'), 0.55 * smear)
    scraped = smoothstep(0.80, 0.90, noise(p * np.array([1, 1, 9.0]), 9, 8))
    out = blend(out, rgb('#ffb489'), 0.6 * scraped)
    out = out * (1 - 0.42 * smoothstep(0.40, 0.08, p[:, 2]))[:, None]
    # Its side is ripped open over the visor.
    gash = 0.085 - np.hypot((around + 0.62) * 0.13, p[:, 2] - 0.865) + 0.05 * (fbm(p, 14, 3, 5) - 0.5)
    return torn_open(out, p, n, seed, gash, 0.012)


def reflector(p, n, seed):
    """The white band of a cone: a honeycomb of tiny mirrors under foil."""
    around = np.arctan2(p[:, 0], -p[:, 1]) * 0.24
    x, z = around / 0.030, p[:, 2] / 0.026
    x = x + 0.5 * (np.floor(z) % 2)
    cell = np.maximum(np.abs(x % 1 - 0.5), np.abs(z % 1 - 0.5))
    return plain('#f6f4ff', 0.10, 0.22)(p, n, seed) * (1 - 0.30 * smoothstep(0.38, 0.48, cell))[:, None]


MATERIALS.update({'cone': (cone_plastic, 0.38, 0), 'reflector': (reflector, 0.16, 0.25), 'bandana': (cloth('#1b1430'), 0.8, 0)})


def cone(kit):
    """One of the gang, 1 m tall, masked up to the eyes. Its eyes are a thing of their own, for it to look about."""
    corner = [(0.33 * math.copysign(abs(math.cos(a)) ** 0.35, math.cos(a)), 0.31 * math.copysign(abs(math.sin(a)) ** 0.35, math.sin(a))) for a in np.arange(24) / 24 * math.tau]
    rings = [(1.0, 0.0), (1.0, 0.055), (0.94, 0.085), (0.80, 0.095)]
    kit.add([(x * s, y * s, z) for s, z in rings for x, y in corner], [(i * 24 + k, i * 24 + (k + 1) % 24, (i + 1) * 24 + (k + 1) % 24, (i + 1) * 24 + k) for i in range(3) for k in range(24)], 'rubber', share=0.6)
    q = lambda z: 0.275 - 0.200 * (z - 0.08) / 0.92
    kit.lathe([(0.262, 0.09), (0.285, 0.10), (0.272, 0.125)], (0, 0, 0), 'cone', 30, share=0.2)
    for z0, z1, mat, off in ((0.11, 0.23, 'cone', 0), (0.23, 0.46, 'reflector', 0.004), (0.46, 0.97, 'cone', 0)):
        kit.lathe([(q(z0) + off, z0), (q(z1) + off, z1)], (0, 0, 0), mat, 30, share=1.0)
    kit.lathe([(q(0.97), 0.97), (0.084, 0.985), (0.070, 1.01), (0.0, 1.015)], (0, 0, 0), 'cone', 22, share=0.2)
    # The bandana is tied behind, creased, with a point hanging down in front.
    z, n = 0.665, 32
    rows = []
    for row, (dz, off) in enumerate(((-0.115, 0.010), (-0.085, 0.030), (0.0, 0.028), (0.075, 0.026), (0.095, 0.006))):
        for k in range(n):
            a = k / n * math.tau
            front = max(0.0, math.cos(a)) ** 6
            fold = 0.006 * math.sin(a * 9 + row * 1.3)
            h = z + dz - (0.075 * front if row < 2 else 0.0) + 0.006 * math.sin(a * 5 + row)
            rows.append((math.sin(a) * (q(h) + off + fold), -math.cos(a) * (q(h) + off + fold), h))
    kit.add(rows, [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(4) for k in range(n)], 'bandana', share=0.8)
    r = q(z) + 0.03
    kit.ball((0, r + 0.01, z), 0.042, 'bandana', 8, share=0.1)
    for s in (-1, 1):
        kit.tube(curve([(s * 0.02, r, z), (s * 0.09, r + 0.07, z - 0.05), (s * 0.12, r + 0.07, z - 0.20)], 7), [0.022, 0.030, 0.036, 0.038, 0.036, 0.028, 0.010], 'bandana', 7, share=0.1)
    # Two filters of a gas mask, and a whip aerial behind.
    for s in (-1, 1):
        way = vec(s * 0.52, -0.80, -0.22)
        at = vec(s * 0.105, -0.172, 0.560)
        kit.lathe([(0.052, 0.0), (0.056, 0.02), (0.056, 0.075), (0.047, 0.085)], at, 'gun plate', 14, axis=way, share=0.15)
        kit.lathe([(0.047, 0.083), (0.030, 0.076), (0.0, 0.074)], at, 'circuit', 12, axis=way, share=0.08)
    kit.tube([(0.13, 0.17, 0.52), (0.14, 0.185, 1.12)], [0.012, 0.005], 'chrome', 6, share=0.05)
    kit.ball((0.14, 0.185, 1.135), 0.020, 'lamp', 7, glow=('danger', 3.0), share=0.02)
    # A work lamp is screwed on top.
    kit.lathe([(0.085, 0.0), (0.085, 0.03), (0.068, 0.04)], (0, 0, 1.0), 'dark metal', 14, share=0.1)
    kit.lathe([(0.062, 0.03), (0.074, 0.06), (0.060, 0.11), (0.0, 0.135)], (0, 0, 1.0), 'lamp', 14, glow=('danger', 2.8), share=0.2)


def cone_eyes(kit):
    """A visor round half the head, two sly slits of light in it, about the middle line of a cone of 1 m."""
    r, turns = 0.150 + 0.030, np.linspace(-1.02, 1.02, 15)
    band = lambda z, out: [vec(math.sin(a) * (r - (z - 0.67) * 0.2 + out), -math.cos(a) * (r - (z - 0.67) * 0.2 + out), z) for a in turns]
    rows = [band(0.605, 0.0), band(0.618, 0.016), band(0.742, 0.016), band(0.755, 0.0)]
    kit.add(np.concatenate(rows), [(i * 15 + k, i * 15 + k + 1, (i + 1) * 15 + k + 1, (i + 1) * 15 + k) for i in range(3) for k in range(14)], 'black glass', share=0.5)
    for z in (0.610, 0.750):
        kit.tube(band(z, 0.014), 0.012, 'gun plate', 6, share=0.1)
    for s in (-1, 1):  # where it hinges
        kit.lathe([(0.046, 0.0), (0.046, 0.025), (0.026, 0.034), (0.0, 0.034)], (s * math.sin(1.05) * r, -math.cos(1.05) * r, 0.68), 'gun plate', 12, axis=(s, -0.5, 0), share=0.06)
    r += 0.022
    for side in (-1, 1):
        slit = [vec(math.sin(a) * r, -math.cos(a) * r, 0.680 + h) for a, h in ((side * 0.14, -0.026), (side * 0.40, 0.0), (side * 0.70, 0.040))]
        kit.tube(curve(slit, 7), np.array([0.010, 0.024, 0.031, 0.033, 0.030, 0.020, 0.008]), 'lamp', 8, glow=('white', 2.6), share=0.2)


def low_barrier(kit):
    """Jump it. The bar a gang of road cones holds across the lane; the game stands them behind it. The way over is a sign of its own."""
    kit.box((-1.04, -0.36, 0.28), (1.04, -0.31, 0.47), 'stripes', bevel=0.018, share=1.6)
    kit.box((-1.02, -0.31, 0.31), (1.02, -0.285, 0.44), 'timber', bevel=0.006, share=0.4)
    for z in (0.49, 0.26):
        kit.tube([(-1.04, -0.375, z), (1.04, -0.375, z)], 0.022, 'neon', 6, glow=('danger', 2.8), share=0.15)
    for x in (-0.94, -0.70, 0.70, 0.94):
        kit.lathe([(0.030, 0.0), (0.026, 0.014), (0.0, 0.020)], (x, -0.36, 0.375), 'steel', 6, axis=TOWARD, share=0.05)
    for x in (-0.70, 0.70):  # brackets that hook over the cones
        kit.tube(curve([(x, -0.30, 0.42), (x, -0.20, 0.50), (x, -0.12, 0.52)], 5), 0.018, 'steel', 6, share=0.05)
    for s in (-1, 1):  # reflectors at its ends
        kit.box((s * 1.0 - 0.055, -0.375, 0.30), (s * 1.0 + 0.055, -0.355, 0.45), 'lamp', bevel=0.008, glow=('tail', 1.6), share=0.1)


def saddle_scales(p, n, seed):
    x, y, z = p.T
    v = z * 28 + y * 9
    u = (x + y * 0.47) * 22 + 0.5 * np.floor(v)
    ridge = np.cos(math.tau * (v - 0.23 * np.cos(math.tau * u)))
    return snake_skin(p, n, seed) * (0.94 + 0.11 * ridge - 0.16 * smoothstep(0.71, 1, -ridge))[:, None]


MATERIALS.update({'saddle scales': (saddle_scales, 0.18, 0.06)})


def high_gantry(kit):
    """Duck it. A sagging gantry wired with a cyber-junction box and hoses feeding the augmented snake above."""
    low = 1.42
    for x in (-1.03, 1.03):
        kit.box((x - 0.06, 0.02, 0), (x + 0.06, 0.16, 3.0), 'gun plate', bevel=0.015, share=0.6)
        kit.box((x - 0.10, -0.25, 0), (x + 0.10, 0.43, 0.07), 'rubber', bevel=0.02, share=0.5)
        kit.tube([(x, 0.005, 0.25), (x, 0.005, 2.9)], 0.02, 'neon', 5, glow=('danger', 1.8), share=0.15)
    kit.box((-1.11, 0.0, 2.90), (1.11, 0.16, 3.04), 'gun plate', bevel=0.02, share=0.5)
    kit.box((-0.90, 0.02, low + 0.14), (0.90, 0.14, 2.62), 'carbon', bevel=0.04, share=1.0)
    # Open power bay on the left face of the sign board with corrugated feeder hoses up to the snake coils.
    kit.box((-0.82, -0.02, 1.72), (-0.42, 0.05, 2.26), 'circuit', bevel=0.012, share=0.35)
    seam(kit, [(-0.84, -0.03, 1.72), (-0.84, -0.03, 2.27), (-0.41, -0.03, 2.27)], 2.0, 0.012)
    hose(kit, [(-0.66, -0.02, 2.26), (-0.72, -0.14, 2.54), (-0.64, -0.10, 2.78)], 0.032)
    hose(kit, [(-0.52, -0.02, 2.26), (-0.36, -0.14, 2.50), (-0.22, -0.12, 2.78)], 0.028)
    kit.box((-1.08, -0.03, low), (1.08, 0.18, low + 0.17), 'stripes', bevel=0.025, share=1.0)
    kit.tube([(-1.06, -0.05, low - 0.015), (1.06, -0.05, low - 0.015)], 0.026, 'neon', 6, glow=('danger', 2.8), share=0.15)


def coils(kit):
    """The snake wound over the gantry, with an exposed steel-vertebrae cybernetic spine and power hoses across its middle."""
    path = [(-0.98, -0.12, 1.86), (-1.00, -0.13, 2.28), (-0.93, -0.12, 2.74), (-0.74, 0.06, 3.14), (-0.52, 0.30, 2.98), (-0.34, 0.14, 2.74), (-0.10, -0.13, 2.86), (0.12, 0.06, 3.16), (0.32, 0.30, 2.98), (0.50, 0.12, 2.72), (0.74, -0.14, 2.86), (0.92, -0.18, 2.66), (0.90, -0.20, 2.36), (0.66, -0.24, 2.24), (0.50, -0.27, 2.06)]
    line = curve(path, 86)
    thick = np.interp(np.linspace(0, 1, 86), [0, 0.12, 0.3, 0.8, 0.93, 1], [0.012, 0.075, 0.135, 0.150, 0.125, 0.135])
    # Organic scaled body splits open along indices 54..72 to reveal a mechanical spine, circuit collars and hoses.
    kit.tube(line[:55], thick[:55], 'saddle scales', 14, share=1.4)
    kit.tube(line[71:], thick[71:], 'saddle scales', 14, share=0.6)
    kit.tube(line[53:73], thick[53:73] * 0.56, 'carbon', 10, share=0.45)
    for k in (54, 71):
        way = line[k + 1] - line[k - 1]
        kit.lathe([(thick[k] * 0.60, -0.04), (thick[k] * 1.12, -0.02), (thick[k] * 1.12, 0.04), (thick[k] * 0.60, 0.05)], line[k], 'circuit', 12, axis=way, share=0.2)
    for k in range(56, 71, 2):
        way = line[k + 1] - line[k - 1]
        kit.lathe([(thick[k] * 0.62, -0.022), (thick[k] * 1.08, -0.015), (thick[k] * 1.08, 0.018), (thick[k] * 0.62, 0.025)], line[k], 'gun plate', 12, axis=way, share=0.14)
    hose(kit, [line[54] + vec(0, -0.11, -0.04), line[62] + vec(0.06, -0.14, 0.02), line[71] + vec(0, -0.12, -0.04)], 0.028)
    seam(kit, [p + vec(0, -q * 0.85, 0.02) for p, q in zip(line[55:72:2], thick[55:72:2])], 2.2, 0.013)
    kit.tube([p + vec(0, -q - 0.006, -0.02) for p, q in zip(line[72:84], thick[72:84])], 0.014, 'neon', 5, glow=('danger', 2.4), share=0.1)


def snake_head(kit):
    """About its own middle: a lime head with slit eyes, a crest of steel let into its skull, and rams at the cheeks that work a steel jaw."""
    kept, head = kit.move.copy(), vec(0, 0, 0)
    kit.move = kept @ np.diag([1.58, 1.3, 1.58, 1.0])
    blob(kit, head, 0.27, 0.20, 0.17, 'saddle scales', 22, share=1.0)
    # The crest: three plates over the crown between the eyes, a line of light down them.
    for y, z, w in ((-0.135, 0.128, 0.034), (-0.060, 0.160, 0.044), (0.025, 0.170, 0.052)):
        blob(kit, (0, y, z), w, 0.046, 0.026, 'gun plate', 10, share=0.12)
    seam(kit, [(0, -0.185, 0.118), (0, -0.135, 0.158), (0, -0.06, 0.190), (0, 0.03, 0.200)], 2.1, 0.010)
    blob(kit, (0, -0.127, -0.073), 0.198, 0.162, 0.062, 'dark throat', 16, share=0.4)
    for s in (-1, 1):
        eye = head + vec(s * 0.155, -0.125, 0.085)
        kit.ball(eye, 0.082, 'lamp', 14, glow=('white', 1.0), share=0.2)
        blob(kit, eye + vec(s * 0.004, -0.066, -0.004), 0.014, 0.022, 0.058, 'eye dark', 10, share=0.1)  # a slit, like a cat's
        blob(kit, eye + vec(0, -0.005, 0.045), 0.098, 0.092, 0.050, 'snake', 12, share=0.2)
        kit.ball(head + vec(s * 0.05, -0.195, 0.03), 0.014, 'dark throat', 6, share=0.05)
        kit.lathe([(0.026, 0.0), (0.018, 0.06), (0.0, 0.125)], head + vec(s * 0.10, -0.235, -0.06), 'chrome', 10, axis=(0, -0.1, -1), share=0.12)
        ram(kit, (s * 0.245, 0.02, 0.04), (s * 0.215, -0.06, -0.09), 0.022)
    kit.move = kept


def lower_jaw(kit):
    """A lower jaw of steel plate, ribbed under the chin."""
    blob(kit, (0, -0.11, -0.039), 0.318, 0.247, 0.104, 'gun plate', 18, share=0.6)
    blob(kit, (0, -0.12, 0.018), 0.284, 0.218, 0.060, 'dark throat', 14, share=0.4)
    for j in range(3):
        y = -0.24 + 0.048 * j
        kit.tube([(x, y, -0.135 + 0.16 * x * x + 0.95 * (y + 0.11) ** 2) for x in np.linspace(-0.18, 0.18, 9)], 0.009, 'chrome', 5, share=0.12)


def forked_tongue(kit):
    """A split high-voltage electrode tongue extending from a gun-steel emitter block."""
    kit.box((-0.042, -0.02, -0.02), (0.042, 0.06, 0.05), 'gun plate', bevel=0.008, share=0.12)
    kit.tube(curve([(0, 0.04, 0.02), (0, -0.07, -0.05), (0, -0.13, -0.17)], 7), 0.026, 'chrome', 7, share=0.2)
    for s in (-1, 1):
        prong_pts = curve([(0, -0.13, -0.16), (s * 0.045, -0.155, -0.25), (s * 0.135, -0.165, -0.37)], 7)
        kit.tube(prong_pts, np.linspace(0.024, 0.008, 7), 'neon', 7, glow=('danger', 3.2), share=0.2)
        kit.ball(prong_pts[-1], 0.020, 'lamp', 6, glow=('white', 2.2), share=0.06)


def bull_red(p, n, seed):
    """Red enamel on steel: chipped to the primer, brushed by hedges, with rust running down from every seam and road salt below."""
    out = metal('#d8130f', -0.1)(p, n, seed)
    x, z = p[:, 0], p[:, 2]
    runs = fbm(np.stack([x * 11, z * 0.9, 0 * x], axis=1), 1.0, 4, 17)
    out = blend(out, rgb('#5a1a10'), 0.55 * smoothstep(0.56, 0.72, runs) * smoothstep(1.2, 2.9, z))
    bare = fbm(p, 6.5, 5, 31)
    out = blend(out, rgb('#2a0c10'), smoothstep(0.655, 0.665, bare))
    out = blend(out, rgb('#8d8f9e'), smoothstep(0.675, 0.685, bare))
    scratch = smoothstep(0.90, 0.97, noise(np.stack([x * 1.2 + z * 0.4, z * 26, 0 * x], axis=1), 3, 9))
    out = blend(out, rgb('#ff8a70'), 0.45 * scratch)
    seam = np.minimum(np.abs(z - 2.72), np.abs(np.abs(x) - 0.93) + 9 * (z < 1.6))
    out = out * (1 - 0.55 * smoothstep(0.014, 0.004, seam))[:, None]
    salt = smoothstep(1.35, 0.55, z + 0.35 * (fbm(p, 5, 4, 3) - 0.5))
    out = blend(out, rgb('#4b3a48'), 0.42 * salt)
    # On one side of the face the skin ends at a steel plate, and the edge is ragged.
    return torn_open(out, p, n, seed, np.minimum(x - np.interp(z, BULL_SCAR[0], BULL_SCAR[1]) + 0.085 + 0.09 * (fbm(p, 9, 3, 7) - 0.5), z - 1.56), 0.02)


# The edge of the steel half of the bull's face: heights, and how far from the middle.
BULL_SCAR = ([1.60, 1.75, 1.86, 2.00, 2.15, 2.35, 2.50, 2.65, 2.78, 2.95], [0.46, 0.36, 0.32, 0.15, 0.19, 0.09, 0.17, 0.06, 0.15, 0.08])


def horn(p, n, seed):
    """Bone at the root, polished black at the point, ringed by its years."""
    t = np.clip((p[:, 2] - 3.0) / 0.66, 0, 1)
    ring = np.sin(t * 60 + 3 * noise(p, 6, 2))
    return blend(plain('#fff1d6', 0.10, 0.10)(p, n, seed), rgb('#3a2430'), smoothstep(0.72, 1.0, t)) * (0.90 + 0.10 * smoothstep(-0.4, 0.4, ring) - 0.0 * t)[:, None]


MATERIALS.update({'bull lip': (metal('#cf1610', -0.1), 0.22, 0.12), 'gums': (plain('#6e0a2c', 0.10, 0.06), 0.18, 0), 'maw': (plain('#3a0618', 0.10, 0.05), 0.5, 0), 'deep maw': (plain('#12020a', 0.10, 0.05), 0.6, 0), 'bull tongue': (plain('#7c1030', 0.10, 0.06), 0.34, 0), 'monster': (bull_red, 0.24, 0.12), 'horn': (horn, 0.20, 0), 'plate': (plain('#ffe9b0', 0.10, 0.25), 0.4, 0.05)})
BULL_EYE = (0.48, 0.36)  # how far from the middle, and the radius


def bull_front(kit, make=False):
    if make:
        return swell(kit, 1.06, 0.60, 3.03, 0.12, 0.22, 0.30, 'monster', share=1.8)
    return swell(Kit(1), 1.06, 0.60, 3.03, 0.12, 0.22, 0.30, 'monster')


def torn(kit, place, root, tips, wide_):
    """Slats of a roller door, ripped to points."""
    n = len(tips)
    for i, tip in enumerate(tips):
        a, b = -wide_ + 2 * wide_ * i / n, -wide_ + 2 * wide_ * (i + 1) / n
        m = (a + b) / 2
        front_ = [place(a, root, 0.05), place(b, root, 0.05), place(m, tip, 0.10), place(m, (root * 2 + tip) / 3, 0.11)]
        faces = [(0, 1, 3), (1, 2, 3), (2, 0, 3)]
        kit.add(front_, [face[::-1] if tip < root else face for face in faces], 'chrome', share=0.6)
        kit.add([v + vec(0, 0.045, 0) for v in front_], [face if tip < root else face[::-1] for face in faces], 'dark metal', share=0.1)


def truck_jaw(kit):
    """The bull's lower jaw: the bumper, the torn slats standing up from it, and a number plate. It drops and snaps."""
    place = bull_front(kit)
    torn(kit, place, 0.70, (0.90, 0.99, 0.88, 0.88, 0.99, 0.90), 0.84)
    kit.tube([place(x, 0.68, 0.03) for x in np.linspace(-0.92, 0.92, 17)], 0.05, 'dark metal', 9, share=0.4)
    kit.tube([place(x, z, 0.080) for x, z in [(0.95, 1.06), *[(x, 0.65) for x in np.linspace(0.95, -0.95, 13)], (-0.95, 1.06)]], 0.024, 'neon', 6, glow=('danger', 2.8), share=0.2)
    kit.box((-0.74, -0.20, 0.40), (0.74, 0.10, 0.60), 'stripes', bevel=0.05, share=1.0)
    kit.box((-1.02, -0.13, 0.42), (1.02, 0.16, 0.58), 'chrome', bevel=0.04, share=0.5)
    kit.box((-0.25, -0.225, 0.42), (0.25, -0.20, 0.57), 'plate', bevel=0.012, share=0.4)
    kit.words('MOO 60', (0.0, -0.225, 0.550), BACK, UP, 0.105, 'slab', 'dark', stand=0.006, thick=0.008)
    for x in (-0.21, 0.21):
        kit.ball((x, -0.226, 0.495), 0.013, 'steel', 6, share=0.02)


def nose_ring(kit):
    """It hangs from the snout and swings. About where it hangs."""
    kit.tube([vec(math.sin(a) * 0.13, 0, -0.13 - math.cos(a) * 0.13) for a in np.linspace(-2.7, 2.7, 23)], 0.026, 'chrome', 9, share=0.3)
    for s in (-1, 1):
        kit.ball((s * 0.056, 0, -0.012), 0.036, 'chrome', 9, share=0.05)


def bull_pupil(kit):
    """A pupil with its spark of light, for an eye to follow whoever comes. About its own middle."""
    size = BULL_EYE[1]
    kit.lathe([(0.46 * size, -0.12 * size), (0.42 * size, 0.06 * size), (0.22 * size, 0.13 * size), (0.0, 0.15 * size)], (0, 0, 0), 'eye dark', 22, axis=(0, -1, -0.12), share=0.4)
    kit.tube([vec(math.cos(a) * 0.40, -0.085, math.sin(a) * 0.40) * size for a in np.linspace(0, math.tau, 23)], 0.026 * size, 'kabuki red', 5, share=0.1)
    kit.ball(vec(0.13, -0.16, 0.16) * size, 0.085 * size, 'lamp', 8, glow=('white', 2.4), share=0.1)


def bull_lens(kit):
    """The ring and the point of its camera, for it to follow whoever comes."""
    optic_light(kit, 0.365)


def bull_face(kit, place):
    """What is above its mouth: a snout, one eye of its own, and a steel half with a camera in it."""
    nose = place(0.0, 1.72, 0.0)
    blob(kit, nose + vec(0, -0.02, 0), 0.30, 0.13, 0.13, 'brow', 20, share=0.5)
    for s in (-1, 1):
        blob(kit, nose + vec(s * 0.13, -0.125, 0.0), 0.055, 0.03, 0.04, 'dark throat', 12, share=0.1)
    angry_eyes(kit, (0, place(0.46, 2.26, 0)[1] + 0.03, 2.26), *BULL_EYE, pupils=False, sides=(-1,))
    # The other half of the face is steel: a plate with a camera for an eye, and a visor for a brow.
    half = []
    for z in np.linspace(1.62, 2.93, 16):
        edge = 1.06 * (0.93 ** 5 - abs((z - 1.815) / 1.215) ** 5) ** 0.2
        half.append([place(x, z, 0.022) for x in np.linspace(np.interp(z, *BULL_SCAR), edge, 9)])
    kit.add(np.concatenate(half), [(i * 9 + k, i * 9 + k + 1, (i + 1) * 9 + k + 1, (i + 1) * 9 + k) for i in range(15) for k in range(8)], 'gun plate', share=1.0)
    kit.tube([row[0] for row in half], 0.016, 'steel', 6, share=0.08)
    seam(kit, [place(x, 2.70, 0.030) for x in np.linspace(0.20, 0.92, 7)])
    seam(kit, [place(x, z, 0.030) for x, z in ((0.50, 1.80), (0.62, 1.69), (0.78, 1.69), (0.90, 1.80))])
    eye = vec(BULL_EYE[0], place(0.46, 2.26, 0)[1] + 0.03, 2.26)
    optic(kit, eye, 0.365, light=False)
    inner, outer = eye + vec(-0.40, -0.13, 0.12), eye + vec(0.45, -0.09, 0.42)
    kit.tube(curve([inner, (inner + outer) / 2 + vec(0, -0.05, 0.02), outer], 7), np.linspace(0.135, 0.085, 7), 'gun plate', 4, share=0.4)
    # Hoses from its temple into the cheek.
    for k in range(2):
        hose(kit, [place(0.90 - 0.10 * k, 2.62, 0.02), place(1.00, 2.30, 0.10 + 0.03 * k), place(0.98, 1.95, 0.10 + 0.03 * k), place(0.86 - 0.12 * k, 1.68, 0.03)], 0.034)


def bull_rivets(kit, place):
    # Rivets round the plate, and hinges where the door was hung.
    for x, z in [*((x, 2.90) for x in np.linspace(-0.72, 0.72, 9)), *((s * 0.985, z) for s in (-1, 1) for z in np.linspace(1.72, 2.62, 6))]:
        at = place(x, z, 0.0)
        kit.lathe([(0.026, -0.01), (0.022, 0.010), (0.0, 0.018)], at, 'steel', 7, axis=(x * 0.3, -1, 0.0), share=0.02)


def bull_horn(kit, s):
    kit.lathe([(0.17, -0.06), (0.185, 0.0), (0.17, 0.07), (0.13, 0.09)], (s * 0.76, 0.42, 2.98), 'brow', 16, axis=(s * 0.5, 0, 1), share=0.3)
    kit.tube(curve([(s * 0.76, 0.42, 3.0), (s * 0.95, 0.40, 3.20), (s * 1.02, 0.34, 3.42), (s * 0.90, 0.26, 3.66)], 13), np.linspace(0.135, 0.008, 13), 'horn' if s < 0 else 'chrome', 16, share=0.8)
    if s > 0:  # lost once, and replaced: three rings of light round a steel one
        for x, z, r, axis in ((0.885, 0.13, 0.128, (0.55, 0, 0.8)), (0.985, 0.29, 0.100, (0.25, -0.2, 1)), (1.015, 0.43, 0.072, (-0.1, -0.3, 1))):
            kit.lathe([(r, -0.018), (r + 0.018, -0.012), (r + 0.018, 0.012), (r, 0.018)], (x, 0.385 - 0.09 * z, 3.0 + z), 'neon', 16, axis=axis, glow=('danger', 2.2), share=0.06)


def soft(rows):
    """The normals of a net of points, rows x columns, each row a closed ring."""
    rows = np.asarray(rows, float)
    along = np.gradient(rows, axis=0)
    around = np.roll(rows, -1, axis=1) - np.roll(rows, 1, axis=1)
    n = np.cross(around, along)
    return n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)


def net(kit, rows, mat, flip=False, **rest):
    """Skins closed rings of points, one after another."""
    rows = np.asarray(rows, float)
    n, m = rows.shape[:2]
    normals = soft(rows) * (-1 if flip else 1)
    kit.add(rows.reshape(-1, 3), [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for i in range(n - 1) for k in range(m)], mat, normals=normals.reshape(-1, 3), **rest)


MAW = (0.92, 0.84, 0.74)  # the open mouth: half its width, its middle, half its height


def maw_edge(a, size=1.0, square=2.7):
    """Where the rim of the mouth is, at an angle from the right, going up."""
    corner = lambda v: math.copysign(abs(v) ** (2 / square), v)
    return vec(MAW[0] * size * corner(math.cos(a)), 0, MAW[1] + MAW[2] * size * corner(math.sin(a)))


def fang(kit, a, long, thick, mat, y=-0.05):
    """A curved tooth on the rim at that angle: in toward the middle, and out at whoever is before it."""
    root = maw_edge(a, 1.02) + vec(0, y, 0)
    way = vec(-root[0] * 0.30, 0, MAW[1] - root[2])
    way = way / np.linalg.norm(way)
    points = curve([root - way * 0.06, root + way * long * 0.5 + vec(0, -0.10, 0), root + way * long + vec(0, -0.07, 0)], 9)
    kit.tube(points, thick * np.array([0.92, 1.0, 0.96, 0.86, 0.72, 0.55, 0.37, 0.19, 0.02]), mat, 14, caps=False, glow=('white', 0.30) if mat == 'tooth' else None, share=0.5)
    kit.lathe([(thick * 1.34, -0.03), (thick * 1.30, 0.03), (thick * 1.02, 0.075), (thick * 0.8, 0.06)], root - way * 0.02, 'gums', 14, axis=way, share=0.2)


def chaser(kit):
    """The bull truck as it is on the title: right behind him, and its mouth open as wide as a garage."""
    place = swell(kit, 1.06, 1.46, 3.03, 0.12, 0.24, 0.30, 'monster', share=1.8)
    kit.box((-1.05, 0.30, -0.45), (1.05, 5.2, 3.0), 'truck body', bevel=0.12, share=0.5)
    bull_face(kit, place)
    bull_rivets(kit, place)
    for s in (-1, 1):
        bull_horn(kit, s)
    bulbs(kit, [(x, 0.16, 3.05) for x in (-0.36, -0.18, 0, 0.18, 0.36)], 'tail', 0.05, 2.4)
    angles = np.arange(56) / 56 * math.tau
    # Red cheeks from the side of the truck to the lips, then the throat, darker the deeper.
    outer = [vec(1.07 * math.copysign(abs(math.cos(a)) ** 0.28, math.cos(a)), 0.16, 0.76 + 0.92 * math.copysign(abs(math.sin(a)) ** 0.28, math.sin(a))) for a in angles]
    rim = [maw_edge(a, 1.07) for a in angles]
    net(kit, [[o + (r - o) * k + vec(0, -0.16 * math.sin(k * 1.9), 0) for o, r in zip(outer, rim)] for k in (0, 0.25, 0.5, 0.75, 1)], 'bull lip', flip=True, share=0.9)
    hole = lambda size, y, drop=0.0: [maw_edge(a, size) + vec(0, y, -drop) for a in angles]
    net(kit, [hole(1.0, -0.06), hole(0.99, 0.10), hole(0.93, 0.32)], 'maw', flip=True, share=0.6)
    net(kit, [hole(0.93, 0.32), hole(0.88, 0.7), hole(0.72, 1.3), hole(0.45, 1.9, 0.10), hole(0.02, 2.2, 0.16)], 'deep maw', flip=True, share=0.5)
    for size, y in ((0.90, 0.46), (0.82, 0.90)):
        kit.tube([maw_edge(a, size) + vec(0, y, 0) for a in np.linspace(0.12 * math.pi, 0.88 * math.pi, 25)], 0.045, 'maw', 8, share=0.15)
    kit.tube([maw_edge(a, 1.05) + vec(0, -0.15, 0) for a in np.linspace(-0.05 * math.pi, 1.05 * math.pi, 41)], 0.075, 'gums', 10, share=0.4)
    kit.tube([maw_edge(a, 1.135) + vec(0, -0.13, 0) for a in np.linspace(0, math.pi, 41)], 0.026, 'neon', 6, glow=('danger', 2.6), share=0.2)
    for a, long, thick, mat in ((0.97, 0.36, 0.110, 'tooth'), (0.85, 0.50, 0.130, 'tooth'), (0.735, 0.74, 0.160, 'tooth'), (0.615, 0.46, 0.125, 'tooth'), (0.50, 0.40, 0.115, 'tooth'), (0.385, 0.46, 0.125, 'tooth'), (0.265, 0.74, 0.160, 'chrome'), (0.15, 0.50, 0.130, 'tooth'), (0.03, 0.36, 0.110, 'tooth')):
        fang(kit, a * math.pi, long, thick, mat, -0.09)
    for s in (-1, 1):
        ram(kit, (s * 1.10, -0.04, 1.58), (s * 1.10, -0.04, -0.16), 0.052)


def chaser_jaw(kit):
    """Its lower jaw: lip, teeth, a tongue hanging out at one side, and the bumper. About the middle of the mouth."""
    low = np.linspace(-0.97 * math.pi, -0.03 * math.pi, 41)
    kit.tube([maw_edge(a, 1.05) + vec(0, -0.17, 0) for a in low], 0.085, 'gums', 10, share=0.4)
    kit.tube([maw_edge(a, 1.15) + vec(0, -0.15, 0) for a in low], 0.026, 'neon', 6, glow=('danger', 2.6), share=0.2)
    for a, long, thick, mat in ((0.95, 0.38, 0.115, 'tooth'), (0.83, 0.48, 0.130, 'tooth'), (0.71, 0.66, 0.155, 'tooth'), (0.59, 0.42, 0.125, 'tooth'), (0.475, 0.36, 0.110, 'tooth'), (0.36, 0.42, 0.125, 'chrome'), (0.24, 0.66, 0.155, 'tooth'), (0.12, 0.48, 0.130, 'tooth'), (0.02, 0.36, 0.110, 'tooth')):
        fang(kit, -a * math.pi, long, thick, mat, -0.11)
    spine = np.array(curve([(0.05, 1.3, 0.42), (0.10, 0.6, 0.27), (0.24, 0.0, 0.25), (0.42, -0.32, 0.18), (0.50, -0.44, -0.06), (0.52, -0.40, -0.26)], 19))
    wide = np.interp(np.linspace(0, 1, 19), [0, 0.4, 0.75, 0.93, 1], [0.36, 0.30, 0.22, 0.15, 0.03])
    ahead = np.gradient(spine, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    rows = []
    for at, way, w in zip(spine, ahead, wide):
        side = vec(1, 0, 0) - way * way[0]
        side = side / np.linalg.norm(side)
        up = np.cross(side, way) * (-1 if np.cross(side, way) @ vec(0, -0.3, 1) < 0 else 1)
        rows.append([at + side * w * math.cos(b) + up * (0.085 * math.sin(b) * min(1, w / 0.15) - 0.045 * math.exp(-(math.cos(b) * 4) ** 2) * (math.sin(b) > 0)) for b in np.arange(22) / 22 * math.tau])
    net(kit, rows, 'bull tongue', share=0.8)
    kept = kit.move.copy()
    kit.move[2, 3] -= 0.86
    kit.box((-0.74, -0.34, 0.36), (0.74, 0.10, 0.60), 'stripes', bevel=0.05, share=1.0)
    kit.box((-1.10, -0.27, 0.40), (1.10, 0.16, 0.57), 'chrome', bevel=0.04, share=0.5)
    kit.box((-0.25, -0.365, 0.40), (0.25, -0.34, 0.56), 'plate', bevel=0.012, share=0.4)
    kit.words('MOO 60', (0.0, -0.365, 0.535), BACK, UP, 0.105, 'slab', 'dark', stand=0.006, thick=0.008)
    for s in (-1, 1):
        lamp = vec(s * 0.90, -0.34, 0.50)
        kit.lathe([(0.0, -0.06), (0.155, -0.05), (0.165, 0.0), (0.14, 0.04), (0.115, 0.03)], lamp, 'chrome', 22, axis=TOWARD, share=0.3)
        kit.lathe([(0.12, 0.02), (0.08, 0.05), (0.0, 0.06)], lamp, 'lamp', 18, axis=TOWARD, glow=('tail', 2.8), share=0.2)
    kit.move = kept


def truck(kit):
    """Go round it. The back of a delivery truck, 7 m of it, and that back is a steel bull: horns, a ring in its nose, and for a mouth the roll-up door, torn open in points."""
    w, h, floor_ = 1.05, 3.0, 0.62
    kit.box((-w, 0.14, floor_), (w, 5.2, h), 'truck body', bevel=0.12, share=1.2)
    for z in (0.95, 1.12):
        kit.box((-w - 0.006, 0.30, z), (w + 0.006, 5.05, z + 0.09), 'truck red', skip='zZyY', share=0.5)
    place = bull_front(kit, True)
    # The hole, then the door's slats hanging torn over it, and what is left of them standing up from below.
    hole = [(x, z) for x in np.linspace(-0.86, 0.86, 17) for z in np.linspace(0.56, 1.50, 7)]
    kit.add([place(x, z, 0.012) for x, z in hole], [(i, i + 7, i + 8, i + 1) for i in range(16 * 7) if i % 7 != 6], 'dark throat', share=0.9)
    for z in (0.98, 1.10):  # a furnace glows behind
        kit.tube([place(x, z, 0.012) for x in np.linspace(-0.70, 0.70, 13)], 0.026, 'neon', 6, glow=('danger', 2.2), share=0.15)
    torn(kit, place, 1.49, (1.16, 1.00, 1.18, 0.96, 1.18, 1.00, 1.16), 0.87)
    kit.tube([place(x, 1.52, 0.03) for x in np.linspace(-0.92, 0.92, 17)], 0.055, 'dark metal', 9, share=0.4)
    kit.tube([place(x, z, 0.075) for x, z in [(-0.95, 0.94), *[(x, 1.55) for x in np.linspace(-0.95, 0.95, 13)], (0.95, 0.94)]], 0.024, 'neon', 6, glow=('danger', 2.8), share=0.2)
    bull_face(kit, place)
    # A ram each side works the jaw.
    for s in (-1, 1):
        ram(kit, (s * 1.065, -0.02, 1.62), (s * 1.045, -0.02, 0.50), 0.046)
    bull_rivets(kit, place)
    # Two pipes behind the horns, black at the mouth.
    for s in (-1, 1):
        kit.tube(curve([(s * 0.42, 0.75, h - 0.05), (s * 0.42, 0.75, h + 0.34), (s * 0.44, 0.86, h + 0.52)], 9), 0.070, 'chrome', 12, caps=False, share=0.3)
        kit.lathe([(0.074, 0.0), (0.086, 0.03), (0.066, 0.05), (0.0, 0.0)], (s * 0.44, 0.86, h + 0.51), 'dark throat', 12, axis=(s * 0.1, 0.55, 1), share=0.05)
    for s in (-1, 1):
        bull_horn(kit, s)
        for y in (0.9, 1.5, 5.7):
            tread = [(0.42 - 0.018 * (k % 2) - 0.03 * abs(k / 4 - 1) ** 3, -0.11 + 0.0275 * k) for k in range(9)]
            kit.lathe([(0.0, -0.13), (0.20, -0.13), (0.22, -0.09), (0.34, -0.14), *tread, (0.34, 0.14), (0.28, 0.13)], (s * 0.90, y, 0.42), 'rubber', 26, axis=(-s, 0, 0), share=0.4)
        # A mud flap: ribs down its length, a strip to catch the headlights, a steel weight at its hem.
        inner, outer = sorted((s * 0.64, s * 1.02))
        kit.box((inner, 0.02, 0.18), (outer, 0.05, 0.60), 'rubber', bevel=0.014, share=0.4)
        for x in np.linspace(inner + 0.05, outer - 0.05, 5):
            kit.tube([(x, 0.018, 0.30), (x, 0.018, 0.42)], 0.011, 'gun metal', 6, share=0.05)
        kit.box((inner + 0.03, 0.006, 0.245), (outer - 0.03, 0.022, 0.275), 'lamp', glow=('danger', 0.9), share=0.1)
        kit.box((inner - 0.004, 0.010, 0.165), (outer + 0.004, 0.056, 0.20), 'steel', bevel=0.008, share=0.15)
        lamp = vec(s * 0.86, -0.20, 0.50)
        kit.lathe([(0.0, -0.06), (0.135, -0.05), (0.145, 0.0), (0.12, 0.04), (0.10, 0.03)], lamp, 'chrome', 20, axis=TOWARD, share=0.3)
        kit.lathe([(0.105, 0.02), (0.07, 0.05), (0.0, 0.06)], lamp, 'lamp', 16, axis=TOWARD, glow=('tail', 2.8), share=0.2)
    kit.box((-0.95, 0.17, 0.45), (0.95, 5.2, 0.62), 'dark metal', skip='Z', share=0.3)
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
    truck_chassis(kit)


def truck_chassis(kit):
    """Detailed steel undercarriage for flipped truck views: frame rails, axles, differentials, driveshaft, exhaust, tanks, lines and dim red sills."""
    rng_state = kit.rng.bit_generator.state
    try:
        # Recessed oily belly pan covering both cargo box and cab undersides (z = 0.44..0.455), hidden during upright driving.
        kit.box((-0.92, 0.28, 0.44), (0.92, 6.84, 0.455), 'chassis grime', skip='Z', share=0.45, seed=0.11)

        # Twin longitudinal steel frame rails (C-channel girders) + 6 cross-members.
        for s in (-1, 1):
            x0, x1 = sorted((s * 0.40, s * 0.52))
            kit.box((x0, 0.34, 0.335), (x1, 6.72, 0.448), 'chassis grime', skip='Z', share=0.22, seed=0.17 + s * 0.03)
            # Lower flange lip along each main girder for crisp structural catch-lights when flipped.
            fx0, fx1 = sorted((s * 0.38, s * 0.54))
            kit.box((fx0, 0.34, 0.325), (fx1, 6.72, 0.342), 'gun metal', skip='Z', share=0.14, seed=0.21 + s * 0.02)
        for i, y in enumerate((0.52, 1.98, 3.12, 4.24, 5.26, 6.50)):
            kit.box((-0.41, y - 0.048, 0.355), (0.41, y + 0.048, 0.445), 'chassis grime', skip='Z', share=0.12, seed=0.25 + i * 0.04)

        # Three axles spanning inside the wheels (y = 0.90, 1.50, 5.70) + twin rear differential housings.
        for i, y in enumerate((0.90, 1.50, 5.70)):
            kit.tube([(-0.84, y, 0.365), (0.84, y, 0.365)], 0.050, 'gun metal', sides=6, caps=False, share=0.14, seed=0.31 + i * 0.05)
        for i, y in enumerate((0.90, 1.50)):
            kit.lathe([(0.0, -0.13), (0.115, -0.10), (0.150, 0.0), (0.115, 0.10), (0.0, 0.13)], (0.0, y, 0.355), 'cast iron', sides=8, axis=(0, 1, 0), share=0.18, seed=0.41 + i * 0.04)

        # Central driveshaft from cab gearbox through center carrier bearing to both rear differentials.
        kit.tube([(0.0, 0.92, 0.365), (0.0, 1.50, 0.365), (0.0, 3.40, 0.375), (0.0, 5.18, 0.365)], 0.040, 'steel', sides=6, caps=False, share=0.14, seed=0.47)
        kit.box((-0.11, 3.33, 0.325), (0.11, 3.47, 0.442), 'cast iron', skip='Z', share=0.08, seed=0.49)

        # Transmission & engine oil sump tucked beneath the cab.
        kit.box((-0.24, 5.10, 0.310), (0.24, 6.26, 0.444), 'cast iron', skip='Z', share=0.22, seed=0.52)
        for i, y in enumerate((5.32, 5.68, 6.04)):
            kit.box((-0.26, y - 0.022, 0.300), (0.26, y + 0.022, 0.322), 'gun metal', skip='Z', share=0.06, seed=0.55 + i * 0.02)

        # Exhaust pipe + cylindrical silencer/muffler on the right bay.
        kit.lathe([(0.0, -0.62), (0.108, -0.58), (0.112, 0.58), (0.0, 0.62)], (0.68, 3.18, 0.345), 'chassis exhaust', sides=8, axis=(0, 1, 0), share=0.22, seed=0.59)
        kit.tube([(0.24, 5.55, 0.35), (0.58, 4.95, 0.35), (0.68, 3.78, 0.345)], 0.036, 'chassis exhaust', sides=6, caps=False, share=0.14, seed=0.61)
        kit.tube([(0.68, 2.58, 0.345), (0.64, 1.90, 0.365), (0.60, 0.56, 0.365)], 0.034, 'chassis exhaust', sides=6, caps=False, share=0.14, seed=0.63)

        # Left diesel fuel tank + steel mounting straps; right high-voltage battery pack + brake air canisters.
        kit.box((-0.87, 2.34, 0.305), (-0.54, 3.92, 0.442), 'gun plate', skip='Z', share=0.26, seed=0.67)
        for i, y in enumerate((2.64, 3.62)):
            kit.box((-0.885, y - 0.026, 0.296), (-0.525, y + 0.026, 0.444), 'steel', skip='Z', share=0.07, seed=0.69 + i * 0.02)
        kit.box((0.54, 4.18, 0.315), (0.86, 5.06, 0.442), 'gun plate', skip='Z', share=0.20, seed=0.73)
        for i, y in enumerate((4.38, 4.86)):
            kit.box((0.53, y - 0.022, 0.306), (0.87, y + 0.022, 0.444), 'steel', skip='Z', share=0.06, seed=0.75 + i * 0.02)
        for i, x in enumerate((-0.76, -0.60)):
            kit.lathe([(0.0, -0.34), (0.062, -0.31), (0.062, 0.31), (0.0, 0.34)], (x, 4.62, 0.355), 'chassis grime', sides=6, axis=(0, 1, 0), share=0.10, seed=0.78 + i * 0.02)

        # Routed brake & hydraulic lines tucked along the inner frame rails.
        kit.tube([(-0.34, 5.15, 0.405), (-0.34, 3.15, 0.405), (-0.34, 1.55, 0.405), (-0.64, 1.50, 0.39)], 0.017, 'steel', sides=5, caps=False, share=0.08, seed=0.81)
        kit.tube([(0.34, 5.15, 0.405), (0.34, 2.15, 0.405), (0.34, 0.96, 0.405), (0.62, 0.90, 0.39)], 0.017, 'chassis exhaust', sides=5, caps=False, share=0.08, seed=0.83)
        kit.tube([(-0.22, 5.20, 0.415), (-0.22, 2.65, 0.415), (-0.54, 2.65, 0.38)], 0.016, 'gun metal', sides=5, caps=False, share=0.06, seed=0.85)

        # Two very dim red contour strip lights along the outer underbody sills (red = danger, recessed out of upright view).
        for s in (-1, 1):
            kit.tube([(s * 0.89, 0.56, 0.428), (s * 0.89, 5.04, 0.428)], 0.015, 'neon', sides=4, caps=False, glow=('danger', 0.45), share=0.06, seed=0.91 + s * 0.02)
    finally:
        kit.rng.bit_generator.state = rng_state


def chassis_grime(p, n, seed):
    """Dark road-beaten undercarriage steel with oil streaks, scraped edges and dried mud splatter."""
    base = metal('#272936', -0.06)(p, n, seed)
    streak = smoothstep(0.56, 0.82, noise(p * np.array([2.4, 0.55, 2.0]), 6.5, 4))
    mud = smoothstep(0.62, 0.84, noise(p, 11.5, 7)) * (0.45 + 0.55 * smoothstep(0.35, 0.88, np.abs(p[:, 0])))
    scuff = smoothstep(0.76, 0.88, noise(p * np.array([1.5, 3.2, 2.0]), 18.0, 9))
    out = blend(base, rgb('#15131c'), 0.46 * streak)
    out = blend(out, rgb('#5c4a38'), 0.52 * mud)
    return blend(out, rgb('#666c7e'), 0.32 * scuff)


def chassis_exhaust(p, n, seed):
    """Heat-blued weathered exhaust steel with soot darkening and road-grit speckles."""
    base = metal('#58545c', -0.08)(p, n, seed)
    heat = smoothstep(0.42, 0.78, noise(p * np.array([1.0, 0.8, 1.0]), 4.5, 5))
    soot = smoothstep(0.64, 0.86, noise(p, 14.0, 8))
    out = blend(base, rgb('#7a5948'), 0.38 * heat)
    return blend(out, rgb('#201c22'), 0.45 * soot)


def cart_underwood(p, n, seed):
    """Weathered dark timber underside planks with cross-grain seams, oil patina and street-mud splash."""
    base = wood('#6d4428')(p, n, seed)
    plank = np.abs((p[:, 0] / 0.24) % 1 - 0.5) * 2
    seam_ = smoothstep(0.90, 0.98, plank)
    mud = smoothstep(0.58, 0.82, noise(p, 10.0, 6)) * (0.4 + 0.6 * smoothstep(0.3, 0.85, np.abs(p[:, 0])))
    oil = smoothstep(0.62, 0.84, noise(p * np.array([1.2, 1.2, 1.0]), 5.5, 3))
    out = blend(base, rgb('#493b2d'), 0.48 * mud)
    out = blend(out, rgb('#261a14'), 0.38 * oil)
    return out * (1.0 - 0.50 * seam_)[:, None]


def cart_chassis(kit):
    """Wooden beams, forged iron corner brackets, wheel axle, gas canister and lines beneath the hand cart."""
    rng_state = kit.rng.bit_generator.state
    try:
        # Recessed mud-stained timber belly sheet beneath the main box (z = 0.248..0.262).
        kit.box((-0.88, 0.18, 0.248), (0.88, 2.12, 0.262), 'cart underwood', skip='Z', share=0.40, seed=0.13)

        # Twin longitudinal timber beams + 4 transverse wooden cross-beams.
        for s in (-1, 1):
            x0, x1 = sorted((s * 0.51, s * 0.63))
            kit.box((x0, 0.22, 0.186), (x1, 2.08, 0.254), 'cart underwood', skip='Z', share=0.20, seed=0.19 + s * 0.03)
        for i, y in enumerate((0.32, 0.86, 1.44, 1.98)):
            kit.box((-0.84, y - 0.045, 0.196), (0.84, y + 0.045, 0.252), 'cart underwood', skip='Z', share=0.14, seed=0.27 + i * 0.04)

        # Diagonal wooden bracing struts under the center bay.
        kit.tube([(-0.54, 0.36, 0.224), (0.54, 1.40, 0.224)], 0.030, 'cart underwood', sides=4, caps=False, share=0.10, seed=0.36)
        kit.tube([(0.54, 0.36, 0.224), (-0.54, 1.40, 0.224)], 0.030, 'cart underwood', sides=4, caps=False, share=0.10, seed=0.38)

        # Main forged-iron wheel axle + axle saddle clamps.
        kit.tube([(-0.96, 1.15, 0.215), (0.96, 1.15, 0.215)], 0.036, 'cast iron', sides=6, caps=False, share=0.14, seed=0.42)
        for s in (-1, 1):
            kit.box((s * 0.57 - 0.075, 1.07, 0.182), (s * 0.57 + 0.075, 1.23, 0.250), 'cast iron', skip='Z', share=0.10, seed=0.46 + s * 0.02)

        # Forged iron corner & beam gusset brackets with bolt bosses.
        for i, (sx, y) in enumerate(((-1, 0.32), (1, 0.32), (-1, 0.86), (1, 0.86), (-1, 1.44), (1, 1.44), (-1, 1.98), (1, 1.98))):
            cx = sx * 0.57
            kit.box((cx - 0.085, y - 0.062, 0.180), (cx + 0.085, y + 0.062, 0.200), 'cast iron', skip='Z', share=0.06, seed=0.51 + i * 0.02)
            kit.box((cx - 0.022, y - 0.022, 0.172), (cx + 0.022, y + 0.022, 0.184), 'steel', skip='Z', share=0.03, seed=0.61 + i * 0.02)

        # Under-furnace cast-iron drip/ash pan + horizontal gas/reactor canister with steel straps + fuel/power lines.
        kit.box((-0.44, 0.38, 0.188), (0.44, 0.80, 0.246), 'chassis grime', skip='Z', share=0.18, seed=0.72)
        kit.lathe([(0.0, -0.28), (0.072, -0.25), (0.074, 0.25), (0.0, 0.28)], (0.06, 1.69, 0.200), 'gun plate', sides=8, axis=(1, 0, 0), share=0.18, seed=0.76)
        for i, x in enumerate((-0.08, 0.20)):
            kit.box((x - 0.020, 1.60, 0.180), (x + 0.020, 1.78, 0.248), 'steel', skip='Z', share=0.05, seed=0.79 + i * 0.02)
        kit.tube([(-0.22, 1.69, 0.215), (-0.36, 1.44, 0.225), (-0.32, 0.78, 0.220)], 0.015, 'chassis exhaust', sides=5, caps=False, share=0.07, seed=0.84)
        kit.tube([(0.34, 1.69, 0.215), (0.40, 1.25, 0.225), (0.28, 0.78, 0.220)], 0.014, 'steel', sides=5, caps=False, share=0.07, seed=0.87)
    finally:
        kit.rng.bit_generator.state = rng_state


def octo_skin(p, n, seed):
    """Wet mottled octopus skin with chromatophore blotches, dark speckles and a paler underside."""
    base = blend(plain('#ff5f8e', 0.12, 0.06)(p, n, seed), rgb('#ff9db8'), smoothstep(0.2, -0.7, n[:, 2]))
    blotch = smoothstep(0.56, 0.74, noise(p, 5.5, 3)) * smoothstep(-0.3, 0.4, n[:, 2])
    speck = smoothstep(0.68, 0.78, noise(p, 19.0, 5))
    pores = 0.90 + 0.18 * noise(p, 42.0, 2)
    out = blend(base, rgb('#c92a62'), 0.62 * blotch)
    out = blend(out, rgb('#5a0f32'), 0.42 * speck)
    return out * pores[:, None]


def cart_timber(p, n, seed):
    """Oil-seasoned wooden stall planks with seam grooves, tool scratches and road-splash darkening."""
    base = wood('#9c5f34')(p, n, seed)
    plank = np.abs((p[:, 0] / 0.28) % 1 - 0.5) * 2
    seam = smoothstep(0.92, 0.99, plank)
    scratch = smoothstep(0.76, 0.86, noise(p * np.array([1.0, 1.0, 7.0]), 9.0, 4))
    splash = 1.0 - 0.40 * smoothstep(0.62, 0.22, p[:, 2])
    return base * ((1.0 - 0.52 * seam) * (1.0 + 0.16 * scratch) * splash)[:, None]


def cast_iron(p, n, seed):
    """Seasoned hammered cast iron with subtle oil patina and fine pitted grain."""
    pit = 0.82 + 0.30 * noise(p, 38.0, 3)
    sheen = 0.90 + 0.16 * smoothstep(0.45, 0.75, noise(p, 7.0, 2))
    return metal('#282633', -0.12)(p, n, seed) * (pit * sheen)[:, None]


def griddle_coals(p, n, seed):
    """Charred stove embers veined with glowing red-orange heat."""
    crack = smoothstep(0.44, 0.72, noise(p, 18.0, 6))
    return blend(plain('#1c1218', 0.14, 0.08)(p, n, seed), rgb('#ff4214'), crack)


def wasp_chitin(p, n, seed):
    """Glossy yellow-gold wasp armor with fine cuticle pores and dark velvety thorax fuzz."""
    pores = 0.90 + 0.18 * noise(p, 48.0, 3)
    fuzz = smoothstep(0.58, 0.78, noise(p, 26.0, 7)) * 0.24
    irid = blend(plain('#f4de16', 0.07, 0.04)(p, n, seed), rgb('#c4e01c'), 0.35 * smoothstep(0.3, 0.85, np.abs(n[:, 0])))
    return blend(irid, rgb('#4a340a'), fuzz) * pores[:, None]


def wasp_band(p, n, seed):
    """Obsidian-black wasp chitin with subtle violet sheen and micro-ribbed cuticle."""
    rib = 0.86 + 0.22 * np.sin(p[:, 1] * 68.0 + p[:, 2] * 32.0) ** 2
    base = blend(plain('#151224', 0.06, 0.04)(p, n, seed), rgb('#36285a'), 0.42 * smoothstep(0.2, 0.8, np.abs(n[:, 0])))
    return base * rib[:, None]


def wasp_wing(p, n, seed):
    """Translucent smoky-pearl wing membrane crisscrossed by crisp cellular veins."""
    u = np.hypot(p[:, 0], p[:, 1])
    v = p[:, 2] - 0.5 * u
    vein_a = smoothstep(0.14, 0.03, np.abs((u * 8.5 + 0.35 * np.sin(v * 14.0)) % 1 - 0.5))
    vein_b = smoothstep(0.12, 0.03, np.abs((v * 11.0 + 0.4 * u) % 1 - 0.5))
    vein = np.maximum(vein_a, vein_b * 0.75)
    membrane = blend(plain('#dce6f2', 0.08, 0.04)(p, n, seed), rgb('#a8c4df'), smoothstep(0.0, 0.8, u))
    return blend(membrane, rgb('#2a283c'), 0.68 * vein)


def steamer_bamboo(p, n, seed):
    """Weathered woven bamboo slats with fibrous grain and dark steam-soot staining near the rims."""
    round_, up = np.arctan2(p[:, 1], p[:, 0]) / math.tau * 34, p[:, 2] / 0.048
    over = (np.floor(round_) + np.floor(up)) % 2
    bulge = np.where(over > 0, np.abs(round_ % 1 - 0.5), np.abs(up % 1 - 0.5)) * 2
    fibre = 0.88 + 0.22 * noise(p * np.array([1.0, 1.0, 6.0]), 28.0, 2)
    stain = 1.0 - 0.32 * (smoothstep(0.14, 0.0, p[:, 2]) + smoothstep(0.30, 0.45, p[:, 2])) * smoothstep(0.35, 0.75, noise(p, 5.5, 4))
    return blend(rgb('#cfa16a'), rgb('#784f2c'), over * 0.76) * ((1.06 - 0.52 * bulge ** 2) * fibre * stain)[:, None]


def steamer_hoop(p, n, seed):
    """Split cane rim bands darkened by steam and bound tightly around the basket."""
    line = np.abs((p[:, 2] / 0.024) % 1 - 0.5) * 2
    grain = 0.88 + 0.24 * noise(p * np.array([6.0, 6.0, 1.0]), 16.0, 3)
    return plain('#deb882', 0.14, 0.06)(p, n, seed) * ((0.62 + 0.38 * smoothstep(0.95, 0.52, line)) * grain)[:, None]


def flour_dough(p, n, seed):
    """Fluffy steamed bun skin dusted with matte flour patches and delicate steamed pores."""
    pores = 0.92 + 0.14 * noise(p, 44.0, 2)
    flour = smoothstep(0.55, 0.78, noise(p, 8.5, 5)) * 0.32
    base = plain('#f9ead4', 0.07, 0.04)(p, n, seed) * pores[:, None]
    return blend(base, rgb('#ffffff'), flour)


def chili_oil(p, n, seed):
    """Glossy crimson chili oil flecked with crushed red pepper flakes and sesame seeds."""
    base = plain('#cf1810', 0.09, 0.04)(p, n, seed)
    flake = smoothstep(0.72, 0.82, noise(p, 34.0, 7))
    seed_dot = smoothstep(0.80, 0.88, noise(p, 48.0, 11))
    out = blend(base, rgb('#660804'), 0.65 * flake)
    return blend(out, rgb('#ffd9a0'), 0.70 * seed_dot)


MATERIALS.update({
    'octo skin': (octo_skin, 0.14, 0.04), 'cart timber': (cart_timber, 0.44, 0),
    'cast iron': (cast_iron, 0.28, 0.82), 'griddle coals': (griddle_coals, 0.65, 0.05),
    'chassis grime': (chassis_grime, 0.54, 0.45), 'chassis exhaust': (chassis_exhaust, 0.36, 0.72),
    'cart underwood': (cart_underwood, 0.58, 0),
    'wasp chitin': (wasp_chitin, 0.16, 0.22), 'wasp band': (wasp_band, 0.14, 0.28),
    'wasp wing': (wasp_wing, 0.10, 0.12),
    'steamer bamboo': (steamer_bamboo, 0.46, 0), 'steamer hoop': (steamer_hoop, 0.48, 0),
    'flour dough': (flour_dough, 0.52, 0), 'chili oil': (chili_oil, 0.10, 0.04),
})


def cart(kit):
    """An augmented octopus cook over a reactor-modded griddle: one optic eye, a cyber-arm socket, carbon patch plates and exhaust stacks."""
    kit.box((-0.94, 0.12, 0.26), (0.94, 2.20, 1.08), 'cart timber', bevel=0.05)
    kit.box((-1.018, -0.084, 1.05), (1.018, 2.27, 1.17), 'chrome', bevel=0.034)
    # Recessed cast-iron griddle and reactor-shrouded furnace with red seam vents.
    kit.box((-0.78, 0.02, 1.14), (0.78, 0.76, 1.19), 'cast iron', bevel=0.015, share=0.6)
    kit.box((-0.89, 0.03, 0.3), (0.89, 0.15, 0.99), 'gun plate', bevel=0.035)
    kit.box((-0.58, -0.005, 0.44), (0.58, 0.055, 0.62), 'griddle coals', glow=('danger', 1.25), share=0.4)
    for z in (0.48, 0.53, 0.58):
        kit.box((-0.60, -0.018, z), (0.60, 0.01, z + 0.018), 'gun plate', share=0.14)
    seam(kit, [(-0.62, -0.016, 0.64), (0.62, -0.016, 0.64)], 2.0, 0.012)
    # Torn timber slats on the right expose a circuit bay; carbon patch plate bolted on the left.
    for i, x in enumerate(np.linspace(-0.72, 0.72, 5)):
        mat = 'carbon' if i == 0 else 'circuit' if i == 3 else 'cart timber'
        kit.box((x - 0.145, 0.002, 0.66), (x + 0.145, 0.065, 0.95), mat, bevel=0.022)
    # Twin chrome reactor exhaust stacks rising behind the left rear pole.
    for dy in (1.76, 1.98):
        kit.tube(curve([(-0.94, dy, 0.88), (-1.04, dy, 1.12), (-1.04, dy, 2.18)], 9), 0.052, 'gun plate', 8, share=0.22)
        kit.lathe([(0.055, 0.0), (0.065, 0.05), (0.052, 0.10)], (-1.04, dy, 2.18), 'chrome', 8, share=0.08)
    for s in (-1, 1):
        for z in (0.34, 0.96):
            kit.box((s * 0.92 - 0.04, 0.08, z - 0.04), (s * 0.92 + 0.04, 0.20, z + 0.04), 'gun plate', bevel=0.01, share=0.10)
            kit.ball((s * 0.92, 0.075, z), 0.022, 'chrome', 6, share=0.04)
    kit.tube([(-0.92, -0.096, 1.09), (0.92, -0.096, 1.09)], 0.022, 'neon', 7, glow=('danger', 2.4))
    blob(kit, (0, 0.68, 1.67), 0.733, 0.638, 0.704, 'octo skin', 26, share=2.0)
    # Carbon skull patch and circuit seam bolted onto the left temple above the cyber-arm shoulder.
    blob(kit, (-0.34, 0.44, 1.98), 0.30, 0.26, 0.22, 'carbon', 14, share=0.45)
    kit.box((-0.66, 0.30, 1.48), (-0.44, 0.56, 1.72), 'circuit', bevel=0.02, share=0.3)
    seam(kit, [(-0.56, 0.24, 1.88), (-0.34, 0.18, 2.04), (-0.08, 0.22, 2.10)], 1.8, 0.014)
    # Puckered siphon, dark inside.
    kit.lathe([(0.146, 0), (0.125, 0.125), (0.162, 0.209), (0.146, 0.24), (0.094, 0.24), (0.083, 0.155)], (0, -0.012, 1.416), 'tongue', 16, axis=TOWARD)
    kit.lathe([(0.095, 0), (0, 0)], (0, -0.20, 1.416), 'dark throat', 14, axis=TOWARD)
    # Left eye stays organic octopus; right eye is replaced by a large bolted diving-scope optic.
    blob(kit, (-0.315, 0.091, 1.78), 0.233, 0.132, 0.224, 'dough', 16, share=1.1)
    blob(kit, (-0.315, -0.028, 1.78), 0.193, 0.046, 0.071, 'eye dark', 12)
    kit.ball((-0.380, -0.073, 1.80), 0.033, 'lamp', 7, glow=('white', 1.2))
    kit.tube(curve([(-0.14, 0.04, 1.97), (-0.31, 0.01, 2.02), (-0.49, 0.07, 1.93)], 7), 0.046, 'octo skin', 7, share=0.22)
    optic(kit, (0.315, 0.045, 1.79), 0.235, (0.12, -1.0, 0.04), bolts=8)
    # Corrugated power hoses linking the reactor stove to the cyber-arm shoulder and optic head.
    hose(kit, [(-0.74, 0.12, 0.86), (-0.86, 0.04, 1.18), (-0.56, 0.18, 1.42)], 0.036)
    hose(kit, [(0.56, 0.14, 1.78), (0.76, 0.26, 1.54), (0.68, 0.22, 1.16)], 0.030)
    for s in (-1, 1):
        for y in (0.16, 2.10):
            kit.tube([(s * 0.90, y, 1.12), (s * 0.90, y, 2.48)], 0.041, 'chrome', 8)
        coil = [(s * (0.90 + 0.111 * math.cos(a)), 0.16 + 0.111 * math.sin(a), 1.31 + i * 0.039)
                for i, a in enumerate(np.linspace(-math.pi, math.pi * 1.69, 18))]
        kit.tube([(s * 0.47, 0.35, 1.25), *coil], np.linspace(0.112, 0.033, 19), 'octo skin', 8)
        arm = curve([(s * 0.47, 0.44, 1.41), (s * 0.56, 0.055, 1.31), (s * 0.54, -0.112, 1.16),
                     (s * 0.37, -0.11, 0.81), (s * 0.44, -0.102, 0.57), (s * 0.67, -0.09, 0.56), (s * 0.73, -0.09, 0.72)], 21)
        radii = np.linspace(0.177, 0.043, len(arm))
        if s < 0:
            # Mechanical shoulder collar and hydraulic servo housing for the left cybernetic arm.
            kit.tube(arm[:8], radii[:8], 'gun plate', 10, share=0.6)
            kit.lathe([(0.165, -0.05), (0.185, 0.0), (0.165, 0.06)], (-0.54, -0.10, 1.18), 'chrome', 14, axis=(0, -1, -0.2), share=0.25)
            ram(kit, (-0.42, 0.16, 1.54), (-0.56, -0.06, 1.24), 0.032)
        else:
            kit.tube(arm[:8], radii[:8], 'octo skin', 10, share=0.6)  # the rest of it moves: see tentacle()
        for x, y in [(0.06, 0.0), (0.23, 0.055)]:
            kit.ball((s * x, y, 1.24), 0.099, 'belly', 8)
        # Tall wheels with spokes, as hand carts have.
        hub, turns = vec(s * 1.02, 1.15, 0.48), np.linspace(0, math.tau, 25)
        kit.tube([hub + vec(0, math.cos(a) * 0.42, math.sin(a) * 0.42) for a in turns], 0.052, 'rubber', 8, share=0.4)
        kit.tube([hub + vec(s * 0.03, math.cos(a) * 0.35, math.sin(a) * 0.35) for a in turns], 0.018, 'neon', 5, glow=('danger', 2.0), share=0.15)
        for i in range(4):
            a = i / 4 * math.pi + 0.3
            kit.tube([hub + vec(0, math.cos(a) * q, math.sin(a) * q) for q in (-0.38, 0.38)], 0.022, 'chrome', 6, share=0.15)
        kit.lathe([(0.0, 0.07), (0.06, 0.06), (0.09, 0.0), (0.09, -0.06)], hub, 'chrome', 12, axis=(s, 0, 0), share=0.2)
    # Sauce bottle and oil tin resting at the side of the griddle.
    kit.lathe([(0.0, 0.0), (0.065, 0.0), (0.070, 0.16), (0.028, 0.24), (0.022, 0.30), (0.0, 0.31)], (-0.72, 0.08, 1.18), 'chili oil', 10, share=0.18)
    kit.box((0.62, 0.04, 1.18), (0.78, 0.20, 1.38), 'chrome', bevel=0.015, share=0.15)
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
    kit.box((-0.80, -0.06, 0.18), (0.80, 0.16, 0.33), 'cast iron', bevel=0.04, share=0.8)
    cart_chassis(kit)


def tentacle(kit):
    """One organic link of the octopus arm, 0.185 m down from its joint, with twin pale suckers on the underside."""
    kit.ball((0, 0, 0), 0.130, 'octo skin', 12, share=0.6)
    kit.tube([(0, 0, 0), (0, 0, -0.0925), (0, 0, -0.185)], [0.130, 0.121, 0.112], 'octo skin', 12, share=1.0)
    r = 0.121
    for s in (-1, 1):
        kit.lathe([(r * 0.36, 0), (r * 0.44, 0.024), (r * 0.28, 0.028), (r * 0.16, 0.010)], (s * r * 0.36, -r * 0.86, -0.0925 + s * 0.022), 'dough', 10, axis=(s * 0.25, -1, 0), share=0.45)


def cyber_link(kit):
    """One segmented gun-steel link of the octopus's prosthetic left arm, with a chrome knuckle and glowing red seam."""
    kit.lathe([(0.0, -0.125), (0.115, -0.125), (0.128, -0.095), (0.128, 0.095), (0.115, 0.125), (0.0, 0.125)], (0, 0, 0), 'chrome', 12, axis=(0, 1, 0), share=0.35)
    kit.lathe([(0.128, -0.015), (0.136, -0.045), (0.126, -0.145), (0.112, -0.185)], (0, 0, 0), 'gun plate', 10, share=0.7)
    kit.box((-0.075, -0.142, -0.155), (0.075, -0.095, -0.040), 'carbon', bevel=0.012, share=0.25)
    seam(kit, [(-0.08, -0.146, -0.095), (0.08, -0.146, -0.095)], 2.1, 0.012)


def cyber_grip(kit):
    """Twin articulated steel pincers mounted at the tip of the octopus's prosthetic arm."""
    kit.lathe([(0.0, 0.0), (0.135, 0.0), (0.155, -0.06), (0.130, -0.12), (0.0, -0.12)], (0, 0, 0), 'gun plate', 12, share=0.45)
    for s in (-1, 1):
        jaw_pts = curve([(s * 0.085, -0.02, -0.10), (s * 0.195, -0.03, -0.24), (s * 0.140, -0.02, -0.38), (s * 0.045, -0.02, -0.45)], 7)
        kit.tube(jaw_pts, np.linspace(0.050, 0.016, 7), 'chrome', 7, share=0.35)
        seam(kit, [jaw_pts[1] + vec(0, -0.036, 0), jaw_pts[3] + vec(0, -0.026, 0)], 2.4, 0.012)


def wok(kit):
    """A seasoned cast-iron wok reinforced with a steel collar and carbon grip, filled with sizzling street snacks."""
    kit.tube([(0.0, 0.0, 0.0), (-0.28, 0.0, 0.05)], [0.028, 0.036], 'carbon', 8, share=0.3)
    kit.tube([(-0.24, 0.0, 0.042), (-0.34, 0.0, 0.058)], 0.028, 'gun plate', 7, share=0.14)
    c = vec(-0.56, 0.0, 0.04)
    kit.lathe([(0.0, -0.11), (0.14, -0.10), (0.24, -0.04), (0.28, 0.04), (0.26, 0.05), (0.22, -0.02), (0.12, -0.08), (0.0, -0.09)], c, 'cast iron', 18, share=0.9)
    kit.tube([c + vec(math.cos(a) * 0.28, math.sin(a) * 0.28, 0.04) for a in np.linspace(0, math.tau, 19)], 0.012, 'chrome', 5, share=0.15)
    for k, (dx, dy, dz) in enumerate(((0.0, 0.0, -0.03), (-0.09, 0.06, -0.01), (0.08, 0.07, -0.02), (-0.06, -0.08, -0.01), (0.08, -0.06, -0.02))):
        kit.ball(c + vec(dx, dy, dz), 0.052, 'belly' if k % 2 == 0 else 'chili oil', 8, share=0.2)


def wing(kit, s):
    """A smoky veined wasp wing bolted into a steel servo hinge cuff with a glowing leading-edge seam."""
    root, tip = vec(0, 0, 0), vec(s * 0.706, 0.654, 0.494)
    edge = curve([root, (s * 0.40, 0.104, 0.435), (s * 0.61, 0.374, 0.576), tip], 12)
    back = curve([root, (s * 0.38, 0.514, 0.05), (s * 0.637, 0.738, 0.25), tip], 12)
    kit.add([*edge, *back], [f for i in range(11) for f in ((i, i + 1, i + 13, i + 12), (i + 12, i + 13, i + 1, i))], 'wasp wing', glow=('white', 0.14))
    # Machined servo-root collar and red indicator seam along the leading carbon spar.
    kit.tube([root, edge[2]], [0.046, 0.030], 'gun plate', 8, share=0.2)
    kit.tube(edge, [0.024, *np.linspace(0.022, 0.010, 11)], 'carbon', 6)
    seam(kit, [edge[2] + vec(0, -0.018, 0.015), edge[6] + vec(0, -0.014, 0.012)], 1.8, 0.010)
    mid = (edge[5] + back[5]) * 0.52
    kit.tube([root, mid, tip], [0.018, 0.013, 0.008], 'wasp band', 5)
    kit.tube([mid, edge[8]], 0.009, 'wasp band', 4)
    kit.tube([mid, back[8]], 0.009, 'wasp band', 4)
    kit.tube(back, 0.012, 'chrome', 5)


def wasp_tail(kit):
    """The striped wasp abdomen modded with dorsal fuel hoses and a chrome syringe-injector stinger."""
    segs = [(0.06, 0.236), (0.205, 0.274), (0.348, 0.262), (0.490, 0.212), (0.609, 0.146)]
    for i, (y, r) in enumerate(segs):
        z = 0.04 + y * 0.226
        mat = 'gun plate' if i == 2 else 'wasp band' if i % 2 == 0 else 'wasp chitin'
        blob(kit, (0, y, z), r, 0.146, r * 0.96, mat, 14, share=0.85)
        if i < 4:
            kit.tube([(math.cos(a) * r * 0.96, y + 0.07, z + math.sin(a) * r * 0.92) for a in np.linspace(-0.2, math.pi + 0.2, 11)], 0.014, 'wasp band', 5, share=0.1)
    # Corrugated pressure hose feeding the syringe tail along the dorsal ridge.
    hose(kit, [(0.0, 0.04, 0.28), (0.0, 0.34, 0.39), (0.0, 0.62, 0.33)], 0.028)
    # Syringe-injector stinger: steel collar, glowing red pressure vial, tapered chrome needle.
    kit.lathe([(0.125, -0.02), (0.130, 0.04), (0.105, 0.07)], (0, 0.63, 0.238), 'gun plate', 12, axis=(0, 1, 0.28), share=0.25)
    kit.lathe([(0.088, 0.05), (0.088, 0.18), (0.072, 0.20)], (0, 0.63, 0.238), 'black glass', 12, axis=(0, 1, 0.28), glow=('danger', 1.8), share=0.25)
    kit.lathe([(0.095, 0.18), (0.095, 0.215), (0.036, 0.23), (0.020, 0.42), (0.0, 0.48)], (0, 0.63, 0.238), 'chrome', 10, axis=(0, 1, 0.28), share=0.35)
    kit.ball((0, 1.07, 0.362), 0.036, 'lamp', 8, glow=('danger', 3.0), share=0.12)


def scooter(kit):
    """Jump it or go round. A cyber-modded hover wasp: armored gun-plate chest, one hooded optic eye, wing servos and curling syringe tail."""
    hull = [(0, -0.40, 0.40), (0, 0.05, 0.34), (0, 0.45, 0.46), (0, 0.85, 0.62), (0, 1.08, 0.68)]
    kit.tube(curve(hull, 13), np.interp(np.linspace(0, 1, 13), [0, 0.3, 0.6, 0.85, 1], [0.16, 0.17, 0.28, 0.22, 0.07]), 'gun plate', 12, share=0.8)
    for y, r in ((-0.50, 0.35), (0.62, 0.33)):  # what it hovers on
        kit.lathe([(r * 0.62, -0.10), (r, -0.08), (r * 1.06, 0.0), (r * 0.94, 0.08), (r * 0.5, 0.13), (0.0, 0.14)], (0, y, 0.20), 'cast iron', 20, share=0.5)
        kit.tube([(math.cos(a) * r * 1.05, y + math.sin(a) * r * 1.05, 0.20) for a in np.linspace(0, math.tau, 25)], 0.022, 'neon', 6, glow=('danger', 2.6), share=0.12)
        kit.lathe([(0.0, -0.02), (r * 0.6, -0.02), (r * 0.9, 0.0)], (0, y, 0.11), 'lamp', 14, glow=('danger', 2.6), share=0.2)
    # Angular gun-plate chest armor with twin red light seams and an exposed circuit patch on the left flank.
    kit.box((-0.267, -0.58, 0.29), (0.267, 0.89, 0.42), 'gun plate', bevel=0.055)
    blob(kit, (0, -0.46, 0.65), 0.295, 0.215, 0.38, 'gun plate', 16)
    kit.box((-0.23, -0.68, 0.50), (0.23, -0.54, 0.78), 'carbon', bevel=0.025, share=0.45)
    kit.box((-0.29, -0.32, 0.56), (-0.18, -0.06, 0.76), 'circuit', bevel=0.015, share=0.25)
    seam(kit, [(-0.22, -0.69, 0.76), (0.0, -0.71, 0.66), (0.22, -0.69, 0.76)], 2.2, 0.013)
    seam(kit, [(-0.18, -0.69, 0.52), (0.18, -0.69, 0.52)], 1.9, 0.011)
    blob(kit, (0, 0.14, 0.66), 0.25, 0.30, 0.15, 'carbon', 14)
    blob(kit, (0, -0.42, 1.018), 0.407, 0.295, 0.309, 'wasp chitin', 20)
    # Hydraulic waist actuator and hoses feeding the wing servos.
    kit.lathe([(0.13, -0.06), (0.095, 0.0), (0.13, 0.06)], (0, 0.28, 0.72), 'gun plate', 12, axis=(0, 1, 0.2), share=0.25)
    ram(kit, (0.0, 0.05, 0.42), (0.0, 0.27, 0.66), 0.032)
    for s in (-1, 1):
        kit.tube([(s * 0.164, -0.45, 1.18), (s * 0.305, -0.448, 1.412), (s * 0.54, -0.445, 1.44)], 0.028, 'gun plate', 8)
        kit.tube([(s * 0.41, -0.444, 1.427), (s * 0.65, -0.442, 1.449)], 0.045, 'carbon', 9)
        kit.ball((s * 0.65, -0.442, 1.449), 0.049, 'neon', 8, glow=('danger', 2.3))
        if s < 0:
            # Left compound eye replaced with a sleek carbon-hooded optical array.
            kit.box((-0.44, -0.82, 1.14), (-0.06, -0.58, 1.24), 'carbon', bevel=0.02, share=0.22)
            optic(kit, (-0.238, -0.664, 1.018), 0.185, (-0.22, -1.0, 0.04), bolts=6)
        else:
            blob(kit, (0.238, -0.664, 1.018), 0.214, 0.17, 0.254, 'compound', 18, share=1.45)
            blob(kit, (0.183, -0.803, 1.117), 0.061, 0.02, 0.056, 'lamp', 10, glow=('white', 0.8))
        kit.tube(curve([(s * 0.195, -0.623, 0.797), (s * 0.151, -0.773, 0.70), (s * 0.059, -0.82, 0.716)], 7), np.linspace(0.065, 0.009, 7), 'gun plate', 7)
        # Servo drum and corrugated hose at each wing root.
        kit.lathe([(0.0, -0.05), (0.072, -0.05), (0.082, 0.0), (0.072, 0.06), (0.0, 0.06)], (s * 0.14, 0.016, 0.77), 'gun plate', 12, axis=(s, 0, 0), share=0.15)
        hose(kit, [(s * 0.22, -0.22, 0.56), (s * 0.26, -0.08, 0.68), (s * 0.16, 0.01, 0.77)], 0.024)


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


def impeller(kit):
    for i in range(4):
        a = i * math.pi / 2
        kit.add([(math.cos(a + d) * q, math.sin(a + d) * q, 0.055 + 0.05 * d) for d, q in ((-0.5, 0.06), (-0.22, 0.259), (0.22, 0.259), (0.5, 0.06))],
                [(0, 1, 2, 3), (3, 2, 1, 0)], 'milled steel', share=0.15)


def drone(kit):
    """Duck it. A cargo drone, all black box and bent wings, its temper drawn in dots on a screen: see MOODS. The game lets it bob, and hangs a lit sign on the crate."""
    low = 1.46
    middle = low + 0.80
    kit.box((-0.50, -0.30, middle - 0.33), (0.50, 0.36, middle + 0.33), 'carbon', bevel=0.11, share=1.4)
    kit.box((-0.46, -0.37, middle - 0.29), (0.46, -0.27, middle + 0.29), 'eye dark', bevel=0.05, share=0.8)
    rim = [(-0.49, -0.27), (0.49, -0.27), (0.49, 0.27), (0.44, 0.32), (-0.44, 0.32), (-0.49, 0.27), (-0.49, -0.27)]
    kit.tube([(x, -0.35, middle + z) for x, z in rim], 0.018, 'neon', 6, glow=('danger', 2.4), share=0.15)
    for s in (-1, 1):  # cheek plates, bolted on, and hoses down to what it carries
        kit.add([(s * x, y, middle + z) for x, z in ((0.47, 0.30), (0.60, 0.16), (0.60, -0.20), (0.47, -0.34)) for y in (-0.36, -0.10)], [face[::s] for face in ((0, 2, 3, 1), (2, 4, 5, 3), (4, 6, 7, 5))], 'gun plate', share=0.3)
        kit.add([(s * x, -0.362, middle + z) for x, z in ((0.40, 0.30), (0.47, 0.32), (0.60, 0.17), (0.60, -0.21), (0.47, -0.36), (0.40, -0.30))], [(0, 1, 2, 3, 4, 5)[::s]], 'gun plate', share=0.2)
        seam(kit, [(s * 0.545, -0.368, middle + z) for z in (0.14, -0.02, -0.18)], 1.9)
        hose(kit, [(s * 0.42, 0.05, middle - 0.30), (s * 0.56, -0.02, low + 0.42), (s * 0.52, -0.02, low + 0.20), (s * 0.43, 0.02, low + 0.12)], 0.030)
    for s in (-1, 1):  # a steel hand a side has the crate by its edges
        kit.tube([(s * 0.27, -0.24, middle - 0.31), (s * 0.31, -0.42, low + 0.42)], 0.045, 'gun plate', 8, share=0.1)
        kit.ball((s * 0.31, -0.42, low + 0.42), 0.062, 'steel', 9, share=0.04)
        for x in (0.18, 0.31, 0.44):
            kit.tube(curve([(s * 0.31, -0.42, low + 0.42), (s * x, -0.41, low + 0.30), (s * (0.31 + (x - 0.31) * 1.1), -0.345, low + 0.17)], 7), np.linspace(0.036, 0.014, 7), 'gun plate', 7, share=0.05)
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
        kit.lathe([(0.325, -0.013), (0.328, -0.008), (0.328, 0.004), (0.325, 0.009)], fan, 'rubber', 32, share=0.22)
        for a in np.linspace(-2.44, -0.70, 4):
            kit.ball(fan + vec(0.32 * math.cos(a), 0.32 * math.sin(a), 0.033), 0.018, 'steel', 6, share=0.07)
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
    """A bamboo steamer reinforced into a pressurized boiler section with steel bands, a front dial gauge, valve wheel and circuit window."""
    turns = np.linspace(0, math.tau, 29)
    ring = lambda r, z: [(math.cos(a) * r, math.sin(a) * r, z) for a in turns]
    kit.lathe([(0.0, 0.0), (0.46, 0.0), (0.462, 0.06), (0.462, 0.42), (0.43, 0.44), (0.42, 0.36), (0.0, 0.34)], (0, 0, 0), 'steamer bamboo', 28, share=1.3)
    # Recessed bamboo steamer floor slats visible when the stack topples.
    for x in (-0.28, -0.14, 0.0, 0.14, 0.28):
        half = math.sqrt(max(0.02, 0.40 ** 2 - x ** 2))
        kit.box((x - 0.024, -half, 0.335), (x + 0.024, half, 0.355), 'steamer hoop', share=0.12)
    # Lower rim stays bound cane; upper band is clamped with riveted gun-plate boiler steel.
    kit.lathe([(0.46, 0.0), (0.492, 0.008), (0.503, 0.055), (0.492, 0.102), (0.46, 0.112)], (0, 0, 0), 'steamer hoop', 28, share=0.65)
    kit.lathe([(0.46, 0.345), (0.496, 0.355), (0.508, 0.400), (0.496, 0.448), (0.46, 0.457)], (0, 0, 0), 'gun plate', 28, share=0.7)
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        c, s = math.cos(a), math.sin(a)
        kit.ball((c * 0.508, s * 0.508, 0.40), 0.020, 'chrome', 6, share=0.04)
        for lean in (-0.035, 0.035):
            kit.tube([(c * 0.503 + s * lean, s * 0.503 - c * lean, 0.0), (c * 0.518, s * 0.518, 0.056), (c * 0.503 - s * lean, s * 0.503 + c * lean, 0.112)], 0.013, 'bamboo tie', 4, share=0.06)
    # Split bamboo hatch on the left front exposing circuit tracks, paired with a pressure gauge and valve wheel on the front.
    kit.box((-0.34, -0.475, 0.155), (-0.12, -0.41, 0.325), 'circuit', bevel=0.010, share=0.3)
    seam(kit, [(-0.35, -0.482, 0.16), (-0.35, -0.482, 0.33)], 2.0, 0.011)
    # Pressure dial gauge and chrome needle.
    kit.lathe([(0.0, 0.0), (0.105, 0.0), (0.105, 0.055), (0.085, 0.065)], (0.04, -0.455, 0.245), 'gun plate', 14, axis=TOWARD, share=0.22)
    kit.lathe([(0.084, 0.058), (0.0, 0.062)], (0.04, -0.455, 0.245), 'lamp', 14, axis=TOWARD, glow=('white', 0.85), share=0.12)
    kit.tube([(0.04, -0.520, 0.245), (0.095, -0.522, 0.295)], 0.010, 'neon', 4, glow=('danger', 2.4), share=0.04)
    # Hand valve wheel and short braided steam hose on the right side.
    kit.tube([(0.30, -0.40, 0.24), (0.36, -0.51, 0.24)], 0.022, 'chrome', 6, share=0.08)
    kit.tube([(0.36 + math.cos(a) * 0.075, -0.515, 0.24 + math.sin(a) * 0.075) for a in np.linspace(0, math.tau, 13)], 0.015, 'truck red', 5, share=0.12)
    hose(kit, [(0.34, -0.35, 0.18), (0.48, -0.26, 0.25), (0.46, -0.10, 0.38)], 0.024)
    kit.tube(ring(0.476, 0.135), 0.017, 'neon', 6, glow=('danger', 2.2), share=0.12)
    for i in range(3):  # dumplings, folded at the top, look over the edge
        a = i / 3 * math.tau + 0.5
        at = vec(math.cos(a) * 0.215, math.sin(a) * 0.215, 0.36)
        kit.lathe([(0.17, -0.02), (0.195, 0.05), (0.180, 0.095)], at, 'flour dough', 14, share=0.28)
        kit.lathe([(0.188, 0.085), (0.165, 0.13), (0.085, 0.19), (0.04, 0.22), (0.055, 0.25), (0.0, 0.26)], at, 'chili oil', 14, share=0.35)


def steamer_lid(kit):
    """A domed bamboo lid fitted with a steel pressure-relief whistle valve and twin vent pipes."""
    kit.lathe([(0.34, 0.0), (0.43, 0.01), (0.44, 0.07), (0.37, 0.14), (0.22, 0.22), (0.08, 0.25), (0.0, 0.26)], (0, 0, 0), 'steamer bamboo', 24, share=1.0)
    kit.lathe([(0.42, 0.0), (0.465, 0.01), (0.465, 0.068), (0.42, 0.080)], (0, 0, 0), 'gun plate', 24, share=0.5)
    # Bolted chrome pressure-relief valve tower on the crown.
    kit.lathe([(0.0, 0.24), (0.095, 0.24), (0.100, 0.30), (0.065, 0.32), (0.065, 0.42), (0.092, 0.44), (0.092, 0.47), (0.0, 0.48)], (0, 0, 0), 'chrome', 14, share=0.45)
    kit.ball((0, 0, 0.48), 0.036, 'lamp', 8, glow=('danger', 2.4), share=0.08)
    for s in (-1, 1):
        kit.tube([(s * 0.07, 0.0, 0.36), (s * 0.19, 0.0, 0.42)], 0.022, 'gun plate', 6, share=0.12)
    kit.tube([(math.cos(a) * 0.470, math.sin(a) * 0.470, 0.034) for a in np.linspace(0, math.tau, 25)], 0.014, 'neon', 5, glow=('danger', 2.2), share=0.12)


BUN = [(0.0, -0.47), (0.28, -0.465), (0.42, -0.37), (0.495, -0.16), (0.50, 0.02), (0.44, 0.21), (0.32, 0.35), (0.17, 0.44), (0.09, 0.46), (0.05, 0.43), (0.0, 0.41)]


def bun(kit):
    """A boiling steamed dumpling patched with a carbon cyber-eyepiece, forehead circuit stitch and chili-seed oil."""
    kit.lathe([(0.883 * r, z) for r, z in BUN], (0, 0, 0), 'flour dough', 34, share=1.75)
    heights, widths = [z for _, z in BUN[1:8]], [0.883 * r for r, _ in BUN[1:8]]

    def on(a, z, off):
        r = np.interp(z, heights, widths) + off
        return vec(r * math.sin(a), -r * math.cos(a), z)

    # The oil hangs low between the eyes, like a frown, and drips on either side of them.
    drips = [(0.0, 0.085, 0.15), (1.02, 0.12, 0.34), (-1.12, 0.14, 0.46), (1.62, 0.11, 0.20), (-1.80, 0.12, 0.26), (2.35, 0.14, 0.40), (-2.55, 0.12, 0.30), (3.05, 0.12, 0.24)]
    turns = np.linspace(-math.pi, math.pi, 97)
    edge = [0.185 + 0.11 * min(1, abs(a) / 0.72) - sum(deep * math.exp(-((a - at) / wide) ** 4) for at, wide, deep in drips) for a in turns]
    rows = 6
    coat = [on(a, low + (0.44 - low) * k / rows, 0.020) for a, low in zip(turns, edge) for k in range(rows + 1)]
    kit.add(coat, [(i * 7 + k, i * 7 + k + 7, i * 7 + k + 8, i * 7 + k + 1) for i in range(96) for k in range(rows)], 'chili oil', share=1.5)
    kit.tube([on(a, low, 0.010) for a, low in zip(turns, edge)], 0.024, 'chili oil', 7, share=0.5)
    kit.tube([on(a, low - 0.026, 0.010) for a, low in zip(turns, edge)], 0.011, 'neon', 5, glow=('danger', 3.0), share=0.2)
    for i in range(10):
        a = i * math.tau / 10
        ridge = [(r * math.sin(a + twist), -r * math.cos(a + twist), z)
                 for r, z, twist in ((0.383, 0.16, 0), (0.364, 0.235, 0.065), (0.262, 0.35, 0.19), (0.133, 0.42, 0.38), (0.055, 0.44, 0.63))]
        kit.tube(curve(ridge[1:], 9), np.interp(np.linspace(0, 1, 9), [0, 0.38, 0.7, 1], [0.022, 0.066, 0.054, 0.024]), 'chili oil', 8, share=0.45)
    blob(kit, (0, 0, 0.452), 0.095, 0.095, 0.038, 'lamp', 12, glow=('danger', 3.4))
    # Forehead stitch tear exposing copper circuit board and a thin danger seam.
    kit.add([on(a, z, 0.028) for a, z in ((-0.26, 0.17), (0.10, 0.24), (0.08, 0.34), (-0.28, 0.27))], [(0, 1, 2, 3)], 'circuit', share=0.35)
    seam(kit, [on(-0.27, 0.22, 0.034), on(-0.08, 0.26, 0.036), on(0.09, 0.29, 0.034)], 2.2, 0.011)
    for s in (-1, 1):
        blob(kit, (s * 0.205, -0.26, -0.094), 0.156, 0.164, 0.161, 'flour dough', 16)
        if s < 0:
            slant = [(-0.20, 0.050), (-0.40, 0.088), (-0.62, 0.140), (-0.80, 0.196)]
            kit.tube(curve([on(a, z, 0.004) for a, z in slant], 10), np.interp(np.linspace(0, 1, 10), [0, 0.4, 1], [0.030, 0.066, 0.022]), 'eye dark', 9, share=0.5)
            kit.tube(curve([on(a, z, 0.050) for a, z in slant], 10), np.interp(np.linspace(0, 1, 10), [0, 0.45, 1], [0.010, 0.034, 0.006]), 'neon', 7, glow=('danger', 1.5), share=0.2)
        else:
            # Right eye wears a compact bolted carbon-visor eyepatch with a recessed optic lens.
            kit.add([on(a, z, 0.030) for a, z in ((0.18, 0.01), (0.88, 0.08), (0.84, 0.26), (0.16, 0.19))], [(0, 1, 2, 3)], 'carbon', share=0.4)
            kit.tube([on(a, 0.14, 0.032) for a in np.linspace(0.84, 1.55, 7)], 0.022, 'gun plate', 6, share=0.12)
            optic(kit, on(0.49, 0.115, 0.024), 0.115, (0.42, -0.90, 0.10), bolts=4)
    # Teeth clenched: a jagged seam from cheek to cheek.
    jag = [on(a, -0.150 + (0.030 if i % 2 else -0.030), 0.022 + 0.05 * abs(a)) for i, a in enumerate(np.linspace(-0.42, 0.42, 9))]
    kit.tube(jag, 0.021, 'eye dark', 7, share=0.4)
    kit.tube([(0.411 * math.sin(a), -0.411 * math.cos(a), -0.302) for a in np.linspace(0, math.tau, 33)], 0.019, 'neon', 6, glow=('danger', 2.6))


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
    # The plate on its shoulder follows the shell a finger's breadth above it.
    profile = np.array([(0.90, 0.80), (0.865, 0.90), (0.765, 1.06), (0.58, 1.205)])
    turns = np.linspace(0.30, 1.20, 9)
    plate = [around(a, r + 0.02, z + 0.015) for r, z in profile for a in turns]
    kit.add(plate, [(i * 9 + k, i * 9 + k + 1, (i + 1) * 9 + k + 1, (i + 1) * 9 + k) for i in range(3) for k in range(8)], 'gun plate', share=0.6)
    seam(kit, [around(a, 0.845, 1.005) for a in turns])
    for a in (0.38, 0.75, 1.12):
        kit.ball(around(a, 0.905, 0.885), 0.026, 'steel', 7, share=0.02)
    hose(kit, [around(0.95, 0.80, 1.05), (0.98, 0.42, 1.02), (1.00, 0.16, 0.90), (0.86, 0.0, 0.80)], 0.034)
    # The upper arms: one of flesh, one of steel.
    kit.tube(curve([(-0.62, 0.40, 0.60), (-0.92, 0.16, 0.58), (-0.94, -0.06, 0.70), (-0.80, -0.17, 0.90)], 11), np.linspace(0.115, 0.095, 11), 'crab limb', 13, share=0.6)
    kit.tube([(0.62, 0.40, 0.60), (0.93, 0.12, 0.58)], 0.085, 'gun plate', 12, share=0.3)
    kit.ball((0.93, 0.12, 0.58), 0.118, 'steel', 12, share=0.1)
    ram(kit, (0.93, 0.12, 0.58), (0.80, -0.15, 0.92), 0.075)
    for s in (-1, 1):
        kit.lathe([(0.150, -0.05), (0.165, 0.0), (0.135, 0.05)], (s * 0.25, 0.50, 1.10), 'shell', 14, axis=(0, -0.5, 1), share=0.1)  # sockets of the eyes
        for i, (x, y, z) in enumerate(CRAB_HIPS):
            kit.ball((s * x, y, z), 0.115, 'belly', 12, share=0.2)
    # Warts in rows across its back, and what grows on one that has lain long in the harbour.
    for a, r in [*((a, 0.66) for a in np.linspace(-1.3, 1.3, 8)), *((a, 0.42) for a in np.linspace(-1.0, 1.0, 5))]:
        z = np.interp(r, [0.32, 0.57, 0.75], [1.27, 1.18, 1.04])
        kit.ball(around(a, r, z), 0.050, 'shell', 9, squash=0.8, share=0.04)
    for a, r, size in ((2.0, 0.62, 0.075), (2.25, 0.70, 0.055), (1.86, 0.74, 0.050), (-2.1, 0.66, 0.065), (-1.9, 0.76, 0.048)):
        z = np.interp(r, [0.32, 0.57, 0.75], [1.27, 1.18, 1.04])
        kit.lathe([(size, -0.02), (size * 0.72, 0.05), (size * 0.45, 0.065), (size * 0.30, 0.02), (0.0, 0.01)], around(a, r, z), 'barnacle', 10, axis=(math.sin(a) * 0.6, -math.cos(a) * 0.6, 1), share=0.06)


CRAB_HIPS = [(0.42, 0.42, 0.36), (0.50, 0.88, 0.41), (0.50, 1.36, 0.45)]


def crab_leg(kit):
    """A leg from its hip, out along +x and down to the road 36 cm below: thigh, knee, shin, a pale point. The game sets six of them stepping."""
    knee = vec(0.37, 0, 0.12)
    kit.tube(curve([(0.0, 0, 0.0), (0.19, 0, 0.115), knee], 8), [0.080, 0.100, 0.108, 0.106, 0.100, 0.092, 0.084, 0.078], 'crab limb', 12, share=0.4)
    kit.ball(knee, 0.094, 'gun plate', 12, share=0.2)
    kit.tube(curve([knee, (0.43, 0, -0.04), (0.42, 0, -0.20)], 7), np.linspace(0.082, 0.054, 7), 'crab limb', 10, share=0.3)
    kit.tube([(0.42, 0, -0.19), (0.40, 0, -0.36)], [0.054, 0.010], 'tooth', 10, share=0.2)
    for x, z in ((0.12, 0.19), (0.24, 0.215), (0.47, 0.08), (0.485, -0.04)):  # bristles
        kit.lathe([(0.018, -0.02), (0.0, 0.055)], (x, 0, z), 'tooth', 5, axis=(max(0.0, x - 0.3) * 4, 0, 1), share=0.02)


def crab_eye(kit, s):
    """One eye and its stalk, about the root of the stalk: a black bead under a heavy lid. s: -1 left, 1 right."""
    kept = kit.move.copy()
    kit.move[:3, 3] -= vec(s * 0.25, 0.50, 1.08)
    if s > 0:  # a camera on a jointed neck, under a steel lid as heavy as the other
        eye = vec(0.31, 0.10, 1.55)
        hose(kit, [(0.25, 0.50, 1.08), (0.30, 0.30, 1.22), (0.31, 0.17, 1.42)], 0.062)
        ram(kit, (0.36, 0.44, 1.12), (0.40, 0.20, 1.44), 0.030)
        kit.lathe([(0.0, -0.20), (0.13, -0.18), (0.19, -0.08), (0.205, 0.06)], eye, 'gun plate', 20, axis=TOWARD, share=0.4)
        optic(kit, eye + vec(0, -0.08, 0), 0.205, bolts=5)
        inner, outer = eye + vec(-0.22, -0.17, 0.05), eye + vec(0.24, -0.10, 0.22)
        kit.tube(curve([inner, (inner + outer) / 2 + vec(0, -0.075, 0.03), outer], 7), np.linspace(0.080, 0.060, 7), 'gun plate', 4, share=0.2)
        kit.move = kept
        return
    kit.tube(curve([(s * 0.25, 0.50, 1.08), (s * 0.29, 0.26, 1.26), (s * 0.31, 0.13, 1.46)], 9), [0.115, 0.108, 0.112, 0.100, 0.104, 0.092, 0.096, 0.086, 0.088], 'eyelid', 13, share=0.4)
    kit.ball((s * 0.31, 0.14, 1.55), 0.225, 'eyelid', 20, share=0.6)
    eye = vec(s * 0.31, 0.10, 1.55)
    blob(kit, eye + vec(0, -0.075, -0.015), 0.20, 0.17, 0.20, 'eye dark', 24, share=0.8)
    blob(kit, eye + vec(-0.065, -0.225, 0.045), 0.048, 0.02, 0.055, 'lamp', 12, glow=('white', 2.4), share=0.1)
    blob(kit, eye + vec(0.06, -0.215, -0.085), 0.022, 0.015, 0.022, 'lamp', 8, glow=('danger', 2.6), share=0.05)
    inner, outer = eye + vec(-s * 0.20, -0.17, 0.03), eye + vec(s * 0.22, -0.10, 0.20)
    kit.tube(curve([inner, (inner + outer) / 2 + vec(0, -0.075, 0.035), outer], 9), np.linspace(0.075, 0.055, 9), 'eyelid', 12, share=0.3)
    kit.move = kept


def jaw(kit):
    """One finger of a crab's claw, 0.78 m, from its joint up, bulging to +x, its tip pale. A big one and a small one, turned about, snap."""
    kit.ball((0.0, 0, 0.0), 0.15, 'claw', 16, share=0.4)
    line = curve([(0.02, 0, -0.02), (0.16, 0, 0.13), (0.215, 0, 0.35), (0.14, 0, 0.58), (-0.03, 0, 0.78)], 19)
    kit.tube(line, np.interp(np.linspace(0, 1, 19), [0, 0.22, 0.5, 0.8, 0.95, 1], [0.13, 0.175, 0.150, 0.095, 0.045, 0.008]), 'claw', 18, share=1.0)


def steel_jaw(kit):
    """The same finger, made in a workshop: a bent beam of plate, a line of light along it, a saw's teeth inside."""
    kit.lathe([(0.0, -0.13), (0.15, -0.13), (0.165, -0.10), (0.165, 0.10), (0.15, 0.13), (0.0, 0.13)], (0, 0, 0), 'gun plate', 16, axis=(0, 1, 0), share=0.3)
    kit.lathe([(0.075, 0.13), (0.075, 0.155), (0.05, 0.17), (0.0, 0.17)], (0, 0, 0), 'steel', 6, axis=TOWARD, share=0.05)
    line = curve([(0.02, 0, -0.02), (0.17, 0, 0.13), (0.225, 0, 0.35), (0.15, 0, 0.58), (-0.03, 0, 0.78)], 15)
    kit.tube(line, np.interp(np.linspace(0, 1, 15), [0, 0.22, 0.5, 0.8, 0.95, 1], [0.14, 0.175, 0.150, 0.100, 0.050, 0.010]), 'gun plate', 6, share=0.8)
    # A bright worn edge outside, so that it stands out against the road.
    kit.tube([p + vec(0.155 - 0.075 * t ** 2, -0.02, 0) for p, t in zip(line[2:13], np.linspace(0, 1, 11))], 0.022, 'chrome', 6, share=0.1)
    seam(kit, [p + vec(0.03, -0.165 + 0.09 * t ** 2, 0) for p, t in zip(line[2:12], np.linspace(0, 1, 10))], 2.2, 0.018)
    for i in (5, 7, 9, 11):
        p = line[i]
        kit.lathe([(0.045, 0.0), (0.0, 0.085)], p + vec(-0.115 + 0.006 * i, -0.02, 0), 'chrome', 4, axis=(-1, 0, 0.25), share=0.03)


def milled(p, n, seed):
    grain = noise(p * [1, 1, 22], 7, 14)
    scratch = smoothstep(0.78, 0.99, noise(p * [1, 1, 11], 4, 8))
    return metal('#dce4f2', -0.15)(p, n, seed) * (0.86 + grain * 0.25 - scratch * 0.39)[:, None]


MATERIALS.update({'milled steel': (milled, 0.21, 0.87)})


def iris(kit):
    """Shutter-rimmed camera focus eye that zooms and tracks the courier."""
    kit.lathe([(0.095, -0.01), (0.095, 0.015), (0.075, 0.02)], (0, 0, 0), 'gun plate', 16, axis=TOWARD, share=0.12)
    kit.ball((0, 0, 0), 0.072, 'lamp', 14, glow=('danger', 3.0), share=0.2)
    kit.ball((0.023, -0.062, 0.025), 0.018, 'lamp', 8, glow=('white', 1.8), share=0.09)


def claw(kit):
    """Duck it. A heavy industrial cyber-claw clad in carbon and gun-plate steel, driven by hydraulic rams and corrugated hose bundles."""
    turns = np.linspace(0, math.tau, 33)
    ring = lambda r, z: [(math.cos(a) * r, math.sin(a) * r, z) for a in turns]
    dome = [(0.555, 0.08), (0.58, 0.16), (0.58, 0.32), (0.525, 0.52), (0.40, 0.68), (0.22, 0.78), (0.0, 0.81)]
    kit.lathe(dome, (0, 0, 0), 'carbon', 32, share=1.9)
    for z in (0.17, 0.62):  # weathered arcade bands framing the carbon hull
        q = np.interp(z, [z for _, z in dome], [r for r, _ in dome])
        kit.lathe([(q + 0.004, z - 0.045), (q + 0.022, z - 0.03), (q + 0.018, z + 0.03), (q - 0.012, z + 0.045)], (0, 0, 0), 'arcade magenta', 32, share=0.45)
    kit.lathe([(0.0, 0.0), (0.42, 0.0), (0.555, -0.02), (0.60, 0.01), (0.60, 0.075), (0.565, 0.10), (0.54, 0.10)], (0, 0, 0), 'gun plate', 32, share=0.85)
    for i in range(12):
        a = (i + 0.5) / 12 * math.tau
        kit.ball((math.cos(a) * 0.60, math.sin(a) * 0.60, 0.042), 0.026, 'chrome', 6, share=0.05)
    kit.tube(ring(0.50, -0.022), 0.028, 'neon', 6, glow=('danger', 3.0), share=0.2)
    # Torn-open service panel on the left cheek exposing copper circuits and a red seam.
    kit.box((-0.56, -0.34, 0.24), (-0.34, -0.10, 0.50), 'circuit', bevel=0.015, share=0.35)
    seam(kit, [(-0.56, -0.35, 0.24), (-0.56, -0.35, 0.50), (-0.34, -0.35, 0.50)], 2.0, 0.012)
    eye, look = vec(0, -0.50, 0.385), vec(0, -1, -0.16)
    kit.lathe([(0.34, -0.10), (0.35, 0.06), (0.325, 0.11), (0.29, 0.10)], eye, 'gun plate', 28, axis=look, share=0.75)
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        kit.ball(eye + vec(math.cos(a) * 0.318, -0.105, math.sin(a) * 0.318 + 0.018), 0.020, 'chrome', 6, share=0.04)
    kit.lathe([(0.295, 0.05), (0.28, 0.12), (0.22, 0.17), (0.0, 0.215)], eye, 'black glass', 26, axis=look, share=0.75)
    for q, high, thick, power in ((0.225, 0.172, 0.026, 3.4), (0.145, 0.200, 0.014, 2.4)):
        kit.tube([eye + look / np.linalg.norm(look) * high + vec(math.cos(a) * q, 0, math.sin(a) * q) for a in turns], thick, 'neon', 6, glow=('danger', power), share=0.2)
    blob(kit, eye + vec(0.115, -0.185, 0.115), 0.035, 0.015, 0.028, 'lamp', 8, glow=('white', 2.2), share=0.1)
    # Heavy gun-plate visor hood over the camera lens with a glowing brow seam.
    kit.add([eye + vec(math.cos(a) * q, y, math.sin(a) * q * 0.98 + drop) for q, y, drop in ((0.375, 0.02, 0.0), (0.375, -0.20, 0.0), (0.33, -0.205, -0.01)) for a in np.linspace(0.42, math.pi - 0.42, 13)],
            [f for i in range(2) for k in range(12) for f in ((i * 13 + k, i * 13 + k + 1, i * 13 + k + 14, i * 13 + k + 13), (i * 13 + k + 13, i * 13 + k + 14, i * 13 + k + 1, i * 13 + k))], 'gun plate', share=0.6)
    seam(kit, [eye + vec(math.cos(a) * 0.378, -0.195, math.sin(a) * 0.370) for a in np.linspace(0.55, math.pi - 0.55, 9)], 2.1, 0.012)
    for s in (-1, 1):
        kit.lathe([(0.0, 0.10), (0.085, 0.095), (0.135, 0.07), (0.15, 0.02), (0.15, -0.08)], (s * 0.565, 0, 0.36), 'gun plate', 16, axis=(s, 0, 0), share=0.28)
        kit.tube([(s * 0.655, math.cos(a) * 0.075, 0.36 + math.sin(a) * 0.075) for a in turns[::4]], 0.018, 'neon', 5, glow=('danger', 3.0), share=0.08)
    # Three heavy hydraulic rams bracing the upper winch collar to the three prong hinges.
    for angle in (0.0, math.pi, math.pi / 2):
        c, s = math.cos(angle), math.sin(angle)
        ram(kit, (c * 0.30, s * 0.30, 0.92), (c * 0.57, s * 0.57, 0.14), 0.044)
    # Over it the winch, wrapped in gun-plate steel and fed by a corrugated hose bundle.
    kit.lathe([(0.0, 0.78), (0.27, 0.80), (0.31, 0.84), (0.31, 0.91), (0.27, 0.94), (0.27, 1.34), (0.31, 1.37), (0.31, 1.44), (0.24, 1.49), (0.08, 1.56), (0.0, 1.56)], (0, 0, 0), 'gun plate', 24, share=0.85)
    kit.lathe([(0.275, 0.95), (0.285, 0.96), (0.285, 1.32), (0.275, 1.33)], (0, 0, 0), 'carbon', 24, share=0.55)
    # Three thick corrugated power hoses clamped around the central steel hoist cable.
    kit.tube([(0.0, 0.0, 1.52), (0.0, 0.0, 7.7)], 0.042, 'steel', 8, share=0.14)
    for k in range(3):
        a = k * math.tau / 3 + 0.5
        hose(kit, [(math.cos(a) * 0.16, math.sin(a) * 0.16, 1.38), (math.cos(a + 0.4) * 0.11, math.sin(a + 0.4) * 0.11, 3.4), (math.cos(a + 0.8) * 0.09, math.sin(a + 0.8) * 0.09, 5.6), (math.cos(a + 1.2) * 0.09, math.sin(a + 1.2) * 0.09, 7.7)], 0.036, ends=False)
    for z in (1.75, 2.75, 3.95, 5.35):
        kit.lathe([(0.135, -0.035), (0.148, 0.0), (0.135, 0.035)], (0, 0, z), 'gun plate', 12, share=0.08)
    for s in (-1, 1):
        kit.tube([(s * 0.13, -0.04, 1.46), (s * 0.13, -0.04, 7.7)], 0.014, 'neon', 5, glow=('danger', 1.6), share=0.08)


def prong(kit):
    """An articulated hydraulic claw finger clad in carbon and weathered steel, with an inner ram driving the talon knuckle."""
    kit.lathe([(0.0, -0.10), (0.085, -0.10), (0.095, -0.08), (0.095, 0.08), (0.085, 0.10), (0.0, 0.10)], (0, 0, 0), 'gun plate', 14, axis=(0, 1, 0), share=0.28)
    knuckle = vec(0.235, 0, -0.27)
    kit.tube([(0.02, 0, -0.02), (0.15, 0, -0.13), knuckle], [0.088, 0.082, 0.092], 'carbon', 12, share=0.5)
    # Compact hydraulic ram bracing the hinge to the inner knuckle.
    ram(kit, (0.03, 0, -0.14), (0.16, 0, -0.34), 0.028)
    line = curve([knuckle, (0.285, 0, -0.42), (0.20, 0, -0.60), (0.02, 0, -0.72), (-0.13, 0, -0.76)], 15)
    kit.tube(line, np.interp(np.linspace(0, 1, 15), [0, 0.3, 0.6, 0.9, 1], [0.105, 0.120, 0.095, 0.040, 0.008]), 'arcade talon', 14, share=0.9)
    kit.lathe([(0.0, -0.125), (0.10, -0.125), (0.118, -0.10), (0.118, 0.10), (0.10, 0.125), (0.0, 0.125)], knuckle, 'gun plate', 14, axis=(0, 1, 0), share=0.35)
    for s in (-1, 1):
        kit.tube([knuckle + vec(math.cos(a) * 0.068, s * 0.128, math.sin(a) * 0.068) for a in np.linspace(0, math.tau, 13)], 0.014, 'neon', 5, glow=('danger', 3.2), share=0.06)
    seam(kit, [p + vec(0.085, -0.085, -0.02) for p in line[2:9]], 3.0, 0.018)


def toasted(p, n, seed):
    folds = noise(p * [1.8, 0.5, 0.65], 22, 29)
    out = nori(p, n, seed) * (0.65 + 0.78 * folds)[:, None]
    return torn_open(out, p, n, seed, fbm(p, 2.6, 3, 41) - 0.575, 0.010)


def short_grain(p, n, seed):
    x, y, z = p.T
    v = 31 * z + np.sin(25 * (x + y)) * 0.7
    u = 16 * (x + y) + 0.5 * np.floor(v)
    rim = np.hypot(u % 1 - 0.5, v % 1 - 0.5)
    return rice(p, n, seed) * (1.04 - 0.21 * smoothstep(0.32, 0.56, rim))[:, None]


MATERIALS.update({'toasted': (toasted, 0.26, 0.08), 'short grain': (short_grain, 0.49, 0)})


def roller(kit):
    """A rolling maki, cut back at both ends to show rice, tuna and cucumber."""
    kit.lathe([(0.42, -0.82), (0.49, -0.75), (0.51, -0.66), (0.51, 0.66), (0.49, 0.75), (0.42, 0.82)], (0, 0, 0), 'toasted', 40, axis=(1, 0, 0), share=1.4)
    for s in (-1, 1):
        axis = (s, 0, 0)
        # A steel hoop holds each end, with a red line in it.
        kit.lathe([(0.505, 0.665), (0.535, 0.675), (0.535, 0.765), (0.500, 0.775)], (0, 0, 0), 'gun plate', 32, axis=axis, share=0.3)
        kit.lathe([(0.535, 0.708), (0.546, 0.712), (0.546, 0.730), (0.535, 0.734)], (0, 0, 0), 'neon', 32, axis=axis, glow=('danger', 2.0), share=0.08)
        kit.lathe([(0.475, 0.75), (0.465, 0.82), (0.39, 0.928), (0.31, 0.967), (0.19, 0.97), (0.0, 0.952)], (0, 0, 0), 'short grain', 32, axis=axis, share=1.2)
        for y, z, r, mat in [(-0.09, 0.04, 0.171, 'tuna'), (0.12, 0.09, 0.092, 'plum'), (0.09, -0.12, 0.110, 'salmon')]:
            kit.lathe([(r, 0.93), (r, 0.995), (0.8 * r, 1.023), (0.0, 1.029)], (0, y, z), mat, 14, axis=axis, share=0.45)
        # Rice at the cut edge and sesame on the turning seaweed.
        for i in range(14):
            a = i * math.tau / 14 + s * 0.5
            kit.ball((s * (0.885 + 0.014 * math.sin(3 * a)), 0.391 * math.cos(a), 0.391 * math.sin(a)), 0.064, 'short grain', 7, squash=0.84, share=0.15)


def loose_nori(kit):
    """A curling edge and a few grains still stuck to it."""
    for s in (-1, 1):
        for a in (0.35, 3.48):
            kit.tube([(s * (0.65 + 0.065 * u), (0.505 + u * 0.032) * math.cos(a + u * 0.42),
                       (0.505 + u * 0.032) * math.sin(a + u * 0.42)) for u in np.linspace(0, 1, 6)],
                     [0.019, 0.024, 0.029, 0.027, 0.021, 0.01], 'toasted', 7, share=0.22)
        for i in range(7):
            a = i * math.tau / 7 + 0.37 * s
            kit.ball((s * 0.694, 0.493 * math.cos(a), 0.493 * math.sin(a)), 0.032, 'short grain', 7, squash=0.73, share=0.15)


def roller_brow(kit):
    for s in (-1, 1):
        kit.tube([(s * x, -0.661 * math.cos(a), 0.661 * math.sin(a)) for x, a in [(0.063, 0.255), (0.232, 0.32), (0.36, 0.398), (0.481, 0.54)]], [0.02, 0.048, 0.031, 0.005], 'eye dark', 10)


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
    kit.add(pts, [(i, i + k, i + k + 1, i + 1) for i in range(len(pts) - k) if (i + 1) % k], 'short grain', share=2.2)
    # One half of the actor's face is a steel mask, riveted on, with a small camera under the brow.
    half = [wrap(x, a + 0.12 * x * x, r + 0.012) for x, r in [(np.nan, 0.60)] + [(x, float(np.interp(x, [0.43, 0.54, 0.60, 0.635], [0.60, 0.583, 0.54, 0.484]))) for x in (0.20, 0.32, 0.43, 0.54, 0.60)] for a in np.linspace(-0.40, 1.30, 15)]
    half[:15] = [wrap(0.045 + 0.028 * (k % 2), a, 0.612) for k, a in enumerate(np.linspace(-0.40, 1.30, 15))]
    kit.add(half, [(i * 15 + k, (i + 1) * 15 + k, (i + 1) * 15 + k + 1, i * 15 + k + 1) for i in range(5) for k in range(14)], 'gun plate', share=0.8)
    kit.tube(half[:15], 0.014, 'steel', 6, share=0.05)
    for x, a in ((0.12, -0.34), (0.30, -0.35), (0.50, -0.30), (0.56, 0.10), (0.56, 0.62), (0.52, 1.10)):
        kit.ball(wrap(x, a + 0.12 * x * x, 0.612 - 0.28 * max(0, x - 0.43)), 0.020, 'steel', 7, share=0.02)
    optic(kit, wrap(0.30, 0.33, 0.585), 0.150, wrap(0, 0.33, 1), bolts=4)
    # Kumadori brushwork follows the white rice across the brow and cheeks.
    def stroke(points, width, ink):
        kit.tube([wrap(x, a, 0.609 - 0.31 * max(0, abs(x) - 0.43)) for x, a in points], width, ink, 10, share=0.6)

    for s in (-1, 1):
        def line(points, widths, color):
            stroke([(s * x, a) for x, a in points], widths, color)
        if s > 0:  # on the steel the same strokes are cut in, and lit from behind
            for points in ([(0.12, 0.62), (0.22, 0.98), (0.44, 1.20)], [(0.17, 0.02), (0.34, 0.03), (0.52, 0.20)], [(0.20, -0.30), (0.28, -0.08), (0.44, -0.04)]):
                seam(kit, [wrap(x, a, 0.622 - 0.31 * max(0, abs(x) - 0.43)) for x, a in points], 2.0, 0.014)
            kit.tube([wrap(x, a, 0.665) for x, a in ((0.09, 0.40), (0.30, 0.60), (0.53, 0.78))], [0.030, 0.062, 0.022], 'gun plate', 6, share=0.2)  # its brow
            continue
        line([(0.056, 0.38), (0.17, 0.66), (0.234, 0.99), (0.454, 1.22)], [0.023, 0.074, 0.06, 0.009], 'kabuki red')
        line([(0.05, 0.281), (0.206, 0.451), (0.37, 0.532), (0.55, 0.887)], [0.035, 0.09, 0.085, 0.025], 'kabuki red')
        line([(0.097, 0.193), (0.259, 0.179), (0.449, 0.304), (0.551, 0.513)], [0.031, 0.053, 0.071, 0.013], 'kabuki red')
        line([(0.185, -0.31), (0.268, -0.04), (0.422, 0.14)], [0.016, 0.049, 0.011], 'kabuki red')
    kit.tube([wrap(x, -0.137, 0.623) for x in (-0.16, -0.10, 0.10, 0.16)], [0.015, 0.03, 0.03, 0.015], 'eye dark', 10)
    kit.tube([wrap(x, -0.435, 0.603 - 0.26 * max(0, abs(x) - 0.44)) for x in np.linspace(-0.58, 0.58, 15)], 0.023, 'neon', 7, glow=('danger', 2.5))
    blob(kit, (0, -0.045, 0.581), 0.566, 0.23, 0.093, 'nori', 22)
    blob(kit, (0, 0.075, 0.639), 0.254, 0.183, 0.095, 'eye dark', 16)
    kit.tube([(-0.55, 0.046, 0.64), (0.55, 0.046, 0.64)], 0.025, 'kabuki red', 8)


def scraped_steel(p, n, seed):
    """A machine cabinet: blue-black paint, scraped at bumper height, dusted by the road, with a warning label and a row of vents."""
    out = metal('#2c2250', -0.05)(p, n, seed)
    bare = fbm(p, 9, 4, 13) + 0.18 * smoothstep(0.30, 0.0, np.abs(p[:, 2] - 0.55))
    out = blend(out, rgb('#9a9cb4'), smoothstep(0.70, 0.715, bare))
    return blend(out, rgb('#4a3d52'), 0.5 * smoothstep(0.35, 0.05, p[:, 2]))


MATERIALS['truck door'] = (scraped_steel, 0.30, 0.25)


def beacon(kit):
    """A warning lamp about its own axis: a hood of steel goes round before a red bulb, so that its light sweeps the street."""
    kit.lathe([(0.0, 0.0), (0.15, 0.0), (0.15, 0.035), (0.11, 0.045)], (0, 0, 0), 'dark metal', 16, share=0.2)
    kit.lathe([(0.085, 0.04), (0.105, 0.08), (0.092, 0.16), (0.0, 0.215)], (0, 0, 0), 'lamp', 14, glow=('danger', 2.9), share=0.3)
    turns = np.linspace(-1.15, 1.15, 9)
    verts = [(math.sin(a) * r, math.cos(a) * r, z) for r in (0.125, 0.110) for z in (0.04, 0.185) for a in turns]
    faces = [(k, k + 1, 9 + k + 1, 9 + k) for k in range(8)]
    kit.add(verts, [f[::-1] for f in faces] + [tuple(i + 18 for i in f) for f in faces], 'steel', share=0.2)


def surge(kit):
    """A swell of light that runs along a beam."""
    kit.tube(np.stack([np.linspace(-0.42, 0.42, 11), np.zeros(11), np.zeros(11)], axis=1), 0.046 * np.sin(np.linspace(0.16, math.pi - 0.16, 11)) ** 0.8, 'lamp', 8, glow=('white', 2.4), share=0.3)


def beam(kit):
    """Jump it. Three beams of red light from kerb to kerb: no way round. Lamps on top and light along the beams are things of their own."""
    for s in (-1, 1):
        x = s * 3.62
        kit.box((x - 0.20, -0.26, 0), (x + 0.20, 0.26, 0.12), 'rubber', bevel=0.03, share=0.6)
        for bx in (-0.15, 0.15):
            kit.lathe([(0.030, 0.0), (0.026, 0.016), (0.0, 0.020)], (x + bx, -0.21, 0.12), 'steel', 6, share=0.03)
        kit.box((x - 0.14, -0.18, 0.10), (x + 0.14, 0.18, 1.18), 'truck door', bevel=0.04, share=1.2)
        for z in (0.12, 1.02):
            kit.box((x - 0.16, -0.20, z), (x + 0.16, 0.20, z + 0.12), 'stripes', bevel=0.02, share=0.6)
        for z in (0.32, 0.58, 0.84):
            kit.lathe([(0.105, 0.0), (0.105, 0.03), (0.080, 0.05), (0.070, 0.11), (0.050, 0.12)], (x - s * 0.14, 0, z), 'steel', 16, axis=(-s, 0, 0), share=0.2)
            kit.lathe([(0.052, 0.10), (0.0, 0.115)], (x - s * 0.14, 0, z), 'lamp', 12, axis=(-s, 0, 0), glow=('danger', 3.0), share=0.05)
        optic(kit, (x, -0.17, 0.93), 0.085, bolts=4)
        # Toward the rider: louvres, a warning triangle, and a cable that goes into the kerb.
        for k in range(4):
            kit.box((x - 0.09, -0.195, 0.31 + k * 0.045), (x + 0.09, -0.178, 0.335 + k * 0.045), 'dark metal', bevel=0.004, share=0.05)
        kit.tube([(x - 0.085, -0.192, 0.66), (x, -0.192, 0.82), (x + 0.085, -0.192, 0.66), (x - 0.085, -0.192, 0.66)], 0.012, 'neon', 5, glow=('snack', 1.3), share=0.05)
        kit.tube([(x, -0.192, 0.775), (x, -0.192, 0.72)], 0.010, 'neon', 5, glow=('snack', 1.3), share=0.02)
        kit.tube(curve([(x + s * 0.12, 0.05, 0.42), (x + s * 0.30, 0.10, 0.22), (x + s * 0.42, 0.16, 0.05), (x + s * 0.66, 0.20, 0.04)], 9), 0.026, 'rubber', 7, share=0.1)
    for z, r in ((0.32, 0.020), (0.58, 0.024), (0.84, 0.030)):
        kit.tube(np.stack([np.linspace(-3.40, 3.40, 9), np.zeros(9), np.full(9, z)], axis=1), r, 'neon', 6, glow=('danger', 3.4), share=0.12)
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
    # Two boards of lamps on it say what it is for.
    for x in (-5.37, -3.07):
        kit.box((x - 0.62, -0.082, -0.015), (x + 0.62, -0.055, 0.195), 'black glass', bevel=0.01, share=0.4)
        kit.words('LOCKDOWN', (x, -0.084, 0.162), BACK, UP, 0.135, 'tech', 'solid', 'white', 1.0, thick=0.008)
    for x in np.arange(-long + 0.35, 0.1, 0.98):
        if min(abs(x + 5.37), abs(x + 3.07)) < 0.70:
            continue
        kit.lathe([(0.095, 0.0), (0.095, 0.025), (0.078, 0.03)], (x, -0.06, 0.09), 'dark metal', 12, axis=(0, -1, 0), share=0.05)
        kit.lathe([(0.078, 0.02), (0.065, 0.05), (0.0, 0.06)], (x, -0.06, 0.09), 'lamp', 12, axis=(0, -1, 0), glow=('danger', 3.0), share=0.12)
    # Where its lengths are bolted together, and the cable that feeds its lamps.
    for x in (-7.45, -1.05):
        kit.box((x - 0.20, -0.075, -0.035), (x + 0.20, 0.075, 0.215), 'steel', bevel=0.012, share=0.2)
        for bx in (-0.14, 0.14):
            for bz in (0.02, 0.16):
                kit.lathe([(0.022, 0.0), (0.018, 0.014), (0.0, 0.018)], (x + bx, -0.075, bz), 'dark metal', 6, axis=(0, -1, 0), share=0.02)
    slack = np.linspace(0, 1, 34)
    kit.tube(np.stack([0.4 - slack * (long + 0.2), 0 * slack + 0.02, 0.235 + 0.022 * np.sin(slack * 60)], axis=1), 0.016, 'rubber', 5, share=0.1)
    for k in range(3):  # the weight that balances it
        kit.box((0.98 + k * 0.075, -0.20, -0.20), (1.04 + k * 0.075, 0.20, 0.36), 'gun metal', bevel=0.012, share=0.15)
    kit.tube([(0.9, 0, 0.08), (1.22, 0, 0.08)], 0.04, 'steel', 8, share=0.05)
    for x in (-6.52, -4.22, -1.92):  # what holds the sign over each lane
        kit.box((x - 0.05, -0.04, 0.18), (x + 0.05, 0.04, 0.60), 'dark metal', bevel=0.01, share=0.2)


def post(kit):
    """What the barrier's arm turns on, and the fork it drops into on the far kerb."""
    kit.box((3.95, -0.30, 0.13), (4.50, 0.30, 0.26), 'rubber', bevel=0.03, share=0.6)
    kit.box((4.02, 0.08, 0.2), (4.42, 0.40, 1.95), 'truck door', bevel=0.06, share=0.9)
    kit.box((4.0, 0.06, 1.62), (4.44, 0.42, 1.76), 'stripes', bevel=0.02, share=0.5)
    kit.lathe([(0.0, -0.34), (0.13, -0.34), (0.16, -0.28), (0.16, 0.12), (0.0, 0.12)], (4.22, 0.0, 1.54), 'steel', 16, axis=(0, 1, 0), share=0.3)
    for k in range(5):
        kit.box((4.09, 0.062, 0.42 + k * 0.05), (4.35, 0.085, 0.45 + k * 0.05), 'dark metal', bevel=0.004, share=0.05)
    optic(kit, (4.22, 0.07, 1.10), 0.155)
    hose(kit, [(4.40, 0.10, 1.30), (4.52, 0.06, 0.95), (4.50, 0.05, 0.50), (4.40, 0.08, 0.30)], 0.032)
    # A ram pushes the arm.
    kit.tube([(4.22, -0.14, 0.40), (4.22, -0.14, 1.02)], 0.050, 'dark metal', 10, share=0.15)
    kit.tube([(4.22, -0.14, 1.0), (4.22, -0.14, 1.46)], 0.028, 'chrome', 10, share=0.1)
    kit.box((-4.30, -0.22, 0.13), (-3.98, 0.22, 0.24), 'rubber', bevel=0.03, share=0.4)
    kit.tube([(-4.14, 0, 0.2), (-4.14, 0, 1.28)], 0.06, 'dark metal', 10, share=0.4)
    for z in (0.42, 0.72, 1.02):
        kit.lathe([(0.064, 0.0), (0.066, 0.01), (0.066, 0.10), (0.064, 0.11)], (-4.14, 0, z), 'reflector', 12, share=0.05)


def deck_plate(p, n, seed):
    """Chequer plate: raised bars, crossed by turns, polished where boards have run over it."""
    x, y = p[:, 0] / 0.085, p[:, 1] / 0.085
    way = (np.floor(x) + np.floor(y)) % 2 > 0
    u, v = x % 1 - 0.5, y % 1 - 0.5
    a, b = np.where(way, u + v, u - v), np.where(way, u - v, u + v)
    bar = smoothstep(0.17, 0.10, np.abs(a)) * smoothstep(0.62, 0.50, np.abs(b))
    out = metal('#39407c', -0.1)(p, n, seed)
    worn = smoothstep(0.62, 0.15, np.abs(p[:, 0])) * (0.4 + 0.6 * fbm(p, 4, 4, 6))
    return blend(out * (0.80 + 0.2 * bar)[:, None], rgb('#c4d2ff'), (0.20 + 0.65 * worn) * bar)


MATERIALS['deck plate'] = (deck_plate, 0.26, 0.45)


def ramp(kit):
    """Ride up it and fly. The one thing on the road in the board's own blue: it helps. A steel deck on two rams, its arrows lit one after the other."""
    side = lambda t: 0.62 * t ** 1.7  # how high it is, `t` of the way up
    ts = np.linspace(0, 1, 9)
    ys, zs = -2.0 + ts * 2.0, 0.03 + side(ts)
    for i in range(8):
        a, b = (ys[i], zs[i]), (ys[i + 1], zs[i + 1])
        kit.quad((-0.98, *a), (0.98, *a), (0.98, *b), (-0.98, *b), 'deck plate', share=1.6, seed=0.3)
        for s in (-1, 1):  # a skirt, open at the high end where the rams stand
            if ys[i] < -0.8:
                corners = [(s * 0.98, a[0], 0), (s * 0.98, b[0], 0), (s * 0.98, *b), (s * 0.98, *a)]
            else:
                corners = [(s * 0.98, a[0], a[1] - 0.10), (s * 0.98, b[0], b[1] - 0.10), (s * 0.98, *b), (s * 0.98, *a)]
            kit.quad(*corners[::s], 'panel', share=0.6)
    kit.quad((0.98, 0, zs[-1] - 0.12), (-0.98, 0, zs[-1] - 0.12), (-0.98, 0, zs[-1]), (0.98, 0, zs[-1]), 'panel', share=0.4)
    kit.box((-0.95, -0.95, 0.0), (0.95, -0.05, 0.06), 'dark metal', bevel=0.012, share=0.4)
    for s in (-1, 1):
        for y0, y1, top in ((-0.60, -0.45, 0.26), (-0.22, -0.12, 0.50)):  # rams: a fat barrel, a bright rod
            kit.tube([(s * 0.86, y0, 0.05), (s * 0.86, (y0 + y1) / 2, top * 0.62)], 0.052, 'gun metal', 10, share=0.1)
            kit.tube([(s * 0.86, (y0 + y1) / 2, top * 0.6), (s * 0.86, y1, top)], 0.028, 'chrome', 10, share=0.06)
        kit.tube([(s * 0.99, y, z + 0.02) for y, z in zip(ys, zs)], 0.036, 'neon', 6, glow=('sign', 2.6), share=0.15)
        for i in (1, 3, 5, 7):
            kit.lathe([(0.030, 0.0), (0.024, 0.010), (0.0, 0.014)], (s * 0.88, ys[i], zs[i]), 'steel', 6, axis=(0, -side(1) * 0.6, 1), share=0.02)
    kit.tube([(-0.99, 0, zs[-1] + 0.02), (0.99, 0, zs[-1] + 0.02)], 0.044, 'neon', 6, glow=('sign', 3.0), share=0.15)
    # Three arrowheads, light running up through them.
    for i, t in enumerate((0.28, 0.54, 0.80)):
        y, z = -2.0 + 2.0 * t, 0.03 + side(t) + 0.035
        back = t - 0.16
        points = [(-0.52, -2.0 + 2.0 * back, 0.065 + side(back)), (0, y, z), (0.52, -2.0 + 2.0 * back, 0.065 + side(back))]
        kit.tube(points, 0.044, 'neon', 6, glow=('white', 2.8), share=0.15, move=moving('chase', (0, 0), i * 0.22))


def snack_box(kit):
    """The thing to catch, 0.5 m tall: a takeaway box with its flaps tucked in, a wire handle, chopsticks in their paper, light round its rim."""
    b, t, h = 0.20, 0.265, 0.46
    v = [(-b, -b, 0), (b, -b, 0), (b, b, 0), (-b, b, 0), (-t, -t, h), (t, -t, h), (t, t, h), (-t, t, h)]
    kit.add(v, [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'box card', share=2.6, seed=0.5)
    top = 0.60
    for s in (-1, 1):  # two flaps lean together, the other two are folded under them
        kit.add([(-t, s * t, h), (t, s * t, h), (0.15, s * 0.035, top), (-0.15, s * 0.035, top)], [(0, 1, 2, 3)[::-s]], 'box card', share=1.0, seed=0.5)
        kit.add([(s * t, -t, h), (s * t, t, h), (s * 0.12, 0.05, top - 0.03), (s * 0.12, -0.05, top - 0.03)], [(0, 1, 2, 3)[::s]], 'box card', share=0.6, seed=0.5)
    kit.box((-0.075, -0.05, top - 0.02), (0.075, 0.05, top + 0.035), 'box card', bevel=0.012, share=0.3, seed=0.5)  # the tab that keeps it shut
    kit.tube([(-t, -t, h), (t, -t, h), (t, t, h), (-t, t, h), (-t, -t, h)], 0.020, 'neon', 5, glow=('snack', 1.6), share=0.2)
    kit.tube(curve([(-t - 0.012, 0, h * 0.86), (-t * 0.98, 0, 0.66), (0, 0, 0.80), (t * 0.98, 0, 0.66), (t + 0.012, 0, h * 0.86)], 15), 0.012, 'steel', 6, share=0.2)
    for s in (-1, 1):  # the wire goes through the card, with a loop
        kit.lathe([(0.026, 0.0), (0.030, 0.008), (0.020, 0.014)], (s * (t - 0.012), 0, h * 0.86), 'steel', 9, axis=(s, 0, -0.14), share=0.03)
    for s in (-0.03, 0.03):
        kit.tube([(0.02 + s, -0.18, 0.44), (0.16 + s * 2, 0.10, 0.92)], [0.014, 0.018], 'red paint', 7, share=0.2)
    kit.tube([(0.065, -0.095, 0.585), (0.115, 0.012, 0.77)], 0.044, 'reflector', 8, share=0.15)


def rain_marks(base):
    surface = MATERIALS[base][0]

    def paint(p, n, seed):
        runs = noise(p * [5, 5, 0.38], 5, 39)
        grit = noise(p, 42, 22)
        stains = smoothstep(0.49, 0.94, runs) * (1 - np.abs(n[:, 2]))
        return surface(p, n, seed) * (1 - 0.32 * stains - 0.09 * grit)[:, None]
    return paint


MATERIALS.update({'aged ' + key: (rain_marks(key), *MATERIALS[key][1:]) for key in ('midnight', 'panel', 'postal', 'white paint')})


def window(kit):
    """Throw it in here: a night kiosk on the kerb, 1.2 m wide, lit mint green, under a moon of its own."""
    kit.box((-0.60, 0.0, 0.15), (0.60, 0.52, 1.04), 'aged midnight', bevel=0.035, share=0.9)
    kit.box((-0.64, -0.03, 0.15), (0.64, 0.55, 0.29), 'dark metal', bevel=0.02, share=0.4)
    for x in np.linspace(-0.48, 0.48, 7):  # a boarded front
        kit.box((x - 0.062, -0.022, 0.34), (x + 0.062, 0.0, 0.97), 'aged midnight', bevel=0.012, skip='Y', share=0.5)
    for x, z, size in ((-0.36, 0.78, 0.13), (0.02, 0.56, 0.17), (0.38, 0.80, 0.11), (-0.22, 0.42, 0.08), (0.30, 0.46, 0.09)):
        slab(kit, star(size), vec(x, -0.05, z), 0.025, 'dough', glow=('white', 0.5), share=0.15)
    kit.box((-0.72, -0.24, 1.04), (0.72, 0.52, 1.11), 'aged white paint', bevel=0.02, share=0.8)
    kit.tube([(-0.72, -0.25, 1.075), (0.72, -0.25, 1.075)], 0.022, 'neon', 6, glow=('door', 3.0), share=0.15)
    # The room behind it: one glowing wall, and shelves of nothing much.
    kit.quad((-0.55, 0.48, 1.11), (0.55, 0.48, 1.11), (0.55, 0.48, 2.42), (-0.55, 0.48, 2.42), 'lamp', glow=('door', 0.55), share=0.6)
    for s in (-1, 1):
        kit.box((s * 0.60 - 0.06, 0.0, 1.11), (s * 0.60 + 0.06, 0.52, 2.44), 'aged midnight', bevel=0.02, share=0.6)
        lantern(kit, (s * 0.76, -0.16, 2.12), 0.13, 'door', 1.5)
    kit.box((-0.70, -0.06, 2.42), (0.70, 0.56, 2.56), 'aged midnight', bevel=0.03, share=0.6)
    turns = np.linspace(0, math.pi, 13)
    for out, size, power in ((0.0, 0.032, 3.2), (0.10, 0.020, 2.0)):
        arch = [(-0.53 - out, -0.03, 1.13)] + [(-math.cos(a) * (0.53 + out), -0.03, 2.10 + out + math.sin(a) * 0.26) for a in turns] + [(0.53 + out, -0.03, 1.13)]
        kit.tube(arch, size, 'neon', 6, glow=('door', power), share=0.2)
    kit.quad((-0.56, -0.012, 2.12), (0.56, -0.012, 2.12), (0.56, -0.012, 2.44), (-0.56, -0.012, 2.44), 'aged midnight', share=0.3)
    # Its awning, turned from the shops' way of facing to this one's.
    kept = kit.move.copy()
    kit.move = kept @ np.array([[0, -1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]])
    shade_over(kit, -0.74, 0.74, 2.60, 0.46, 'mint awning', 0.20)
    kit.move = kept
    kit.tube([(0, 0.20, 2.5), (0, 0.20, 2.70)], 0.05, 'aged panel', 8, share=0.1)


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
    kit.lathe([(0.0, -0.02), (0.50, -0.02), (0.50, 0.03), (0.0, 0.03)], middle + vec(0.20, 0.03, 0.12), 'aged midnight', 30, axis=TOWARD, share=0.5)  # the dark of the night in its arms
    neon_paw(kit, middle + vec(0.19, 0.0, 0.10), 0.76)


def noodle_porcelain(p, n, seed):
    """Glazed indigo ramen porcelain with fine crackle crazing and subtle steam-sheen variation."""
    crackle = smoothstep(0.08, 0.01, np.abs(noise(p, 24.0, 3) - 0.5))
    rim_wear = smoothstep(3.26, 3.40, p[:, 2]) * 0.25
    base = plain('#261c4e', 0.08, 0.05)(p, n, seed)
    return blend(blend(base, rgb('#4d427d'), 0.45 * crackle), rgb('#52487a'), rim_wear)


def weathered_mint(p, n, seed):
    """Rain-streaked stall enamel with subtle lower-edge splash darkening and panel wear."""
    streak = smoothstep(0.55, 0.85, noise(p * np.array([6.0, 6.0, 0.9]), 4.5, 4))
    splash = 1.0 - 0.34 * smoothstep(0.45, 0.05, p[:, 2])
    return metal('#1e8a70', 0.04)(p, n, seed) * ((1.0 - 0.14 * streak) * splash)[:, None]


def tea_cup_wall(p, n, seed):
    """Chilled taro milk-tea cup with brown-sugar syrup swirls and beaded cold condensation."""
    swirl = smoothstep(0.58, 0.78, noise(p * np.array([1.2, 1.2, 0.7]), 4.5, 5)) * smoothstep(1.85, 0.55, p[:, 2])
    drops = smoothstep(0.76, 0.86, noise(p, 36.0, 2))
    base = blend(plain('#b69bf5', 0.07, 0.04)(p, n, seed), rgb('#6f4a8e'), 0.46 * swirl)
    return blend(base, rgb('#ebe4ff'), 0.38 * drops)


def lantern_washi(p, n, seed):
    """Handmade mulberry paper with delicate organic fibers and damp weather darkening near the foot."""
    fibre = 0.86 + 0.28 * noise(p, 26.0, 6)
    streak = smoothstep(0.60, 0.82, noise(p * np.array([1.0, 8.0, 4.0]), 9.0, 3))
    damp = 1.0 - 0.24 * smoothstep(1.05, 0.65, p[:, 2])
    base = plain('#b5648d', 0.09, 0.05)(p, n, seed)
    return blend(base, rgb('#e0a6c2'), 0.26 * streak) * (fibre * damp)[:, None]


def mossy_timber(p, n, seed):
    """Weathered cedar planks with damp groove seams and soft rain-aged darkening."""
    base = wood('#754c42')(p, n, seed)
    seam = smoothstep(0.92, 0.99, np.abs((p[:, 0] / 0.18) % 1 - 0.5) * 2)
    damp = 1.0 - 0.30 * smoothstep(1.35, 0.96, p[:, 2])
    moss = smoothstep(0.64, 0.80, noise(p, 8.5, 5)) * smoothstep(1.45, 0.98, p[:, 2])
    return blend(base * ((1.0 - 0.45 * seam) * damp)[:, None], rgb('#2e6c52'), 0.42 * moss)


def mossy_bark(p, n, seed):
    """Deeply furrowed tree bark tucked with damp green moss along root crevices."""
    base = bark(p, n, seed)
    moss = smoothstep(0.54, 0.72, noise(p, 7.0, 8)) * smoothstep(0.95, 0.12, p[:, 2]) * smoothstep(-0.1, 0.5, n[:, 2] + 0.4)
    return blend(base, rgb('#2a7c58'), 0.62 * moss)


def aged_shingle(p, n, seed):
    """Weathered roof shingles with rain runoff streaks and moss along the shaded laps."""
    base = shingles(p, n, seed)
    moss = smoothstep(0.62, 0.80, noise(p, 9.5, 4)) * smoothstep(3.4, 2.2, p[:, 2])
    return blend(base, rgb('#1c6048'), 0.45 * moss)


MATERIALS.update({
    'noodle porcelain': (noodle_porcelain, 0.16, 0.06), 'weathered mint': (weathered_mint, 0.34, 0.18),
    'tea cup wall': (tea_cup_wall, 0.20, 0.02), 'lantern washi': (lantern_washi, 0.72, 0),
    'mossy timber': (mossy_timber, 0.64, 0), 'mossy bark': (mossy_bark, 0.84, 0),
    'aged shingle': (aged_shingle, 0.38, 0.04),
})


def noodle_sign(kit):
    """Chopsticks that lift a bunch of noodles out of the bowl, the paw being on the bowl itself."""
    for lift, y in ((0.0, -0.06), (0.10, 0.08)):
        kit.tube([(-0.16, y, 0.40 + lift), (0.86, y, 0.78 + lift)], [0.024, 0.040], 'plum', 8, share=0.3)
        kit.tube([(0.70, y, 0.72 + lift), (0.80, y, 0.757 + lift)], 0.043, 'weathered mint', 8, share=0.1)
    for i in range(7):
        x = -0.12 + 0.075 * i
        top = 0.43 + 0.028 * i
        kit.tube(curve([(x, -0.09, -0.35), (x + 0.03, -0.10, 0.10), (x - 0.02, -0.09, top), (x, 0.0, top + 0.09), (x + 0.02, 0.10, top), (x - 0.02, 0.11, -0.35)], 14), 0.034, 'flour dough', 6, share=0.3)


def log_sign(kit):
    """A slice of a log on two ropes."""
    middle = vec(0, 0, -0.62)
    for s in (-1, 1):
        kit.tube([(s * 0.02, 0, 0.0), (s * 0.33, 0, -0.30)], 0.020, 'steamer hoop', 6, share=0.1)
    kit.lathe([(0.0, -0.05), (0.45, -0.05), (0.47, -0.035)], middle, 'log end', 30, axis=TOWARD, share=0.9)
    kit.lathe([(0.0, -0.06), (0.47, -0.06), (0.52, -0.03), (0.52, 0.03), (0.47, 0.05), (0.45, 0.05)], middle, 'mossy bark', 22, axis=TOWARD, share=0.5)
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
        blob(kit, vec(x, -0.02, 0.06), 0.18, 0.18, 0.11, 'flour dough', 14, share=0.2)


PAW_PIXELS = ('..XX.XX..', '..XX.XX..', 'XX.....XX', 'XX.XXX.XX', '..XXXXX..', '.XXXXXXX.', '.XXX.XXX.')


def pixel_sign(kit):
    """A lamp board on the arcade machine: the paw in big square dots."""
    kit.box((-0.70, -0.06, 0.06), (0.70, 0.12, 1.02), 'aged panel', bevel=0.03, share=0.6)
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
    """The upper half of the great paper lantern, the paw shining through fibrous washi paper."""
    profile = [(0.86, 0.0), (0.84, 0.28), (0.74, 0.70), (0.57, 1.00), (0.38, 1.14), (0.0, 1.14)]
    kit.lathe([(0.0, 0.0), (0.86, 0.0)], (0, 0, 0), 'lantern washi', 32, share=0.3)
    flat = kit.move.copy()
    kit.move = flat @ np.diag([1.0, 0.59, 1.0, 1.0])
    kit.lathe(profile, (0, 0, 0), 'lantern washi', 32, share=1.2)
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
    kit.box((-0.345, -0.045, -0.745), (0.345, -0.02, -0.155), 'aged panel', bevel=0.01, share=0.4)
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
    kit.box(middle + vec(-0.39, -0.02, -0.43), middle + vec(0.39, 0.01, 0.43), 'aged panel', bevel=0.008, share=0.5)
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
    """A noodle stall under its own glazed porcelain bowl."""
    stand_hatch(kit)
    kit.box((-0.68, -0.11, 0), (0.68, 0.58, 1.04), 'weathered mint', bevel=0.04)
    for x in np.linspace(-0.55, 0.55, 6):
        kit.box((x - 0.091, -0.15, 0.10), (x + 0.091, -0.10, 0.95), 'plum', bevel=0.015, share=0.45)
    for s in (-1, 1):
        kit.box((s * 0.705 - 0.055, -0.16, 0), (s * 0.705 + 0.055, 0.12, 2.47), 'cast iron', bevel=0.018)
        kit.box((s * 0.73 - 0.09, -0.263, 1.79), (s * 0.73 + 0.09, -0.225, 2.47), 'weathered mint', bevel=0.014)
        for z in (1.88, 1.97):
            kit.box((s * 0.73 - 0.087, -0.27, z), (s * 0.73 + 0.087, -0.26, z + 0.032), 'white paint')
    kit.box((-0.93, -0.31, 2.435), (0.93, 0.65, 2.52), 'cast iron', bevel=0.02)
    for i in range(7):
        x = (i - 3) * 0.25
        kit.box((x - 0.115, -0.33, 2.31), (x + 0.115, -0.29, 2.47), 'weathered mint' if i % 2 else 'white paint', bevel=0.015)
    # Crackled porcelain foot, flared bowl and raised lip.
    stand_turn(kit, [(0.36, 2.51), (0.38, 2.60), (0.62, 2.66), (0.82, 2.84), (0.93, 3.12), (0.95, 3.38), (0.91, 3.40), (0.0, 3.38)], 'noodle porcelain')
    stand_turn(kit, [(0.93, 3.28), (0.975, 3.30), (0.975, 3.40), (0.90, 3.43)], 'flour dough')
    stand_turn(kit, [(0.36, 2.50), (0.40, 2.52), (0.41, 2.60), (0.38, 2.62)], 'flour dough')
    for i in range(5):
        kit.tube([(x, -0.12 + i * 0.13, 3.40 + 0.10 * (1 - (x / 0.79) ** 2) + 0.047 * math.sin(16 * x + i * 2)) for x in np.linspace(-0.77, 0.77, 23)], 0.044, 'flour dough', 6, share=0.38)
    # Half an egg and a slice of fish cake lean on the rim.
    blob(kit, (-0.60, -0.10, 3.47), 0.19, 0.09, 0.17, 'white paint', 18, share=0.3)
    blob(kit, (-0.60, -0.18, 3.48), 0.095, 0.04, 0.085, 'beak', 14, share=0.1)
    kit.lathe([(0.0, -0.03), (0.17, -0.03), (0.18, 0.0), (0.17, 0.03), (0.0, 0.03)], (-0.28, -0.13, 3.52), 'white paint', 16, axis=TOWARD, share=0.2)
    kit.tube([(-0.28 + math.cos(a) * a * 0.012, -0.17, 3.52 + math.sin(a) * a * 0.012) for a in np.linspace(1.5, 11, 24)], 0.013, 'lilac', 5, share=0.06)
    neon_paw(kit, (0, -0.42, 3.00), 0.80)


def stand_tea(kit):
    """A chilled cup of bubble tea, as big as a hut."""
    stand_hatch(kit)
    stand_turn(kit, [(0.52, 0), (0.60, 0.06), (0.708, 1.11)], 'tea cup wall', 0.645)
    stand_sides(kit, [(0.708, 1.11), (0.83, 2.33)], 'tea cup wall', 0.645)
    stand_turn(kit, [(0.83, 2.33), (0.842, 2.48), (0.0, 2.48)], 'tea cup wall', 0.645)
    # Boba suspended in a band of milk.
    stand_turn(kit, [(0.60, 0.075), (0.679, 0.76), (0.664, 0.8)], 'flour dough', 0.65)
    for i in range(2):
        for a in np.linspace(-1.42, 1.42, 7) + 0.16 * i:
            r = 0.595 + 0.028 * i
            kit.ball((r * math.sin(a), 0.18 - r * 0.65 * math.cos(a), 0.25 + i * 0.265 + 0.039 * math.sin(6 * a)), 0.123, 'wasp band', 9, share=0.65)
    stand_turn(kit, [(0.81, 2.44), (0.915, 2.44), (0.925, 2.57), (0.84, 2.62), (0.76, 2.64), (0.71, 2.73), (0, 2.73)], 'white paint', 0.60)
    stand_turn(kit, [(0.92, 2.47), (0.932, 2.49), (0.932, 2.55), (0.91, 2.56)], 'weathered mint', 0.60)
    end = vec(0.78, 0.08, 3.86)
    direction = vec(0.37, 0, 1.2)
    kit.lathe([(0.135, 0), (0.135, 1.25), (0.103, 1.25), (0.103, 1.11)], end - direction / np.linalg.norm(direction) * 1.25, 'plum', 16, axis=direction)
    kit.lathe([(0.105, 0), (0, 0)], end - vec(0.01, 0, 0.03), 'cast iron', 16, axis=direction)


def stand_lantern(kit):
    """A washi-paper lantern on a weathered cast-iron foot, bamboo hoops and all."""
    stand_hatch(kit)
    stand_turn(kit, [(0.52, 0), (0.55, 0.075), (0.48, 0.16), (0.21, 0.2), (0.21, 0.57), (0.50, 0.60), (0.53, 0.71), (0.0, 0.71)], 'cast iron')
    lower = [(0.43, 0.67), (0.599, 0.80), (0.75, 1.11)]
    middle = [(0.75, 1.11), (0.89, 1.46), (0.91, 1.71), (0.89, 2.03), (0.86, 2.36)]
    stand_turn(kit, lower, 'lantern washi', 0.59)
    stand_sides(kit, middle, 'lantern washi', 0.59)
    # Bent bamboo laths and horizontal hoops stop at the window.
    profile = lower[:-1] + middle
    for z in np.linspace(0.81, 2.21, 8):
        r = np.interp(z, [v[1] for v in profile], [v[0] for v in profile])
        cut = math.asin(0.58 / r) if 1.08 < z < 2.33 else 0
        kit.tube([(r * math.sin(a), 0.18 - 0.59 * r * math.cos(a), z) for a in np.linspace(cut, math.tau - cut, 19)], 0.019, 'plum', 4, share=0.22)
    for s in (-1, 1):
        for angle in (0.96, 1.72):
            kit.tube([(s * r * math.sin(angle), 0.18 - 0.59 * r * math.cos(angle), z) for r, z in profile], 0.029, 'cast iron', 6)
        # Silk knots with flared tassels.
        x = s * 0.55
        kit.tube([(x, -0.07, 1.02), (x, -0.07, 0.53)], 0.027, 'weathered mint', 6)
        kit.ball((x, -0.07, 0.57), 0.082, 'flour dough', 9)
        kit.lathe([(0.12, 0.145), (0.128, 0.19), (0.082, 0.44), (0.036, 0.534)], (x, -0.07, 0), 'weathered mint', 12)


def stand_post(kit):
    """A round old letter box."""
    stand_hatch(kit)
    stand_turn(kit, [(0.78, 0), (0.82, 0.07), (0.82, 0.19), (0.755, 0.26)], 'aged panel')
    stand_turn(kit, [(0.744, 0.23), (0.744, 1.11)], 'aged postal')
    stand_sides(kit, [(0.744, 1.11), (0.744, 2.33)], 'aged postal', 0.62)
    stand_turn(kit, [(0.744, 2.33), (0.744, 2.78), (0.86, 2.82), (0.86, 2.94), (0.77, 2.97)], 'aged postal', 0.56)
    stand_turn(kit, [(0.88, 2.88), (0.88, 2.94), (0.78, 2.97)], 'aged white paint', 0.56)
    stand_turn(kit, [(0.78, 2.94), (0.72, 3.04), (0.52, 3.13), (0.26, 3.18), (0, 3.19)], 'aged postal')
    # Recessed letter slot with a rain hood.
    kit.box((-0.469, -0.326, 2.411), (0.469, -0.014, 2.672), 'aged white paint', bevel=0.035)
    kit.box((-0.397, -0.346, 2.465), (0.397, -0.316, 2.61), 'aged panel', bevel=0.022)
    kit.box((-0.49, -0.424, 2.62), (0.49, -0.07, 2.69), 'mint paint', bevel=0.021)
    kit.box((-0.465, -0.311, 0.255), (0.465, 0, 1.02), 'aged panel', bevel=0.044)
    kit.box((-0.422, -0.329, 0.302), (0.422, -0.285, 0.972), 'mint paint', bevel=0.018)
    for z in (0.43, 0.83):
        kit.box((-0.47, -0.36, z - 0.05), (-0.36, -0.28, z + 0.05), 'aged panel', bevel=0.015)
    kit.tube([(0.31, -0.30, 0.52), (0.31, -0.404, 0.54), (0.31, -0.404, 0.73), (0.31, -0.30, 0.75)], 0.033, 'aged panel', 8)
    kit.box((-0.316, -0.347, 0.46), (0.186, -0.321, 0.81), 'dough', bevel=0.012)
    kit.tube([(-0.303, -0.352, 0.788), (-0.065, -0.352, 0.602), (0.173, -0.352, 0.788)], 0.022, 'mint gloss', 6)


def stand_nest(kit):
    """A weathered bird house on a mossy tree stump, its round door just wide enough for two wings."""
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
    kit.add(ring(r, y) + ring(0, y), [face[::-1] for face in around], 'mossy timber', share=1.0)
    kit.add(ring(r, y) + ring(r, 0.48), around, 'mossy timber', share=0.5)
    kit.add(ring(0, y) + ring(0, 0.56), [face[::-1] for face in around], 'mossy timber', share=0.5)
    kit.quad((-0.60, 0.48, 1.05), (0.60, 0.48, 1.05), (0.60, 0.48, 2.34), (-0.60, 0.48, 2.34), 'lamp', glow=('door', 0.55), share=0.6)
    circle = np.linspace(0, math.tau, 37)
    for q, thick, power in ((0.605, 0.034, 3.2), (0.70, 0.018, 1.8)):
        kit.tube([middle + vec(math.cos(a) * q, y - 0.03, math.sin(a) * q) for a in circle], thick, 'neon', 7, glow=('door', power), share=0.2)
    kit.box((-0.46, -0.245, 1.03), (0.46, -0.08, 1.105), 'white paint', bevel=0.02, share=0.4)
    kit.tube([(0, -0.12, 0.86), (0, -0.40, 0.86)], 0.036, 'white paint', 9, share=0.2)
    kit.ball((0, -0.41, 0.86), 0.052, 'lilac', 10, share=0.1)
    # The roof: rows of mossy shingles, each over the one below it.
    low, top = vec(0.95, 0, 2.16), vec(0.0, 0, 3.80)
    lean = vec(top[2] - low[2], 0, low[0] - top[0]) / np.linalg.norm(top - low)
    for s in (-1, 1):
        flip = np.array([s, 1, 1])
        for i in range(5):
            a, b = low + (top - low) * i / 5, low + (top - low) * min(1, (i + 1.12) / 5)
            block = [(q + lean * h + vec(0, d, 0)) * flip for d in (-0.34, 0.70) for q, h in ((a, 0.0), (b, 0.0), (b, 0.055), (a, 0.095))]
            faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
            kit.add(block, [face[::s] for face in faces], 'aged shingle', share=0.7)
        kit.tube([(q + lean * 0.05 + vec(0, -0.36, 0)) * flip for q in (low, top)], 0.026, 'neon', 6, glow=('door', 2.4), share=0.2)
    kit.lathe([(0.52, 0.0), (0.40, 0.10), (0.31, 0.34), (0.29, 0.70), (0.40, 0.96), (0.0, 0.98)], (0, 0.18, 0), 'mossy bark', 18, share=0.9)
    for a in (0.5, 1.7, 2.7, 3.9, 5.5):
        out = vec(math.cos(a), math.sin(a) * 0.7, 0)
        kit.tube([vec(0, 0.18, 0.30) + out * 0.24, vec(0, 0.18, 0.12) + out * 0.44, vec(0, 0.18, 0.03) + out * 0.66], [0.11, 0.09, 0.03], 'mossy bark', 8, share=0.3)
    for s in (-1, 1):
        kit.tube(curve([(s * 0.20, 0.12, 0.45), (s * 0.50, 0.08, 0.55), (s * 0.68, 0.04, 0.76)], 7), np.linspace(0.075, 0.035, 7), 'mossy bark', 8, share=0.2)
        for x, y_, z, q in ((0.70, 0.02, 0.78, 0.19), (0.56, -0.10, 0.62, 0.15), (0.78, 0.14, 0.60, 0.14)):
            blob(kit, (s * x, y_, z), q, q, q * 0.82, 'leafage', 14, share=0.4)


OWL_PIXELS = ('X.......X', 'XX.....XX', 'XXXXXXXXX', 'X..XXX..X', 'X.oXXXo.X', 'XXXX.XXXX', '.XXXXXXX.', '..X...X..')


def stand_arcade(kit):
    """An arcade machine with somebody living in the screen."""
    stand_hatch(kit)
    kit.box((-0.72, -0.06, 0.0), (0.72, 0.56, 1.02), 'aged panel', bevel=0.02, share=0.9)
    side = [(0.60, 0.0), (-0.12, 0.0), (-0.12, 0.76), (-0.42, 0.92), (-0.43, 1.02), (-0.25, 1.14), (-0.17, 2.36), (-0.36, 2.60), (-0.36, 2.88), (0.60, 2.88)]
    n = len(side)
    for s in (-1, 1):
        x0, x1 = s * 0.71, s * 0.81
        around = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n)), *[face[::-1] for face in around]]
        kit.add([(x0, y, z) for y, z in side] + [(x1, y, z) for y, z in side], [face[::-s] for face in faces], 'ink', share=1.0)
        kit.tube([(s * 0.76, y - 0.018, z) for y, z in side[1:9]], 0.026, 'neon', 6, glow=('door', 2.8), share=0.2)
        for i in range(3):  # stripes down its flank
            kit.tube([(s * 0.815, y, z) for y, z in ((0.52 - 0.16 * i, 2.70), (0.52 - 0.16 * i, 1.5), (0.40 - 0.16 * i, 0.95))], 0.030, 'mint gloss' if i % 2 else 'aged white paint', 6, share=0.2)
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
    kit.lathe([(0.075, 0.0), (0.07, 0.025), (0.0, 0.03)], (-0.42, -0.34, 1.035), 'aged panel', 14, axis=(0, -0.5, 1), share=0.1)
    kit.tube([(-0.42, -0.34, 1.03), (-0.45, -0.37, 1.20)], 0.018, 'steel', 7, share=0.1)
    kit.ball((-0.455, -0.375, 1.24), 0.068, 'lilac', 14, share=0.2)
    for i in range(4):
        kit.lathe([(0.052, -0.01), (0.050, 0.02), (0.035, 0.032), (0.0, 0.035)], (0.16 + 0.135 * i, -0.33 - 0.03 * (i % 2), 1.045 - 0.018 * (i % 2)), 'lamp', 12, axis=(0, -0.5, 1), glow=('door' if i % 2 else 'white', 1.5), share=0.1)
    # The header, with the sign standing on it.
    kit.box((-0.72, -0.32, 2.46), (0.72, 0.58, 2.88), 'aged panel', bevel=0.02, share=0.6)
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
        kit.box((-0.93 + 0.08 * i, -0.40 + 0.08 * i, z), (0.93 - 0.08 * i, 0.72 - 0.06 * i, z + 0.10), 'aged panel', bevel=0.02, share=0.4)
    kit.box((-0.70, -0.08, 0.20), (0.70, 0.55, 1.03), 'aged white paint', bevel=0.02, share=0.8)
    for x0, x1, z0, z1 in ((-0.62, 0.62, 0.30, 0.36), (-0.62, 0.62, 0.90, 0.96), (-0.44, 0.44, 0.44, 0.49), (-0.44, 0.44, 0.77, 0.82), (-0.62, -0.56, 0.36, 0.90), (0.56, 0.62, 0.36, 0.90), (-0.30, -0.25, 0.36, 0.90), (0.25, 0.30, 0.36, 0.90), (-0.44, -0.39, 0.49, 0.77), (0.39, 0.44, 0.49, 0.77)):
        kit.box((x0, -0.125, z0), (x1, -0.07, z1), 'mint gloss', bevel=0.01, share=0.2)  # a lattice
    for s in (-1, 1):
        for y in (-0.24, 0.60):
            kit.tube([(s * 0.77, y, 0.20), (s * 0.77, y, 2.46)], 0.058, 'plum', 12, share=0.4)
            kit.lathe([(0.085, 0.0), (0.09, 0.05), (0.06, 0.09)], (s * 0.77, y, 0.20), 'aged white paint', 12, share=0.1)
        lantern(kit, (s * 0.84, -0.33, 2.06), 0.105, 'door', 1.7)
    tiled_roof(kit, 0.17, 0.90, 0.56, 2.44, 0.36, 0.13, 0.46)
    kit.box((-0.40, -0.09, 2.72), (0.40, 0.43, 3.30), 'aged white paint', bevel=0.02, share=0.5)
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


def holo_bowl(kit):
    """Pictures of light over the roofs, a metre to each side; the game draws only their outline (see HOLO in game/src/shaders.js)."""
    kit.lathe([(0.0, -0.75), (0.38, -0.75), (0.42, -0.66), (0.78, -0.30), (0.98, 0.12), (1.0, 0.20), (0.92, 0.20)], (0, 0, 0), 'white paint', 32)
    turn = np.linspace(0, 1, 11)
    for k in range(9):
        a = k * 0.70
        kit.tube(np.stack([np.cos(a + turn * 3) * (0.25 + 0.5 * turn), np.sin(a + turn * 3) * (0.25 + 0.5 * turn), 0.26 + 0.07 * np.sin(turn * 9 + k)], axis=1), 0.055, 'dough', 6)
    for s in (-0.10, 0.10):
        kit.tube([(0.15 + s, 0.1, 0.25), (0.75 + s * 2.2, 0.3, 1.45)], [0.035, 0.05], 'dark wood', 7)
    blob(kit, (-0.35, -0.35, 0.34), 0.26, 0.2, 0.12, 'dough', 14)


def holo_cup(kit):
    kit.lathe([(0.0, -1.0), (0.50, -1.0), (0.54, -0.95), (0.74, 0.62), (0.80, 0.66), (0.80, 0.76), (0.72, 0.78), (0.58, 1.02), (0.0, 1.12)], (0, 0, 0), 'white paint', 30)
    kit.tube([(0.05, 0, 1.0), (0.32, 0.05, 1.75)], 0.09, 'white paint', 9)
    for k in range(13):
        a, far = k * 2.4, 0.12 + 0.30 * (k % 3) / 2
        kit.ball((math.cos(a) * far, math.sin(a) * far, -0.84 + 0.10 * (k % 4)), 0.10, 'white paint', 9)


def holo_pup(kit):
    """The courier himself, goggles up."""
    blob(kit, (0, 0, 0), 0.92, 0.82, 0.78, 'white paint', 30)
    blob(kit, (0, -0.72, -0.24), 0.36, 0.34, 0.26, 'white paint', 20)
    kit.ball((0, -1.06, -0.12), 0.11, 'white paint', 12)
    kit.tube(curve([(-0.26, -0.90, -0.42), (-0.12, -1.0, -0.50), (0, -1.02, -0.42), (0.12, -1.0, -0.50), (0.26, -0.90, -0.42)], 13), 0.025, 'white paint', 6)
    for s in (-1, 1):
        kit.tube([(s * 0.52, 0.02, 0.50), (s * 0.68, 0.0, 0.92), (s * 0.80, -0.03, 1.28)], [0.32, 0.20, 0.02], 'white paint', 12)
        kit.tube([(s * 0.36 + math.cos(a) * 0.13, -0.80 + 0.12 * abs(math.cos(a)), 0.06 + math.sin(a) * 0.12) for a in np.linspace(0.2, math.pi - 0.2, 9)], 0.032, 'white paint', 6)
        kit.lathe([(0.0, 0.10), (0.20, 0.09), (0.26, 0.04), (0.26, -0.06), (0.21, -0.08)], (s * 0.30, -0.66, 0.50), 'white paint', 20, axis=(s * 0.2, -1, 0.55))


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


def gate_name(text, emblem, top=5.83, size=0.80, *how, **more):
    """emblem: what stands on the roof of the gate, drawn in a box one unit wide."""
    def draw(kit):
        kit.words(text, (0, -0.17, top), BACK, UP, size, *how, **more)
        at = vec(0, -0.20, 7.28)
        rim = [(math.cos(a) * 0.62, math.sin(a) * 0.62) for a in np.radians(np.arange(22.5, 382.6, 45))]
        kit.add([at + BACK * a + UP * b + vec(0, 0.05, 0) for a, b in rim[:8]], [tuple(range(8))], 'panel', normals=np.tile(vec(0, -1, 0), (8, 1)), share=0.3)
        outline(kit, rim, at, BACK, 1.0, 'trim', 1.6, 0.034)
        emblem(kit, at, BACK, 0.90)
    return draw


def lantern_emblem(kit, at, right, size):
    outline(kit, [(math.cos(a) * 0.32, math.sin(a) * 0.24) for a in np.linspace(0, math.tau, 17)], at, right, size, 'sign', 1.6, 0.034)
    outline(kit, [(math.cos(a) * 0.13, math.sin(a) * 0.24) for a in np.linspace(0, math.tau, 13)], at, right, size, 'sign', 1.2, 0.022)
    for s in (-1, 1):
        outline(kit, [(-0.14, s * 0.27), (0.14, s * 0.27)], at, right, size, 'white', 1.4, 0.034)
    for x in (-0.07, 0.0, 0.07):
        outline(kit, [(x, -0.30), (x, -0.45)], at, right, size, 'white', 1.2, 0.018)


def docks_emblem(kit, at, right, size):
    """An anchor whose arms are a bowl."""
    outline(kit, [(math.cos(a) * 0.36, math.sin(a) * 0.40) for a in np.linspace(math.pi, math.tau, 13)], at, right, size, 'sign', 1.6, 0.034, closed=True)
    outline(kit, [(0, -0.22), (0, 0.26)], at, right, size, 'white', 1.4, 0.034)
    outline(kit, [(-0.16, 0.18), (0.16, 0.18)], at, right, size, 'white', 1.4, 0.034)
    outline(kit, [(math.cos(a) * 0.08, 0.35 + math.sin(a) * 0.08) for a in np.linspace(0, math.tau, 9)], at, right, size, 'white', 1.4, 0.028)


def hill_emblem(kit, at, right, size):
    """A hill of steps with a flag on it, as an old game draws one."""
    outline(kit, [(-0.46, -0.32), (-0.30, -0.32), (-0.30, -0.14), (-0.14, -0.14), (-0.14, 0.04), (0.14, 0.04), (0.14, -0.14), (0.30, -0.14), (0.30, -0.32), (0.46, -0.32)], at, right, size, 'sign', 1.6, 0.034)
    outline(kit, [(0, 0.06), (0, 0.42), (0.24, 0.32), (0, 0.22)], at, right, size, 'white', 1.4, 0.030)


def sunrise_emblem(kit, at, right, size):
    outline(kit, [(math.cos(a) * 0.24, math.sin(a) * 0.24 - 0.12) for a in np.linspace(0, math.pi, 11)], at, right, size, 'sign', 1.6, 0.038)
    for a in np.radians([18, 54, 90, 126, 162]):
        outline(kit, [(math.cos(a) * r, math.sin(a) * r - 0.12) for r in (0.33, 0.46)], at, right, size, 'white', 1.4, 0.030)
    for y, wide in ((-0.14, 0.44), (-0.24, 0.30), (-0.34, 0.16)):
        outline(kit, [(-wide, y), (wide, y)], at, right, size, 'sign', 1.4, 0.028)


def sprint_emblem(kit, at, right, size):
    outline(kit, [(0.12, 0.44), (-0.24, -0.04), (-0.02, -0.04), (-0.12, -0.44), (0.24, 0.06), (0.02, 0.06), (0.12, 0.44)], at, right, size, 'sign', 1.6, 0.038)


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
    gate_name('Lantern Row', lantern_emblem, 5.90, 0.92, 'hand', slot='trim', power=2.6, second='sign'),
    gate_name('NOODLE DOCKS', docks_emblem, 5.80, 0.74, 'stencil', 'solid', 'trim', 1.3),
    gate_name('ARCADE HILL', hill_emblem, 5.82, 0.80, 'lamps', 'solid', 'trim', 1.4, gap=1.8),
    gate_name('SUNRISE LINE', sunrise_emblem, 5.82, 0.78, 'sunset', 'solid', 'trim', 1.3),
    gate_name('FINAL SPRINT', sprint_emblem, 5.82, 0.78, 'rush', 'both', 'trim', 1.2),
    finish,
]
# What stands in the street: its name in the game, who builds it, whose light falls on its dark sides, and how much of the picture it deserves.
MATERIALS.update({
    'berry': (plain('#ff5ad8', 0.05, 0.02), 0.2, 0.14),
    'raspberry': (plain('#b11970', 0.06, 0.02), 0.34, 0),
    'vanilla': (plain('#fff3df', 0.05, 0.04), 0.46, 0),
    'custard': (plain('#ffcc49', 0.10, 0.04), 0.48, 0),
    'crust': (plain('#ef8122', 0.12, 0.04), 0.39, 0),
})


def stamp_paw(kit, x, depth, z, radius, mat, **rest):
    """Press the same five pads into both faces, with the toes fanning out."""
    for side in (-1, 1):
        for dx, dz, w, h in [(0, -0.33, 0.66, 0.47), (-0.73, 0.17, 0.22, 0.30), (0.73, 0.17, 0.22, 0.30), (-0.27, 0.55, 0.23, 0.32), (0.27, 0.55, 0.23, 0.32)]:
            points = []
            for a in np.arange(9) * math.tau / 9:
                rise = h * math.sin(a)
                points.append((x + radius * (dx + w * math.cos(a) + dx * rise * 0.38), side * depth, z + radius * (dz + rise)))
            kit.add(points, [tuple(range(9))[::-side]], mat, share=0.22, **rest)


def power_magnet(kit):
    arc = [(0.365 * math.sin(a), 0, -0.065 - 0.365 * math.cos(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 17)]
    path = [(-0.365, 0, 0.31), *arc, (0.365, 0, 0.31)]
    kit.tube(path, 0.178, 'berry', 12, glow=('sign', 0.49))
    for side in (-1, 1):
        kit.tube([(x, side * 0.17, z) for x, _, z in path], 0.026, 'neon', 5, glow=('sign', 1.85), share=0.12)
        x = side * 0.365
        kit.lathe([(0.16, -0.19), (0.211, -0.15), (0.225, 0), (0.211, 0.15), (0.16, 0.19)], (x, 0, 0.35), 'vanilla', 16, axis=TOWARD)
        for face in (-1, 1):
            kit.lathe([(0.167, 0.188), (0.16, 0.196), (0, 0.196)], (x, 0, 0.35), 'vanilla', 16, axis=(0, face, 0))
        stamp_paw(kit, x, 0.198, 0.35, 0.174, 'raspberry')


def power_shield(kit):
    kit.lathe([(0.49, -0.125), (0.56, -0.11), (0.578, 0), (0.56, 0.11), (0.49, 0.125)], (0, 0, 0), 'bamboo hoop', 32, axis=TOWARD)
    kit.lathe([(0.57, -0.034), (0.595, 0), (0.57, 0.034)], (0, 0, 0), 'neon', 32, axis=TOWARD, glow=('sign', 1.3))
    for s in (-1, 1):
        axis = (0, s, 0)
        kit.lathe([(0.50, 0.12), (0.34, 0.149), (0, 0.15)], (0, 0, 0), 'bamboo weave', 32, axis=axis)
        kit.lathe([(0.555, 0.114), (0.53, 0.147), (0.486, 0.131)], (0, 0, 0), 'neon', 32, axis=axis, glow=('sign', 1.65))
        kit.lathe([(0.365, 0.146), (0.345, 0.162), (0, 0.162)], (0, 0, 0), 'ink', 24, axis=axis)
        for a in np.arange(8) * math.pi / 4:
            kit.ball((0.424 * math.cos(a), s * 0.14, 0.424 * math.sin(a)), 0.033, 'bamboo tie', 6)
    stamp_paw(kit, 0, 0.164, 0, 0.315, 'vanilla', glow=('sign', 1.1))


def power_double(kit):
    for z, r in ((-0.245, 0.53), (0.238, 0.41)):
        blob(kit, (0, 0, z), r, 0.293, 0.30, 'custard', 16, glow=('sign', 0.26))
        for i in range(7):
            a = i * math.tau / 7
            kit.tube([(r * t * math.cos(a), 0.29 * t * math.sin(a), z + h) for t, h in ((0.68, 0.21), (0.36, 0.285), (0.06, 0.31))], [0.03, 0.046, 0.024], 'vanilla', 5)
    for s in (-1, 1):
        for x in (-0.14, 0.14):
            blob(kit, (x, s * 0.243, 0.33), 0.035, 0.05, 0.061, 'ink', 8)
        kit.box((-0.486, s * 0.30 - 0.063, -0.368), (0.486, s * 0.30 + 0.063, 0.187), 'bamboo tie', bevel=0.055)
        for x in (-0.495, 0.495):
            kit.ball((x, s * 0.29, -0.11), 0.115, 'vanilla', 8)
        # The plaque turns with the buns. Build the strokes in reading order on either side.
        for stroke in [[(-0.36, 0.04), (-0.10, -0.22)], [(-0.36, -0.22), (-0.10, 0.04)],
                       [(0.055, 0.048), (0.11, 0.095), (0.31, 0.095), (0.358, 0.05), (0.358, -0.044),
                        (0.068, -0.17), (0.068, -0.26), (0.40, -0.26)]]:
            kit.tube([(-s * x, s * 0.381, z) for x, z in stroke], 0.055, 'vanilla', 8, glow=('sign', 1.48), share=0.45)


def sky_star(kit):
    # Round the five tips and the valleys, then bevel the pastry on both faces.
    tips = star(0.68)
    rim = []
    for i, (x, z) in enumerate(tips):
        a, b = tips[i - 1], tips[(i + 1) % 10]
        for t in (0, 0.5, 1):
            u, v = 0.22 * (1 - t) ** 2, 0.22 * t ** 2
            rim.append((x * (1 - u - v) + a[0] * u + b[0] * v, z * (1 - u - v) + a[1] * u + b[1] * v))
    for s in (-1, 1):
        for r, y, q, d, mat, light in [(1, 0, 0.94, 0.096, 'crust', 0.4), (0.94, 0.096, 0.79, 0.15, 'custard', 1.45), (0.79, 0.15, 0, 0.15, 'custard', 0.42)]:
            n = len(rim)
            points = [(x * scale, s * depth, z * scale) for scale, depth in ((r, y), (q, d)) for x, z in rim]
            faces = []
            for i in range(n):
                j = (i + 1) % n
                face = (i, j, j + n, i + n) if q else (i, j, n)
                faces.append(face[::-s])
            kit.add(points if q else points[:n + 1], faces, mat, glow=('sign', light))
    stamp_paw(kit, 0, 0.153, 0, 0.261, 'bamboo tie')


THINGS = [
    # Snacks and owls.
    ('box', snack_box, 'snack', 1.5),
    ('owl', owl, 'door', 1.5),
    *((f'feather{i}', lambda kit, long=long, thick=thick: feather(kit, long, thick), 'door', 1.3) for i, (long, thick) in enumerate(FEATHERS)),
    # Signs before a hazard, and the ramp.
    ('jumpSign', lambda kit: way_sign(kit, 'up'), 'danger', 0.9),
    ('slideSign', lambda kit: way_sign(kit, 'down'), 'danger', 0.9),
    ('ramp', ramp, 'sign', 0.8),
    # Cones.
    ('low', low_barrier, 'danger', 1.0),
    ('cone', cone, 'danger', 1.1),
    ('coneEyes', cone_eyes, 'danger', 0.5),
    # The snake on its frame.
    ('high', high_gantry, 'danger', 1.0),
    ('snakeHead', snake_head, 'danger', 1.1),
    ('forkedTongue', forked_tongue, 'danger', 0.6),
    ('lowerJaw', lower_jaw, 'danger', 0.8),
    ('coils', coils, 'danger', 0.8),
    # The bull truck.
    ('truck', truck, 'danger', 0.75),
    ('truckJaw', truck_jaw, 'danger', 0.8),
    ('noseRing', nose_ring, 'danger', 0.7),
    ('bullPupil', bull_pupil, 'danger', 0.7),
    ('bullLens', bull_lens, 'danger', 0.2),
    # The octopus and its cart.
    ('cart', cart, 'danger', 0.85),
    ('tentacle', tentacle, 'danger', 1.0),
    ('wok', wok, 'danger', 0.65),
    ('cyberLink', cyber_link, 'danger', 0.85),
    ('cyberGrip', cyber_grip, 'danger', 0.85),
    # The wasp.
    ('scooter', scooter, 'danger', 1.0),
    ('leftWing', lambda kit: wing(kit, -1), 'danger', 0.8),
    ('rightWing', lambda kit: wing(kit, 1), 'danger', 0.8),
    ('waspTail', wasp_tail, 'danger', 0.85),
    # The drone and its moods.
    ('drone', drone, 'danger', 1.0),
    ('impeller', impeller, 'danger', 0.8),
    *((name, lambda kit, dots=dots: mood(kit, dots), 'danger', 0.5) for name, dots in MOODS.items()),
    # What closes the whole street.
    ('beam', beam, 'danger', 0.6),
    ('boom', boom, 'danger', 0.6),
    ('post', post, 'danger', 0.5),
    ('beacon', beacon, 'danger', 0.7),
    ('surge', surge, 'danger', 0.2),
    # The tower of steamers.
    ('basket', basket, 'danger', 0.8),
    ('bun', bun, 'danger', 1.05),
    ('steamerLid', steamer_lid, 'danger', 0.75),
    # The crab.
    ('crab', crab, 'danger', 0.9),
    ('jaw', jaw, 'danger', 0.8),
    ('steelJaw', steel_jaw, 'danger', 0.8),
    ('crabLeg', crab_leg, 'danger', 0.8),
    ('crabEyeL', lambda kit: crab_eye(kit, -1), 'danger', 1.0),
    ('crabEyeR', lambda kit: crab_eye(kit, 1), 'danger', 1.0),
    # The arcade claw.
    ('claw', claw, 'danger', 0.95),
    ('prong', prong, 'danger', 0.7),
    ('iris', iris, 'danger', 0.8),
    # The sushi roll.
    ('roller', roller, 'danger', 0.95),
    ('rollerFace', roller_face, 'danger', 1.15),
    ('rollerBrow', roller_brow, 'danger', 0.8),
    ('looseNori', loose_nori, 'danger', 0.65),
    ('powerMagnet', power_magnet, 'sign', 1),
    ('powerShield', power_shield, 'sign', 1),
    ('powerDouble', power_double, 'sign', 1),
    ('skyStar', sky_star, 'sign', 1),
    # Over the street.
    ('lanterns', lantern_string, 'sign', 0.35),
    ('airship', airship, 'trim', 0.35),
    ('holoBowl', holo_bowl, 'sign', 0.02),
    ('holoCup', holo_cup, 'sign', 0.02),
    ('holoPup', holo_pup, 'sign', 0.02),
    ('gate', gate, 'sign', 0.35),
    *((f'name{i}', build, 'trim', 0.35) for i, build in enumerate(NAMES)),
]
# The bull truck on the title.
CHASER = [('chaser', chaser, 'danger'), ('chaserJaw', chaser_jaw, 'danger')]
# Where the owls wait for their snacks, the hat and the sign of each. All share the height of the counter, the size of the window, the light round it and the green paw.
STALLS = [
    ('window', window, night_cap, moon_sign), ('noodles', stand_noodles, chef_hat, noodle_sign), ('nest', stand_nest, sprout, log_sign), ('tea', stand_tea, big_bow, jelly_sign),
    ('arcade', stand_arcade, headphones, pixel_sign), ('lantern', stand_lantern, head_band, lantern_sign), ('pagoda', stand_pagoda, straw_hat, plaque_sign), ('letterbox', stand_post, post_cap, stamp_sign),
]


def sheet(title, things, scales):
    """Builds things side by side and bakes them on one picture."""
    size, light_size = SIZES[title]
    step_ = size // light_size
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
    maps = surface_maps_near(thing, size)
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
    occlusion = studio.bake([thing], 'AO', light_size, 'ao', samples=64, margin=0)[..., 0]
    occlusion = np.repeat(np.repeat(occlusion, step_, 0), step_, 1)
    shade = np.where(maps['values'][..., 2] > 0.01, 1, 0.30 + 0.70 * np.clip(occlusion, 0, 1) ** 0.8)
    color_image = studio.picture_from('colour', np.clip(color, 0, 1))
    small = filled[::step_, ::step_]
    lights = []
    for slots in ([SLOT[s] for s in ('danger', 'snack', 'door', 'sign', 'trim')], [SLOT[s] for s in ('white', 'warm', 'tail')]):
        thing.data.materials.clear()
        thing.data.materials.append(glowing(color_image, slots, 9))
        light = studio.bake([thing], 'DIFFUSE', light_size, 'light', samples=256, margin=4, pass_filter={'DIRECT', 'INDIRECT'})[..., :3].mean(axis=2, keepdims=True)
        lights.append(studio.smooth_noise_out(light, small, 1)[..., 0])
        step(f'light {slots}: average {lights[-1][small].mean():.3f}')
    lights.append(occlusion[::step_, ::step_] * 3.0)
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


def surface_maps_near(thing, size):
    maps = surface_maps(thing, size)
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
    wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['things', 'stalls', 'chaser', 'road']
    if 'road' in wanted:
        asphalt()
    if 'things' in wanted:
        sheet('props', [thing[:3] for thing in THINGS], {name: size for name, _, _, size in THINGS})
    if 'chaser' in wanted:
        sheet('chaser', CHASER, {'chaser': 1.0, 'chaserJaw': 1.0})
    if 'stalls' in wanted:
        sheet('stalls', [*((name, stall, 'door') for name, stall, _, _ in STALLS), *((name + 'Hat', hat, 'door') for name, _, hat, _ in STALLS), *((name + 'Sign', sign, 'door') for name, _, _, sign in STALLS)],
            {name + end: size for name, *_ in STALLS for end, size in (('', 1.0), ('Hat', 1.2), ('Sign', 1.0))})
