"""The six objects. Each builder returns one joined mesh standing on z = 0, facing -y."""
import json
import random

import kit
from kit import *

LITE = kit.LITE

STEEL = lambda: material("steel", (0.62, 0.63, 0.65), 0.28, 1.0)
DARK = lambda: material("dark", (0.022, 0.023, 0.026), 0.42, 0.6)
BRONZE = lambda: material("bronze", (0.42, 0.27, 0.14), 0.34, 1.0)
RED = lambda: material("red", (0.72, 0.03, 0.012), 0.36, 0.0)

TRAY = 1.06   # inner width of the scanner tray
TRAY_Z = 0.21


def scanner():
    w, t = TRAY + 0.06, 0.035
    parts = [
        box("base", (w + 0.1, w + 0.1, 0.1), (0, 0, 0.05), DARK(), 0.012, segments=3),
        box("bed", (w, w, 0.09), (0, 0, 0.145), DARK(), 0.006),
    ]
    for sx, sy, lx, ly in ((0, 1, w + 2 * t, t), (0, -1, w + 2 * t, t), (1, 0, t, w), (-1, 0, t, w)):
        parts.append(box("rail", (lx, ly, 0.13), (sx * (w + t) / 2, sy * (w + t) / 2, 0.165), BRONZE(), 0.007, segments=3))
    return join(parts, "scanner")


def tray_layout():
    """Same formula as src/worlds/scanner/layout.ts, so baked shadows match the live pins."""
    rows = json.loads((HERE.parent.parent / "src/data/trades.json").read_text())["rows"]
    out = []
    for i, r in enumerate(rows):
        gx, gy = (i * 0.754877666 + 0.5) % 1, (i * 0.569840291 + 0.5) % 1
        k = 0.8 if i < 20 else 1.0
        x, y = (gx - 0.5) * TRAY * k, (gy - 0.5) * TRAY * k
        out.append((x, y, 0.03 + max(0.0, r[1] - 1.9) * 0.085 + (0.62 if i == 0 else 0), i == 0))
    return out


def pins():
    parts, steel, red = [], STEEL(), RED()
    v, f = [], []
    for x, y, h, hot in tray_layout():
        if hot:
            parts += [cyl("stem", 0.011, h, (x, y, TRAY_Z - 0.02 + h / 2), red, sides=16)]
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.05, location=(x, y, TRAY_Z - 0.02 + h), segments=32, ring_count=16)
            b = bpy.context.object
            b.data.materials.append(red)
            bpy.ops.object.shade_smooth()
            parts.append(b)
            continue
        b, r = len(v), 0.0065
        for k in range(5):
            a = 2 * math.pi * k / 5
            v += [(x + r * math.cos(a), y + r * math.sin(a), TRAY_Z - 0.02), (x + r * 0.55 * math.cos(a), y + r * 0.55 * math.sin(a), TRAY_Z - 0.02 + h)]
        f += [(b + 2 * k, b + 2 * ((k + 1) % 5), b + 2 * ((k + 1) % 5) + 1, b + 2 * k + 1) for k in range(5)]
        f.append(tuple(b + 2 * k + 1 for k in range(5)))
    parts.append(mesh("pins", v, f, steel))
    return join(parts, "pins")


