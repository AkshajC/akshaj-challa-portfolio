import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, DoubleSide, EdgesGeometry, type Group, type LineSegments, type Mesh, type MeshBasicMaterial } from 'three';
import poses from '../../gallery/poses.json';
import { motion, step as frameStep, tileX } from '../../gallery/state';
import { BOX, HANG, unit } from './layout';
import { field } from './Pins';
import { scanner, useScanner } from './store';

const ALONG = [1, 0, 2]; // trade size runs up, volume across, strike in depth

/** The box that shrinks with every cut the forest makes. */
export function Cuts() {
  const { step, subject, cut, playing } = useScanner((s) => s);
  const group = useRef<Group>(null);
  const edges = useRef<LineSegments>(null);
  const whole = useRef<LineSegments>(null);
  const blade = useRef<Mesh>(null);
  const box = useMemo(() => ({ lo: [-1, -1, -1], hi: [1, 1, 1], show: 0, frames: 0 }), []);
  // Worked on every frame, so made once.
  const work = useMemo(() => ({ lo: [0, 0, 0], hi: [0, 0, 0], size: [0, 0, 0], mid: [0, 0, 0] }), []);
  const line = useMemo(() => new EdgesGeometry(new BoxGeometry(1, 1, 1)), []);

  useEffect(() => {
    if (!playing || step !== 'cuts') return;
    const total = scanner.steps().length;
    if (motion.still) return scanner.set({ cut: total, playing: false });
    if (cut >= total) return scanner.set({ playing: false });
    const timer = setTimeout(() => scanner.set({ cut: cut + 1 }), cut === 0 ? 1500 : 1150);
    return () => clearTimeout(timer);
  }, [playing, step, cut, subject]);

  useFrame((_, delta) => {
    if (!group.current || !edges.current || !blade.current) return;
    const dt = frameStep(delta);
    const want = step === 'cuts' && motion.t > 0.8 ? 1 : 0;
    box.show += (want - box.show) * (motion.still ? 1 : 1 - Math.exp(-dt * 5));
    group.current.visible = box.show > 0.01 || box.frames++ < 3; // drawn unseen at first, to be ready
    group.current.rotation.y = -field.turn;

    const { lo, hi, size, mid } = work;
    lo.fill(-1.04);
    hi.fill(1.04);
    const steps = scanner.steps();
    for (let k = 0; k < cut; k++) {
      const a = ALONG[steps[k].axis];
      const at = unit(steps[k].axis, steps[k].at);
      if (steps[k].keepBelow) hi[a] = Math.min(hi[a], at);
      else lo[a] = Math.max(lo[a], at);
    }
    const ease = motion.still ? 1 : 1 - Math.exp(-dt * 6.5);
    let moving = 0;
    for (let a = 0; a < 3; a++) {
      moving = Math.max(moving, Math.abs(lo[a] - box.lo[a]), Math.abs(hi[a] - box.hi[a]));
      box.lo[a] += (lo[a] - box.lo[a]) * ease;
      box.hi[a] += (hi[a] - box.hi[a]) * ease;
    }
    for (let a = 0; a < 3; a++) {
      size[a] = Math.max(0.03, (box.hi[a] - box.lo[a]) * BOX[a]);
      mid[a] = ((box.lo[a] + box.hi[a]) / 2) * BOX[a];
    }
    edges.current.position.set(mid[0], mid[1], mid[2]);
    edges.current.scale.set(size[0], size[1], size[2]);
    (edges.current.material as MeshBasicMaterial).opacity = box.show * 0.75;

    if (whole.current) (whole.current.material as MeshBasicMaterial).opacity = box.show * 0.2;

    // The blade is the face that is moving inward right now.
    const last = cut > 0 ? steps[cut - 1] : null;
    blade.current.visible = !!last;
    if (last) {
      const a = ALONG[last.axis];
      const face = (last.keepBelow ? box.hi[a] : box.lo[a]) * BOX[a];
      blade.current.position.set(a === 0 ? face : mid[0], a === 1 ? face : mid[1], a === 2 ? face : mid[2]);
      blade.current.scale.set(a === 0 ? 0.004 : size[0], a === 1 ? 0.004 : size[1], a === 2 ? 0.004 : size[2]);
      (blade.current.material as MeshBasicMaterial).opacity = box.show * (0.05 + Math.min(0.3, moving * 0.9));
    }
  });

  return (
    <group ref={group} position={[tileX(0), poses.floor + HANG[0], HANG[1]]}>
      <lineSegments ref={edges} geometry={line}>
        <lineBasicMaterial color="#e9e2d4" transparent depthWrite={false} />
      </lineSegments>
      <lineSegments ref={whole} geometry={line} scale={[BOX[0] * 2.08, BOX[1] * 2.08, BOX[2] * 2.08]}>
        <lineBasicMaterial color="#e9e2d4" transparent depthWrite={false} />
      </lineSegments>
      <mesh ref={blade}>
        <boxGeometry />
        <meshBasicMaterial color="#e9e2d4" transparent depthWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}
