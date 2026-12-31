"""Wonton the courier pup: sculpted, painted and skinned.

Blender axes are the game's axes: x right, y ahead, z up. The pup stands on z = 0 facing +y, about 1.75 m tall.
Run: blender -b --factory-startup -P art/pup.py
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *  # noqa: F403
import studio
from studio import step

TEXTURE = 2048
HEAD = vec(0, 0, 1.40)
SKULL = vec(0.365, 0.335, 0.340)

# ---- skeleton: name, parent, head, tail ----
BONES = [
    ('root', None, (0, 0, 0), (0, 0, 0.1)),
    ('board', 'root', (0, 0, -0.10), (0, 0.3, -0.10)),
    ('hips', 'root', (0, 0, 0.56), (0, 0, 0.68)),
    ('spine', 'hips', (0, 0, 0.68), (0, 0, 0.84)),
    ('chest', 'spine', (0, 0, 0.84), (0, 0, 1.02)),
    ('neck', 'chest', (0, 0, 1.02), (0, 0, 1.12)),
    ('head', 'neck', (0, 0, 1.12), (0, 0, 1.70)),
    ('jaw', 'head', (0, 0.20, 1.245), (0, 0.36, 1.225)),
    ('eyeL', 'head', (-0.158, 0.27, 1.418), (-0.158, 0.27, 1.50)),
    ('eyeR', 'head', (0.158, 0.27, 1.418), (0.158, 0.27, 1.50)),
    ('happyL', 'head', (-0.158, 0.27, 1.418), (-0.158, 0.27, 1.50)),
    ('happyR', 'head', (0.158, 0.27, 1.418), (0.158, 0.27, 1.50)),
    ('earL1', 'head', (-0.215, -0.02, 1.63), (-0.265, -0.02, 1.79)),
    ('earL2', 'earL1', (-0.265, -0.02, 1.79), (-0.30, 0.0, 1.95)),
    ('earR1', 'head', (0.215, -0.02, 1.63), (0.265, -0.02, 1.79)),
    ('earR2', 'earR1', (0.265, -0.02, 1.79), (0.30, 0.0, 1.95)),
    ('tail1', 'hips', (0, -0.18, 0.60), (0, -0.36, 0.64)),
    ('tail2', 'tail1', (0, -0.36, 0.64), (0, -0.45, 0.80)),
    ('tail3', 'tail2', (0, -0.45, 0.80), (0, -0.36, 0.95)),
    ('tail4', 'tail3', (0, -0.36, 0.95), (0.03, -0.22, 0.81)),
]


def out_along(s, far, y=0.0, start=(0.245, 0.930)):
    """A place on his arm as it is modelled: so far from the shoulder, straight out and a little down. A jacket is cut that way too: its shoulder then folds little, up or down."""
    return (s * (start[0] + 0.940 * far), y, start[1] - 0.342 * far)


for side, s in (('L', -1), ('R', 1)):
    BONES += [
        (f'clav{side}', 'chest', (s * 0.05, 0, 0.945), out_along(s, 0)),  # a raised arm takes its shoulder along
        (f'arm{side}1', f'clav{side}', out_along(s, 0), out_along(s, 0.172)),  # short and stout, like his legs: hanging, his fingers end at his hips
        (f'arm{side}2', f'arm{side}1', out_along(s, 0.172), out_along(s, 0.327)),
        (f'hand{side}', f'arm{side}2', out_along(s, 0.327), out_along(s, 0.476)),
        (f'index{side}', f'hand{side}', out_along(s, 0.399, 0.038), out_along(s, 0.449, 0.056)),
        (f'middle{side}', f'hand{side}', out_along(s, 0.399), out_along(s, 0.465)),
        (f'ring{side}', f'hand{side}', out_along(s, 0.399, -0.038), out_along(s, 0.449, -0.056)),
        (f'thumb{side}', f'hand{side}', out_along(s, 0.363, 0.050), out_along(s, 0.407, 0.106)),
        (f'leg{side}1', 'hips', (s * 0.125, 0, 0.56), (s * 0.15, 0.03, 0.34)),
        (f'leg{side}2', f'leg{side}1', (s * 0.15, 0.03, 0.34), (s * 0.165, -0.01, 0.12)),
        (f'foot{side}', f'leg{side}2', (s * 0.165, -0.01, 0.12), (s * 0.165, 0.16, 0.04)),
    ]
BONES.append(('pack', 'chest', (0, -0.22, 0.88), (0, -0.52, 0.88)))
BONES.append(('shock', 'head', (0, 0.20, 1.42), (0, 0.20, 1.52)))  # both his eyes when he is scared; the 44th bone, and the shaders have room for no more
BONE = {name: i for i, (name, *_rest) in enumerate(BONES)}
AT = {name: (vec(*head), vec(*tail)) for name, _p, head, tail in BONES}

# ---- colours ----
RUST, FUR, CREAM = rgb('#d9762a'), rgb('#f0993f'), rgb('#fff1da')
PINK, PINK_DEEP, CYAN, MINT = rgb('#f5359f'), rgb('#b81277'), rgb('#38e8ff'), rgb('#3fe0b0')
NAVY, INK, WHITE = rgb('#1d2050'), rgb('#1a0f26'), rgb('#f4f5fb')


# ---- shapes ----

def skull(p):
    return ellipsoid(p, HEAD, SKULL)


def ear(p, s):
    q = p.copy()
    q[:, 0] *= s
    base, tip = vec(0.200, -0.03, 1.60), vec(0.285, 0.0, 1.875)
    axis = (tip - base) / np.linalg.norm(tip - base)
    t = np.clip((q - base) @ axis / np.linalg.norm(tip - base), -0.3, 1.0)
    width = profile(t, [-0.3, 0.0, 0.3, 0.6, 0.85, 1.0], [0.150, 0.152, 0.134, 0.099, 0.064, 0.038])
    r = q - base - t[:, None] * np.linalg.norm(tip - base) * axis
    r[:, 0] -= 0.016 * np.sin(np.pi * np.clip(t, 0, 1))  # the outer edge bows out, the tip comes back in
    d = (np.sqrt(r[:, 0] ** 2 + (r[:, 1] / 0.6) ** 2 + r[:, 2] ** 2) - width) * 0.62
    scoop = ellipsoid(q, vec(0.246, 0.098, 1.715), (0.072, 0.070, 0.125))
    return smooth_cut(d, scoop, 0.03)


# His mouth is a pocket in the head itself, sculpted AJAR degrees open. The lower lip and the chin hang on the jaw, so the
# lips stay one piece: they close over the pocket when the jaw comes up and stretch from corner to corner when it drops.
AJAR = 20
GAPE = vec(0.102, 0.165, 0.043)  # half its width, depth and height


def in_mouth(p):
    """Seen from the middle of the mouth: x right, y out between the lips, z up. It smiles, so z is counted from a curve."""
    q = p - vec(0, 0.325, 1.222)
    c, s = np.cos(np.radians(AJAR / 2)), np.sin(np.radians(AJAR / 2))
    return np.stack([q[:, 0], q[:, 1] * c - q[:, 2] * s, q[:, 1] * s + q[:, 2] * c - 3.6 * q[:, 0] ** 2], axis=1)


def mouth(p):
    d = ellipsoid(in_mouth(p), vec(0, 0, 0), GAPE)
    d = smooth_union(d, ellipsoid(p, vec(0, 0.452, 1.238), (0.016, 0.048, 0.026)), 0.012)  # the notch under his nose
    for s in (-1, 1):  # the upper lip hangs down on both sides of the middle
        d = smooth_cut(d, ellipsoid(p, vec(s * 0.050, 0.425, 1.278), (0.048, 0.055, 0.050)), 0.008)
    return d


def jaw_share(p):
    """How much of the skin goes with the jaw: all of the lower lip and chin, none of the upper lip, half at the corners."""
    q = in_mouth(p)
    ax = np.abs(q[:, 0])
    soft = 0.008 + 0.62 * np.maximum(0, ax - 0.056)
    share = smoothstep(soft, -soft, q[:, 2])
    return share * smoothstep(0.12, 0.23, p[:, 1]) * smoothstep(0.225, 0.095, ax) * smoothstep(1.06, 1.15, p[:, 2])


def face(p):
    d = smooth_union(skull(p), ellipsoid(p, vec(0, -0.03, 1.60), (0.235, 0.225, 0.175)), 0.08)
    for s in (-1, 1):
        d = smooth_union(d, ellipsoid(p, vec(s * 0.200, 0.110, 1.295), (0.175, 0.165, 0.135)), 0.10)
        d = smooth_union(d, ellipsoid(p, vec(s * 0.318, 0.010, 1.275), (0.080, 0.095, 0.080)), 0.09)  # the ruff of a shiba's cheeks
        d = smooth_union(d, ear(p, s), 0.06)
        d = smooth_union(d, ellipsoid(p, vec(s * 0.060, 0.372, 1.290), (0.084, 0.084, 0.064)), 0.04)
        d = smooth_cut(d, ellipsoid(p, vec(s * 0.160, 0.345, 1.422), (0.082, 0.05, 0.092)), 0.035)  # eye sockets
    d = smooth_union(d, ellipsoid(p, vec(0, 0.30, 1.315), (0.120, 0.15, 0.098)), 0.07)
    return smooth_union(d, ellipsoid(p, vec(0, 0.272, 1.186), (0.106, 0.130, 0.052)), 0.045)  # the chin


def head(p):
    return smooth_cut(face(p), mouth(p), 0.010)


def tongue(p):
    q = in_mouth(p)
    q[:, 2] -= 1.6 * np.maximum(0, q[:, 1] - 0.02) ** 2 + 1.5 * q[:, 0] ** 2  # its tip and its edges curl up
    d = ellipsoid(q, vec(0, -0.022, -0.019), (0.063, 0.114, 0.028))
    return smooth_cut(d, capsule(q, (0, -0.10, 0.018), (0, 0.075, 0.010), 0.007), 0.014)


def fangs(p):
    q = np.abs(p)
    return capsule(q, (0.056, 0.376, 1.245), (0.054, 0.374, 1.224), 0.0100, 0.0038)


def nose(p):
    d = ellipsoid(p, vec(0, 0.446, 1.349), (0.052, 0.034, 0.030))
    d = smooth_union(d, ellipsoid(p, vec(0, 0.448, 1.330), (0.026, 0.028, 0.026)), 0.02)
    for s in (-1, 1):
        d = smooth_cut(d, sphere(p, vec(s * 0.026, 0.476, 1.335), 0.010), 0.008)
    return d


def eye(s):
    return lambda p: ellipsoid(p, vec(s * 0.158, 0.266, 1.418), (0.074, 0.056, 0.088))


def happy_eye(s):
    """A shut lid, a little larger than the eye it covers."""
    return lambda p: ellipsoid(p, vec(s * 0.158, 0.266, 1.418), (0.087, 0.070, 0.104))


def shocked_eye(s):
    """As wide open as they go: round, white and bulging out of his face."""
    return lambda p: ellipsoid(p, vec(s * 0.150, 0.280, 1.430), (0.118, 0.096, 0.136))


def paint_shock(s):
    def paint(p, n):
        x, z = (p[:, 0] - s * 0.150) / 0.118, (p[:, 2] - 1.430) / 0.136
        color = blend(rgb('#ffffff'), rgb('#cfd3f5'), smoothstep(0.2, -1.0, z))
        color = blend(color, rgb('#2a1024'), smoothstep(0.93, 0.99, np.hypot(x, z)))
        at = np.hypot((x - 0.16) * 0.88, z + 0.02)  # small, and turned to what is after him
        color = blend(blend(color, rgb('#6b2f1c'), smoothstep(0.31, 0.28, at)), rgb('#0b0510'), smoothstep(0.25, 0.22, at))
        shine = smoothstep(0.10, 0.07, np.hypot(x - 0.07, z - 0.12))
        glow = np.maximum(0.16 * smoothstep(0.90, 0.80, np.hypot(x, z)) * (at > 0.31), shine * 0.8)
        return blend(color, vec(1, 1, 1), shine), np.full(len(p), 0.08), np.zeros(len(p)), glow, None
    return paint


def paint_lid(s):
    def paint(p, n):
        x, z = (p[:, 0] - s * 0.158) / 0.068, (p[:, 2] - 1.394) / 0.052
        arc = np.where(z > -0.1, np.abs(np.hypot(x, z) - 1), 9)
        color = blend(FUR, RUST, fbm(p, 14, 3, 3) * 0.35)
        return blend(color, INK, smoothstep(0.30, 0.20, arc)), np.full(len(p), 0.75), np.zeros(len(p)), None, None
    return paint


def goggle_strap(p):
    q = p - HEAD
    tilt = q[:, 2] - 0.095 - q[:, 1] * 0.36
    return np.maximum(np.abs(skull(p) - 0.018) - 0.010, np.abs(tilt) - 0.034)


def goggle_face(s):
    c = HEAD + vec(s * 0.122, 0.262, 0.205)
    n = vec(s * 0.24, 0.76, 0.60)
    return c, n / np.linalg.norm(n)


def goggle_frame(p):
    d = capsule(p, HEAD + vec(-0.04, 0.29, 0.20), HEAD + vec(0.04, 0.29, 0.20), 0.022)
    for s in (-1, 1):
        c, n = goggle_face(s)
        ring = smooth_cut(disc(p, c, n, 0.108, 0.036, 0.018), disc(p, c + n * 0.03, n, 0.084, 0.03, 0.004), 0.006)
        d = smooth_union(d, ring, 0.012)
    # The buckle at the back of the strap: it is what the player sees all the way.
    return smooth_union(d, box(p, HEAD + vec(0, -0.345, -0.026), (0.062, 0.020, 0.048), 0.014, turn=np.array([[1, 0, 0], [0, 0.94, 0.34], [0, -0.34, 0.94]])), 0.004)


def goggle_glass(p):
    d = None
    for s in (-1, 1):
        c, n = goggle_face(s)
        cap = np.maximum(sphere(p, c - n * 0.10, 0.137), disc(p, c + n * 0.02, n, 0.086, 0.04, 0.0))
        d = cap if d is None else np.minimum(d, cap)
    return d


def torso_radius(z):
    return profile(z, [0.50, 0.56, 0.68, 0.80, 0.92, 1.00, 1.06], [0.212, 0.254, 0.268, 0.258, 0.240, 0.190, 0.13])


def quilt(z, first=0.60, gap=0.096):
    """How far a padded panel swells between its seams."""
    return 0.020 * np.sqrt(np.abs(np.sin(np.pi * (z - first) / gap))) - 0.010


def level(p):
    """Height on the jacket as its seams see it: they run down to a point at the zip."""
    return p[:, 2] - 0.20 * (np.sqrt(p[:, 0] ** 2 + 0.0016) - 0.04)


def zip_side(p):
    """How far beside the zip, which is only in front."""
    return np.where(p[:, 1] > 0, np.abs(p[:, 0]), 1.0)


def jacket(p):
    z, beside = p[:, 2], zip_side(p)
    around = np.hypot(p[:, 0], p[:, 1] / 0.86)
    # Down never fills two chambers alike. Beside the zip runs a flat flap.
    swell = quilt(np.clip(level(p), 0.555, 0.985)) * (0.95 + 0.6 * noise(p, 8, 31))
    flap = smoothstep(0.031, 0.022, beside)
    swell = swell * (1 - flap) + 0.005 * flap - 0.007 * np.exp(-((beside - 0.032) / 0.006) ** 2)
    swell = swell * smoothstep(0.548, 0.580, z) * smoothstep(1.0, 0.97, z)
    d = (around - torso_radius(z) - swell) * 0.86
    d = np.maximum(d, np.maximum(0.502 - z, z - 1.05))
    hem = torus(p * vec(1, 1 / 0.86, 1), vec(0, 0, 0.525), (0, 0, 1), 0.235, 0.028)
    collar = torus(p * vec(1, 1 / 0.9, 1), vec(0, 0, 1.02), (0, 0, 1), 0.155, 0.04)
    d = smooth_union(d, hem, 0.012)
    # Shoulders that slope from the collar, and sleeves that grow out of them: one piece of cloth, no seam for a joint to show at.
    mirrored = np.stack([np.abs(p[:, 0]), p[:, 1], z], axis=1)
    d = smooth_union(d, capsule(mirrored, vec(0.05, 0, 0.945), vec(0.215, 0, 0.928), 0.092, 0.090), 0.07)
    return smooth_union(smooth_union(d, sleeve(mirrored), 0.034), collar, 0.02)


def sleeve(p):
    """A sleeve of plain cloth, the right one: full at the shoulder, narrow at the wrist. Nothing sits on the elbow: his arm turns inside the sleeve, and a point modelled at its back would come out at the side."""
    a, b = AT['armR1']
    _b, c = AT['armR2']
    axis = (c - a) / np.linalg.norm(c - a)
    far = (p - a) @ axis
    # Cloth lies in a few long slack folds, and in short ones where the elbow bends.
    slack = 0.0035 * (noise(p * vec(0.6, 1.6, 1.6), 9, 32) - 0.5) * smoothstep(0.02, 0.10, far)
    d = chain(p, [a, b, c], [0.094, 0.077, 0.057], 0.010) - slack
    d = np.maximum(d, (p - c) @ axis)
    return smooth_union(d, torus(p, c - axis * 0.014, axis, 0.047, 0.018), 0.010)


def along(p, a, b):
    d = b - a
    return (p - a) @ d / (d @ d)


def raglan(p):
    """How far outside the seam that runs from his collar down to the armpit, in front and behind: quilted cloth inside it, plain cloth outside."""
    return (np.abs(p[:, 0]) - 0.095) * 0.808 + (p[:, 2] - 1.0) * 0.589


def side_panel(p, arm, far, up):
    """How far inside the dark panel that runs from the hem up his side into the armpit, and on along the underside of the sleeve to a point at the elbow."""
    onto = smoothstep(0.02, 0.75, arm)
    z, y = p[:, 2], p[:, 1]
    # Wide only in the armpit: below it, the edge behind turns forward, so that his back stays bright and the band runs right across it.
    before = 0.136 - 0.030 * smoothstep(0.80, 0.53, z) - y
    behind = 0.100 - 0.092 * smoothstep(0.825, 0.765, z) + y
    beside_him = np.minimum(before, behind) - 1.5 * np.maximum(0, z - 0.80)
    shoulder = AT['armR1'][0]
    over = (np.abs(p[:, 0]) - shoulder[0]) * up[0] + (p[:, 2] - shoulder[2]) * up[2]
    under_arm = 0.115 * (1 - smoothstep(0.050, 0.180, far)) - 0.015 - 0.085 * np.arctan2(np.abs(p[:, 1]), -over)
    return (1 - onto) * beside_him + onto * under_arm


def on_sleeve(p):
    """How much a place on the jacket belongs to an arm (0 to 1), how far down that arm it is, and which way is up on it."""
    q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], axis=1)
    a = AT['armR1'][0]
    axis = AT['armR2'][1] - a
    axis = axis / np.linalg.norm(axis)
    far = (q - a) @ axis
    beside = np.linalg.norm(q - a - far[:, None] * axis, axis=1)
    # It reaches no lower than this: a raised arm must not pull at the band round his chest.
    return smoothstep(-0.050, 0.050, far) * smoothstep(0.138, 0.100, beside), far, np.cross(vec(0, 1, 0), axis) * -1


PAW = 0.94  # the size of his paws against the drawing below: a little wider than the cuff, so that they are seen from behind, and no mittens


def drawn(p, side):
    """Places in the paw, as the paw is drawn below."""
    wrist = AT[f'hand{side}'][0]
    return wrist + (p - wrist) / PAW


def paw(side):
    a, b = AT[f'hand{side}']
    axis = (b - a) / np.linalg.norm(b - a)
    across = vec(0, 1, 0)
    inward = palm_side(side)

    def field(p):
        p = drawn(p, side)
        # Compact palm built in the local hand frame so thickness stays sleek while width matches the knuckles.
        rel = p - (a + axis * 0.046 + inward * 0.004)
        local = np.stack([rel @ axis, rel @ across, rel @ inward], axis=1)
        d = ellipsoid(local, vec(0, 0, 0), (0.056, 0.064, 0.045))
        # Short, straight wrist sleeve plug with no bulbous sag.
        d = smooth_union(d, capsule(p, a - axis * 0.032, a + axis * 0.018, 0.039, 0.043), 0.018)
        # Three closer, slightly cupped fingers in a relaxed semi-mitten curl aligned with index/middle/ring bones.
        for k in (-1, 0, 1):
            short = abs(k) * 0.011
            root = a + axis * 0.066 + across * k * 0.032 + inward * 0.004
            mid = a + axis * (0.094 - short * 0.65) + across * k * 0.035 + inward * 0.016
            tip = a + axis * (0.116 - short) + across * k * 0.035 + inward * 0.033
            finger = smooth_union(capsule(p, root, mid, 0.0255, 0.0240), capsule(p, mid, tip, 0.0240, 0.0215), 0.008)
            d = smooth_union(d, finger, 0.013)
        # Distinct, naturally tucked thumb aligned with the thumb bone.
        t_root = a + axis * 0.030 + across * 0.046 + inward * 0.006
        t_mid = a + axis * 0.056 + across * 0.070 + inward * 0.020
        t_tip = a + axis * 0.078 + across * 0.078 + inward * 0.034
        thumb = smooth_union(capsule(p, t_root, t_mid, 0.0240, 0.0210), capsule(p, t_mid, t_tip, 0.0210, 0.0185), 0.008)
        d = smooth_union(d, thumb, 0.013)
        for center, size in pads(side):
            d = smooth_union(d, sphere(p, center - inward * size * 0.45, size), 0.007)
        return d * PAW
    return field


def palm_side(side):
    """Arms down and thumbs ahead, his palms face each other, as anyone's do."""
    a, b = AT[f'hand{side}']
    axis = (b - a) / np.linalg.norm(b - a)
    return np.cross(axis, vec(0, 1, 0)) * (-1 if side == 'R' else 1)


