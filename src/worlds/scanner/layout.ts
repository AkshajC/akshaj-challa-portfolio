import trades from '../../data/trades.json';
import poses from '../../gallery/poses.json';
import { worldZoom } from '../../gallery/state';

export const rows = trades.rows;
export const N = rows.length;
export const planted = trades.planted;
export const cuts = trades.cuts;
export const START_FLAGGED = 20;

/** Height of a trade in the field: trade size on a log scale. */
export const TALLEST = 2.35;
export const heightOf = (premium: number) => Math.max(0.05, ((premium - 1.95) / 3.95) * TALLEST);
export const headOf = (premium: number) => 0.03 + 0.08 * Math.min(1, heightOf(premium) / TALLEST) ** 1.5;

/** The three things the forest looks at, each scaled to -1..1 across the data. */
const AXES = [1, 2, 4];
const bounds = AXES.map((c) => {
  const v = rows.map((r) => r[c]);
  return [Math.min(...v), Math.max(...v)];
});
export const unit = (axis: number, value: number) => ((value - bounds[axis][0]) / (bounds[axis][1] - bounds[axis][0])) * 2 - 1;
/** Half size of the cube of trades: volume, size, strike. */
export const BOX = [1.55, 1.12, 1.3];
/** Where the cube of trades hangs, above the floor and out from the wall. */
export const HANG = [1.3, 8.6];

export const NEAR = 4.5;
export const FAR = 12.5;
/** How strongly the lens magnifies. Phones step back so the whole scene fits above the controls. */
export const focal = (w: number, h: number) => 2.6 * worldZoom(w, h);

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

/** Distance from the camera. Depth has no meaning; spacing it evenly stops trades hiding each other. */
export function depth(i: number) {
  const spread = (i * 0.754877 + 0.37) % 1;
  return rows[i][5] ? 5.6 + spread * 4 : NEAR + spread ** 0.8 * (FAR - NEAR);
}
