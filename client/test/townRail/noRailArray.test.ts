/**
 * The bed's and the trestle's lookups make no list where no trestle is near, and give what they gave to the bit where one is. The old lookups
 * stay beside the new (`railGroundIntoFull`, `trestleWeightAtFull`, `trestleTopAtFull`, `constrainTrestleFull`, which list the spans at every
 * call) and are the oracles: along the whole line at 0.5 m and across it out to 40 m, on the seeds the rail's tests use, and over every trestle
 * and causeway of a coast with spans laid by hand (the real coasts have none within 12 km of the cove: the ground at the line's centre is
 * replaced by the sea's in some places, in a test of this file alone) with 1 m margins either side, the new answers equal the old by `Object.is`.
 * A count of the lists made is zero for a straight 500 m of line with no span near, and the chunks are scanned at the same lookups, in the same
 * order, as before.
 */
import { describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { GROUND_NORMAL_Y } from "@csarkosh/engine/sim/constants";
import type { GroundField } from "@csarkosh/engine/sim/ground";

/** Every ground the town's made ground stage answers for the seeds the sea is laid over (31, 41, 42), in order. */
const SCANS: { seed: number; z: number }[] = [];

vi.mock("../../src/sim/town/ground.js", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/sim/town/ground.js")>();
  return {
    ...orig,
    townGroundD: (seed: number, x: number, z: number, u: number, uDz: number, g: { h: number; dx: number; dz: number }) => {
      const r = orig.townGroundD(seed, x, z, u, uDz, g);
      if (seed !== 31 && seed !== 41 && seed !== 42) return r;
      SCANS.push({ seed, z });
      // A marker the highway's corridor below hands back as a height: deep sea, shallow sea, ground just wet.
      let m = 0;
      if ((z >= 3000 && z < 3100) || (z >= 7000 && z < 7100) || (z >= 7150 && z < 7250) || (z >= -3100 && z < -3000)) m = -10001;
      else if ((z >= 4000 && z < 4030) || (z >= 5100 && z < 5172) || (z >= 6000 && z < 6020) || (z >= 6100 && z < 6120) || (z >= -4030 && z < -4000) || (z >= -5150 && z < -5078)) m = -10000;
      else if (z >= 8000 && z < 8008) m = -10002;
      return m === 0 ? r : { h: m, dx: 0, dz: 0 };
    },
  };
});
// The ground the rail's scan reads is staged by the engine's own corridor over a river's valley (`corridorOverGround`, which also takes away the corridor's fill under the bridge): the markers pass it the same way.
vi.mock("../../src/sim/town/railCorridor.js", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/sim/town/railCorridor.js")>();
  return {
    ...orig,
    corridorOverGround: (seed: number, z: number, u: number, uDz: number, staged: { h: number; dx: number; dz: number }) => {
      if (staged.h <= -10000) return { h: staged.h === -10000 ? -1 : staged.h === -10001 ? -6 : 0.1, dx: 0, dz: 0 };
      return orig.corridorOverGround(seed, z, u, uDz, staged);
    },
  };
});
vi.mock("@csarkosh/engine/sim/road", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@csarkosh/engine/sim/road")>();
  return {
    ...orig,
    corridorD: (u: number, uDz: number, grade: { h: number; dz: number }, staged: { h: number; dx: number; dz: number }) => {
      if (staged.h <= -10000) return { h: staged.h === -10000 ? -1 : staged.h === -10001 ? -6 : 0.1, dx: 0, dz: 0 };
      return orig.corridorD(u, uDz, grade, staged);
    },
  };
});

