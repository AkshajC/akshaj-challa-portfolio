"""Photograph the six finished niches straight on, surface by surface, and export the shapes those pictures wrap onto.

uv run --no-project --python 3.13 --with bpy==5.3.1 capture.py [samples] [niches=0,4] [redo=glass,around]   pictures
uv run --no-project --python 3.13 --with bpy==5.3.1 capture.py shapes [lite]                                models

Each surface is shot twice: by the room's light alone, then by the niche's own lamp in colour. The object is
hidden from the camera but still casts its shadow, blocks light and throws its colour on the stone.
Writes linear EXRs to .out/hd/, plus a small 360 degree picture for each object's reflections.
Pictures that exist are kept, so an interrupted run carries on. Delete them, or name them in `redo`, to shoot them again.
"""
import subprocess
import sys
import time

HERE_ARGS = dict(a.split("=", 1) for a in sys.argv[1:] if "=" in a)
SAMPLES = next((int(a) for a in sys.argv[1:] if a.isdigit()), 512)
SHAPES = "shapes" in sys.argv
SURFACES = ("front", "back", "left", "right", "ceiling", "shelf")

from niche import *
from objects import *

HD = OUT / "hd"
HD.mkdir(exist_ok=True)


def wanted(i):
    return [f"{i}-{n}-{l}" for n in SURFACES for l in ("lamp", "room")] + [f"{i}-around"]


if not SHAPES and "worker" not in HERE_ARGS:
    # One process per niche. Blender sometimes loses a shader it asked macOS to compile, or its GPU work is cancelled, and then
    # crashes or waits forever. So this watches each process and starts it again when it stops working.
    niches = [int(k) for k in HERE_ARGS.get("niches", "0,1,2,3,4,5").split(",")]
    for i in niches:
        for n in wanted(i):
            if any(r and r in n for r in HERE_ARGS.get("redo", "").split(",")):
                (HD / f"{n}.exr").unlink(missing_ok=True)
        t0 = time.time()
        for _ in range(60):
            left = lambda: [n for n in wanted(i) if not (HD / f"{n}.exr").exists()]
            if not left():
                break
            p = subprocess.Popen([sys.executable, __file__, str(SAMPLES), f"worker={i}"], stdout=open(OUT / f"worker-{i}.txt", "w"), stderr=subprocess.STDOUT)
            since, used, idle = time.time(), "", 0
            while p.poll() is None:
                # A working renderer uses processor time. Compiling a shader uses almost none, for a minute or more, and must be left alone.
                time.sleep(5)
                now = subprocess.run(["ps", "-o", "time=", "-p", str(p.pid)], capture_output=True, text=True).stdout.strip()
                idle = idle + 1 if now == used else 0
                if idle > 8 or time.time() - since > 500:
                    p.kill()
                    p.wait()
                    print(f"  niche {i}: stuck with {len(left())} to go, restarting", flush=True)
                used = now
        print(f"niche {i}: {'done' if not left() else 'INCOMPLETE'} in {time.time() - t0:.0f}s", flush=True)
    sys.exit()

T0 = time.time()
say = lambda *a: print(f"[{time.time() - T0:5.1f}s]", *a, flush=True)
SLUGS = list(SHOW)
PPM = 488                                   # pixels per metre on the front of the wall
Z0, Z1 = GROUND - 0.05, 4.4
SIDE = (-0.06, D + 0.06)
RING = dict(enumerate(CENTRES)) | {-1: CENTRES[0] - TILE, COUNT: CENTRES[-1] + TILE}


def views(cx):
    """name: camera, target, up, width, height, scale."""
    y, z = sum(SIDE) / 2, (Z0 + Z1) / 2
    return {
        "front": ((cx, -4, z), (cx, 0, z), (0, 0, 1), TILE, Z1 - Z0, PPM),
        "back": ((cx, 1.2, H / 2), (cx, D, H / 2), (0, 0, 1), W + 0.1, H + 0.1, 440),
        "left": ((cx + 0.6, y, H / 2), (cx - 1, y, H / 2), (0, 0, 1), SIDE[1] - SIDE[0], H + 0.1, 300),
        "right": ((cx - 0.6, y, H / 2), (cx + 1, y, H / 2), (0, 0, 1), SIDE[1] - SIDE[0], H + 0.1, 300),
        "shelf": ((cx, y, 2.7), (cx, y, 0), (0, 1, 0), W + 0.1, SIDE[1] - SIDE[0], 300),
        "ceiling": ((cx, y, 0.3), (cx, y, 3), (0, 1, 0), W + 0.1, SIDE[1] - SIDE[0], 200),
    }


