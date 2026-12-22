import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { MathUtils, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { exhibits } from '../content/exhibits';
import poses from './poses.json';
import { get, isTall, motion, PANEL, span, spring, step, tileX, views, worldZoom } from './state';

export const DISTANCE = 16; // inside a world
export const NEAR = 9.5; // in the gallery: close enough for the alcoves to look deep
/** How far the camera leans with the pointer, in metres: about 3 degrees sideways and 1 up and down. */
const LEAN = [0.5, 0.15];
const FLOOR_LINE = 0.7; // how far down the screen the wall meets the floor
/** A world with its own view (see `views` in state.ts) sets its own camera. The rig blends toward it on the way in. */
const [flat, there] = [new Quaternion(), new Vector3()];

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** The journey between gallery and world: its aim eases in at this rate, and the journey follows it on a spring of this rate. */
const [AIM, JOURNEY] = [12, 6.2];
/** The camera's moves along the wall, and its lean with the pointer: springs, so they ease in as well as out. */
const [PAN, PAN_QUICK, LEAN_RATE] = [7.9, 22, 7];
/** The pointer arrives in uneven bursts, so where it points is itself eased at this rate before the camera follows it. */
const POINTER = 18;
const hand = { x: 0, y: 0, on: false };
/** Springs are worked in steps of this length, so the journey is the same at 30, 60 and 120 frames a second. */
const TICK = 1 / 240;
const journey = { x: 0, v: 0 };
const pan = { x: 0, v: 0 };
const leaning = [{ x: 0, v: 0 }, { x: 0, v: 0 }];

/** Moves the camera, the spotlights and the journey between gallery and world. */
export function Rig() {
  const { size, camera } = useThree();

  useEffect(() => {
    const s = get();
    if (s.open) [motion.t, motion.tv, motion.aim] = [1, 0, 1];
    // Start at the left end, on the strongest exhibit, with the row running off to the right.
    const reach = Math.max(0, (6 * poses.tile - span(size.width, size.height)) / 2 + 0.12);
    motion.x = MathUtils.clamp(s.focus >= 0 ? tileX(s.focus) : -Infinity, -reach, reach);
  }, []);

  const railEl = useRef<HTMLElement | null>(null);
  const railX = useRef(NaN);

  useFrame((_, delta) => {
    const dt = step(delta);
    const { focus, open, quick } = get();
    const m = motion;
    const cam = (m.camera = camera) as PerspectiveCamera;

    // A critically damped spring runs the whole journey, so it can turn back at any moment. It chases an aim that eases in,
    // so it sets off without a jolt and covers less ground in any one frame.
    const goal = open ? 1 : 0;
    if (m.still) [m.t, m.tv, m.aim] = [goal, 0, goal];
    else if (m.t !== goal || m.tv !== 0 || m.aim !== goal) {
      [journey.x, journey.v] = [m.t, m.tv];
      const n = Math.max(1, Math.ceil(dt / TICK - 1e-6));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        m.aim = goal + (m.aim - goal) * Math.exp(-AIM * h);
        spring(journey, m.aim, JOURNEY, h);
      }
      [m.t, m.tv] = [journey.x, journey.v];
      if (Math.abs(goal - m.t) < 0.0004 && Math.abs(m.tv) < 0.002 && Math.abs(goal - m.aim) < 0.0004) [m.t, m.tv, m.aim] = [goal, 0, goal];
    }

    const lamp = m.still ? 1 : approach(quick ? 30 : 11, dt);
    for (let i = 0; i < 6; i++) {
      const target = focus < 0 ? 1 : i === focus ? 1.75 : 0.42;
      m.weight[i] += (target - m.weight[i]) * lamp;
    }

    // Along the wall: the phone scroller, the mouse, or the keyboard decides.
    const across = span(size.width, size.height);
    const reach = Math.max(0, (6 * poses.tile - across) / 2 + 0.12);
    // Ease where the pointer is, so the camera follows a smooth path, not each event as it lands.
    if (!hand.on || m.still) [hand.x, hand.y] = [m.pointer.x, m.pointer.y];
    else {
      const k = approach(POINTER, dt);
      hand.x += (m.pointer.x - hand.x) * k;
      hand.y += (m.pointer.y - hand.y) * k;
    }
    hand.on = m.pointer.active;
    let x = m.x;
    if (open) x = m.x;
    else if (m.scrollX !== null) x = m.scrollX;
    else if (m.pointer.active) x = MathUtils.clamp(hand.x * 1.5, -1, 1) * reach;
    else if (focus >= 0) x = MathUtils.clamp(tileX(focus), -reach, reach);
    if (m.scrollX !== null || m.still) [m.x, m.xv] = [x, 0];
    else {
      [pan.x, pan.v] = [m.x, m.xv];
      spring(pan, x, quick ? PAN_QUICK : PAN, dt);
      [m.x, m.xv] = [pan.x, pan.v];
    }

    // Lens and framing.
    const t = m.t;
    const tall = isTall(size.width, size.height);
    const distance = MathUtils.lerp(NEAR, DISTANCE, t);
    const galleryFov = MathUtils.radToDeg(2 * Math.atan(across / (2 * cam.aspect * distance)));
    const high = across / cam.aspect;
    const galleryY = poses.floor + (FLOOR_LINE - 0.5) * high;
    // The open world's own view, or on the way back, the view of the world being left.
    const view = views[open ?? exhibits[m.subject].slug];
    const field = view ? t : 0;
    // The camera leans after the pointer on a spring, never snapping to it.
    const leans = !(m.still || tall || !m.pointer.active);
    for (let k = 0; k < 2; k++) {
      const s = leaning[k];
      if (m.still) [s.x, s.v] = [0, 0];
      else {
        [s.x, s.v] = [m.lean[k], m.leanV[k]];
        spring(s, leans ? (k ? hand.y : hand.x) * LEAN[k] : 0, LEAN_RATE, dt);
      }
      [m.lean[k], m.leanV[k]] = [s.x, s.v];
    }
    const leanX = m.lean[0] * (1 - t);
    const leanY = m.lean[1] * (1 - t);

    cam.zoom = MathUtils.lerp(1, worldZoom(size.width, size.height), field);
    cam.fov = MathUtils.lerp(galleryFov, view?.fov ?? galleryFov, field);
    there.set(m.x + leanX, galleryY + leanY, distance);
    cam.position.lerpVectors(there, view?.pos ?? there, field);
    cam.quaternion.slerpQuaternions(flat, view?.quat ?? flat, field);

    // Slide the picture out from behind the write-up.
    const dx = tall ? 0 : (-Math.min(PANEL, size.width * 0.4) / 2) * t;
    const dy = tall ? size.height * MathUtils.lerp(0.2, 0.238, field) * t : 0;
    // The wall itself stays put as the camera leans, so everything in front of and behind it slides.
    cam.setViewOffset(size.width, size.height, dx - (leanX * size.width) / across, dy + (leanY * size.height) / high, size.width, size.height);
    cam.updateProjectionMatrix();

    // Keep the links lined up with the alcoves they belong to.
    if (m.scrollX === null) {
      railEl.current ??= document.querySelector<HTMLElement>('[data-rail]');
      const px = Math.round((-m.x * size.width * 100) / across) / 100;
      if (railEl.current && px !== railX.current) {
        railX.current = px;
        railEl.current.style.transform = `translate3d(${px}px,0,0)`;
      }
    } else railX.current = NaN;
  }, -2);
  return null;
}
