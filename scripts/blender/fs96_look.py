"""Render car #96 next to its reference photo, for the look check.

  uv run --no-project --python 3.13 --with bpy==5.3.1 fs96_look.py VIEW [VIEW ...] [samples=64] [clay]
VIEW is side (orthographic, at the photo's own scale, so the two can be laid over each other) or three.
Lit like the photo, outdoors in sun under a clear sky, on tarmac; studio puts it back in the grey room. Writes .out/fs96-VIEW.png."""
import sys

from fs96 import *

PHOTO = (876, 494)          # fs96-side.png
PX = 0.0043                 # metres a pixel
AXLE = (380, 364)           # the front axle's position along the photo, and the ground, in pixels


def studio():
    s = bpy.context.scene
    bg = s.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.42, 0.42, 0.43, 1), 1.0
    light("AREA", (6, -6, 8), (0, 0.4, 0.4), 2200, size=5, name="key")
    light("AREA", (-6, 2, 4), (0, 0.4, 0.4), 800, size=5, name="fill")
    light("AREA", (0, 8, 6), (0, 0.4, 0.4), 1200, size=4, name="rim")
    box("floor", (40, 40, 1), (0, 0, -0.5), material("floor", (0.42, 0.42, 0.43), 0.8))


def outdoor():
    """Midday sun from the camera's side and a little ahead of the car, a blue sky, and grey tarmac: the photo's light."""
    s = bpy.context.scene
    nodes, links = s.world.node_tree.nodes, s.world.node_tree.links
    bg = nodes["Background"]
    # Sky: blue overhead, paler toward the horizon.
    coord, grad, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
    links.new(coord.outputs["Generated"], grad.inputs[0])
    # Round the horizon, the photo has stands, grass and trees, which light the car's sides far less than the open sky does its top.
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.5, (0.2, 0.22, 0.19, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.9, (0.16, 0.3, 0.62, 1)
    links.new(grad.outputs["Z"], ramp.inputs[0])
    links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    sun = light("SUN", (4, -2, 6), (0, 0.3, 0), 4.2, (1.0, 0.96, 0.9), name="sun")
    sun.data.angle = math.radians(0.8)
    box("tarmac", (60, 60, 1), (0, 0, -0.5), material("tarmac", (0.16, 0.16, 0.165), 0.82))
    # Khronos PBR Neutral keeps a paint's colour as it is, where AgX would wash the saturated yellow out toward cream.
    s.view_settings.view_transform = "Khronos PBR Neutral"

def main():
    views = [a for a in sys.argv[1:] if "=" not in a and a not in ("clay", "lite", "studio")]
    opt = dict(a.split("=") for a in sys.argv[1:] if "=" in a)
    samples = int(opt.get("samples", 64))
    for view in views:
        s = reset()
        o = build()
        if "clay" in sys.argv:
            o.data.materials.clear()
            o.data.materials.append(material("clay", (0.6, 0.6, 0.6), 0.6))
        studio() if "studio" in sys.argv else outdoor()
        w, h = PHOTO
        if view == "side":
            # Looking from +x, so the nose points left as in the photo.
            y, z = (w / 2 - AXLE[0]) * PX, (AXLE[1] - h / 2) * PX     # what the middle of the photo shows
            # Tipped down a few degrees, as the photographer stood a little above the car: enough to see the tops of the sidepods.
            tip = math.radians(4)
            c = camera((20, y, z + 20 * math.tan(tip)), (0, y, z))
            c.data.type, c.data.ortho_scale, c.data.clip_end = "ORTHO", w * PX, 200
        else:
            camera(*{"three": ((3.4, -3.0, 1.6), (0, 0.35, 0.35), 50), "top": ((1.6, -0.6, 2.6), (0, 0.6, 0.4), 40), "nose": ((1.0, -2.0, 0.7), (0, -1.0, 0.3), 50), "tip": ((0.45, -1.75, 0.42), (0, -1.22, 0.28), 60)}[view])
        render(OUT / f"fs96-{view}.png", w * 2, h * 2, samples)


if __name__ == "__main__":
    main()