# ---------------------------------------------------------------- Haggler
def splitflap():
    """A tall split-flap board. Three rows, each a lower price than the last."""
    card = material("card", (0.03, 0.031, 0.034), 0.5)
    ivory = material("ivory", (0.82, 0.78, 0.68), 0.55)
    copper = material("copper", (0.72, 0.3, 0.14), 0.27, 1.0)
    font = bpy.data.fonts.load(str(TEX / "archivo.ttf"))
    rows, n = ("$340", "$310", "$285"), 4
    pitch, w, d, foot = 0.455, 1.22, 0.3, 0.09
    h = pitch * len(rows) + 0.07
    parts = [
        box("shell_t", (w, d, 0.035), (0, 0, foot + h - 0.0175), DARK(), 0.01, segments=3),
        box("shell_b", (w, d, 0.05), (0, 0, foot + 0.025), DARK(), 0.01, segments=3),
        box("shell_l", (0.035, d, h), (-w / 2 + 0.0175, 0, foot + h / 2), DARK(), 0.01, segments=3),
        box("shell_r", (0.035, d, h), (w / 2 - 0.0175, 0, foot + h / 2), DARK(), 0.01, segments=3),
        box("shell_back", (w - 0.02, 0.02, h - 0.02), (0, d / 2 - 0.012, foot + h / 2), DARK()),
        box("trim_t", (w + 0.016, 0.02, 0.022), (0, -d / 2, foot + h - 0.011), copper, 0.005),
        box("trim_b", (w + 0.016, 0.02, 0.022), (0, -d / 2, foot + 0.011), copper, 0.005),
        box("trim_l", (0.022, 0.02, h), (-w / 2 + 0.004, -d / 2, foot + h / 2), copper, 0.005),
        box("trim_r", (0.022, 0.02, h), (w / 2 - 0.004, -d / 2, foot + h / 2), copper, 0.005),
        box("foot_l", (0.09, d * 0.9, foot), (-w * 0.36, 0, foot / 2), copper, 0.01),
        box("foot_r", (0.09, d * 0.9, foot), (w * 0.36, 0, foot / 2), copper, 0.01),
    ]
    cw, gap, ch, front = 0.268, 0.016, 0.205, -d / 2 + 0.05
    for r, text in enumerate(rows):
        zc = foot + h - 0.055 - pitch * (r + 0.5)
        if r:
            parts.append(box("rail", (w - 0.05, 0.03, 0.012), (0, front - 0.01, zc + pitch / 2), copper, 0.003))
        for i, char in enumerate(text):
            x = (i - (n - 1) / 2) * (cw + gap)
            for s in (-1, 1):
                # A few cards stacked behind each other, the way a real flap unit looks.
                for k in range(2 if LITE else 4):
                    parts.append(box("flap", (cw - 0.004 * k, 0.006, ch), (x, front + 0.012 * k, zc + s * (ch / 2 + 0.004 + 0.003 * k)), card, 0.003))
                parts.append(cyl("hub", 0.017, 0.012, (x + s * (cw / 2 - 0.004), front - 0.006, zc), copper, "x", 20))
            cu = bpy.data.curves.new("t", "FONT")
            cu.body, cu.font, cu.size, cu.extrude = char, font, 0.4, 0.0012
            cu.align_x, cu.align_y, cu.resolution_u = "CENTER", "CENTER", 2 if LITE else 5
            cu.materials.append(ivory)
            t = link(bpy.data.objects.new("t", cu))
            t.location, t.rotation_euler = (x, front - 0.005, zc), (math.pi / 2, 0, 0)
            parts += [t, box("slit", (cw, 0.004, 0.007), (x, front - 0.0065, zc), material("slit", (0.004, 0.004, 0.005), 0.9))]
    return join(parts, "haggler")


# ---------------------------------------------------------------- VEX
HOLE = 1.0 / 18 / 1.02   # half-inch grid on an 18-inch robot


def plate(cols, rows, mat, to):
    """Perforated sheet. `to` maps (u, v) in metres to a point in space."""
    v, f = [], []
    p, a = HOLE, HOLE * 0.3
    for i in range(cols):
        for j in range(rows):
            cx, cy = (i + 0.5) * p, (j + 0.5) * p
            o = [(-p / 2, -p / 2), (p / 2, -p / 2), (p / 2, p / 2), (-p / 2, p / 2)]
            n = [(-a / 2, -a / 2), (a / 2, -a / 2), (a / 2, a / 2), (-a / 2, a / 2)]
            b = len(v)
            v += [to(cx + x, cy + y) for x, y in o + n]
            f += [(b + k, b + (k + 1) % 4, b + 4 + (k + 1) % 4, b + 4 + k) for k in range(4)]
    m = mesh("plate", v, f, mat)
    s = m.modifiers.new("t", "SOLIDIFY")
    s.thickness = 0.0045
    return m


