import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, type DirectionalLight, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, MathUtils,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, type Texture, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { exhibits } from '../../content/exhibits';
import { warm } from '../../gallery/Exhibits';
import { get, motion, step } from '../../gallery/state';
import { FLOOR, noise } from '../../gallery/stone';
import { drive, restart } from './drive';
import { CAR, type Colour, ellipse, HALF, type Line, MAX_CONES, SENSOR } from './sim';

const INDEX = exhibits.findIndex((e) => e.slug === 'formula-slug');
/** The track is a 1:8 model on the gallery floor, out to the right of the wall, where the gallery's camera never looks. */
export const SCALE = 1 / 8;
const ORIGIN = new Vector3(12, FLOOR + 0.04, 8.2);
/** The model's plate is this thick, in track metres; its top is the ground the car drives on. */
const PLATE = 0.32;
/** Outlines, paths and the sensor's reach are drawn on their own layer, which the floor's reflection leaves out. */
const OVERLAY = 5;
/** Real-world cone colours, and the lighter tone their outlines take so they read over the solid cones. */
const CONE = ['#1d4fc4', '#f2c200', '#ff6a10'];
const OUTLINE = ['#8db8ff', '#ffe36b', '#ffb070'];
const BONE = '#efe9dd';
/** Car #96's web model is built at 0.47 of full size, its middle 1.24 m ahead of the rear axle, facing +z. */
const MODEL = { scale: 0.47, middle: 1.24 };

const { smoothstep, lerp } = MathUtils;
const up = new Vector3(0, 1, 0);
const look = new Matrix4();
const [m4, q4, v3, s3] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3()];
const [eye, aim, middle, at, back, chaseEye, chaseAim] = Array.from({ length: 7 }, () => new Vector3());
const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** A traffic cone, in metres, with its stripes: one white band on the small ones, two on the big orange ones. */
function coneGeometry(body: string, stripe: string, big: boolean) {
  const [w, h] = big ? [0.285, 0.505] : [0.228, 0.325];
  const base = new BoxGeometry(w, 0.025, w).toNonIndexed().translate(0, 0.0125, 0);
  const rows = 8;
  const shell = new CylinderGeometry(w * 0.1, w * 0.38, h - 0.025, 18, rows, true).toNonIndexed().translate(0, 0.025 + (h - 0.025) / 2, 0);
  base.deleteAttribute('uv');
  shell.deleteAttribute('uv');
  const g = mergeGeometries([base, shell])!;
  const pos = g.getAttribute('position');
  const colour = new Float32Array(pos.count * 3);
  const [a, b] = [new Color(body), new Color(stripe)];
  const bands = big ? [2, 5] : [4];
  for (let t = 0; t < pos.count; t += 3) {
    const y = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const row = Math.floor(((y - 0.025) / (h - 0.025)) * rows);
    const c = y > 0.026 && bands.includes(row) ? b : a;
    for (let k = 0; k < 3; k++) colour.set([c.r, c.g, c.b], (t + k) * 3);
  }
  g.setAttribute('color', new BufferAttribute(colour, 3));
  return g;
}

