import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { SEAT_KINDS, SPOT_REACH, menuOf, servesOf, spotAt, spotsOf } from "../../src/sim/needs/spots.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const seed = HEAVY_SEEDS[0] as number;
const rooms = insideRooms(seed);
const room = (name: string): InsideRoom => rooms.find((r) => r.name === name) as InsideRoom;
const where = (r: InsideRoom, s: { s: number; d: number; y: number }): { x: number; z: number; y: number } => ({ ...fromRoom(r, r.s0 + s.s, s.d), y: s.y });

describe("seats, the bed and the shower as places to press", () => {
  it("the bar and the cafe have seats", () => {
    for (const name of ["bar", "cafe"]) {
      const seats = spotsOf(room(name)).filter((s) => s.kind === "seat");
      expect(seats.length, name).toBeGreaterThanOrEqual(1);
    }
  });

  it("every spot has its own nonzero id, and a booth gives two", () => {
    for (const r of rooms) {
      const ids = spotsOf(r).map((s) => s.id);
      expect(new Set(ids).size, r.name).toBe(ids.length);
      for (const id of ids) expect(id).toBeGreaterThan(0);
      const booths = r.design.items.filter((i) => i.kind === "booth").length;
      const items = r.design.items.filter((i) => SEAT_KINDS.includes(i.kind) || i.kind === "bed" || i.kind === "shower").length;
      expect(ids.length).toBe(items + booths);
    }
  });

  it("the lodging has exactly one bed", () => {
    expect(spotsOf(room("lodging")).filter((s) => s.kind === "bed").length).toBe(1);
  });
  it("the lodging has exactly one shower", () => {
    expect(spotsOf(room("lodging")).filter((s) => s.kind === "shower").length).toBe(1);
  });

  it("a booth's two seats are on each side of the table and face it", () => {
    for (const r of rooms) {
      for (const it of r.design.items) {
        if (it.kind !== "booth") continue;
        const two = spotsOf(r).filter((s) => s.id === it.id * 2 + 1 || s.id === it.id * 2 + 2);
        expect(two.length).toBe(2);
        const [a, b] = two as [typeof two[0], typeof two[0]];
        expect(a.fx * b.fx + a.fz * b.fz).toBeLessThan(-0.99);
        expect(Math.hypot(a.s - b.s, a.d - b.d)).toBeGreaterThan(1);
        // each faces the table's middle
        for (const s of two) {
          expect(Math.hypot(it.s - s.s, it.d - s.d)).toBeLessThan(1);
        }
      }
    }
  });

  it("spotAt at a seat's place gives that seat, 1.3 m away gives none", () => {
    const r = room("bar");
    const seat = spotsOf(r).find((s) => s.kind === "seat") as ReturnType<typeof spotsOf>[number];
    const p = where(r, seat);
    expect(spotAt(r, p.x, p.z, p.y)?.id).toBe(seat.id);
    expect(spotAt(r, p.x + 0.5, p.z, p.y)?.id).toBeDefined();
    // far from every spot: 1.3 m from this one along a line, none other within reach
    const lone = spotsOf(r).filter((s) => s !== seat);
    for (const dir of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = p.x + dir[0] * 1.3;
      const z = p.z + dir[1] * 1.3;
      const near = lone.some((o) => { const q = where(r, o); return (q.x - x) ** 2 + (q.z - z) ** 2 <= SPOT_REACH * SPOT_REACH; });
      if (!near) { expect(spotAt(r, x, z, p.y)).toBeUndefined(); return; }
    }
    throw new Error("no empty direction found");
  });

  it("spotAt wants the feet within 1.2 m of the spot's floor", () => {
    const r = room("cafe");
    const seat = spotsOf(r)[0] as ReturnType<typeof spotsOf>[number];
    const p = where(r, seat);
    expect(spotAt(r, p.x, p.z, p.y + 1.1)?.id).toBe(seat.id);
    expect(spotAt(r, p.x, p.z, p.y + 1.3)).toBeUndefined();
  });

  it("menus", () => {
    expect(menuOf("bar")).toEqual(["beer", "whiskey", "water", "pretzels"]);
    expect(menuOf("cafe")).toEqual(["coffee", "pastry", "sandwich", "water"]);
    expect(menuOf("restaurant")).toEqual(["meal", "wine", "water"]);
    expect(menuOf(null)).toEqual([]);
    expect(servesOf(room("bar"))).toBe("bar");
    expect(servesOf(room("cafe"))).toBe("cafe");
    expect(servesOf(room("lodging"))).toBeNull();
    expect(servesOf(room("office"))).toBeNull();
  });
});
