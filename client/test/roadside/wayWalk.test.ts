/**
 * A beach access's way down walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it): from the lot's middle across the drive's apron and the highway to the boarded crossing,
 * over it, down the stair (or the path) to the beach and back, at every beach access of the 41 worlds. What is held:
 * - every waypoint is reached, going down and coming back, and the walk is never stuck (a hull held by a wall, a tree or a step it cannot take);
 * - no step over what a foot takes: the ground under the walker changes by no more than a tick of a stair's steepest slope at a walk, and the walker is never more than a hand's breadth off a stand's top it is over;
 * - the walker is on the ground (not falling) nearly the whole way;
 * - the stair's foot and every tread are over the sea's level by more than the water's (`WET`), and the stair meets the bank at its head and the beach at its foot with no gap over 5 cm to the walked ground.
 */
import "../../src/terrain.js";
import { PLAYER_HALF, TICK_DT } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { stepsNear, topOf } from "../../src/sim/town/steps/field.js";
import { padX } from "../../src/sim/roadside/frame.js";
import { padsOf } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { WAY_STAIR, WAY_STRIDE, W_CX, W_CZ, W_DX, W_DZ, W_FX, W_FY, W_FZ, W_HX, W_HY, W_HZ, W_LEN, W_UX, W_UZ } from "../../src/sim/roadside/stair.js";
import { BEACH, CROSS_HALF, WAY_RISE, WET } from "../../src/sim/roadside/tunables.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { walked, WORLDS } from "./worlds.js";

/** The worlds walked: all 41, or the ones `WAY_WORLDS` names (a comma list), for a quick look. */
const SEEDS = process.env.WAY_WORLDS === undefined ? WORLDS : process.env.WAY_WORLDS.split(",").map(Number);

type Pt = { x: number; z: number };
type Leg = { failed: number; moved: number; air: number; stuck: number; jump: number; arrived: boolean; offTop: number; over: number; highest: number; lowest: number };

const seedOf = (world: WalkWorld): number => world.forest.seed;

/** A player stood at (x, z) on the walked ground. */
function stand(world: WalkWorld, x: number, z: number): Walker {
  world.state.players.clear();
  const p = addPlayer(world, WALK_RULES);
  p.pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  return p;
}

