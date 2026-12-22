import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, type DirectionalLight, DoubleSide, type Group, InstancedMesh, MathUtils, Matrix4, type Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Object3D, type Texture, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { get, motion, spring, step } from '../../gallery/state';
import { noise } from '../../gallery/stone';
import { CHAIN, heightOf, ORIGIN, RAIL, relief, RELIEF, strikeX } from './layout';
import { kept, phases, publish, settled, smooth, story, subject, VIEWS } from './story';

const { lerp } = MathUtils;
/** How quickly the scene catches up with the page, and how quickly a drag turns the surface. */
const [FOLLOW, TURN] = [4.2, 9];
/** The relief stands on a thin plate. */
const PLATE = 0.035;
const up = new Vector3(0, 1, 0);
const look = new Matrix4();
const [eye, aim] = [new Vector3(), new Vector3()];

/** Fine tool marks: roughness that varies along the cut, fading out where they would shimmer. */
const milled = (axis: string, scale: number) => /* glsl */ `
float along = vMill.${axis} * ${scale.toFixed(1)};
float fine = clamp(1.0 - fwidth(along) * 1.5, 0.0, 1.0);
roughnessFactor *= 0.86 + 0.22 * noise(vMill.xz * vec2(1.3, 9.0)) + 0.12 * fine * sin(along);`;

/** A metal that knows where it is in the world, for tool marks and for dimming what the cuts set aside. */
function machined(color: string, roughness: number, env: Texture, marks: string, lines = 0) {
  const m = new MeshStandardMaterial({ color, metalness: 1, roughness, envMap: env });
  const uniforms = { uX: { value: new Vector3(-99, 99, 0) }, uFade: { value: 1 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMill;\nvarying float vLevel;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMill = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLevel = transformed.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMill;\nvarying float vLevel;\nuniform vec3 uX;\nuniform float uFade;\n${noise}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${marks}`)
      .replace(
        '#include <opaque_fragment>',
        `// Ground outside the cuts' box, across strike, falls into shade.
float outside = 1.0 - smoothstep(-0.02, 0.02, vMill.x - uX.x) * smoothstep(-0.02, 0.02, uX.y - vMill.x);
outgoingLight *= mix(1.0, 0.22, outside * uX.z) * uFade;
${lines > 0 ? `// A fine engraved line at the foot of each terrace, the mark a milling pass leaves.
float level = (vLevel - ${PLATE.toFixed(3)}) / ${lines.toFixed(3)};
float groove = 1.0 - smoothstep(0.02, 0.02 + fwidth(level) * 1.5, abs(fract(level) - 0.08));
outgoingLight *= 1.0 - 0.6 * groove * step(0.5, level);` : ''}
#include <opaque_fragment>`,
      );
  };
  return { material: m, uniforms };
}

