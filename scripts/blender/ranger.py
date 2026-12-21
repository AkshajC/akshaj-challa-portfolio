"""Ranger 2.0, Team 3134R's VEX High Stakes robot (Nov 4, 2024 CAD), placed part by part in inches.

Measured from the team's Fusion 360 screenshots. Positions use the robot's own axes:
  a  along: forward (+) or back (-) from the front wheel axle
  s  across: + is the side with the brain, intake motor and arm motor
  z  height above the floor
In Blender the robot faces -y, so (a, s, z) becomes (s, -a, z)."""
from vex_parts import *

def A(a, s, z):
    return Vector((s, -a, z))


def orient(at, x, y):
    """A placement at `at` whose local x and y point along `x` and `y` (robot axes; y is squared up to x)."""
    X = A(*x).normalized()
    Y = A(*y)
    Y = (Y - X * Y.dot(X)).normalized()
    Z = X.cross(Y)
    m = Matrix((X, Y, Z)).transposed().to_4x4()
    m.translation = A(*at)
    return m


def across(at, spin=0.0, flip=False):
    """For parts that turn about their local x: put the axle across the robot, through `at`."""
    s = -1 if flip else 1
    c, n = math.cos(math.radians(spin)), math.sin(math.radians(spin))
    return orient(at, (0, s, 0), (c, 0, n))


def cross(u, v):
    return tuple(Vector(u).cross(Vector(v)))


def sub(p, q):
    return tuple(a - b for a, b in zip(p, q))


def unit(v):
    return tuple(Vector(v).normalized())


def lerp(p, q, t):
    return tuple(a + (b - a) * t for a, b in zip(p, q))


def holes(n):
    return max(2, round(n / PITCH))


# ---------------------------------------------------------------- placing structure
def chan(n, start, u, w, name="channel"):
    """C-channel `n` holes long. `start` is the middle of the web's outer face at one end; it runs along `u`, flanges toward `w`."""
    return put(channel(n), orient(start, u, cross(w, u)), name)


def chan_line(p, q, w, before=0.0, after=0.0, name="channel"):
    """C-channel whose web centreline passes through p and q, padded at both ends."""
    u = unit(sub(q, p))
    n = holes(Vector(sub(q, p)).length + before + after)
    return chan(n, tuple(Vector(p) - Vector(u) * before), u, w, name)


def angle_at(n, start, u, leg, up, name="angle"):
    """Angle `n` holes long from `start` along `u`, its flat leg reaching along `leg` and its other leg standing along `up`.
    If that would stand the leg the wrong way, it is laid from the other end instead."""
    if Vector(cross(u, leg)).dot(Vector(up)) < 0:
        start, u = tuple(Vector(start) + Vector(u) * n * PITCH), tuple(-Vector(u))
    return put(angle(n), orient(start, u, leg), name)


def screw_at(at, facing, name="screw"):
    return put(screw(), orient(at, facing, (0, 0, 1) if abs(facing[2]) < 0.9 else (1, 0, 0)), name)


def shaft_across(a, z, s0, s1, size=0.125, name="shaft"):
    return put(shaft(round(s1 - s0, 3), size), orient((a, s0, z), (0, 1, 0), (1, 0, 0)), name)


def standoff_between(p, q, name="standoff", screws=True):
    """A standoff from p to q, screwed on at both ends."""
    d = sub(q, p)
    up = (0, 0, 1) if abs(unit(d)[2]) < 0.9 else (1, 0, 0)
    o = put(standoff(round(Vector(d).length, 3)), orient(p, d, up), name)
    if screws:
        u = Vector(unit(d))
        screw_at(tuple(Vector(p) - u * 0.06), tuple(-u))
        screw_at(tuple(Vector(q) + u * 0.06), tuple(u))
    return o


# ---------------------------------------------------------------- polycarbonate
def plate(name, outline, thick, at, holes_=()):
    """Clear red polycarbonate cut from an outline in its own plane (x, y), lying at `at`."""
    o = cut(name, [outline] + [circle(0.1, 16, h) for h in holes_], thick, POLY(), 0.012 if not LITE else 0.0)
    o = weld(join([o], name))
    o.matrix_world = at
    return o


def side_plate(a0, a1, top, bottom, s, name):
    """A plate standing upright along the robot's side: outline given as functions of `a`."""
    n = 60 if not LITE else 24
    xs = [a0 + (a1 - a0) * k / n for k in range(n + 1)]
    pts = [(a, top(a)) for a in xs] + [(a, bottom(a)) for a in reversed(xs)]
    return plate(name, pts, 0.07, orient((0, s, 0), (1, 0, 0), (0, 0, 1)))


