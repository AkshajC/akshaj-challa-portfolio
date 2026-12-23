import {
  HalfFloatType, Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer,
} from 'three';

// 16 × 8 metres in world space. Each texel holds height, velocity and the two
// derivatives of height. A single filtered lookup gives the floor its normal.
const update = /* glsl */ `
uniform sampler2D previous;
uniform vec3 impulse;
uniform float dt, dx;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(previous, 0);
  vec2 p = gl_FragCoord.xy * dx - vec2(8.0, 1.0);
  float edge = float(min(min(i.x, i.y), min(size.x - i.x - 1, size.y - i.y - 1)));
  if (edge < 1.0) { gl_FragColor = vec4(0.0); return; }

  vec2 state = texelFetch(previous, i, 0).rg;
  float l = texelFetch(previous, i - ivec2(1,0), 0).r;
  float r = texelFetch(previous, i + ivec2(1,0), 0).r;
  float b = texelFetch(previous, i - ivec2(0,1), 0).r;
  float t = texelFetch(previous, i + ivec2(0,1), 0).r;
  float laplacian = (l + r + b + t - 4.0 * state.x) / (dx * dx);
  // Slight variations in depth change propagation speed. At both resolutions
  // speed * dt / dx stays below the 2D stability bound of 1/sqrt(2).
  float speed = 0.72 + 0.019 * sin(4.7*p.x + 2.1*p.y) * cos(5.3*p.y - p.x);
  float v = state.y + speed * speed * laplacian * dt;
  vec2 d = p - impulse.xy;
  if (impulse.z != 0.0) v += impulse.z * exp(-dot(d,d) / 0.0032) * dt;
  // Absorb outgoing waves at the boundary instead of reflecting off the grid.
  float absorb = smoothstep(0.0, 0.55, edge * dx);
  v *= exp(-dt * (1.4 + 24.0 * (1.0 - absorb)));
  gl_FragColor = vec4(state.x + dt * v, v, vec2(r-l, t-b) / (2.0 * dx));
}`;

export function waves(light: boolean) {
  const width = light ? 384 : 512;
  const dt = 1 / (light ? 30 : 60);
  const target = () => new WebGLRenderTarget(width, width / 2, { type: HalfFloatType, depthBuffer: false });
  let read = target(), write = target();
  const eye = new OrthographicCamera();
  const uniforms = {
    previous: { value: read.texture }, impulse: { value: new Vector3() },
    dt: { value: dt }, dx: { value: 16 / width },
  };
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: update,
  }));
  quad.frustumCulled = false;
  let time = 0;
  let clear = true;
  return {
    light,
    advance(gl: WebGLRenderer, now: number, hit: Vector3) {
      const before = gl.getRenderTarget();
      if (clear) {
        gl.setRenderTarget(read);
        const alpha = gl.getClearAlpha();
        gl.setClearAlpha(0);
        gl.clear();
        gl.setClearAlpha(alpha);
        time = Math.max(hit.z, now - 0.05);
        clear = false;
      }
      // A damped, oscillating point force from the collapsing cavity. No
      // prescribed ring shape: both impacts evolve in the same field.
      while (time + dt <= now) {
        time += dt;
        const age = time - hit.z;
        const force = age < 0 || age > 1.05 ? 0 : -13.2 * Math.sin(18 * age) * Math.exp(-2.6 * age);
        uniforms.impulse.value.set(hit.x, hit.y, force);
        uniforms.previous.value = read.texture;
        gl.setRenderTarget(write);
        gl.render(quad, eye);
        [read, write] = [write, read];
      }
      gl.setRenderTarget(before);
      return read.texture;
    },
    reset() { clear = true; },
    dispose() {
      read.dispose();
      write.dispose();
      quad.geometry.dispose();
      quad.material.dispose();
    },
  };
}
