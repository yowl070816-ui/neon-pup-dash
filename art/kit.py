"""A box of parts for hard things: walls with holes, pipes, tubes, awnings and neon lettering, gathered into one mesh.

Every face remembers its material, which neon colour it glows in, how strongly, and how much texture it deserves.
"""
import math
from contextlib import contextmanager

import bpy
import numpy as np

import letters
import studio

# What a glowing face is lit by. The game gives each slot its colour, so one shop can change with the district.
SLOTS = ['none', 'sign', 'trim', 'warm', 'white', 'danger', 'snack', 'door', 'tail']
SLOT = {name: i for i, name in enumerate(SLOTS)}


# How a part moves in the game (see MOVES in game/src/shaders.js). Two numbers from 0 to 1 tell where on the part a corner lies.
MOVES = ['still', 'cloth', 'hang', 'fan', 'chase', 'screen', 'letters', 'spin', 'frames', 'ticker', 'swing', 'bob']
MOVE = {name: i for i, name in enumerate(MOVES)}


def moving(name, corners, phase=0.0):
    """corners: (across, along) of every corner, 0 to 1. phase: 0 to 1, so that no two move as one."""
    corners = np.atleast_2d(np.asarray(corners, float))
    return np.column_stack([np.full(len(corners), MOVE[name]), corners * 255, np.full(len(corners), phase * 255)])


def frame(k, count):
    """For neon that is lit in turns: picture k of count."""
    return moving('frames', (k / 255, count / 255))


