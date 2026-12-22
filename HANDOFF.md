# Handoff: branch `formula-slug-96`

## What this branch is for
It replaces the placeholder car in the gallery's Formula Slug alcove with a model of the team's current car, #96. The car is modelled in Blender from the side-on photo `assets/formula-slug-ref/fs96-current/fs96-side.png`. That folder is gitignored and is for modelling reference only: never commit it or put it on the site. Sponsor logos stay off the car. "UC SANTA CRUZ" stays on, because it is the school, not a sponsor.

## Done
- `8050278`, `c2c7420`, `424f956`: modelled the car (`scripts/blender/fs96.py`), placed it in the alcove (`objects.py` SHOW) and re-baked niche 3.
- `3667e32`: merged `main`, which brought in the larger Ranger 2.0. The site binaries were regenerated, and `npm run build` was clean.
- `d8b9790`: applied the owner's realism feedback (below). The look renders and source code are done. **The site files are not rebuilt**: the live site still shows the `3667e32` car.
  - `fs96.py`: golden satin paint; a flatter wedge nose; boxier sidepods with tumblehome (a sixth SECTIONS field); "UC SANTA CRUZ" and "96" as lettering pressed onto the body; panel gaps and fasteners; a carbon rear wing with yellow inset endplates; tyre sidewalls; a `paint_uvs()` pass after the join.
  - `fs96_tex.py` (new): numpy-made images for the carbon weave, the paint wear and the tyre sidewall normal map, and the materials that use them.
  - `fs96_look.py`: outdoor sun and sky lighting, Khronos PBR Neutral, and a side camera tipped 4°.

## Open issues
- **Review pending.** The owner has not yet answered on the `d8b9790` renders. To regenerate them, run this from `scripts/blender`:
  `uv run --no-project --python 3.13 --with bpy==5.3.1 fs96_look.py side three samples=160`
  It writes `.out/fs96-side.png` and `.out/fs96-three.png`. Show them side by side with the photo.
- The textures reach Blender renders only. `capture.py shapes` exports objects.glb without UVs, so the site would show plain colours. This is solved by the first item under "What's left".
- Triangles: 54k on desktop and 31k on lite, up from 36k and 18k. Most of the increase is the subdivided lettering in `decal()`. Coarsen it for the web.
- Still unlike the photo: the front wing's upper flaps are thin plates (the photo shows one large dark flap), and there is no driver.
- Local `main` was fast-forwarded to `3667e32` before the owner said not to merge without approval. It is not pushed. Don't touch `main` without asking.

## What's left, once the owner approves the look
1. Give the car its own textured web model, as Ranger has:
   - `fs96_web.py` exports `fs96.glb` (and the lite version) with UVs and images.
   - `fs96.site()` returns `{"": root_empty}`, so `capture.py shapes` skips the car but keeps its stand.
   - Add a `pack-hd.py` entry and `model('fs96')` in `src/gallery/models.ts`.
2. `capture.py shapes` and `capture.py shapes lite`, then `capture.py niches=3 redo=…`, then `uv run scripts/pack-hd.py`.
3. Recapture `public/gallery-wide.webp`, run `npm run build`, and check the alcove and the /formula-slug page in the browser.
4. Update from the latest `main` and resolve any conflicts. **Stop for the owner's review.** Merge or push only with their explicit OK.

## Owner's latest feedback (applied in `d8b9790`, awaiting their verdict)
> The car is recognisable but reads as a toy next to my photo, not photoreal like Ranger. Don't push; fix these on formula-slug-96 and stop for my review:
> 1. Colour: saturated golden yellow like the photo, not pale orange.
> 2. Shape: sharper, flatter nose and more angular sidepods; less blobby.
> 3. Add "UC SANTA CRUZ" on the sidepod as in the photo (it's the school, not a sponsor).
> 4. Realism: panel gaps and fasteners, carbon-fibre texture on the wing elements and floor, satin (not glossy) paint with subtle wear, rubber tyre sidewall detail.
> 5. Rear wing: dark carbon main elements with the yellow wave endplates.
> Then show me side-by-side renders against fs96-side.png (my photo) from the same angle plus a 3/4 view, and STOP. Don't merge or push until I approve. From now on, always stop at checkpoints I ask for.

## Exact next step
Get the owner's verdict on the `d8b9790` renders. If they ask for changes, make them in `fs96.py` / `fs96_tex.py`, re-render both views, show them and stop again. If they approve, start with item 1 under "What's left" (`fs96_web.py`).
