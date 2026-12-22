import { useSyncExternalStore } from 'react';
import type { Camera, Quaternion, Vector3 } from 'three';
import { bySlug } from '../content/exhibits';

/** What the visitor chose. React re-renders on these. */
export interface State {
  focus: number; // -1 when nothing is spotlit
  open: string | null;
  /** Keyboard moves skip the slow parts of the animation. */
  quick: boolean;
  live: boolean; // the 3D scene has drawn its first frame
  failed: boolean;
}

let state: State = { focus: -1, open: null, quick: false, live: false, failed: false };
const listeners = new Set<() => void>();
export const get = () => state;
export function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const useGallery = <T,>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state), () => pick(state));

/** The longest step any motion takes in one frame, in seconds. A stall or a tab coming back never throws things forward. */
export const STEP = 0.05;
export const step = (delta: number) => (delta > 0 ? Math.min(delta, STEP) : 0);

/**
 * A critically damped spring, solved exactly rather than stepped, so it follows the same path at 30, 60 or 120 frames a second.
 * `s.x` is where it is, `s.v` how fast it is going, `w` how quickly it settles (95% there after 4.74 / w seconds).
 */
export function spring(s: { x: number; v: number }, goal: number, w: number, dt: number) {
  const d = s.x - goal;
  const c = s.v + w * d;
  const e = Math.exp(-w * dt);
  s.x = goal + (d + c * dt) * e;
  s.v = (s.v - w * c * dt) * e;
}

/**
 * How the scene is drawn. 0 draws every frame the screen shows. 1 holds a steady 30 with lighter effects, for a machine or a
 * battery saver that cannot keep 60, since an even 30 looks smoother than one that wavers between 40 and 60. 2 is lighter still.
 */
export const pace = { level: 0 };

/** What is moving. Written once per frame and read by the scene, never by React. */
export const motion = {
  t: 0, // 0 in the gallery, 1 inside a world
  tv: 0,
  /** Where the journey is heading, eased in, so it starts gently instead of with a jolt. */
  aim: 0,
  /** How fast the camera is moving along the wall. */
  xv: 0,
  leanV: [0, 0],
  subject: 0, // the exhibit that is flying, kept while it returns
  weight: new Float32Array(6).fill(1),
  x: 0, // camera position along the wall, in metres
  lean: [0, 0], // how far the camera leans off that line with the pointer
  pointer: { x: 0, y: 0, active: false },
  camera: null as Camera | null,
  still: false,
  /** Set by the phone layout, where a native scroller moves the wall. */
  scrollX: null as number | null,
};

/**
 * A world that frames its own shots registers a view here under its slug, and writes it every frame before the rig runs
 * (a useFrame with priority below -2). While that world is open, or flying back from it, the rig blends the camera from
 * the gallery's toward this view as the journey goes. The gallery also steps aside for it: the alcove's spotlight dims to
 * nothing and the flown object hides once it lands, so the world brings its own light and, if it wants, its own copy.
 */
export interface WorldView { pos: Vector3; quat: Quaternion; fov: number }
export const views: Record<string, WorldView> = {};

export function go(slug: string | null, push = true) {
  const i = bySlug(slug);
  if (i >= 0) {
    motion.subject = i;
    set({ open: slug, focus: i });
  } else set({ open: null });
  if (push) history.pushState({}, '', slug ? `/${slug}` : '/');
}

/** Metres of wall across the screen, and how wide one alcove is on it. */
export const TILE = 2.1;
export const isTall = (w: number, h: number) => w / h < 1.15;
export const span = (w: number, h: number) => (isTall(w, h) ? TILE / Math.min(0.78, 420 / w) : 9.2);
export const tileX = (i: number) => (i - 2.5) * TILE;
export const worldZoom = (w: number, h: number) => (isTall(w, h) ? 0.5 : 1);
export const PANEL = 420; // width of the write-up beside a world
