import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { createForest } from "@csarkosh/engine/sim/forest";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { directorTown, spotsOf } from "../../src/game/coldOpen/coldTown.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor } from "../../src/game/map/mapRoute.js";
import { COLD_RULES, createColdWorld } from "../../src/game/coldOpen/coldWorld.js";
import { PORCH_CEILING_CLEAR, PORCH_LIFT, homeCandidates, homeFor } from "../../src/game/coldOpen/home.js";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { arriveOut, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { houseEntry } from "../../src/sim/town/steps/entries.js";
import { buildingSteps, stepGround, stepsNear } from "../../src/sim/town/steps/field.js";
import { buildingLevels, roofHeights, wallsOf } from "../../src/sim/town/steps/levels.js";

/**
 * The cold open on the town's steps, porches, docks and public stairs: its walker stands on them and is held by their sides as play's is,
 * home's light hangs over the floor a person stands on and never inside a porch, its route comes up a porch's steps, and the creature's
 * places are none of them.
 */

const SEED = 20261121;
/** The homes the walks come to: the game's seed and two others on plain steps, three open porches higher than a step, one lower, and one closed in. */
const WALKED = [SEED, 1, 6, 3, 14, 20, 24, 4];

describe("the cold open's walker", () => {
  it("walks the ground play walks, with the steps on it, and is held by the same sides; the car's ground has none", () => {
    const world = createColdWorld(createForest(6), true);
    expect(COLD_RULES.constrain).toBe(WALK_RULES.constrain);
    expect(COLD_RULES.move).toBe(WALK_RULES.move);
    // Seed 6's bar opens on to a flight of steps: where the walker comes out, the stepped ground stands over the car's.
    const bar = roomOf(6, 1) as InsideRoom;
    const door = arriveOut(bar);
    const foot = footGround(6).heightAt(door.x, door.z);
    expect(foot - walkGround(6).heightAt(door.x, door.z)).toBeGreaterThan(0.2);
    expect(world.ground!.heightAt(door.x, door.z)).toBe(foot);
    expect(world.carGround.heightAt(door.x, door.z)).toBe(walkGround(6).heightAt(door.x, door.z));
    // Spawned there, it comes to stand on the step, as one coming out of the bar in play does (`streetY`).
    const p = addPlayer(world, COLD_RULES) as Walker;
    expect(Math.hypot(p.pos.x - door.x, p.pos.z - door.z)).toBeLessThan(0.01);
    for (let t = 0; t < 30; t++) tickPlayers(world, new Map([[p.id, { seq: t + 1, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
    expect(p.pos.y - PLAYER_HALF.y).toBeCloseTo(bar.streetY, 2);
    expect(bar.streetY).toBeCloseTo(foot, 6);
  }, timeLimit(120_000));

  for (const seed of WALKED) {
    it(`comes to home's light on seed ${seed} along the route from its point 30 m or more before the end, up a porch's steps where it stands on one`, () => {
      const world = createColdWorld(createForest(seed), true);
      const home = homeFor(seed)!;
      const pts = home.route.pts;
      const foot = footGround(seed);
      // The route's point at least 30 m before its end (a leg along a street may be a hundred metres).
      let k = pts.length - 2;
      let left = 0;
      while (k > 0 && left < 30) {
        left += Math.hypot((pts[k] as number) - (pts[k - 2] as number), (pts[k + 1] as number) - (pts[k - 1] as number));
        k -= 2;
      }
      const p = addPlayer(world, COLD_RULES) as Walker;
      p.pos = { x: pts[k] as number, y: foot.heightAt(pts[k] as number, pts[k + 1] as number) + PLAYER_HALF.y, z: pts[k + 1] as number };
      p.vel = { x: 0, y: 0, z: 0 };
      k += 2;
      for (let t = 0; t < 4000 && k < pts.length; t++) {
        const dx = (pts[k] as number) - p.pos.x;
        const dz = (pts[k + 1] as number) - p.pos.z;
        if (Math.hypot(dx, dz) < (k + 2 >= pts.length ? 0.3 : 0.8)) {
          k += 2;
          continue;
        }
        tickPlayers(world, new Map([[p.id, { seq: t + 1, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
      }
      expect(Math.hypot(p.pos.x - home.porch.x, p.pos.z - home.porch.z), `seed ${seed}`).toBeLessThan(0.35);
      expect(p.pos.y - PLAYER_HALF.y, `seed ${seed}`).toBeCloseTo(foot.heightAt(p.pos.x, p.pos.z), 1);
    }, timeLimit(120_000));
  }
});

describe("home's light on the steps", () => {
  it("hangs over the floor a person stands on, under a porch's roof, never in a porch closed in nor in a rail", () => {
    let porches = 0;
    let closed = 0;
    for (const seed of [SEED, ...Array.from({ length: 24 }, (_, i) => i + 1)]) {
      const g = stepGround(seed);
      const foot = footGround(seed);
      for (const h of homeCandidates(seed) ?? []) {
        if (h.at !== "porch") continue;
        const b = g.plan.buildings[h.building]!;
        const label = `seed ${seed}, house #${b.id}`;
        const { x, y, z } = h.light;
        const floor = foot.heightAt(x, z);
        expect(y, label).toBeLessThanOrEqual(floor + PORCH_LIFT + 1e-9);
        // Out of everything its steps hold a walker off (a porch closed in, a rail), by more than its core's half.
        for (const q of buildingSteps(g, b).bars) {
          const u = Math.abs((x - q.cx) * q.ux + (z - q.cz) * q.uz) - q.hu;
          const v = Math.abs((x - q.cx) * q.uz - (z - q.cz) * q.ux) - q.hv;
          expect(Math.max(u, v), label).toBeGreaterThan(0.125);
        }
        // Under a porch's roof as `buildingParts.ts` draws it: its boards are at the wall `min(wallTop - 0.3, floor + 2.5)` high and
        // 0.35 m lower 0.2 m past the deck's front, and run 0.15 m past its ends.
        const lv = buildingLevels(g, b);
        const use = g.plan.uses[b.id]!;
        if (lv.onPiles || lv.xf === null || use.door === null) continue;
        const w = wallsOf(lv)[lv.frontAt]!;
        const p = houseEntry(g, b, w, lv.xf, use.door.s, lv.frontFloorY).porch;
        const s = (x - w.ax) * w.tx + (z - w.az) * w.tz;
        const o = (x - w.ax) * w.nx + (z - w.az) * w.nz;
        if (p !== null) {
          porches++;
          if (p.closed) closed++;
        }
        if (p === null || s < p.s0 - 0.15 || s > p.s1 + 0.15 || o > p.depth + 0.2) {
          // In the open: the lamp's height over the floor.
          expect(y, label).toBeCloseTo(floor + PORCH_LIFT, 9);
          continue;
        }
        // Under the roof: the lamp's height over the floor, or as near the boards as it may hang where they are lower (a low porch's roof
        // may be under two metres over its deck).
        const top = Math.min(roofHeights(b, lv).wallTop - 0.3, lv.frontFloorY + 2.5);
        const under = top - (0.35 * o) / (p.depth + 0.2) - PORCH_CEILING_CLEAR;
        expect(y, label).toBeCloseTo(Math.min(floor + PORCH_LIFT, under), 9);
        expect(y, label).toBeGreaterThan(floor + 1);
      }
    }
    // The towns have porches, open and closed in, at the lights weighed.
    expect(porches).toBeGreaterThan(100);
    expect(closed).toBeGreaterThan(10);
  }, timeLimit(240_000));
});

describe("the creature's places", () => {
  it("are on none of the steps: the stepped ground is the walk's at every spot, and the foot of a public stair is left out", () => {
    for (const seed of [SEED, 1, 6]) {
      const walk = walkGround(seed);
      const foot = footGround(seed);
      const onSteps = (x: number, z: number): boolean => foot.heightAt(x, z) !== walk.heightAt(x, z);
      const { spots } = directorTown(seed, walk);
      let on = 0;
      for (let i = 0; i < spots.count; i++) if (onSteps(spots.x[i]!, spots.z[i]!)) on++;
      expect(spots.count, `seed ${seed}`).toBeGreaterThan(100);
      expect(on, `seed ${seed}`).toBe(0);
      // The streets' own spots, less those the steps stand on, in order.
      const all = spotsOf(graphFor(mapDataFor(seed)));
      let left = 0;
      for (let i = 0; i < all.count; i++) if (onSteps(all.x[i]!, all.z[i]!)) left++;
      expect(spots.count, `seed ${seed}`).toBe(all.count - left);
      if (seed === SEED) {
        // Four of the game's seed's stand at the foot of a public stair, under a riser over the street.
        expect(left).toBe(4);
        for (let i = 0; i < all.count; i++) if (onSteps(all.x[i]!, all.z[i]!)) expect(stepsNear(seed, all.x[i]!, all.z[i]!).stands.some((st) => st.kind === "public stair")).toBe(true);
      }
    }
  }, timeLimit(120_000));
});
