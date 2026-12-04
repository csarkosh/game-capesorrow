/**
 * What a seated player sees of themselves, on the screen only (no part of the simulation): the eye comes down to a sitter's height as they sit and comes back up as they get
 * up, and the view turns once to face the way the seat faces. The eye's drop is added in the town's `shot` (`townParts.ts`), beside the arms' sway.
 */
import { fromRoom, type InsideRoom } from "../../sim/inside/rooms.js";
import { spotsOf, type Spot } from "../../sim/needs/spots.js";

/** How far the eye comes down from a standing player's (m) on a chair: standing eye height (about 1.66 m) to about 1.21 m over the floor. */
export const SEATED_DROP = 0.45;
/** How long the eye takes to come all the way down a chair's drop, and all the way up (s); a smaller drop takes as much less. */
export const EYE_EASE_SECONDS = 0.3;
/** A standing player's eye over the floor, and a sitter's eye over the seat (m). */
const STANDING_EYE = 1.66, OVER_SEAT = 0.75;
/** The seat's height over the floor by the kind of item (m, `sim/inside/kinds.ts`); a kind not named is a chair's. */
const SEAT_TOP: Readonly<Record<string, number>> = { stool: 0.76, bistro_stool: 0.76, sofa: 0.42, pouffe: 0.4, booth: 0.45, banquette: 0.45 };

/** How far the eye comes down for a sitter on a seat of `kind`: a bar stool's high seat keeps the eye higher than a chair's. */
export function seatedDrop(kind: string): number {
  const top = SEAT_TOP[kind] ?? 0.46;
  return Math.max(0, STANDING_EYE - (top + OVER_SEAT));
}

/** The drop now, `dt` seconds after `drop` was: eased linearly toward `to` (the seat's drop while sitting, 0 otherwise), never past it. */
export function stepEyeDrop(drop: number, to: number, dt: number): number {
  const step = dt > 0 ? (Math.min(dt, 0.25) / EYE_EASE_SECONDS) * SEATED_DROP : 0;
  return drop < to ? Math.min(to, drop + step) : Math.max(to, drop - step);
}

/** The kind of the item a spot id names in a room (`spots.ts`: an item's id * 2 + 1, a booth's second side + 2), or "" for none. */
export function seatKindOf(room: InsideRoom, spot: number): string {
  const id = Math.floor((spot - 1) / 2);
  const items = room.design.items;
  for (let i = 0; i < items.length; i++) if ((items[i] as (typeof items)[number]).id === id) return (items[i] as (typeof items)[number]).kind;
  return "";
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
