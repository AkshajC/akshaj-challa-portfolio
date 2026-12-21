import { useEffect, useRef } from 'react';
import { motion } from '../../gallery/state';
import { cuts, N, planted, rows } from './layout';
import { field } from './Pins';
import { scanner, type Step, useScanner } from './store';

const STEPS: { id: Step; label: string }[] = [
  { id: 'day', label: 'One day of trades' },
  { id: 'cuts', label: 'How it finds them' },
  { id: 'flag', label: 'Set the limit' },
];

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 3 });
const count = new Intl.NumberFormat('en-US');
const ratio = (v: number) => (v >= 10 ? Math.round(v) : v.toFixed(v < 1 ? 2 : 1));

function describe(i: number) {
  const [time, premium, volOi, days, gap] = rows[i];
  const at = new Date(2000, 0, 1, 9, 30 + Math.floor(time * 390)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const pct = Math.round(gap * 100);
  return {
    title: `${money.format(10 ** premium)} trade at ${at}`,
    detail: `Strike ${Math.abs(pct)}% ${pct < 0 ? 'below' : 'above'} the share price, ${days} ${days === 1 ? 'day' : 'days'} to expiry. Volume is ${ratio(10 ** volOi)}x open interest.`,
  };
}

/** Says a cut in words, for example "Keep trades above $37,900". */
function sayCut({ axis, at, keepBelow }: (typeof cuts.odd.steps)[number]) {
  const side = keepBelow ? 'below' : 'above';
  if (axis === 0) return `Keep trades ${side} ${money.format(10 ** at)}`;
  if (axis === 1) return `Keep volume ${side} ${ratio(10 ** at)}x open interest`;
  const pct = Math.round(at * 100);
  return `Keep strikes ${side} ${Math.abs(pct)}% ${pct < 0 ? 'under' : 'over'} the share price`;
}

const caught = rows.reduce<number[]>((sum, r) => [...sum, (sum.at(-1) ?? 0) + r[5]], []);

export function Controls() {
  const s = useScanner((v) => v);
  const steps = cuts[s.subject].steps;
  const done = s.cut >= steps.length;
  const left = s.cut === 0 ? N : steps[s.cut - 1].left;
  const found = caught[s.flagged - 1];
  const wrong = s.flagged - found;

  return (
    <div className="controls">
      <div className="readout" aria-live="polite">
        {s.step === 'day' && (
          <p>
            Each pin is one trade, and taller means larger. <span className="by-mouse">Move through them, or point at a red one.</span>
            <span className="by-touch">Drag across them, or tap a red one.</span>
          </p>
        )}
        {s.step === 'cuts' && (
          <>
            <p className="big">
              {s.cut === 0
                ? 'Cut the trades at random until one is alone'
                : done
                  ? s.subject === 'odd'
                    ? `Alone after ${steps.length} cuts, so it is unusual`
                    : `Still beside ${count.format(left - 1)} others after ${steps.length} cuts, so it is ordinary`
                  : sayCut(steps[s.cut - 1])}
            </p>
            <p>{`Cut ${s.cut} of ${steps.length}. ${count.format(left)} ${left === 1 ? 'trade' : 'trades'} left.`}</p>
          </>
        )}
        {s.step === 'flag' && (
          <>
            <p className="big">{`Flagging ${s.flagged} trades finds ${found} of the ${planted} unusual ones`}</p>
            <p>{wrong === 0 ? 'No false alarms.' : `${wrong} false ${wrong === 1 ? 'alarm' : 'alarms'}.`}</p>
          </>
        )}
      </div>

      <div className="tools">
        {s.step === 'day' && (
          <>
            <button type="button" className="quiet" onClick={() => scanner.set({ byButton: true, inspected: (s.inspected + 1) % s.flagged })}>
              Next red trade
            </button>
            {!motion.still && (
              <button type="button" className="quiet" onClick={() => scanner.set({ paused: !s.paused })}>
                {s.paused ? 'Play motion' : 'Pause motion'}
              </button>
            )}
          </>
        )}
        {s.step === 'cuts' && (
          <>
            <button type="button" className="quiet" aria-pressed={s.subject === 'odd'} onClick={() => scanner.isolate('odd')}>Unusual trade</button>
            <button type="button" className="quiet" aria-pressed={s.subject === 'plain'} onClick={() => scanner.isolate('plain')}>Ordinary trade</button>
          </>
        )}
        {s.step === 'flag' && (
          <label className="slider">
            <span>Trades to flag</span>
            <input type="range" min={5} max={120} value={s.flagged} onChange={(e) => scanner.set({ flagged: Number(e.target.value) })} />
          </label>
        )}
      </div>

      <div className="steps" role="group" aria-label="Parts of the scanner">
        {STEPS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={s.step === id} onClick={() => scanner.show(id)}>{label}</button>
        ))}
      </div>
      <p className="note">Simulated data: {count.format(N)} made-up trades, scored by a real isolation forest.</p>
    </div>
  );
}

/** The card beside a red trade. It follows the pin by writing to the element directly. */
export function TradeCard() {
  const inspected = useScanner((s) => s.inspected);
  const byButton = useScanner((s) => s.byButton);
  const card = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const before = useRef(-1);
  if (inspected >= 0) last.current = inspected;
  const instant = byButton || (before.current >= 0 && inspected >= 0);
  useEffect(() => void (before.current = inspected), [inspected]);

  useEffect(() => {
    field.onMove = (x, y, r) => {
      const el = card.current;
      if (!el) return;
      const gap = r * 1.7 + 12;
      const [w, h] = [innerWidth, innerHeight];
      const flip = x > w - el.offsetWidth - gap - 16;
      const cx = w < 640 ? (w - el.offsetWidth) / 2 : flip ? x - el.offsetWidth - gap : x + gap;
      // On phones it sits under the head, or over it when there is no room below, so the pin stays in view.
      const cy = w < 640 ? (y < 230 ? y + r + 14 : Math.max(60, y - r - 14 - el.offsetHeight)) : Math.min(Math.max(76, y - 26), h - el.offsetHeight - 190);
      el.style.translate = `${cx}px ${cy}px`;
      el.style.transformOrigin = w < 640 ? 'center top' : flip ? 'right 26px' : 'left 26px';
    };
    return () => void (field.onMove = null);
  }, []);

  const { title, detail } = describe(last.current);
  return (
    <div ref={card} className="card" data-open={inspected >= 0} data-instant={instant || undefined} role="status">
      {inspected >= 0 || last.current >= 0 ? (
        <>
          <p className="card-title">{title}</p>
          <p>{detail}</p>
          <p className="card-note">{`Simulated. Ranked ${last.current + 1} of ${count.format(N)} for how unusual it is.`}</p>
        </>
      ) : null}
    </div>
  );
}
