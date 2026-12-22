import { useSyncExternalStore } from 'react';
import { CAP, exitOf, makeMaze, type Maze, MUD, Naive, OPEN, Smart, WALL } from './maze';
import { BEATS, FIRST_RUN } from './walkthrough';

/** Board sizes the visitor can pick, and the one each starts on. */
export const SIZES = [8, 12, 16] as const;
export const START_SIZE = 12;
/** Both sides move at the same pace, set so closest first takes this many seconds, whatever the board. */
const RACE_SECONDS = 4;
/** The fast-forward reaches the end of trying every route in about this many seconds. */
const FORWARD = 4.5;
/** Never more than this many of its steps in one frame, so a frame never runs long. */
const MOST_PER_FRAME = 150_000;
/** After a drawing stroke ends, both start again this long after. */
const SETTLE = 0.45;

export type Tool = 'wall' | 'mud';
/**
 * Where the race is. `intro` while the cube opens, `waiting` while the visitor draws, `racing` while the walkthrough moves
 * it at an even pace, `forward` while trying every route is fast-forwarded, `done` once both have stopped.
 */
export type Phase = 'intro' | 'waiting' | 'racing' | 'forward' | 'done';

function fresh(maze: Maze) {
  const naive = new Naive(maze);
  const smart = new Smart(maze);
  // How many steps closest first will take, to set the pace: cheap, so it is simply run once ahead.
  const ahead = new Smart(maze);
  ahead.run(Infinity);
  return { naive, smart, total: Math.max(1, ahead.steps) };
}

const first = makeMaze(START_SIZE, 1);
export const race = {
  maze: first,
  seed: 1,
  ...fresh(first),
  phase: 'intro' as Phase,
  /** Which line of the walkthrough shows, how long it has shown, and whether the visitor paused it. */
  beat: 0,
  t: 0,
  paused: false,
  /** How far each side had got when each line began, so going back can replay the race to that moment exactly. */
  marks: [] as ({ naive: number; smart: number } | undefined)[],
  /** Reduced motion: nothing plays on its own, and each line shows its moment already reached. */
  still: false,
  /** Fractional steps carried over between frames. */
  carry: [0, 0],
  /** The fast-forward's growth rate, and how long it has run. */
  grow: 0,
  ff: 0,
  /** Seconds left before a race starts on its own after an edit. */
  wait: 0,
  tool: 'wall' as Tool,
  /** Bumped whenever the maze changes, so the scene redraws its walls and mud. */
  version: 0,
  /** The cube opening, 0 shut to 2 opened into the boards. */
  open: 0,
  /** The square under the pointer, or -1. */
  hover: -1,
  /** The free part of the screen for the boards, in CSS pixels, measured by the page. */
  frame: null as null | { l: number; t: number; r: number; b: number },
  /** Where each board's name sits on screen, and how clearly. Written by the scene, read by the page. */
  labels: [{ x: 0, y: 0, show: 0 }, { x: 0, y: 0, show: 0 }],
  /** Set by the scene: which square of which board is under a point on screen. */
  pick: null as null | ((x: number, y: number) => { board: number; cell: number } | null),
};

const LAST = BEATS.length - 1;
/** Steps a second for both sides while they move at an even pace. */
const rate = () => Math.max(12, race.total / RACE_SECONDS);

function settle() {
  if (race.phase === 'intro' || race.phase === 'waiting') return;
  race.phase = race.smart.finished && race.naive.done ? 'done' : BEATS[race.beat].run === 'forward' ? 'forward' : 'racing';
}

/** Starts line k with the race as it stands. */
function enter(k: number) {
  race.beat = k;
  race.t = 0;
  race.carry = [0, 0];
  if (BEATS[k].run === 'forward') {
    race.grow = growth(rate(), CAP - race.naive.steps);
    race.ff = 0;
  }
  // With reduced motion each line shows its moment already reached, except the fast-forward: its line says the left is
  // still going, so it shows the left mid-run, and the next line finishes it.
  if (race.still && BEATS[k].run !== 'forward') finish();
  settle();
}

/** Moves on to line k, past any that aren't true of this maze, and notes where the race stood. */
function go(k: number) {
  while (k < LAST && BEATS[k].skip?.(race)) k++;
  race.marks[k] = { naive: race.naive.steps, smart: race.smart.steps };
  enter(k);
}

/** Brings the race to where the current line ends: what skipping ahead, or reduced motion, shows. */
function finish() {
  const b = BEATS[race.beat];
  const { naive, smart } = race;
  const left = Number.isFinite(b.hold) ? Math.max(0, Math.round(rate() * (b.hold - race.t))) : 0;
  if (b.run === 'left') naive.run(left);
  if (b.run === 'both') {
    naive.run(Math.max(left, race.total - smart.steps));
    smart.run(Infinity);
  }
  if (b.run === 'forward') naive.run(CAP);
  race.t = Math.max(race.t, Number.isFinite(b.hold) ? b.hold : 0);
}

/** Back to line k, with both sides replayed to exactly where they were when it began. */
function replay(k: number) {
  while (k > 0 && !race.marks[k]) k--;
  const m = race.marks[k] ?? { naive: 0, smart: 0 };
  Object.assign(race, fresh(race.maze));
  race.smart.run(m.smart);
  race.naive.run(m.naive);
  race.phase = 'racing';
  enter(k);
}

