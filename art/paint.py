"""Paint for the city: each material turns points on a surface into colour. Everything is worked out, nothing is a photo."""
import numpy as np

from sculpt import blend, fbm, noise, rgb, smoothstep


def flat(p, n):
    """Across and up along a surface, whichever way it faces."""
    side = np.abs(n[:, 0]) > np.abs(n[:, 1])
    u = np.where(side, p[:, 1], p[:, 0])
    level = np.abs(n[:, 2]) > 0.7
    return np.where(level, p[:, 0], u), np.where(level, p[:, 1], p[:, 2]), level


def tone(p, color, amount=0.25, scale=3, seed=0):
    return np.asarray(color) * (1 - amount / 2 + amount * fbm(p, scale, 5, seed))[:, None]


def grime(p, n, color, strength=0.5, seed=0):
    """Rain streaks down the walls, splashes at the foot, soot in the corners."""
    u, v, level = flat(p, n)
    streaks = fbm(np.stack([u * 7, v * 0.35, u * 0], axis=1), 1.0, 4, seed + 3)
    blots = fbm(p, 1.3, 5, seed + 9)
    dark = np.clip((streaks - 0.48) * 2.6, 0, 1) * 0.55 + np.clip((blots - 0.5) * 2.4, 0, 1) * 0.5
    foot = smoothstep(1.1, 0.0, p[:, 2] - 0.15 + (streaks - 0.5) * 0.9) * 0.55
    return color * (1 - strength * np.clip(np.where(level, blots * 0.7, dark + foot), 0, 0.92))[:, None]


def plaster(color, chips='#8d8593'):
    def paint(p, n, seed):
        out = tone(p, rgb(color), 0.22, 2.2, 1)
        speck = noise(p, 95, 5)
        out = out * (0.94 + 0.12 * speck)[:, None]
        worn = fbm(p, 1.7, 5, 14)
        edge = smoothstep(0.655, 0.668, worn)
        out = blend(out, tone(p, rgb(chips), 0.4, 18, 8), edge)
        out = out * (1 - 0.35 * smoothstep(0.64, 0.655, worn) * (1 - edge))[:, None]
        crack = np.abs(fbm(p, 1.1, 5, 33) - 0.5)
        out = out * (1 - 0.35 * smoothstep(0.006, 0.0, crack))[:, None]
        return grime(p, n, out, 0.62, 2)
    return paint


def brick(color, mortar='#5b5160'):
    def paint(p, n, seed):
        u, v, level = flat(p, n)
        row = np.floor(v / 0.085)
        x = u / 0.24 + (row % 2) * 0.5
        fu, fv = x % 1, (v / 0.085) % 1
        gap = np.minimum(np.minimum(fu, 1 - fu) * 0.24, np.minimum(fv, 1 - fv) * 0.085)
        own = noise(np.stack([np.floor(x) + 0.5, row + 0.5, 0 * row], axis=1), 1.0, 4)
        out = np.asarray(rgb(color)) * (0.62 + 0.62 * own)[:, None] * (0.88 + 0.24 * fbm(p, 30, 3, 5))[:, None]
        out = out * (1 + 0.22 * smoothstep(0.7, 1.0, fv) - 0.18 * smoothstep(0.3, 0.0, fv))[:, None]
        out = blend(rgb(mortar) * (0.7 + 0.5 * fbm(p, 40, 3, 2))[:, None], out, smoothstep(0.003, 0.008, gap))
        return grime(p, n, out, 0.55, 5)
    return paint


def tiles(color, size=0.16, second=None, grout='#4d4a5e'):
    def paint(p, n, seed):
        u, v, level = flat(p, n)
        a, b = u / size, v / size
        gap = np.minimum(np.minimum(a % 1, 1 - a % 1), np.minimum(b % 1, 1 - b % 1)) * size
        own = noise(np.stack([np.floor(a) + 0.5, np.floor(b) + 0.5, 0 * a], axis=1), 1.0, 7)
        out = np.tile(rgb(color), (len(p), 1))
        if second:
            pick = (np.floor(a) + np.floor(b)) % 2 if size > 0.2 else own > 0.72
            out = np.where(np.asarray(pick, bool)[:, None], rgb(second), out)
        out = out * (0.85 + 0.25 * own + 0.10 * ((b % 1) - 0.5) + 0.06 * ((a % 1) - 0.5))[:, None]
        out = blend(np.tile(rgb(grout) * 0.6, (len(p), 1)), out, smoothstep(0.003, 0.008, gap))
        return grime(p, n, out, 0.42, 7)
    return paint


