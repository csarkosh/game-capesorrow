/**
 * The camp as walked ground and bars (`sim/forest/campSteps.ts`), walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it), at 8 camps of seed 20261121 covering all
 * four variants: a walker sent at the long side of a standing tent from 5 m out stops outside the footprint less the hull's radius; one sent across a collapsed tent passes over its centre; one sent at the fire ring stops short
 * of its centre; a chair is walked over; the camp has no stand, so a walker stands at the land's height; the same `Steps` come back on a second ask; and a cabin's steps are exactly `cabinSteps(cabinPlan(...))` as they were.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { cabinSteps, forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { campPlan, type CampPlan } from "../../src/sim/forest/camp.js";
import { campSteps } from "../../src/sim/forest/campSteps.js";
import { gladeIn } from "../../src/sim/forest/cells.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEED = 20261121;

/** Two camps of each variant, spread over the scan, and six cabins. */
function scan(): { camps: CampPlan[]; cabins: { i: number; j: number }[] } {
  const byVariant: CampPlan[][] = [[], [], [], []];
  const cabins: { i: number; j: number }[] = [];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const c = campPlan(SEED, i, j);
      if (c !== null) (byVariant[c.variant] as CampPlan[]).push(c);
      else if (cabinPlan(SEED, i, j) !== null && cabins.length < 400) cabins.push({ i, j });
    }
  }
  const camps: CampPlan[] = [];
  for (const of of byVariant) for (let k = 0; k < 2; k++) camps.push(of[Math.floor((k * of.length) / 2)] as CampPlan);
  const six: { i: number; j: number }[] = [];
  for (let k = 0; k < 6; k++) six.push(cabins[Math.floor((k * cabins.length) / 6)] as { i: number; j: number });
  return { camps, cabins: six };
}

const FOUND = scan();

/** A point of the camp's frame (s along the side, f along the front) in the world. */
const at = (p: CampPlan, s: number, f: number): { x: number; z: number } => ({ x: p.x - p.fz * s + p.fx * f, z: p.z + p.fx * s + p.fz * f });

function stand(world: WalkWorld, x: number, z: number): Walker {
  world.state.players.clear();
  const p = addPlayer(world, WALK_RULES);
  p.pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  return p;
}

