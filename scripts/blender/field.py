"""The VEX High Stakes field for the VEX world: field.py [lite]  ->  .out/hd/field[-lite].glb, then pack-hd.py compresses it

  uv run --no-project --python 3.13 --with bpy==5.3.1 field.py [lite]

Everything is in inches, as in src/worlds/vex/field.json, which places the ladder and the stakes. The floor's foam tiles are
one picture: grain, interlocking seams and tape, darkened where the walls, ladder and stakes keep light off it (baked here in
Cycles). Its bumps travel as a normal map. The goal and the ring are separate objects; the site places them, and the robot."""
import json

from vex_parts import *

LAYOUT = json.loads((HERE.parent.parent / "src/worlds/vex/field.json").read_text())
HALF = LAYOUT["size"] / 2
TILE = LAYOUT["tile"]
PX = 1024 if LITE else 2048          # floor picture, across the whole field
WALL = 12.5                          # perimeter height


def blur(a, r):
    """Box blur, twice, along both axes: close enough to a gaussian, with nothing but numpy."""
    for _ in range(2):
        for axis in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if k == axis else (0, 0) for k in range(2)], mode="wrap"), axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


def floor_maps():
    """Albedo (linear) and height, in inches, for the whole floor. Row 0 is the near wall (y = -72), as Blender stores pictures."""
    rng = np.random.default_rng(7)
    n = PX
    inch = n / LAYOUT["size"]
    c = (np.arange(n) + 0.5) / inch - HALF
    x, y = np.meshgrid(c, c)
    # Interlocking edges: each tile's edge runs in and out in rounded tabs about 2.4 in long and 0.8 in deep.
    def seam(u, v):
        k = np.round(u / TILE) * TILE
        wave = 0.42 * np.tanh(3.2 * np.sin(2 * np.pi * v / 4.8))
        slope = 0.42 * 3.2 * (1 - np.tanh(3.2 * np.sin(2 * np.pi * v / 4.8)) ** 2) * np.cos(2 * np.pi * v / 4.8) * 2 * np.pi / 4.8
        d = np.abs(u - k - wave) / np.sqrt(1 + slope ** 2)
        return np.where(np.abs(k) < HALF - 1, d, 99)
    d = np.minimum(seam(x, y), seam(y, x))
    groove = np.exp(-(d / 0.07) ** 2)
    # Foam: a fine pebble, a softer mottle, and each tile a touch lighter or darker than the next.
    pebble = blur(rng.standard_normal((n, n)), 1)
    pebble /= pebble.std()
    mottle = blur(rng.standard_normal((n, n)), max(2, n // 128))
    mottle /= mottle.std()
    tone = rng.uniform(-0.05, 0.05, (6, 6))
    ti = np.clip(((x + HALF) // TILE).astype(int), 0, 5)
    tj = np.clip(((y + HALF) // TILE).astype(int), 0, 5)
    grey = 0.165 * (1 + tone[tj, ti]) * (1 + 0.035 * mottle) * (1 + 0.04 * pebble) * (1 - 0.62 * groove)
    albedo = np.stack([grey * 0.985, grey * 0.995, grey * 1.02], -1)
    # The autonomous line: two strips of white tape down the middle.
    tape = np.zeros_like(x)
    for at in (-3.0, 3.0):
        tape = np.maximum(tape, np.clip(1.0 - (np.abs(x - at) - 0.95) * inch, 0, 1) * (np.abs(y) < HALF - 0.2))
    scuff = np.clip(0.88 + 0.08 * mottle, 0.7, 1.0)
    albedo = albedo * (1 - tape[..., None]) + (np.array([0.7, 0.7, 0.68]) * scuff[..., None]) * tape[..., None]
    height = 0.012 * pebble + 0.006 * mottle - 0.09 * groove + 0.02 * tape
    return albedo, height, inch


def image(name, a, colour):
    img = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False, float_buffer=False)
    img.colorspace_settings.name = colour
    px = np.ones((a.shape[0], a.shape[1], 4), np.float32)
    px[..., :3] = a
    img.pixels.foreach_set(px.ravel())
    img.pack()
    img.filepath_raw, img.file_format = f"//{name}.png", "PNG"
    return img


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def floor():
    bpy.ops.mesh.primitive_plane_add(size=LAYOUT["size"])
    o = bpy.context.object
    o.name = o.data.name = "floor"
    m = bpy.data.materials.new("foam")
    m.use_nodes = True
    o.data.materials.append(m)
    return o


def walls():
    """Aluminium rails top and bottom, a post every tile, and clear panels between."""
    alu = material("rail", (0.55, 0.56, 0.58), 0.38, 1.0)
    clear = material("panel", (0.85, 0.9, 0.95), 0.06, 0.0, Alpha=0.16)
    clear.surface_render_method = "BLENDED"
    parts = []
    for k in range(4):
        rot = R(90 * k, "Z")
        out = HALF + 0.75
        parts.append(box("rail", (LAYOUT["size"] + 3, 1.5, 1.5), (0, out, 0.75), alu, 0.12))
        parts.append(cyl("rail", 0.62, LAYOUT["size"] + 3, (0, out, WALL), alu, "x", 24))
        for i in range(7):
            parts.append(box("post", (1.0, 1.0, WALL), (-HALF + i * TILE, out, WALL / 2), alu, 0.08))
        parts.append(box("panel", (LAYOUT["size"], 0.12, WALL - 1.6), (0, out - 0.2, 1.5 + (WALL - 1.6) / 2), clear))
        bpy.context.view_layer.update()
        for p in parts[-10:]:
            p.matrix_world = rot @ p.matrix_world
    return join(parts, "walls")


def ladder():
    """Four black posts on flared feet at the corners of a diamond, two rungs round it, and a lime frame on top."""
    black = material("ladder", (0.012, 0.012, 0.013), 0.42, 0.2)
    grey = material("rung", (0.09, 0.095, 0.1), 0.36, 0.6)
    lime = material("lime", (0.42, 0.62, 0.02), 0.42)
    posts = [Vector((x, y, 0)) for x, y in LAYOUT["ladder"]]
    parts = []
    for p in posts:
        parts.append(cyl("post", 1.0, 56, p + Vector((0, 0, 28)), black, "z", 24))
        parts.append(cyl("foot", 3.6, 2.2, p + Vector((0, 0, 1.1)), black, "z", 32, 0.2, top=1.4))
    for i in range(4):
        a, b = posts[i], posts[(i + 1) % 4]
        mid, d = (a + b) / 2, b - a
        for z, mat, r in ((18, black, 0.85), (36, grey, 0.85), (55, lime, 1.25)):
            c = cyl("rung", r, d.length + (2.6 if mat is lime else 0), mid + Vector((0, 0, z)), mat, "z", 20)
            c.rotation_euler = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler()
            parts.append(c)
    return join(parts, "ladder")


def stakes():
    """The wall stakes: a post standing up from a bracket on the wall, in its alliance's colour or black for the neutral ones."""
    black = material("stake", (0.012, 0.012, 0.013), 0.42)
    red = material("stake-red", (0.5, 0.012, 0.014), 0.4)
    blue = material("stake-blue", (0.01, 0.12, 0.5), 0.4)
    parts = []
    for kind, mats in (("alliance", (red, blue)), ("neutral", (black, black))):
        for (x, y), mat in zip(LAYOUT["stakes"][kind], mats):
            out = Vector((x, y, 0)).normalized()
            base = Vector((x, y, 0)) + out * 0.5
            bracket = box("bracket", (4.0, 2.0, 3.0), base + Vector((0, 0, WALL - 0.5)), mat, 0.2)
            bracket.rotation_euler = (0, 0, math.atan2(out.y, out.x) + math.pi / 2)
            parts += [bracket, cyl("stake", 0.42, 14, base - out * 1.6 + Vector((0, 0, WALL + 6)), black, "z", 20)]
    return join(parts, "stakes")


def bake_floor(o, albedo, height, inch):
    """Contact shading on the floor from everything that stands on it, baked in Cycles and multiplied into the picture."""
    s = bpy.context.scene
    s.cycles.samples = 64 if LITE else 160
    s.render.bake.margin = 4
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    target = bpy.data.images.new("ao", PX // 2, PX // 2, alpha=False, float_buffer=True)
    nodes = o.data.materials[0].node_tree.nodes
    t = nodes.new("ShaderNodeTexImage")
    t.image = target
    nodes.active = t
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.scene.objects:
        x.select_set(x == o)
    s.world.light_settings.distance = 9.0
    bpy.ops.object.bake(type="AO")
    ao = np.empty(target.size[0] * target.size[1] * 4, np.float32)
    target.pixels.foreach_get(ao)
    ao = ao.reshape(target.size[1], target.size[0], 4)[..., 0]
    ao = np.kron(ao, np.ones((2, 2), np.float32))
    ao = blur(ao.astype(np.float64), 1)
    shade = (0.25 + 0.75 * np.clip(ao, 0, 1)) ** 1.15
    nodes.remove(t)
    bpy.data.images.remove(target)
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    # The final floor: picture (sRGB), normal map from the height, a little sheen on the foam.
    colour = image("field-floor", to_srgb(albedo * shade[..., None]), "sRGB")
    gy, gx = np.gradient(height, 1 / inch)
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    normal = image("field-bumps", n * 0.5 + 0.5, "Non-Color")
    # Half size: the seams and pebbles still read, at a third of the download.
    normal.scale(PX // 2, PX // 2)
    m = o.data.materials[0]
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes["Principled BSDF"]
    c = nodes.new("ShaderNodeTexImage")
    c.image = colour
    links.new(c.outputs["Color"], b.inputs["Base Color"])
    nt = nodes.new("ShaderNodeTexImage")
    nt.image = normal
    nm = nodes.new("ShaderNodeNormalMap")
    links.new(nt.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = 0.86


def pieces():
    """One mobile goal and one ring, at the origin, for the site to place."""
    g = put(goal(), None, "goal")
    g.data = g.data.copy()
    r = put(ring(), None, "ring")
    r.data = r.data.copy()
    return g, r


def main():
    reset()
    o = floor()
    statics = [walls(), ladder(), stakes()]
    albedo, height, inch = floor_maps()
    bake_floor(o, albedo, height, inch)
    for s in statics:
        contact(s, reach=3.0, rays=16 if LITE else 32, ground=0.0)
    root = link(bpy.data.objects.new("field", None))
    for s in [o, *statics]:
        s.parent = root
    g, r = pieces()
    for p in (g, r):
        contact(p, reach=1.2, rays=16 if LITE else 24, ground=0.0)
    tag = "-lite" if LITE else ""
    out = OUT / "hd" / f"field{tag}.glb"
    out.parent.mkdir(exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for x in (root, o, *statics, g, r):
        x.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_apply=True, export_image_format="AUTO")
    tri = sum(sum(len(p.vertices) - 2 for p in x.data.polygons) for x in (o, *statics, g, r))
    print(f"triangles {tri}  file {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