def metal(color, rust=0.35):
    def paint(p, n, seed):
        out = tone(p, rgb(color), 0.16, 5, 3)
        flakes = fbm(p, 4.5, 5, 21) + 0.12 * noise(p, 40, 2)
        rusty = blend(rgb('#7a3d1e'), rgb('#3a1c14'), fbm(p, 22, 3, 6))
        spots = smoothstep(0.78 - rust * 0.36, 0.84 - rust * 0.36, flakes)
        out = blend(out, rusty, spots)
        scratch = smoothstep(0.93, 1.0, noise(p * np.array([1, 1, 14.0]), 6, 8))
        return grime(p, n, out * (1 + 0.25 * scratch)[:, None], 0.4, 6)
    return paint


def ribbed(color, gap=0.09):
    """A roller shutter: slats, dents and a tide line."""
    def paint(p, n, seed):
        wave = (p[:, 2] / gap) % 1
        shade = 0.62 + 0.55 * np.sin(np.pi * wave) ** 0.6 - 0.35 * smoothstep(0.1, 0.0, wave)
        base = metal(color, 0.45)(p, n, seed)
        return base * shade[:, None]
    return paint


def wood(color):
    def paint(p, n, seed):
        u, v, level = flat(p, n)
        shift = seed * 37
        grain = fbm(np.stack([u * 2 + shift, v * 34, 0 * u + shift], axis=1), 1.0, 4, 3)
        rings = 0.5 + 0.5 * np.sin((v * 60 + grain * 9 + shift))
        out = np.asarray(rgb(color)) * (0.62 + 0.5 * grain + 0.16 * rings)[:, None]
        return out * (0.8 + 0.4 * (seed % 0.37) / 0.37)[:, None]
    return paint


def stripes(first, second, wide=0.42, along=1):
    def paint(p, n, seed):
        band = np.floor(p[:, along] / wide) % 2
        out = np.where(band[:, None] > 0, rgb(first), rgb(second))
        weave = 0.93 + 0.07 * np.sin(p[:, 1] * 500) * np.sin(p[:, 0] * 500)
        folds = 0.86 + 0.28 * fbm(p, 2.4, 4, 5)
        seam = smoothstep(0.0, 0.03, np.abs((p[:, along] / wide) % 1 - 0.5) * -1 + 0.5)
        return out * (weave * folds * (0.75 + 0.25 * seam))[:, None]
    return paint


def cloth(color, second=None):
    def paint(p, n, seed):
        out = tone(p, rgb(color), 0.35, 5, 2)
        if second is not None:
            hue = rgb(second)
            out = np.where((seed % 0.5 > 0.25)[:, None], hue * (0.8 + 0.3 * fbm(p, 5, 4, 2))[:, None], out)
        return out * (0.94 + 0.06 * np.sin(p[:, 2] * 600))[:, None]
    return paint


def plain(color, amount=0.15, dirt=0.25):
    return lambda p, n, seed: grime(p, n, tone(p, rgb(color), amount, 6, 4), dirt, 4)


