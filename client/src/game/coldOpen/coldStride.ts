/**
 * The player's steps from their own movement: a step each time the ground covered since the last passes the stride (`strideOf`, by the
 * speed, not the Sprint bit), the feet in turn, the variant from the instruments' order (never the same one twice running), weighed by the
 * speed (`stepWeight`, the instruments' walk-to-sprint parameter). None while standing, not playing, or in the air; a put (a teleport) is
 * not a stride. Per frame it does a handful of arithmetic and allocates nothing: the cue it hands back is one record, written in place.
 */
import { strideOf, type ColdMix } from "./coldMix.js";
import { STEP_SEED, STEP_VARIANTS, stepOrder, stepWeight } from "./sound/steps.js";

/** A step to play: the foot (0 left, 1 right), the variant and the weight (0 the walk's, 1 a sprint's). */
export type StepCue = { foot: 0 | 1; variant: number; weight: number };

/** Under this speed (m/s) the player is standing: the director's own `moving`. */
const MOVING = 0.8;
/** Faster than this (m/s) between two frames is a put, not a stride. */
const PUT_SPEED = 20;
/** The speed is smoothed over about this long (s), so one uneven frame does not change a step's weight. */
const SPEED_EASE = 0.15;
/** How many of the instruments' order are drawn at once, and played round. */
const ORDER_LENGTH = 64;

export type Stride = {
  /** One frame: the player at (x, z), on the ground or not, the scene played or not; the step to play now, or null. */
  step(dt: number, x: number, z: number, grounded: boolean, playing: boolean, mix: ColdMix): StepCue | null;
  /** The player's speed as the steps read it (m/s). */
  readonly speed: number;
};

export function createStride(seed: number = STEP_SEED): Stride {
  const order = stepOrder(ORDER_LENGTH, seed);
  const cue: StepCue = { foot: 1, variant: -1, weight: 0 };
  let at = -1;
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let speed = 0;
  let covered = 0;
  return {
    get speed() {
      return speed;
    },
    step(dt, x, z, grounded, playing, mix) {
      if (!playing || !(dt > 0)) {
        lastX = Number.NaN;
        speed = 0;
        covered = 0;
        return null;
      }
      if (!Number.isFinite(lastX)) {
        lastX = x;
        lastZ = z;
        return null;
      }
      const dist = Math.hypot(x - lastX, z - lastZ);
      lastX = x;
      lastZ = z;
      if (dist / dt > PUT_SPEED) return null;
      speed += (dist / dt - speed) * (1 - Math.exp(-dt / SPEED_EASE));
      // In the air no ground is covered; standing, nothing is owed.
      if (!grounded) return null;
      if (speed < MOVING) {
        covered = 0;
        return null;
      }
      covered += dist;
      const stride = strideOf(speed, mix);
      if (covered < stride) return null;
      covered -= stride;
      if (covered > stride) covered = 0;
      at = (at + 1) % ORDER_LENGTH;
      // Round the order's end, the next is never the last again.
      if (order[at] === cue.variant) at = (at + 1) % ORDER_LENGTH;
      cue.variant = (order[at] as number) % STEP_VARIANTS;
      cue.foot = cue.foot === 0 ? 1 : 0;
      cue.weight = stepWeight(speed);
      return cue;
    },
  };
}
