/**
 * The clearing and the town's strip weight at the last point asked are kept, and every answer is what the full bodies
 * give, field by field with `Object.is`. The engine's ground cover asks one point three to five times (the feature mask, the shore strip's
 * weight, the yard's weight), then the next; so the public hooks are called here in those orders (the same point two to five times, then
 * the next; interleaved between two points; a +0 against a -0), over the points the reach test walks for its seeds and a dense lattice across
 * the whole of the town's reach, against oracles made from the full functions (`clearIntoFull`, `coverIntoFull`, `townStripWeightFull`, `vergeWeightFull`)
 * with nothing kept, and the same point asked under two seeds alternately. A count shows the full walk runs once for a point asked five times.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { setForestHooks } from "../../src/sim/town/forestHooks.js";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { NO_FEATURE_MASK, type FeatureMask } from "@csarkosh/engine/sim/features";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { CLEAR, CLEAR_WALKS, beyondTown, clearAt, clearInto, clearIntoFull, townFeatureMask, townFeatureMaskFull, townReachOf, townStripWeight, townStripWeightFull, townYardWeight } from "../../src/sim/town/clearing.js";
import { COVER, coverIntoFull } from "../../src/sim/town/cover.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { railFeatureMask } from "../../src/sim/town/railClearing.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { vergeMask, vergeWeight, vergeWeightAtFull, vergeWeightFull } from "../../src/sim/town/verge.js";

// The forest's glades are shut in the place's mask through a door of their own (`sim/town/forestHooks.ts`; held by `test/forest/placeMask.test.ts`): this file holds the town's stages to their oracles, so the door is shut here.
setForestHooks(null);

/** The game's own world first, then two more coasts (the reach test's). */
const SEEDS = [20261121, 1, 7];

const maskHook = PORTASHTON_PLACE.featureMask as NonNullable<typeof PORTASHTON_PLACE.featureMask>;
const stripHook = (PORTASHTON_PLACE.shoreStrip as NonNullable<typeof PORTASHTON_PLACE.shoreStrip>).at;

/** A small deterministic stream of numbers in [0, 1) (the reach test's). */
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

type P = { x: number; z: number; h: number };

function reachOf(seed: number) {
  return { reach: townReachOf(planFor(seed)), ax: siteFor(seed).anchor.x };
}

/** The highway for 3 km beyond the town's reach either way, every 8 m, across its width (the reach test's, thinned). */
function highway(seed: number): P[] {
  const { reach } = reachOf(seed);
  const r = stream(seed ^ 0x4817);
  const out: P[] = [];
  for (let zr = reach.z0 - 3000; zr <= reach.z1 + 3000; zr += 8) {
    const z = COVE_Z + zr;
    const rc = roadCenterX(seed, z);
    for (const off of [-9, -1.5, 0, 4.5]) out.push({ x: rc + off, z, h: -8 + r() * 70 });
  }
  return out;
}

/** A grid across each side of the reach: 12 m either side every 0.5 m, along it every 10 m and 30 m past its corners (the reach test's). */
function edges(seed: number): P[] {
  const { reach, ax } = reachOf(seed);
  const r = stream(seed ^ 0x3d11);
  const out: P[] = [];
  const at = (xf: number, zr: number): void => {
    out.push({ x: ax + xf, z: COVE_Z + zr, h: -8 + r() * 70 });
  };
  for (let d = -12; d <= 12; d += 0.5) {
    for (let zr = reach.z0 - 30; zr <= reach.z1 + 30; zr += 10) {
      at(reach.x0 + d, zr);
      at(reach.x1 + d, zr);
    }
    for (let xf = reach.x0 - 30; xf <= reach.x1 + 30; xf += 10) {
      at(xf, reach.z0 + d);
      at(xf, reach.z1 + d);
    }
  }
  return out;
}

/** Random points across the coast: 20 km along it either way of the cove, 3 km to sea and inland of the highway (the reach test's). */
function coast(seed: number, n: number): P[] {
  const r = stream(seed ^ 0x6c0a57);
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const z = COVE_Z + (r() - 0.5) * 40000;
    out.push({ x: roadCenterX(seed, z) + (r() - 0.5) * 6000, z, h: -8 + r() * 70 });
  }
  return out;
}

