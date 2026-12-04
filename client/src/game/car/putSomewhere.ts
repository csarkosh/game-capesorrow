/**
 * Whether a car was put somewhere between two frames, as against having driven there.
 *
 * The camera, the cinematic view and the body's springs each start over where a car is put somewhere (its home, a seat taken far
 * away): easing across that would sweep the view through the ground. A driven car is not put anywhere however fast it goes, so the
 * test is of the car's own travel against what its speed carries it in the frame, with the engine's teleport distance to spare. A
 * test of a fixed distance alone takes a fast car, or anything that trails one, for a teleport.
 */
import { EYE_SNAP_M } from "@csarkosh/engine/game/eyeBlend";
import { tractionLimit } from "../../sim/car/engine.js";
import { CLIMB_MAX, GRAVITY, REVERSE_ACCEL, TRACTION } from "../../sim/car/tuning.js";
import { PAVED } from "../../sim/car/types.js";

/** The most a car gathers speed with (m/s²): what its tyres put down on pavement or its pull in reverse, whichever is more, down the steepest ground it may be on. */
const GAIN_MOST = Math.max(tractionLimit(TRACTION[PAVED] as number), REVERSE_ACCEL) + GRAVITY * CLIMB_MAX;

/**
 * True where a car drawn `moved` metres from where the last frame drew it went further than `speed` (m/s over the ground, the
 * greater of the two frames') carries it in `step` seconds, by more than `EYE_SNAP_M`. A distance or a speed that is not a number
 * is a jump, so a place that was not a number for a frame is never eased from.
 */
export function putSomewhere(moved: number, speed: number, step: number): boolean {
  return !(moved <= EYE_SNAP_M + speed * step);
}

/**
 * True where a car that stood still (`before` is 0) goes at `now` (m/s over the ground) `step` seconds later, more than any pull gives it
 * in a whole second besides: it was put at that speed (the rolling start, `sim/driveIn.ts`), and gathered none of it. The second is for a
 * car of another player's, whose speed comes in steps as the snapshots do. A car that was moving is never this, nor is a loss of speed,
 * which is how a hit shows, nor a speed that is not a number.
 */
export function putAtSpeed(before: number, now: number, step: number): boolean {
  return before === 0 && now > GAIN_MOST * (1 + step);
}
