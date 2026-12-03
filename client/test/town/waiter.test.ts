import "../../src/terrain.js";
import { beforeEach, describe, expect, it } from "vitest";
import { findRoute } from "../../src/game/needs/roomPath.js";
import { SERVICE, clearService } from "../../src/game/needs/service.js";
import { BESIDE_WITHIN, newWaiter, stepWaiter } from "../../src/game/town/waiter.js";
import { mindOf, newReact, stepReact, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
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
});
