import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, Color, CylinderGeometry, type Group, InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  type Object3D, type PerspectiveCamera, Quaternion, Raycaster, type Texture, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { warm } from '../../gallery/Exhibits';
import { get, isTall, motion, step } from '../../gallery/state';
import { noise } from '../../gallery/stone';
import { boardToCube, type Cube, FACES, type Face, pose, press, takeApart } from './cube';
import { MUD, WALL } from './maze';
import { advance, race, restart } from './race';

const { smoothstep } = MathUtils;
const smooth = (a: number, b: number, v: number) => smoothstep(v, a, b);
/** The boards lean back from upright so they face the viewer and the sky a little, like a page on a lectern. */
const LEAN = MathUtils.degToRad(30);
const FACING = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2 - LEAN);
/** The cube turns over on its way down, so its base faces the viewer. */
const OVER = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
/** A board's margin, inside its gold rim, as a share of its width; how tall walls stand, as a share of a square. */
const [MARGIN, TALL] = [0.045, 0.78];
/** The gap between the two boards, as a share of one. */
const GAP = 0.13;
const MOST = 16 * 16;
/** The cube opens over this many seconds, and folds shut again much faster. */
const [OPENING, SHUTTING] = [3.3, 0.85];
/** Glows, in the scene's linear light: above about 3 the bloom picks them up. */
const GLOW = {
  start: new Color(0.62, 0.82, 1).multiplyScalar(9),
  exit: new Color(1, 0.74, 0.34).multiplyScalar(11),
  route: new Color(1, 0.4, 0.16).multiplyScalar(7),
  best: new Color(1, 0.48, 0.2).multiplyScalar(5),
  path: new Color(1, 0.8, 0.42).multiplyScalar(9),
  heat: new Color(1, 0.25, 0.04).multiplyScalar(0.5),
  done: new Color(0.018, 0.05, 0.1),
  wave: new Color(0.14, 0.3, 0.55),
  hover: new Color(0.93, 0.9, 0.84).multiplyScalar(1.6),
};

/** Tiles and mud read a glow for each square, laid on top of how they are lit. */
function glowing(m: MeshStandardMaterial, key: string, mud = false) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;\nvarying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvSpot = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGlow;\nvarying vec3 vSpot;\n${noise}`)
      .replace(
        '#include <roughnessmap_fragment>',
        mud
          ? `#include <roughnessmap_fragment>
// Wet mud: pooled and glossy in places, dull and lumpy in others.
float wet = noise(vSpot.xy * 61.0 + vSpot.z * 37.0) * 0.6 + noise(vSpot.zy * 140.0 + vSpot.x * 90.0) * 0.4;
roughnessFactor = mix(0.12, 0.7, smoothstep(0.35, 0.75, wet));
diffuseColor.rgb *= mix(0.9, 0.38, wet);`
          : `#include <roughnessmap_fragment>
