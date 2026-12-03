/**
 * When the screen is dark for the needs' two rooms: lying down in the bed (dark from the click until the player is up again, whether they wake early or the night jumps the clock) and the
 * shower (dark for the first part of the wash, clearing while the water still runs). The black cover is the doors' own (`WalkHud.setDark`: 200 ms to black, 450 ms to clear), so the fade
 * out and in is its own transition; this only decides when. The state is the host's, as `doors.ts`'s `darkFor` reads it.
 */
import { ASLEEP, WASHING } from "../../sim/inside/rooms.js";

/** The ticks of a wash left when the screen starts to clear (at 60 a second: the last second and a half). */
export const WASH_CLEAR_TICKS = 90;

/** Whether the screen is dark for a player in `phase` with `ticks` left of it. */
export function needsDark(phase: number, ticks: number): boolean {
  if (phase === ASLEEP) return true;
  return phase === WASHING && ticks > WASH_CLEAR_TICKS;
}
