import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Box3, Color, type Group, type InstancedMesh, MathUtils, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, type SpotLight, type Texture, Vector3 } from 'three';
import { exhibits } from '../content/exhibits';
import { Pins } from '../worlds/scanner/Pins';
import { BEHIND, castGlass } from './glass';
import poses from './poses.json';
import { get, isTall, motion, pace, step, tileX, views } from './state';
import { LIGHT, noise } from './stone';

const { degToRad, lerp, smoothstep } = MathUtils;
/** Dragging turns the object while its world is open. */
export const spin = { angle: 0, speed: 0, held: false };
/** Set for a frame while the scene warms up, so every object's look in its own world is compiled before anyone clicks. */
export const warm = { studio: false };
/** How brightly each object is lit in its own world. Gold and bare metal have little of their own to show against black. */
const SHOWN = [0.25, 1.5, 1.7, 1.5, 1.5, 4];
/** The tallest an object may stand there, and the height of its middle, in metres. */
const [TALLEST, MIDDLE] = [1.12, 0.9];
/** Gold in its lit alcove, and paler against black, where it has only the lights to reflect and would look like copper. */
const GOLD = [new Color(0.72, 0.33, 0.045), new Color(1, 0.72, 0.24)];
export type Glass = ReturnType<typeof castGlass>;
/** Ranger 2.0 drives out of its alcove rather than being lifted. Its omni wheels are 3.25 in across, built at 1/18 m to the inch. */
const DRIVES = 2;
const WHEEL = 1.625 / 18;

/** Each drive wheel, ready to be turned about its own axle. */
function wheels(robot: Object3D) {
  robot.updateMatrixWorld(true);
  const root = robot.matrixWorld.clone().invert();
  const found: { mesh: InstancedMesh; base: Matrix4[]; x: number[]; roll: number[] }[] = [];
  robot.getObjectByName('wheel')?.traverse((o) => {
    const mesh = o as InstancedMesh;
    if (!mesh.isInstancedMesh) return;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    const extent = box.getSize(new Vector3()).toArray();
    // A wheel is thinnest along its axle.
    const axle = extent.indexOf(Math.min(...extent));
    const centre = box.getCenter(new Vector3());
    const local = root.clone().multiply(mesh.matrixWorld);
    const base: Matrix4[] = [];
    const x: number[] = [];
    const roll: number[] = [];
    for (let i = 0; i < mesh.count; i++) {
      const m = new Matrix4();
      mesh.getMatrixAt(i, m);
      base.push(m);
      const placed = local.clone().multiply(m);
      x.push(new Vector3().setFromMatrixPosition(placed).x);
      // Wheels on the far side face the other way, so they turn the other way to roll forward.
      roll.push(Math.sign(new Vector3().setFromMatrixColumn(placed, axle).x) || 1);
    }
    mesh.userData.axle = axle;
    mesh.userData.centre = centre;
    found.push({ mesh, base, x, roll });
  });
  return found;
}
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const [shiftIn, shiftOut, turned] = [new Matrix4(), new Matrix4(), new Matrix4()];

