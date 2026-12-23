# Handoff: `main`

`main` holds four merged branches: `scanner-revamp` (e61c507), `formula-slug-96`, `t3/formula-slug-driverless-sim` (the Formula Slug world), and `t3/pitch-usaco-exhibit-concepts` (the USACO world, merged after Formula Slug). Each has its own section below. Push to origin only after the owner confirms.

## Scanner: `scanner-revamp` (merged)

### What this branch is for

It rebuilds the scanner world (the first exhibit, the options flow scanner) as a scroll-driven story called "From tape to signal". The story has six chapters and uses the gallery's HD pipeline: PBR metal and glass, HDRI reflections, AgX and soft shadows. It runs on simulated trades only. The method is real (an isolation forest and k-means on simulated data), but no company code, data or screenshots are used. "Simulated data" stays visible throughout.

The branch was made from `main` at 6d59152. It has not been merged or pushed.

### What's done

The whole story is built. Every chapter is driven by one value, `story.p`, which comes from the native scroll of the text column (see `src/worlds/scanner/story.ts`).

1. **The tape:** steel pins flow along a rail by time of day. Pointing at a pin slows the tape and opens a trade card. The floor reflection is darker and sharper.
2. **The surface:** the tape lifts into a milled relief, with strike across and expiry in depth. You can drag to orbit.
3. **The cuts:** real glass blades slide edge-first through the pin field, along the forest's real cuts. Pins glint where a blade crosses them. The flagged trades turn red.
4. **The groups:** the k-means groups drift apart, each in its own metal, with quiet labels and trade counts. Pointing at a pin shows its group.
5. **The alert:** the field sinks, and the subject's alert becomes a cream card. Lines fan out to a wall of 900 subscriber lights, which light up in a wave. Results trays then rise.
6. **Your turn:** a threshold slider re-cuts the field live and scores it against the 40 planted unusual trades. The write-up sits below the slider.

These also apply across the story:
- Each chapter's text fades in and out with the scroll.
- The small text is brightened for contrast.
- On a phone, the labels are short and the alert card is larger.
- With reduced motion, each chapter shows only its finished state.

**Checks:**
- `astro check`: 0 errors.
- Build: clean.
- With the scanner closed, the gallery is pixel-identical to the previous state (home, Vex, Haggler).
- Desktop, phone and reduced-motion screenshots were taken at full quality (`__pace.level === 0`).

**Files:** everything is in `src/worlds/scanner/`.
- `story.ts`: timings, phases, cameras, blades.
- `layout.ts`: the data columns, the groups, the alert layout.
- `Pins.tsx`, `Scene.tsx`, `Alert.tsx`: the 3D.
- `index.tsx`: the chapters, the slider, the labels.

Small, scanner-scoped edits were also made to `src/styles/global.css`, `src/gallery/Floor.tsx`, `src/content/exhibits.ts`, and the shared gallery files listed in commit b2740b0.

### What's left

- **Frame-rate check:** not run for chapters 4–6. Measure on AC power with Low Power Mode off. Never measure on battery or in Low Power Mode. Target: 60 fps at pace level 0 and a steady 30 at level 1. For reference, chapters 1–3 ran at about 100 fps at 1440×900.
- **Owner review:** he has not yet reviewed the chapter 4–6 screenshots or the live page.
- **Merge:** after his approval, merge into `main`. `main` has since gained the car #96 merge from the Formula Slug work, and a trial merge showed no conflicts.

### Open issues

- **Claims:** the results trays are derived per 100 unusual trades from precision 0.96 and recall 0.87 (87 caught, about 4 false alarms, 13 missed), and the page says so. No true-negative count was published, so the "rightly passed" tray has no number. Don't add one.
- **Write-up wording:** the line was changed so it no longer implies that precision and recall were measured on the same 1,500 labeled trades. That is unknown, so don't claim it.
- **Depth of field:** dropped. At full quality it broke the glass edges and the thin pins into dashes.
- **Minor visuals, worth a look:**
  - In chapter 5 the lit wall's floor reflection shows soft vertical streaks.
  - On a phone, the alert card sits against the left edge.
  - Chapter 3's hint, "Further on, … turn red", appears after the pins are already red at its resting point.
