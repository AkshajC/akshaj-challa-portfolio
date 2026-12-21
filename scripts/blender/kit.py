"""Small helpers for building the gallery in Blender (bpy as a Python module)."""
import math
import os
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).parent
TEX = HERE / ".textures"
OUT = HERE / ".out"
OUT.mkdir(exist_ok=True)
LITE = "lite" in sys.argv       # simpler models, for phones


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.kernel_optimization_level = "OFF"     # tuning the shaders to each scene sometimes never finishes, and the render waits forever
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU"
    s.view_settings.view_transform = "AgX"
    s.world = bpy.data.worlds.new("world")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    return s


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def material(name, color=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, **extra):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for k, v in extra.items():
        b.inputs[k.replace("_", " ")].default_value = v
    return m


def mesh(name, verts, faces, mat=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    o = link(bpy.data.objects.new(name, me))
    if mat:
        me.materials.append(mat)
    return o


def bevel(o, width, segments=2):
    b = o.modifiers.new("bevel", "BEVEL")
    segments = 1 if LITE else segments
    b.width, b.segments, b.limit_method, b.harden_normals = width, segments, "ANGLE", True
    return o


def box(name, size, at=(0, 0, 0), mat=None, r=0.0, rot=(0, 0, 0), segments=2):
    x, y, z = (v / 2 for v in size)
    v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = mesh(name, v, f, mat)
    o.location, o.rotation_euler = at, rot
    if r:
        bevel(o, r, segments)
    return o


def cyl(name, radius, depth, at=(0, 0, 0), mat=None, axis="z", sides=48, r=0.0, top=None):
    top = radius if top is None else top
    sides = max(8, sides // 2) if LITE else sides
    v, f = [], []
    for i in range(sides):
        a = 2 * math.pi * i / sides
        v += [(radius * math.cos(a), radius * math.sin(a), -depth / 2), (top * math.cos(a), top * math.sin(a), depth / 2)]
    for i in range(sides):
        j = (i + 1) % sides
        f.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    f += [tuple(2 * i for i in reversed(range(sides))), tuple(2 * i + 1 for i in range(sides))]
    o = mesh(name, v, f, mat)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    o.location = at
    o.rotation_euler = {"z": (0, 0, 0), "x": (0, math.pi / 2, 0), "y": (math.pi / 2, 0, 0)}[axis]
    if r:
        bevel(o, r, 2 if sides > 30 else 1)
    return o


def tube(name, points, radius, mat, res=8):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", radius, max(1, res // 4)
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for p, c in zip(sp.points, points):
        p.co = (*c, 1)
    cu.materials.append(mat)
    cu.use_fill_caps = True
    return link(bpy.data.objects.new(name, cu))


def join(objects, name):
    """Apply modifiers and merge into one mesh with its materials kept as slots."""
    dg = bpy.context.evaluated_depsgraph_get()
    made = []
    for o in objects:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
        me.transform(o.matrix_world)
        made.append(link(bpy.data.objects.new(o.name + "_", me)))
        bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in made:
        o.select_set(True)
    bpy.context.view_layer.objects.active = made[0]
    if len(made) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def camera(at, look, lens=60):
    c = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
    c.data.lens = lens
    c.location = at
    c.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = c
    return c


def light(kind, at, look, energy, color=(1, 1, 1), size=0.2, name="light", **kw):
    d = bpy.data.lights.new(name, kind)
    d.energy, d.color = energy, color
    if kind == "AREA":
        d.size = size
    else:
        d.shadow_soft_size = size
    for k, v in kw.items():
        setattr(d, k, v)
    o = link(bpy.data.objects.new(name, d))
    o.location = at
    o.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return o


def render(path, w, h, samples=96):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.cycles.samples, s.cycles.use_denoising = samples, True
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def contact(o, reach=0.16, rays=40, ground=0.0):
    """Contact shading, stored per vertex: how much open space each point can see nearby."""
    from mathutils.bvhtree import BVHTree
    me = o.data
    tree = BVHTree.FromPolygons([tuple(v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    golden = math.pi * (3 - math.sqrt(5))
    ball = [Vector((math.cos(k * golden) * math.sqrt(1 - z * z), math.sin(k * golden) * math.sqrt(1 - z * z), z)) for k in range(rays) for z in (1 - 2 * (k + 0.5) / rays,)]
    values, colours = {}, np.ones(len(me.loops) * 4, np.float32)
    for p in me.polygons:
        for li, vi in zip(p.loop_indices, p.vertices):
            n = p.normal
            key = (vi, round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in values:
                # Start a little inside the face, so an edge does not see only its own corner.
                at = me.vertices[vi].co.lerp(p.center, 0.12) + n * 0.002
                open_ = total = 0.0
                for d in ball:
                    w = d.dot(n)
                    if w <= 0:
                        continue
                    total += w
                    hit = tree.ray_cast(at, d, reach)[3]
                    if d.z < 0 and at.z + d.z * reach < ground:
                        hit = min(reach if hit is None else hit, max(0.0, at.z - ground) / -d.z)
                    open_ += w * (1 if hit is None else min(1, hit / reach) ** 0.7)
                values[key] = open_ / total if total else 1
            v = values[key]
            colours[li * 4:li * 4 + 3] = v
    me.color_attributes.new("AO", "BYTE_COLOR", "CORNER").data.foreach_set("color", colours)
