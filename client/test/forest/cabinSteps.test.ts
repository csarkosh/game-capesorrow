/**
 * The cabin as walked ground and walls (`sim/forest/cabinSteps.ts`), walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it), at 12 cabins of seed 20261121 with every
 * state of the door and at one cabin of every facing found: the steps' ask is null away from a glade and in a glade with no cabin; a walker sent at each of the four walls stops outside it; one sent at the doorway goes in
 * over the steps and the floor where the door is ajar or gone, stands at the floor's height, and walks out again, and stops outside where it is shut; one circling the cabin at the wall is never inside it; the same `Steps` come
 * back on a second ask and after the record pool has been used for 40 other cells; and a push at a wall is no more than the field's.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";
import { forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { gladeIn, gladeInto, GLADE_R } from "../../src/sim/forest/cells.js";
import { KIND_CABIN, KIND_CAMP } from "../../src/sim/forest/kinds.js";
import { PLACE_FACING, PLACE_KIND, forestPlace } from "../../src/sim/forest/record.js";
import { PUSH, constrainSteps } from "../../src/sim/town/steps/field.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEED = 20261121;

type Found = { i: number; j: number; plan: CabinPlan; facing: number };

/** Every cabin of cells i 0..39, j -40..39. */
function scan(): { cabins: Found[]; camps: { i: number; j: number }[]; empty: { i: number; j: number }[] } {
  const cabins: Found[] = [];
  const camps: { i: number; j: number }[] = [];
  const empty: { i: number; j: number }[] = [];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const plan = cabinPlan(SEED, i, j);
      const slot = forestPlace(SEED, i, j);
      if (plan !== null) cabins.push({ i, j, plan, facing: PLACE_FACING[slot] as number });
      else if (PLACE_KIND[slot] === KIND_CAMP) camps.push({ i, j });
      else if (gladeIn(SEED, i, j)) empty.push({ i, j });
    }
  }
  return { cabins, camps, empty };
}

const FOUND = scan();

/** 12 cabins, four for each door state, spread over the scan. */
function twelve(): Found[] {
  const out: Found[] = [];
  for (const door of [0, 1, 2] as const) {
    const of = FOUND.cabins.filter((c) => c.plan.door === door);
    for (let k = 0; k < 4; k++) out.push(of[Math.floor((k * of.length) / 4)] as Found);
  }
  return out;
}

/** One cabin for every facing the scan has. */
function byFacing(): Found[] {
  const out: Found[] = [];
  for (let f = 0; f < 16; f++) {
    const c = FOUND.cabins.find((x) => x.facing === f);
    if (c !== undefined) out.push(c);
  }
  return out;
}

const centre = (i: number, j: number): { x: number; z: number } => {
  gladeInto(SEED, i, j);
  return { x: GLADE_R[0] as number, z: GLADE_R[1] as number };
};

/** A point of the cabin's frame (s along the side, f along the front) in the world. */
const at = (p: CabinPlan, s: number, f: number): { x: number; z: number } => ({ x: p.x - p.fz * s + p.fx * f, z: p.z + p.fx * s + p.fz * f });
const local = (p: CabinPlan, x: number, z: number): { s: number; f: number } => ({ s: (x - p.x) * -p.fz + (z - p.z) * p.fx, f: (x - p.x) * p.fx + (z - p.z) * p.fz });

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

