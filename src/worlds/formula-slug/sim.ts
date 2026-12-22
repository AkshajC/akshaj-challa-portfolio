/**
 * A simulated Formula Student driverless run: an invented track lined with cones, car #96 as a kinematic bicycle, and the
 * software a driverless car runs. Lap 1 maps the track with EKF-SLAM while following the cones it has mapped. Laps 2 to 4
 * race a minimum-curvature line through that map, steered by a Stanley controller, with a little more grip used each lap.
 *
 * Everything is in metres, seconds and radians, in the map's frame: x along the start straight, y to its left. The car
 * and the filter both start from the same pose, so the map's frame and the world's are the same until the estimate drifts.
 * Pure TypeScript with no imports, so it runs in Node for checking (scripts/fs-sim-check.ts) as well as in the page.
 */

// ---------------------------------------------------------------- the car, the sensor, the run

/** Car #96: its 1.55 m wheelbase, about how far the body reaches past each axle, and half its width over the tyres. */
export const CAR = { wheelbase: 1.55, front: 0.62, rear: 0.66, half: 0.72, maxSteer: 0.42, steerRate: 2.5 };
/** How hard the tyres can push sideways (1.5 g), and the limits on speeding up and braking. */
export const GRIP = 14.7;
const [ACCEL, BRAKE, TOP] = [7, 11, 20];
/** The detector: how far and how wide it sees, how often, how noisy its range and bearing are, and how often it misses a cone. */
export const SENSOR = { range: 12, fov: (75 * Math.PI) / 180, every: 0.1, sigmaB: 0.01, miss: 0.08 };
const sigmaR = (r: number) => 0.03 + 0.01 * r;
/**
 * The filter assumes noisier measurements than the detector really makes. EKF-SLAM grows overconfident as it relinearises
 * the same cones over and over, and a little extra assumed noise is the usual guard against that.
 */
const TRUST = 1.6;
/** Exploring speed on lap 1, and the share of the grip each racing lap's speed plan uses. */
export const EXPLORE = 4.5;
export const LAPS = 4;
export const BUDGET = [0, 0.5, 0.66, 0.8];
/** Stanley's gain on cross-track error, and the softening speed that keeps it calm when slow. */
export const STANLEY = { k: 2.2, ks: 1 };
/** The speed loop: a PI controller with anti-windup, plus the speed plan's own acceleration as feedforward. */
const SPEED = { kp: 2.2, ki: 0.6 };
/** Physics step. The filter predicts every step and the detector fires every tenth. */
export const DT = 0.01;
/** Matching: a detection within this Mahalanobis distance (squared) of a mapped cone is that cone (99% for two numbers). */
export const GATE = 9.21;
/** Further than this from every mapped cone of its colour, it is a new cone. In between it is ambiguous and skipped. */
export const NEW = 25;

export type Colour = 0 | 1 | 2; // blue (left), yellow (right), orange (start)
export interface Cone { x: number; y: number; colour: Colour; big: boolean }

// ---------------------------------------------------------------- numbers

const TAU = Math.PI * 2;
export const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Seeded, so every run of the page plays out the same way. */
function random(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = NaN;
  /** A normal draw, by Box-Muller, two at a time. */
  const gauss = () => {
    if (!Number.isNaN(spare)) {
      const v = spare;
      spare = NaN;
      return v;
    }
    const m = Math.sqrt(-2 * Math.log(Math.max(next(), 1e-12)));
    const a = TAU * next();
    spare = m * Math.sin(a);
    return m * Math.cos(a);
  };
  return { next, gauss };
}

// ---------------------------------------------------------------- the track

/** Track half-width: 4 m between the cone lines. */
export const HALF = 2;

/**
 * The centreline, drawn like a turtle: the start straight, a fast left sweeper, a hairpin, a right-hander, a slalom of
 * alternating bends, and two lefts back onto the straight. The last pieces are sized so the loop closes exactly.
 */
function turtle() {
  const pts: [number, number][] = [];
  let [x, y, h] = [0, 0, 0];
  const STEP = 0.25;
  const straight = (len: number) => {
    const n = Math.max(1, Math.round(len / STEP));
    for (let i = 0; i < n; i++) (x += (Math.cos(h) * len) / n), (y += (Math.sin(h) * len) / n), pts.push([x, y]);
  };
  const arc = (r: number, deg: number) => {
    const turn = (deg * Math.PI) / 180;
    const n = Math.max(1, Math.round((r * Math.abs(turn)) / STEP));
    const side = Math.sign(turn);
    const [cx, cy] = [x - side * r * Math.sin(h), y + side * r * Math.cos(h)];
    for (let i = 1; i <= n; i++) {
      const a = h + (turn * i) / n;
      [x, y] = [cx + side * r * Math.sin(a), cy - side * r * Math.cos(a)];
      pts.push([x, y]);
    }
    h += turn;
  };
  straight(18);
  arc(20, 100); // the fast sweeper
  straight(6);
  arc(5.5, 180); // the hairpin
  straight(4);
  arc(7, -100);
  for (const deg of [32, -64, 64, -64, 32]) arc(7.5, -deg); // the slalom
  const r = Math.min(7.5, y / 2);
  arc(r, 90);
  straight(Math.max(0, y - 2 * r));
  arc(r, 90);
  straight(-x);
  pts.pop(); // the last point is the first
  return pts;
}