/** Random points inside the reach (the reach test's). */
function inside(seed: number, n: number): P[] {
  const { reach, ax } = reachOf(seed);
  const r = stream(seed ^ 0x1a51de);
  const out: P[] = [];
  for (let i = 0; i < n; i++) out.push({ x: ax + reach.x0 + r() * (reach.x1 - reach.x0), z: COVE_Z + reach.z0 + r() * (reach.z1 - reach.z0), h: -8 + r() * 70 });
  return out;
}

const MASK_FIELDS = ["tree", "clutter", "meadow", "bare", "loose"] as const;

function sameMask(a: FeatureMask, b: FeatureMask): boolean {
  if (Object.keys(a).join() !== Object.keys(b).join()) return false;
  for (const f of MASK_FIELDS) if (!Object.is(a[f], b[f])) return false;
  return true;
}

type Four = [number, number, number, number];
const sameFour = (a: Four, b: Four): boolean => Object.is(a[0], b[0]) && Object.is(a[1], b[1]) && Object.is(a[2], b[2]) && Object.is(a[3], b[3]);

/** What the full walk leaves of the clearing at a world point, nothing kept. */
function clearOracle(seed: number, x: number, z: number): Four {
  const plan = planFor(seed);
  clearIntoFull(plan, x - siteFor(seed).anchor.x, z - COVE_Z);
  return [CLEAR.tree, CLEAR.clutter, CLEAR.yard, CLEAR.meadow];
}

/** `townFeatureMaskFull` made from the full clearing and the full cover. */
function townMaskOracle(seed: number, x: number, z: number): FeatureMask {
  if (beyondTown(seed, x, z)) return NO_FEATURE_MASK;
  const plan = planFor(seed);
  const xf = x - siteFor(seed).anchor.x;
  const zr = z - COVE_Z;
  clearIntoFull(plan, xf, zr);
  const cTree = CLEAR.tree;
  const cClutter = CLEAR.clutter;
  const cMeadow = CLEAR.meadow;
  coverIntoFull(plan, xf, zr);
  const cover = COVER.v;
  const loose = cover === 0 ? 1 : 1 - cover;
  if (cTree === 1 && cClutter === 1 && cMeadow === 0 && loose === 1) return { tree: 1, clutter: 1, meadow: 0, bare: 0 };
  return { tree: cTree, clutter: cClutter, meadow: cMeadow, bare: 0, loose };
}

/** The strip weight's full body with the clearing's kept answer put out of the way: the last point kept is not the one asked. */
function stripOracle(seed: number, x: number, z: number): number {
  const xf = x - siteFor(seed).anchor.x;
  const zr = z - COVE_Z;
  clearInto(planFor(seed), xf + 9.37, zr - 6.11);
  return beyondTown(seed, x, z) ? 0 : townStripWeightFull(seed, x, z);
}

/** The place's feature mask, from the full stages. */
function placeMaskOracle(seed: number, p: P): FeatureMask {
  const mask = railFeatureMask(seed, p.x, p.z, townMaskOracle(seed, p.x, p.z));
  const w = vergeWeightAtFull(seed, p.x, p.z, p.h);
  return w === 0 ? mask : vergeMask(seed, p.x, p.z, p.h, w, stripOracle(seed, p.x, p.z), mask);
}

/** The place's shore strip weight, from the full stages. */
function placeStripOracle(seed: number, p: P, withHeight: boolean): number {
  const own = stripOracle(seed, p.x, p.z);
  if (own === 1) return 1;
  const w = withHeight ? vergeWeightAtFull(seed, p.x, p.z, p.h) : vergeWeightFull(seed, p.x, p.z);
  return w > own ? w : own;
}

/** What the full stages say at a point, all of it worked out before the hooks are asked. */
type Want = { clear: Four; mask: FeatureMask; stripH: number; strip: number; yard: number; own: number };
function want(seed: number, p: P): Want {
  const clear = clearOracle(seed, p.x, p.z);
  return { clear, mask: placeMaskOracle(seed, p), stripH: placeStripOracle(seed, p, true), strip: placeStripOracle(seed, p, false), yard: clear[2], own: stripOracle(seed, p.x, p.z) };
}

