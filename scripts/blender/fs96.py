"""Formula Slug's car #96, the team's current car, built in metres from a side-on photo.

Measured off assets/formula-slug-ref/fs96-current/fs96-side.png at 4.3 mm a pixel: its 1.55 m wheelbase and 18 in tyres
both give that scale. Shared parts follow the FS-3 photos: the wheels, the frame tubes and the sensor box on the hoop.
Sponsor decals are left off. Only the team's own livery is kept: the yellow and blue paint, the 96 and the wave on the wing.

Axes while building: x across, y along the car from the front axle back (the car faces -y), z up from the ground.
PLACE then centres it and scales it down for the alcove."""
from kit import *

FRONT, REAR = 0.0, 1.55             # axles, along y
TRACK_F, TRACK_R = 0.61, 0.59       # wheel centre from the middle
TYRE_R, TYRE_W, RIM_R = 0.2286, 0.19, 0.13      # 18 x 7.5 slicks on 10 in rims
MID = 0.31                          # halfway between the nose and the back of the rear wing
PLACE = Matrix.Scale(0.47, 4) @ Matrix.Translation((0, -MID, 0))
WEB = False                         # set by fs96_web.py: coarser lettering, for the browser

import fs96_tex as tex

# Satin paint, a little worn; dark clear-coated carbon with its weave showing; rubber that is not black plastic.
YELLOW = lambda: tex.paint_material("fs_yellow", (0.92, 0.45, 0.004), 0.44)
BLUE = lambda: tex.paint_material("fs_blue", (0.003, 0.08, 0.38), 0.44)
WHITE = lambda: tex.paint_material("fs_white", (0.74, 0.74, 0.72), 0.5)
CARBON = lambda: tex.carbon_material()
DARK = lambda: material("fs_dark", (0.018, 0.019, 0.021), 0.5, 0.0)
INK = lambda: material("fs_ink", (0.008, 0.009, 0.014), 0.55)
GAP = lambda: material("fs_gap", (0.004, 0.004, 0.005), 0.8)
FRAME = lambda: material("fs_frame", (0.03, 0.032, 0.036), 0.4, 0.6)
INSIDE = lambda: material("fs_inside", (0.012, 0.012, 0.013), 0.7)
TREAD = lambda: material("tyre", (0.028, 0.028, 0.029), 0.86)
WALL = lambda: tex.wall_material()
SILVER = lambda: material("rim", (0.3, 0.31, 0.33), 0.3, 1.0)
STEEL = lambda: material("fastener", (0.5, 0.5, 0.52), 0.32, 1.0)
RED = lambda: material("red", (0.72, 0.03, 0.012), 0.36, 0.0)
PAINT = ("fs_yellow", "fs_blue", "fs_white")


def smooth(t, keys):
    """Monotone cubic through (t, value) keys (Fritsch-Carlson), so the body never bulges between sections."""
    ts, vs = [k[0] for k in keys], [k[1] for k in keys]
    if t <= ts[0]:
        return vs[0]
    if t >= ts[-1]:
        return vs[-1]
    n = len(ts)
    d = [(vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]) for i in range(n - 1)]
    m = [d[0]] + [0.0 if d[i - 1] * d[i] <= 0 else (d[i - 1] + d[i]) / 2 for i in range(1, n - 1)] + [d[-1]]
    for i in range(n - 1):
        if d[i] == 0:
            m[i] = m[i + 1] = 0.0
        else:
            a, b = m[i] / d[i], m[i + 1] / d[i]
            if a * a + b * b > 9:
                k = 3 / math.sqrt(a * a + b * b)
                m[i], m[i + 1] = k * a * d[i], k * b * d[i]
    i = max(k for k in range(n - 1) if ts[k] <= t)
    h = ts[i + 1] - ts[i]
    u = (t - ts[i]) / h
    return ((2 * u ** 3 - 3 * u ** 2 + 1) * vs[i] + (u ** 3 - 2 * u ** 2 + u) * h * m[i]
            + (-2 * u ** 3 + 3 * u ** 2) * vs[i + 1] + (u ** 3 - u ** 2) * h * m[i + 1])


