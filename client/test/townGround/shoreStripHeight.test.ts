/**
 * The place's shore strip hook is handed the ground's own height where the engine holds it, and then asks the verge's weight at that
 * height (`vergeWeightAt`) instead of reading the ground a second time (`vergeWeight`). The answer is what it was to the bit: over the
 * points the reach test walks (the highway for 3 km beyond the town either way, a grid across each side of its reach, random points
 * across the coast and inside the town), the hook handed the ground's height equals the hook not handed it, by `Object.is`.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** The game's own world first, then two more coasts (the reach test's). */
const SEEDS = [20261121, 1, 7];

type P = { x: number; z: number };
type Strip = (seed: number, x: number, z: number, h?: number) => number;

const strip = (PORTASHTON_PLACE.shoreStrip as NonNullable<typeof PORTASHTON_PLACE.shoreStrip>).at as Strip;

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

function reachOf(seed: number) {
  return { reach: townReachOf(planFor(seed)), ax: siteFor(seed).anchor.x };
}

/** The highway for 3 km beyond the town's reach either way, every 2 m, across its width. */
function highway(seed: number): P[] {
  const { reach } = reachOf(seed);
  const out: P[] = [];
  for (let zr = reach.z0 - 3000; zr <= reach.z1 + 3000; zr += 2) {
    const z = COVE_Z + zr;
    const rc = roadCenterX(seed, z);
    for (const off of [-9, -4.5, -1.5, 0, 1.5, 4.5, 9]) out.push({ x: rc + off, z });
  }
  return out;
}

/** A grid across each side of the reach: 12 m either side every 0.5 m, along it every 10 m and 30 m past its corners. */
function edges(seed: number): P[] {
  const { reach, ax } = reachOf(seed);
  const out: P[] = [];
  for (let d = -12; d <= 12; d += 0.5) {
    for (let zr = reach.z0 - 30; zr <= reach.z1 + 30; zr += 10) {
      out.push({ x: ax + reach.x0 + d, z: COVE_Z + zr });
      out.push({ x: ax + reach.x1 + d, z: COVE_Z + zr });
    }
    for (let xf = reach.x0 - 30; xf <= reach.x1 + 30; xf += 10) {
      out.push({ x: ax + xf, z: COVE_Z + reach.z0 + d });
      out.push({ x: ax + xf, z: COVE_Z + reach.z1 + d });
    }
  }
  return out;
}

/** Random points across the coast: 20 km along it either way of the cove, 3 km to sea and inland of the highway. */
function coast(seed: number, n: number): P[] {
  const r = stream(seed ^ 0x6c0a57);
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const z = COVE_Z + (r() - 0.5) * 40000;
    out.push({ x: roadCenterX(seed, z) + (r() - 0.5) * 6000, z });
  }
  return out;
}

/** Random points inside the reach. */
function inside(seed: number, n: number): P[] {
  const { reach, ax } = reachOf(seed);
  const r = stream(seed ^ 0x1a51de);
  const out: P[] = [];
  for (let i = 0; i < n; i++) out.push({ x: ax + reach.x0 + r() * (reach.x1 - reach.x0), z: COVE_Z + reach.z0 + r() * (reach.z1 - reach.z0) });
  return out;
}

describe("the shore strip uses the ground's height it is handed", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: handed the ground's own height it answers what it answers unhanded, to the bit`, () => {
      const pts = [...highway(seed), ...edges(seed), ...coast(seed, 20000), ...inside(seed, 10000)];
      const bad: string[] = [];
      let notZero = 0;
      let notOne = 0;
      for (const p of pts) {
        const h = elevationAt(seed, p.x, p.z);
        const handed = strip(seed, p.x, p.z, h);
        const unhanded = strip(seed, p.x, p.z);
        if (!Object.is(handed, unhanded) && bad.length < 12) bad.push(`(${p.x}, ${p.z}) h=${h}: ${handed} vs ${unhanded}`);
        if (unhanded !== 0) notZero++;
        if (unhanded !== 1) notOne++;
      }
      expect(bad).toEqual([]);
      expect(pts.length).toBeGreaterThan(30000);
      expect(notZero).toBeGreaterThan(500);
      expect(notOne).toBeGreaterThan(500);
    }, 600000);

    it(`seed ${seed}: a handed height is the one it reads`, () => {
      // Handed a ground 50 m lower, no dry land is left to lift: where the verge weighted the point (and the town's own strip did not
      // hold it) the answer falls; handed 50 m higher it never falls, and where the ground was partly dry it rises.
      let fell = 0;
      let partly = 0;
      for (const p of [...inside(seed, 10000), ...highway(seed).filter((_, i) => i % 7 === 0)]) {
        const h = elevationAt(seed, p.x, p.z);
        const own = strip(seed, p.x, p.z, h);
        if (strip(seed, p.x, p.z, h - 50) !== own) fell++;
        if (own !== 0 && own !== 1 && strip(seed, p.x, p.z, h + 50) !== own) partly++;
      }
      expect(fell).toBeGreaterThan(0);
      expect(partly).toBeGreaterThan(0);
    }, 600000);
  }
});
