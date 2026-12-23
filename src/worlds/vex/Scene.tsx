import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, type Object3D, PerspectiveCamera, Plane, Quaternion, Raycaster, RingGeometry, ShaderMaterial, SphereGeometry, type SpotLight, type Texture,
  Vector2, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { small } from '../../gallery/models';
import { get, isTall, motion, PANEL, pace, step, views, type WorldView, worldZoom } from '../../gallery/state';
import { FLOOR } from '../../gallery/stone';
import { GOALS, type Point, RINGS, ROBOT } from './field';
import { at, FRAME, type Frame, type Run } from './sim';
import { beatAt, beats, length, publish, READ, run } from './run';

const { smoothstep, lerp } = MathUtils;
/** The exhibit is Ranger 2.0, third in the row. */
const VEX = 2;

/** The field, made in Blender (scripts/blender/field.py). It is only fetched once someone heads for this world. */
let loading: Promise<Object3D> | null = null;
function loadField() {
  loading ??= (async () => {
    const file = await fetch(`/hd/field${small ? '-lite' : ''}.bin`);
    if (!file.ok || !file.body) throw new Error(`Field: ${file.status}`);
    const data = await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')).scene;
  })();
  return loading;
}

// ---------------------------------------------------------------- framing
/**
 * The field stands at full size on the gallery floor, out to the left of the wall where the gallery's camera never looks
 * (car #96's track is out to the right). This world sets its own camera through `views`: from above the blue alliance's
 * wall, a little to one side, looking down at 56 degrees, framed so the part of the field the routine covers fills the space beside the column.
 */
const INCH = 0.0254;
const ORIGIN = new Vector3(-12, FLOOR + 0.002, 8.2);
const FOV = 30;
const PITCH = MathUtils.degToRad(56);
const TURN = MathUtils.degToRad(84);
/** The part of the field the routine covers, in field inches: x, y and height. */
const BOX = { x: [4, 70], y: [-40, 64], h: [0, 16] };

const view: WorldView = { pos: new Vector3(), quat: new Quaternion().setFromEuler(new Euler(-PITCH, TURN, 0, 'YXZ')), fov: FOV };
views.vex = view;
const toWorld = (x: number, y: number, h: number, out = new Vector3()) => out.set(ORIGIN.x + x * INCH, ORIGIN.y + h * INCH, ORIGIN.z - y * INCH);

/** The camera the rig will make of this view in a window this size, placed so the routine's box fills the free part of it. */
function frame(w: number, h: number) {
  const tall = isTall(w, h);
  const cam = new PerspectiveCamera(FOV, w / h, 0.05, 80);
  cam.zoom = worldZoom(w, h);
  cam.setViewOffset(w, h, tall ? 0 : -Math.min(PANEL, w * 0.4) / 2, tall ? h * 0.238 : 0, w, h);
  cam.updateProjectionMatrix();
  cam.quaternion.copy(view.quat);
  // The free part of the window, in pixels: beside the column, under the headline, above the walkthrough.
  const free = tall ? { x: [14, w - 14], y: [132, h * 0.58 - 150] } : { x: [Math.min(PANEL, w * 0.4) + 56, w - 56], y: [236, h - 200] };
  const corners: Vector3[] = [];
  for (const x of BOX.x) for (const y of BOX.y) for (const hh of BOX.h) corners.push(toWorld(x, y, hh));
  const aim = toWorld((BOX.x[0] + BOX.x[1]) / 2, (BOX.y[0] + BOX.y[1]) / 2, 0);
  const [right, up, back] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((v) => v.applyQuaternion(cam.quaternion));
  let [far, sx, sy] = [5, 0, 0];
  const p = new Vector3();
  for (let k = 0; k < 10; k++) {
    cam.position.copy(aim).addScaledVector(back, far).addScaledVector(right, sx).addScaledVector(up, sy);
    cam.updateMatrixWorld();
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const c of corners) {
      p.copy(c).project(cam);
      const [px, py] = [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
      [x0, x1, y0, y1] = [Math.min(x0, px), Math.max(x1, px), Math.min(y0, py), Math.max(y1, py)];
    }
    far *= Math.max((x1 - x0) / (free.x[1] - free.x[0]), (y1 - y0) / (free.y[1] - free.y[0]));
    const metre = (2 * Math.tan(MathUtils.degToRad(FOV) / 2) * far) / (h * cam.zoom);
    sx -= ((free.x[0] + free.x[1]) / 2 - (x0 + x1) / 2) * metre;
    sy += ((free.y[0] + free.y[1]) / 2 - (y0 + y1) / 2) * metre;
  }
  return cam.position.clone();
}