def window(p, n, seed):
    """Somebody's home: curtains, a lamp, a plant on the sill, each window its own."""
    u, v, level = flat(p, n)
    pick = (seed * 7.31) % 1
    a, b = (seed * 13.7) % 1, (seed * 29.3) % 1
    warm = blend(np.tile(rgb('#ffd9a0'), (len(p), 1)), rgb('#cfe2ff'), (pick > 0.72).astype(float))
    fall = 0.55 + 0.45 * smoothstep(-1.2, 0.8, ((v + a) % 3.0) - 1.5)
    out = warm * fall[:, None]
    folds = 0.5 + 0.5 * np.sin(u * (38 + 20 * a) + 2.5 * fbm(p, 3, 3, 4))
    curtain = blend(rgb('#d97b6b') * np.ones((len(p), 1)), rgb('#8fa8c9'), (b > 0.5).astype(float)) * (0.35 + 0.65 * folds)[:, None]
    drawn = smoothstep(0.0, 0.05, np.abs(((u + a * 1.3) % 1.3) - 0.65) - 0.36 * b)
    out = blend(out, curtain * 0.8, drawn * (pick > 0.25))
    blinds = smoothstep(0.35, 0.5, np.abs((v / 0.07) % 1 - 0.5) * 2)
    return np.where((pick < 0.18)[:, None], out * (0.35 + 0.65 * blinds)[:, None], out)


def dark_glass(p, n, seed):
    u, v, level = flat(p, n)
    sheen = smoothstep(0.2, 0.0, np.abs(((u * 0.8 + v * 0.55 + seed * 5) % 2.2) - 1.0)) * 0.5
    return blend(np.tile(rgb('#101430'), (len(p), 1)), rgb('#3a4a80'), sheen + 0.2 * fbm(p, 1.5, 3, 2))


def poster(p, n, seed):
    """Paste-up: blocks of colour, a big shape, lines of tiny print."""
    u, v, level = flat(p, n)
    palette = np.array([rgb(c) for c in ('#ff4f8b', '#28c7d8', '#ffc53d', '#6d55ff', '#f4f0e6', '#ff7a3c')])
    first = palette[(seed * 53).astype(int) % 6]
    second = palette[(seed * 53).astype(int) * 5 % 6 - 1]
    out = first.copy()
    x, y = (u * 1.4 + seed * 9) % 1 - 0.5, (v * 1.1 + seed * 5) % 1 - 0.5
    ring = np.abs(np.hypot(x, y) - 0.26)
    out = np.where((ring < 0.07)[:, None], second, out)
    out = np.where((np.hypot(x, y) < 0.11)[:, None], rgb('#fff6da'), out)
    print_ = (np.abs((v * 1.1 + seed * 5) % 1 - 0.09) < 0.06) & ((v * 26) % 1 > 0.45) & (noise(np.stack([u * 40, np.floor(v * 26), 0 * u], axis=1), 1, 3) > 0.35)
    out = np.where(print_[:, None], rgb('#241436'), out)
    return grime(p, n, out * (0.8 + 0.35 * fbm(p, 9, 4, 3))[:, None], 0.35, 8)


def goods(p, n, seed):
    """Packets and tins on a shelf: every few centimetres another brand."""
    u, v, level = flat(p, n)
    w = 0.11 + 0.05 * (seed % 0.2) / 0.2
    cell = np.floor(u / w)
    own = noise(np.stack([cell + 0.5, np.floor(v / 0.42) + 0.5, seed * 9], axis=1), 1.0, 11)
    palette = np.array([rgb(c) for c in ('#ff5a5f', '#ffd23f', '#3bceac', '#4f7cff', '#f7f3ea', '#ff9f1c', '#b15cff', '#7fd34e')])
    out = palette[(own * 97).astype(int) % 8]
    label = np.abs(((v / 0.21) % 1) - 0.45) < 0.17
    out = np.where(label[:, None], palette[(own * 211).astype(int) % 8] * 0.5 + 0.5, out)
    f = (u / w) % 1
    return out * (0.35 + 0.65 * smoothstep(0.0, 0.12, np.minimum(f, 1 - f)))[:, None]


def menu(p, n, seed):
    u, v, level = flat(p, n)
    out = np.tile(rgb('#fff2cf'), (len(p), 1))
    head = np.abs((v * 1.0 + seed * 3) % 0.9 - 0.78) < 0.09
    out = np.where(head[:, None], rgb('#e0394f'), out)
    rows = ((v * 11) % 1 > 0.55) & (noise(np.stack([np.floor(u * 38), np.floor(v * 11), 0 * u], axis=1) + 0.5, 1, 9) > 0.34)
    out = np.where((rows & ~head)[:, None], rgb('#4b2a33'), out)
    dish = np.hypot((u * 1.6 + seed) % 1 - 0.5, (v * 1.6 + seed * 2) % 1 - 0.5)
    return np.where((dish < 0.17)[:, None], blend(rgb('#ff9d3c') * np.ones((len(p), 1)), rgb('#fff6e0'), smoothstep(0.12, 0.17, dish)), out)


