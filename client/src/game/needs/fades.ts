/**
 * When the screen is dark for the needs' rooms: lying down in the bed, dark from the click until the player is up again, whether they wake early or the night jumps the clock. The
 * shower is not dark: the water runs on the screen instead (`showerScreen.ts`). The black cover is the doors' own (`WalkHud.setDark`: 200 ms to black, 450 ms to clear), so the fade
 * out and in is its own transition; this only decides when. The state is the host's, as `doors.ts`'s `darkFor` reads it.
 */
import { ASLEEP } from "../../sim/inside/rooms.js";

/** Whether the screen is dark for a player in `phase`. */
export function needsDark(phase: number): boolean {
  return phase === ASLEEP;
}