// ---------------------------------------------------------------- lines on the floor
/** A flat band along a line of field points, with how far along it each point is, for dashes and for the part driven. */
function band(points: Point[], width: number, lift = 0.12) {
  const n = points.length;
  const pos = new Float32Array(n * 2 * 3);
  const along = new Float32Array(n * 2);
  const index: number[] = [];
  let walked = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = points[i];
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]];
    let [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const d = Math.hypot(dx, dy) || 1;
    [dx, dy] = [dx / d, dy / d];
    if (i > 0) walked += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
    for (const [k, s] of [[0, 1], [1, -1]] as const) {
      const [px, py] = [x - dy * s * width / 2, y + dx * s * width / 2];
      pos.set([px, lift, -py], (i * 2 + k) * 3);
      along[i * 2 + k] = walked;
    }
    if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('along', new BufferAttribute(along, 1));
  g.setIndex(index);
  return g;
}

/** Light painted on the floor: solid or dashed, dimmer over the part already driven. Colours are linear and may run past 1, for the glow. */
function paint(color: Color, opacity: number, dash = 0) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: { uColor: { value: color }, uOpacity: { value: opacity }, uDash: { value: dash }, uDone: { value: -1 }, uShow: { value: 1 } },
    vertexShader: /* glsl */ `
attribute float along;
varying float vAlong;
void main() { vAlong = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity, uDash, uDone, uShow;
varying float vAlong;
void main() {
  float a = uOpacity * uShow;
  if (uDash > 0.0) {
    float f = fract(vAlong / uDash);
    float edge = fwidth(vAlong / uDash) * 1.2;
    a *= smoothstep(0.0, edge, f) * (1.0 - smoothstep(0.55 - edge, 0.55, f));
  }
  a *= vAlong < uDone ? 0.32 : 1.0;
  gl_FragColor = vec4(uColor, a);
}`,
  });
}

const BONE = new Color(1.25, 1.17, 1.02);
const ASH = new Color(0.5, 0.48, 0.44);
const FLAG = new Color(3.2, 0.3, 0.07);
const ARC = new Color(2.2, 0.55, 0.22);

