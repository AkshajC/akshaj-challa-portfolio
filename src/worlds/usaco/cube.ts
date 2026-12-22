import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, type Material, Matrix4, type Mesh, type Object3D, Vector3 } from 'three';

/**
 * The maze cube on the shelf, taken apart so it can open. Its gold is one joined mesh, so each run of wall is found as a
 * connected piece and given to the face it stands out from. Its dark core is rebuilt as six plates, one per face, so
 * the faces can swing apart. Everything here is in the cube's own coordinates, where its core spans 2h on a side.
 */
export const FACES = ['px', 'nx', 'pz', 'nz', 'py', 'ny'] as const;
export type Face = (typeof FACES)[number];

export interface Cube {
  /** The object on the shelf, shown again whenever the cube is shut. */
  source: Object3D;
  gold: Material;
  core: Material;
  /** The core as it was modelled, used until the faces begin to move. */
  whole: BufferGeometry;
  walls: Record<Face, BufferGeometry | null>;
  plates: Record<Face, BufferGeometry>;
  /** Half the core's size, its middle's height, the plates' thickness, and how far the walls stand proud. */
  h: number;
  mid: number;
  d: number;
  rise: number;
}

/** Copies the triangles of `tris` (first-vertex indices into `index`) from `g` into a geometry of their own. */
function pick(g: BufferGeometry, tris: number[]) {
  const index = g.index!;
  const map = new Map<number, number>();
  const order: number[] = [];
  const out: number[] = [];
  for (const t of tris)
    for (let j = 0; j < 3; j++) {
      const v = index.getX(t + j);
      if (!map.has(v)) map.set(v, order.push(v) - 1);
      out.push(map.get(v)!);
    }
  const geo = new BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) {
    const size = attr.itemSize;
    const data = new Float32Array(order.length * size);
    order.forEach((v, i) => {
      data[i * size] = attr.getX(v);
      if (size > 1) data[i * size + 1] = attr.getY(v);
      if (size > 2) data[i * size + 2] = attr.getZ(v);
      if (size > 3) data[i * size + 3] = attr.getW(v);
    });
    geo.setAttribute(name, new BufferAttribute(data, size));
  }
  geo.setIndex(out);
  geo.computeBoundingSphere();
  return geo;
}

export function takeApart(source: Object3D): Cube | null {
  const meshes = source.children.filter((c) => (c as Mesh).isMesh) as Mesh[];
  const goldMesh = meshes.find((m) => (m.material as Material).name === 'gold');
  const coreMesh = meshes.find((m) => (m.material as Material).name === 'core');
  if (!goldMesh || !coreMesh) return null;
  const box = new Box3().setFromBufferAttribute(coreMesh.geometry.attributes.position as BufferAttribute);
  const h = (box.max.x - box.min.x) / 2;
  const mid = (box.max.y + box.min.y) / 2;
  const goldBox = new Box3().setFromBufferAttribute(goldMesh.geometry.attributes.position as BufferAttribute);
  const rise = goldBox.max.x - h;

  // Join the gold's corners that share a place, then find its connected pieces: each is one run of wall on one face.
  const g = goldMesh.geometry;
  const pos = g.attributes.position;
  const index = g.index!;
  const ids = new Map<string, number>();
  const at = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 4000)},${Math.round(pos.getY(i) * 4000)},${Math.round(pos.getZ(i) * 4000)}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    at[i] = ids.get(key)!;
  }
  const parent = Int32Array.from({ length: ids.size }, (_, i) => i);
  const find = (a: number) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  for (let t = 0; t < index.count; t += 3) {
    const a = find(at[index.getX(t)]);
    for (let j = 1; j < 3; j++) {
      const b = find(at[index.getX(t + j)]);
      if (a !== b) parent[b] = a;
    }
  }
  const pieces = new Map<number, { tris: number[]; sum: Vector3; n: number }>();
  for (let t = 0; t < index.count; t += 3) {
    const root = find(at[index.getX(t)]);
    let p = pieces.get(root);
    if (!p) pieces.set(root, (p = { tris: [], sum: new Vector3(), n: 0 }));
    p.tris.push(t);
    for (let j = 0; j < 3; j++) {
      const v = index.getX(t + j);
      p.sum.x += pos.getX(v);
      p.sum.y += pos.getY(v) - mid;
      p.sum.z += pos.getZ(v);
      p.n++;
    }
  }
  // A piece belongs to the face it stands out from: the axis its middle is furthest along.
  const byFace: Record<Face, number[]> = { px: [], nx: [], pz: [], nz: [], py: [], ny: [] };
  for (const p of pieces.values()) {
    const c = p.sum.divideScalar(p.n);
    const a = [Math.abs(c.x), Math.abs(c.y), Math.abs(c.z)];
    const axis = a.indexOf(Math.max(...a));
    const face = (['x', 'y', 'z'][axis] === 'x' ? (c.x > 0 ? 'px' : 'nx') : axis === 1 ? (c.y > 0 ? 'py' : 'ny') : c.z > 0 ? 'pz' : 'nz') as Face;
    byFace[face].push(...p.tris);
  }
  const walls = Object.fromEntries(FACES.map((f) => [f, byFace[f].length ? pick(g, byFace[f]) : null])) as Cube['walls'];

  // The plates take the core's average colour, since its material reads colour from each corner.
  const colour = coreMesh.geometry.attributes.color;
  const shade = [0, 0, 0];
  if (colour) {
    for (let i = 0; i < colour.count; i++) [shade[0], shade[1], shade[2]] = [shade[0] + colour.getX(i), shade[1] + colour.getY(i), shade[2] + colour.getZ(i)];
    for (let k = 0; k < 3; k++) shade[k] /= colour.count;
  } else shade.fill(1);
  const d = h * 0.07;
  const plate = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const b = new BoxGeometry(sx, sy, sz);
    b.translate(x, y, z);
    const c = new Float32Array(b.attributes.position.count * (colour?.itemSize ?? 3));
    for (let i = 0; i < b.attributes.position.count; i++) c.set(colour?.itemSize === 4 ? [...shade, 1] : shade, i * (colour?.itemSize ?? 3));
    b.setAttribute('color', new BufferAttribute(c, colour?.itemSize ?? 3));
    return b;
  };
  const s = 2 * h;
  const plates: Cube['plates'] = {
    px: plate(d, s, s, h - d / 2, mid, 0),
    nx: plate(d, s, s, -h + d / 2, mid, 0),
    pz: plate(s - 2 * d, s, d, 0, mid, h - d / 2),
    nz: plate(s - 2 * d, s, d, 0, mid, -h + d / 2),
    py: plate(s - 2 * d, d, s - 2 * d, 0, mid + h - d / 2, 0),
    ny: plate(s, d, s, 0, mid - h + d / 2, 0),
  };
  return { source, gold: goldMesh.material as Material, core: coreMesh.material as Material, whole: coreMesh.geometry, walls, plates, h, mid, d, rise };
}

