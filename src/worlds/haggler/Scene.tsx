import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  AdditiveBlending, Box3, BoxGeometry, CanvasTexture, Color, CylinderGeometry, type DirectionalLight, Euler, Group, InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, type Texture, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { exhibits } from '../../content/exhibits';
import { warm } from '../../gallery/Exhibits';
import { small } from '../../gallery/models';
import { get, isTall, motion, PANEL, step, worldZoom } from '../../gallery/state';
import { FLOOR, noise } from '../../gallery/stone';
import { cards, GRID } from './cards';
import { FAIR, LISTINGS, PICKS } from './deal';
import { Cell, drum } from './flaps';
import { beatAt, boardAt, landTime, reset, rowAt, type Shot, SHOTS, story, tick, TIMES } from './story';

const INDEX = exhibits.findIndex((e) => e.slug === 'haggler');
/** A plinth on the gallery floor out to the left of the wall, where the gallery's camera never looks. Its top is y = 0 here. */
const TOP = 0.62;
const ORIGIN = new Vector3(-12, FLOOR + TOP, 7.6);
const TABLE = { w: 4.2, d: 1.9, z: -0.04 };
/** The price line: $10 to every 13 cm, $320 in the middle. */
const BIN = 0.13;
const X = (p: number) => ((p - 320) / 10) * BIN;
/** A listing card, lying on the table: width, depth, thickness. */
const CARD = { w: 0.112, d: 0.14, t: 0.004 };
/** Cards in the same $10 stack up the table, front to back. */
const [FRONT, ROW] = [0.5, 0.152];
/** The split-flap board stands at the back, three-quarters the size of the one in the gallery. */
const BOARD = { z: -0.66, scale: 0.75 };
/**
 * The board's own measurements, from scripts/blender/objects.py: row pitch, foot, body height, half width, cell width and
 * gap, the cards' front, and the front of the copper trim.
 */
const FLAP = { pitch: 0.455, foot: 0.09, h: 1.435, half: 0.618, cw: 0.268, gap: 0.016, front: 0.1, trim: 0.16 };
const rowY = (r: number) => FLAP.foot + FLAP.h - 0.055 - FLAP.pitch * (r + 0.5);
/** How much larger a card is once it stands beside its row. */
const DOCK = 1.8;

const { smoothstep, lerp } = MathUtils;
const up = new Vector3(0, 1, 0);
const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const [m4, q4, v3, s3, e3, tint] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3(), new Euler(), new Color()];

/** Where each card comes to rest: over its price, stacked back from the front in price order. */
const HOMES = (() => {
  const stacks = new Map<number, number[]>();
  const order = LISTINGS.map((_, i) => i).sort((a, b) => LISTINGS[a].price - LISTINGS[b].price);
  for (const i of order) {
    const bin = Math.floor(LISTINGS[i].price / 10);
    if (!stacks.has(bin)) stacks.set(bin, []);
    stacks.get(bin)!.push(i);
  }
  const out = LISTINGS.map(() => ({ at: new Vector3(), turn: 0 }));
  for (const [bin, list] of stacks)
    list.forEach((i, k) => {
      // Dropped by hand: never quite square, never quite in line.
      const wob = (n: number) => (((i * n) % 11) - 5) / 5;
      out[i].at.set(X(bin * 10 + 5) + wob(7) * 0.006, CARD.t / 2, FRONT - k * ROW + wob(3) * 0.005);
      out[i].turn = wob(5) * 0.05;
    });
  return out;
})();
/** Where the three it picks stand: just left of their rows on the board. */
const DOCKS = [0, 1, 2].map((r) => new Vector3(-FLAP.half * BOARD.scale - 0.035 - (CARD.w * DOCK) / 2, rowY(r) * BOARD.scale, BOARD.z + (FLAP.front + 0.02) * BOARD.scale + 0.02));

