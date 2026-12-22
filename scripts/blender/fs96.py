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

YELLOW = lambda: material("fs_yellow", (0.85, 0.42, 0.0), 0.32, Coat_Weight=1.0, Coat_Roughness=0.06)
BLUE = lambda: material("fs_blue", (0.004, 0.1, 0.36), 0.32, Coat_Weight=1.0, Coat_Roughness=0.06)
WHITE = lambda: material("fs_white", (0.78, 0.78, 0.76), 0.35)
CARBON = lambda: material("carbon", (0.016, 0.017, 0.019), 0.35, 0.1)
FRAME = lambda: material("fs_frame", (0.03, 0.032, 0.036), 0.4, 0.6)
INSIDE = lambda: material("fs_inside", (0.012, 0.012, 0.013), 0.7)
TYRE = lambda: material("tyre", (0.017, 0.017, 0.018), 0.82)
SILVER = lambda: material("rim", (0.3, 0.31, 0.33), 0.3, 1.0)
RED = lambda: material("red", (0.72, 0.03, 0.012), 0.36, 0.0)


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
# Sections along the car: (y, half width, bottom, top, squareness). The sidepods are the wide part behind the cowl.
SECTIONS = [
    (-1.268, 0.01, 0.265, 0.285, 2.0), (-1.25, 0.065, 0.215, 0.335, 2.1), (-1.22, 0.11, 0.17, 0.37, 2.2), (-1.12, 0.16, 0.14, 0.42, 2.3), (-0.9, 0.2, 0.12, 0.5, 2.4),
    (-0.6, 0.235, 0.11, 0.6, 2.5), (-0.25, 0.265, 0.1, 0.66, 2.6), (0.05, 0.285, 0.1, 0.7, 2.7),
    (0.16, 0.34, 0.1, 0.67, 3.0), (0.26, 0.38, 0.1, 0.6, 3.3), (0.5, 0.4, 0.1, 0.57, 3.4), (0.8, 0.41, 0.1, 0.53, 3.4), (1.0, 0.41, 0.1, 0.5, 3.4),
    (1.16, 0.38, 0.11, 0.46, 3.2), (1.2, 0.34, 0.12, 0.44, 3.0),
]
# Top of the blue: high on the nose, then a band along the bottom of the side. A white line runs along it.
BLUE_TOP = [(-1.268, 0.275), (-1.2, 0.33), (-0.97, 0.43), (-0.58, 0.42), (-0.39, 0.3), (-0.21, 0.23), (1.2, 0.25)]
HOOP = 0.86                         # the main hoop, along y
COCKPIT = (0.26, HOOP + 0.02, 0.24)     # the opening: from, to, half width
NUMBER = (0.18, 0.44, 0.29, 0.51)   # white panel for the 96: y from, to, z from, to
INLET = (0.47, 0.7, 0.15, 0.3)      # sidepod intake


def section(y):
    return [smooth(y, [(s[0], s[k]) for s in SECTIONS]) for k in (1, 2, 3, 4)]


def surface_x(y, z):
    """How far out the side of the body is at this height."""
    hw, lo, hi, p = section(y)
    t = min(1.0, abs((z - (lo + hi) / 2) / ((hi - lo) / 2)))
    return hw * (1 - t ** p) ** (1 / p)


def ring(y, angle, d=0.0):
    """A point on the body's surface at `angle` round its section (0 is the +x side, pi/2 the top), d further out."""
    hw, lo, hi, p = section(y)
    c, s = math.cos(angle), math.sin(angle)
    return (math.copysign(abs(c) ** (2 / p), c) * (hw + d), y, (lo + hi) / 2 + math.copysign(abs(s) ** (2 / p), s) * ((hi - lo) / 2 + d))


