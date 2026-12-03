/**
 * The server of the player's table, drawn: while the local player sits in a room that serves, the nearest of that room's staff who is on their feet and on the seat's floor walks
 * round what stands in the room (`needs/roomPath.ts`) to stand beside the seat facing the player, and walks back to where their schedule has them when the service says so
 * (`needs/service.ts`, `SERVICE`). Screen only: the person is moved through `peopleReact.ts`'s records (`move`, `mindOf`) like any reaction, so nothing of the simulation or the wire
 * knows of it, and only the local player's own table is served. Who comes and whether they reach is told back to the service (`SERVICE.staff`, `SERVICE.near`). A route is
 * found when a server is chosen and when they are sent back, never per frame.
 *
 * Not done: the body slides as it stands, with its own clip (the models' walk clip is the walkers', `peopleParts.ts`, and a nudged body plays only its own or the run).
 */
import { findRoute } from "../needs/roomPath.js";
import { SERVICE } from "../needs/service.js";
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { HOME_SECONDS, HOME_SPEED, WAITER_PACE, mindOf, move, type Mind, type ReactSet, type Seen } from "./peopleReact.js";

/** How far from the seat the server stands (m), how near counts as beside it (m), how fast they walk over (m/s), and the least time one leg takes (s). */
export const STAND_BESIDE = 0.75, BESIDE_WITHIN = 0.9, WALK_SPEED = WAITER_PACE, WALK_LEAST = 0.35;
/** How far from the seat a server may be drawn and still be sent (m), and how far off the seat's floor their feet may be (m). */
export const SERVER_REACH = 16, SAME_FLOOR = 1;
/** How near a leg's end counts as reached (m). */
const LEG_REACHED = 0.05;

/** Who the server is, where they are going (`seat`, `home` or `none`), and the route in hand: world places in turn (x, z, ...), and the leg they are on. */
export type Waiter = { key: number; goal: "none" | "seat" | "home"; failed: boolean; route: number[]; leg: number };

export function newWaiter(): Waiter {
  return { key: -1, goal: "none", failed: false, route: [], leg: 0 };
}

/** Puts a waiter back to having nobody. */
export function resetWaiter(w: Waiter): void {
  w.key = -1;
  w.goal = "none";
  w.failed = false;
  // (Emptied, not remade: nothing is allocated in a frame with no service.)
  w.route.length = 0;
  w.leg = 0;
}

/** Whether a waiter holds nothing: no server, no goal, nothing in hand. */
const idle = (w: Waiter): boolean => w.key < 0 && w.goal === "none" && !w.failed && w.route.length === 0 && w.leg === 0;

/** Starts the leg `w.leg` of the route: a move of the person to its place, as an offset from where their schedule has them, turned the way they go. */
function startLeg(w: Waiter, m: Mind, p: Seen): void {
  const x = w.route[w.leg * 2] as number;
  const z = w.route[w.leg * 2 + 1] as number;
  const dx = x - (p.x + m.ox);
  const dz = z - (p.z + m.oz);
  const d = Math.sqrt(dx * dx + dz * dz);
  move(m, x - p.x, z - p.z, Math.max(WALK_LEAST, d / WALK_SPEED), 0, 0, 1, 0, 3);
  // Walking, in the walkers' clip, and not sliding as they stand.
  m.walk = true;
  if (d > 1e-3) {
    m.turnTo = Math.atan2(dx, dz);
    m.turnLeft = 3;
  }
}

/** Sets a route from where the person is to a place and begins it; false where there is none. */
function setOut(w: Waiter, m: Mind, p: Seen, room: InsideRoom, blocked: (x: number, z: number) => boolean, x: number, z: number, goal: "seat" | "home"): boolean {
  const route = findRoute(room, blocked, p.x + m.ox, p.z + m.oz, x, z);
  if (route === null) return false;
  w.route = route;
  w.leg = 0;
  w.goal = goal;
  startLeg(w, m, p);
  return true;
}

/** Where the person is, the metres from the route's leg end. */
function toLeg(w: Waiter, m: Mind, p: Seen): number {
  const dx = (w.route[w.leg * 2] as number) - (p.x + m.ox);
  const dz = (w.route[w.leg * 2 + 1] as number) - (p.z + m.oz);
  return Math.sqrt(dx * dx + dz * dz);
}

/**
 * One frame, after the reactions (`stepReact`): `people` are those drawn now, `room` the room drawn (undefined in the street), `blocked` says whether a place of it is in a wall or a
 * thing that stands. Reads `SERVICE` (`active`, `go`, the seat) and writes `SERVICE.staff` and `SERVICE.near`.
 */