# ---------------------------------------------------------------- the body: one yellow shell, with the livery laid over it
# Sections along the car: (y, half width, bottom, top, squareness, tumblehome). Squareness 2 is an ellipse; 5 is a box with
# rounded corners, as the panels are. Tumblehome narrows the top: the nose and cowl lean in, the sidepods stand nearly upright.
# The nose's top runs nearly straight from its blunt tip up to the cowl, as in the photo; it does not bulge.
SECTIONS = [
    (-1.205, 0.03, 0.205, 0.285, 2.4, 0.2), (-1.196, 0.075, 0.172, 0.312, 2.9, 0.22), (-1.17, 0.1, 0.155, 0.335, 3.3, 0.24),
    (-1.075, 0.125, 0.14, 0.39, 3.6, 0.26), (-0.86, 0.165, 0.125, 0.468, 3.9, 0.26), (-0.57, 0.205, 0.11, 0.533, 4.1, 0.24),
    (-0.25, 0.245, 0.1, 0.615, 4.2, 0.22), (0.05, 0.285, 0.1, 0.7, 4.3, 0.2),
    (0.16, 0.34, 0.1, 0.665, 4.7, 0.14), (0.26, 0.38, 0.1, 0.585, 5.2, 0.08), (0.5, 0.4, 0.1, 0.54, 5.6, 0.05), (0.8, 0.41, 0.1, 0.5, 5.6, 0.05),
    (1.0, 0.41, 0.1, 0.478, 5.6, 0.05), (1.16, 0.38, 0.11, 0.458, 5.2, 0.05), (1.2, 0.34, 0.12, 0.448, 4.8, 0.05),
]
# Top of the blue: up the nose's blunt tip, over a hump, then a band along the bottom of the side. A white line runs along it.
BLUE_TOP = [(-1.205, 0.262), (-1.19, 0.288), (-1.075, 0.365), (-0.86, 0.435), (-0.6, 0.415), (-0.43, 0.345), (-0.3, 0.285), (-0.1, 0.225), (0.25, 0.2), (1.2, 0.24)]
HOOP = 0.86                         # the main hoop, along y
COCKPIT = (0.26, HOOP + 0.02, 0.24)     # the opening: from, to, half width
NUMBER = (0.18, 0.44, 0.29, 0.51)   # white panel for the 96: y from, to, z from, to
INLET = (0.47, 0.7, 0.15, 0.3)      # sidepod intake
SCHOOL = ("UC SANTA CRUZ", -0.415, -0.11, 0.499, 0.524, 0.058)     # on the cowl: y from, to, z of the baseline at each end, cap height


def section(y):
    return [smooth(y, [(s[0], s[k]) for s in SECTIONS]) for k in (1, 2, 3, 4, 5)]


def lean(t, tb):
    """How much of the half width is left at normalised height t (-1 bottom, 1 top): the sides lean in toward the top."""
    return 1 - tb * (t + 1) / 2


def surface_x(y, z):
    """How far out the side of the body is at this height."""
    hw, lo, hi, p, tb = section(y)
    t = max(-1.0, min(1.0, (z - (lo + hi) / 2) / ((hi - lo) / 2)))
    return hw * lean(t, tb) * (1 - abs(t) ** p) ** (1 / p)


def top_z(y, x):
    """The height of the top of the body at x across, found by halving: the inverse of surface_x on the top."""
    hw, lo, hi, p, tb = section(y)
    a, b = 0.0, 1.0
    for _ in range(40):
        t = (a + b) / 2
        if abs(x) / (hw * lean(t, tb)) > (1 - t ** p) ** (1 / p):
            b = t
        else:
            a = t
    return (lo + hi) / 2 + a * (hi - lo) / 2


def ring(y, angle, d=0.0):
    """A point on the body's surface at `angle` round its section (0 is the +x side, pi/2 the top), d further out."""
    hw, lo, hi, p, tb = section(y)
    c, s = math.cos(angle), math.sin(angle)
    t = math.copysign(abs(s) ** (2 / p), s)
    return (math.copysign(abs(c) ** (2 / p), c) * (hw * lean(t, tb) + d), y, (lo + hi) / 2 + t * ((hi - lo) / 2 + d))


def angle_at(y, z):
    """The angle on the +x side of the section where the surface is at height z."""
    _, lo, hi, p, _ = section(y)
    t = max(-1.0, min(1.0, (z - (lo + hi) / 2) / ((hi - lo) / 2)))
    return math.copysign(math.asin(abs(t) ** (p / 2)), t)


def body_uv(x, y, z):
    """Where a point on the body falls in its paint's picture: u along the car, v round it (0.25 the +x side, 0.5 the top)."""
    hw, lo, hi, p, tb = section(y)
    t = max(-1.0, min(1.0, (z - (lo + hi) / 2) / ((hi - lo) / 2)))
    w = max(-1.0, min(1.0, x / (hw * lean(t, tb))))
    a = math.atan2(math.copysign(abs(t) ** (p / 2), t), math.copysign(abs(w) ** (p / 2), w))
    return (y - SECTIONS[0][0]) / (SECTIONS[-1][0] - SECTIONS[0][0]), ((a + math.pi / 2) % (2 * math.pi)) / (2 * math.pi)


def stations(y0, y1, n):
    """Positions along the car, closer together at the ends, where the body turns fastest."""
    return [y0 + (y1 - y0) * (0.5 - 0.5 * math.cos(math.pi * i / (n - 1))) for i in range(n)]


RINGS, SIDES = (48, 28) if LITE else (80, 44)