/** Rolls every wheel through its angle: forward by `distance`, and against each other as the robot turns by `turn`. */
function roll(found: ReturnType<typeof wheels>, distance: number, turn: number) {
  for (const { mesh, base, x, roll: sign } of found) {
    const c = mesh.userData.centre as Vector3;
    shiftIn.makeTranslation(c.x, c.y, c.z);
    shiftOut.makeTranslation(-c.x, -c.y, -c.z);
    for (let i = 0; i < base.length; i++) {
      // Turning by `turn` moves a wheel x across from the middle back by x * turn.
      const angle = ((distance - x[i] * turn) / WHEEL) * sign[i];
      turned.makeRotationAxis(AXES[mesh.userData.axle as number], angle);
      mesh.setMatrixAt(i, turned.premultiply(shiftIn).multiply(shiftOut).premultiply(base[i]));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Nothing real is perfectly even: faint smears and fine brush lines break up every reflection. */
function wear(m: MeshStandardMaterial, local: Matrix4) {
  m.defines = { ...m.defines, ...(m.metalness > 0.5 ? { BRUSHED: '' } : {}), ...(/^(px|noise)/.test(m.name) ? { SUNK: '' } : {}) };
  const uLocal = { value: local };
  m.onBeforeCompile = (s) => {
    s.uniforms.uLocal = uLocal;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uLocal;\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = (uLocal * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;\n${noise}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float smear = noise(vObj.xy * 7.0 + vObj.z * 5.0) * 0.5 + noise(vObj.zy * 19.0 + vObj.x * 11.0) * 0.5;
roughnessFactor *= 0.78 + 0.5 * smear;
#ifdef BRUSHED
  roughnessFactor *= 0.94 + 0.14 * noise(vec2(dot(vObj, vec3(9.0, 4.0, 7.0)), dot(vObj, vec3(20.0, 260.0, 190.0))));
#endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#ifdef SUNK
  // Set deep in the glass: brightest under the lamp, sinking into shade below.
  outgoingLight *= mix(0.3, 0.85, smoothstep(0.1, 1.45, vObj.y));
#endif
#include <opaque_fragment>`,
      );
  };
}

function Exhibit({ index, source, block, stand, env, studio, onGlass }: { index: number; source: Object3D; block?: Mesh; stand?: Object3D; env: Texture; studio: Texture; onGlass: (g: Glass) => void }) {
  const group = useRef<Group>(null);
  const { size, gl, scene, camera } = useThree();
  const pose = poses.poses[exhibits[index].slug as keyof typeof poses.poses];

  const { object, holder, materials, glass, tall: stature, drive } = useMemo(() => {
    const materials: MeshStandardMaterial[] = [];
    const dress = (from: Object3D) => {
      const object = from.clone(true);
      object.updateMatrixWorld(true);
      object.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        // Own copy per object, so each alcove can brighten on its own.
        const m = (mesh.material as MeshStandardMaterial).clone();
        m.envMap = env;
        wear(m, mesh.matrixWorld.clone());
        mesh.material = m;
        mesh.castShadow = mesh.receiveShadow = true;
        if (block) mesh.layers.enable(BEHIND);
        materials.push(m);
      });
      return object;
    };
    const box = new Box3().setFromObject(source);
    if (block) box.union(new Box3().setFromObject(block));
    const object = dress(source);
    return { object, holder: stand && dress(stand), materials, glass: block && castGlass(block, env), tall: (box.max.y - box.min.y) * pose.scale, drive: index === DRIVES ? wheels(object) : [] };
  }, [source, stand, block, env, pose, index]);
  useEffect(() => {
    if (!glass) return;
    onGlass(glass);
    return glass.dispose;
  }, [glass, onGlass]);

  useFrame((_, delta) => {
    if (!group.current) return;
    const dt = step(delta);
    const mine = motion.subject === index;
    const t = mine ? motion.t : 0;
    const w = motion.weight[index];
    const lit = Math.max(0, (w - 1) / 0.75);
    if (mine) {
      if (!spin.held) spin.speed *= Math.exp(-dt * 2.6);
      spin.angle += spin.speed * dt;
      if (t < 0.02 && !get().open) spin.angle = spin.speed = 0;
    }

    // Out through the opening first, then across to the middle. The robot turns to face out first, then drives, without a hop.
    const drives = drive.length > 0;
    // The drive keeps the journey's own ease rather than squeezing it into a shorter stretch, so no frame jumps far.
    const out = drives ? MathUtils.clamp((t - 0.1) / 0.9, 0, 1) : smoothstep(t, 0, 0.85);
    const over = smoothstep(t, 0.12, 1);
    const facing = drives ? smoothstep(t, 0, 0.3) : over;
    const tall = isTall(size.width, size.height);
    const g = group.current;
    const isScanner = index === 0;
    const fit = isScanner ? 1 : Math.min(1, TALLEST / stature);
    const front = isScanner ? 6.5 : tall ? 7.4 : 10.5;
    g.position.set(
      isScanner ? tileX(0) : lerp(tileX(index) + pose.shift, motion.x, over),
      lerp(pose.lift, isScanner ? 0.9 : MIDDLE - (stature * fit) / 2, over) + (drives ? 0 : Math.sin(Math.PI * t) * 0.3) - (isScanner ? smoothstep(t, 0.45, 1) * 3.4 : 0),
      lerp(-(poses.depth + pose.into), front, out),
    );
    g.scale.setScalar(lerp(1, fit, over));
    g.rotation.set(degToRad(lerp(pose.tilt, 12, over)), degToRad(pose.yaw * (1 - over)), 0, 'YXZ');
    // On its page the robot settles three-quarters on, its brain side turned to the light, as in the team's own renders.
    const settle = drives ? -40 * smoothstep(t, 0.8, 1) : 0;
    const heading = degToRad(pose.turn + pose.yaw * over - Math.sign(pose.turn + pose.yaw) * lit * 10 * (1 - t) + (drives ? -pose.turn : 34) * facing + settle);
    g.children[0].rotation.y = heading + spin.angle * over;
    // Wheels turn with the ground covered, so the motion runs the same backwards. Dragging it round on its page does not.
    if (drives) roll(drive, (g.position.z + poses.depth + pose.into) / (pose.scale * g.scale.x), heading - degToRad(pose.turn));
    // A world with its own view takes over once the object lands: the scanner's tray drops out of sight once its pins have
    // flown (the pins still follow where it is), and car #96 hands over to the copy that drives its track.
    g.visible = (mine && !(views[exhibits[index].slug] && t > 0.98)) || motion.t < 0.97;
    if (holder) holder.visible = motion.t < 0.97;

    const others = Math.pow(1 - Math.min(1, motion.t), 1.6);
    // Objects never sink as far as their alcove, so all six can always be made out.
    const level = (0.35 + 0.65 * w) * LIGHT;
    const rest = level * others;
    const glow = mine ? lerp(level, SHOWN[index], motion.t) : rest;
    const map = warm.studio || (mine && motion.t > 0.5) ? studio : env;
    for (const m of materials) {
      m.envMapIntensity = glow;
      if (m.name === 'gold') m.color.lerpColors(GOLD[0], GOLD[1], t);
      if (m.envMap !== map && !glass) m.envMap = map;
    }
    glass?.light(glow);
    glass?.quality(pace.level);
  });

  // After everything has moved, and before the picture is drawn.
  useFrame(() => {
    if (glass && group.current?.visible) glass.look(gl, scene, camera as PerspectiveCamera, group.current);
  }, 0.4);

  const tray = useRef<Object3D>(null);
  return (
    <>
      <group ref={group}>
        <group>
          <group ref={tray} scale={pose.scale}>
            <primitive object={object} />
            {glass && <primitive object={glass.sides} />}
            {glass && <primitive object={glass.stand} />}
            {block && <primitive object={block} />}
          </group>
        </group>
      </group>
      {holder && <primitive object={holder} position-x={tileX(index)} />}
      {index === 0 && <Pins trayRef={tray} env={studio} />}
    </>
  );
}

/** One real light with shadows. It hands over between alcoves as the baked lamps swell. */
function Lamp() {
  const light = useRef<SpotLight>(null);
  const at = useRef(-1);
  useFrame((_, delta) => {
    const l = light.current;
    if (!l) return;
    const { focus, open } = get();
    const want = open || motion.t > 0.02 ? motion.subject : focus;
    // Dim before moving, so the light never jumps while it is on.
    if (at.current !== want) {
      l.intensity *= Math.exp(-step(delta) * 30);
      if (l.intensity < 1 || motion.still || at.current < 0) at.current = want;
    }
    if (at.current < 0) return void (l.intensity = 0);
    const t = motion.t;
    const x = lerp(tileX(at.current), at.current ? motion.x : tileX(0), smoothstep(t, 0.12, 1));
    const z = lerp(-poses.depth, 8, smoothstep(t, 0, 0.85));
    l.position.set(x + lerp(-0.1, -2.2, t), lerp(poses.height - 0.05, 4.6, t), z + lerp(0.1, 2.4, t));
    l.target.position.set(x, lerp(0.3, 0.8, t), z - 0.05 * (1 - t));
    l.target.updateMatrixWorld();
    if (at.current === want) {
      // A world with its own view brings its own light.
      const goal = lerp(Math.max(0, motion.weight[want] - 0.42) * 26, views[exhibits[at.current].slug] ? 0 : 200, t);
      l.intensity += (goal - l.intensity) * (1 - Math.exp(-step(delta) * 14));
    }
  });
  return <spotLight ref={light} intensity={0} angle={0.8} penumbra={1} color="#ffdcb8" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} shadow-normalBias={0.012} shadow-radius={5} onUpdate={(l) => l.layers.enable(BEHIND)} />;
}

export function Exhibits({ nodes, env, studio, onGlass }: { nodes: Record<string, Object3D>; env: Texture[]; studio: Texture; onGlass: (g: Glass) => void }) {
  return (
    <>
      <Lamp />
      {exhibits.map((e, i) => (
        <Exhibit key={e.slug} index={i} source={nodes[e.slug]} block={nodes[`${e.slug}-glass`] as Mesh | undefined} stand={nodes[`${e.slug}-stand`]} env={env[i]} studio={studio} onGlass={onGlass} />
      ))}
    </>
  );
}
