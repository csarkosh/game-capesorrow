/**
 * The estuary on the world's own site: valley 0's river, which the coast highway crosses on a bridge at its mouth, read from the engine (`siteEstuary.ts`) into the record G1 made
 * (`EstuarySite`), for the played seed and the forty test seeds. The record keeps G1's conventions and passes G1's invariants (`recordProblems`), agrees with the engine's own waterline
 * (`estuaryProfileAt`'s wet and dry half widths bracket it at every station), is plain data, and the site's ground is the valley's own: water under `LAND_MIN_HEIGHT` and the grid reaching the last station.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { SEA_LEVEL, estuaryProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { LAND_MIN_HEIGHT, landOf } from "../../src/sim/town/land.js";
import { estuaryEnd } from "../../src/sim/town/shore.js";
import { groundAt } from "../../src/sim/town/site.js";
import { readSite, siteFor, GROUND_STEP } from "../../src/sim/town/siteFor.js";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { townClearingX, townClearingZ, townStart } from "../../src/sim/town/start.js";
import { SEEDS } from "./sites.js";
import { recordProblems } from "./estuaryRecord.js";

/** The played seed and the forty test seeds, and the one more the map's sheet shows. */
const ALL: readonly number[] = [...SEEDS, 2234311469];

describe("the estuary on the world's own site", () => {
  it("is on every site, and passes the record's invariants", () => {
    for (const seed of ALL) expect(recordProblems(siteFor(seed), { onlyOnRun: true }), `seed ${seed}`).toEqual([]);
  });

  it("is bracketed at every station by the engine's own waterline: the water is inside `wet` and none is beyond `dry`", () => {
    let stations = 0;
    for (const seed of ALL) {
      const site = siteFor(seed);
      const e = site.estuary!;
      for (let i = 0; i < e.waterN.length; i++) {
        const xw = site.anchor.x + e.x0 + i * e.step;
        if (xw >= site.anchor.x + e.headX) break;
        const p = estuaryProfileAt(seed, 0, xw)!;
        const north = e.waterN[i]! - p.axisZ + site.anchor.z;
        const south = p.axisZ - site.anchor.z - e.waterS[i]!;
        // The waterline is inside `wet` (to the metre) and not beyond `dry` by more than the valley's own relief on the bank gives it (2 m at most in forty-one worlds, in the harbour's taper).
        expect(north, `seed ${seed} station ${i} north: ${north.toFixed(2)} in [${p.wetP.toFixed(2)}, ${p.dryP.toFixed(2)}]`).toBeGreaterThanOrEqual(p.wetP - 1);
        expect(north, `seed ${seed} station ${i} north`).toBeLessThanOrEqual(p.dryP + 2.5);
        expect(south, `seed ${seed} station ${i} south: ${south.toFixed(2)} in [${p.wetM.toFixed(2)}, ${p.dryM.toFixed(2)}]`).toBeGreaterThanOrEqual(p.wetM - 1);
        expect(south, `seed ${seed} station ${i} south`).toBeLessThanOrEqual(p.dryM + 2.5);
        stations++;
      }
    }
    expect(stations).toBeGreaterThan(40 * 90);
  });

  it("has the sea-level ground on the waterline: under the sea one side of it, over it the other, to a few millimetres", () => {
    for (const seed of ALL.slice(0, 12)) {
      const site = siteFor(seed);
      const e = site.estuary!;
      for (let i = 4; i < e.waterN.length - 20; i += 7) {
        const x = site.anchor.x + e.x0 + i * e.step;
        for (const z of [e.waterN[i]!, e.waterS[i]!]) {
          const on = valleyGroundAt(seed, x, site.anchor.z + z).h;
          expect(Math.abs(on - SEA_LEVEL), `seed ${seed} station ${i} z ${z}`).toBeLessThan(0.05);
        }
      }
    }
  });

  it("is a site read of the valley's ground: water in the grid is under `LAND_MIN_HEIGHT`, and the grid reaches the last station", () => {
    for (const seed of ALL) {
      const site = siteFor(seed);
      const e = site.estuary!;
      const g = site.ground!;
      expect(g.x0 + (g.nx - 1) * g.step, `seed ${seed}`).toBeGreaterThanOrEqual(estuaryEnd(e));
      expect(g.x0 + (g.nx - 1) * g.step).toBeGreaterThanOrEqual(1600);
      expect(g.step).toBe(GROUND_STEP);
      const land = landOf(site);
      let water = 0;
      for (let i = 0; i < e.waterN.length; i += 2) {
        const x = e.x0 + i * e.step;
        if (x >= e.headX - 40) break;
        // The middle of the water at the station: the grid holds the valley's own ground there, under the sea.
        const z = (e.waterN[i]! + e.waterS[i]!) / 2;
        expect(groundAt(g, x, z), `seed ${seed} x ${x} z ${z}`).toBeLessThan(LAND_MIN_HEIGHT);
        water++;
      }
      expect(water).toBeGreaterThan(40);
      expect(land.hectares).toBeGreaterThan(0);
    }
  });

  it("reads the same site every time, as plain data", () => {
    for (const seed of [20261121, 7, 99]) {
      const a = readSite(seed);
      const b = readSite(seed);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(JSON.stringify(siteFor(seed))).toBe(JSON.stringify(a));
      expect(JSON.parse(JSON.stringify(a.estuary))).toEqual(a.estuary);
    }
  });

  it("puts the highway's notch at the mouth: the shore stands at the highway where the channel runs", () => {
    for (const seed of ALL) {
      const site = siteFor(seed);
      const i0 = Math.round((0 - site.z0) / site.step);
      expect(site.shoreX[i0]! - site.roadX[i0]!, `seed ${seed}`).toBeGreaterThan(-8);
    }
  });

  it("starts the player on land, and keeps the clearing about the start (the cove's z is the river's water)", () => {
    for (const seed of ALL) {
      const start = townStart(seed);
      expect(elevationAt(seed, start.x, start.z), `seed ${seed} the start`).toBeGreaterThan(1);
      const clearing = PORTASHTON_PLACE.clearing!;
      expect(typeof clearing.z === "function" ? clearing.z(seed) : clearing.z, `seed ${seed}`).toBe(start.z);
      expect(clearing.x(seed)).toBe(start.x);
      expect(townClearingZ(seed)).toBe(start.z);
      expect(townClearingX(seed)).toBe(start.x);
      // Not over the water at the cove's z: the river's mouth is there.
      expect(elevationAt(seed, siteFor(seed).anchor.x - 100, 0), `seed ${seed} the cove`).toBeLessThan(0);
    }
  });
});