/** Points along a closed line, evenly `ds` apart. */
function resample(px: number[], py: number[], ds: number) {
  const n = px.length;
  const acc = [0];
  for (let i = 1; i <= n; i++) acc.push(acc[i - 1] + Math.hypot(px[i % n] - px[i - 1], py[i % n] - py[i - 1]));
  const total = acc[n];
  const m = Math.round(total / ds);
  const [x, y] = [[] as number[], [] as number[]];
  let j = 0;
  for (let k = 0; k < m; k++) {
    const s = (k * total) / m;
    while (acc[j + 1] < s) j++;
    const f = (s - acc[j]) / (acc[j + 1] - acc[j] || 1);
    x.push(px[j] + (px[(j + 1) % n] - px[j]) * f);
    y.push(py[j] + (py[(j + 1) % n] - py[j]) * f);
  }
  return { x, y, length: total };
}

/** How sharply a closed line turns at each point, from the circle through it and its neighbours `w` either side. */
function curvature(x: number[], y: number[], w: number) {
  const n = x.length;
  return x.map((_, i) => {
    const [a, b] = [(i - w + n) % n, (i + w) % n];
    const [ax, ay, bx, by] = [x[i] - x[a], y[i] - y[a], x[b] - x[i], y[b] - y[i]];
    const cross = ax * by - ay * bx;
    const l = Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(x[b] - x[a], y[b] - y[a]);
    return l > 0 ? (2 * cross) / l : 0;
  });
}

export function buildTrack() {
  const raw = turtle();
  let px = raw.map((p) => p[0]);
  let py = raw.map((p) => p[1]);
  // Ease the joins between pieces, so the curvature builds up as it does on a real track.
  for (let pass = 0; pass < 40; pass++) {
    const n = px.length;
    const [qx, qy] = [px.slice(), py.slice()];
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i - 1 + n) % n, (i + 1) % n];
      qx[i] = px[i] + 0.5 * ((px[a] + px[b]) / 2 - px[i]);
      qy[i] = py[i] + 0.5 * ((py[a] + py[b]) / 2 - py[i]);
    }
    [px, py] = [qx, qy];
  }
  const centre = resample(px, py, 0.25);
  const n = centre.x.length;
  const heading = centre.x.map((_, i) => Math.atan2(centre.y[(i + 1) % n] - centre.y[(i - 1 + n) % n], centre.x[(i + 1) % n] - centre.x[(i - 1 + n) % n]));
  // Where the start line crosses, so the line sits at x = 0 on the straight.
  const startAt = centre.x.reduce((best, x, i) => (Math.abs(centre.y[i]) < 3 && Math.abs(x) < Math.abs(centre.x[best]) ? i : best), 0);

  const cones: Cone[] = [];
  for (const side of [1, -1]) {
    const ex = centre.x.map((x, i) => x - side * HALF * Math.sin(heading[i]));
    const ey = centre.y.map((y, i) => y + side * HALF * Math.cos(heading[i]));
    const k = curvature(ex, ey, 8);
    // Walk the edge from the start line, a cone every 5 m on straights and closer in bends, so each bend reads clearly.
    let gap = 0;
    let next = 1.6;
    for (let s = 1; s < n; s++) {
      const i = (startAt + s) % n;
      const j = (i - 1 + n) % n;
      gap += Math.hypot(ex[i] - ex[j], ey[i] - ey[j]);
      if (gap < next) continue;
      const left = (n - s) * 0.25;
      if (left < 1.6) break;
      cones.push({ x: ex[i], y: ey[i], colour: side > 0 ? 0 : 1, big: false });
      gap = 0;
      const radius = 1 / Math.max(Math.abs(k[i]), 1e-3);
      next = clamp(1.15 * Math.sqrt(radius), 2.2, 5);
    }
    // Two big orange cones each side mark the start and finish line.
    for (const along of [-0.6, 0.6]) {
      const i = (startAt + Math.round(along / 0.25) + n) % n;
      cones.push({ x: centre.x[i] - side * (HALF + 0.15) * Math.sin(heading[i]), y: centre.y[i] + side * (HALF + 0.15) * Math.cos(heading[i]), colour: 2, big: true });
    }
  }
  return { centre: { x: centre.x, y: centre.y }, length: centre.length, cones };
}
export type Track = ReturnType<typeof buildTrack>;

// ---------------------------------------------------------------- EKF-SLAM

/** Room for this many cones. The state is the pose (x, y, heading) and then each cone's x and y. */
export const MAX_CONES = 200;
const STRIDE = 3 + 2 * MAX_CONES;

export class Ekf {
  mu = new Float64Array(STRIDE);
  /** The covariance, rows of STRIDE numbers. Only the first 3 + 2n rows and columns are in use. */
  P = new Float64Array(STRIDE * STRIDE);
  n = 0;
  colour = new Uint8Array(MAX_CONES);
  /** How many times each cone has been matched, and how far the car had driven when it was first seen. */
  seen = new Uint16Array(MAX_CONES);
  born = new Float32Array(MAX_CONES);
  /** For the checks only: which real cone each mapped cone came from. The filter never reads it. */
  truth = new Int16Array(MAX_CONES);
  /** How far the measurement updates have pushed the pose, added up. The loop closure reads it. */
  push = [0, 0];
  private pht = new Float64Array(STRIDE * 2);

  get dim() {
    return 3 + 2 * this.n;
  }

