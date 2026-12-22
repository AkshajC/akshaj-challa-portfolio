"""Car #96 for the web: fs96_web.py [lite]  ->  .out/hd/fs96[-lite].glb, then pack-hd.py compresses it

The same car as the Blender renders, with its pictures: the carbon weave, the paint's wear and the tyres' sidewalls travel as
textures rather than geometry. The lettering is cut coarser (fs96.WEB). Contact shading is stored per vertex, as for the
other objects. The car hangs under an empty named for its alcove, as Ranger does; its stand stays in objects.glb."""
import fs96
fs96.WEB = True
from fs96 import *
from objects import SHOW

SLUG = "formula-slug"


def web_materials(lite):
    """glTF multiplies a base colour by its texture as stored in sRGB. The wear picture holds plain multipliers, so it is
    re-encoded to sRGB to come out the same; the paint's colour moves to the factor. Phones get the pictures at half size."""
    wear = bpy.data.images["fs-wear"]
    w, h = wear.size
    px = np.empty(w * h * 4, np.float32)
    wear.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    px[..., :3] = np.where(px[..., :3] <= 0.0031308, px[..., :3] * 12.92, 1.055 * px[..., :3] ** (1 / 2.4) - 0.055)
    srgb = bpy.data.images.new("fs-wear", w, h)
    wear.name = "fs-wear-linear"
    srgb.colorspace_settings.name = "sRGB"
    srgb.pixels.foreach_set(px.ravel())
    srgb.pack()
    srgb.filepath_raw, srgb.file_format = "//fs-wear.png", "PNG"
    for m in bpy.data.materials:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        mix = next((n for n in nodes if n.bl_idname == "ShaderNodeMix"), None)
        if not mix:
            continue
        b, t = nodes["Principled BSDF"], next(n for n in nodes if n.bl_idname == "ShaderNodeTexImage")
        t.image = srgb
        b.inputs["Base Color"].default_value = mix.inputs["A"].default_value
    if lite:
        for img in bpy.data.images:
            if img.size[0] > 64:
                img.scale(img.size[0] // 2, img.size[1] // 2)
                img.pack()


def fit_uvs(o):
    """The carbon weave and the tyre walls tile many times, and the paint's picture wraps once under the floor, so their UVs
    run past 0..1, which the packer then has to keep as full floats. Squeeze each material's UVs into 0..1 and put the
    stretch back as a Mapping node, which the exporter writes as KHR_texture_transform."""
    me = o.data
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers["UVMap"].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    mat = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("material_index", mat)
    total = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", total)
    per_loop = np.repeat(mat, total)
    for k, m in enumerate(me.materials):
        tex = [n for n in m.node_tree.nodes if n.bl_idname == "ShaderNodeTexImage"]
        sel = per_loop == k
        if not tex or not sel.any():
            continue
        lo = np.floor(uv[sel].min(0))
        span = np.maximum(np.ceil(uv[sel].max(0)) - lo, 1)
        if (lo == 0).all() and (span == 1).all():
            continue
        uv[sel] = (uv[sel] - lo) / span
        nodes, links = m.node_tree.nodes, m.node_tree.links
        coord, mapping = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeMapping")
        coord.uv_map = "UVMap"
        mapping.vector_type = "POINT"
        mapping.inputs["Location"].default_value = (*lo, 0)
        mapping.inputs["Scale"].default_value = (*span, 1)
        links.new(coord.outputs["UV"], mapping.inputs["Vector"])
        for t in tex:
            links.new(mapping.outputs["Vector"], t.inputs["Vector"])
    me.uv_layers["UVMap"].data.foreach_set("uv", uv.ravel())


def even_shading(o):
    """contact() works face by face, so on a smooth surface a point gets a slightly different value from each face round it,
    and the exporter has to split it into one vertex per face. Give every smooth face's corner the point's average instead."""
    me = o.data
    attr = me.color_attributes["AO"]
    c = np.empty(len(me.loops) * 4, np.float32)
    attr.data.foreach_get("color", c)
    c = c.reshape(-1, 4)
    vi = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", vi)
    smooth = np.empty(len(me.polygons), bool)
    me.polygons.foreach_get("use_smooth", smooth)
    total = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", total)
    s = np.repeat(smooth, total)
    sums, counts = np.zeros((len(me.vertices), 4)), np.zeros(len(me.vertices))
    np.add.at(sums, vi[s], c[s])
    np.add.at(counts, vi[s], 1)
    c[s] = (sums[vi[s]] / counts[vi[s], None]).astype(np.float32)
    attr.data.foreach_set("color", c.ravel())


def main():
    s = reset()
    o = build()
    o.data.transform(PLACE)
    o.name = o.data.name = "fs96"
    # Contact shading at the size it stands in the alcove, as capture.py does for the other objects.
    scale = SHOW[SLUG][5]
    o.data.transform(Matrix.Scale(scale, 4))
    contact(o, rays=24 if LITE else 40, ground=-9)
    o.data.transform(Matrix.Scale(1 / scale, 4))
    even_shading(o)
    web_materials(LITE)
    fit_uvs(o)
    root = link(bpy.data.objects.new(SLUG, None))
    o.parent = root
    tag = "-lite" if LITE else ""
    out = OUT / "hd" / f"fs96{tag}.glb"
    out.parent.mkdir(exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_apply=True, export_image_format="AUTO")
    tri = sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(f"triangles {tri}  materials {len(o.data.materials)}  file {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