import "../../src/terrain.js";
import { roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { RAIL_OFFSET, railCenterX } from "../../src/sim/town/rail.js";
import { laidSpur, TEST_SEEDS } from "./laidSpur.js";
import { constrainTrestle, constrainTrestleFull, trestleTopAt, trestleTopAtFull, trestleTopAtFull as trestleTopAtFullNow, withTrestles } from "../../src/sim/town/railDeck.js";
import { RAIL_GROUND, RAIL_REACH, railGroundInto, railGroundIntoFull } from "../../src/sim/town/railGround.js";
import { RAIL_SPAN_LISTS, SPAN_CHUNK, TRESTLE_RAMP, railSpansIn, trestleNear, trestleWeightAt, trestleWeightAtFull, type RailSpan } from "../../src/sim/town/railSpans.js";
import { TRESTLE_END } from "../../src/sim/town/railDeck.js";
import { TEN_SEEDS } from "../townGround/seeds.js";

/** The seeds the existing rail tests use. */
const REAL_SEEDS = [...TEN_SEEDS, 424242].filter((s, i, all) => all.indexOf(s) === i);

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

/** Offsets from the line's centre, across it out to 40 m (the bed reaches `RAIL_REACH`). */
const OFFSETS = [-40, -33.3, -33.2, -20, -8, -2.5, -0.5, 0, 0.5, 2.5, 8, 20, 33.2, 33.3, 40];

type Rec = { on: boolean; h: number; dx: number; dz: number };
function bed(f: typeof railGroundInto, seed: number, z: number, u: number, uDz: number, sh: number, sdx: number, sdz: number): Rec {
  const on = f(seed, z, u, uDz, sh, sdx, sdz);
  return on ? { on, h: RAIL_GROUND.h, dx: RAIL_GROUND.dx, dz: RAIL_GROUND.dz } : { on, h: 0, dx: 0, dz: 0 };
}
const sameRec = (a: Rec, b: Rec): boolean => a.on === b.on && Object.is(a.h, b.h) && Object.is(a.dx, b.dx) && Object.is(a.dz, b.dz);

/** The wrapped ground as it was before the change: every lookup lists the spans. */
function oldWithTrestles(base: GroundField, seed: number, trestleTopAtFull: typeof trestleTopAtFullNow = trestleTopAtFullNow): GroundField {
  return {
    heightAt(x, z) {
      const h = base.heightAt(x, z);
      const top = trestleTopAtFull(seed, x, z);
      return top !== null && top > h ? top : h;
    },
    normalAt(x, z, out) {
      const top = trestleTopAtFull(seed, x, z);
      if (top !== null && top > base.heightAt(x, z)) {
        out.x = 0;
        out.y = 1;
        out.z = 0;
      } else base.normalAt(x, z, out);
    },
    standNormalY(x, z) {
      const top = trestleTopAtFull(seed, x, z);
      if (top !== null && top > base.heightAt(x, z)) return GROUND_NORMAL_Y;
      return base.standNormalY?.(x, z) ?? GROUND_NORMAL_Y;
    },
    above(x, y, z) {
      const top = trestleTopAtFull(seed, x, z);
      if (top !== null && !(y - top > 0)) return false;
      if (base.above !== undefined) return base.above(x, y, z);
      return y - base.heightAt(x, z) > 0;
    },
  };
}

/** A ground of the deck's own height range, with and without the optional methods. */
function baseGround(seed: number, full: boolean): GroundField {
  const h = (x: number, z: number): number => roadGradeAt(seed, z).h + 0.1 * Math.min(8, Math.max(-8, x - railCenterX(seed, z)));
  const f: GroundField = {
    heightAt: h,
    normalAt(x, z, out) {
      out.x = 0.1;
      out.y = 0.99;
      out.z = -0.05 + 0.0001 * z;
    },
  };
  if (!full) return f;
  return { ...f, standNormalY: (x, z) => 0.8 + 0.0001 * (x - z), above: (x, y, z) => y - h(x, z) > 0.2 };
}

type Counts = { bedOn: number; weight: number; far: number; tops: number; held: number; bad: string[] };

/** Everything a lookup answers along the line at the zs, new against old. */
function compareAlong(seed: number, zs: readonly number[], counts: Counts, deck = true): void {
  const r = stream(seed ^ 0x51);
  const baseA = baseGround(seed, false);
  const baseB = baseGround(seed, true);
  const grounds: [GroundField, GroundField][] = [
    [withTrestles(baseA, seed), oldWithTrestles(baseA, seed)],
    [withTrestles(baseB, seed), oldWithTrestles(baseB, seed)],
  ];
  const miss = (what: string, z: number, extra = ""): void => {
    if (counts.bad.length < 12) counts.bad.push(`${what} seed ${seed} z ${z} ${extra}`);
  };
  for (const z of zs) {
    const w = trestleWeightAt(seed, z);
    const wf = trestleWeightAtFull(seed, z);
    if (!Object.is(w.v, wf.v) || !Object.is(w.dz, wf.dz)) miss("trestleWeightAt", z);
    if (wf.v !== 0) {
      counts.weight++;
      // A trestle stands over each river's channel, at the cove and at the mouths of the valleys down the coast (every 9 km or so).
      if (Math.abs(z) > 300) counts.far++;
    }
    for (const off of OFFSETS) {
      const u = off - RAIL_OFFSET;
      const uDz = (r() - 0.5) * 0.6;
      const sh = -1 + r() * 9;
      const sdx = (r() - 0.5) * 0.6;
      const sdz = (r() - 0.5) * 0.6;
      const a = bed(railGroundInto, seed, z, u, uDz, sh, sdx, sdz);
      const b = bed(railGroundIntoFull, seed, z, u, uDz, sh, sdx, sdz);
      if (!sameRec(a, b)) miss("railGroundInto", z, `u ${u}`);
      if (b.on) counts.bedOn++;
    }
    if (!deck) continue;
    for (const dx of [-3, -1.81, -1.79, 0, 1.79, 1.81, 2.5]) {
      const x = railCenterX(seed, z) + dx;
      const topA = trestleTopAt(seed, x, z);
      const topB = trestleTopAtFull(seed, x, z);
      if (!Object.is(topA, topB)) miss("trestleTopAt", z, `dx ${dx}`);
      if (topB !== null) counts.tops++;
      const gy = baseA.heightAt(x, z);
      for (const [now, was] of grounds) {
        if (!Object.is(now.heightAt(x, z), was.heightAt(x, z))) miss("heightAt", z, `dx ${dx}`);
        const na = { x: 9, y: 9, z: 9 };
        const nb = { x: 9, y: 9, z: 9 };
        now.normalAt(x, z, na);
        was.normalAt(x, z, nb);
        if (!Object.is(na.x, nb.x) || !Object.is(na.y, nb.y) || !Object.is(na.z, nb.z)) miss("normalAt", z, `dx ${dx}`);
        if (!Object.is(now.standNormalY?.(x, z), was.standNormalY?.(x, z))) miss("standNormalY", z, `dx ${dx}`);
        for (const y of [gy - 1, gy, gy + 0.2, (topB ?? gy) - 0.01, topB ?? gy, (topB ?? gy) + 0.01, gy + 40]) {
          if (now.above?.(x, y, z) !== was.above?.(x, y, z)) miss("above", z, `dx ${dx} y ${y}`);
        }
      }
      // A hull on or by the line.
      for (const radius of [undefined, 1.1]) {
        const y = (topB ?? gy) + (r() < 0.5 ? 1 : -2);
        const va = { x: r() - 0.5, y: 0, z: r() - 0.5 };
        const vb = { ...va };
        const pa = { x, y, z };
        const pb = { ...pa };
        const ma = constrainTrestle(seed, pa, va, undefined, radius);
        const mb = constrainTrestleFull(seed, pb, vb, undefined, radius);
        if (ma !== mb || !Object.is(pa.x, pb.x) || !Object.is(pa.y, pb.y) || !Object.is(pa.z, pb.z) || !Object.is(va.x, vb.x) || !Object.is(va.y, vb.y) || !Object.is(va.z, vb.z)) miss("constrainTrestle", z, `dx ${dx}`);
        if (mb) counts.held++;
      }
    }
  }
}

const fresh = (): Counts => ({ bedOn: 0, weight: 0, far: 0, tops: 0, held: 0, bad: [] });

/** Every z a span's lookups can change at: 1 m margins either side, the ramp, the drawn ends, and a hair either side of each. */
function aroundSpans(spans: readonly RailSpan[]): number[] {
  const zs: number[] = [];
  for (const s of spans) {
    for (let z = s.a - 14; z <= s.b + 14; z += 0.1) zs.push(z);
    for (const edge of [s.a, s.b]) {
      for (const d of [-TRESTLE_RAMP, -TRESTLE_END, -1, 0, 1, TRESTLE_END, TRESTLE_RAMP]) {
        for (const e of [-1e-9, 0, 1e-9]) zs.push(edge + d + e);
      }
    }
  }
  return zs;
}

describe("the rail's and the trestle's lookups give what the lists gave, and make none where no span is near", () => {
  it("along the line on the existing tests' seeds (the real coasts have a trestle at the river's mouth and no other span near it), every lookup is the old one", () => {
    const counts = fresh();
    for (const seed of REAL_SEEDS) {
      const zs: number[] = [];
      for (let z = -12000; z <= 12000; z += 0.5) zs.push(z);
      compareAlong(seed, zs, counts, seed % 2 === 1 || seed === 20261121);
    }
    expect(counts.bad).toEqual([]);
    // The bed is laid at many of them, and a trestle is near at the river mouths (the cove's and the valleys' down the coast).
    expect(counts.bedOn).toBeGreaterThan(100000);
    expect(counts.far).toBeGreaterThan(0);
    expect(counts.weight).toBeGreaterThan(300);
  }, timeLimit(900_000));

  it("with spans laid by hand, over every trestle and causeway and a metre and more beyond each", () => {
    // (From 1000 m, clear of the trestle over the cove's river, and to 8600 m, short of the next valley's mouth at about 9 km.)
    const laid = railSpansIn(31, 1000, 8600);
    expect(laid.map((s) => s.kind)).toEqual(["trestle", "causeway", "trestle", "causeway", "causeway", "trestle", "trestle", "causeway"]);
    const counts = fresh();
    const zs: number[] = [];
    for (let z = 2800; z <= 8200; z += 0.5) zs.push(z);
    zs.push(...aroundSpans(laid));
    compareAlong(31, zs, counts);
    expect(counts.bad).toEqual([]);
    expect(counts.weight).toBeGreaterThan(500);
    expect(counts.tops).toBeGreaterThan(500);
    expect(counts.held).toBeGreaterThan(50);
    expect(counts.bedOn).toBeGreaterThan(5000);
  }, timeLimit(900_000));

  it("with spans laid at negative z, over every trestle and causeway and a metre and more beyond each", () => {
    const laid = railSpansIn(31, -6000, -2500);
    expect(laid.map((s) => s.kind)).toEqual(["trestle", "causeway", "trestle"]);
    // One of them lies across the chunk boundary at -5120.
    expect(laid.some((s) => s.a < -5120 && s.b > -5120)).toBe(true);
    const counts = fresh();
    const zs: number[] = [];
    for (let z = -5300; z <= -2800; z += 0.5) zs.push(z);
    zs.push(...aroundSpans(laid));
    compareAlong(31, zs, counts);
    expect(counts.bad).toEqual([]);
    expect(counts.weight).toBeGreaterThan(300);
    expect(counts.tops).toBeGreaterThan(300);
    expect(counts.held).toBeGreaterThan(30);
  }, timeLimit(900_000));

  it("asked under two seeds alternately, a window of chunks kept for one seed is never served for the other", () => {
    // Seed 31 has a trestle at 3000 to 3100, seed 7 has none within 12 km: the same windows, the same chunk indices, one then the other.
    const bad: string[] = [];
    let near = 0;
    for (const z of [3050, 2995, 3105, 3099.5, 3000.5, 2990, 3110, 3500, 3050, 2995]) {
      for (const [a, b] of [[31, 7], [7, 31]] as const) {
        for (const seed of [a, b, a, a, b]) {
          for (const reach of [1, TRESTLE_RAMP]) {
            const want = seed === 31 && z + reach >= 3000 && z - reach <= 3100;
            if (trestleNear(seed, z - reach, z + reach) !== want) bad.push(`trestleNear seed ${seed} z ${z} reach ${reach}`);
          }
          const w = trestleWeightAt(seed, z);
          const wf = trestleWeightAtFull(seed, z);
          if (!Object.is(w.v, wf.v) || !Object.is(w.dz, wf.dz)) bad.push(`trestleWeightAt seed ${seed} z ${z}`);
          if (!Object.is(trestleTopAt(seed, railCenterX(seed, z), z), trestleTopAtFull(seed, railCenterX(seed, z), z))) bad.push(`trestleTopAt seed ${seed} z ${z}`);
          const ra = bed(railGroundInto, seed, z, -RAIL_OFFSET, 0.1, 3, 0.1, -0.1);
          const rb = bed(railGroundIntoFull, seed, z, -RAIL_OFFSET, 0.1, 3, 0.1, -0.1);
          if (!sameRec(ra, rb)) bad.push(`railGroundInto seed ${seed} z ${z}`);
          if (wf.v !== 0) near++;
        }
      }
    }
    expect(bad).toEqual([]);
    expect(near).toBeGreaterThan(20);
  });

  it("over the trestles of a spur (the town's own track), the deck and the hold are the old ones", () => {
    // Worlds whose spur has a trestle laid by hand over a stretch of it (`laidSpur.ts`: the estuary's real spurs keep to the land): none of the main line's spans is near these.
    const counts = fresh();
    let boxes = 0;
    for (const seed of TEST_SEEDS) {
      const track = laidSpur(seed) as NonNullable<ReturnType<typeof laidSpur>>;
      expect(track.trestles.length).toBeGreaterThan(0);
      const baseA = baseGround(seed, false);
      const baseB = baseGround(seed, true);
      const grounds: [GroundField, GroundField][] = [
        [withTrestles(baseA, seed), oldWithTrestles(baseA, seed)],
        [withTrestles(baseB, seed), oldWithTrestles(baseB, seed)],
      ];
      for (const run of track.trestles) {
        boxes++;
        for (let x = run.x0 - 3; x <= run.x1 + 3; x += 0.37) {
          for (let z = run.z0 - 3; z <= run.z1 + 3; z += 0.37) {
            const topA = trestleTopAt(seed, x, z);
            const topB = trestleTopAtFull(seed, x, z);
            if (!Object.is(topA, topB) && counts.bad.length < 12) counts.bad.push(`trestleTopAt seed ${seed} (${x}, ${z})`);
            if (topB !== null) counts.tops++;
            const gy = baseA.heightAt(x, z);
            for (const [now, was] of grounds) {
              if (!Object.is(now.heightAt(x, z), was.heightAt(x, z)) && counts.bad.length < 12) counts.bad.push(`heightAt seed ${seed} (${x}, ${z})`);
              const na = { x: 9, y: 9, z: 9 };
              const nb = { x: 9, y: 9, z: 9 };
              now.normalAt(x, z, na);
              was.normalAt(x, z, nb);
              if ((!Object.is(na.x, nb.x) || !Object.is(na.y, nb.y) || !Object.is(na.z, nb.z)) && counts.bad.length < 12) counts.bad.push(`normalAt seed ${seed} (${x}, ${z})`);
              if (!Object.is(now.standNormalY?.(x, z), was.standNormalY?.(x, z)) && counts.bad.length < 12) counts.bad.push(`standNormalY seed ${seed} (${x}, ${z})`);
              for (const y of [gy - 1, gy, (topB ?? gy) - 0.01, topB ?? gy, (topB ?? gy) + 0.01]) {
                if (now.above?.(x, y, z) !== was.above?.(x, y, z) && counts.bad.length < 12) counts.bad.push(`above seed ${seed} (${x}, ${z}) y ${y}`);
              }
            }
            for (const radius of [undefined, 1.1]) {
              for (const y of [(topB ?? gy) + 1, (topB ?? gy) - 2]) {
                const va = { x: 0.3, y: 0, z: -0.2 };
                const vb = { ...va };
                const pa = { x, y, z };
                const pb = { ...pa };
                const ma = constrainTrestle(seed, pa, va, undefined, radius);
                const mb = constrainTrestleFull(seed, pb, vb, undefined, radius);
                if ((ma !== mb || !Object.is(pa.x, pb.x) || !Object.is(pa.y, pb.y) || !Object.is(pa.z, pb.z) || !Object.is(va.x, vb.x) || !Object.is(va.y, vb.y) || !Object.is(va.z, vb.z)) && counts.bad.length < 12) counts.bad.push(`constrainTrestle seed ${seed} (${x}, ${z})`);
                if (mb) counts.held++;
              }
            }
          }
        }
      }
    }
    expect(counts.bad).toEqual([]);
    expect(boxes).toBeGreaterThan(6);
    expect(counts.tops).toBeGreaterThan(5000);
    expect(counts.held).toBeGreaterThan(5000);
  }, timeLimit(900_000));

  it("makes no list for 500 m of line with no span near, and the old lookup makes one a call", () => {
    for (const seed of [7, 31]) {
      // Chunks made first: the count is of lists, and a scan makes none.
      const z0 = seed === 7 ? 1000 : 300;
      for (let z = z0 - 40; z <= z0 + 540; z += 64) trestleNear(seed, z - 12, z + 12);
      const base = withTrestles(baseGround(seed, true), seed);
      const calls = { n: 0 };
      const before = RAIL_SPAN_LISTS.n;
      for (let z = z0; z <= z0 + 500; z += 0.5) {
        const x = railCenterX(seed, z);
        for (const off of [-30, -2, 0, 2, 30]) {
          calls.n++;
          railGroundInto(seed, z, off - RAIL_OFFSET, 0.1, 3, 0.1, -0.1);
        }
        trestleWeightAt(seed, z);
        trestleTopAt(seed, x, z);
        base.heightAt(x, z);
        base.normalAt(x, z, { x: 0, y: 0, z: 0 });
        base.standNormalY?.(x, z);
        base.above?.(x, 3, z);
        constrainTrestle(seed, { x, y: 3, z }, { x: 0, y: 0, z: 0 });
      }
      expect(RAIL_SPAN_LISTS.n - before).toBe(0);
      // The old lookups, over the same line.
      const old = oldWithTrestles(baseGround(seed, true), seed);
      const beforeOld = RAIL_SPAN_LISTS.n;
      let asked = 0;
      for (let z = z0; z <= z0 + 500; z += 0.5) {
        const x = railCenterX(seed, z);
        railGroundIntoFull(seed, z, -RAIL_OFFSET, 0.1, 3, 0.1, -0.1);
        trestleWeightAtFull(seed, z);
        old.heightAt(x, z);
        asked += 3;
      }
      expect(RAIL_SPAN_LISTS.n - beforeOld).toBeGreaterThanOrEqual(asked);
      expect(calls.n).toBeGreaterThan(2000);
    }
    expect(RAIL_REACH).toBeGreaterThan(33);
  });

  it("scans the same chunks at the same lookups, in the same order, as the old lookups", async () => {
    // The same random calls twice on one laid world, each on a graph of modules of its own (the spur's ground is the seed's): the old lookups, then the new, and each call's scans compared.
    const seed = 41;
    const run = async (was: boolean): Promise<string[]> => {
      vi.resetModules();
      SCANS.length = 0;
      await import("../../src/terrain.js");
      const deck = await import("../../src/sim/town/railDeck.js");
      const ground = await import("../../src/sim/town/railGround.js");
      const spans = await import("../../src/sim/town/railSpans.js");
      const line = await import("../../src/sim/town/rail.js");
      const base = baseGround(seed, true);
      const wrapped = was ? oldWithTrestles(base, seed, deck.trestleTopAtFull) : deck.withTrestles(base, seed);
      const r = stream(0x5ca7);
      const log: string[] = [];
      for (let i = 0; i < 1500; i++) {
        // Mostly near the last z, sometimes a jump (back too) to chunks not yet made; the line's range runs past the spans both ways.
        const z = i % 7 === 0 ? -2500 + r() * 13000 : 2900 + r() * 2300;
        const op = Math.floor(r() * 6);
        const u = (r() - 0.5) * 70 - RAIL_OFFSET;
        const x = line.railCenterX(seed, z);
        const at = SCANS.length;
        if (op === 0) (was ? ground.railGroundIntoFull : ground.railGroundInto)(seed, z, u, 0.1, 3, 0.1, -0.1);
        else if (op === 1) (was ? spans.trestleWeightAtFull : spans.trestleWeightAt)(seed, z);
        else if (op === 2) (was ? deck.trestleTopAtFull : deck.trestleTopAt)(seed, x, z);
        else if (op === 3) wrapped.heightAt(x, z);
        else if (op === 4) (was ? deck.constrainTrestleFull : deck.constrainTrestle)(seed, { x: x + 1, y: 3, z }, { x: 0, y: 0, z: 0 });
        else wrapped.above?.(x, 5, z);
        log.push(SCANS.slice(at).map((s) => s.z).join(","));
      }
      return log;
    };
    const was = await run(true);
    const now = await run(false);
    const bad: string[] = [];
    for (let i = 0; i < was.length; i++) if (was[i] !== now[i] && bad.length < 8) bad.push(`call ${i}: old scanned [${was[i]}] new [${now[i]}]`);
    expect(bad).toEqual([]);
    // Chunks were made at many of the calls, so the order was tested.
    expect(was.filter((l) => l !== "").length).toBeGreaterThan(20);
    expect(SPAN_CHUNK).toBe(256);
  }, timeLimit(900_000));
});