/** The hooks as the engine calls them at a point (the mask, the strip with and without the height, the yard, the clearing, the strip again, the town's own strip) against the oracle's answer: the names of those that differ pushed to `bad`. */
function asks(seed: number, p: P, w: Want, bad: string[], tag: string): void {
  const plan = planFor(seed);
  const xf = p.x - siteFor(seed).anchor.x;
  const zr = p.z - COVE_Z;
  const miss = (what: string): void => {
    if (bad.length < 12) bad.push(`${what} ${tag} at (${p.x}, ${p.z})`);
  };
  if (!sameMask(maskHook(seed, p.x, p.z, p.h), w.mask)) miss("mask");
  if (!Object.is(stripHook(seed, p.x, p.z, p.h), w.stripH)) miss("stripH");
  if (!Object.is(stripHook(seed, p.x, p.z), w.strip)) miss("strip");
  if (!Object.is(townYardWeight(seed, p.x, p.z), w.yard)) miss("yard");
  const c = clearAt(plan, xf, zr);
  if (!sameFour([c.tree, c.clutter, c.yard, c.meadow], w.clear)) miss("clearAt");
  if (!Object.is(stripHook(seed, p.x, p.z), w.strip)) miss("strip again");
  if (!Object.is(townStripWeight(seed, p.x, p.z), w.own)) miss("townStripWeight");
  if (!sameMask(maskHook(seed, p.x, p.z, p.h), w.mask)) miss("mask again");
}