def angle_at(y, z):
    """The angle on the +x side of the section where the surface is at height z."""
    _, lo, hi, p = section(y)
    t = max(-1.0, min(1.0, (z - (lo + hi) / 2) / ((hi - lo) / 2)))
    return math.copysign(math.asin(abs(t) ** (p / 2)), t)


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
    _, lo, hi, _ = section(SECTIONS[0][0])
    v.append((0.0, SECTIONS[0][0] - 0.004, (lo + hi) / 2))
    tip = len(f)
    f += [(len(v) - 1, (k + 1) % sides, k) for k in range(sides)] + [tuple(range((rings - 1) * sides, rings * sides))]
    o = mesh("body", v, f, YELLOW())
    o.data.materials.append(BLUE())
    o.data.materials.append(INSIDE())
    for k, p in enumerate(o.data.polygons):
        p.use_smooth = len(p.vertices) <= 4      # all but the flat end
        if tip <= k < tip + sides and p.center.z < smooth(SECTIONS[0][0], BLUE_TOP):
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
        hw, lo, hi, p = section(y)
        v.co = (x, y, (lo + hi) / 2 + (hi - lo) / 2 * max(0.0, 1 - abs(x / hw) ** p) ** (1 / p))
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
            lift = 0.0 if y <= SECTIONS[0][0] else d       # flush at the tip of the nose, so no gap shows round it
            for j in range(m + 1):
                x, yy, z = ring(y, t0 + (t1 - t0) * j / m, lift)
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
    line = lambda y: top(y) + 0.016
    flat = lambda z: lambda y: z
    return [
        *skin("blue", y0, y1, None, top, BLUE()),
        *skin("line", y0, y1, top, line, WHITE()),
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
    lean = math.radians(20)
    rim = [(0.13 * math.cos(t), 0.3 - 0.09 * math.sin(t) * math.sin(lean), 0.55 + 0.09 * math.sin(t) * math.cos(lean)) for t in [2 * math.pi * k / 24 for k in range(25)]]
    parts += [tube("steering", rim, 0.012, carbon, 8), box("hub", (0.08, 0.02, 0.06), (0, 0.31, 0.55), carbon, 0.004, (lean, 0, 0))]
    return parts


def number(side):
    """The 96 on the white panel, standing just off the curved side."""
    font = bpy.data.fonts.load(str(TEX / "archivo.ttf"), check_existing=True)
    cu = bpy.data.curves.new("96", "FONT")
    cu.body, cu.font, cu.size, cu.extrude = "96", font, 0.19, 0.0015
    cu.align_x, cu.align_y, cu.resolution_u = "CENTER", "CENTER", 2 if LITE else 5
    cu.materials.append(CARBON())
    t = link(bpy.data.objects.new("96", cu))
    y, z = (NUMBER[0] + NUMBER[1]) / 2, (NUMBER[2] + NUMBER[3]) / 2
    # Flat on the side, turned to follow it as it widens toward the sidepods, and stood clear of its curve.
    y0, y1 = NUMBER[0] + 0.03, NUMBER[1] - 0.03
    front, back = surface_x(y0, z), surface_x(y1, z)
    turn = math.atan2(back - front, y1 - y0)
    clear = max(surface_x(y0 + (y1 - y0) * i / 8, z + dz) - (front + (back - front) * i / 8) for i in range(9) for dz in (-0.08, 0, 0.08))
    t.location = (side * ((front + back) / 2 + clear + 0.004), y, z)
    t.rotation_euler = (math.pi / 2, 0, side * (math.pi / 2 - turn))
    return t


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


def endplate(outline, x, livery, thick=0.006):
    """An endplate at x, with its livery on the outer face: [(outline, material, how far out)]."""
    s = 1 if x > 0 else -1
    parts = [slab("endplate", outline, x, thick, livery[0][1] if livery and livery[0][2] == 0 else CARBON())]
    for k, (shape, mat, out) in enumerate(livery):
        if out:
            parts.append(slab("paint", shape, x + s * (thick / 2 + out / 2), out, mat))
    return parts


def bolt(y, z, x):
    s = 1 if x > 0 else -1
    return cyl("bolt", 0.014, 0.006, (x + s * 0.004, y, z), CARBON(), "x", 6)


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
        # The upper flaps stand above the endplate, as in the photo.
        parts += [foil((-0.84, 0.12), (-0.62, 0.22), s * 0.26, s * 0.7, carbon, 0.1),
                  foil((-0.62, 0.24), (-0.4, 0.4), s * 0.26, s * 0.62, carbon, 0.1)]
        parts += endplate(FRONT_PLATE, s * 0.703, [(grow(SWOOSH, 0.012), WHITE(), 0.002), (SWOOSH, BLUE(), 0.0035)])
        parts.append(box("pylon", (0.012, 0.18, 0.06), (s * 0.12, -1.0, 0.13), carbon, 0.003))
    return parts


def rear_wing():
    carbon, frame = CARBON(), FRAME()
    parts = [foil((1.24, 0.72), (1.6, 0.8), -0.475, 0.475, carbon, 0.12),
             foil((1.55, 0.86), (1.76, 1.0), -0.475, 0.475, carbon, 0.1),
             foil((1.72, 1.04), (1.87, 1.19), -0.475, 0.475, carbon, 0.1)]
    for s in (-1, 1):
        parts += endplate(REAR_PLATE, s * 0.478, [(REAR_PLATE, YELLOW(), 0), (grow(WAVE, 0.011), WHITE(), 0.002), (WAVE, BLUE(), 0.0035)])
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
    parts += [box("sensor", (0.13, 0.09, 0.075), (0, HOOP, 1.125), CARBON(), 0.008),
              cyl("lens", 0.022, 0.012, (0, HOOP - 0.05, 1.13), material("glass_dark", (0.01, 0.02, 0.03), 0.05, 0.5), "y", 20),
              cyl("light", 0.014, 0.02, (0.045, HOOP, 1.17), RED(), "z", 16)]
    # Behind the hoop, up high: the radiator, its silver fins showing along the top, under a sloping dark shroud.
    rise = math.atan2(0.14, 0.58)
    parts += [box("radiator", (0.32, 0.3, 0.26), (0, 1.1, 0.79), CARBON(), 0.01),
              box("fins", (0.34, 0.32, 0.04), (0, 1.1, 0.94), SILVER(), 0.004),
              box("shroud", (0.4, 0.5, 0.012), (0, 1.16, 1.04), CARBON(), 0.004, (rise, 0, 0)),
              tube("radiator_post", [(-0.16, 1.12, 0.44), (-0.16, 1.12, 0.64)], 0.008, f, 8),
              tube("radiator_post", [(0.16, 1.12, 0.44), (0.16, 1.12, 0.64)], 0.008, f, 8)]
    # The drive: motor, differential and the shafts out to the rear wheels.
    parts += [cyl("motor", 0.1, 0.26, (0, 1.38, 0.27), CARBON(), "x", 32, 0.008),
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


def lathe(name, profile, at, mat, sides=44):
    """Spin (x, radius) pairs around the x axis."""
    sides = 24 if LITE else sides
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
    return o


def wheel(x, y):
    s, w, R = (1 if x > 0 else -1), TYRE_W, TYRE_R
    side = lambda prof: [(s * a, r) for a, r in prof]
    at = (x, y, R)
    parts = [
        lathe("tyre", side([(-w / 2, RIM_R), (-w / 2, R * 0.9), (-w * 0.45, R * 0.972), (-w * 0.36, R), (w * 0.36, R), (w * 0.45, R * 0.972), (w / 2, R * 0.9), (w / 2, RIM_R)]), at, TYRE()),
        lathe("rim", side([(w * 0.47, RIM_R + 0.006), (w * 0.44, RIM_R - 0.006), (-w * 0.4, RIM_R - 0.006), (-w * 0.46, RIM_R + 0.004)]), at, SILVER()),
        # The face sits in from the outside, as on the team's ten-inch wheels: spokes over a dark hub and brake.
        lathe("face", side([(w * 0.3, RIM_R - 0.006), (w * 0.28, RIM_R - 0.03), (w * 0.24, RIM_R - 0.034)]), at, SILVER()),
        cyl("brake", RIM_R - 0.02, 0.03, (x - s * 0.02, y, R), FRAME(), "x", 32),
        cyl("hub", 0.05, 0.05, (x + s * w * 0.18, y, R), FRAME(), "x", 24, 0.004),
        cyl("nut", 0.024, 0.03, (x + s * w * 0.27, y, R), SILVER(), "x", 6, 0.002),
    ]
    for k in range(8):
        a = 2 * math.pi * k / 8 + 0.2
        r = (0.05 + RIM_R - 0.03) / 2
        parts.append(box("spoke", (0.018, RIM_R - 0.075, 0.016), (x + s * w * 0.25, y + r * math.cos(a), R + r * math.sin(a)), SILVER(), 0.003, (a, 0, 0)))
    return parts


def build():
    """The whole car in metres, joined by material."""
    parts = [body(), *livery(), *cockpit(), number(-1), number(1), *front_wing(), *rear_wing(), *frame(), *suspension(),
             box("floor", (0.84, 1.5, 0.016), (0, 0.48, 0.085), CARBON(), 0.004)]
    for x, y in ((-TRACK_F, FRONT), (TRACK_F, FRONT), (-TRACK_R, REAR), (TRACK_R, REAR)):
        parts += wheel(x, y)
    return join(parts, "car")


def car():
    """For the alcove: scaled down, with its middle at the origin."""
    o = build()
    o.data.transform(PLACE)
    return o
