import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { createForest } from "@csarkosh/engine/sim/forest";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { WALK } from "../../src/net.js";
import { WALK_RULES, createWalkWorld, streetStep, walkFrom, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { fromRoom, insideRooms, ASLEEP, INSIDE, SITTING, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const seed = GAME_SEEDS[0] as number;
const cmd = (seq: number, more: Partial<InputCommand> = {}): InputCommand => ({ seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, ...more });
const fwd = (seq: number): InputCommand => cmd(seq, { moveZ: 1 });

function fresh(): WalkWorld {
  const world = worldFor(seed);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
  return world;
}
const room = (name: string): InsideRoom => insideRooms(seed).find((r) => r.name === name) as InsideRoom;
const drink = (p: Walker, n: number): void => {
  p.needs.drinks = n;
  p.needs.drinksAt = 0;
};

function walk(drinks: number, n: number): { x: number; z: number } {
  const w = fresh();
  const p = addPlayer(w, WALK_RULES);
  drink(p, drinks);
  const start = { ...p.pos };
  for (let i = 1; i <= n; i++) {
    const c = fwd(i);
    tickPlayers(w, new Map([[p.id, c]]), WALK_RULES);
    expect(c.moveX).toBe(0);
  }
  return { x: p.pos.x - start.x, z: p.pos.z - start.z };
}

describe("a drunk walk in the street", () => {
  it("walks differently from a sober one, the same twice", () => {
    const sober = walk(0, 90);
    const drunk = walk(5, 90);
    expect(drunk).not.toEqual(sober);
    expect(walk(5, 90)).toEqual(drunk);
    expect(walk(3, 90)).toEqual(sober);
  });

  it("bends the same command (same seq) the same at two different world ticks", () => {
    const at = (tick: number): { x: number; z: number } => {
      const w = fresh();
      const p = addPlayer(w, WALK_RULES);
      p.needs.drinks = 8;
      p.needs.drinksAt = tick;
      w.state.tick = tick;
      const start = { ...p.pos };
      for (let i = 1; i <= 90; i++) tickPlayers(w, new Map([[p.id, fwd(i)]]), WALK_RULES);
      return { x: p.pos.x - start.x, z: p.pos.z - start.z };
    };
    expect(at(37)).toEqual(at(0));
    expect(at(1000)).toEqual(at(0));
  });
});

/** mulberry32, for the test's own inputs. */
function rng(seedIn: number): () => number {
  let s = seedIn | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the street step copied from the engine's", () => {
  /** Two worlds, one stepped by the engine (sober, so `footMove` declines) and one by `streetStep` alone, from the same place with the same commands: equal to the bit, every tick. */
  const parity = (label: string, place: (w: WalkWorld, p: Walker) => void, seedIn: number): void => {
    it(label, () => {
      const forest = createForest(seed);
      const a = createWalkWorld(forest, true);
      const b = createWalkWorld(forest, true);
      const pa = addPlayer(a, WALK_RULES);
      const pb = addPlayer(b, WALK_RULES);
      place(a, pa);
      place(b, pb);
      const r = rng(seedIn);
      let c = cmd(0);
      for (let i = 1; i <= 400; i++) {
        if (i % 20 === 1) {
          const buttons = (r() < 0.2 ? 2 : 0) | (r() < 0.4 ? 8 : 0) | (r() < 0.1 ? 4 : 0);
          c = cmd(i, { moveX: r() < 0.3 ? 0 : r() * 2 - 1, moveZ: r() < 0.3 ? 0 : r() * 2 - 1, yaw: r() * 6.28 - 3.14, buttons });
        }
        c = { ...c, seq: i };
        tickPlayers(a, new Map([[pa.id, c]]), WALK_RULES);
        b.state.tick++;
        pb.yaw = c.yaw;
        pb.pitch = c.pitch;
        streetStep(b, pb, c);
        expect(pb.pos, `pos at ${i}`).toEqual(pa.pos);
        expect(pb.vel, `vel at ${i}`).toEqual(pa.vel);
        expect(pb.grounded, `grounded at ${i}`).toBe(pa.grounded);
      }
    });
  };
  for (const s of [1, 2, 3, 4, 5]) parity(`matches the engine on foot from the town's start (${s})`, () => {}, s);
  parity("matches the engine floating in the sea", (_w, p) => {
    p.pos = { x: -520, y: 3.8, z: 420 };
  }, 9);
  void walkFrom;
});

describe("a drunk in a room and on a spot", () => {
  it("in a room is walked by the bent command", () => {
    const run = (drinks: number, yaw: number): { x: number; z: number } => {
      const w = fresh();
      const p = addPlayer(w, WALK_RULES);
      expect(insidePut(w, p, room("bar").id)).toBe(true);
      drink(p, drinks);
      const start = { ...p.pos };
      for (let i = 1; i <= 40; i++) tickPlayers(w, new Map([[p.id, cmd(i, { moveZ: 1, yaw })]]), WALK_RULES);
      return { x: p.pos.x - start.x, z: p.pos.z - start.z };
    };
    // A heading in which the sober player walks free of the walls for a while.
    const yaw = [0, 1.57, 3.14, -1.57].find((y) => Math.abs(run(0, y).x) + Math.abs(run(0, y).z) > 1) as number;
    expect(yaw).toBeDefined();
    expect(run(5, yaw)).not.toEqual(run(0, yaw));
    expect(run(5, yaw)).toEqual(run(5, yaw));
  });

  it("sitting or asleep is unaffected: the raw command is what gets them up", () => {
    const seated = (drinks: number): Walker => {
      const w = fresh();
      const r = room("bar");
      const p = addPlayer(w, WALK_RULES);
      insidePut(w, p, r.id);
      const seat = spotsOf(r).filter((s) => s.kind === "seat")[0] as ReturnType<typeof spotsOf>[number];
      const at = fromRoom(r, r.s0 + seat.s, seat.d);
      p.pos = { x: at.x + 0.2, y: seat.y + PLAYER_HALF.y, z: at.z };
      drink(p, drinks);
      WALK.pressed(w, p, INTERACT_BIT);
      expect(p.inside.phase).toBe(SITTING);
      for (let i = 1; i <= 10; i++) tickPlayers(w, new Map([[p.id, cmd(i)]]), WALK_RULES);
      expect(p.inside.phase).toBe(SITTING);
      tickPlayers(w, new Map([[p.id, fwd(11)]]), WALK_RULES);
      expect(p.inside.phase).toBe(INSIDE);
      return p;
    };
    const a = seated(0), b = seated(6);
    expect(b.pos).toEqual(a.pos);

    const inBed = (drinks: number): Walker => {
      const w = fresh();
      const r = insideRooms(seed).find((x) => spotsOf(x).some((s) => s.kind === "bed")) as InsideRoom;
      const p = addPlayer(w, WALK_RULES);
      insidePut(w, p, r.id);
      const bed = spotsOf(r).find((s) => s.kind === "bed") as ReturnType<typeof spotsOf>[number];
      const at = fromRoom(r, r.s0 + bed.s, bed.d);
      p.pos = { x: at.x, y: bed.y + PLAYER_HALF.y, z: at.z };
      WALK.pressed(w, p, INTERACT_BIT);
      expect(p.inside.phase).toBe(ASLEEP);
      drink(p, drinks);
      // The rules' move alone (the host's step would jump the night with the one player asleep).
      WALK_RULES.move?.(w, p, cmd(1));
      expect(p.inside.phase).toBe(ASLEEP);
      WALK_RULES.move?.(w, p, fwd(2));
      expect(p.inside.phase).toBe(INSIDE);
      return p;
    };
    expect(inBed(6).pos).toEqual(inBed(0).pos);
  });
});
