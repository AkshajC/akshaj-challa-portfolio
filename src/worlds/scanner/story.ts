import { useSyncExternalStore } from 'react';
import { Quaternion, Vector3 } from 'three';
import { cuts, FEATURES, rows } from './layout';

/**
 * One number runs the whole story. The column of text sets `p` as it scrolls: 0 is the tape, 1 the surface, 2 to 3 the
 * cuts, and so on, one whole number per chapter. The scene eases `shown` toward it, and every piece works out where it is
 * from `shown` alone, so scrolling back plays everything backwards.
 */
export const story = {
  p: 0,
  shown: 0,
  v: 0,
  /** Dragging turns the surface. Where it was dragged to, and where it is on the way there. */
  orbit: { goal: 0, x: 0, v: 0 },
  pointer: { x: -1, y: -1, inside: false },
  /** The time of day on the tape, from 0 at the open to 1 at the close. */
  clock: 0.18,
  /** The camera the rig takes over from, while the scanner is open. */
  view: { pos: new Vector3(), quat: new Quaternion(), fov: 30 },
  /** Where the trade under the pointer is on screen, for the card beside it. */
  onMove: null as null | ((x: number, y: number, r: number) => void),
};

export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The trade the cuts follow, and the cuts the real tree makes on its way to it. */
export const subject = cuts.odd;
const STEPS = subject.steps;
/** Within the cuts chapter: when each cut sweeps in, and when the flagged trades turn red. */
const [FIRST, EACH, SWEEP, RED] = [2.06, 0.19, 0.13, [2.7, 2.9]];

/** How far each change of layout has gone, from `shown`. */
export function phases(p: number) {
  return {
    /** The tape lifts into the surface. */
    chain: smooth(0.4, 0.92, p),
    /** The surface settles and the pins rise to their full size, ready to be cut. */
    space: smooth(1.4, 1.92, p),
    /** Each cut, 0 to 1 as its glass sweeps to where it cuts. */
    cut: STEPS.map((_, k) => smooth(FIRST + k * EACH, FIRST + k * EACH + SWEEP, p)),
    red: smooth(RED[0], RED[1], p),
  };
}

/** Where the cuts chapter comes to rest: after each cut, and once the flagged trades are red. */
export const STOPS = [...STEPS.map((_, k) => FIRST + k * EACH + SWEEP + 0.01), RED[1] + 0.02];

/** With reduced motion there is no in-between: each chapter is shown finished. */
export const settled = (p: number) => (p < 0.6 ? 0 : p < 1.6 ? 1 : 3);

/** For each feature, the lowest and highest value across the trades, so a cut can sweep in from the edge. */
export const ranges = FEATURES.map((c) => {
  let [lo, hi] = [Infinity, -Infinity];
  for (const r of rows) [lo, hi] = [Math.min(lo, r[c]), Math.max(hi, r[c])];
  return [lo - 0.02, hi + 0.02];
});

/** The box of trades still in play: which part of each feature's range survives the cuts made so far. */
export function kept(cut: number[], lo = [0, 0, 0], hi = [0, 0, 0]) {
  for (let a = 0; a < 3; a++) [lo[a], hi[a]] = ranges[a];
  STEPS.forEach((s, k) => {
    if (cut[k] <= 0) return;
    if (s.keepBelow) hi[s.axis] += (Math.min(hi[s.axis], s.at) - hi[s.axis]) * cut[k];
    else lo[s.axis] += (Math.max(lo[s.axis], s.at) - lo[s.axis]) * cut[k];
  });
  return { lo, hi };
}

/** A camera for each chapter, circling a point in front of the wall: what it looks at, from which side, how high, how far, and its lens. */
export const VIEWS = [
  { at: [-0.75, 0.45, 0], turn: 0.62, rise: 0.16, far: 8.6, fov: 29 },
  { at: [0.25, 0.05, 0.15], turn: -0.42, rise: 0.66, far: 10.4, fov: 29 },
  { at: [0.75, 1.15, 0.1], turn: 0.3, rise: 0.17, far: 10.8, fov: 30 },
];

/** What the page's words need to know, published only when it changes. */
export interface Readout {
  /** How many cuts have been made. */
  cuts: number;
  /** The trade under the pointer, or -1. */
  hover: number;
  /** Which chapter the hover belongs to. */
  chapter: number;
}
let readout: Readout = { cuts: 0, hover: -1, chapter: 0 };
const listeners = new Set<() => void>();
export function publish(next: Partial<Readout>) {
  if (Object.entries(next).every(([k, v]) => readout[k as keyof Readout] === v)) return;
  readout = { ...readout, ...next };
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const useReadout = <T,>(pick: (r: Readout) => T) => useSyncExternalStore(subscribe, () => pick(readout), () => pick(readout));
export const getReadout = () => readout;
