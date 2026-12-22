import { useEffect, useRef, useState } from 'react';
import { bySlug, exhibits } from '../../content/exhibits';
import { pace } from '../../gallery/state';
import { Back } from '../../gallery/WriteUp';
import { CAP, edges, MUD_COST, WALL } from './maze';
import { back, jump, newMaze, next, paint, pause, race, release, restart, SIZES, setSize, setTool, strokeFrom, useRace } from './race';
import { BEATS, WAITING_LINE } from './walkthrough';
import './usaco.css';

const exhibit = exhibits[bySlug('usaco')];
const count = new Intl.NumberFormat('en-US');
const SIZE_NAMES = ['Small', 'Medium', 'Large'];

export default function UsacoWorld() {
  const stage = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const nums = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLElement>(null);
  const [math, setMath] = useState(false);

  // For the screenshot checks while building, the race can be read from the page.
  useEffect(() => void (import.meta.env.DEV && Object.assign(window, { __race: race, __pace: pace })), []);

  // The cube has the stage to itself as it arrives; the headline comes up as it settles into the boards.
  useEffect(() => {
    let raf = 0;
    let shown = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = Math.min(1, Math.max(0, (race.open - 0.6) / 0.5)).toFixed(3);
      if (v !== shown && head.current) head.current.style.opacity = shown = v;
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  // The boards fit the part of the scene the words leave free: below the headline and the board names, above the numbers.
  useEffect(() => {
    const measure = () => {
      const s = stage.current?.getBoundingClientRect();
      const h = head.current?.getBoundingClientRect();
      const n = nums.current?.getBoundingClientRect();
      if (!s || !h || !n) return;
      const label = innerWidth < 640 ? 38 : 44;
      const side = innerWidth < 640 ? 12 : 28;
      race.frame = { l: s.left + side, r: s.right - side, t: h.bottom + label, b: n.top - (innerWidth < 640 ? 10 : 18) };
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const el of [stage.current, head.current, nums.current]) if (el) watch.observe(el);
    addEventListener('resize', measure);
    return () => (watch.disconnect(), removeEventListener('resize', measure), void (race.frame = null));
  }, []);

  // Drawing on the boards: a stroke paints the tool's ground, or clears it if it began on that ground already.
  useEffect(() => {
    const el = area.current!;
    let stroke: { to: number; last: number } | null = null;
    const n = () => race.maze.n;
    /** Every square on the straight line between two, so a quick stroke leaves no gaps. */
    const between = (a: number, b: number) => {
      let [x0, z0] = [a % n(), Math.floor(a / n())];
      const [x1, z1] = [b % n(), Math.floor(b / n())];
      const [dx, dz] = [Math.abs(x1 - x0), -Math.abs(z1 - z0)];
      const [sx, sz] = [x0 < x1 ? 1 : -1, z0 < z1 ? 1 : -1];
      let err = dx + dz;
      const out: number[] = [];
      for (;;) {
        out.push(z0 * n() + x0);
        if (x0 === x1 && z0 === z1) return out;
        const e2 = 2 * err;
        if (e2 >= dz) (err += dz), (x0 += sx);
        if (e2 <= dx) (err += dx), (z0 += sz);
      }
    };
    const move = (e: PointerEvent) => {
      const hit = race.pick?.(e.clientX, e.clientY) ?? null;
      el.dataset.over = hit ? 'board' : '';
      if (!stroke) return void (race.hover = e.pointerType === 'mouse' && hit ? hit.cell : -1);
      if (!hit || hit.cell === stroke.last) return;
      for (const k of between(stroke.last, hit.cell)) paint(k, stroke.to);
      stroke.last = race.hover = hit.cell;
    };
    const down = (e: PointerEvent) => {
      const hit = race.pick?.(e.clientX, e.clientY) ?? null;
      if (!hit) return;
      stroke = { to: strokeFrom(hit.cell), last: hit.cell };
      paint(hit.cell, stroke.to);
      el.setPointerCapture(e.pointerId);
    };
    const up = () => void (stroke && ((stroke = null), release()));
    const leave = () => void (race.hover = -1);
    const wheel = (e: WheelEvent) => column.current?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 32 : 1), behavior: 'instant' });
    const on = { pointermove: move, pointerdown: down, pointerup: up, pointercancel: up, pointerleave: leave, wheel };
    for (const [k, f] of Object.entries(on)) el.addEventListener(k, f as EventListener, { passive: true });
    return () => {
      race.hover = -1;
      for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f as EventListener);
    };
  }, []);

  return (
    <>
      <article ref={column} className="writeup usaco-col">
        <Back />
        <h1 tabIndex={-1} data-title>{exhibit.name}</h1>
        <Tools />
        <p className="usaco-details">{exhibit.role} · Platinum · {exhibit.dates.replace(' to ', '–')}</p>
      </article>

      <div ref={stage} className="usaco-stage">
        <div ref={area} className="area usaco-area" />
        <div ref={head} className="usaco-head">
          <h2 className="usaco-headline">Two ways through the same maze. Reaching Platinum meant mastering the fast one.</h2>
          <Narration />
        </div>
        <Labels />
        <div ref={nums} className="usaco-foot">
          <Numbers />
          <button type="button" className="usaco-math-toggle" aria-expanded={math} aria-controls="usaco-math" onClick={() => setMath(!math)}>
            {math ? 'Hide the math' : 'Show the math'}
          </button>
        </div>
        <MathPanel open={math} onClose={() => setMath(false)} />
      </div>
    </>
  );
}