const steering = () => race.phase !== 'intro' && race.phase !== 'waiting';
export function next() {
  if (!steering() || race.beat >= LAST) return;
  finish();
  go(race.beat + 1);
  publish();
}
export function back() {
  if (!steering() || race.beat === 0) return;
  replay(race.beat - 1);
  publish();
}
/** To line k, by replaying back to it or skipping ahead through each line before it. */
export function jump(k: number) {
  if (!steering() || k === race.beat) return;
  if (k < race.beat) replay(k);
  else while (race.beat < Math.min(k, LAST)) (finish(), go(race.beat + 1));
  publish();
}
export function pause(paused = !race.paused) {
  race.paused = paused;
  publish();
}

/** Begin again on the current maze, at line `from`. `start` false waits for the visitor to finish drawing. */
export function restart(from = 0, start = true) {
  Object.assign(race, fresh(race.maze), { carry: [0, 0], grow: 0, ff: 0, marks: [], paused: false, beat: from, t: 0 });
  race.phase = race.open < 2 ? 'intro' : start ? 'racing' : 'waiting';
  race.wait = start ? 0 : SETTLE;
  if (race.phase === 'racing') go(from);
  publish();
}

export function setMaze(maze: Maze) {
  race.maze = maze;
  race.version++;
  restart(FIRST_RUN);
}
export const setSize = (n: number) => setMaze(makeMaze(n, (race.seed = 1)));
export const newMaze = () => setMaze(makeMaze(race.maze.n, ++race.seed));
export function setTool(tool: Tool) {
  race.tool = tool;
  publish();
}

/** What a stroke that starts on square k does: add the tool's ground there, or clear it if it is already that. */
export function strokeFrom(k: number) {
  const want = race.tool === 'wall' ? WALL : MUD;
  return race.maze.cells[k] === want ? OPEN : want;
}
/** Paints one square during a stroke. The start and exit stay open. Returns whether anything changed. */
export function paint(k: number, to: number) {
  if (k <= 0 || k === exitOf(race.maze) || race.maze.cells[k] === to) return false;
  race.maze.cells[k] = to;
  race.version++;
  restart(FIRST_RUN, false);
  return true;
}
/** The stroke has ended: start again shortly. */
export const release = () => void (race.phase === 'waiting' && (race.wait = SETTLE));

/** The fast-forward's growth rate, so that `left` more steps take about FORWARD seconds starting from `rate` a second. */
function growth(rate: number, left: number) {
  let [lo, hi] = [0.01, 12];
  for (let i = 0; i < 40; i++) {
    const k = (lo + hi) / 2;
    if ((rate / k) * (Math.exp(k * FORWARD) - 1) < left) lo = k;
    else hi = k;
  }
  return lo;
}

/** Moves the walkthrough, and the race under it, on by `dt` seconds. With reduced motion nothing plays on its own. */
export function advance(dt: number, still: boolean) {
  if (race.still !== still) (race.still = still), publish();
  if (race.phase === 'intro') return;
  if (race.phase === 'waiting') {
    if (race.wait > 0 && (race.wait -= dt) <= 0) restart(race.beat);
    return;
  }
  if (still || race.paused) return;
  const { naive, smart } = race;
  const b = BEATS[race.beat];
  race.t += dt;
  const even = (k: number, solver: Naive | Smart) => {
    race.carry[k] += rate() * dt;
    const n = Math.floor(race.carry[k]);
    race.carry[k] -= n;
    if (n > 0) solver.run(n);
  };
  if (b.run === 'left' || b.run === 'both') even(0, naive);
  if (b.run === 'both' && !smart.finished) even(1, smart);
  if (b.run === 'forward') {
    race.ff += dt;
    race.carry[0] += rate() * Math.exp(race.grow * race.ff) * dt;
    const n = Math.min(MOST_PER_FRAME, Math.floor(race.carry[0]));
    race.carry[0] = Math.min(race.carry[0] - n, MOST_PER_FRAME);
    if (n > 0) naive.run(n);
  }
  settle();
  if (race.t >= b.hold && (b.until?.(race) ?? true) && race.beat < LAST) go(race.beat + 1);
  publish();
}

/** What the page's words need, published only when it changes. */
export interface Readout {
  phase: Phase;
  smartDone: boolean;
  naiveDone: boolean;
  capped: boolean;
  found: boolean;
  /** Closest first's answer, and trying every route's best so far. */
  best: number;
  naiveBest: number;
  smartSteps: number;
  /** Trying every route's count, once it has stopped. */
  naiveSteps: number;
  n: number;
  tool: Tool;
  version: number;
  beat: number;
  paused: boolean;
  still: boolean;
}
const read = (): Readout => ({
  phase: race.phase,
  smartDone: race.smart.finished,
  naiveDone: race.naive.done,
  capped: race.naive.capped,
  found: race.smart.found,
  best: race.smart.best,
  naiveBest: race.naive.done ? race.naive.best : 0,
  smartSteps: race.smart.finished ? race.smart.steps : 0,
  naiveSteps: race.naive.done ? race.naive.steps : 0,
  n: race.maze.n,
  tool: race.tool,
  version: race.version,
  beat: race.beat,
  paused: race.paused,
  still: race.still,
});
let readout = read();
const listeners = new Set<() => void>();
export function publish() {
  const next = read();
  if ((Object.keys(next) as (keyof Readout)[]).every((k) => next[k] === readout[k])) return;
  readout = next;
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const useRace = <T,>(pick: (r: Readout) => T) => useSyncExternalStore(subscribe, () => pick(readout), () => pick(readout));