def body():
    rings, sides = RINGS, SIDES
    v = [ring(y, 2 * math.pi * k / sides) for y in stations(SECTIONS[0][0], SECTIONS[-1][0], rings) for k in range(sides)]
    a0, a1, cw = COCKPIT
    f = []
    for i in range(rings - 1):
        for k in range(sides):
            q = (i * sides + k, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides)
            x, y, z = (sum(v[j][n] for j in q) / 4 for n in range(3))
            u = (y - (a0 + a1) / 2) / ((a1 - a0) / 2)
            if abs(u) < 1 and z > 0.4 and abs(x) < cw * (1 - u ** 4) ** 0.25:
                continue
            f.append(q)
    # The nose closes to a point, the back is a flat end.
    _, lo, hi, _, _ = section(SECTIONS[0][0])
    v.append((0.0, SECTIONS[0][0] - 0.004, (lo + hi) / 2))
    f += [(len(v) - 1, (k + 1) % sides, k) for k in range(sides)] + [tuple(range((rings - 1) * sides, rings * sides))]
    o = mesh("body", v, f, YELLOW())
    o.data.uv_layers.new(name="UVMap")         # filled in once the car is joined: see paint_uvs
    o.data.materials.append(BLUE())
    o.data.materials.append(INSIDE())
    for k, p in enumerate(o.data.polygons):
        p.use_smooth = len(p.vertices) <= 4      # all but the flat end
        if p.center.y < SECTIONS[0][0] + 0.025:    # the blunt tip is all blue, under its blue skin too
            p.material_index = 1
    upright(o)
    round_opening(o)
    line_cockpit(o)
    return o


def round_opening(o):
    """Faces come out of the top whole, so the opening's edge steps. Slide each point of that edge onto the smooth outline."""
    import bmesh
    a0, a1, cw = COCKPIT
    yc, half = (a0 + a1) / 2, (a1 - a0) / 2
    bm = bmesh.new()
    bm.from_mesh(o.data)
    edge = {v for e in bm.edges if len(e.link_faces) == 1 and e.verts[0].co.z > 0.4 for v in e.verts}
    for v in edge:
        u, w = (v.co.y - yc) / half, v.co.x / cw
        r = (u ** 4 + w ** 4) ** 0.25
        x, y = v.co.x / r, yc + (v.co.y - yc) / r
        v.co = (x, y, top_z(y, x))
    bm.to_mesh(o.data)
    bm.free()


def line_cockpit(o, thick=0.006):
    """Give the shell thickness round the cockpit only, so its inside is dark rather than see-through.
    Elsewhere nothing sees in, and a second skin there would double the body for nothing."""
    import bmesh
    a0, a1, _ = COCKPIT
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.normal_update()
    region = [f for f in bm.faces if a0 - 0.08 < f.calc_center_median().y < a1 + 0.08 and f.calc_center_median().z > 0.2]
    inner = {}
    for f in region:
        for v in f.verts:
            if v not in inner:
                inner[v] = bm.verts.new(v.co - v.normal * thick)
    for f in region:
        lining = bm.faces.new([inner[v] for v in reversed(f.verts)])
        lining.material_index, lining.smooth = 2, True
    middle = Vector((0, (a0 + a1) / 2, 0.45))
    for f in region:
        for e in f.edges:
            if len(e.link_faces) == 1:          # the edge of the opening: close it with a thin lip
                v0, v1 = e.verts
                lip = bm.faces.new((v0, v1, inner[v1], inner[v0]))
                lip.normal_update()
                if lip.normal.dot(middle - lip.calc_center_median()) < 0:
                    lip.normal_flip()
    bm.to_mesh(o.data)
    bm.free()


def upright(o):
    """Turn every face of a mesh the same way out."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()


def skin(name, y0, y1, low, high, mat, d=0.002):
    """Paint on the body, both sides: the surface between heights low(y) and high(y), lifted d off it.
    low or high may be None for the middle of the bottom or the top. Its edges follow those heights exactly.
    It lies on the body's rings, and is as fine round them as the body, so its flat faces never dip below the lift and let the paint under it through."""
    ys = [y0] + [y for y in stations(SECTIONS[0][0], SECTIONS[-1][0], RINGS) if y0 + 0.005 < y < y1 - 0.005] + [y1]     # on the body's own rings
    n = len(ys)
    span = lambda y: (math.pi / 2 if high is None else angle_at(y, high(y))) - (-math.pi / 2 if low is None else angle_at(y, low(y)))
    m = max(2, math.ceil(max(span(y) for y in ys) / (2 * math.pi / SIDES)))
    parts = []
    for side in (-1, 1):
        v, f = [], []
        for y in ys:
            t0 = -math.pi / 2 if low is None else angle_at(y, low(y))
            t1 = math.pi / 2 if high is None else angle_at(y, high(y))
            for j in range(m + 1):
                x, yy, z = ring(y, t0 + (t1 - t0) * j / m, d)
                v.append((side * x, yy, z))
        for i in range(n - 1):
            for j in range(m):
                q = (i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1)
                f.append(q if side > 0 else q[::-1])
        o = mesh(name, v, f, mat)
        for p in o.data.polygons:
            p.use_smooth = True
        parts.append(o)
    return parts


def livery():
    """The blue under a white line, the white number panel and the dark sidepod intakes."""
    y0, y1 = SECTIONS[0][0], SECTIONS[-1][0]
    top = lambda y: smooth(y, BLUE_TOP)
    line = lambda y: top(y) + 0.012
    flat = lambda z: lambda y: z
    return [
        *skin("tip", y0, y0 + 0.025, None, None, BLUE()),        # the blunt tip is blue all round
        *skin("blue", y0, y1, None, top, BLUE()),
        *skin("line", y0 + 0.025, y1, top, line, WHITE()),        # from behind the tip, so it never crosses its face
        *skin("panel", NUMBER[0], NUMBER[1], flat(NUMBER[2]), flat(NUMBER[3]), WHITE()),
        *skin("inlet", INLET[0], INLET[1], flat(INLET[2]), flat(INLET[3]), CARBON(), 0.003),
    ]


