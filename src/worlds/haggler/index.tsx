import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bySlug, exhibits } from '../../content/exhibits';
import { motion, pace } from '../../gallery/state';
import { Back } from '../../gallery/WriteUp';
import { FAIR, LISTINGS, type Message, PICKS, REPLAY, RESULT, ROWS, RULES, TARGET, WANT } from './deal';
import { back, BEATS, beatAt, END, FOCUS, gameChoices, goTo, LAST, landedBy, next, pause, rowAt, type Said, send, startGame, story, TIMES, TYPING, useStory } from './story';
import './haggler.css';

const exhibit = exhibits[bySlug('haggler')];
/** The details line: where it was built, how it placed, when. */
const DETAILS = ['YC AgentPhone Hackathon', exhibit.role.split(', ').slice(1).join(', '), exhibit.dates].filter(Boolean).join(' · ');
const money = (v: number) => `$${v}`;
/** Messages it took to close the deal, both sides. */
const TO_CLOSE = REPLAY.messages.filter((m) => m.row === RESULT.row && m.at <= (REPLAY.messages.find((x) => x.row === RESULT.row && x.end === 'deal')?.at ?? 0)).length;

/** Calls `f` on every frame the page draws, for as long as the world is open. */
function useEachFrame(f: () => void) {
  const latest = useRef(f);
  latest.current = f;
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      latest.current();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** What the walkthrough box says while the visitor plays the seller. */
function gameLine() {
  const g = story.game;
  const t = g.talk;
  if (t.done === 'deal') return `You sold it for ${money(t.price)}. Its walk-away limit was ${money(RULES.limit)}.`;
  if (t.done === 'walked') return `It walked away. Your ${money(t.ask)} was over its ${money(RULES.limit)} limit.`;
  if (!t.offer) return `You're the seller now. Your couch is listed at ${money(RESULT.asking)}.`;
  if (g.phase === 'thinking') return 'It reads your reply and decides what to do.';
  return `It offers ${money(t.offer)}. Pick your reply in the chat.`;
}

export default function HagglerWorld() {
  const over = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const chat = useRef<HTMLElement>(null);
  const mathRef = useRef<HTMLButtonElement>(null);
  const [math, setMath] = useState(false);
  const [more, setMore] = useState(false);
  useStory();

  // With reduced motion nothing plays by itself: each line shows its moment, and Next moves on.
  useEffect(() => {
    story.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (story.still) (goTo(0), (story.playing = false));
    else story.playing = story.mode === 'tour' && story.t < END;
    if (import.meta.env.DEV) Object.assign(window, { __story: story, __pace: pace, __haggler: { goTo, startGame, send, gameChoices } });
  }, []);

  // The scene fits into the part of the picture the words leave free: below the headline, above the walkthrough.
  useEffect(() => {
    const measure = () => {
      const s = over.current?.getBoundingClientRect();
      const h = head.current?.getBoundingClientRect();
      const b = box.current?.getBoundingClientRect();
      if (!s || !h || !b) return;
      const narrow = innerWidth < 640;
      const side = narrow ? 14 : 28;
      story.frame = { l: s.left + side, r: s.right - side, t: h.bottom + (narrow ? 10 : 22), b: b.top - (narrow ? 10 : 22) };
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const el of [over.current, head.current, box.current]) if (el) watch.observe(el);
    addEventListener('resize', measure);
    return () => (watch.disconnect(), removeEventListener('resize', measure), void (story.frame = null));
  }, []);

  const play = () => {
    startGame();
    // On a phone the chat is below the picture: bring it up.
    if (innerWidth / innerHeight < 1.15) requestAnimationFrame(() => chat.current?.scrollIntoView({ block: 'start', behavior: motion.still ? 'instant' : 'smooth' }));
  };
  const openMath = () => {
    setMath(!math);
    if (!math) requestAnimationFrame(() => mathRef.current?.scrollIntoView({ block: 'start', behavior: motion.still ? 'instant' : 'smooth' }));
  };
  const game = story.mode === 'game';
  const listings = game || story.t >= TIMES.deal[1] ? LISTINGS.length : landedBy(story.t);

  return (
    <>
      <div ref={over} className="fs-over hg-over">
        <div ref={head} className="fs-head">
          <h1 tabIndex={-1} data-title>Tell it what you want. It finds the listings and haggles the price down.</h1>
          <p>{exhibit.name} · {exhibit.role}</p>
        </div>
        <Narration box={box} onPlay={play} />
        <p className="sim-tag">Example run</p>
      </div>
      <Marks />

      <div className="fs-panel hg-panel">
        <Back />
        <div className="fs-stats">
          <div className="fs-stat fs-wide">
            <span className="fs-label">Asking price → deal</span>
            <span className="fs-big">{money(RESULT.asking)} <span className="hg-arrow">→</span> {money(RESULT.price)}</span>
            <span className="fs-sub">for the couch it bought, in {TO_CLOSE} messages</span>
          </div>
          <div className="fs-stat">
            <span className="fs-label">Saved</span>
            <span className="fs-big">{RESULT.pct}%</span>
            <span className="fs-sub">{money(RESULT.saved)} under asking</span>
          </div>
          <div className="fs-stat">
            <span className="fs-label">Listings compared</span>
            <span className="fs-big">{listings}</span>
            <span className="fs-sub">to find a fair price</span>
          </div>
        </div>

        <Chat chat={chat} onPlay={play} />

        <button type="button" ref={mathRef} className="fs-math-toggle" aria-expanded={math} aria-controls="hg-math" onClick={openMath}>
          {math ? 'Hide the math' : 'Show the math'}
        </button>
        <div id="hg-math" className="fs-math" hidden={!math}>
          <MathPanel />
        </div>

        <div className="fs-real">
          <p>
            {DETAILS}{' '}
            <button type="button" className="fs-more" aria-expanded={more} aria-controls="hg-more" onClick={() => setMore(!more)}>Details</button>
          </p>
          <div id="hg-more" hidden={!more}>
            <p className="hg-summary">{exhibit.summary}</p>
            <ul>{exhibit.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * The walkthrough: one short line at a time, tied to what the table and the board are doing. The old line fades out as the
 * next comes in. The dot for the line showing fills as it holds.
 */
function Narration({ box, onPlay }: { box: React.RefObject<HTMLDivElement | null>; onPlay: () => void }) {
  useStory();
  const game = story.mode === 'game';
  const beat = beatAt(story.t);
  const text = game ? gameLine() : BEATS[beat].say;
  const [lines, setLines] = useState({ now: text, was: '', n: 0 });
  if (text !== lines.now) setLines({ now: text, was: lines.now, n: lines.n + 1 });

  const dots = useRef<HTMLOListElement>(null);
  const shown = useRef('');
  useEachFrame(() => {
    const b = beatAt(story.t);
    const span = b < LAST ? BEATS[b + 1].at - BEATS[b].at : 1;
    const p = story.still || b === LAST ? 1 : Math.min(1, Math.max(0, (story.t - BEATS[b].at) / span));
    const v = `${b}:${p.toFixed(3)}`;
    if (v === shown.current) return;
    shown.current = v;
    dots.current?.querySelectorAll('button').forEach((el, i) => el.style.setProperty('--p', i === b ? p.toFixed(3) : i < b ? '1' : '0'));
  });

  const done = !game && story.t >= END;
  const n = BEATS.length;
  return (
    <div ref={box} className="fs-story hg-story">
      <p className="hg-say" aria-live="polite">
        {lines.was && <span key={`was${lines.n}`} className="out" aria-hidden="true">{lines.was}</span>}
        <span key={`now${lines.n}`} className="in">{lines.now}</span>
      </p>
      {game ? (
        <div className="hg-after">
          <button type="button" className="quiet" onClick={() => goTo(0)}>Watch the replay</button>
        </div>
      ) : (
        <>
          {beat === LAST && <button type="button" className="hg-cta" onClick={onPlay}>Play the seller</button>}
          <div className="fs-steps">
            <button type="button" className="fs-icon" aria-label="Previous line" disabled={beat === 0} onClick={back}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
            </button>
            <ol ref={dots} className="fs-dots hg-dots" aria-label="Lines">
              {BEATS.map((_, j) => (
                <li key={j}>
                  <button type="button" aria-label={`Line ${j + 1} of ${n}`} aria-current={j === beat ? 'step' : undefined} data-past={j < beat || undefined} onClick={() => goTo(j)} />
                </li>
              ))}
            </ol>
            <button type="button" className="fs-icon" aria-label="Next line" disabled={beat === LAST} onClick={next}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
            </button>
            <button type="button" className="fs-icon fs-play" aria-label={done ? 'Replay' : story.playing ? 'Pause' : 'Play'} onClick={pause}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                {done ? <path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3M4.5 2v3h3" /> : story.playing ? <path d="M5.5 3.5v9M10.5 3.5v9" /> : <path className="fs-fill" d="M5 3v10l8-5z" />}
              </svg>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** The next message in a seller's conversation, if someone is already typing it. */
function typingIn(row: number): Message['from'] | null {
  const t = story.t;
  const m = REPLAY.messages.find((x) => x.row === row && x.at > t);
  return m && m.at - t <= TYPING ? m.from : null;
}

/** The names beside the board's rows, and the fair price over the ruler. They follow the scene on every frame. */
function Marks() {
  useStory();
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const fair = useRef<HTMLDivElement>(null);
  useEachFrame(() => {
    const m = story.marks;
    // From far off the rows sit too close together to name, so their names wait for the closer shots.
    const room = Math.min(m.rows[1].y - m.rows[0].y, m.rows[2].y - m.rows[1].y) > (innerWidth < 640 ? 40 : 52);
    m.rows.forEach((r, i) => {
      const el = rows.current[i];
      if (!el) return;
      el.style.transform = `translate3d(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px, 0)`;
      el.toggleAttribute('data-live', r.show > 0.5 && room);
    });
    if (fair.current) {
      fair.current.style.transform = `translate3d(${m.fair.x.toFixed(1)}px, ${m.fair.y.toFixed(1)}px, 0)`;
      fair.current.toggleAttribute('data-live', m.fair.show > 0.5);
    }
  });

  const t = story.t;
  const game = story.mode === 'game';
  const label = (r: number): [string, string] | null => {
    if (game) {
      const g = story.game;
      const done = g.talk.done;
      return [
        ['Your price', 'you set it'],
        ['Its offer', g.phase === 'thinking' ? 'Haggler is thinking…' : 'from Haggler'],
        ['Deal', done === 'deal' ? 'sold' : done === 'walked' ? 'it walked away' : 'not yet'],
      ][r] as [string, string];
    }
    if (t < 1) return null;
    if (t < TIMES.rows) return r === 0 ? ['Your max', `for a ${WANT.item}`] : r === 1 && t >= 2 ? ['Its target', `70% of your max: ${money(TARGET)}`] : null;
    const { offer, end } = rowAt(r, t);
    const name = `Seller ${ROWS[r]}`;
    if (end === 'deal') return [name, `Deal at ${money(rowAt(r, t).ask)}`];
    if (end === 'walked') return [name, 'It walked away'];
    if (end === 'thanked') return [name, 'Thanked, no deal'];
    const typing = typingIn(r);
    if (typing) return [name, typing === 'agent' ? 'Haggler is typing…' : 'Seller is typing…'];
    return [name, offer ? `It offers ${money(offer)}` : `Asking, ${LISTINGS[PICKS[r]].title.toLowerCase()}`];
  };

  return (
    <div className="hg-marks" aria-hidden="true">
      {[0, 1, 2].map((r) => {
        const l = label(r);
        const deal = !game ? rowAt(r, t).end === 'deal' && t >= TIMES.rows : r === 2 && story.game.talk.done === 'deal';
        return (
          <div key={r} ref={(el) => void (rows.current[r] = el)} className="hg-mark hg-row" data-on={l ? '' : undefined} data-deal={deal || undefined}>
            {l && <><b>{l[0]}</b><span>{l[1]}</span></>}
          </div>
        );
      })}
      <div ref={fair} className="hg-mark hg-fair" data-on="">
        <b>Fair price ≈ {money(FAIR.mid)}</b>
        <span>most ask {money(FAIR.low)}–{money(FAIR.high)}</span>
      </div>
    </div>
  );
}

/** One side of a conversation, as the page shows it. */
interface Line extends Said {
  key: string;
}

/**
 * The conversations. During the replay, the one the walkthrough is about, with tabs for the other two; during the visitor's
 * turn, theirs, with the replies they can send.
 */
function Chat({ chat, onPlay }: { chat: React.RefObject<HTMLElement | null>; onPlay: () => void }) {
  useStory();
  const game = story.mode === 'game';
  const t = story.t;
  const beat = beatAt(t);
  const [manual, setManual] = useState<{ row: number; beat: number } | null>(null);
  const row = game ? 0 : manual && manual.beat === beat ? manual.row : FOCUS[beat];
  const list = useRef<HTMLOListElement>(null);

  const lines: Line[] = game
    ? story.game.log.map((m, i) => ({ ...m, key: `g${i}` }))
    : REPLAY.messages.filter((m) => m.row === row && m.at <= t).map((m, i) => ({ from: m.from, say: m.say, why: m.why, action: m.action, offer: m.offer, key: `r${row}-${i}` }));
  const typing = game ? (story.game.phase === 'thinking' ? 'agent' : null) : typingIn(row);
  const g = story.game;
  const choices = gameChoices();

  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: motion.still ? 'instant' : 'smooth' });
  }, [lines.length, typing, row]);

  const listing = LISTINGS[PICKS[row]];
  const them = game ? 'You' : `Seller ${ROWS[row]}`;
  const picked = game || t >= TIMES.pick;

  return (
    <section ref={chat} className="hg-chat" aria-label="Conversations">
      {game ? (
        <header className="hg-chat-head">
          <b>You're the seller</b>
          <span>{listing.title}, listed at {money(RESULT.asking)}</span>
        </header>
      ) : (
        <div className="hg-tabs" role="tablist" aria-label="Sellers">
          {ROWS.map((name, r) => {
            const end = rowAt(r, t).end;
            return (
              <button key={name} type="button" role="tab" aria-selected={r === row} disabled={!picked} onClick={() => setManual({ row: r, beat })} data-end={t >= TIMES.rows ? end ?? undefined : undefined}>
                <b>Seller {name}</b>
                <span>{picked ? money(LISTINGS[PICKS[r]].price) : '…'}</span>
              </button>
            );
          })}
        </div>
      )}
      <ol ref={list} className="hg-thread" aria-live="polite">
        {!game && !lines.length && !typing && <li className="hg-empty">{picked ? `No messages yet. It writes to all three sellers at once.` : 'It is still reading listings.'}</li>}
        {lines.map((m, i) => (
          <li key={m.key} className="hg-msg" data-from={m.from}>
            {(i === 0 || lines[i - 1].from !== m.from) && <span className="hg-who">{m.from === 'agent' ? 'Haggler' : them}</span>}
            <p className="hg-bubble">{m.say}</p>
            {m.why && <p className="hg-why"><b>Why</b> {m.why}</p>}
          </li>
        ))}
        {typing && (
          <li className="hg-msg" data-from={typing} aria-label={typing === 'agent' ? 'Haggler is typing' : `${them} is typing`}>
            <p className="hg-bubble hg-typing"><i /><i /><i /></p>
          </li>
        )}
      </ol>
      {game && choices.length > 0 && (
        <div className="hg-replies" role="group" aria-label="Your reply">
          {choices.map((c) => <button key={c.label} type="button" onClick={() => send(c)}>{c.label}</button>)}
        </div>
      )}
      {game && g.phase === 'over' && (
        <div className="hg-result">
          <p>{g.talk.done === 'deal' ? <>You sold it for <b>{money(g.talk.price)}</b>. Its limit was {money(RULES.limit)}, and it opened at {money(RULES.open)}.</> : <>It walked away at your <b>{money(g.talk.ask)}</b>. Its limit was {money(RULES.limit)}.</>}</p>
          <div className="hg-after">
            <button type="button" className="hg-cta" onClick={onPlay}>Play again</button>
            <button type="button" className="quiet" onClick={() => goTo(0)}>Watch the replay</button>
          </div>
        </div>
      )}
      {!game && (
        <div className="hg-after hg-turn">
          <button type="button" className="quiet" onClick={onPlay}>Play the seller yourself</button>
        </div>
      )}
    </section>
  );
}

/** The last move the agent made in the conversation showing, as the structured decision it is. */
function lastDecision() {
  if (story.mode === 'game') {
    const m = [...story.game.log].reverse().find((x) => x.from === 'agent');
    return m && { action: m.action, offer_amount: m.offer, message: m.say, reasoning: m.why };
  }
  const t = story.t;
  const row = FOCUS[beatAt(t)];
  const m = [...REPLAY.messages].reverse().find((x) => x.from === 'agent' && x.at <= t && x.row === row) ?? [...REPLAY.messages].reverse().find((x) => x.from === 'agent' && x.at <= t);
  return m && { action: m.action, offer_amount: m.offer, message: m.say, reasoning: m.why };
}

function MathPanel() {
  useStory();
  const d = lastDecision();
  return (
    <>
      <section>
        <h3>How Haggler works</h3>
        <p>A scout searches eBay's Browse API for listings that match what you asked for. It replaced Craigslist scraping that took over 18 minutes a run.</p>
        <p>It picks the most promising few, and an agent haggles with each seller, all at the same time.</p>
        <p className="fs-note">Built as one repository: a FastAPI backend and a Next.js frontend.</p>
      </section>
      <section>
        <h3>Each move <span>one structured decision</span></h3>
        <pre className="hg-json">{d ? JSON.stringify(d, null, 2) : '{ "action": "wait" }'}</pre>
        <p className="fs-note">The latest one in the conversation showing. The agent picks an action, an offer, the message to send and its reason, every turn.</p>
      </section>
      <section>
        <h3>The fair price</h3>
        <p>The middle half of the {LISTINGS.length} asking prices runs {money(FAIR.low)} to {money(FAIR.high)}. The one in the middle is {money(FAIR.mid)}.</p>
        <p className="fs-note">Your max is {money(WANT.max)}. Haggler's own default target is 70% of it, {money(TARGET)}.</p>
      </section>
      <section>
        <h3>The rules in this replay</h3>
        <dl>
          <dt>Opens at</dt><dd>80% of fair: {money(RULES.open)}</dd>
          <dt>Never pays</dt><dd>over {money(RULES.limit)}: 108% of fair, or your max if lower</dd>
          <dt>Gives up</dt><dd>{RULES.steps.map(money).join(', then ')} a step, less each time</dd>
          <dt>Accepts</dt><dd>when the seller's price is within its next step</dd>
          <dt>Walks away</dt><dd>over its limit and the seller won't move twice, or once if {money(RULES.far)} over</dd>
          <dt>Pressure</dt><dd>“someone else wants it” never raises its offer</dd>
        </dl>
      </section>
      <section>
        <h3>What is made up</h3>
        <p className="fs-note">The listings, sellers and messages are invented for this page. Simple rules stand in for the language model, following Haggler's strategy: anchor low, back offers with comparable listings, concede in shrinking steps, walk away. Nothing here calls a model or holds a key.</p>
      </section>
    </>
  );
}
