# Akshaj Challa's portfolio

My portfolio site, built as a dark 3D gallery. Six lit alcoves cut into stone each hold one project:
an options flow scanner, Haggler, Ranger 2.0 (my VEX robotics team's robot), Formula Slug, AI research
and USACO. Click or use the arrow keys to walk along the wall. Open an alcove and its object moves out to
its own page with the write-up.

The scanner's page is interactive. It runs on one simulated day of options trades scored with the same
method as the real system (isolation forest + k-means). The trades are invented, and no company code or
data is used.

## Tech stack

- **Astro 7**: a static site, with every page built ahead of time
- **React 19** and **TypeScript**
- **three.js** through **React Three Fiber**, with **postprocessing** for bloom and the floor reflection
- **Tailwind CSS 4**
- **Blender 5.3** (Cycles), scripted in Python, to model the robot and bake the stone's lighting into textures

All motion is based on real elapsed time, so the gallery moves at the same speed at 30 and 60 frames
a second. Slow devices switch to a steady 30 fps with lighter effects. With reduced motion turned on,
pages change with a short fade. Without WebGL, the site shows still pictures and a plain list of projects.

## Run it locally

You need Node.js 22.23 or later. I use 24.

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # type-checks, then builds the static site into dist/
npm run preview   # serves the built site
```

The baked 3D files in `public/hd/` are committed, so you don't need Blender or Python to run the site.

## Where things are

| Path | What's there |
|---|---|
| `src/gallery/` | The 3D gallery: camera, alcoves, floor, lighting and transitions |
| `src/worlds/scanner/` | The scanner's interactive page |
| `src/content/` | The project write-ups and site text |
| `src/data/trades.json` | The simulated trades, made by `scripts/generate_trades.py` |
| `scripts/blender/` | Blender scripts that model the stone, the six objects, Ranger 2.0 and Formula Slug car #96, and bake their lighting |
| `scripts/pack-hd.py` | Compresses the Blender output into the files in `public/hd/` |

To rebuild the art, install [uv](https://docs.astral.sh/uv/). Each script's first lines show how to run it,
for example:

```sh
cd scripts/blender
uv run --no-project --python 3.13 --with bpy==5.3.1 capture.py
uv run scripts/pack-hd.py   # from the repo root
```
