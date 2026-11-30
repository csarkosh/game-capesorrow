/**
 * The made ground on a river's estuary (`estuaryGround.ts`): the plane's weight is multiplied by `(1 - F) * D`, where `F` is the valley floor's window and `D` the dry window, so the
 * town's plane stands neither over the river's water, banks and channel nor on the valley's floor. The windows have exact, continuous derivatives; the full sample (every hook of the place, with the
 * engine's valley, pad, highway corridor and road inland) is under the sea over the estuary's water and the channel but where the plan's fill holds (and the engine's own road inland raises
 * its bench); the flats keep the valley's own ground.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COVE_Z, coastGround, inlandRoadAt, roadCorridorOverD, roadFrameAt, valleyGroundAt, valleyGroundOver, valleyPadOver } from "@csarkosh/engine/sim/olympic";
import { terrainVariant } from "@csarkosh/engine/sim/terrain";
import { DRY_BLEND, ESTUARY_D, ESTUARY_F, ESTUARY_WINDOW, FLOOR_FAR_FROM, FLOOR_FAR_TO, FLOOR_U_FROM, FLOOR_U_TO, estuaryGroundOf, estuaryWindowInto } from "../../src/sim/town/estuaryGround.js";
import { PLANE_FLAT, PLANE_HILL_BLEND } from "../../src/sim/town/estuaryPlane.js";
import { padsOf } from "../../src/sim/town/estuaryPads.js";
import { fillWindowD } from "../../src/sim/town/fill.js";
import { townGroundD } from "../../src/sim/town/ground.js";
import { shapeD } from "../../src/sim/town/place.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { estuaryEnd } from "../../src/sim/town/shore.js";
import { RAIL_REACH } from "../../src/sim/town/railGround.js";
import { railCenterX } from "../../src/sim/town/rail.js";
import { TRESTLE_RAMP, trestleNear } from "../../src/sim/town/railSpans.js";
import { SEEDS } from "../town/sites.js";

const ALL: readonly number[] = [...SEEDS, 2234311469];

/** A small deterministic stream of numbers in [0, 1) (the test's own). */
function lcg(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** The window's factor and partials at a world point, the frame (offset from the highway) as the coast has it. */
function windowAt(seed: number, x: number, z: number): { v: number; dx: number; dz: number } {
  const site = siteFor(seed);
  const g = estuaryGroundOf(site)!;
  const f = roadFrameAt(seed, x, z);
  estuaryWindowInto(g, x - site.anchor.x, z - site.anchor.z, f.u, f.uDz);
  return { v: ESTUARY_WINDOW.v, dx: ESTUARY_WINDOW.dx, dz: ESTUARY_WINDOW.dz };
}

describe("the estuary's windows", () => {
  it("have the exact gradient: the factor's partials are the finite difference of it, across the mouth, the banks, the floor and its foot", () => {
    const rnd = lcg(17);
    const H = 0.0002;
    let worst = 0;
    let slopeSeen = 0;
    for (const seed of [20261121, 7, 99, 424242, 31, 2234311469]) {
      const site = siteFor(seed);
      const e = site.estuary!;
      for (let k = 0; k < 400; k++) {
        // (Restated for the estuary plane: the valley window falls over `FLOOR_FAR_FROM` to `FLOOR_FAR_TO` beyond the farthest foot, and rises over `FLOOR_U_FROM` to `FLOOR_U_TO` inland of the highway.)
        const xf = k % 4 === 3 ? e.x0 + FLOOR_U_FROM + rnd() * (FLOOR_U_TO - FLOOR_U_FROM + 20) : e.x0 - 120 + rnd() * (estuaryEnd(e) - e.x0 + 100);
        const bank = rnd() < 0.5 ? 1 : -1;
        const i = Math.max(0, Math.min(e.waterN.length - 1, Math.floor((xf - e.x0) / e.step)));
        const edge = bank === 1 ? e.topN[i]! : -e.topS[i]!;
        const foot = bank === 1 ? e.footN[i]! : -e.footS[i]!;
        // Across the bank's top and the dry blend, across the valley window's fall beyond the farthest foot, across its rise by the highway, and anywhere between.
        void foot;
        const d = k % 4 === 0 ? edge - 6 + rnd() * (DRY_BLEND + 12) : k % 4 === 1 ? estuaryGroundOf(site)!.footMax + FLOOR_FAR_FROM - 10 + rnd() * (FLOOR_FAR_TO - FLOOR_FAR_FROM + 20) : rnd() * (estuaryGroundOf(site)!.footMax + 100);
        const x = site.anchor.x + xf;
        const z = site.anchor.z + bank * d;
        const w = windowAt(seed, x, z);
        const fdx = (windowAt(seed, x + H, z).v - windowAt(seed, x - H, z).v) / (2 * H);
        const fdz = (windowAt(seed, x, z + H).v - windowAt(seed, x, z - H).v) / (2 * H);
        worst = Math.max(worst, Math.abs(w.dx - fdx), Math.abs(w.dz - fdz));
        if (Math.abs(w.dx) > 1e-4 || Math.abs(w.dz) > 1e-4) slopeSeen++;
        expect(w.dx, `seed ${seed} at ${xf.toFixed(2)}, ${bank * d}`).toBeCloseTo(fdx, 5);
        expect(w.dz, `seed ${seed} at ${xf.toFixed(2)}, ${bank * d}`).toBeCloseTo(fdz, 5);
        expect(w.v).toBeGreaterThanOrEqual(0);
        expect(w.v).toBeLessThanOrEqual(1);
      }
    }
    // The points do reach the windows' slopes.
    expect(slopeSeen).toBeGreaterThan(300);
    expect(worst).toBeLessThan(1e-5);
  });

  it("are continuous: no step between points 0.25 m apart anywhere across the mouth, along the banks and over the floor's edge", () => {
    let worst = 0;
    for (const seed of [20261121, 7, 99]) {
      const site = siteFor(seed);
      const e = site.estuary!;
      for (let xf = e.x0 - 140; xf < e.x0 + 700; xf += 7) {
        for (let d = -400; d < 700; d += 0.25) {
          const a = windowAt(seed, site.anchor.x + xf, site.anchor.z + d);
          const b = windowAt(seed, site.anchor.x + xf, site.anchor.z + d + 0.25);
          worst = Math.max(worst, Math.abs(b.v - a.v - 0.125 * (a.dz + b.dz)));
        }
      }
    }
    expect(worst).toBeLessThan(2e-4);
  });

  it("shut the plane over the water, the banks and the channel through the beach (0), and on the floor inland of the highway (0), and leave the open coast alone (1)", () => {
    for (const seed of ALL) {
      const site = siteFor(seed);
      const e = site.estuary!;
      const g = estuaryGroundOf(site)!;
      expect(g.footMax).toBeGreaterThan(300);
      for (let i = 2; i < e.waterN.length - 12; i += 5) {
        const xf = e.x0 + i * e.step;
        // On the water, and the bank's top: no plane.
        for (const z of [(e.waterN[i]! + e.waterS[i]!) / 2, e.waterN[i]! + 2, e.waterS[i]! - 2]) expect(windowAt(seed, site.anchor.x + xf, site.anchor.z + z).v, `seed ${seed} station ${i} z ${z}`).toBe(0);
        // Beyond the dry blend and far inland of the highway in the valley (on the flats and on the hill to the farthest foot): the valley window has the coast's plane's weight at 0.
        if (xf > FLOOR_U_TO + 60) {
          const z = e.topN[i]! + DRY_BLEND + 40;
          if (z < g.footMax) expect(windowAt(seed, site.anchor.x + xf, site.anchor.z + z).v, `seed ${seed} station ${i} flats`).toBe(0);
        }
      }
      // Seaward of the narrows, the channel: 0 within the channel's reach and its bank; the open beach beyond (north and south of the cove) 1.
      for (const x of [-400, -250, -150]) {
        expect(windowAt(seed, site.anchor.x + x, site.anchor.z + 0).v, `seed ${seed} the channel at ${x}`).toBe(0);
        expect(windowAt(seed, site.anchor.x + x, site.anchor.z + 80).v, `seed ${seed} the channel's bank at ${x}`).toBe(0);
        expect(windowAt(seed, site.anchor.x + x, site.anchor.z + 300).v, `seed ${seed} the open beach at ${x}`).toBe(1);
        expect(windowAt(seed, site.anchor.x + x, site.anchor.z - 300).v, `seed ${seed} the open beach at ${x}`).toBe(1);
      }
      // On the hill beyond the valley's window (the farthest foot and `FLOOR_FAR_TO`), and the open coast far up and down it: 1.
      expect(windowAt(seed, site.anchor.x + 300, site.anchor.z + g.footMax + FLOOR_FAR_TO).v).toBe(1);
      expect(windowAt(seed, site.anchor.x + 300, site.anchor.z - g.footMax - FLOOR_FAR_TO).v).toBe(1);
      expect(windowAt(seed, site.anchor.x + 300, site.anchor.z + 4000).v).toBe(1);
    }
  });
});

describe("the made ground on the estuary", () => {
  it("keeps the valley's own ground beyond the estuary plane's band: the town's ground is the base itself on the other bank (but where a pad stands) and on the hill beyond the road's, whatever the plan's cover", () => {
    let checked = 0;
    for (const seed of ALL.slice(0, 12)) {
      const site = siteFor(seed);
      const e = site.estuary!;
      const pads = padsOf(seed, planFor(seed), site);
      for (let i = 8; i < e.waterN.length - 30; i += 3) {
        const xf = e.x0 + i * e.step;
        if (xf < FLOOR_U_TO + 80) continue;
        for (const bank of [1, -1] as const) {
          const top = bank === 1 ? e.topN[i]! : -e.topS[i]!;
          const foot = bank === 1 ? e.footN[i]! : -e.footS[i]!;
          // (Restated for the estuary plane: on the road's bank the plane stands from the water to the road's hill beyond its level strip; the hill's own is the valley's. The other bank is the valley's, but where a pad stands.)
          const roadBank = bank === e.road.side;
          const r = inlandRoadAt(seed, 0, site.anchor.x + xf);
          const rd = r === null ? 0 : (r.centreZ - COVE_Z - e.axisZ) * e.road.side;
          const ds = roadBank ? [rd + PLANE_FLAT + PLANE_HILL_BLEND + 6] : [top + DRY_BLEND + 30, (top + foot) / 2];
          for (const d of ds) {
            if (d > foot - FLOOR_FAR_FROM - 30 && !roadBank) continue;
            const x = site.anchor.x + xf;
            const z = site.anchor.z + bank * d;
            if (pads.some((p) => xf > p.box.x0 && xf < p.box.x1 && bank * d > p.box.z0 && bank * d < p.box.z1)) continue;
            const c = coastGround(seed, x, z);
            const base = valleyGroundOver(seed, x, z, c.u, c.uDz, c.ground);
            expect(townGroundD(seed, x, z, c.u, c.uDz, base), `seed ${seed} at ${xf}, ${bank * d}`).toBe(base);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("stands nowhere over estuary water, the channel or the beach's channel with the town's own stages: the staged ground there is under the sea unless the plan's fill holds", () => {
    // The stages in the engine's order, but the road inland (the engine's own last stage): the coast, the valley, the place, the pad, the highway's corridor.
    const staged = (seed: number, x: number, z: number): number => {
      const c = coastGround(seed, x, z);
      const v = valleyGroundOver(seed, x, z, c.u, c.uDz, c.ground);
      return roadCorridorOverD(seed, z, c.u, c.uDz, valleyPadOver(seed, x, z, shapeD(seed, x, z, c.u, c.uDz, v))).h;
    };
    const sample = (terrainVariant("olympic") as NonNullable<ReturnType<typeof terrainVariant>>).sample as (seed: number, x: number, z: number) => { h: number };
    let checked = 0;
    let raisedByRoad = 0;
    for (const seed of ALL) {
      const site = siteFor(seed);
      const plan = planFor(seed);
      const e = site.estuary!;
      const roadZ = (i: number): number => e.road.z[Math.max(0, Math.min(e.road.z.length - 1, i))]!;
      for (let xf = e.x0 - 460; xf <= e.x0 + 1700; xf += 6) {
        const i = Math.max(0, Math.min(e.waterN.length - 1, Math.floor((xf - e.x0) / 16)));
        for (let z = -300; z <= 300; z += 6) {
          const x = site.anchor.x + xf;
          const zw = site.anchor.z + z;
          // The estuary's water between its waterlines, and the channel through the beach where the valley's ground is under the sea.
          if (xf < e.x0 ? Math.abs(z) >= 75 : z >= e.waterN[i]! || z <= e.waterS[i]!) continue;
          if (valleyGroundAt(seed, x, zw).h >= 0) continue;
          if (plan.fill.length > 0 && fillWindowD(plan.fill, xf, z).v > 0.001) continue;
          // The railroad's bed fades into its trestle over `TRESTLE_RAMP`, and the span's ends are found on a 4 m scan: within the bed's reach of the line there, the bank of the bed's ramp may stand a few centimetres over water that is a few metres from the span.
          if (Math.abs(x - railCenterX(seed, zw)) < RAIL_REACH && trestleNear(seed, zw - TRESTLE_RAMP - 4, zw + TRESTLE_RAMP + 4)) continue;
          checked++;
          expect(staged(seed, x, zw), `seed ${seed} at ${xf}, ${z}`).toBeLessThan(0);
          // Two engine stages of its own are laid over all of it: the road inland (a bench raised into the water's margin, near its centre) and the beach's own relief (the place asks the engine for it: up to 35 cm, only where the ground is within 0.85 m under the sea).
          if (sample(seed, x, zw).h >= 0) {
            const byRoad = xf >= e.x0 && Math.abs(z - roadZ(i)) < 40;
            const byBeach = valleyGroundAt(seed, x, zw).h > -0.9;
            if (byRoad) raisedByRoad++;
            expect(byRoad || byBeach, `seed ${seed} at ${xf}, ${z} is over the sea, not by the road inland and not on the beach's relief`).toBe(true);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(40 * 8000);
    process.stderr.write(`estuary water: ${checked} points over ${ALL.length} seeds, ${raisedByRoad} of them raised by the engine's road inland's bench (the rest, if any, by the beach's relief)\n`);
    expect(raisedByRoad / checked).toBeLessThan(0.01);
  });
});
