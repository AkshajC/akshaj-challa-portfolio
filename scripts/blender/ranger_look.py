"""Render Ranger 2.0 from the same views as the team's Fusion screenshots, for the look check.

  ranger_look.py VIEW [VIEW ...] [samples=64] [scale=0.5] [clay]
VIEW is one of the names in VIEWS. Writes .out/ranger-VIEW.png."""
import json
import sys

from ranger import *

REF = HERE.parent.parent / "assets" / "ranger2-ref"
CAMS = HERE / "ranger_cams.json"     # cameras solved from the screenshots

# Orthographic views measured straight off the screenshots: (centre a, s, z), pixels per inch, image size, view direction, up.
ORTHO = {
    "under": dict(shot="Screen Shot 2024-11-04 at 10.08.44 AM.png", centre=(-3.86, -0.07, 0), ppi=112.0, size=(2044, 1610), look=(0, 0, 1), up=(0, 1, 0)),
}


def camera_ortho(v):
    w, h = v["size"]
    c = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
    c.data.type, c.data.ortho_scale = "ORTHO", w / v["ppi"]
    c.data.clip_start, c.data.clip_end = 0.1, 400
    Z = -A(*v["look"]).normalized()
    Y = A(*v["up"]).normalized()
    X = Y.cross(Z)
    m = Matrix((X, Y, Z)).transposed().to_4x4()
    m.translation = A(*v["centre"]) + A(*v["look"]) * -60
    c.matrix_world = m
    bpy.context.scene.camera = c
    return c


def camera_solved(name):
    v = json.loads(CAMS.read_text())[name]
    c = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
    c.data.sensor_fit, c.data.sensor_width = "HORIZONTAL", 36
    c.data.lens = v["lens"]
    c.data.shift_x, c.data.shift_y = v.get("shift", (0, 0))
    c.matrix_world = Matrix(v["matrix"])
    bpy.context.scene.camera = c
    return c, v


def studio(floor=True):
    """Soft grey studio, close to Fusion's render background, with a floor that takes shadows."""
    s = bpy.context.scene
    bg = s.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.42, 0.42, 0.43, 1), 1.0
    light("AREA", (-30, -40, 60), (0, 0, 6), 90000, size=40, name="key")
    light("AREA", (50, 10, 30), (0, 0, 6), 30000, size=40, name="fill")
    light("AREA", (-20, 60, 40), (0, 0, 8), 40000, size=30, name="rim")
    if floor:
        f = box("floor", (400, 400, 1), (0, 0, -0.5), material("floor", (0.42, 0.42, 0.43), 0.8))
        f.is_shadow_catcher = False


def main():
    args = [a for a in sys.argv[1:] if "=" not in a and a not in ("clay", "lite")]
    opt = dict(a.split("=") for a in sys.argv[1:] if "=" in a)
    samples, scale = int(opt.get("samples", 64)), float(opt.get("scale", 0.5))
    for view in args:
        s = reset()
        robot()
        staging()
        finish()
        if "clay" in sys.argv:
            clay = material("clay", (0.6, 0.6, 0.6), 0.6)
            for o in s.objects:
                if o.type == "MESH":
                    o.data.materials.clear()
                    o.data.materials.append(clay)
        if view in ORTHO:
            v = ORTHO[view]
            camera_ortho(v)
            studio(floor=False)
            w, h = v["size"]
        else:
            c, v = camera_solved(view)
            studio()
            w, h = v["size"]
        s.cycles.max_bounces, s.cycles.transmission_bounces = 8, 8
        render(OUT / f"ranger-{view}.png", int(w * scale), int(h * scale), samples)


if __name__ == "__main__":
    main()
