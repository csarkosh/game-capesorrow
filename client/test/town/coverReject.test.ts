/**
 * The cover answers at once for a cell some window holds whole, and asks no window that is nothing over the cell, and every answer is what the reference gives to
 * the bit. The reference is `coverIntoFull`, which asks every window of the cell's list; `coverInto` takes the cell's flag and its pruned list. Over a lattice at
 * 0.37 m across the whole cover grid and 30 m beyond it, over points on every cell boundary and a hair either side of it, and over the points the reach test walks,
 * for the seeds the reach test uses, with the lots and without, `v`, `dx` and `dz` are equal by `Object.is`. Counts show the flagged cells answered with no edge test
 * and how many edge tests the points cost before and after.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { COVER, COVER_COUNT, coverExtentOf, coverInto, coverIntoFull, coverIndexOf } from "../../src/sim/town/cover.js";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** The game's own world first, then two more coasts (the reach test's). */
const SEEDS = [20261121, 1, 7];
const CELL = 24;

function stream(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);
/** The next double above (up) or below (down) a positive or negative finite one. */
function step(x: number, up: boolean): number {
  f64[0] = x;
  const bits = u64[0] as bigint;
  const grow = up === x > 0 || (x === 0 && up);
  if (x === 0) return up ? Number.MIN_VALUE : -Number.MIN_VALUE;
  u64[0] = grow ? bits + 1n : bits - 1n;
  return f64[0] as number;
}

/** A boundary coordinate and the places a hair either side of it. */
function around(b: number): number[] {
  const out = [b, step(b, true), step(b, false)];
  for (const d of [1e-9, 1e-6, 1e-3]) out.push(b + d, b - d);
  return out;
}

type Pt = [number, number];

/** Points in the plan's frame that the reach test walks: the highway, a grid across each side of the reach, random points across the coast and inside the town. */
function reachPoints(seed: number): Pt[] {
  const plan = planFor(seed);
  const reach = townReachOf(plan);
  const ax = siteFor(seed).anchor.x;
  const out: Pt[] = [];
  const r = stream(seed ^ 0x3d11);
  for (let d = -12; d <= 12; d += 0.5) {
    for (let zr = reach.z0 - 30; zr <= reach.z1 + 30; zr += 10) {
      out.push([reach.x0 + d, zr], [reach.x1 + d, zr]);
    }
    for (let xf = reach.x0 - 30; xf <= reach.x1 + 30; xf += 10) {
      out.push([xf, reach.z0 + d], [xf, reach.z1 + d]);
    }
  }
  for (let zr = reach.z0 - 3000; zr <= reach.z1 + 3000; zr += 2) {
    const z = COVE_Z + zr;
    const rc = roadCenterX(seed, z);
    for (const off of [-9, -1.5, 0, 4.5]) out.push([rc + off - ax, zr]);
  }
  for (let i = 0; i < 20000; i++) out.push([reach.x0 + r() * (reach.x1 - reach.x0), reach.z0 + r() * (reach.z1 - reach.z0)]);
  for (let i = 0; i < 5000; i++) {
    const z = COVE_Z + (r() - 0.5) * 40000;
    out.push([roadCenterX(seed, z) + (r() - 0.5) * 6000 - ax, z - COVE_Z]);
  }
  return out;
}

/** Points on every cell boundary and a hair either side, along the cells and across their corners. */
function boundaryPoints(seed: number): Pt[] {
  const index = coverIndexOf(planFor(seed));
  const out: Pt[] = [];
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = -1; i <= index.nx + 1; i++) xs.push(...around(index.x0 + i * CELL));
  for (let j = -1; j <= index.nz + 1; j++) zs.push(...around(index.z0 + j * CELL));
  const midX: number[] = [];
  const midZ: number[] = [];
  for (let i = 0; i <= index.nx; i++) midX.push(index.x0 + (i + 0.13) * CELL, index.x0 + (i + 0.5) * CELL, index.x0 + (i + 0.87) * CELL);
  for (let j = 0; j <= index.nz; j++) midZ.push(index.z0 + (j + 0.13) * CELL, index.z0 + (j + 0.5) * CELL, index.z0 + (j + 0.87) * CELL);
  for (const x of xs) {
    for (const z of zs) out.push([x, z]);
    for (const z of midZ) out.push([x, z]);
  }
  for (const z of zs) for (const x of midX) out.push([x, z]);
  return out;
}

type Triple = [number, number, number];
const ask = (f: typeof coverInto, plan: ReturnType<typeof planFor>, x: number, z: number, lots: boolean): Triple => {
  f(plan, x, z, lots);
  return [COVER.v, COVER.dx, COVER.dz];
};
const same = (a: Triple, b: Triple): boolean => Object.is(a[0], b[0]) && Object.is(a[1], b[1]) && Object.is(a[2], b[2]);

