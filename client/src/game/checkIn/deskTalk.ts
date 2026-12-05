/**
 * The talk at the lodging's front desk, as the screen plays it: the lines of the exchange with their times, and where the clerk's captions stand. Pure: the
 * session's side (`checkInSide.ts`) plays a talk from the press that starts it. The desk is unvoiced, as every talk in town is: the clerk's lines are captions over
 * the clerk, the detective's are his caption at the foot of the view.
 */
import { trf } from "../../i18n/tr.js";
import { fromRoom, type InsideRoom } from "../../sim/inside/rooms.js";
import { CLERK_ENJOY, CLERK_HELLO, CLERK_ROOM_CORRIDOR, CLERK_ROOM_UPSTAIRS, DETECTIVE_RESERVATION } from "../words.js";

/** A line of a talk: who says it, its words, and from when to when it stands (seconds from the press). */
export type DeskLine = { readonly who: "clerk" | "detective"; readonly text: string; readonly from: number; readonly to: number };
/** A talk: its lines in order, when the keys are heard (null: never), and how long it lasts (seconds). */
export type DeskTalk = { readonly lines: readonly DeskLine[]; readonly keysAt: number | null; readonly seconds: number };

/** How far from the desk's zone (m) a player may go before the talk is cut off. */
export const DESK_LEAVE_M = 1.5;

/** How high over the floor the clerk's head is (m), and how high over it the captions stand over the desk where nobody is drawn at the till (m). */
const HEAD_Y = 1.95, DESK_Y = 1.6;

/** The first time: the clerk's hello, the detective's reservation, the clerk's room by its number (up the stairs in a hotel, down the corridor in a motel), and the keys before the end. */
export function checkInTalk(room: number, upstairs: boolean): DeskTalk {
  return {
    lines: [
      { who: "clerk", text: CLERK_HELLO, from: 0, to: 1.6 },
      { who: "detective", text: DETECTIVE_RESERVATION, from: 1.6, to: 3.2 },
      // Filled here, in the player's language (the HUD's own translation of it finds no entry and leaves it).
      { who: "clerk", text: trf(upstairs ? CLERK_ROOM_UPSTAIRS : CLERK_ROOM_CORRIDOR, { n: room }), from: 3.2, to: 5.4 },
    ],
    keysAt: 4.6,
    seconds: 5.4,
  };
}

/** Every time after: the clerk's short line, and no keys. */
export function againTalk(): DeskTalk {
  return { lines: [{ who: "clerk", text: CLERK_ENJOY, from: 0, to: 1.8 }], keysAt: null, seconds: 1.8 };
}

/** The clerk's and the detective's line standing at `t` seconds into a talk (from its start, until its end), or null for each. */
export function linesAt(talk: DeskTalk, t: number): { clerk: string | null; detective: string | null } {
  let clerk: string | null = null;
  let detective: string | null = null;
  for (const l of talk.lines) {
    if (!(t >= l.from && t < l.to)) continue;
    if (l.who === "clerk") clerk = l.text;
    else detective = l.text;
  }
  return { clerk, detective };
}

/**
 * Where the clerk's captions stand: the head of the design's `till` person nearest the desk (floor + its y + 1.95 m), else over the reception desk's middle
 * (floor + 1.6 m), else (a motel whose street door is where its desk would stand) over the middle of the zone a guest checks in from, in the world.
 */
export function clerkPoint(room: InsideRoom): { x: number; y: number; z: number } {
  const d = room.design;
  const zone = d.desk;
  let desk: (typeof d.items)[number] | undefined;
  for (const it of d.items) if (it.kind === "reception_desk") {
    desk = it;
    break;
  }
  // What "nearest the desk" is measured from: the desk drawn, else the zone.
  const ns = desk?.s ?? (zone === undefined ? 0 : (zone.s0 + zone.s1) / 2);
  const nd = desk?.d ?? (zone === undefined ? 0 : (zone.d0 + zone.d1) / 2);
  let clerk: (typeof d.people)[number] | undefined;
  let best = Infinity;
  for (const p of d.people) {
    if (p.activity !== "till") continue;
    const sq = (p.s - ns) * (p.s - ns) + (p.d - nd) * (p.d - nd);
    if (sq < best) {
      best = sq;
      clerk = p;
    }
  }
  if (clerk !== undefined) {
    const at = fromRoom(room, room.s0 + clerk.s, clerk.d);
    return { x: at.x, y: room.floorY + (clerk.y ?? 0) + HEAD_Y, z: at.z };
  }
  if (desk !== undefined) {
    const at = fromRoom(room, room.s0 + desk.s, desk.d);
    return { x: at.x, y: room.floorY + (desk.y ?? 0) + DESK_Y, z: at.z };
  }
  const at = fromRoom(room, room.s0 + ns, nd);
  return { x: at.x, y: room.floorY + (zone?.y ?? 0) + DESK_Y, z: at.z };
}
