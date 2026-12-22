import trades from '../../data/trades.json';
import poses from '../../gallery/poses.json';

export const rows = trades.rows;
export const N = rows.length;
export const planted = trades.planted;
export const cuts = trades.cuts;
/** Columns of a row. */
export const [TIME, PREMIUM, VOL_OI, DAYS, MONEYNESS, PLANTED, DEPTH, GROUP] = [0, 1, 2, 3, 4, 5, 6, 7];
/** The planted unusual trades: the simulated day's answer key. */
export const PLANTED_TOTAL = rows.filter((r) => r[PLANTED]).length;
/** The forest's three features, in the order its cuts name them: premium, volume over open interest, moneyness. */
export const FEATURES = [PREMIUM, VOL_OI, MONEYNESS];
/** How many trades the scanner flags at first. Rows are ranked most unusual first, so these are rows 0 to 19. */
export const FLAGGED = 20;
/** The median trade's average number of cuts to be alone, across all 300 trees. */
export const TYPICAL = rows.map((r) => r[DEPTH]).sort((a, b) => a - b)[N >> 1];

/** Height of a pin: trade size on a log scale. */
export const TALLEST = 2.35;
export const heightOf = (premium: number) => Math.max(0.05, ((premium - 1.95) / 3.95) * TALLEST);
export const headOf = (premium: number) => 0.03 + 0.08 * Math.min(1, heightOf(premium) / TALLEST) ** 1.5;

/** Same formula as tray_layout() in scripts/blender/objects.py, so baked shadows match. */
export function tray(i: number) {
  const k = i < 20 ? 0.8 : 1;
  const [width] = poses.tray;
  return {
    x: (((i * 0.754877666 + 0.5) % 1) - 0.5) * width * k,
    z: -(((i * 0.569840291 + 0.5) % 1) - 0.5) * width * k,
    h: 0.03 + Math.max(0, rows[i][1] - 1.9) * 0.085 + (i === 0 ? 0.62 : 0),
  };
}

/** Where the story is set: the middle of the rail and of the chain, in front of the wall. Everything below is measured from here. */
export const ORIGIN = [-5.25, poses.floor, 9] as const;

/** The tape: the whole day runs along a rail, oldest on the left, the last minute on the right. */
export const RAIL = { length: 7.4, width: 0.95, top: 0.09, scale: 0.62 };
/** Spread across the rail's width, evenly but without rows. */
export const lane = (i: number) => (((i * 0.618034 + 0.31) % 1) - 0.5) * RAIL.width * 0.86;

/** The options chain: strike across, days to expiry in depth (soonest nearest), size up. */
export const CHAIN = { x: [-2.9, 2.9], z: [-1.55, 1.75] };
const [mLo, mHi] = [-0.16, 0.33];
export const strikeX = (moneyness: number) => CHAIN.x[0] + ((moneyness - mLo) / (mHi - mLo)) * (CHAIN.x[1] - CHAIN.x[0]);
export const expiryZ = (days: number) => CHAIN.z[1] - Math.sqrt(Math.min(days, 180) / 180) * (CHAIN.z[1] - CHAIN.z[0]);

/** The four k-means groups: how many trades each holds, and where it sits in the chain on average. */
export const GROUPS = [0, 1, 2, 3].map((g) => {
  let [n, x, z] = [0, 0, 0];
  for (const r of rows) if (r[GROUP] === g) [n, x, z] = [n + 1, x + strikeX(r[MONEYNESS]), z + expiryZ(r[DAYS])];
  return { n, x: x / n, z: z / n };
});

/**
 * Where the alert goes: a card above the first red trade, threads out to a wall of about 900 subscriber lights to its right,
 * and the results in trays on the floor in front of the wall.
 */
export const ALERT = {
  card: [2.55, 3.05, 1.0],
  wall: { x: [3.75, 6.65], y: [0.4, 3.3], z: -1.45, n: 30 },
  matrix: { at: [4.55, 1.95], cell: 1.0, gap: 0.14 },
};
/** In the chain, pins stand at this share of their full height, so the surface reads through them. */
export const STUD = 0.32;

/** Flat treads joined by sloped risers, wide enough for the grid to draw cleanly. */
export function terrace(h: number) {
  const s = h / RELIEF.terrace;
  const f = s - Math.floor(s);
  const t = Math.min(1, Math.max(0, (f - 0.5) / 0.5));
  return (Math.floor(s) + t * t * (3 - 2 * t)) * RELIEF.terrace;
}

/** The relief under the chain: where the trades crowd, weighted by size. Cut in terraces, like a part milled in passes. */
export const RELIEF = { nx: 280, nz: 160, peak: 0.6, terrace: 0.06, margin: 0.25 };
export const relief = (() => {
  const { nx, nz, peak, margin } = RELIEF;
  const [x0, x1] = [CHAIN.x[0] - margin, CHAIN.x[1] + margin];
  const [z0, z1] = [CHAIN.z[0] - margin, CHAIN.z[1] + margin];
  const grid = new Float32Array((nx + 1) * (nz + 1));
  const at = (x: number, z: number) => [((x - x0) / (x1 - x0)) * nx, ((z - z0) / (z1 - z0)) * nz];
  // Splat each trade onto the grid, then blur it across and down: a soft hill in a few milliseconds.
  for (const r of rows) {
    const [gx, gz] = at(strikeX(r[MONEYNESS]), expiryZ(r[DAYS]));
    const [i, j] = [Math.floor(gx), Math.floor(gz)];
    const [fx, fz] = [gx - i, gz - j];
    const w = heightOf(r[PREMIUM]);
    const spots: [number, number, number][] = [[0, 0, (1 - fx) * (1 - fz)], [1, 0, fx * (1 - fz)], [0, 1, (1 - fx) * fz], [1, 1, fx * fz]];
    for (const [di, dj, k] of spots) if (i + di >= 0 && i + di <= nx && j + dj >= 0 && j + dj <= nz) grid[(j + dj) * (nx + 1) + i + di] += w * k;
  }
  const sigma = 5;
  const reach = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)));
  for (const along of [true, false]) {
    const out = new Float32Array(grid.length);
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        let sum = 0;
        for (let k = -reach; k <= reach; k++) {
          const [a, b] = along ? [i + k, j] : [i, j + k];
          if (a >= 0 && a <= nx && b >= 0 && b <= nz) sum += grid[b * (nx + 1) + a] * kernel[k + reach];
        }
        out[j * (nx + 1) + i] = sum;
      }
    grid.set(out);
  }
  let top = 0;
  for (const v of grid) top = Math.max(top, v);
  // A gentle curve lifts the low ground, so the edges of the crowd still have shape.
  for (let k = 0; k < grid.length; k++) grid[k] = terrace((grid[k] / top) ** 0.55 * peak);
  /** The surface's height at a point, between grid points. */
  const height = (x: number, z: number) => {
    const [gx, gz] = at(x, z);
    const i = Math.min(nx - 1, Math.max(0, Math.floor(gx)));
    const j = Math.min(nz - 1, Math.max(0, Math.floor(gz)));
    const [fx, fz] = [Math.min(1, Math.max(0, gx - i)), Math.min(1, Math.max(0, gz - j))];
    const g = (a: number, b: number) => grid[(j + b) * (nx + 1) + i + a];
    return (1 - fz) * ((1 - fx) * g(0, 0) + fx * g(1, 0)) + fz * ((1 - fx) * g(0, 1) + fx * g(1, 1));
  };
  return { grid, x: [x0, x1], z: [z0, z1], height };
})();
