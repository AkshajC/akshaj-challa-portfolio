"""VEX V5 parts at true size, in inches. Each builder returns a mesh, made once and placed many times with `put`."""
from functools import wraps

from kit import *

PITCH, HOLE, THICK = 0.5, 0.182, 0.055       # hole spacing, hole size, sheet thickness
NICK = 2.5                                   # channels are notched every five holes, so they can be snapped
R = lambda deg, axis: Matrix.Rotation(math.radians(deg), 4, axis)
T = lambda x, y, z: Matrix.Translation((x, y, z))
_made = {}
WEB = False      # set by ranger_web.py: structure becomes thin textured profiles instead of punched solids


def part(build):
    """Build a part the first time it is asked for, then hand out the same mesh."""
    @wraps(build)
    def get(*a, **k):
        key = (build.__name__, a, tuple(sorted(k.items())))
        if key not in _made:
            o = build(*a, **k)
            o = join(o, "-".join(map(str, (build.__name__, *a)))) if isinstance(o, list) else join([o], build.__name__)
            _made[key] = o.data
            bpy.data.objects.remove(o)
        return _made[key]
    return get


def forget():
    _made.clear()


def put(me, at=None, name=None):
    o = link(bpy.data.objects.new(name or me.name, me))
    o.matrix_world = at if at is not None else Matrix.Identity(4)
    return o


def frame(origin, u, w):
    """A placement whose x runs along `u` and whose z points along `w`."""
    u, w = Vector(u).normalized(), Vector(w).normalized()
    v = w.cross(u)
    return Matrix.Translation(origin) @ Matrix((u, v, w)).transposed().to_4x4()


# ---------------------------------------------------------------- materials
ALU = lambda: material("alu", (0.25, 0.2, 0.105), 0.33, 1.0)
BLACK = lambda: material("plastic", (0.008, 0.0085, 0.0095), 0.52)
CASE = lambda: material("case", (0.018, 0.019, 0.021), 0.55)
GREY = lambda: material("hub", (0.05, 0.052, 0.057), 0.45)
ROLLER = lambda: material("roller", (0.035, 0.036, 0.04), 0.33)
PALE = lambda: material("pale", (0.5, 0.5, 0.48), 0.6)
FLEX = lambda: material("flex", (0.62, 0.63, 0.6), 0.62)
GREEN = lambda: material("sprocket", (0.012, 0.11, 0.05), 0.42)
REDGEAR = lambda: material("redgear", (0.24, 0.008, 0.018), 0.42)
STEEL = lambda: material("shaft", (0.5, 0.51, 0.54), 0.28, 1.0)
CHROME = lambda: material("cylinder", (0.6, 0.61, 0.63), 0.16, 1.0)
STANDOFF = lambda: material("standoff", (0.72, 0.73, 0.75), 0.34, 1.0)
TANK = lambda: material("tank", (0.03, 0.034, 0.04), 0.36, 0.5)
POLY = lambda: material("poly", (0.36, 0.09, 0.07), 0.06, 0.0, Transmission_Weight=0.9, IOR=1.58)
SCREEN = lambda: material("screen", (0.2, 0.21, 0.22), 0.12)
BRASS = lambda: material("contact", (0.8, 0.5, 0.12), 0.3, 1.0)
LED = lambda: material("led", (0.05, 0.9, 0.15), 0.4, 0.0, Emission_Color=(0.05, 0.9, 0.15, 1), Emission_Strength=2.0)
POWER = lambda: material("power", (0.7, 0.02, 0.03), 0.4)


def _nodes(m):
    t = m.node_tree
    return t.nodes, t.links, t.nodes["Principled BSDF"]


def _noise(nodes, scale, detail=6, stretch=(1, 1, 1), coords="Object"):
    tc = nodes.new("ShaderNodeTexCoord")
    mp = nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    n = nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
    nodes.id_data.links.new(tc.outputs[coords], mp.inputs["Vector"])
    nodes.id_data.links.new(mp.outputs["Vector"], n.inputs["Vector"])
    return n


def _ramp(nodes, links, src, a, b, lo=0.35, hi=0.65):
    r = nodes.new("ShaderNodeMapRange")
    r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = lo, hi
    r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = a, b
    links.new(src, r.inputs["Value"])
    return r.outputs["Result"]


