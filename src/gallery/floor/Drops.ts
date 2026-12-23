import { AdditiveBlending, type Camera, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { FLOOR } from '../stone';

// A narrow vertical surface in the scene, so the planar camera sees the
// streak and its rebound too. All distances are metres above the water.
const splash = /* glsl */ `
uniform float age, fall, strength;
varying vec2 p;
float bead(vec2 q, vec2 radius) {
  vec2 d = q / radius;
  return exp(-dot(d,d));
}
void main() {
  float light = 0.0;
  if (age < 0.0) {
    float speed = 9.81 * (fall + age);
    float y = -age * (speed - 4.905 * age);
    float trail = 0.012 + speed * 0.015;
    vec2 q = p - vec2(0., y);
    light = 1.9 * bead(q, vec2(0.004, 0.008))
          + 0.76 * bead(q - vec2(0., trail * 0.4), vec2(0.0025, trail * 0.42));
  } else {
    // One rebound in free fall, and the short, flared lip of the cavity.
    float y = age * (1.43 - 4.905 * age);
    light = 1.7 * bead(p - vec2(0.024 * age, y), vec2(0.0045, 0.006));
    float t = min(1.0, age / 0.18);
    float radius = 0.012 + 0.069 * t;
    float h = 0.048 * 4.0 * t * (1.0 - t);
    float x = abs(p.x) / radius;
    float rim = h * (0.23 + 0.77*x*x) * (1.0 + 0.13*sin(227.0*p.x));
    light += (1.0-t) * (0.32 + x*x) * (1.0-smoothstep(0.88,1.09,x))
          * exp(-pow(abs(p.y - rim) / 0.006, 2.0));
  }
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.84) * light * strength, 1.0);
}`;

function obstacles() {
  return Array.from(document.querySelectorAll('.gallery .label, .gallery .intro h1, .gallery .intro p'),
    (el) => el.getBoundingClientRect());
}

function clear(x: number, y: number, boxes: DOMRect[]) {
  return boxes.every(b => x < b.left - 12 || x > b.right + 12 || y < b.top - 12 || y > b.bottom + 12);
}

export function drops() {
  const uniforms = { age: { value: 0 }, fall: { value: 0 }, strength: { value: 0 } };
  const mesh = new Mesh(new PlaneGeometry(0.2, 1).translate(0, 0.5, 0), new ShaderMaterial({
    uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy * vec2(1.0, modelMatrix[1].y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: splash,
  }));
  mesh.visible = false;
  const hit = new Vector3(0, 0, -Infinity); // floor x, z, impact time
  let lastX = -1;
  const point = new Vector3();
  let seed = 320;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let next = 1.65, falling = false, pair = false;
  function aim(camera: Camera) {
    const boxes = obstacles();
    for (let n = 0; n < 96; n++) {
      const x = 0.09 + 0.82 * random(), y = 0.785 + 0.134 * random();
      const gap = Math.abs(x - lastX);
      if (gap < (pair ? 0.17 : 0.23) || (pair && gap > 0.29)) continue;
      if (!clear(x * innerWidth, y * innerHeight, boxes)) continue;
      // Intersect a camera ray with the water, then keep the source fixed in the room.
      point.set(2 * x - 1, 1 - 2 * y, 0).unproject(camera).sub(camera.position);
      point.multiplyScalar((FLOOR - camera.position.y) / point.y).add(camera.position);
      if (Math.hypot(point.x - hit.x, point.z - hit.y) < 0.85) continue;
      mesh.position.copy(point);
      const top = point.set(2 * x - 1, 1, 0).unproject(camera).sub(camera.position);
      const height = camera.position.y - FLOOR + top.y * (mesh.position.z - camera.position.z) / top.z;
      mesh.scale.y = height + 0.2;
      uniforms.fall.value = Math.sqrt(2 * height / 9.81);
      return true;
    }
    return false;
  }

  return {
    mesh, hit,
    reset() {
      mesh.visible = falling = pair = false;
      hit.z = -Infinity;
      next = 1.65;
    },
    advance(camera: Camera, now: number, strength: number) {
      mesh.visible = false;
      if (!falling && now >= next - 1.15) {
        falling = aim(camera);
        if (!falling) next = now + 1.6;
      }
      if (falling && now >= next) {
        falling = false;
        const screen = point.copy(mesh.position).project(camera);
        const x = (screen.x + 1) / 2, y = (1 - screen.y) / 2;
        // A pan or resize during the fall can put the landing behind the type.
        if (x < 0.03 || x > 0.97 || y < 0.71 || y > 0.97 || Math.abs(x - lastX) < 0.15 ||
            !clear(x * innerWidth, y * innerHeight, obstacles())) {
          next = now + 1.7;
          return;
        }
        hit.set(mesh.position.x, mesh.position.z, next);
        lastX = x;
        pair = !pair && random() < 0.24;
        next += pair ? 1.55 + random() * 0.22 : 6 + random() * 4;
      }
      const age = now - (falling ? next : hit.z);
      if (age < -uniforms.fall.value || age > 0.31) return;
      mesh.visible = true;
      if (age >= 0) mesh.scale.y = 0.15;
      uniforms.age.value = age;
      uniforms.strength.value = strength;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