let seq = 0;
/** Walks at (x, z) for at most `ticks` ticks (stopping within 0.3 m of it), calling `each` after every tick. */
function walkTo(world: WalkWorld, p: Walker, x: number, z: number, ticks: number, each?: () => void): void {
  for (let t = 0; t < ticks; t++) {
    const dx = x - p.pos.x;
    const dz = z - p.pos.z;
    if (Math.hypot(dx, dz) < 0.3) return;
    const cmd: InputCommand = { seq: ++seq, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
    tickPlayers(world, new Map([[p.id, cmd]]), WALK_RULES);
    each?.();
  }
}

describe("the camp's steps", () => {
  it("covers all four variants in the camps walked, and gives a camp's glade steps that are the camp's: bars, no stands, the same object twice", () => {
    expect(FOUND.camps.length).toBe(8);
    expect(new Set(FOUND.camps.map((c) => c.variant)).size).toBe(4);
    for (const p of FOUND.camps) {
      const steps = forestStepsNear(SEED, p.x, p.z);
      expect(steps, `variant ${p.variant}`).not.toBeNull();
      expect(steps?.stands.length).toBe(0);
      expect(steps?.bars.length).toBeGreaterThanOrEqual(2);
      expect(forestStepsNear(SEED, p.x + 1, p.z - 1)).toBe(steps);
      // A point far from the camp (60 m) is null, and the camp's own bars are what campSteps says.
      expect(forestStepsNear(SEED, p.x + 60, p.z)).toBeNull();
      expect(steps?.bars).toEqual(campSteps(p).bars);
      expect(gladeIn(SEED, 0, 0)).toBeDefined();
    }
  });

  it("holds a walker sent at the long side of a standing tent outside the footprint, from 5 m out", () => {
    const world = worldFor(SEED);
    let walked = 0;
    for (const p of FOUND.camps) {
      p.tents.forEach((t, k) => {
        if (t.state === 2) return;
        // Along the tent's across axis (the world direction (-az, ax)), from the side that has the clear way.
        const cx = at(p, t.s, t.f);
        const vx = -t.az;
        const vz = t.ax;
        const w = t.width / 2;
        const closest: number[] = [];
        for (const sg of [1, -1]) {
          const from = { x: cx.x + vx * sg * (w + 5), z: cx.z + vz * sg * (w + 5) };
          const walker = stand(world, from.x, from.z);
          let nearest = Infinity;
          walkTo(world, walker, cx.x, cx.z, 500, () => {
            nearest = Math.min(nearest, ((walker.pos.x - cx.x) * vx + (walker.pos.z - cx.z) * vz) * sg);
          });
          // Outside the footprint less the hull, from either side (another bar may stop it sooner, never later).
          expect(nearest, `variant ${p.variant} tent ${k} from side ${sg}`).toBeGreaterThan(w + HULL_RADIUS - 0.03);
          closest.push(nearest);
        }
        // And on at least one side it came right up to the tent (the tent's own bar held it, not something further out).
        expect(Math.min(...closest), `variant ${p.variant} tent ${k} came up to the tent`).toBeLessThan(w + HULL_RADIUS + 0.4);
        walked++;
      });
    }
    expect(walked).toBeGreaterThanOrEqual(6);
  }, 600_000);

  it("takes a walker over the middle of a collapsed tent, and its sleeping bag", () => {
    const world = worldFor(SEED);
    let over = 0;
    for (const p of FOUND.camps.filter((c) => c.variant === 1)) {
      const t = p.tents[0] as CampPlan["tents"][number];
      expect(t.state).toBe(2);
      const cx = at(p, t.s, t.f);
      // From 5 m out along the tent's axis on the side away from the door (the bag is on the door side).
      const from = { x: cx.x - t.ax * 5, z: cx.z - t.az * 5 };
      const walker = stand(world, from.x, from.z);
      let nearest = Infinity;
      walkTo(world, walker, cx.x, cx.z, 600, () => {
        nearest = Math.min(nearest, Math.hypot(walker.pos.x - cx.x, walker.pos.z - cx.z));
      });
      expect(nearest, `a collapsed tent at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(0.5);
      // On and out past the door end, over the bag.
      walkTo(world, walker, cx.x + t.ax * 3, cx.z + t.az * 3, 600);
      expect(Math.hypot(walker.pos.x - (cx.x + t.ax * 3), walker.pos.z - (cx.z + t.az * 3))).toBeLessThan(1);
      over++;
    }
    expect(over).toBe(2);
  }, 600_000);

  it("holds a walker sent at the fire ring short of its centre, and walks over a chair", () => {
    const world = worldFor(SEED);
    for (const p of FOUND.camps) {
      const from = at(p, p.fire.s, p.fire.f + 5);
      const fc = at(p, p.fire.s, p.fire.f);
      const walker = stand(world, from.x, from.z);
      let nearest = Infinity;
      walkTo(world, walker, fc.x, fc.z, 500, () => {
        nearest = Math.min(nearest, Math.hypot(walker.pos.x - fc.x, walker.pos.z - fc.z));
      });
      expect(nearest, `variant ${p.variant} fire ring`).toBeGreaterThan(0.5 + HULL_RADIUS - 0.03);
    }
    let chairs = 0;
    for (const p of FOUND.camps.filter((c) => c.variant === 0)) {
      for (const t of p.things.filter((x) => x.kind === 0)) {
        const cc = at(p, t.s, t.f);
        const from = at(p, t.s, t.f + 3);
        const walker = stand(world, from.x, from.z);
        let nearest = Infinity;
        walkTo(world, walker, cc.x, cc.z, 500, () => {
          nearest = Math.min(nearest, Math.hypot(walker.pos.x - cc.x, walker.pos.z - cc.z));
        });
        expect(nearest, `a chair of variant 0 is walked over`).toBeLessThan(0.5);
        chairs++;
      }
    }
    expect(chairs).toBe(4);
  }, 600_000);

  it("has no stand: a walker anywhere in the camp stands at the land's height", () => {
    const world = worldFor(SEED);
    const ground = groundOf(world);
    for (const p of FOUND.camps) {
      for (const [s, f] of [[0, 0], [3, -3], [-3, 3], [2, 4], [-4, -4]] as const) {
        const q = at(p, s, f);
        const walker = stand(world, q.x, q.z);
        tickPlayers(world, new Map([[walker.id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 }]]), WALK_RULES);
        expect(Math.abs(walker.pos.y - PLAYER_HALF.y - ground.heightAt(walker.pos.x, walker.pos.z)), `variant ${p.variant} at ${s},${f}`).toBeLessThan(0.05);
      }
    }
  }, 120_000);

  it("leaves a cabin's steps exactly cabinSteps(cabinPlan(...)), the same for 6 cabins", () => {
    for (const c of FOUND.cabins) {
      const plan = cabinPlan(SEED, c.i, c.j);
      expect(plan).not.toBeNull();
      const p = plan as NonNullable<typeof plan>;
      expect(forestStepsNear(SEED, p.x, p.z)).toEqual(cabinSteps(p));
    }
  });
});