  /** Moves the pose by the wheel speed and yaw rate, and grows its uncertainty by their noise. */
  predict(v: number, w: number, dt: number, varV: number, varW: number) {
    const { mu, P } = this;
    const D = this.dim;
    const ds = v * dt;
    const a = mu[2] + (w * dt) / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    mu[0] += ds * c;
    mu[1] += ds * s;
    mu[2] = wrap(mu[2] + w * dt);
    // G = I with G[0][2] = -ds sin a and G[1][2] = ds cos a.
    const [g02, g12] = [-ds * s, ds * c];
    // The pose's rows against everything: G times them. Then its columns, the same, which also covers the pose block.
    for (let k = 0; k < D; k++) {
      P[k] += g02 * P[2 * STRIDE + k];
      P[STRIDE + k] += g12 * P[2 * STRIDE + k];
    }
    for (let k = 0; k < D; k++) {
      const row = k * STRIDE;
      P[row] += g02 * P[row + 2];
      P[row + 1] += g12 * P[row + 2];
    }
    // Noise from the measured speed and yaw rate, carried through to x, y and heading.
    const V = [dt * c, -0.5 * ds * dt * s, dt * s, 0.5 * ds * dt * c, 0, dt];
    for (let r = 0; r < 3; r++)
      for (let q = 0; q < 3; q++) P[r * STRIDE + q] += V[r * 2] * V[q * 2] * varV + V[r * 2 + 1] * V[q * 2 + 1] * varW;
  }

  /** What cone j should look like from the pose: range, bearing, and the measurement's Jacobian over x, y, heading, cone x, cone y. */
  private expect(j: number) {
    const { mu } = this;
    const dx = mu[3 + 2 * j] - mu[0];
    const dy = mu[4 + 2 * j] - mu[1];
    const q = Math.max(dx * dx + dy * dy, 1e-9);
    const r = Math.sqrt(q);
    const H = [-dx / r, -dy / r, 0, dx / r, dy / r, dy / q, -dx / q, -1, -dy / q, dx / q];
    return { r, b: wrap(Math.atan2(dy, dx) - mu[2]), H, idx: [0, 1, 2, 3 + 2 * j, 4 + 2 * j] };
  }

  /** The innovation and its covariance S for cone j: only the 5 x 5 block of P that the measurement touches. */
  innovation(j: number, r: number, b: number) {
    const { P } = this;
    const e = this.expect(j);
    const nu = [r - e.r, wrap(b - e.b)];
    const S = [0, 0, 0, 0];
    for (let a = 0; a < 2; a++)
      for (let c = 0; c < 2; c++) {
        let sum = 0;
        for (let u = 0; u < 5; u++) for (let w = 0; w < 5; w++) sum += e.H[a * 5 + u] * P[e.idx[u] * STRIDE + e.idx[w]] * e.H[c * 5 + w];
        S[a * 2 + c] = sum;
      }
    S[0] += (TRUST * sigmaR(r)) ** 2;
    S[3] += (TRUST * SENSOR.sigmaB) ** 2;
    const det = S[0] * S[3] - S[1] * S[2];
    const inv = [S[3] / det, -S[1] / det, -S[2] / det, S[0] / det];
    const d2 = nu[0] * (inv[0] * nu[0] + inv[1] * nu[1]) + nu[1] * (inv[2] * nu[0] + inv[3] * nu[1]);
    return { e, nu, inv, d2 };
  }

  /** The Kalman update for one matched cone. Its cost is the size of P: every cone moves with the pose it is tied to. */
  update(j: number, r: number, b: number) {
    const { mu, P, pht } = this;
    const D = this.dim;
    const { e, nu, inv } = this.innovation(j, r, b);
    // P H^T, D x 2, from the five columns H touches.
    for (let k = 0; k < D; k++)
      for (let a = 0; a < 2; a++) {
        let sum = 0;
        for (let u = 0; u < 5; u++) sum += P[k * STRIDE + e.idx[u]] * e.H[a * 5 + u];
        pht[k * 2 + a] = sum;
      }
    // K = P H^T S^-1. The state moves by K nu, and P loses K S K^T = (P H^T) S^-1 (P H^T)^T.
    for (let k = 0; k < D; k++) {
      const [p0, p1] = [pht[k * 2], pht[k * 2 + 1]];
      const [k0, k1] = [p0 * inv[0] + p1 * inv[2], p0 * inv[1] + p1 * inv[3]];
      const move = k0 * nu[0] + k1 * nu[1];
      mu[k] += move;
      if (k < 2) this.push[k] += move;
      const row = k * STRIDE;
      for (let l = 0; l <= k; l++) {
        const drop = k0 * pht[l * 2] + k1 * pht[l * 2 + 1];
        P[row + l] -= drop;
        if (l !== k) P[l * STRIDE + k] = P[row + l];
      }
    }
    mu[2] = wrap(mu[2]);
  }

