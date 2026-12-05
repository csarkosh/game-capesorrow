import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { Design, RoomLock, Wall } from "../../src/sim/inside/design.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { lodgingDesign } from "../../src/sim/inside/designs/lodging.js";
import { fitsInRoom, fromRoom, insideRooms, spotOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { rest, roomOfDesign, standAt, walkTo, whereIs } from "./designHelpers.js";
import { GAME_SEEDS } from "./seeds.js";

/** The game's seeds, and seeds 8 and 11 (the narrowest hotel). */
const SEEDS: readonly number[] = [...GAME_SEEDS, 8, 11];

/**
 * The lodgings walked: each seed's, and a motel of one storey on seed 1's lodging's measures (no seed of `ALL_SEEDS` has a one-storey lodging today, so the motel's layout is built directly,
 * in a room that is its design alone).
 */
function lodgings(): { label: string; room: InsideRoom; motel: boolean }[] {
  const out = SEEDS.map((seed) => ({ label: `seed ${seed}`, room: insideRooms(seed)[2] as InsideRoom, motel: false }));
  const base = (insideRooms(1)[2] as InsideRoom).design;
  const motel = lodgingDesign({ id: 1, width: base.width, maxDepth: base.depth, height: 3.2, storeys: 1, doorS: base.doorS, doorWidth: base.doorWidth, name: "SEAVIEW MOTEL" });
  out.push({ label: "the motel", room: roomOfDesign(motel), motel: true });
  return out;
}
const LODGINGS = lodgings();
const lockOf = (d: Design): RoomLock => {
  expect(d.lock).toBeDefined();
  return d.lock as RoomLock;
};

/** Each doorway of a wall that is not shut: its middle in the room's frame and its width. */
function doorways(w: Wall): { s: number; d: number; width: number }[] {
  const ds = w.s1 - w.s0;
  const dd = w.d1 - w.d0;
  const len = Math.sqrt(ds * ds + dd * dd);
  return w.openings.filter((o) => o.shut !== true).map((o) => {
    const t = (o.a0 + o.a1) / 2;
    return { s: w.s0 + (ds / len) * t, d: w.d0 + (dd / len) * t, width: o.a1 - o.a0 };
  });
}

const inside = (lock: RoomLock, s: number, d: number): boolean => s > lock.room.s0 && s < lock.room.s1 && d > lock.room.d0 && d < lock.room.d1;

describe("the lodging's lock and desk", () => {
  it("lock the player's room's doorway, numbered as its plate, up the stairs in a hotel and along the corridor in a motel", () => {
    for (const { label, room, motel } of LODGINGS) {
      const d = room.design;
      const lock = lockOf(d);
      const way = d.walls.flatMap(doorways).find((o) => Math.abs(o.s - lock.block.s) < 0.01 && Math.abs(o.d - lock.block.d) < 0.01);
      expect(way, `${label}: a doorway under the lock`).toBeDefined();
      expect(way!.width, `${label}: the doorway's width`).toBeLessThanOrEqual(2 * lock.block.ha);
      const plate = d.decor.find((dc) => dc.kind === "sign" && dc.text === String(lock.number) && Math.hypot(dc.s - lock.block.s, dc.d - lock.block.d) <= 1);
      expect(plate, `${label}: the plate ${lock.number} by the doorway`).toBeDefined();
      expect(lock.upstairs, `${label}: up the stairs`).toBe(lock.room.y > 0.5);
      expect(lock.leaf.open.kind).toBe("door_leaf");
      expect(lock.leaf.shut.kind).toBe("door_leaf");
      expect(lock.upstairs, `${label}: up the stairs in a hotel, along the corridor in a motel`).toBe(!motel);
    }
  });

  it("stand the desk zone on the guest's side of the reception desk, clear to stand in", () => {
    for (const { label, room } of LODGINGS) {
      const d = room.design;
      expect(d.desk, `${label}: the desk zone`).toBeDefined();
      const z = d.desk!;
      const centre = { s: (z.s0 + z.s1) / 2, d: (z.d0 + z.d1) / 2 };
      expect(fitsDesign(d, centre.s, centre.d, z.y, HULL_RADIUS, 0.002), `${label}: a hull stands free in the zone`).toBe(true);
      const desk = d.items.find((i) => i.kind === "reception_desk");
      const till = d.people.find((p) => p.activity === "till");
      expect(desk, `${label}: the reception desk`).toBeDefined();
      expect(till, `${label}: the till person`).toBeDefined();
      expect((till!.s - desk!.s) * (centre.s - desk!.s), `${label}: the desk between the guest and the clerk`).toBeLessThan(0);
      expect(Math.abs(centre.d - desk!.d), `${label}: before the desk`).toBeLessThan(0.5);
    }
  });

  it("are the lodging's alone", () => {
    for (const seed of SEEDS) {
      const rooms = insideRooms(seed);
      for (let i = 0; i < rooms.length; i++) {
        if (i === 2) continue;
        const d = (rooms[i] as InsideRoom).design;
        expect(d.lock, `seed ${seed}, room ${i + 1}: no lock`).toBeUndefined();
        expect(d.desk, `seed ${seed}, room ${i + 1}: no desk`).toBeUndefined();
      }
    }
  });
});

describe("walking against the lock", () => {
  it("holds a walker without the key in the corridor and lets one with it into the room", () => {
    for (const { label, room } of LODGINGS) {
      const lock = lockOf(room.design);
      const from = spotOf(room, "corridor")!;
      const to = spotOf(room, "room")!;
      const keyless = standAt(room, from.s, from.d, from.y);
      for (let t = 0; t < 600; t++) {
        const at = walkTo(room, keyless, to.s, to.d, 1, false);
        expect(inside(lock, at.s, at.d), `${label}: keyless in the room at tick ${t}`).toBe(false);
      }
      expect(whereIs(room, keyless).d, `${label}: held on the corridor's side`).toBeLessThan(lock.room.d0);
      const keyed = standAt(room, from.s, from.d, from.y);
      const at = walkTo(room, keyed, to.s, to.d, 600, true);
      expect(Math.hypot(at.s - to.s, at.d - to.d), `${label}: keyed at the room's mark`).toBeLessThan(0.6);
    }
  });

  it("never pushes a walker without the key out of the room", () => {
    for (const { label, room } of LODGINGS) {
      const lock = lockOf(room.design);
      const at = spotOf(room, "room")!;
      const b = standAt(room, at.s, at.d, at.y);
      rest(room, b, 60, false);
      const now = whereIs(room, b);
      expect(inside(lock, now.s, now.d), `${label}: still in the room`).toBe(true);
    }
  });

  it("is no room for a hull in the doorway without the key, and room with it", () => {
    for (const { label, room } of LODGINGS) {
      const lock = lockOf(room.design);
      const p = fromRoom(room, room.s0 + lock.block.s, lock.block.d);
      expect(fitsInRoom(room, p, lock.block.y0, false), `${label}: keyless`).toBe(false);
      expect(fitsInRoom(room, p, lock.block.y0, true), `${label}: keyed`).toBe(true);
    }
  });
});