def paw_weights(side):
    """The palm goes with the hand, each finger with its own bone."""
    a, b = AT[f'hand{side}']
    axis, inward = (b - a) / np.linalg.norm(b - a), palm_side(side)

    def weights(p):
        p = drawn(p, side)
        out, aside = (p - a) @ axis, p[:, 1]
        index = capsule(p, a + axis * 0.062 + vec(0, 0.032, 0), a + axis * 0.112 + vec(0, 0.035, 0) + inward * 0.030, 0.026, 0.022)
        root = a + axis * 0.030 + vec(0, 0.046, 0) + inward * 0.006
        tip = a + axis * 0.078 + vec(0, 0.078, 0) + inward * 0.034
        thumb = smoothstep(-0.006, 0.010, index - capsule(p, root, tip, 0.024, 0.019)) * smoothstep(-0.08, 0.40, along(p, root, tip))
        bent = smoothstep(0.056, 0.084, out) * (1 - thumb)
        low, high = smoothstep(-0.024, -0.012, aside), smoothstep(0.012, 0.024, aside)
        return {f'hand{side}': 1 - bent - thumb, f'thumb{side}': thumb, f'index{side}': bent * high, f'middle{side}': bent * low * (1 - high), f'ring{side}': bent * (1 - low)}
    return weights


