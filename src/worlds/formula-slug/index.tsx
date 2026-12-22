import { useEffect, useRef, useState } from 'react';
import { exhibits } from '../../content/exhibits';
import { motion } from '../../gallery/state';
import { Back } from '../../gallery/WriteUp';
import { drive, phaseWords, restart, seek } from './drive';
import { BUDGET, CAR, EXPLORE, ellipse, GATE, LAPS, type Run, type RunEvent, SENSOR, STANLEY } from './sim';

const exhibit = exhibits.find((e) => e.slug === 'formula-slug')!;
const deg = (r: number) => (r * 180) / Math.PI;
const signed = (v: number, digits: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
const seconds = (t: number) => `${t.toFixed(1)} s`;
const count = new Intl.NumberFormat('en-US');
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** How long the old line takes to fade before the next one fades in, in real seconds. */
const FADE = 0.45;

/** Calls `f` on every frame the page draws, for as long as the world is open. */
function useEachFrame(f: (now: number) => void) {
  const latest = useRef(f);
  latest.current = f;
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      latest.current(now);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** One line of the walkthrough: when in the run it starts (null while that moment has not happened yet) and what it says. */
interface Beat {
  at: (run: Run) => number | null;
  say: (run: Run) => string;
}
const atEvent = (kind: RunEvent['kind'], lap = 0, after = 0) => (run: Run) => {
  const e = run.events.find((e) => e.kind === kind && (kind !== 'lap' || (e.kind === 'lap' && e.lap === lap)));
  return e ? e.t + after : null;
};
/** The story, told one short line at a time, each tied to what the car is doing as it shows. */
const BEATS: Beat[] = [
  { at: () => 0, say: () => 'This car has no driver and no map. It has never seen this track.' },
  { at: () => 5, say: () => 'It only sees cones close ahead, and adds each one to its map.' },
  { at: () => 13, say: () => 'Outlines show where it thinks things are. Rings show how unsure it is.' },
  { at: () => 22, say: () => 'Its sense of its own motion drifts, so its guesses slowly wander.' },
  // A jump here lands a second early, so the map visibly snaps into place under the words.
  { at: atEvent('closing', 0, -1), say: () => 'Back at the start, it recognises the first cones and fixes its whole map.' },
  { at: atEvent('lap', 2, 3.5), say: () => 'Now it knows the track, so it plans the fastest smooth line through it.' },
  { at: atEvent('lap', 2, 9.5), say: () => 'It steers to hold that line, braking only where a corner needs it.' },
  { at: atEvent('lap', 3), say: (run) => `Lap 2 took ${seconds(run.lapTimes[1])}, ${seconds(run.lapTimes[0] - run.lapTimes[1])} quicker than the careful mapping lap.` },
  { at: atEvent('lap', 4), say: (run) => `Each lap it trusts its tyres a little more. Another ${seconds(run.lapTimes[1] - run.lapTimes[2])} off.` },
  { at: atEvent('done'), say: (run) => `From a blank map to a ${seconds(Math.min(...run.lapTimes))} lap, with nobody at the wheel.` },
];

/** The line the run has reached. */
function beatAt(run: Run) {
  let i = 0;
  for (let j = 1; j < BEATS.length; j++) {
    const at = BEATS[j].at(run);
    if (at !== null && at <= run.t + 1e-6) i = j;
  }
  return i;
}

/** Moves the run to where line `j` starts, running ahead until that moment is known if it has not happened yet. */
function goTo(j: number) {
  const beat = BEATS[Math.max(0, Math.min(BEATS.length - 1, j))];
  let at = beat.at(drive.run);
  while (at === null && drive.run.phase !== 'done') {
    drive.run.advance(0.25);
    at = beat.at(drive.run);
  }
  if (at !== null) seek(at + 0.02);
}

/** The line on screen: when the run reaches the next one, the old line fades out and the new one fades in. */
function useNarration() {
  const [line, setLine] = useState({ index: 0, text: BEATS[0].say(drive.run), shown: true });
  const state = useRef({ index: 0, leaving: false, since: 0 });
  useEachFrame((now) => {
    const s = state.current;
    const t = now / 1000;
    const want = beatAt(drive.run);
    if (want !== s.index && !s.leaving) {
      s.leaving = true;
      s.since = t;
      setLine((l) => ({ ...l, shown: false }));
    }
    if (s.leaving && (motion.still || t - s.since > FADE)) {
      const next = beatAt(drive.run);
      s.leaving = false;
      s.index = next;
      setLine({ index: next, text: BEATS[next].say(drive.run), shown: true });
    }
  });
  return line;
}

export default function FormulaSlugWorld() {
  const [playing, setPlaying] = useState(true);
  const [follow, setFollow] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [math, setMath] = useState(false);
  const [more, setMore] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const line = useNarration();
  const out = useRef<Record<string, HTMLElement | null>>({});
  const put = (key: string) => (el: HTMLElement | null) => void (out.current[key] = el);
  const last = useRef({ at: 0, laps: -1, version: -1 });

  // With reduced motion nothing plays by itself: the visitor steps through the lines with Next. Leaving the world starts
  // it again next time, at normal speed.
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    drive.playing = !still;
    drive.speed = 1;
    setPlaying(!still);
    if (import.meta.env.DEV) Object.assign(window, { __drive: drive });
    return () => void ((drive.playing = true), (drive.speed = 1));
  }, []);

  useEachFrame((now) => {
    const run = drive.run;
    const l = last.current;
    if (l.version !== drive.version || l.laps !== run.lapTimes.length) {
      [l.version, l.laps] = [drive.version, run.lapTimes.length];
      setLaps(run.lapTimes.slice());
    }
    if (drive.follow !== follow) setFollow(drive.follow);
    if ((run.phase === 'done') !== done) setDone(run.phase === 'done');
    // The numbers change about fifteen times a second: often enough to feel live, slow enough to read.
    if (now - l.at < 66) return;
    l.at = now;
    const o = out.current;
    const text = (k: string, v: string) => o[k] && o[k]!.textContent !== v && (o[k]!.textContent = v);
    text('lap', run.lap === 0 ? '0' : String(Math.min(run.lap, LAPS)));
    text('phase', phaseWords(run));
    text('cones', count.format(run.ekf.n));
    const current = run.lapTime;
    text('now', run.phase === 'done' ? seconds(Math.min(...run.lapTimes)) : seconds(current));
    text('now-label', run.phase === 'done' ? 'Best lap' : run.lap === 0 ? 'Lap time' : `Lap ${run.lap} so far`);
    const bar = o['now-bar'];
    if (bar) bar.style.setProperty('--w', String(Math.min(1, current / scaleOf(run.lapTimes))));

    if (!math) return;
    const { ekf, car } = run;
    const [xx, xy, yy] = ekf.cov(-1);
    text('x', `${signed(ekf.mu[0], 2)} m ± ${Math.sqrt(xx).toFixed(2)}`);
    text('y', `${signed(ekf.mu[1], 2)} m ± ${Math.sqrt(yy).toFixed(2)}`);
    text('th', `${signed(deg(ekf.mu[2]), 1)}° ± ${deg(Math.sqrt(ekf.headingVar())).toFixed(1)}°`);
    const [ex, ey] = [car.x - ekf.mu[0], car.y - ekf.mu[1]];
    const e95 = ellipse([xx, xy, yy]);
    const d2 = (yy * ex * ex - 2 * xy * ex * ey + xx * ey * ey) / Math.max(xx * yy - xy * xy, 1e-12);
    text('err', `${Math.hypot(ex, ey).toFixed(2)} m from the real pose, ${d2 < 5.991 ? 'inside' : 'outside'} its 95% ellipse (${e95.a.toFixed(2)} × ${e95.b.toFixed(2)} m)`);
    const sc = run.scan;
    text('scan', `${sc.seen} seen: ${sc.matched} matched, ${sc.added} new, ${sc.skipped} skipped`);
    text('totals', `${count.format(run.totals.matched)} matched, ${run.totals.added} new, ${count.format(run.totals.skipped)} skipped`);
    const loop = run.events.find((e) => e.kind === 'loop');
    text('loop', loop?.kind === 'loop' ? `at ${seconds(loop.t)}, pose moved ${loop.pose.toFixed(2)} m, cones up to ${loop.most.toFixed(2)} m` : run.loopFrom ? 'correcting now…' : 'not yet');
    const st = run.steer;
    text('eq', `δ = ${signed(deg(st.psi), 1)}° + atan(${STANLEY.k} × ${signed(st.e, 2)} / (${STANLEY.ks} + ${st.v.toFixed(1)})) = ${signed(deg(st.psi + st.term), 1)}°`);
    text('steer', `${signed(deg(car.steer), 1)}°`);
    text('speed', `${car.v.toFixed(1)} m/s (${Math.round(car.v * 3.6)} km/h), aiming for ${run.target.toFixed(1)}`);
    text('cte', `${Math.round(Math.abs(st.e) * 100)} cm ${Math.abs(st.e) < 0.005 ? 'off' : st.e > 0 ? 'right of' : 'left of'} the ${run.phase === 'racing' || run.phase === 'stopping' ? 'racing line' : 'mapped middle'}`);
    text('accel', `${run.accel >= 0 ? '+' : '−'}${Math.abs(run.accel).toFixed(1)} m/s²`);
    text('grip', run.phase === 'racing' ? `${pct(BUDGET[run.lap - 1])} of the grip` : run.phase === 'mapping' || run.phase === 'grid' ? `exploring at ${EXPLORE} m/s` : 'stopping');
  });

  const play = () => {
    if (done) {
      restart();
      setFollow(false);
      drive.playing = true;
    } else drive.playing = !drive.playing;
    setPlaying(drive.playing);
  };
  const watch = () => {
    drive.follow = !drive.follow;
    setFollow(drive.follow);
  };
  const pace = (v: number) => ((drive.speed = v), setSpeed(v));
  // Opening the math brings it into view, since it sits below the fold on most screens, with its toggle kept at the top.
  const mathRef = useRef<HTMLButtonElement>(null);
  const openMath = () => {
    setMath(!math);
    if (!math) requestAnimationFrame(() => mathRef.current?.scrollIntoView({ block: 'start', behavior: motion.still ? 'instant' : 'smooth' }));
  };
  const scale = scaleOf(laps);
  const best = laps.length > 1 ? laps.length - 1 : -1;
  const n = BEATS.length;

  return (
    <>
      <div className="fs-over">
        <div className="fs-head">
          <h1 tabIndex={-1} data-title>A driverless race car has to map an unknown track, then race it.</h1>
          <p>{exhibit.name} · {exhibit.role}</p>
        </div>
        <div className="fs-story">
          <p className="fs-line" data-shown={line.shown || undefined} aria-live="polite">{line.text}</p>
          <div className="fs-steps">
            <button type="button" className="fs-icon" aria-label="Previous line" disabled={line.index === 0} onClick={() => goTo(beatAt(drive.run) - 1)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
            </button>
            <ol className="fs-dots" aria-label="Lines">
              {BEATS.map((_, j) => (
                <li key={j}>
                  <button type="button" aria-label={`Line ${j + 1} of ${n}`} aria-current={j === line.index ? 'step' : undefined} data-past={j < line.index || undefined} onClick={() => goTo(j)} />
                </li>
              ))}
            </ol>
            <button type="button" className="fs-icon" aria-label="Next line" disabled={line.index === n - 1} onClick={() => goTo(beatAt(drive.run) + 1)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
            </button>
            <button type="button" className="fs-icon fs-play" aria-label={done ? 'Replay' : playing ? 'Pause' : 'Play'} onClick={play}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                {done ? <path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3M4.5 2v3h3" /> : playing ? <path d="M5.5 3.5v9M10.5 3.5v9" /> : <path className="fs-fill" d="M5 3v10l8-5z" />}
              </svg>
            </button>
          </div>
        </div>
        <p className="sim-tag">Simulated run</p>
      </div>

      <div className="fs-panel">
        <Back />
        <div className="fs-stats">
          <div className="fs-stat">
            <span className="fs-label">Lap</span>
            <span className="fs-big"><span ref={put('lap')}>0</span><small> of {LAPS}</small></span>
            <span className="fs-sub" ref={put('phase')}>On the start line</span>
          </div>
          <div className="fs-stat">
            <span className="fs-label">Cones mapped</span>
            <span className="fs-big" ref={put('cones')}>0</span>
            <span className="fs-sub">it has seen so far</span>
          </div>
          <div className="fs-stat fs-wide">
            <span className="fs-label" ref={put('now-label')}>Lap time</span>
            <span className="fs-big" ref={put('now')}>0.0 s</span>
            <ol className="fs-laps" aria-label="Lap times">
              {laps.map((t, i) => (
                <li key={i} data-best={i === best || undefined} style={{ '--w': t / scale } as React.CSSProperties}>
                  <span>Lap {i + 1}</span>
                  <span className="fs-bar" />
                  <span>{seconds(t)}{i > 0 && <b> −{seconds(laps[i - 1] - t)}</b>}</span>
                </li>
              ))}
              {!done && laps.length < LAPS && (
                <li className="fs-now" ref={put('now-bar')} aria-hidden="true">
                  <span>Lap {laps.length + 1}</span>
                  <span className="fs-bar" />
                  <span />
                </li>
              )}
            </ol>
          </div>
        </div>
        <p className="fs-legend"><span className="fs-solid" aria-hidden="true" /> solid = real, <span className="fs-ring" aria-hidden="true" /> outline = what the car thinks</p>
        <div className="fs-tools">
          <button type="button" className="fs-button" aria-pressed={follow} onClick={watch}>Follow the car</button>
        </div>

        <button type="button" ref={mathRef} className="fs-math-toggle" aria-expanded={math} aria-controls="fs-math" onClick={openMath}>
          {math ? 'Hide the math' : 'Show the math'}
        </button>
        <div id="fs-math" className="fs-math" hidden={!math}>
          <section>
            <h3>Where it thinks it is <span>EKF-SLAM</span></h3>
            <dl>
              <dt>x</dt><dd ref={put('x')} />
              <dt>y</dt><dd ref={put('y')} />
              <dt>Heading</dt><dd ref={put('th')} />
            </dl>
            <p ref={put('err')} />
            <p>Loop closure: <span ref={put('loop')} /></p>
            <p className="fs-note"><b>Why not FastSLAM:</b> with under 100 cones the full covariance is cheap, and it is what lets one loop closure move every cone at once. FastSLAM pays off at thousands of landmarks.</p>
          </section>
          <section>
            <h3>Matching cones <span>data association</span></h3>
            <p>Last scan: <span ref={put('scan')} /></p>
            <p>Whole run: <span ref={put('totals')} /></p>
            <p className="fs-note">Same colour and Mahalanobis distance² under {GATE} (99%): a match. Far from every cone: a new one. In between: skipped.</p>
          </section>
          <section>
            <h3>Steering <span>Stanley</span></h3>
            <p className="fs-eq">δ = ψ + atan(k·e / (kₛ + v))</p>
            <p className="fs-eq fs-live" ref={put('eq')} />
            <p className="fs-note">ψ: line heading minus car heading. e: front axle's offset right of the line. k = {STANLEY.k}, kₛ = {STANLEY.ks} m/s.</p>
            <dl>
              <dt>Wheels</dt><dd ref={put('steer')} />
              <dt>Speed</dt><dd ref={put('speed')} />
              <dt>Cross-track</dt><dd ref={put('cte')} />
              <dt>Speed loop</dt><dd><span ref={put('accel')} /> · <span ref={put('grip')} /></dd>
            </dl>
            <p className="fs-note"><b>Why not MPC:</b> one closed-form line, microseconds a step, and the planned line and speeds already look ahead. The cost: it corrects errors rather than anticipating them. Speed is a PI loop with anti-windup.</p>
          </section>
          <section>
            <h3>Racing line <span>minimum curvature</span></h3>
            <p className="fs-note">Least squared curvature between the mapped edges (projected Gauss–Seidel), 0.5 m clear of the cones. Speed v = √(a/κ), limited by braking and acceleration. Laps 2 to 4 use {BUDGET.slice(1).map(pct).join(', ')} of the grip.</p>
          </section>
          <section>
            <h3>What is simulated</h3>
            <p className="fs-note">My own TypeScript sim, not Formula Slug's code, data or lap times. Invented {Math.round(drive.run.track.length)} m track; kinematic bicycle model with a wheelbase of about {CAR.wheelbase} m (estimated) and a grip limit; a {SENSOR.range} m cone detector at {1 / SENSOR.every} Hz with noise and misses; drifting odometry.</p>
          </section>
          <section className="fs-pace">
            <h3>Run speed</h3>
            <div className="fs-tools">
              {[1, 2, 4].map((v) => (
                <button key={v} type="button" className="fs-button" aria-pressed={speed === v} onClick={() => pace(v)}>×{v}</button>
              ))}
            </div>
          </section>
        </div>

        <div className="fs-real">
          <p>
            {exhibit.summary}{' '}
            <button type="button" className="fs-more" aria-expanded={more} aria-controls="fs-more" onClick={() => setMore(!more)}>Details</button>
          </p>
          <div id="fs-more" hidden={!more}>
            <ul>{exhibit.points.map((p) => <li key={p}>{p}</li>)}</ul>
            {exhibit.links.map((l) => <a key={l.href} className="link" href={l.href}>{l.label}</a>)}
          </div>
        </div>
      </div>
    </>
  );
}

/** The lap bars are drawn against the mapping lap, the slowest, so every racing lap's bar is visibly shorter. */
function scaleOf(laps: number[]) {
  return Math.max(laps[0] ?? 40, 1);
}