  /** Adds a newly seen cone where the measurement puts it, tied to the pose by the same Jacobians. */
  add(r: number, b: number, colour: Colour, born: number, truth: number) {
    if (this.n >= MAX_CONES) return -1;
    const { mu, P } = this;
    const D = this.dim;
    const a = mu[2] + b;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const j = this.n;
    const [ix, iy] = [3 + 2 * j, 4 + 2 * j];
    mu[ix] = mu[0] + r * c;
    mu[iy] = mu[1] + r * s;
    // Gr = d(cone)/d(pose), Gz = d(cone)/d(range, bearing).
    const Gr = [1, 0, -r * s, 0, 1, r * c];
    const Gz = [c, -r * s, s, r * c];
    for (let k = 0; k < D; k++) {
      const [x0, x1, x2] = [P[k], P[STRIDE + k], P[2 * STRIDE + k]];
      const lx = Gr[0] * x0 + Gr[1] * x1 + Gr[2] * x2;
      const ly = Gr[3] * x0 + Gr[4] * x1 + Gr[5] * x2;
      P[ix * STRIDE + k] = P[k * STRIDE + ix] = lx;
      P[iy * STRIDE + k] = P[k * STRIDE + iy] = ly;
    }
    const [vr, vb] = [(TRUST * sigmaR(r)) ** 2, (TRUST * SENSOR.sigmaB) ** 2];
    for (let u = 0; u < 2; u++)
      for (let w = 0; w < 2; w++) {
        let sum = Gz[u * 2] * Gz[w * 2] * vr + Gz[u * 2 + 1] * Gz[w * 2 + 1] * vb;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) sum += Gr[u * 3 + p] * P[p * STRIDE + q] * Gr[w * 3 + q];
        P[(ix + u) * STRIDE + ix + w] = sum;
      }
    this.colour[j] = colour;
    this.seen[j] = 1;
    this.born[j] = born;
    this.truth[j] = truth;
    this.n++;
    return j;
  }

  /** The 2 x 2 covariance of a cone's position (or the pose's, for -1): xx, xy, yy. */
  cov(j: number) {
    const i = j < 0 ? 0 : 3 + 2 * j;
    return [this.P[i * STRIDE + i], this.P[i * STRIDE + i + 1], this.P[(i + 1) * STRIDE + i + 1]];
  }
  headingVar() {
    return this.P[2 * STRIDE + 2];
  }
}

/** The 95% ellipse of a 2 x 2 covariance: its two half-axes in metres and the angle of the first. */
export function ellipse([xx, xy, yy]: number[]) {
  const mid = (xx + yy) / 2;
  const diff = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
  const k = Math.sqrt(5.991);
  return { a: k * Math.sqrt(Math.max(mid + diff, 0)), b: k * Math.sqrt(Math.max(mid - diff, 0)), angle: 0.5 * Math.atan2(2 * xy, xx - yy) };
}

// ---------------------------------------------------------------- following a path: Stanley

/**
 * Stanley steering: turn the wheels by the heading error, plus enough to close the cross-track error at the front axle.
 * delta = psi + atan(k e / (ks + v)). `e` is how far the front axle sits to the right of the line, so a positive e steers left.
 */
export interface Steer { psi: number; e: number; v: number; term: number; delta: number }

/** Where a point sits against a closed line, searched near `from`: the nearest segment, the line's heading, and the signed offset. */
function nearest(lx: number[], ly: number[], x: number, y: number, from: number, reach: number, closed = true) {
  const n = lx.length;
  let best = { i: from, d: Infinity, e: 0, heading: 0, f: 0 };
  const count = closed ? Math.min(2 * reach, n) : n - 1;
  for (let o = 0; o < count; o++) {
    const i = closed ? (((from - Math.min(reach, n >> 1) + o) % n) + n) % n : o;
    const j = closed ? (i + 1) % n : i + 1;
    const [dx, dy] = [lx[j] - lx[i], ly[j] - ly[i]];
    const len2 = dx * dx + dy * dy || 1e-9;
    // The first segment of an open path reaches back behind the car, so the front axle always has a line to measure from.
    let f = ((x - lx[i]) * dx + (y - ly[i]) * dy) / len2;
    f = !closed && i === 0 ? Math.min(f, 1) : !closed && j === n - 1 ? Math.max(f, 0) : clamp(f, 0, 1);
    const [px, py] = [lx[i] + dx * f, ly[i] + dy * f];
    const d = Math.hypot(x - px, y - py);
    if (d < best.d) {
      const len = Math.sqrt(len2);
      best = { i, d, f, heading: Math.atan2(dy, dx), e: -(dx * (y - ly[i]) - dy * (x - lx[i])) / len };
    }
  }
  return best;
}

function stanley(psi: number, e: number, v: number): Steer {
  const term = Math.atan((STANLEY.k * e) / (STANLEY.ks + v));
  return { psi, e, v, term, delta: psi + term };
}

// ---------------------------------------------------------------- the racing line

export interface Line { x: number[]; y: number[]; s: number[]; kappa: number[]; length: number; left: number[]; right: number[] }

