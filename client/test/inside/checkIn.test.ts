import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { parseSave, saveOf, type SaveFrame } from "../../src/game/save/saveData.js";
import { restoreSave } from "../../src/game/save/saveSide.js";
import { WALK, type WalkMover } from "../../src/net.js";
import { createWalkWorld, WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { FOOT } from "../../src/sim/car/types.js";
import { checkInPressed, checkInStep, deskAt, inLockedRoom, lockLineAt } from "../../src/sim/inside/checkIn.js";
import type { Design, RoomLock, Wall } from "../../src/sim/inside/design.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { lodgingDesign } from "../../src/sim/inside/designs/lodging.js";
import { arriveIn, fitsInRoom, fromRoom, GOING_OUT, INSIDE, insideRooms, roomDoorAt, roomOf, SITTING, spotOf, type Inside, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insideMove } from "../../src/sim/inside/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { worldFor } from "../townWorld/world.js";
import { IDLE, rest, roomOfDesign, standAt, toward, walkTo, whereIs } from "./designHelpers.js";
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

  it("never answer the desk where the room door's zone is, and the door's arrival point is not the desk's", () => {
    for (const { label, room } of LODGINGS) {
      const door = arriveIn(room);
      expect(roomDoorAt(room, door), `${label}: the arrival point is in the door's zone`).toBe(true);
      expect(deskAt(room, door), `${label}: and not the desk's`).toBe(false);
      // Wherever the two zones meet, the door has it: walk the desk zone's floor.
      const z = room.design.desk!;
      for (let s = z.s0; s <= z.s1; s += 0.05) {
        for (let d = z.d0; d <= z.d1; d += 0.05) {
          const p = fromRoom(room, room.s0 + s, d);
          const at = { x: p.x, y: room.floorY + z.y + PLAYER_HALF.y, z: p.z };
          if (roomDoorAt(room, at)) expect(deskAt(room, at), `${label}: ${s.toFixed(2)}, ${d.toFixed(2)}`).toBe(false);
        }
      }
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

  it("never pushes a walker without the key back through the doorway from just inside it", () => {
    for (const { label, room } of LODGINGS) {
      const lock = lockOf(room.design);
      const b = standAt(room, lock.block.s, lock.room.d0 + 0.01, lock.room.y);
      for (let t = 0; t < 60; t++) {
        rest(room, b, 1, false);
        expect(whereIs(room, b).d, `${label}: on the room's side at tick ${t}`).toBeGreaterThanOrEqual(lock.room.d0);
      }
      const now = whereIs(room, b);
      expect(inside(lock, now.s, now.d), `${label}: in the room`).toBe(true);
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

/** The world the game is played on, its lodging (room 3), and its players as the door tests make them. */
const SEED = 20261121;
const LODGING = 3;
const lodging = (): InsideRoom => roomOf(SEED, LODGING) as InsideRoom;
const IN_LODGING: Inside = { place: LODGING, phase: INSIDE, ticks: 0, spot: 0 };
const walker = (id: number, pos: { x: number; y: number; z: number }, inside: Inside = IN_LODGING): Walker => ({
  id, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: { ...inside }, order: { item: -1, ticks: 0 }, key: false,
});
/** Where a hull's centre stands at a place of the room's design, its feet at `y` over the floor. */
const place = (room: InsideRoom, s: number, d: number, y: number): { x: number; y: number; z: number } => {
  const p = fromRoom(room, room.s0 + s, d);
  return { x: p.x, y: room.floorY + y + PLAYER_HALF.y, z: p.z };
};
const deskCentre = (room: InsideRoom, ds = 0): { x: number; y: number; z: number } => {
  const z = room.design.desk!;
  return place(room, (z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2 + ds, z.y);
};
const named = (room: InsideRoom, name: string): { x: number; y: number; z: number } => {
  const at = spotOf(room, name)!;
  return place(room, at.s, at.d, at.y);
};
/** The host's world on the game's seed, with no players and its one car. */
function hostWorld(): WalkWorld {
  const w = worldFor(SEED);
  w.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return w;
}
/** A player of `world`, put in the lodging at `pos`, without the key. */
function joined(world: WalkWorld, pos: { x: number; y: number; z: number }): Walker {
  const p = addPlayer(world, WALK_RULES);
  p.pos = { ...pos };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  p.inside = { ...IN_LODGING };
  return p;
}

describe("checking in", () => {
  it("gives a keyless player the key on a press at the desk, and the desk has every press there", () => {
    const w = hostWorld();
    const room = lodging();
    const p = walker(1, deskCentre(room));
    expect(deskAt(room, p.pos)).toBe(true);
    expect(checkInPressed(w, p, 0)).toBe(false);
    expect(p.key).toBe(false);
    expect(checkInPressed(w, p, INTERACT_BIT)).toBe(true);
    expect(p.key).toBe(true);
    expect(checkInPressed(w, p, INTERACT_BIT)).toBe(true);
    expect(p.key).toBe(true);
    const z = room.design.desk!;
    const away = walker(2, place(room, z.s1 + 1, (z.d0 + z.d1) / 2, z.y));
    expect(deskAt(room, away.pos)).toBe(false);
    expect(checkInPressed(w, away, INTERACT_BIT)).toBe(false);
    expect(away.key).toBe(false);
    const over = deskCentre(room);
    over.y += 1;
    expect(deskAt(room, over)).toBe(false);
    for (const inside of [{ place: LODGING, phase: SITTING, ticks: 0, spot: 1 }, { place: LODGING, phase: GOING_OUT, ticks: 9, spot: 0 }] as Inside[]) {
      const held = walker(3, deskCentre(room), inside);
      expect(checkInPressed(w, held, INTERACT_BIT), `phase ${inside.phase}`).toBe(false);
      expect(held.key).toBe(false);
    }
  }, timeLimit(60_000));

  it("gives the key to a keyless player found in their room, and to nobody in the corridor or the lobby", () => {
    const w = hostWorld();
    const room = lodging();
    const lock = room.design.lock!;
    const guest = walker(1, named(room, "room"));
    expect(inLockedRoom(room, guest.pos)).toBe(true);
    checkInStep(w, guest);
    expect(guest.key).toBe(true);
    const corridor = walker(2, named(room, "corridor"));
    const door = walker(3, place(room, lock.at.s, lock.at.d, lock.at.y));
    const lobby = walker(4, deskCentre(room));
    for (const p of [corridor, door, lobby]) {
      expect(inLockedRoom(room, p.pos), `player ${p.id}`).toBe(false);
      checkInStep(w, p);
      expect(p.key, `player ${p.id}`).toBe(false);
    }
    expect(lockLineAt(room, door.pos)).toBe(true);
    expect(lockLineAt(room, guest.pos)).toBe(false);
    expect(lockLineAt(room, lobby.pos)).toBe(false);
  }, timeLimit(60_000));

  it("lets two players at one desk each check themselves in", () => {
    const w = hostWorld();
    const room = lodging();
    const p1 = walker(1, deskCentre(room, -0.2));
    const p2 = walker(2, deskCentre(room, 0.2));
    expect([deskAt(room, p1.pos), deskAt(room, p2.pos)]).toEqual([true, true]);
    expect(checkInPressed(w, p1, INTERACT_BIT)).toBe(true);
    expect([p1.key, p2.key]).toEqual([true, false]);
    expect(checkInPressed(w, p2, INTERACT_BIT)).toBe(true);
    expect([p1.key, p2.key]).toEqual([true, true]);
  }, timeLimit(60_000));

  it("sends the host's press in the lodging to the desk before a seat or the door", () => {
    const w = hostWorld();
    const room = lodging();
    const p = joined(w, deskCentre(room));
    expect(WALK.pressed(w, p, INTERACT_BIT)).toBeNull();
    expect(p.key).toBe(true);
    expect(p.inside.phase).toBe(INSIDE);
    // Away from the desk, at the room's door, the press is the door's still.
    const q = joined(w, arriveIn(room));
    expect(deskAt(room, q.pos)).toBe(false);
    WALK.pressed(w, q, INTERACT_BIT);
    expect(q.key).toBe(false);
    expect(q.inside.phase).toBe(GOING_OUT);
  }, timeLimit(60_000));

  it("gives the key to a player put in their room by an old save, and never moves them out of it", () => {
    const w = hostWorld();
    const room = lodging();
    const p = joined(w, named(room, "room"));
    const car = w.state.cars[0];
    const frame: SaveFrame = {
      tick: 0, hour: 12, car, torch: false, watch: false, sport: false, map: { waypoints: [], dest: null, next: 1 },
      player: { pos: named(room, "room"), yaw: 0, pitch: 0, inside: { ...IN_LODGING }, ride: { phase: FOOT, seat: 0, car: 0 }, needs: newNeeds(), key: true },
    };
    const written = JSON.parse(JSON.stringify(saveOf(frame, { stamp: "s", levelId: "l", token: "t", seed: SEED }, 0))) as Record<string, unknown>;
    delete written.key;
    const s = parseSave(JSON.stringify(written));
    expect(s).not.toBeNull();
    p.key = true;
    restoreSave(w, p, p.id, s!);
    expect(p.key).toBe(false);
    expect(p.inside.phase).toBe(INSIDE);
    expect(inLockedRoom(room, p.pos)).toBe(true);
    WALK_RULES.hostStep?.(w, new Map());
    expect(p.key).toBe(true);
    for (let t = 0; t < 30; t++) insideMove(w, p, IDLE);
    expect(inLockedRoom(room, p.pos)).toBe(true);
  }, timeLimit(60_000));

  it("holds a keyless walker at the shut door alike on the host and in a joined player's prediction", () => {
    const host = hostWorld();
    const room = lodging();
    const lock = room.design.lock!;
    const to = spotOf(room, "room")!;
    const p = joined(host, named(room, "corridor"));
    const client = createWalkWorld(host.forest, false);
    const mine = joined(client, p.pos);
    expect(mine.id).toBe(p.id);
    // The host's word is what the prediction walks by: a key the client thought it had is withdrawn.
    mine.key = true;
    const shot = WALK.snapshot(host, 0);
    WALK.correct(client, mine, shot.players[0] as WalkMover, shot);
    expect(mine.key).toBe(false);
    for (let t = 0; t < 300; t++) {
      const cmd = toward(room, p, to.s, to.d);
      insideMove(host, p, cmd);
      insideMove(client, mine, cmd);
      for (const axis of ["x", "y", "z"] as const) expect(Math.abs(mine.pos[axis] - p.pos[axis]), `tick ${t}, ${axis}`).toBeLessThanOrEqual(1e-9);
    }
    expect(whereIs(room, p).d).toBeLessThan(lock.room.d0);
    expect(whereIs(room, mine).d).toBeLessThan(lock.room.d0);
  }, timeLimit(60_000));
});
