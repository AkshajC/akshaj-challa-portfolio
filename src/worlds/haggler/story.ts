import { useSyncExternalStore } from 'react';
import { Quaternion, Vector3 } from 'three';
import { views } from '../../gallery/state';
import { type Action, choices, type Choice, FAIR, LISTINGS, type Message, PICKS, REPLAY, RESULT, RULES, Talk, WANT } from './deal';

/**
 * The replay is one clock, `story.t`, in seconds. Everything the scene and the page show during it is worked out from that
 * clock, so going back is only setting it. The visitor's own turn, after the replay, runs on the game below instead.
 */

/** The walkthrough: when each line starts, and what it says. The last one waits for the visitor. */
export const BEATS: { at: number; say: string }[] = [
  { at: 0, say: `You want a ${WANT.item} under $${WANT.max}. Haggler goes shopping for you.` },
  { at: 4.5, say: `It pulls ${LISTINGS.length} matching listings from eBay and lays them out by price.` },
  { at: 10, say: `Most ask $${FAIR.low} to $${FAIR.high}, so a fair price is about $${FAIR.mid}.` },
  { at: 15.5, say: 'It picks three worth haggling over, and messages all three sellers at once.' },
  { at: 20.5, say: `It opens low, at $${RULES.open}, to leave itself room to come up.` },
  { at: 26, say: 'It backs its next offer with prices from similar listings nearby.' },
  { at: 31.5, say: `Each time it moves, it gives up less: $${RULES.steps[0]}, then $${RULES.steps[1]}.` },
  { at: 37, say: 'One seller holds at $380, far above fair. It walks away.' },
  { at: 42, say: `The first seller takes $${RESULT.price}, $${RESULT.saved} under asking. It thanks the other.` },
  { at: 48, say: "Your turn: you're the seller now. See how much you can get." },
];
export const LAST = BEATS.length - 1;
export const END = BEATS[LAST].at;

/** When things happen in the replay, in seconds. */
export const TIMES = {
  /** The cards fall onto the table over this stretch. */
  deal: [5, 8.4] as const,
  fall: 0.55,
  /** The fair range lights up. */
  band: [10.5, 11.6] as const,
  /** The three picks fly to the board, one after another. */
  pick: 16,
  fly: 2.2,
  /** The board flips from what you want to the three asking prices. */
  rows: 18.7,
};

/** Which seller's conversation the page shows while each line holds. */
export const FOCUS = [0, 0, 0, 0, 0, 0, 0, 2, 0, 0];

export type Shot = 'wide' | 'table' | 'board';
export const SHOTS: Shot[] = ['wide', 'table', 'table', 'board', 'board', 'board', 'board', 'board', 'board', 'board'];

/** One line in the visitor's own haggle. */
export interface Said {
  from: 'agent' | 'seller';
  say: string;
  why?: string;
  action?: Action;
  offer?: number;
}

export const story = {
  t: 0,
  playing: true,
  /** Reduced motion: nothing moves by itself; each line shows its moment already reached. */
  still: false,
  /** How long the world has been open and settled, in seconds. */
  landed: 0,
  mode: 'tour' as 'tour' | 'game',
  /** The visitor's turn: their couch, its offers, and the clock its replies wait on. */
  game: {
    talk: new Talk(LISTINGS[PICKS[0]].price),
    log: [] as Said[],
    phase: 'thinking' as 'thinking' | 'yours' | 'over',
    move: null as Choice | null,
    /** Your price as the board shows it: at once, while the agent is still thinking about it. */
    ask: LISTINGS[PICKS[0]].price,
    clock: 0,
    due: 0,
  },
  /** Bumped whenever the page should re-read anything. */
  version: 0,
  /** The camera this world asks the rig for. */
  view: { pos: new Vector3(), quat: new Quaternion(), fov: 32 },
  /** The free part of the screen for the scene, in CSS pixels, measured by the page. */
  frame: null as null | { l: number; t: number; r: number; b: number },
  /** Where the scene's labels go on screen, written by the scene and read by the page. */
  marks: {
    fair: { x: 0, y: 0, show: 0 },
    rows: [0, 1, 2].map(() => ({ x: 0, y: 0, show: 0 })),
  },
};
views.haggler = story.view;

// ---- what the replay shows at a moment

export const beatAt = (t: number) => {
  let i = 0;
  while (i < LAST && BEATS[i + 1].at <= t + 1e-6) i++;
  return i;
};

/** Every message of the replay sent by `t`. */
export const sentBy = (t: number) => REPLAY.messages.filter((m) => m.at <= t);

/** A seller's row on the board at `t`: their price, and how it ended. */
export function rowAt(row: number, t: number) {
  let ask = LISTINGS[PICKS[row]].price;
  let offer = 0;
  let end: Message['end'] = null;
  for (const m of REPLAY.messages) {
    if (m.row !== row || m.at > t) continue;
    ask = m.ask;
    offer = m.offer;
    if (m.end) end = m.end;
  }
  return { ask, offer, end };
}