def channel(length, width, at, axis, mat, flip=1):
    """C-channel along `axis`: a perforated web and two flanges."""
    x, y, z = at
    L, W = length * HOLE, width * HOLE
    basis = {"y": lambda u, v, w: (x + w * flip, y + u - L / 2, z + v - W / 2),
             "x": lambda u, v, w: (x + u - L / 2, y + w * flip, z + v - W / 2),
             "z": lambda u, v, w: (x + v - W / 2, y + w * flip, z + u)}[axis]
    return [plate(length, width, mat, lambda u, v: basis(u, v, 0)),
            plate(length, 1, mat, lambda u, v: basis(u, 0, v)),
            plate(length, 1, mat, lambda u, v: basis(u, W, v))]


def omni(x, y, z, rubber, hub):
    parts = [cyl("hub", 0.078, 0.05, (x, y, z), hub, "x", 40, 0.004), cyl("cap", 0.03, 0.066, (x, y, z), STEEL(), "x", 24, 0.003)]
    for row in (-1, 1):
        for k in range(10):
            a = 2 * math.pi * (k + (0.25 if row > 0 else -0.25)) / 10
            r = cyl("roller", 0.017, 0.046, (0, 0, 0), rubber, "z", 10)
            r.location = (x + row * 0.014, y + 0.082 * math.cos(a), z + 0.082 * math.sin(a))
            r.rotation_euler = (a, 0, 0)
            parts.append(r)
    return parts


def robot():
    alu = material("alu", (0.66, 0.67, 0.69), 0.36, 1.0)
    rubber = material("rubber", (0.018, 0.018, 0.02), 0.75)
    green = material("green", (0.035, 0.2, 0.085), 0.5)
    gear = material("gear", (0.05, 0.052, 0.058), 0.5)
    poly = material("poly", (0.5, 0.53, 0.55), 0.25, 0.0)
    parts, wz = [], 0.1
    for s in (-1, 1):
        parts += channel(18, 2, (s * 0.43, 0, wz), "y", alu, -s)
        parts += channel(18, 2, (s * 0.31, 0, wz), "y", alu, s)
        for y in (-0.38, 0, 0.38):
            parts += omni(s * 0.37, y, wz, rubber, green)
        parts += channel(13, 2, (s * 0.27, 0.2, wz + 0.04), "z", alu, 1)
        # lift arm with its big gear
        arm = channel(13, 1, (s * 0.21, -0.1, 0.71), "y", alu, s)
        for o in arm:
            o.matrix_world = Matrix.Translation((0, 0.2, 0.72)) @ Matrix.Rotation(math.radians(-17), 4, "X") @ Matrix.Translation((0, -0.2, -0.72)) @ o.matrix_world
        parts += arm
        parts += [cyl("gear", 0.12, 0.02, (s * 0.245, 0.2, 0.72), gear, "x", 48), cyl("boss", 0.035, 0.05, (s * 0.245, 0.2, 0.72), STEEL(), "x", 24, 0.003)]
        for k in range(60):
            a = 2 * math.pi * k / 60
            parts.append(box("tooth", (0.02, 0.0075, 0.012), (s * 0.245, 0.2 + 0.124 * math.cos(a), 0.72 + 0.124 * math.sin(a)), gear, rot=(a - math.pi / 2, 0, 0)))
        parts.append(cyl("motor", 0.034, 0.1, (s * 0.2, 0.2, 0.42), gear, "x", 6, 0.006))
        # intake side plates
        parts.append(box("side", (0.012, 0.3, 0.13), (s * 0.255, -0.42, 0.24), poly, 0.004, (math.radians(-14), 0, 0)))
    parts += channel(11, 2, (0, 0.42, wz), "x", alu, -1) + channel(11, 2, (0, -0.12, wz), "x", alu, 1)
    parts += channel(11, 2, (0, 0.2, 0.5), "x", alu, 1)
    for y, z in ((-0.53, 0.21), (-0.4, 0.27), (-0.27, 0.31)):
        parts.append(cyl("axle", 0.008, 0.54, (0, y, z), STEEL(), "x", 12))
        for k in range(5):
            parts.append(cyl("flex", 0.052, 0.05, (-0.19 + k * 0.095, y, z), green if k % 2 == 0 else rubber, "x", 28, 0.006))
    # claw at the end of the arm
    y, z = -0.47, 0.93
    parts += [box("wrist", (0.44, 0.05, 0.05), (0, y + 0.03, z - 0.02), gear, 0.006)]
    for s in (-1, 1):
        parts += [box("finger", (0.018, 0.2, 0.1), (s * 0.12, y - 0.09, z - 0.03), alu, 0.004, (0, 0, s * 0.16)),
                  box("pad", (0.012, 0.12, 0.08), (s * 0.098, y - 0.13, z - 0.03), rubber, 0.003, (0, 0, s * 0.16))]
    parts += [box("brain", (0.26, 0.05, 0.17), (0.03, 0.36, 0.3), material("brain", (0.12, 0.125, 0.135), 0.45), 0.012),
              box("screen", (0.17, 0.004, 0.1), (0.05, 0.334, 0.305), material("screen", (0.01, 0.012, 0.015), 0.12), 0.002),
              box("battery", (0.3, 0.13, 0.085), (0, 0.2, 0.17), rubber, 0.012)]
    for k, s in enumerate((-1, 1, -1, 1)):
        x0 = 0.03 + (k - 1.5) * 0.05
        parts.append(tube("wire", [(x0, 0.37, 0.22), (x0 + s * 0.05, 0.34, 0.17), (s * 0.17, 0.27, 0.2 + 0.04 * k), (s * 0.2, 0.22, 0.4)], 0.006, rubber))
    return join(parts, "robot")