# ---------------------------------------------------------------- the robot
J = (-7.72, 7.76)          # where the diagonals meet the towers (a, z)
PIVOT = (3.28, 14.63)      # arm pivot
ARM_DRIVE = (1.72, 13.57)  # arm motor shaft
LOW = (-3.43, 6.54)        # lower conveyor shaft
INTAKE = (-2.48, 4.77)     # intake arm pivot
UPPER = (-7.0, 14.5)       # upper conveyor shaft
ROLLER = (3.22, 3.26)      # front roller
WHEELS = (0.0, -3.5, -7.0, -10.5)
AXLE = 1.625


def drive(side):
    """Rails, wheels, gears and motors on one side. side = +1 for the brain side."""
    w = (0, -side, 0)
    for s in (6.77, 4.77):
        chan(28, (1.7, side * s, AXLE + 0.25), (-1, 0, 0), w, "rail")
    for i, a in enumerate(WHEELS):
        put(omni(1.625, 2, 10), across((a, side * 5.71, AXLE), spin=7 * i + (side > 0) * 13, flip=side < 0), "wheel")
        put(gear(48, 0.38, red=(side > 0 and i == 3)), across((a, side * 5.0, AXLE), spin=3.75 * i), "gear48")
        put(shaft(2.85), orient((a, side * 4.05, AXLE), (0, side, 0), (1, 0, 0)), "axle")
        put(collar(), across((a, side * 4.0, AXLE), flip=side < 0), "collar")
    for i, a in enumerate(WHEELS[:-1]):
        m = a - 1.75
        put(gear(36, 0.38), across((m, side * 5.0, AXLE), spin=5 * i + 5), "gear36")
        # Shaft from the motor through both rails; the motor's body sits inboard, offset half an inch along the robot.
        off = -1 if i == 0 else 1
        put(motor(), orient((m, side * 4.41, AXLE), (0, -side, 0), (off, 0, 0)), "motor")
        put(shaft(2.6), orient((m, side * 4.41, AXLE), (0, side, 0), (1, 0, 0)), "axle")
    # Side skirt: clear red, its bottom edge scalloped between the wheels.
    top = lambda a: 2.95 - 0.55 * max(0.0, (a - 1.2) / 1.0) ** 2 - 0.4 * max(0.0, (-11.6 - a) / 1.1) ** 2
    bottom = lambda a: 0.78 + 0.32 * (0.5 + 0.5 * math.cos(2 * math.pi * a / 3.5)) + 0.6 * max(0.0, (a - 1.4) / 0.8) ** 2 + 0.5 * max(0.0, (-11.9 - a) / 0.8) ** 2
    side_plate(2.2, -12.7, top, bottom, side * 6.86, "skirt")
    # Front corner plates, top and bottom, with a cut-out curving round the front wheel.
    arc = [(0.6 + 1.1 * math.cos(t), 5.7 + 1.1 * math.sin(t)) for t in (math.radians(d) for d in range(-70, 71, 10))]
    outline = [(2.72, 6.77), (1.79, 4.85), (0.95, 4.85)] + [p for p in arc if p[0] > 0.9] + [(0.95, 6.77)]
    for z in (AXLE + 0.82, AXLE - 0.45):
        pts = [(a, side * s) for a, s in outline]
        if side < 0:
            pts.reverse()
        plate("corner", [(s, -a) for a, s in pts], 0.07,
              Matrix.Translation((0, 0, z)), [(side * 6.25, -2.2), (side * 6.25, -1.4), (side * 5.35, -1.7)])
    # Rear corner angles
    angle_at(3, (-12.3 + 1.5, side * 6.72, AXLE + 0.78), (-1, 0, 0), (0, -side, 0), (0, 0, 1))


def chassis():
    # Crossmember, open upward, on short standoffs above the rails.
    chan(27, (-8.72, -6.75, 2.875), (0, 1, 0), (0, 0, 1), "crossmember")
    for s in (6.52, 4.52, -4.52, -6.52):
        for a in (-8.47, -8.97):
            standoff_between((a, s, 2.4), (a, s, 2.875))
    # Front cross brace and its two diagonals.
    angle_at(17, (0.55, -4.25, 2.43), (0, 1, 0), (-1, 0, 0), (0, 0, 1), "brace")
    for side in (1, -1):
        p, q = (0.5, side * 1.76, 2.43), (-0.98, side * 3.55, 2.43)
        u = unit(sub(q, p))
        put(bar(holes(Vector(sub(q, p)).length + 0.5)), orient(tuple(Vector(p) - Vector(u) * 0.25), u, cross((0, 0, 1), u)), "brace")


