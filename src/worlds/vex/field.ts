/**
 * The VEX High Stakes field, in inches, seen from above: the middle of the field is (0, 0), x runs toward the blue wall and
 * y toward the far wall. The ladder's posts, the wall stakes and the corners follow VEX's own playground of the field; the
 * goals and rings are set out as in our match videos, so the positions are close but not surveyed.
 * scripts/blender/field.py builds the same field from field.json.
 */
import layout from './field.json' with { type: 'json' };

export type Point = readonly [number, number];
export type Colour = 'red' | 'blue';

export const FIELD = layout.size / 2;
export const TILE = layout.tile;
export const LADDER: Point[] = layout.ladder as unknown as Point[];
export const STAKES = layout.stakes as unknown as { alliance: Point[]; neutral: Point[] };

/** Ranger 2.0, measured on its 3D model: the wheels' track, how far its intake reaches ahead of its middle, and where the clamped goal sits behind it. */
export const ROBOT = { track: 11.42, front: 8, back: 7.5, width: 13.8, goal: 10.5 };

/** A ring on the floor. A stack is two rings at the same spot; `level` 1 is the top one. */
export interface Ring { id: number; at: Point; colour: Colour; level: number }
export const RINGS: Ring[] = layout.rings.flatMap(([x, y, ...colours], k) =>
  (colours as unknown as Colour[]).map((colour, level) => ({ id: k * 2 + level, at: [x as number, y as number] as Point, colour, level })),
);

/** The goals. The routine grabs the first. */
export const GOALS: Point[] = layout.goals as unknown as Point[];

/**
 * The blue alliance's routine: back into a goal and clamp it, then drive forward through the stacks by the far wall,
 * loop back across the blue half past its rings, and finish touching the ladder. Each leg is driven forward (1) or in
 * reverse (-1); between legs the robot stops, since it has to change direction and wait for the clamp. The first and last
 * point of each leg are fixed (where it starts, the goal, the ladder); the ones between can be dragged.
 */
export interface Leg { dir: 1 | -1; points: Point[]; then: 'clamp' | 'pause' | 'end' }
export const ROUTINE: Leg[] = layout.routine as unknown as Leg[];

/** The 15 seconds of a match's autonomous period. */
export const AUTON = 15;