/** Where a ray from (px, py) along (nx, ny) first meets a closed polyline, as a distance; Infinity if within `far` it does not. */
function hit(px: number, py: number, nx: number, ny: number, bx: number[], by: number[], far: number) {
  let best = Infinity;
  const m = bx.length;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [ex, ey] = [bx[j] - bx[i], by[j] - by[i]];
    const den = nx * ey - ny * ex;
    if (Math.abs(den) < 1e-9) continue;
    const [wx, wy] = [bx[i] - px, by[i] - py];
    const t = (wx * ey - wy * ex) / den;
    const u = (wx * ny - wy * nx) / den;
    if (t > 0 && t < far && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

/**
 * The racing line, from the map alone. The mapped cones are put in driving order along the path lap 1 took, giving the left
 * and right edges. The middle between them is found along the path, then the line is moved within the track to make the
 * sum of its squared second differences, a stand-in for curvature, as small as possible, never nearer an edge than `margin`.
 */
export function planLine(ekf: Ekf, trail: { x: number[]; y: number[] }, margin = CAR.half + 0.5): Line | null {
  const edges: { x: number[]; y: number[] }[] = [];
  const tn = trail.x.length;
  if (tn < 20) return null;
  for (const want of [0, 1]) {
    const found: { at: number; x: number; y: number }[] = [];
    for (let j = 0; j < ekf.n; j++) {
      const [x, y] = [ekf.mu[3 + 2 * j], ekf.mu[4 + 2 * j]];
      let side = ekf.colour[j];
      let at = 0;
      let d = Infinity;
      for (let i = 0; i < tn; i++) {
        const di = (trail.x[i] - x) ** 2 + (trail.y[i] - y) ** 2;
        if (di < d) [d, at] = [di, i];
      }
      if (side === 2) {
        // An orange cone belongs to whichever side of the path it stands on.
        const i = Math.min(at, tn - 2);
        const cross = (trail.x[i + 1] - trail.x[i]) * (y - trail.y[i]) - (trail.y[i + 1] - trail.y[i]) * (x - trail.x[i]);
        side = cross > 0 ? 0 : 1;
      }
      if (side === want) found.push({ at, x, y });
    }
    found.sort((a, b) => a.at - b.at);
    edges.push({ x: found.map((f) => f.x), y: found.map((f) => f.y) });
  }
  if (edges[0].x.length < 6 || edges[1].x.length < 6) return null;

  // The middle of the track along the lap-1 path, refined twice on its own normals.
  let { x: cx, y: cy } = resample(trail.x, trail.y, 0.5);
  let [left, right] = [[] as number[], [] as number[]];
  for (let pass = 0; pass < 3; pass++) {
    const n = cx.length;
    const [mx, my] = [[] as number[], [] as number[]];
    [left, right] = [[], []];
    for (let i = 0; i < n; i++) {
      const h = Math.atan2(cy[(i + 1) % n] - cy[(i - 1 + n) % n], cx[(i + 1) % n] - cx[(i - 1 + n) % n]);
      const [nx, ny] = [-Math.sin(h), Math.cos(h)];
      let l = hit(cx[i], cy[i], nx, ny, edges[0].x, edges[0].y, 6);
      let r = hit(cx[i], cy[i], -nx, -ny, edges[1].x, edges[1].y, 6);
      if (!Number.isFinite(l)) l = left.at(-1) ?? HALF;
      if (!Number.isFinite(r)) r = right.at(-1) ?? HALF;
      const shift = (l - r) / 2;
      mx.push(cx[i] + nx * shift);
      my.push(cy[i] + ny * shift);
      left.push((l + r) / 2);
      right.push((l + r) / 2);
    }
    // Smooth the middle a little, since cones are points and the middle between them zigzags.
    for (let k = 0; k < 6; k++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i - 1 + n) % n, (i + 1) % n];
        mx[i] = (mx[a] + 2 * mx[i] + mx[b]) / 4;
        my[i] = (my[a] + 2 * my[i] + my[b]) / 4;
      }
    ({ x: cx, y: cy } = resample(mx, my, 0.5));
    if (left.length !== cx.length) {
      const scale = left.length / cx.length;
      left = cx.map((_, i) => left[Math.min(left.length - 1, Math.floor(i * scale))]);
      right = cx.map((_, i) => right[Math.min(right.length - 1, Math.floor(i * scale))]);
    }
  }

  // Minimum curvature: each point slides along its normal, within the track, by Gauss-Seidel on the second differences.
  const n = cx.length;
  const nrm = cx.map((_, i) => {
    const h = Math.atan2(cy[(i + 1) % n] - cy[(i - 1 + n) % n], cx[(i + 1) % n] - cx[(i - 1 + n) % n]);
    return [-Math.sin(h), Math.cos(h)];
  });
  const alpha = new Float64Array(n);
  const px = (i: number) => cx[i] + alpha[i] * nrm[i][0];
  const py = (i: number) => cy[i] + alpha[i] * nrm[i][1];
  for (let sweep = 0; sweep < 1500; sweep++)
    for (let i = 0; i < n; i++) {
      let g = 0;
      for (const [j, c] of [[(i - 1 + n) % n, 1], [i, -2], [(i + 1) % n, 1]] as const) {
        const [a, b] = [(j - 1 + n) % n, (j + 1) % n];
        const dx = px(a) - 2 * px(j) + px(b);
        const dy = py(a) - 2 * py(j) + py(b);
        g += 2 * c * (dx * nrm[i][0] + dy * nrm[i][1]);
      }
      alpha[i] = clamp(alpha[i] - g / 12, -(right[i] - margin), left[i] - margin);
    }
  const line = resample(cx.map((_, i) => px(i)), cy.map((_, i) => py(i)), 0.5);
  const kappa = curvature(line.x, line.y, 4);
  return {
    x: line.x, y: line.y, length: line.length, kappa,
    s: line.x.map((_, i) => (i * line.length) / line.x.length),
    left: line.x.map((_, i) => left[Math.min(n - 1, Math.round((i * n) / line.x.length))] - alpha[Math.min(n - 1, Math.round((i * n) / line.x.length))]),
    right: line.x.map((_, i) => right[Math.min(n - 1, Math.round((i * n) / line.x.length))] + alpha[Math.min(n - 1, Math.round((i * n) / line.x.length))]),
  };
}

/** How fast to go at each point of the line: as fast as `grip` allows around each bend, then limited by braking and accelerating. */
export function speedPlan(line: Line, grip: number) {
  const n = line.x.length;
  const ds = line.length / n;
  // Each point takes the sharpest bend within 3 m either side, so the car is already slow where a bend changes direction.
  const reach = Math.round(3 / ds);
  const sharp = line.kappa.map((_, i) => {
    let m = 0;
    for (let o = -reach; o <= reach; o++) m = Math.max(m, Math.abs(line.kappa[(i + o + n) % n]));
    return m;
  });
  const v = sharp.map((k) => Math.min(TOP, Math.sqrt(grip / Math.max(k, 1e-4))));
  // Twice round, since the loop has no first point.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= n; i++) v[i % n] = Math.min(v[i % n], Math.sqrt(v[i - 1] ** 2 + 2 * ACCEL * 0.8 * ds));
    for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * BRAKE * 0.8 * ds));
  }
  return v;
}