def pads(side):
    """The soft pads of a paw: a large one in the palm, one under each curled fingertip and thumb."""
    a, b = AT[f'hand{side}']
    axis, inward = (b - a) / np.linalg.norm(b - a), palm_side(side)
    out = [(a + axis * 0.046 + inward * 0.049, 0.030)]
    out += [(a + axis * (0.108 - abs(k) * 0.010) + vec(0, k * 0.035, 0) + inward * 0.046, 0.0155) for k in (-1, 0, 1)]
    out.append((a + axis * 0.074 + vec(0, 0.075, 0) + inward * 0.044, 0.013))
    return out


def leg_frame(p):
    """Round the nearer leg of the shorts: the angle from its outer side toward the front, and how far down, 0 to 1."""
    angle, down = np.zeros(len(p)), np.zeros(len(p))
    for side, s in (('L', -1), ('R', 1)):
        a, b = AT[f'leg{side}1']
        axis = (b - a) / np.linalg.norm(b - a)
        out = p - a - ((p - a) @ axis)[:, None] * axis
        own = p[:, 0] * s >= 0
        angle, down = np.where(own, np.arctan2(out[:, 1], s * out[:, 0]), angle), np.where(own, along(p, a, b), down)
    return angle, down


def patch_pocket(p):
    """Distance to the pocket on the front of each leg, and to the lower edge of its flap."""
    angle, down = leg_frame(p)
    q = np.stack([np.abs(angle - 0.86) * 0.11 - 0.031, np.abs(down - 0.50) * np.linalg.norm(AT['legL1'][1] - AT['legL1'][0]) - 0.035], axis=1)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - 0.007, down - 0.40


def shorts(p):
    d = ellipsoid(p, vec(0, 0, 0.55), (0.215, 0.185, 0.105))
    for side in 'LR':
        a, b = AT[f'leg{side}1']
        axis = (b - a) / np.linalg.norm(b - a)
        end = a + (b - a) * 0.92
        leg = np.maximum(capsule(p, a, b, 0.115, 0.108), (p - end) @ axis)
        leg = smooth_union(leg, torus(p, end - axis * 0.015, axis, 0.098, 0.017), 0.01)
        d = smooth_union(d, leg, 0.04)
    edge, flap = patch_pocket(p)
    return d - smoothstep(0.004, -0.004, edge) * (0.006 + 0.004 * (flap < 0))


def shin(side):
    a, b = AT[f'leg{side}2']

    def field(p):
        d = chain(p, [a, a + (b - a) * 0.45 + vec(0, -0.012, 0), b + vec(0, 0, 0.02)], [0.074, 0.078, 0.056], 0.03)
        # A thick sock, folded over at the top.
        d = smooth_union(d, np.maximum(capsule(p, a + (b - a) * 0.45, b, 0.080, 0.068), p[:, 2] - 0.262), 0.006)
        return smooth_union(d, torus(p, a + (b - a) * 0.40 + vec(0, -0.008, 0), (0, 0, 1), 0.066, 0.020), 0.006)
    return field


def lacing(p, x):
    """Three laces over the tongue of a shoe."""
    q = p[:, 1] + p[:, 2] * 0.4
    return smoothstep(0.1, 0.7, np.sin(q * 230)) * smoothstep(0.048, 0.042, np.abs(p[:, 0] - x)) * smoothstep(0.105, 0.112, q) * smoothstep(0.205, 0.198, q) * (p[:, 2] > 0.09)


def bow(p, x):
    q = np.stack([np.abs(p[:, 0] - x), p[:, 1], p[:, 2]], axis=1)
    d = capsule(q, (0.008, 0.086, 0.176), (0.034, 0.083, 0.188), 0.007, 0.014)
    d = np.minimum(d, capsule(q, (0.006, 0.090, 0.170), (0.030, 0.112, 0.146), 0.006, 0.008))
    return np.minimum(d, sphere(q, vec(0, 0.088, 0.176), 0.012))


def shoe(side):
    x = AT[f'foot{side}'][0][0]

    def field(p):
        upper = ellipsoid(p, vec(x, 0.105, 0.075), (0.092, 0.125, 0.072))
        upper = smooth_union(upper, ellipsoid(p, vec(x, -0.035, 0.085), (0.083, 0.095, 0.08)), 0.05)
        upper = smooth_union(upper, capsule(p, (x, -0.02, 0.09), (x, -0.028, 0.165), 0.078, 0.082), 0.04)
        upper = smooth_cut(upper, capsule(p, (x, -0.028, 0.18), (x, -0.028, 0.30), 0.062), 0.012)
        tongue_flap = box(p, vec(x, 0.055, 0.165), (0.045, 0.02, 0.055), 0.018)
        upper = smooth_union(upper, tongue_flap, 0.014) - 0.005 * lacing(p, x)
        upper = smooth_union(upper, bow(p, x), 0.004)
        q = p - vec(x, 0.045, 0.0)
        half = profile(q[:, 1], [-0.17, -0.08, 0.02, 0.12, 0.185], [0.075, 0.086, 0.088, 0.098, 0.07])
        sole = np.stack([np.abs(q[:, 0]) - half + 0.02, np.abs(q[:, 1]) - 0.165, np.abs(q[:, 2] - 0.026) - 0.012], axis=1)
        sole = np.linalg.norm(np.maximum(sole, 0), axis=1) + np.minimum(sole.max(axis=1), 0) - 0.02
        return smooth_union(np.maximum(upper, 0.03 - p[:, 2]), sole, 0.006)
    return field


TAIL = curve([(0, -0.15, 0.60), (0, -0.34, 0.62), (0, -0.45, 0.76), (0.0, -0.40, 0.92), (0.015, -0.26, 0.93), (0.03, -0.20, 0.82), (0.03, -0.27, 0.76)], 22)
TAIL_R = profile(np.linspace(0, 1, 22), [0, 0.2, 0.42, 0.65, 0.86, 1], [0.040, 0.066, 0.096, 0.092, 0.056, 0.012])


def tail(p):
    return chain(p, TAIL, TAIL_R, 0.02)


def wrap(p, c, axis, major, minor, start):
    """One turn of the scarf: a ring with folds that wind slowly round it. Also the place across the cloth, in metres."""
    q = p * vec(1, 1 / 0.92, 1) - c
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    up = q @ axis
    out = np.linalg.norm(q - up[:, None] * axis, axis=1) - major
    round_it = np.arctan2(up, out)
    fold = np.cos(round_it * 4 + np.arctan2(p[:, 1], p[:, 0]) * 2 + start + 1.6 * noise(p, 7, 41))
    return np.hypot(out, up) - minor - 0.008 * fold, round_it * minor


def drape(p):
    """The front, where it hangs in folds one under another."""
    sag = p[:, 2] - 1.5 * (p[:, 0] - 0.03) ** 2
    return ellipsoid(p, vec(0.03, 0.185, 0.985), (0.130, 0.062, 0.078)) - 0.008 * np.cos((sag - 0.93) * 2 * np.pi / 0.048), sag


def scarf_layers(p):
    knot = ellipsoid(p, vec(-0.06, -0.185, 1.05), (0.062, 0.045, 0.055)), p[:, 2]
    return (wrap(p, vec(0, 0.005, 1.085), (0.06, 0.16, 1), 0.158, 0.048, 0.0), wrap(p, vec(0, 0.012, 1.020), (-0.09, -0.16, 1), 0.202, 0.048, 2.0), drape(p), knot)


def scarf(p):
    upper, lower, front, knot = [layer[0] for layer in scarf_layers(p)]
    ring = smooth_union(upper, lower, 0.006)
    return smooth_union(smooth_union(ring, front, 0.016), knot, 0.012)


# The bag for the snacks: a stiff open box on his back, between two straps. Narrower than his shoulders: the player rides behind him, and arms whose
# beginning is hidden look like fins on a box.
PACK, PACK_HALF, PACK_WALL = vec(0, -0.408, 0.865), vec(0.202, 0.138, 0.180), 0.022
FLOOR = 0.730
SNACK = 0.295  # how large a snack is in there: two side by side, two on them, one on top
SLOTS = [(x, PACK[1], FLOOR + 0.168 * layer) for layer, x in ((0, -0.089), (0, 0.089), (1, -0.086), (1, 0.086), (2, 0.0))]


def bag(p):
    room = PACK_HALF - vec(PACK_WALL, PACK_WALL, 0) + vec(0, 0, 0.30)
    d = box(p, PACK, PACK_HALF, 0.045)
    d = smooth_cut(d, box(p, vec(0, PACK[1], FLOOR + room[2]), room, 0.030), 0.010)
    pocket = box(p, PACK + vec(0, -PACK_HALF[1], -0.098), (0.132, 0.018, 0.050), 0.016)
    padding = box(p, vec(0, -0.262, 0.86), (0.150, 0.030, 0.145), 0.028)
    return smooth_union(smooth_union(d, padding, 0.012), pocket, 0.008)


def bag_rim(p):
    q = np.abs(p - PACK)[:, :2] - (PACK_HALF[:2] - 0.050)
    round_it = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - 0.040
    return np.hypot(round_it, p[:, 2] - PACK[2] - PACK_HALF[2]) - 0.0145


