import { BlendFunction, Effect } from 'postprocessing';
import { Uniform } from 'three';
import { get, motion } from './state';

/**
 * The last step: AgX with a firmer contrast, then a faint vignette and fine grain.
 * The scanner's world keeps its own plainer curve, which is straight until the highlights and holds its reds.
 */
const shader = /* glsl */ `
uniform float exposure, frame, plain;
const mat3 IN = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
const mat3 OUT = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
const mat3 TO2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.088, 0.0433, 0.0113, 0.8956);
const mat3 FROM2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
vec3 curve(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 straight(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.6) return c;
  float rolled = 0.6 + 0.4 * (1.0 - exp(-(peak - 0.6) / 0.4));
  return mix(c * rolled / peak, vec3(rolled), clamp((peak - 1.4) * 0.12, 0.0, 0.5));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + frame) * 43758.5453); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 raw = max(inputColor.rgb, 0.0);
  vec3 c = IN * (TO2020 * (raw * exposure));
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  c = curve(c);
  // Contrast pivots on middle grey, so shadows deepen without the picture getting darker overall.
  c = pow(max(c / 0.46, 0.0), vec3(1.32)) * 0.46;
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = grey + 1.18 * (c - grey);
  c = max(FROM2020 * pow(max(OUT * c, 0.0), vec3(2.2)), 0.0);
  vec2 d = (uv - 0.5) * vec2(1.0, 0.9);
  c *= 1.0 - 0.42 * smoothstep(0.32, 0.78, length(d));
  // Grain is weighted to the mid shadows, where film shows it and where banding would appear.
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += (hash(gl_FragCoord.xy) - 0.5) * (0.0022 + 0.02 * sqrt(max(lum, 0.0)) * (1.0 - lum));
  c = mix(c, straight(raw * 1.2), plain);
  outputColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export class Finish extends Effect {
  constructor() {
    super('Finish', shader, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([['exposure', new Uniform(1.5)], ['frame', new Uniform(0)], ['plain', new Uniform(0)]]),
    });
  }
  override update() {
    const frame = this.uniforms.get('frame')!;
    if (!motion.still) frame.value = (frame.value + 0.618) % 10;
    this.uniforms.get('plain')!.value = get().open === 'scanner' || motion.subject === 0 ? Math.min(1, motion.t) : 0;
  }
}