// ---------------------------------------------------------------- the run

export type Phase = 'grid' | 'mapping' | 'racing' | 'stopping' | 'done';
export type RunEvent =
  | { kind: 'lap'; lap: number; t: number }
  | { kind: 'closing'; t: number }
  | { kind: 'loop'; t: number; pose: number; most: number }
  | { kind: 'done'; t: number };

export interface Scan { seen: number; matched: number; added: number; skipped: number; worst: number }

export class Run {
  readonly track: Track;
  readonly ekf = new Ekf();
  private rand: ReturnType<typeof random>;
  /** The real car: rear-axle position, heading, speed, and the steering angle the wheels have reached. */
  car = { x: -6, y: 0, th: 0, v: 0, steer: 0 };
  t = 0;
  phase: Phase = 'grid';
  /** 0 on the grid, then the lap being driven. */
  lap = 0;
  lapStart = 0;
  lapTimes: number[] = [];
  /** How far the car has driven in all, and since the line. */
  odometer = 0;
  lapDistance = 0;
  /** The last scan's matching, and every scan's added up. */
  scan: Scan = { seen: 0, matched: 0, added: 0, skipped: 0, worst: 0 };
  totals = { matched: 0, added: 0, skipped: 0 };
  /** The controllers' last numbers, for the panel. */
  steer: Steer = { psi: 0, e: 0, v: 0, term: 0, delta: 0 };
  target = 0;
  accel = 0;
  private integral = 0;
  /** The map-frame path lap 1 drove, every half metre, for ordering the cones; and both paths for drawing. */
  trail = { x: [] as number[], y: [] as number[] };
  truePath = { x: [] as number[], y: [] as number[] };
  estPath = { x: [] as number[], y: [] as number[] };
  line: Line | null = null;
  plan: number[] = [];
  private at = 0;
  /** The local path the car follows on lap 1, in the map's frame. */
  local = { x: [] as number[], y: [] as number[] };
  events: RunEvent[] = [];
  /** The map as it stood the moment the loop closed, before the correction: for drawing how far each cone moved. */
  loopFrom: { t: number; before: Float64Array; count: number; push: number[] } | null = null;
  closed = false;
  /** Cones the real car has touched. The checks want none. */
  hits = 0;
  private sinceScan = 0;
  private sinceControl = 0;
  private sinceDraw = 0;
  private lastTrail = -1;
  private bias: number;
  private scale: number;

  constructor(seed = 96) {
    this.track = buildTrack();
    this.rand = random(seed);
    // The odometry's own faults, which the filter does not know: a gyro that reads a little high, wheels a little large.
    this.bias = 0.0016 + 0.0008 * this.rand.next();
    this.scale = 1;
    const { mu, P } = this.ekf;
    [mu[0], mu[1], mu[2]] = [this.car.x, this.car.y, this.car.th];
    P[0] = P[STRIDE + 1] = 1e-6;
    P[2 * STRIDE + 2] = 1e-8;
  }

  /** Runs the simulation forward by `dt` seconds of its own time, in fixed steps. */
  advance(dt: number) {
    this.carry += dt;
    while (this.carry >= DT - 1e-9 && this.phase !== 'done') {
      this.carry -= DT;
      this.tick();
    }
  }
  private carry = 0;

  private tick() {
    const { car, ekf, rand } = this;
    this.t += DT;
    // ---- control, at 50 Hz, on the estimate only
    if ((this.sinceControl += DT) >= 0.02 - 1e-9) {
      this.sinceControl = 0;
      this.control();
    }
    // ---- the real car
    const ds = CAR.steerRate * DT;
    car.steer = clamp(this.steer.delta, car.steer - ds, car.steer + ds);
    car.steer = clamp(car.steer, -CAR.maxSteer, CAR.maxSteer);
    car.v = Math.max(0, car.v + this.accel * DT);
    let kappa = Math.tan(car.steer) / CAR.wheelbase;
    // Past the grip, the front tyres slide and the car runs wide.
    const limit = GRIP / Math.max(car.v * car.v, 1e-6);
    if (Math.abs(kappa) > limit) kappa = Math.sign(kappa) * limit;
    const w = car.v * kappa;
    const [x0] = [car.x];
    car.th = wrap(car.th + w * DT);
    car.x += car.v * Math.cos(car.th) * DT;
    car.y += car.v * Math.sin(car.th) * DT;
    this.odometer += car.v * DT;
    this.lapDistance += car.v * DT;
    this.touch();
    // ---- odometry into the filter
    const vm = car.v * this.scale + rand.gauss() * 0.04;
    const wm = w + this.bias + rand.gauss() * 0.01;
    ekf.predict(vm, wm, DT, (0.02 * car.v) ** 2 + 0.05 ** 2, 0.07 ** 2);
    // ---- the detector
    if ((this.sinceScan += DT) >= SENSOR.every - 1e-9) {
      this.sinceScan = 0;
      this.detect();
    }
    // ---- the line, and the laps
    if (x0 < 0 && car.x >= 0 && Math.abs(car.y) < 4 && (this.lap === 0 || this.lapDistance > 60)) this.cross();
    if (this.phase === 'mapping' && this.odometer - this.lastTrail >= 0.5) {
      this.lastTrail = this.odometer;
      this.trail.x.push(ekf.mu[0]);
      this.trail.y.push(ekf.mu[1]);
    }
    if ((this.sinceDraw += DT) >= 0.1 - 1e-9) {
      this.sinceDraw = 0;
      this.truePath.x.push(car.x);
      this.truePath.y.push(car.y);
      this.estPath.x.push(ekf.mu[0]);
      this.estPath.y.push(ekf.mu[1]);
    }
    if (this.loopFrom && !this.closed && this.t - this.loopFrom.t >= 3) this.closeLoop();
    if (this.phase === 'stopping' && car.v < 0.05) {
      car.v = 0;
      this.phase = 'done';
      this.events.push({ kind: 'done', t: this.t });
    }
  }