def cockpit():
    """What you see through the opening: the floor, the seat, the firewall, the wheel."""
    a0, a1, cw = COCKPIT
    dark, carbon = INSIDE(), CARBON()
    parts = [
        box("tub_floor", (cw * 2 + 0.06, a1 - a0, 0.01), (0, (a0 + a1) / 2, 0.13), dark),
        box("firewall", (0.56, 0.012, 0.5), (0, a1 - 0.03, 0.37), carbon, 0.004),
        box("seat", (0.4, 0.42, 0.04), (0, 0.72, 0.34), dark, 0.01, (math.radians(-62), 0, 0)),
        box("seat_pan", (0.38, 0.3, 0.04), (0, 0.5, 0.17), dark, 0.01, (math.radians(8), 0, 0)),
        box("headrest", (0.22, 0.08, 0.16), (0, a1 - 0.08, 0.72), dark, 0.02),
        cyl("column", 0.012, 0.3, (0, 0.16, 0.5), carbon, "y", 12),
    ]
    # An oval wheel, leaning back 20 degrees toward the driver.
    tilt = math.radians(20)
    rim = [(0.13 * math.cos(t), 0.3 - 0.09 * math.sin(t) * math.sin(tilt), 0.55 + 0.09 * math.sin(t) * math.cos(tilt)) for t in [2 * math.pi * k / 24 for k in range(25)]]
    parts += [tube("steering", rim, 0.012, carbon, 8), box("hub", (0.08, 0.02, 0.06), (0, 0.31, 0.55), carbon, 0.004, (tilt, 0, 0))]
    return parts


def on_body(y, z, side, d=0.0):
    """A point on the body's side at (y, z), d out along the surface's normal, and that normal."""
    e = 0.002
    p = lambda y, z: Vector((side * surface_x(y, z), y, z))
    n = (p(y + e, z) - p(y - e, z)).cross(p(y, z + e) - p(y, z - e)).normalized()
    if n.x * side < 0:
        n = -n
    return p(y, z) + n * d, n


def decal(text, centre, cap, lift, mat, width=None, slope=0.0, bold=0.0):
    """Lettering laid on both sides of the body, each point pressed onto the curved surface, reading from nose to tail on either side.
    centre is (y, z) of the middle of the letters; cap their height; width, if given, squeezes them to that length; slope tilts the
    baseline up toward the tail, in radians."""
    font = bpy.data.fonts.load(str(TEX / "archivo.ttf"), check_existing=True)
    cu = bpy.data.curves.new(text, "FONT")
    cu.body, cu.font, cu.offset = text, font, bold
    cu.align_x, cu.align_y, cu.resolution_u = "CENTER", "CENTER", 2 if LITE else 3 if WEB else 4
    t = link(bpy.data.objects.new(text, cu))
    me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(t)
    # Cut the letters' long triangles small, so each stays on the curve instead of cutting under it. On the web they may be
    # longer: across 3 cm the body's curve falls away by well under the lettering's 2.4 mm lift.
    longest = (0.05 if LITE else 0.03) if WEB else 0.006
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(6):
        long = [e for e in bm.edges if e.calc_length() * cap / 0.7 > longest]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=False)
        bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    xs, ys = [v.co.x for v in me.vertices], [v.co.y for v in me.vertices]
    k = cap / (max(ys) - min(ys))
    kx = width / (max(xs) - min(xs)) if width else k
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    flat = [((v.co.x - mx) * kx, (v.co.y - my) * k) for v in me.vertices]
    faces = [tuple(p.vertices) for p in me.polygons]
    bpy.data.meshes.remove(me)
    parts = []
    for side in (-1, 1):
        a = side * slope
        verts = []
        for x, y in flat:
            x, y = x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)
            verts.append(tuple(on_body(centre[0] + side * x, centre[1] + y, side, lift)[0]))
        o = mesh(text, verts, faces, mat)
        upright_to(o, side)
        parts.append(o)
    return parts


def upright_to(o, side):
    """Turn a decal's faces to look out of the side it lies on."""
    for p in o.data.polygons:
        if p.normal.x * side < 0:
            p.flip()


def seam(y, high=None, w=0.003):
    """A panel join right round the body at y (or, with high, from the bottom up to that height on each side): a dark gap w wide."""
    return skin("gap", y - w / 2, y + w / 2, None, high, GAP(), 0.0028)


def fastener(y, z, side):
    """A quarter-turn fastener's head, flush on the panel."""
    at, n = on_body(y, z, side, 0.0016)
    o = cyl("dzus", 0.0065, 0.0025, tuple(at), STEEL(), "z", 8 if WEB else 12, top=0.0055)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(n)
    return o


