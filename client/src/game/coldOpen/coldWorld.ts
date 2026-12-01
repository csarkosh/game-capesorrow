/**
 * The cold open's world and wire: the walk's, with the walker started at the bar's door and facing along the way home, no car in the world, and
 * no press acted on (no car's door, no building's door). Nothing here is simulation shared between machines: the cold open is played alone,
 * and its start is chosen on the host from the town's plan, as the game's own.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { Forest } from "@csarkosh/engine/sim/forest";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { spiralSpawn } from "@csarkosh/engine/sim/spawnGround";
import type { Rules } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../net.js";
import { homeFor } from "./home.js";
import { walkGround } from "../../sim/car/start.js";
import { arriveOut, insideRooms, type InsideRoom } from "../../sim/inside/rooms.js";
import { townStart } from "../../sim/town/start.js";
import { WALK_RULES, createWalkWorld, type WalkWorld, type Walker } from "../../sim.js";

/** How far along the bar's street each way the ground is compared to tell which way the street climbs, where there is no home (m). */
export const CLIMB_REACH = 40;

function barOf(seed: number): InsideRoom | undefined {
  return insideRooms(seed).find((room) => room.name === "bar");
}

/**
 * Where the cold open starts on a world's seed: in the street at the bar's door (`arriveOut`), facing along the way home, the route to the
 * porch light (`home.ts`). A town with no house to go home to faces along the bar's street the way it climbs, up from the harbour; a town
 * with no bar starts at the detective's start.
 */
export function coldStart(seed: number, ground: GroundField = walkGround(seed)): { x: number; z: number; yaw: number } {
  const bar = barOf(seed);
  if (bar === undefined) return townStart(seed);
  const home = homeFor(seed, ground);
  if (home !== null) return { ...home.start };
  const door = arriveOut(bar);
  const ahead = ground.heightAt(door.x + bar.tx * CLIMB_REACH, door.z + bar.tz * CLIMB_REACH);
  const behind = ground.heightAt(door.x - bar.tx * CLIMB_REACH, door.z - bar.tz * CLIMB_REACH);
  const way = ahead >= behind ? 1 : -1;
  return { x: door.x, z: door.z, yaw: Math.atan2(bar.tx * way, bar.tz * way) };
}

/** The walk's rules with the first place to stand searched out from the bar's door, facing along the way home. */
export const COLD_RULES: Rules<WalkWorld, Walker> = {
  ...WALK_RULES,
  spawn: (world) => {
    const seed = world.forest.seed;
    const start = coldStart(seed, world.ground ?? walkGround(seed));
    return { pos: spiralSpawn(world.boxes, seed, PLAYER_HALF, start), yaw: start.yaw };
  },
};

/** The walk's wire with the cold open's rules, and no press acted on: no car to get into, no door to go through. */
export const COLD_WALK: typeof WALK = { ...WALK, rules: COLD_RULES, pressed: () => null };

/** The walk's world with no car in it. */
export function createColdWorld(forest: Forest, authoritative: boolean): WalkWorld {
  const world = createWalkWorld(forest, authoritative);
  world.state.cars = [];
  return world;
}