/** Choosing what to draw, the size of the maze, a new maze, and another race. */
function Tools() {
  const tool = useRace((r) => r.tool);
  const n = useRace((r) => r.n);
  return (
    <section className="usaco-tools" aria-label="Change the maze">
      <h2>Try it</h2>
      <div className="usaco-row">
        <span className="usaco-row-name" id="usaco-draw">Draw</span>
        <div className="steps usaco-steps" role="group" aria-labelledby="usaco-draw">
          <button type="button" aria-pressed={tool === 'wall'} onClick={() => setTool('wall')}>Walls</button>
          <button type="button" aria-pressed={tool === 'mud'} onClick={() => setTool('mud')}>Mud</button>
        </div>
      </div>
      <div className="usaco-row">
        <span className="usaco-row-name" id="usaco-size">Size</span>
        <div className="steps usaco-steps three" role="group" aria-labelledby="usaco-size">
          {SIZES.map((s, i) => (
            <button key={s} type="button" aria-pressed={n === s} onClick={() => setSize(s)}>
              {SIZE_NAMES[i]}<span className="usaco-dim">{s} × {s}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="usaco-actions">
        <button type="button" className="quiet" onClick={newMaze}>New maze</button>
        <button type="button" className="quiet" onClick={() => restart()}>Watch again</button>
      </div>
    </section>
  );
}

/**
 * The walkthrough: one short line at a time, tied to what the boards are doing. The old line fades out as the next comes
 * in. Dots show where it is; back, next and the dots replay or skip ahead, and pause holds the boards and the words.
 */
function Narration() {
  const r = useRace((x) => x);
  const waiting = r.phase === 'waiting';
  const line = waiting ? WAITING_LINE : BEATS[r.beat].say(r);
  const [lines, setLines] = useState({ now: line, was: '', n: 0 });
  if (line !== lines.now) setLines({ now: line, was: lines.now, n: lines.n + 1 });

  // The line showing fills its dot as it holds.
  const dots = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const hold = BEATS[race.beat].hold;
      const p = race.still || !Number.isFinite(hold) ? 1 : Math.min(1, race.t / hold);
      const v = `${race.beat}:${p.toFixed(3)}`;
      if (v === shown) return;
      shown = v;
      dots.current?.querySelectorAll('button').forEach((b, i) => b.style.setProperty('--p', i === race.beat ? p.toFixed(3) : ''));
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  const steer = r.phase !== 'intro' && !waiting;
  const last = BEATS.length - 1;
  return (
    <>
      <p className="usaco-say" aria-live="polite">
        {lines.was && <span key={`was${lines.n}`} className="out" aria-hidden="true">{lines.was}</span>}
        <span key={`now${lines.n}`} className="in">{lines.now}</span>
      </p>
      <div className="usaco-tour" role="group" aria-label="Walkthrough" data-off={steer ? undefined : ''}>
        <button type="button" aria-label="Previous line" disabled={!steer || r.beat === 0} onClick={back}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
        </button>
        <ol ref={dots} className="usaco-dots">
          {BEATS.map((_, i) => (
            <li key={i}>
              <button type="button" aria-label={`Line ${i + 1} of ${BEATS.length}`} aria-current={i === r.beat ? 'step' : undefined}
                data-past={i < r.beat || undefined} disabled={!steer} onClick={() => jump(i)} />
            </li>
          ))}
        </ol>
        <button type="button" aria-label="Next line" disabled={!steer || r.beat === last} onClick={next}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
        </button>
        {!r.still && (
          <button type="button" aria-label={r.paused ? 'Play' : 'Pause'} disabled={!steer || r.beat === last} onClick={() => pause()}>
            {r.paused || r.beat === last
              ? <svg viewBox="0 0 16 16" aria-hidden="true"><path className="fill" d="M5 3.2v9.6L12.6 8z" /></svg>
              : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5v9M10.5 3.5v9" /></svg>}
          </button>
        )}
      </div>
    </>
  );
}

/** The two boards' names, placed each frame where the scene says. */
function Labels() {
  const refs = useRef<(HTMLParagraphElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      race.labels.forEach((l, i) => {
        const el = refs.current[i];
        if (!el) return;
        el.style.opacity = l.show.toFixed(3);
        el.style.translate = `${l.x.toFixed(1)}px ${(l.y - el.offsetHeight - 6).toFixed(1)}px`;
      });
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="usaco-labels" aria-hidden="true">
      <p ref={(el) => void (refs.current[0] = el)} className="usaco-label slow">Try every route</p>
      <p ref={(el) => void (refs.current[1] = el)} className="usaco-label fast">Closest first</p>
    </div>
  );
}

/** The big numbers, written straight to the page each frame while they climb. */
function Numbers() {
  const naive = useRef<HTMLElement>(null);
  const smart = useRef<HTMLElement>(null);
  const times = useRef<HTMLElement>(null);
  const capped = useRace((r) => r.capped);
  useEffect(() => {
    let raf = 0;
    const shown = ['', '', ''];
    const write = (k: number, el: HTMLElement | null, text: string) => void (el && text !== shown[k] && (el.textContent = shown[k] = text));
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const quiet = race.phase === 'intro' || race.phase === 'waiting';
      const v = race.naive;
      const s = race.smart;
      write(0, naive.current, quiet ? '0' : v.capped ? `${count.format(CAP)}+` : count.format(v.steps));
      write(1, smart.current, quiet ? '0' : count.format(s.steps));
      write(2, times.current, quiet || !s.finished ? '–' : `${count.format(Math.round(v.steps / Math.max(1, s.steps)))}×`);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <dl className="usaco-nums">
      <div><dt>steps, trying every route</dt><dd ref={naive} className="slow">0</dd></div>
      <div><dt>steps, closest first</dt><dd ref={smart} className="fast">0</dd></div>
      <div><dt>times less work{capped ? ', at least' : ''}</dt><dd ref={times}>–</dd></div>
    </dl>
  );
}

/** Everything technical, one click away. */
function MathPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const version = useRace((r) => r.version);
  const n = useRace((r) => r.n);
  void version;
  const cells = race.maze.cells;
  let open_ = 0;
  for (let k = 0; k < n * n; k++) if (cells[k] !== WALL) open_++;
  const e = edges(race.maze);
  const bound = Math.round((open_ + e) * Math.log2(Math.max(2, open_)));
  return (
    <section id="usaco-math" className="usaco-math" data-open={open || undefined} aria-label="The math" hidden={!open}>
      <div className="usaco-math-top">
        <h2>The math</h2>
        <button type="button" className="quiet" onClick={onClose}>Close</button>
      </div>
      <p>This maze: <b>V = {count.format(open_)}</b> open squares, <b>E = {count.format(e)}</b> moves between them. Entering open ground costs 1, mud {MUD_COST}.</p>
      <h3>Left: brute force</h3>
      <p>A depth-first search over every simple path, keeping the cheapest. The number of simple paths grows exponentially with the grid’s area, so the work does too. It stops at {count.format(CAP)} steps.</p>
      <h3>Right: Dijkstra’s algorithm</h3>
      <ol>
        <li>dist[start] = 0; every other square starts at ∞.</li>
        <li>Take the unfinished square u with the smallest dist. It is now final.</li>
        <li>For each open neighbour v: dist[v] = min(dist[v], dist[u] + cost(v)).</li>
        <li>Stop when the exit is final.</li>
      </ol>
      <p>Costs are never negative, so the closest unfinished square can’t get any closer later. With a binary heap: O((V + E) log V), here about {count.format(bound)} basic operations.</p>
      <h3>Why not breadth-first search?</h3>
      <p>If every square cost 1, a plain queue would do, in O(V + E). Mud makes costs unequal, and that calls for the priority queue.</p>
      <h3>Counting steps</h3>
      <p>One step is one square visited: walked onto on the left, made final on the right. Each also checks up to four neighbours; a heap push or pop adds about log₂ V.</p>
      <h3>Where it sits in USACO</h3>
      <p>Four divisions: Bronze, Silver, Gold, Platinum. Platinum problems combine several ideas like this one.</p>
      <h3>Dijkstra in C++, written for this page</h3>
      <pre><code>{CODE}</code></pre>
    </section>
  );
}

const CODE = `// grid: '#' wall, '~' mud (cost 5), '.' open (cost 1)
using T = tuple<long long, int, int>;
vector<vector<long long>> dist(n,
    vector<long long>(n, LLONG_MAX));
priority_queue<T, vector<T>, greater<T>> pq;
dist[0][0] = 0;
pq.push({0, 0, 0});
int dr[] = {1, -1, 0, 0}, dc[] = {0, 0, 1, -1};
while (!pq.empty()) {
    auto [d, r, c] = pq.top(); pq.pop();
    if (d > dist[r][c]) continue;      // outdated entry
    if (r == n - 1 && c == n - 1) break;  // exit final
    for (int k = 0; k < 4; k++) {
        int nr = r + dr[k], nc = c + dc[k];
        if (nr < 0 || nc < 0) continue;
        if (nr >= n || nc >= n) continue;
        if (grid[nr][nc] == '#') continue;
        long long nd = d + (grid[nr][nc] == '~' ? 5 : 1);
        if (nd < dist[nr][nc]) {
            dist[nr][nc] = nd;
            pq.push({nd, nr, nc});
        }
    }
}`;