def straps(p):
    """Down over the chest inside the shoulder armhole, then back round the ribs to the narrower bag."""
    ribs = jacket(p)
    x, z = np.abs(p[:, 0]), p[:, 2]
    front = np.maximum(np.abs(x - 0.116 - 0.08 * np.maximum(0, 0.85 - z)) - 0.023, np.maximum(0.69 - z, np.maximum(z - 1.0, 0.05 - p[:, 1])))
    side = np.maximum(np.abs(z - 0.69 - 0.11 * (0.20 - p[:, 1])) - 0.015, np.maximum(0.115 - x, np.maximum(p[:, 1] - 0.28, z - 0.84)))
    return np.minimum(np.maximum(np.abs(ribs - 0.008) - 0.012, front), np.maximum(np.abs(ribs - 0.006) - 0.011, side)) * 0.8

# The board: a long deck with kicked nose and tail, two hover pods under it, a tube round its edge.
def deck_outline(p):
    """Distance to the board's outline seen from above: a long shape with round ends and a slim waist."""
    waist = 0.225 - 0.018 * np.cos(np.clip(p[:, 1] / 0.6, -1, 1) * np.pi / 2)
    q = np.stack([np.abs(p[:, 0]) - waist + 0.205, np.abs(p[:, 1]) - 0.88 + 0.205], axis=1)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - 0.205


def deck_rise(y):
    return 0.17 * np.clip((np.abs(y) - 0.52) / 0.36, 0, 1.2) ** 2


def board_deck(p):
    z = p[:, 2] + 0.065 - deck_rise(p[:, 1]) - 0.35 * p[:, 0] ** 2
    q = np.stack([deck_outline(p) + 0.022, np.abs(z) - 0.012], axis=1)
    return (np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - 0.02) * 0.8


def board_tube(p):
    z = p[:, 2] + 0.082 - deck_rise(p[:, 1]) - 0.35 * p[:, 0] ** 2
    return (np.hypot(deck_outline(p), z) - 0.017) * 0.8


def pods(p):
    d = None
    for y in (-0.42, 0.42):
        c = vec(0, y, -0.125)
        shell = disc(p, c, (0, 0, 1), 0.165, 0.042, 0.022)
        shell = smooth_cut(shell, disc(p, c - vec(0, 0, 0.045), (0, 0, 1), 0.118, 0.026, 0.006), 0.008)
        shell = smooth_union(shell, box(p, c + vec(0, 0, 0.035), (0.075, 0.12, 0.03), 0.02), 0.02)
        d = shell if d is None else np.minimum(d, shell)
    return d


def pod_lights(p):
    return np.minimum(disc(p, vec(0, -0.42, -0.146), (0, 0, 1), 0.110, 0.010, 0.006), disc(p, vec(0, 0.42, -0.146), (0, 0, 1), 0.110, 0.010, 0.006))


# ---- painting: colour, roughness, height (metres), glow and fur length for points of each part ----

def paint_head(p, n):
    q = p - HEAD
    mottled = fbm(p, 14, 3, 3)
    color = blend(FUR, RUST, smoothstep(-0.05, 0.30, q[:, 2]) * 0.55 + mottled * 0.35 - 0.05 + smoothstep(0.05, -0.3, q[:, 1]) * 0.25)
    wobble = (fbm(p, 22, 3, 9) - 0.5) * 0.045
    ax = np.abs(q[:, 0])
    # Seen from behind: a dark saddle over the crown that runs down to a point, and pale fur in the nape.
    saddle = ax - 0.050 - 0.150 * smoothstep(-0.06, 0.24, q[:, 2]) + wobble * 1.4 + 2.0 * np.maximum(0, q[:, 1] - 0.02)
    color = blend(color, RUST * vec(0.80, 0.70, 0.68), smoothstep(0.030, -0.030, saddle) * 0.75)
    nape = q[:, 2] + 0.165 + 0.35 * np.maximum(0, 0.12 - ax) + wobble * 1.2
    color = blend(color, CREAM, smoothstep(0.030, -0.030, nape))
    # The cream mask of a shiba: muzzle, cheeks and throat, and a dot over each eye.
    muzzle = ellipsoid(p, vec(0, 0.36, 1.255), (0.165, 0.22, 0.125))
    cheeks = np.minimum(ellipsoid(p, vec(-0.24, 0.16, 1.235), (0.175, 0.19, 0.125)), ellipsoid(p, vec(0.24, 0.16, 1.235), (0.175, 0.19, 0.125)))
    throat = np.minimum(p[:, 2] - 1.165, ellipsoid(p, vec(0, 0.22, 1.17), (0.24, 0.24, 0.11)))
    mask = smooth_union(smooth_union(muzzle, cheeks, 0.05), throat, 0.05) + wobble
    color = blend(color, CREAM, smoothstep(0.022, -0.022, mask))
    blaze = (ax - 0.022 - 0.02 * smoothstep(0.10, -0.05, q[:, 2])) + wobble * 0.6 + np.where((q[:, 1] > 0) & (q[:, 2] < 0.2), 0, 1)
    color = blend(color, CREAM, smoothstep(0.016, -0.012, blaze) * 0.9)
    for s in (-1, 1):
        dot = ellipsoid(p, HEAD + vec(s * 0.118, 0.285, 0.135), (0.036, 0.06, 0.024)) + wobble * 0.4
        color = blend(color, CREAM, smoothstep(0.010, -0.010, dot))
        flush = ellipsoid(p, vec(s * 0.262, 0.215, 1.315), (0.060, 0.07, 0.038))
        color = blend(color, rgb('#ff8f8f'), smoothstep(0.03, -0.03, flush) * 0.55)
        rim = ellipsoid(p, vec(s * 0.159, 0.266, 1.422), (0.080, 0.069, 0.095))  # heavier above: his lashes
        color = blend(color, INK * 1.4, smoothstep(0.008, -0.001, rim))
        inner = ellipsoid(p * vec(s, 1, 1), vec(0.246, 0.085, 1.715), (0.076, 0.062, 0.132))
        color = blend(color, rgb('#ff9ea6'), smoothstep(0.012, -0.010, inner))
        color = blend(color, CREAM, smoothstep(0.012, -0.010, inner) * smoothstep(1.70, 1.64, p[:, 2] + wobble))
        tip = smoothstep(1.80, 1.88, p[:, 2] + wobble)
        color = blend(color, rgb('#7a3a1c'), tip * 0.75)
    # A line down from the nose, dark lips, and a smile that runs on a little past their corners.
    front = q[:, 1] > 0.30
    flat = np.stack([ax, np.zeros(len(p)), p[:, 2]], axis=1)
    line = capsule(flat, (0, 0, 1.33), (0, 0, 1.250), 0.0026)
    corner = np.minimum(capsule(flat, (0.086, 0, 1.236), (0.109, 0, 1.257), 0.0024, 0.0016), capsule(flat, (0.109, 0, 1.257), (0.116, 0, 1.272), 0.0016, 0.0002))
    crease = np.where(front, np.minimum(line, corner), 1.0)
    inside, deep = mouth(p), -face(p)
    lips = np.maximum(inside, deep - 0.020)
    dark = np.maximum(smoothstep(0.0035, 0.0, crease), smoothstep(0.0060, 0.0020, lips))
    color = blend(color, INK * 1.3, dark)
    throat = blend(rgb('#7a1738'), rgb('#26060f'), smoothstep(0.015, 0.085, deep))
    color = blend(color, throat, smoothstep(0.010, 0.020, deep) * smoothstep(0.014, 0.008, inside))
    whiskers = np.minimum(np.hypot(ax - 0.085, p[:, 2] - 1.30), np.hypot(ax - 0.105, p[:, 2] - 1.277))
    color = blend(color, RUST * 0.55, smoothstep(0.006, 0.003, whiskers) * front * 0.8)

    fur = 0.020 + 0.030 * smoothstep(0.16, 0.34, ax) * smoothstep(1.42, 1.25, p[:, 2])
    fur = np.where(p[:, 2] > 1.68, 0.012, fur)
    tuft = np.minimum(*[ellipsoid(p, vec(s * 0.225, 0.075, 1.655), (0.060, 0.050, 0.045)) for s in (-1, 1)])
    fur = fur + 0.022 * smoothstep(0.02, -0.01, tuft)
    fur *= smoothstep(0.0, 0.02, crease) * smoothstep(0.0, 0.02, inside)
    for s in (-1, 1):
        fur = fur * smoothstep(0.0, 0.035, ellipsoid(p, vec(s * 0.158, 0.266, 1.418), (0.074, 0.069, 0.088)))
    fur *= smoothstep(0.0, 0.03, ellipsoid(p, vec(0, 0.448, 1.345), (0.046, 0.03, 0.031)))
    fur = fur * (0.35 + 0.65 * smoothstep(0.02, 0.09, muzzle))
    fur *= 1 - 0.85 * smoothstep(0.03, 0.0, goggle_strap(p))
    height = -0.004 * dark + 0.0012 * fbm(p, 90, 2, 5)
    return color, np.full(len(p), 0.78), height, None, fur


def paint_flat(color, rough=0.5, metal=0.0, glow=0.0, bumps=0.0, scale=80):
    def paint(p, n):
        shade = 1 + (fbm(p, scale, 3, 2) - 0.5) * 0.12
        return color * shade[:, None], np.full(len(p), rough), bumps * fbm(p, scale, 3, 7), np.full(len(p), glow), None, metal
    return paint


def paint_fur(base, length, tip=None, seed=0):
    def paint(p, n):
        color = blend(base, base * 0.82, fbm(p, 18, 3, seed))
        if tip is not None:
            color = tip(p, n, color)
        return color, np.full(len(p), 0.8), 0.0012 * fbm(p, 90, 2, seed), None, length(p) if callable(length) else np.full(len(p), length)
    return paint


def paint_tongue(p, n):
    q = in_mouth(p)
    color = blend(rgb('#ff7d98'), rgb('#d63e68'), np.maximum(smoothstep(-0.02, -0.13, q[:, 1]), smoothstep(0.010, 0.002, np.abs(q[:, 0])) * 0.55 * smoothstep(0.07, 0.03, q[:, 1])))
    return color, np.full(len(p), 0.30), 0.0008 * fbm(p, 160, 2, 7), None, None


def tail_tip(p, n, color):
    # Rust at the root, cream toward the tip, the edge between them ragged as fur is.
    nearest = np.argmin(((p[:, None, :] - TAIL[None]) ** 2).sum(axis=2), axis=1) / (len(TAIL) - 1)
    color = blend(RUST, color, smoothstep(0.0, 0.35, nearest))
    return blend(color, CREAM, smoothstep(0.52, 0.66, nearest + (fbm(p, 24, 3, 4) - 0.5) * 0.30))


