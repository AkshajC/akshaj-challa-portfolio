import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, type DirectionalLight, type Group, InstancedMesh, MathUtils, Matrix4, type Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Object3D, type Texture, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { get, motion, pace, spring, step } from '../../gallery/state';
import { noise } from '../../gallery/stone';
import { ORIGIN, RAIL, relief, RELIEF, strikeX } from './layout';
import { Alert } from './Alert';
import { BLADE, blades, bladeShow, leadOf, phases, publish, settled, smooth, story, subject, travel, type View, VIEWS } from './story';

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
  const uniforms = { uX: { value: new Vector3(-99, 99, 0) }, uFade: { value: 1 }, uLead: { value: -99 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMill;\nvarying float vLevel;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMill = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLevel = transformed.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMill;\nvarying float vLevel;\nuniform vec3 uX;\nuniform float uFade, uLead;\n${noise}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${marks}`)
      .replace(
        '#include <opaque_fragment>',
        `// Ground outside the cuts' box, across strike, falls into shade once the blade's edge has passed it.
float outside = 1.0 - smoothstep(-0.02, 0.02, vMill.x - uX.x) * smoothstep(-0.02, 0.02, uX.y - vMill.x);
outside *= 1.0 - smoothstep(uLead - 0.06, uLead + 0.06, vMill.z);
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

/** Where the light comes from, and the direction toward it. */
const LAMP = [-4.6, 2.3, -3.4];
const toLamp = new Vector3(...LAMP).normalize();

/**
 * A blade of real glass for one cut: a thick slab that bends and tints what is behind it, with edges that catch the light
 * and, where an upright blade stands on the surface, a bright line at its foot.
 */
function glass(env: Texture, b: (typeof blades)[number]) {
  const m = new MeshPhysicalMaterial({
    color: '#f4fbf9', roughness: 0.035, metalness: 0, envMap: env, envMapIntensity: 1.5, specularIntensity: 1,
    transmission: 1, thickness: 0.12, ior: 1.5, attenuationColor: new Color('#cdeee5'), attenuationDistance: 1.4,
    transparent: true, depthWrite: false,
  });
  const [long, thick] = [b.span[1] - b.span[0], BLADE.thick];
  const size = b.upright ? [thick, long, b.depth] : [long, thick, b.depth];
  const uniforms = {
    uShow: { value: 0 },
    uHalf: { value: new Vector3(size[0] / 2, size[1] / 2, size[2] / 2) },
    uThin: { value: b.upright ? 0 : 1 },
    uFoot: { value: b.upright ? 1 : 0 },
    uSolid: { value: 1 },
    uLamp: { value: toLamp },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal, vWN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal, vWN;\nuniform vec3 uHalf, uLamp;\nuniform float uShow, uThin, uFoot, uSolid;')
      .replace(
        '#include <opaque_fragment>',
        `{
  // How far in from the blade's outer edge, across its two long sides.
  vec3 q = abs(vLocal);
  vec2 in2 = uThin < 0.5 ? uHalf.yz - q.yz : uHalf.xz - q.xz;
  float inward = min(in2.x, in2.y);
  float rim = 1.0 - smoothstep(0.0, 0.009, inward);
  float bevel = 1.0 - smoothstep(0.014, 0.07, inward);
  float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
  float fresnel = pow(1.0 - facing, 5.0);
  // Edges turned toward the lamp catch it.
  float lit = pow(max(dot(normalize(vWN), uLamp), 0.0), 2.0);
  float foot = uFoot * (1.0 - smoothstep(0.0, 0.03, vLocal.y + uHalf.y));
  outgoingLight += vec3(0.8, 0.97, 0.93) * (rim * (0.4 + 2.2 * lit) + bevel * 0.06 + fresnel * 0.08 + foot * 1.6);
  diffuseColor.a = uShow * clamp(mix(0.07, 0.6, uSolid) + fresnel * 0.35 + rim + bevel * 0.15 + foot, 0.0, 1.0);
}
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `scanner-blade-${b.upright ? 'up' : 'flat'}`;
  return { material: m, uniforms, geometry: new RoundedBoxGeometry(size[0], size[1], size[2], 2, thick * 0.45) };
}

export function Story({ env }: { env: Texture }) {
  const root = useRef<Group>(null);
  const light = useRef<DirectionalLight>(null);
  const rail = useRef<Group>(null);
  const land = useRef<Mesh>(null);
  const panes = useRef<(Mesh | null)[]>([]);
  const gl = useThree((t) => t.gl);

  const parts = useMemo(() => {
    const rail = machined('#24272c', 0.36, env, milled('x', 900));
    const guide = new MeshStandardMaterial({ color: '#d6d9de', metalness: 1, roughness: 0.16, envMap: env });
    const land = machined('#aeb3ba', 0.26, env, milled('z', 620), RELIEF.terrace);
    land.material.envMapIntensity = 0.55;
    const panes = blades.map((b) => glass(env, b));
    // Hour marks along the rail's front edge. They slide with the trades.
    const ticks = new InstancedMesh(new BoxGeometry(0.012, 0.004, 0.07), new MeshStandardMaterial({ color: '#e9e2d4', roughness: 0.5, metalness: 0 }), 8);
    return { rail, guide, land, panes, ticks, relief: reliefGeometry() };
  }, [env]);
  useEffect(() => () => (parts.relief.dispose(), parts.panes.forEach((p) => p.geometry.dispose())), [parts]);
  // The glass bends a copy of the scene behind it. Half size is plenty for something seen through glass.
  useEffect(() => {
    const was = gl.transmissionResolutionScale;
    gl.transmissionResolutionScale = 0.5;
    return () => void (gl.transmissionResolutionScale = was);
  }, [gl]);

  const work = useMemo(() => ({ tick: new Object3D(), cuts: -1, solid: true }), []);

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
    // Each beat's camera hands on to the next, in order, as far as that beat has gone.
    const went = travel(ph);
    const mix = (pick: (v: View) => number) => went.reduce((m, t, k) => lerp(m, pick(VIEWS[k + 1]), t), pick(VIEWS[0]));
    const tall = innerWidth / innerHeight < 1.15;
    // Dragging turns the field, but not while the alert and its results hold still for reading.
    const turn = mix((v) => v.turn) + story.orbit.x * ph.chain * (1 - ph.alert * (1 - ph.yours));
    const rise = mix((v) => v.rise);
    const far = mix((v) => v.far) * (tall ? 1.18 : 1);
    for (let k = 0; k < 3; k++) aim.setComponent(k, ORIGIN[k] + mix((v) => v.at[k]));
    eye.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)).multiplyScalar(far).add(aim);
    story.view.pos.copy(eye);
    story.view.quat.setFromRotationMatrix(look.lookAt(eye, aim, up));
    story.view.fov = mix((v) => v.fov);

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

    // ---- the cuts: each a blade of glass sliding in edge first, from behind the field toward the viewer
    // At the lighter paces the glass stops bending the scene behind it and is drawn as clear, edged glass.
    const solid = pace.level === 0;
    ph.cut.forEach((amount, k) => {
      const pane = panes.current[k];
      if (!pane) return;
      const glassy = parts.panes[k];
      if (solid !== work.solid) glassy.material.transmission = solid ? 1 : 0;
      glassy.uniforms.uSolid.value = solid ? 1 : 0;
      glassy.uniforms.uShow.value = bladeShow(ph, k);
      pane.visible = glassy.uniforms.uShow.value > 0.002;
      if (!pane.visible) return;
      const b = blades[k];
      const middle = (b.span[0] + b.span[1]) / 2;
      const z = leadOf(amount) - b.depth / 2;
      if (b.upright) pane.position.set(b.at, middle, z);
      else pane.position.set(middle, b.at, z);
    });
    work.solid = solid;
    // Across strike, the ground the blade throws away falls into shade as its edge passes.
    const strike = subject.steps.findIndex((s) => s.axis === 2);
    const cutX = strike >= 0 && ph.cut[strike] > 0;
    parts.land.uniforms.uX.value.set(cutX ? ORIGIN[0] + strikeX(subject.steps[strike].at) : -99, 99, ph.space * (1 - ph.red * 0.6));
    parts.land.uniforms.uLead.value = ORIGIN[2] + (cutX ? leadOf(ph.cut[strike]) : -99);
    const made = ph.cut.filter((v) => v > 0.5).length;
    if (made !== work.cuts) publish({ cuts: (work.cuts = made) });
  }, -3);

  const lamp = useMemo(() => new Vector3(ORIGIN[0] + LAMP[0], ORIGIN[1] + LAMP[1], ORIGIN[2] + LAMP[2]), []);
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
        shadow-camera-left={-5.6}
        shadow-camera-right={5.6}
        shadow-camera-top={3.6}
        shadow-camera-bottom={-3.6}
        shadow-camera-near={1}
        shadow-camera-far={14}
        onUpdate={(l) => {
          // Aimed a little right of the field, so the shadow covers the subscriber wall and the results too.
          l.target.position.set(ORIGIN[0] + 1.6, ORIGIN[1], ORIGIN[2]);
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
          <mesh key={k} ref={(m) => void (panes.current[k] = m)} geometry={p.geometry} material={p.material} visible={false} renderOrder={2} />
        ))}
        <Alert env={env} />
      </group>
    </>
  );
}