// ---------------------------------------------------------------- the robot's wheels
const WHEEL = 1.625; // radius, inches
/** Each drive wheel of a copy of the robot, ready to roll about its own axle, and which side it is on. */
function wheelsOf(robot: Object3D) {
  robot.updateMatrixWorld(true);
  const root = robot.matrixWorld.clone().invert();
  const found: { mesh: InstancedMesh; base: Matrix4[]; left: boolean[]; sign: number[]; axle: Vector3; centre: Vector3 }[] = [];
  robot.getObjectByName('wheel')?.traverse((o) => {
    const mesh = o as InstancedMesh;
    if (!mesh.isInstancedMesh) return;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    const extent = box.getSize(new Vector3()).toArray();
    const k = extent.indexOf(Math.min(...extent));
    const axle = new Vector3().setComponent(k, 1);
    const local = root.clone().multiply(mesh.matrixWorld);
    const base: Matrix4[] = [], left: boolean[] = [], sign: number[] = [];
    for (let i = 0; i < mesh.count; i++) {
      const m = new Matrix4();
      mesh.getMatrixAt(i, m);
      base.push(m);
      const placed = local.clone().multiply(m);
      // The robot faces +z, so its left is +x.
      left.push(new Vector3().setFromMatrixPosition(placed).x > 0);
      sign.push(Math.sign(new Vector3().setFromMatrixColumn(placed, k).x) || 1);
    }
    found.push({ mesh, base, left, sign, axle, centre: box.getCenter(new Vector3()) });
  });
  return found;
}
const [shiftIn, shiftOut, turned] = [new Matrix4(), new Matrix4(), new Matrix4()];
function roll(found: ReturnType<typeof wheelsOf>, left: number, right: number) {
  for (const { mesh, base, left: isLeft, sign, axle, centre } of found) {
    shiftIn.makeTranslation(centre.x, centre.y, centre.z);
    shiftOut.makeTranslation(-centre.x, -centre.y, -centre.z);
    for (let i = 0; i < base.length; i++) {
      turned.makeRotationAxis(axle, ((isLeft[i] ? left : right) / WHEEL) * sign[i]);
      mesh.setMatrixAt(i, turned.premultiply(shiftIn).multiply(shiftOut).premultiply(base[i]));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** How far each side's wheels have rolled by each frame, so they turn with the ground covered. */
function rolled(r: Run) {
  const l = new Float64Array(r.frames.length), rr = new Float64Array(r.frames.length);
  for (let i = 1; i < r.frames.length; i++) {
    l[i] = l[i - 1] + r.frames[i].left * FRAME;
    rr[i] = rr[i - 1] + r.frames[i].right * FRAME;
  }
  return (t: number) => {
    const i = Math.max(0, Math.min(r.frames.length - 1, t / FRAME));
    const a = Math.floor(i), b = Math.min(r.frames.length - 1, a + 1), w = i - a;
    return [l[a] + (l[b] - l[a]) * w, rr[a] + (rr[b] - rr[a]) * w];
  };
}

// ---------------------------------------------------------------- the scene
/** A packed mesh's geometry at its true size, in plain floats, for instancing. The piece was made at the field's middle. */
function unpacked(mesh: Mesh) {
  let top: Object3D = mesh;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  const g = mesh.geometry.clone();
  const a = g.getAttribute('position');
  const f = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
  g.setAttribute('position', new BufferAttribute(f, 3));
  return g.applyMatrix4(mesh.matrixWorld);
}

const pose = (o: Object3D, x: number, y: number, heading: number, h = 0) => {
  o.position.set(x, h, -y);
  o.rotation.set(0, heading + Math.PI / 2, 0);
};
/** Rings sit 2 in thick; a ring on a goal rests on the goal's base. */
const RING = 1.98;
const BASE = 0.55;
const RING_TIME = 0.7;
/** How high the goal point's post stands, in inches: over the robot's top. */
const PIN = 19;

export function VexScene({ env, robot: source }: { env: Texture; robot: Object3D }) {
  const root = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const lamp = useRef<SpotLight>(null);
  const size = useThree((t) => t.size);
  const [field, setField] = useState<Object3D | null>(null);

  // Fetch the field once someone is on their way here.
  useFrame(() => {
    if (!field && !loading && (get().open === 'vex' || get().focus === VEX)) void loadField().then(setField, () => undefined);
  });

  const parts = useMemo(() => {
    if (!field) return null;
    const dress = (o: Object3D, glow = 1) =>
      o.traverse((c) => {
        const m = c as Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        const mat = (m.material as MeshStandardMaterial).clone();
        mat.envMap = env;
        mat.envMapIntensity = glow;
        if (mat.name === 'panel') Object.assign(mat, { transparent: true, opacity: 0.14, depthWrite: false, roughness: 0.05 });
        m.material = mat;
      });
    const floorish = field.getObjectByName('field')!.clone(true);
    dress(floorish, 0.45);
    const floor = floorish.getObjectByName('floor') as Mesh | undefined;
    if (floor) (floor.material as MeshStandardMaterial).envMapIntensity = 0.18;
    const goalSource = field.getObjectByName('goal')!;
    // The packer keeps each mesh's true size and offset on its node, so a goal is posed through a holder of its own.
    const held = (o: Object3D) => new Group().add(o);
    const goals = GOALS.map(() => {
      const g = goalSource.clone(true);
      dress(g, 1.1);
      return held(g);
    });
    // Rings: one draw for each colour.
    const ringSource = field.getObjectByName('ring')!;
    const ringMesh = (ringSource as Mesh).isMesh ? (ringSource as Mesh) : (ringSource.children[0] as Mesh);
    const ringGeometry = unpacked(ringMesh);
    const ringMaterial = ringMesh.material as MeshStandardMaterial;
    const red = ringMaterial.clone();
    const blue = ringMaterial.clone();
    blue.color.setRGB(0.012, 0.13, 0.62);
    for (const m of [red, blue]) [m.envMap, m.envMapIntensity] = [env, 1];
    const reds = RINGS.filter((r) => r.colour === 'red');
    const blues = RINGS.filter((r) => r.colour === 'blue');
    const redMesh = new InstancedMesh(ringGeometry, red, reds.length);
    const blueMesh = new InstancedMesh(ringGeometry, blue, blues.length + 1); // and the preload
    for (const m of [redMesh, blueMesh]) [m.castShadow, m.receiveShadow, m.frustumCulled] = [true, true, false];
    // The robot, and its faint twin for the side by side.
    const robot = source.clone(true);
    robot.scale.setScalar(18); // the model is at 1/18 m to the inch
    dress(robot, 1.2);
    // The turn, then drive robot is a plain grey twin, so the two can share the floor without either turning to haze.
    const holder = new MeshStandardMaterial({ color: new Color(0.16, 0.17, 0.19), roughness: 0.85, metalness: 0, envMap: env, envMapIntensity: 0.5 });
    const ghost = source.clone(true);
    ghost.scale.setScalar(18);
    ghost.traverse((c) => void ((c as Mesh).isMesh && (((c as Mesh).material = holder), ((c as Mesh).castShadow = (c as Mesh).receiveShadow = true))));
    const ghostGoal = goalSource.clone(true);
    ghostGoal.traverse((c) => void ((c as Mesh).isMesh && ((c as Mesh).material = holder)));
    return { floorish, goals, redMesh, blueMesh, reds, blues, robot, ghost, ghostGoal: held(ghostGoal), wheels: wheelsOf(robot), ghostWheels: wheelsOf(ghost) };
  }, [field, env, source]);

  // What is drawn on the floor, rebuilt when the run changes.
  const lines = useMemo(() => {
    const path = paint(BONE, 0.95);
    const glow = paint(new Color(1.6, 1.1, 0.6), 0.16);
    const naive = paint(ASH, 0.9, 3);
    const arc = paint(ARC, 0.95, 2.2);
    const circle = new MeshBasicMaterial({ color: BONE, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const disc = new MeshBasicMaterial({ color: BONE, transparent: true, opacity: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const point = new MeshBasicMaterial({ color: FLAG });
    const halo = new MeshBasicMaterial({ color: new Color(2.4, 0.35, 0.12), transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const handle = new MeshBasicMaterial({ color: BONE, transparent: true, opacity: 0.9, depthWrite: false });
    const arcGeometry = new BufferGeometry();
    const N = 48;
    arcGeometry.setAttribute('position', new BufferAttribute(new Float32Array(N * 2 * 3), 3));
    arcGeometry.setAttribute('along', new BufferAttribute(new Float32Array(N * 2), 1));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    arcGeometry.setIndex(idx);
    return { path, glow, naive, arc, circle, disc, point, halo, handle, arcGeometry, N };
  }, []);

  const shapes = useRef<{ version: number; lookahead: number; meshes: Mesh[] }>({ version: -1, lookahead: -1, meshes: [] });
  const ringLine = useMemo(() => new Mesh(new RingGeometry(1, 1, 8), lines.circle), [lines]);
  const disc = useMemo(() => new Mesh(new CircleGeometry(1, 96), lines.disc), [lines]);
  const arcMesh = useMemo(() => new Mesh(lines.arcGeometry, lines.arc), [lines]);
  const dot = useMemo(() => new Mesh(new SphereGeometry(1.0, 20, 14), lines.point), [lines]);
  // The goal point is about a robot's length ahead, often under the intake, so a slim post carries it up into view.
  const pin = useMemo(() => new Mesh(new CylinderGeometry(0.2, 0.2, PIN, 8).translate(0, PIN / 2, 0), lines.point), [lines]);
  const halo = useMemo(() => new Mesh(new RingGeometry(1.5, 2.8, 40), lines.halo), [lines]);
  const handles = useMemo(() => {
    const g = new RingGeometry(1.3, 2.1, 32);
    g.rotateX(-Math.PI / 2);
    return Array.from({ length: 24 }, () => new Mesh(g, lines.handle));
  }, [lines]);

  // Before the rig, so it moves the camera to this frame's view.
  const placed = useRef({ w: 0, h: 0 });
  useFrame(() => {
    if (placed.current.w === size.width && placed.current.h === size.height) return;
    placed.current = { w: size.width, h: size.height };
    view.pos.copy(frame(size.width, size.height));
  }, -3);
  const work = useMemo(() => ({ f: null as Frame | null, g: null as Frame | null, rollP: null as null | ((t: number) => number[]), rollN: null as null | ((t: number) => number[]), version: -1, beats: [] as ReturnType<typeof beats>, beatKey: '', landed: 0 }), []);
  const tmp = useMemo(() => ({ v: new Vector3(), m: new Matrix4(), q: new Quaternion(), s: new Vector3(), e: new Vector3() }), []);

  // Picking a spot on the field under the pointer, for dragging waypoints.
  useEffect(() => {
    const ray = new Raycaster();
    const plane = new Plane();
    const hit = new Vector3();
    run.pick = (cx, cy) => {
      const cam = motion.camera as PerspectiveCamera | null;
      const r = inner.current;
      if (!cam || !r) return null;
      ray.setFromCamera(new Vector2((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2), cam);
      r.updateWorldMatrix(true, false);
      plane.setFromNormalAndCoplanarPoint(new Vector3(0, 1, 0).transformDirection(r.matrixWorld), new Vector3().setFromMatrixPosition(r.matrixWorld));
      if (!ray.ray.intersectPlane(plane, hit)) return null;
      r.worldToLocal(hit);
      return [hit.x, -hit.z];
    };
    return () => void (run.pick = null);
  }, []);

  useFrame((_, delta) => {
    const g = root.current;
    if (!g) return;
    const dt = step(delta);
    const mine = motion.subject === VEX;
    const open = get().open === 'vex';
    const t = mine ? motion.t : 0;
    const shown = !!parts && t > 0.01;
    g.visible = shown;
    if (!open && motion.t === 0) {
      // Next visit starts from the top.
      run.t = 0;
      run.playing = !motion.still;
    }
    if (!shown || !parts) return;
    const rise = smoothstep(t, 0.4, 1);

    // Playback.
    const total = length();
    const key = `${run.version}:${run.mode}`;
    if (work.beatKey !== key) [work.beats, work.beatKey] = [beats(), key];
    {
      const list = work.beats;
      const i = beatAt(list, run.t);
      const span = (list[i + 1]?.t ?? total) - list[i].t;
      run.rate = Math.min(1, Math.max(0.15, span / READ));
    }
    // The run waits until the camera has landed, so the start is seen.
    work.landed = open && motion.t > 0.999 ? work.landed + dt : 0;
    if (open && work.landed > 0.6 && run.playing && !run.drag) {
      run.t += dt * run.rate;
      if (run.t >= total) [run.t, run.playing] = [total, false];
    }
    publish(beatAt(work.beats, run.t));

    const result = run.result;
    if (work.version !== run.version) {
      work.version = run.version;
      work.rollP = rolled(result.pursuit);
      work.rollN = rolled(result.naive);
    }
    const lead: Run = run.mode === 'naive' ? result.naive : result.pursuit;
    const f = (work.f = at(lead, run.t, work.f ?? undefined));
    run.now = f;
    const [rl, rr] = (run.mode === 'naive' ? work.rollN! : work.rollP!)(run.t);
    pose(parts.robot, f.x, f.y, f.heading);
    roll(parts.wheels, rl, rr);
    const both = run.mode === 'both';
    parts.ghost.visible = parts.ghostGoal.visible = both;
    if (both) {
      const n = (work.g = at(result.naive, run.t, work.g ?? undefined));
      pose(parts.ghost, n.x, n.y, n.heading);
      const [gl0, gr0] = work.rollN!(run.t);
      roll(parts.ghostWheels, gl0, gr0);
      const clampN = result.naive.events.find((e) => e.kind === 'clamp')?.t ?? Infinity;
      parts.ghostGoal.visible = run.t >= clampN;
      pose(parts.ghostGoal, n.x - Math.cos(n.heading) * ROBOT.goal, n.y - Math.sin(n.heading) * ROBOT.goal, n.heading);
    }

    // The goal it grabs, and the rest where they stand.
    const clamp = lead.events.find((e) => e.kind === 'clamp')?.t ?? Infinity;
    const grab = smoothstep(run.t, clamp, clamp + 0.2);
    const [gx0, gy0] = GOALS[0];
    const [cx, cy] = [f.x - Math.cos(f.heading) * ROBOT.goal, f.y - Math.sin(f.heading) * ROBOT.goal];
    const goalAt = [lerp(gx0, cx, grab), lerp(gy0, cy, grab)];
    parts.goals.forEach((o, k) => (k === 0 ? pose(o, goalAt[0], goalAt[1], run.t >= clamp ? f.heading : 0) : pose(o, GOALS[k][0], GOALS[k][1], 0.3 * k)));

    // Rings: on the floor, on their way up, or on the goal.
    const taken = lead.events.filter((e) => e.kind === 'ring');
    const ringPose = (mesh: InstancedMesh, i: number, x: number, h: number, y: number, tilt = 0) => {
      tmp.m.compose(tmp.v.set(x, h, -y), tmp.q.setFromAxisAngle(tmp.e.set(1, 0, 0), tilt), tmp.s.set(1, 1, 1));
      mesh.setMatrixAt(i, tmp.m);
    };
    parts.reds.forEach((r, i) => ringPose(parts.redMesh, i, r.at[0], r.level * RING, r.at[1]));
    let stacked = 0;
    const onGoal = (k: number) => BASE + k * RING;
    const intake = (x: number, y: number, hd: number): [number, number] => [x + Math.cos(hd) * ROBOT.front, y + Math.sin(hd) * ROBOT.front];
    // The preload drops onto the goal as soon as it is clamped.
    {
      const s = smoothstep(run.t, clamp + 0.05, clamp + 0.5);
      if (run.t >= clamp) {
        const [ix, iy] = intake(f.x, f.y, f.heading);
        ringPose(parts.blueMesh, parts.blues.length, lerp(lerp(ix, f.x, 0.5), cx, s), lerp(9, onGoal(0), s * s), lerp(lerp(iy, f.y, 0.5), cy, s), (1 - s) * 0.5);
        stacked = 1;
      } else ringPose(parts.blueMesh, parts.blues.length, 0, -50, 0);
    }
    parts.blues.forEach((r, i) => {
      const e = taken.find((x) => x.ring === r.id);
      if (!e || run.t < e.t - 0.05) return ringPose(parts.blueMesh, i, r.at[0], r.level * RING, r.at[1]);
      const s = smoothstep(run.t, e.t - 0.05, e.t + RING_TIME);
      const [ix, iy] = intake(f.x, f.y, f.heading);
      const level = stacked++;
      // In at the front, up the conveyor over the robot, down onto the goal at the back.
      const up = s < 0.35 ? s / 0.35 : 1;
      const back = s < 0.35 ? 0 : (s - 0.35) / 0.65;
      const x = lerp(lerp(r.at[0], ix, up), cx, back);
      const y = lerp(lerp(r.at[1], iy, up), cy, back);
      const h = s < 0.35 ? lerp(r.level * RING, 6, up) : lerp(13, onGoal(level), back * back) + Math.sin(Math.PI * back) * 3;
      ringPose(parts.blueMesh, i, x, h, y, s < 0.35 ? -0.9 * up : -0.9 * (1 - back));
    });
    parts.redMesh.instanceMatrix.needsUpdate = parts.blueMesh.instanceMatrix.needsUpdate = true;

    // Lines on the floor.
    const s = shapes.current;
    if (s.version !== run.version || s.lookahead !== run.lookahead) {
      for (const m of s.meshes) (m.geometry.dispose(), m.userData.kind === 'path' && (m.material as ShaderMaterial).dispose(), inner.current!.remove(m));
      s.meshes = [];
      result.pursuit.paths.forEach((p, leg) => {
        const a = new Mesh(band(p, 0.9), lines.path.clone());
        const b = new Mesh(band(p, 4.5, 0.08), lines.glow.clone());
        for (const m of [a, b]) Object.assign(m.userData, { kind: 'path', leg, length: p.length - 1 });
        s.meshes.push(a, b);
      });
      for (const p of result.naive.paths) {
        const c = new Mesh(band(p, 0.7, 0.1), lines.naive);
        c.userData.kind = 'naive';
        s.meshes.push(c);
      }
      for (const m of s.meshes) inner.current!.add(m);
      ringLine.geometry.dispose();
      ringLine.geometry = new RingGeometry(run.lookahead - 0.28, run.lookahead + 0.28, 128).rotateX(-Math.PI / 2);
      disc.geometry.dispose();
      disc.geometry = new CircleGeometry(run.lookahead, 96).rotateX(-Math.PI / 2);
      s.version = run.version;
      s.lookahead = run.lookahead;
    }
    const naiveMode = run.mode === 'naive';
    for (const m of s.meshes) m.visible = m.userData.kind === 'path' ? !naiveMode : run.mode !== 'pursuit';
    lines.naive.uniforms.uColor.value = naiveMode ? BONE : ASH;
    lines.naive.uniforms.uDash.value = naiveMode ? 0 : 3;
    // Dim the part already driven: each leg's band knows its own length; the leg in progress is cut where the robot is.
    for (const m of s.meshes) {
      if (m.userData.kind !== 'path') continue;
      const { leg, length: long } = m.userData as { leg: number; length: number };
      (m.material as ShaderMaterial).uniforms.uDone.value = leg < f.leg ? Infinity : leg > f.leg ? -1 : f.along * long;
    }
    const pursuitLike = !naiveMode && Number.isFinite(f.gx);
    ringLine.visible = disc.visible = dot.visible = pin.visible = halo.visible = arcMesh.visible = pursuitLike;
    if (pursuitLike) {
      for (const o of [ringLine, disc]) o.position.set(f.x, 0.16, -f.y);
      dot.position.set(f.gx, PIN, -f.gy);
      pin.position.set(f.gx, 0, -f.gy);
      halo.position.set(f.gx, 0.2, -f.gy);
      halo.rotation.x = -Math.PI / 2;
      // The arc it steers along: the circle through the robot and the goal point that leaves the robot going the way it faces.
      const face = f.dir > 0 ? f.heading : f.heading + Math.PI;
      const k = f.curvature;
      const angle = 2 * Math.atan2(f.lx, Math.max(1e-6, f.ly));
      const total = Math.abs(k) < 1e-5 ? Math.hypot(f.lx, f.ly) : angle / k;
      const pos = lines.arcGeometry.getAttribute('position') as BufferAttribute;
      const al = lines.arcGeometry.getAttribute('along') as BufferAttribute;
      const [fx, fy, lx, ly] = [Math.cos(face), Math.sin(face), -Math.sin(face), Math.cos(face)];
      for (let i = 0; i < lines.N; i++) {
        const u = (total * i) / (lines.N - 1);
        const [a, b] = Math.abs(k) < 1e-5 ? [u, 0] : [Math.sin(k * u) / k, (1 - Math.cos(k * u)) / k];
        const [px, py] = [f.x + fx * a + lx * b, f.y + fy * a + ly * b];
        const [tx, ty] = [Math.cos(k * u) * fx + Math.sin(k * u) * lx, Math.cos(k * u) * fy + Math.sin(k * u) * ly];
        for (const [j, side] of [[0, 1], [1, -1]] as const) {
          pos.setXYZ(i * 2 + j, px - ty * side * 0.45, 0.22, -(py + tx * side * 0.45));
          al.setX(i * 2 + j, u);
        }
      }
      pos.needsUpdate = al.needsUpdate = true;
      lines.arcGeometry.computeBoundingSphere();
    }

    // Handles on the waypoints that can be dragged, when nothing is moving or one is held.
    let h = 0;
    const calm = !run.playing || run.drag !== null;
    run.legs.forEach((leg, li) =>
      leg.points.forEach((p, pi) => {
        if (pi === 0 || pi === leg.points.length - 1 || h >= handles.length) return;
        const m = handles[h++];
        const held = (run.drag && run.drag[0] === li && run.drag[1] === pi) || (run.hover && run.hover[0] === li && run.hover[1] === pi);
        m.visible = true;
        m.position.set(p[0], 0.2, -p[1]);
        m.scale.setScalar(held ? 1.5 : calm ? 1 : 0.7);
      }),
    );
    for (; h < handles.length; h++) handles[h].visible = false;
    lines.handle.opacity = calm ? 0.9 : 0.45;

    // Where the quiet labels go on screen.
    const cam = motion.camera as PerspectiveCamera;
    if (cam && pursuitLike) {
      const project = (x: number, y: number, hh: number) => {
        tmp.v.set(x, hh, -y);
        inner.current!.localToWorld(tmp.v).project(cam);
        return { x: ((tmp.v.x + 1) / 2) * size.width, y: ((1 - tmp.v.y) / 2) * size.height };
      };
      const b = work.beats;
      const i = beatAt(b, run.t);
      const teach = run.mode !== 'naive' && i >= 3 && i <= 5 ? 1 : 0;
      // The circle's label goes on the far side from the goal point, so the two never meet.
      const [ax, ay] = [f.x - f.gx, f.y - f.gy];
      const away = Math.hypot(ax, ay) || 1;
      const c = project(f.x + (ax / away) * run.lookahead, f.y + (ay / away) * run.lookahead, 0);
      const d = project(f.gx, f.gy, PIN + 1.5);
      run.marks = [
        { ...c, show: teach },
        { ...d, show: teach },
      ];
    } else run.marks = [];

    // The key light follows the field.
    const l = lamp.current;
    if (l) {
      l.shadow.mapSize.setScalar(pace.level > 0 || small ? 1024 : 2048);
      l.intensity = 4.2 * rise;
    }
  }, -1);

  return (
    <group ref={root} visible={false} position={ORIGIN} scale={INCH}>
      <group ref={inner}>
        {parts && (
          <>
            <primitive object={parts.floorish} />
            {parts.goals.map((o, k) => <primitive key={k} object={o} />)}
            <primitive object={parts.redMesh} />
            <primitive object={parts.blueMesh} />
            <primitive object={parts.robot} />
            <primitive object={parts.ghost} />
            <primitive object={parts.ghostGoal} />
            <primitive object={disc} />
            <primitive object={ringLine} />
            <primitive object={arcMesh} />
            <primitive object={halo} />
            <primitive object={dot} />
            <primitive object={pin} />
            {handles.map((m, k) => <primitive key={k} object={m} />)}
          </>
        )}
        <spotLight
          ref={lamp}
          position={[22, 160, 46]}
          angle={0.5}
          penumbra={0.85}
          decay={0}
          intensity={0}
          color="#ffe7cc"
          castShadow
          shadow-bias={-0.0003}
          shadow-normalBias={0.02}
          shadow-radius={4}
          onUpdate={(l) => {
            l.target.position.set(38, 0, -12);
            l.parent?.add(l.target);
          }}
        />
      </group>
    </group>
  );
}