def frame_():
    for side in (1, -1):
        w = (0, -side, 0)
        # Towers
        chan(25, (-7.72, side * 2.76, 2.75), (0, 0, 1), w, "tower")
        # Upper diagonal: tower joint up to the arm pivot. Lower diagonal: tower joint down to the chassis.
        chan_line((J[0], side * 4.87, J[1]), (PIVOT[0], side * 4.87, PIVOT[1]), w, before=1.0, after=0.0, name="diagonal")
        chan_line((J[0], side * 4.2, J[1]), (0.3, side * 4.2, 3.0), w, before=0.6, after=0.5, name="diagonal")
        for s0, s1 in ((2.76, 3.7), (4.2, 4.37)):
            standoff_between((J[0], side * s0, J[1]), (J[0], side * s1, J[1]))
        standoff_between((0.55, side * 4.2, 2.9), (0.55, side * 4.25, 2.43))
        # Tall posts with a forward bar and a pulley.
        chan(11, (-6.3, side * 2.1, 13.25), (0, 0, 1), w, "post")
        chan(6, (-6.8, side * 2.1, 18.25), (1, 0, 0), w, "post-bar")
        put(pulley(), across((-3.9, side * 1.85, 17.85)), "pulley")
        put(shaft(0.9), orient((-3.9, side * 1.4, 17.85), (0, side, 0), (1, 0, 0)), "shaft")
        # Leaf plates: three per side, behind the towers.
        leaf = smooth([(0, 0.75), (-2.0, 0.62), (-4.4, 0.24), (-5.8, 0.0), (-4.4, -0.24), (-2.0, -0.62), (0, -0.75), (0.25, 0.0)], 6)
        for z in (15.66, 14.1, 12.67):
            plate("leaf", [(side * (3.3 + y), -(-5.4 + x)) for x, y in leaf][::side], 0.06, Matrix.Translation((0, 0, z)))
            standoff_between((-6.4, side * 2.76, z - 0.04), (-6.4, side * 3.3, z - 0.04))


def arm():
    for side in (1, -1):
        w = (0, -side, 0)
        chan_line((-6.9, side * 4.0, 15.1), (4.5, side * 4.0, 15.36), w, name="arm")
        put(gear(60), across((PIVOT[0], side * 3.25, PIVOT[1]), spin=4), "gear60")
        put(gear(36), across((ARM_DRIVE[0], side * 2.8, ARM_DRIVE[1]), spin=6), "gear36")
        # A strip bolted across the inner face of the 60T, tying it to the arm.
        put(bar(6), orient((PIVOT[0] + 1.5, side * 2.95, PIVOT[1] + 0.12), (-1, 0, 0.08), (0, 0, 1)), "strip")
        for e in (-1.0, 1.0):
            screw_at((PIVOT[0] + e, side * 2.9, PIVOT[1] + 0.12), (0, side * -1, 0))
        put(pillow(), orient((PIVOT[0], side * 4.9, PIVOT[1]), (0, side, 0), (1, 0, 0)), "bearing")
    shaft_across(PIVOT[0], PIVOT[1], -5.3, 5.3)
    # Round pivot tube between the gears, over the shaft.
    put(spacer(5.9), orient((PIVOT[0], -2.95, PIVOT[1]), (0, 1, 0), (1, 0, 0)), "pivot-tube")
    shaft_across(ARM_DRIVE[0], ARM_DRIVE[1], -2.7, 5.1)
    up = unit((J[0] - PIVOT[0], 0, J[1] - PIVOT[1]))
    put(motor(), orient((ARM_DRIVE[0], 4.84, ARM_DRIVE[1]), (0, 1, 0), up), "motor")
    put(rotation(), orient((ARM_DRIVE[0], -2.2, ARM_DRIVE[1]), (0, -1, 0), (-1, 0, 0.2)), "rotation")
    # A cross channel a third of the way back from the pivot, with curved gusset plates sweeping into the rails.
    zc = 15.1 + (0.3 + 6.9) / 11.4 * 0.26
    chan(14, (0.55, -3.5, zc), (0, 1, 0), (-1, 0, 0), "arm-cross")
    for side in (1, -1):
        arc = [(0.05 - 2.25 * (1 - math.cos(t)), side * (3.5 - 1.7 * (1 - math.sin(t)))) for t in (math.pi / 2 * k / 12 for k in range(13))]
        outline = [(0.55, side * 3.5), (0.55, side * 1.8)] + arc[::-1][:-1] + [(-2.2, side * 3.5)]
        pts = [(s_, -a_) for a_, s_ in outline]
        if side < 0:
            pts.reverse()
        o = cut("gusset", [pts, circle(0.09, 12, (side * 3.25, -0.3)), circle(0.09, 12, (side * 3.25, 1.7)), circle(0.09, 12, (side * 2.25, -0.3))], 0.06, ALU(), 0.0)
        o = weld(join([o], "gusset"))
        o.location.z = zc + 0.53
        for a_, s_ in ((0.3, 3.25), (-1.7, 3.25), (0.3, 2.25)):
            screw_at((a_, side * s_, zc + 0.56), (0, 0, 1))


