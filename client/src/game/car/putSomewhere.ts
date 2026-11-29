/**
 * Whether a car was put somewhere between two frames, as against having driven there.
 *
 * The camera, the cinematic view and the body's springs each start over where a car is put somewhere (its home, a seat taken far
 * away): easing across that would sweep the view through the ground. A driven car is not put anywhere however fast it goes, so the
 * test is of the car's own travel against what its speed carries it in the frame, with the engine's teleport distance to spare. A
 * test of a fixed distance alone takes a fast car, or anything that trails one, for a teleport.
 */
import { EYE_SNAP_M } from "@csarkosh/engine/game/eyeBlend";

/**
 * True where a car drawn `moved` metres from where the last frame drew it went further than `speed` (m/s over the ground, the
 * greater of the two frames') carries it in `step` seconds, by more than `EYE_SNAP_M`. A distance or a speed that is not a number
 * is a jump, so a place that was not a number for a frame is never eased from.
 */
export function putSomewhere(moved: number, speed: number, step: number): boolean {
  return !(moved <= EYE_SNAP_M + speed * step);
}