describe("the cabin's steps", () => {
  it("is null away from a glade, in a camp's glade and in an empty glade, and a cabin's own at the cabin", () => {
    expect(FOUND.cabins.length).toBeGreaterThan(30);
    expect(FOUND.camps.length).toBeGreaterThan(3);
    expect(FOUND.empty.length).toBeGreaterThan(3);
    for (const c of FOUND.cabins.slice(0, 20)) {
      expect(forestStepsNear(SEED, c.plan.x + 60, c.plan.z)).toBeNull();
      expect(forestStepsNear(SEED, c.plan.x, c.plan.z - 60)).toBeNull();
      expect(forestStepsNear(SEED, c.plan.x, c.plan.z)).not.toBeNull();
      expect(forestStepsNear(SEED, c.plan.x + 15, c.plan.z)).toBeNull();
    }
    for (const c of [...FOUND.camps.slice(0, 8), ...FOUND.empty.slice(0, 8)]) {
      const p = centre(c.i, c.j);
      expect(forestStepsNear(SEED, p.x, p.z)).toBeNull();
      expect(forestStepsNear(SEED, p.x + 3, p.z + 2)).toBeNull();
    }
    expect(PLACE_KIND[forestPlace(SEED, 0, 0)]).toBeDefined();
    expect(KIND_CABIN).toBe(1);
  });

  it("gives the same Steps on a second ask, and after the record pool has been used for 40 other cells", () => {
    for (const c of twelve()) {
      const first = forestStepsNear(SEED, c.plan.x + 1, c.plan.z + 1);
      expect(first).not.toBeNull();
      expect(forestStepsNear(SEED, c.plan.x + 2, c.plan.z)).toBe(first);
      let k = 0;
      for (const o of FOUND.cabins) {
        if (o === c) continue;
        forestPlace(SEED, o.i, o.j);
        if (++k >= 40) break;
      }
      expect(forestStepsNear(SEED, c.plan.x + 1, c.plan.z + 1)).toBe(first);
    }
  });

  it("holds a walker sent at each wall outside it, at 12 cabins", () => {
    const world = worldFor(SEED);
    for (const c of twelve()) {
      const p = c.plan;
      const hw = p.width / 2;
      const hd = p.depth / 2;
      // From 6 m outside each wall's middle, at the point a little off the door (the front) or the middle.
      const cases: { name: string; from: [number, number]; to: [number, number]; out: (s: number, f: number) => number; face: number }[] = [
        { name: "back", from: [0, -hd - 6], to: [0, 0], out: (_s, f) => -f, face: hd },
        { name: "left", from: [-hw - 6, 0], to: [0, 0], out: (s) => -s, face: hw },
        { name: "right", from: [hw + 6, 0], to: [0, 0], out: (s) => s, face: hw },
        { name: "front", from: [hw / 2, hd + (p.porch ? 1.4 : 0) + 6], to: [hw / 2, 0], out: (_s, f) => f, face: hd },
      ];
      for (const k of cases) {
        const a = at(p, k.from[0], k.from[1]);
        const b = at(p, k.to[0], k.to[1]);
        const w = stand(world, a.x, a.z);
        let nearest = Infinity;
        walkTo(world, w, b.x, b.z, 400, () => {
          const l = local(p, w.pos.x, w.pos.z);
          nearest = Math.min(nearest, k.out(l.s, l.f));
        });
        expect(nearest, `${k.name} wall of the cabin at ${c.i},${c.j} (door ${p.door}): nearest the centre line`).toBeGreaterThan(k.face + HULL_RADIUS - 0.03);
      }
    }
  }, 600_000);

  it("takes a walker in at the doorway over the steps and the floor where the door is ajar or gone, and out again; shut, the doorway is a wall", () => {
    const world = worldFor(SEED);
    let ins = 0;
    let shuts = 0;
    for (const c of twelve()) {
      const p = c.plan;
      const hw = p.width / 2;
      const hd = p.depth / 2;
      const porch = p.porch ? 1.4 : 0;
      const start = at(p, 0, hd + porch + 5);
      const w = stand(world, start.x, start.z);
      for (const f of [hd + porch + 2, hd + 0.3, 0]) {
        const t = at(p, 0, f);
        walkTo(world, w, t.x, t.z, 500);
      }
      const l = local(p, w.pos.x, w.pos.z);
      if (p.door === 0) {
        shuts++;
        expect(l.f, `shut door at ${c.i},${c.j}: stopped outside`).toBeGreaterThan(hd + HULL_RADIUS - 0.03);
        continue;
      }
      ins++;
      expect(Math.abs(l.s) < hw && Math.abs(l.f) < hd, `door ${p.door} at ${c.i},${c.j}: inside the footprint (s ${l.s.toFixed(2)}, f ${l.f.toFixed(2)})`).toBe(true);
      expect(Math.abs(w.pos.y - PLAYER_HALF.y - p.floor), `feet at the floor`).toBeLessThan(0.05);
      // And out again, to where it started.
      for (const f of [hd + 0.3, hd + porch + 2, hd + porch + 5]) {
        const t = at(p, 0, f);
        walkTo(world, w, t.x, t.z, 500);
      }
      const back = local(p, w.pos.x, w.pos.z);
      expect(back.f, `out again at ${c.i},${c.j}`).toBeGreaterThan(hd + porch + 4);
    }
    expect(ins).toBe(8);
    expect(shuts).toBe(4);
  }, 600_000);

  it("holds a walker circling the cabin at the wall outside it, at one cabin of every facing found", () => {
    const world = worldFor(SEED);
    const set = byFacing();
    expect(set.length).toBe(16);
    for (const c of set) {
      const p = c.plan;
      const hw = p.width / 2;
      const hd = p.depth / 2;
      const fe = hd + (p.porch ? 1.4 : 0) + 0.05;
      const far = fe + 5;
      const start = at(p, hw + 2, -hd - 0.2);
      const w = stand(world, start.x, start.z);
      const path: [number, number][] = [[hw + 0.2, -hd - 0.2], [hw + 0.2, far], [-hw - 0.2, far], [-hw - 0.2, -hd - 0.2], [hw + 0.2, -hd - 0.2], [hw + 0.2, 0]];
      let bad = 0;
      let worst = Infinity;
      for (const [s, f] of path) {
        const t = at(p, s, f);
        walkTo(world, w, t.x, t.z, 600, () => {
          const l = local(p, w.pos.x, w.pos.z);
          const d = Math.hypot(Math.max(Math.abs(l.s) - hw, 0), Math.max(Math.abs(l.f) - hd, 0));
          if (l.f < hd && d < HULL_RADIUS - 0.03) {
            bad++;
            worst = Math.min(worst, d);
          }
        });
      }
      expect(bad, `facing ${c.facing} at ${c.i},${c.j}: ticks inside a wall's reach (worst ${worst})`).toBe(0);
    }
  }, 900_000);

  it("pushes a hull at a wall by no more than the penetration (and the deck's 5 cm rim, which holds it a little further), from a sprint's step in", () => {
    const world = worldFor(SEED);
    const ground = groundOf(world);
    for (const c of twelve()) {
      const p = c.plan;
      const hw = p.width / 2;
      const hd = p.depth / 2;
      for (const [s, f, ds, df] of [[0, -hd, 0, -1], [-hw, 0, -1, 0], [hw, 0, 1, 0], [hw / 2, hd, 0, 1]] as const) {
        for (const into of [0.05, 0.1, 0.13]) {
          const q = at(p, s + ds * (HULL_RADIUS - into), f + df * (HULL_RADIUS - into));
          const pos = { x: q.x, y: ground.heightAt(q.x, q.z) + PLAYER_HALF.y, z: q.z };
          const before = { x: pos.x, z: pos.z };
          constrainSteps(SEED, ground, pos, { x: 0, y: 0, z: 0 });
          const moved = Math.hypot(pos.x - before.x, pos.z - before.z);
          expect(moved, `door ${p.door} variant ${p.variant} wall ${s},${f} into ${into}`).toBeLessThanOrEqual(Math.max(PUSH, into) + 0.05 + 0.01);
        }
      }
    }
  }, 120_000);
});
