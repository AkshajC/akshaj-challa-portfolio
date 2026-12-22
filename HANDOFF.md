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

- This session (after the owner approved the `d8b9790` look):
  - `fs96.py`: the front wing's two upper flaps are now one large, steep, dark carbon flap, as in the photo. Also adds a `WEB` switch (coarser lettering, 36-sided tyres, unbevelled spokes, 8-sided fasteners, and no fasteners on lite) and `site()`, which hangs the car under an empty named `formula-slug`, as Ranger does.
  - `fs96_web.py` (new): exports `.out/hd/fs96[-lite].glb` with the carbon, wear and sidewall textures. It re-encodes the wear picture to sRGB for glTF and squeezes the tiling UVs into 0..1, with a KHR_texture_transform putting the tiling back, so they quantize. It also averages the contact shading over smooth faces so vertices weld. Without that averaging the file was 60% larger.
  - `objects.py` uses `fs96.site`, so `objects.glb` keeps only the car's stand. `pack-hd.py` packs `fs96`. `models.ts` loads `model('fs96')`.
  - Niche 3 was re-baked, the site was repacked, `gallery-wide.webp` was recaptured, and `npm run build` is clean.
  - Sizes: fs96.bin is 172 KB on desktop and 107 KB on phones (34.5k and 19.5k triangles). Ranger is 267 KB and 163 KB. Totals are 2404 KB on desktop and 1218 KB on phones, both below the totals before this session, because the car left objects.bin (524 KB → 303 KB).

## Open issues
- **Review pending.** The owner hasn't yet seen the alcove on localhost. Run `npm run dev` and open http://localhost:4321.
- On its own page, under the studio light, the tops of the wings and tyres look pale grey. The committed (HEAD) car looks the same, so this comes from the lighting, not the export.
- There is still no driver.
- Local `main` is at `3667e32` and not pushed. Don't touch `main` without asking.

## Exact next step
Wait for the owner's OK on the alcove. With it, merge `formula-slug-96` into `main` and push. Do neither without their explicit approval.