def paint_paw(side):
    a, b = AT[f'hand{side}']
    axis = (b - a) / np.linalg.norm(b - a)
    # Short velvety paw fur trims shorter toward the fingertips so the hand reads cleanly without puffing into a ball.
    fur_len = lambda p: 0.0058 * smoothstep(0.135, 0.050, (p - a) @ axis) + 0.0024
    furry = paint_fur(CREAM, fur_len, seed=3)

    def paint(p, n):
        color, rough, height, glow, fur = furry(p, n)
        pad = np.min([np.linalg.norm(drawn(p, side) - center, axis=1) - size * 1.04 for center, size in pads(side)], axis=0)
        on = smoothstep(0.004, -0.003, pad) * smoothstep(0.05, 0.35, n @ palm_side(side))
        return blend(color, rgb('#ff8fa3'), on), rough - 0.25 * on, height, glow, fur * smoothstep(0.0, 0.016, pad)
    return paint


def paint_shin(p, n):
    """Cream fur down to a ribbed white sock with two stripes."""
    furry = paint_fur(CREAM, 0.018, seed=4)
    color, rough, height, _glow, fur = furry(p, n)
    sock = smoothstep(0.276, 0.270, p[:, 2])
    knit = np.tile(WHITE, (len(p), 1)) * (0.92 + 0.08 * np.sin(np.arctan2(p[:, 1] - 0.01, np.abs(p[:, 0]) - 0.157) * 26))[:, None]
    knit = blend(knit, PINK, smoothstep(0.0085, 0.0065, np.abs(p[:, 2] - 0.263)))
    knit = blend(knit, rgb('#19b9d6'), smoothstep(0.0085, 0.0065, np.abs(p[:, 2] - 0.236)))
    return blend(color, knit, sock), rough, height, None, fur * (1 - sock)


def fabric(p):
    """Ripstop: a fine weave with a stronger thread every centimetre."""
    grid = np.maximum(np.abs(np.sin(p[:, 0] * 314)), np.maximum(np.abs(np.sin(p[:, 1] * 314)), np.abs(np.sin(p[:, 2] * 314))))
    return smoothstep(0.93, 1.0, grid)


def paint_jacket(p, n):
    z, x, y = p[:, 2], p[:, 0], p[:, 1]
    lie, beside = level(p), zip_side(p)
    folds = fbm(p, 16, 4, 21)
    color = blend(PINK, PINK_DEEP, np.clip(folds * 0.75 - 0.15 + smoothstep(0.75, 0.5, z) * 0.35, 0, 1))
    seam = np.abs(((lie - 0.60) / 0.096 + 0.5) % 1 - 0.5) * 0.096
    # Down in the body, plain cloth over the shoulders and in the sleeves: rings of padding make a machine of an arm.
    arm, far, up = on_sleeve(p)
    side = np.where(x > 0, 1.0, -1.0)
    above = n[:, 0] * up[0] * side + n[:, 2] * up[2]
    outside = raglan(p)
    panel = smoothstep(-0.0015, 0.0015, side_panel(p, arm, far, up))
    body = smoothstep(0.001, -0.005, outside) * (1 - panel)
    in_quilt = (z > 0.56) & (z < 0.985) & (beside > 0.030)
    height = 0.0045 * (folds - 0.5) + 0.0006 * fabric(p) - np.where(in_quilt, 0.003 * smoothstep(0.006, 0.0, seam), 0) * body
    # Short creases run out of every seam.
    turn = np.arctan2(x, y)
    row = np.floor((lie - 0.60) / 0.096 + 0.5)
    crease = np.sin(turn * 26 + 9 * noise(p, 9, 5) + row * 2.4) * smoothstep(0.036, 0.004, seam)
    height = height + np.where(in_quilt, 0.0030 * crease, 0) * body
    color = color * (1 - 0.55 * np.where(in_quilt, smoothstep(0.011, 0.001, seam), 0) * body)[:, None]
    # The seam from the collar to the armpit, and folds that fan out of the armpit over chest and sleeve: there the cloth is pulled whenever he lifts an arm.
    stitched = smoothstep(0.0045, 0.0015, np.abs(outside)) * (np.abs(x) > 0.10) * (z > 0.80) * (1 - panel)
    color = color * (1 - 0.35 * stitched)[:, None]
    height = height - 0.0028 * stitched
    px, pz = np.abs(x) - 0.262, z - 0.815
    reach = np.hypot(px, pz)
    fan = np.sin(np.arctan2(pz, px) * 11 + 5 * noise(p, 8, 14)) * smoothstep(0.020, 0.050, reach) * smoothstep(0.140, 0.060, reach)
    height = height + 0.0014 * fan * (1 - panel)
    color = color * (1 - 0.16 * np.clip(-fan, 0, 1))[:, None]
    # Its own shadow lies in the armpit, wherever the arm is.
    color = color * (1 - 0.38 * smoothstep(0.110, 0.020, reach) * smoothstep(0.5, -0.1, above))[:, None]
    rough = 0.52 + 0.18 * folds
    # A panel of the shorts' dark cloth parts arm and body.
    color = blend(color, blend(rgb('#2f3288'), NAVY, np.clip(folds * 0.9, 0, 1)), panel)
    height = height + 0.0018 * panel * np.sin((z - 0.35 * np.abs(y)) * 150)
    rough = rough + 0.26 * panel
    glow = np.zeros(len(p))
    # Reflective band, zip, ribbed hem and collar.
    band = np.where((arm > 0.3) & (far > 0.02), 1, np.abs(lie + 0.20 * np.maximum(0, np.abs(x) - 0.14) - 0.744))
    band = band + panel  # it ends at the dark panel: there every raised arm would pull a corner out of it
    color = blend(color, CYAN, smoothstep(0.022, 0.019, band))
    glow = np.maximum(glow, smoothstep(0.020, 0.017, band) * 0.55)
    edge = smoothstep(0.026, 0.024, band) * smoothstep(0.019, 0.021, band)
    color = blend(color, NAVY, edge)
    ribs = np.maximum(smoothstep(0.553, 0.548, z), smoothstep(0.985, 0.99, z) * (np.abs(x) < 0.19) * smoothstep(0.186, 0.180, np.hypot(x, y)))
    color = blend(color, NAVY, ribs)
    height = height + ribs * 0.0025 * np.sin(turn * 90)
    # The flap's two edges, the zip between them, its slider with a tab.
    front = (y > 0) & (z > 0.505) & (z < 0.99)
    color = blend(color, NAVY, smoothstep(0.0175, 0.0155, beside) * front)
    teeth = smoothstep(0.0095, 0.0075, beside) * front
    links = 0.5 + 0.5 * np.sin(z * 420 + (x > 0) * np.pi)
    color = blend(color, blend(rgb('#8d93b4'), rgb('#f2f4ff'), links), teeth)
    height = height + teeth * 0.003 * links
    tab = box(np.stack([x, np.zeros(len(p)), z], axis=1), vec(0, 0, 0.862), (0.011, 0.01, 0.024), 0.008)
    color = blend(color, NAVY, smoothstep(0.004, 0.002, tab) * front)
    color = blend(color, CYAN, smoothstep(0.000, -0.002, tab) * front)
    # A slanting pocket on either side, closed with a zip of its own.
    aside = np.stack([np.abs(x), np.zeros(len(p)), lie], axis=1)
    slit = capsule(aside, (0.104, 0, 0.616), (0.142, 0, 0.694), 0.0)
    slit = np.where(y > 0, slit, 1)
    color = blend(color, PINK_DEEP * 0.62, smoothstep(0.017, 0.015, slit))
    color = blend(color, rgb('#cfd4e6'), smoothstep(0.0055, 0.0040, slit))
    height = height + 0.004 * smoothstep(0.018, 0.013, slit) - 0.003 * smoothstep(0.007, 0.004, slit)
    pull = np.where(y > 0, capsule(aside, (0.142, 0, 0.690), (0.146, 0, 0.668), 0.0065), 1)
    color = blend(color, CYAN, smoothstep(0.001, -0.001, pull))
    # The company's badge on the chest: a paw in a ring.
    bx, bz = x + 0.066, lie - 0.842
    disc_at = np.where(y > 0, np.hypot(bx, bz) - 0.031, 1)
    color = blend(color, NAVY, smoothstep(0.001, -0.001, disc_at))
    toes = np.hypot(bx / 1.15, bz + 0.007) - 0.0105
    for tx, tz in ((-0.016, 0.005), (-0.006, 0.014), (0.006, 0.014), (0.016, 0.005)):
        toes = np.minimum(toes, np.hypot(bx - tx, bz - tz) - 0.0052)
    emblem = np.maximum(smoothstep(0.001, -0.001, toes) * (disc_at < 0), smoothstep(0.0035, 0.0020, np.abs(disc_at + 0.001)))
    color = blend(color, WHITE, emblem)
    glow = np.maximum(glow * (disc_at > 0.002) * (beside > 0.018), emblem * 0.3)
    height = height + 0.003 * smoothstep(0.002, -0.002, disc_at)
    # One stripe runs from the collar over the shoulder down to the cuff. It breaks only at the elbow: that is what makes a bone of a sleeve.
    line = np.where((above > 0.55) & (np.abs(x) > 0.125) & (z > 0.70), np.abs(y + 0.020), 1)
    color = blend(color, NAVY, smoothstep(0.0245, 0.0225, line))
    color = blend(color, WHITE, smoothstep(0.0175, 0.0155, line))
    height = height + 0.0016 * smoothstep(0.0245, 0.0215, line)
    # Creases on the inside of the elbow, fanning out; a cuff in the jacket's own deeper colour.
    elbow = far - 0.172
    pinch = smoothstep(0.050, 0.005, np.abs(elbow)) * smoothstep(0.01, 0.05, y) * (arm > 0.5)
    height = height + 0.0030 * np.sin(elbow * (150 + 500 * np.clip(y, 0, 0.1)) + 3 * noise(p, 12, 6)) * pinch
    cuff = smoothstep(0.294, 0.298, far) * (arm > 0.5)
    round_ = np.arctan2(y, above)
    color = blend(color, PINK_DEEP * 0.62, cuff)
    height = height + cuff * 0.0022 * np.sin(round_ * 34)
    return color, rough, height, glow, None


def paint_shorts(p, n):
    folds = fbm(p, 14, 4, 51)
    angle, down = leg_frame(p)
    cloth = rgb('#2b2f78')
    color = blend(cloth, NAVY, folds)
    height = 0.005 * (folds - 0.5) + 0.0006 * fabric(p)
    # Creases fan out from the crotch.
    height = height + 0.0022 * np.sin((p[:, 2] + np.abs(p[:, 0]) * 0.7) * 85 + 5 * noise(p, 9, 8)) * smoothstep(0.17, 0.05, np.abs(p[:, 0]))
    stripe = np.abs(angle) * 0.11
    color = blend(color, WHITE, smoothstep(0.021, 0.019, stripe))
    color = blend(color, PINK, smoothstep(0.012, 0.010, stripe))
    edge, flap = patch_pocket(p)
    color = blend(color, cloth * 1.25, smoothstep(0.001, -0.001, edge))
    line = np.maximum(smoothstep(0.004, 0.002, np.abs(edge)), smoothstep(0.028, 0.014, np.abs(flap)) * (edge < 0))
    color, height = blend(color, NAVY * 0.5, line), height - 0.002 * line
    color = blend(color, CYAN, smoothstep(0.17, 0.15, np.abs(angle - 0.86)) * smoothstep(0.045, 0.035, np.abs(flap - 0.03)))
    hem = smoothstep(0.035, 0.025, np.abs(down - 0.86))
    return blend(color, CYAN, hem), 0.62 + 0.2 * folds, height, hem * 0.4, None


