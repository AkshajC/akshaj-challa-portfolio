/**
 * The simulation: Ranger 2.0 as a two-sided drive (left and right wheels, 11.42 in apart) running the routine two ways.
 *
 * Pure pursuit: each moment, find the point on the path one lookahead distance L away, and steer along the circle through
 * that point that leaves the robot going the way it faces. In the robot's frame, with the goal point x inches to the side,
 * that circle's curvature is 2x / L². Speed follows the path: slower where it bends, down to a stop at each leg's end.
 *
 * Turn, then drive: at each waypoint, stop, turn on the spot to face the next one, and drive straight to it.
 *
 * Both get the same top wheel speed and the same acceleration, and both wheels answer their commands a little late, as
 * real motors do. Everything is worked in fixed steps of 1/240 s, so the result is the same on every screen.
 */
import { GOALS, type Point, RINGS, ROBOT, ROUTINE, type Leg } from './field.ts';

export interface Settings { lookahead: number; speed: number; legs: Leg[] }
export const DEFAULTS = { lookahead: 15, speed: 50 };

const DT = 1 / 240;
/** Every 4th step is kept, so playback has 60 frames a second to blend between. */
const KEEP = 4;
export const FRAME = DT * KEEP;
const ACCEL = 90; // in/s², for both versions
const SIDEWAYS = 70; // in/s²: the most sideways acceleration pure pursuit plans for on a bend
const LAG = 0.13; // s: how long a wheel takes to answer a new speed
const CLAMP = 0.3; // s: the clamp closing
const INTAKE = 5; // in: how near the intake must pass a ring to take it
const T = ROBOT.track;

/** One frame of a run. */
export interface Frame {
  x: number; y: number; heading: number;
  left: number; right: number; speed: number;
  /** Pure pursuit only: the goal point, in field inches, and in the robot's frame (x to its left, y ahead). */
  gx: number; gy: number; lx: number; ly: number; reach: number; curvature: number;
  /** Signed distance from the path, in inches (+ left of it), and the angle to the path's direction, in radians. */
  offPath: number; offHeading: number;
  /** Which leg, and how far along that leg's path (0 to 1). */
  leg: number; along: number;
  dir: 1 | -1;
}
export type Event = { t: number; kind: 'clamp' | 'ring' | 'stop' | 'end'; ring?: number; slow?: number };
export interface Run { frames: Frame[]; events: Event[]; time: number; rings: number; stops: number; paths: Point[][] }

/** The path through a leg's waypoints: a centripetal Catmull-Rom curve, resampled every inch, with the speed it allows at each point. */
export function pathOf(points: Point[], top: number) {
  const pts: Point[] = [];
  const P = points;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    // Ends get a mirrored neighbour, so the curve leaves and arrives straight.
    const a = i === 0 ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]] : p0;
    const d = i === P.length - 2 ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]] : p3;
    const k = (u: readonly number[], v: readonly number[]) => Math.max(1e-4, Math.hypot(v[0] - u[0], v[1] - u[1]) ** 0.5);
    const t0 = 0, t1 = t0 + k(a, p1), t2 = t1 + k(p1, p2), t3 = t2 + k(p2, d);
    const n = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 2));
    for (let s = 0; s < n; s++) {
      const t = t1 + ((t2 - t1) * s) / n;
      const lerp = (u: readonly number[], v: readonly number[], a0: number, a1: number) => {
        const w = (t - a0) / (a1 - a0);
        return [u[0] + (v[0] - u[0]) * w, u[1] + (v[1] - u[1]) * w];
      };
      const A1 = lerp(a, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, d, t2, t3);
      const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
      const C = lerp(B1, B2, t1, t2);
      pts.push([C[0], C[1]]);
    }
  }
  pts.push(P[P.length - 1]);
  // Even one-inch spacing, by distance along the curve.
  const even: Point[] = [pts[0]];
  let walked = 0, next = 1;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const seg = Math.hypot(bx - ax, by - ay);
    while (walked + seg >= next) {
      const w = (next - walked) / seg;
      even.push([ax + (bx - ax) * w, ay + (by - ay) * w]);
      next++;
    }
    walked += seg;
  }
  const last = P[P.length - 1];
  if (Math.hypot(even.at(-1)![0] - last[0], even.at(-1)![1] - last[1]) > 0.05) even.push(last);
  // Curvature from each point and its neighbours, then the speed a bend allows, then slowing in time for the end.
  const n = even.length;
  const bend = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const [a, b, c] = [even[Math.max(0, i - 3)], even[i], even[Math.min(n - 1, i + 3)]];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    bend[i] = ab * bc * ca > 1e-9 ? (4 * area) / (ab * bc * ca) : 0;
  }
  const speed = new Float64Array(n);
  for (let i = 0; i < n; i++) speed[i] = Math.min(top, Math.sqrt(SIDEWAYS / Math.max(bend[i], 1e-6)));
  speed[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) speed[i] = Math.min(speed[i], Math.sqrt(speed[i + 1] ** 2 + 2 * ACCEL * Math.hypot(even[i + 1][0] - even[i][0], even[i + 1][1] - even[i][1])));
  return { points: even, speed, bend };
}