# ---------------------------------------------------------------- Formula Slug
def loft(name, sections, mat, sides=20, power=2.6, level=2):
    """sections: (y, half width, z low, z high)."""
    v, f = [], []
    for y, hw, lo, hi in sections:
        for k in range(sides):
            a = 2 * math.pi * k / sides
            c, s = math.cos(a), math.sin(a)
            v.append((math.copysign(abs(c) ** (2 / power), c) * hw, y, (lo + hi) / 2 + math.copysign(abs(s) ** (2 / power), s) * (hi - lo) / 2))
    n = len(sections)
    for i in range(n - 1):
        f += [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for k in range(sides)]
    f += [tuple(reversed(range(sides))), tuple(range((n - 1) * sides, n * sides))]
    o = mesh(name, v, f, mat)
    m = o.modifiers.new("s", "SUBSURF")
    m.levels = m.render_levels = max(1, level - LITE)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def lathe(name, profile, at, mat, sides=56):
    """Spin (x, radius) pairs around the x axis."""
    sides = 28 if LITE else sides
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


def car():
    blue = material("paint", (0.008, 0.035, 0.13), 0.24, 0.0, Coat_Weight=1.0, Coat_Roughness=0.05)
    gold = material("gold_paint", (0.62, 0.36, 0.03), 0.32)
    carbon = material("carbon", (0.016, 0.017, 0.019), 0.35, 0.1)
    tyre = material("tyre", (0.017, 0.017, 0.018), 0.82)
    rim = material("rim", (0.3, 0.31, 0.33), 0.3, 1.0)
    parts = [
        loft("body", [(-0.7, 0.03, 0.12, 0.16), (-0.66, 0.055, 0.1, 0.18), (-0.45, 0.085, 0.085, 0.23), (-0.2, 0.115, 0.07, 0.285), (0.0, 0.135, 0.065, 0.285), (0.2, 0.135, 0.065, 0.27), (0.36, 0.12, 0.075, 0.31), (0.52, 0.075, 0.09, 0.25), (0.62, 0.05, 0.11, 0.19)], blue),
        loft("cockpit", [(-0.14, 0.03, 0.26, 0.286), (-0.08, 0.075, 0.2, 0.296), (0.08, 0.092, 0.18, 0.292), (0.2, 0.08, 0.18, 0.285), (0.25, 0.05, 0.2, 0.28)], carbon),
        loft("head", [(0.2, 0.035, 0.24, 0.33), (0.25, 0.055, 0.23, 0.375), (0.32, 0.05, 0.22, 0.37), (0.4, 0.02, 0.24, 0.31)], blue),
        box("floor", (0.42, 0.72, 0.012), (0, 0.1, 0.055), carbon, 0.004),
        box("stripe", (0.028, 0.2, 0.003), (0, -0.42, 0.234), gold, rot=(math.radians(13), 0, 0)),
    ]
    for s in (-1, 1):
        parts.append(loft("pod", [(0.02, 0.03, 0.08, 0.17), (0.06, 0.06, 0.068, 0.2), (0.25, 0.066, 0.066, 0.195), (0.42, 0.045, 0.07, 0.15), (0.48, 0.02, 0.08, 0.11)], blue))
        parts[-1].location.x = s * 0.185
        parts.append(box("inlet", (0.085, 0.006, 0.09), (s * 0.185, 0.022, 0.128), carbon, 0.002))
        for y, r in ((-0.44, 0.118), (0.44, 0.122)):
            x, w = s * 0.335, 0.095
            parts.append(lathe("tyre", [(-w / 2, r * 0.62), (-w / 2, r * 0.9), (-w * 0.42, r * 0.975), (-w * 0.3, r), (w * 0.3, r), (w * 0.42, r * 0.975), (w / 2, r * 0.9), (w / 2, r * 0.62)], (x, y, r), tyre))
            parts.append(lathe("rim", [(-w * 0.46, r * 0.64), (-w * 0.4, r * 0.58), (w * 0.4, r * 0.58), (w * 0.46, r * 0.64)], (x, y, r), rim))
            parts.append(cyl("hub", r * 0.17, w * 0.9, (x, y, r), gold, "x", 24, 0.003))
            for k in range(5):
                a = 2 * math.pi * k / 5 + 0.3
                parts.append(box("spoke", (0.014, r * 0.5, 0.016), (x + s * w * 0.34, y + r * 0.36 * math.cos(a), r + r * 0.36 * math.sin(a)), rim, 0.003, (a, 0, 0)))
            inner = 0.075 if y < 0 else 0.07
            for dy in (-0.09, 0.09):
                for z0, z1 in ((0.115, 0.085), (0.19, 0.165)):
                    parts.append(tube("arm", [(s * inner, y + dy, z0), (s * 0.3, y + dy * 0.12, z1)], 0.0055, carbon))
            parts.append(tube("rod", [(s * inner, y + 0.02, 0.21), (s * 0.29, y, 0.09)], 0.005, STEEL()))
        parts += [box("endplate_f", (0.008, 0.2, 0.09), (s * 0.375, -0.655, 0.075), blue, 0.003), box("endplate_r", (0.008, 0.25, 0.23), (s * 0.255, 0.6, 0.33), blue, 0.003),
                  box("strut", (0.01, 0.07, 0.16), (s * 0.06, 0.585, 0.25), carbon, 0.002)]
    for dy, dz, tilt, c in ((-0.05, 0.045, -4, 0.13), (0.045, 0.075, -20, 0.075)):
        parts.append(box("wing_f", (0.75, c, 0.009), (0, -0.66 + dy, dz), carbon if dy < 0 else gold, 0.003, (math.radians(tilt) * -1, 0, 0)))
    for dy, dz, tilt, c in ((-0.04, 0.345, 8, 0.15), (0.075, 0.4, 32, 0.08)):
        parts.append(box("wing_r", (0.51, c, 0.01), (0, 0.6 + dy, dz), carbon if dy < 0 else gold, 0.003, (math.radians(tilt), 0, 0)))
    hoop = [(0.115 * math.cos(a), 0.215, 0.2 + 0.235 * math.sin(a) ** 0.8) for a in [math.pi * k / 20 for k in range(21)]]
    parts.append(tube("hoop", hoop, 0.009, STEEL()))
    parts.append(tube("hoop2", [(0.09 * math.cos(a), -0.1, 0.24 + 0.09 * math.sin(a)) for a in [math.pi * k / 16 for k in range(17)]], 0.007, STEEL()))
    parts += [cyl("sensor", 0.03, 0.045, (0, 0.215, 0.462), carbon, "z", 32, 0.004), cyl("sensor_band", 0.0305, 0.016, (0, 0.215, 0.462), STEEL(), "z", 32)]
    return join(parts, "car")


