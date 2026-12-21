"""The basalt cliff and its niches, as real displaced stone. Units are metres; +y goes into the wall."""
import numpy as np
from kit import *

TILE = 2.1                      # wall width per exhibit
W, H, D = 1.5, 3.05, 1.7         # the opening
GROUND, TOP = -0.42, 4.5        # floor of the room, top of the wall
LIP = 0.075                     # how far the rock rounds over into the niche
LAMP = (0.0, 0.98)              # lamp position on the ceiling
COUNT = 6
ROW = TILE * COUNT              # the rock repeats after this, so a copy of the last tile continues the first
CENTRES = [(k - (COUNT - 1) / 2) * TILE for k in range(COUNT)]
COOL, WARM = (0.88, 0.94, 1.0), (1, 0.76, 0.5)     # light on the stone, light on the lamp and the object
_maps = {}


def height(name):
    """A scan's height map as an array, centred on zero, rows running upward."""
    if name not in _maps:
        im = bpy.data.images.load(str(TEX / f"{name}_disp_4k.exr"))
        im.colorspace_settings.name = "Non-Color"
        w, h = im.size
        a = np.empty(w * h * im.channels, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(h, w, im.channels)[..., 0]
        lo, hi = np.percentile(a, [0.5, 99.5])
        _maps[name] = (a - np.median(a)) / (hi - lo)
    return _maps[name]


def sample(a, u, v):
    """Bilinear lookup that wraps, so the scans tile."""
    h, w = a.shape
    x, y = (u % 1) * w, (v % 1) * h
    x0, y0 = np.floor(x).astype(int) % w, np.floor(y).astype(int) % h
    fx, fy = x - np.floor(x), y - np.floor(y)
    x1, y1 = (x0 + 1) % w, (y0 + 1) % h
    return (a[y0, x0] * (1 - fx) + a[y0, x1] * fx) * (1 - fy) + (a[y1, x0] * (1 - fx) + a[y1, x1] * fx) * fy


def swell(x, z, seed=0):
    """Slow, large movement in the rock, so the cliff is not one flat sheet."""
    r = np.random.default_rng(seed)
    out = np.zeros_like(x)
    for k in range(9):
        f = 1.32 ** k
        a, p = r.uniform(0, 6.283, 2)
        turns = round(np.cos(a) * f * ROW / 6.283)      # whole waves along the row
        out += np.sin(x * turns * 6.2832 / ROW + z * np.sin(a) * f + p) / (1 + k * 0.8)
    return out / 3


class Rock:
    def __init__(self, scan="rock_face_03", size=ROW / 4, relief=0.26, turn=False):
        self.scan, self.size, self.relief, self.turn = scan, size, relief, turn

    def uv(self, x, z):
        return (z / self.size + 0.13, -x / self.size + 0.4) if self.turn else (x / self.size + 0.31, z / self.size + 0.17)

    def __call__(self, x, z):
        return self.relief * sample(height(self.scan), *self.uv(x, z)) + 0.05 * swell(x, z)


def grid(name, pos, uv, mat, keep=None):
    """A mesh from (rows, cols, 3) positions. Faces touching a dropped point are left out."""
    n, m = pos.shape[:2]
    i = np.arange(n * m).reshape(n, m)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    if keep is not None:
        q = q[keep.reshape(-1)[q].all(1)]
    me = bpy.data.meshes.new(name)
    me.vertices.add(n * m)
    me.vertices.foreach_set("co", pos.astype(np.float32).ravel())
    me.loops.add(q.size)
    me.loops.foreach_set("vertex_index", q.ravel().astype(np.int32))
    me.polygons.add(len(q))
    me.polygons.foreach_set("loop_start", np.arange(0, q.size, 4, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(q), bool))
    layer = me.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", uv.reshape(-1, 2)[q.ravel()].astype(np.float32).ravel())
    me.update(calc_edges=True)
    me.validate()
    o = link(bpy.data.objects.new(name, me))
    me.materials.append(mat)
    return o


def chips(t, side, across=0.0):
    """Breaks along the edge of an opening, read from the same stone. `across` is the distance from the edge."""
    a = height("rock_face_03")
    across = across + 0 * t
    return 0.05 * sample(a, t / 2.3, across / 2.3 + side * 0.213 + 0.07) + 0.03 * sample(a, t / 0.8, across / 0.8 + side * 0.37 + 0.4)


def rim(rock, x, z):
    """How deep the rounded lip ends, so the lining can start exactly there."""
    return LIP * 1.3 - 0.3 * rock(x, z) - 0.002


def axis(lo, hi, step, edges=(), fine=None):
    """Evenly spaced, with extra points around the edges of an opening."""
    a = [np.linspace(lo, hi, int(round((hi - lo) / step)) + 1)]
    for e in edges if fine else ():
        a.append(np.arange(e - LIP * 1.3, e + LIP * 1.3, fine))
    return np.unique(np.round(np.concatenate(a), 4))


def cliff(rock, mat, x0, x1, niches, step=0.004, z0=GROUND - 0.1, z1=TOP, fine=None):
    """The front of the wall, with a rounded, chipped hole for each niche: {number: centre x}."""
    xs = axis(x0, x1, step, [c + s * W / 2 for c in niches.values() for s in (-1, 1) if x0 < c < x1], fine)
    zs = axis(z0, z1, step, (0, H), fine)
    x, z = np.meshgrid(xs, zs)
    keep = np.ones(x.shape, bool)

    def edge(k, cx):
        ax, az = np.abs(x - cx) - W / 2, np.abs(z - H / 2) - H / 2
        dx = ax + chips(z, k * 4 + np.sign(x - cx), ax)
        dz = az + chips(x, k * 4 + 2.5 + 0.5 * np.sign(z - H / 2), az)
        return dx, dz, np.where((dx > 0) & (dz > 0), np.hypot(dx, dz), np.maximum(dx, dz))

    for k, cx in niches.items():
        # Slide the first points inside the opening onto its edge, so the edge is a clean line and not a staircase.
        first = edge(k, cx)[2]
        keep &= first > -(fine or step) * 1.01
        for _ in range(3):
            dx, dz, d = edge(k, cx)
            move = (d < 0) & keep
            x = np.where(move & (dx >= dz), x - np.sign(x - cx) * d, x)
            z = np.where(move & (dx < dz), z - np.sign(z - H / 2) * d, z)
    out = rock(x, z)
    for k, cx in niches.items():
        d = np.maximum(edge(k, cx)[2], 0)
        # Calm the relief beside the opening, then round it over into the niche.
        near = np.clip(d / 0.3, 0, 1)
        out = out * (0.3 + 0.7 * near * near * (3 - 2 * near))
        t = np.clip(1 - d / LIP, 0, 1)
        out = out - np.where(d < LIP, LIP * 1.3 * (1 - np.sqrt(np.clip(1 - t * t, 0, 1))), 0)
    pos = np.stack([x, -out, z], -1)
    u, v = rock.uv(x, z)
    return grid("cliff", pos, np.stack([u, v], -1), mat, keep)


def lining(rock, mats, cx, step=0.005, back_relief=0.2, k=0):
    """Back wall, sides, ceiling and shelf of one niche. Each grows out of the chipped lip."""
    made = {}
    ys = np.linspace(0, 1, int((D + 0.12) / step) + 1) ** 1.15      # 0 at the lip, 1 just past the back wall

    def run(p, start, t, side, reach):
        """Real depth, and how far the edge's chips still push the surface there. Fine breaks die out at once, broad ones run on."""
        y = start + (D + 0.12 - start) * p
        fine, broad = chips(t, side), sum(chips(t + o, side) for o in np.linspace(-0.12, 0.12, 13)) / 13
        return y, (fine - broad) * np.exp(-((y - start) / 0.025) ** 2) + broad * np.exp(-((y - start) / reach) ** 2)

    def surface(name, a, b, put, relief, seed, mat):
        p, q = np.meshgrid(a, b)
        mp, mq = p * (D if a is ys else 1), q * (D if b is ys else 1)
        n = relief * sample(height(rock.scan), mp / rock.size + seed * 0.37, mq / rock.size + seed * 0.61)
        at = np.round(put(p, q, n), 6)          # vanishingly small heights leave black specks in the render
        made[name] = grid(name, at, np.stack([mp / rock.size + seed * 0.37, mq / rock.size + seed * 0.61], -1), mat)

    xs, zs = np.arange(-W / 2 - 0.04, W / 2 + 0.04, step), np.arange(-0.03, H + 0.03, step)
    surface("back", xs, zs, lambda p, q, n: np.stack([cx + p, D - n, q], -1), back_relief, 1 + cx, mats["back"])

    def upright(s):
        def put(p, q, n):
            y, c = run(p, rim(rock, cx + s * W / 2 + 0 * q, q), q, k * 4 + s, 0.4)
            return np.stack([cx + s * (W / 2 - c - n * np.clip((y - 0.1) / 0.2, 0, 1)), y, q], -1)
        return put

    def level(s, edge, reach):
        def put(p, q, n):
            y, c = run(q, rim(rock, cx + p, edge + 0 * p), cx + p, k * 4 + 2.5 + 0.5 * s, reach)
            return np.stack([cx + p, y, edge - s * (c + n * np.clip((y - 0.1) / 0.2, 0, 1))], -1)
        return put

    surface("left", ys, zs, upright(-1), 0.022, 2 + cx, mats["side"])
    surface("right", ys, zs, upright(1), 0.022, 3 + cx, mats["side"])
    surface("ceiling", xs, ys, level(1, H, 0.4), 0.012, 4 + cx, mats["side"])
    surface("shelf", xs, ys, level(-1, 0, 0.12), 0.0, 5 + cx, mats["shelf"])
    return made


def basalt(name, rock, value=0.055, rough=(0.42, 0.75), bump=0.5, tint=(0.96, 0.96, 1.05)):
    """Any scan, recoloured to blue-black stone. Its own light and dark patches are kept, its hue is not."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    uv = n.new("ShaderNodeUVMap")

    def image(file, data):
        t = n.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(str(TEX / file), check_existing=True)
        if data:
            t.image.colorspace_settings.name = "Non-Color"
        t.interpolation = "Cubic"
        l.new(uv.outputs[0], t.inputs[0])
        return t.outputs[0]

    grey = n.new("ShaderNodeRGBToBW")
    l.new(image(f"{rock.scan}_diff_4k.jpg", False), grey.inputs[0])
    ramp = n.new("ShaderNodeMapRange")
    for k, v in enumerate((0.05, 0.4, value * 0.45, value * 1.7)):
        ramp.inputs[k + 1].default_value = v
    l.new(grey.outputs[0], ramp.inputs[0])
    mix = n.new("ShaderNodeVectorMath")
    mix.operation = "MULTIPLY"
    mix.inputs[1].default_value = tint
    l.new(ramp.outputs[0], mix.inputs[0])
    l.new(mix.outputs[0], b.inputs["Base Color"])
    gloss = n.new("ShaderNodeMapRange")
    for k, v in enumerate((0.05, 0.4, rough[1], rough[0])):
        gloss.inputs[k + 1].default_value = v
    l.new(grey.outputs[0], gloss.inputs[0])
    l.new(gloss.outputs[0], b.inputs["Roughness"])
    bp = n.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.03
    l.new(image(f"{rock.scan}_disp_4k.exr", True), bp.inputs["Height"])
    l.new(bp.outputs[0], b.inputs["Normal"])
    return m


def glow(name, color, power):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Emission Color"].default_value = (*color, 1)
    b.inputs["Emission Strength"].default_value = power
    return m


def only_lights(lights, objects, name):
    """Restrict some lights to some objects."""
    c = bpy.data.collections.new(name)
    for o in objects:
        c.objects.link(o)
    for l in lights:
        l.light_linking.receiver_collection = c


def lamp(cx, stones, objects, wash, wash_power=1.0):
    """A recessed downlight. What reaches the rock is a cool white, so the stone stays grey. The lamp itself, the shelf
    and the object are lit warm, and the object's own colour is thrown on the sides."""
    x, y = cx + LAMP[0], LAMP[1]
    metal = material("lamp_ring", (0.55, 0.54, 0.52), 0.25, 1.0)
    ring = tube("ring", [(x + 0.125 * math.cos(a), y + 0.125 * math.sin(a), H - 0.014) for a in np.linspace(0, 2 * math.pi, 65)], 0.015, metal, 16)
    disc = cyl("disc", 0.115, 0.004, (x, y, H - 0.016), glow("lamp_disc", WARM, 60), sides=64)
    disc.visible_diffuse = disc.visible_glossy = False     # the light itself comes from the spots below
    fill = lambda name, color, power: light("SPOT", (x, y - 0.5, H - 0.04), (x, 0.75, 0.3), power, color, 0.12, name, spot_size=math.radians(100), spot_blend=1.0)
    lights = [
        light("SPOT", (x, y, H - 0.04), (x, y + 0.62, 1.1), 310, COOL, 0.05, "beam", spot_size=math.radians(98), spot_blend=1.0),
        fill("fill", COOL, 150), fill("glow", WARM, 120),
        light("POINT", (x, y - 0.1, H - 0.22), (x, y, 0), 4.5, WARM, 0.1, "spill"),   # a warm halo on the ceiling
    ]
    only_lights([lights[1]], [o for k, o in stones.items() if k != "shelf"], "cool")
    only_lights([lights[2]], [stones["shelf"], *objects], "warm")
    washes = []
    for s in (-1, 1):
        o = light("AREA", (cx + s * 0.05, 0.6, 0.62), (cx + s * W, 0.75, 0.5), 24 * wash_power, wash, 0.6, "wash")
        o.data.shape, o.data.size, o.data.size_y = "RECTANGLE", 0.7, 1.1
        o.visible_camera = o.visible_glossy = o.visible_transmission = False
        washes.append(o)
    only_lights(washes, [o for k, o in stones.items() if k != "front"], "washed")
    return [ring, disc], lights + washes


def face_light(cx, objects, power=1.0):
    """A soft light from the room that only the object sees, so its front is never lost in shadow."""
    a = light("AREA", (cx - 1.5, -2.6, 2.6), (cx, 0.5, 0.7), 75 * power, (1, 0.94, 0.86), 1.3, "face")
    b = light("AREA", (cx + 1.9, -1.6, 1.4), (cx, 0.5, 0.7), 16 * power, (0.8, 0.9, 1), 0.7, "edge")
    for l in (a, b):
        l.visible_glossy = l.visible_transmission = False
    only_lights([a, b], objects, "face")
    return [a, b]


def room(energy=3800):
    """Faint, cool light raking across the whole cliff from far up on the left."""
    return light("AREA", (-26, -15, 20), (0, 0, 1.6), energy, (0.8, 0.86, 1.0), 8, "key")
