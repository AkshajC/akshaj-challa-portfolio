import { useSyncExternalStore } from 'react';
import { CAP, exitOf, makeMaze, type Maze, MUD, Naive, OPEN, Smart, WALL } from './maze';

/** Board sizes the visitor can pick, and the one each starts on. */
export const SIZES = [8, 12, 16] as const;
export const START_SIZE = 12;
/** Both sides move at the same pace until closest first is done: this many seconds for it, whatever the board. */
const RACE_SECONDS = 4;
/** After that, trying every route keeps the same pace this long, then fast-forwards over about this many seconds. */
const [HOLD, FORWARD] = [1.6, 4.5];
/** Never more than this many of its steps in one frame, so a frame never runs long. */
const MOST_PER_FRAME = 150_000;
/** After a drawing stroke ends, both start again this long after. */
const SETTLE = 0.45;

export type Tool = 'wall' | 'mud';
/**
 * Where the race is. `intro` while the cube opens, `waiting` while the visitor draws, `racing` at an even pace, `forward`
 * while trying every route is fast-forwarded, `done` once both have stopped.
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
  /** Seconds since this race began, and when closest first finished. */
  clock: 0,
  smartAt: -1,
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

/** Begin the race again on the current maze. `go` false waits for the visitor to finish drawing. */
export function restart(go = true) {
  Object.assign(race, fresh(race.maze), { clock: 0, smartAt: -1, carry: [0, 0], grow: 0, ff: 0 });
  race.phase = race.open < 2 ? 'intro' : go ? 'racing' : 'waiting';
  race.wait = go ? 0 : SETTLE;
  publish();
}

export function setMaze(maze: Maze) {
  race.maze = maze;
  race.version++;
  restart();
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
  restart(false);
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

/** Moves the race on by `dt` seconds. With reduced motion, both simply run to the end. */
export function advance(dt: number, still: boolean) {
  const { naive, smart } = race;
  if (race.phase === 'intro' || race.phase === 'done') return;
  if (race.phase === 'waiting') {
    if (race.wait > 0 && (race.wait -= dt) <= 0) restart();
    return;
  }
  if (still) {
    smart.run(Infinity);
    naive.run(MOST_PER_FRAME * 3);
  } else {
    race.clock += dt;
    const rate = Math.max(12, race.total / RACE_SECONDS);
    // Both at the same pace while closest first works.
    const even = (k: number, solver: Naive | Smart) => {
      race.carry[k] += rate * dt;
      const n = Math.floor(race.carry[k]);
      race.carry[k] -= n;
      if (n > 0) solver.run(n);
    };
    if (!smart.finished) even(1, smart);
    if (smart.finished && race.smartAt < 0) race.smartAt = race.clock;
    if (race.phase === 'racing') {
      even(0, naive);
      if (race.smartAt >= 0 && race.clock > race.smartAt + HOLD && !naive.done) {
        race.phase = 'forward';
        race.grow = growth(rate, CAP - naive.steps);
        race.ff = 0;
      }
    } else if (race.phase === 'forward') {
      race.ff += dt;
      race.carry[0] += rate * Math.exp(race.grow * race.ff) * dt;
      const n = Math.min(MOST_PER_FRAME, Math.floor(race.carry[0]));
      race.carry[0] = Math.min(race.carry[0] - n, MOST_PER_FRAME);
      if (n > 0) naive.run(n);
    }
  }
  if (smart.finished && naive.done) race.phase = 'done';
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
