import trades from '../../data/trades.json';
import { bladeFragment, bladeVertex, headFragment, headVertex } from './shaders';

/** One simulated trade, ready to show to a person. */
export interface Trade {
  rank: number;
  minutes: number; // after 9:30 am
  dollars: number;
  volumeRatio: number;
  days: number;
  strikeGap: number;
}

export interface FieldOptions {
  flagged: number;
  still: boolean; // reduced motion: draw the finished state and never animate
  onInspect(trade: Trade | null, x: number, y: number, ring: number, byKeyboard: boolean): void;
}

const N = trades.rows.length;
const FOCAL = 2.6;
const NEAR = 4.5;
const FAR = 13;
const PITCH = 0.2;
const TALLEST = 2.35;
const GROW_WAVE = 0.75; // seconds for growth to sweep across the day

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const outQuint = (t: number) => 1 - Math.pow(1 - clamp(t), 5);
/** Overshoots by about 6%, then settles. */
const settle = (t: number) => 1 + 1.9 * Math.pow(clamp(t) - 1, 3) + 0.9 * Math.pow(clamp(t) - 1, 2);

export class TradeField {
  private gl: WebGL2RenderingContext;
  private blade = new Float32Array(N * 4); // x, z, height, flagged
  private state = new Float32Array(N * 3); // bend x, bend z, growth
  private velocity = new Float32Array(N * 2);
  private heads: Float32Array;
  private order: number[]; // flagged trades, far to near
  private focus: Float32Array;
  private headScreen: Float32Array; // x, y, radius in CSS px
  private buffers: Record<'blade' | 'state' | 'head', WebGLBuffer>;
  private vaos: Record<'blade' | 'head', WebGLVertexArrayObject>;
  private programs: Record<'blade' | 'head', { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> }>;

  private width = 0;
  private height = 0;
  private aspect = 1;
  private shift = 0;
  private camX = 0;
  private camY = 1.95;
  private time = 0;
  private age = 0;
  private last = 0;
  private frame = 0;
  private visible = true;
  private paused = false;
  private slow = 0;
  private dpr = Math.min(devicePixelRatio || 1, 2);

  private pointer = { x: 0, z: -7, nx: 0, px: -1, py: -1, inside: false, strength: 0 };
  private hand = { x: 0, z: -7 };
  private ripples: { x: number; z: number; age: number }[] = [];
  private inspected = -1;
  private pinned = false; // chosen with the button rather than by hovering

  constructor(private canvas: HTMLCanvasElement, private options: FieldOptions) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;

    const { flagged } = options;
    this.heads = new Float32Array(flagged * 5);
    this.focus = new Float32Array(flagged);
    this.headScreen = new Float32Array(flagged * 3);
    this.programs = {
      blade: this.compile(bladeVertex, bladeFragment),
      head: this.compile(headVertex, headFragment),
    };
    this.buffers = { blade: gl.createBuffer()!, state: gl.createBuffer()!, head: gl.createBuffer()! };
    this.vaos = { blade: gl.createVertexArray()!, head: gl.createVertexArray()! };
    this.wire();

    // Depth has no meaning in the data. Spacing it evenly keeps trades from hiding each other.
    for (let i = 0; i < N; i++) {
      const spread = (i * 0.754877 + 0.37) % 1;
      const depth = i < flagged ? 5.4 + spread * 3.6 : NEAR + Math.pow(spread, 0.8) * (FAR - NEAR);
      this.blade[i * 4 + 1] = -depth;
      this.blade[i * 4 + 2] = Math.max(0.05, ((trades.rows[i][1] - 2.05) / 3.85) * TALLEST);
      this.blade[i * 4 + 3] = i < flagged ? 1 : 0;
    }
    this.order = Array.from({ length: flagged }, (_, i) => i).sort((a, b) => this.blade[a * 4 + 1] - this.blade[b * 4 + 1]);

