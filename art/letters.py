"""The alphabets of the neon city, all drawn here. A letter is a few strokes on a 4 by 6 grid, y down; a typeface is
the pen that is dragged along them. So one set of bones gives blades, slabs, balloons and stencils, and the lamps,
the digital clock and the handwriting have bones of their own.

Run: blender -b --factory-startup -P art/letters.py   saves the faces the game writes with, and a specimen sheet.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

BONES = {
    'A': '0,6 0,2 2,0 4,2 4,6|0,4 4,4', 'B': '0,3 3,3 4,2 4,1 3,0 0,0 0,6 3,6 4,5 4,4 3,3', 'C': '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5',
    'D': '0,0 0,6 2.6,6 4,4.6 4,1.4 2.6,0 0,0', 'E': '4,0 0,0 0,6 4,6|0,3 3.2,3', 'F': '4,0 0,0 0,6|0,3 3.2,3', 'G': '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.2 2.4,3.2',
    'H': '0,0 0,6|4,0 4,6|0,3 4,3', 'I': '0,0 0,6', 'J': '3.4,0 3.4,5 2.4,6 1,6 0,5', 'K': '0,0 0,6|4,0 0.1,3.6|1.5,2.4 4,6', 'L': '0,0 0,6 3.6,6',
    'M': '0,6 0,0 2.4,3.2 4.8,0 4.8,6', 'N': '0,6 0,0 4,6 4,0', 'O': '2,0 1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 2,0', 'P': '0,6 0,0 3,0 4,1 4,2.4 3,3.4 0,3.4',
    'Q': '2,0 1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 2,0|2.6,4.4 4.2,6.2', 'R': '0,6 0,0 3,0 4,1 4,2.4 3,3.4 0,3.4|1.9,3.4 4,6', 'S': '4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5',
    'T': '0,0 4,0|2,0 2,6', 'U': '0,0 0,5 1,6 3,6 4,5 4,0', 'V': '0,0 2,6 4,0', 'W': '0,0 1.2,6 2.6,1.8 4,6 5.2,0', 'X': '0,0 4,6|4,0 0,6', 'Y': '0,0 2,3 4,0|2,3 2,6', 'Z': '0,0 4,0 0,6 4,6',
    '0': '2,0 1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 2,0', '1': '0.6,1.3 2.2,0 2.2,6', '2': '0,1.2 1,0 3,0 4,1 4,2.2 0,6 4,6', '3': '0,0 4,0 2,2.5 3,2.5 4,3.5 4,5 3,6 1,6 0,5', '4': '3,6 3,0 0,4.2 4,4.2',
    '5': '3.8,0 0.2,0 0,2.6 3,2.6 4,3.6 4,5 3,6 1,6 0,5', '6': '2.9,0 0,2.9 0,5 1,6 3,6 4,5 4,3.7 3,2.7 0.2,2.7', '7': '0,0 4,0 1.4,6',
    '8': '2,3 1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3 2,3', '9': '1.1,6 4,3.1 4,1 3,0 1,0 0,1 0,2.3 1,3.3 3.8,3.3',
    '!': '0,0 0,3.9|0,5.8 0,6', '?': '0,1 1,0 3,0 4,1 4,2 2,3.4 2,4.2|2,5.8 2,6', "'": '0,0 0,1.4', '.': '0,5.9 0,6', ',': '0.4,5.6 0,6.8', ':': '0,1.7 0,1.9|0,4.7 0,4.9', '-': '0,3 2.4,3', '+': '0,3 3.2,3|1.6,1.4 1.6,4.6',
    'x': '0,2.4 3,5.6|3,2.4 0,5.6', '/': '0,6 2.4,0', '↑': '2,6 2,0|0,2.2 2,0 4,2.2', '↓': '2,0 2,6|0,3.8 2,6 4,3.8', '←': '4.4,3 0,3|2.2,0.8 0,3 2.2,5.2', '→': '0,3 4.4,3|2.2,0.8 4.4,3 2.2,5.2',
    '面': '0,0.2 5.4,0.2|2.9,0.2 2.3,1.6|0.4,1.6 5,1.6 5,6 0.4,6 0.4,1.6|1.9,1.6 1.9,6|3.5,1.6 3.5,6|1.9,3.1 3.5,3.1|1.9,4.5 3.5,4.5',
    '拉': '0,1.5 2,1.5|1.1,0 1.1,5.8 0.4,5.2|0,3.9 2,3.1|3.6,0 3.9,0.9|2.5,1.5 5.4,1.5|3.1,2.4 3.5,4.7|4.9,2.4 4.3,5.3|2.4,5.7 5.5,5.7',
    '包': '1.6,0 0,2|1.2,0.9 5,0.9 5,4 4.2,4|0.9,2.2 3.6,2.2 3.6,3.8 0.9,3.8|0.9,2.2 0.9,6 5.4,6 5.4,5', '大': '0,1.8 5.4,1.8|2.7,0 2.7,1.8 0.2,6|2.7,1.9 5.2,6',
    '茶': '0,0.8 5.4,0.8|1.6,0 1.6,1.6|3.8,0 3.8,1.6|2.7,1.5 0,3.4|2.7,1.5 5.4,3.4|1,3.9 4.4,3.9|2.7,2.9 2.7,6|1.7,4.6 0.8,5.6|3.7,4.6 4.6,5.6',
    '奶': '1.1,0 0.5,3.2 2,5.8|2,1.8 1.5,4 0,5.8|0,1.8 2.1,1.8|2.8,0.6 4.9,0.6 4.5,2.6 5.4,2.6 5.2,5.3 4.6,5.8 4.1,5.4|3.5,0.6 3.4,3.4 2.6,5.8',
    '电': '0.5,1 4.6,1 4.6,4 0.5,4 0.5,1|0.5,2.5 4.6,2.5|2.55,0 2.55,5.1 3.1,5.8 5.2,5.8 5.3,4.8',
    '玩': '0,0.7 2,0.7|0,2.7 2,2.7|1,0.7 1,5|0,5.3 2,4.7|2.8,0.6 5,0.6|2.4,2.3 5.4,2.3|3.4,2.3 3.2,4.2 2.3,5.8|4.3,2.3 4.3,5.2 4.7,5.7 5.5,5.5 5.5,4.6',
    '便': '1.3,0 0,2.6|0.8,1.6 0.8,6|1.9,0.5 5.4,0.5|2.3,1.6 5,1.6 5,3.7 2.3,3.7 2.3,1.6|2.3,2.65 5,2.65|3.65,0.5 3.65,3.7 3.1,4.8 1.7,6|2.3,4.4 3.6,5.3 5.5,6',
    '利': '2.7,0.1 0.5,0.8|0,2 3.1,2|1.6,0.6 1.6,6|1.5,2.2 0,4.4|1.7,2.2 3.1,3.9|3.9,0.9 3.9,4|5.2,0 5.2,5.9 4.5,5.4',
}
BONES = {char: [np.array([[float(v) for v in pair.split(',')] for pair in line.split(' ')]) for line in lines.split('|')] for char, lines in BONES.items()}

# Letters that a sharp face draws its own way: open corners, floating bars.
SHARP = {
    'A': '0,6 0,1.4 1.4,0 4,0 4,6|1.5,3.9 4,3.9', 'B': '0,0 3,0 4,1 4,2 3,3 1.4,3|3,3 4,4 4,5 3,6 0,6 0,0', 'C': '4,0 1.2,0 0,1.2 0,4.8 1.2,6 4,6', 'D': '0,1.5 0,6 2.7,6 4,4.7 4,1.3 2.7,0 0,0', 'E': '4,0 0,0 0,6 4,6|1.5,3 3.7,3',
    'F': '4,0 0,0 0,6|1.5,3 3.7,3', 'G': '4,0 1.2,0 0,1.2 0,4.8 1.2,6 4,6 4,3.1 2.2,3.1', 'K': '0,0 0,6|4,0 1.4,3 4,6', 'M': '0,6 0,0 2.5,2.9 5,0 5,6', 'O': '1.2,0 0,1.2 0,6 2.8,6 4,4.8 4,0 1.2,0', 'P': '0,6 0,0 4,0 4,2.4 2.9,3.5 1.4,3.5',
    'R': '0,6 0,0 4,0 4,2.2 2.9,3.4 1.4,3.4|2.7,3.6 4,6', 'S': '4,0 1,0 0,1 0,2.1 0.9,3 3.1,3 4,3.9 4,5 3,6 0,6', 'U': '0,0 0,4.8 1.2,6 4,6 4,0', 'Y': '0,0 0,2 1.2,3.1 4,3.1|4,0 4,4.8 2.8,6 0.6,6',
    '0': '1.2,0 0,1.2 0,6 2.8,6 4,4.8 4,0 1.2,0', '2': '0,0 4,0 4,2 3,3 1,3 0,4 0,6 4,6', '3': '0,0 4,0 4,6 0,6|1.2,3 4,3', '4': '0,0 0,3.6 4,3.6|3.2,1.4 3.2,6', '5': '4,0 0,0 0,2.8 3,2.8 4,3.8 4,5 3,6 0,6', '6': '3.2,0 1.6,0 0,1.8 0,6 4,6 4,2.8 0,2.8',
    '7': '0,0 4,0 4,1.4 1.8,6', '8': '0,0 4,0 4,6 0,6 0,0|0,2.9 4,2.9', '9': '0.8,6 2.4,6 4,4.2 4,0 0,0 0,3.2 4,3.2', '1': '0.4,0 1.9,0 1.9,6',
}
SHARP = {char: [np.array([[float(v) for v in pair.split(',')] for pair in line.split(' ')]) for line in lines.split('|')] for char, lines in SHARP.items()}

# Lamps: seven rows of five.
LAMPS = {char: [int(rows[i:i + 2], 16) for i in range(0, 14, 2)] for char, rows in {
    'A': '0E11111F111111', 'C': '0E11101010110E', 'D': '1E11111111111E', 'E': '1F10101E10101F', 'G': '0E11101711110E', 'H': '1111111F111111', 'I': '0E04040404040E', 'K': '11121418141211', 'L': '1010101010101F', 'M': '111B1515111111',
    'N': '11191513111111', 'O': '0E11111111110E', 'P': '1E11111E101010', 'R': '1E11111E141211', 'S': '0F10100E01011E', 'T': '1F040404040404', 'W': '11111115151B11', 'X': '11110A040A1111', 'Y': '11110A04040404', '+': '0004041F040400', '2': '0E11010204081F', '4': '02060A121F0202', ' ': '00000000000000'}.items()}

# Which bars of a digital figure are lit: top, two right, bottom, two left, middle.
BARS = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', 'H': 'fegbc'}
BAR_AT = {'a': (0, 0, 4, 0), 'b': (4, 0, 4, 3), 'c': (4, 3, 4, 6), 'd': (0, 6, 4, 6), 'e': (0, 3, 0, 6), 'f': (0, 0, 0, 3), 'g': (0, 3, 4, 3)}

# Handwriting: each small letter begins where the last one let go. A second list is a stroke of its own.
HAND = {
    'N': (3.7, [], [(-0.5, 5.2), (0.2, 6), (0.7, 3.4), (1.0, 0.5), (1.4, 0.8), (2.2, 4.0), (3.0, 5.9), (3.3, 3.6), (3.8, 0.6), (4.7, -0.2)]),
    'L': (3.2, [(3.0, 1.2), (2.5, 0), (1.6, 0.7), (1.35, 3.0), (1.0, 5.2), (0.2, 6), (0.1, 5.2), (1.2, 5.5), (2.4, 6.0), (3.2, 5.3)], []),
    'R': (3.5, [(-0.2, 1.4), (1.0, 0.1), (2.8, 0.2), (2.9, 2.1), (1.2, 3.1), (2.1, 4.4), (2.9, 5.9), (3.7, 5.2)], [(1.1, 0.7), (0.95, 3), (0.5, 6.0)]),
    'o': (2.4, [(1.5, 3.1), (0.6, 3.3), (0.15, 4.7), (0.8, 6), (1.7, 5.5), (1.95, 4.2), (1.5, 3.1), (1.95, 3.8), (2.6, 3.7)], []),
    'd': (2.9, [(1.7, 3.3), (0.8, 3.2), (0.15, 4.7), (0.7, 6), (1.6, 5.4), (2.1, 3.4), (2.35, 0.2), (2.12, 3.5), (2.1, 5.3), (2.5, 6), (3.0, 5.4)], []),
    'l': (1.7, [(0.5, 4.8), (1.4, 2.2), (1.6, 0.5), (1.1, 0.1), (0.7, 1.6), (0.65, 4.8), (1.05, 6), (1.8, 5.3)], []),
    'e': (2.1, [(0.5, 4.9), (1.6, 4.2), (1.5, 3.1), (0.7, 3.3), (0.35, 4.6), (0.9, 6), (1.8, 5.6), (2.3, 4.8)], []),
    's': (2.2, [(0.7, 4.0), (1.2, 2.9), (1.35, 4.0), (1.75, 5.1), (1.1, 6), (0.2, 5.6)], []),
    'a': (2.7, [(1.7, 3.3), (0.8, 3.2), (0.15, 4.7), (0.7, 6), (1.6, 5.2), (1.95, 3.3), (1.95, 5.2), (2.35, 6), (2.9, 5.3)], []),
    'n': (2.8, [(0.35, 3.6), (0.5, 4.6), (0.45, 6), (0.65, 4.3), (1.4, 3.1), (2.0, 3.9), (2.0, 5.3), (2.4, 6), (2.9, 5.4)], []),
    't': (1.9, [(0.6, 4.4), (1.2, 1.2), (0.95, 3.4), (0.9, 5.2), (1.3, 6), (2.0, 5.4)], [(0.1, 2.75), (2.2, 2.45)]),
    'r': (2.3, [(0.4, 4.8), (0.8, 2.9), (1.1, 3.5), (1.9, 3.4), (1.75, 5.0), (2.05, 6), (2.6, 5.3)], []),
    'w': (3.6, [(0.3, 3.7), (0.35, 5.2), (0.9, 6), (1.6, 5.2), (1.8, 3.4), (1.85, 5.2), (2.35, 6), (3.1, 5.0), (3.2, 3.2), (3.7, 3.4)], []),
}


# ---- pens ----

def block(w, h, slant=0.0):
    """Half width, half height, and how far the top leans over: that slant is what cuts the ends of every stroke."""
    return np.array([(-w + slant, -h), (w + slant, -h), (w - slant, h), (-w - slant, h)])


def ball(r, sides=12):
    turns = np.linspace(0, math.tau, sides, endpoint=False)
    return np.stack([np.cos(turns) * r, np.sin(turns) * r], axis=1)


def hull(points):
    points = sorted(map(tuple, np.round(points, 5)))
    halves = []
    for order in (points, points[::-1]):
        chain = []
        for p in order:
            while len(chain) > 1 and (chain[-1][0] - chain[-2][0]) * (p[1] - chain[-2][1]) - (chain[-1][1] - chain[-2][1]) * (p[0] - chain[-2][0]) <= 1e-9:
                chain.pop()
            chain.append(p)
        halves += chain[:-1]
    return np.array(halves)


def drag(line, pen, taper=None):
    """What a pen covers when it is dragged along a line. taper: its size at both ends."""
    n = len(line)
    size = np.ones(n) if taper is None else np.interp(np.linspace(0, 1, n), [0, 1], taper)
    if n == 1:
        return [line[0] + pen]
    return [hull(np.concatenate([line[i] + pen * size[i], line[i + 1] + pen * size[i + 1]])) for i in range(n - 1)]


def soft(line, bend=0.9, steps=5):
    """Rounds the corners of a stroke."""
    if len(line) < 3:
        return line
    out = [line[0]]
    for a, b, c in zip(line[:-2], line[1:-1], line[2:]):
        r = min(bend, np.linalg.norm(b - a) * 0.48, np.linalg.norm(c - b) * 0.48)
        p, q = b + (a - b) / np.linalg.norm(a - b) * r, b + (c - b) / np.linalg.norm(c - b) * r
        out += [(1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q for t in np.linspace(0, 1, steps)]
    return np.array(out + [line[-1]])


# ---- shapes ----

class Shape:
    """Polygons melted into one: corners, triangles, and the closed outlines round them."""

    def __init__(self, pieces, cuts=()):
        verts, faces = [], []
        for piece in [*pieces, *cuts]:
            piece = np.asarray(piece, float)
            x, y = piece[:, 0], piece[:, 1]
            if (x * np.roll(y, -1) - y * np.roll(x, -1)).sum() < 0:
                piece = piece[::-1]
            faces.append(list(range(len(verts), len(verts) + len(piece))))
            verts += [Vector(p) for p in piece]
        at, _e, tris, _v, _f, origin = delaunay_2d_cdt(verts, [], faces, 1, 1e-4)
        self.at = np.array([tuple(v) for v in at])
        self.tris = [tuple(t) for t, of in zip(tris, origin) if of and all(k < len(pieces) for k in of)]
        self.loops = [self.at[loop] for loop in outlines(self.at, self.tris)]


def turn_at(a, b, c):
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])


def outlines(at, tris):
    edges = {(t[i], t[(i + 1) % 3]) for t in tris for i in range(3)}
    after = {}
    for a, b in edges:
        if (b, a) not in edges:
            after.setdefault(a, []).append(b)
    loops = []
    while after:
        start = next(iter(after))
        loop, here = [], start
        while True:
            nexts = after[here]
            if len(nexts) > 1 and loop:  # two outlines touch in a point: keep turning the same way
                d = at[here] - at[loop[-1]]
                nexts.sort(key=lambda k: math.atan2(d[0] * (at[k] - at[here])[1] - d[1] * (at[k] - at[here])[0], d @ (at[k] - at[here])))
            to = nexts.pop()
            if not nexts:
                del after[here]
            loop.append(here)
            here = to
            if here == start:
                break
        keep = [k for i, k in enumerate(loop) if abs(turn_at(at[loop[i - 1]], at[k], at[loop[(i + 1) % len(loop)]])) > 1e-4]
        if len(keep) > 2:
            loops.append(keep)
    return loops


def band(y0, y1, lean=0.0):
    """A cut right across a letter."""
    return np.array([(-9, y0 + 9 * lean), (15, y0 - 15 * lean), (15, y1 - 15 * lean), (-9, y1 + 9 * lean)])


def width_of(lines):
    return max(line[:, 0].max() for line in lines)


def shear(shape_or_points, lean):
    return shape_or_points + np.stack([(3 - shape_or_points[:, 1]) * lean, 0 * shape_or_points[:, 1]], axis=1)


def leaning(pieces, lean):
    return [shear(np.asarray(p, float), lean) for p in pieces]


# The courier badge shares its six-unit grid with drawMark.
MARK = [[[0.3,2.5],[0.4,0.2],[2,1.25],[4,1.25],[5.6,0.2],[5.7,2.5],[5,4.65],[3,5.85],[1,4.65],[0.3,2.5]],[[1.45,2.7],[2.25,2.95]],[[4.55,2.7],[3.75,2.95]],[[2.53,4],[3.47,4],[3,4.45],[2.53,4]]]


# Each pair is x,y on a four by six grid. Spaces lift the pen.
ROUTE = {
    'A': '060210304246 0343', 'B': '00063645443303 0030414233',
    'C': '401001051646', 'D': '06002042442606', 'E': '4010010646 0333',
    'F': '40100106 0333', 'G': '401001051636454323', 'H': '0006 4046 0343',
    'I': '0020 1016 0626', 'J': '20404536160504', 'K': '0006 4003 1346',
    'L': '00051646', 'M': '0600234046', 'N': '06004640',
    'O': '103041453616050110', 'P': '06003041423303', 'Q': '103041453616050110 2446',
    'R': '06003041423303 2346', 'S': '40100102133344453606', 'T': '0040 2026',
    'U': '000516364540', 'V': '0003264340', 'W': '00041623364440', 'X': '0046 0640',
    'Y': '0001234140 2326', 'Z': '004041051646',
    '0': '100105163645413010', '1': '022026 0646', '2': '00304142040646',
    '3': '003041423344453606 1333', '4': '300444 4046', '5': '4000033344453606',
    '6': '40100105163645443303', '7': '0040412316', '8': '130201103041423344453616050413 1333',
    '9': '430301103041453606', 'x': '0246 0642',
}


def terminal(char, heavy):
    if char in ROUTE:
        lines = [np.array(list(map(int, run)), float).reshape(-1, 2) for run in ROUTE[char].split()]
        if char == '0':
            lines.append(np.array([[2, 2.8], [2, 3.2]]))
        if char == 'I':
            lines = [line * [0.65, 1] for line in lines]
        if char in 'MW':
            lines = [line * [1.22, 1] for line in lines]
    else:
        lines = BONES[char]
    if char.isdigit():
        lines = [line * [.96, 1] for line in lines]
    nib = np.array([(-.46, -.22), (-.23, -.43), (.46, -.43), (.46, .22), (.23, .43), (-.46, .43)])
    if heavy:
        nib = np.array([(-.71, -.12), (-.23, -.56), (.71, -.56), (.71, .12), (.23, .56), (-.71, .56)])
    pieces = [piece for line in lines for piece in drag(line, nib)]
    # A shallow speed notch leaves the upright connected.
    cuts = [np.array([(-1, 4.24), (.26, 4.24), (-.23, 4.69), (-1, 4.69)])] if heavy and char.isalnum() else []
    return Shape(pieces, cuts), width_of(lines)


def blade(char):
    return terminal(char, True)


def tech(char):
    return terminal(char, False)


def dial(char):
    """Bevelled segments with a long leading edge for the countdown."""
    pieces = []
    for name in BARS[char]:
        x, y, u, v = BAR_AT[name]
        a, b = np.array([x, y]), np.array([u, v])
        d = (b - a) / np.linalg.norm(b - a)
        n = np.array([-d[1], d[0]]) * .55
        pieces.append([a + .13*d, a + .7*d + n, b - .94*d + n, b - .13*d, b - .7*d - n, a + .94*d - n])
    return Shape(leaning(pieces, .11)), 4.0


def rush(char):
    """Leaning into the wind: a blade whose left side is torn to speed lines."""
    lines = SHARP.get(char, BONES.get(char))
    pieces = [piece for line in lines for piece in drag(line, block(0.80, 0.46, 0.12))]
    cuts = [np.array([(-2, y), (0.9 - 0.1 * i, y), (0.7 - 0.1 * i, y + 0.26), (-2, y + 0.26)]) for i, y in enumerate((1.5, 3.0, 4.5))]
    return Shape(leaning(pieces, 0.24), leaning(cuts, 0.24)), width_of(lines)


def sunset(char):
    """Heavy, with the slats of a setting sun."""
    lines = BONES[char]
    pieces = [piece for line in lines for piece in drag(line, block(0.72, 0.60))]
    return Shape(pieces, [band(y, y + gap) for y, gap in ((2.7, 0.14), (3.6, 0.22), (4.5, 0.30), (5.5, 0.38))]), width_of(lines)


def stencil(char):
    """Sprayed on a crate: heavy slabs held by bridges."""
    lines = BONES[char]
    pieces = [piece for line in lines for piece in drag(line, block(0.78, 0.62))]
    w = width_of(lines)
    middle = 0.0 if char in 'IL1' else w / 2 + (0.5 if char in 'MNT' else 0)
    cut = band(3.2, 3.6) if char in 'ILTHNMUVWKY' else np.array([(middle - 0.17, -2), (middle + 0.17, -2), (middle + 0.17, 9), (middle - 0.17, 9)])
    return Shape(pieces, [cut]), w


def balloon(char, r=0.86):
    """Fat and round, like a bubble-tea dream."""
    lines = [soft(line, 1.3) for line in BONES[char]]
    return Shape([piece for line in lines for piece in drag(line, ball(r))]), width_of(BONES[char])


def deco(char):
    """Tall hotel letters: the left upright is three lines, everything else is thin."""
    lines = [line * (0.72, 1) for line in BONES[char]]
    pieces = [piece for line in lines for piece in drag(line, block(0.17, 0.17))]
    if char not in 'SOC':
        pieces += [piece for x in (0.62, 1.24) for piece in drag(np.array([(x, 0), (x, 6)]), block(0.17, 0.17))]
    else:
        pieces += [piece for line in lines for piece in drag((line - (1.44, 3)) * (0.62, 0.80) + (1.44, 3), block(0.17, 0.17))]
    return Shape(pieces), width_of(lines)


def deco_lines(char):
    """The same letters as bare tubes, for a sign of thin glass."""
    lines = [line * (0.72, 1) for line in BONES[char]]
    if char in 'SOC':
        return lines + [(line - (1.44, 3)) * (0.62, 0.80) + (1.44, 3) for line in lines]
    top, low = (1.6, 6) if char == 'A' else (0.5, 5.5) if char == 'B' else (0, 6)
    return lines + [np.array([(x, top), (x, low)], float) for x in (0.5, 1.0)]


def slab(char):
    """Square, thick and friendly."""
    lines = BONES[char]
    return Shape([piece for line in lines for piece in drag(line, block(0.70, 0.62))]), width_of(lines)


def torn(char):
    """A letter ripped in three by a bad signal: each strip, and how far it slipped."""
    lines = SHARP.get(char, BONES.get(char))
    pieces = [piece for line in lines for piece in drag(line, block(0.72, 0.50, 0.16))]
    return [(Shape(pieces, [band(-9, a), band(b, 15)]), shift) for a, b, shift in ((-2, 1.75, 0.0), (1.9, 3.5, 0.62), (3.65, 9, -0.22))]


def strands(char, count=3, apart=0.46):
    """The letter as noodles: every stroke is a few soft tubes side by side."""
    out = []
    for line in BONES[char]:
        line = soft(line, 1.2)
        way = np.gradient(line, axis=0) if len(line) > 2 else np.repeat(line[1:] - line[:1], 2, axis=0)
        across = np.stack([-way[:, 1], way[:, 0]], axis=1) / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6)
        out += [line + across * apart * (k - (count - 1) / 2) for k in range(count)]
    return out


def noodle(char):
    return Shape([piece for line in strands(char) for piece in drag(line, ball(0.17, 8))]), width_of(BONES[char])


def corp(char):
    """A company that owns every corner shop: heavy, square, with one slit. A small e is an E with a bite taken out."""
    bones = BONES[char.upper()]
    w = width_of(bones)
    cuts = [] if char in 'NI' else [np.array([(-2, 4.3), (0.9, 4.3), (0.9, 4.62), (-2, 4.62)])]
    if char == 'e':
        cuts = [ball(r) + at for r, *at in ((0.95, w + 0.6, 0.1), (0.75, w - 0.5, -0.7), (0.7, w + 0.8, 1.2))]
    return Shape([piece for line in bones for piece in drag(line, block(0.80, 0.62))], cuts), w


def inline(char):
    """Playbill letters: fat, with a bright line running inside every stroke."""
    lines = BONES[char]
    return Shape([piece for line in lines for piece in drag(line, block(0.88, 0.76))], [piece for line in lines for piece in drag(line, block(0.15, 0.15))]), width_of(lines)


def brush(char, pen=None):
    """Characters written with a flat brush: strokes start wide and leave thin; uprights keep their weight."""
    pieces = []
    for line in BONES[char]:
        steep = abs(line[-1, 1] - line[0, 1]) > abs(line[-1, 0] - line[0, 0])
        slope = min(abs(line[-1] - line[0])) > 0.7 and len(line) < 4
        pieces += drag(line, block(0.36, 0.30, 0.13) if pen is None else pen, (1.12, 0.55) if slope else (1.0, 1.06) if steep else (0.92, 1.0))
    return Shape(pieces), width_of(BONES[char])


def digital(char, lit=True):
    """The bars of an old alarm clock. lit=False: the ones that stay dark."""
    pieces = []
    for name, (x0, y0, x1, y1) in BAR_AT.items():
        if (name in BARS[char]) != lit:
            continue
        a, b, t = np.array((x0, y0), float), np.array((x1, y1), float), 0.46
        along = (b - a) / np.linalg.norm(b - a)
        across = np.array((-along[1], along[0])) * t
        a, b = a + along * 0.14, b - along * 0.14
        pieces.append(np.array([a, a + along * t + across, b - along * t + across, b, b - along * t - across, a + along * t - across]))
    return (Shape(leaning(pieces, 0.10)) if pieces else None), 4.0


FACES = {'blade': blade, 'tech': tech, 'rush': rush, 'sunset': sunset, 'stencil': stencil, 'balloon': balloon, 'deco': deco, 'slab': slab, 'brush': brush, 'digital': digital, 'noodle': noodle, 'corp': corp, 'inline': inline}
GAPS = {'blade': 2.0, 'tech': 1.9, 'rush': 2.2, 'sunset': 2.1, 'stencil': 2.2, 'balloon': 2.3, 'deco': 1.7, 'slab': 2.1, 'brush': 1.4, 'digital': 1.9, 'noodle': 2.0, 'corp': 2.9, 'inline': 2.3}
_made = {}


def letter(face, char):
    if (face, char) not in _made:
        _made[face, char] = FACES[face](char)
    return _made[face, char]


def handwriting(text, steps=5):
    """A word as strokes of one long tube, and how wide it is."""
    strokes, run, x = [], [], 0.0
    for char in text:
        if char == ' ':
            strokes.append(run)
            run = []
            x += 2.2
            continue
        wide, joined, alone = HAND[char]
        run += [(x + px, py) for px, py in joined]
        if char == 'N':
            strokes.append(run)
            run = []
        if alone:
            strokes.append([(x + px, py) for px, py in alone])
        x += wide
    strokes.append(run)
    return [flow(np.array(s), steps) for s in strokes if len(s) > 1], x


def flow(points, steps):
    """A smooth line through all of its points."""
    p = np.concatenate([[2 * points[0] - points[1]], points, [2 * points[-1] - points[-2]]])
    out = []
    for a, b, c, d in zip(p[:-3], p[1:-2], p[2:-1], p[3:]):
        for t in np.arange(steps) / steps:
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [points[-1]])


# ---- for the game ----

def path(shape):
    """The outline in the words of a drawing canvas."""
    short = lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')
    return ''.join('M' + 'L'.join(f'{short(x)} {short(y)}' for x, y in loop) + 'Z' for loop in shape.loops)


GAME_FACES = {
    'tech': "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?'.,:-+x/↑↓←→", 'blade': "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?+,.x-:'←→", 'digital': '0123456789',
}


def hud_letter(face, c):
    shape, width = dial(c) if face == "digital" else letter(face, c)
    return [round(width, 2), path(shape)]


def main():
    import studio
    pack = studio.Pack()
    pack.info['faces'] = {face: {'gap': GAPS[face], 'letters': {c: hud_letter(face, c) for c in chars}} for face, chars in GAME_FACES.items()}
    pack.add('none', np.zeros(4, np.float32), 1)
    pack.save(os.path.join(studio.GAME_ART, 'letters.bin'))
    specimen()


def specimen():
    """Every face on one sheet, as flat black outlines in an SVG."""
    rows = [('blade', 'NEON PUP DASH 0123456789 x9 +500'), ('tech', 'GRAB THE GOLD BOXES 0123456789'), ('rush', '24H SNACKS FINAL SPRINT'), ('sunset', 'SUNRISE LINE'), ('stencil', 'DUMPLINGS NOODLE DOCKS'),
            ('balloon', 'MILK TEA BOBA'), ('deco', 'HOTEL BAO'), ('brush', '拉面电玩奶茶便利大包'), ('digital', '24H 0123456789')]
    out, y = [], 10
    for face, text in rows:
        x = 10
        for c in text:
            if c == ' ':
                x += 24
                continue
            shape, wide = letter(face, c)
            out.append(f'<path transform="translate({x},{y}) scale(8)" d="{path(shape)}"/>')
            x += (wide + GAPS[face]) * 8
        y += 72
    for text in ('Noodles', 'Lantern Row'):
        strokes, _wide = handwriting(text)
        for s in strokes:
            out.append(f'<polyline transform="translate(20,{y}) scale(8)" fill="none" stroke="#fff" stroke-width=".55" stroke-linecap="round" points="{" ".join(f"{a:.2f},{b:.2f}" for a, b in s)}"/>')
        y += 72
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out', 'look')
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, 'letters.svg'), 'w', encoding='utf8') as file:
        file.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="{y + 10}" fill="#ff4fd8" fill-rule="evenodd"><rect width="100%" height="100%" fill="#120428"/>{"".join(out)}</svg>')


if __name__ == '__main__':
    main()
