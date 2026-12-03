/**
 * What a seated player sees of themselves, on the screen only (no part of the simulation): the eye comes down to a sitter's height as they sit and comes back up as they get
 * up, and the view turns once to face the way the seat faces. The eye's drop is added in the town's `shot` (`townParts.ts`), beside the arms' sway.
 */
import { fromRoom, type InsideRoom } from "../../sim/inside/rooms.js";
import { spotsOf, type Spot } from "../../sim/needs/spots.js";

/** How far the eye comes down from a standing player's (m): standing eye height to about 1.2 m over the floor. */
export const SEATED_DROP = 0.45;
/** How long the eye takes to come all the way down, and to come all the way up (s). */
export const EYE_EASE_SECONDS = 0.3;

/** The drop now, `dt` seconds after `drop` was: eased linearly toward `SEATED_DROP` while sitting and toward 0 otherwise, never past either. */
export function stepEyeDrop(drop: number, sitting: boolean, dt: number): number {
  const step = dt > 0 ? (Math.min(dt, 0.25) / EYE_EASE_SECONDS) * SEATED_DROP : 0;
  const to = sitting ? SEATED_DROP : 0;
  return drop < to ? Math.min(to, drop + step) : Math.max(to, drop - step);
}

/** The yaw that looks the way a seat faces in the world (yaw 0 looks along +z, and `sin yaw` is the x of the way). */
export function seatYaw(fx: number, fz: number): number {
  return Math.atan2(fx, fz);
}

/** The spot of a room with the id the host holds a player at, or undefined. */
export function spotOfRoom(room: InsideRoom, id: number): Spot | undefined {
  const spots = spotsOf(room);
  for (let i = 0; i < spots.length; i++) if ((spots[i] as Spot).id === id) return spots[i];
  return undefined;
}

/** Where a seat is in the world (the floor's place under the sitter). */
export function seatPlace(room: InsideRoom, spot: Spot): { x: number; z: number } {
  return fromRoom(room, room.s0 + spot.s, spot.d);
}