describe("the kept clearing and strip weight give what the full bodies give", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: the engine's orders over the reach test's points`, () => {
      const bad: string[] = [];
      const r = stream(seed ^ 0x7);
      let inTown = 0;
      let said = 0;
      const sets = [edges(seed), inside(seed, 10000), highway(seed), coast(seed, 3000)];
      for (const pts of sets) {
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i] as P;
          // The partner: another point, a few metres to a few tens away.
          const q: P = { x: p.x + 3 + r() * 40, z: p.z - 3 - r() * 40, h: -8 + r() * 70 };
          const wp = want(seed, p);
          const wq = want(seed, q);
          // One ring vertex: the same point many times in the engine's order, then the next point.
          asks(seed, p, wp, bad, "first run");
          asks(seed, q, wq, bad, "next point");
          // Interleaved between two points.
          const plan = planFor(seed);
          const px = p.x - siteFor(seed).anchor.x;
          const pz = p.z - COVE_Z;
          const qx = q.x - siteFor(seed).anchor.x;
          const qz = q.z - COVE_Z;
          const four = (): Four => [CLEAR.tree, CLEAR.clutter, CLEAR.yard, CLEAR.meadow];
          if (!sameMask(maskHook(seed, p.x, p.z, p.h), wp.mask)) bad.push(`interleave mask p ${p.x}`);
          if (!sameMask(maskHook(seed, q.x, q.z, q.h), wq.mask)) bad.push(`interleave mask q ${q.x}`);
          if (!Object.is(stripHook(seed, p.x, p.z), wp.strip)) bad.push(`interleave strip p ${p.x}`);
          if (!Object.is(townYardWeight(seed, q.x, q.z), wq.yard)) bad.push(`interleave yard q ${q.x}`);
          if (!Object.is(stripHook(seed, q.x, q.z, q.h), wq.stripH)) bad.push(`interleave strip q ${q.x}`);
          if (!Object.is(stripHook(seed, p.x, p.z, p.h), wp.stripH)) bad.push(`interleave strip p again ${p.x}`);
          clearInto(plan, px, pz);
          if (!sameFour(four(), wp.clear)) bad.push(`clearInto p ${p.x}`);
          clearInto(plan, qx, qz);
          if (!sameFour(four(), wq.clear)) bad.push(`clearInto q ${q.x}`);
          clearInto(plan, qx, qz);
          if (!sameFour(four(), wq.clear)) bad.push(`clearInto q hit ${q.x}`);
          clearInto(plan, px, pz);
          if (!sameFour(four(), wp.clear)) bad.push(`clearInto p again ${p.x}`);
          if (!sameMask(townFeatureMask(seed, p.x, p.z), townMaskOracle(seed, p.x, p.z))) bad.push(`townFeatureMask ${p.x}`);
          if (!sameMask(townFeatureMaskFull(seed, p.x, p.z), townMaskOracle(seed, p.x, p.z))) bad.push(`townFeatureMaskFull ${p.x}`);
          if (!Object.is(vergeWeight(seed, p.x, p.z), vergeWeightFull(seed, p.x, p.z))) bad.push(`vergeWeight ${p.x}`);
          if (!Object.is(vergeWeight(seed, p.x, p.z), vergeWeightFull(seed, p.x, p.z))) bad.push(`vergeWeight kept ${p.x}`);
          if (!Object.is(vergeWeight(seed, q.x, q.z), vergeWeightFull(seed, q.x, q.z))) bad.push(`vergeWeight q ${q.x}`);
          if (!Object.is(vergeWeight(seed, p.x, p.z), vergeWeightFull(seed, p.x, p.z))) bad.push(`vergeWeight p again ${p.x}`);
          if (!beyondTown(seed, p.x, p.z)) inTown++;
          if (wp.clear[0] !== 1 || wp.clear[1] !== 1 || wp.clear[2] !== 0 || wp.clear[3] !== 0 || wp.strip !== 0) said++;
        }
        if (bad.length > 0) break;
      }
      expect(bad).toEqual([]);
      expect(inTown).toBeGreaterThan(10000);
      expect(said).toBeGreaterThan(5000);
    }, timeLimit(300_000));
  }

  it("tells +0 from -0 in x and z, the plan frame's (`clearInto`) and the world's (the strip weight, the mask): a kept answer is used only for the very same point", () => {
    const seed = SEEDS[0] as number;
    const plan = planFor(seed);
    const zeros: [number, number][] = [[0, 0], [-0, 0], [0, -0], [-0, -0]];
    const bad: string[] = [];
    const sign = (v: number): string => (Object.is(v, -0) ? "-0" : "+0");
    for (const a of zeros) {
      for (const b of zeros) {
        for (const [x, z] of [a, b, a]) {
          const w = ((): Four => {
            clearIntoFull(plan, x, z);
            return [CLEAR.tree, CLEAR.clutter, CLEAR.yard, CLEAR.meadow];
          })();
          clearInto(plan, x, z);
          if (!sameFour([CLEAR.tree, CLEAR.clutter, CLEAR.yard, CLEAR.meadow], w)) bad.push(`clearInto (${sign(x)}, ${sign(z)}) after (${sign(a[0])}, ${sign(a[1])})`);
        }
        // A different sign of zero is a different key: a walk is made.
        clearInto(plan, a[0], a[1]);
        const before = CLEAR_WALKS.n;
        clearInto(plan, b[0], b[1]);
        const same = Object.is(a[0], b[0]) && Object.is(a[1], b[1]);
        if (CLEAR_WALKS.n - before !== (same ? 0 : 1)) bad.push(`walks for (${sign(b[0])}, ${sign(b[1])}) after (${sign(a[0])}, ${sign(a[1])})`);
        // The world's point (x and z; the seed is the same number throughout).
        for (const [x, z] of [a, b]) {
          if (!Object.is(townStripWeight(seed, x, z), stripOracle(seed, x, z))) bad.push(`strip world (${sign(x)}, ${sign(z)})`);
          if (!Object.is(vergeWeight(seed, x, z), vergeWeightFull(seed, x, z))) bad.push(`vergeWeight world (${sign(x)}, ${sign(z)})`);
          if (!sameMask(townFeatureMask(seed, x, z), townMaskOracle(seed, x, z))) bad.push(`mask world (${sign(x)}, ${sign(z)})`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("the full walk runs once for a point asked five times", () => {
    const seed = SEEDS[0] as number;
    const plan = planFor(seed);
    let once = 0;
    for (const p of inside(seed, 6000)) {
      const xf = p.x - siteFor(seed).anchor.x;
      const zr = p.z - COVE_Z;
      // Begin from another point, so the first ask is a miss.
      clearInto(plan, xf + 9.37, zr - 6.11);
      const walks = CLEAR_WALKS.n;
      maskHook(seed, p.x, p.z, p.h);
      stripHook(seed, p.x, p.z);
      townYardWeight(seed, p.x, p.z);
      clearAt(plan, xf, zr);
      stripHook(seed, p.x, p.z);
      const made = CLEAR_WALKS.n - walks;
      expect(made).toBeLessThanOrEqual(1);
      if (made === 1) once++;
    }
    expect(once).toBeGreaterThan(1000);
  });

  it("the same point asked under two seeds alternately (two plans) is answered for each seed as the full bodies answer it", () => {
    const [a, b] = [SEEDS[0] as number, SEEDS[1] as number];
    const bad: string[] = [];
    let said = 0;
    for (const p of [...inside(a, 2500), ...inside(b, 2500)]) {
      const per = [a, b].map((seed) => ({ seed, plan: planFor(seed), xf: p.x - siteFor(seed).anchor.x, zr: p.z - COVE_Z, clear: clearOracle(seed, p.x, p.z), mask: townMaskOracle(seed, p.x, p.z), strip: stripOracle(seed, p.x, p.z) }));
      const [wa, wb] = per as [(typeof per)[number], (typeof per)[number]];
      // The same coordinates of the plan's frame under the two plans, alternately, twice each.
      for (const w of [wa, wb, wa, wa, wb, wb, wa]) {
        clearInto(w.plan, w.xf, w.zr);
        if (!sameFour([CLEAR.tree, CLEAR.clutter, CLEAR.yard, CLEAR.meadow], w.clear)) bad.push(`clearInto seed ${w.seed} at (${p.x}, ${p.z})`);
      }
      // The same world point under the two seeds, alternately: the strip weight, the yard weight, the mask.
      for (const w of [wa, wb, wb, wa, wa, wb, wa]) {
        if (!Object.is(townStripWeight(w.seed, p.x, p.z), w.strip)) bad.push(`strip seed ${w.seed} at (${p.x}, ${p.z})`);
        if (!Object.is(townYardWeight(w.seed, p.x, p.z), w.clear[2])) bad.push(`yard seed ${w.seed} at (${p.x}, ${p.z})`);
        if (!sameMask(townFeatureMask(w.seed, p.x, p.z), w.mask)) bad.push(`mask seed ${w.seed} at (${p.x}, ${p.z})`);
      }
      if (wa.strip !== wb.strip || wa.clear[0] !== wb.clear[0]) said++;
    }
    expect(bad).toEqual([]);
    // The two towns differ at many of the points, so a served answer of the other seed would show.
    expect(said).toBeGreaterThan(500);
  });

  it("answers a dense lattice across the whole of the town's reach, 0.6 m apart, as the full bodies do", () => {
    const seed = SEEDS[0] as number;
    const plan = planFor(seed);
    const { ax, reach } = reachOf(seed);
    const step = 0.6;
    const bad: string[] = [];
    let n = 0;
    let said = 0;
    let asked = 0;
    for (let xf = reach.x0; xf <= reach.x1; xf += step) {
      const x = ax + xf;
      for (let zr = reach.z0; zr <= reach.z1; zr += step) {
        const z = COVE_Z + zr;
        n++;
        const clear = clearOracle(seed, x, z);
        const mask = townMaskOracle(seed, x, z);
        const strip = stripOracle(seed, x, z);
        // The engine's order: the feature mask, the strip, the strip, the yard, the clearing, the strip.
        // The oracles left the point kept: the kept answer is put to another point, so the asks begin cold.
        clearInto(plan, x - ax + 9.37, z - COVE_Z - 6.11);
        const walks = CLEAR_WALKS.n;
        const cm = townFeatureMask(seed, x, z);
        const s1 = townStripWeight(seed, x, z);
        const s2 = townStripWeight(seed, x, z);
        const yard = townYardWeight(seed, x, z);
        const c = clearAt(plan, x - ax, z - COVE_Z);
        const s3 = townStripWeight(seed, x, z);
        asked += CLEAR_WALKS.n - walks;
        if (!sameMask(cm, mask) || !Object.is(s1, strip) || !Object.is(s2, strip) || !Object.is(s3, strip) || !Object.is(yard, clear[2]) || !sameFour([c.tree, c.clutter, c.yard, c.meadow], clear)) {
          if (bad.length < 12) bad.push(`(${x}, ${z})`);
        }
        if (strip !== 0) said++;
      }
    }
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(3_000_000);
    expect(said).toBeGreaterThan(100_000);
    // The six asks of a point walked at most once between them (not at all where the point lies out of the clearing's grid and the answer is the open one).
    expect(asked).toBeLessThanOrEqual(n);
    expect(asked).toBeGreaterThan(n / 4);
  }, timeLimit(1_800_000));
});