interface Body { x: number; y: number; heading: number; left: number; right: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Wheels chase their commands with a short lag, and never change faster than the acceleration limit allows. */
function drive(b: Body, wantL: number, wantR: number) {
  const k = 1 - Math.exp(-DT / LAG);
  const most = ACCEL * 2 * DT;
  b.left += Math.max(-most, Math.min(most, (wantL - b.left) * k));
  b.right += Math.max(-most, Math.min(most, (wantR - b.right) * k));
  const v = (b.left + b.right) / 2;
  const w = (b.right - b.left) / T;
  b.x += v * Math.cos(b.heading + (w * DT) / 2) * DT;
  b.y += v * Math.sin(b.heading + (w * DT) / 2) * DT;
  b.heading = wrap(b.heading + w * DT);
}

/** Rings the intake passes over, once the goal is on: the top ring of a stack, in our colour, and then the one below if blue. */
class Intake {
  taken = new Set<number>();
  events: Event[] = [];
  check(b: Body, t: number, dir: number, clamped: boolean) {
    if (!clamped || dir < 0) return;
    const ix = b.x + Math.cos(b.heading) * ROBOT.front;
    const iy = b.y + Math.sin(b.heading) * ROBOT.front;
    for (const r of RINGS) {
      if (this.taken.has(r.id) || r.colour !== 'blue') continue;
      if (Math.hypot(ix - r.at[0], iy - r.at[1]) > INTAKE) continue;
      // A ring under another must wait for the one on top to go.
      const above = RINGS.find((o) => o.at === r.at && o.level > r.level && !this.taken.has(o.id));
      if (above) continue;
      this.taken.add(r.id);
      this.events.push({ t, kind: 'ring', ring: r.id });
    }
  }
}

function frameOf(b: Body, leg: number, along: number, dir: 1 | -1, extra?: Partial<Frame>): Frame {
  return {
    x: b.x, y: b.y, heading: b.heading, left: b.left, right: b.right, speed: (b.left + b.right) / 2,
    gx: NaN, gy: NaN, lx: 0, ly: 0, reach: 0, curvature: 0, offPath: 0, offHeading: 0, leg, along, dir, ...extra,
  };
}

/** Where the first leg starts, facing the way it will be driven. */
export function startOf(legs: Leg[]): Body {
  const [a, b] = legs[0].points;
  const travel = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return { x: a[0], y: a[1], heading: wrap(legs[0].dir > 0 ? travel : travel + Math.PI), left: 0, right: 0 };
}

/** Counts each time the robot comes to rest mid-routine. */
function stops(frames: Frame[]) {
  let moving = false, n = 0;
  for (const f of frames) {
    const s = Math.max(Math.abs(f.left), Math.abs(f.right));
    if (s > 4) moving = true;
    else if (moving && s < 0.5) [moving, n] = [false, n + 1];
  }
  return Math.max(0, n - 1); // the final stop is the finish, not a stop
}

export function pursue({ lookahead: L, speed: top, legs }: Settings): Run {
  const b = startOf(legs);
  const frames: Frame[] = [];
  const intake = new Intake();
  const events = intake.events;
  const paths: Point[][] = [];
  let t = 0, step = 0, clamped = false;
  const keep = (f: Frame) => void (step++ % KEEP === 0 && frames.push(f));

  legs.forEach((leg, li) => {
    const { points, speed } = pathOf(leg.points, top);
    paths.push(points);
    const n = points.length;
    let near = 0; // the nearest path point so far: it only moves forward
    let look = 0; // where the goal point is, as a fractional index: it only moves forward too
    let want = 0; // the speed asked for, eased to the acceleration limit
    let finished = false;
    const dir = leg.dir;
    const endX0 = points[n - 1][0] - points[n - 4][0], endY0 = points[n - 1][1] - points[n - 4][1];
    const endX = endX0 / Math.hypot(endX0, endY0), endY = endY0 / Math.hypot(endX0, endY0);
    for (let guard = 0; guard < 240 * 30; guard++) {
      // Nearest point, searching a little way ahead of the last.
      let best = Infinity;
      for (let i = near; i < Math.min(n, near + Math.max(40, L * 3)); i++) {
        const d = Math.hypot(points[i][0] - b.x, points[i][1] - b.y);
        if (d < best) [best, near] = [d, i];
      }
      // The goal point: the furthest place along the path where it crosses the lookahead circle.
      let found = -1;
      for (let i = Math.floor(look); i < n - 1; i++) {
        const [ax, ay] = points[i], [cx, cy] = points[i + 1];
        const [dx, dy] = [cx - ax, cy - ay], [fx, fy] = [ax - b.x, ay - b.y];
        const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - L * L;
        const disc = B * B - 4 * A * C;
        if (disc < 0) continue;
        const s = Math.sqrt(disc);
        for (const u of [(-B + s) / (2 * A), (-B - s) / (2 * A)]) if (u >= 0 && u <= 1 && i + u > look && i + u > found) found = i + u;
        if (found >= 0 && i > found + 1) break;
        if (i - near > L * 2.5) break;
      }
      // Past the end the path carries straight on, so near the finish the goal point stays a full L ahead and steering stays calm.
      const [ex0, ey0] = points[n - 1];
      const remain = near < n - 3 ? n - 1 - near : (ex0 - b.x) * endX + (ey0 - b.y) * endY;
      let g: Point;
      if (found >= 0) {
        look = found;
        const gi = Math.min(n - 2, Math.floor(look)), gu = look - gi;
        g = [points[gi][0] + (points[gi + 1][0] - points[gi][0]) * gu, points[gi][1] + (points[gi + 1][1] - points[gi][1]) * gu];
      } else if (remain > L) {
        // Too far off the path for the circle to meet it: aim at the point L further along than the nearest.
        look = Math.max(look, Math.min(n - 1, near + L));
        g = points[Math.floor(look)];
      } else {
        // Where the circle meets the line on from the end.
        const [fx, fy] = [ex0 - b.x, ey0 - b.y];
        const B = 2 * (fx * endX + fy * endY), C = fx * fx + fy * fy - L * L;
        const u = (-B + Math.sqrt(Math.max(0, B * B - 4 * C))) / 2;
        g = [ex0 + endX * Math.max(0, u), ey0 + endY * Math.max(0, u)];
        look = n - 1;
      }
      // Into the robot's frame. Reversing, the robot's back leads, so it steers as if facing backwards.
      const face = dir > 0 ? b.heading : b.heading + Math.PI;
      const [ex, ey] = [g[0] - b.x, g[1] - b.y];
      const ahead = ex * Math.cos(face) + ey * Math.sin(face);
      const side = -ex * Math.sin(face) + ey * Math.cos(face);
      const reach = Math.max(1e-3, Math.hypot(ahead, side));
      const curvature = (2 * side) / (reach * reach);
      // Speed from the path, eased.
      const done: boolean = remain < 0.3 || finished;
      finished ||= done;
      const goal = done ? 0 : Math.max(4, Math.min(speed[near], top, Math.sqrt(2 * ACCEL * Math.max(0, remain - 0.3))));
      want += Math.max(-ACCEL * DT, Math.min(ACCEL * DT, goal - want));
      let vl = want * (1 - (curvature * T) / 2), vr = want * (1 + (curvature * T) / 2);
      const big = Math.max(Math.abs(vl), Math.abs(vr));
      if (big > top) [vl, vr] = [(vl * top) / big, (vr * top) / big];
      if (dir < 0) [vl, vr] = [-vr, -vl];
      drive(b, vl, vr);
      t += DT;
      intake.check(b, t, dir, clamped);
      // How far off the path, and how far off its direction.
      const p = points[near], q = points[Math.min(n - 1, near + 1)], o = points[Math.max(0, near - 1)];
      const tang = Math.atan2(q[1] - o[1], q[0] - o[0]);
      const offPath = -(b.x - p[0]) * Math.sin(tang) + (b.y - p[1]) * Math.cos(tang);
      keep(frameOf(b, li, near / (n - 1), dir, { gx: g[0], gy: g[1], lx: side, ly: ahead, reach: L, curvature, offPath, offHeading: wrap(face - tang) }));
      if (done && Math.abs(b.left) + Math.abs(b.right) < 0.4) break;
      if (done) want = 0;
    }
    b.left = b.right = 0;
    if (leg.then === 'clamp') {
      events.push({ t, kind: 'clamp' });
      for (let k = 0; k < CLAMP / DT; k++) ((t += DT), keep(frameOf(b, li, 1, dir)));
      clamped = true;
    } else if (leg.then === 'end') events.push({ t, kind: 'end' });
  });
  frames.push(frameOf(b, legs.length - 1, 1, legs.at(-1)!.dir));
  return finish(frames, events, t, paths);
}

/** Turn, then drive: through the same waypoints, a stop, a turn on the spot and a straight drive for each. */
export function turnThenDrive({ speed: top, legs }: Settings): Run {
  const b = startOf(legs);
  const frames: Frame[] = [];
  const intake = new Intake();
  const events = intake.events;
  const paths: Point[][] = [];
  let t = 0, step = 0, clamped = false;
  const keep = (f: Frame) => void (step++ % KEEP === 0 && frames.push(f));
  // A wheel speed profile that speeds up, cruises and slows to arrive with `left` to go: the speed for what is left.
  const profile = (left: number, top: number) => Math.min(top, Math.sqrt(2 * ACCEL * Math.max(0, left)));

  legs.forEach((leg, li) => {
    const dir = leg.dir;
    paths.push(leg.points.slice());
    for (let k = 1; k < leg.points.length; k++) {
      const [tx, ty] = leg.points[k];
      // Turn on the spot to face it (or face away, in reverse).
      const travel = Math.atan2(ty - b.y, tx - b.x);
      const face = dir > 0 ? travel : travel + Math.PI;
      for (let guard = 0; guard < 240 * 5; guard++) {
        const err = wrap(face - b.heading);
        if (Math.abs(err) < 0.01 && Math.abs(b.left) + Math.abs(b.right) < 0.4) break;
        const wheel = Math.sign(err) * profile((Math.abs(err) * T) / 2, top * 0.7);
        drive(b, -wheel, wheel);
        t += DT;
        keep(frameOf(b, li, (k - 1) / (leg.points.length - 1), dir));
      }
      b.left = b.right = 0;
      b.heading = wrap(face);
      // Then straight there, holding the heading with a gentle correction.
      const sx = b.x, sy = b.y;
      const length = Math.hypot(tx - sx, ty - sy);
      for (let guard = 0; guard < 240 * 10; guard++) {
        const gone = (b.x - sx) * Math.cos(travel) + (b.y - sy) * Math.sin(travel);
        const left = length - gone;
        if (left < 0.3 && Math.abs(b.left) + Math.abs(b.right) < 0.4) break;
        const v = dir * profile(left, top);
        const fix = wrap(face - b.heading) * 30;
        drive(b, v - fix, v + fix);
        t += DT;
        intake.check(b, t, dir, clamped);
        keep(frameOf(b, li, (k - 1 + Math.min(1, gone / length)) / (leg.points.length - 1), dir));
      }
      b.left = b.right = 0;
    }
    if (leg.then === 'clamp') {
      events.push({ t, kind: 'clamp' });
      for (let k = 0; k < CLAMP / DT; k++) ((t += DT), keep(frameOf(b, li, 1, dir)));
      clamped = true;
    } else if (leg.then === 'end') events.push({ t, kind: 'end' });
  });
  frames.push(frameOf(b, legs.length - 1, 1, legs.at(-1)!.dir));
  return finish(frames, events, t, paths);
}

function finish(frames: Frame[], events: Event[], time: number, paths: Point[][]): Run {
  const rings = events.filter((e) => e.kind === 'ring').length + (events.some((e) => e.kind === 'clamp') ? 1 : 0); // and the preload
  return { frames, events: events.sort((a, b) => a.t - b.t), time, rings, stops: stops(frames), paths };
}

/** Both versions, for the same settings. */
export function runBoth(s: Settings) {
  return { pursuit: pursue(s), naive: turnThenDrive(s) };
}

/** A frame at any time, blended from the two either side. */
export function at(run: Run, t: number, out: Frame = { ...run.frames[0] }): Frame {
  const f = run.frames;
  const i = Math.max(0, Math.min(f.length - 1, t / FRAME));
  const a = f[Math.floor(i)], b = f[Math.min(f.length - 1, Math.floor(i) + 1)], w = i - Math.floor(i);
  for (const k of Object.keys(a) as (keyof Frame)[]) {
    const [u, v] = [a[k] as number, b[k] as number];
    (out[k] as number) = k === 'heading' ? u + wrap(v - u) * w : k === 'leg' || k === 'dir' ? u : Number.isNaN(v) ? u : u + (v - u) * w;
  }
  return out;
}

export const goalOfRoutine = GOALS[0];
export const routine = ROUTINE;
