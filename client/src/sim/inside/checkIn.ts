/**
 * Checking in at the lodging's front desk, in the game's rules: the key to the player's room (`Insider.key`), given on the host. A press of the interact bit
 * from a player standing at the desk (`Design.desk`) gives it, as a press at a door goes through the door; a player found in the room without it (an old save,
 * a resume, a joined player) is given it on the host's step, so that the lock (`Design.lock`) only ever keeps a player out and never in.
 *
 * `deskAt`, `lockLineAt` and `inLockedRoom` are pure questions of a place, which the screen asks too (the desk's line, the shut door's line). `checkInPressed`
 * and `checkInStep` run on the host alone; the key reaches the others on the wire.
 *
 * Simulation code: `+ - * /`, `abs` only, and no collection is walked.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { FOOT } from "../car/types.js";
import { INTERACT_BIT } from "../car/tuning.js";
import { inRoom, INSIDE, roomDoorAt, roomOf, type InsideRoom } from "./rooms.js";
import type { Insider, InsideWorld } from "./rules.js";

/** How far over or under the zone's floor the feet may be, m; how near the lock's `at` its line is offered, m. */
export const DESK_FEET = 0.3, LOCK_LINE_REACH = 1.2;

const { abs } = Math;

/** A place of the world in a room's design's frame: `s` and `d`, and the height of a hull's feet over the room's floor when `pos` is its centre. */
function inDesign(room: InsideRoom, pos: { x: number; y: number; z: number }): { s: number; d: number; feet: number } {
  const at = inRoom(room, pos.x, pos.z);
  return { s: at.s - room.s0, d: at.d, feet: pos.y - PLAYER_HALF.y - room.floorY };
}

/** Whether a hull's centre is at the room's front desk: within its zone, the feet within `DESK_FEET` of the zone's floor. A room with no desk has none; the room door's own zone (`roomDoorAt`) is never the desk's, so the door always has its press. */
export function deskAt(room: InsideRoom, pos: { x: number; y: number; z: number }): boolean {
  const desk = room.design.desk;
  if (desk === undefined || roomDoorAt(room, pos)) return false;
  const at = inDesign(room, pos);
  return at.s >= desk.s0 && at.s <= desk.s1 && at.d >= desk.d0 && at.d <= desk.d1 && abs(at.feet - desk.y) <= DESK_FEET;
}

/** Whether a hull's centre is where the locked door's line is offered: within `LOCK_LINE_REACH` of the lock's `at`, on the corridor's side of the doorway, the feet within `DESK_FEET` of its floor. */
export function lockLineAt(room: InsideRoom, pos: { x: number; y: number; z: number }): boolean {
  const lock = room.design.lock;
  if (lock === undefined) return false;
  const at = inDesign(room, pos);
  const ds = at.s - lock.at.s;
  const dd = at.d - lock.at.d;
  return ds * ds + dd * dd <= LOCK_LINE_REACH * LOCK_LINE_REACH && at.d < lock.block.d && abs(at.feet - lock.at.y) <= DESK_FEET;
}

/** Whether a hull's centre is in the locked room: within its zone, the feet within `DESK_FEET` of its floor. */
export function inLockedRoom(room: InsideRoom, pos: { x: number; y: number; z: number }): boolean {
  const lock = room.design.lock;
  if (lock === undefined) return false;
  const at = inDesign(room, pos);
  const r = lock.room;
  return at.s >= r.s0 && at.s <= r.s1 && at.d >= r.d0 && at.d <= r.d1 && abs(at.feet - r.y) <= DESK_FEET;
}

/** The room a player on foot stands in, if any. */
function standingIn(world: InsideWorld, p: Insider): InsideRoom | undefined {
  if (p.ride.phase !== FOOT || p.inside.phase !== INSIDE) return undefined;
  return roomOf(world.forest.seed, p.inside.place);
}

/** The host's press: INTERACT_BIT from a player INSIDE (on foot) at the desk gives the key; the desk has the press whatever the key (answers true). */
export function checkInPressed(world: InsideWorld, p: Insider, bits: number): boolean {
  if ((bits & INTERACT_BIT) === 0) return false;
  const room = standingIn(world, p);
  if (room === undefined || !deskAt(room, p.pos)) return false;
  p.key = true;
  return true;
}

/** The host's step: a player INSIDE the lodging's room without the key is given it. */
export function checkInStep(world: InsideWorld, p: Insider): void {
  if (p.key) return;
  const room = standingIn(world, p);
  if (room !== undefined && inLockedRoom(room, p.pos)) p.key = true;
}
