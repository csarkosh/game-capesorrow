/**
 * `roadsideAt` and `roadsideAtU` against a scan of every record: the same stop on a lattice in the pads, on their edges and the reach's, on the road, far from it, at negative z and at z beyond
 * 20 km; the road's frame within `ROADSIDE_FRAME_ERROR` of the engine's; and the cost of a sample counted, in calls into the engine's ground (none), where the table is held.
 */
import { describe, expect, it, vi } from "vitest";

const calls = { centre: 0, grade: 0, ground: 0 };
vi.mock("@csarkosh/engine/sim/olympic", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    roadCenterX: (seed: number, z: number): number => {
      calls.centre++;
      return (real.roadCenterX as (a: number, b: number) => number)(seed, z);
    },
    roadGradeAt: (seed: number, z: number): unknown => {
      calls.grade++;
      return (real.roadGradeAt as (a: number, b: number) => unknown)(seed, z);
    },
  };
});
vi.mock("@csarkosh/engine/sim/terrain", async (original) => {
  const real = (await original()) as Record<string, unknown>;
  return {
    ...real,
    elevationSampleAt: (seed: number, x: number, z: number): unknown => {
      calls.ground++;
      return (real.elevationSampleAt as (a: number, b: number, c: number) => unknown)(seed, x, z);
    },
  };
});

import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { ROADSIDE_FRAME_ERROR, roadsideAt, roadsideAtU, stopsFor, stopCount, stopKind, stopSlot, stopStation } from "../../src/sim/roadside/lookup.js";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { LAND_REACH, OFFSET_STEP, REACH, SEA_REACH, SLOT, SLOT_FIRST, SLOT_LAST, STATION } from "../../src/sim/roadside/tunables.js";
import type { StopTable } from "../../src/sim/roadside/stops.js";

/** The offsets the walk reads across the road at a station. */
const OFFSETS_READ = (SEA_REACH + LAND_REACH) / OFFSET_STEP + 1;
/** The most ground samples the ways down of a world's beach candidates may read (measured: 144,000 in the world of this test). */
const WAYS_SAMPLES_MOST = 250_000;

const SEEDS = [20261121, 1, 7];

/** The centre line at z, as the table keeps it: written again here, from the table's own stations. */
function centre(t: StopTable, z: number): number {
  const f = z / STATION - t.cxFirst;
  const k = Math.floor(f);
  return (t.cx[k] as number) + ((t.cx[k + 1] as number) - (t.cx[k] as number)) * (f - k);
}

/** The scan: the lowest index whose reach holds (u, z), by the record's own fields. */
function scan(t: StopTable, u: number, z: number): number {
  for (let i = 0; i < t.n; i++) {
    const half = (t.length[i] as number) / 2;
    const near = t.near[i] as number;
    const depth = t.depth[i] as number;
    const lo = (t.side[i] === 1 ? near : near - depth) - REACH;
    const hi = (t.side[i] === 1 ? near + depth : near) + REACH;
    if (z >= (t.z[i] as number) - half - REACH && z <= (t.z[i] as number) + half + REACH && u >= lo && u <= hi) return i;
  }
  return -1;
}

/** Points of one world: every stop's pad, edges and reach, with the points either side, then the whole coast on a coarse lattice. */
function lattice(t: StopTable): { u: number; z: number }[] {
  const out: { u: number; z: number }[] = [];
  const us: number[] = [-500, -60, -20, -5, 0, 5, 15, 30, 50, 70, 100, 300];
  for (let i = 0; i < t.n; i++) {
    const half = (t.length[i] as number) / 2;
    const near = t.near[i] as number;
    const depth = t.depth[i] as number;
    const lo = (t.side[i] === 1 ? near : near - depth) - REACH;
    const hi = (t.side[i] === 1 ? near + depth : near) + REACH;
    const zc = t.z[i] as number;
    const zEdges = [zc - half - REACH, zc - half, zc, zc + half, zc + half + REACH];
    const uEdges = [lo, near, near + (t.side[i] === 1 ? 1 : -1) * depth, (lo + hi) / 2, hi];
    for (const ze of zEdges) for (const d of [-0.5, -0.001, 0, 0.001, 0.5]) for (const ue of uEdges) for (const e of [-0.5, -0.001, 0, 0.001, 0.5]) out.push({ u: ue + e, z: ze + d });
    for (let q = 0; q < 6; q++) for (const u of us) out.push({ u, z: zc + (q - 2.5) * 37 });
  }
  for (let z = -25000; z <= 25000; z += 97.3) for (const u of us) out.push({ u, z });
  return out;
}

