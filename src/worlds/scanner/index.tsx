import { useEffect, useRef, useState } from 'react';
import { exhibits } from '../../content/exhibits';
import { pace } from '../../gallery/state';
import { Back, Details } from '../../gallery/WriteUp';
import { MARKS, RESULTS } from './Alert';
import { cuts, DAYS, DEPTH, FLAGGED, GROUP, GROUPS, MONEYNESS, N, PLANTED, PLANTED_TOTAL, PREMIUM, rows, TIME, TYPICAL, VOL_OI } from './layout';
import { smooth, STOPS, story, subject, useReadout } from './story';

const exhibit = exhibits[0];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 3 });
const count = new Intl.NumberFormat('en-US');
const ratio = (v: number) => (v >= 10 ? Math.round(v) : v.toFixed(v < 1 ? 2 : 1));
const clockTime = (day: number) =>
  new Date(2000, 0, 1, 9, 30 + Math.floor(day * 390)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const cutsOf = (v: number) => v.toFixed(1);

/** Says a cut in words, for example "Keep trades above $37,900". */
function sayCut({ axis, at, keepBelow }: (typeof cuts.odd.steps)[number]) {
  const side = keepBelow ? 'below' : 'above';
  if (axis === 0) return `Keep trades ${side} ${money.format(10 ** at)}`;
  if (axis === 1) return `Keep volume ${side} ${ratio(10 ** at)}x open interest`;
  const pct = Math.round(at * 100);
  return `Keep strikes ${side} ${Math.abs(pct)}% ${pct < 0 ? 'under' : 'over'} the share price`;
}

/** The cuts chapter is this many screens long, so each cut gets its own stretch of scrolling; the alert has three beats. */
const LONG = 3;
const ALERT_LONG = 3;
/** Where a stop falls within its chapter, as a share of the chapter's height. */
const stopsIn = (at: number) => STOPS.filter((p) => p > at && p < at + 1).map((p) => `${((p - at) * 100).toFixed(2)}%`);

/** The four k-means groups, in words: what sets each apart, from the simulated day. */
const GROUP_NAMES = ['Above the price, a month out', 'At the price, a month out', 'Expiring within two weeks', 'Large, far above the price, heavy volume'];
/** The same, short enough to sit side by side on a phone. */
const GROUP_SHORT = ['Above the price', 'At the price', 'Expiring soon', 'Large, far out'];

/** What a threshold of `t` cuts flags on the simulated day, scored against the trades planted as unusual. */
function score(t: number) {
  let [flagged, caught] = [0, 0];
  for (const r of rows) if (r[DEPTH] <= t + 1e-6) [flagged, caught] = [flagged + 1, caught + (r[PLANTED] ? 1 : 0)];
  return { flagged, caught, wrong: flagged - caught };
}

export default function ScannerWorld() {
  const column = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);

  // For the screenshot checks while building, the story can be read from the page.
  useEffect(() => void (import.meta.env.DEV && Object.assign(window, { __story: story, __pace: pace })), []);

  // The column's scroll sets the story's place: each chapter's start is its whole number, and between them it is the share scrolled.
  useEffect(() => {
    const el = column.current!;
    const world = el.closest('.world');
    const read = () => {
      const sections = [...el.querySelectorAll<HTMLElement>('[data-at]')];
      const y = el.scrollTop;
      const at = (s: HTMLElement) => Number(s.dataset.at);
      let p = at(sections.at(-1)!);
      for (let i = 0; i < sections.length - 1; i++) {
        // A long chapter has done its work once its last screen is in view; after that the story waits for the next.
        // Each chapter's share runs from its top to the next one's, so a long chapter plays its beats across its whole length.
        const a = sections[i].offsetTop;
        const end = sections[i + 1].offsetTop;
        if (y < end) {
          p = at(sections[i]) + Math.min(1, Math.max(0, y - a) / (end - a)) * (at(sections[i + 1]) - at(sections[i]));
          break;
        }
      }
      story.p = p;
      world?.setAttribute('data-chapter', String(Math.min(5, Math.floor(p + 0.4))));

      // Each chapter's words fade out as the next fade in, and drift only a little, so none is ever seen half off the column.
      const h = el.clientHeight;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      for (const s of sections) {
        const text = s.querySelector<HTMLElement>(':scope > .chapter-text');
        if (!text) continue;
        // How far, in screens, the words are from where they rest: above zero still coming, below zero leaving.
        // A chapter taller than the column holds them (or lets them be read) for its extra length.
        const a = s.offsetTop;
        const stay = Math.max(0, s.offsetHeight - h);
        let away = y < a ? (a - y) / h : y > a + stay ? -(y - a - stay) / h : 0;
        // The end is read to its last line, so it never fades out.
        if (s.classList.contains('last')) away = Math.max(0, away);
        const shown = 1 - smooth(0.1, 0.45, Math.abs(away));
        text.style.opacity = String(shown);
        text.style.transform = still || away === 0 ? '' : `translateY(${(-away * h * 0.72).toFixed(1)}px)`;
        text.style.pointerEvents = shown < 0.1 ? 'none' : '';
      }
    };
    read();
    // Moving through the words by keyboard brings their chapter fully into view.
    const focus = (e: FocusEvent) => {
      const s = (e.target as HTMLElement).closest<HTMLElement>('[data-at]');
      const text = s?.querySelector<HTMLElement>(':scope > .chapter-text');
      if (s && text && Number(text.style.opacity || 1) < 0.9) el.scrollTop = s.offsetTop;
    };
    el.addEventListener('scroll', read, { passive: true });
    el.addEventListener('focusin', focus);
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => (el.removeEventListener('scroll', read), el.removeEventListener('focusin', focus), watch.disconnect(), world?.removeAttribute('data-chapter'));
  }, []);

  // Over the scene: point at trades, drag to turn the surface, and scroll the story as if over the words.
  useEffect(() => {
    const el = area.current!;
    let from = -1;
    const move = (e: PointerEvent) => {
      if (from >= 0) {
        story.orbit.goal = Math.max(-0.85, Math.min(0.85, story.orbit.goal + (e.clientX - from) * 0.006));
        from = e.clientX;
        return;
      }
      [story.pointer.x, story.pointer.y, story.pointer.inside] = [e.clientX, e.clientY, true];
    };
    const leave = (e: PointerEvent) => void (e.pointerType !== 'touch' && (story.pointer.inside = false));
    const down = (e: PointerEvent) => {
      [story.pointer.x, story.pointer.y, story.pointer.inside] = [e.clientX, e.clientY, true];
      if (story.p < 0.6) return;
      from = e.clientX;
      setDrag(true);
      el.setPointerCapture(e.pointerId);
    };
    const up = () => ((from = -1), setDrag(false));
    const wheel = (e: WheelEvent) => column.current?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 32 : 1), behavior: 'instant' });
    const listeners = { pointermove: move, pointerleave: leave, pointerdown: down, pointerup: up, pointercancel: up, wheel };
    for (const [n, f] of Object.entries(listeners)) el.addEventListener(n, f as EventListener, { passive: true });
    return () => {
      story.pointer.inside = false;
      for (const [n, f] of Object.entries(listeners)) el.removeEventListener(n, f as EventListener);
    };
  }, []);

  return (
    <>
      <div ref={area} className="area story-area" data-drag={drag || undefined} />
      <div className="story-hud" aria-hidden="true">
        <DayClock />
        <p className="sim-tag">Simulated data</p>
      </div>
      <TradeCard />
      <Marks />
      <div ref={column} className="story">
        <section className="chapter" data-at={0}>
          <div className="chapter-text">
            <Back />
            <h1 tabIndex={-1} data-title>{exhibit.name}</h1>
            <p className="role">{exhibit.role}<br />{exhibit.dates}</p>
            <h2>The tape</h2>
            <p>An options feed is a stream of trades, all day long. Here are {count.format(N)} simulated ones from one day, each a steel pin. Taller means more money.</p>
            <p className="hint"><span className="by-mouse">Point at a pin to slow the tape and read its trade.</span><span className="by-touch">Tap a pin to read its trade.</span></p>
          </div>
        </section>
        <section className="chapter" data-at={1}>
          <div className="chapter-text">
            <h2>The surface</h2>
            <p>Traders read the same trades as a chain: strike price across, days to expiry in depth. Most of the day piles into one hill near the share price. A few pins stand off alone.</p>
            <p className="hint">Drag the scene to turn it.</p>
          </div>
        </section>
        <section className="chapter long" data-at={2} style={{ '--long': LONG } as React.CSSProperties}>
          {stopsIn(2).map((top) => <span key={top} className="stop" style={{ top }} />)}
          <div className="chapter-text sticky">
            <h2>The cuts</h2>
            <p>An isolation forest slices the trades at random until each one stands alone. A crowded trade takes many cuts. An odd one is alone after a few.</p>
            <CutReadout />
          </div>
        </section>
        <section className="chapter" data-at={3}>
          <div className="chapter-text">
            <h2>The groups</h2>
            <p>In this demo, k-means sorts the same trades into four groups by size, volume, strike and expiry. Three are everyday flow. The fourth, {GROUPS[3].n} large trades far above the price, holds every red one.</p>
            <p className="hint"><span className="by-mouse">Point at a pin to see its group.</span><span className="by-touch">Tap a pin to see its group.</span></p>
          </div>
        </section>
        <section className="chapter long" data-at={4} style={{ '--long': ALERT_LONG } as React.CSSProperties}>
          {stopsIn(4).map((top) => <span key={top} className="stop" style={{ top }} />)}
          <div className="chapter-text sticky">
            <h2>The alert</h2>
            <p>When a trade comes apart this fast, the scanner sends an alert. At ThinkSabio, alerts went to about 900 subscribers. The trays show the real model's tested precision and recall, per 100 unusual trades.</p>
            <p className="hint">The method is shown on simulated trades. No company data is used.</p>
          </div>
        </section>
        <section className="chapter last" data-at={5}>
          <div className="chapter-text">
            <h2>Your turn</h2>
            <p>Where to draw the line is a choice. Flag more and you catch more, along with more false alarms.</p>
            <Threshold />
            <div className="story-end">
              <h2>The real project</h2>
              <Details exhibit={exhibit} />
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

/** What the cuts have done so far, in words. */
function CutReadout() {
  const made = useReadout((r) => r.cuts);
  const steps = subject.steps;
  const left = made === 0 ? N : steps[made - 1].left;
  const done = made >= steps.length;
  return (
    <div className="readout-cuts" aria-live="polite">
      <p className="big">{made === 0 ? 'Follow the largest pin' : done ? `Alone after ${steps.length} cuts` : sayCut(steps[made - 1])}</p>
      <p>{done ? `Across this demo's 300 trees it averages ${cutsOf(rows[subject.row][DEPTH])}. A typical trade needs ${cutsOf(TYPICAL)}.` : `${count.format(left)} ${left === 1 ? 'trade' : 'trades'} still beside it.`}</p>
      <p className="hint">
        {`Further on, the ${FLAGGED} trades that come apart soonest, in ${cutsOf(rows[0][DEPTH])} to ${cutsOf(rows[FLAGGED - 1][DEPTH])} cuts, turn red. `}
        <span className="by-mouse">Point at a pin to see its count.</span>
        <span className="by-touch">Tap a pin to see its count.</span>
      </p>
    </div>
  );
}

/** The time on the tape, and how far through the trading day it is. */
function DayClock() {
  const text = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = clockTime(story.clock);
      if (t !== shown && text.current) text.current.textContent = shown = t;
      dot.current?.style.setProperty('translate', `${(story.clock * 100).toFixed(2)}cqw 0`);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="day-clock">
      <span ref={text} className="day-time" />
      <span className="day-line"><span ref={dot} className="day-dot" /></span>
      <span className="day-ends"><span>9:30 AM</span><span>4:00 PM</span></span>
    </div>
  );
}