/** The shots: which way the camera looks, and the part of the table it keeps in view. */
const VIEWS: Record<Shot, { yaw: number; pitch: number; box: [number[], number[]]; labels?: boolean }> = {
  wide: { yaw: -0.12, pitch: 0.38, box: [[-2.05, 0, -0.78], [2.05, 1.16, 0.88]] },
  table: { yaw: -0.05, pitch: 0.66, box: [[-1.95, 0, -0.66], [1.95, 1.16, 0.86]] },
  board: { yaw: 0.1, pitch: 0.12, box: [[-0.74, 0.02, -0.64], [0.5, 1.16, -0.5]], labels: true },
};

/** Fine grain, so the plinth reads as stone and the top as leather, not flat plastic. */
function grained(colour: string, roughness: number, env: Texture, scale: number, by = 0.3) {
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
float grain = noise(vGrain.xz * ${scale.toFixed(1)} + vGrain.y * 3.1) * 0.6 + noise(vGrain.xz * ${(scale * 7.3).toFixed(1)}) * 0.4;
diffuseColor.rgb *= ${(1 - by * 0.6).toFixed(2)} + ${by.toFixed(2)} * grain;`,
      );
  };
  return m;
}

/** The ruler along the front of the table: a tick every $10, a price every $50. */
function ruler(from: number, to: number) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [small ? 2048 : 4096, small ? 96 : 192];
  const c = canvas.getContext('2d')!;
  const u = canvas.height / 192;
  const px = (p: number) => ((p - from) / (to - from)) * canvas.width;
  const draw = () => {
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = '#d9d1c1';
    c.textAlign = 'center';
    c.font = `600 ${54 * u}px "Archivo Variable", Arial, sans-serif`;
    for (let p = Math.ceil(from / 10) * 10; p <= to; p += 10) {
      const major = p % 50 === 0;
      c.globalAlpha = major ? 0.9 : 0.45;
      c.fillRect(px(p) - (major ? 2.5 : 1.5) * u, 0, (major ? 5 : 3) * u, (major ? 56 : 32) * u);
      if (major) c.fillText(`$${p}`, px(p), 130 * u);
    }
    c.globalAlpha = 0.35;
    c.fillRect(0, 0, canvas.width, 3 * u);
    texture.needsUpdate = true;
  };
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  draw();
  void document.fonts.load('600 54px "Archivo Variable"').then(draw, () => {});
  return texture;
}

/** A soft pool of light: even across the middle, fading out at the sides and toward the back. Grey values, as alpha maps read them. */
function glow() {
  const [w, h] = [128, 64];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(w, h);
  const ramp = (v: number, edge: number) => smoothstep(Math.min(v, 1 - v), 0, edge);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Row 0 is the far edge of the table.
      const g = Math.round(255 * ramp((x + 0.5) / w, 0.12) * (0.35 + 0.65 * smoothstep((y + 0.5) / h, 0, 0.75)) * ramp((y + 0.5) / h, 0.08) ** 0.5);
      image.data.set([g, g, g, 255], (y * w + x) * 4);
    }
  c.putImageData(image, 0, 0);
  return new CanvasTexture(canvas);
}

/** The forty cards as one mesh: each shows its own corner of the printed sheet on its face. */
function deck(env: Texture) {
  const sheet = cards(small ? 160 : 256);
  const edge = new MeshStandardMaterial({ color: '#d8d1c3', roughness: 0.9, envMap: env, envMapIntensity: 0.3 });
  const face = new MeshStandardMaterial({ map: sheet, roughness: 0.58, envMap: env, envMapIntensity: 0.45 });
  face.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vMapUv + aCell) / vec2(${GRID.cols}.0, ${GRID.rows}.0);`);
  };
  const geometry = new BoxGeometry(CARD.w, CARD.t, CARD.d);
  const cell = new Float32Array(LISTINGS.length * 2);
  LISTINGS.forEach((_, i) => cell.set([i % GRID.cols, GRID.rows - 1 - Math.floor(i / GRID.cols)], i * 2));
  geometry.setAttribute('aCell', new InstancedBufferAttribute(cell, 2));
  // A box's faces in order: +x, -x, +y (the printed face), -y, +z, -z.
  const mesh = new InstancedMesh(geometry, [edge, edge, face, edge, edge, edge], LISTINGS.length);
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(LISTINGS.length * 3).fill(1), 3);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** The board: the gallery's own model, with its painted prices swapped for cells that really flip. */
function flipBoard(source: Object3D, env: Texture) {
  const model = source.clone(true);
  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.scale.set(1, 1, 1);
  model.updateMatrixWorld(true);
  const all = new Box3().setFromObject(model);
  const printed = new Box3();
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const m = (mesh.material as MeshStandardMaterial).clone();
    m.envMap = env;
    m.envMapIntensity = m.metalness > 0.5 ? 1.1 : 0.5;
    mesh.material = m;
    mesh.castShadow = mesh.receiveShadow = true;
    if (m.name === 'ivory') (printed.expandByObject(mesh), (mesh.visible = false));
  });
  // The packed model is resized and centred. Put it back in the units it was built in, standing on its feet, with its
  // front trim 16 cm forward, so the cells below land on its cards. If it faces away, turn it round first.
  const centre = all.getCenter(new Vector3());
  const holder = new Group();
  holder.add(model);
  const turned = !printed.isEmpty() && printed.getCenter(new Vector3()).z < centre.z;
  if (turned) model.rotation.y = Math.PI;
  const k = (all.max.y - all.min.y) / (FLAP.foot + FLAP.h);
  const front = turned ? -all.min.z : all.max.z;
  model.scale.setScalar(1 / k);
  model.position.set((turned ? centre.x : -centre.x) / k, -all.min.y / k, FLAP.trim - front / k);

  const texture = drum();
  const rows = [0, 1, 2].map((r) => {
    const material = new MeshStandardMaterial({ map: texture, roughness: 0.48, envMap: env, envMapIntensity: 0.4, emissive: '#ffb27a', emissiveMap: texture, emissiveIntensity: 0 });
    const cells = [0, 1, 2, 3].map((i) => {
      const cell = new Cell(material);
      cell.group.position.set((i - 1.5) * (FLAP.cw + FLAP.gap), rowY(r), FLAP.front + 0.0045);
      holder.add(cell.group);
      return cell;
    });
    return { material, cells, glow: 0, dim: 1 };
  });
  return { holder, rows };
}

