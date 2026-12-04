import { describe, expect, it } from "vitest";
import "../src/terrain.js";
import { FLOAT_DRAFT } from "@csarkosh/engine/sim/float";
import { PLAYER_EYE_OFFSET, PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { createForest } from "@csarkosh/engine/sim/forest";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { WALK_RULES, createWalkWorld } from "../src/sim.js";

/**
 * Walkers float in the sea (the engine's `sim/float.ts`): nothing in the town's rules keeps them out of it, so the walk
 * from a beach out into deep water is the game's own, and its eye must stay over the water all the way.
 */

const SEED = 20261121;
const cmd = (seq: number, more: Partial<InputCommand> = {}): InputCommand => ({ seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, ...more });

describe("floating in the sea", () => {
  it("is on in the rules", () => {
    expect(WALK_RULES.floatsInWater).toBe(true);
  });

  it("carries a walker from the beach out past its depth and holds the eye over the water, the same on a predicting peer", () => {
    const forest = createForest(SEED);
    const run = (authoritative: boolean) => {
      const world = createWalkWorld(forest, authoritative);
      const level = world.waterLevel as number;
      const p = addPlayer(world, WALK_RULES);
      // The long beach south of the cove, above the waterline, facing the sea (-x).
      p.pos = { x: -380, y: 3.8, z: 420 };
      p.yaw = -Math.PI / 2;
      let lowestEye = Infinity;
      let afloat = 0;
      for (let i = 1; i <= 60 * 120; i++) {
        tickPlayers(world, new Map([[p.id, cmd(i, { moveZ: 1, yaw: -Math.PI / 2 })]]), WALK_RULES);
        lowestEye = Math.min(lowestEye, p.pos.y + PLAYER_EYE_OFFSET - level);
        if (!p.grounded && Math.abs(p.pos.y - PLAYER_HALF.y - (level - FLOAT_DRAFT)) < 1e-6) afloat++;
      }
      return { p, level, lowestEye, afloat, trace: [p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.z] };
    };
    const host = run(true);
    // Wading in, the eye is as high as the beach; afloat, it is 0.3 m over still water; it never goes under.
    expect(host.lowestEye).toBeGreaterThanOrEqual(PLAYER_HALF.y + PLAYER_EYE_OFFSET - FLOAT_DRAFT - 1e-6);
    expect(host.afloat).toBeGreaterThan(60 * 10);
    expect(host.p.pos.x).toBeLessThan(-520);
    expect(run(false).trace).toEqual(host.trace);
  });

  /**
   * The estuary the town stands on: its water is the sea's level up to the head of tide (the downtown stands in the tidal reach), the walker floats at that level as in the open sea, and the town's
   * rails at the quay's edge do not keep a walker out of the water where the quay has no rail (the beach upriver of the straight bank, below the quay on the funnel's bank).
   */
  it("carries a walker off the estuary's bank out past its depth, afloat at the sea's level, the same on a predicting peer", () => {
    const forest = createForest(SEED);
    const run = (authoritative: boolean, x: number, z: number, yaw: number) => {
      const world = createWalkWorld(forest, authoritative);
      const level = world.waterLevel as number;
      const p = addPlayer(world, WALK_RULES);
      // The funnel's bank below the downtown (x = 230): land at 4 m, the bed falling to 5 m under the water within 20 m, facing the water (+z, yaw 0).
      p.pos = { x, y: 6, z };
      p.yaw = yaw;
      let afloat = 0;
      let lowestEye = Infinity;
      for (let i = 1; i <= 60 * 40; i++) {
        tickPlayers(world, new Map([[p.id, cmd(i, { moveZ: 1, yaw })]]), WALK_RULES);
        lowestEye = Math.min(lowestEye, p.pos.y + PLAYER_EYE_OFFSET - level);
        if (!p.grounded && Math.abs(p.pos.y - PLAYER_HALF.y - (level - FLOAT_DRAFT)) < 1e-6) afloat++;
      }
      return { p, level, lowestEye, afloat, trace: [p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.z] };
    };
    // (x = 230, between the funnel's bank's fish dock pier (x 195 to 201 at the played town, out to z = -106) and the quay's apron (from x = 258): where nothing is built on the bank or over the water, so the walk is the open estuary's. The pier's own walk is the next test's.)
    const host = run(true, 230, -162, 0);
    expect(host.level).toBe(0);
    expect(host.lowestEye).toBeGreaterThanOrEqual(PLAYER_HALF.y + PLAYER_EYE_OFFSET - FLOAT_DRAFT - 1e-6);
    expect(host.afloat, "the walker floats on the water for most of the walk").toBeGreaterThan(60 * 10);
    expect(host.p.pos.z, "it is out on the water, past the bank").toBeGreaterThan(-140);
    expect(run(false, 230, -162, 0).trace).toEqual(host.trace);
  });

  /**
   * The working port's pier on the funnel's bank (the fish dock's, at x = 198 in the played town, out from the bank to z = -106): a walker who walks out along it is on its deck all the way and is held at its
   * end by the rail, never afloat; it is the deck the walk of x = 200 found when the port was built, and what held the walker up there is right.
   */
  it("holds a walker who walks out along the fish dock's pier on its deck, grounded, stopped by the rail at its end", () => {
    const forest = createForest(SEED);
    const world = createWalkWorld(forest, true);
    const p = addPlayer(world, WALK_RULES);
    p.pos = { x: 200, y: 6, z: -162 };
    p.yaw = 0;
    let afloat = 0;
    let airborne = 0;
    for (let i = 1; i <= 60 * 40; i++) {
      tickPlayers(world, new Map([[p.id, cmd(i, { moveZ: 1, yaw: 0 })]]), WALK_RULES);
      if (!p.grounded && Math.abs(p.pos.y - PLAYER_HALF.y - ((world.waterLevel as number) - FLOAT_DRAFT)) < 1e-6) afloat++;
      if (i > 120 && !p.grounded) airborne++;
    }
    expect(afloat).toBe(0);
    expect(airborne).toBe(0);
    // Stopped by the rail at the end of the pier (z = -106.5), standing on its deck (2.6 m, the eye's body half over it).
    expect(p.pos.z).toBeGreaterThan(-108);
    expect(p.pos.z).toBeLessThan(-105);
    expect(p.pos.y).toBeGreaterThan(3);
  });
});
