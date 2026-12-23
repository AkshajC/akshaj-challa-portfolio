import { useSyncExternalStore } from 'react';
import { AUTON, type Leg, type Point, ROUTINE } from './field';
import { DEFAULTS, type Frame, type Run, runBoth } from './sim';

export type Mode = 'pursuit' | 'naive' | 'both';

/** A line of the walkthrough, and when in the run it belongs. */
export interface Beat { t: number; text: string }

const copy = (legs: Leg[]): Leg[] => legs.map((l) => ({ ...l, points: l.points.map((p) => [p[0], p[1]] as const) }));
const one = (v: number) => v.toFixed(1);

/** What the visitor has chosen, and the run it gives. The scene reads it every frame; React hears about it through `publish`. */
export const run = {
  mode: 'both' as Mode,
  lookahead: DEFAULTS.lookahead,
  speed: DEFAULTS.speed,
  legs: copy(ROUTINE),
  result: runBoth({ ...DEFAULTS, legs: ROUTINE }),
  /** Where playback is, in seconds of the run, and whether it is moving. */
  t: 0,
  playing: true,
  /** How fast the run plays: slowed where lines of the walkthrough come close together, so each can be read. */
  rate: 1,
  /** The field point under a spot on the screen. Set by the scene. */
  pick: null as null | ((x: number, y: number) => Point | null),
  /** The waypoint under the pointer or being dragged, as [leg, point], or null. */
  hover: null as null | [number, number],
  drag: null as null | [number, number],
  /** The latest frames, for the math panel. Written by the scene. */
  now: null as null | Frame,
  /** Where the quiet labels sit on screen: the lookahead circle, the goal point. */
  marks: [] as { x: number; y: number; show: number }[],
  /** Bumped when the run changes, so the scene rebuilds its lines. */
  version: 0,
};

export function rerun() {
  run.result = runBoth({ lookahead: run.lookahead, speed: run.speed, legs: run.legs });
  run.version++;
  publish();
}
export function resetPath() {
  run.legs = copy(ROUTINE);
  rerun();
  replay();
}
export function replay() {
  run.t = 0;
  run.playing = true;
  publish();
}

/** How long the current mode plays for, with a moment's rest at the end. */
/** Each line of the walkthrough stays at least this long, in seconds, slowing the run if it must. */
export const READ = 2.6;
export const length = () => (run.mode === 'pursuit' ? run.result.pursuit.time : run.result.naive.time) + 2.6;

const when = (r: Run, kind: string, n = 0) => r.events.filter((e) => e.kind === kind)[n]?.t ?? 0;
/** Where on the second leg pure pursuit drives slowest: the tightest turn. */
function tightest(r: Run) {
  let slow = Infinity, at = 0;
  r.frames.forEach((f, i) => {
    if (f.leg !== 1 || f.along < 0.1 || f.along > 0.9) return;
    const s = Math.abs(f.speed);
    if (s < slow) [slow, at] = [s, i];
  });
  return at * (r.frames.length > 1 ? r.time / (r.frames.length - 1) : 0);
}

/** Rings on the goal by the end of the 15 seconds, the preload included. */
export const ringsBy = (r: Run, limit = AUTON) => r.events.filter((e) => e.kind === 'ring' && e.t <= limit).length + (when(r, 'clamp') <= limit ? 1 : 0);

/** The walkthrough: one short line at a time, timed to what the robot is doing. */
export function beats(): Beat[] {
  const { pursuit: p, naive: n } = run.result;
  if (run.mode === 'naive') {
    const over = n.time > AUTON;
    return [
      { t: 0, text: 'This version turns on the spot to face its next point.' },
      { t: 0.9, text: 'Then it drives straight there, and stops.' },
      { t: when(n, 'clamp'), text: 'It backs into the goal the same way and clamps it.' },
      { t: when(n, 'clamp') + 2.2, text: 'Every corner costs a stop and a turn.' },
      ...(over ? [{ t: AUTON, text: 'The 15 seconds run out before it reaches the ladder.' }] : []),
      { t: n.time, text: `Finished in ${one(n.time)} s, with ${n.stops} stops. Pure pursuit took ${one(p.time)} s.` },
    ];
  }
  const clamp = when(p, 'clamp');
  const ring = when(p, 'ring');
  const lines: Beat[] = [
    { t: 0, text: 'No driver. The robot follows a route it was given before the match.' },
    { t: 0.35, text: 'First it backs up to a mobile goal, the post that holds rings.' },
    { t: clamp, text: 'A clamp grabs the goal. Rings it picks up now go onto it.' },
    { t: clamp + 0.55, text: 'It doesn’t aim at the end. It aims at a point just ahead.' },
    { t: Math.max(clamp + 1.5, ring - 0.9), text: 'That point slides along the route, so the robot curves instead of stopping.' },
    { t: ring + 0.15, text: 'Each ring it drives over rides up onto the goal.' },
    { t: tightest(p) - 0.5, text: 'A tight turn: it slows down, then speeds back up.' },
    { t: p.time, text: `Finished in ${one(p.time)} s, stopping only to grab the goal.` },
  ];
  if (run.mode === 'both') {
    lines.splice(5, 0, { t: ring + 1.1, text: 'The grey robot stops and turns at every point. Watch it fall behind.' });
    lines.push({
      t: n.time > AUTON ? AUTON : n.time,
      text: n.time > AUTON ? `Turn, then drive needs ${one(n.time)} s, past the 15-second limit.` : `Turn, then drive needs ${one(n.time)} s.`,
    });
    lines.sort((a, b) => a.t - b.t);
  }
  // Halfway between the line before the finish and the finish itself.
  const end = lines.findIndex((b) => b.t === p.time);
  lines.splice(end, 0, { t: (lines[end - 1].t + p.time) / 2, text: 'This is the same technique our real robot runs in competition.' });
  return lines;
}

/** Which line is showing at time t. */
export const beatAt = (list: Beat[], t: number) => Math.max(0, list.findLastIndex((b) => b.t <= t + 1e-6));

/** React's view: what changes now and then, not every frame. */
export interface View { mode: Mode; playing: boolean; beat: number; lookahead: number; speed: number; version: number }
let view: View = { mode: run.mode, playing: run.playing, beat: 0, lookahead: run.lookahead, speed: run.speed, version: 0 };
const listeners = new Set<() => void>();
export function publish(beat = view.beat) {
  const next: View = { mode: run.mode, playing: run.playing, beat, lookahead: run.lookahead, speed: run.speed, version: run.version };
  if ((Object.keys(next) as (keyof View)[]).every((k) => next[k] === view[k])) return;
  view = next;
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const useView = <T,>(pick: (v: View) => T) => useSyncExternalStore(subscribe, () => pick(view), () => pick(view));
