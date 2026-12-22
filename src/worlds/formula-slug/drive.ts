import { Quaternion, Vector3 } from 'three';
import { views } from '../../gallery/state';
import { Run } from './sim';

/**
 * What the scene and the page share while the run plays. The scene advances the run and frames the camera; the page reads
 * the run for its numbers and narration and sets the buttons' choices here. Nothing here re-renders React by itself.
 */
export const drive = {
  run: new Run(),
  /** Bumped on every restart, so the scene and the page notice a new run. */
  version: 0,
  playing: true,
  /** How many seconds of the run pass in one real second. */
  speed: 1,
  /** The camera rides behind the car (the "Follow the car" button). Lap 3 turns it on and lap 4 turns it off. */
  follow: false,
  /** The camera this world asks the rig for. */
  view: { pos: new Vector3(), quat: new Quaternion(), fov: 30 },
};
views['formula-slug'] = drive.view;

export function restart() {
  drive.run = new Run();
  drive.version++;
  drive.follow = false;
}

/**
 * Moves the run to `t` seconds in. Forward, it simply runs on. Back, it runs a fresh copy up to `t` (the run is seeded, so it
 * replays exactly), which takes at most about a quarter of a second for the whole run. A slight overshoot is left alone.
 */
export function seek(t: number) {
  if (t < drive.run.t - 0.3) restart();
  const ahead = t - drive.run.t;
  if (ahead > 0) drive.run.advance(ahead);
}

/** The plain-words name of what the car is doing. */
export function phaseWords(run: Run) {
  if (run.phase === 'grid') return 'On the start line';
  if (run.phase === 'mapping') return 'Mapping the track';
  if (run.phase === 'racing') return 'Racing the map it built';
  return 'Finished';
}
