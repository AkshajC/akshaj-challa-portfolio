import {
  BoxGeometry, ClampToEdgeWrapping, Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, PMREMGenerator, RGBAFormat, Scene, type Texture,
  type WebGLRenderer,
} from 'three';

const [W, H] = [256, 128];
/** Lights the pictures leave out: a soft one facing the object from up on the left, a cooler strip on the right, and the lamp overhead. Position, size, colour. */
const CARDS = [
  { at: [0.82, 0.654], size: [0.09, 0.15], colour: [3.1, 3.0, 2.85] },
  { at: [0.63, 0.56], size: [0.035, 0.16], colour: [1.5, 1.62, 1.8] },
  { at: [0.5, 1], size: [0.6, 0.075], colour: [15, 11.6, 8] },
];

/** What each object sees around itself in its alcove, unpacked to real light levels, ready for reflections. */
export function surroundings(gl: WebGLRenderer, atlas: Texture): Texture[] {
  const c = document.createElement('canvas');
  [c.width, c.height] = [W, H * 6];
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(atlas.image as HTMLImageElement, 0, 0);
  const maker = new PMREMGenerator(gl);
  const made = [0, 1, 2, 3, 4, 5].map((k) => {
    const px = ctx.getImageData(0, k * H, W, H).data;
    const out = new Float32Array(px.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const [from, to] = [((H - 1 - y) * W + x) * 4, (y * W + x) * 4];
        for (let n = 0; n < 3; n++) out[to + n] = (px[from + n] / 255) ** 4 * 24;
        out[to + 3] = 1;
        for (const { at, size, colour } of CARDS) {
          const edge = Math.max(Math.abs(x / W - at[0]) / size[0], Math.abs(y / H - at[1]) / size[1]);
          const v = MathUtils.smoothstep(1.25 - edge, 0, 0.5);
          for (let n = 0; n < 3; n++) out[to + n] += v * colour[n];
        }
      }
    const t = new DataTexture(out, W, H, RGBAFormat, FloatType, EquirectangularReflectionMapping, ClampToEdgeWrapping, ClampToEdgeWrapping, LinearFilter, LinearFilter);
    t.needsUpdate = true;
    const env = maker.fromEquirectangular(t).texture;
    t.dispose();
    return env;
  });
  maker.dispose();
  return made;
}

/** A dark studio with soft lights, for objects that have flown out of the wall. Metal looks like metal because it has these to reflect. */
export function studio(gl: WebGLRenderer): Texture {
  const scene = new Scene();
  scene.background = new Color(0.012, 0.013, 0.016);
  const panel = (at: [number, number, number], size: [number, number, number], colour: [number, number, number], power: number) => {
    const m = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ color: new Color(...colour).multiplyScalar(power) }));
    m.position.set(...at);
    scene.add(m);
  };
  panel([0, 6, 0.5], [4, 0.1, 3], [1, 0.86, 0.7], 11);
  panel([-7, 1.5, 2.5], [0.1, 6, 1.6], [0.62, 0.76, 1], 3.4);
  panel([6.5, 2.2, 3.5], [0.1, 4, 1], [1, 0.8, 0.6], 3.2);
  panel([1, 4.6, 6], [6, 2.2, 0.1], [1, 0.9, 0.78], 4);
  const maker = new PMREMGenerator(gl);
  const texture = maker.fromScene(scene, 0.025).texture;
  maker.dispose();
  return texture;
}