def graffiti(p, n, seed):
    """A shutter somebody has painted a grinning dog on."""
    out = ribbed('#7b8296')(p, n, seed)
    u, v = p[:, 1] - 5.0, p[:, 2] - 1.55
    spray = 0.03 * (fbm(p, 14, 3, 2) - 0.5)
    halo = np.hypot(u / 1.9, v / 1.15) + spray
    shade = 0.75 + 0.25 * np.sin(np.pi * ((p[:, 2] / 0.09) % 1))
    out = blend(out, rgb('#ff4fb8') * shade[:, None], smoothstep(1.0, 0.93, halo))
    out = blend(out, rgb('#38d9ff') * shade[:, None], smoothstep(0.86, 0.80, np.hypot((u + 0.25) / 1.7, (v - 0.05) / 1.0) + spray) * 0.9)
    head = np.hypot(u / 0.95, v / 0.80)
    ears = np.minimum(np.hypot((np.abs(u) - 0.72) / 0.28, (v - 0.55) / 0.52), 9)
    dog = np.minimum(head, ears) + spray
    out = blend(out, rgb('#ffb347') * shade[:, None], smoothstep(1.0, 0.95, dog))
    out = blend(out, rgb('#fff4dd') * shade[:, None], smoothstep(1.0, 0.93, np.hypot(u / 0.5, (v + 0.30) / 0.36)))
    line = np.abs(dog - 0.99) < 0.035
    eyes = np.hypot((np.abs(u) - 0.40) / 0.10, (v - 0.12) / 0.15) < 1
    snout = np.hypot(u / 0.14, (v + 0.14) / 0.09) < 1
    grin = (np.abs(np.hypot(np.abs(u) - 0.17, (v + 0.27)) - 0.17) < 0.028) & (v < -0.27)
    return np.where((line | eyes | snout | grin)[:, None], rgb('#1c0f2c') * shade[:, None], out)


def lit_paper(p, n, seed):
    """A lantern seen lit: brightest round its belly, dim at both ends, with a thin wire hoop every few centimetres."""
    glow = 0.30 + 0.70 * np.clip(1 - np.abs(n[:, 2]) ** 1.8, 0, 1)
    hoop = smoothstep(0.30, 0.12, np.abs((p[:, 2] / 0.062) % 1 - 0.5))
    fibre = 0.86 + 0.28 * fbm(p, 14, 3, 5)
    return np.asarray(rgb('#fff3e0')) * (glow * fibre * (0.66 + 0.34 * (1 - hoop)))[:, None]


def leaf(p, n, seed):
    return np.asarray(rgb('#3f8f4e')) * (0.5 + 0.9 * fbm(p, 16, 3, 3))[:, None] * (0.75 + 0.5 * seed)[:, None]


def food(p, n, seed):
    palette = np.array([rgb(c) for c in ('#fff3df', '#e8a04c', '#ffe9c2', '#c9632d')])
    return palette[(seed * 41).astype(int) % 4] * (0.8 + 0.3 * fbm(p, 20, 3, 1))[:, None]


def pavement(p, n, seed):
    return tiles('#8d8aa0', 0.4, '#7c7892')(p, n, seed)


