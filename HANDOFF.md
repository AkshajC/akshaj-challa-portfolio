# Handoff: `scanner-revamp`

## What this branch is for

It rebuilds the scanner world (the first exhibit, the options flow scanner) as a scroll-driven story called "From tape to signal". The story has six chapters and uses the gallery's HD pipeline: PBR metal and glass, HDRI reflections, AgX and soft shadows. It runs on simulated trades only. The method is real (an isolation forest and k-means on simulated data), but no company code, data or screenshots are used. "Simulated data" stays visible throughout.

The branch was made from `main` at 6d59152. It has not been merged or pushed.

## What's done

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

## What's left

- **Frame-rate check:** not run for chapters 4–6. Measure on AC power with Low Power Mode off. Never measure on battery or in Low Power Mode. Target: 60 fps at pace level 0 and a steady 30 at level 1. For reference, chapters 1–3 ran at about 100 fps at 1440×900.
- **Owner review:** he has not yet reviewed the chapter 4–6 screenshots or the live page.
- **Merge:** after his approval, merge into `main`. `main` has since gained the car #96 merge from the Formula Slug work, and a trial merge showed no conflicts.

## Open issues

- **Claims:** the results trays are derived per 100 unusual trades from precision 0.96 and recall 0.87 (87 caught, about 4 false alarms, 13 missed), and the page says so. No true-negative count was published, so the "rightly passed" tray has no number. Don't add one.
- **Write-up wording:** the line was changed so it no longer implies that precision and recall were measured on the same 1,500 labeled trades. That is unknown, so don't claim it.
- **Depth of field:** dropped. At full quality it broke the glass edges and the thin pins into dashes.
- **Minor visuals, worth a look:**
  - In chapter 5 the lit wall's floor reflection shows soft vertical streaks.
  - On a phone, the alert card sits against the left edge.
  - Chapter 3's hint, "Further on, … turn red", appears after the pins are already red at its resting point.
- **Console noise:** three's deprecation warning for `THREE.Clock` comes from the library, not from this code.

## Latest feedback from the owner

> Chapters 1–2 look great. Before 4–6, fix these on scanner-revamp:
> 1. Chapter 3 glass cuts: make them real glass planes that slice THROUGH the pin field … This is the hero moment.
> 2. Raise the contrast of the small grey text (aim for 4.5:1 on black).
> 3. Text shouldn't slide half off-screen during transitions. Fade each chapter's text out and the next in, tied to scroll.
> 4. Chapter 1: crisper, darker reflection under the tape instead of the smeared band.
> Show me new screenshots of chapter 3 and one transition, then continue with 4–6.
> Don't merge or push until I approve the whole thing.

All four fixes are done, and chapters 4–6 are built. He has not given feedback on chapters 4–6 yet.

## Ground rules for whoever continues

- Don't merge or push until the owner approves the whole branch. Ask before any push.
- Commit under the owner's configured git identity, with no co-author or "generated with" lines.
- Don't touch the Formula Slug alcove or car files, the `portfolio-car` worktree, the `formula-slug-96` branch, or their processes.
- Scanner content uses simulated data only, with nothing from the company. Never invent claims.

## Exact next step

Wait for the owner's review of chapters 4–6. Make any changes he asks for. Then, on AC power with Low Power Mode off, run the frame-rate check across chapters 4–6. Once he approves, merge `scanner-revamp` into `main`, and push only after he says to.
