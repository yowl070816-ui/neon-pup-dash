"""What every art script shares: Blender objects from arrays, texture baking, preview renders and the export format."""
import json
import math
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_ART = os.path.join(HERE, '..', 'game', 'art')
LOOK = os.environ.get('LOOK_DIR', os.path.join(HERE, '..', 'out', 'look'))


def fresh_scene(samples=64):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'NONE'):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.refresh_devices()
        found = [d for d in prefs.devices if d.type == kind]
        if found:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            break
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    os.makedirs(LOOK, exist_ok=True)
    os.makedirs(GAME_ART, exist_ok=True)
    return scene


def mesh_object(name, verts, faces, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.asarray(verts).tolist(), [], np.asarray(faces).tolist() if not isinstance(faces, list) else faces)
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', [smooth] * len(mesh.polygons))
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)
    return thing


def thin_out(thing, triangles):
    """Fewer triangles, same silhouette. Returns (verts, triangle indices)."""
    mesh = thing.data
    now = sum(len(p.vertices) - 2 for p in mesh.polygons)
    if now > triangles:
        mod = thing.modifiers.new('fewer', 'DECIMATE')
        mod.ratio = triangles / now
    ready = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    ready.calc_loop_triangles()
    verts = np.empty(len(ready.vertices) * 3)
    ready.vertices.foreach_get('co', verts)
    tris = np.empty(len(ready.loop_triangles) * 3, dtype=np.int32)
    ready.loop_triangles.foreach_get('vertices', tris)
    return verts.reshape(-1, 3), tris.reshape(-1, 3)


def only(*things):
    bpy.ops.object.select_all(action='DESELECT')
    for thing in things:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = things[0]