const [ta, tb, r, sc] = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()];
/** Turns by `angle` about an axis through a point: about z through (x, y) or about x through (y, z). */
function hinge(out: Matrix4, axis: 'x' | 'z', a: number, b: number, angle: number) {
  if (axis === 'z') ta.makeTranslation(a, b, 0), tb.makeTranslation(-a, -b, 0), r.makeRotationZ(angle);
  else ta.makeTranslation(0, a, b), tb.makeTranslation(0, -a, -b), r.makeRotationX(angle);
  return out.copy(ta).multiply(r).multiply(tb);
}

/**
 * Where each face sits as the cube opens, in the cube's coordinates. `sides` swings the left and right faces out flat
 * beside the base; `fold` lays the near and far faces in over the base, and the top down onto them; `away` takes the base
 * and everything folded onto it back and down to nothing. `flat` presses a side face's walls into its plate.
 */
export function pose(out: Matrix4, c: Cube, face: Face, sides: number, fold: number, away: number) {
  const { h, mid, d, rise } = c;
  const base = mid - h;
  const half = Math.PI / 2;
  if (face === 'px') return hinge(out, 'z', h, base, -half * sides);
  if (face === 'nx') return hinge(out, 'z', -h, base, half * sides);
  if (face === 'pz') hinge(out, 'x', base + d, h - d, -half * fold);
  else if (face === 'nz') hinge(out, 'x', base + d, -h + d, half * fold);
  else if (face === 'py') out.makeTranslation(0, (-2 * h + 3 * d + rise) * fold, 0);
  else out.identity();
  if (away <= 0) return out;
  // Back, away from the viewer (the cube's +y once it has turned over), shrinking about the base's middle.
  ta.makeTranslation(0, base + away * 2.2 * h, 0);
  sc.makeScale(1 - away, 1 - away, 1 - away);
  tb.makeTranslation(0, -base, 0);
  return out.premultiply(tb).premultiply(sc).premultiply(ta);
}

/** Presses a side face's walls flat into its plate, by `amount`, before it is swung. */
export function press(out: Matrix4, c: Cube, face: 'px' | 'nx', amount: number) {
  const x = face === 'px' ? c.h : -c.h;
  ta.makeTranslation(x, 0, 0);
  sc.makeScale(Math.max(1e-3, 1 - amount), 1, 1);
  tb.makeTranslation(-x, 0, 0);
  return out.copy(ta).multiply(sc).multiply(tb);
}

/**
 * From a board's own coordinates to the cube's, for the face that becomes it once swung flat. A board spans -0.5 to 0.5
 * across (x) and from far to near (z), its top at y = 0 and facing +y, toward the viewer.
 */
export function boardToCube(out: Matrix4, c: Cube, face: 'px' | 'nx') {
  const s = 2 * c.h;
  return out.set(s, 0, 0, face === 'px' ? s : -s, 0, -s, 0, c.mid - c.h, 0, 0, -s, 0, 0, 0, 0, 1);
}
