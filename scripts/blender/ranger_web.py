"""Ranger 2.0 for the web: ranger_web.py [lite]  ->  .out/hd/ranger[-lite].glb, then pack-hd.py compresses it

Perforated parts become thin textured profiles (vex_parts.profile). Parts used several times keep one mesh shared
by every copy, which pack-hd.py turns into GPU instances. Everything else is merged by material. The drive wheels share a mesh named "wheel", so the site can turn them.
pack-hd.py moves instanced parts to the top of the file; models.ts puts them back under "vex"."""
import vex_parts
vex_parts.WEB = True
from ranger import *

SHARED = 2          # a mesh used this many times or more stays shared


def build():
    s = reset()
    robot()
    for m in bpy.data.materials:
        if m.name == "poly":        # the browser draws clear plastic as tinted see-through, without real refraction
            b = m.node_tree.nodes["Principled BSDF"]
            b.inputs["Transmission Weight"].default_value = 0.0
            b.inputs["Base Color"].default_value = (0.045, 0.016, 0.012, 1)
            b.inputs["Alpha"].default_value = 0.7
            b.inputs["Roughness"].default_value = 0.12
    place = PLACE
    parts = [o for o in s.objects if o.type == "MESH"]
    for o in parts:
        if o.modifiers:
            o = join([o], o.name)
    parts = [o for o in s.objects if o.type == "MESH"]
    users = {}
    for o in parts:
        users.setdefault(o.data.name, []).append(o)
    root = link(bpy.data.objects.new("vex", None))
    keep, merge = [], []
    for name, group in users.items():
        if group[0].name.startswith("wheel"):
            continue
        (keep if len(group) >= SHARED else merge).extend(group)
    # Wheels: left and right get their own copy of the mesh, so neither reaches the instancing threshold and each can turn.
    wheels = sorted((o for o in parts if o.name.startswith("wheel")), key=lambda o: (o.matrix_world.translation.x, o.matrix_world.translation.y))
    left = None
    for k, o in enumerate(wheels):
        if o.matrix_world.translation.x < 0:
            left = left or o.data.copy()
            o.data = left
        o.name = f"wheel-{k}"
        o.data.name = "wheel"        # the site finds the wheels by this name
        keep.append(o)
    frame = join(merge, "frame")
    keep.append(frame)
    for o in keep:
        o.matrix_world = place @ o.matrix_world
        o.parent = root
    return root, keep


def main():
    root, parts = build()
    tag = "-lite" if LITE else ""
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for o in parts:
        o.select_set(True)
    out = OUT / "hd" / f"ranger{tag}.glb"
    out.parent.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True,
                              export_vertex_color="NONE", export_apply=True, export_image_format="AUTO")
    shared = {}
    for o in parts:
        shared[o.data.name] = shared.get(o.data.name, 0) + 1
    tri = lambda me: sum(len(p.vertices) - 2 for p in me.polygons)
    print(f"nodes {len(parts)}  meshes {len(shared)}  stored triangles {sum(tri(bpy.data.meshes[n]) for n in shared)}  drawn {sum(tri(o.data) for o in parts)}  file {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
