# /// script
# dependencies = ["numpy", "pillow", "openexr"]
# ///
"""Turn what capture.py made into web files. Usage: uv run scripts/pack-hd.py [niches, such as 0,4]"""
import gzip
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import OpenEXR
from PIL import Image

HERE = Path(__file__).parent
HD, TO = HERE / "blender/.out/hd", HERE.parent / "public/hd"
TO.mkdir(parents=True, exist_ok=True)
GREY = np.array([0.2126, 0.7152, 0.0722])
POSES = json.loads((HERE.parent / "src/gallery/poses.json").read_text())
TILE, Z0 = POSES["tile"], POSES["floor"] - 0.05
NICHES = [int(k) for k in sys.argv[1].split(",")] if sys.argv[1:] else range(6)


def read(name):
    with OpenEXR.File(str(HD / f"{name}.exr")) as f:
        c = f.channels()
        a = c["RGB"].pixels if "RGB" in c else c["RGBA"].pixels[..., :3] if "RGBA" in c else np.stack([c[k].pixels for k in "RGB"], -1)
    return a.astype(np.float32)


def fit(a, w, h):
    """Resize in linear light."""
    return np.stack([np.asarray(Image.fromarray(a[..., k]).resize((w, h), Image.LANCZOS)) for k in range(a.shape[-1])], -1).clip(0)


def save(a, gain, name, q, grey=False):
    """Stored with a square-root curve, which keeps detail in the dark."""
    v = (np.sqrt((a @ GREY if grey else a) / gain).clip(0, 1) * 255 + np.random.default_rng(1).random(a.shape[:2] if grey else a.shape) * 0.8).astype(np.uint8)
    Image.fromarray(v).convert("RGB").save(TO / name, quality=q, method=6)
    return (TO / name).stat().st_size


def front(i, layer):
    """The cliff, with the back wall set in its opening: 0.67 m either side of the middle, 0.07 to 2.98 m up."""
    a = read(f"{i}-front-{layer}")
    ppm, (h, w) = a.shape[1] / TILE, a.shape[:2]
    x0, x1, y0, y1 = round(w / 2 - 0.67 * ppm), round(w / 2 + 0.67 * ppm), round(h - (2.98 - Z0) * ppm), round(h - (0.07 - Z0) * ppm)
    a[y0:y1, x0:x1] = fit(read(f"{i}-back-{layer}"), x1 - x0, y1 - y0)
    return a


def inside(i, layer, w=1024, h=1536):
    out = np.zeros((h, w, 3), np.float32)
    top, half = int(h * 0.625), w // 2
    out[:top, :half] = fit(read(f"{i}-left-{layer}"), half, top)
    out[:top, half:] = fit(read(f"{i}-right-{layer}"), half, top)
    out[top:, :half] = fit(read(f"{i}-shelf-{layer}"), half, h - top)
    out[top:, half:] = fit(read(f"{i}-ceiling-{layer}"), half, h - top)
    return out


pictures = {(i, p, l): f(i, l) for i in NICHES for p, f in (("wall", front), ("in", inside)) for l in ("room", "lamp")}
# One exposure for the whole row keeps the six alcoves matched.
gain = {l: float(max(np.percentile(a @ GREY if l == "room" else a, 99.9) for (_, _, k), a in pictures.items() if k == l)) for l in ("room", "lamp")}
total = {}
for tag, w, q in (("wide", 1024, 72), ("small", 576, 60)):
    total[tag] = 0
    for (i, part, layer), a in pictures.items():
        dim = layer == "room"
        size = (w, round(a.shape[0] * w / a.shape[1])) if part == "wall" else (w // 2, w * 3 // 4) if dim else (w, w * 3 // 2)
        total[tag] += save(fit(a, *size), gain[layer], f"{i}-{part}-{layer}-{tag}.webp", q, dim)

# What each object sees around it, stacked in one picture. It holds a very bright lamp, so it uses a fourth-root curve.
# Rolled a quarter turn to match three.js.
rows = [np.roll(fit(read(f"{i}-around"), 256, 128), -64, 1) if (HD / f"{i}-around.exr").exists() else np.zeros((128, 256, 3)) for i in range(6)]
Image.fromarray((np.clip(np.concatenate(rows) / 24, 0, 1) ** 0.25 * 255).round().astype(np.uint8)).save(TO / "around.webp", lossless=True, method=6)

for name in ("stone", "objects", "stone-lite", "objects-lite"):
    packed = HD / f"packed-{name}.glb"
    subprocess.run(["npx", "-y", "@gltf-transform/cli@4", "optimize", HD / f"{name}.glb", packed, "--compress", "meshopt", "--join", "false", "--flatten", "false",
                    "--simplify", "false", "--palette", "false", "--instance", "false", "--prune-attributes", "false", "--prune-solid-textures", "false"], check=True, capture_output=True)
    (TO / f"{name}.bin").write_bytes(gzip.compress(packed.read_bytes(), 9))
# Ranger 2.0 is a model of its own: parts used more than once are drawn as instances, and its textures are WebP.
for name in ("ranger", "ranger-lite"):
    packed = HD / f"packed-{name}.glb"
    subprocess.run(["npx", "-y", "@gltf-transform/cli@4", "optimize", HD / f"{name}.glb", packed, "--compress", "meshopt", "--join", "false", "--flatten", "false",
                    "--simplify", "false", "--palette", "false", "--instance", "true", "--instance-min", "2", "--texture-compress", "webp",
                    "--prune-attributes", "false"], check=True, capture_output=True)
    (TO / f"{name}.bin").write_bytes(gzip.compress(packed.read_bytes(), 9))
(HERE.parent / "src/gallery/gain.json").write_text(json.dumps({k: round(v, 5) for k, v in gain.items()}) + "\n")
size = lambda *n: sum((TO / k).stat().st_size for k in n)
kb = lambda n: f"{n / 1024:.0f} KB"
print(gain, "| desktop", kb(total["wide"] + size("around.webp", "stone.bin", "objects.bin", "ranger.bin")), "pictures", kb(total["wide"]), "stone", kb(size("stone.bin")), "objects", kb(size("objects.bin")), "ranger", kb(size("ranger.bin")),
      "| phone", kb(total["small"] + size("around.webp", "stone-lite.bin", "objects-lite.bin", "ranger-lite.bin")), "pictures", kb(total["small"]), "stone", kb(size("stone-lite.bin")), "objects", kb(size("objects-lite.bin")), "ranger", kb(size("ranger-lite.bin")))
