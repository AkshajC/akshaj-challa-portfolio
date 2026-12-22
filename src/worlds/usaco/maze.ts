/**
 * The puzzle, and the two ways of solving it. A square board of n × n squares: open ground costs 1 to step onto, mud costs
 * MUD, walls cannot be entered. Start in the near-left corner, finish in the far-right one. Square k is at x = k % n
 * (left to right) and z = floor(k / n) (near to far).
 */
export const [OPEN, WALL, MUD] = [0, 1, 2] as const;
export const MUD_COST = 5;
/** Trying every route stops counting here. It is never allowed to pretend it finished. */
export const CAP = 2_000_000;

export interface Maze { n: number; cells: Uint8Array }
export const exitOf = (m: Maze) => m.n * m.n - 1;
export const costOf = (m: Maze, k: number) => (m.cells[k] === MUD ? MUD_COST : 1);

/** Right, far, left, near: the order both sides look at a square's neighbours. Toward the exit first. */
function neighbour(n: number, k: number, d: number) {
  const x = k % n;
  if (d === 0) return x < n - 1 ? k + 1 : -1;
  if (d === 1) return k + n < n * n ? k + n : -1;
  if (d === 2) return x > 0 ? k - 1 : -1;
  return k - n >= 0 ? k - n : -1;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Whether the exit can be reached at all, ignoring cost. */
export function reachable(m: Maze) {
  const seen = new Uint8Array(m.n * m.n);
  const stack = [0];
  seen[0] = 1;
  while (stack.length) {
    const k = stack.pop()!;
    if (k === exitOf(m)) return true;
    for (let d = 0; d < 4; d++) {
      const j = neighbour(m.n, k, d);
      if (j >= 0 && !seen[j] && m.cells[j] !== WALL) (seen[j] = 1), stack.push(j);
    }
  }
  return false;
}

/**
 * A maze in the style of the one on the shelf: short runs of wall, a few patches of mud, the corners kept clear, and
 * always a way through. The same seed always makes the same maze.
 */
export function makeMaze(n: number, seed: number): Maze {
  for (let tries = 0; ; tries++) {
    const r = rng(seed + tries * 7919);
    const cells = new Uint8Array(n * n);
    const at = (x: number, z: number) => z * n + x;
    const clear = (x: number, z: number) => (x <= 1 && z <= 1) || (x >= n - 2 && z >= n - 2);
    // Mud first, in a few soft patches, each a short random walk.
    const patches = Math.max(2, Math.round(n / 4));
    for (let p = 0; p < patches; p++) {
      let [x, z] = [1 + Math.floor(r() * (n - 2)), 1 + Math.floor(r() * (n - 2))];
      const size = Math.round((n * n) / (patches * 2.6));
      for (let s = 0; s < size; s++) {
        if (!clear(x, z)) cells[at(x, z)] = MUD;
        const d = Math.floor(r() * 4);
        x = Math.min(n - 1, Math.max(0, x + (d === 0 ? 1 : d === 2 ? -1 : 0)));
        z = Math.min(n - 1, Math.max(0, z + (d === 1 ? 1 : d === 3 ? -1 : 0)));
      }
    }
    // Then runs of wall, two to four squares long, across or along.
    const runs = Math.round((n * n) / 9);
    for (let w = 0; w < runs; w++) {
      const along = r() < 0.5;
      const len = 2 + Math.floor(r() * 3);
      const [x0, z0] = [Math.floor(r() * n), Math.floor(r() * n)];
      for (let s = 0; s < len; s++) {
        const [x, z] = along ? [x0 + s, z0] : [x0, z0 + s];
        if (x < n && z < n && !clear(x, z) && cells[at(x, z)] !== MUD) cells[at(x, z)] = WALL;
      }
    }
    const m = { n, cells };
    if (reachable(m) || tries > 60) return m;
  }
}

/**
 * Trying every route: a depth-first search over every path that never visits a square twice, keeping the cheapest that
 * reaches the exit. One step is one square walked onto. It runs a budget of steps at a time, and stops at CAP.
 */
export class Naive {
  readonly m: Maze;
  steps = 0;
  best = Infinity;
  bestPath: number[] = [];
  /** How many times each square has been walked onto. */
  visits: Uint32Array;
  most = 0;
  /** Every route has been tried. */
  finished = false;
  /** Stopped at CAP, with routes still untried. */
  capped = false;
  private cell: Int32Array;
  private dir: Int8Array;
  private cost: Int32Array;
  private on: Uint8Array;
  depth = 0;

  constructor(m: Maze) {
    this.m = m;
    const size = m.n * m.n;
    [this.cell, this.dir, this.cost, this.on, this.visits] = [new Int32Array(size), new Int8Array(size), new Int32Array(size), new Uint8Array(size), new Uint32Array(size)];
    this.cell[0] = 0;
    this.on[0] = 1;
    this.visits[0] = 1;
    this.depth = 1;
    this.steps = 1;
    this.most = 1;
  }

  get done() { return this.finished || this.capped; }

  /** The route being walked right now, from the start. */
  route(out: number[]) {
    out.length = 0;
    for (let i = 0; i < this.depth; i++) out.push(this.cell[i]);
    return out;
  }

  run(budget: number) {
    const { m, cell, dir, cost, on, visits } = this;
    const { n, cells } = m;
    const exit = n * n - 1;
    let left = budget;
    while (this.depth > 0 && left > 0) {
      if (this.steps >= CAP) return void (this.capped = true);
      const top = this.depth - 1;
      const c = cell[top];
      if (c === exit || dir[top] >= 4) {
        on[c] = 0;
        this.depth--;
        continue;
      }
      const j = neighbour(n, c, dir[top]++);
      if (j < 0 || on[j] || cells[j] === WALL) continue;
      cell[this.depth] = j;
      dir[this.depth] = 0;
      cost[this.depth] = cost[top] + (cells[j] === MUD ? MUD_COST : 1);
      on[j] = 1;
      this.depth++;
      this.steps++;
      left--;
      if (++visits[j] > this.most) this.most = visits[j];
      if (j === exit && cost[this.depth - 1] < this.best) {
        this.best = cost[this.depth - 1];
        this.route(this.bestPath);
      }
    }
    if (this.depth === 0) this.finished = true;
    else if (this.steps >= CAP) this.capped = true;
  }
}

/**
 * Closest first: Dijkstra's algorithm with a binary heap. One step is one square made final, the closest one not yet
 * final. It stops as soon as the exit is final.
 */
export class Smart {
  readonly m: Maze;
  steps = 0;
  dist: Float64Array;
  prev: Int32Array;
  final: Uint8Array;
  /** The order squares were made final in. */
  order: Int32Array;
  finished = false;
  found = false;
  private heapD: Float64Array;
  private heapK: Int32Array;
  private size = 0;

  constructor(m: Maze) {
    this.m = m;
    const cells = m.n * m.n;
    this.dist = new Float64Array(cells).fill(Infinity);
    this.prev = new Int32Array(cells).fill(-1);
    this.final = new Uint8Array(cells);
    this.order = new Int32Array(cells);
    // Each relaxation pushes once, so there are never more than four entries per square.
    this.heapD = new Float64Array(cells * 4 + 1);
    this.heapK = new Int32Array(cells * 4 + 1);
    this.dist[0] = 0;
    this.push(0, 0);
  }

  get best() { return this.found ? this.dist[exitOf(this.m)] : Infinity; }

  path(out: number[]) {
    out.length = 0;
    if (!this.found) return out;
    for (let k = exitOf(this.m); k >= 0; k = this.prev[k]) out.push(k);
    return out.reverse();
  }

  private push(d: number, k: number) {
    const [D, K] = [this.heapD, this.heapK];
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (D[p] <= d) break;
      D[i] = D[p];
      K[i] = K[p];
      i = p;
    }
    D[i] = d;
    K[i] = k;
  }

  private pop() {
    const [D, K] = [this.heapD, this.heapK];
    const k = K[0];
    const last = --this.size;
    const [d, lk] = [D[last], K[last]];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= last) break;
      if (c + 1 < last && D[c + 1] < D[c]) c++;
      if (D[c] >= d) break;
      D[i] = D[c];
      K[i] = K[c];
      i = c;
    }
    D[i] = d;
    K[i] = lk;
    return k;
  }

  run(budget: number) {
    const { m, dist, prev, final } = this;
    const { n, cells } = m;
    const exit = n * n - 1;
    let left = budget;
    while (left > 0 && !this.finished) {
      if (this.size === 0) return void (this.finished = true);
      const k = this.pop();
      if (final[k]) continue;
      final[k] = 1;
      this.order[this.steps++] = k;
      left--;
      if (k === exit) {
        this.found = this.finished = true;
        return;
      }
      for (let d = 0; d < 4; d++) {
        const j = neighbour(n, k, d);
        if (j < 0 || final[j] || cells[j] === WALL) continue;
        const nd = dist[k] + (cells[j] === MUD ? MUD_COST : 1);
        if (nd < dist[j]) {
          dist[j] = nd;
          prev[j] = k;
          this.push(nd, j);
        }
      }
    }
  }
}

/** How many moves there are between open squares: the E in the math. */
export function edges(m: Maze) {
  let e = 0;
  for (let k = 0; k < m.n * m.n; k++) {
    if (m.cells[k] === WALL) continue;
    for (let d = 0; d < 4; d++) {
      const j = neighbour(m.n, k, d);
      if (j >= 0 && m.cells[j] !== WALL) e++;
    }
  }
  return e;
}
