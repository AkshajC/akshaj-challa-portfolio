import { DoubleSide, ShaderMaterial, type Texture } from 'three';
import gain from './gain.json';
import poses from './poses.json';

export const noise = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

/** Path-traced stone. Two pictures of the same surface, one per light, so the lamp can swell by itself. */
export function stone([room, lamp]: [Texture, Texture]) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uRoomMap: { value: room }, uLampMap: { value: lamp }, uRoom: { value: 1 }, uLamp: { value: 0 }, uBlur: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec2 vAt;
varying float vUp;
void main() {
  vAt = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vUp = w.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uRoomMap, uLampMap;
uniform float uRoom, uLamp, uBlur;
varying vec2 vAt;
varying float vUp;
void main() {
  float r = texture2D(uRoomMap, vAt, uBlur).g;
  vec3 l = texture2D(uLampMap, vAt, uBlur).rgb;
  vec3 c = r * r * ${gain.room.toFixed(5)} * uRoom * vec3(0.95, 0.97, 1.0) * mix(1.0, 0.25, smoothstep(2.6, 4.3, vUp));
  // A touch off the blue side, so lit stone reads as grey beside the warm lamps.
  c += l * l * ${gain.lamp.toFixed(5)} * uLamp * vec3(1.05, 1.0, 0.93);
  gl_FragColor = vec4(c, 1.0);
}`,
  });
}

/** How strongly the baked lamps burn. */
export const LIGHT = 0.85;
export const FLOOR = poses.floor;
