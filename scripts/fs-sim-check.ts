// Checks the Formula Slug simulation without a browser: node scripts/fs-sim-check.ts
// The run must finish, touch no cone, keep the true pose inside the filter's 95% ellipse most of the time, close the loop,
// match no detection to the wrong cone, and get faster on every racing lap.
import { buildTrack, ellipse, Run } from '../src/worlds/formula-slug/sim.ts';

const track = buildTrack();
const count = [0, 0, 0];
for (const c of track.cones) count[c.colour]++;
let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
for (let i = 0; i < track.centre.x.length; i++) {
  [minX, maxX] = [Math.min(minX, track.centre.x[i]), Math.max(maxX, track.centre.x[i])];
  [minY, maxY] = [Math.min(minY, track.centre.y[i]), Math.max(maxY, track.centre.y[i])];
}
console.log(`track ${track.length.toFixed(1)} m, ${(maxX - minX).toFixed(1)} x ${(maxY - minY).toFixed(1)} m; cones blue ${count[0]} yellow ${count[1]} orange ${count[2]}`);

const run = new Run(Number(process.argv[2] ?? 96));
let [inside, samples, worstErr] = [0, 0, 0];
const byLap = [0, 0, 0, 0, 0].map(() => [0, 0]);
const ctes: number[][] = [[], [], [], [], []];
const started = performance.now();
for (let step = 0; step < 40000 && run.phase !== 'done'; step++) {
  run.advance(0.01);
  if (step % 10 === 0 && run.lap > 0) {
    const [ex, ey] = [run.car.x - run.ekf.mu[0], run.car.y - run.ekf.mu[1]];
    const [xx, xy, yy] = run.ekf.cov(-1);
    const det = xx * yy - xy * xy;
    const d2 = (yy * ex * ex - 2 * xy * ex * ey + xx * ey * ey) / det;
    samples++;
    if (d2 < 5.991) (inside++, byLap[run.lap][0]++);
    byLap[run.lap][1]++;
    worstErr = Math.max(worstErr, Math.hypot(ex, ey));
    ctes[run.lap].push(Math.abs(run.steer.e));
  }
}
const ms = performance.now() - started;
const loop = run.events.find((e) => e.kind === 'loop');
console.log(`ran ${run.t.toFixed(1)} s of sim in ${ms.toFixed(0)} ms; phase ${run.phase}`);
console.log(`lap times ${run.lapTimes.map((t) => t.toFixed(2)).join(', ')}`);
console.log(`cones mapped ${run.ekf.n} of ${track.cones.length}; hits ${run.hits}; wrong matches ${run.mismatches}`);
console.log(`matches ${run.totals.matched}, added ${run.totals.added}, skipped ${run.totals.skipped}`);
console.log(`pose inside 95% ellipse ${((100 * inside) / samples).toFixed(1)}% of ${samples} (by lap ${byLap.slice(1).map(([a, b]) => ((100 * a) / Math.max(b, 1)).toFixed(0) + '%').join(' ')}); worst pose error ${worstErr.toFixed(2)} m`);
if (loop?.kind === 'loop') console.log(`loop closure at ${loop.t.toFixed(1)} s: pose corrected ${loop.pose.toFixed(2)} m, a cone moved up to ${loop.most.toFixed(2)} m`);
for (let l = 1; l <= 4; l++) {
  const c = ctes[l].sort((a, b) => a - b);
  if (c.length) console.log(`lap ${l}: cross-track median ${c[c.length >> 1].toFixed(3)} m, 95th ${c[Math.floor(c.length * 0.95)].toFixed(3)} m, max ${c.at(-1)!.toFixed(3)} m`);
}
const e0 = ellipse(run.ekf.cov(0));
console.log(`first cone's 95% ellipse ${e0.a.toFixed(3)} x ${e0.b.toFixed(3)} m; mapped cone error (true vs est):`);
let [sum, worst] = [0, 0];
for (let j = 0; j < run.ekf.n; j++) {
  const t = track.cones[run.ekf.truth[j]];
  const d = Math.hypot(t.x - run.ekf.mu[3 + 2 * j], t.y - run.ekf.mu[4 + 2 * j]);
  sum += d;
  worst = Math.max(worst, d);
}
console.log(`  mean ${(sum / run.ekf.n).toFixed(3)} m, worst ${worst.toFixed(3)} m`);

const faster = run.lapTimes.slice(1).every((t, i) => i === 0 || t < run.lapTimes[i]);
const fails = [
  run.phase !== 'done' && 'did not finish',
  run.lapTimes.length !== 4 && 'not 4 laps',
  run.hits > 0 && 'touched cones',
  run.mismatches > 0 && 'wrong matches',
  !loop && 'no loop closure',
  inside / samples < 0.9 && 'filter overconfident',
  !faster && 'racing laps not faster each lap',
].filter(Boolean);
console.log(fails.length ? `FAIL: ${fails.join('; ')}` : 'PASS');
process.exitCode = fails.length ? 1 : 0;
