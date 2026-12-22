import { LinearMipmapLinearFilter, NoColorSpace, type Object3D, type Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Small screens get simpler models and smaller pictures. */
export const small = matchMedia('(max-width: 900px)').matches;

/** The files are gzipped by scripts/pack-hd.py, since hosts rarely compress models. */
async function model(name: string) {
  const file = await fetch(`/hd/${name}${small ? '-lite' : ''}.bin`);
  if (!file.ok || !file.body) throw new Error(`Models: ${file.status}`);
  const data = await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')).scene;
}

/** A path-traced picture of the stone: plain numbers, not colours. */
async function picture(name: string) {
  const t = await new TextureLoader().loadAsync(`/hd/${name}-${small ? 'small' : 'wide'}.webp`);
  t.colorSpace = NoColorSpace;
  t.flipY = false;
  t.anisotropy = small ? 4 : 8;
  t.minFilter = LinearMipmapLinearFilter;
  return t;
}

export interface Assets {
  nodes: Record<string, Object3D>;
  /** Per alcove: the wall and the inside, each lit by the room and by its own lamp. */
  stone: { wall: [Texture, Texture]; inside: [Texture, Texture] }[];
  around: Texture;
}

async function load(): Promise<Assets> {
  const alcove = async (i: number) => {
    const [a, b, c, d] = await Promise.all([`${i}-wall-room`, `${i}-wall-lamp`, `${i}-in-room`, `${i}-in-lamp`].map(picture));
    return { wall: [a, b], inside: [c, d] } as Assets['stone'][number];
  };
  const [stoneModel, objects, ranger, car, around, ...stone] = await Promise.all([
    model('stone'),
    model('objects'),
    model('ranger'),
    model('fs96'),
    new TextureLoader().loadAsync('/hd/around.webp'),
    ...[0, 1, 2, 3, 4, 5].map(alcove),
  ]);
  // Packing lifts the repeated parts of the robot (wheels, motors, gears) out to the top as instances. The robot's root
  // sits at the origin, so they go back under it unchanged.
  const robot = ranger.getObjectByName('vex');
  if (robot) for (const o of [...ranger.children]) if (o !== robot) robot.add(o);
  const nodes: Record<string, Object3D> = {};
  for (const s of [stoneModel, objects, ranger, car]) s.traverse((o) => void (nodes[o.name] ??= o));
  return { nodes, stone, around };
}
export const assets = load();