def panels():
    """The joins between the body's panels, as in the photo: the nose comes off just behind the blue hump, the cowl meets
    the sidepods in front of the number, and the sidepods split at the main hoop. Quarter-turn fasteners hold each join."""
    parts = [*seam(-0.675), *seam(0.14), *seam(HOOP + 0.015, lambda y: 0.43)]
    if WEB and LITE:        # on a phone the fasteners are a few pixels across
        return parts
    for side in (-1, 1):
        for y, heights in ((-0.675 + 0.018, (0.18, 0.3, 0.42)), (0.14 + 0.018, (0.16, 0.3, 0.45, 0.58)), (HOOP + 0.035, (0.16, 0.3))):
            parts += [fastener(y, z, side) for z in heights]
        parts += [fastener(y, 0.125, side) for y in (-0.4, -0.1, 0.4, 0.75, 1.05)]       # along the bottom edge, into the floor
    return parts


def lettering():
    """The 96 on its white panel, and the school's name along the cowl, both pressed onto the curved side."""
    name, y0, y1, z0, z1, cap = SCHOOL
    slope = math.atan2(z1 - z0, y1 - y0)
    return [*decal("96", ((NUMBER[0] + NUMBER[1]) / 2, (NUMBER[2] + NUMBER[3]) / 2), 0.136, 0.0034, INK()),
            *decal(name, ((y0 + y1) / 2, (z0 + z1) / 2 + cap / 2), cap, 0.0024, INK(), width=y1 - y0, slope=slope, bold=0.02)]


# ---------------------------------------------------------------- flat parts: endplates and the livery painted on them
def slab(name, outline, x, thick, mat):
    """A flat shape in the side plane: outline as (y, z), `thick` across, centred on x."""
    n = len(outline)
    v = [(x - thick / 2, y, z) for y, z in outline] + [(x + thick / 2, y, z) for y, z in outline]
    f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    o = mesh(name, v, f, mat)
    upright(o)
    return o


def grow(outline, d):
    """The outline pushed out by d, each corner along the average of its two edges' normals."""
    n, out = len(outline), []
    area = sum(outline[k][0] * outline[(k + 1) % n][1] - outline[(k + 1) % n][0] * outline[k][1] for k in range(n))
    turn = 1 if area > 0 else -1
    for k in range(n):
        p, q, r = Vector(outline[k - 1]), Vector(outline[k]), Vector(outline[(k + 1) % n])
        e0, e1 = (q - p).normalized(), (r - q).normalized()
        nrm = Vector((e0.y + e1.y, -(e0.x + e1.x))) * turn
        nrm = nrm.normalized() if nrm.length > 1e-6 else Vector((e0.y, -e0.x)) * turn
        cos = max(0.35, nrm.dot(Vector((e1.y, -e1.x)) * turn))
        out.append(tuple(q + nrm * d / cos))
    return out