export function Haggler({ env, nodes }: { env: Texture; nodes: Record<string, Object3D> }) {
  const root = useRef<Group>(null);
  const light = useRef<DirectionalLight>(null);
  const { camera, size } = useThree();

  const parts = useMemo(() => {
    const plinth = new Mesh(new RoundedBoxGeometry(TABLE.w, TOP, TABLE.d, 4, 0.025).translate(0, -TOP / 2, TABLE.z), grained('#0c0d0f', 0.62, env, 0.9));
    const top = new Mesh(new PlaneGeometry(TABLE.w - 0.1, TABLE.d - 0.1).rotateX(-Math.PI / 2).translate(0, 0.0004, TABLE.z), grained('#16171a', 0.86, env, 3.2, 0.22));
    for (const m of [plinth, top]) m.receiveShadow = true;
    plinth.castShadow = true;

    const copper = new MeshStandardMaterial({ color: '#b86a40', metalness: 1, roughness: 0.32, envMap: env, envMapIntensity: 1.1 });
    const [from, to] = [170, 470];
    const scale = new Mesh(
      new PlaneGeometry(X(to) - X(from), 0.15).rotateX(-Math.PI / 2).translate((X(to) + X(from)) / 2, 0.001, 0.745),
      new MeshStandardMaterial({ map: ruler(from, to), transparent: true, roughness: 0.7, depthWrite: false, envMap: env, envMapIntensity: 0.3 }),
    );
    scale.receiveShadow = true;
    const rail = new Mesh(new BoxGeometry(X(to) - X(from), 0.01, 0.014).translate((X(to) + X(from)) / 2, 0.005, 0.67), copper);
    rail.castShadow = rail.receiveShadow = true;

    // The usual price: the table lit warm between the middle half of the asking prices, a copper bar on the ruler, a pin
    // at the middle one.
    const [a, b] = [X(FAIR.low), X(FAIR.high)];
    const pool = new Mesh(
      new PlaneGeometry(b - a, 0.94).rotateX(-Math.PI / 2).translate((a + b) / 2, 0.0008, 0.19),
      new MeshBasicMaterial({ color: '#ff9a5c', alphaMap: glow(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
    );
    const band = new Mesh(new BoxGeometry(b - a, 0.006, 0.02).translate((a + b) / 2, 0.006, 0.692), new MeshStandardMaterial({ color: '#c47447', metalness: 0.6, roughness: 0.3, emissive: '#ff8a48', emissiveIntensity: 0, envMap: env }));
    const pin = new Group();
    const stem = new Mesh(new CylinderGeometry(0.0035, 0.0035, 0.11, 10).translate(0, 0.055, 0), copper);
    const head = new Mesh(new SphereGeometry(0.013, 20, 14).translate(0, 0.115, 0), copper);
    stem.castShadow = head.castShadow = true;
    pin.add(stem, head);
    pin.position.set(X(FAIR.mid), 0, 0.705);

    const board = flipBoard(nodes.haggler, env);
    board.holder.position.set(0, 0, BOARD.z);
    board.holder.scale.setScalar(BOARD.scale);

    return { plinth, top, scale, rail, pool, band, pin, board, deck: deck(env) };
  }, [env, nodes]);

  const work = useMemo(() => ({ fresh: true, home: 0, pos: new Vector3(), quat: new Quaternion(), aim: new Vector3(), goal: new Vector3(), goalQuat: new Quaternion() }), []);

  /** Where the camera goes for a shot, fitted into the part of the screen the words leave free. */
  const place = (shot: Shot) => {
    const v = VIEWS[shot];
    const [W, H] = [size.width, size.height];
    const tall = isTall(W, H);
    const panel = Math.min(PANEL, W * 0.4);
    const f = story.frame ?? (tall ? { l: 0, r: W, t: H * 0.16, b: H * 0.46 } : { l: panel, r: W, t: H * 0.22, b: H * 0.78 });
    const frame = { ...f };
    // The rows' names go to the right of the board, so the board keeps out of their way.
    if (v.labels) frame.r -= Math.min(tall ? 150 : 230, (frame.r - frame.l) * 0.42);
    work.goalQuat.setFromEuler(e3.set(-v.pitch, v.yaw, 0, 'YXZ'));
    const inverse = q4.copy(work.goalQuat).invert();
    const [lo, hi] = v.box;
    work.aim.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
    // Pixels per unit at one unit away. The rig zooms a tall screen out by half.
    const fy = H / 2 / (Math.tan(MathUtils.degToRad(story.view.fov / 2)) / worldZoom(W, H));
    const [hw, hh] = [((frame.r - frame.l) / 2) * 0.94, ((frame.b - frame.t) / 2) * 0.94];
    let d = 0;
    for (let k = 0; k < 8; k++) {
      v3.set(k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]).sub(work.aim).applyQuaternion(inverse);
      d = Math.max(d, v3.z + (fy * Math.abs(v3.x)) / hw, v3.z + (fy * Math.abs(v3.y)) / hh);
    }
    // Where the rig puts the middle of the picture: beside the panel on wide screens, high up on tall ones.
    const [cx, cy] = tall ? [W / 2, H * 0.262] : [W / 2 + panel / 2, H / 2];
    const [ox, oy] = [(frame.l + frame.r) / 2 - cx, cy - (frame.t + frame.b) / 2];
    v3.set((ox * d) / fy, (oy * d) / fy, -d).applyQuaternion(work.goalQuat);
    work.goal.copy(work.aim).add(ORIGIN).sub(v3);
  };

  // Before the rig, so the camera it reads is this frame's.
  useFrame((_, delta) => {
    const dt = step(delta);
    const open = get().open === 'haggler';
    if (!open && motion.t === 0 && (story.t > 0 || story.landed > 0 || story.mode !== 'tour')) (reset(), (work.fresh = true), (work.home = 0));
    story.landed = open && motion.t > 0.999 ? story.landed + dt : open ? 0 : story.landed;
    if (open && story.landed > 0.6) tick(dt);

    const still = motion.still;
    const shot = story.mode === 'game' ? 'board' : SHOTS[beatAt(story.t)];
    place(shot);
    const k = still || work.fresh ? 1 : approach(1.9, dt);
    work.pos.lerp(work.goal, k);
    work.quat.slerp(work.goalQuat, k);
    work.fresh = false;
    story.view.pos.copy(work.pos);
    story.view.quat.copy(work.quat);
  }, -3);

  // After the rig: the scene follows the story, and the labels follow the scene.
  useFrame((_, delta) => {
    const dt = step(delta);
    const near = motion.subject === INDEX;
    const here = near ? smoothstep(motion.t, 0.55, 1) : 0;
    if (!root.current) return;
    root.current.visible = here > 0.001 || warm.studio;
    if (light.current) {
      light.current.intensity = here * 2.1;
      light.current.shadow.autoUpdate = here > 0.001;
    }
    if (!root.current.visible) return;

    const still = motion.still;
    const t = story.t;
    const game = story.mode === 'game';
    work.home = still ? +game : work.home + (+game - work.home) * approach(3, dt);

    // ---- the cards: falling onto the table, then the three picks flying to the board
    const band = game ? 1 : smoothstep(t, TIMES.band[0], TIMES.band[1]);
    const picked = game ? 1 : smoothstep(t, TIMES.pick - 0.5, TIMES.pick + 0.5);
    const deckMesh = parts.deck;
    for (let i = 0; i < LISTINGS.length; i++) {
      const home = HOMES[i];
      const price = LISTINGS[i].price;
      v3.copy(home.at);
      let [scale, rx, rz, ry] = [1, 0, 0, home.turn];
      const fall = game ? 1 : (t - landTime(i)) / TIMES.fall;
      if (fall < 0) scale = 1e-4;
      else if (fall < 1) {
        // Dropped from a little height, turning as it settles: gravity takes it, so it speeds up.
        v3.y += 0.5 * (1 - fall * fall);
        rx = (1 - fall) * 0.35 * (i % 2 ? 1 : -1);
        rz = (1 - fall) * 0.5 * (i % 3 ? 1 : -1);
      }
      const r = PICKS.indexOf(i);
      let shade = 1 - band * (price >= FAIR.low && price <= FAIR.high ? 0 : 0.32) - picked * (r >= 0 ? 0 : 0.22);
      if (r >= 0) {
        const fly = game ? (r === 0 ? 1 : 1 - work.home) : smoothstep((t - TIMES.pick - r * 0.35) / TIMES.fly, 0, 1);
        const lift = (game ? 0 : smoothstep(t, TIMES.pick - 0.5, TIMES.pick)) * 0.05;
        v3.y += lift * (1 - fly);
        v3.lerp(DOCKS[r], fly);
        v3.y += Math.sin(Math.PI * fly) * 0.3;
        rx = lerp(rx, Math.PI / 2, fly);
        ry *= 1 - fly;
        scale = lerp(scale, DOCK, fly);
        if (fly > 0.5 && !game) {
          const end = rowAt(r, t).end;
          shade *= end === 'walked' ? 0.4 : end === 'thanked' ? 0.6 : 1;
        }
      }
      q4.setFromEuler(e3.set(rx, ry, rz, 'YXZ'));
      deckMesh.setMatrixAt(i, m4.compose(v3, q4, s3.setScalar(scale)));
      deckMesh.setColorAt(i, tint.setScalar(shade));
    }
    deckMesh.instanceMatrix.needsUpdate = true;
    deckMesh.instanceColor!.needsUpdate = true;

    // ---- the fair price
    const fair = (game ? 0.5 : band) * (1 - 0.55 * picked);
    (parts.pool.material as MeshBasicMaterial).opacity = 0.16 * fair;
    (parts.band.material as MeshStandardMaterial).emissiveIntensity = 1.6 * fair;
    parts.pin.scale.set(1, Math.max(1e-3, fair), 1);

    // ---- the board: each row's cells turn to their new characters; rows that ended dim, the deal glows
    const text = boardAt(t);
    parts.board.rows.forEach((row, r) => {
      row.cells.forEach((c, i) => (c.set(text[r][i]), c.tick(dt, still)));
      let [dim, glow] = [1, 0];
      if (game) {
        const done = story.game.talk.done;
        if (r === 2 && done === 'deal') glow = 1;
        if (r === 2 && done === 'walked') dim = 0.45;
      } else if (t >= TIMES.rows) {
        const end = rowAt(r, t).end;
        [dim, glow] = end === 'walked' ? [0.35, 0] : end === 'thanked' ? [0.5, 0] : end === 'deal' ? [1, 1] : [1, 0];
      }
      const kk = still ? 1 : approach(4, dt);
      row.dim += (dim - row.dim) * kk;
      row.glow += (glow - row.glow) * kk;
      row.material.color.setScalar(row.dim);
      row.material.emissiveIntensity = 0.9 * row.glow;
    });

    // ---- where the page's labels go
    const project = (p: Vector3, out: { x: number; y: number }) => {
      p.project(camera);
      out.x = ((p.x + 1) / 2) * size.width;
      out.y = ((1 - p.y) / 2) * size.height;
    };
    const settled = here > 0.98 ? 1 : 0;
    for (let r = 0; r < 3; r++) {
      v3.set((FLAP.half + 0.05) * BOARD.scale, rowY(r) * BOARD.scale, BOARD.z + FLAP.front * BOARD.scale).add(ORIGIN);
      project(v3, story.marks.rows[r]);
      story.marks.rows[r].show = settled;
    }
    v3.set(X(FAIR.mid), 0.03, FRONT - 5 * ROW).add(ORIGIN);
    project(v3, story.marks.fair);
    story.marks.fair.show = settled * (game ? 0 : band) * (SHOTS[beatAt(t)] === 'board' ? 0 : 1);
  }, 0.3);

  return (
    <>
      <directionalLight
        ref={light}
        position={[ORIGIN.x - 2.2, ORIGIN.y + 4.6, ORIGIN.z + 3.4]}
        intensity={0}
        color="#f7f1e6"
        castShadow
        shadow-mapSize={small ? [1024, 1024] : [2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.012}
        shadow-radius={4}
        shadow-camera-left={-2.8}
        shadow-camera-right={2.8}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-2.2}
        shadow-camera-near={1}
        shadow-camera-far={12}
        onUpdate={(l) => {
          l.target.position.copy(ORIGIN).add(up.clone().multiplyScalar(0.2));
          l.target.updateMatrixWorld();
        }}
      />
      <group ref={root} position={ORIGIN} visible={false}>
        <primitive object={parts.plinth} />
        <primitive object={parts.top} />
        <primitive object={parts.pool} />
        <primitive object={parts.scale} />
        <primitive object={parts.rail} />
        <primitive object={parts.band} />
        <primitive object={parts.pin} />
        <primitive object={parts.deck} />
        <primitive object={parts.board.holder} />
      </group>
    </>
  );
}
