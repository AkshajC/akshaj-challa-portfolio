import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { MathUtils, type PerspectiveCamera } from 'three';
import poses from './poses.json';
import { get, isTall, motion, PANEL, span, tileX, worldZoom } from './state';

export const DISTANCE = 16; // inside a world
export const NEAR = 9.5; // in the gallery: close enough for the alcoves to look deep
/** How far the camera leans with the pointer, in metres: about 3 degrees sideways and 1 up and down. */
const LEAN = [0.5, 0.15];
const FLOOR_LINE = 0.7; // how far down the screen the wall meets the floor
/** The scanner's camera: a wider lens, lower and tilted down over the field. */
const FIELD_VIEW = { fov: 42, y: poses.floor + 1.95, pitch: 0.2 };

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Moves the camera, the spotlights and the journey between gallery and world. */
export function Rig() {
  const { size, camera } = useThree();

  useEffect(() => {
    const s = get();
    if (s.open) [motion.t, motion.tv] = [1, 0];
    // Start at the left end, on the strongest exhibit, with the row running off to the right.
    const reach = Math.max(0, (6 * poses.tile - span(size.width, size.height)) / 2 + 0.12);
    motion.x = MathUtils.clamp(s.focus >= 0 ? tileX(s.focus) : -Infinity, -reach, reach);
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 20);
    const { focus, open, quick } = get();
    const m = motion;
    const cam = (m.camera = camera) as PerspectiveCamera;

    // One critically damped spring runs the whole journey, so it can turn back at any moment.
    const goal = open ? 1 : 0;
    if (m.still) [m.t, m.tv] = [goal, 0];
    else {
      const w = 5.4;
      for (let i = 0; i < 2; i++) {
        m.tv += (w * w * (goal - m.t) - 2 * w * m.tv) * (dt / 2);
        m.t += m.tv * (dt / 2);
      }
      if (Math.abs(goal - m.t) < 0.0004 && Math.abs(m.tv) < 0.002) [m.t, m.tv] = [goal, 0];
    }

    const lamp = m.still ? 1 : approach(quick ? 30 : 11, dt);
    for (let i = 0; i < 6; i++) {
      const target = focus < 0 ? 1 : i === focus ? 1.75 : 0.42;
      m.weight[i] += (target - m.weight[i]) * lamp;
    }

    // Along the wall: the phone scroller, the mouse, or the keyboard decides.
    const across = span(size.width, size.height);
    const reach = Math.max(0, (6 * poses.tile - across) / 2 + 0.12);
    let x = m.x;
    if (open) x = m.x;
    else if (m.scrollX !== null) x = m.scrollX;
    else if (m.pointer.active) x = MathUtils.clamp(m.pointer.x * 1.5, -1, 1) * reach;
    else if (focus >= 0) x = MathUtils.clamp(tileX(focus), -reach, reach);
    m.x = m.scrollX !== null || m.still ? x : m.x + (x - m.x) * approach(quick ? 14 : 5, dt);

    // Lens and framing.
    const t = m.t;
    const tall = isTall(size.width, size.height);
    const distance = MathUtils.lerp(NEAR, DISTANCE, t);
    const galleryFov = MathUtils.radToDeg(2 * Math.atan(across / (2 * cam.aspect * distance)));
    const high = across / cam.aspect;
    const galleryY = poses.floor + (FLOOR_LINE - 0.5) * high;
    const field = open === 'scanner' || (!open && poses.poses && m.subject === 0) ? t : 0;
    const lean = m.still || tall || !m.pointer.active ? [0, 0] : [m.pointer.x * LEAN[0], m.pointer.y * LEAN[1]];
    for (const k of [0, 1]) m.lean[k] = m.still ? 0 : m.lean[k] + (lean[k] - m.lean[k]) * approach(4.5, dt);
    const [leanX, leanY] = m.lean.map((v) => v * (1 - t));

    cam.zoom = MathUtils.lerp(1, worldZoom(size.width, size.height), field);
    cam.fov = MathUtils.lerp(galleryFov, FIELD_VIEW.fov, field);
    cam.position.set(MathUtils.lerp(m.x + leanX, tileX(0), field), MathUtils.lerp(galleryY + leanY, FIELD_VIEW.y, field), distance);
    cam.rotation.set(-FIELD_VIEW.pitch * field, 0, 0);

    // Slide the picture out from behind the write-up.
    const dx = tall ? 0 : (-Math.min(PANEL, size.width * 0.4) / 2) * t;
    const dy = tall ? size.height * MathUtils.lerp(0.2, 0.238, field) * t : 0;
    // The wall itself stays put as the camera leans, so everything in front of and behind it slides.
    cam.setViewOffset(size.width, size.height, dx - (leanX * size.width) / across, dy + (leanY * size.height) / high, size.width, size.height);
    cam.updateProjectionMatrix();

    // Keep the links lined up with the alcoves they belong to.
    if (m.scrollX === null) {
      const rail = document.querySelector<HTMLElement>('[data-rail]');
      if (rail) rail.style.transform = `translate3d(${(-m.x * size.width) / across}px,0,0)`;
    }
  }, -2);
  return null;
}
