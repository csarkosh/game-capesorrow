import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { insideRooms, SITTING, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { menuOf, servesOf, spotsOf } from "../../src/sim/needs/spots.js";
import { EAT_TICKS, SERVE_TICKS } from "../../src/sim/needs/rules.js";
import { biteArrays, servedAt, servedArrays } from "../../src/game/needs/served.js";

import { HEAVY_SEEDS } from "../inside/seeds.js";
const SEED = HEAVY_SEEDS[0] as number;
const bar = (): InsideRoom => insideRooms(SEED).find((r) => r.name === "bar") as InsideRoom;
const seat = (room: InsideRoom) => spotsOf(room).find((s) => s.kind === "seat")!;

describe("the served item", () => {
  it("is on the table only while the last EAT_TICKS of an order run", () => {
    const room = bar();
    const inside = { phase: SITTING, place: room.id, spot: seat(room).id };
    expect(servedAt(SEED, inside, { item: 0, ticks: SERVE_TICKS + EAT_TICKS })).toBeNull();
    expect(servedAt(SEED, inside, { item: 0, ticks: EAT_TICKS + 1 })).toBeNull();
    expect(servedAt(SEED, inside, { item: 0, ticks: EAT_TICKS })?.item).toBe("beer");
    expect(servedAt(SEED, inside, { item: 0, ticks: 1 })).not.toBeNull();
    expect(servedAt(SEED, inside, { item: -1, ticks: 0 })).toBeNull();
  });
  it("is the item the room's list names, near the seat and over the floor", () => {
    const room = bar();
    const sp = seat(room);
    const inside = { phase: SITTING, place: room.id, spot: sp.id };
    const menu = menuOf(servesOf(room));
    for (let i = 0; i < menu.length; i++) {
      const s = servedAt(SEED, inside, { item: i, ticks: 10 })!;
      expect(s.item).toBe(menu[i]);
      expect(s.y).toBeGreaterThan(room.floorY + 0.3);
      expect(s.y).toBeLessThan(room.floorY + 1.3);
      expect(Math.hypot(s.x - (room.ox + room.tx * (room.s0 + sp.s) - room.nx * sp.d), s.z - (room.oz + room.tz * (room.s0 + sp.s) - room.nz * sp.d))).toBeLessThan(2);
    }
  });
  it("is not served to a player who is not sitting", () => {
    const room = bar();
    expect(servedAt(SEED, { phase: 2, place: room.id, spot: seat(room).id }, { item: 0, ticks: 10 })).toBeNull();
  });
  it("makes a mesh of every item on the menus", () => {
    for (const item of ["beer", "whiskey", "wine", "water", "coffee", "pretzels", "pastry", "sandwich", "meal"] as const) {
      for (const left of [1, 0.5, 0]) {
        const a = servedArrays(item, left);
        expect(a.positions.length).toBeGreaterThan(0);
        expect(a.indices.length % 3).toBe(0);
      }
      expect(biteArrays(item).positions.length).toBeGreaterThan(0);
    }
  });
});
