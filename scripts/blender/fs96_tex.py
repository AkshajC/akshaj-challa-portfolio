"""Pictures for car #96's surfaces, drawn with numpy so the Blender renders and the web model use the very same ones.

carbon: a 2x2 twill weave, as colour and a normal map, tiled over every carbon part.
wear: in the body's own UV space (u along the car, v round it from the middle of the floor), a multiplier for the paint:
grime low down, stone chips on the nose and the lower front, and long scuffs where the sidepods meet the floor."""
from kit import *

WEAVE = 0.032       # metres of weave in one tile of the carbon picture: 8 tows, each 4 mm wide


def _image(name, a, colour):
    """A packed Blender image from an (h, w, 3 or 4) array in 0..1, with row 0 at the bottom."""
    img = bpy.data.images.get(name) or bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=a.shape[2] == 4)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    px = np.ones((a.shape[0], a.shape[1], 4), np.float32)
    px[..., :a.shape[2]] = a
    img.pixels.foreach_set(px.ravel())
    img.pack()
    img.filepath_raw, img.file_format = f"//{name}.png", "PNG"
    return img


def _blur(a, r):
    """A soft box blur that wraps at the edges, so tiles stay seamless."""
    for axis in (0, 1):
        a = sum(np.roll(a, k, axis) for k in range(-r, r + 1)) / (2 * r + 1)
    return a