  /** Over the start line: a lap is done, the next begins. */
  private cross() {
    if (this.lap > 0) this.lapTimes.push(this.t - this.lapStart);
    this.lapStart = this.t;
    this.lapDistance = 0;
    if (this.lap === 0) this.phase = 'mapping';
    else if (this.lap === 1) {
      this.line = planLine(this.ekf, this.trail);
      this.phase = this.line ? 'racing' : 'mapping';
      this.at = 0;
    }
    if (this.lap >= LAPS) {
      this.phase = 'stopping';
      return;
    }
    this.lap++;
    if (this.phase === 'racing') this.plan = speedPlan(this.line!, GRIP * BUDGET[this.lap - 1]);
    this.events.push({ kind: 'lap', lap: this.lap, t: this.t });
  }

  /** Has the real car's body touched a real cone? Counted once per cone per pass. */
  private touched = new Set<number>();
  private touch() {
    const { car } = this;
    const [c, s] = [Math.cos(car.th), Math.sin(car.th)];
    this.track.cones.forEach((k, i) => {
      const [dx, dy] = [k.x - car.x, k.y - car.y];
      if (dx * dx + dy * dy > 16) return void this.touched.delete(i);
      const along = dx * c + dy * s;
      const across = -dx * s + dy * c;
      const r = k.big ? 0.18 : 0.12;
      const inside = along > -CAR.rear - r && along < CAR.wheelbase + CAR.front + r && Math.abs(across) < CAR.half + r;
      if (inside && !this.touched.has(i)) (this.touched.add(i), this.hits++);
    });
  }

  /** One scan: detect what is in range, match each to the map or add it, and update the filter. */
  private detect() {
    const { car, ekf, rand, track } = this;
    const found: { r: number; b: number; colour: Colour; truth: number }[] = [];
    track.cones.forEach((k, i) => {
      const [dx, dy] = [k.x - car.x, k.y - car.y];
      const r = Math.hypot(dx, dy);
      const b = wrap(Math.atan2(dy, dx) - car.th);
      if (r > SENSOR.range || Math.abs(b) > SENSOR.fov || rand.next() < SENSOR.miss) return;
      found.push({ r: r + rand.gauss() * sigmaR(r), b: wrap(b + rand.gauss() * SENSOR.sigmaB), colour: k.colour, truth: i });
    });
    // Nearest first: they are measured best, and settle the pose before the far ones are judged.
    found.sort((a, b) => a.r - b.r);
    const scan: Scan = { seen: found.length, matched: 0, added: 0, skipped: 0, worst: 0 };
    const used = new Set<number>();
    const mapping = this.phase === 'grid' || this.phase === 'mapping';
    for (const f of found) {
      let [best, bestD] = [-1, Infinity];
      for (let j = 0; j < ekf.n; j++) {
        if (ekf.colour[j] !== f.colour || used.has(j)) continue;
        const dx = ekf.mu[3 + 2 * j] - ekf.mu[0];
        const dy = ekf.mu[4 + 2 * j] - ekf.mu[1];
        if (Math.abs(Math.hypot(dx, dy) - f.r) > 4) continue;
        const { d2 } = ekf.innovation(j, f.r, f.b);
        if (d2 < bestD) [best, bestD] = [j, d2];
      }
      if (best >= 0 && bestD < GATE) {
        used.add(best);
        ekf.update(best, f.r, f.b);
        ekf.seen[best]++;
        this.lastSeen[best] = this.t;
        scan.matched++;
        scan.worst = Math.max(scan.worst, bestD);
        if (ekf.truth[best] !== f.truth) this.mismatches++;
        // Seeing again a cone it mapped at the very start, after most of a lap: the loop has closed.
        if (!this.loopFrom && this.phase === 'mapping' && ekf.born[best] < 25 && this.odometer > 120) {
          this.loopFrom = { t: this.t, before: ekf.mu.slice(0, ekf.dim), count: ekf.n, push: [...ekf.push] };
          this.events.push({ kind: 'closing', t: this.t });
        }
      } else if (mapping && bestD > NEW && f.r < 10) {
        const j = ekf.add(f.r, f.b, f.colour, this.odometer, f.truth);
        if (j >= 0) (used.add(j), scan.added++, (this.lastSeen[j] = this.t));
      } else scan.skipped++;
    }
    this.scan = scan;
    this.totals.matched += scan.matched;
    this.totals.added += scan.added;
    this.totals.skipped += scan.skipped;
  }
  /** For the checks: matches that paired a detection with the wrong real cone. */
  mismatches = 0;
  /** When each mapped cone was last matched, for brightening the ones the car is seeing right now. */
  lastSeen = new Float32Array(MAX_CONES);