def paint_shoe(side):
    x0 = AT[f'foot{side}'][0][0]

    def paint(p, n):
        x, y, z = p[:, 0] - x0, p[:, 1], p[:, 2]
        color = np.tile(WHITE, (len(p), 1)) * (0.94 + 0.08 * fbm(p, 30, 3, 6))[:, None]
        height = 0.0004 * fbm(p, 160, 2, 3)
        toe = smoothstep(0.145, 0.150, y - 0.25 * (z - 0.06))
        color = blend(color, PINK, toe)
        heel = smoothstep(-0.075, -0.080, y + 0.3 * (z - 0.1))
        color = blend(color, NAVY, heel)
        stripe = np.abs(y - 0.02 - (z - 0.08) * 0.9)
        color = blend(color, CYAN, smoothstep(0.021, 0.019, stripe) * (np.abs(x) > 0.045))
        for edge in (np.abs(y - 0.147 + 0.25 * (0.06 - z)), np.abs(y + 0.0775 + 0.3 * (z - 0.1)), np.abs(stripe - 0.024)):
            height = height - 0.0012 * smoothstep(0.003, 0.0, edge)
        under = (np.abs(x) < 0.043) & (y > 0.055) & (y < 0.15) & (z > 0.09)
        color = blend(color, NAVY, under)
        rows = np.maximum(smoothstep(0.35, 0.6, lacing(p, x0)), smoothstep(0.004, 0.002, bow(p, x0)))
        color = blend(color, PINK, rows)
        color = blend(color, PINK_DEEP, smoothstep(0.004, 0.002, sphere(p, vec(x0, 0.088, 0.176), 0.012)))
        height = height + under * rows * 0.002
        sole = smoothstep(0.052, 0.049, z)
        color = blend(color, WHITE, sole)
        tube = smoothstep(0.012, 0.010, np.abs(z - 0.026)) * (np.abs(n[:, 2]) < 0.6)
        color = blend(color, CYAN, tube)
        tread = z < 0.004
        color = np.where(tread[:, None], NAVY, color)
        return color, np.where(sole > 0.5, 0.5, 0.32), height, tube * 0.95, None
    return paint


def stitches(u, v):
    """Chunky stocking stitch, 0 in the gaps to 1 on the yarn: columns of V's along u."""
    column = np.abs((v / 0.026) % 1 - 0.5) * 2
    slant = (u / 0.019 + column * 0.75) % 1
    return np.sqrt(np.clip(np.sin(np.pi * slant), 0, 1)) * smoothstep(1.0, 0.80, column) * smoothstep(-0.12, 0.16, column)


def paint_knit(p, n):
    layers = scarf_layers(p)
    nearest = np.argmin([layer[0] for layer in layers], axis=0)
    across = np.choose(nearest, [layer[1] for layer in layers])
    raised = stitches(np.arctan2(p[:, 1], p[:, 0]) * np.hypot(p[:, 0], p[:, 1]), across)
    color = blend(MINT * 0.50, MINT, raised * 0.85 + fbm(p, 20, 3, 8) * 0.15)
    return color, np.full(len(p), 0.88), 0.0045 * raised, None, None


def paint_eye(s):
    def paint(p, n):
        x, z = (p[:, 0] - s * 0.158) / 0.074, (p[:, 2] - 1.418) / 0.088
        color = np.tile(rgb('#160a1c'), (len(p), 1))
        ring = np.hypot(x * 1.05, (z + 0.10) * 1.0)
        warm = blend(rgb('#2a1024'), rgb('#c2622b'), smoothstep(0.35, -0.85, z))
        color = blend(color, warm, smoothstep(0.90, 0.72, ring))
        color = blend(color, rgb('#08040c'), smoothstep(0.50, 0.42, np.hypot(x * 1.05, z + 0.02)))
        glow = np.zeros(len(p))
        for cx, cz, r, power in ((-0.30, 0.42, 0.27, 1.0), (0.32, -0.42, 0.13, 0.7)):
            shine = smoothstep(r, r * 0.82, np.hypot(x - cx, (z - cz) * 1.1))
            color = blend(color, vec(1, 1, 1), shine)
            glow = np.maximum(glow, shine * power * 0.8)
        return color, np.full(len(p), 0.08), np.zeros(len(p)), glow, None
    return paint


def paint_glass(p, n):
    t = smoothstep(-0.12, 0.12, (p[:, 0] * 0.4 + (p[:, 2] - 1.60)))
    color = blend(rgb('#ff4fc4'), rgb('#3ad8ff'), t)
    return color, np.full(len(p), 0.05), np.zeros(len(p)), np.full(len(p), 0.16), None, 0.55


def paint_strap(p, n):
    q = p - HEAD
    tilt = q[:, 2] - 0.095 - q[:, 1] * 0.36
    color = np.tile(rgb('#4a2bd0'), (len(p), 1))
    color = blend(color, CYAN, smoothstep(0.008, 0.006, np.abs(np.abs(tilt) - 0.017)))
    lines = smoothstep(0.008, 0.006, np.abs(np.abs(tilt) - 0.017))
    return color, np.full(len(p), 0.6), 0.0008 * np.sin((q[:, 0] + q[:, 1]) * 500), lines * 0.45, None


def paint_goggles(p, n):
    color, rough, height, glow, _fur, metal = paint_flat(rgb('#2a1a6e'), 0.28, bumps=0.0002)(p, n)
    # A little tail lamp on the buckle.
    q = p - HEAD
    lamp = smoothstep(0.003, -0.002, box(q, vec(0, -0.36, -0.026), (0.040, 0.05, 0.014), 0.012)) * (n[:, 1] < -0.5)
    return blend(color, rgb('#ff5fc0'), lamp), rough, height, np.maximum(glow, lamp), None, metal


def paint_bag(p, n):
    """Outside a wipe-clean teal with dark corners and the company's paw; inside the foil that keeps soup hot."""
    q = p - PACK
    ax, z = np.abs(q[:, 0]), q[:, 2]
    folds = fbm(p, 14, 4, 61)
    color = blend(rgb('#13b7cf'), rgb('#0b7f9e'), np.clip(folds * 0.6 - 0.1 + smoothstep(0.05, -0.20, z) * 0.35, 0, 1))
    height = 0.003 * (folds - 0.5) + 0.0006 * fabric(p)
    rough, glow = 0.42 + 0.15 * folds, np.zeros(len(p))
    behind = n[:, 1] < -0.5
    corner = np.where(behind | (n[:, 1] > 0.5), PACK_HALF[0] - ax, PACK_HALF[1] - np.abs(q[:, 1]))
    dark = np.maximum(smoothstep(0.030, 0.027, corner), smoothstep(-0.163, -0.167, z))
    color, height = blend(color, NAVY, dark), height + 0.0015 * dark
    # A reflective stripe round it, and a flat pocket with a zip.
    band = np.abs(z + 0.030)
    stripe = smoothstep(0.0125, 0.0105, band)
    color = blend(blend(color, NAVY, smoothstep(0.019, 0.017, band)), CYAN, stripe)
    glow = np.maximum(glow, stripe * 0.6)
    pocket = behind & (ax < 0.118) & (z < -0.05)
    zip_ = np.where(pocket, np.abs(z + 0.075), 1)
    color = blend(blend(color, NAVY, smoothstep(0.010, 0.008, zip_)), rgb('#e8ecff'), smoothstep(0.004, 0.003, zip_))
    # The paw: proportioned cleanly for the narrower delivery pack and readable from afar.
    x, up = q[:, 0], z - 0.075
    paw = np.hypot(x / 1.15, up + 0.025) - 0.040
    for tx, tz in ((-0.062, 0.017), (-0.0235, 0.047), (0.0235, 0.047), (0.062, 0.017)):
        paw = np.minimum(paw, np.hypot((x - tx) * 1.15, up - tz) - 0.019)
    print_ = smoothstep(0.002, -0.002, paw) * behind
    color, glow = blend(color, WHITE, print_), np.maximum(glow, print_ * 0.55)
    inside = (ax < PACK_HALF[0] - 0.012) & (np.abs(q[:, 1]) < PACK_HALF[1] - 0.012) & (p[:, 2] > FLOOR - 0.012)
    foil = 0.5 + 0.5 * np.sin((x + z) * 90) * np.sin((x - z + q[:, 1]) * 90)
    color = np.where(inside[:, None], blend(rgb('#8f9ac4'), rgb('#e6ebff'), foil), color)
    height, rough, glow = np.where(inside, 0.003 * foil, height), np.where(inside, 0.28, rough), np.where(inside, 0.06, glow)
    return color, rough, height, glow, None, np.where(inside, 0.6, 0.0)


def paint_strap_band(p, n):
    x, z = np.abs(p[:, 0]), p[:, 2]
    middle = np.abs(x - 0.116 - 0.08 * np.maximum(0, 0.85 - z))
    front = (p[:, 1] > 0.06) & (z > 0.72)
    color = np.tile(NAVY * 1.25, (len(p), 1))
    line = smoothstep(0.0042, 0.0028, np.abs(middle - 0.0145)) * front
    buckle = smoothstep(0.002, -0.001, np.maximum(np.abs(z - 0.795) - 0.017, middle - 0.021)) * front
    color = blend(blend(color, CYAN, line), rgb('#dfe5f7'), buckle)
    return color, 0.6 - 0.3 * buckle, 0.0008 * np.sin((x + z) * 700) + 0.002 * buckle, line * 0.4 * (1 - buckle), None

def paint_deck(p, n):
    x, y = p[:, 0], p[:, 1]
    top = smoothstep(0.3, 0.6, n[:, 2])
    grip = noise(p, 700, 3)
    dark = blend(rgb('#211a4d'), rgb('#141033'), fbm(p, 12, 3, 4))
    # Chevrons point the way; the underside is a sunset stripe.
    v = (y - np.abs(x) * 0.9)
    chevron = np.where((np.abs(x) < 0.17), smoothstep(0.42, 0.5, np.abs((v / 0.22) % 1 - 0.5) * 2) * smoothstep(0.92, 0.84, np.abs((v / 0.22) % 1 - 0.5) * 2), 0) * (np.abs(y) > 0.36)
    color = blend(dark, PINK, chevron * 0.9)
    under = blend(PINK, rgb('#6a2bff'), smoothstep(-0.8, 0.8, y))
    color = blend(under, color, top)
    return color, 0.45 + 0.4 * top, top * 0.0012 * grip, chevron * top * 0.5, None