def intake():
    d_low = unit((0.3 - J[0], 0, 3.0 - J[1]))
    for side in (1, -1):
        w = (0, -side, 0)
        # Intake arms: from the lower 48T shaft, past the roller.
        chan_line((INTAKE[0], side * 4.8, INTAKE[1]), (ROLLER[0], side * 4.8, ROLLER[1]), w, before=0.4, after=0.6, name="intake-arm")
        put(pillow(), orient((LOW[0], side * 3.6, LOW[1]), (0, -side, 0), (1, 0, 0)), "bearing")
    # Front roller: six flex wheels in three pairs, and the free shaft in front of it.
    shaft_across(ROLLER[0], ROLLER[1], -5.95, 5.95)
    for c in (-2.9, 0.0, 2.9):
        for o in (-0.26, 0.26):
            put(flex(), across((ROLLER[0], c + o, ROLLER[1]), spin=17 * c + 40 * o), "flex")
    shaft_across(3.77, 4.39, -5.6, 5.6)
    # Conveyor: lower and upper shafts, each with two flex wheels and a sprocket.
    for (a, z), half in ((LOW, 5.9), (INTAKE, 5.0), (UPPER, 2.7)):
        shaft_across(a, z, -half, half)
    for a, z in (LOW, UPPER):
        for s in (-1.25, 1.25):
            put(flex(), across((a, s, z), spin=11 * s), "flex")
        put(sprocket(), across((a, 0, z)), "sprocket")
    # 48T pair on the -x side, outside the lower diagonal.
    put(gear(48, 0.38), across((LOW[0], -4.65, LOW[1]), spin=2), "gear48")
    put(gear(48, 0.38), across((INTAKE[0], -4.65, INTAKE[1]), spin=5.75), "gear48")
    # Intake motor on the +x side, lying along the lower diagonal.
    put(motor(), orient((LOW[0], 4.42, LOW[1]), (0, 1, 0), d_low), "motor")
    # Two red ramps from the floor up toward the conveyor.
    path = [(2.5, 0.42), (1.1, 0.75), (-0.4, 2.6), (-2.0, 4.65)]
    for side in (1, -1):
        c = side * 2.77
        ramp(path, c, 1.65)


def ramp(path, s, width):
    """A bent strip of polycarbonate, following `path` (a, z) at the centre `s`."""
    pts = smooth(path, 10, closed=False) + [path[-1]]
    v, f = [], []
    for a, z in pts:
        for e in (-1, 1):
            v.append(tuple(A(a, s + e * width / 2, z)))
    for k in range(len(pts) - 1):
        f.append((2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2))
    o = mesh("ramp", v, f, POLY())
    sol = o.modifiers.new("t", "SOLIDIFY")
    sol.thickness, sol.offset = 0.07, 1
    return o


def odometry():
    """Two tracking wheels underneath, each between red plates, with a rotation sensor."""
    # Forward-rolling wheel: axle across the robot.
    a, s = -3.62, -1.23
    put(omni(1.375, 1, 8, True), across((a, s, 1.375), spin=9), "tracking")
    shaft_across(a, 1.375, s - 0.55, s + 0.75)
    for e in (-0.42, 0.44):
        plate("pod", rounded([(-1.9, -0.75), (1.9, -0.75), (1.9, 0.75), (-1.9, 0.75)], 0.3), 0.07,
              orient((a, s + e, 1.7), (1, 0, 0), (0, 0, 1)), [(-1.5, 0.1), (1.5, 0.1)])
        for x in (-1.5, 1.5):
            standoff_between((a + x, s + e, 2.45), (a + x, s + e, 2.9))
    put(rotation(), orient((a, s + 0.55, 1.375), (0, 1, 0), (-1, 0, 0)), "rotation")
    # Sideways wheel: axle along the robot.
    a, s = -7.59, -0.13
    put(omni(1.375, 1, 8, True), orient((a, s, 1.375), (1, 0, 0), (0, 0, 1)), "tracking")
    put(shaft(1.3), orient((a - 0.6, s, 1.375), (1, 0, 0), (0, 0, 1)), "shaft")
    for e in (0.4, -0.41):
        plate("pod", rounded([(-1.9, -0.75), (1.9, -0.75), (1.9, 0.75), (-1.9, 0.75)], 0.3), 0.07,
              orient((a + e, s, 1.7), (0, -1, 0), (0, 0, 1)), [(-1.5, 0.1), (1.5, 0.1)])
    put(rotation(), orient((a + 0.85, s, 1.375), (1, 0, 0), (0, -1, 0)), "rotation")