function describe(i: number, tape = false) {
  const pct = Math.round(rows[i][MONEYNESS] * 100);
  const days = rows[i][DAYS];
  return {
    // The tape holds the last full session, so trades later than the clock are from the day before.
    title: `${money.format(10 ** rows[i][PREMIUM])} at ${clockTime(rows[i][TIME])}${tape && rows[i][TIME] > story.clock ? ', the day before' : ''}`,
    detail: `Strike ${Math.abs(pct)}% ${pct < 0 ? 'below' : 'above'} the share price, ${days} ${days === 1 ? 'day' : 'days'} to expiry. Volume is ${ratio(10 ** rows[i][VOL_OI])}x open interest.`,
  };
}

/** The card beside the trade under the pointer. It follows the pin by writing to the element directly. */
function TradeCard() {
  const hover = useReadout((r) => r.hover);
  const chapter = useReadout((r) => r.chapter);
  const card = useRef<HTMLDivElement>(null);
  const last = useRef({ i: -1, chapter: 0 });
  if (hover >= 0) last.current = { i: hover, chapter };

  useEffect(() => {
    story.onMove = (x, y, r) => {
      const el = card.current;
      if (!el) return;
      const gap = r + 14;
      const [w, h] = [innerWidth, innerHeight];
      const flip = x > w - el.offsetWidth - gap - 16;
      const cx = w < 640 ? (w - el.offsetWidth) / 2 : flip ? x - el.offsetWidth - gap : x + gap;
      const cy = w < 640 ? (y < 230 ? y + r + 14 : Math.max(60, y - r - 14 - el.offsetHeight)) : Math.min(Math.max(76, y - 26), h - el.offsetHeight - 24);
      el.style.translate = `${cx}px ${cy}px`;
      el.style.transformOrigin = w < 640 ? 'center top' : flip ? 'right 26px' : 'left 26px';
    };
    return () => void (story.onMove = null);
  }, []);

  const { i } = last.current;
  if (i < 0) return <div ref={card} className="card" data-open={false} role="status" />;
  const { title, detail } = describe(i, last.current.chapter === 0);
  return (
    <div ref={card} className="card" data-open={hover >= 0} role="status">
      {last.current.chapter === 3 ? (
        <>
          <p className="card-title">{GROUP_NAMES[rows[i][GROUP]]}</p>
          <p>{`One of ${count.format(GROUPS[rows[i][GROUP]].n)} trades in this k-means group.`}</p>
          <p className="card-note">{`${title}. Simulated trade.`}</p>
        </>
      ) : last.current.chapter === 2 || last.current.chapter === 5 ? (
        <>
          <p className="card-title">{`Alone after ${cutsOf(rows[i][DEPTH])} cuts`}</p>
          <p>{`On average across this demo's 300 trees. A typical trade needs ${cutsOf(TYPICAL)}.`}</p>
          <p className="card-note">{`${title}. Simulated trade, ranked ${count.format(i + 1)} of ${count.format(N)}.`}</p>
        </>
      ) : (
        <>
          <p className="card-title">{title}</p>
          <p>{detail}</p>
          <p className="card-note">Simulated trade.</p>
        </>
      )}
    </div>
  );
}

