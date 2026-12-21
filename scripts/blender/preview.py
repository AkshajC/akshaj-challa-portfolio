"""Quick path-traced look at the whole wall. preview.py [width] [samples] [out] [niches=0,1]"""
import sys
from niche import *
from objects import *
width, samples, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
only = next((a[7:] for a in sys.argv if a.startswith("niches=")), "0,1,2,3,4,5")
only = [int(k) for k in only.split(",")]
s = reset()
rock = Rock()
mats = {"back": basalt("back", rock, 0.1), "side": basalt("side", rock, 0.085, (0.3, 0.5), 0.2), "shelf": basalt("shelf", rock, 0.07, (0.18, 0.3), 0.06)}
stone = basalt("cliff", rock, 0.055)
lo, hi = CENTRES[only[0]] - TILE * 0.75, CENTRES[only[-1]] + TILE * 0.75
step = 0.012 if len(only) > 2 else 0.005
face = cliff(rock, stone, lo, hi, dict(enumerate(CENTRES)), step)
for i in only:
    slug, cx = list(SHOW)[i], CENTRES[i]
    stones = {"front": face, **lining(rock, mats, cx, step, k=i)}
    objects = list(exhibit(slug, cx).values())
    if slug == "scanner":
        objects.append(pins())
        objects[-1].matrix_world = pose(slug, cx)
    before = set(bpy.data.collections)
    lamp(cx, stones, objects, SHOW[slug][6], SHOW[slug][7])
    face_light(cx, objects)
room()
box("floor", (40, 14, 0.1), (0, -6.6, GROUND - 0.05), material("floor", (0.004, 0.004, 0.005), 0.1))
across = hi - lo
high = 5.75 if len(only) > 1 else 5.0
mid = (lo + hi) / 2
y = GROUND + 0.2 * high
camera((mid, -9.5, y), (mid, 0, y), 36 * 9.5 / across)
s.cycles.max_bounces, s.cycles.transmission_bounces, s.cycles.transparent_max_bounces = 14, 12, 12
s.cycles.sample_clamp_indirect = 8
s.view_settings.look = "AgX - Medium High Contrast"
s.view_settings.exposure = 0.6
render(OUT / out, width, int(width * high / across), samples)