roughnessFactor *= 0.82 + 0.36 * noise(vSpot.xy * 90.0 + vSpot.z * 70.0);`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;');
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** A board's squares: where square k's middle is, in the board's own coordinates, and how wide a square is. */
const sizeOf = (n: number) => (1 - 2 * MARGIN) / n;
const across = (n: number, k: number) => -0.5 + MARGIN + ((k % n) + 0.5) * sizeOf(n);
const along = (n: number, k: number) => 0.5 - MARGIN - (Math.floor(k / n) + 0.5) * sizeOf(n);

interface Board {
  group: Group;
  tiles: InstancedMesh;
  walls: InstancedMesh;
  mud: InstancedMesh;
  trail: InstancedMesh;
  rim: InstancedMesh;
  ends: Mesh[];
  hover: Mesh;
  glow: InstancedBufferAttribute[];
}

/** Everything the scene builds once. */
function build(env: Texture) {
  const tile = glowing(new MeshStandardMaterial({ color: '#0d0e10', metalness: 0.3, roughness: 0.5, envMap: env, envMapIntensity: 0.35 }), 'usaco-tile');
  const mud = glowing(new MeshStandardMaterial({ color: '#3a2412', metalness: 0, roughness: 0.3, envMap: env, envMapIntensity: 0.5 }), 'usaco-mud', true);
  // The cube's gold, toned for broad flat walls that face the lamp rather than a small object turning in the dark.
  const gold = new MeshStandardMaterial({ color: new Color(0.86, 0.55, 0.16), metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 0.75 });
  const trail = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const cube = new BoxGeometry(1, 1, 1);
  const block = new RoundedBoxGeometry(1, 1, 1, 3, 0.12);
  // The cube's gold reads colour from its corners, so these carry plain white ones.
  for (const g of [block, cube]) g.setAttribute('color', new InstancedBufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  const boards: Board[] = [0, 1].map(() => {
    const glow = [0, 1].map(() => new InstancedBufferAttribute(new Float32Array(MOST * 3), 3));
    const tileGeo = new BoxGeometry(1, 1, 1);
    tileGeo.setAttribute('aGlow', glow[0]);
    const mudGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.2);
    mudGeo.setAttribute('aGlow', glow[1]);
    const make = (geo: BoxGeometry, m: MeshStandardMaterial | MeshBasicMaterial, count: number, shadows: boolean) => {
      const mesh = new InstancedMesh(geo, m, count);
      mesh.castShadow = mesh.receiveShadow = shadows;
      mesh.frustumCulled = false;
      return mesh;
    };
    const tiles = make(tileGeo, tile, MOST, true);
    const walls = make(block, gold, MOST, true);
    const muds = make(mudGeo, mud, MOST, true);
    const trailMesh = make(cube, trail, MOST, false);
    trailMesh.instanceColor = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
    const rim = make(block, gold, 4, true);
    const ends = [GLOW.start, GLOW.exit].map((c) => new Mesh(new CylinderGeometry(0.5, 0.5, 1, 32), new MeshBasicMaterial({ color: c, toneMapped: false })));
    const hover = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: GLOW.hover, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));
    return { group: null as unknown as Group, tiles, walls, mud: muds, trail: trailMesh, rim, ends, hover, glow };
  });
  return { tile, mud, gold, trail, boards };
}

/** What the scene keeps between frames. */
const work = {
  m: new Matrix4(),
  q: new Quaternion(),
  p: new Vector3(),
  s: new Vector3(),
  dummy: new Matrix4(),
  ray: new Raycaster(),
  ndc: new Vector2(),
  v: new Vector3(),
  w: new Vector3(),
  /** The board layout: middle, width of a board, and whether it has been worked out yet. */
  at: new Vector3(0, 0.9, 10.5),
  size: 0.9,
  placed: false,
  /** How far each square's wall and mud have risen. */
  wall: new Float32Array(MOST),
  mud: new Float32Array(MOST),
  route: [] as number[],
  path: [] as number[],
  pathAt: -1,
  /** The matrices the cube's journey runs between. */
  from: new Matrix4(),
  to: new Matrix4(),
  boardFrom: [new Matrix4(), new Matrix4()],
  boardTo: [new Matrix4(), new Matrix4()],
  inverse: [new Matrix4(), new Matrix4()],
  toCube: new Matrix4(),
  fromCube: new Matrix4(),
  flat: new Matrix4(),
  /** Where the cube stood when the boards were laid out, to carry them with it when it leaves. */
  anchor: new Matrix4(),
  unanchor: new Matrix4(),
  carry: new Matrix4(),
  /** Where each square comes in closest first's order. */
  rank: new Int32Array(MOST),
};
const [pa, pb, qa, qb, sa, sb] = [new Vector3(), new Vector3(), new Quaternion(), new Quaternion(), new Vector3(), new Vector3()];
/** Eases between two placements, moving, turning and scaling together. */
function blend(out: Matrix4, a: Matrix4, b: Matrix4, t: number) {
  a.decompose(pa, qa, sa);
  b.decompose(pb, qb, sb);
  return out.compose(pa.lerp(pb, t), qa.slerp(qb, t), sa.lerp(sb, t));
}
const right = new Vector3(1, 0, 0);
const facing = new Vector3(0, 1, 0).applyQuaternion(FACING);
const near = new Vector3(0, 0, 1).applyQuaternion(FACING);

/**
 * Where the two boards go: side by side, leaning back, as large as fits the part of the screen the page leaves free, at
 * about the depth the cube arrives at.
 */
function place(cam: PerspectiveCamera, w: number, h: number) {
  const f = race.frame;
  if (!f || f.r - f.l < 40 || f.b - f.t < 40) return false;
  const depth = isTall(w, h) ? 7.4 : 10.5;
  const aim = (x: number, y: number) => {
    work.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    work.v.set(work.ndc.x, work.ndc.y, 0.5).unproject(cam).sub(cam.position).normalize();
    return work.w.copy(cam.position).addScaledVector(work.v, (depth - cam.position.z) / work.v.z);
  };
  const box = (centre: Vector3, size: number) => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const half = size * (1 + GAP / 2);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (const up of [0, 1]) {
          pa.copy(centre).addScaledVector(right, sx * half).addScaledVector(near, (sz * size) / 2).addScaledVector(facing, up * size * 0.06).project(cam);
          const [x, y] = [((pa.x + 1) / 2) * w, ((1 - pa.y) / 2) * h];
          [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        }
    return { x0, y0, x1, y1 };
  };
  const [cx, cy, fw, fh] = [(f.l + f.r) / 2, (f.t + f.b) / 2, f.r - f.l, f.b - f.t];
  let [tx, ty] = [cx, cy];
  const centre = new Vector3();
  let size = 1;
  for (let round = 0; round < 3; round++) {
    centre.copy(aim(tx, ty));
    let [lo, hi] = [0.05, 4];
    for (let i = 0; i < 24; i++) {
      const s = (lo + hi) / 2;
      const b = box(centre, s);
      if (b.x1 - b.x0 <= fw && b.y1 - b.y0 <= fh) lo = s;
      else hi = s;
    }
    size = lo;
    // Perspective puts the boxes' middle a little off where it was aimed: aim again to make up for it.
    const b = box(centre, size);
    [tx, ty] = [tx + cx - (b.x0 + b.x1) / 2, ty + cy - (b.y0 + b.y1) / 2];
  }
  work.at.copy(centre);
  work.size = size;
  return true;
}

/** Finds the cube on the shelf: the object named for the exhibit with the gold and the core in it. */
function findCube(root: Object3D) {
  let found: Object3D | null = null;
  root.traverse((o) => {
    if (found || o.name !== 'usaco') return;
    const names = o.children.map((c) => ((c as Mesh).material as { name?: string } | undefined)?.name);
    if (names.includes('gold') && names.includes('core')) found = o;
  });
  return found as Object3D | null;
}

export function Usaco({ env }: { env: Texture }) {
  const { scene, camera, size } = useThree();
  const parts = useMemo(() => build(env), [env]);
  const root = useRef<Group>(null);
  const boardRefs = useRef<(Group | null)[]>([]);
  const cubeRef = useRef<Cube | null>(null);
  const meshes = useRef<{ walls: Record<Face, Mesh | null>; plates: Record<Face, Mesh>; whole: Mesh } | null>(null);
  const replica = useRef<Group>(null);

  useEffect(() => () => {
    for (const b of parts.boards) for (const m of [b.tiles, b.walls, b.mud, b.trail, b.rim]) m.dispose();
  }, [parts]);

  // Which square of which board is under a point on the screen.
  useEffect(() => {
    race.pick = (x, y) => {
      if (race.open < 2) return null;
      work.ndc.set((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1);
      work.ray.setFromCamera(work.ndc, camera);
      const n = race.maze.n;
      const c = sizeOf(n);
      for (let i = 0; i < 2; i++) {
        const inv = work.inverse[i];
        const o = work.v.copy(work.ray.ray.origin).applyMatrix4(inv);
        const d = work.w.copy(work.ray.ray.direction).transformDirection(inv);
        // Aim at half the walls' height, so a wall is picked where it is seen.
        const t = (c * TALL * 0.5 - o.y) / d.y;
        if (!(t > 0)) continue;
        const [X, Z] = [o.x + d.x * t, o.z + d.z * t];
        const kx = Math.floor((X + 0.5 - MARGIN) / c);
        const kz = Math.floor((0.5 - MARGIN - Z) / c);
        if (kx >= 0 && kz >= 0 && kx < n && kz < n) return { board: i, cell: kz * n + kx };
      }
      return null;
    };
    return () => void (race.pick = null);
  }, [camera, size]);

  useFrame((_, delta) => {
    const dt = step(delta);
    const g = root.current;
    if (!g) return;
    const open = get().open === 'usaco';

    // ---- the cube: found once, then taken apart into faces that can swing
    if (!cubeRef.current) {
      const source = findCube(scene);
      const cube = source && takeApart(source);
      if (cube && replica.current) {
        cubeRef.current = cube;
        const make = (geo: Cube['whole'], m: Cube['gold']) => {
          const mesh = new Mesh(geo, m);
          mesh.matrixAutoUpdate = false;
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          replica.current!.add(mesh);
          return mesh;
        };
        meshes.current = {
          walls: Object.fromEntries(FACES.map((f) => [f, cube.walls[f] && make(cube.walls[f]!, cube.gold)])) as Record<Face, Mesh | null>,
          plates: Object.fromEntries(FACES.map((f) => [f, make(cube.plates[f], cube.core)])) as Record<Face, Mesh>,
          whole: make(cube.whole, cube.core),
        };
      }
    }
    const cube = cubeRef.current;

    // ---- how far open: it opens once the world has arrived and the scene is live, and folds shut on the way out
    const arrived = open && get().live && motion.t > 0.97;
    if (motion.still) race.open = arrived ? 2 : open ? race.open : 0;
    else if (arrived) race.open = Math.min(2, race.open + (dt * 2) / OPENING);
    // The boards fold back into a strip quickly, so they never hang over the gallery; then the cube closes on its way home.
    else if (!open) race.open = Math.max(0, race.open - (dt * (race.open > 1 ? 4 : 2)) / SHUTTING);
    const u = race.open;
    if (!open && u === 0 && race.phase !== 'intro') restart();
    if (u >= 2 && race.phase === 'intro') restart();
    if (open && u >= 2) advance(dt, motion.still);

    // Shown while open, and for the first frame, so its look is ready before anyone opens it.
    g.visible = u > 0 || warm.studio;
    if (cube) cube.source.visible = u <= 0;
    if (!g.visible) return;

    // ---- where the boards go, worked out while the camera is still
    if ((open && motion.t > 0.98) || !work.placed) work.placed = place(camera as PerspectiveCamera, size.width, size.height) || work.placed;
    const S = work.size;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      pa.copy(work.at).addScaledVector(right, side * S * (0.5 + GAP / 2));
      work.boardTo[i].compose(pa, FACING, sa.setScalar(S));
    }

    // ---- the cube's own journey: it turns over to face the viewer as its sides swing out
    const tip = smooth(0, 0.8, u);
    const sides = smooth(0.42, 1, u);
    const fold = smooth(0.5, 0.95, u);
    const away = smooth(1, 1.4, u);
    const toBoards = smooth(1.02, 1.72, u);
    const flat = smooth(1.05, 1.5, u);
    if (cube && meshes.current) {
      cube.source.updateWorldMatrix(true, false);
      const from = work.from.copy(cube.source.matrixWorld);
      from.decompose(pa, qa, sa);
      // On the way out, the boards ride with the cube back to its shelf, folding up as they go.
      if (open && motion.t > 0.98) work.anchor.copy(from);
      const carry = work.carry.copy(from).multiply(work.unanchor.copy(work.anchor).invert());
      if (!open) for (const b of work.boardTo) b.premultiply(carry);
      // Small enough that the opened strip of three faces fits where the two boards will go.
      const shrink = Math.min(1, (S * (2 + GAP)) / (6 * cube.h * sa.x));
      work.dummy.makeTranslation(0, -(cube.mid - cube.h), 0);
      const to = work.to.compose(work.at, qb.copy(FACING).multiply(OVER), sb.setScalar(sa.x * shrink)).multiply(work.dummy);
      if (!open) to.premultiply(carry);
      const now = blend(work.m, from, to, tip);
      const { walls, plates, whole } = meshes.current;
      whole.visible = sides <= 0;
      whole.matrix.copy(now);
      whole.matrixWorldNeedsUpdate = true;
      for (const f of FACES) {
        const plate = plates[f];
        const wall = walls[f];
        const side = f === 'px' || f === 'nx';
        plate.visible = sides > 0 && (side || away < 0.999);
        if (wall) wall.visible = side ? flat < 0.999 : away < 0.999;
        pose(work.dummy, cube, f, sides, fold, side ? 0 : away);
        if (side && u > 1) {
          // On its way to become a board: the board runs from where this face lies to where it goes, and carries it.
          const i = f === 'nx' ? 0 : 1;
          const toCube = boardToCube(work.toCube, cube, f);
          work.boardFrom[i].copy(to).multiply(toCube);
          blend(plate.matrix, work.boardFrom[i], work.boardTo[i], toBoards).multiply(work.fromCube.copy(toCube).invert()).multiply(work.dummy);
        } else plate.matrix.copy(now).multiply(work.dummy);
        plate.matrixWorldNeedsUpdate = true;
        if (wall) {
          wall.matrix.copy(plate.matrix);
          if (side) wall.matrix.multiply(press(work.flat, cube, f as 'px' | 'nx', flat));
          wall.matrixWorldNeedsUpdate = true;
        }
      }
    }

    // ---- the boards themselves
    const n = race.maze.n;
    const c = sizeOf(n);
    const cells = race.maze.cells;
    const span = 2 * n - 2;
    const rate = motion.still ? 1 : 1 - Math.exp(-dt * 14);
    for (let k = 0; k < n * n; k++) {
      work.wall[k] += ((cells[k] === WALL ? 1 : 0) - work.wall[k]) * rate;
      work.mud[k] += ((cells[k] === MUD ? 1 : 0) - work.mud[k]) * rate;
    }
    const smartDone = race.smart.finished;
    if (smartDone && work.pathAt < 0) work.pathAt = 0;
    if (!smartDone) work.pathAt = -1;
    else work.pathAt = motion.still ? 1 : Math.min(1, work.pathAt + dt / 0.8);
    const routeOf = (i: number) => {
      if (i === 1) return smartDone ? race.smart.path(work.path) : (work.path.length = 0, work.path);
      const v = race.naive;
      if (v.done) return work.route.splice(0, work.route.length, ...v.bestPath);
      return race.phase === 'racing' || race.phase === 'forward' ? v.route(work.route) : (work.route.length = 0, work.route);
    };
    const most = Math.log(1 + Math.max(race.naive.most, 30));

    parts.boards.forEach((b, i) => {
      const grp = boardRefs.current[i];
      if (!grp) return;
      grp.matrix.copy(cube && u > 1 ? blend(grp.matrix, work.boardFrom[i], work.boardTo[i], toBoards) : work.boardTo[i]);
      grp.matrixWorldNeedsUpdate = true;
      work.inverse[i].copy(grp.matrix).invert();
      grp.visible = u > 1.15 || warm.studio;
      if (!grp.visible) return;

      // Squares, walls and mud come up in a wave from the start, across to the exit.
      const m = work.m;
      for (let k = 0; k < MOST; k++) {
        if (k >= n * n) {
          m.makeScale(0, 0, 0);
          b.tiles.setMatrixAt(k, m);
          b.walls.setMatrixAt(k, m);
          b.mud.setMatrixAt(k, m);
          continue;
        }
        const wave = ((k % n) + Math.floor(k / n)) / Math.max(1, span);
        const show = warm.studio ? 1 : smooth(1.2 + wave * 0.3, 1.42 + wave * 0.3, u);
        const rise = warm.studio ? 1 : smooth(1.4 + wave * 0.35, 1.65 + wave * 0.35, u);
        const [x, z] = [across(n, k), along(n, k)];
        const th = c * 0.06 * show;
        m.makeScale(c * 0.9 * show, Math.max(th, 1e-4), c * 0.9 * show).setPosition(x, th / 2, z);
        b.tiles.setMatrixAt(k, m);
        const wh = c * TALL * work.wall[k] * rise;
        m.makeScale(c * 0.97, Math.max(wh, 1e-4), c * 0.97).setPosition(x, wh / 2, z);
        if (wh < 1e-4) m.makeScale(0, 0, 0);
        b.walls.setMatrixAt(k, m);
        const mh = c * 0.075 * work.mud[k] * show;
        m.makeScale(c * 0.94 * Math.min(1, work.mud[k] * 3), Math.max(mh, 1e-4), c * 0.94 * Math.min(1, work.mud[k] * 3)).setPosition(x, mh / 2, z);
        if (mh < 1e-4) m.makeScale(0, 0, 0);
        b.mud.setMatrixAt(k, m);
      }
      b.tiles.count = b.walls.count = b.mud.count = n * n;
      for (const mesh of [b.tiles, b.walls, b.mud]) mesh.instanceMatrix.needsUpdate = true;

      // The gold rim around the board rises with the walls.
      const rim = warm.studio ? 1 : smooth(1.38, 1.62, u);
      const rh = c * TALL * rim;
      const t = MARGIN * 0.7;
      const edge = 0.5 - t / 2;
      [[0, edge, 1, t], [0, -edge, 1, t], [edge, 0, t, 1 - 2 * t], [-edge, 0, t, 1 - 2 * t]].forEach(([x, z, sx, sz], r) => {
        m.makeScale(sx, Math.max(rh, 1e-4), sz).setPosition(x, rh / 2, z);
        b.rim.setMatrixAt(r, m);
      });
      b.rim.instanceMatrix.needsUpdate = true;

      // The start and the exit, lit.
      const lit = warm.studio ? 1 : smooth(1.68, 1.95, u);
      b.ends.forEach((e, j) => {
        const k = j === 0 ? 0 : n * n - 1;
        e.position.set(across(n, k), c * 0.08, along(n, k));
        e.scale.set(c * 0.5 * lit, c * 0.1 * lit + 1e-4, c * 0.5 * lit);
      });

      // Each square's glow: heat on the left, where squares are walked again and again; on the right, the squares made
      // final, brightest at the edge still growing.
      const glow = b.glow[0].array as Float32Array;
      const v = race.naive;
      const s = race.smart;
      const fresh = Math.max(4, n * 1.2);
      if (i === 1) for (let j = 0; j < s.steps; j++) work.rank[s.order[j]] = j;
      for (let k = 0; k < n * n; k++) {
        let [r, gg, bb] = [0, 0, 0];
        if (i === 0 && race.phase !== 'waiting' && race.phase !== 'intro') {
          // Raised to a power, so the most walked squares burn and the rest smoulder.
          const heat = (Math.log(1 + v.visits[k]) / most) ** 4;
          [r, gg, bb] = [GLOW.heat.r * heat, GLOW.heat.g * heat, GLOW.heat.b * heat];
        } else if (i === 1 && s.final[k]) {
          const at = work.rank[k];
          const edgeGlow = smartDone ? 0 : 1 - Math.min(1, (s.steps - 1 - at) / fresh);
          r = GLOW.done.r + GLOW.wave.r * edgeGlow;
          gg = GLOW.done.g + GLOW.wave.g * edgeGlow;
          bb = GLOW.done.b + GLOW.wave.b * edgeGlow;
        }
        glow.set([r, gg, bb], k * 3);
      }
      b.glow[0].needsUpdate = true;
      (b.glow[1].array as Float32Array).set(glow);
      b.glow[1].needsUpdate = true;

      // The route: the one being tried on the left, then its best; closest first's answer on the right, drawn out.
      const route = routeOf(i);
      const shown = i === 1 ? Math.floor((route.length - 1) * Math.max(0, work.pathAt)) : route.length - 1;
      const colour = i === 1 ? GLOW.path : v.done ? GLOW.best : GLOW.route;
      let count = 0;
      for (let j = 0; j < shown; j++) {
        const [a, z] = [route[j], route[j + 1]];
        const [x0, z0, x1, z1] = [across(n, a), along(n, a), across(n, z), along(n, z)];
        const flatX = Math.abs(x1 - x0) > 1e-6;
        m.makeScale(flatX ? c * 1.22 : c * 0.22, c * 0.035, flatX ? c * 0.22 : c * 1.22).setPosition((x0 + x1) / 2, c * 0.075, (z0 + z1) / 2);
        b.trail.setMatrixAt(count, m);
        b.trail.setColorAt(count++, colour);
      }
      b.trail.count = count;
      b.trail.instanceMatrix.needsUpdate = true;
      if (b.trail.instanceColor) b.trail.instanceColor.needsUpdate = true;

      // The square under the pointer, on both boards, since both are the same maze.
      b.hover.visible = race.hover >= 0 && race.hover < n * n && u >= 2;
      if (b.hover.visible) {
        b.hover.position.set(across(n, race.hover), c * 0.09, along(n, race.hover));
        b.hover.scale.set(c * 0.98, c * 0.02, c * 0.98);
      }

      // Each board's name sits just above its far edge.
      pa.set(0, c * TALL, -0.5 - 0.02).applyMatrix4(grp.matrix).project(camera);
      race.labels[i].x = ((pa.x + 1) / 2) * size.width;
      race.labels[i].y = ((1 - pa.y) / 2) * size.height;
      race.labels[i].show = open ? smooth(1.75, 2, u) : 0;
    });
  }, 0.3);

  return (
    <group ref={root} visible={false}>
      <group ref={replica} />
      {parts.boards.map((b, i) => (
        <group key={i} ref={(gr) => void (boardRefs.current[i] = b.group = gr!)} matrixAutoUpdate={false}>
          <primitive object={b.tiles} />
          <primitive object={b.mud} />
          <primitive object={b.walls} />
          <primitive object={b.rim} />
          <primitive object={b.trail} />
          {b.ends.map((e, j) => <primitive key={j} object={e} />)}
          <primitive object={b.hover} />
        </group>
      ))}
    </group>
  );
}
