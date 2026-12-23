import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { Suspense, use, useEffect, useMemo, useRef, useState } from 'react';
import { Color, type Group, NoToneMapping, type Object3D, PCFShadowMap } from 'three';
import { studio, surroundings } from './env';
import { Drive } from '../worlds/formula-slug/Scene';
import { Haggler } from '../worlds/haggler/Scene';
import { Story } from '../worlds/scanner/Scene';
import { Usaco } from '../worlds/usaco/Scene';
import { VexScene } from '../worlds/vex/Scene';
import { Exhibits, type Glass, warm } from './Exhibits';
import { Finish } from './finish';
import { Floor } from './Floor';
import { assets, small } from './models';
import { NEAR, Rig } from './Rig';
import { get, motion, pace, set } from './state';
import { Wall } from './Wall';

function Ready() {
  const frames = useMemo(() => ({ n: 0, culled: [] as Object3D[] }), []);
  useFrame(({ scene }) => {
    // Draw everything once, on screen or not, so nothing hitches the first time it comes into view. One of those frames
    // shows every object as it looks in its own world, so opening one never stops to build its shaders halfway through.
    if (frames.n === 0) scene.traverse((o) => void (o.frustumCulled && ((o.frustumCulled = false), frames.culled.push(o))));
    warm.studio = frames.n === 0;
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
  return (
    <>
      <Wall nodes={nodes} stone={stone} air={air} />
      <Exhibits nodes={nodes} env={env} studio={front} onGlass={setGlass} />
      {glass && <Floor hide={nodes['ai-research-glass']} show={glass.stand} skip={air} />}
      <Story env={front} />
      <Drive env={front} nodes={nodes} />
      <Usaco env={front} />
      <VexScene env={front} robot={nodes.vex} />
      <Haggler env={front} nodes={nodes} />
      {glass && <Ready />}
    </>
  );
}

/**
 * Draws a frame on each of the screen's own frames, timed by the screen rather than by when the code happens to run, so
 * every step of motion is even. At level 1 and up it draws every other one at 60 Hz (every fourth at 120): a steady 30.
 */
function Driver() {
  const advance = useThree((s) => s.advance);
  const clock = useThree((s) => s.clock);
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // 4 ms of slack lets a frame that the screen shows on time through, however the timestamps wobble.
      if (last >= 0 && pace.level > 0 && now - last < 1000 / 30 - 4) return;
      if (last < 0) clock.elapsedTime = now / 1000 - 1 / 60;
      last = now;
      advance(now / 1000);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [advance, clock]);
  return null;
}

/**
 * Watches the frame rate once the scene is live. If it holds below 48 for four seconds, whether the drawing is slow or a
 * battery saver holds the browser to 30, it moves to a steady 30 with lighter effects (level 1), and if even 30 does not
 * hold, to level 2. Changes wait until nothing is moving, so the one frame they cost is never seen mid-move.
 */
function Pace({ level, onLevel }: { level: number; onLevel: (n: number) => void }) {
  const watch = useRef({ frames: 0, time: 0, wait: 1.5, slow: 0, want: 0 });
  useFrame((_, delta) => {
    const w = watch.current;
    if (!get().live || document.hidden || level >= 2) return;
    if (w.want > level) {
      const still = (motion.t === 0 || motion.t === 1) && motion.tv === 0 && Math.abs(motion.xv) < 0.02;
      if (still) onLevel(w.want);
      return;
    }
    if (delta > 0.25) return void ([w.frames, w.time] = [0, 0]); // the tab was away
    if ((w.wait -= delta) > 0) return;
    w.frames++;
    if ((w.time += delta) < 2) return;
    const fps = w.frames / w.time;
    [w.frames, w.time] = [0, 0];
    const floor = level === 0 ? 48 : 27;
    w.slow = fps < floor ? w.slow + 1 : 0;
    if (w.slow >= 2) [w.want, w.slow, w.wait] = [level + 1, 0, 1];
  });
  return null;
}

// Without the models there is nothing to show, so the still picture stays.
assets.catch(() => set({ failed: true }));

export default function Stage() {
  const [level, setLevel] = useState(0);
  pace.level = level;
  const finish = useMemo(() => new Finish(), []);
  motion.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const full = Math.min(devicePixelRatio, 2);
  return (
    <Canvas
      className="stage"
      aria-hidden="true"
      dpr={level >= 2 ? 1 : level === 1 ? Math.max(1, full * 0.75) : full}
      frameloop="never"
      shadows={{ type: PCFShadowMap }}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', toneMapping: NoToneMapping }}
      camera={{ position: [0, 1, NEAR], fov: 34, near: 0.5, far: 60 }}
      onCreated={({ gl, scene }) => {
        scene.background = new Color('#000');
        gl.domElement.addEventListener('webglcontextlost', () => set({ failed: true, live: false }));
      }}
    >
      <Driver />
      <Pace level={level} onLevel={setLevel} />
      <Rig />
      <Suspense fallback={null}>
        <World />
      </Suspense>
      {/* Changing the smoothing rebuilds every effect, a long pause, so only the last resort gives it up. */}
      <EffectComposer multisampling={level >= 2 ? 0 : 4} enableNormalPass={false}>
        {small || level >= 2 ? <></> : <Bloom mipmapBlur luminanceThreshold={3.2} luminanceSmoothing={0.4} intensity={0.55} radius={0.62} />}
        <primitive object={finish} />
      </EffectComposer>
    </Canvas>
  );
}