/** The relief as one closed solid: the milled top, then sides down to the floor so it reads as a block of metal. */
function reliefGeometry() {
  const { nx, nz } = RELIEF;
  const [x0, x1] = relief.x;
  const [z0, z1] = relief.z;
  const top = (nx + 1) * (nz + 1);
  const ring = 2 * (nx + nz);
  const pos = new Float32Array((top + ring * 2) * 3);
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i;
      pos.set([x0 + ((x1 - x0) * i) / nx, PLATE + relief.grid[k], z0 + ((z1 - z0) * j) / nz], k * 3);
    }
  const index: number[] = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  // The sides use their own copies of the edge's points, so the edge stays sharp.
  const edge: number[] = [];
  for (let i = 0; i < nx; i++) edge.push(nz * (nx + 1) + i);
  for (let j = nz; j > 0; j--) edge.push(j * (nx + 1) + nx);
  for (let i = nx; i > 0; i--) edge.push(i);
  for (let j = 0; j < nz; j++) edge.push(j * (nx + 1));
  edge.forEach((k, n) => {
    const [x, y, z] = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    pos.set([x, y, z], (top + n * 2) * 3);
    pos.set([x, 0, z], (top + n * 2 + 1) * 3);
  });
  for (let n = 0; n < ring; n++) {
    const [a, b] = [top + n * 2, top + ((n + 1) % ring) * 2];
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Glass for the cuts: clear in the middle, brighter toward its edges and at a glancing angle. */
function glass(env: Texture) {
  const m = new MeshPhysicalMaterial({ color: '#e4eef0', roughness: 0.04, metalness: 0, envMap: env, envMapIntensity: 0.6, transparent: true, side: DoubleSide, depthWrite: false });
  const uniforms = { uSize: { value: [1, 1] }, uShow: { value: 0 }, uFoot: { value: 0 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPane;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPane = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPane;\nuniform vec2 uSize;\nuniform float uShow, uFoot;')
      .replace(
        '#include <opaque_fragment>',
        `{
  vec2 m = min(vPane, 1.0 - vPane) * uSize;
  float rim = 1.0 - smoothstep(0.004, 0.011, min(m.x, m.y));
  float bevel = 1.0 - smoothstep(0.011, 0.05, min(m.x, m.y));
  float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
  float fresnel = pow(1.0 - facing, 5.0);
  // Where an upright pane stands on the surface, light gathers in a thin bright line.
  float foot = (1.0 - smoothstep(0.0, 0.035, vPane.y * uSize.y)) * uFoot;
  outgoingLight += vec3(0.86, 0.95, 1.0) * (rim * 1.4 + bevel * 0.12 + foot * 1.8);
  diffuseColor.a = uShow * clamp(0.035 + fresnel * 0.22 + rim * 0.85 + bevel * 0.08 + foot * 0.8, 0.0, 1.0);
}
#include <opaque_fragment>`,
      );
  };
  return { material: m, uniforms };
}

export function Story({ env }: { env: Texture }) {
  const root = useRef<Group>(null);
  const light = useRef<DirectionalLight>(null);
  const rail = useRef<Group>(null);
  const land = useRef<Mesh>(null);
  const panes = useRef<(Mesh | null)[]>([]);

  const parts = useMemo(() => {
    const rail = machined('#24272c', 0.36, env, milled('x', 900));
    const guide = new MeshStandardMaterial({ color: '#d6d9de', metalness: 1, roughness: 0.16, envMap: env });
    const land = machined('#aeb3ba', 0.26, env, milled('z', 620), RELIEF.terrace);
    land.material.envMapIntensity = 0.55;
    const panes = subject.steps.map(() => glass(env));
    // Hour marks along the rail's front edge. They slide with the trades.
    const ticks = new InstancedMesh(new BoxGeometry(0.012, 0.004, 0.07), new MeshStandardMaterial({ color: '#e9e2d4', roughness: 0.5, metalness: 0 }), 8);
    return { rail, guide, land, panes, ticks, relief: reliefGeometry() };
  }, [env]);
  useEffect(() => () => parts.relief.dispose(), [parts]);

  const work = useMemo(() => ({ lo: [0, 0, 0], hi: [0, 0, 0], before: { lo: [0, 0, 0], hi: [0, 0, 0] }, tick: new Object3D(), cuts: -1 }), []);

  // Before the rig, so the camera it reads is this frame's.
  useFrame((_, delta) => {
    const dt = step(delta);
    const open = get().open === 'scanner';
    const near = motion.subject === 0;
    // Leaving the world starts the story again next time.
    if (!open && motion.t === 0) [story.p, story.shown, story.v, story.orbit.goal, story.orbit.x, story.orbit.v] = [0, 0, 0, 0, 0, 0];
    if (motion.still) [story.shown, story.v] = [settled(story.p), 0];
    else {
      const s = { x: story.shown, v: story.v };
      spring(s, story.p, FOLLOW, dt);
      [story.shown, story.v] = [s.x, s.v];
      if (Math.abs(story.shown - story.p) < 1e-4 && Math.abs(story.v) < 1e-4) [story.shown, story.v] = [story.p, 0];
    }
    if (motion.still) story.orbit.x = story.orbit.goal;
    else spring(story.orbit, story.orbit.goal, TURN, dt);
    const ph = phases(story.shown);

    // ---- the camera for this moment of the story
    const [a, b, c] = VIEWS;
    const mix = (k: 'turn' | 'rise' | 'far' | 'fov') => lerp(lerp(a[k], b[k], ph.chain), c[k], ph.space);
    const tall = innerWidth / innerHeight < 1.15;
    const turn = mix('turn') + story.orbit.x * ph.chain;
    const rise = mix('rise');
    const far = mix('far') * (tall ? 1.18 : 1);
    for (let k = 0; k < 3; k++) aim.setComponent(k, ORIGIN[k] + lerp(lerp(a.at[k], b.at[k], ph.chain), c.at[k], ph.space));
    eye.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)).multiplyScalar(far).add(aim);
    story.view.pos.copy(eye);
    story.view.quat.setFromRotationMatrix(look.lookAt(eye, aim, up));
    story.view.fov = mix('fov');

    if (!root.current) return;
    const here = near ? smooth(0.55, 1, motion.t) : 0;
    root.current.visible = here > 0.001;
    if (light.current) {
      light.current.intensity = here * lerp(2.6, 1.7, ph.chain);
      light.current.shadow.autoUpdate = here > 0.001;
    }
    if (!root.current.visible) return;

    // ---- the tape's rail sinks away as the surface rises
    if (rail.current) {
      rail.current.position.y = -ph.chain * 0.4;
      rail.current.visible = ph.chain < 0.999;
      const t = parts.ticks;
      for (let h = 0; h < 8; h++) {
        // The day runs 6.5 hours; a mark on each hour from 10:00, measured back from now.
        const age = (((story.clock - (0.5 + h) / 6.5) % 1) + 1) % 1;
        const show = smooth(0, 0.02, age) * (1 - smooth(0.97, 1, age)) * (h < 7 ? 1 : 0);
        work.tick.position.set(RAIL.length / 2 - age * RAIL.length, RAIL.top + 0.001, RAIL.width / 2 + 0.005);
        work.tick.scale.setScalar(Math.max(show, 1e-4));
        work.tick.updateMatrix();
        t.setMatrixAt(h, work.tick.matrix);
      }
      t.instanceMatrix.needsUpdate = true;
    }
    parts.rail.uniforms.uFade.value = 1 - ph.chain;

    // ---- the relief rises, then lowers under the cuts
    if (land.current) {
      land.current.visible = ph.chain > 0.001;
      // The plate slides up out of the floor, then the hill is milled up out of the plate.
      land.current.position.y = (smooth(0, 0.35, ph.chain) - 1) * 0.06;
      land.current.scale.y = Math.max(0.02, smooth(0.15, 1, ph.chain)) * (1 - 0.85 * ph.space);
    }

    // ---- the cuts, each a pane of glass sweeping in from the side it throws away
    const before = work.before;
    ph.cut.forEach((amount, k) => {
      const pane = panes.current[k];
      if (!pane) return;
      const step = subject.steps[k];
      const was = ph.cut.map((v, n) => (n < k ? v : 0));
      kept(was, before.lo, before.hi);
      const now = ph.cut.map((v, n) => (n <= k ? v : 0));
      const { lo, hi } = kept(now, work.lo, work.hi);
      const at = step.keepBelow ? hi[step.axis] : lo[step.axis];
      const glassy = parts.panes[k].uniforms;
      // The newest pane is the clearest; the earlier ones step back.
      const later = ph.cut.slice(k + 1).reduce((s, v) => Math.max(s, v), 0);
      glassy.uShow.value = smooth(0, 0.25, amount) * (1 - 0.55 * later) * (1 - 0.5 * ph.red) * ph.space;
      pane.visible = glassy.uShow.value > 0.002;
      if (!pane.visible) return;
      const [zLo, zHi] = [CHAIN.z[0] - 0.2, CHAIN.z[1] + 0.2];
      const floor = 0.02;
      if (step.axis === 2) {
        // Across strike: an upright pane.
        const [yLo, yHi] = [floor, heightOf(Math.min(before.hi[0], 6.2)) + 0.25];
        pane.position.set(strikeX(at), (yLo + yHi) / 2, (zLo + zHi) / 2);
        pane.rotation.set(0, Math.PI / 2, 0);
        pane.scale.set(zHi - zLo, yHi - yLo, 1);
        glassy.uSize.value = [zHi - zLo, yHi - yLo];
        glassy.uFoot.value = 1;
      } else {
        // By size: a level pane at that height.
        const [xLo, xHi] = [strikeX(Math.max(before.lo[2], -0.2)) - 0.08, strikeX(Math.min(before.hi[2], 0.36)) + 0.08];
        pane.position.set((xLo + xHi) / 2, floor + heightOf(at), (zLo + zHi) / 2);
        pane.rotation.set(-Math.PI / 2, 0, 0);
        pane.scale.set(xHi - xLo, zHi - zLo, 1);
        glassy.uSize.value = [xHi - xLo, zHi - zLo];
        glassy.uFoot.value = 0;
      }
    });
    // The ground outside the box falls into shade, across strike.
    const { lo, hi } = kept(ph.cut, work.lo, work.hi);
    parts.land.uniforms.uX.value.set(ORIGIN[0] + strikeX(lo[2]), ORIGIN[0] + strikeX(hi[2]), ph.space * (1 - ph.red * 0.6));
    const made = ph.cut.filter((v) => v > 0.5).length;
    if (made !== work.cuts) publish({ cuts: (work.cuts = made) });
  }, -3);

  const lamp = useMemo(() => new Vector3(ORIGIN[0] - 4.6, ORIGIN[1] + 2.3, ORIGIN[2] - 3.4), []);
  return (
    <>
      <directionalLight
        ref={light}
        position={lamp}
        intensity={0}
        color="#fff1e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.015}
        shadow-radius={4}
        shadow-camera-left={-4.4}
        shadow-camera-right={4.4}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
        shadow-camera-near={1}
        shadow-camera-far={14}
        onUpdate={(l) => {
          l.target.position.set(ORIGIN[0], ORIGIN[1], ORIGIN[2]);
          l.target.updateMatrixWorld();
        }}
      />
      <group ref={root} position={ORIGIN as unknown as [number, number, number]} visible={false}>
        <group ref={rail}>
          <mesh geometry={useMemo(() => new RoundedBoxGeometry(RAIL.length + 0.35, RAIL.top, RAIL.width + 0.12, 3, 0.018), [])} position-y={RAIL.top / 2} material={parts.rail.material} receiveShadow castShadow />
          {[-1, 1].map((side) => (
            <mesh key={side} position={[0, RAIL.top + 0.006, side * (RAIL.width / 2 + 0.035)]} rotation-z={Math.PI / 2} material={parts.guide} castShadow>
              <cylinderGeometry args={[0.007, 0.007, RAIL.length + 0.3, 10]} />
            </mesh>
          ))}
          {/* Now: where each trade comes in. */}
          <mesh position={[RAIL.length / 2 + 0.03, RAIL.top + 0.002, 0]}>
            <boxGeometry args={[0.012, 0.004, RAIL.width + 0.1]} />
            <meshStandardMaterial color="#e9e2d4" roughness={0.5} />
          </mesh>
          <primitive object={parts.ticks} />
        </group>
        <mesh ref={land} geometry={parts.relief} material={parts.land.material} receiveShadow castShadow visible={false} />
        {parts.panes.map((p, k) => (
          <mesh key={k} ref={(m) => void (panes.current[k] = m)} material={p.material} visible={false} renderOrder={2}>
            <planeGeometry args={[1, 1]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