def paint_pods(p, n):
    y = np.where(p[:, 1] > 0, p[:, 1] - 0.42, p[:, 1] + 0.42)
    r = np.hypot(p[:, 0], y)
    color = blend(rgb('#3a3f66'), rgb('#22254a'), fbm(p, 20, 3, 6))
    rib = smoothstep(0.7, 0.95, np.abs(np.sin(np.arctan2(y, p[:, 0]) * 12))) * (r > 0.14)
    return color, 0.35 + 0.2 * fbm(p, 30, 2, 1), -0.004 * rib, None, None, 0.8


# ---- skin weights ----

def rigid(name):
    return lambda p: {name: np.ones(len(p))}


def chained(names, blur):
    """Weights along a chain of bones, handing over around each joint."""
    def weights(p):
        out = {}
        left = np.ones(len(p))
        for i, name in enumerate(names[:-1]):
            soft = blur if np.isscalar(blur) else blur[i]
            joint = AT[names[i + 1]][0]
            axis = AT[names[i + 1]][1] - AT[name][0]
            axis = axis / np.linalg.norm(axis)
            over = smoothstep(-soft, soft, (p - joint) @ axis)
            out[name] = left * (1 - over)
            left = left * over
        out[names[-1]] = left
        return out
    return weights


def shoe_weights(side):
    """The sole stays flat on the board; the soft collar, its tongue and the bow lean with his shin."""
    def weights(p):
        soft = smoothstep(0.085, 0.175, p[:, 2] - 0.35 * np.maximum(0, p[:, 1] - 0.06))
        return {f'foot{side}': 1 - soft, f'leg{side}2': soft}
    return weights


def tail_weights(p):
    centre = np.linspace(0, 1, len(TAIL))
    d = ((p[:, None, :] - TAIL[None]) ** 2).sum(axis=2)
    t = centre[np.argmin(d, axis=1)] * 4
    return {f'tail{i + 1}': np.clip(1 - np.abs(t - (i + 0.5)), 0, 1) + (t < 0.5) * (i == 0) + (t > 3.5) * (i == 3) for i in range(4)}


def torso_weights(p):
    low = smoothstep(0.60, 0.76, p[:, 2])
    high = smoothstep(0.76, 0.92, p[:, 2])
    yoke = 0.92 * high * smoothstep(0.08, 0.225, np.abs(p[:, 0])) * smoothstep(0.825, 0.93, p[:, 2])
    out = {'hips': 1 - low, 'spine': low * (1 - high), 'chest': high - yoke, 'clavL': yoke * (p[:, 0] < 0), 'clavR': yoke * (p[:, 0] > 0)}
    # The cloth hands over from body to arm across the whole shoulder, but from upper arm to forearm in two fingers' breadth: less makes a kink, more makes a hose.
    arm, far, _up = on_sleeve(p)
    fore = smoothstep(-0.030, 0.030, far - 0.172)
    out = {bone: share * (1 - arm) for bone, share in out.items()}
    for side, mine in (('L', p[:, 0] < 0), ('R', p[:, 0] > 0)):
        out[f'arm{side}1'], out[f'arm{side}2'] = arm * (1 - fore) * mine, arm * fore * mine
    return out


def shorts_weights(p):
    out = {}
    drop = smoothstep(0.56, 0.44, p[:, 2])
    right = smoothstep(-0.05, 0.05, p[:, 0])
    knee = smoothstep(0.40, 0.32, p[:, 2]) * 0.5
    out['hips'] = 1 - drop
    for side, share in (('L', 1 - right), ('R', right)):
        out[f'leg{side}1'] = drop * share * (1 - knee)
        out[f'leg{side}2'] = drop * share * knee
    return out


def head_weights(p):
    out = {}
    left = np.ones(len(p))
    for side, s in (('L', -1), ('R', 1)):
        beside = p[:, 0] * s > 0.08
        up = smoothstep(1.62, 1.72, p[:, 2]) * beside
        tip = smoothstep(1.76, 1.86, p[:, 2]) * beside
        out[f'ear{side}1'] = up * (1 - tip)
        out[f'ear{side}2'] = up * tip
        left = left - up
    out['jaw'] = jaw_share(p) * left
    out['head'] = left - out['jaw']
    return out


# name, field, low, high, cell, triangles, paint, weights, texture share, fur flow
def build_parts():
    parts = [
        ('head', head, (-0.46, -0.40, 1.0), (0.46, 0.52, 2.0), 0.0080, 13500, paint_head, head_weights, 1.7),
        ('tongue', tongue, (-0.09, 0.15, 1.13), (0.09, 0.46, 1.28), 0.005, 700, paint_tongue, rigid('jaw'), 1.4),
        ('fangs', fangs, (-0.08, 0.36, 1.20), (0.08, 0.41, 1.27), 0.0035, 240, paint_flat(WHITE, 0.25), rigid('head'), 1.0),
        ('nose', nose, (-0.07, 0.39, 1.29), (0.07, 0.50, 1.40), 0.005, 600, paint_flat(INK, 0.22, bumps=0.0006, scale=220), rigid('head'), 1.4),
        ('strap', goggle_strap, (-0.44, -0.40, 1.28), (0.44, 0.40, 1.74), 0.010, 1800, paint_strap, rigid('head'), 1.2),
        ('goggles', goggle_frame, (-0.27, -0.40, 1.30), (0.27, 0.38, 1.76), 0.007, 3200, paint_goggles, rigid('head'), 1.5),
        ('glass', goggle_glass, (-0.24, 0.16, 1.48), (0.24, 0.38, 1.74), 0.007, 700, paint_glass, rigid('head'), 1.3),
        ('jacket', jacket, (-0.62, -0.30, 0.46), (0.62, 0.30, 1.10), 0.0100, 12200, paint_jacket, torso_weights, 1.4),
        ('scarf', scarf, (-0.29, -0.29, 0.88), (0.29, 0.29, 1.17), 0.010, 3000, paint_knit, rigid('chest'), 1.1),
        ('straps', straps, (-0.36, -0.30, 0.60), (0.36, 0.32, 1.04), 0.0085, 1600, paint_strap_band, torso_weights, 1.0),
        ('bag', bag, (-0.28, -0.63, 0.64), (0.28, -0.21, 1.09), 0.0085, 3600, paint_bag, rigid('pack'), 1.2),
        ('bag rim', bag_rim, (-0.29, -0.62, 1.02), (0.29, -0.23, 1.10), 0.0065, 900, paint_flat(CYAN, 0.4, glow=0.85), rigid('pack'), 0.4),
        ('shorts', shorts, (-0.31, -0.23, 0.32), (0.31, 0.23, 0.68), 0.011, 3000, paint_shorts, shorts_weights, 1.0),
        ('tail', tail, (-0.14, -0.60, 0.48), (0.16, -0.06, 1.08), 0.011, 2200, paint_fur(FUR, 0.045, tail_tip, 5), tail_weights, 0.9),
        ('deck', board_deck, (-0.29, -0.94, -0.13), (0.29, 0.94, 0.22), 0.0105, 2600, paint_deck, rigid('board'), 1.0),
        ('board tube', board_tube, (-0.29, -0.94, -0.13), (0.29, 0.94, 0.20), 0.0075, 2600, paint_flat(CYAN, 0.4, glow=1.0), rigid('board'), 0.5),
        ('pods', pods, (-0.19, -0.61, -0.19), (0.19, 0.61, -0.04), 0.009, 2400, paint_pods, rigid('board'), 0.8),
        ('pod lights', pod_lights, (-0.13, -0.55, -0.17), (0.13, 0.55, -0.12), 0.006, 500, paint_flat(rgb('#9af6ff'), 0.4, glow=1.0), rigid('board'), 0.4),
    ]
    for side, s in (('L', -1), ('R', 1)):
        def reach(a, b):
            return (min(s * a, s * b), max(s * a, s * b))
        x0, x1 = reach(0.47, 0.76)
        parts.append((f'paw{side}', paw(side), (x0, -0.15, 0.63), (x1, 0.17, 0.93), 0.0080, 2200, paint_paw(side), paw_weights(side), 1.2))
        x0, x1 = reach(0.05, 0.26)
        parts.append((f'shin{side}', shin(side), (x0, -0.12, 0.05), (x1, 0.14, 0.45), 0.010, 1300, paint_shin, chained([f'leg{side}2', f'foot{side}'], 0.03), 0.9))
        parts.append((f'shoe{side}', shoe(side), (x0, -0.16, -0.02), (x1 + 0.02, 0.27, 0.27), 0.0075, 3000, paint_shoe(side), shoe_weights(side), 1.3))
        x0, x1 = reach(0.07, 0.24)
        parts.append((f'eye{side}', eye(s), (x0 - 0.01, 0.19, 1.31), (x1 + 0.01, 0.34, 1.53), 0.007, 900, paint_eye(s), rigid(f'eye{side}'), 1.8))
        parts.append((f'happy{side}', happy_eye(s), (x0 - 0.03, 0.18, 1.29), (x1 + 0.03, 0.36, 1.55), 0.008, 700, paint_lid(s), rigid(f'happy{side}'), 1.4))
        x0, x1 = reach(0.02, 0.28)
        parts.append((f'shock{side}', shocked_eye(s), (x0, 0.16, 1.28), (x1, 0.39, 1.58), 0.009, 900, paint_shock(s), rigid('shock'), 1.8))
    return parts


def comb(name, p, n):
    """Which way the fur lies: back from the nose on the head, down the limbs, along the tail."""
    if name == 'head':
        flow = (p - vec(0, 0.46, 1.36)) * vec(1, 1.2, 0.8) + vec(0, 0, -0.16)
        flow = np.where((p[:, 2] > 1.66)[:, None], vec(0, -0.1, 1.0), flow)
    elif name == 'tail':
        nearest = np.argmin(((p[:, None, :] - TAIL[None]) ** 2).sum(axis=2), axis=1)
        flow = TAIL[np.minimum(nearest + 1, len(TAIL) - 1)] - TAIL[np.maximum(nearest - 1, 0)]
    else:
        flow = np.tile(vec(0, -0.2, -1), (len(p), 1))
    flow = flow - n * np.sum(flow * n, axis=1, keepdims=True)
    return flow / np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)