/** The points against the reference, with and without the lots: the first few that differ. */
function compare(seed: number, points: Iterable<Pt>, bad: string[]): number {
  const plan = planFor(seed);
  let n = 0;
  for (const [x, z] of points) {
    n++;
    for (const lots of [true, false]) {
      const want = ask(coverIntoFull, plan, x, z, lots);
      const got = ask(coverInto, plan, x, z, lots);
      if (!same(got, want) && bad.length < 12) bad.push(`seed ${seed} lots ${lots} (${x}, ${z}): ${got.join(", ")} against ${want.join(", ")}`);
    }
  }
  return n;
}

/** A lattice at `h` metres across the cover's grid and 30 m beyond it. */
function* lattice(seed: number, h: number): Generator<Pt> {
  const ext = coverExtentOf(planFor(seed));
  if (ext === null) return;
  for (let k = 0; ext.x0 - 30 + k * h <= ext.x1 + 30; k++) {
    const x = ext.x0 - 30 + k * h;
    for (let m = 0; ext.z0 - 30 + m * h <= ext.z1 + 30; m++) yield [x, ext.z0 - 30 + m * h];
  }
}

describe("the cover's flags and pruned lists give what the full lists give", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a 0.37 m lattice across the grid and 30 m beyond, every answer to the bit`, () => {
      const bad: string[] = [];
      const n = compare(seed, lattice(seed, 0.37), bad);
      expect(bad).toEqual([]);
      expect(n).toBeGreaterThan(5_000_000);
    }, timeLimit(1_800_000));

    it(`seed ${seed}: on every cell boundary and a hair either side, and at the reach test's points`, () => {
      const bad: string[] = [];
      const nb = compare(seed, boundaryPoints(seed), bad);
      const nr = compare(seed, reachPoints(seed), bad);
      expect(bad).toEqual([]);
      expect(nb).toBeGreaterThan(100_000);
      expect(nr).toBeGreaterThan(50_000);
    }, timeLimit(1_800_000));
  }

  it("a cell a window holds whole answers with no edge test, and the points cost fewer edge tests", () => {
    const seed = SEEDS[0] as number;
    const plan = planFor(seed);
    const ext = coverExtentOf(plan);
    if (ext === null) throw new Error("no grid");
    const index = coverIndexOf(plan);
    const flagged = (flags: Uint8Array): number => flags.reduce((a, b) => a + b, 0);
    const out: Record<string, number> = {};
    for (const lots of [true, false]) {
      let before = 0;
      let after = 0;
      let wholeAnswers = 0;
      let points = 0;
      const bad: string[] = [];
      for (let x = ext.x0; x < ext.x1; x += 1) {
        for (let z = ext.z0; z < ext.z1; z += 1) {
          points++;
          const e0 = COVER_COUNT.edges;
          const h0 = COVER_COUNT.whole;
          coverIntoFull(plan, x, z, lots);
          const e1 = COVER_COUNT.edges;
          before += e1 - e0;
          coverInto(plan, x, z, lots);
          const dEdges = COVER_COUNT.edges - e1;
          after += dEdges;
          if (COVER_COUNT.whole - h0 === 1) {
            wholeAnswers++;
            // The flagged cell's points ask no window at all, the reference asks at least one.
            if (dEdges !== 0) bad.push(`edge tests at (${x}, ${z})`);
            if (e1 - e0 === 0 && bad.length < 12) bad.push(`reference asked none at (${x}, ${z})`);
          }
        }
      }
      expect(bad).toEqual([]);
      const tag = lots ? "with" : "without";
      out[`${tag}.points`] = points;
      out[`${tag}.before`] = before;
      out[`${tag}.after`] = after;
      out[`${tag}.whole`] = wholeAnswers;
    }
    out["cells"] = index.nx * index.nz;
    out["flagged"] = flagged(index.whole);
    out["flaggedSolid"] = flagged(index.wholeSolid);
    // Mean edge tests a point costs: with the lots 33682114 / 1145664 = 29.40 before and 23354553 / 1145664 = 20.38 after; without them 29.02 before and 20.28 after.
    expect(out).toEqual({
      cells: 1989,
      flagged: 397,
      flaggedSolid: 379,
      "with.points": 1145664,
      "with.before": 33682114,
      "with.after": 23354553,
      "with.whole": 227856,
      "without.points": 1145664,
      "without.before": 33249370,
      "without.after": 23237686,
      "without.whole": 217488,
    });
  }, timeLimit(900_000));
});
