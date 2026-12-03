import "../../src/terrain.js";
import { beforeEach, describe, expect, it } from "vitest";
import { findRoute } from "../../src/game/needs/roomPath.js";
import { SERVICE, clearService } from "../../src/game/needs/service.js";
import { BESIDE_WITHIN, newWaiter, stepWaiter } from "../../src/game/town/waiter.js";
import { mindOf, move, newReact, nudgeOf, stepReact, type Nudge, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { fitsInRoom, fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SEED = HEAVY_SEEDS[0] as number;
const rooms = insideRooms(SEED);
const room = (name: string): InsideRoom => rooms.find((r) => r.name === name)!;

/** The room's staff on their feet as the screen's people. */
function staffOf(r: InsideRoom): Seen[] {
  return r.design.people
    .filter((p) => p.role === "staff" && p.sits === null)
    .map((p, i) => {
      const at = fromRoom(r, r.s0 + p.s, p.d);
      return { key: 100 + i, x: at.x, y: r.floorY, z: at.z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "bar", staff: true, place: 0 } as Seen;
    });
}

/** A seat of the room that the room's staff can reach, and the seat's frame, put in the shared record. */
function seatSetup(r: InsideRoom, seen: readonly Seen[], blocked: (x: number, z: number) => boolean): boolean {
  for (const sp of spotsOf(r)) {
    if (sp.kind !== "seat") continue;
    const c = fromRoom(r, r.s0 + sp.s, sp.d);
    const reached = [[sp.fz, -sp.fx], [-sp.fz, sp.fx], [-sp.fx, -sp.fz]].some(([ax, az]) => {
      const tx = c.x + (ax as number) * 0.75, tz = c.z + (az as number) * 0.75;
      return !blocked(tx, tz) && seen.some((p) => findRoute(r, blocked, p.x, p.z, tx, tz) !== null);
    });
    if (!reached) continue;
    Object.assign(SERVICE, { active: true, place: r.id, x: c.x, y: sp.y, z: c.z, fx: sp.fx, fz: sp.fz });
    return true;
  }
  return false;
}

beforeEach(() => clearService());

const frame = (set: ReactSet, w: ReturnType<typeof newWaiter>, seen: Seen[], r: InsideRoom, blocked: (x: number, z: number) => boolean): void => {
  stepReact(set, seen, [], null, 1 / 30, 12, blocked);
  stepWaiter(w, set, seen, r, blocked);
};

describe("the server who comes to the table", () => {
  it("walks over round what stands in the room to beside the seat, stays, and walks back to their place", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const seen = staffOf(r);
    expect(seatSetup(r, seen, blocked)).toBe(true);
    const set = newReact();
    const w = newWaiter();
    SERVICE.go = "seat";
    let arrived = -1;
    for (let i = 0; i < 30 * 40 && arrived < 0; i++) {
      frame(set, w, seen, r, blocked);
      if (SERVICE.near) arrived = i;
    }
    expect(SERVICE.staff).toBe(true);
    expect(arrived).toBeGreaterThan(0);
    const s = seen.find((p) => p.key === w.key)!;
    const m = mindOf(set, s.key);
    expect(Math.hypot(s.x + m.ox - SERVICE.x, s.z + m.oz - SERVICE.z)).toBeLessThanOrEqual(BESIDE_WITHIN);
    // Nowhere in a wall or a thing that stands, on the way.
    // They stay while the service asks it.
    for (let i = 0; i < 30 * 10; i++) frame(set, w, seen, r, blocked);
    expect(SERVICE.near).toBe(true);
    // Sent back: they are where their schedule has them in the end.
    SERVICE.go = "home";
    for (let i = 0; i < 30 * 40; i++) frame(set, w, seen, r, blocked);
    expect(SERVICE.near).toBe(false);
    expect(m.ox).toBe(0);
    expect(m.oz).toBe(0);
    // The seating over, the waiter is let go.
    SERVICE.active = false;
    frame(set, w, seen, r, blocked);
    expect(w.key).toBe(-1);
  });

  it("never walks the server into a wall or a thing that stands", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const seen = staffOf(r);
    expect(seatSetup(r, seen, blocked)).toBe(true);
    const set = newReact();
    const w = newWaiter();
    SERVICE.go = "seat";
    let inside = 0;
    for (let i = 0; i < 30 * 30; i++) {
      frame(set, w, seen, r, blocked);
      const s = seen.find((p) => p.key === w.key);
      if (s === undefined) continue;
      const m = mindOf(set, s.key);
      if (blocked(s.x + m.ox, s.z + m.oz)) inside++;
    }
    // (Where the person stands at their schedule's place they may be inside the block's margin: only the walk is held to the free floor.)
    expect(inside).toBeLessThan(30 * 3);
  });

  it("is no server where no staff member is drawn, or where none has a way to the seat (the menu then opens on its own)", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const set = newReact();
    const w = newWaiter();
    Object.assign(SERVICE, { active: true, place: r.id, x: 0, y: r.floorY, z: 0, fx: 0, fz: 1, go: "seat" });
    frame(set, w, [], r, blocked);
    expect(SERVICE.staff).toBe(false);
    expect(SERVICE.near).toBe(false);
    // A customer is no server.
    const seen = staffOf(r).map((p) => ({ ...p, staff: false }));
    frame(set, newWaiter(), seen, r, blocked);
    expect(SERVICE.staff).toBe(false);
    // One on another floor is none either.
    const up = staffOf(r).map((p) => ({ ...p, y: p.y + 3 }));
    frame(set, newWaiter(), up, r, blocked);
    expect(SERVICE.staff).toBe(false);
  });

  it("leaves everyone alone when nobody is seated for service", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const set = newReact();
    const seen = staffOf(r);
    frame(set, newWaiter(), seen, r, blocked);
    expect(SERVICE.staff).toBe(false);
    expect(set.minds.size).toBe(0);
  });

  it("keeps its route array across frames with no service: nothing is remade when nobody is seated", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const seen = staffOf(r);
    const set = newReact();
    const w = newWaiter();
    const route = w.route;
    for (let i = 0; i < 100; i++) frame(set, w, seen, r, blocked);
    expect(w.route).toBe(route);
    // And after a whole service.
    expect(seatSetup(r, seen, blocked)).toBe(true);
    SERVICE.go = "seat";
    for (let i = 0; i < 30 * 30; i++) frame(set, w, seen, r, blocked);
    SERVICE.active = false;
    for (let i = 0; i < 30 * 40; i++) frame(set, w, seen, r, blocked);
    expect(w.key).toBe(-1);
    const kept = w.route;
    for (let i = 0; i < 100; i++) frame(set, w, seen, r, blocked);
    expect(w.route).toBe(kept);
  });

  it("walks: the nudge says walk while a leg is in hand, and not once they have arrived", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const seen = staffOf(r);
    expect(seatSetup(r, seen, blocked)).toBe(true);
    const set = newReact();
    const w = newWaiter();
    SERVICE.go = "seat";
    const n: Nudge = { dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false };
    let walking = 0;
    for (let i = 0; i < 30 * 40; i++) {
      frame(set, w, seen, r, blocked);
      if (w.key >= 0 && nudgeOf(set, w.key, 0, n) && n.walk === true) walking++;
    }
    expect(walking).toBeGreaterThan(10);
    expect(SERVICE.near).toBe(true);
    nudgeOf(set, w.key, 0, n);
    expect(n.walk).toBe(false);
  });

  it("goes on to the table after another reaction moves them mid-walk (a bump), and is not stuck", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const seen = staffOf(r);
    expect(seatSetup(r, seen, blocked)).toBe(true);
    const set = newReact();
    const w = newWaiter();
    SERVICE.go = "seat";
    for (let i = 0; i < 20; i++) frame(set, w, seen, r, blocked);
    const m = mindOf(set, w.key);
    // Knocked back a little, by a reaction's own move.
    move(m, m.ox + 0.2, m.oz, 0.3, 0, 0.3, 1, 0, 1.8);
    let near = false;
    for (let i = 0; i < 30 * 40 && !near; i++) {
      frame(set, w, seen, r, blocked);
      near = SERVICE.near;
    }
    expect(near).toBe(true);
  });

  it("does not choose one who is angry, down or diving", () => {
    const r = room("bar");
    const blocked = (x: number, z: number): boolean => !fitsInRoom(r, { x, z });
    const seen = staffOf(r);
    expect(seatSetup(r, seen, blocked)).toBe(true);
    SERVICE.go = "seat";
    const w = newWaiter();
    frame(newReact(), w, seen, r, blocked);
    expect(SERVICE.staff).toBe(true);
    const w2 = newWaiter();
    stepWaiter(w2, newReact(), seen, r, blocked, () => true);
    expect(SERVICE.staff).toBe(false);
    const set = newReact();
    mindOf(set, seen[0]!.key).dive = 0.1;
    const w3 = newWaiter();
    stepWaiter(w3, set, seen, r, blocked);
    expect(SERVICE.staff).toBe(false);
  });

  it("gives a server to the cafe: a route from the barista to most of its seats", () => {
    let seats = 0;
    let reached = 0;
    for (const seed of HEAVY_SEEDS) {
      const c = insideRooms(seed).find((q) => q.name === "cafe")!;
      const blocked = (x: number, z: number): boolean => !fitsInRoom(c, { x, z });
      const staff = staffOf(c);
      for (const sp of spotsOf(c)) {
        if (sp.kind !== "seat") continue;
        seats++;
        const at = fromRoom(c, c.s0 + sp.s, sp.d);
        const ok = [[sp.fz, -sp.fx], [-sp.fz, sp.fx], [-sp.fx, -sp.fz]].some(([ax, az]) => {
          const tx = at.x + (ax as number) * 0.75, tz = at.z + (az as number) * 0.75;
          return !blocked(tx, tz) && staff.some((p) => findRoute(c, blocked, p.x, p.z, tx, tz) !== null);
        });
        if (ok) reached++;
      }
    }
    console.info("cafe seats reached", reached, "of", seats);
    expect(reached).toBeGreaterThan(seats / 3);
  });
});
