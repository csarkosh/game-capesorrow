/**
 * The ground a pull-off lays (`sim/roadside/groundStop.ts`), over the 41 worlds the stops' tests use, each world's table made once for the file (the walk) and installed as a thread's prepared table is:
 *
 * - the ground over each pad is its plane (the highway's grade line along the road, level across: a terrace's own) to within 5 cm, and so is the strip between the pad and the highway's bed;
 * - nowhere is the ground lower than both the land and the plane, or higher than both (the stage answers a blend of the two), and no step of a metre across the bank is a wall that the bank's formula
 *   (the railroad's `bankWidthD`: a cubic ease over a width that grows with the difference) does not explain;
 * - the bank never reaches the highway's bed, the railroad's bench or a bridge: the ground there is the ground with no stop, to the bit;
 * - the ground read for the stops' walk, and for the town's site, has no stop in it;
 * - the feature mask is shut on the pad and the drive;
 * - the partials are exact (finite differences).
 */
import "../../src/terrain.js";
import { COVE_Z, coastGround, roadCenterX, roadFrameAt, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt, terrainVariant } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { whileReadingWithoutStops } from "../../src/sim/roadside/reading.js";
import { LOT_KIND_MASK, PULLOFF, ROADSIDE_GROUND, PAD_FLAT_NEAR, PAD_BANK_MOST } from "../../src/sim/roadside/tunables.js";