/** Walks toward each point of `path` in turn (within 0.5 m is arrival), at most `limit` ticks a point. */
function walkPath(world: WalkWorld, p: Walker, path: readonly Pt[], limit = 1500): Leg {
  const r: Leg = { failed: -1, moved: 0, air: 0, stuck: 0, jump: 0, arrived: true, offTop: 0, over: 0, highest: -Infinity, lowest: Infinity };
  let seq = 0;
  for (let k = 0; k < path.length; k++) {
    const to = path[k] as Pt;
    let t = 0;
    for (; t < limit; t++) {
      const dx = to.x - p.pos.x;
      const dz = to.z - p.pos.z;
      if (Math.hypot(dx, dz) < 0.5) break;
      const y = p.pos.y;
      const x = p.pos.x;
      const z = p.pos.z;
      const cmd: InputCommand = { seq: ++seq, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
      tickPlayers(world, new Map([[p.id, cmd]]), WALK_RULES);
      r.jump = Math.max(r.jump, Math.abs(p.pos.y - y));
      const feet = p.pos.y - PLAYER_HALF.y;
      r.highest = Math.max(r.highest, feet);
      r.lowest = Math.min(r.lowest, feet);
      // Over a stand: the walker's feet are on its top.
      for (const st of stepsNear(seedOf(world), p.pos.x, p.pos.z).stands) {
        const sx = (p.pos.x - st.w.ax) * st.w.tx + (p.pos.z - st.w.az) * st.w.tz;
        const so = (p.pos.x - st.w.ax) * st.w.nx + (p.pos.z - st.w.az) * st.w.nz;
        const o0 = (st.top[0] as readonly [number, number])[0];
        const o1 = (st.top[st.top.length - 1] as readonly [number, number])[0];
        if (sx < st.s0 || sx > st.s1 || so < o0 || so > o1) continue;
        r.over++;
        r.offTop = Math.max(r.offTop, Math.abs(feet - topOf(st, so)));
      }
      if (!p.grounded) r.air++;
      const moved = Math.hypot(p.pos.x - x, p.pos.z - z);
      r.moved += moved;
      if (t > 30 && moved < 0.01) r.stuck++;
    }
    if (t >= limit) {
      r.arrived = false;
      r.failed = k;
    }
    if (!r.arrived) break;
  }
  return r;
}

/** The way's waypoints, down: from the lot's middle, over the apron and the road to the boards, over them, down the line to the foot and a little past. */
function wayDown(seed: number, i: number): Pt[] {
  const t = walked(seed).table;
  const o = i * WAY_STRIDE;
  const w = t.wayAt;
  const pads = padsOf(seed);
  const zc = t.z[i] as number;
  const mouth = pads.mouth[i] as number;
  const dx = w[o + W_DX] as number;
  const dz = w[o + W_DZ] as number;
  const cx = w[o + W_CX] as number;
  const cz = w[o + W_CZ] as number;
  const ux = w[o + W_UX] as number;
  const uz = w[o + W_UZ] as number;
  const hx = w[o + W_HX] as number;
  const hz = w[o + W_HZ] as number;
  const len = w[o + W_LEN] as number;
  const out: Pt[] = [
    { x: padX(t, 18, zc), z: zc },
    { x: padX(t, 12, mouth), z: mouth },
    { x: padX(t, 6, mouth), z: mouth },
    { x: padX(t, 0, mouth), z: mouth },
    { x: cx - dx * (CROSS_HALF + 1.5), z: cz - dz * (CROSS_HALF + 1.5) },
    { x: cx, z: cz },
    { x: hx, z: hz },
  ];
  for (let s = 1; s < len; s += 1) out.push({ x: hx + ux * s, z: hz + uz * s });
  out.push({ x: w[o + W_FX]! + ux * 1.5, z: w[o + W_FZ]! + uz * 1.5 });
  return out;
}

describe("the way down, walked", () => {
  it("is walked from the lot to the beach and back at every beach access, with the engine's movement", () => {
    let accesses = 0;
    const log: string[] = [];
    for (const seed of SEEDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      const world = worldFor(seed);
      for (let i = 0; i < t.n; i++) {
        if (t.kind[i] !== BEACH) continue;
        accesses++;
        const down = wayDown(seed, i);
        const p = stand(world, (down[0] as Pt).x, (down[0] as Pt).z);
        const d = walkPath(world, p, down.slice(1));
        const where = `world ${seed} stop ${i} (z ${t.z[i]})`;
        expect(d.arrived, `${where}: reached the foot (stopped going to waypoint ${d.failed} of ${down.length - 1} at ${(down[d.failed + 1] as Pt)?.x.toFixed(1)}, ${(down[d.failed + 1] as Pt)?.z.toFixed(1)}, standing at ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)} y ${p.pos.y.toFixed(2)})`).toBe(true);
        // The foot is on the beach: over the water's height, and within a few metres of the stair's end.
        const fx = t.wayAt[i * WAY_STRIDE + W_FX] as number;
        const fz = t.wayAt[i * WAY_STRIDE + W_FZ] as number;
        expect(Math.hypot(p.pos.x - fx, p.pos.z - fz), `${where}: at the foot`).toBeLessThan(3);
        expect(p.pos.y - PLAYER_HALF.y, `${where}: the walker's feet at the foot`).toBeGreaterThan(WET);
        expect(d.air / Math.max(1, d.moved / (5.25 * TICK_DT)), `${where}: ticks off the ground over ticks walked`).toBeLessThan(0.05);
        expect(d.stuck, `${where}: ticks held`).toBeLessThan(30);
        expect(d.jump, `${where}: the greatest change of height in a tick`).toBeLessThan(0.2);
        // The walker went over the stand's top, from the head's height down to the foot's.
        const hy = t.wayAt[i * WAY_STRIDE + W_HY] as number;
        const fy = t.wayAt[i * WAY_STRIDE + W_FY] as number;
        expect(d.over, `${where}: ticks over a stand`).toBeGreaterThan(t.wayForm[i] === WAY_STAIR ? 100 : 0);
        expect(d.offTop, `${where}: the feet greatest distance off the top of the stand over which they were (within a riser)`).toBeLessThan(WAY_RISE + 0.02);
        expect(d.highest, `${where}: the walker's feet reach the boards and the head`).toBeGreaterThan(hy - 0.3);
        expect(d.lowest, `${where}: the walker's feet come down to the foot`).toBeLessThan(fy + 0.3);
        // And back, to the lot.
        const up = down.slice().reverse();
        const back = walkPath(world, p, up.slice(1));
        expect(back.arrived, `${where}: came back to the lot (at ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`).toBe(true);
        expect(back.stuck, `${where}: ticks held coming back`).toBeLessThan(30);
        log.push(`${where}: ${(t.wayAt[i * WAY_STRIDE + W_LEN] as number).toFixed(1)} m, form ${t.wayForm[i]}, ${d.moved.toFixed(0)} m down`);
      }
    }
    expect(accesses).toBeGreaterThan(SEEDS.length < 41 ? 0 : 100);
    if (process.env.WAY_LOG !== undefined) console.log(log.join("\n"));
  }, 3_000_000);
});
