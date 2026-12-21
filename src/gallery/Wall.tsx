import { useFrame } from '@react-three/fiber';
import { type Ref, useMemo, useRef } from 'react';
import { AdditiveBlending, type Group, CylinderGeometry, type Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial } from 'three';
import { BEHIND } from './glass';
import type { Assets } from './models';
import poses from './poses.json';
import { motion, step, tileX } from './state';
import { FLOOR, LIGHT, noise, stone } from './stone';

const TOP = poses.height;
const GLASS = 4; // the alcove whose stone is seen through real glass
const spots = [0, 1, 2, 3, 4, 5];

/** Dust in the beam: a soft warm cone that thins out as it falls. */
const beam = () =>
  new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uPower: { value: 1 } },
    vertexShader: `varying vec3 vN, vV; varying float vDown;
void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); vDown = 0.5 - position.y / 1.7; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float uPower; varying vec3 vN, vV; varying float vDown;
void main() {
  float vD = clamp(vDown, 0.0, 1.0);
  float core = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.6);
  float fall = pow(1.0 - vD, 2.0) / (0.25 + vD * 2.2);
  gl_FragColor = vec4(mix(vec3(1.0, 0.76, 0.5), vec3(1.0, 0.88, 0.74), vD) * core * fall * 0.1 * uPower, 1.0);
}`,
  });

/** Low mist in front of the wall, on two sheets, so it slides against itself as the camera moves. */
const mist = () =>
  new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: `varying vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uPower; varying vec3 vAt;
${noise}
void main() {
  float up = vAt.y - (${FLOOR.toFixed(3)});
  vec2 p = vec2(vAt.x + vAt.z * 3.0, up);
  float a = noise(p * vec2(0.7, 2.6) + vec2(uTime * 0.045, 0.0));
  float b = noise(p * vec2(2.1, 6.5) + vec2(uTime * -0.07 + a * 1.4, uTime * 0.02));
  float c = noise(p * vec2(5.5, 13.0) + vec2(uTime * 0.05 + b, 0.0));
  float cloud = smoothstep(0.28, 0.95, a * 0.55 + b * 0.32 + c * 0.18);
  float low = smoothstep(0.0, 0.1, up) * exp(-up * up * 8.0);
  gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * (0.35 + cloud) * low * 0.021 * uPower, 1.0);
}`,
  });

export function Wall({ nodes, stone: pictures, air }: { nodes: Assets['nodes']; stone: Assets['stone']; air: Ref<Group> }) {
  const mats = useMemo(() => pictures.map((p) => ({ wall: stone(p.wall), inside: stone(p.inside) })), [pictures]);
  const beams = useMemo(() => spots.map(beam), []);
  const discs = useMemo(() => spots.map(() => new MeshBasicMaterial()), []);
  const ring = useMemo(() => new MeshStandardMaterial({ color: '#8d8a84', metalness: 1, roughness: 0.25, emissive: '#2a1c10' }), []);
  const haze = useMemo(mist, []);
  const cone = useMemo(() => new CylinderGeometry(0.1, 0.66, 1.7, 40, 1, true), []);
  const sheet = useMemo(() => new PlaneGeometry(26, 0.85), []);
  const lamps = useRef<Group>(null);

  useFrame((_, delta) => {
    const dark = Math.pow(1 - Math.min(1, motion.t), 1.6);
    if (!motion.still) haze.uniforms.uTime.value += step(delta);
    haze.uniforms.uPower.value = dark;
    haze.visible = dark > 0.01;
    if (lamps.current) lamps.current.visible = dark > 0.004;
    for (let i = 0; i < 6; i++) {
      const w = motion.weight[i] * dark;
      for (let k = 0; k < 2; k++) {
        const m = k ? mats[i].inside : mats[i].wall;
        m.uniforms.uLamp.value = w * LIGHT;
        m.uniforms.uRoom.value = dark;
        m.uniforms.uBlur.value = motion.t * 3.5;
      }
      beams[i].uniforms.uPower.value = w;
      // Only a swelling lamp is bright enough to glow past its rim.
      const b = 1.2 * w + 5.2 * w * w;
      discs[i].color.setRGB(b, b * (0.8 + 0.06 * w), b * (0.56 + 0.1 * w));
    }
  });

  const part = (name: string, material: ShaderMaterial, seen: boolean) => {
    const n = nodes[name] as Mesh; // compression keeps each model's offset and scale on its node
    return <mesh geometry={n.geometry} material={material} position={n.position} quaternion={n.quaternion} scale={n.scale} onUpdate={(m) => void (seen && m.layers.enable(BEHIND))} />;
  };
  // One spare stretch of cliff past each end keeps the stone running off the screen.
  return (
    <>
      {[-1, ...spots, 6].map((i) => {
        const k = (i + 6) % 6;
        return (
          <group key={i} position-x={tileX(i)}>
            {part(`wall${k}`, mats[k].wall, i === GLASS)}
            {part(`inside${k}`, mats[k].inside, i === GLASS)}
          </group>
        );
      })}
      <group ref={lamps}>
        {spots.map((i) => (
          <group key={i} position={[tileX(i), TOP - 0.014, -poses.lamp]}>
            <mesh rotation-x={Math.PI / 2} material={ring}><torusGeometry args={[0.125, 0.015, 10, 40]} /></mesh>
            <mesh rotation-x={Math.PI / 2} material={discs[i]}><circleGeometry args={[0.115, 40]} /></mesh>
          </group>
        ))}
      </group>
      <group ref={air}>
        {spots.map((i) => <mesh key={i} geometry={cone} material={beams[i]} position={[tileX(i), TOP - 0.88, -poses.lamp]} renderOrder={2} />)}
        {[0.22, 0.95].map((z) => <mesh key={z} geometry={sheet} material={haze} position={[0, FLOOR + 0.425, z]} renderOrder={3} />)}
      </group>
    </>
  );
}