/** Four characters for each row of the board: what you want first, then the sellers' prices, or your haggle. */
export function boardAt(t: number): string[] {
  const price = (v: number) => `$${v}`.padStart(4, ' ').slice(-4);
  if (story.mode === 'game') {
    const g = story.game;
    const deal = g.talk.done === 'deal' ? price(g.talk.price) : g.talk.done ? '----' : '    ';
    return [price(g.ask), g.talk.offer ? price(g.talk.offer) : '    ', deal];
  }
  if (t < 1) return ['    ', '    ', '    '];
  if (t < TIMES.rows) return [price(WANT.max), t < 2 ? '    ' : price(Math.round(WANT.max * 0.7)), '    '];
  return [0, 1, 2].map((r) => {
    const { ask, end } = rowAt(r, t);
    return end === 'walked' ? '----' : price(ask);
  });
}

/** How many cards have landed by `t`. */
export const landedBy = (t: number) => LISTINGS.filter((_, i) => landTime(i) + TIMES.fall <= t).length;
/** Cards land in a shuffled order, so the pile grows all along the line at once. */
const ORDER = LISTINGS.map((_, i) => i).sort((a, b) => ((a * 37) % 41) - ((b * 37) % 41));
export const landTime = (i: number) => TIMES.deal[0] + (ORDER.indexOf(i) / (LISTINGS.length - 1)) * (TIMES.deal[1] - TIMES.deal[0] - TIMES.fall);

// ---- the page's view of it, kept in step without re-rendering on every frame

const listeners = new Set<() => void>();
export function publish() {
  story.version++;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
/** Re-renders the component whenever the story tells the page something changed; it then reads `story` directly. */
export const useStory = () => useSyncExternalStore(subscribe, () => story.version, () => 0);

// ---- the walkthrough's controls

/** Moves the replay to line k. With reduced motion, to the moment that line is about. */
export function goTo(k: number) {
  k = Math.max(0, Math.min(LAST, k));
  story.mode = 'tour';
  story.t = story.still && k < LAST ? BEATS[k + 1].at - 0.01 : BEATS[k].at + 0.001;
  if (k === LAST) story.playing = false;
  publish();
}
export const next = () => goTo(beatAt(story.t) + 1);
export const back = () => goTo(beatAt(story.t) - 1);
/** Pause and play; at the end, the replay starts again. */
export function pause() {
  if (story.mode === 'tour' && story.t >= END) {
    goTo(0);
    story.playing = !story.still;
  } else story.playing = !story.playing;
  publish();
}

/** What the page shows changes only at these moments, so it is told only then. */
const shown = (t: number) => `${[1, 2, TIMES.pick, TIMES.rows].filter((x) => t >= x).length}|${beatAt(t)}|${REPLAY.messages.filter((m) => m.at <= t + TYPING).length}|${sentBy(t).length}|${landedBy(t)}`;
/** How long before a message the other side is seen typing, in seconds. */
export const TYPING = 1.2;

/** Runs the replay or the visitor's haggle on by `dt` seconds. The scene calls it each frame while the world is open. */
export function tick(dt: number) {
  if (story.mode === 'game') return tickGame(dt);
  if (!story.playing) return;
  const was = shown(story.t);
  story.t += dt;
  if (story.t >= END) [story.t, story.playing] = [END + 0.001, false];
  if (!story.playing || shown(story.t) !== was) publish();
}

/** Back to the start, as when the world is opened. */
export function reset() {
  story.t = 0;
  story.landed = 0;
  story.mode = 'tour';
  story.playing = !story.still;
  publish();
}

// ---- the visitor's turn

/** How long the agent seems to take to reply, in seconds. */
const THINK = 1.1;

export function startGame() {
  const g = story.game;
  story.mode = 'game';
  story.playing = false;
  g.talk = new Talk(RESULT.asking);
  g.log = [];
  g.move = null;
  g.ask = RESULT.asking;
  g.phase = 'thinking';
  g.due = g.clock + THINK;
  publish();
}

export function send(choice: Choice) {
  const g = story.game;
  if (g.phase !== 'yours') return;
  g.log.push({ from: 'seller', say: choice.say });
  // Your price shows on the board at once; its answer comes after a moment.
  if (choice.move.kind === 'ask') g.ask = Math.min(g.ask, choice.move.price);
  g.move = choice;
  g.phase = 'thinking';
  g.due = g.clock + THINK;
  publish();
}

/** Runs the visitor's haggle on by `dt` seconds. */
export function tickGame(dt: number) {
  const g = story.game;
  g.clock += dt;
  if (g.phase !== 'thinking' || g.clock < g.due) return;
  const t = g.talk;
  const d = g.move ? t.reply(g.move.move) : t.open();
  g.log.push({ from: 'agent', say: d.say, why: d.why, action: d.action, offer: d.offer });
  g.phase = t.done ? 'over' : 'yours';
  publish();
}
export const gameChoices = () => (story.game.phase === 'yours' ? choices(story.game.talk) : []);
export { FAIR, RESULT, RULES };