class Kit:
    def __init__(self, seed=1):
        self.verts, self.faces, self.normals = [], [], []
        self.mats, self.slots, self.power, self.shares, self.seeds = [], [], [], [], []
        self.count = 0
        self.rng = np.random.default_rng(seed)
        self.move = np.eye(4)
        self.names = []
        self.taken = []  # how much room each part takes up
        self.moves = []  # four numbers a corner: how it moves
        self.spin = None

    @contextmanager
    def spinning(self, x, y, phase=0.0):
        """What is made inside turns about the upright line at x (0 to -2.5) and y (0 to 10), steps of 1 and 4 cm."""
        self.spin = moving('spin', (-x / 2.55, y / 10.2), phase)
        yield
        self.spin = None

    @contextmanager
    def swinging(self, y, z, phase=0.0):
        """What is made inside hangs from y (0 to 10) and z (0 to 15) and swings along the street, steps of 4 and 6 cm."""
        self.spin = moving('swing', (y / 10.2, z / 15.3), phase)
        yield
        self.spin = None

    @contextmanager
    def bobbing(self, out, up, phase=0.0):
        """What is made inside goes out from the wall and up by so many metres (0 to 0.6) and comes back, about once in 4 seconds."""
        self.spin = moving('bob', (out / 0.6, up / 0.6), phase)
        yield
        self.spin = None

    # ---- one lump of faces ----
    def add(self, verts, faces, mat, glow=None, share=1.0, normals=None, seed=None, move=None):
        verts = np.asarray(verts, float) @ self.move[:3, :3].T + self.move[:3, 3]
        move = self.spin if move is None else move
        self.moves.append(np.zeros((len(verts), 4)) if move is None else np.broadcast_to(move, (len(verts), 4)))
        if verts[:, 0].min() < -0.1:
            self.taken.append((verts.min(axis=0), verts.max(axis=0)))
        if mat not in self.names:
            self.names.append(mat)
        slot, power = glow or ('none', 0.0)
        seed = self.rng.random() if seed is None else seed
        for i, face in enumerate(faces):
            face = list(face)
            if normals is None:
                a, b, c = verts[face[0]], verts[face[1]], verts[face[2]]
                n = np.cross(b - a, c - a)
                size = np.linalg.norm(n)
                if size < 1e-12 and len(face) > 3:
                    n = np.cross(c - a, verts[face[3]] - a)
                    size = np.linalg.norm(n)
                if size < 1e-12:
                    continue
                corner = [n / size] * len(face)
            else:
                turned = np.cross(verts[face[1]] - verts[face[0]], verts[face[2]] - verts[face[0]])
                if turned @ (self.move[:3, :3] @ np.mean([normals[k] for k in face], axis=0)) < 0:
                    face = face[::-1]
                corner = [self.move[:3, :3] @ normals[k] for k in face]
            self.faces.append([k + self.count for k in face])
            self.normals.extend(corner)
            self.mats.append(self.names.index(mat))
            self.slots.append(SLOT[slot])
            self.power.append(power)
            self.shares.append(share)
            self.seeds.append(seed)
        self.verts.append(verts)
        self.count += len(verts)

    def quad(self, a, b, c, d, mat, **rest):
        self.add([a, b, c, d], [(0, 1, 2, 3)], mat, **rest)

    def box(self, low, high, mat, bevel=0.0, skip='', **rest):
        """skip: letters of sides left out: x X y Y z Z, capital for the far side."""
        (x0, y0, z0), (x1, y1, z1) = low, high
        rest.setdefault('seed', self.rng.random())
        if not bevel:
            v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
            sides = {'z': (0, 3, 2, 1), 'Z': (4, 5, 6, 7), 'y': (0, 1, 5, 4), 'Y': (2, 3, 7, 6), 'x': (3, 0, 4, 7), 'X': (1, 2, 6, 5)}
            self.add(v, [f for s, f in sides.items() if s not in skip], mat, **rest)
            return
        b = min(bevel, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01)
        v, f, at = [], [], {}
        low, high = np.array(low, float), np.array(high, float)
        for corner in range(8):
            pick = [corner >> i & 1 for i in range(3)]
            for axis in range(3):
                p = [high[i] if pick[i] else low[i] for i in range(3)]
                for i in range(3):
                    if i != axis:
                        p[i] += -b if pick[i] else b
                at[corner, axis] = len(v)
                v.append(p)
        for axis, letters in enumerate(('xX', 'yY', 'zZ')):
            u, w = [i for i in range(3) if i != axis]
            for side in (0, 1):
                if letters[side] in skip:
                    continue
                ring = [(side << axis) | (i << u) | (j << w) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
                f.append([at[c, axis] for c in ring])
            for i in (0, 1):  # bevels along this axis
                for j in (0, 1):
                    base = (i << u) | (j << w)
                    if 'xX yY zZ'.split()[u][i] in skip or 'xX yY zZ'.split()[w][j] in skip:
                        continue
                    f.append([at[base, u], at[base | 1 << axis, u], at[base | 1 << axis, w], at[base, w]])
        for corner in range(8):
            f.append([at[corner, 0], at[corner, 1], at[corner, 2]])
        middle = (low + high) / 2
        v = np.array(v)
        out = []
        for face in f:
            a, b_, c = v[face[0]], v[face[1]], v[face[2]]
            out.append(face if np.cross(b_ - a, c - a) @ (v[face].mean(axis=0) - middle) > 0 else face[::-1])
        self.add(v, out, mat, **rest)

    def tube(self, points, radius, mat, sides=6, caps=True, flow=None, **rest):
        """flow: (move, phase), counted along its length."""
        points = np.asarray(points, float)
        n = len(points)
        if flow:
            far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
            rest['move'] = np.repeat(moving(flow[0], np.stack([0 * far, far / far[-1]], axis=1), flow[1]), sides, axis=0)
        radius = np.broadcast_to(radius, n)
        ahead = np.gradient(points, axis=0)
        ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
        side = np.cross(ahead[0], (0, 0, 1) if abs(ahead[0][2]) < 0.9 else (1, 0, 0))
        verts, normals = [], []
        for i in range(n):
            side = side - ahead[i] * (side @ ahead[i])
            side /= np.linalg.norm(side)
            up = np.cross(ahead[i], side)
            for k in range(sides):
                turn = math.tau * k / sides
                out = side * math.cos(turn) + up * math.sin(turn)
                verts.append(points[i] + out * radius[i])
                normals.append(out)
        faces = [(i * sides + k, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides) for i in range(n - 1) for k in range(sides)]
        faces = [f[::-1] for f in faces]
        rest.setdefault('seed', self.rng.random())
        self.add(verts, faces, mat, normals=normals, **rest)
        if caps:
            first, last = list(range(sides)), list(range((n - 1) * sides, n * sides))
            self.add(verts, [first[::-1], last], mat, normals=[-ahead[0]] * sides + [ahead[-1]] * (len(verts) - sides), **rest)

    def lathe(self, outline, center, mat, sides=16, axis=(0, 0, 1), **rest):
        """Turns an outline of (radius, height) points round an axis."""
        axis = np.asarray(axis, float) / np.linalg.norm(axis)
        side = np.cross(axis, (1, 0, 0) if abs(axis[0]) < 0.9 else (0, 1, 0))
        side /= np.linalg.norm(side)
        up = np.cross(axis, side)
        outline = np.asarray(outline, float)
        slope = np.gradient(outline, axis=0)
        slope /= np.maximum(np.linalg.norm(slope, axis=1, keepdims=True), 1e-9)
        verts, normals = [], []
        for (r, h), (dr, dh) in zip(outline, slope):
            for k in range(sides):
                turn = math.tau * k / sides
                out = side * math.cos(turn) + up * math.sin(turn)
                verts.append(np.asarray(center) + axis * h + out * r)
                normals.append(out * dh - axis * dr)
        n = len(outline)
        faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(n - 1) for k in range(sides)]
        rest.setdefault('seed', self.rng.random())
        self.add(verts, faces, mat, normals=normals, **rest)

    def ball(self, center, radius, mat, sides=10, squash=1.0, **rest):
        turns = np.linspace(-math.pi / 2, math.pi / 2, max(5, sides // 2 + 1))
        self.lathe(np.stack([np.cos(turns) * radius, np.sin(turns) * radius * squash], axis=1), center, mat, sides, **rest)

    def wall(self, origin, right, up, width, height, holes, depth, mat, reveal=None, **rest):
        """A flat wall with rectangular holes (u0, v0, u1, v1), each with sides running depth into the wall."""
        origin, right, up = (np.asarray(a, float) for a in (origin, right, up))
        inward = -np.cross(right, up)
        us = sorted({0, width, *[h[0] for h in holes], *[h[2] for h in holes]})
        vs = sorted({0, height, *[h[1] for h in holes], *[h[3] for h in holes]})
        at = lambda u, v, d=0: origin + right * u + up * v + inward * d
        rest.setdefault('seed', self.rng.random())
        for v0, v1 in zip(vs[:-1], vs[1:]):
            start = None
            for u0, u1 in zip(us[:-1], us[1:]):
                open_ = any(h[0] <= u0 + 1e-6 and u1 <= h[2] + 1e-6 and h[1] <= v0 + 1e-6 and v1 <= h[3] + 1e-6 for h in holes)
                if not open_ and start is None:
                    start = u0
                if open_ and start is not None:
                    self.quad(at(start, v0), at(u0, v0), at(u0, v1), at(start, v1), mat, **rest)
                    start = None
            if start is not None:
                self.quad(at(start, v0), at(width, v0), at(width, v1), at(start, v1), mat, **rest)
        for u0, v0, u1, v1 in holes:
            for (a, b), (c, d) in (((u0, v0), (u1, v0)), ((u1, v0), (u1, v1)), ((u1, v1), (u0, v1)), ((u0, v1), (u0, v0))):
                self.quad(at(a, b), at(a, b, depth), at(c, d, depth), at(c, d), reveal or mat, **{**rest, 'share': rest.get('share', 1) * 0.6})
        return at

    # ---- signs ----
    def on(self, origin, right, up, unit):
        """From a letter's own grid (x right, y down) to the wall it hangs on; d: how far it stands off."""
        origin, right, up = (np.asarray(a, float) for a in (origin, right, up))
        out = np.cross(right, up)
        return lambda p, d=0.0: origin + np.outer(np.atleast_2d(p)[:, 0] * unit, right) - np.outer(np.atleast_2d(p)[:, 1] * unit, up) + out * d, out

    def plate(self, shape, at, out, low, high, face, side, glow=None, share=0.5, shift=(0, 0)):
        """A letter cut from thick sheet: face in front, side round its edges."""
        self.add(at(shape.at + shift, high), shape.tris, face, glow=glow, share=share, normals=np.tile(out, (len(shape.at), 1)))
        for loop in shape.loops:
            n = len(loop)
            self.add(np.concatenate([at(loop + shift, high), at(loop + shift, low)]), [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], side, share=share * 0.4)

    def rim(self, shape, at, high, radius, slot, power, sides=4):
        for loop in shape.loops:
            start = (loop[:1] + loop[-1:]) / 2  # close the ring in the middle of an edge, not at a corner
            self.tube(at(np.concatenate([start, loop, start]), high), radius, 'neon', sides, caps=False, glow=(slot, power), share=0.2)

    def words(self, text, origin, right, up, size, face='blade', how='solid', slot='sign', power=0.8, second='white', align='center', gap=None, down=False, stand=0.05, thick=None, in_turn=False):
        """A name on a wall. face: which alphabet. how: 'solid' lit letters, 'hollow' dark ones ringed with tube, 'both',
        'dark' letters before a lit panel, 'glitch' torn and doubled, 'triple' thin glass, 'strands' noodles, 'dots' lamps. down: stacked."""
        unit = size / 6
        thick = size * 0.10 if thick is None else thick
        origin, right, up = (np.asarray(a, float) for a in (origin, right, up))
        if face == 'hand':
            strokes, total = letters.handwriting(text)
            at, _out = self.on(origin - right * total * unit / 2, right, up, unit)
            for line in strokes:
                self.tube(at(line, stand + 0.02), size * 0.040, 'neon', 6, glow=(slot, power), share=0.25)
                self.tube(at(line + (0.30, 0.34), stand - 0.02), size * 0.018, 'neon', 4, glow=(second, power * 0.6), share=0.12)
            return total * unit
        gap = letters.GAPS.get(face, 1.4) if gap is None else gap
        wide = [2.4 if c == ' ' else 4.8 if face == 'lamps' else letters.letter(face, c)[1] for c in text]
        total = sum(wide) + gap * (len(text) - 1)
        x, y = {'center': -total / 2, 'left': 0, 'right': -total}[align], 0.0
        for i, (char, w) in enumerate(zip(text, wide)):
            before = len(self.moves)
            if char != ' ':
                at, out = self.on(origin + right * (-w / 2 if down else x) * unit - up * y * unit, right, up, unit)
                self.letter(char, at, out, unit, face, how, slot, power, second, stand, thick)
            if in_turn:  # its letters light one after another
                for k in range(before, len(self.moves)):
                    self.moves[k] = np.broadcast_to(moving('letters', (0, 0), i / len(text)), self.moves[k].shape)
            if down:
                y += 7.7
            else:
                x += w + gap
        return total * unit

    def letter(self, char, at, out, unit, face, how, slot, power, second, stand, thick):
        if face == 'lamps':
            for row, bits in enumerate(letters.LAMPS[char]):
                for k in range(5):
                    on, p = bits >> (4 - k) & 1, np.array((k + 0.4, row * 0.95 + 0.15))
                    if how == 'solid' and on:  # fat square pixels
                        a, b = at(p - 0.42, stand)[0], at(p + 0.42, stand + 0.05)[0]
                        self.box(np.minimum(a, b), np.maximum(a, b), 'lamp', glow=(slot, power), share=0.1)
                    elif how == 'dots':
                        self.add(at(p + letters.ball(0.34, 6), stand), [range(6)], 'lamp' if on else 'rubber', glow=(slot, power) if on else None, share=0.06, normals=np.tile(out, (6, 1)))
            return
        if how in ('triple', 'strands'):
            for line in letters.strands(char) if how == 'strands' else letters.deco_lines(char):
                self.tube(at(line, stand), unit * 0.17, 'neon', 5, glow=(slot, power), share=0.2)
            return
        if how == 'glitch':
            for shape, slip in letters.torn(char):
                self.plate(shape, at, out, stand - 0.03, stand + thick * 0.4, 'lamp', 'panel', (second, power * 0.6), shift=(slip * 0.8 - 0.40, 0.24))
                self.plate(shape, at, out, stand + thick * 0.5, stand + thick * 1.2, 'lamp', 'panel', (slot, power), shift=(slip * 0.8, 0))
            return
        shape, _wide = letters.letter(face, char)
        lit = how in ('solid', 'both')
        self.plate(shape, at, out, stand - 0.05, stand + thick, 'lamp' if lit else 'panel', 'panel', (slot, power) if lit else None)
        if how in ('hollow', 'both'):
            self.rim(shape, at, stand + thick + unit * 0.05, unit * (0.17 if how == 'hollow' else 0.12), second if how == 'both' else slot, power if how == 'hollow' else 1.1)
        if face == 'digital':
            ghost = letters.digital(char, lit=False)[0]
            if ghost:
                self.plate(ghost, at, out, stand - 0.05, stand + thick * 0.4, 'rubber', 'panel')

    # ---- is there room? ----
    def claim(self, low, high):
        self.taken.append((np.array(low, float), np.array(high, float)))

    def free(self, low, high):
        """Does nothing that stands out from the wall touch this box?"""
        low, high = np.array(low, float), np.array(high, float)
        high[0] = min(high[0], -0.1)
        return not any((a < high).all() and (b > low).all() for a, b in self.taken)

    # ---- to Blender and to the game ----
    def object(self, name):
        thing = studio.mesh_object(name, np.concatenate(self.verts), self.faces, smooth=False)
        mesh = thing.data
        for title, values in (('mat', self.mats), ('seed', self.seeds), ('slot', self.slots), ('power', self.power)):
            mesh.attributes.new(title, 'FLOAT', 'FACE').data.foreach_set('value', np.array(values, dtype=np.float32))
        return thing

    def export(self, thing, pack, rough_of):
        """Splits vertices by place, normal, uv and face values, and adds them to the pack."""
        mesh = thing.data
        mesh.calc_loop_triangles()
        n = len(mesh.loop_triangles)
        loops, polys = np.empty(n * 3, np.int32), np.empty(n, np.int32)
        mesh.loop_triangles.foreach_get('loops', loops)
        mesh.loop_triangles.foreach_get('polygon_index', polys)
        of = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get('vertex_index', of)
        uv = np.empty(len(mesh.loops) * 2, np.float32)
        mesh.uv_layers.active.data.foreach_get('uv', uv)
        uv = np.round(np.clip(uv.reshape(-1, 2), 0, 1) * 65535).astype(np.int64)
        poly = np.repeat(polys, 3)
        normal = studio.unit8(np.array(self.normals))[loops]
        look = np.stack([
            np.array(self.slots), np.clip(np.array(self.power) * 32, 0, 255),
            np.array([rough_of(name)[0] for name in self.names])[self.mats] * 255, np.array([rough_of(name)[1] for name in self.names])[self.mats] * 255,
        ], axis=1).round().astype(np.uint8)[poly]
        key = np.concatenate([of[loops][:, None], uv[loops], normal, look], axis=1).astype(np.int64)
        _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
        at = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get('co', at)
        pack.add('position', at.reshape(-1, 3)[of[loops][first]].astype(np.float32), 3)
        pack.add('normal', np.concatenate([normal[first], np.zeros((len(first), 1), np.int8)], axis=1), 4)
        pack.add('uv', uv[loops][first].astype(np.uint16), 2)
        pack.add('look', look[first], 4)
        moves = np.concatenate(self.moves)
        if moves.any():
            pack.add('part', np.clip(np.round(moves[of[loops][first]]), 0, 255).astype(np.uint8), 4)
        pack.add('index', inverse.astype(np.uint32).ravel(), 1)
        return n
