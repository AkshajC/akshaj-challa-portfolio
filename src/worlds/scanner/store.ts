import { useSyncExternalStore } from 'react';
import { cuts, START_FLAGGED } from './layout';

export type Step = 'day' | 'cuts' | 'flag';
export interface ScannerState {
  step: Step;
  subject: 'odd' | 'plain';
  cut: number; // how many cuts have been made
  playing: boolean;
  flagged: number;
  inspected: number;
  byButton: boolean;
  paused: boolean;
}

const start: ScannerState = { step: 'day', subject: 'odd', cut: 0, playing: false, flagged: START_FLAGGED, inspected: -1, byButton: false, paused: false };
let state = start;
const listeners = new Set<() => void>();
export const scanner = {
  get: () => state,
  set(patch: Partial<ScannerState>) {
    state = { ...state, ...patch };
    listeners.forEach((f) => f());
  },
  reset: () => scanner.set(start),
  show(step: Step) {
    scanner.set({ step, inspected: -1, byButton: false, ...(step === 'cuts' ? { cut: 0, playing: true } : { playing: false }) });
  },
  isolate: (subject: 'odd' | 'plain') => scanner.set({ subject, cut: 0, playing: true }),
  steps: () => cuts[state.subject].steps,
};
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const useScanner = <T,>(pick: (s: ScannerState) => T) => useSyncExternalStore(subscribe, () => pick(state), () => pick(start));