- **Console noise:** three's deprecation warning for `THREE.Clock` comes from the library, not from this code.

### Latest feedback from the owner

> Chapters 1–2 look great. Before 4–6, fix these on scanner-revamp:
> 1. Chapter 3 glass cuts: make them real glass planes that slice THROUGH the pin field … This is the hero moment.
> 2. Raise the contrast of the small grey text (aim for 4.5:1 on black).
> 3. Text shouldn't slide half off-screen during transitions. Fade each chapter's text out and the next in, tied to scroll.
> 4. Chapter 1: crisper, darker reflection under the tape instead of the smeared band.
> Show me new screenshots of chapter 3 and one transition, then continue with 4–6.
> Don't merge or push until I approve the whole thing.

All four fixes are done, and chapters 4–6 are built. He has not given feedback on chapters 4–6 yet.

### Ground rules for whoever continues

- Don't merge or push until the owner approves the whole branch. Ask before any push.
- Commit under the owner's configured git identity, with no co-author or "generated with" lines.
- Don't touch the Formula Slug alcove or car files, the `portfolio-car` worktree, the `formula-slug-96` branch, or their processes.
- Scanner content uses simulated data only, with nothing from the company. Never invent claims.

### Exact next step

Wait for the owner's review of chapters 4–6. Make any changes he asks for. Then, on AC power with Low Power Mode off, run the frame-rate check across chapters 4–6. Once he approves, merge `scanner-revamp` into `main`, and push only after he says to.

## Formula Slug car #96: `formula-slug-96` (merged)

### What this branch is for
It replaces the placeholder car in the gallery's Formula Slug alcove with a model of the team's current car, #96. The car is modelled in Blender from the side-on photo `assets/formula-slug-ref/fs96-current/fs96-side.png`. That folder is gitignored and is for modelling reference only: never commit it or put it on the site. Sponsor logos stay off the car. "UC SANTA CRUZ" stays on, because it is the school, not a sponsor.

### Done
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

- The owner approved the alcove and the web model. `formula-slug-96` was merged into `main` after `scanner-revamp`. `npm run build` was run on the merged `main`, and `gallery-wide.webp` and `gallery-tall.webp` were recaptured there.

### Open issues
- **Page lighting on `/formula-slug`:** fixed by the Formula Slug world (below): a world with its own view turns the studio spotlight off and lights itself.
- **No driver yet.**

### Exact next step
Push `main` only after the owner confirms. Before pushing, check that every commit in `git log origin/main..main` is by Akshaj Challa with the noreply email and has no Co-Authored or Claude lines.

## Formula Slug world: `t3/formula-slug-driverless-sim` (merged)

### What this branch is for
`/formula-slug` becomes a world: a simulated Formula Student driverless run with car #96. Lap 1 maps an invented, cone-lined track with EKF-SLAM; laps 2 to 4 race a minimum-curvature line through that map with Stanley steering, faster each lap. It is written for a non-technical reader first: one headline, a timed walkthrough of ten short plain lines tied to moments in the run (back, next, pause and a dot per line; with reduced motion nothing plays and Next steps through), three big numbers, and everything technical, including why EKF-SLAM and Stanley, behind "Show the math". There is no write-up below the scene; the real project is one line with a Details toggle. It is my own simulation, labelled as such on the page; nothing comes from the team's software or data.

