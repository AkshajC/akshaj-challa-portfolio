// Shared camera: it sits at uCam, pitched down, and fades far blades into the paper.
const CAMERA = `
uniform vec3 uCam;
uniform vec2 uPitch;   // sin, cos of the downward pitch
uniform vec4 uLens;    // focal length, aspect, vertical shift, canvas height in px
uniform vec3 uInk, uFlag, uPaper;
vec3 toView(vec3 p) {
  p -= uCam;
  return vec3(p.x, p.y * uPitch.y - p.z * uPitch.x, -p.y * uPitch.x - p.z * uPitch.y);
}
vec4 toClip(vec3 v) {
  const float N = 0.5, F = 30.0;
  return vec4(uLens.x / uLens.y * v.x, uLens.x * v.y + uLens.z * v.z,
              (F + N) / (F - N) * v.z - 2.0 * F * N / (F - N), v.z);
}
// A blade keeps its length and curves evenly from root to tip.
vec3 along(float s, float height, vec2 bend) {
  float a = max(length(bend), 1e-4);
  vec2 dir = bend / a;
  float side = (1.0 - cos(a * s)) / a * height;
  return vec3(dir.x * side, sin(a * s) / a * height, dir.y * side);
}
`;

export const bladeVertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 aBlade;  // x, z, height, flagged
layout(location=1) in vec3 aState;  // bend x, bend z, growth
${CAMERA}
out vec3 vColor;
void main() {
  float s = float(gl_VertexID >> 1) / 7.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float height = aBlade.z * aState.z;
  vec3 root = toView(vec3(aBlade.x, 0.0, aBlade.y));
  vec3 v = toView(vec3(aBlade.x, 0.0, aBlade.y) + along(s, height, aState.xy));
  vec3 ahead = toView(vec3(aBlade.x, 0.0, aBlade.y) + along(s + 0.05, height, aState.xy));
  vec2 t = ahead.xy - v.xy;
  vec2 normal = normalize(vec2(-t.y, t.x) + vec2(-1e-5, 0.0));
  float px = root.z / (uLens.x * uLens.w * 0.5);          // world size of one pixel here
  float width = max(mix(0.0135, 0.009, aBlade.w) * (1.0 - 0.8 * s * (1.0 - aBlade.w)), px * 0.55);
  v.xy += normal * side * width;
  float far = smoothstep(4.5, 13.0, root.z);
  vColor = mix(mix(uInk, uPaper, far * 0.66), uFlag, aBlade.w * step(0.02, aState.z));
  gl_Position = toClip(v);
  if (height < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const bladeFragment = `#version 300 es
precision mediump float;
in vec3 vColor;
out vec4 color;
void main() { color = vec4(vColor, 1.0); }`;

export const headVertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 aHead;   // x, y, z, radius
layout(location=1) in float aFocus; // 0..1 when inspected
${CAMERA}
out vec2 vUv;
out float vFocus;
void main() {
  vUv = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 2.0;
  vFocus = aFocus;
  vec3 v = toView(aHead.xyz);
  v.xy += vUv * aHead.w;
  gl_Position = toClip(v);
}`;

export const headFragment = `#version 300 es
precision highp float;
uniform vec3 uFlag, uInk;
in vec2 vUv;
in float vFocus;
out vec4 color;
void main() {
  float d = length(vUv);
  float aa = fwidth(d);
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0, d);
  float ring = (1.0 - smoothstep(0.07, 0.07 + aa, abs(d - mix(1.15, 1.6, vFocus)))) * vFocus;
  float alpha = max(disc, ring);
  if (alpha < 0.01) discard;
  color = vec4(mix(uInk, uFlag, step(d, 1.05)), alpha);
}`;