def axes(view):
    at, look, up, *_ = view
    f = (Vector(look) - Vector(at)).normalized()
    r = f.cross(Vector(up)).normalized()
    return f, r, r.cross(f)


def near(k, r=1):
    return {n: c for n, c in RING.items() if abs(n - k) <= r}


s = reset()
rock = Rock()

if not SHAPES:
    i = int(HERE_ARGS["worker"])
    cx, slug = CENTRES[i], SLUGS[i]
    *_, wash, power, _ = SHOW[slug]
    mats = {"back": basalt("back", rock, 0.1), "side": basalt("side", rock, 0.085, (0.3, 0.5), 0.2), "shelf": basalt("shelf", rock, 0.07, (0.18, 0.3), 0.06)}
    face = cliff(rock, basalt("cliff", rock, 0.055), cx - TILE / 2 - 0.9, cx + TILE / 2 + 0.9, near(i), 0.004)
    stones = {"front": face, **lining(rock, mats, cx, 0.004, k=i)}
    objects = meshes(exhibit(slug, cx))
    if slug == "scanner":       # on the site these are live, so they are only here for their shadows
        objects.append(pins())
        objects[-1].matrix_world = pose(slug, cx)
    fixture, lights = lamp(cx, stones, objects, wash, power)
    faces = face_light(cx, objects)
    key = room()
    box("floor", (40, 14, 0.1), (0, -6.6, GROUND - 0.05), material("floor", (0.004, 0.004, 0.005), 0.1))
    say("built")

    s.cycles.max_bounces, s.cycles.transmission_bounces, s.cycles.transparent_max_bounces = 14, 12, 12
    s.cycles.sample_clamp_indirect = 8
    s.view_settings.view_transform = "Raw"
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "16"
    s.cycles.use_denoising = s.render.use_persistent_data = True
    s.cycles.adaptive_threshold = 0.004
    s.cycles.use_auto_tile, s.cycles.tile_size = True, 768       # smaller bites, so macOS is less likely to step in
    cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
    s.camera = cam
    seen = {o: o.visible_camera for o in objects}

    def shoot(name, samples):
        s.cycles.samples = samples
        part = HD / "part.exr"        # finished pictures only ever appear whole
        s.render.filepath = str(part)
        bpy.ops.render.render(write_still=True)
        part.rename(HD / f"{name}.exr")
        say(name)

    for name in [n for n in wanted(i) if not (HD / f"{n}.exr").exists()]:
        if name.endswith("around"):      # what the object sees around itself, for its reflections
            for o in (*stones.values(), *fixture):
                o.visible_camera = True
            for o in objects + faces:
                o.hide_render = True
            for o in lights + [key]:
                o.hide_render = False
            cam.data.type, cam.data.panorama_type = "PANO", "EQUIRECTANGULAR"
            cam.matrix_world = Matrix.Translation((cx, 0.45, 0.85)) @ Matrix.Rotation(math.pi / 2, 4, "X")
            s.render.resolution_x, s.render.resolution_y = 512, 256
            shoot(name, min(SAMPLES, 128))
            continue
        _, surface, layer = name.split("-")
        view = views(cx)[surface]
        f, r, u = axes(view)
        at, _, _, w, h, px = view
        cam.matrix_world = Matrix.Translation(at) @ Matrix((r, u, -f)).transposed().to_4x4()
        cam.data.type, cam.data.ortho_scale, cam.data.clip_start = "ORTHO", max(w, h), 0.001
        s.render.resolution_x, s.render.resolution_y = int(round(w * px)), int(round(h * px))
        # One surface at a time: the others still light and shade it, but never get into its picture.
        for k, o in stones.items():
            o.visible_camera = k == surface
        for o in objects + fixture:
            o.visible_camera = False
        for o in lights + faces:
            o.hide_render = layer == "room"
        key.hide_render = layer == "lamp"
        shoot(name, SAMPLES if surface in ("front", "back") or layer == "lamp" else min(SAMPLES, 128))
    sys.exit()