def finish():
    """Photoreal surfaces for Blender renders: grain, wear and texture on top of the plain colours.
    The web model keeps the plain colours; the site adds its own wear."""
    for m in bpy.data.materials:
        if not m.use_nodes or "finished" in m:
            continue
        m["finished"] = True
        nodes, links, b = _nodes(m)
        if m.name == "alu":
            # Anodised gold: brushed along each part's length, lighter bare metal where edges have worn.
            grain = _noise(nodes, 6, 4, (0.5, 40, 40))
            links.new(_ramp(nodes, links, grain.outputs["Fac"], 0.24, 0.42), b.inputs["Roughness"])
            ao = nodes.new("ShaderNodeAmbientOcclusion")
            ao.inside, ao.only_local, ao.samples = True, True, 8
            ao.inputs["Distance"].default_value = 0.035
            edge = _ramp(nodes, links, ao.outputs["AO"], 1.0, 0.0, 0.55, 0.95)
            patch = _noise(nodes, 9, 8)
            mask = nodes.new("ShaderNodeMath"); mask.operation = "MULTIPLY"
            links.new(edge, mask.inputs[0])
            links.new(_ramp(nodes, links, patch.outputs["Fac"], 0.2, 1.4, 0.4, 0.62), mask.inputs[1])
            clamp = nodes.new("ShaderNodeClamp")
            links.new(mask.outputs[0], clamp.inputs["Value"])
            mix = nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
            mix.inputs["A"].default_value = (0.25, 0.2, 0.105, 1)
            mix.inputs["B"].default_value = (0.66, 0.62, 0.53, 1)
            links.new(clamp.outputs[0], mix.inputs["Factor"])
            # A little unevenness in the dye from part to part.
            tint = _noise(nodes, 0.6, 2)
            mix2 = nodes.new("ShaderNodeMix"); mix2.data_type = "RGBA"; mix2.blend_type = "MULTIPLY"
            links.new(_ramp(nodes, links, tint.outputs["Fac"], 0.0, 0.25), mix2.inputs["Factor"])
            links.new(mix.outputs["Result"], mix2.inputs["A"])
            mix2.inputs["B"].default_value = (0.8, 0.85, 0.95, 1)
            links.new(mix2.outputs["Result"], b.inputs["Base Color"])
        elif m.name in ("plastic", "case", "hub", "bezel", "sensor", "sprocket", "redgear", "tank"):
            # Moulded plastic: a fine stipple that breaks up the highlights.
            n = _noise(nodes, 260, 2)
            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.08, 0.002
            links.new(n.outputs["Fac"], bump.inputs["Height"])
            links.new(bump.outputs["Normal"], b.inputs["Normal"])
            links.new(_ramp(nodes, links, _noise(nodes, 3, 3).outputs["Fac"], b.inputs["Roughness"].default_value - 0.06, b.inputs["Roughness"].default_value + 0.08), b.inputs["Roughness"])
        elif m.name in ("roller", "pale", "flex"):
            # Rubber: soft sheen, slightly dusty.
            b.inputs["Sheen Weight"].default_value = 0.25
            links.new(_ramp(nodes, links, _noise(nodes, 14, 4).outputs["Fac"], b.inputs["Roughness"].default_value - 0.05, b.inputs["Roughness"].default_value + 0.15), b.inputs["Roughness"])
        elif m.name in ("shaft", "standoff", "cylinder", "contact"):
            grain = _noise(nodes, 8, 4, (0.3, 50, 50))
            r = b.inputs["Roughness"].default_value
            links.new(_ramp(nodes, links, grain.outputs["Fac"], r - 0.08, r + 0.1), b.inputs["Roughness"])
        elif m.name == "poly":
            # Polycarbonate: tinted all the way through, with faint scuffs on the faces.
            # Your CAD's tint: a dark, brownish maroon rather than a bright red.
            b.inputs["Base Color"].default_value = (0.62, 0.3, 0.24, 1)
            b.inputs["Transmission Weight"].default_value = 1.0
            vol = nodes.new("ShaderNodeVolumeAbsorption")
            vol.inputs["Color"].default_value, vol.inputs["Density"].default_value = (0.55, 0.22, 0.15, 1), 5.0
            links.new(vol.outputs[0], nodes["Material Output"].inputs["Volume"])
            scuff = _noise(nodes, 30, 10, (1, 1, 6))
            links.new(_ramp(nodes, links, scuff.outputs["Fac"], 0.02, 0.16, 0.5, 0.75), b.inputs["Roughness"])