def unwrap(thing, margin=0.004, angle=62, scale=None):
    """Lays the whole surface out flat. scale(face index array) lets important parts take more room."""
    only(thing)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    if scale is not None:
        mesh = thing.data
        uv = np.empty(len(mesh.loops) * 2)
        mesh.uv_layers.active.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        per_face = scale(np.arange(len(mesh.polygons)))
        loops = np.empty(len(mesh.polygons), dtype=np.int32)
        mesh.polygons.foreach_get('loop_total', loops)
        uv *= np.repeat(per_face, loops)[:, None]
        mesh.uv_layers.active.data.foreach_set('uv', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def picture(name, size, is_float=False, alpha=False):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    w, h = size if isinstance(size, tuple) else (size, size)
    image = bpy.data.images.new(name, w, h, alpha=alpha, float_buffer=is_float)
    if is_float:
        image.colorspace_settings.name = 'Non-Color'
    return image


def pixels(image):
    out = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(out)
    return out.reshape(image.size[1], image.size[0], 4)


def picture_from(name, array, srgb=True, alpha=False):
    h, w = array.shape[:2]
    image = picture(name, (w, h), alpha=alpha)
    image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    full = np.ones((h, w, 4), dtype=np.float32)
    full[..., :array.shape[2]] = array
    if alpha:
        image.alpha_mode = 'CHANNEL_PACKED'
    image.pixels.foreach_set(full.ravel())
    image.update()
    return image


def save_picture(array, file, srgb=True, alpha=False, quality=90):
    image = picture_from('save ' + os.path.basename(file), np.clip(array, 0, 1), srgb, alpha)
    os.makedirs(os.path.dirname(file), exist_ok=True)
    image.filepath_raw = file
    image.file_format = 'WEBP'
    image.save(filepath=file, quality=quality)
    bpy.data.images.remove(image)


def material(name, build):
    """build(nodes, links, output) fills in a fresh node tree."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    output = tree.nodes.new('ShaderNodeOutputMaterial')
    build(tree.nodes, tree.links, output)
    return mat


def bake(things, kind, size, name, samples=32, margin=12, is_float=True, **options):
    """Bakes a pass of `things` (sharing one layout) into a new picture and returns its pixels."""
    scene = bpy.context.scene
    image = picture(name, size, is_float=is_float)
    for thing in things:
        for slot in thing.material_slots:
            nodes = slot.material.node_tree.nodes
            node = nodes.get('bake target') or nodes.new('ShaderNodeTexImage')
            node.name = 'bake target'
            node.image = image
            nodes.active = node
    old = scene.cycles.samples, scene.cycles.use_denoising
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.bake.margin = margin
    scene.render.bake.margin_type = 'EXTEND'
    only(*things)
    bpy.ops.object.bake(type=kind, use_clear=True, margin=margin, **options)
    scene.cycles.samples, scene.cycles.use_denoising = old
    return pixels(image).copy()


def smooth_noise_out(image, mask, rounds=2):
    """A gentle blur that never crosses out of the baked area: takes the grain out of a light bake."""
    out = image.copy()
    m = mask.astype(np.float32)[..., None]
    for _ in range(rounds):
        total = np.zeros_like(out)
        weight = np.zeros(out.shape[:2] + (1,), dtype=np.float32)
        for dy, dx, w in ((0, 0, 4), (0, 1, 2), (0, -1, 2), (1, 0, 2), (-1, 0, 2), (1, 1, 1), (1, -1, 1), (-1, 1, 1), (-1, -1, 1)):
            total += np.roll(out * m, (dy, dx), (0, 1)) * w
            weight += np.roll(m, (dy, dx), (0, 1)) * w
        out = np.where(m > 0, total / np.maximum(weight, 1e-6), out)
    return out


def lamp(kind, at, target, power, size=1.0, color=(1, 1, 1)):
    data = bpy.data.lights.new('lamp', kind)
    data.energy = power
    data.color = color
    if kind == 'AREA':
        data.size = size
    thing = bpy.data.objects.new('lamp', data)
    thing.location = at
    thing.rotation_euler = (Vector(target) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(thing)
    return thing


def photograph(file, at, target, lens=50, size=(900, 900), samples=None):
    scene = bpy.context.scene
    camera = scene.camera
    if camera is None:
        camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
        bpy.context.collection.objects.link(camera)
        scene.camera = camera
    camera.data.lens = lens
    camera.location = at
    camera.rotation_euler = (Vector(target) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = os.path.join(LOOK, file)
    if samples:
        scene.cycles.samples = samples
    bpy.ops.render.render(write_still=True)


def backdrop(color=(0.05, 0.03, 0.12), strength=1.0):
    world = bpy.data.worlds.new('world')
    bpy.context.scene.world = world
    world.use_nodes = True
    node = world.node_tree.nodes.get('Background') or world.node_tree.nodes.new('ShaderNodeBackground')
    node.inputs[0].default_value = (*color, 1)
    node.inputs[1].default_value = strength


# ---- export: one .bin of arrays, with a small JSON index in front ----

class Pack:
    """Arrays by name. The file is: length of the index (u32), the index as JSON, then the arrays, each 4-byte aligned."""

    def __init__(self):
        self.info = {'arrays': {}}
        self.parts = []
        self.size = 0

    def add(self, name, array, per):
        array = np.ascontiguousarray(array)
        kinds = {'float32': 'f32', 'uint32': 'u32', 'uint16': 'u16', 'int16': 'i16', 'uint8': 'u8', 'int8': 'i8'}
        data = array.tobytes()
        self.info['arrays'][name] = {'type': kinds[array.dtype.name], 'per': per, 'at': self.size, 'count': array.size // per}
        self.parts.append(data + b'\0' * (-len(data) % 4))
        self.size += len(self.parts[-1])

    def save(self, file):
        index = json.dumps(self.info, separators=(',', ':')).encode()
        index += b' ' * (-len(index) % 4)
        with open(file, 'wb') as out:
            out.write(struct.pack('<I', len(index)))
            out.write(index)
            for part in self.parts:
                out.write(part)
        print(f'{os.path.basename(file)}: {4 + len(index) + self.size:,} bytes')


def unit8(v):
    return np.clip(np.round(np.asarray(v) * 127), -127, 127).astype(np.int8)


def byte(v):
    return np.clip(np.round(np.asarray(v) * 255), 0, 255).astype(np.uint8)


def unwelded(mesh, vertex_values):
    """GPU vertices of a triangle mesh: one for each different (vertex, uv) pair. Returns uv, picked values, indices."""
    mesh.calc_loop_triangles()
    n = len(mesh.loop_triangles) * 3
    loops = np.empty(n, dtype=np.int32)
    mesh.loop_triangles.foreach_get('loops', loops)
    of = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', of)
    uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    mesh.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)[loops]
    verts = of[loops]
    key = np.stack([verts, np.round(uv[:, 0] * 65535).astype(np.int32), np.round(uv[:, 1] * 65535).astype(np.int32)], axis=1)
    _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return uv[first], [np.asarray(v)[verts[first]] for v in vertex_values], inverse.astype(np.uint32).reshape(-1)


def step(text):
    print('>>', text, flush=True)
    sys.stdout.flush()
