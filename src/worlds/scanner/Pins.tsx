import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BufferAttribute, CylinderGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, type Mesh, MeshDepthMaterial,
  MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Texture, Vector2, Vector3, Vector4,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import poses from '../../gallery/poses.json';
import { get, motion, spring, step } from '../../gallery/state';
import { pulls } from './Alert';
import {
  CHAIN, DAYS, DEPTH, expiryZ, FLAGGED, GROUP, headOf, heightOf, lane, MONEYNESS, N, ORIGIN, PREMIUM, RAIL, relief, rows, strikeX, STUD, TIME, tray, VOL_OI,
} from './layout';
import { blades, bladeShow, leadOf, phases, publish, setAside, smooth, story, subject } from './story';

/** The trays sit on the tray's top face. Made once, not every frame. */
const LIFT = new Matrix4().makeTranslation(0, poses.tray[1] - 0.02, 0);
/** A whole trading day passes along the rail in this many seconds. Pointing at a trade slows it to this share. */
const [DAY, SLOW] = [70, 0.08];
/** The relief's plate is this thick; the pins stand on top of it. */
const PLATE_TOP = 0.035;
/** How many glass blades cut the field. */
const CUTS = blades.length;
/** Fingers are less exact than a mouse. */
const coarse = typeof matchMedia === 'undefined' ? null : matchMedia('(pointer: coarse)');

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

/**
 * Where every part of every pin goes. The tray, the tape and the chain are three layouts, and the pins travel between them
 * as the story moves. The same function places pins for the picture and for their shadows.
 */