# ---------------------------------------------------------------- AI research
SHIP = ["ssssssssssssssss", "sssssssssccsssss", "ssccssssccccssss", "sccccsssssssssss", "ssssssssmsssssss", "sssssssammssssss", "ssssssaammassess", "sssssaaammaassss",
        "ssssaaaammaaasss", "sssaaaaammaaaass", "ssssssssmsssssss", "sshhhhhhhhhhhhss", "ssshhhhhhhhhhsss", "wwwwhhhhhhhhwwww", "wdwwwwdwwwwwdwww", "wwwdwwwwwdwwwwdw"]


def cast_glass():
    """A thick block of cast glass with the picture set inside it, and the small changes that fool the model floating in front."""
    rnd = random.Random(3)
    w, h, d, z0 = 1.08, 1.34, 0.3, 0.075
    body = material("cast", (0.62, 0.9, 0.92), 0.02, 0.0, Transmission_Weight=1.0, IOR=1.46)
    brass = material("brass", (0.55, 0.36, 0.17), 0.24, 1.0)
    colours = {"s": (0.02, 0.24, 0.33), "c": (0.42, 0.58, 0.62), "m": (0.22, 0.12, 0.05), "a": (0.93, 0.87, 0.74), "h": (0.02, 0.05, 0.075), "w": (0.005, 0.085, 0.15), "d": (0.012, 0.18, 0.25)}
    n = 16
    c = 0.92 / n
    parts = [box("base", (w + 0.06, d + 0.1, 0.06), (0, 0, 0.03), brass, 0.012, segments=4),
             box("bed", (w + 0.01, d + 0.02, 0.02), (0, 0, 0.07), DARK(), 0.004)]
    zc = z0 + h / 2 + 0.01
    for j in range(n):
        for i in range(n):
            x, z = (i - n / 2 + 0.5) * c, zc + (n / 2 - j - 0.5) * c
            key = SHIP[j][i] if SHIP[j][i] in colours else "s"
            k = 0.82 + 0.36 * rnd.random()
            m = material(f"px_{key}{round(k * 5)}", tuple(v * round(k * 5) / 5 for v in colours[key]), 0.34, Coat_Weight=0.25, Coat_Roughness=0.12)
            t = {"a": 0.075, "m": 0.085, "h": 0.07, "c": 0.05}.get(key, 0.026) + 0.02 * rnd.random()
            parts.append(box("px", (c * 0.93, t, c * 0.93), (x, 0.06 - t / 2, z), m, 0.004, segments=2))
            if rnd.random() < 0.11:
                parts.append(box("noise", (c * 0.34,) * 3, (x, -0.085 - 0.03 * rnd.random(), z), material("noise_a", (0.95, 0.93, 0.86), 0.25), 0.003, segments=2))
    glass = box("block", (w, d, h), (0, 0, z0 + h / 2), body, 0.035, segments=6)
    for p in glass.data.polygons:
        p.use_smooth = True
    return join(parts, "picture"), join([glass], "block")


