import { useSyncExternalStore } from 'react';
import { Quaternion, Vector3 } from 'three';
import { views } from '../../gallery/state';
import { CHAIN, cuts, FEATURES, heightOf, rows, strikeX } from './layout';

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
  /**
   * Your turn: flag a trade if it is alone within this many cuts. `cut` eases toward `goal`. It starts at 7.0, where the
   * simulated day comes closest to the real model's precision 0.96 and recall 0.87: 33 flagged, 32 of the 40 planted caught.
   */
  threshold: { goal: 7, cut: 7, v: 0 },
  /** Where each quiet label in the scene sits on screen, and how clearly it shows. Written by the scene, read by the page. */
  marks: [] as { x: number; y: number; show: number }[],
};

views.scanner = story.view;

export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The trade the cuts follow, and the cuts the real tree makes on its way to it. */
export const subject = cuts.odd;
const STEPS = subject.steps;
/** Within the cuts chapter: when each cut sweeps in, and when the flagged trades turn red. */
const [FIRST, EACH, SWEEP, RED] = [2.05, 0.13, 0.09, [2.45, 2.58]];
/** Within the alert chapter: the threads fan out, the subscribers light, then the results. */
const [FAN, WAVE, MATRIX] = [[4.04, 4.2], [4.1, 4.3], [4.42, 4.62]];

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
    /** The glass goes; the trades drift into their k-means groups and take on each group's metal. */
    groups: smooth(2.68, 2.95, p),
    /** The field goes quiet and the first red trade becomes an alert. */
    alert: smooth(3.4, 3.95, p),
    fan: smooth(FAN[0], FAN[1], p),
    wave: smooth(WAVE[0], WAVE[1], p),
    /** The confusion matrix rises out of the floor. */
    matrix: smooth(MATRIX[0], MATRIX[1], p),
    /** Back to the whole field, for your own threshold. */
    yours: smooth(4.72, 4.97, p),
  };
}

/** Where the long chapters come to rest: after each cut, once the flagged trades are red, once the subscribers are lit, and at the results. */
export const STOPS = [...STEPS.map((_, k) => FIRST + k * EACH + SWEEP + 0.01), RED[1] + 0.02, WAVE[1] + 0.02, MATRIX[1] + 0.02];

/** With reduced motion there is no in-between: each chapter, and each beat of a long one, is shown finished. */
export const settled = (p: number) =>
  p < 0.5 ? 0 : p < 1.5 ? 1 : p < 2.75 ? RED[1] + 0.02 : p < 3.5 ? 3 : p < 4.5 ? WAVE[1] + 0.02 : p < 4.8 ? MATRIX[1] + 0.02 : 5;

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

/**
 * Each cut is a blade of glass standing where the real tree cut. It slides in edge first from behind the field toward the
 * viewer, and the trades on the side it throws away go dark as its edge passes them. All in the field's own coordinates.
 */
export const BLADE = { back: CHAIN.z[0] - 0.3, front: CHAIN.z[1] + 0.3, thick: 0.032, floor: 0.02 };
const DEPTH_OF_BLADE = BLADE.front - BLADE.back;
export const blades = STEPS.map((s, k) => {
  // The box the earlier cuts leave, which this blade spans.
  const before = kept(STEPS.map((_, n) => (n < k ? 1 : 0)));
  // Across strike the blade stands upright; by size it lies level at that height.
  const upright = s.axis === 2;
  const span: [number, number] = upright
    ? [BLADE.floor, heightOf(Math.min(before.hi[0], 6.2)) + 0.25]
    : [strikeX(Math.max(before.lo[2], -0.2)) - 0.08, strikeX(Math.min(before.hi[2], 0.36)) + 0.08];
  return { upright, at: upright ? strikeX(s.at) : BLADE.floor + heightOf(s.at), span, depth: DEPTH_OF_BLADE };
});
/** How far forward the blade's leading edge has come, from how far its cut has gone. */
export const leadOf = (amount: number) => BLADE.back + amount * DEPTH_OF_BLADE;
/** How clearly each blade shows: it fades in as it enters, steps back as later blades arrive, and quietens when the red appears. */
export function bladeShow(ph: ReturnType<typeof phases>, k: number) {
  const later = ph.cut.slice(k + 1).reduce((m, v) => Math.max(m, v), 0);
  return smooth(0, 0.12, ph.cut[k]) * (1 - 0.45 * later) * (1 - 0.45 * ph.red) * ph.space * (1 - ph.groups);
}
/** Whether cut `k`, `amount` of the way in, has set aside a trade with these features standing at depth `z`. */
export function setAside(k: number, amount: number, feat: ArrayLike<number>, z: number) {
  const s = STEPS[k];
  const side = s.keepBelow ? feat[s.axis] > s.at : feat[s.axis] < s.at;
  return side && amount > 0 && z < leadOf(amount);
}

/** A camera for each beat, circling a point in front of the wall: what it looks at, from which side, how high, how far, and its lens. */
export interface View { at: number[]; turn: number; rise: number; far: number; fov: number }
export const VIEWS: View[] = [
  // The tape
  { at: [-0.75, 0.45, 0], turn: 0.62, rise: 0.16, far: 8.6, fov: 29 },
  // The surface
  { at: [0.25, 0.05, 0.15], turn: -0.42, rise: 0.66, far: 10.4, fov: 29 },
  // The cuts
  { at: [0.75, 1.15, 0.1], turn: 0.3, rise: 0.17, far: 10.8, fov: 30 },
  // The groups
  { at: [0.45, 0.3, 0.3], turn: -0.12, rise: 0.8, far: 12, fov: 29 },
  // The alert
  { at: [4.1, 1.85, -0.4], turn: 0.08, rise: 0.12, far: 11.4, fov: 30 },
  // The results
  { at: [4.55, 0.25, 1.95], turn: 0.06, rise: 0.78, far: 6.2, fov: 30 },
  // Your turn
  { at: [0.45, 0.9, 0.1], turn: 0.18, rise: 0.3, far: 11, fov: 30 },
];
/** How far along the cameras each beat has moved, in order. */
export const travel = (ph: ReturnType<typeof phases>) => [ph.chain, ph.space, ph.groups, ph.alert, ph.matrix, ph.yours];

/** What the page's words need to know, published only when it changes. */
export interface Readout {
  /** How many cuts have been made. */
  cuts: number;
  /** The trade under the pointer, or -1. */
  hover: number;
  /** Which chapter the hover belongs to: 0 the tape, 2 the cuts, 3 the groups, 5 your turn. */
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