const layout = /* glsl */ `
attribute float aPart, aHead;
attribute vec3 aTray, aRiver, aFeat;
attribute vec4 aChain;
attribute vec2 aInfo; // rank by how unusual, average cuts to be alone
attribute float aGroup;
uniform mat4 uTray;
uniform vec3 uOrigin;
uniform vec2 uPull[4];
uniform float uGroups, uCutsOn, uThreshold, uYours, uDim, uQuiet;
uniform vec4 uRule[${CUTS}]; // for each cut: which feature, where, whether it keeps what is below, how far its blade has come
uniform float uSpread, uClock, uChain, uSpace, uRelief, uRed, uAlone, uFocus, uHover, uTime;
varying float vHeat, vFade, vPart, vField, vLit, vGroup, vSubject;
varying vec3 vQ;
float ease(float v) { v = clamp(v, 0.0, 1.0); return v * v * (3.0 - 2.0 * v); }
void pin(out vec3 P, out vec3 Nrm) {
  float id = float(gl_InstanceID);
  float first = step(id, 0.5);
  float s = aPart > 0.5 ? 1.0 : position.y;

  // Out of the tray, in a staggered arc.
  float order = fract(id * 0.618034);
  float m = ease((uSpread - order * 0.35) / 0.65);

  // The tape: newest on the right, sliding left as the day goes on. Trades rise out of the rail as they happen.
  float age = fract(uClock - aRiver.x);
  float grow = smoothstep(0.0, 0.025, age) * (1.0 - smoothstep(0.965, 1.0, age));
  vec3 rb = uOrigin + vec3(${(RAIL.length / 2).toFixed(3)} - age * ${RAIL.length.toFixed(3)}, ${RAIL.top.toFixed(3)}, aRiver.y);
  float sway = sin(uTime * 1.1 + rb.x * 1.7 + aRiver.y * 4.0) * 0.012;

  // The chain: strike across, expiry in depth, standing on the surface. Newer trades lift off the tape first.
  float c = ease((uChain - (1.0 - age) * 0.3) / 0.7);
  float flagged = step(aInfo.x, ${FLAGGED - 0.5});
  float subject = step(aInfo.x, 0.5);
  float heat = max(flagged * ease(uRed * 1.7 - aInfo.x / ${FLAGGED}.0 * 0.7), subject * uAlone);
  // Your turn: red is whatever your threshold flags.
  heat = mix(heat, smoothstep(uThreshold + 0.06, uThreshold - 0.06, aInfo.y), uYours);
  float lift = heat * 0.5 * clamp(4.0 / aInfo.y, 0.0, 1.25);
  // In the groups chapter each k-means group drifts a little away from the others.
  vec2 pull = uPull[int(aGroup + 0.5)] * uGroups;
  vec3 cb = uOrigin + vec3(aChain.x + pull.x, (${PLATE_TOP.toFixed(3)} + aChain.z) * uRelief, aChain.y + pull.y);
  float tall = aChain.w * mix(${STUD.toFixed(2)}, 1.0, uSpace) + lift;
  // While the alert goes out the rest of the field sinks low, so the one trade that sent it stands clear.
  tall *= 1.0 - 0.72 * uDim * max(1.0 - subject, uQuiet);

  // Whatever the field's layout, the pins fly to it from the tray and back.
  vec3 arc = vec3(0.0, sin(m * 3.14159) * (0.5 + order * 0.7) + sin(c * 3.14159) * (0.25 + order * 0.5) * m, 0.0);
  vec3 base = mix((uTray * vec4(aTray.x, 0.0, aTray.y, 1.0)).xyz, mix(rb, cb, c), m) + arc;
  vec3 top = mix((uTray * vec4(aTray.x, aTray.z, aTray.y, 1.0)).xyz, mix(rb + vec3(sway, aRiver.z * grow, 0.0), cb + vec3(0.0, tall, 0.0), c), m) + arc;

  // Trades a cut sets aside go dark as its blade's edge passes them; the flagged ones stay lit.
  float out_ = 0.0;
  for (int k = 0; k < ${CUTS}; k++) {
    vec4 r = uRule[k];
    float f = aFeat[int(r.x)];
    float side = r.z > 0.5 ? step(r.y, f) : step(f, r.y);
    out_ = max(out_, side * (1.0 - smoothstep(r.w - 0.05, r.w + 0.05, aChain.y)));
  }
  out_ *= uCutsOn;
  vGroup = aGroup;
  vSubject = subject;
  vFade = out_ * (1.0 - heat);
  vHeat = mix(first, heat, m);
  vPart = aPart;
  vField = m;
  float hover = step(abs(id - uHover), 0.5);
  vLit = hover;

  float show = mix(1.0, mix(grow, 1.0, c), m);
  vec3 dir = top - base;
  float len = length(dir);
  dir = len > 1e-5 ? dir / len : vec3(0.0, 1.0, 0.0);
  vec3 side = normalize(cross(dir, vec3(0.03, 0.02, 1.0)));
  vec3 back = cross(side, dir);
  if (aPart > 0.5) {
    float field = mix(0.012 + aHead * 0.18, 0.016 + aHead * 0.42, heat) * (1.0 - 0.35 * vFade) + subject * uFocus * 0.03 + hover * 0.012;
    float r = mix(first * 0.05, field, m) * show;
    P = top + position * r;
    Nrm = normal;
  } else {
    float trayR = mix(0.0065, 0.011, first) * (1.0 - 0.72 * s * (1.0 - first));
    float fieldR = mix(0.0062, 0.0095, heat) * (1.0 - 0.45 * s * (1.0 - heat));
    float r = mix(trayR, fieldR, m) * show;
    P = base + dir * len * s + (side * position.x + back * position.z) * r;
    Nrm = side * normal.x + back * normal.z;
  }
  vQ = P - uOrigin;
}
`;