export function stepWaiter(w: Waiter, set: ReactSet, people: readonly Seen[], room: InsideRoom | undefined, blocked: (x: number, z: number) => boolean, leave?: (key: number) => boolean): void {
  const sx = SERVICE.x;
  const sz = SERVICE.z;
  let server: Seen | undefined;
  if (w.key >= 0) {
    for (let i = 0; i < people.length; i++) if ((people[i] as Seen).key === w.key) { server = people[i]; break; }
    // The server is no longer drawn (the hour changed, the room was left): nobody, until the next one is chosen, and they are sent home where they stand off their place.
    if (server === undefined) {
      const gone = set.minds.get(w.key);
      if (gone !== undefined && (gone.ox !== 0 || gone.oz !== 0)) {
        move(gone, 0, 0, Math.max(HOME_SECONDS, Math.sqrt(gone.ox * gone.ox + gone.oz * gone.oz) / HOME_SPEED), 0, 0, 1, 0, 0);
        gone.home = true;
      }
      resetWaiter(w);
    }
  }
  if (!SERVICE.active || room === undefined || room.id !== SERVICE.place) {
    SERVICE.staff = false;
    SERVICE.near = false;
    if (server === undefined) {
      if (!idle(w)) resetWaiter(w);
      return;
    }
    const m = mindOf(set, server.key);
    if (m.ox === 0 && m.oz === 0 && m.dur === 0) {
      // At their place: the next seating chooses afresh.
      resetWaiter(w);
    } else if (room !== undefined && w.goal !== "home" && !setOut(w, m, server, room, blocked, server.x, server.z, "home")) {
      // No way found: straight back, as a person is walked home from any reaction.
      move(m, 0, 0, Math.max(HOME_SECONDS, Math.sqrt(m.ox * m.ox + m.oz * m.oz) / HOME_SPEED), 0, 0, 1, 0, 0);
      m.home = true;
      w.goal = "home";
      w.route.length = 0;
    } else if (w.goal === "home") walkRoute(w, m, server);
    return;
  }
  if (server === undefined && !w.failed) {
    // The nearest of the room's staff on their feet on the seat's floor, then the place beside the seat with the shortest route to it.
    let best = -1;
    let bestSq = SERVER_REACH * SERVER_REACH;
    for (let i = 0; i < people.length; i++) {
      const p = people[i] as Seen;
      if (p.staff !== true || p.seated || p.walking || Math.abs(p.y - SERVICE.y) > SAME_FLOOR) continue;
      // Not one who is down, diving, angry or standing their ground: they have their own business (`peopleTemper.ts`).
      if (leave !== undefined && leave(p.key)) continue;
      const m0 = set.minds.get(p.key);
      if (m0 !== undefined && m0.dive >= 0) continue;
      const dx = p.x + (m0?.ox ?? 0) - sx;
      const dz = p.z + (m0?.oz ?? 0) - sz;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) {
        bestSq = sq;
        best = i;
      }
    }
    if (best < 0 || SERVICE.y - room.floorY > 0.5) w.failed = true;
    else {
      const p = people[best] as Seen;
      const m = mindOf(set, p.key);
      let bestRoute: number[] | null = null;
      for (let k = 0; k < 3; k++) {
        // Beside the seat on either hand, or behind it.
        const tx = sx + (k === 0 ? SERVICE.fz : k === 1 ? -SERVICE.fz : -SERVICE.fx) * STAND_BESIDE;
        const tz = sz + (k === 0 ? -SERVICE.fx : k === 1 ? SERVICE.fx : -SERVICE.fz) * STAND_BESIDE;
        if (blocked(tx, tz)) continue;
        const route = findRoute(room, blocked, p.x + m.ox, p.z + m.oz, tx, tz);
        if (route !== null && (bestRoute === null || route.length < bestRoute.length)) bestRoute = route;
      }
      if (bestRoute === null) w.failed = true;
      else {
        w.key = p.key;
        w.route = bestRoute;
        w.leg = 0;
        w.goal = "none";
        server = p;
      }
    }
  }
  SERVICE.staff = server !== undefined;
  if (server === undefined) {
    SERVICE.near = false;
    return;
  }
  const m = mindOf(set, server.key);
  const here = Math.sqrt((server.x + m.ox - sx) * (server.x + m.ox - sx) + (server.z + m.oz - sz) * (server.z + m.oz - sz));
  SERVICE.near = m.dur === 0 && here <= BESIDE_WITHIN && w.goal === "seat" && w.leg * 2 >= w.route.length - 2;
  if (SERVICE.go === "seat") {
    if (w.goal !== "seat") {
      // Going to the seat: by the route chosen when they were picked, or, from wherever they are now (they were walking home), by a new one.
      const x = w.route.length >= 2 ? (w.route[w.route.length - 2] as number) : sx;
      const z = w.route.length >= 2 ? (w.route[w.route.length - 1] as number) : sz;
      if (w.goal === "none" && w.route.length >= 2) {
        w.goal = "seat";
        startLeg(w, m, server);
      } else if (!setOut(w, m, server, room, blocked, x, z, "seat")) w.failed = true;
    } else walkRoute(w, m, server);
    if (w.goal === "seat" && w.leg * 2 >= w.route.length - 2 && m.dur === 0) {
      // Arrived: stay, turned to the player.
      m.stay = 3;
      m.turnLeft = 3;
      m.turnTo = Math.atan2(sx - (server.x + m.ox), sz - (server.z + m.oz));
    }
  } else if (w.goal === "seat") {
    // Sent back: by a route to their place.
    if (!setOut(w, m, server, room, blocked, server.x, server.z, "home")) {
      move(m, 0, 0, Math.max(HOME_SECONDS, Math.sqrt(m.ox * m.ox + m.oz * m.oz) / HOME_SPEED), 0, 0, 1, 0, 0);
      m.home = true;
      w.goal = "home";
      w.route.length = 0;
    }
  } else if (w.goal === "home") {
    walkRoute(w, m, server);
    if (m.dur === 0 && m.ox === 0 && m.oz === 0) w.goal = "none";
  }
}

/** Goes on along the route: the next leg when the one in hand is done, and the same leg again where something else moved them off it. */
function walkRoute(w: Waiter, m: Mind, p: Seen): void {
  if (w.route.length === 0 || m.dur > 0) return;
  if (toLeg(w, m, p) > LEG_REACHED) startLeg(w, m, p);
  else if ((w.leg + 1) * 2 < w.route.length) {
    w.leg++;
    startLeg(w, m, p);
  }
}
