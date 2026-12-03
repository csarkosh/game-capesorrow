import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { WALK_RULES, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const seed = GAME_SEEDS[0] as number;
const fwd = (seq: number): InputCommand => ({ seq, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0 });

function fresh(): WalkWorld {
  const world = worldFor(seed);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
  return world;
}

/** Walks one player forward for `n` ticks with `drinks`; answers the x it ends at relative to a sober twin's, and whether the command was left alone. */
function walk(drinks: number, n: number): { x: number; z: number } {
  const w = fresh();
  const p = addPlayer(w, WALK_RULES);
  p.needs.drinks = drinks;
  p.needs.drinksAt = 0;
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
});