/** Whether stop `i` of a table lays a lot (a pull-off's or a beach access's). */
const lotOf = (t: { kind: Uint8Array }, i: number): boolean => ((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 1;
import { padGroundD } from "../../src/sim/roadside/groundStop.js";
import { loadGrade, stopsFor } from "../../src/sim/roadside/lookup.js";
import { whileReadingSite } from "../../src/sim/town/reading.js";
import { spansWithin } from "../../src/sim/town/bridgeDeck.js";
import { bankWidthD } from "../../src/sim/town/railBank.js";
import { RAIL_BENCH_HALF } from "../../src/sim/town/railBank.js";
import { RAIL_OFFSET } from "../../src/sim/town/rail.js";
import { ROAD_BED_HALF, ROAD_CORRIDOR_HALF } from "@csarkosh/engine/sim/road";
import { walked, WORLDS } from "./worlds.js";

/** Every world's table held by this thread, as the worker's reply installs it. */
const SEEDS = WORLDS;
function held(seed: number): ReturnType<typeof walked>["table"] {
  const w = walked(seed);
  installStops(seed, w.table);
  return w.table;
}

const natural = (seed: number, x: number, z: number): { h: number; dx: number; dz: number } => whileReadingWithoutStops(() => elevationSampleAt(seed, x, z));
const xAt = (seed: number, u: number, z: number): number => roadCenterX(seed, z) + u;

/** The plane of stop i at the offset u and the z. */
function plane(t: ReturnType<typeof held>, i: number, u: number, z: number): number {
  const uMid = (t.near[i] as number) + (t.depth[i] as number) / 2;
  return (t.h0[i] as number) + (t.sa[i] as number) * (z - (t.z[i] as number)) + (t.sc[i] as number) * (u - uMid);
}

describe("a lot's ground (a pull-off's and a beach access's)", () => {
  it("is versioned: ROADSIDE_GROUND 2 (a beach access's lot is laid as a pull-off's)", () => {
    expect(ROADSIDE_GROUND).toBe(2);
  });

  it("lays the pad's plane over the pad and the strip to the highway, within 5 cm, in every world", () => {
    let pads = 0;
    let worst = 0;
    for (const seed of SEEDS) {
      const t = held(seed);
      for (let i = 0; i < t.n; i++) {
        if (!lotOf(t, i)) continue;
        pads++;
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const uHi = (t.near[i] as number) + (t.depth[i] as number);
        for (let dz = -half; dz <= half; dz += 2) {
          for (let u = PAD_FLAT_NEAR + 0.5; u <= uHi; u += 1.5) {
            const z = zc + dz;
            const e = Math.abs(elevationSampleAt(seed, xAt(seed, u, z), z).h - plane(t, i, u, z));
            if (e > worst) worst = e;
            expect(e, `world ${seed} stop ${i} at u ${u} dz ${dz}`).toBeLessThan(0.05);
          }
        }
      }
    }
    expect(pads).toBeGreaterThan(300);
    expect(worst).toBeLessThan(0.05);
  }, 600_000);

  it("keeps its reach (the pad and the widest bank) off the cove's 850 m, where the town's ground digests read, and out of the town's reach", () => {
    for (const seed of SEEDS) {
      const w = walked(seed);
      const t = held(seed);
      for (let i = 0; i < t.n; i++) {
        if (!lotOf(t, i)) continue;
        const reach = (t.length[i] as number) / 2 + PAD_BANK_MOST;
        expect(Math.abs((t.z[i] as number) - COVE_Z) - reach, `stop ${i} of world ${seed} near the cove`).toBeGreaterThanOrEqual(850);
        expect((t.z[i] as number) + reach <= w.reachZ[0] || (t.z[i] as number) - reach >= w.reachZ[1], `stop ${i} of world ${seed} in the town's reach`).toBe(true);
      }
    }
  });

  it("reads the grade line from its nodes as the engine gives it: height and slope within a millionth, 60 m either side of every pull-off", () => {
    const out = new Float64Array(2);
    let worstH = 0;
    let worstD = 0;
    for (const seed of SEEDS) {
      held(seed);
      const t = stopsFor(seed);
      for (let i = 0; i < t.n; i++) {
        for (let dz = -60; dz <= 60; dz += 3.7) {
          const z = (t.z[i] as number) + dz;
          loadGrade(i, z, out);
          const g = roadGradeAt(seed, z);
          worstH = Math.max(worstH, Math.abs((out[0] as number) - g.h));
          worstD = Math.max(worstD, Math.abs((out[1] as number) - g.dz));
        }
      }
    }
    expect(worstH).toBeLessThan(1e-6);
    expect(worstD).toBeLessThan(1e-6);
  });

  it("is a blend of the land and the plane, and its steps are the bank's formula's, in every world", () => {
    let samples = 0;
    let banked = 0;
    let skipped = 0;
    for (const seed of SEEDS) {
      const t = held(seed);
      for (let i = 0; i < t.n; i++) {
        if (!lotOf(t, i)) continue;
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const uHi = (t.near[i] as number) + (t.depth[i] as number);
        const row = (u: number, z: number): { h: number; n: number; p: number; plain: boolean } => {
          const x = xAt(seed, u, z);
          // The ground blends the land with the pad's target: the grade line itself (the record's plane is its tangent, within 5 cm), or a terrace's own plane.
          const target = t.terraced[i] === 1 ? plane(t, i, u, z) : roadGradeAt(seed, z).h;
          const n = natural(seed, x, z).h;
          // Whether the land there is the coast's own with the highway's corridor (the bank's formula is laid over that): not where the engine lays a valley's own stage (the pad of a bend where the road inland leaves the highway) over it, after this stage.
          const g = roadGradeAt(seed, z).h;
          const a = Math.abs(u);
          const w = a >= ROAD_CORRIDOR_HALF ? 0 : a <= ROAD_BED_HALF ? 1 : 1 - ((t) => t * t * t * (t * (t * 6 - 15) + 10))((a - ROAD_BED_HALF) / (ROAD_CORRIDOR_HALF - ROAD_BED_HALF));
          const plain = Math.abs(n - (w * g + (1 - w) * coastGround(seed, x, z).ground.h)) < 1e-6;
          return { h: elevationSampleAt(seed, x, z).h, n, p: target, plain };
        };
        // A grid over the pad and its bank, 2 m apart, and each point's neighbour 1 m on in u and in z.
        for (let z = zc - half - PAD_BANK_MOST - 4; z <= zc + half + PAD_BANK_MOST + 4; z += 2) {
          for (let u = 6; u <= uHi + PAD_BANK_MOST + 4; u += 2) {
            const a = row(u, z);
            samples++;
            const lo = Math.min(a.n, a.p) - 1e-6;
            const hi = Math.max(a.n, a.p) + 1e-6;
            expect(a.h, `a pit or a hump at world ${seed} stop ${i} u ${u} z ${z - zc}`).toBeGreaterThanOrEqual(lo);
            expect(a.h).toBeLessThanOrEqual(hi);
            for (const [du, dz] of [[1, 0], [0, 1]] as const) {
              const b = row(u + du, z + dz);
              if (!a.plain || !b.plain) {
                skipped++;
                continue;
              }
              const step = Math.abs(b.h - a.h);
              const land = Math.abs(b.n - a.n);
              // What the bank's formula allows: the land's own step, and the blend's: a cubic ease's steepest slope is 1.5 of the mean over a width B(m) for a difference m.
              // The weight is a cubic ease of the distance over B(m), and B itself changes with the difference m across the step (by the land's own slope there), so t's slope is (1 + B'(m) |slope of m|) / B.
              const ma = Math.abs(a.p - a.n);
              const mb = Math.abs(b.p - b.n);
              const m = Math.max(ma, mb);
              const Ba = bankWidthD(ma);
              const Bb = bankWidthD(mb);
              const bMin = Math.min(Ba.v, Bb.v);
              const bPrime = Math.max(Ba.dm, Bb.dm);
              const allowed = land + 0.1 + (1.5 * m * (1 + bPrime * (land + 0.1))) / bMin + 0.02;
              if (a.h !== a.n) banked++;
              expect(step, `a wall of ${step.toFixed(2)} m (the land's step ${land.toFixed(2)}, allowed ${allowed.toFixed(2)}) at world ${seed} stop ${i} u ${u} z ${z - zc}`).toBeLessThanOrEqual(allowed);
              expect(step < 3 || land >= step - 0.5, `no wall over 3 m the land did not have: step ${step.toFixed(2)} land ${land.toFixed(2)} allowed ${allowed.toFixed(2)} m ${m.toFixed(2)} B ${bMin.toFixed(2)} at world ${seed} stop ${i} tier ${t.tier[i]} u ${u} z ${z - zc} d(${du},${dz})`).toBe(true);
            }
          }
        }
      }
    }
    expect(samples).toBeGreaterThan(20_000);
    expect(skipped, "the steps a valley's own stage makes the ground's").toBeLessThan(samples * 0.3);
    expect(banked, "the stage changes the ground").toBeGreaterThan(5_000);
  }, 900_000);

  it("never reaches the highway's bed, the railroad's bench or a bridge: the ground there is the land's, to the bit", () => {
    for (const seed of SEEDS) {
      const t = held(seed);
      for (let i = 0; i < t.n; i++) {
        if (!lotOf(t, i)) continue;
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        // The bed (and the ramp's first metre beyond it), the railroad's bench and the strip between, at the pad's z and past it by the widest bank.
        for (let z = zc - half - PAD_BANK_MOST; z <= zc + half + PAD_BANK_MOST; z += 3) {
          for (const u of [-RAIL_OFFSET, -RAIL_OFFSET + RAIL_BENCH_HALF, -RAIL_OFFSET - RAIL_BENCH_HALF, -3, 0, 2, ROAD_BED_HALF - 0.01, ROAD_BED_HALF]) {
            const x = xAt(seed, u, z);
            expect(elevationSampleAt(seed, x, z).h, `world ${seed} stop ${i} u ${u} z ${z - zc}`).toBe(natural(seed, x, z).h);
          }
        }
        // No bridge's span within the widest bank of the pad.
        const spans = spansWithin(seed, zc - half - PAD_BANK_MOST - 400, zc + half + PAD_BANK_MOST + 400);
        for (const b of spans) expect(b.zA - (zc + half) > PAD_BANK_MOST || zc - half - b.zB > PAD_BANK_MOST, `a span near stop ${i} of world ${seed}`).toBe(true);
      }
    }
  }, 600_000);

  it("leaves the ground as it is while it is read for the stops' walk or the town's site", () => {
    for (const seed of [20261121, 1, 7]) {
      const t = held(seed);
      for (let i = 0; i < t.n; i++) {
        if (!lotOf(t, i)) continue;
        const zc = t.z[i] as number;
        const x = xAt(seed, 14, zc);
        const real = elevationSampleAt(seed, x, zc);
        const without = whileReadingWithoutStops(() => elevationSampleAt(seed, x, zc));
        const site = whileReadingSite(() => elevationSampleAt(seed, x, zc));
        expect(without.h).toBe(site.h);
        expect(without.h).not.toBe(real.h);
      }
    }
  });

  it("answers exact partial derivatives: the stage's answer against finite differences, in the bank", () => {
    const seed = 20261121;
    const t = held(seed);
    let checked = 0;
    for (let i = 0; i < t.n; i++) {
      if (!lotOf(t, i)) continue;
      const zc = t.z[i] as number;
      const half = (t.length[i] as number) / 2;
      for (const [u, dz] of [[6.8, half + 6], [14, half + 3], [24, 0], [26, 9], [30, -half - 5], [36, 4], [8, -half - 9]] as const) {
        const z = zc + dz;
        const x = xAt(seed, u, z);
        const f = (px: number, pz: number): number => elevationSampleAt(seed, px, pz).h;
        const s = elevationSampleAt(seed, x, z);
        const e = 1e-4;
        const fx = (f(x + e, z) - f(x - e, z)) / (2 * e);
        const fz = (f(x, z + e) - f(x, z - e)) / (2 * e);
        expect(Math.abs(s.dx - fx), `dx at stop ${i} u ${u} dz ${dz}`).toBeLessThan(1e-4 * (1 + Math.abs(fx)));
        expect(Math.abs(s.dz - fz), `dz at stop ${i} u ${u} dz ${dz}`).toBeLessThan(1e-4 * (1 + Math.abs(fz)));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("is the stage's own: padGroundD answers the blend the engine's ground then lays its corridor over", () => {
    const seed = 20261121;
    const t = held(seed);
    const i = (() => {
      for (let k = 0; k < t.n; k++) if (t.kind[k] === PULLOFF) return k;
      return -1;
    })();
    const zc = t.z[i] as number;
    const x = xAt(seed, 15, zc);
    const frame = roadFrameAt(seed, x, zc);
    // On the pad the stage answers the grade line itself (k is one): the engine's corridor then lays the grade over it, to the bit.
    const got = padGroundD(seed, zc, frame.u, frame.uDz, 40, 0.1, 0.2);
    expect(got).not.toBeNull();
    expect(got?.h).toBeCloseTo(roadGradeAt(seed, zc).h, 9);
    // Far from any pad nothing is answered.
    expect(padGroundD(seed, zc + 600, 12, 0, 40, 0.1, 0.2)).toBeNull();
  });
});

describe("a pull-off's feature mask", () => {
  it("is shut on the pad and the drive: no tree, no ground cover, no loose rock", () => {
    const mask = terrainVariant("olympic")?.featureMask;
    expect(mask).toBeDefined();
    let points = 0;
    for (const seed of SEEDS) {
      const t = held(seed);
      for (let i = 0; i < t.n; i++) {
        if (!lotOf(t, i)) continue;
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const uHi = (t.near[i] as number) + (t.depth[i] as number);
        const spots: [number, number][] = [];
        for (let dz = -half; dz <= half; dz += 4) for (let u = PAD_FLAT_NEAR; u <= uHi; u += 2) spots.push([u, zc + dz]);
        // The drive: its centre across the strip.
        for (let u = 6; u <= 10; u += 1) spots.push([u, zc]);
        for (const [u, z] of spots) {
          const x = xAt(seed, u, z);
          const m = (mask as (s: number, x: number, z: number) => { tree: number; clutter: number; meadow: number; loose?: number })(seed, x, z);
          points++;
          expect(m.tree, `tree at world ${seed} stop ${i} u ${u}`).toBe(0);
          expect(m.clutter, `clutter at world ${seed} stop ${i} u ${u}`).toBe(0);
          expect(m.loose ?? 0, `loose at world ${seed} stop ${i} u ${u}`).toBe(0);
        }
      }
    }
    expect(points).toBeGreaterThan(5_000);
  }, 300_000);
});