# ---------------------------------------------------------------- shapes for the web: the same stone, with fewer points
plain = {k: bpy.data.materials.new(k) for k in ("wall", "inside")}


def project(o, view, slot=None):
    """Point each vertex at the pixel that photographed it. `slot` is a rectangle inside a shared picture."""
    _, look, _, w, h, _ = view
    _, r, u = axes(view)
    co = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) - np.array(look)
    st = np.stack([co @ np.array(r) / w + 0.5, co @ np.array(u) / h + 0.5], -1).clip(0.002, 0.998)
    if slot:
        st = st * np.array(slot[2:]) + np.array(slot[:2])
    v = np.empty(len(o.data.loops), np.int32)
    o.data.loops.foreach_get("vertex_index", v)
    o.data.uv_layers[0].data.foreach_set("uv", st[v].astype(np.float32).ravel())


# The back wall's picture sits inside the opening of the front picture, where nothing else is seen. pack-hd.py pastes it there.
OPENING = ((TILE / 2 - 0.67) / TILE, (0.07 - Z0) / (Z1 - Z0), 1.34 / TILE, 2.91 / (Z1 - Z0))
# Rectangles in the 1024 x 1536 inside picture, measured from its lower left.
SLOTS = {"left": (0, 0.375, 0.5, 0.625), "right": (0.5, 0.375, 0.5, 0.625), "shelf": (0, 0, 0.5, 0.375), "ceiling": (0.5, 0, 0.5, 0.375)}
out = []
for i, cx in enumerate(CENTRES):
    v = views(cx)
    tile = cliff(rock, plain["wall"], cx - TILE / 2, cx + TILE / 2, near(i), 0.06 if LITE else 0.04, Z0, Z1, fine=0.02 if LITE else 0.013)
    project(tile, v["front"])
    web = lining(rock, {k: plain["wall" if k == "back" else "inside"] for k in ("back", "side", "shelf")}, cx, 0.1 if LITE else 0.065, k=i)
    project(web["back"], v["back"], OPENING)
    for k, slot in SLOTS.items():
        project(web[k], v[k], slot)
    out += [join([tile, web["back"]], f"wall{i}"), join([web[k] for k in SLOTS], f"inside{i}")]
    for o in out[-2:]:
        o.data.transform(Matrix.Translation((-cx, 0, 0)))
        o.data.attributes.remove(o.data.attributes["sharp_face"]) if "sharp_face" in o.data.attributes else None
say("stone", sum(len(o.data.polygons) for o in out))
for slug in SLUGS:
    for name, o in exhibit(slug).items():
        if o.type != "MESH":      # Ranger, a whole robot of parts: ranger_web.py exports it on its own
            continue
        if name.endswith("-stand"):
            o.data.transform(o.matrix_world)
            contact(o)
        elif not name.endswith("-glass"):
            o.data.transform(Matrix.Scale(SHOW[slug][5], 4))
            contact(o, rays=24 if LITE else 40, ground=0.0 if not SHOW[slug][1] else -9)
            o.data.transform(Matrix.Scale(1 / SHOW[slug][5], 4))
        o.matrix_world = Matrix.Identity(4)
        out.append(o)
        say(name, len(o.data.polygons))
tag = "-lite" if LITE else ""
sizes = {}
for name, part in (("stone", [o for o in out if o.name[-1].isdigit()]), ("objects", [o for o in out if not o.name[-1].isdigit()])):
    bpy.ops.object.select_all(action="DESELECT")
    for o in part:
        o.select_set(True)
    file = HD / f"{name}{tag}.glb"
    # The stone's light is in its pictures, so it needs no normals.
    bpy.ops.export_scene.gltf(filepath=str(file), use_selection=True, export_format="GLB", export_yup=True, export_normals=name == "objects",
                              export_texcoords=name == "stone", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_apply=True)
    sizes[name] = file.stat().st_size // 1024
if not LITE:
    (HERE.parent.parent / "src/gallery/poses.json").write_text(json.dumps({
        "tile": TILE, "floor": GROUND, "height": H, "depth": DEPTH, "lamp": LAMP[1], "tray": [TRAY, TRAY_Z],
        "poses": {k: dict(zip(("lift", "yaw", "tilt", "turn", "scale"), v[1:6])) | {"shift": SHIFT.get(k, 0), "into": INTO.get(k, 0)} for k, v in SHOW.items()}}, indent=1))
say("saved", sizes, "KB")
