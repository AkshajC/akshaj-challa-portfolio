import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BufferAttribute, CylinderGeometry, DynamicDrawUsage, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, type Mesh,
  MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Texture, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DISTANCE } from '../../gallery/Rig';
import poses from '../../gallery/poses.json';
import { isTall, motion, PANEL, step, tileX } from '../../gallery/state';
import { BOX, cuts, depth, focal, HANG, headOf, heightOf, N, rows, tray, unit } from './layout';
import { scanner } from './store';

/** Shared with the tooltip: where the pointer is on the field, and where the red heads are on screen. */
export const field = {
  hand: { x: 0, z: 0, inside: false },
  px: -1,
  py: -1,
  ripples: [] as { x: number; z: number; age: number }[],
  turn: 0.5,
  drag: 0,
  tip: new Vector3(),
  onMove: null as null | ((x: number, y: number, r: number) => void),
};

/** The trays sit on the tray's top face. Made once, not every frame. */
const LIFT = new Matrix4().makeTranslation(0, poses.tray[1] - 0.02, 0);
/** The pins' springs are stiff, so they are worked in steps no longer than this, the same at any frame rate. */
const TICK = 1 / 120;
/** Where a red trade's head is on screen, and its radius there. Reused for every trade. */
const spot = { x: 0, y: 0, r: 0 };
/** Fingers are less exact than a mouse. */
const coarse = typeof matchMedia === 'undefined' ? null : matchMedia('(pointer: coarse)');

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One geometry holds a thin shaft and a round head. Every trade is an instance of it. */
function geometry(detail: number) {
  const shaft = new CylinderGeometry(1, 1, 1, 6, 5, true).translate(0, 0.5, 0).toNonIndexed();
  const head = new IcosahedronGeometry(1, detail);
  const tag = (g: typeof shaft | typeof head, v: number) => {
    g.deleteAttribute('uv');
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1));
    return g;
  };
  const merged = mergeGeometries([tag(shaft, 0), tag(head, 1)])!;
  const g = new InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'aPart']) g.setAttribute(k, merged.attributes[k]);
  g.instanceCount = N;
  return g;
}

const head = /* glsl */ `
attribute float aPart;
attribute vec3 aTray, aDay, aSpace;
attribute vec4 aState;  // bend x, bend z, heat, faded
attribute float aHead;
uniform mat4 uTray;
uniform vec3 uField, uCentre;
uniform float uSpread, uSpace, uTurn, uTarget;
varying float vHeat, vFade, vFar;
float ease(float v) { v = clamp(v, 0.0, 1.0); return v * v * (3.0 - 2.0 * v); }
vec3 along(float s, float h, vec2 bend) {
  float a = max(length(bend), 1e-4);
  vec2 dir = bend / a;
  float side = (1.0 - cos(a * s)) / a * h;
  return vec3(dir.x * side, sin(a * s) / a * h, dir.y * side);
}
`;

const body = /* glsl */ `
float id = float(gl_InstanceID);
float order = fract(id * 0.618034);
float m = ease((uSpread - order * 0.35) / 0.65);
float q = ease((uSpace - order * 0.3) / 0.7);
float cs = cos(uTurn), sn = sin(uTurn);
vec3 bead = uCentre + vec3(aSpace.x * cs - aSpace.z * sn, aSpace.y, aSpace.x * sn + aSpace.z * cs);
float s = aPart > 0.5 ? 1.0 : position.y;
#define AT(S) mix(mix((uTray * vec4(aTray.x, aTray.z * (S), aTray.y, 1.0)).xyz, uField + vec3(aDay.x, 0.0, aDay.y) + along(S, aDay.z, aState.xy), m) + vec3(0.0, sin(m * 3.14159) * (0.5 + order * 0.7), 0.0), bead, q)
vec3 here = AT(s);
vec3 dir = AT(s + 0.04) - AT(s - 0.04);
dir = length(dir) > 1e-5 ? normalize(dir) : vec3(0.0, 1.0, 0.0);
vec3 side = normalize(cross(dir, vec3(0.03, 0.02, 1.0)));
vec3 back = cross(side, dir);
float first = step(id, 0.5);
float target = step(abs(id - uTarget), 0.5) * uSpace;
vHeat = mix(mix(first, aState.z, m), first * target, q);
vFade = aState.w;
vec3 offset, turned;
if (aPart > 0.5) {
  float r = mix(first * 0.05, aHead * aState.z, m);
  r = mix(r, 0.019 + 0.055 * target, q);
  offset = position * r;
  turned = normal;
} else {
  float r = mix(mix(0.0065, 0.011, first), mix(0.0105, 0.0095, aState.z), m) * (1.0 - 0.72 * s * (1.0 - vHeat)) * (1.0 - q);
  offset = (side * position.x + back * position.z) * r;
  turned = side * normal.x + back * normal.z;
}
vec3 objectNormal = turned;
`;

