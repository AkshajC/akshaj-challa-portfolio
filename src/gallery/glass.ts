import {
  Box3, Group, HalfFloatType, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, PerspectiveCamera, PlaneGeometry, type Scene, type Texture, Vector2, Vector3,
  Vector4, type WebGLRenderer, WebGLRenderTarget,
} from 'three';

/** Things the glass can be seen through to. The rest of the scene never needs drawing twice. */
export const BEHIND = 1;

/** Seen through the front of a glass block, its sides are perfect mirrors: light cannot leave at that angle. */
function innerSides(env: Texture) {
  const m = new MeshStandardMaterial({ color: '#b4e4e8', metalness: 1, roughness: 0.02, envMap: env });
  const [w, h, d, up] = [1.08, 1.34, 0.3, 0.075 + 0.67];
  const [e, t] = [0.006, 0.05];
  const g = new Group();
  const face = (a: number, b: number, at: [number, number, number], rx: number, ry: number) => {
    // Cast glass is never quite flat. Bowed normals spread the lamp, the wall and the shelf along each side.
    const shape = new PlaneGeometry(a, b, 12, 24);
    const { position, normal } = shape.attributes;
    for (let i = 0; i < normal.count; i++) {
      const [u, v] = [position.getX(i) / a, position.getY(i) / b];
      const [nx, ny] = [u * 0.9 + 0.05 * Math.sin(v * 17), v * 0.9 + 0.06 * Math.sin(v * 9 + u * 5)];
      const l = Math.hypot(nx, ny, 1);
      normal.setXYZ(i, nx / l, ny / l, 1 / l);
    }
    const p = new Mesh(shape, m);
    p.position.set(...at);
    p.rotation.set(rx, ry, 0);
    p.layers.set(BEHIND);
    g.add(p);
  };
  face(d - t, h - t, [-w / 2 + e, up, 0], 0, Math.PI / 2);
  face(d - t, h - t, [w / 2 - e, up, 0], 0, -Math.PI / 2);
  face(w - t, d - t, [0, up + h / 2 - e, 0], Math.PI / 2, 0);
  face(w - t, d - t, [0, up - h / 2 + e, 0], -Math.PI / 2, 0);
  return { group: g, material: m };
}

/**
 * Real refraction for one object. Three's own glass redraws the whole screen to look through it.
 * This redraws only the patch the block covers, which costs about a tenth as much.
 */
export function castGlass(block: Mesh, env: Texture) {
  const target = new WebGLRenderTarget(768, 960, { type: HalfFloatType, samples: 4 });
  let level = 0;
  const uniforms = { uBack: { value: target.texture }, uPatch: { value: new Vector4(0, 0, 1, 1) }, uView: { value: new Vector2(1, 1) }, uEdge: { value: 1 } };
  const material = new MeshPhysicalMaterial({ color: '#000', roughness: 0.03, ior: 1.46, specularIntensity: 0.45, envMap: env });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvFace = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uBack;\nuniform vec4 uPatch;\nuniform vec2 uView;\nuniform float uEdge;\nvarying vec3 vFace;')
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 n = normalize(normal);
  float facing = clamp(dot(n, normalize(vViewPosition)), 0.0, 1.0);
  vec2 at = (gl_FragCoord.xy / uView - uPatch.xy) / uPatch.zw - n.xy * vec2(0.05, 0.05);
  // Longer paths through the block come out deeper in colour.
  vec3 tint = pow(vec3(0.3, 0.77, 0.82), vec3(0.42 / max(facing, 0.35)));
  float fresnel = 0.035 + 0.965 * pow(1.0 - facing, 5.0);
  outgoingLight += texture2D(uBack, clamp(at, 0.002, 0.998)).rgb * tint * (1.0 - fresnel);
  // The rounded edges gather light from all around the block, so they burn bright, most of all under the lamp.
  vec3 f = abs(normalize(vFace));
  float edge = smoothstep(0.02, 0.3, 1.0 - max(f.x, max(f.y, f.z)));
  outgoingLight += vec3(0.62, 0.95, 1.0) * edge * uEdge;
}
#include <opaque_fragment>`,
      );
  };
  block.material = material;
  const sides = innerSides(env);

  // Glass inside a mirror costs a second pass, so the floor's reflection gets a plain tinted block.
  const stand = new Mesh(block.geometry, new MeshPhysicalMaterial({ color: '#2f7f8a', transparent: true, opacity: 0.3, roughness: 0.2, envMap: env, depthWrite: false }));
  stand.position.copy(block.position), stand.scale.copy(block.scale), stand.quaternion.copy(block.quaternion);
  stand.visible = false;

  const eye = new PerspectiveCamera();
  eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
  eye.layers.set(BEHIND);
  block.geometry.computeBoundingBox();
  const box = block.geometry.boundingBox as Box3;
  const p = new Vector3();
  const crop = new Matrix4();

  return {
    stand,
    sides: sides.group,
    light(level: number) {
      material.envMapIntensity = sides.material.envMapIntensity = level;
      (stand.material as MeshPhysicalMaterial).envMapIntensity = level;
      uniforms.uEdge.value = 0.42 * level;
    },
    /** Draw what lies behind the block. */
    look(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, root: Object3D) {
      camera.updateMatrixWorld();
      root.updateWorldMatrix(true, true);
      let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(block.matrixWorld).project(camera);
        x0 = Math.min(x0, p.x), x1 = Math.max(x1, p.x), y0 = Math.min(y0, p.y), y1 = Math.max(y1, p.y);
      }
      x0 = Math.max(-1.1, x0 - 0.01), x1 = Math.min(1.1, x1 + 0.01), y0 = Math.max(-1.1, y0 - 0.01), y1 = Math.min(1.1, y1 + 0.01);
      if (x1 <= x0 || y1 <= y0 || !root.visible) return;
      const w = x1 - x0, h = y1 - y0;
      uniforms.uPatch.value.set((x0 + 1) / 2, (y0 + 1) / 2, w / 2, h / 2);
      gl.getDrawingBufferSize(uniforms.uView.value);
      crop.set(2 / w, 0, 0, -(x0 + x1) / w, 0, 2 / h, 0, -(y0 + y1) / h, 0, 0, 1, 0, 0, 0, 0, 1);
      eye.matrixWorld.copy(camera.matrixWorld);
      eye.matrixWorldInverse.copy(camera.matrixWorldInverse);
      eye.projectionMatrix.multiplyMatrices(crop, camera.projectionMatrix);
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      const before = gl.getRenderTarget();
      const shadows = gl.shadowMap.autoUpdate;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(target);
      gl.clear();
      gl.render(scene, eye);
      gl.setRenderTarget(before);
      gl.shadowMap.autoUpdate = shadows;
    },
    /** At 30 frames a second the patch behind the glass is drawn smaller and with lighter smoothing. */
    quality(to: number) {
      if (to === level) return;
      level = to;
      target.setSize(to ? 576 : 768, to ? 720 : 960);
      target.samples = to > 1 ? 0 : to ? 2 : 4;
      target.dispose();
    },
    dispose: () => target.dispose(),
  };
}
