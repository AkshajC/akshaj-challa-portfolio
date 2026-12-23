import { useEffect, useRef, useState } from 'react';
import { exhibits } from '../../content/exhibits';
import { isTall, motion, pace } from '../../gallery/state';
import { Back } from '../../gallery/WriteUp';
import { AUTON, FIELD, type Point } from './field';
import { beatAt, beats, length, type Mode, publish, replay, rerun, resetPath, ringsBy, run, useView } from './run';
import './vex.css';

const exhibit = exhibits.find((e) => e.slug === 'vex')!;
const one = (v: number) => v.toFixed(1);
const MODES: [Mode, string][] = [['pursuit', 'Pure pursuit'], ['naive', 'Turn, then drive'], ['both', 'Both']];


/** Keeps a dragged waypoint on the blue side of the field, inside the walls and clear of the ladder. */
function keep([x, y]: Point): Point {
  const m = FIELD - 9;
  x = Math.min(m, Math.max(9, x));
  y = Math.min(m, Math.max(-m, y));
  const reach = Math.abs(x) + Math.abs(y);
  if (reach < 34) {
    const k = (34 - reach) / 2;
    [x, y] = [x + k, y + Math.sign(y || 1) * k];
  }
  return [x, y];
}

export default function VexWorld() {
  const area = useRef<HTMLDivElement>(null);
  const still = motion.still;

  // Reduced motion: nothing plays by itself. The scene rests on the moment that shows the idea, and the steps move between moments.
  useEffect(() => {
    if (import.meta.env.DEV) {
      Object.assign(window, { __run: run, __pace: pace });
      const q = new URLSearchParams(location.search);
      if (q.has('at')) [run.t, run.playing] = [Number(q.get('at')), false];
      if (q.has('mode')) run.mode = q.get('mode') as Mode;
      if (q.has('math')) document.documentElement.dataset.vexMath = '1';
    }
    if (still) {
      // One robot, so the resting picture is clear; the other modes are a press away.
      run.mode = 'pursuit';
      run.playing = false;
      const list = beats();
      run.t = list[Math.min(3, list.length - 1)].t + 0.4;
    }
    publish();
  }, [still]);

  // Over the scene: point at a waypoint, drag it, and the run is worked out again.
  useEffect(() => {
    const el = area.current!;
    let frame = 0;
    const nearest = (cx: number, cy: number) => {
      const p = run.pick?.(cx, cy);
      if (!p) return null;
      let best: [number, number] | null = null, d = 6;
      run.legs.forEach((leg, li) =>
        leg.points.forEach((q, pi) => {
          if (pi === 0 || pi === leg.points.length - 1) return;
          const e = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (e < d) [best, d] = [[li, pi], e];
        }),
      );
      return best;
    };
    const move = (e: PointerEvent) => {
      if (run.drag) {
        const p = run.pick?.(e.clientX, e.clientY);
        if (!p) return;
        const [li, pi] = run.drag;
        run.legs[li].points[pi] = keep(p);
        if (!frame) frame = requestAnimationFrame(() => ((frame = 0), rerun()));
        return;
      }
      run.hover = nearest(e.clientX, e.clientY);
      el.dataset.over = run.hover ? '1' : '';
    };
    const down = (e: PointerEvent) => {
      const hit = nearest(e.clientX, e.clientY);
      if (!hit) return;
      run.drag = hit;
      run.playing = false;
      el.setPointerCapture(e.pointerId);
      el.dataset.drag = '1';
      publish();
    };
    const up = () => {
      if (!run.drag) return;
      run.drag = null;
      el.dataset.drag = '';
      rerun();
      if (!still) replay();
    };
    const leave = () => ((run.hover = null), (el.dataset.over = ''));
    const on = { pointermove: move, pointerdown: down, pointerup: up, pointercancel: up, pointerleave: leave };
    for (const [n, f] of Object.entries(on)) el.addEventListener(n, f as EventListener);
    return () => {
      cancelAnimationFrame(frame);
      for (const [n, f] of Object.entries(on)) el.removeEventListener(n, f as EventListener);
    };
  }, [still]);

  const [tall, setTall] = useState(false);
  useEffect(() => {
    const fit = () => setTall(isTall(innerWidth, innerHeight));
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);

  const [more, setMore] = useState(false);

  return (
    <>
      <div ref={area} className="area vex-area" />
      <div className="fs-over vex-over">
        <div className="fs-head">
          <h1 tabIndex={-1} data-title>A robot plans its own route and follows it smoothly, with no driver.</h1>
          <p>{exhibit.name} · {exhibit.role}</p>
        </div>
        <Labels />
        <Walkthrough />
        <p className="sim-tag">Simulated run<Slow /></p>
        {!tall && <Clip />}
      </div>
      <div className="vex-column">
        <Back />
        <p className="vex-tag">Pure pursuit is what our real autonomous code uses; this is a simulation of it.</p>
        <Modes />
        <Numbers />
        <Controls />
        <MathPanel />
        {tall && <Clip />}
        <div className="fs-real">
          <p>
            {exhibit.summary}{' '}
            <button type="button" className="fs-more" aria-expanded={more} aria-controls="vex-more" onClick={() => setMore(!more)}>Details</button>
          </p>
          <div id="vex-more" hidden={!more}>
            <ul>{exhibit.points.map((p) => <li key={p}>{p}</li>)}<li>{exhibit.dates}</li></ul>
          </div>
        </div>
      </div>
    </>
  );
}

function Modes() {
  const mode = useView((v) => v.mode);
  return (
    <div className="steps vex-modes" role="group" aria-label="Which way to drive">
      {MODES.map(([m, label]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => ((run.mode = m), replay())}>{label}</button>
      ))}
    </div>
  );
}

