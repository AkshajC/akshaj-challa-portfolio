import { MUD_COST, type Naive, type Smart } from './maze';
import type { Readout } from './race';

/** What moves on the boards while a line shows: nothing, the left side, both, or the left fast-forwarded. */
export type Run = 'none' | 'left' | 'both' | 'forward';

export interface Beat {
  /** Seconds the line stays, at least. */
  hold: number;
  run: Run;
  /** The line stays until this is true too, so the words never get ahead of the boards. */
  until?: (s: { naive: Naive; smart: Smart }) => boolean;
  /** Passed over when it would not be true of this maze. */
  skip?: (s: { naive: Naive; smart: Smart }) => boolean;
  say: (r: Readout) => string;
}

const count = new Intl.NumberFormat('en-US');
const secs = (v: number) => `${count.format(v)} seconds`;

/** The whole story, one short line at a time, each tied to what the boards are doing as it shows. */
export const BEATS: Beat[] = [
  { hold: 3.4, run: 'none', say: () => 'Find the quickest way from the blue light to the gold one.' },
  { hold: 3.8, run: 'none', say: () => `Open ground takes 1 second to cross. Mud, the brown squares, takes ${MUD_COST}.` },
  { hold: 3.6, run: 'left', say: () => 'The left side tries every possible route, one at a time.' },
  {
    hold: 3.4, run: 'both', until: (s) => s.smart.finished,
    say: () => "The right side always grows from the closest square it hasn't finished.",
  },
  {
    hold: 3.6, run: 'left',
    say: (r) => r.found
      ? `Done in ${count.format(r.smartSteps)} steps. The quickest way takes ${secs(r.best)}.`
      : `Done in ${count.format(r.smartSteps)} steps: there's no way through at all.`,
  },
  {
    hold: 4.2, run: 'left', skip: (s) => !s.smart.found,
    say: () => 'Any route it didn’t explore already costs at least as much. Nothing beats this one.',
  },
  {
    hold: 3, run: 'forward', until: (s) => s.naive.done, skip: (s) => s.naive.done,
    say: () => 'The left is still going. Each extra square multiplies the routes it must try.',
  },
  {
    hold: 4.4, run: 'none',
    say: (r) => {
      if (!r.capped) return r.found
        ? `It finished after ${count.format(r.naiveSteps)} steps, with the same answer: ${secs(r.naiveBest)}.`
        : `It finished after ${count.format(r.naiveSteps)} steps, and found no way through either.`;
      if (!Number.isFinite(r.naiveBest)) return 'It stopped counting at 2 million steps, without reaching the gold light once.';
      if (r.naiveBest > r.best) return `It stopped counting at 2 million steps. Its best: ${secs(r.naiveBest)}, not ${count.format(r.best)}.`;
      return 'It stopped counting at 2 million steps, still unsure its best was the quickest.';
    },
  },
  { hold: 4.6, run: 'none', say: () => 'Mazes like this are Gold-level problems, the kind I had to master to reach Platinum.' },
  {
    hold: Infinity, run: 'none',
    say: (r) => r.found
      ? 'Your turn: draw walls or mud on either maze, and they race again.'
      : 'Your turn: erase a wall to open a way, and they race again.',
  },
];

/** Where the story picks up after the visitor changes the maze: the race itself, not the setup. */
export const FIRST_RUN = 2;
export const WAITING_LINE = 'Let go, and both start again on your maze.';