# ---------------------------------------------------------------- USACO
def maze():
    gold = material("gold", (0.72, 0.33, 0.045), 0.3, 1.0)
    core = material("core", (0.05, 0.04, 0.028), 0.5, 0.7)
    n, size, t, rise = 9, 0.84, 0.02, 0.035
    c = size / n
    parts = [box("core", (size, size, size), (0, 0, size / 2), core, 0.006)]
    faces = [Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X") for a in (0, math.pi / 2, math.pi, -math.pi / 2)] + [Matrix.Identity(4)]
    for k, turn in enumerate(faces):
        rnd = random.Random(20 + k)
        seen, stack, open_ = {(0, 0)}, [(0, 0)], set()
        while stack:
            x, y = stack[-1]
            near = [(x + a, y + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= x + a < n and 0 <= y + b < n and (x + a, y + b) not in seen]
            if not near:
                stack.pop()
                continue
            nxt = rnd.choice(near)
            open_.add(frozenset(((x, y), nxt)))
            seen.add(nxt)
            stack.append(nxt)
        put = Matrix.Translation((0, 0, size / 2)) @ turn
        walls = []
        for x in range(n + 1):
            for y in range(n):
                if x in (0, n) or frozenset(((x - 1, y), (x, y))) not in open_:
                    walls.append(((x * c - size / 2, (y + 0.5) * c - size / 2), (t, c + t)))
        for y in range(n + 1):
            for x in range(n):
                if y in (0, n) or frozenset(((x, y - 1), (x, y))) not in open_:
                    walls.append((((x + 0.5) * c - size / 2, y * c - size / 2), (c + t, t)))
        for (px, py), (sx, sy) in walls:
            b = box("wall", (sx, sy, rise), (px, py, size / 2 + rise / 2), gold)
            b.matrix_world = put @ Matrix.Translation(b.location)
            parts.append(b)
    return join(parts, "maze")


# ---------------------------------------------------------------- where each one stands
def stand(at, size):
    """Holds a tilted object up: a plate behind it, two struts and a foot on the shelf."""
    m = material("stand", (0.3, 0.31, 0.33), 0.3, 1.0)
    plate = box("plate", (*size, 0.014), (0, 0, -0.012), m, 0.004)
    plate.matrix_world = at @ plate.matrix_basis
    parts = [plate, box("foot", (0.56, 0.34, 0.022), (at.translation.x, at.translation.y + 0.06, 0.011), DARK(), 0.006)]
    for s in (-1, 1):
        top = at @ Vector((s * size[0] * 0.3, size[1] * 0.2, -0.018))
        parts.append(tube("strut", [tuple(top), (at.translation.x + s * 0.17, at.translation.y + 0.1, 0.02)], 0.014, m, 12))
    return join(parts, "stand")


# slug: builder, height off the shelf, yaw, tilt toward the viewer, turn, scale, colour thrown on the walls, its strength, stand
SHOW = {
    "scanner": (scanner, 0.62, -22, 52, 0, 0.88, (0.7, 0.8, 1.0), 0.8, (0.9, 0.9)),
    "haggler": (splitflap, 0, 0, 0, -13, 0.95, (1.0, 0.36, 0.12), 1.0, None),
    "vex": (robot, 0, 0, 0, -36, 1.1, (0.14, 0.8, 0.26), 0.9, None),
    "formula-slug": (car, 0.56, -34, 33, 0, 1.12, (0.05, 0.2, 1.0), 1.7, (0.2, 0.8)),
    "ai-research": (cast_glass, 0, 0, 0, 20, 1, (0.12, 0.72, 0.85), 1.0, None),
    "usaco": (maze, 0, 0, 0, -34, 1.02, (1.0, 0.6, 0.14), 1.0, None),
}
DEPTH = 0.62        # how far into the niche an object stands


def pose(slug, cx=0.0):
    _, lift, yaw, tilt, turn, scale, *_ = SHOW[slug]
    z = lambda a: Matrix.Rotation(math.radians(a), 4, "Z")
    return Matrix.Translation((cx, DEPTH, lift)) @ z(yaw) @ Matrix.Rotation(math.radians(tilt), 4, "X") @ z(turn) @ Matrix.Scale(scale, 4)


def exhibit(slug, cx=0.0):
    """Builds one, in place. Returns {name: object}; `glass` is the part that needs real refraction."""
    made = SHOW[slug][0]()
    made = {slug: made[0], f"{slug}-glass": made[1]} if isinstance(made, tuple) else {slug: made}
    for o in made.values():
        o.matrix_world = pose(slug, cx)
    if SHOW[slug][-1]:
        made[f"{slug}-stand"] = stand(pose(slug, cx), SHOW[slug][-1])
    for k, o in made.items():
        o.name = o.data.name = k
    return made