/** A flat strip along a closed line, `half` either side of it, `lift` above the ground. Each point carries how far along it is. */
function strip(x: number[], y: number[], half: number, lift: number, closed = true) {
  const n = x.length;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const along = new Float32Array((n + 1) * 2);
  let s = 0;
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    const [a, b] = [(i - 1 + n) % n, (i + 1) % n];
    const h = Math.atan2(y[b] - y[a], x[b] - x[a]);
    const [nx, ny] = [-Math.sin(h), Math.cos(h)];
    if (k > 0) s += Math.hypot(x[i] - x[(i - 1 + n) % n], y[i] - y[(i - 1 + n) % n]);
    pos.set([x[i] + nx * half, lift, -(y[i] + ny * half), x[i] - nx * half, lift, -(y[i] - ny * half)], k * 6);
    along.set([s, s], k * 2);
  }
  const index: number[] = [];
  for (let k = 0; k < (closed ? n : n - 1); k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('along', new BufferAttribute(along, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return { geometry: g, length: s };
}

/** Rings drawn a steady two pixels wide however large they are, with a faint fill: what the car thinks, and how unsure it is. */
function rings(count: number, fill: number) {
  const material = new ShaderMaterial({
    uniforms: { uFill: { value: fill } },
    vertexShader: /* glsl */ `
attribute float aShow;
varying vec2 vAt;
varying vec3 vColour;
varying float vShow;
void main() {
  vAt = position.xz;
  vColour = instanceColor;
  vShow = aShow;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uFill;
varying vec2 vAt;
varying vec3 vColour;
varying float vShow;
void main() {
  float r = length(vAt);
  float inside = (1.0 - r) / max(fwidth(r), 1e-5);
  float ring = clamp(inside + 0.5, 0.0, 1.0) * (1.0 - clamp(inside - 1.6, 0.0, 1.0));
  float a = max(ring, uFill * step(0.0, inside)) * vShow;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColour, a);
}`,
    transparent: true, depthWrite: false,
  });
  const mesh = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material, count);
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.geometry.setAttribute('aShow', new InstancedBufferAttribute(new Float32Array(count), 1));
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  return mesh;
}

/** The car's outline where the car thinks it is: its footprint, with an arrowhead at the nose. */
function footprint() {
  const length = CAR.wheelbase + CAR.front + CAR.rear;
  const material = new ShaderMaterial({
    uniforms: { uHalf: { value: [length / 2, CAR.half] }, uShow: { value: 1 }, uColour: { value: new Color(BONE) } },
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = vec2(position.x, -position.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec2 uHalf;
uniform float uShow;
uniform vec3 uColour;
varying vec2 vAt;
void main() {
  vec2 q = abs(vAt) - uHalf + 0.28;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.28;
  float inside = -d / max(fwidth(d), 1e-5);
  float ring = clamp(inside + 0.5, 0.0, 1.0) * (1.0 - clamp(inside - 1.6, 0.0, 1.0));
  // An arrowhead toward the nose, so the outline says which way the car thinks it is facing.
  float tip = uHalf.x - 0.25 - vAt.x;
  float arrow = step(0.0, tip) * step(abs(vAt.y), tip * 0.8) * step(tip, 0.7);
  float a = max(ring, max(arrow * 0.3, step(0.0, inside) * 0.03)) * uShow;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColour, a);
}`,
    transparent: true, depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(length + 0.3, CAR.half * 2 + 0.3).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 13;
  return mesh;
}

/** The racing line: a fine dashed ribbon, as a plan is drawn, revealed along its length when it is first made. */
function dashed(line: Line) {
  const { geometry, length } = strip(line.x, line.y, 0.06, 0.02);
  const material = new ShaderMaterial({
    uniforms: { uReveal: { value: 0 }, uLength: { value: length }, uColour: { value: new Color(BONE) }, uShow: { value: 1 } },
    vertexShader: /* glsl */ `
attribute float along;
varying float vAlong;
void main() {
  vAlong = along;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uReveal, uLength, uShow;
uniform vec3 uColour;
varying float vAlong;
void main() {
  if (vAlong > uReveal * uLength) discard;
  float dash = step(fract(vAlong / 1.4), 0.62);
  gl_FragColor = vec4(uColour, (0.2 + 0.5 * dash) * uShow);
}`,
    transparent: true, depthWrite: false, side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 11;
  return mesh;
}

/** Fine grain for the asphalt, and the plate's stone, so neither reads as flat plastic. */
function grained(colour: string, roughness: number, env: Texture, scale: number) {
  const m = new MeshStandardMaterial({ color: colour, roughness, metalness: 0, envMap: env, envMapIntensity: 0.35 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGrain;\n${noise}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float grain = noise(vGrain.xz * ${scale.toFixed(1)}) * 0.6 + noise(vGrain.xz * ${(scale * 7.3).toFixed(1)}) * 0.4;
diffuseColor.rgb *= 0.82 + 0.3 * grain;`,
      );
  };
  return m;
}

export function Drive({ env, nodes }: { env: Texture; nodes: Record<string, Object3D> }) {
  const root = useRef<Group>(null);
  const light = useRef<DirectionalLight>(null);
  const { camera, size } = useThree();

  const parts = useMemo(() => {
    const track = drive.run.track;
    const xs = track.cones.map((c) => c.x);
    const ys = track.cones.map((c) => c.y);
    const box = { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
    const centre = [(box.x[0] + box.x[1]) / 2, (box.y[0] + box.y[1]) / 2];

    // The plate, the asphalt and the start line.
    const margin = 5;
    const plate = new Mesh(
      new RoundedBoxGeometry(box.x[1] - box.x[0] + 2 * margin, PLATE, box.y[1] - box.y[0] + 2 * margin, 4, 0.3).translate(centre[0], -PLATE / 2, -centre[1]),
      grained('#0c0d0f', 0.6, env, 0.9),
    );
    const asphalt = new Mesh(strip(track.centre.x, track.centre.y, HALF + 0.9, 0.004).geometry, grained('#202226', 0.9, env, 2.4));
    const line = new Mesh(new BoxGeometry(0.3, 0.006, (HALF + 0.9) * 2).translate(0, 0.004, 0), new MeshStandardMaterial({ color: '#d8d4ca', roughness: 0.7 }));
    for (const m of [plate, asphalt, line]) m.receiveShadow = true;

    // The real cones, by colour.
    const cones = ([0, 1, 2] as Colour[]).map((c) => {
      const mine = track.cones.filter((k) => k.colour === c);
      const mesh = new InstancedMesh(
        coneGeometry(CONE[c], c === 1 ? '#161616' : '#f3f1ea', c === 2),
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMap: env, envMapIntensity: 0.6 }),
        mine.length,
      );
      mine.forEach((k, i) => mesh.setMatrixAt(i, m4.makeTranslation(k.x, 0, -k.y)));
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });

    // Car #96, its own copy of the gallery's model.
    const car = new Group();
    const body = nodes.fs96.clone(true);
    body.position.set(0, 0, MODEL.middle * MODEL.scale);
    body.rotation.set(0, 0, 0);
    body.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const m = (mesh.material as MeshStandardMaterial).clone();
      m.envMap = env;
      m.envMapIntensity = 0.9;
      mesh.material = m;
      mesh.castShadow = mesh.receiveShadow = true;
    });
    const model = new Group();
    model.add(body);
    model.scale.setScalar(1 / MODEL.scale);
    model.rotation.y = Math.PI / 2;
    car.add(model);

    // What the car thinks: its cones, its own outline and uncertainty, its path, and how far it sees.
    const marks = rings(MAX_CONES, 0.05);
    const pose = rings(2, 0.06);
    const outline = footprint();
    const reach = new Mesh(
      new RingGeometry(0.6, SENSOR.range, 40, 1, -SENSOR.fov, SENSOR.fov * 2).rotateX(-Math.PI / 2).translate(0, 0.015, 0),
      new MeshBasicMaterial({ color: BONE, transparent: true, opacity: 0.02, depthWrite: false }),
    );
    reach.renderOrder = 10;
    const pathMaterial = new LineMaterial({ color: BONE, linewidth: 1.5, transparent: true, opacity: 0.55, depthWrite: false });
    const path = new Line2(new LineGeometry(), pathMaterial);
    path.renderOrder = 11;
    const moveMaterial = new LineMaterial({ color: BONE, linewidth: 1.5, transparent: true, opacity: 0, depthWrite: false });
    const moved = new LineSegments2(new LineSegmentsGeometry(), moveMaterial);
    moved.renderOrder = 14;
    for (const o of [marks, pose, outline, reach, path, moved]) o.layers.set(OVERLAY);
    // How much floor the whole model covers, in world units, for framing it.
    const extent = [(box.x[1] - box.x[0] + 2 * margin) * SCALE, (box.y[1] - box.y[0] + 2 * margin) * SCALE];
    return { track, centre, extent, plate, asphalt, line, cones, car, marks, pose, outline, reach, path, pathMaterial, moved, moveMaterial };
  }, [env, nodes]);

  useEffect(() => void camera.layers.enable(OVERLAY), [camera]);

  const work = useMemo(
    () => ({ version: -1, events: 0, landed: 0, follow: 0, chase: new Vector3(), chaseAim: new Vector3(), fresh: true, drawn: 0, racing: null as Mesh | null, built: 0, path: 0, colour: new Color() }),
    [],
  );
  const lineGroup = useRef<Group>(null);

  /** Track metres to the world: x along the start straight, y to its left, h up. */
  const toWorld = (x: number, y: number, h: number, out: Vector3) =>
    out.set(ORIGIN.x + (x - parts.centre[0]) * SCALE, ORIGIN.y + h * SCALE, ORIGIN.z - (y - parts.centre[1]) * SCALE);

  // Before the rig, so the camera it reads is this frame's.
  useFrame((_, delta) => {
    const dt = step(delta);
    const open = get().open === 'formula-slug';
    // Leaving the world starts the run again next time.
    if (!open && motion.t === 0 && (drive.run.t > 0 || work.landed > 0)) (restart(), (work.landed = 0));
    if (work.version !== drive.version) {
      work.version = drive.version;
      [work.events, work.drawn, work.built, work.path, work.fresh] = [0, 0, 0, 0, true];
      if (work.racing) (lineGroup.current?.remove(work.racing), work.racing.geometry.dispose(), (work.racing = null));
    }
    const run = drive.run;
    work.landed = open && motion.t > 0.999 ? work.landed + dt : open ? 0 : work.landed;
    if (open && work.landed > 0.8 && drive.playing) run.advance(dt * drive.speed);
    // Lap 3 is watched from behind the car; lap 4 goes back to the whole track. The button can change it in between.
    while (work.events < run.events.length) {
      const e = run.events[work.events++];
      if (e.kind === 'lap' && e.lap === 3) drive.follow = true;
      if (e.kind === 'lap' && e.lap === 4) drive.follow = false;
    }

    // ---- the camera: the whole track from above, or riding behind the car
    const { car, ekf } = run;
    const still = motion.still;
    toWorld(parts.centre[0], parts.centre[1], 0, middle);
    toWorld(car.x, car.y, 0, at);
    const tall = innerWidth / innerHeight < 1.15;
    const aspect = innerWidth / innerHeight;
    const fov = 30;
    const tan = Math.tan(MathUtils.degToRad(fov / 2));
    const span = parts.extent;
    // Fit the track into the part of the screen beside the panel (wide) or above it (tall, where the rig zooms out by half).
    const room = tall ? [aspect * 2, 2 * 0.55] : [aspect * (1 - Math.min(420, innerWidth * 0.4) / innerWidth), 0.9];
    const far = tall ? (span[0] * 1.15) / (2 * tan * room[0]) : Math.max(span[0] / (2 * tan * room[0]), (span[1] * 0.82) / (2 * tan * room[1])) * 1.1;
    aim.copy(middle).lerp(at, 0.12);
    // On a tall screen the headline takes the top of the picture, so the track is seen more from above and sits lower.
    if (tall) aim.z -= span[1] * 0.36;
    const [rise, turn] = tall ? [1.12, -0.06] : [0.98, -0.12];
    eye.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)).multiplyScalar(far).add(aim);
    // Behind the car: about 6.4 m back and 3.7 m up, looking a little ahead of it.
    back.set(-Math.cos(car.th), 0, Math.sin(car.th));
    chaseEye.copy(at).addScaledVector(back, 0.8).addScaledVector(up, 0.46);
    chaseAim.copy(at).addScaledVector(back, tall ? -0.75 : -0.38).addScaledVector(up, -0.02);
    const k = still || work.fresh ? 1 : approach(5, dt);
    work.chase.lerp(chaseEye, k);
    work.chaseAim.lerp(chaseAim, k);
    work.fresh = false;
    work.follow = still ? (drive.follow ? 1 : 0) : work.follow + ((drive.follow ? 1 : 0) - work.follow) * approach(2.6, dt);
    const f = smoothstep(work.follow, 0, 1);
    const view = drive.view;
    view.pos.lerpVectors(eye, work.chase, f);
    aim.lerp(work.chaseAim, f);
    view.quat.setFromRotationMatrix(look.lookAt(view.pos, aim, up));
    // The rig zooms a tall screen out by half, so the chase takes a longer lens there to keep the car as large.
    view.fov = lerp(fov, tall ? 24 : 40, f);

    // ---- show the model only around this world
    const near = motion.subject === INDEX;
    const here = near ? smoothstep(motion.t, 0.55, 1) : 0;
    if (!root.current) return;
    root.current.visible = here > 0.001 || warm.studio;
    if (light.current) {
      light.current.intensity = here * 1.35;
      light.current.shadow.autoUpdate = here > 0.001;
    }
    if (!root.current.visible) return;

    // ---- the real car
    parts.car.position.set(car.x, 0, -car.y);
    parts.car.rotation.y = car.th;

    // ---- what the car thinks
    const [ex, ey, eth] = [ekf.mu[0], ekf.mu[1], ekf.mu[2]];
    const centre = (CAR.wheelbase + CAR.front - CAR.rear) / 2;
    parts.outline.position.set(ex + centre * Math.cos(eth), 0.03, -(ey + centre * Math.sin(eth)));
    parts.outline.rotation.y = eth;
    const ring = parts.pose;
    const e = ellipse(ekf.cov(-1));
    ring.setMatrixAt(0, m4.compose(v3.set(ex, 0.03, -ey), q4.setFromAxisAngle(up, e.angle), s3.set(Math.max(e.a, 0.12), 1, Math.max(e.b, 0.12))));
    ring.setColorAt(0, work.colour.set(BONE));
    (ring.geometry.getAttribute('aShow') as InstancedBufferAttribute).setX(0, 0.9);
    // The loop closing: a ring sweeps out across the whole map from the car as every cone is corrected at once.
    const since = run.loopFrom ? run.t - run.loopFrom.t : -1;
    const sweep = since >= 0 && since < 2.2 ? since / 2.2 : -1;
    ring.count = sweep >= 0 ? 2 : 1;
    if (sweep >= 0) {
      const r = 2 + 70 * smoothstep(sweep, 0, 1);
      ring.setMatrixAt(1, m4.compose(v3.set(ex, 0.03, -ey), q4.identity(), s3.set(r, 1, r)));
      ring.setColorAt(1, work.colour.set(BONE));
      (ring.geometry.getAttribute('aShow') as InstancedBufferAttribute).setX(1, 0.85 * (1 - sweep));
    }
    ring.instanceMatrix.needsUpdate = true;
    ring.instanceColor!.needsUpdate = true;
    ring.geometry.getAttribute('aShow').needsUpdate = true;

    // Each mapped cone: an outline where the car thinks it is, as large as its 95% ellipse, brighter while it is being seen.
    const marks = parts.marks;
    const show = marks.geometry.getAttribute('aShow') as InstancedBufferAttribute;
    for (let j = 0; j < ekf.n; j++) {
      const c = ellipse(ekf.cov(j));
      marks.setMatrixAt(j, m4.compose(v3.set(ekf.mu[3 + 2 * j], 0.02, -ekf.mu[4 + 2 * j]), q4.setFromAxisAngle(up, c.angle), s3.set(Math.max(c.a, 0.38), 1, Math.max(c.b, 0.38))));
      marks.setColorAt(j, work.colour.set(OUTLINE[ekf.colour[j]]));
      show.setX(j, run.t - run.lastSeen[j] < 0.25 ? 1 : 0.62);
    }
    marks.count = ekf.n;
    marks.instanceMatrix.needsUpdate = true;
    marks.instanceColor!.needsUpdate = true;
    show.needsUpdate = true;

    // How far it sees, while it is mapping.
    const mapping = run.phase === 'grid' || run.phase === 'mapping';
    parts.reach.visible = mapping;
    parts.reach.position.set(car.x, 0, -car.y);
    parts.reach.rotation.y = car.th;

    // Lap 1's path as the car believed it, redrawn a few times a second; gone once it races.
    const est = run.estPath;
    parts.path.visible = mapping && est.x.length > 1;
    if (parts.path.visible && est.x.length !== work.path && (est.x.length - work.path > 2 || run.loopFrom)) {
      work.path = est.x.length;
      const flat: number[] = [];
      for (let i = 0; i < est.x.length; i++) flat.push(est.x[i], 0.03, -est.y[i]);
      parts.path.geometry.dispose();
      parts.path.geometry = new LineGeometry().setPositions(flat);
    }
    parts.pathMaterial.resolution.set(size.width, size.height);

    // The loop closing: a line from where each cone was believed to be to where it is now, fading over a few seconds.
    const from = run.loopFrom;
    const fade = from ? 1 - smoothstep(run.t - from.t, 3, 7) : 0;
    parts.moved.visible = fade > 0.01;
    parts.moveMaterial.opacity = 0.9 * fade;
    parts.moveMaterial.resolution.set(size.width, size.height);
    if (from && parts.moved.visible) {
      const flat: number[] = [];
      for (let j = 0; j < from.count; j++) flat.push(from.before[3 + 2 * j], 0.04, -from.before[4 + 2 * j], ekf.mu[3 + 2 * j], 0.04, -ekf.mu[4 + 2 * j]);
      parts.moved.geometry.dispose();
      parts.moved.geometry = new LineSegmentsGeometry().setPositions(flat);
    }

    // The racing line, drawn along its length over a second and a half (real time, so it shows even when paused) once it is planned.
    if (run.line && !work.racing && lineGroup.current) {
      work.racing = dashed(run.line);
      work.racing.layers.set(OVERLAY);
      work.built = performance.now() / 1000;
      lineGroup.current.add(work.racing);
    }
    if (work.racing) (work.racing.material as ShaderMaterial).uniforms.uReveal.value = still ? 1 : smoothstep(performance.now() / 1000 - work.built, 0, 1.6);
  }, -3);

  return (
    <>
      <directionalLight
        ref={light}
        position={[ORIGIN.x - 3.5, ORIGIN.y + 7, ORIGIN.z + 3]}
        intensity={0}
        color="#f6f3ec"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.01}
        shadow-radius={3}
        shadow-camera-left={-5.5}
        shadow-camera-right={5.5}
        shadow-camera-top={4.5}
        shadow-camera-bottom={-4.5}
        shadow-camera-near={1}
        shadow-camera-far={16}
        onUpdate={(l) => {
          l.target.position.copy(ORIGIN);
          l.target.updateMatrixWorld();
        }}
      />
      <group ref={root} position={ORIGIN} scale={SCALE} visible={false}>
        {/* Track metres: x along the start straight, y to its left (so -z here), centred on the plate. */}
        <group position={[-parts.centre[0], 0, parts.centre[1]]}>
          <primitive object={parts.plate} />
          <primitive object={parts.asphalt} />
          <primitive object={parts.line} />
          {parts.cones.map((c, i) => <primitive key={i} object={c} />)}
          <primitive object={parts.car} />
          <group ref={lineGroup} />
          <primitive object={parts.reach} />
          <primitive object={parts.path} />
          <primitive object={parts.moved} />
          <primitive object={parts.marks} />
          <primitive object={parts.pose} />
          <primitive object={parts.outline} />
        </group>
      </group>
    </>
  );
}