export function Pins({ trayRef, env }: { trayRef: React.RefObject<Object3D | null>; env: Texture }) {
  const { size, camera } = useThree();
  const mesh = useRef<Mesh>(null);

  const { geo, river, chain } = useMemo(() => {
    const geo = geometry(matchMedia('(max-width: 900px)').matches ? 1 : 2);
    const [trayA, river, feat, heads] = [new Float32Array(N * 3), new Float32Array(N * 3), new Float32Array(N * 3), new Float32Array(N)];
    const [chain, info, group] = [new Float32Array(N * 4), new Float32Array(N * 2), new Float32Array(N)];
    for (let i = 0; i < N; i++) {
      const r = rows[i];
      const p = tray(i);
      trayA.set([p.x, p.z, p.h], i * 3);
      river.set([r[TIME], lane(i), heightOf(r[PREMIUM]) * RAIL.scale], i * 3);
      // Trades at the same strike and expiry would stand inside each other, so each is nudged a little, the same way every time.
      const x = strikeX(r[MONEYNESS]) + (((i * 0.7548777 + 0.2) % 1) - 0.5) * 0.05;
      const z = Math.min(CHAIN.z[1], Math.max(CHAIN.z[0], expiryZ(r[DAYS]) + (((i * 0.5698403 + 0.6) % 1) - 0.5) * 0.07));
      chain.set([x, z, relief.height(x, z), heightOf(r[PREMIUM])], i * 4);
      feat.set([r[PREMIUM], r[VOL_OI], r[MONEYNESS]], i * 3);
      info.set([i, r[DEPTH]], i * 2);
      group[i] = r[GROUP];
      heads[i] = headOf(r[PREMIUM]);
    }
    geo.setAttribute('aTray', new InstancedBufferAttribute(trayA, 3));
    geo.setAttribute('aRiver', new InstancedBufferAttribute(river, 3));
    geo.setAttribute('aChain', new InstancedBufferAttribute(chain, 4));
    geo.setAttribute('aFeat', new InstancedBufferAttribute(feat, 3));
    geo.setAttribute('aInfo', new InstancedBufferAttribute(info, 2));
    geo.setAttribute('aHead', new InstancedBufferAttribute(heads, 1));
    geo.setAttribute('aGroup', new InstancedBufferAttribute(group, 1));
    return { geo, river, chain };
  }, []);

  const uniforms = useMemo(
    () => ({
      uTray: { value: new Matrix4() },
      uOrigin: { value: new Vector3(...ORIGIN) },
      uRule: { value: blades.map(() => new Vector4(0, 0, 0, -99)) },
      uPull: { value: pulls.map(([x, z]) => new Vector2(x, z)) },
      uGroups: { value: 0 },
      uCutsOn: { value: 1 },
      uThreshold: { value: story.threshold.cut },
      uYours: { value: 0 },
      uLook: { value: 0 },
      uDim: { value: 0 },
      uQuiet: { value: 0 },
      // Each group's metal, in linear colour, and its roughness: steel, gunmetal, brass, chrome.
      uFinish: { value: [new Vector4(0.45, 0.47, 0.5, 0.2), new Vector4(0.07, 0.075, 0.085, 0.34), new Vector4(0.62, 0.42, 0.17, 0.24), new Vector4(0.8, 0.81, 0.83, 0.08)] },
      uBlade: { value: blades.map(() => new Vector4()) },
      uSpan: { value: blades.map(() => new Vector4()) },
      uSpread: { value: 0 },
      uClock: { value: story.clock },
      uChain: { value: 0 },
      uSpace: { value: 0 },
      uRelief: { value: 1 },
      uRed: { value: 0 },
      uAlone: { value: 0 },
      uFocus: { value: 0 },
      uHover: { value: -1 },
      uTime: { value: 0 },
      uLight: { value: 1 },
    }),
    [],
  );

  const [material, depth] = useMemo(() => {
    const m = new MeshStandardMaterial({ color: '#a9abb0', metalness: 1, roughness: 0.32, envMap: env });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${layout}`)
        .replace('#include <beginnormal_vertex>', 'vec3 pinP, pinN;\npin(pinP, pinN);\nvec3 objectNormal = pinN;')
        .replace('#include <begin_vertex>', 'vec3 transformed = pinP;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uLight, uLook, uDim, uQuiet;\nuniform vec4 uBlade[${CUTS}], uSpan[${CUTS}], uFinish[4];\nvarying float vHeat, vFade, vPart, vField, vLit, vGroup, vSubject;\nvarying vec3 vQ;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
// In the alcove the pins keep their old finish; out in the world they are a little brighter steel.
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.06, 1.075, 1.08), vField);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.8, 0.028, 0.01), vec3(0.3, 0.014, 0.008), vField * (1.0 - vPart)), vHeat);
// In the groups chapter, each group in its own metal.
vec4 finish = uFinish[int(vGroup + 0.5)];
diffuseColor.rgb = mix(diffuseColor.rgb, finish.rgb, uLook * (1.0 - vHeat));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.92, 0.84), vLit * (1.0 - vHeat));`,
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1.0 - vHeat);')
        // Polished heads on brushed shafts.
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = mix(roughness, mix(0.29, 0.13, vPart) + vHeat * 0.12, vField);\nroughnessFactor = mix(roughnessFactor, uFinish[int(vGroup + 0.5)].a, uLook * (1.0 - vHeat));',
        )
        .replace(
          '#include <opaque_fragment>',
          `// Red heads glow hot enough to bloom; red shafts and the tray's one red pin only warm a little.
// A red head glows deep red, with a small core hot enough to bloom.
float core = pow(clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 28.0);
vec3 glow = vec3(1.0, 0.03, 0.008) * mix(0.12, 1.6 + 22.0 * core, vPart);
outgoingLight += mix(diffuseColor.rgb * 0.22, glow, vField) * vHeat;
outgoingLight *= uLight * (1.0 - 0.9 * vFade) * mix(1.12, 1.0, vField);
// While the alert goes out, the field goes quiet behind the one trade that sent it.
outgoingLight *= 1.0 - uDim * 0.85 * (1.0 - vSubject);
// Once the results rise, the whole field steps back into the dark, the trade that sent the alert too.
outgoingLight *= 1.0 - 0.97 * uQuiet;
// Where a blade of glass passes through a pin, light caught in the glass rings the steel.
float glint = 0.0;
for (int k = 0; k < ${CUTS}; k++) {
  vec4 b = uBlade[k];
  vec4 s = uSpan[k];
  float d = b.x > 0.5 ? vQ.x - b.y : vQ.y - b.y;
  float o = b.x > 0.5 ? vQ.y : vQ.x;
  float inside = step(s.x, o) * step(o, s.y) * step(s.z, vQ.z) * step(vQ.z, s.w);
  glint += (1.0 - smoothstep(0.016, 0.045, abs(d))) * inside * b.z;
}
outgoingLight += vec3(0.78, 0.97, 0.92) * min(glint, 1.0) * 0.85 * (1.0 - 0.75 * vFade);
#include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'scanner-pins';
    const d = new MeshDepthMaterial();
    d.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${layout}`)
        .replace('#include <begin_vertex>', 'vec3 pinP, pinN;\npin(pinP, pinN);\nvec3 transformed = pinP;');
    };
    d.customProgramCacheKey = () => 'scanner-pins-depth';
    return [m, d];
  }, [env, uniforms]);

  const work = useMemo(() => ({ at: new Vector3(), slow: 0, feat: [0, 0, 0], threshold: { x: story.threshold.cut, v: 0 } }), []);

  useFrame((_, delta) => {
    const dt = step(delta);
    const near = motion.subject === 0;
    const open = get().open === 'scanner';
    const spread = near ? smooth(0.12, 1, motion.t) : 0;
    const ph = phases(story.shown);

    // The pins stay in the dark with the rest of the wall while another exhibit is open.
    uniforms.uLight.value = near ? 1 : Math.pow(1 - Math.min(1, motion.t), 1.6);
    if (mesh.current) {
      mesh.current.visible = near || motion.t < 0.97;
      // Shadows only in the scanner's own world: in the alcove they are baked.
      mesh.current.castShadow = near && motion.t > 0.5;
    }

    trayRef.current?.updateWorldMatrix(true, false);
    if (trayRef.current) uniforms.uTray.value.copy(trayRef.current.matrixWorld);
    uniforms.uTray.value.multiply(LIFT);
    uniforms.uSpread.value = spread;
    uniforms.uChain.value = ph.chain;
    uniforms.uSpace.value = ph.space;
    uniforms.uRelief.value = Math.max(0.02, smooth(0.15, 1, ph.chain)) * (1 - 0.85 * ph.space);
    uniforms.uRed.value = ph.red;
    uniforms.uAlone.value = ph.cut.at(-1) ?? 0;
    uniforms.uGroups.value = ph.groups * (1 - ph.yours);
    uniforms.uCutsOn.value = 1 - ph.groups;
    uniforms.uLook.value = ph.groups * (1 - ph.yours);
    uniforms.uDim.value = ph.alert * (1 - ph.yours);
    uniforms.uQuiet.value = ph.matrix * (1 - ph.yours);
    uniforms.uYours.value = ph.yours;
    // Your threshold eases to where you set it, so the field re-cuts in order of how odd each trade is.
    if (motion.still) work.threshold.x = story.threshold.goal;
    else spring(work.threshold, story.threshold.goal, 7, dt);
    story.threshold.cut = uniforms.uThreshold.value = work.threshold.x;
    uniforms.uFocus.value = ph.space * (1 - ph.red);
    // Each blade: the rule it cuts by, where its edge has reached, and where it stands, for the glint.
    blades.forEach((b, k) => {
      const s = subject.steps[k];
      const lead = leadOf(ph.cut[k]);
      uniforms.uRule.value[k].set(s.axis, s.at, s.keepBelow ? 1 : 0, ph.cut[k] > 0 ? lead : -99);
      uniforms.uBlade.value[k].set(b.upright ? 1 : 0, b.at, bladeShow(ph, k), 0);
      uniforms.uSpan.value[k].set(b.span[0], b.span[1], lead - b.depth, lead);
    });
    if (!motion.still) uniforms.uTime.value += dt;
    material.envMapIntensity = 0.25 + motion.weight[0] * 1.7 * (1 - spread) + spread * 2.2;

    // The tape runs while it is on screen, slower while a trade is being read.
    const reading = story.pointer.inside && ph.chain < 0.5 && uniforms.uHover.value >= 0;
    work.slow += ((reading ? 1 : 0) - work.slow) * (1 - Math.exp(-dt * 6));
    if (!motion.still && open && ph.chain < 1) story.clock = (story.clock + (dt / DAY) * (1 - work.slow * (1 - SLOW))) % 1;
    uniforms.uClock.value = story.clock;

    // ---- which trade is under the pointer, and where its card goes
    const settledTape = spread > 0.97 && ph.chain < 0.04;
    // The field can be read when a chapter that shows it has settled: the cuts, the groups, or your turn.
    const settledCuts = ph.space > 0.97 && ph.groups < 0.03;
    const settledGroups = ph.groups > 0.97 && ph.alert < 0.03;
    const settledYours = ph.yours > 0.97;
    const settledField = settledCuts || settledGroups || settledYours;
    let best = -1;
    const cam = camera as PerspectiveCamera;
    const place = (i: number) => {
      const v = work.at;
      if (settledTape) {
        const age = (((story.clock - river[i * 3]) % 1) + 1) % 1;
        if (age < 0.025 || age > 0.965) return null;
        v.set(ORIGIN[0] + RAIL.length / 2 - age * RAIL.length, ORIGIN[1] + RAIL.top + river[i * 3 + 2], ORIGIN[2] + river[i * 3 + 1]);
      } else {
        const red = i < FLAGGED ? Math.min(1, Math.max(0, ph.red * 1.7 - (i / FLAGGED) * 0.7)) : 0;
        const mine = smooth(work.threshold.x + 0.06, work.threshold.x - 0.06, rows[i][DEPTH]);
        const heat = red + (mine - red) * ph.yours;
        const lift = heat * 0.5 * Math.min(1.25, 4 / rows[i][DEPTH]);
        const pull = pulls[rows[i][GROUP]];
        const g = uniforms.uGroups.value;
        v.set(ORIGIN[0] + chain[i * 4] + pull[0] * g, ORIGIN[1] + (PLATE_TOP + chain[i * 4 + 2]) * uniforms.uRelief.value + chain[i * 4 + 3] + lift, ORIGIN[2] + chain[i * 4 + 1] + pull[1] * g);
      }
      const d = v.distanceTo(cam.position);
      v.project(cam);
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, r: (0.03 / d) * (size.height / 2) / Math.tan((cam.fov * Math.PI) / 360) * cam.zoom };
    };
    if (open && story.pointer.inside && (settledTape || settledField)) {
      let nearest = Infinity;
      const reach = coarse?.matches ? 22 : 12;
      for (let i = 0; i < N; i++) {
        // In the cuts, only trades still in play, or flagged, can be picked.
        if (settledCuts && i >= FLAGGED && i !== subject.row) {
          [work.feat[0], work.feat[1], work.feat[2]] = [rows[i][PREMIUM], rows[i][VOL_OI], rows[i][MONEYNESS]];
          if (ph.cut.some((amount, k) => setAside(k, amount, work.feat, chain[i * 4 + 1]))) continue;
        }
        const p = place(i);
        if (!p) continue;
        const d = Math.hypot(p.x - story.pointer.x, p.y - story.pointer.y);
        if (d < p.r + reach && d < nearest) [best, nearest] = [i, d];
      }
    }
    uniforms.uHover.value = best;
    publish({ hover: best, chapter: settledTape ? 0 : settledGroups ? 3 : settledYours ? 5 : 2 });
    if (best >= 0 && story.onMove) {
      const p = place(best)!;
      story.onMove(p.x, p.y, p.r);
    }
  });

  return <mesh ref={mesh} geometry={geo} material={material} customDepthMaterial={depth} frustumCulled={false} />;
}
