import { describe, expect, it } from "vitest";
import { PLAYER_HALF, TICK_DT } from "@csarkosh/engine/sim/constants";
import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { WALK_RULES, createWalkWorld, type Walker, type WalkWorld } from "../../src/sim.js";
import { townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { townConstrain } from "../../src/sim/town/solid.js";
import { LOW, buildingSteps, stairSteps, stepGround, topOf, type Stand, type StandKind } from "../../src/sim/town/steps/field.js";
import { WORLD_SEEDS, groundOf, planFor, worldFor } from "./world.js";

/** Every stand of a seed's town. */
function standsOf(seed: number): Stand[] {
  const g = stepGround(seed);
  return [...g.plan.buildings.flatMap((b) => buildingSteps(g, b).stands), ...g.plan.streets.filter((s) => s.kind === "stair").flatMap((s) => stairSteps(g, s).stands)];
}

const at = (st: Stand, s: number, o: number): { x: number; z: number } => ({ x: st.w.ax + st.w.tx * s + st.w.nx * o, z: st.w.az + st.w.tz * s + st.w.nz * o });
const outOf = (st: Stand, p: { x: number; z: number }): number => (p.x - st.w.ax) * st.w.nx + (p.z - st.w.az) * st.w.nz;
const alongOf = (st: Stand, p: { x: number; z: number }): number => (p.x - st.w.ax) * st.w.tx + (p.z - st.w.az) * st.w.tz;
const endsOf = (st: Stand): [number, number] => [st.top[0]![0], st.top[st.top.length - 1]![0]];

/** A player stood at (x, z) on the walked ground. */
function stand(world: WalkWorld, x: number, z: number): Walker {
  // One walker at a time: a tick moves every player there is.
  world.state.players.clear();
  const p = addPlayer(world, WALK_RULES);
  p.pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  return p;
}

type Walk = { p: Walker; highest: number; lowest: number; jump: number; air: number; stuck: number };
/** Walks `ticks` in the direction (dx, dz): the greatest change of height in a tick, the ticks off the ground and the ticks it hardly moved. */
function walk(world: WalkWorld, p: Walker, dx: number, dz: number, ticks: number, done: (p: Walker) => boolean = () => false, buttons = 0): Walk {
  const r: Walk = { p, highest: -Infinity, lowest: Infinity, jump: 0, air: 0, stuck: 0 };
  // The engine's yaw: 0 faces +z and grows toward +x.
  const yaw = Math.atan2(dx, dz);
  for (let t = 0; t < ticks && !done(p); t++) {
    const y = p.pos.y;
    const x = p.pos.x;
    const z = p.pos.z;
    const cmd: InputCommand = { seq: t + 1, moveX: 0, moveZ: 1, yaw, pitch: 0, buttons };
    tickPlayers(world, new Map([[p.id, cmd]]), WALK_RULES);
    const feet = p.pos.y - PLAYER_HALF.y;
    r.highest = Math.max(r.highest, feet);
    r.lowest = Math.min(r.lowest, feet);
    r.jump = Math.max(r.jump, Math.abs(p.pos.y - y));
    if (!p.grounded) r.air++;
    if (t > 12 && Math.hypot(p.pos.x - x, p.pos.z - z) < 0.02) r.stuck++;
  }
  return r;
}

/** The most the ground may change under a walker in a tick, metres: a stand's steepest slope at a walk, and a hand's play. */
const steady = (st: Stand): number => 5.25 * TICK_DT * gradeOf(st) + 0.02;
/** The steepest slope of a stand's walked top. */
function gradeOf(st: Stand): number {
  let grade = 0.7;
  for (let i = 1; i < st.top.length; i++) if (st.top[i]![0] - st.top[i - 1]![0] > 1e-6) grade = Math.max(grade, Math.abs(st.top[i]![1] - st.top[i - 1]![1]) / (st.top[i]![0] - st.top[i - 1]![0]));
  return grade;
}
/** Whether something else of the town (a fence, a parked car, the next building) stands in a hull's way over a stand: not the steps' to answer for. */
function blocked(world: WalkWorld, st: Stand, across: number, from: number, to: number): boolean {
  for (let o = from; o <= to; o += 0.1) {
    const { x, z } = at(st, across, o);
    const pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
    townConstrain(world, pos, { x: 0, y: 0, z: 0 });
    if (Math.hypot(pos.x - x, pos.z - z) > 0.001) return true;
  }
  return false;
}
/**
 * The estuary's town stands on the valley's flats, so its streets climb the hill's foot only now and then: of the sixty-four worlds, 28, 53 and 60 hold a
 * stair street (four flights between them: 47's, which began under the sea, went when its road inland was put on its true bank at generator 43), and the game's world and the two others of this file hold none; the public stairs are walked in those.
 */
const STAIR_SEEDS: readonly number[] = [28, 47, 53, 60];
const FLIGHTS: readonly StandKind[] = ["door steps", "house steps", "porch steps", "church stoop"];

describe("the town's steps", () => {
  it("has every kind of way up in the towns the tests walk in", () => {
    const kinds = new Set([...WORLD_SEEDS, ...STAIR_SEEDS].flatMap((seed) => standsOf(seed).map((s) => s.kind)));
    expect([...kinds].sort()).toEqual(["church stoop", "dock", "door steps", "house steps", "porch", "porch steps", "public stair"]);
  });
  for (const seed of WORLD_SEEDS) {
    it(`walks up every flight of seed ${seed} from its foot to its top and down again, with no hop and no catch`, () => {
      const world = worldFor(seed);
      const bad: string[] = [];
      let walked = 0;
      let skipped = 0;
      for (const st of standsOf(seed)) {
        if (!FLIGHTS.includes(st.kind)) continue;
        const [o0, o1] = endsOf(st);
        const mid = (st.s0 + st.s1) / 2;
        const from = at(st, mid, o1 + 0.5);
        const p = stand(world, from.x, from.z);
        const feet0 = p.pos.y - PLAYER_HALF.y;
        // Where the hull is stopped: by the wall, or, on a closed porch, by its front.
        const goal = o0 + HULL_RADIUS + 0.03;
        const top = topOf(st, o0 + HULL_RADIUS);
        if (blocked(world, st, mid, o0 + HULL_RADIUS + 0.01, o1 + 0.6)) { skipped++; continue; }
        const up = walk(world, p, -st.w.nx, -st.w.nz, 240, (q) => outOf(st, q.pos) <= goal);
        const label = `${st.kind} of ${st.building}: ${feet0.toFixed(2)} to ${top.toFixed(2)}`;
        if (Math.abs(alongOf(st, p.pos) - mid) > 0.3) { bad.push(`${label}: pushed aside`); continue; }
        walked++;
        if (outOf(st, p.pos) > goal) bad.push(`${label}: stopped ${(outOf(st, p.pos) - o0).toFixed(2)} out`);
        if (p.pos.y - PLAYER_HALF.y < top - 0.06) bad.push(`${label}: stands at ${(p.pos.y - PLAYER_HALF.y).toFixed(2)}`);
        if (up.jump > steady(st)) bad.push(`${label}: hops ${up.jump.toFixed(3)} going up`);
        if (up.stuck > 0) bad.push(`${label}: catches going up`);
        const down = walk(world, p, st.w.nx, st.w.nz, 90, (q) => outOf(st, q.pos) > o1 + 0.4);
        if (outOf(st, p.pos) <= o1) bad.push(`${label}: does not come down`);
        // (Risers of 0.6 m and more, of a hotel in seed 6 whose door stands six metres over the street, are fallen down.)
        if (gradeOf(st) < 1.95 && (down.jump > steady(st) || down.air > 0)) bad.push(`${label}: ${down.air} ticks in the air, ${down.jump.toFixed(3)} going down`);
      }
      expect(walked).toBeGreaterThan(100);
      expect(skipped).toBeLessThan(walked / 10);
      expect(bad).toEqual([]);
    }, 240_000);

    it(`holds a walker out of the side of every high flight, porch and dock of seed ${seed}`, () => {
      const world = worldFor(seed);
      const ground = groundOf(world);
      const bad: string[] = [];
      let tried = 0;
      for (const st of standsOf(seed)) {
        if (!st.sides) continue;
        const [o0] = endsOf(st);
        // At the wall's end of it, where it is highest: from each side.
        const o = o0 + HULL_RADIUS + 0.05;
        const top = topOf(st, o);
        for (const side of [-1, 1]) {
          const from = at(st, side < 0 ? st.s0 - 0.9 : st.s1 + 0.9, o);
          if (top - ground.heightAt(from.x, from.z) < LOW + 0.15) continue;
          // (At a wall's end the next building may stand where the walk would start.)
          const start = { x: from.x, y: ground.heightAt(from.x, from.z) + PLAYER_HALF.y, z: from.z };
          townConstrain(world, start, { x: 0, y: 0, z: 0 });
          if (Math.hypot(start.x - from.x, start.z - from.z) > 0.001) continue;
          const p = stand(world, from.x, from.z);
          walk(world, p, -st.w.tx * side, -st.w.tz * side, 60);
          const s = alongOf(st, p.pos);
          tried++;
          // It is still beside it, or was turned aside by it: it did not come through.
          if ((side < 0 ? s > st.s0 : s < st.s1) && outOf(st, p.pos) < o + 0.05) bad.push(`${st.kind} of ${st.building}: through its side, ${top.toFixed(2)} at ${o.toFixed(2)}`);
        }
      }
      expect(tried).toBeGreaterThan(10);
      expect(bad).toEqual([]);
    }, 240_000);

    it(`has a walker stand within a riser of the treads that are drawn, seed ${seed}`, () => {
      const g = townGround(seed);
      const made = townGeometry(g, "low", { x: 0, z: 0 });
      let r = made.next();
      while (!r.done) r = made.next();
      // Upward faces by 1 m cell.
      const cells = new Map<string, number[][]>();
      for (const b of r.value) {
        if (b.layer !== "solid") continue;
        const { positions: P, normals: N, indices: I } = b.arrays;
        for (let t = 0; t < I.length; t += 3) {
          const [a, c, e] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
          if (N[a + 1]! < 0.9) continue;
          const tri = [a, c, e].flatMap((k) => [P[k]!, P[k + 1]!, P[k + 2]!]);
          const xs = [tri[0]!, tri[3]!, tri[6]!];
          const zs = [tri[2]!, tri[5]!, tri[8]!];
          if (Math.max(...xs) - Math.min(...xs) > 60 || Math.max(...zs) - Math.min(...zs) > 60) continue;
          for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++) {
            const key = `${x},${z}`;
            const list = cells.get(key);
            if (list === undefined) cells.set(key, [tri]); else list.push(tri);
          }
        }
      }
      const drawnAt = (x: number, z: number, near: number): number => {
        let best = Infinity;
        for (const q of cells.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) {
          const [ax, ay, az, bx, by, bz, cx, cy, cz] = q as [number, number, number, number, number, number, number, number, number];
          const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
          if (Math.abs(d) < 1e-9) continue;
          const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
          const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
          if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
          const y = u * ay + v * by + (1 - u - v) * cy;
          if (Math.abs(y - near) < Math.abs(best - near)) best = y;
        }
        return best;
      };
      const bad: string[] = [];
      for (const st of standsOf(seed)) {
        const [start, end] = st.drawn;
        if (end - start < 0.05) continue;
        for (let k = 0; k < 12; k++) {
          const o = start + 0.06 + ((end - start - 0.12) * k) / 11;
          const p = at(st, (st.s0 + st.s1) / 2 + 0.11, o);
          const walked = topOf(st, o);
          const off = walked - drawnAt(p.x, p.z, walked);
          const most = st.kind === "porch" || st.kind === "dock" ? 0.01 : Math.max(0.17, gradeOf(st) * 0.3 * 0.8);
          if (!(Math.abs(off) <= most)) bad.push(`${st.kind} of ${st.building} at ${o.toFixed(2)}: ${off.toFixed(2)}`);
        }
      }
      expect(bad).toEqual([]);
    }, 240_000);
  }

  it("is walked the length of, down and up, on each public stair, and its handrails are not walked through", () => {
    const bad: string[] = [];
    let n = 0;
    for (const seed of STAIR_SEEDS) {
      const world = worldFor(seed);
      for (const st of standsOf(seed)) {
        if (st.kind !== "public stair") continue;
        // (A stair whose foot is under the sea or the estuary's water is not walked on its own: a walker there floats. World 47's had one, which the plan ran from the water's edge: gone at generator 43; the guard stays.)
        if (topOf(st, endsOf(st)[0] + 0.3) < (world.waterLevel ?? 0) + 0.2) continue;
        n++;
        const [o0, o1] = endsOf(st);
        for (const way of [1, -1]) {
          const from = at(st, 0, way > 0 ? o0 - 0.4 : o1 + 0.4);
          const p = stand(world, from.x, from.z);
          const w = walk(world, p, st.w.nx * way, st.w.nz * way, 1600, (q) => (way > 0 ? outOf(st, q.pos) > o1 : outOf(st, q.pos) < o0));
          const label = `seed ${seed} stair at ${st.w.ax.toFixed(0)}, ${st.w.az.toFixed(0)} way ${way}`;
          if (way > 0 ? outOf(st, p.pos) <= o1 : outOf(st, p.pos) >= o0) bad.push(`${label}: stopped at ${outOf(st, p.pos).toFixed(1)} of ${o1.toFixed(1)}`);
          if (w.jump > steady(st) || w.air > 0) bad.push(`${label}: ${w.air} ticks in the air, ${w.jump.toFixed(3)} a tick`);
        }
        // Across it at its middle: the near rail stops a walker.
        const beside = at(st, st.s0 - 1.2, (o0 + o1) / 2);
        const p = stand(world, beside.x, beside.z);
        walk(world, p, st.w.tx, st.w.tz, 90);
        if (alongOf(st, p.pos) > st.s0 - 0.12) bad.push(`seed ${seed}: through the handrail`);
      }
    }
    expect(n).toBeGreaterThan(3);
    expect(bad).toEqual([]);
  }, 240_000);

  it("is jumped on to: a dock is a metre up and a jump's reach", () => {
    let on = 0;
    let tried = 0;
    for (const seed of WORLD_SEEDS) {
      const world = worldFor(seed);
      for (const st of standsOf(seed)) {
        if (st.kind !== "dock") continue;
        const [, o1] = endsOf(st);
        const from = at(st, (st.s0 + st.s1) / 2, o1 + 1.2);
        const top = topOf(st, 0.5);
        const rise = top - groundOf(world).heightAt(from.x, from.z);
        if (rise < 0.4 || rise > 1.1) continue;
        tried++;
        const p = stand(world, from.x, from.z);
        walk(world, p, -st.w.nx, -st.w.nz, 70, () => false, MoveButton.Jump);
        walk(world, p, -st.w.nx, -st.w.nz, 60);
        if (Math.abs(p.pos.y - PLAYER_HALF.y - top) < 0.02) on++;
      }
    }
    expect(tried).toBeGreaterThan(5);
    expect(on / tried).toBeGreaterThan(0.6);
  }, 240_000);

  it("leaves the car's ground as it was: no wheel climbs a step", () => {
    const world = worldFor(1);
    let higher = 0;
    for (const st of standsOf(1)) {
      const p = at(st, (st.s0 + st.s1) / 2, endsOf(st)[0] + 0.1);
      const land = world.carGround.heightAt(p.x, p.z);
      if (groundOf(world).heightAt(p.x, p.z) > land + 0.05) higher++;
      // (Over the harbour a deck stands higher than the land: the estuary's town has docks on piles and quays, where main's had none, and the car's ground is the land or the deck, whichever is higher.)
      const bare = stepGround(1);
      expect(land).toBeCloseTo(Math.max(bare.heightAt(p.x, p.z), bare.deckAt(p.x, p.z)), 1);
    }
    expect(higher).toBeGreaterThan(50);
    expect(planFor(1).buildings.length).toBeGreaterThan(0);
  });

  it("is the same on every machine, whatever was asked first: a joined player's prediction is the host's own move", () => {
    const g = stepGround(1);
    const forward = g.plan.buildings.map((b) => buildingSteps(g, b));
    const backward = [...g.plan.buildings].reverse().map((b) => buildingSteps(stepGround(1), b)).reverse();
    expect(backward).toEqual(forward);
    // The host's world and a client's, walked by the same commands up the same flight.
    const host = worldFor(1);
    const client = createWalkWorld(host.forest, false);
    const st = standsOf(1).filter((q) => q.kind === "porch steps")[0] as Stand;
    const from = at(st, (st.s0 + st.s1) / 2, endsOf(st)[1] + 0.5);
    const ends = [host, client].map((world) => {
      const p = stand(world, from.x, from.z);
      walk(world, p, -st.w.nx, -st.w.nz, 60);
      return [p.pos, p.vel, p.grounded];
    });
    expect(ends[1]).toEqual(ends[0]);
  });
});