def _noise(shape, cells, seed):
    """Smooth value noise that tiles: random values on a coarse grid, blurred up to size."""
    rng = np.random.default_rng(seed)
    g = rng.random((cells[0], cells[1]))
    a = np.kron(g, np.ones((shape[0] // cells[0], shape[1] // cells[1])))
    return _blur(_blur(a, max(1, shape[0] // cells[0] // 2)), max(1, shape[1] // cells[1] // 2))


def carbon_maps(n=512, tows=8):
    """2x2 twill: each tow passes over two and under two, stepping one along each row.
    A tow is a flat bundle, so it is highest along its middle; fine fibre lines run along it."""
    rng = np.random.default_rng(7)
    i, j = np.meshgrid(np.arange(n), np.arange(n))         # i across (x), j up (y)
    cell = n // tows
    ci, cj = i // cell, j // cell
    fx, fy = (i % cell + 0.5) / cell, (j % cell + 0.5) / cell
    warp = ((ci + cj) % 4) < 2                                # warp (running up) on top here, else weft (running across)
    across = np.where(warp, fx, fy)                           # position across the tow on top, 0..1
    crown = np.sin(np.pi * across) ** 0.6                     # the bundle's rounded cross-section
    along = np.where(warp, fy, fx)
    dip = 1 - 0.35 * (np.abs(along - 0.5) * 2) ** 6          # it dips where it passes under the next tow
    height = crown * dip
    grain = rng.random((n, n)).astype(np.float32)
    # Fibre lines: noise smeared along each tow's own direction.
    fibre = np.where(warp, np.mean([np.roll(grain, k, 0) for k in range(-6, 7)], 0), np.mean([np.roll(grain, k, 1) for k in range(-6, 7)], 0))
    # Colour: near black, the tows facing one way a touch lighter than the other, as light catches them differently.
    tone = 0.035 + 0.02 * warp + 0.018 * crown + 0.012 * (fibre - 0.5)
    colour = np.repeat(tone[..., None], 3, -1) * np.array([1.0, 1.02, 1.08])
    gy, gx = np.gradient(height + 0.15 * fibre)
    nrm = np.dstack([-gx * cell * 0.12, -gy * cell * 0.12, np.ones_like(height)])
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    return np.clip(colour, 0, 1) ** (1 / 2.2), nrm * 0.5 + 0.5


def wear_map(w=1024, h=512, seed=11):
    """A multiplier for the paint, in the body's UV space: u along the car (nose at 0), v round it (0 and 1 under the floor, 0.25 the +x side, 0.5 the top).
    Mostly white; grime toward the floor, dark chips where stones hit (the carbon under the paint shows), and scuffs low on the sides."""
    rng = np.random.default_rng(seed)
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    U, V = np.meshgrid(u, v)
    low = np.minimum(V, 1 - V) * 2                           # 0 under the floor, 1 on top
    a = 1 - 0.1 * np.clip(1 - low / 0.32, 0, 1) ** 1.5         # grime toward the floor
    a *= 1 - 0.035 * _noise((h, w), (8, 16), seed)              # faint mottling, so no panel is perfectly even
    # Stone chips: most at the nose and low down, a few anywhere.
    chance = 0.00005 + 0.004 * np.clip(1 - U / 0.15, 0, 1) * np.clip(1 - low / 0.7, 0, 1) + 0.0012 * np.clip(1 - low / 0.25, 0, 1)
    hit = rng.random((h, w)) < chance
    size = rng.random((h, w))
    chips = np.zeros((h, w))
    chips[hit] = 0.6 + 0.4 * size[hit]
    chips = np.maximum(chips, 0.6 * _blur(chips, 1))
    a *= 1 - 0.5 * np.clip(chips, 0, 1)
    # Scuffs: long thin marks along the car, low on the sidepods.
    for _ in range(26):
        u0, side = 0.45 + 0.5 * rng.random(), rng.choice([0.25, 0.75])
        v0 = side + (0.06 + 0.06 * rng.random()) * (-1 if side < 0.5 else 1)     # below the middle of the side
        length, depth = 0.02 + 0.08 * rng.random(), 0.05 + 0.1 * rng.random()
        mark = np.exp(-((U - u0) / length) ** 2 - ((V - v0) / 0.0025) ** 2)
        a *= 1 - depth * mark
    return np.clip(a, 0, 1)[..., None].repeat(3, -1)


def carbon_material():
    """Clear-coated carbon: the weave in colour and a normal map, under a satin coat."""
    m = bpy.data.materials.get("fs_carbon")
    if m:
        return m
    m = material("fs_carbon", (1, 1, 1), 0.45, 0.0, Specular_IOR_Level=0.25, Coat_Weight=0.12, Coat_Roughness=0.25)
    nodes, links, b = m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]
    colour, nrm = carbon_maps()
    tc, tn = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeTexImage")
    tc.image, tn.image = _image("fs-carbon", colour, True), _image("fs-carbon-normal", nrm, False)
    nm = nodes.new("ShaderNodeNormalMap")
    links.new(tc.outputs["Color"], b.inputs["Base Color"])
    links.new(tn.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], b.inputs["Normal"])
    return m


def paint_material(name, colour, rough=0.46):
    """Satin paint: the colour times the wear picture, and a little rougher where it is worn."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = material(name, colour, rough, 0.0, Specular_IOR_Level=0.4, Coat_Weight=0.1, Coat_Roughness=0.3)
    nodes, links, b = m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]
    t = nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.get("fs-wear") or _image("fs-wear", wear_map(), False)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs["A"].default_value = (*colour, 1)
    links.new(t.outputs["Color"], mix.inputs["B"])
    links.new(mix.outputs["Result"], b.inputs["Base Color"])
    return m


def wall_maps(n=512):
    """A tyre's sidewall from the rim (v = 0) out to the tread (v = 1), as a normal map: the moulded rim protector,
    then fine concentric rings across the middle of the wall, where a maker's lettering would be, and a smooth band near the shoulder."""
    v = (np.arange(n) + 0.5) / n
    h = 0.6 * np.exp(-((v - 0.07) / 0.025) ** 2)                               # the rim protector's ridge
    rings = np.clip((v - 0.3) / 0.05, 0, 1) * np.clip((0.72 - v) / 0.05, 0, 1)
    h += 0.08 * rings * np.sin(2 * np.pi * v * 90)                             # fine moulded rings
    h += 0.25 * np.exp(-((v - 0.3) / 0.006) ** 2) + 0.25 * np.exp(-((v - 0.72) / 0.006) ** 2)    # two sharper lines that frame them
    dh = np.gradient(h) * n / 40
    nrm = np.stack([np.zeros(n), -dh, np.ones(n)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    return np.repeat((nrm * 0.5 + 0.5)[:, None, :], 8, 1)


def wall_material():
    """Sidewall rubber: a little smoother and darker than the scrubbed tread, with its moulding in a normal map."""
    m = bpy.data.materials.get("fs_wall")
    if m:
        return m
    m = material("fs_wall", (0.02, 0.02, 0.021), 0.62)
    nodes, links, b = m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]
    t = nodes.new("ShaderNodeTexImage")
    t.image = _image("fs-wall-normal", wall_maps(), False)
    nm = nodes.new("ShaderNodeNormalMap")
    links.new(t.outputs["Color"], nm.inputs["Color"])
    links.new(nm.outputs["Normal"], b.inputs["Normal"])
    return m
