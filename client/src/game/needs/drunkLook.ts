/**
 * What the drinks do to the local player's screen (pure): the view's sway, and the strength of the blur. The sway is 0 below 2 drinks, small from 2 and larger from 4 (and again at 6, when the
 * detective stumbles); under Reduce Motion it is a tenth of that. The blur is 0 below 4 drinks and rises from there to `BLUR_TOP` pixels at 6. Screen code, so `Math.sin` is fine here.
 */

/** The camera's roll (radians) at 2 and 3 drinks, at 4 and 5, and at 6 or more. */
export const ROLL_2 = 0.012, ROLL_4 = 0.03, ROLL_6 = 0.045;
/** The share of the sway that stays under Reduce Motion. */
export const REDUCED_SHARE = 0.1;
/** The most blur, in CSS pixels, at 6 drinks; 4 drinks gives a third of it. */
export const BLUR_TOP = 6;

/** The sway to add to the view: `roll` and `yaw` in radians. */
export type DrunkSway = { roll: number; yaw: number };

/** The roll's size for `drinks` (0 below 2). */
export function swayAmount(drinks: number): number {
  if (drinks >= 6) return ROLL_6;
  if (drinks >= 4) return ROLL_4;
  if (drinks >= 2) return ROLL_2;
  return 0;
}

/** The sway at `seconds` for `drinks`, written into `out`: two slow waves a few seconds long that do not keep step, the yaw the smaller. */
export function swayOf(drinks: number, seconds: number, reduced: boolean, out: DrunkSway = { roll: 0, yaw: 0 }): DrunkSway {
  const a = swayAmount(drinks) * (reduced ? REDUCED_SHARE : 1);
  out.roll = a * Math.sin((2 * Math.PI * seconds) / 5.3);
  out.yaw = a * 0.6 * Math.sin((2 * Math.PI * seconds) / 7.9 + 1.3);
  return out;
}

/** The blur in CSS pixels: 0 below 4 drinks, then 2 at 4, 4 at 5 and `BLUR_TOP` from 6. */
export function blurOf(drinks: number): number {
  if (drinks < 4) return 0;
  return Math.min(BLUR_TOP, (drinks - 3) * (BLUR_TOP / 3));
}

/** The sway as the frame's drawing reads it: written each frame by the needs' half of the session, added to the eye by the town's `shot`. */
export const DRUNK_VIEW: DrunkSway = { roll: 0, yaw: 0 };

/** A body's roll (radians) for another player at `drinks`, by `seconds` and a phase of their own (0 to 6.28): 0 below 4, a small sway from 4 (a third of the camera's, as a body shows less). */
export function bodyRoll(drinks: number, seconds: number, phase: number): number {
  if (drinks < 4) return 0;
  return 0.04 * Math.sin((2 * Math.PI * seconds) / 4.7 + phase);
}