describe("the lookup against a scan of every record", () => {
  for (const seed of SEEDS) {
    it(`answers as the scan does, in the pads, on their edges, on the road and far away, at negative z and past 20 km (seed ${seed})`, () => {
      const t = stopsFor(seed);
      expect(t.n, "stops to ask about").toBeGreaterThan(8);
      const pts = lattice(t);
      let hit = 0;
      let seenNegative = 0;
      let seenFar = 0;
      for (const { u, z } of pts) {
        const want = scan(t, u, z);
        expect(roadsideAtU(seed, u, z), `U: u ${u} z ${z}`).toBe(want);
        if (want >= 0) hit++;
        if (z < 0) seenNegative++;
        if (z > 20000) seenFar++;
        // The same through the centre line: x is the line's plus u; away from an edge (a rounding of the sum may stand either side of one) it is the same stop.
        const x = centre(t, z) + u;
        const back = roadsideAt(seed, x, z);
        if (scan(t, u - 1e-6, z) === scan(t, u + 1e-6, z) && scan(t, u, z - 1e-6) === scan(t, u, z + 1e-6)) expect(back, `X: u ${u} z ${z}`).toBe(want);
      }
      expect(hit, "points inside a reach").toBeGreaterThan(pts.length / 20);
      expect(seenNegative).toBeGreaterThan(1000);
      expect(seenFar).toBeGreaterThan(100);
    });

    it(`holds the middle of every pad, and its four corners just inside, as that stop (seed ${seed})`, () => {
      const t = stopsFor(seed);
      for (let i = 0; i < t.n; i++) {
        const half = (t.length[i] as number) / 2;
        const near = t.near[i] as number;
        const s = t.side[i] as number;
        const depth = t.depth[i] as number;
        const zc = t.z[i] as number;
        for (const [du, dz] of [[0.5, 0], [depth - 0.5, 0], [depth / 2, half - 0.5], [depth / 2, -half + 0.5], [0.5, half - 0.5], [depth - 0.5, -half + 0.5]] as const) {
          const u = near + s * du;
          const found = roadsideAtU(seed, u, zc + dz);
          // A neighbour's reach may hold the point too: the lower index answers.
          expect(found, `stop ${i} at ${du},${dz}`).toBeGreaterThanOrEqual(0);
          expect(found).toBeLessThanOrEqual(i);
          expect(stopStation(i)).toBe(zc);
          expect(stopSlot(i)).toBe(Math.floor(zc / SLOT));
          expect(stopKind(i)).toBe(t.kind[i]);
        }
      }
      expect(stopCount()).toBe(t.n);
    });
  }

  it("answers nothing beyond the slots walked, for any x", () => {
    const seed = 20261121;
    for (const z of [-1e6, -30000, -20100, 20400, 25000, 1e6]) for (const x of [-5000, 0, 300, 5000]) expect(roadsideAt(seed, x, z), `z ${z}`).toBe(-1);
    expect(SLOT_FIRST * SLOT).toBe(-19968);
    expect((SLOT_LAST + 1) * SLOT).toBe(19968);
  });
});

describe("the road's frame", () => {
  it("is the engine's centre line at the stations and within the promised distance of it between them", () => {
    let worst = 0;
    for (const seed of SEEDS) {
      const t = stopsFor(seed);
      for (let z = -19990; z <= 19990; z += 3.7) {
        const e = Math.abs(centre(t, z) - roadCenterX(seed, z));
        if (e > worst) worst = e;
      }
      // At a station it is exact.
      for (let k = 0; k < 40; k++) {
        const z = (t.cxFirst + 100 + k * 50) * STATION;
        expect(centre(t, z)).toBe(roadCenterX(seed, z));
      }
    }
    expect(worst, `the farthest the engine's line stands from the table's: ${worst.toFixed(4)} m`).toBeLessThanOrEqual(ROADSIDE_FRAME_ERROR);
    expect(ROADSIDE_FRAME_ERROR).toBeLessThan(REACH / 100);
  });
});

describe("what a sample costs, counted", () => {
  it("reads no engine ground, grade or centre line in any band, once the table is held", () => {
    const seed = 20261121;
    const t = stopsFor(seed);
    calls.centre = calls.grade = calls.ground = 0;
    let out = 0;
    let inBand = 0;
    for (let z = -19900; z < 19900; z += 3) {
      for (const u of [-300, -10, 0, 8, 20, 45, 200]) {
        const x = Math.round(centre(t, z) + u);
        if (roadsideAt(seed, x, z) >= 0) inBand++;
        if (roadsideAtU(seed, u, z) < 0) out++;
      }
    }
    expect(out).toBeGreaterThan(40000);
    expect(inBand).toBeGreaterThan(300);
    expect(calls, "calls into the engine from 90,000 lookups").toEqual({ centre: 0, grade: 0, ground: 0 });
  });

  it("makes the table with at most one ground sample for each of the offsets read at each station (and the beach accesses' ways down, which read the ground along their lines), and asking after that makes no more", () => {
    const seed = 424242;
    // The town's plan (which the walk asks for its reach) is made first, so that what is counted is the walk's own. (The engine's ground calls the centre line and the grade
    // itself, through the same modules: only the walk's own ground samples are counted.)
    townReachOf(planFor(seed));
    calls.centre = calls.grade = calls.ground = 0;
    const t = stopsFor(seed);
    expect(t.cx.length).toBeGreaterThan(3900);
    // The strip, and what the walk reads to find a way down for each beach candidate that would win a draft (`stair.ts`): a few hundred thousand at most.
    expect(calls.ground, "ground samples").toBeLessThanOrEqual(t.cx.length * OFFSETS_READ + WAYS_SAMPLES_MOST);
    expect(calls.ground, "ground samples").toBeGreaterThan(100 * OFFSETS_READ);
    const before = { ...calls };
    for (let i = 0; i < 1000; i++) roadsideAt(seed, i, i * 17);
    expect(calls).toEqual(before);
  });
});