def main():
    scene = studio.fresh_scene()
    parts = build_parts()
    verts, faces, normals, part_of, combs = [], [], [], [], []
    weights = []
    start = 0
    for i, (name, field, low, high, cell, triangles, _paint, weigh, _share) in enumerate(parts):
        v, f = mesh_of(field, low, high, cell)
        rough = studio.mesh_object('rough', settle(field, v), f)
        v, t = studio.thin_out(rough, triangles)
        bpy.data.objects.remove(rough)
        v = settle(field, v, 2)
        n = gradient(field, v)
        w = np.zeros((len(v), len(BONES)))
        for bone, share in weigh(v).items():
            w[:, BONE[bone]] += share
        weights.append(w / w.sum(axis=1, keepdims=True))
        verts.append(v)
        normals.append(n)
        combs.append(comb(name, v, n))
        faces.append(t + start)
        part_of.append(np.full(len(t), i))
        start += len(v)
        step(f'{name}: {len(t)} triangles')
    verts, normals, combs, weights = map(np.concatenate, (verts, normals, combs, weights))
    faces, part_of = np.concatenate(faces), np.concatenate(part_of)
    pup = studio.mesh_object('pup', verts, faces)
    shares = np.array([part[-1] for part in parts])
    studio.unwrap(pup, margin=0.003, scale=lambda f: shares[part_of[f]])
    step(f'unwrapped {len(faces)} triangles')

    # Where on the pup is every texel? Bake position and part, then paint in numpy.
    ids = pup.data.attributes.new('part', 'FLOAT', 'FACE')
    ids.data.foreach_set('value', part_of.astype(np.float32))
    nm = pup.data.attributes.new('field normal', 'FLOAT_VECTOR', 'POINT')
    nm.data.foreach_set('vector', normals.astype(np.float32).ravel())

    def emit(source):
        def build(nodes, links, output):
            node = nodes.new('ShaderNodeEmission')
            links.new(node.outputs[0], output.inputs[0])
            source(nodes, links, node.inputs[0])
        return build

    def attribute(name, socket):
        def source(nodes, links, target):
            node = nodes.new('ShaderNodeAttribute')
            node.attribute_name = name
            links.new(node.outputs[socket], target)
        return source

    def position(nodes, links, target):
        links.new(nodes.new('ShaderNodeNewGeometry').outputs['Position'], target)

    baked = {}
    for name, source in (('position', position), ('part', attribute('part', 'Fac')), ('normal', attribute('field normal', 'Vector'))):
        pup.data.materials.clear()
        # Emission cannot be negative, so positions and normals are moved up by 2 and back.
        def shifted(nodes, links, target, source=source, name=name):
            if name == 'part':
                source(nodes, links, target)
                return
            add = nodes.new('ShaderNodeVectorMath')
            add.inputs[1].default_value = (2, 2, 2)
            source(nodes, links, add.inputs[0])
            links.new(add.outputs[0], target)
        pup.data.materials.append(studio.material(name, emit(shifted)))
        baked[name] = studio.bake([pup], 'EMIT', TEXTURE, name, samples=1, margin=0)
    pup.data.materials.clear()
    pup.data.materials.append(studio.material('clay', lambda nodes, links, output: links.new(nodes.new('ShaderNodeBsdfDiffuse').outputs[0], output.inputs[0])))
    scene.world = None
    occlusion = studio.bake([pup], 'AO', TEXTURE, 'ao', samples=96, margin=0)[..., 0]
    step('baked position, normal and occlusion')

    where = baked['position'][..., :3].astype(np.float64) - 2
    facing = baked['normal'][..., :3].astype(np.float64) - 2
    filled = baked['position'][..., 0] > 0.5
    which = np.where(filled, np.round(baked['part'][..., 0]).astype(int), -1)
    size = (TEXTURE, TEXTURE)
    color, rough = np.zeros(size + (3,)), np.full(size, 0.6)
    height, glow, metal = np.zeros(size), np.zeros(size), np.zeros(size)
    fur_at = np.zeros(len(verts))
    for i, part in enumerate(parts):
        at = which == i
        painted = part[6](where[at], facing[at])
        color[at], rough[at], height[at] = painted[0], painted[1], painted[2]
        if painted[3] is not None:
            glow[at] = painted[3]
        if len(painted) > 5:
            metal[at] = painted[5]
        own = np.unique(faces[part_of == i])
        fur = part[6](verts[own], normals[own])[4]
        if fur is not None:
            fur_at[own] = fur
    step('painted')

    # Height to a tangent-space normal map: slopes in metres per metre along u and v.
    def slope(axis):
        def shift(a, by):
            return np.roll(a, by, axis=axis)
        same = (shift(which, 1) == which) & (shift(which, -1) == which)
        run = np.linalg.norm(shift(where, -1) - shift(where, 1), axis=2)
        rise = shift(height, -1) - shift(height, 1)
        return np.where(same & (run > 1e-7) & (run < 0.05), rise / np.maximum(run, 1e-7), 0)
    bump = np.stack([-slope(1), -slope(0), np.ones(size)], axis=2)
    bump /= np.linalg.norm(bump, axis=2, keepdims=True)

    def spread(image, rounds=10):
        """Runs colours out past the edges of the layout, so filtering never picks up the empty parts."""
        image, known = image.copy(), filled.copy()
        for _ in range(rounds):
            for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
                near = np.roll(known, shift, axis) & ~known
                image[near] = np.roll(image, shift, axis)[near]
                known |= near
        return image

    skin = spread(np.concatenate([np.clip(color, 0, 1), glow[..., None]], axis=2))
    surface = spread(np.stack([np.clip(occlusion, 0, 1), rough, metal], axis=2))
    relief = spread(bump * 0.5 + 0.5)
    # A normal's third number follows from the other two, so its place carries the glow.
    studio.save_picture(skin[..., :3], os.path.join(studio.GAME_ART, 'pup-skin.webp'), quality=92)
    studio.save_picture(surface, os.path.join(studio.GAME_ART, 'pup-surface.webp'), srgb=False, quality=88)
    studio.save_picture(np.concatenate([relief[..., :2], skin[..., 3:]], axis=2), os.path.join(studio.GAME_ART, 'pup-relief.webp'), srgb=False, quality=90)

    # ---- the file the game reads ----
    order = np.argsort(-weights, axis=1)[:, :4]
    strongest = np.take_along_axis(weights, order, axis=1)
    strongest /= strongest.sum(axis=1, keepdims=True)
    uv, (v, n, c, fur, b, w), index = studio.unwelded(pup.data, [verts, normals, combs, fur_at, order, strongest])
    pack = studio.Pack()
    pack.info['bones'] = [{'name': name, 'parent': BONE.get(parent, -1), 'at': [round(x, 5) for x in at]} for name, parent, at, _tail in BONES]
    pack.add('position', v.astype(np.float32), 3)
    pack.add('normal', np.concatenate([studio.unit8(n), np.zeros((len(n), 1), np.int8)], axis=1), 4)
    pack.add('uv', np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), 2)
    pack.add('bones', b.astype(np.uint8), 4)
    pack.add('weights', studio.byte(w), 4)
    pack.add('comb', np.concatenate([studio.unit8(c), np.clip(fur[:, None] * 2000, 0, 127).astype(np.int8)], axis=1), 4)
    furry = fur[index.reshape(-1, 3)].max(axis=1) > 0.002
    triangles = index.reshape(-1, 3)
    pack.add('index', np.concatenate([triangles[~furry], triangles[furry]]).ravel().astype(np.uint32), 1)
    pack.info['bare'] = int((~furry).sum() * 3)
    # The bag, for whatever goes into it and whatever must keep out of it: its middle, half its size, and where the snacks lie.
    pack.info['bag'] = {'at': PACK.tolist(), 'half': PACK_HALF.tolist(), 'slots': [[round(float(v), 4) for v in slot] for slot in SLOTS], 'snack': SNACK}
    pack.save(os.path.join(studio.GAME_ART, 'pup.bin'))

    # ---- keep the model, with its skeleton, for moves.py and for people ----
    finish(pup, skin, surface, relief, weights)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(studio.HERE, 'pup.blend'), compress=True)
    look()


def finish(pup, skin, surface, relief, weights):
    pictures = {
        'skin': studio.picture_from('pup skin', skin, alpha=True),
        'surface': studio.picture_from('pup surface', surface, srgb=False),
        'relief': studio.picture_from('pup relief', relief, srgb=False),
    }
    for image in pictures.values():
        image.pack()

    def build(nodes, links, output):
        shader = nodes.new('ShaderNodeBsdfPrincipled')
        links.new(shader.outputs[0], output.inputs[0])
        look_up = {}
        for name, image in pictures.items():
            look_up[name] = nodes.new('ShaderNodeTexImage')
            look_up[name].image = image
        links.new(look_up['skin'].outputs[0], shader.inputs['Base Color'])
        links.new(look_up['skin'].outputs[0], shader.inputs['Emission Color'])
        strength = nodes.new('ShaderNodeMath')
        strength.operation = 'MULTIPLY'
        strength.inputs[1].default_value = 3
        links.new(look_up['skin'].outputs[1], strength.inputs[0])
        links.new(strength.outputs[0], shader.inputs['Emission Strength'])
        split = nodes.new('ShaderNodeSeparateColor')
        links.new(look_up['surface'].outputs[0], split.inputs[0])
        links.new(split.outputs[1], shader.inputs['Roughness'])
        links.new(split.outputs[2], shader.inputs['Metallic'])
        relief_node = nodes.new('ShaderNodeNormalMap')
        links.new(look_up['relief'].outputs[0], relief_node.inputs[1])
        links.new(relief_node.outputs[0], shader.inputs['Normal'])
    pup.data.materials.clear()
    pup.data.materials.append(studio.material('pup', build))

    data = bpy.data.armatures.new('bones')
    rig = bpy.data.objects.new('rig', data)
    bpy.context.collection.objects.link(rig)
    studio.only(rig)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, parent, head_at, tail_at in BONES:
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head_at, tail_at
        bone.roll = 0
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for i, (name, *_rest) in enumerate(BONES):
        group = pup.vertex_groups.new(name=name)
        own = weights[:, i]
        for amount in np.unique(np.round(own[own > 0.002], 2)):
            group.add(np.nonzero(np.round(own, 2) == amount)[0].tolist(), float(amount), 'REPLACE')
    pup.modifiers.new('skin', 'ARMATURE').object = rig
    pup.parent = rig


def look():
    studio.backdrop((0.10, 0.07, 0.20), 0.8)
    studio.lamp('AREA', (2.2, 3.0, 3.4), (0, 0, 1), 260, 2, (1, 0.93, 0.85))
    studio.lamp('AREA', (-2.6, 1.2, 1.6), (0, 0, 1), 120, 1.5, (0.3, 0.85, 1))
    studio.lamp('AREA', (1.5, -2.8, 2.6), (0, 0, 1), 260, 1.5, (1, 0.35, 0.8))
    # The eyes that are shut are only shown by the game when the pup laughs.
    for name in ('happyL', 'happyR', 'shock'):
        bpy.data.objects['rig'].pose.bones[name].scale = (0, 0, 0)
    studio.photograph('pup-front.png', (0.9, 4.6, 1.55), (0.05, 0, 0.93), 70, (900, 1000), 48)
    studio.photograph('pup-back.png', (1.3, -4.4, 1.9), (0.05, 0, 0.93), 70, (900, 1000), 48)
    studio.photograph('pup-face.png', (0.5, 2.6, 1.55), (0, 0.1, 1.45), 75, (1000, 900), 48)


if __name__ == '__main__':
    main()