# ---------------------------------------------------------------- flat shapes
def circle(r, n=32, at=(0, 0), turn=0.0):
    n = max(8, n // 2) if LITE else n
    return [(at[0] + r * math.cos(2 * math.pi * k / n + turn), at[1] + r * math.sin(2 * math.pi * k / n + turn)) for k in range(n)]


def cut(name, loops, thick, mat, r=0.0, at=None):
    """Extrude an outline with holes. Lies in x and y, centred on z = 0."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.fill_mode, cu.extrude = "2D", "BOTH", thick / 2 - r
    cu.bevel_depth, cu.bevel_resolution, cu.offset = r, 0 if LITE else 1, -r
    for loop in loops:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, c in zip(sp.points, loop):
            p.co = (c[0], c[1], 0, 1)
        sp.use_cyclic_u = True
    cu.materials.append(mat)
    o = link(bpy.data.objects.new(name, cu))
    if at is not None:
        o.matrix_world = at
    return o


def smooth(points, n=8, closed=True):
    """A soft curve through some points."""
    out, m = [], len(points)
    n = max(3, n // 2) if LITE else n
    for i in range(m if closed else m - 1):
        a, b, c, d = (Vector(points[(i + k) % m] if closed else points[min(max(i + k, 0), m - 1)]) for k in (-1, 0, 1, 2))
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out


def rounded(points, r, n=5):
    """Round every corner of a polygon."""
    out, m = [], len(points)
    for i in range(m):
        p, a, b = Vector(points[i]), Vector(points[i - 1]), Vector(points[(i + 1) % m])
        k = min(r, (a - p).length * 0.45, (b - p).length * 0.45)
        s, e = p + (a - p).normalized() * k, p + (b - p).normalized() * k
        for j in range(n + 1):
            t = j / n
            out.append(tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e))
    return out


# ---------------------------------------------------------------- structure
BEND = 0.08      # outside radius of a fold


def rounded_each(points, radii, n=4):
    """Round each corner of a polygon by its own radius (0 leaves it sharp)."""
    out, m = [], len(points)
    n = 2 if LITE else n
    for i in range(m):
        p, r = Vector(points[i]), radii[i]
        if not r:
            out.append(tuple(p))
            continue
        a, b = Vector(points[i - 1]), Vector(points[(i + 1) % m])
        s, e = p + (a - p).normalized() * r, p + (b - p).normalized() * r
        out += [tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e) for t in (j / n for j in range(n + 1))]
    return out


def weld(o):
    """Merge the loose seams a filled curve leaves, so booleans see a closed solid."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def punched(name, outline, length, holes):
    """Extrude a cross-section (in y and z) along +x from 0 to `length`, then punch it.
    `holes` are (x, y, z, axis, shape): axis 'z' or 'y' is the direction the hole goes through."""
    body = cut(name, [outline], length, ALU(), 0.0, Matrix(((0, 0, 1, length / 2), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    body = weld(join([body], name))
    sq = HOLE / 2
    square = [(-sq, -sq), (sq, -sq), (sq, sq), (-sq, sq)] if LITE else rounded([(-sq, -sq), (sq, -sq), (sq, sq), (-sq, sq)], 0.028, 2)
    vee = [(-0.06, -0.07), (0.0, 0.055), (0.06, -0.07)]
    cutters = []
    for x, y, z, axis, shape in holes:
        loop = square if shape == "hole" else vee
        turn = T(x, y, z) @ (Matrix.Identity(4) if axis == "z" else R(-90, "X"))
        cutters.append(cut("cutter", [loop], 0.4, ALU(), 0.0, turn))
    tool = weld(join(cutters, "cutter"))
    m = body.modifiers.new("holes", "BOOLEAN")
    m.operation, m.object = "DIFFERENCE", tool
    try:
        m.solver = "MANIFOLD"
    except TypeError:
        m.solver = "EXACT"
    tool.hide_render = tool.hide_viewport = True
    out = join([body], name)
    bpy.data.objects.remove(tool)
    for p in out.data.polygons:
        p.use_smooth = False
    return out


# ---------------------------------------------------------------- the web's structure: textured profiles
# One 2.5 in tile of every perforated part, drawn at 128 px per inch and repeated along each part's length.
# Bands up the picture (Blender's v, from the bottom): solid metal, bar, angle, channel.
PX, TILE_IN = 128, 2.5
BANDS = {"solid": (0, 64), "bar": (64, 128), "angle": (128, 256), "channel": (256, 512)}


def _arc(c, r, a0, a1, n):
    return [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def _profiles(kind):
    """Matching outer and inner lines of a cross-section (y, z), from one free edge to the other."""
    t, b, n = THICK, BEND, 2 if LITE else 4
    if kind == "channel":
        outer = [(-0.5, 0.5)] + _arc((-0.5 + b, b), b, 180, 270, n) + _arc((0.5 - b, b), b, 270, 360, n) + [(0.5, 0.5)]
        inner = [(-0.5 + t, 0.5)] + _arc((-0.5 + b, b), b - t, 180, 270, n) + _arc((0.5 - b, b), b - t, 270, 360, n) + [(0.5 - t, 0.5)]
    elif kind == "angle":
        outer = [(0.5, 0.0)] + _arc((b, b), b, 270, 180, n) + [(0.0, 0.5)]
        inner = [(0.5, t)] + _arc((b, b), b - t, 270, 180, n) + [(t, 0.5)]
    else:
        outer, inner = [(-0.25, 0.0), (0.25, 0.0)], [(-0.25, t), (0.25, t)]
    return outer, inner


def profile(kind, n):
    """A thin, low-poly perforated part n holes long: the holes come from the picture, cut out where its alpha is clear."""
    outer, inner = _profiles(kind)
    L = n * PITCH
    mid = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(outer, inner)]
    run = [0.0]
    for p, q in zip(mid, mid[1:]):
        run.append(run[-1] + math.dist(p, q))
    width = {"channel": 2.0, "angle": 1.0, "bar": 0.5}[kind]
    lo, hi = BANDS[kind]
    v_of = lambda d: (lo + d / run[-1] * width * PX) / 512
    solid = (0.5, 32 / 512)
    verts, faces, uvs = [], [], []

    def quad(ps, uv):
        b = len(verts)
        verts.extend(ps)
        faces.append(tuple(range(b, b + 4)))
        uvs.append(uv)

    m = len(outer)
    for i in range(m - 1):
        for line, flip in ((outer, False), (inner, True)):
            (y0, z0), (y1, z1) = line[i], line[i + 1]
            ps = [(0, y0, z0), (L, y0, z0), (L, y1, z1), (0, y1, z1)]
            uv = [(0, v_of(run[i])), (L / TILE_IN, v_of(run[i])), (L / TILE_IN, v_of(run[i + 1])), (0, v_of(run[i + 1]))]
            quad(ps[::-1] if flip else ps, uv[::-1] if flip else uv)
        for x, flip in ((0, True), (L, False)):        # the cut ends
            ps = [(x, *outer[i]), (x, *outer[i + 1]), (x, *inner[i + 1]), (x, *inner[i])]
            quad(ps[::-1] if flip else ps, [solid] * 4)
    for i, flip in ((0, True), (m - 1, False)):       # the free edges
        ps = [(0, *outer[i]), (L, *outer[i]), (L, *inner[i]), (0, *inner[i])]
        quad(ps[::-1] if flip else ps, [solid] * 4)
    o = mesh(kind, verts, faces, web_alu())
    uv = o.data.uv_layers.new(name="UVMap")
    for poly, quv in zip(o.data.polygons, uvs):
        for li, c in zip(poly.loop_indices, quv):
            uv.data[li].uv = c
    weld(o)          # one closed shell, every face turned outward
    for poly in o.data.polygons:
        poly.use_smooth = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.ops.object.shade_auto_smooth(angle=math.radians(50))
    return o


def _tile_maps():
    """The tile's pictures: colour with alpha (clear in the holes), and a normal map that rounds every cut edge."""
    W, H = int(TILE_IN * PX), 512
    x = (np.arange(W) + 0.5) / PX
    solid = np.ones((H, W), bool)
    dist = np.full((H, W), 9.0)      # inches to the nearest cut edge, signed: negative inside a hole

    def square(cx, row_d, lo):
        yy = lo / PX + row_d
        r, h = 0.028, HOLE / 2
        for xc in (cx - TILE_IN, cx, cx + TILE_IN):
            dx = np.abs(x[None, :] - xc) - (h - r)
            dy = np.abs((np.arange(H)[:, None] + 0.5) / PX - yy) - (h - r)
            d = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r
            np.minimum(dist, d, out=dist)

    def vee(xc, edge_d, lo, sign):
        """A notch in a free edge: 0.12 wide, 0.125 deep."""
        ye = lo / PX + edge_d
        for xx in (xc - TILE_IN, xc, xc + TILE_IN):
            dy = sign * ((np.arange(H)[:, None] + 0.5) / PX - ye)      # depth into the metal from the edge
            d = (np.abs(x[None, :] - xx) - 0.06 * (1 - dy / 0.125)) * 0.9
            np.minimum(dist, np.where((dy > -0.01) & (dy < 0.125), d, 9.0), out=dist)      # only within the notch's own depth

    holes_x = [0.25 + 0.5 * k for k in range(5)]
    lo = BANDS["channel"][0]
    for xc in holes_x:
        for d in (0.25, 0.75, 1.25, 1.75):
            square(xc, d, lo)
    for xc in [0.5 * k for k in range(5)]:
        square(xc, 1.0, lo)
    vee(0.0, 0.0, lo, 1)
    vee(0.0, 2.0, lo, -1)
    lo = BANDS["angle"][0]
    for xc in holes_x:
        for d in (0.25, 0.75):
            square(xc, d, lo)
    vee(0.0, 1.0, lo, -1)
    lo = BANDS["bar"][0]
    for xc in holes_x:
        square(xc, 0.25, lo)
    alpha = np.clip(0.5 + dist * PX, 0, 1)
    # Worn edges: bare metal shows in a thin, broken line along every cut.
    rng = np.random.default_rng(3)
    grain = np.repeat(rng.random((H, 1)), W, 1) * 0.5 + rng.random((H, W)) * 0.5
    worn = np.exp(-np.maximum(dist, 0) / 0.012) * (0.45 + 0.55 * grain)
    base, bare = np.array([0.25, 0.2, 0.105]), np.array([0.66, 0.62, 0.53])
    rgb = base * (0.94 + 0.12 * grain[..., None]) * (1 - worn[..., None]) + bare * worn[..., None]
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    colour = np.dstack([srgb, alpha])
    # Height falls off over the last 0.02 in before an edge, so holes have soft lips.
    h = np.clip(dist / 0.02, 0, 1) ** 0.5
    gy, gx = np.gradient(h)
    nrm = np.dstack([-gx * 3, -gy * 3, np.ones_like(h)])
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    return colour, nrm * 0.5 + 0.5


def _image(name, a, colour):
    img = bpy.data.images.get(name) or bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=True)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    px = np.ones((a.shape[0], a.shape[1], 4), np.float32)
    px[..., :a.shape[2]] = a
    img.pixels.foreach_set(px.ravel())
    img.pack()
    img.filepath_raw = f"//{name}.png"
    img.file_format = "PNG"
    return img


def web_alu():
    m = bpy.data.materials.get("alu-web")
    if m:
        return m
    m = material("alu-web", (0.25, 0.2, 0.105), 0.33, 1.0)
    nodes, links, b = _nodes(m)
    colour, nrm = _tile_maps()
    tc = nodes.new("ShaderNodeTexImage"); tc.image = _image("vex-alu", colour, True)
    tn = nodes.new("ShaderNodeTexImage"); tn.image = _image("vex-alu-normal", nrm, False)
    nm = nodes.new("ShaderNodeNormalMap")
    cut_ = nodes.new("ShaderNodeMath"); cut_.operation = "ROUND"      # the glTF exporter reads this as a cut-out at 0.5
    links.new(tc.outputs["Color"], b.inputs["Base Color"])
    links.new(tc.outputs["Alpha"], cut_.inputs[0])
    links.new(cut_.outputs[0], b.inputs["Alpha"])
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], b.inputs["Normal"])
    return m


def _along(n, offset=0.25):
    return [offset + k * PITCH for k in range(n)]


@part
def channel(n):
    """1x2x1 C-channel, n holes long. The web's outside lies on z = 0, flanges stand up to z = 0.5 at y = +-0.5, and the length runs along +x.
    The web has two rows of holes at y = +-0.25 and a middle row half a hole along, as on the real part."""
    if WEB:
        return profile("channel", n)
    t, b = THICK, BEND
    outline = rounded_each([(-0.5, 0.5), (-0.5, 0), (0.5, 0), (0.5, 0.5), (0.5 - t, 0.5), (0.5 - t, t), (-0.5 + t, t), (-0.5 + t, 0.5)],
                           [0, b, b, 0, 0, b - t, b - t, 0])
    L = n * PITCH
    holes = [(x, y, 0.0, "z", "hole") for x in _along(n) for y in (-0.25, 0.25)]
    holes += [(x, 0.0, 0.0, "z", "hole") for x in _along(n - 1, 0.5)]
    holes += [(x, y, 0.25, "y", "hole") for x in _along(n) for y in (-0.5, 0.5)]
    holes += [(k * NICK, y, 0.5, "y", "vee") for k in range(1, int(L / NICK) + 1) if k * NICK < L - 0.2 for y in (-0.5, 0.5)]
    return punched("channel", outline, L, holes)


@part
def angle(n):
    """1x1 angle. One leg lies on z = 0 reaching to +y, the other stands up along z at y = 0."""
    if WEB:
        return profile("angle", n)
    t, b = THICK, BEND
    outline = rounded_each([(0, 0.5), (0, 0), (0.5, 0), (0.5, t), (t, t), (t, 0.5)], [0, b, 0, 0, b - t, 0])
    L = n * PITCH
    holes = [(x, 0.25, 0.0, "z", "hole") for x in _along(n)] + [(x, 0.0, 0.25, "y", "hole") for x in _along(n)]
    holes += [(k * NICK, 0.0, 0.5, "y", "vee") for k in range(1, int(L / NICK) + 1) if k * NICK < L - 0.2]
    return punched("angle", outline, L, holes)


@part
def bar(n):
    """A flat strip, one hole wide, centred on y = 0."""
    if WEB:
        return profile("bar", n)
    outline = rounded_each([(-0.25, 0), (0.25, 0), (0.25, THICK), (-0.25, THICK)], [0.01] * 4, 1)
    return punched("bar", outline, n * PITCH, [(x, 0.0, 0.0, "z", "hole") for x in _along(n)])


# ---------------------------------------------------------------- hardware. Everything that turns lies along x.
@part
def shaft(length, size=0.125):
    """Square shaft with slightly rounded corners."""
    """Runs along +x from 0 to `length`."""
    return cut("shaft", [rounded([(-size / 2, -size / 2), (size / 2, -size / 2), (size / 2, size / 2), (-size / 2, size / 2)], size * 0.18, 2)], length, STEEL(), size * 0.04, T(length / 2, 0, 0) @ R(90, "Y"))


@part
def standoff(length, across=0.25):
    """Runs along +x from 0 to `length`."""
    return cut("standoff", [circle(across / 2 / math.cos(math.pi / 6), 12 if LITE else 6), circle(0.07, 12)], length, STANDOFF(), 0.012, T(length / 2, 0, 0) @ R(90, "Y"))


@part
def screw():
    """Button head, its underside on x = 0, facing +x."""
    return [cyl("head", 0.15, 0.085, (0.0425, 0, 0), STEEL(), "x", 24, 0.02), cyl("socket", 0.05, 0.02, (0.079, 0, 0), BLACK(), "x", 6)]


@part
def nut():
    """Lock nut on a thread end, facing +x."""
    return [cut("nut", [circle(0.198, 12 if LITE else 6)], 0.15, STEEL(), 0.018, T(0.075, 0, 0) @ R(90, "Y")), cyl("collar", 0.13, 0.07, (0.17, 0, 0), PALE(), "x", 20, 0.015),
            cyl("thread", 0.08, 0.27, (0.13, 0, 0), STEEL(), "x", 14)]


@part
def collar(size=0.25):
    return cut("collar", [circle(size * 1.25, 28), circle(size * 0.6, 16)], 0.28, STEEL(), 0.02, R(90, "Y"))


@part
def spacer(length):
    """Round tube along +x from 0 to `length`."""
    return cut("spacer", [circle(0.17, 28), circle(0.09, 12)], length, material("tube", (0.55, 0.56, 0.58), 0.3, 1.0), 0.01, T(length / 2, 0, 0) @ R(90, "Y"))


@part
def pillow():
    """Pillow bearing: a bored barrel between two nut pockets. The bore lies along x, its feet on z = 0, its length along y."""
    out = [cut("body", [circle(0.23, 28, (0, 0.27)), circle(0.13, 20, (0, 0.27))], 0.5, CASE(), 0.015, R(90, "Z") @ R(90, "X")),
           box("foot", (0.5, 0.9, 0.12), (0, 0, 0.065), CASE(), 0.012)]
    for s in (-1, 1):
        out.append(cut("pocket", [circle(0.29, 12 if LITE else 6), circle(0.17, 12 if LITE else 6)], 0.26, CASE(), 0.015, T(0, s * 0.5, 0.13)))
        out.append(cyl("bolt", 0.08, 0.12, (0, s * 0.5, 0.1), STEEL(), "z", 12))
    return out


@part
def flat_bearing():
    """Three-hole flat bearing. Faces +x, runs along y."""
    return cut("bearing", [rounded([(-0.75, -0.25), (0.75, -0.25), (0.75, 0.25), (-0.75, 0.25)], 0.2),
                           circle(0.09, 14), circle(0.09, 14, (-0.5, 0)), circle(0.09, 14, (0.5, 0))], 0.13, CASE(), 0.015, T(0.065, 0, 0) @ R(90, "Z") @ R(90, "X"))


def gear_outline(teeth, dp=24.0):
    """True gear size: 24 teeth per inch of diameter."""
    r, out = teeth / dp / 2, []
    lo, hi = r - 1.2 / dp, r + 0.95 / dp
    for k in range(teeth):
        a, w = 2 * math.pi * k / teeth, 2 * math.pi / teeth
        steps = ((-0.36, lo), (-0.2, r), (-0.1, hi), (0.1, hi), (0.2, r), (0.36, lo))
        for d, q in (steps[::5] + steps[2:4] if LITE else steps) if not LITE else (steps[0], steps[2], steps[3], steps[5]):
            out.append((q * math.cos(a + d * w), q * math.sin(a + d * w)))
    return out


@part
def gear(teeth, width=0.5, red=False):
    """High-strength gear, turning about x: toothed rim, thin web, a ring of bosses and a square hub."""
    m, r = REDGEAR() if red else BLACK(), teeth / 48
    q = R(90, "Y")
    out = [cut("rim", [gear_outline(teeth), circle(r - 0.17, 48)], width, m, 0.0, q),
           cut("web", [circle(r - 0.15, 48), circle(0.13, 4, turn=math.pi / 4)] + ([circle(0.085, 12, (0.5 * math.cos(a), 0.5 * math.sin(a))) for a in (k * math.pi / 2 for k in range(4))] if r > 0.9 else []), width * 0.3, m, 0.0, q),
           cut("hub", [circle(0.27, 28), circle(0.13, 4, turn=math.pi / 4)], width * 1.02, m, 0.012, q)]
    ring, n = (r - 0.34, 8) if r > 0.9 else (r - 0.32, 4)
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        out.append(cut("boss", [circle(0.125, 18), circle(0.08, 12)], width * 0.96, m, 0.008, q @ T(ring * math.cos(a), ring * math.sin(a), 0)))
    return out


@part
def sprocket():
    """12-tooth high-strength sprocket, 0.385 in pitch."""
    r, out = 0.385 / 2 / math.sin(math.pi / 12), []
    for k in range(12):
        a, w = 2 * math.pi * k / 12, 2 * math.pi / 12
        out += [((r + d) * math.cos(a + t * w), (r + d) * math.sin(a + t * w)) for t, d in ((-0.5, -0.125), (-0.36, -0.1), (-0.25, 0.0), (-0.12, 0.13), (0.12, 0.13), (0.25, 0.0), (0.36, -0.1))]
    q = R(90, "Y")
    return [cut("teeth", [out, circle(0.13, 4, turn=math.pi / 4)], 0.22, GREEN(), 0.015, q), cut("hub", [circle(0.36, 24), circle(0.13, 4, turn=math.pi / 4)], 0.52, GREEN(), 0.02, q)]


@part
def small_sprocket():
    out = []
    for k in range(8):
        a, w = 2 * math.pi * k / 8, 2 * math.pi / 8
        out += [(q * math.cos(a + t * w), q * math.sin(a + t * w)) for t, q in ((-0.5, 0.25), (-0.2, 0.38), (0.2, 0.38))]
    return cut("teeth", [out, circle(0.065, 4, turn=math.pi / 4)], 0.3, BLACK(), 0.012, R(90, "Y"))


@part
def flex(width=0.5):
    """2 in flex wheel: a soft tyre on six flared spokes around a hexagonal hub."""
    loops = [circle(1.0, 64)]
    for k in range(6):
        a = 2 * math.pi * (k + 0.5) / 6
        o, i = 0.39, 0.3
        pts = [(0.76 * math.cos(a + d), 0.76 * math.sin(a + d)) for d in (-o, -o / 2, 0, o / 2, o)] + [(0.36 * math.cos(a + d), 0.36 * math.sin(a + d)) for d in (i, -i)]
        loops.append(rounded(pts, 0.09, 3))
    loops.append(circle(0.13, 6))
    return cut("flex", loops, width, FLEX(), 0.035, R(90, "Y"))


@part
def pulley():
    prof = [(-0.2, 0.545), (-0.15, 0.55), (-0.1, 0.44), (0.0, 0.34), (0.1, 0.44), (0.15, 0.55), (0.2, 0.545), (0.2, 0.44), (0.1, 0.4)]
    out = [spin("groove", prof, BLACK(), 40)]
    q = R(90, "Y")
    spokes = [circle(0.43, 40)]
    for k in range(5):
        a = 2 * math.pi * k / 5
        spokes.append(rounded([(0.36 * math.cos(a + d), 0.36 * math.sin(a + d)) for d in (-0.48, 0, 0.48)] + [(0.17 * math.cos(a + d), 0.17 * math.sin(a + d)) for d in (0.3, -0.3)], 0.04, 2))
    return out + [cut("spokes", spokes, 0.16, BLACK(), 0.01, q), cut("hub", [circle(0.13, 20), circle(0.07, 10)], 0.4, BLACK(), 0.01, q)]


def spin(name, profile, mat, sides=48):
    """Turn (x, radius) pairs about the x axis. Open ends."""
    sides = sides // 2 if LITE else sides
    v = [(x, r * math.cos(a), r * math.sin(a)) for a in (2 * math.pi * k / sides for k in range(sides)) for x, r in profile]
    n = len(profile)
    f = [(k * n + i, k * n + i + 1, ((k + 1) % sides) * n + i + 1, ((k + 1) % sides) * n + i) for k in range(sides) for i in range(n - 1)]
    o = mesh(name, v, f, mat)
    for p in o.data.polygons:
        p.use_smooth = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.ops.object.shade_auto_smooth(angle=math.radians(32))
    return o


@part
def omni(radius, rows, count, pale=False):
    """Omni wheel about x: free rollers around the rim, on a spoked hub."""
    m, q = GREY(), R(90, "Y")
    rr = 0.17 if not pale else 0.23
    length = 2 * math.pi * (radius - rr) / count * (0.62 if not pale else 0.72)
    seat, xs = radius - rr, ((-0.275, 0.275) if rows == 2 else (0.0,))
    prof = [(length * s / 2, rr * k) for s, k in ((-1, 0.01), (-1, 0.62), (-0.93, 0.74), (-0.5, 0.93), (0, 1.0), (0.5, 0.93), (0.93, 0.74), (1, 0.62), (1, 0.01))]
    out = []
    for j, x in enumerate(xs):
        for k in range(count):
            a = 2 * math.pi * (k + 0.5 * j) / count
            r = spin("roller", prof, PALE() if pale else ROLLER(), 20)
            r.matrix_world = T(x, 0, 0) @ R(math.degrees(a), "X") @ T(0, 0, seat) @ R(90, "Z")
            b = a + math.pi / count       # the bracket that holds the pins of two rollers
            h = box("bracket", (0.3 if not pale else 0.34, 2 * math.pi * seat / count - length - 0.03, 0.3), (0, 0, 0), m, 0.02)
            h.matrix_world = T(x, 0, 0) @ R(math.degrees(b), "X") @ T(0, 0, seat - 0.05)
            out += [r, h]
    rim, w = seat - 0.17, 0.92 if rows == 2 else 0.42
    out.append(cut("rim", [circle(rim, 60), circle(rim - 0.09, 60)], w, m, 0.01, q))
    n = 10 if not pale else 6
    holes = []
    for k in range(n):
        a, d = 2 * math.pi * (k + 0.5) / n, math.pi / n - 0.09
        holes.append(rounded([((rim - 0.05) * math.cos(a + e), (rim - 0.05) * math.sin(a + e)) for e in (-d, 0, d)] + [(0.42 * math.cos(a + e), 0.42 * math.sin(a + e)) for e in (d * 0.5, -d * 0.5)], 0.05, 2))
    out.append(cut("spokes", [circle(rim, 60), *holes, circle(0.13, 12)], w * 0.8, m, 0.012, q))
    out.append(cut("hub", [circle(0.4, 32), circle(0.13, 12)], w * 1.02, m, 0.02, q))
    return out


# ---------------------------------------------------------------- electronics
@part
def motor():
    """11 W motor. The shaft turns about x at the origin and the body lies on the +x side, longer toward +y."""
    b, c = BLACK(), CASE()
    lx, ly, lz, oy = 2.02, 2.2, 1.36, 0.5
    out = [box("body", (lx, ly, lz), (0.24 + lx / 2, oy, 0), b, 0.13, segments=4), box("cap", (0.5, ly + 0.03, lz + 0.03), (0.24 + lx - 0.36, oy, 0), c, 0.12, segments=4),
           cyl("boss", 0.36, 0.26, (0.13, 0, 0), b, "x", 36, 0.03), cyl("boss", 0.2, 0.2, (0.16, 0.86, 0), b, "x", 24, 0.02),
           box("face", (0.05, ly - 0.35, lz - 0.3), (0.235, oy, 0), c, 0.02)]
    for sz in (-1, 1):
        for k in range(6 if LITE else 12):
            out.append(box("vent", (1.0, 0.035 if not LITE else 0.07, 0.02), (0.24 + lx * 0.42, oy - 0.55 + k * (0.1 if not LITE else 0.2), sz * (lz / 2 + 0.001)), c, 0.0))
        for y in (oy - ly / 2 + 0.17, oy + ly / 2 - 0.17):
            out.append(cyl("bolt", 0.06, 0.04, (0.23, y, sz * (lz / 2 - 0.17)), STEEL(), "x", 14))
    out += [box("port", (0.42, 0.05, 0.4), (0.24 + lx - 1.0, oy - ly / 2 + 0.004, 0), c, 0.02), box("socket", (0.3, 0.06, 0.27), (0.24 + lx - 1.0, oy - ly / 2 - 0.003, 0), BLACK(), 0.01),
            *[box("pin", (0.02, 0.063, 0.1), (0.24 + lx - 1.0 + (k - 1.5) * 0.055, oy - ly / 2 - 0.004, 0.07), BRASS()) for k in range(4)]]
    return out


@part
def rotation():
    """Rotation sensor: a slim block with the shaft through one end. The block lies along +y from the shaft."""
    c = material("sensor", (0.2, 0.205, 0.21), 0.5)
    return [box("body", (0.78, 2.0, 0.8), (0, 0.55, 0), c, 0.07, segments=3), cyl("bore", 0.17, 0.8, (0, 0, 0), BLACK(), "x", 24, 0.01), cyl("dial", 0.2, 0.79, (0, 0.62, 0), STEEL(), "x", 24, 0.02),
            box("port", (0.36, 0.04, 0.34), (0, 1.55, 0.05), BLACK(), 0.02)] + \
           [cyl("bolt", 0.05, 0.8, (0, y, z), STEEL(), "x", 10) for y in (-0.33, 1.42) for z in (-0.28, 0.28)]


@part
def brain():
    """V5 brain: 3.95 wide (y), 5.5 tall (z), 1.3 deep, screen on +x."""
    b, c = BLACK(), CASE()
    w, h, d = 3.95, 5.5, 1.3
    out = [cut("back", [rounded([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 0.55, 8)], d * 0.62, b, 0.12, T(-d * 0.19, 0, 0) @ R(90, "Z") @ R(90, "X")),
           cut("front", [rounded([(-w / 2 + 0.3, -h / 2 + 0.05), (w / 2 - 0.3, -h / 2 + 0.05), (w / 2 - 0.3, h / 2 - 0.05), (-w / 2 + 0.3, h / 2 - 0.05)], 0.4, 8)], d * 0.46, material("bezel", (0.022, 0.023, 0.026), 0.4), 0.13, T(d * 0.27, 0, 0) @ R(90, "Z") @ R(90, "X")),
           box("screen", (0.03, 2.35, 3.95), (d / 2 - 0.005, 0, -0.38), SCREEN(), 0.012), box("lip", (0.02, 2.55, 4.15), (d / 2 - 0.012, 0, -0.38), b, 0.01),
           box("button", (0.03, 0.5, 0.5), (d / 2 - 0.002, 0, 2.18), b, 0.01),
           cut("ring", [circle(0.15, 28), circle(0.115, 28)], 0.012, POWER(), 0, T(d / 2 + 0.018, 0, 2.2) @ R(90, "Z") @ R(90, "X")), box("stem", (0.012, 0.035, 0.14), (d / 2 + 0.018, 0, 2.06), POWER())]
    for s in (-1, 1):
        for k in range(10):
            z = 1.62 - k * 0.36 - (0.16 if k > 4 else 0)
            out.append(box("port", (0.44, 0.05, 0.27), (-0.12, s * (w / 2), z), c, 0.012))
            for j in range(4):
                out.append(box("pin", (0.03, 0.1, 0.018), (-0.02 + 0.07, s * (w / 2 - 0.02), z - 0.06 + j * 0.04), BRASS()))
    for y, l in ((-1.05, 0.5), (-0.3, 0.55), (0.35, 0.32), (1.05, 0.62)):
        out.append(box("slot", (0.24, l, 0.05), (-0.15, y, h / 2 + 0.0), c, 0.01))
    return out


@part
def battery():
    """V5 battery on its edge: 6.3 long (x), 1.1 deep (y), 1.85 tall (z). Lights on the back."""
    b, c = BLACK(), CASE()
    out = [box("body", (6.3, 1.08, 1.85), (0, 0, 0), b, 0.16, segments=4), box("belt", (2.2, 1.12, 1.88), (0.4, 0, 0), c, 0.15, segments=3),
           box("plug", (0.04, 0.5, 0.95), (3.14, 0, 0.18), c, 0.01), cyl("jack", 0.12, 0.05, (3.15, 0, -0.6), STEEL(), "x", 16)]
    out += [box("contact", (0.05, 0.16, 0.14), (3.15, 0.04, 0.5 - k * 0.22), BLACK(), 0.008) for k in range(4)]
    out += [box("led", (0.05, 0.02, 0.09), (2.62, 0.545, 0.42 - k * 0.2), LED()) for k in range(5)]
    return out


# ---------------------------------------------------------------- pneumatics
@part
def cylinder(body, rod):
    """Air cylinder hanging from its clevis pin at the origin, reaching down -z."""
    m, c = CHROME(), STEEL()
    out = [box("fork", (0.13, 0.42, 0.62), (s * 0.17, 0, -0.17), m, 0.02) for s in (-1, 1)]
    z = -0.44
    out += [box("block", (0.47, 0.42, 0.34), (0, 0, z - 0.1), m, 0.03), cyl("pin", 0.07, 0.56, (0, 0, 0), c, "x", 16, 0.01)]
    z -= 0.26
    out += [cyl("body", 0.205, body, (0, 0, z - body / 2), m, "z", 40, 0.01)]
    z -= body
    out += [cut("nose", [circle(0.27, 12 if LITE else 6)], 0.44, m, 0.02, T(0, 0, z - 0.2)), cyl("neck", 0.15, 0.3, (0, 0, z - 0.54), m, "z", 28, 0.015), cyl("rod", 0.065, rod, (0, 0, z - 0.66 - rod / 2), c, "z", 18, 0.01),
            cyl("fitting", 0.09, 0.3, (0.2, 0, z - 0.2), BRASS(), "x", 14, 0.01)]
    return out


@part
def tank():
    """Air reservoir along y, 8.15 long."""
    m = TANK()
    prof = [(-4.075, 0.0), (-4.075, 0.76), (-4.02, 0.81), (-3.5, 0.81), (-3.48, 0.79), (-3.45, 0.825), (3.45, 0.825), (3.48, 0.79), (3.5, 0.81), (4.02, 0.81), (4.075, 0.76), (4.075, 0.0)]
    o = spin("tank", prof, m, 72)
    o.matrix_world = R(90, "Z")
    return [o] + [cyl("port", 0.13, 0.06, (-0.8, s * 3.75, 0), BLACK(), "x", 18, 0.01) for s in (-1, 1)] + [cyl("plug", 0.16, 0.12, (0, s * 4.1, 0), STEEL(), "y", 20, 0.02) for s in (-1, 1)]


@part
def hinge():
    """Steel hinge along y: one leaf upright on the rail, the other flat, reaching toward +x."""
    m = STEEL()
    out = [cyl("pin", 0.075, 2.3, (0, 0, 0), m, "y", 18, 0.01)]
    for k in range(5):
        out.append(cyl("knuckle", 0.12, 0.42, (0, -0.92 + k * 0.46, 0), m, "y", 20, 0.012))
    leaf = lambda w: [[(0, -1.05), (w, -1.05), (w, 1.05), (0, 1.05)]] + [[(x + a, y + b) for a, b in ((-0.09, -0.09), (0.09, -0.09), (0.09, 0.09), (-0.09, 0.09))] for y in (-0.75, -0.25, 0.25, 0.75) for x in (0.5,)]
    return out + [cut("leaf", leaf(0.85), 0.06, m, 0.008, T(0, 0, -0.06)), cut("leaf", leaf(0.7), 0.06, m, 0.008, R(180, "Z") @ T(-0.0, 0, 0) @ R(-90, "Y") @ T(-0.7, 0, 0))]


# ---------------------------------------------------------------- game pieces
@part
def ring():
    """High Stakes ring: 7 in across, 2 in thick, resting on z = 0."""
    bpy.ops.mesh.primitive_torus_add(major_segments=48 if LITE else 128, minor_segments=20 if LITE else 48, major_radius=2.5, minor_radius=0.99, location=(0, 0, 0.99))
    o = bpy.context.object
    o.data.materials.append(material("ring", (0.55, 0.012, 0.016), 0.38, 0.0, Coat_Weight=0.25, Coat_Roughness=0.25))
    bpy.ops.object.shade_smooth()
    return o


def hexagon(flat, r, n=8, turn=0.0):
    c = flat / 2 / math.cos(math.pi / 6)
    return rounded([(c * math.cos(math.pi / 6 + k * math.pi / 3 + turn), c * math.sin(math.pi / 6 + k * math.pi / 3 + turn)) for k in range(6)], r, n)


@part
def goal():
    """Mobile goal: a flat hexagonal base, 10 in across the flats, with a black floor inside a thin rim,
    a post, and a pleated umbrella cap 14.5 in up. Rests on z = 0."""
    y = material("goal", (0.44, 0.62, 0.01), 0.4)
    dark = material("mat", (0.03, 0.03, 0.032), 0.7)
    n = 3 if LITE else 8
    # A thin rim: a low rounded wall, about 0.65 in wide and 1.1 in tall, in hexagonal plan.
    rim = [(9.75, 0.0), (10.0, 0.12), (10.0, 0.72), (9.88, 0.98), (9.6, 1.1), (9.1, 1.1), (8.82, 0.98), (8.7, 0.72), (8.7, 0.3)]
    v, f = [], []
    for flat, z in rim:
        loop = hexagon(flat, 1.5 * flat / 10, n)
        v += [(a, b, z) for a, b in loop]
    m = len(v) // len(rim)
    f = [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for i in range(len(rim) - 1) for k in range(m)] + [tuple(reversed(range(m)))]
    o = mesh("rim", v, f, y)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    out = [o, cut("floor", [hexagon(8.8, 1.2)], 0.12, dark, 0.0, T(0, 0, 0.3)), cut("foot", [hexagon(3.75, 0.55, turn=math.pi / 6)], 0.14, y, 0.04, T(0, 0, 0.42))]
    cone = spin("cone", [(0.49, 1.5), (0.6, 1.28), (0.8, 1.08), (1.2, 0.9), (1.85, 0.74), (1.96, 0.68), (1.96, 0.4)], y, 48)
    cone.matrix_world = R(-90, "Y")
    out += [cone, cyl("post", 0.42, 12.0, (0, 0, 7.9), y, "z", 40)]
    for k in range(3):
        a = math.pi / 2 + k * 2 * math.pi / 3
        out.append(cyl("bolt", 0.14, 0.06, (1.45 * math.cos(a), 1.45 * math.sin(a), 0.52), material("teal", (0.0, 0.42, 0.45), 0.35, 0.6), "z", 18, 0.01))
        out.append(cyl("bolt", 0.13, 0.05, (3.1 * math.cos(a + 0.52), 3.1 * math.sin(a + 0.52), 0.38), STEEL(), "z", 18, 0.01))
    # The cap: an umbrella of six sharp pleats, flaring from a small open ring at the top to 3.2 in across,
    # the ridges reaching a little lower than the folds between them.
    v, f, sides, levels = [], [], 48 if LITE else 144, 6
    top = 14.5
    for i in range(levels + 1):
        t = i / levels
        for k in range(sides):
            a = 2 * math.pi * k / sides
            ridge = abs(2 * ((a * 6 / (2 * math.pi)) % 1) - 1)        # 1 on a ridge, 0 in a fold
            q = 0.45 + t * (0.75 + 0.4 * ridge)
            v.append((q * math.cos(a), q * math.sin(a), top - t * (1.3 + 0.25 * ridge)))
    f = [(i * sides + k, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides) for i in range(levels) for k in range(sides)]
    cap = mesh("cap", v, f, y)
    s = cap.modifiers.new("t", "SOLIDIFY")
    s.thickness = 0.07
    out += [cap, cyl("sleeve", 0.45, 0.5, (0, 0, top - 0.25), y, "z", 36, 0.03)]
    return out