  /** Three seconds after the first old cone is seen again: how far the correction moved the pose and the map. */
  private closeLoop() {
    const p = this.loopFrom!;
    const { ekf } = this;
    const pose = Math.hypot(ekf.push[0] - p.push[0], ekf.push[1] - p.push[1]);
    let most = 0;
    for (let j = 0; j < p.count; j++) most = Math.max(most, Math.hypot(ekf.mu[3 + 2 * j] - p.before[3 + 2 * j], ekf.mu[4 + 2 * j] - p.before[4 + 2 * j]));
    this.events.push({ kind: 'loop', t: p.t, pose, most });
    this.closed = true;
  }

  /** Steering and speed, from the estimate. */
  private control() {
    const { ekf } = this;
    const [x, y, th] = [ekf.mu[0], ekf.mu[1], ekf.mu[2]];
    const v = this.car.v;
    const [fx, fy] = [x + CAR.wheelbase * Math.cos(th), y + CAR.wheelbase * Math.sin(th)];
    let target = EXPLORE;
    let ff = 0;
    if ((this.phase === 'racing' || this.phase === 'stopping') && this.line) {
      const L = this.line;
      const near = nearest(L.x, L.y, fx, fy, this.at, 40);
      this.at = near.i;
      this.steer = stanley(wrap(near.heading - th), near.e, v);
      const n = L.x.length;
      // Look a little ahead on the plan, so braking starts before the bend rather than in it.
      const ahead = (near.i + Math.round((v * 0.25) / (L.length / n)) + 1) % n;
      target = this.phase === 'stopping' ? 0 : this.plan[ahead];
      const next = this.phase === 'stopping' ? 0 : this.plan[(ahead + 1) % n];
      ff = this.phase === 'stopping' ? -3.5 : (next * next - target * target) / (2 * (L.length / n));
      if (this.phase === 'stopping') target = Math.max(0, v - 1);
    } else {
      const path = this.localPath(x, y, th);
      this.local = path;
      if (path.x.length >= 2) {
        const near = nearest(path.x, path.y, fx, fy, 0, path.x.length, false);
        this.steer = stanley(wrap(near.heading - th), near.e, v);
      } else this.steer = stanley(0, 0, v);
      if (this.phase === 'grid' && this.t < 0.6) target = 0;
    }
    this.steer.delta = clamp(this.steer.delta, -CAR.maxSteer, CAR.maxSteer);
    // PI on speed, with anti-windup: the integral stops growing while the output is pinned at a limit.
    const err = target - v;
    const raw = ff + SPEED.kp * err + SPEED.ki * this.integral;
    const out = clamp(raw, -BRAKE, ACCEL);
    if (out === raw || Math.sign(err) !== Math.sign(raw)) this.integral += err * 0.02;
    this.accel = out;
    this.target = target;
  }

  /**
   * Lap 1's path: the middles between mapped blue and yellow cones ahead, chained from the car forward, each link the
   * nearest middle that keeps roughly the same direction. Built from the map, so it is only as good as the map.
   */
  private localPath(x: number, y: number, th: number) {
    const { ekf } = this;
    const [c, s] = [Math.cos(th), Math.sin(th)];
    const sides: [number, number][][] = [[], []];
    for (let j = 0; j < ekf.n; j++) {
      const dx = ekf.mu[3 + 2 * j] - x;
      const dy = ekf.mu[4 + 2 * j] - y;
      const [u, w] = [dx * c + dy * s, -dx * s + dy * c];
      if (u < -3 || u > 15 || Math.abs(w) > 12) continue;
      const colour = ekf.colour[j];
      sides[colour === 2 ? (w > 0 ? 0 : 1) : colour].push([u, w]);
    }
    const mids: [number, number][] = [];
    for (const [mine, other] of [[0, 1], [1, 0]]) {
      for (const p of sides[mine]) {
        let [best, d] = [null as [number, number] | null, 6.5 ** 2];
        for (const q of sides[other]) {
          const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
          if (dd < d) [best, d] = [q, dd];
        }
        if (best) {
          const m: [number, number] = [(p[0] + best[0]) / 2, (p[1] + best[1]) / 2];
          if (!mids.some((o) => (o[0] - m[0]) ** 2 + (o[1] - m[1]) ** 2 < 0.8)) mids.push(m);
        }
      }
    }
    // Where only one side shows, the middle is half a track width in from it.
    if (mids.length < 2) for (const p of sides[0]) if (p[0] > 0) mids.push([p[0], p[1] - HALF]);
    if (mids.length < 2) for (const p of sides[1]) if (p[0] > 0) mids.push([p[0], p[1] + HALF]);
    const chain: [number, number][] = [[0, 0]];
    let heading = 0;
    const left = mids.slice();
    for (let k = 0; k < 14 && left.length; k++) {
      const [px, py] = chain.at(-1)!;
      let [pick, d] = [-1, Infinity];
      left.forEach((m, i) => {
        const dd = Math.hypot(m[0] - px, m[1] - py);
        const turn = Math.abs(wrap(Math.atan2(m[1] - py, m[0] - px) - heading));
        if (dd > 0.6 && dd < 7.5 && turn < 1.2 && dd < d) [pick, d] = [i, dd];
      });
      if (pick < 0) break;
      const m = left.splice(pick, 1)[0];
      heading = Math.atan2(m[1] - py, m[0] - px);
      chain.push(m);
    }
    return { x: chain.map(([u, w]) => x + u * c - w * s), y: chain.map(([u, w]) => y + u * s + w * c) };
  }

  /** The current lap's time so far. */
  get lapTime() {
    return this.lap > 0 && this.phase !== 'done' && this.phase !== 'stopping' ? this.t - this.lapStart : 0;
  }
}