def arc(cy, cz, r, a0, a1, n):
    return [(cy + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def photo(points):
    """Pixels in the 3x crop of the wing (from 560, 60 in the photo) to (y, z) in metres."""
    return [((560 + px / 3 - 380) * 0.0043, (364 - 60 - py / 3) * 0.0043) for px, py in points]


REAR_PLATE = [(1.22, 0.635), (1.6, 0.64)] + arc(1.6, 0.93, 0.29, -88, 0, 10)[1:] + [(1.89, 1.22), (1.27, 1.096)] + arc(1.27, 1.05, 0.045, 90, 180, 4)[1:]
WAVE = photo([
    (334, 456), (588, 454), (676, 398), (734, 330), (762, 262), (764, 194),                      # along the bottom, round the corner, kept off the edge
    (740, 150), (690, 126), (630, 119), (575, 136), (532, 170), (509, 212), (505, 244),          # the big crest, curling over
    (527, 222), (556, 209), (586, 216), (606, 240), (614, 274), (604, 309), (584, 337),          # under it, round the sun
    (553, 322), (514, 315), (476, 322), (447, 342), (424, 372),                                  # the small crest
    (402, 408), (368, 440),                                                                      # its face, down to the bottom
])
FRONT_PLATE = [(-1.28, 0.025), (-0.4, 0.012), (-0.375, 0.06), (-0.38, 0.2), (-0.91, 0.205), (-1.0, 0.15), (-1.28, 0.13)]
SWOOSH = [(-0.92, 0.024), (-0.41, 0.016), (-0.388, 0.06), (-0.39, 0.15), (-0.55, 0.08), (-0.74, 0.04)]


def endplate(outline, x, livery, thick=0.006, both=False):
    """A carbon endplate at x, with its livery on the outer face (and the inner one too, if both): [(outline, material, how far out)]."""
    s = 1 if x > 0 else -1
    parts = [slab("endplate", outline, x, thick, CARBON())]
    for shape, mat, out in livery:
        for face in ((s, -s) if both else (s,)):
            parts.append(slab("paint", shape, x + face * (thick / 2 + out / 2), out, mat))
    return parts


def bolt(y, z, x):
    """A black hex head standing on the outside of an endplate."""
    s = 1 if x > 0 else -1
    return cyl("bolt", 0.014, 0.007, (x + s * 0.0065, y, z), DARK(), "x", 6, 0.0015)


def foil(lead, trail, x0, x1, mat, thick=0.11, camber=0.05):
    """A wing element across from x0 to x1: an aerofoil from `lead` to `trail` (y, z), cambered for downforce."""
    n = 10 if LITE else 18
    c = Vector(trail) - Vector(lead)
    chord = c.length
    u, w = c / chord, Vector((-c.y, c.x)) / chord
    if w.y < 0:
        w = -w
    top, bottom = [], []
    for i in range(n + 1):
        t = 0.5 - 0.5 * math.cos(math.pi * i / n)
        yt = 5 * thick * chord * (0.2969 * math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4)
        yc = -camber * chord * 4 * t * (1 - t)
        p = Vector(lead) + u * t * chord
        top.append(p + w * (yc + yt))
        bottom.append(p + w * (yc - yt))
    loop = top + bottom[::-1][1:-1]
    m = len(loop)
    v = [(x0, p.x, p.y) for p in loop] + [(x1, p.x, p.y) for p in loop]
    f = [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)] + [tuple(reversed(range(m))), tuple(range(m, 2 * m))]
    o = mesh("foil", v, f, mat)
    upright(o)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return o


def front_wing():
    carbon = CARBON()
    parts = [foil((-1.26, 0.075), (-0.8, 0.1), -0.7, 0.7, carbon, 0.1)]
    for s in (-1, 1):
        # One large flap, steep and deep-chorded, standing above the back of the endplate, as in the photo.
        parts.append(foil((-0.67, 0.19), (-0.37, 0.41), s * 0.25, s * 0.7, carbon, 0.13, 0.07))
        parts += endplate(FRONT_PLATE, s * 0.703, [(grow(SWOOSH, 0.012), WHITE(), 0.002), (SWOOSH, BLUE(), 0.0035)])
        parts.append(box("pylon", (0.012, 0.18, 0.06), (s * 0.12, -1.0, 0.13), carbon, 0.003))
    return parts


def rear_wing():
    carbon, frame = CARBON(), FRAME()
    parts = [foil((1.24, 0.72), (1.6, 0.8), -0.475, 0.475, carbon, 0.12),
             foil((1.55, 0.86), (1.76, 1.0), -0.475, 0.475, carbon, 0.1),
             foil((1.72, 1.04), (1.87, 1.19), -0.475, 0.475, carbon, 0.1)]
    for s in (-1, 1):
        # Carbon, with the yellow laid on short of its edge, so a thin black border shows round it as in the photo.
        parts += endplate(REAR_PLATE, s * 0.478, [(grow(REAR_PLATE, -0.011), YELLOW(), 0.0012), (grow(WAVE, 0.011), WHITE(), 0.0024), (WAVE, BLUE(), 0.0036)], both=True)
        for y, z in ((1.42, 0.79), (1.43, 0.95), (1.66, 0.98), (1.8, 1.1)):
            parts.append(bolt(y, z, s * 0.4815))
        # A strut straight up from the frame under the leading edge, and one leaning back to the rear of the frame.
        parts += [tube("wing_strut", [(s * 0.2, 1.32, 0.44), (s * 0.2, 1.32, 0.74)], 0.009, frame),
                  tube("wing_strut", [(s * 0.2, 1.7, 0.44), (s * 0.2, 1.55, 0.79)], 0.009, frame)]
    return parts


# ---------------------------------------------------------------- frame, suspension and running gear
def frame():
    f, r = FRAME(), 0.0125
    hoop = [(-0.3, 0.15), (-0.27, 0.72), (-0.23, 0.92), (-0.16, 1.03), (-0.06, 1.075), (0.06, 1.075), (0.16, 1.03), (0.23, 0.92), (0.27, 0.72), (0.3, 0.15)]
    parts = [tube("hoop", [(x, HOOP, z) for x, z in hoop], r, f, 12)]
    for s in (-1, 1):
        x = s * 0.22
        parts += [
            tube("brace", [(s * 0.16, HOOP + 0.01, 1.03), (x, 1.44, 0.44)], r * 0.8, f, 10),
            tube("rail", [(x, 1.0, 0.13), (x, 1.72, 0.13)], r, f, 10),
            tube("rail", [(x, 1.0, 0.44), (x, 1.72, 0.44)], r, f, 10),
            tube("upright", [(x, 1.72, 0.13), (x, 1.72, 0.44)], r, f, 10),
            tube("upright", [(x, 1.44, 0.13), (x, 1.44, 0.44)], r * 0.8, f, 10),
            tube("diagonal", [(x, 1.2, 0.13), (x, 1.44, 0.44)], r * 0.8, f, 10),
            tube("diagonal", [(x, 1.44, 0.13), (x, 1.72, 0.44)], r * 0.8, f, 10),
        ]
    parts += [tube("cross", [(-0.22, 1.72, z), (0.22, 1.72, z)], r, f, 10) for z in (0.13, 0.44)]
    parts.append(tube("cross", [(-0.22, 1.72, 0.13), (0.22, 1.72, 0.44)], r * 0.8, f, 10))
    # On the hoop: the box that carries the autonomous system's sensors and light.
    parts += [box("sensor", (0.13, 0.09, 0.075), (0, HOOP, 1.125), DARK(), 0.008),
              cyl("lens", 0.022, 0.012, (0, HOOP - 0.05, 1.13), material("glass_dark", (0.01, 0.02, 0.03), 0.05, 0.5), "y", 20),
              cyl("light", 0.014, 0.02, (0.045, HOOP, 1.17), RED(), "z", 16)]
    # Behind the hoop, up high: the radiator, its silver fins showing along the top, under a sloping dark shroud.
    rise = math.atan2(0.14, 0.58)
    parts += [box("radiator", (0.32, 0.3, 0.26), (0, 1.1, 0.79), DARK(), 0.01),
              box("fins", (0.34, 0.32, 0.04), (0, 1.1, 0.94), SILVER(), 0.004),
              box("shroud", (0.4, 0.5, 0.012), (0, 1.16, 1.04), CARBON(), 0.004, (rise, 0, 0)),
              tube("radiator_post", [(-0.16, 1.12, 0.44), (-0.16, 1.12, 0.64)], 0.008, f, 8),
              tube("radiator_post", [(0.16, 1.12, 0.44), (0.16, 1.12, 0.64)], 0.008, f, 8)]
    # The drive: motor, differential and the shafts out to the rear wheels.
    parts += [cyl("motor", 0.1, 0.26, (0, 1.38, 0.27), DARK(), "x", 32, 0.008),
              cyl("diff", 0.065, 0.14, (0, REAR, TYRE_R), SILVER(), "x", 28, 0.006)]
    for s in (-1, 1):
        parts.append(tube("halfshaft", [(s * 0.07, REAR, TYRE_R), (s * (TRACK_R - 0.07), REAR, TYRE_R)], 0.012, FRAME(), 10))
    return parts


def coilover(p, q, r=0.026, turns=7):
    """A damper from p to q with a spring wound round it."""
    p, q = Vector(p), Vector(q)
    axis = (q - p).normalized()
    u = axis.cross(Vector((1, 0, 0))).normalized()
    w = axis.cross(u)
    n = turns * (6 if LITE else 9)
    coil = [tuple(p.lerp(q, 0.15 + 0.7 * k / n) + (u * math.cos(t) + w * math.sin(t)) * r) for k in range(n + 1) for t in (2 * math.pi * turns * k / n,)]
    return [tube("damper", [tuple(p), tuple(q)], 0.014, SILVER(), 8), tube("damper_body", [tuple(p.lerp(q, 0.1)), tuple(p.lerp(q, 0.55))], 0.02, FRAME(), 8),
            tube("spring", coil, 0.004, RED(), 4)]


def wishbone(inner_a, inner_b, outer, mat, r=0.008):
    return [tube("arm", [inner_a, outer], r, mat, 8), tube("arm", [inner_b, outer], r, mat, 8)]


def suspension():
    f, parts = FRAME(), []
    for s in (-1, 1):
        x = s * 0.27
        parts += wishbone((x, -0.14, 0.36), (x, 0.16, 0.36), (s * 0.53, 0.0, 0.33), f)
        parts += wishbone((x, -0.16, 0.12), (x, 0.18, 0.12), (s * 0.54, 0.0, 0.12), f)
        parts += [tube("pushrod", [(s * 0.52, 0.0, 0.135), (s * 0.29, 0.02, 0.5)], 0.007, f, 8),
                  tube("tierod", [(s * 0.27, 0.1, 0.2), (s * 0.54, 0.09, 0.21)], 0.006, f, 8)]
        # The front damper stands on the body beside the cowl, leaning back.
        parts += coilover((s * 0.25, -0.04, 0.5), (s * 0.215, 0.05, 0.69))
        x = s * 0.22
        parts += wishbone((x, 1.42, 0.38), (x, 1.7, 0.38), (s * 0.5, REAR, 0.36), f)
        parts += wishbone((x, 1.4, 0.12), (x, 1.72, 0.12), (s * 0.51, REAR, 0.11), f)
        parts += [tube("pushrod", [(s * 0.5, REAR, 0.13), (s * 0.24, REAR - 0.02, 0.43)], 0.007, f, 8),
                  tube("toelink", [(x, 1.68, 0.22), (s * 0.51, 1.64, 0.22)], 0.006, f, 8)]
    return parts


def lathe(name, profile, at, mat, sides=44, uv=None, outward=False):
    """Spin (x, radius) pairs around the x axis. uv(radius) gives the picture's v at each radius (u goes once round), for maps that run across a ring.
    outward turns every face away from the wheel's centre, as a tyre's should."""
    sides = 24 if LITE else min(sides, 36) if WEB else sides
    v, f, n = [], [], len(profile)
    for i in range(sides):
        a = 2 * math.pi * i / sides
        v += [(at[0] + x, at[1] + r * math.cos(a), at[2] + r * math.sin(a)) for x, r in profile]
    for i in range(sides):
        j = (i + 1) % sides
        f += [(i * n + k, i * n + k + 1, j * n + k + 1, j * n + k) for k in range(n - 1)]
    o = mesh(name, v, f, mat)
    for p in o.data.polygons:
        p.use_smooth = True
    if outward:
        for p in o.data.polygons:
            if p.normal.dot(p.center - Vector(at)) < 0:
                p.flip()
    if uv:
        layer = o.data.uv_layers.new(name="UVMap")
        for fi, p in enumerate(o.data.polygons):
            i = fi // (n - 1)
            for li in p.loop_indices:
                vi = o.data.loops[li].vertex_index
                corner = 0 if vi // n == i else 1
                layer.data[li].uv = ((i + corner) / sides * 8, uv(profile[vi % n][1]))
    return o


def wheel(x, y):
    s, w, R = (1 if x > 0 else -1), TYRE_W, TYRE_R
    side = lambda prof: [(s * a, r) for a, r in prof]
    at = (x, y, R)
    # The sidewall: off the rim over the protector's ridge, bulging out, and round the shoulder to the tread.
    wall = [(0.42, RIM_R), (0.47, RIM_R + 0.007), (0.485, RIM_R + 0.016), (0.47, RIM_R + 0.022), (0.5, R * 0.74), (0.495, R * 0.84),
            (0.475, R * 0.92), (0.44, R * 0.965), (0.4, R * 0.99)]
    across = lambda r: (r - RIM_R) / (R * 0.99 - RIM_R)
    parts = [
        lathe("wall", side([(w * a, r) for a, r in wall]), at, WALL(), uv=across, outward=True),
        lathe("wall", side([(-w * a, r) for a, r in wall[::-1]]), at, WALL(), uv=across, outward=True),
        lathe("tread", side([(w * 0.4, R * 0.99), (w * 0.36, R), (0, R * 1.002), (-w * 0.36, R), (-w * 0.4, R * 0.99)]), at, TREAD(), outward=True),
        lathe("rim", side([(w * 0.47, RIM_R + 0.006), (w * 0.44, RIM_R - 0.006), (-w * 0.4, RIM_R - 0.006), (-w * 0.46, RIM_R + 0.004)]), at, SILVER()),
        # The face sits in from the outside, as on the team's ten-inch wheels: spokes over a dark hub and brake.
        lathe("face", side([(w * 0.3, RIM_R - 0.006), (w * 0.28, RIM_R - 0.03), (w * 0.24, RIM_R - 0.034)]), at, SILVER()),
        cyl("brake", RIM_R - 0.02, 0.03, (x - s * 0.02, y, R), FRAME(), "x", 24 if WEB else 32),
        cyl("hub", 0.05, 0.05, (x + s * w * 0.18, y, R), FRAME(), "x", 24, 0.004),
        cyl("nut", 0.024, 0.03, (x + s * w * 0.27, y, R), SILVER(), "x", 6, 0.002),
    ]
    for k in range(8):
        a = 2 * math.pi * k / 8 + 0.2
        r = (0.05 + RIM_R - 0.03) / 2
        parts.append(box("spoke", (0.018, RIM_R - 0.075, 0.016), (x + s * w * 0.25, y + r * math.cos(a), R + r * math.sin(a)), SILVER(), 0 if WEB else 0.003, (a, 0, 0)))
    return parts


def build():
    """The whole car in metres, joined by material."""
    parts = [body(), *livery(), *panels(), *lettering(), *cockpit(), *front_wing(), *rear_wing(), *frame(), *suspension(),
             box("floor", (0.84, 1.5, 0.016), (0, 0.48, 0.085), CARBON(), 0.004)]
    for x, y in ((-TRACK_F, FRONT), (TRACK_F, FRONT), (-TRACK_R, REAR), (TRACK_R, REAR)):
        parts += wheel(x, y)
    o = join(parts, "car")
    paint_uvs(o)
    return o


def paint_uvs(o):
    """Place the pictures: the paint's wear by where each point sits on the body (the endplates by their side-on shape),
    and the carbon weave projected along whichever axis each face looks down most. The tyres brought their own."""
    me = o.data
    uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    names = [m.name if m else "" for m in me.materials]
    for p in me.polygons:
        name = names[p.material_index]
        pts = [me.vertices[me.loops[li].vertex_index].co for li in p.loop_indices]
        if name in PAINT:
            if all(abs(c.x) > 0.45 for c in pts):
                vals = [((c.y - SECTIONS[0][0]) / 3.2, 0.2 + 0.1 * c.z) for c in pts]
            else:
                vals = [body_uv(c.x, c.y, c.z) for c in pts]
                if max(v for _, v in vals) - min(v for _, v in vals) > 0.5:      # across the seam under the floor
                    vals = [(u, v + 1 if v < 0.5 else v) for u, v in vals]
        elif name == "fs_carbon":
            axis = max(range(3), key=lambda k: abs(p.normal[k]))
            keep = [k for k in range(3) if k != axis]
            vals = [(c[keep[0]] / tex.WEAVE, c[keep[1]] / tex.WEAVE) for c in pts]
        else:
            continue
        for li, val in zip(p.loop_indices, vals):
            uv.data[li].uv = val


def car():
    """For the alcove: scaled down, with its middle at the origin."""
    o = build()
    o.data.transform(PLACE)
    return o


def site():
    """For the alcove: the car under one empty, as Ranger is, so capture.py shapes leaves it to fs96_web.py and keeps only its stand."""
    o = car()
    o.name = o.data.name = "fs96"
    root = link(bpy.data.objects.new("formula-slug", None))
    o.parent = root
    return {"": root}