    if (options.still) this.age = 99;
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.schedule();
    }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.schedule());
  }

  /* ---------- Input ---------- */

  /** Pointer position in CSS px, relative to the canvas. */
  move(x: number, y: number, touch = false) {
    const p = this.pointer;
    p.px = x;
    p.py = y;
    p.nx = (x / this.width) * 2 - 1;
    const ground = this.toGround(x, y);
    p.inside = ground !== null && !touch;
    if (ground) {
      // Start where the pointer enters, so the wake does not sweep in from the last exit.
      if (p.strength < 0.02) this.hand = { ...ground };
      p.x = ground.x;
      p.z = ground.z;
    }
    const hit = this.hit(x, y, touch ? 26 : 14);
    if (hit >= 0 || !this.pinned) this.inspect(hit, false);
    this.schedule();
  }

  leave() {
    this.pointer.inside = false;
    this.pointer.nx = 0;
    this.pointer.px = -1;
    if (!this.pinned) this.inspect(-1, false);
    this.schedule();
  }

  /** Press: send a ring through the field, or keep a flagged trade open. */
  press(x: number, y: number, touch: boolean) {
    const hit = this.hit(x, y, touch ? 26 : 14);
    this.pinned = hit >= 0;
    this.inspect(hit, false);
    const ground = this.toGround(x, y);
    if (hit < 0 && ground && !this.options.still) {
      this.ripples = [...this.ripples.slice(-2), { ...ground, age: 0 }];
    }
    this.schedule();
  }

  /** Step through the flagged trades, most unusual first. */
  next() {
    this.pinned = true;
    this.inspect((this.inspected + 1) % this.options.flagged, true);
    this.schedule();
  }

  close() {
    this.pinned = false;
    this.inspect(-1, true);
    this.schedule();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.schedule();
  }

  private inspect(i: number, byKeyboard: boolean) {
    if (i === this.inspected) return;
    this.inspected = i;
    this.report(byKeyboard);
  }

  private report(byKeyboard = false) {
    const i = this.inspected;
    if (i < 0) return this.options.onInspect(null, 0, 0, 0, byKeyboard);
    const [time, premium, ratio, days, gap] = trades.rows[i];
    this.options.onInspect(
      { rank: i + 1, minutes: time * 390, dollars: 10 ** premium, volumeRatio: 10 ** ratio, days, strikeGap: gap },
      this.headScreen[i * 3],
      this.headScreen[i * 3 + 1],
      this.headScreen[i * 3 + 2] * 1.7,
      byKeyboard,
    );
  }

  private hit(x: number, y: number, slack: number) {
    let best = -1;
    let nearest = Infinity;
    for (let i = 0; i < this.options.flagged; i++) {
      const d = Math.hypot(x - this.headScreen[i * 3], y - this.headScreen[i * 3 + 1]);
      if (d < this.headScreen[i * 3 + 2] + slack && d < nearest) [best, nearest] = [i, d];
    }
    return best;
  }

  /** Where a ray through the pointer meets the field, or null above the horizon. */
  private toGround(x: number, y: number) {
    const nx = (x / this.width) * 2 - 1;
    const ny = 1 - (y / this.height) * 2;
    const [s, c] = [Math.sin(PITCH), Math.cos(PITCH)];
    const u = (ny - this.shift) / FOCAL;
    const dy = -s + u * c;
    if (dy > -0.02) return null;
    const t = (0.15 - this.camY) / dy;
    const z = (-c - u * s) * t;
    if (-z > FAR + 1.5) return null;
    return { x: this.camX + ((nx * this.aspect) / FOCAL) * t, z };
  }

  private project(x: number, y: number, z: number) {
    const [s, c] = [Math.sin(PITCH), Math.cos(PITCH)];
    const vy = (y - this.camY) * c - z * s;
    const d = -(y - this.camY) * s - z * c;
    return {
      x: ((((FOCAL / this.aspect) * (x - this.camX)) / d + 1) / 2) * this.width,
      y: ((1 - ((FOCAL * vy) / d + this.shift)) / 2) * this.height,
      scale: ((FOCAL / d) * this.height) / 2,
    };
  }

  /* ---------- Simulation ---------- */

  private step(dt: number) {
    const { pointer: p, hand, blade, state, velocity } = this;
    this.time += dt;
    this.age += dt;

    // The hand trails the pointer a little, which gives the wake its weight.
    const follow = 1 - Math.exp(-dt * 16);
    const speedX = ((p.x - hand.x) * follow) / dt;
    const speedZ = ((p.z - hand.z) * follow) / dt;
    hand.x += speedX * dt;
    hand.z += speedZ * dt;
    p.strength += ((p.inside ? 1 : 0) - p.strength) * (1 - Math.exp(-dt * 7));
    this.camX += (p.nx * 0.16 - this.camX) * (1 - Math.exp(-dt * 3));
    for (const r of this.ripples) r.age += dt;
    this.ripples = this.ripples.filter((r) => r.age < 2);

    for (let i = 0; i < N; i++) {
      const x = blade[i * 4];
      const z = blade[i * 4 + 1];
      const stiff = blade[i * 4 + 3] ? 0.22 : 1;

      // Light wind, with a slow gust that crosses the field.
      const gust = Math.max(0, Math.sin(this.time * 0.55 - x * 0.5 + z * 0.22)) ** 5;
      let tx = 0.07 * Math.sin(this.time * 1.1 + x * 1.3 + z * 0.9) + gust * 0.34;
      let tz = 0.05 * Math.sin(this.time * 0.8 + x * 0.7 - z * 1.1);

      const dx = x - hand.x;
      const dz = z - hand.z;
      const d2 = dx * dx + dz * dz;
      if (p.strength > 0.01 && d2 < 4) {
        const d = Math.sqrt(d2) + 0.001;
        const push = Math.exp(-d2 * 1.35) * p.strength;
        tx += push * ((dx / d) * 1.5 + clamp(speedX * 0.17, -1, 1));
        tz += push * ((dz / d) * 1.5 + clamp(speedZ * 0.17, -1, 1));
      }
      for (const r of this.ripples) {
        const rx = x - r.x;
        const rz = z - r.z;
        const d = Math.hypot(rx, rz) + 0.001;
        const ring = Math.exp(-(((d - r.age * 4.6) * 2.2) ** 2)) * Math.exp(-r.age * 1.7) * 2.1;
        tx += (rx / d) * ring;
        tz += (rz / d) * ring;
      }

      // Under-damped spring: blades swing back past centre once and settle.
      for (let k = 0; k < 2; k++) {
        const target = (k ? tz : tx) * stiff;
        velocity[i * 2 + k] += ((target - state[i * 3 + k]) * 95 - velocity[i * 2 + k] * 9.5) * dt;
        state[i * 3 + k] += velocity[i * 2 + k] * dt;
      }
    }
  }

  private grow() {
    for (let i = 0; i < N; i++) {
      const time = trades.rows[i][0];
      // Ordinary trades rise in one wave across the day. Flagged ones follow.
      this.state[i * 3 + 2] =
        i < this.options.flagged
          ? settle((this.age - 0.5 - time * 0.45) / 0.9)
          : outQuint((this.age - time * GROW_WAVE - ((i * 0.618) % 1) * 0.15) / 0.8);
    }
  }

  private placeHeads(dt: number) {
    const ease = this.options.still ? 1 : 1 - Math.exp(-dt * 18);
    this.order.forEach((i, slot) => {
      const h = this.blade[i * 4 + 2] * this.state[i * 3 + 2];
      const bx = this.state[i * 3];
      const bz = this.state[i * 3 + 1];
      const a = Math.max(Math.hypot(bx, bz), 1e-4);
      const side = ((1 - Math.cos(a)) / (a * a)) * h;
      const x = this.blade[i * 4] + bx * side;
      const y = (Math.sin(a) / a) * h;
      const z = this.blade[i * 4 + 1] + bz * side;

      const active = i === this.inspected ? 1 : 0;
      this.focus[i] += (active - this.focus[i]) * ease;
      // A slow heartbeat, each on its own phase, that rests while you read the trade.
      const beat = this.options.still ? 0 : Math.max(0, Math.sin(this.time * 1.9 + i * 2.4)) ** 6 * (1 - this.focus[i]);
      const size = 0.045 + 0.085 * (this.blade[i * 4 + 2] / TALLEST) ** 1.5;
      const radius = size * (1 + 0.16 * beat + 0.12 * this.focus[i]) * clamp(this.state[i * 3 + 2] * 1.4);

      this.heads.set([x, y, z, radius, this.focus[i]], slot * 5);
      const at = this.project(x, y, z);
      this.headScreen.set([at.x, at.y, radius * at.scale], i * 3);
    });
  }

  /* ---------- Drawing ---------- */

  private schedule() {
    if (!this.frame && this.visible && !document.hidden) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(now: number) {
    this.frame = 0;
    if (!this.visible || document.hidden || !this.width) return void (this.last = 0);
    const elapsed = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    const dt = clamp(elapsed, 0.001, 0.05);
    const frozen = this.options.still || (this.paused && this.age > 2);

    if (!frozen) {
      // Two half steps keep the springs stable when a frame runs long.
      this.step(dt / 2);
      this.step(dt / 2);
      this.adapt(elapsed);
    }
    this.grow();
    this.placeHeads(dt);
    if (!frozen && !this.pinned && this.pointer.px >= 0) {
      const hit = this.hit(this.pointer.px, this.pointer.py, 14);
      if (hit !== this.inspected) this.inspect(hit, false);
    }
    this.draw();
    if (this.inspected >= 0) this.report();

    const focusing = this.focus.some((f, i) => Math.abs(f - (i === this.inspected ? 1 : 0)) > 0.01);
    if (!frozen || (focusing && !this.options.still)) this.schedule();
    else this.last = 0;
  }

  /** Lower the resolution once or twice if the device cannot keep up. */
  private adapt(elapsed: number) {
    if (this.age < 2 || elapsed > 0.2) return;
    this.slow = elapsed > 0.021 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 45 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.5);
      this.slow = 0;
      this.resize();
    }
  }

  private resize() {
    const { canvas, gl } = this;
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    if (!this.width || !this.height) return;
    this.aspect = this.width / this.height;
    canvas.width = Math.round(this.width * this.dpr);
    canvas.height = Math.round(this.height * this.dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);

    // --field-shift moves the horizon so each layout can place it.
    this.shift = Number(getComputedStyle(canvas).getPropertyValue('--field-shift')) || 0;

    // Fan the field out with the view, so left to right is always the full trading day.
    for (let i = 0; i < N; i++) {
      const half = (-this.blade[i * 4 + 1] * this.aspect) / FOCAL;
      this.blade[i * 4] = (trades.rows[i][0] * 2 - 1) * half * 0.99;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.blade);
    gl.bufferData(gl.ARRAY_BUFFER, this.blade, gl.STATIC_DRAW);
    this.grow();
    this.placeHeads(1);
    this.draw(); // same task as the size change, so the canvas never flashes empty
    this.schedule();
  }

  private draw() {
    const { gl } = this;
    const css = this.colors();
    gl.clearColor(css.paper[0], css.paper[1], css.paper[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    this.use('blade');
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.state);
    gl.bufferData(gl.ARRAY_BUFFER, this.state, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 16, N);

    this.use('head');
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.head);
    gl.bufferData(gl.ARRAY_BUFFER, this.heads, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.options.flagged);
    gl.depthMask(true);
  }

  private use(name: 'blade' | 'head') {
    const { gl } = this;
    const { program, at } = this.programs[name];
    const css = this.colors();
    gl.useProgram(program);
    gl.bindVertexArray(this.vaos[name]);
    gl.uniform3f(at.uCam, this.camX, this.camY, 0);
    gl.uniform2f(at.uPitch, Math.sin(PITCH), Math.cos(PITCH));
    gl.uniform4f(at.uLens, FOCAL, this.aspect, this.shift, this.canvas.height);
    gl.uniform3fv(at.uInk, css.ink);
    gl.uniform3fv(at.uFlag, css.flag);
    gl.uniform3fv(at.uPaper, css.paper);
  }

  private palette?: Record<'ink' | 'flag' | 'paper', number[]>;
  private colors() {
    if (this.palette) return this.palette;
    const style = getComputedStyle(document.documentElement);
    const read = (name: string) => {
      const hex = parseInt(style.getPropertyValue(`--color-${name}`).trim().slice(1), 16);
      return [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    };
    return (this.palette = { ink: read('ink'), flag: read('flag'), paper: read('paper') });
  }

  private wire() {
    const { gl, buffers, vaos } = this;
    const attribute = (buffer: WebGLBuffer, slot: number, size: number, stride = 0, offset = 0) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(slot, 1);
    };
    gl.bindVertexArray(vaos.blade);
    attribute(buffers.blade, 0, 4);
    attribute(buffers.state, 1, 3);
    gl.bindVertexArray(vaos.head);
    attribute(buffers.head, 0, 4, 20, 0);
    attribute(buffers.head, 1, 1, 20, 16);
  }

  private compile(vertex: string, fragment: string) {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Field shader failed: ${gl.getProgramInfoLog(program)}\n${logs}`);
    }
    const at = Object.fromEntries(
      ['uCam', 'uPitch', 'uLens', 'uInk', 'uFlag', 'uPaper'].map((n) => [n, gl.getUniformLocation(program, n)]),
    );
    return { program, at };
  }
}