### Files
- `src/worlds/formula-slug/sim.ts`: the whole simulation, pure TypeScript with no imports. Track (turtle-drawn: start straight, fast sweeper, hairpin, right-hander, slalom), kinematic bicycle car with a grip limit, noisy odometry with an unmodelled gyro bias, range-bearing cone detector, EKF-SLAM with Mahalanobis gating, local midline planner for lap 1, minimum-curvature racing line, speed profile, Stanley steering, PI speed loop with anti-windup.
- `scripts/fs-sim-check.ts`: `node scripts/fs-sim-check.ts [seed]`. Fails unless the run finishes, touches no cone, makes no wrong match, closes the loop, keeps the true pose inside the 95% ellipse at least 90% of the time, and gets faster every racing lap. Seed 96 (the page's) and seeds 1 to 8 all pass.
- `drive.ts`: state shared by the scene and the page (the run, play/pause, run speed, follow camera, the world's view), and `seek(t)`: forward runs on, back replays the seeded run from zero (at most about 0.25 s).
- `Scene.tsx`: the 1:8 model on the floor at x = 12 (right of the wall, out of the gallery camera's sight), real cones, car #96 (a copy of `nodes.fs96`), outlines on render layer 5 so the floor's reflection leaves them out, its own shadowed light, and the overview and chase cameras.
- `index.tsx`: headline, the walkthrough (`BEATS`: each line's start in the run and its words), the panel, the math and the real-project line. Styles are the `.fs-*` block in `global.css`.

### World camera hook (for the Robotics and USACO worlds)
`src/gallery/state.ts` exports `views: Record<string, WorldView>` with `WorldView = { pos: Vector3; quat: Quaternion; fov: number }`. To give a world its own camera:
1. Register once at module load: `views['vex'] = myView`. The scanner does this in `story.ts`, Formula Slug in `drive.ts`.
2. Write `pos`, `quat` (e.g. `quat.setFromRotationMatrix(new Matrix4().lookAt(pos, target, up))`) and `fov` every frame in a `useFrame` with priority below -2, so it runs before the rig.
3. Mount the world's 3D component in `Stage.tsx` (next to `<Story>` and `<Drive>`), and show it only while `motion.subject` is the world's index and `motion.t` is near 1.
4. Add the slug to `worlds` in `App.tsx`, and to `COLUMN` if the world writes its own column beside the scene.

The gallery then does the rest. `Rig.tsx` blends from the gallery camera to the view as the journey runs (`field = t`), on the way in and on the way back. `Exhibits.tsx` turns the alcove spotlight down to 0 for that world (so it must bring its own light) and hides the flown object once `t > 0.98`. On tall screens the rig still zooms out by half and shifts the picture up, so a world frames its tall-screen shots with that in mind (see the `tall` branches in `formula-slug/Scene.tsx`).

### Checks so far
- `node scripts/fs-sim-check.ts` passes on seeds 96 and 1 to 8. Seed 96: laps 35.0, 17.0, 14.7, 13.5 s; 82 of 82 cones mapped; 0 hits; 0 wrong matches; loop closure moves the pose 0.36 m and cones up to 0.53 m.
- `astro check`: 0 errors, 0 warnings.
- Screenshots at 1440 x 900 and iPhone 15 size: default view, math open, loop closure, lap 3 chase, finished, phone default and phone chase; then the walkthrough at lines 3, 5 and 8, math open, Details open, and the phone.
- Walkthrough controls checked in the browser: next, back (rewinds), a dot to the end (Replay appears, Next disables) and back to line 1; with reduced motion the run stays paused and Next steps through.

### What's left
- The owner approved the walkthrough and the page's claims, and confirmed the role: the autonomous subteam of the software team at Formula Slug (FSAE). The branch was merged into `main`; push only after the owner says to.
- Frame-rate check on AC power with Low Power Mode off, as for the scanner.
- The loop-closure correction lines are drawn to true scale and are only a few pixels long in the overview. The sweeping ring and the shrinking outlines carry the moment. Don't exaggerate them without asking.
- The web model of #96 is one joined mesh, so its wheels don't turn or steer.

## USACO world: `t3/pitch-usaco-exhibit-concepts` (merged)

### What this branch is for
The owner is now USACO Platinum. The exhibit says Platinum, 2023 to 2026, and its world shows one Gold-level problem, "the kind of problem I had to master to reach Platinum". It is never presented as a Platinum problem or as a specific contest problem the owner solved.

The world is "Two ways out", picked from three pitched concepts. The alcove's maze cube flies in, turns over and opens: its left and right faces swing out and become two copies of one maze, and the rest folds away. Then two methods race from the blue light to the gold one, where mud costs 5 to cross and open ground costs 1:
- **Try every route:** a depth-first search over every simple path. It stops counting at 2,000,000 steps and says so.
- **Closest first:** Dijkstra with a binary heap.

The step counts are real, computed in the browser on the maze shown. The visitor draws walls or mud, picks 8, 12 or 16 squares a side, asks for a new maze, or watches again.

There is no write-up. The story is a timed walkthrough of 10 short lines (`walkthrough.ts`), each tied to a moment of the race; the race only moves as far as the current line allows. Dots, back, next and pause let the visitor reread or skip. Going back replays both solvers to the exact step counts noted when that line began. With reduced motion nothing plays on its own: each next shows its moment already reached. After an edit the walkthrough picks up at line 3, the race itself. Anything technical lives in "Show the math"; the column holds only the title, the controls and one details line.

### Files
Everything is in `src/worlds/usaco/`:
- `maze.ts`: the maze, the generator, both solvers, and E.
- `walkthrough.ts`: the 10 narration lines, how long each holds, and what the boards do while it shows.
- `race.ts`: steps the race through the walkthrough (play, pause, back, next, replay), edits, and the readout the page subscribes to.
- `cube.ts`: splits the shelf cube's joined gold mesh into its faces, by connected pieces, plus the hinge maths.
- `Scene.tsx`: the unfold, the boards, the glows and picking.
- `index.tsx`: the column, headline, narration and its controls, numbers and "Show the math".
- `usaco.css`: the world's own styles.

Shared files touched: `App.tsx` (worlds map and COLUMN), `Stage.tsx` (mounts `<Usaco>`), `exhibits.ts` and `site.ts` (Platinum).

### Camera
The world uses the default world camera: it registers no entry in `views` (see "World camera hook" above), so the rig, the alcove spotlight and the flown cube behave as for any plain world. The boards are fitted to whatever part of the screen the page leaves free (`race.frame`). If it ever needs its own shots, use `views`; don't write another camera hook.

### Checks so far
- `npm run build`: 0 errors, 0 warnings.
- The C++ snippet in "Show the math" compiles with clang++ `-std=c++17 -Wall` and matches the TS Dijkstra on 6 mazes.
- Both solvers agree with a brute relaxation on 15 mazes.
- Screenshots: desktop 1440×900 and phone 390×844, at full quality (`__pace.level === 0`), including reduced motion.
- Not measured: the frame rate on real hardware at pace levels 0 and 1.

### Open issues
- `public/resume.pdf` still says "USACO Gold (2023–2025)". Its source is not in this repo, so the owner must update it.
- On close, the boards fold back first, then ride with the cube to the shelf.

### Ground rules
- The owner approved the walkthrough, the screenshots and the page's claims. The branch was merged into `main` after Formula Slug; push only after the owner says to.
- Commit as the owner only, with no co-author or "generated with" lines.

## VEX world: `t3/vex-pure-pursuit-world` (not merged)

### What this branch is for
Ranger 2.0's exhibit opens onto a full-size VEX High Stakes field, baked in Blender like the robot. Ranger runs a blue-side autonomous routine taken from the owner's match videos: it backs into a mobile goal, clamps it, sweeps the rings by the far wall and finishes touching the ladder. It steers by pure pursuit, and the page draws the planned route, the lookahead circle, the goal point (on a post, so the intake can't hide it) and the steering arc live. A grey twin runs the same route by "turn, then drive", side by side or on its own. Visitors can change the lookahead and the top speed, drag the route's points and replay.

The story is a timed walkthrough in the Formula Slug card style (9 lines; 11 in "Both"; 6 for turn, then drive), each tied to what the robot is doing. Playback slows so every line stays up for about 2.6 s, and the "Simulated run" tag says when it does. Technical detail lives in "Show the math": L, the goal point in the robot's frame, κ = 2x/L² worked live, wheel speeds, cross-track and heading error. The column ends with the exhibit's own summary and a Details toggle; the world adds no new claims about the owner. It is labelled "Pure pursuit is what our real autonomous code uses; this is a simulation of it.", and a line near the end says the real robot runs the same technique in competition (owner's wording, 2026-12-22).

### Files
- `src/worlds/vex/`: `field.json` (layout and routine, shared with the bake), `field.ts`, `sim.ts` (the path, pure pursuit, turn-then-drive, motor lag), `run.ts` (playback and walkthrough lines), `Scene.tsx` (field, lines, robots, camera), `index.tsx` (page), `vex.css`.
- `scripts/blender/field.py` bakes `public/hd/field.bin` and `field-lite.bin`; `pack-hd.py` packs them with the robot.
- `public/vex/ranger-skills.mp4` and `.jpg`: 8.5 s of `skills.mov` (49.0 to 57.5 s), cropped to the field, H.264 with no audio, 1.9 MB. The raw videos stay in `assets/vex-ref/`, which is ignored.
- Shared files touched: `App.tsx` (worlds map and COLUMN), `Stage.tsx` (mounts `<VexScene>`), `exhibits.ts` (the dates line).

### Camera
The field stands on the gallery floor at x = −12, out of the gallery camera's sight (car #96's track is at x = +12), and the world registers `views.vex`: from above the blue wall, 56° down, fitted so the routine fills the space beside the column. The rig blends there, the alcove lamp dims and the gallery's Ranger hides on landing; the run starts once the camera has landed.

### Checks so far
- `astro check` and `npm run build`: 0 errors, 0 warnings.
- With the world closed, home, Haggler, Formula Slug, USACO and the phone home are pixel-identical to `main` (6941170), at reduced motion.
- Screenshots: desktop 1440×900 and phone 390×844 at full quality, including reduced motion. Headless frame rate held 60 fps; not measured on real hardware at pace levels 0 and 1.

### Open issues
- Goal and ring positions are set from the videos, not surveyed; the ladder, stakes and walls follow VEX's field playground.
- The sim's times, ring counts and stops are simulation results, not match data.

### Ground rules
- Waiting for the owner's review of the screenshots. Don't merge or push until the owner approves.
- Commit as the owner only, with no co-author or "generated with" lines.

## Haggler world: `t3/build-haggler-world` (merged into `main`, not pushed)

### What this branch is for
The world is concept B from the pitch ("scout, fair price, then haggle three sellers at once"), ending in concept C (the visitor plays the seller). On a stone plinth out to the left of the wall, 40 listing cards fall onto a price ruler, a copper band and pin mark the fair price (the middle half of the asking prices, $255–$310, median $275), then three picks fly to the alcove's split-flap board, whose cells really flip. The page shows the three conversations, with the agent's reason under each of its messages. At the last line the visitor can play the seller against the same rules.

It is labelled "Example run": listings, sellers and messages are made up, and simple rules stand in for the model (no API calls, no keys). The strategy (anchor low, cite comparable listings, concede in shrinking steps, walk away) comes from the owner's brief. The pipeline and the decision shape (action, offer_amount, message, reasoning) come from the Haggler repo's early scaffold.

### Files
Everything is in `src/worlds/haggler/`:
- `deal.ts`: the listings, the fair price, the rules, one `Talk` per seller, the replay's script, and the visitor's reply choices. No imports, so `node` can run it.
- `story.ts`: the walkthrough's 10 lines, its one clock (`story.t`), controls, the game, and `views.haggler`.
- `flaps.ts`: the split-flap cells (a printed drum and falling cards).
- `cards.ts`: the 40 cards, drawn on one canvas.
- `Scene.tsx`: plinth, ruler, cards, the board (the gallery's model with its printed prices hidden), light, camera and label positions.
- `index.tsx` and `haggler.css`: the page. It reuses the Formula Slug world's `fs-` classes from `global.css`.

Shared files touched: `App.tsx` (worlds map and COLUMN) and `Stage.tsx` (mounts `<Haggler>`). `exhibits.ts` is unchanged; the details line adds "YC AgentPhone Hackathon" in the world itself.

### Camera
It uses `views` (the world camera hook): three shots (wide, table, board), each fitted to the free part of the screen the page measures (`story.frame`).

### Checks so far
- `npm run build`: 0 errors, 0 warnings.
- `deal.ts` swept over every reply sequence in the game: 145 games, all end, it never pays more than its $295 limit.
- Screenshots: desktop 1440×900 and phone 390×844 at `__pace.level` 0, one at level 1 (30 fps), reduced motion, math and details open, the game.
- Not measured: the frame rate on real hardware.
