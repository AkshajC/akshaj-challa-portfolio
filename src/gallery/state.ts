import { useSyncExternalStore } from 'react';
import type { Camera } from 'three';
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

/** What is moving. Written once per frame and read by the scene, never by React. */
export const motion = {
  t: 0, // 0 in the gallery, 1 inside a world
  tv: 0,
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
