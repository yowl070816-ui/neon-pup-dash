"""Sculpting with distance fields: shapes that melt into each other, turned into clean meshes.

A field is a function from an (n, 3) array of points to n signed distances (negative inside).
"""
import numpy as np


def vec(*v):
    return np.array(v, dtype=np.float64)


def sphere(p, c, r):
    return np.linalg.norm(p - c, axis=1) - r


def ellipsoid(p, c, r):
    r = np.asarray(r, dtype=np.float64)
    q = p - c
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def capsule(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)


def chain(p, points, radii, k=0.03):
    out = None
    for i in range(len(points) - 1):
        piece = capsule(p, points[i], points[i + 1], radii[i], radii[i + 1])
        out = piece if out is None else smooth_union(out, piece, k)
    return out


def box(p, c, half, r=0.0, turn=None):
    q = p - c
    if turn is not None:
        q = q @ turn  # turn: columns are the box's own axes
    q = np.abs(q) - (np.asarray(half, float) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


def disc(p, c, axis, r, half, edge=0.0):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    q = p - c
    along = q @ axis
    out = np.linalg.norm(q - along[:, None] * axis, axis=1)
    d = np.stack([out - (r - edge), np.abs(along) - (half - edge)], axis=1)
    return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(axis=1), 0) - edge


def torus(p, c, axis, major, minor):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    q = p - c
    along = q @ axis
    out = np.linalg.norm(q - along[:, None] * axis, axis=1) - major
    return np.hypot(out, along) - minor


def smooth_union(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smooth_cut(a, b, k):
    """a with b taken out of it."""
    h = np.clip(0.5 - 0.5 * (a + b) / k, 0, 1)
    return a + (-b - a) * h + k * h * (1 - h)


def smoothstep(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def profile(z, knots, values):
    """A smooth curve through (knots, values): Catmull-Rom, flat past the ends."""
    knots, values = np.asarray(knots, float), np.asarray(values, float)
    slopes = np.gradient(values, knots)
    z = np.clip(z, knots[0], knots[-1])
    i = np.clip(np.searchsorted(knots, z) - 1, 0, len(knots) - 2)
    w = knots[i + 1] - knots[i]
    t = (z - knots[i]) / w
    t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * values[i] + (t3 - 2 * t2 + t) * w * slopes[i]
            + (-2 * t3 + 3 * t2) * values[i + 1] + (t3 - t2) * w * slopes[i + 1])


def curve(points, n):
    """n points along a smooth curve through `points`."""
    points = np.asarray(points, float)
    t = np.linspace(0, len(points) - 1, n)
    knots = np.arange(len(points))
    return np.stack([profile(t, knots, points[:, i]) for i in range(points.shape[1])], axis=1)


def gradient(field, p, e=1e-3):
    g = np.empty_like(p)
    for i in range(3):
        step = np.zeros(3)
        step[i] = e
        g[:, i] = field(p + step) - field(p - step)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def settle(field, p, rounds=3):
    """Moves points onto the surface of the field."""
    for _ in range(rounds):
        p = p - field(p)[:, None] * gradient(field, p)
    return p


def mesh_of(field, low, high, step):
    """Surface nets: one vertex in every cell the surface passes, a quad round every edge it crosses."""
    low, high = np.asarray(low, float), np.asarray(high, float)
    axes = [np.arange(low[i], high[i] + step, step) for i in range(3)]
    shape = tuple(len(a) for a in axes)
    grid = np.stack(np.meshgrid(*axes, indexing='ij'), axis=-1).reshape(-1, 3)
    d = np.concatenate([field(part) for part in np.array_split(grid, max(1, len(grid) // 400000))]).reshape(shape)
    inside = d < 0

    total = np.zeros(tuple(n - 1 for n in shape) + (3,))
    count = np.zeros(tuple(n - 1 for n in shape))
    corner = np.stack(np.meshgrid(*[np.arange(n - 1) for n in shape], indexing='ij'), axis=-1).astype(float)

    def cells(array, o):
        return array[tuple(slice(o[i], shape[i] - 1 + o[i]) for i in range(3))]

    for axis in range(3):
        others = [i for i in range(3) if i != axis]
        for u in (0, 1):
            for v in (0, 1):
                a = [0, 0, 0]
                a[others[0]], a[others[1]] = u, v
                b = list(a)
                b[axis] = 1
                da, db = cells(d, a), cells(d, b)
                hit = (da < 0) != (db < 0)
                t = np.where(hit, da / np.where(hit, da - db, 1), 0)
                at = corner + np.array(a, float)
                at[..., axis] += t
                total += at * hit[..., None]
                count += hit
    used = count > 0
    index = np.full(used.shape, -1)
    index[used] = np.arange(used.sum())
    verts = low + total[used] / count[used][:, None] * step

    faces = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        first = [slice(None)] * 3
        second = [slice(None)] * 3
        first[axis], second[axis] = slice(0, -1), slice(1, None)
        a, b = inside[tuple(first)], inside[tuple(second)]
        for flip, hits in ((False, a & ~b), (True, b & ~a)):
            at = np.argwhere(hits)
            at = at[(at[:, u] > 0) & (at[:, v] > 0) & (at[:, u] < shape[u] - 1) & (at[:, v] < shape[v] - 1)]
            ring = []
            for du, dv in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
                c = at.copy()
                c[:, u] += du
                c[:, v] += dv
                ring.append(index[c[:, 0], c[:, 1], c[:, 2]])
            quad = np.stack(ring, axis=1)
            faces.append(quad[:, ::-1] if flip else quad)
    return verts, np.concatenate(faces)


# ---- noise for painting ----

def _hash(i, seed):
    x = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 2147483647 + seed * 974711) & 0xFFFFFFFF
    x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((x ^ (x >> 16)) & 0xFFFF) / 65535.0


def noise(p, scale, seed=0):
    q = p * scale
    base = np.floor(q).astype(np.int64)
    f = q - base
    f = f * f * (3 - 2 * f)
    out = np.zeros(len(p))
    for corner in range(8):
        o = np.array([corner & 1, (corner >> 1) & 1, (corner >> 2) & 1])
        w = np.prod(np.where(o, f, 1 - f), axis=1)
        out += w * _hash(base + o, seed)
    return out


def fbm(p, scale, octaves=4, seed=0):
    total, size, out = 0.0, 1.0, 0.0
    for i in range(octaves):
        out = out + size * noise(p, scale * 2 ** i, seed + i * 17)
        total += size
        size *= 0.5
    return out / total


def rgb(text):
    return np.array([int(text[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def blend(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a + (b - a) * t