def electronics():
    put(brain(), Matrix.Translation(A(-6.85, 5.85, 6.48)), "brain")
    for a in (-8.2, -5.5):
        standoff_between((a, 5.6, 2.4), (a, 5.6, 3.73))
    put(battery(), Matrix.Translation(A(-8.8, 0, 3.86)), "battery")
    put(tank(), Matrix.Translation(A(-7.75, -5.5, 4.175)), "tank")
    # A steel shaft across the whole robot, through the back ends of the rails.
    shaft_across(-11.92, AXLE + 0.5, -6.9, 6.9)
    for a in (-10.4, -5.0):
        standoff_between((a, -5.5, 2.4), (a, -5.5, 3.36))


def pneumatics():
    def hang(top, bottom, s, body):
        d = Vector(sub((bottom[0], s, bottom[1]), (top[0], s, top[1])))
        rod = d.length - 1.36 - body
        put(cylinder(body, round(max(0.3, rod), 2)), orient((top[0], s, top[1]), (0, 1, 0), cross(tuple(-d), (0, 1, 0))), "cylinder")
    # Two cylinders on the -x side.
    hang((-2.3, 10.9), (-1.1, 6.79), -5.3, 1.9)
    hang((-4.73, 5.87), (0.0, 3.64), -4.6, 2.9)
    # Goal clamp: two jaws on steel hinges at the back, each pushed by a cylinder hanging from a standoff off the towers.
    for side in (1, -1):
        s = side * 3.7
        standoff_between((-8.22, s, 6.6), (-10.1, s, 6.6))
        hang((-10.1, 6.6), (-10.6, 2.75), s, 2.0)
        put(hinge(), orient((-9.6, s, 2.55), (-1, 0, 0), (0, 1, 0)), "hinge")
        chan_line((-9.65, s, 2.3), (-11.9, s, 1.35), (0, -side, 0), name="jaw")


def robot():
    """Every part of the robot, as separate objects named by kind."""
    for side in (1, -1):
        drive(side)
    chassis()
    frame_()
    arm()
    intake()
    odometry()
    electronics()
    pneumatics()


INCH = 1 / 18       # metres per inch before the alcove's own scale: 18 in comes out as 1 m
CENTRE = -5.25      # the robot's middle, along its length
PLACE = Matrix.Scale(INCH, 4) @ Matrix.Translation(-A(CENTRE, 0, 0))


def site():
    """For the alcove: the robot, every part parented to one empty in metres with its middle at the origin,
    and apart from it the goal and a ring, which stay in the alcove when the robot drives out."""
    before = set(bpy.data.objects)
    robot()
    parts = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    root = link(bpy.data.objects.new("vex", None))
    for o in parts:
        o.matrix_world = PLACE @ o.matrix_world
        o.parent = root
    # Goal behind and to the left as you face the alcove, ring just in front of the intake. Inches, from the alcove's centre line.
    goal_ = put(goal(), Matrix.Scale(INCH, 4) @ Matrix.Translation((-11.5, 2.5, 0)) @ R(8, "Z"), "goal")
    ring_ = put(ring(), Matrix.Scale(INCH, 4) @ Matrix.Translation((-3.0, -11.5, 0)), "ring")
    return {"": root, "stand": join([goal_, ring_], "stand")}


def staging(goal_at=(-15.3, -0.3), tilt=11.0, ring_at=(5.4, 0.2)):
    """The mobile goal behind the robot, leaning toward it as in the CAD, and a ring in front of the intake."""
    a, s = goal_at
    # The goal rests on its near rim and leans its post toward the robot.
    near = 5.0
    m = Matrix.Translation(A(a + near, s, 0)) @ Matrix.Rotation(math.radians(tilt), 4, "X") @ Matrix.Translation((0, near, 0)) @ R(90, "Z")
    put(goal(), m, "goal")
    put(ring(), Matrix.Translation(A(ring_at[0], ring_at[1], 0)), "ring")
