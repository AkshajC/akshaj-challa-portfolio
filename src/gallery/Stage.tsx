import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { lazy, Suspense, use, useEffect, useMemo, useRef, useState } from 'react';
import { Color, type Group, NoToneMapping, type Object3D, PCFShadowMap } from 'three';
import { studio, surroundings } from './env';
import { Exhibits, type Glass } from './Exhibits';
import { Finish } from './finish';
import { Floor } from './Floor';
import { assets, small } from './models';
import { NEAR, Rig } from './Rig';
import { get, motion, set, useGallery } from './state';
import { Wall } from './Wall';

const Cuts = lazy(() => import('../worlds/scanner/Cuts').then((m) => ({ default: m.Cuts })));

function Ready() {
  const frames = useMemo(() => ({ n: 0, culled: [] as Object3D[] }), []);
  useFrame(({ scene }) => {
    // Draw everything once, on screen or not, so nothing hitches the first time it comes into view.
    if (frames.n === 0) scene.traverse((o) => void (o.frustumCulled && ((o.frustumCulled = false), frames.culled.push(o))));
    if (frames.n === 2) for (const o of frames.culled) o.frustumCulled = true;
    // Wait for shaders and textures to settle before fading out the still picture.
    if (++frames.n === 4) set({ live: true });
  });
  return null;
}

function World() {
  const { nodes, stone, around } = use(assets);
  const gl = useThree((s) => s.gl);
  const env = useMemo(() => surroundings(gl, around), [gl, around]);
  const front = useMemo(() => studio(gl), [gl]);
  const air = useRef<Group>(null);
  const [glass, setGlass] = useState<Glass | null>(null);
  const scanner = useGallery((s) => s.open === 'scanner');
  const [seen, see] = useState(false);
  useEffect(() => void (scanner && see(true)), [scanner]);
  return (
    <>
      <Wall nodes={nodes} stone={stone} air={air} />
      <Exhibits nodes={nodes} env={env} studio={front} onGlass={setGlass} />
      {glass && <Floor hide={nodes['ai-research-glass']} show={glass.stand} skip={air} />}
      <Suspense fallback={null}>{seen && <Cuts />}</Suspense>
      {glass && <Ready />}
    </>
  );
}

/**
 * Slower machines give up bloom first, then smooth edges, then resolution. If none of it helps, the limit is
 * somewhere else (a phone or laptop saving power caps every page at 30), so the full picture comes back.
 */
function Pace({ level, onLevel }: { level: number; onLevel: (n: number) => void }) {
  const watch = useRef({ frames: 0, time: 0, before: 0, done: false, wait: 1.5 });
  useFrame((_, delta) => {
    const w = watch.current;
    if (w.done || !get().live || document.hidden) return;
    if ((w.wait -= delta) > 0) return;
    if (delta > 0.25) return void ([w.frames, w.time] = [0, 0]); // the tab was away
    w.frames++;
    if ((w.time += delta) < 1.6) return;
    const fps = w.frames / w.time;
    [w.frames, w.time, w.wait] = [0, 0, 0.6];
    if (fps > 54) return void (level && (w.done = true));
    if (!level) w.before = fps;
    if (level < 3) return onLevel(level + 1);
    // If all of that barely helped, the drawing is not what is slow (a battery saver may hold the screen to 30), so put it all back.
    w.done = true;
    if (fps < w.before * 1.15) onLevel(0);
  });
  return null;
}

// Without the models there is nothing to show, so the still picture stays.
assets.catch(() => set({ failed: true }));

export default function Stage() {
  const [level, setLevel] = useState(0);
  const finish = useMemo(() => new Finish(), []);
  motion.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const full = Math.min(devicePixelRatio, 2);
  return (
    <Canvas
      className="stage"
      aria-hidden="true"
      dpr={level > 2 ? Math.max(1, full - 0.6) : full}
      shadows={{ type: PCFShadowMap }}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', toneMapping: NoToneMapping }}
      camera={{ position: [0, 1, NEAR], fov: 34, near: 0.5, far: 60 }}
      onCreated={({ gl, scene }) => {
        scene.background = new Color('#000');
        gl.domElement.addEventListener('webglcontextlost', () => set({ failed: true, live: false }));
      }}
    >
      <Pace level={level} onLevel={setLevel} />
      <Rig />
      <Suspense fallback={null}>
        <World />
      </Suspense>
      <EffectComposer multisampling={level > 1 ? 0 : 4} enableNormalPass={false}>
        {small || level > 0 ? <></> : <Bloom mipmapBlur luminanceThreshold={3.2} luminanceSmoothing={0.4} intensity={0.55} radius={0.62} />}
        <primitive object={finish} />
      </EffectComposer>
    </Canvas>
  );
}