export function Pins({ trayRef, env }: { trayRef: React.RefObject<Object3D | null>; env: Texture }) {
  const { size, camera } = useThree();
  const mesh = useRef<Mesh>(null);
  const x0 = tileX(0);

  const { geo, day, state, velocity, heads } = useMemo(() => {
    const geo = geometry(matchMedia('(max-width: 900px)').matches ? 1 : 2);
    const [trayA, day, space, heads] = [new Float32Array(N * 3), new Float32Array(N * 3), new Float32Array(N * 3), new Float32Array(N)];
    for (let i = 0; i < N; i++) {
      const p = tray(i);
      trayA.set([p.x, p.z, p.h], i * 3);
      day.set([0, DISTANCE - depth(i), heightOf(rows[i][1])], i * 3);
      space.set([unit(1, rows[i][2]) * BOX[0], unit(0, rows[i][1]) * BOX[1], unit(2, rows[i][4]) * BOX[2]], i * 3);
      heads[i] = headOf(rows[i][1]);
    }
    const state = new Float32Array(N * 4);
    geo.setAttribute('aTray', new InstancedBufferAttribute(trayA, 3));
    geo.setAttribute('aDay', new InstancedBufferAttribute(day, 3));
    geo.setAttribute('aSpace', new InstancedBufferAttribute(space, 3));
    geo.setAttribute('aHead', new InstancedBufferAttribute(heads, 1));
    geo.setAttribute('aState', new InstancedBufferAttribute(state, 4).setUsage(DynamicDrawUsage));
    return { geo, day, state, velocity: new Float32Array(N * 2), heads };
  }, []);

  const uniforms = useMemo(
    () => ({
      uTray: { value: new Matrix4() },
      uField: { value: new Vector3(x0, poses.floor, 0) },
      uCentre: { value: new Vector3(x0, poses.floor + HANG[0], HANG[1]) },
      uSpread: { value: 0 },
      uSpace: { value: 0 },
      uTurn: { value: 0.5 },
      uTarget: { value: 0 },
      uLight: { value: 1 },
    }),
    [x0],
  );

  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ color: '#a9abb0', metalness: 1, roughness: 0.32, envMap: env });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${head}`)
        .replace('#include <beginnormal_vertex>', body)
        .replace('#include <begin_vertex>', 'vec3 transformed = here + offset; vFar = m * (1.0 - q) * smoothstep(3.6, 11.0, -(viewMatrix * vec4(transformed, 1.0)).z);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uLight;\nvarying float vHeat, vFade, vFar;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.028, 0.01), vHeat);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1.0 - vHeat);')
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight += diffuseColor.rgb * vHeat * 0.22;\noutgoingLight *= uLight * (1.0 - 0.94 * vFade) * mix(1.12, 0.1, vFar);\n#include <opaque_fragment>',
        );
    };
    return m;
  }, [env, uniforms]);

  // Left to right is always the full trading day, fanned out to fit the view.
  useEffect(() => {
    const free = isTall(size.width, size.height) ? size.width : size.width - Math.min(PANEL, size.width * 0.4);
    for (let i = 0; i < N; i++) day[i * 3] = (rows[i][0] * 2 - 1) * ((depth(i) * (free / size.height)) / focal(size.width, size.height)) * 0.98;
    geo.attributes.aDay.needsUpdate = true;
  }, [size, geo, day]);

  const clock = useRef({ time: 0, x: 0, z: 0, strength: 0, space: 0 });

  useFrame((_, delta) => {
    const s = scanner.get();
    const c = clock.current;
    const dt = step(delta);
    const near = motion.subject === 0;
    const spread = near ? smooth(0.12, 1, motion.t) : 0;
    const wantSpace = s.step === 'cuts' && spread > 0.6 ? 1 : 0;
    c.space = motion.still ? wantSpace : c.space + (wantSpace - c.space) * (1 - Math.exp(-dt * 3.4));
    if (Math.abs(wantSpace - c.space) < 0.001) c.space = wantSpace;

    // The pins stay in the dark with the rest of the wall while another exhibit is open.
    uniforms.uLight.value = near ? 1 : Math.pow(1 - Math.min(1, motion.t), 1.6);
    if (mesh.current) mesh.current.visible = near || motion.t < 0.97;

    trayRef.current?.updateWorldMatrix(true, false);
    if (trayRef.current) uniforms.uTray.value.copy(trayRef.current.matrixWorld);
    uniforms.uTray.value.multiply(LIFT);
    uniforms.uSpread.value = spread;
    uniforms.uSpace.value = c.space;
    uniforms.uTarget.value = cuts[s.subject].row;
    if (!motion.still && !s.paused && !field.drag) field.turn += dt * 0.12;
    uniforms.uTurn.value = field.turn;
    material.envMapIntensity = 0.25 + motion.weight[0] * 1.7 * (1 - spread) + spread * 2.5;

    if (spread < 0.02) {
      if (state[2] !== 0) state.fill(0), velocity.fill(0), (geo.attributes.aState.needsUpdate = true);
      return;
    }

    // ---- springs: wind, the hand passing through, and ripples from a press
    const calm = motion.still || s.paused;
    if (!calm) c.time += dt;
    const h = field.hand;
    if (c.strength < 0.02) [c.x, c.z] = [h.x, h.z];
    const follow = 1 - Math.exp(-dt * 16);
    const vx = ((h.x - c.x) * follow) / dt;
    const vz = ((h.z - c.z) * follow) / dt;
    c.x += vx * dt;
    c.z += vz * dt;
    c.strength += ((h.inside && !motion.still && c.space < 0.1 ? 1 : 0) - c.strength) * (1 - Math.exp(-dt * 7));
    let kept = 0;
    for (const r of field.ripples) if ((r.age += dt) < 2) field.ripples[kept++] = r;
    field.ripples.length = kept;

    const steps = scanner.steps();
    const warm = motion.still ? 1 : 1 - Math.exp(-dt * 9);
    const ticks = Math.max(1, Math.ceil(dt / TICK - 1e-6));
    const tick = dt / ticks;
    const clampV = (v: number) => Math.max(-1, Math.min(1, v));
    for (let i = 0; i < N; i++) {
      const x = day[i * 3];
      const z = day[i * 3 + 1];
      const hot = i < s.flagged;
      if (c.space < 0.98 && !motion.still) {
        const stiff = hot ? 0.24 : 1;
        const gust = Math.max(0, Math.sin(c.time * 0.55 - x * 0.5 + z * 0.22)) ** 5;
        let tx = calm ? 0 : 0.06 * Math.sin(c.time * 1.1 + x * 1.3 + z * 0.9) + gust * 0.3;
        let tz = calm ? 0 : 0.045 * Math.sin(c.time * 0.8 + x * 0.7 - z * 1.1);
        const dx = x - c.x;
        const dz = z - c.z;
        const d2 = dx * dx + dz * dz;
        if (c.strength > 0.01 && d2 < 4) {
          const d = Math.sqrt(d2) + 0.001;
          const push = Math.exp(-d2 * 1.35) * c.strength;
          tx += push * ((dx / d) * 1.5 + clampV(vx * 0.17));
          tz += push * ((dz / d) * 1.5 + clampV(vz * 0.17));
        }
        for (const r of field.ripples) {
          const d = Math.hypot(x - r.x, z - r.z) + 0.001;
          const ring = Math.exp(-(((d - r.age * 4.6) * 2.2) ** 2)) * Math.exp(-r.age * 1.7) * 2.1;
          tx += ((x - r.x) / d) * ring;
          tz += ((z - r.z) / d) * ring;
        }
        for (let k = 0; k < 2; k++) {
          const target = (k ? tz : tx) * stiff;
          // Short fixed steps keep the spring stable on a slow frame, and the same at 30 and 60 frames a second.
          for (let n = 0; n < ticks; n++) {
            velocity[i * 2 + k] += ((target - state[i * 4 + k]) * 95 - velocity[i * 2 + k] * 9.5) * tick;
            state[i * 4 + k] += velocity[i * 2 + k] * tick;
          }
        }
      }
      state[i * 4 + 2] += ((hot && spread > 0.7 ? 1 : 0) - state[i * 4 + 2]) * warm;

      // Trades that a cut has thrown away fall dark.
      let out = 0;
      if (s.step === 'cuts') {
        for (let k = 0; k < s.cut && !out; k++) {
          const cut = steps[k];
          if (rows[i][[1, 2, 4][cut.axis]] <= cut.at !== cut.keepBelow) out = 1;
        }
      }
      state[i * 4 + 3] += (out - state[i * 4 + 3]) * warm;
    }
    geo.attributes.aState.needsUpdate = true;

    // ---- which red trade is under the pointer, and where its card goes
    if (s.step === 'cuts' || spread < 0.9) return;
    const cam = camera as PerspectiveCamera;
    const place = (i: number) => {
      const [bx, bz, ht] = [state[i * 4], state[i * 4 + 1], day[i * 3 + 2]];
      const a = Math.max(Math.hypot(bx, bz), 1e-4);
      const side = ((1 - Math.cos(a)) / (a * a)) * ht;
      const v = field.tip.set(x0 + day[i * 3] + bx * side, poses.floor + (Math.sin(a) / a) * ht, day[i * 3 + 1] + bz * side);
      const r = (heads[i] * focal(size.width, size.height) * size.height) / 2 / depth(i);
      v.project(cam);
      spot.x = ((v.x + 1) / 2) * size.width;
      spot.y = ((1 - v.y) / 2) * size.height;
      spot.r = r;
      return spot;
    };
    if (!s.byButton) {
      let best = -1;
      const reach = coarse?.matches ? 24 : 13;
      if (field.px >= 0) {
        let nearest = Infinity;
        for (let i = 0; i < s.flagged; i++) {
          const p = place(i);
          const d = Math.hypot(p.x - field.px, p.y - field.py);
          if (d < p.r + reach && d < nearest) (best = i), (nearest = d);
        }
      }
      if (best !== s.inspected) scanner.set({ inspected: best });
    }
    const shown = scanner.get().inspected;
    if (shown >= 0 && field.onMove) {
      const p = place(shown);
      field.onMove(p.x, p.y, p.r);
    }
  });

  return <mesh ref={mesh} geometry={geo} material={material} frustumCulled={false} />;
}