# name: (paint, roughness, metal)
MATERIALS = {
    'teal plaster': (plaster('#3f7f86'), 0.85, 0), 'rose plaster': (plaster('#b0677a'), 0.85, 0), 'ochre plaster': (plaster('#c08a4e'), 0.85, 0),
    'blue plaster': (plaster('#5a6ba8'), 0.85, 0), 'grey concrete': (plaster('#8a8798', '#6c6677'), 0.9, 0), 'brick': (brick('#a8503f'), 0.9, 0),
    'dark brick': (brick('#5b4a6b'), 0.9, 0), 'white tile': (tiles('#dfe4ea', 0.15, '#9fd4d4'), 0.25, 0), 'green tile': (tiles('#2f8f7d', 0.15, '#5cc2a4'), 0.22, 0),
    'pink tile': (tiles('#e58ab0', 0.15, '#f5c4d6'), 0.22, 0), 'floor tile': (tiles('#d9cfc0', 0.35, '#54606e'), 0.3, 0), 'inner wall': (plain('#d9c4a6', 0.2, 0.3), 0.8, 0),
    'inner dark': (plain('#4a3f6b', 0.2, 0.3), 0.7, 0), 'frame': (metal('#454a66', 0.15), 0.4, 0.5), 'steel': (metal('#aab2c4', 0.12), 0.3, 0.9), 'iron': (metal('#3b3d55', 0.4), 0.5, 0.6),
    'machine': (metal('#cfd2d8', 0.3), 0.5, 0.2), 'pipe': (metal('#8e8f9e', 0.55), 0.5, 0.4), 'red paint': (metal('#c8324b', -0.05), 0.35, 0.2), 'mint paint': (metal('#4cc9a8', 0.0), 0.35, 0.2),
    'yellow paint': (metal('#f0b52e', 0.05), 0.35, 0.2), 'blue paint': (metal('#3a62d9', 0.0), 0.3, 0.2), 'white paint': (metal('#e9ebf2', -0.1), 0.3, 0.1),
    'shutter': (ribbed('#8a93a8'), 0.5, 0.4), 'graffiti': (graffiti, 0.5, 0.2), 'wood': (wood('#a8693c'), 0.6, 0), 'dark wood': (wood('#5d3a2e'), 0.55, 0),
    'red awning': (stripes('#e8324f', '#fff1e0'), 0.85, 0), 'mint awning': (stripes('#2fbf9c', '#fff6ea'), 0.85, 0), 'blue awning': (stripes('#3156c9', '#ffe08a'), 0.85, 0),
    'cloth': (cloth('#d9455f', '#3a6fc4'), 0.9, 0), 'laundry': (cloth('#e9e4da', '#5fa7c4'), 0.9, 0), 'window': (window, 0.12, 0), 'glass': (dark_glass, 0.08, 0),
    'poster': (poster, 0.7, 0), 'goods': (goods, 0.5, 0), 'menu': (menu, 0.5, 0), 'leaf': (leaf, 0.7, 0), 'food': (food, 0.6, 0), 'neon': (lambda p, n, s: np.ones((len(p), 3)), 0.3, 0),
    'panel': (plain('#1f1a3a', 0.2, 0.15), 0.35, 0.2), 'lamp': (lambda p, n, s: np.ones((len(p), 3)), 0.3, 0), 'rubber': (plain('#1c1a26', 0.3, 0.2), 0.8, 0), 'cable': (plain('#15121f', 0.1, 0), 0.7, 0),
    'lit paper': (lit_paper, 0.8, 0), 'fan': (plain('#23222e', 0.1, 0.1), 0.6, 0.2), 'bin green': (metal('#3f5a55', 0.2), 0.45, 0.2), 'dull blue': (metal('#46587c', 0.15), 0.45, 0.2), 'sack': (plain('#2b2735', 0.35, 0.2), 0.3, 0),
    'enamel': (metal('#c9c3b4', 0.3), 0.4, 0.1), 'terrazzo': (plain('#9c94a4', 0.5, 0.4), 0.6, 0),
    'cardboard': (plain('#b98a58', 0.3, 0.35), 0.9, 0), 'plastic': (plain('#3d7fe0', 0.15, 0.3), 0.4, 0), 'clay pot': (plain('#b4603c', 0.3, 0.3), 0.85, 0), 'paper': (plain('#fff3d6', 0.1, 0.05), 0.8, 0),
    'screen': (lambda p, n, s: poster(p * 2.2, n, s), 0.1, 0), 'steam basket': (stripes('#d8a866', '#b8803f', 0.03, 2), 0.8, 0),
}
