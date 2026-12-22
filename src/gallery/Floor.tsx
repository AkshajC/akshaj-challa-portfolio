import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  HalfFloatType, LinearMipmapLinearFilter, Matrix4, Mesh, type Object3D, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector3, WebGLRenderTarget,
} from 'three';
import { small } from './models';
import { motion, pace, step } from './state';
import { FLOOR, noise } from './stone';

// Fixed points in metres, so a ring stays on the same patch of water as the camera moves.
const drops = [[-3.8, 3.62], [-2.52, 3.94], [-1.18, 3.55], [-0.16, 4.12], [1.06, 3.67], [2.46, 4.03], [3.7, 3.55]];
const wetStone = matchMedia('(max-width: 900px), (pointer: coarse) and (max-height: 600px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/** A thin film of water over black stone in the gallery. The worlds keep their polished floor. */
const fragment = /* glsl */ `
uniform sampler2D map;
uniform float uTime, uTall, uMist, uOpen, uCrisp, uWater;
uniform vec3 uDrop;
varying vec4 vAt;
varying vec3 vWorld;
${noise}
// Slope of a short wave packet travelling across the floor in metres.
vec2 ripple(vec2 p) {
  float age = uDrop.z;
  if (age <= 0.0 || age >= 3.2) return vec2(0.0);
  vec2 d = p - uDrop.xy;
  float r = length(d);
  float crest = r - age * 0.54;
  float packet = 1.0 - smoothstep(0.03, 0.32, abs(crest + 0.08));
  float fade = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.3, 3.2, age));
  float slope = sin(crest * 27.0) * packet * fade;
  return d / max(0.06, r) * slope;
}
void main() {
  vec2 at = vAt.xy / vAt.w;
  float away = clamp((vWorld.z + 0.1) / 5.5, 0.0, 1.0);
  // Vertical blur outweighs horizontal, as it does on any real polished floor seen at a low angle.
  // In the scanner's world the floor is a darker, closer mirror, so the steel above it stays sharp.
  vec2 reach = (vec2(0.0035, 0.017) * (0.18 + 1.6 * away) + 0.0004) * vec2(1.0, uTall) * mix(1.0, 0.2, uCrisp);
  vec2 slope = vec2(0.0);
  if (uWater > 0.0) {
    // Keep the edges near the stone legible, then soften them towards the viewer.
    reach *= mix(1.0, 0.14 + 0.18 * away * away, uWater);
    slope = ripple(vWorld.xz) * uWater;
    at += slope * vec2(-0.004, 0.009 * uTall);
  }
  // Each sample reads a smaller copy of the reflection, wide enough to meet its neighbours, so a few are enough.
  float lod = max(0.0, log2(reach.y * float(textureSize(map, 0).y) * 0.6));
  float turn = hash(gl_FragCoord.xy) * 6.2832;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 9; i++) {
    float r = sqrt((float(i) + 0.5) / 9.0);
    float a = float(i) * 2.39996 + turn;
    float w = 1.0 - 0.6 * r;
    sum += min(textureLod(map, at + vec2(cos(a), sin(a)) * r * reach, lod).rgb, vec3(0.7)) * w;
    total += w;
  }
  float stone = mix(0.6, mix(0.06, 0.2, uOpen), pow(away, mix(0.6, 1.0, uOpen))) * mix(1.0, 0.42, uCrisp);
  float water = mix(0.38, 0.045, smoothstep(0.0, 1.0, away));
  vec3 c = sum / total * mix(stone, water, uWater);
  // The side tipped towards the room briefly catches the cool light above the shelves.
  c *= 1.0 + 0.62 * slope.y;
  c += vec3(0.017, 0.0172, 0.018) * max(0.0, slope.y);
  float drift = 0.35 + 0.4 * noise(vWorld.xz * vec2(0.55, 1.0) + vec2(uTime * 0.05, 0.0)) + 0.35 * noise(vWorld.xz * vec2(1.7, 2.4) - vec2(uTime * 0.08, 0.0));
  c += vec3(0.018, 0.0184, 0.0195) * exp(-max(vWorld.z, 0.0) * 1.25) * drift * uMist;
  gl_FragColor = vec4(c, 1.0);
}`;
const vertex = /* glsl */ `
uniform mat4 uAt;
varying vec4 vAt;
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vAt = uAt * w;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const MIRROR = new Matrix4().makeTranslation(0, 2 * FLOOR, 0).multiply(new Matrix4().makeScale(1, -1, 1));
const HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/**
 * The floor's reflection. Only the strip of screen the floor covers is drawn, at a modest size, since it is blurred anyway.
 * `hide` is left out of the reflection and `show` stands in for it.
 */
export function Floor({ hide, show, skip }: { hide: Object3D; show: Object3D; skip: React.RefObject<Object3D | null> }) {
  const { mesh, target, eye, uniforms } = useMemo(() => {
    const target = new WebGLRenderTarget(small ? 640 : 1152, small ? 384 : 448, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, samples: 4 });
    const uniforms = {
      map: { value: target.texture }, uAt: { value: new Matrix4() }, uTime: { value: 0 }, uTall: { value: 1 },
      uMist: { value: 1 }, uOpen: { value: 0 }, uCrisp: { value: 0 },
      uWater: { value: 0 }, uDrop: { value: new Vector3(0, 0, -1.4) },
    };
    const mesh = new Mesh(new PlaneGeometry(60, 16), new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, FLOOR, 7.8);
    const eye = new PerspectiveCamera();
    eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
    return { mesh, target, eye, uniforms };
  }, []);
  useEffect(() => () => target.dispose(), [target]);

  const seam = useMemo(() => new Vector3(), []);
  const hidden = useMemo(() => [] as Object3D[], []);
  const drawn = useRef(0);
  const nextDrop = useRef(0);
  useFrame(({ gl, scene, camera }, delta) => {
    // At 30 frames a second the reflection is drawn smaller and without smoothing. It is blurred on the floor anyway.
    if (drawn.current !== pace.level) {
      drawn.current = pace.level;
      const light = pace.level > 0;
      target.setSize(Math.round((small ? 640 : 1152) * (light ? 0.66 : 1)), Math.round((small ? 384 : 448) * (light ? 0.66 : 1)));
      target.samples = light ? 0 : 4;
      target.dispose();
    }
    const dt = step(delta);
    const phone = wetStone.matches;
    const still = phone || reduced.matches;
    const drop = uniforms.uDrop.value;
    uniforms.uWater.value = phone ? 0 : 1 - Math.min(1, motion.t * 3);
    if (still || uniforms.uWater.value === 0) {
      drop.z = -1.4;
      nextDrop.current = 0;
    } else {
      // The third component is age in seconds. Leave several seconds of stillness between drops.
      drop.z += dt;
      if (drop.z >= nextDrop.current) {
        const nearby = drops
          .filter(([x]) => x !== drop.x)
          .sort(([a], [b]) => Math.abs(a - motion.x) - Math.abs(b - motion.x));
        const [x, z] = nearby[Math.floor(Math.random() * 2)];
        drop.set(x, z, 0);
        nextDrop.current = 8 + Math.random() * 6;
      }
    }
    if (!still) uniforms.uTime.value += dt;
    uniforms.uMist.value = 1 - motion.t;
    uniforms.uOpen.value = motion.t;
    uniforms.uCrisp.value = motion.subject === 0 ? motion.t : 0;
    camera.updateMatrixWorld();
    // From the bottom of the screen up to where the floor meets the wall.
    const top = Math.min(1, seam.set(camera.position.x, FLOOR, -0.2).project(camera).y + 0.04);
    if (top <= -1) return;
    const [mid, half] = [(top - 1) / 2, (top + 1) / 2];
    eye.matrixWorld.multiplyMatrices(MIRROR, camera.matrixWorld);
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    // Flipped left to right as well, so triangles keep facing the right way.
    eye.projectionMatrix.set(-1, 0, 0, 0, 0, 1 / half, 0, -mid / half, 0, 0, 1, 0, 0, 0, 0, 1).multiply(camera.projectionMatrix);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    uniforms.uAt.value.copy(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    uniforms.uTall.value = 1 / half;

    hidden.length = 0;
    if (mesh.visible) hidden.push(mesh);
    if (hide.visible) hidden.push(hide);
    if (skip.current?.visible) hidden.push(skip.current);
    for (const o of hidden) o.visible = false;
    show.visible = true;
    const before = gl.getRenderTarget();
    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, eye);
    gl.setRenderTarget(before);
    gl.shadowMap.autoUpdate = shadows;
    show.visible = false;
    for (const o of hidden) o.visible = true;
  }, 0.5);
  return <primitive object={mesh} />;
}