/** The payoff, in three rows anyone can read. */
function Numbers() {
  useView((v) => v.version);
  const { pursuit: p, naive: n } = run.result;
  const rows: [string, string, string][] = [
    ['Time to finish', `${one(p.time)} s`, `${one(n.time)} s`],
    [`Rings by ${AUTON} s`, `${ringsBy(p)}`, `${ringsBy(n)}`],
    ['Times it stops', `${p.stops}`, `${n.stops}`],
  ];
  return (
    <table className="vex-numbers">
      <caption className="sr-only">Pure pursuit against turn, then drive, in this simulation</caption>
      <thead>
        <tr><td /><th scope="col">Pure pursuit</th><th scope="col">Turn, then drive</th></tr>
      </thead>
      <tbody>
        {rows.map(([label, a, b]) => (
          <tr key={label}><th scope="row">{label}</th><td className="big">{a}</td><td>{b}</td></tr>
        ))}
      </tbody>
      <tfoot>
        <tr><td colSpan={3}>{n.time > AUTON ? `Autonomous lasts ${AUTON} s, so turn, then drive runs out of time.` : `Autonomous lasts ${AUTON} s.`} Same top speed and acceleration for both.</td></tr>
      </tfoot>
    </table>
  );
}

function Controls() {
  const { lookahead, speed } = useView((v) => v);
  const set = (k: 'lookahead' | 'speed', v: number) => ((run[k] = v), rerun(), replay());
  return (
    <div className="vex-controls">
      <label className="vex-slider">
        <span>Lookahead <output>{lookahead} in</output></span>
        <input type="range" min={5} max={32} step={1} value={lookahead} onChange={(e) => set('lookahead', Number(e.target.value))} />
        <span className="hint"><span>Short: wobbly</span><span>Long: cuts corners</span></span>
      </label>
      <label className="vex-slider">
        <span>Top speed <output>{speed} in/s</output></span>
        <input type="range" min={25} max={75} step={5} value={speed} onChange={(e) => set('speed', Number(e.target.value))} />
      </label>
      <div className="vex-buttons">
        <button type="button" className="vex-button" onClick={replay}>Replay</button>
        <button type="button" className="vex-button quietish" onClick={resetPath}>Reset the route</button>
      </div>
      <p className="hint"><span className="by-mouse">Drag the white rings on the floor to change the route.</span><span className="by-touch">Drag the white rings on the floor to change the route.</span></p>
    </div>
  );
}