/** The labels in the scene: the four groups, then the four trays of results. The scene says where each one is. */
function Marks() {
  const refs = useRef<(HTMLParagraphElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const boxes = Array.from({ length: MARKS }, () => ({ x: 0, y: 0, w: 0, h: 0, on: false }));
    const loop = () => {
      raf = requestAnimationFrame(loop);
      // Each label is centred under its point. Where two would touch, they are pushed apart up and down, a little at a time
      // over a few rounds, so the groups' labels never sit on each other however the scene is turned.
      for (let k = 0; k < MARKS; k++) {
        const el = refs.current[k];
        const m = story.marks[k];
        const box = boxes[k];
        box.on = !!el && !!m && m.show > 0.01;
        if (!box.on) continue;
        [box.x, box.y, box.w, box.h] = [m.x, m.y + 6, el!.offsetWidth, el!.offsetHeight];
      }
      const gap = 6;
      for (let round = 0; round < 8; round++) {
        let moved = false;
        for (let i = 0; i < MARKS; i++)
          for (let j = i + 1; j < MARKS; j++) {
            const [a, b] = [boxes[i], boxes[j]];
            if (!a.on || !b.on) continue;
            const across = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
            const [upper, lower] = a.y <= b.y ? [a, b] : [b, a];
            const down = upper.y + upper.h + gap - lower.y;
            if (across <= 0 || down <= 0) continue;
            upper.y -= down / 2;
            lower.y += down / 2;
            moved = true;
          }
        if (!moved) break;
      }
      for (let k = 0; k < MARKS; k++) {
        const el = refs.current[k];
        if (!el) continue;
        const { on, x, y, w, h } = boxes[k];
        const show = on ? story.marks[k].show : 0;
        el.style.opacity = show.toFixed(3);
        el.style.visibility = on ? 'visible' : 'hidden';
        if (!on) continue;
        // Kept on screen, clear of the page's top bar.
        const cx = Math.min(Math.max(x, w / 2 + 8), innerWidth - w / 2 - 8);
        const cy = Math.min(Math.max(y, 64), innerHeight - h - 8);
        el.style.translate = `${cx.toFixed(1)}px ${cy.toFixed(1)}px`;
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  const texts = [
    ...GROUP_NAMES.map((name, g) => [name, `${count.format(GROUPS[g].n)} trades`, GROUP_SHORT[g]]),
    ...RESULTS.map((r) => [r.says, '', r.says]),
  ];
  return (
    <div className="marks" aria-hidden="true">
      {texts.map(([name, n, short], k) => (
        <p key={k} ref={(el) => void (refs.current[k] = el)} className={`mark${k >= 4 ? ' tray' : ''}${k === 4 ? ' red' : ''}`}>
          <b className="mark-long">{name}</b>
          <b className="mark-short">{short}</b>
          {n && <span>{n}</span>}
        </p>
      ))}
    </div>
  );
}

/** Your threshold: flag every trade that comes apart within this many cuts, and see how it scores on the simulated day. */
function Threshold() {
  const [t, setT] = useState(story.threshold.goal);
  const { flagged, caught, wrong } = score(t);
  const set = (v: number) => ((story.threshold.goal = v), setT(v));
  return (
    <div className="threshold">
      <label htmlFor="threshold">
        Flag a trade if it is alone within <output htmlFor="threshold">{cutsOf(t)}</output> cuts
      </label>
      <input id="threshold" type="range" min={3.2} max={9} step={0.1} value={t} onChange={(e) => set(Number(e.target.value))} />
      <p className="threshold-score" aria-live="polite">
        {`${flagged} flagged. ${caught} of the ${PLANTED_TOTAL} planted unusual trades caught, ${wrong} false ${wrong === 1 ? 'alarm' : 'alarms'}.`}
      </p>
      <p className="hint">The simulated day hides {PLANTED_TOTAL} unusual trades among {count.format(N)}. The slider starts where it comes closest to the real model's precision 0.96 and recall 0.87.</p>
    </div>
  );
}