/** The walkthrough: one line at a time, in and out with the run, with back, dots, next and pause (as in the Formula Slug world). */
function Walkthrough() {
  const { beat, playing, mode, version } = useView((v) => v);
  const line = useRef<HTMLParagraphElement>(null);
  const [list, setList] = useState(beats);
  useEffect(() => setList(beats()), [mode, version]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = line.current;
      if (!el) return;
      // Out just before the next line comes in; while the run rests, the line stays.
      const i = beatAt(list, run.t);
      const end = list[i + 1]?.t ?? Infinity;
      const shown = motion.still || !run.playing || (end - run.t) / Math.max(run.rate, 0.05) > 0.4;
      if (shown !== (el.dataset.shown === '')) shown ? (el.dataset.shown = '') : delete el.dataset.shown;
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [list]);
  const go = (i: number) => {
    const k = Math.max(0, Math.min(list.length - 1, i));
    run.t = Math.min(length(), list[k].t + 0.02);
    if (motion.still) run.playing = false;
    publish(k);
  };
  const ended = run.t >= length() - 1e-3;
  const play = () => (ended ? replay() : ((run.playing = !run.playing), publish()));
  return (
    <div className="fs-story vex-story">
      <p ref={line} key={`${beat}:${mode}`} className="fs-line" aria-live="polite">{list[beat]?.text}</p>
      <div className="fs-steps">
        <button type="button" className="fs-icon" aria-label="Previous line" disabled={beat === 0} onClick={() => go(beat - 1)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
        </button>
        <ol className="fs-dots" aria-label="Lines">
          {list.map((_, i) => (
            <li key={i}><button type="button" aria-label={`Line ${i + 1} of ${list.length}`} aria-current={i === beat ? 'step' : undefined} data-past={i < beat || undefined} onClick={() => go(i)} /></li>
          ))}
        </ol>
        <button type="button" className="fs-icon" aria-label="Next line" disabled={beat >= list.length - 1} onClick={() => go(beat + 1)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
        </button>
        <button type="button" className="fs-icon fs-play" aria-label={ended ? 'Replay' : playing ? 'Pause' : 'Play'} onClick={play}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            {ended ? <path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3M4.5 2v3h3" /> : playing ? <path d="M5.5 3.5v9M10.5 3.5v9" /> : <path className="fs-fill" d="M5 3v10l8-5z" />}
          </svg>
        </button>
      </div>
    </div>
  );
}

/** Says when the run is slowed so each line can be read. */
function Slow() {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const rate = run.rate;
      const text = run.playing && rate < 0.95 ? ` · slowed to ${rate < 0.3 ? 'about a quarter' : rate < 0.6 ? 'about half' : 'a little under full'} speed so each line can be read` : '';
      if (text !== shown && el.current) el.current.textContent = shown = text;
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <span ref={el} className="vex-slow" />;
}

/** Quiet labels in the scene, while the walkthrough is about them. */
function Labels() {
  const refs = useRef<(HTMLParagraphElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const math = document.documentElement.dataset.vexMath === '1';
      const head = document.querySelector('.vex-over .fs-head')?.getBoundingClientRect().bottom ?? 0;
      refs.current.forEach((el, k) => {
        const m = run.marks[k];
        if (!el) return;
        // Kept inside the window, and left out rather than laid over the headline.
        const [w, h] = [el.offsetWidth, el.offsetHeight];
        const box = el.offsetParent?.getBoundingClientRect();
        const x = m ? Math.min(Math.max(m.x, w / 2 + 8), innerWidth - (box?.left ?? 0) - w / 2 - 8) : 0;
        const clear = m ? m.y - h - 10 + (box?.top ?? 0) > head : false;
        const show = m && clear ? Math.max(m.show, math ? 1 : 0) : 0;
        el.style.opacity = show.toFixed(2);
        if (!m || show < 0.01) return;
        el.style.translate = `${x.toFixed(1)}px ${m.y.toFixed(1)}px`;
      });
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="marks" aria-hidden="true">
      {['Lookahead circle', 'Goal point'].map((t, k) => (
        <p key={t} ref={(el) => void (refs.current[k] = el)} className={`mark vex-mark${k ? ' red' : ''}`}><b>{t}</b></p>
      ))}
    </div>
  );
}

/** The numbers behind the steering, live. Closed until asked for. */
function MathPanel() {
  const [open, setOpen] = useState(() => import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('math'));
  const out = useRef<Record<string, HTMLElement | null>>({});
  const bars = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    document.documentElement.dataset.vexMath = open ? '1' : '';
    if (!open) return;
    let raf = 0;
    const put = (k: string, v: string) => {
      const el = out.current[k];
      if (el && el.textContent !== v) el.textContent = v;
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const f = run.now;
      if (!f) return;
      const L = run.lookahead;
      const pursuit = run.mode !== 'naive' && Number.isFinite(f.gx);
      put('L', `${L} in`);
      put('x', pursuit ? `${one(f.lx)} in` : '–');
      put('y', pursuit ? `${one(f.ly)} in` : '–');
      put('k', pursuit ? `2 × ${one(f.lx)} ÷ ${L}² = ${f.curvature.toFixed(3)} per in` : '–');
      put('r', pursuit ? (Math.abs(f.curvature) < 1e-3 ? 'straight' : `${Math.round(1 / Math.abs(f.curvature))} in, to the ${f.curvature > 0 ? 'left' : 'right'}`) : '–');
      put('left', `${Math.round(f.left)} in/s`);
      put('right', `${Math.round(f.right)} in/s`);
      put('cte', pursuit ? `${one(Math.abs(f.offPath))} in` : '–');
      put('he', pursuit ? `${one(Math.abs((f.offHeading * 180) / Math.PI))}°` : '–');
      const top = run.speed;
      [f.left, f.right].forEach((v, k) => {
        const b = bars.current[k];
        if (b) b.style.setProperty('--v', (Math.max(-1, Math.min(1, v / top))).toFixed(3));
      });
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [open]);
  const o = (k: string) => (el: HTMLElement | null) => void (out.current[k] = el);
  return (
    <div className="vex-math">
      <button type="button" className="quiet" aria-expanded={open} aria-controls="vex-math" onClick={() => setOpen(!open)}>
        {open ? 'Hide the math' : 'Show the math'}
      </button>
      {open && (
        <div id="vex-math" className="vex-math-body">
          <dl>
            <dt>Lookahead distance, L</dt><dd ref={o('L')} />
            <dt>Goal point, sideways (x, + is left)</dt><dd ref={o('x')} />
            <dt>Goal point, ahead (y)</dt><dd ref={o('y')} />
            <dt>Curvature, κ = 2x ÷ L²</dt><dd ref={o('k')} />
            <dt>Turning radius, 1 ÷ κ</dt><dd ref={o('r')} />
            <dt>Off the path (cross-track error)</dt><dd ref={o('cte')} />
            <dt>Off the path’s direction (heading error)</dt><dd ref={o('he')} />
          </dl>
          <div className="vex-wheels">
            <p>Left wheels <span ref={o('left')} /></p>
            <span className="vex-bar" ref={(el) => void (bars.current[0] = el)} />
            <p>Right wheels <span ref={o('right')} /></p>
            <span className="vex-bar" ref={(el) => void (bars.current[1] = el)} />
          </div>
          <p className="hint">
            The goal point is where a circle of radius L around the robot crosses the path. The arc through the robot and that
            point, leaving the way the robot faces, has curvature 2x ÷ L². Each side’s wheels then run at v × (1 ∓ κ × W ÷ 2), with W the
            11.4 in between Ranger’s left and right wheels, measured on its 3D model. Speed slows where the path bends, and both versions share the same top
            speed and acceleration. The motors here answer a little late, as real ones do, which is what makes a short lookahead wobble.
          </p>
        </div>
      )}
    </div>
  );
}

/** The real robot: a few seconds of Ranger 2.0 in a skills run. */
function Clip() {
  const still = motion.still;
  return (
    <figure className="vex-clip">
      <video src="/vex/ranger-skills.mp4" poster="/vex/ranger-skills.jpg" muted loop playsInline autoPlay={!still} controls={still} preload="metadata" />
      <figcaption>The real robot, in a skills run</figcaption>
    </figure>
  );
}
