/**
 * The road inland's junctions on the estuary plane: no junction leg of the plan climbs more than 8 percent (the walked ground along the leg, from its origin over its mouth), and the junction where the road leaves the
 * coast highway at the bridge's end is driven without a step (the walked ground has no jump along the road's first 120 m and across the highway's bed). Over a spread of the estuaries the tests use.
 */
import { describe, expect, it } from "vitest";
import { COVE_Z, inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import "../../src/terrain.js";
import { walkGround } from "../../src/sim/car/start.js";
import { AT, estuaryGroundOf, lineInto } from "../../src/sim/town/estuaryGround.js";
import { townFor } from "./sites.js";
import { ALL_SEEDS } from "./estuaryZones.js";

/** Every third of the 41 estuaries, and the played one. */
const SEEDS: readonly number[] = [20261121, ...ALL_SEEDS.filter((_, i) => i % 3 === 1)];

describe("the junctions of the road inland", () => {
  it("climb no more than 8 percent along any leg of a junction on the plane: the walked ground from the leg's origin out over its mouth", () => {
    let legs = 0;
    let worst = 0;
    for (const seed of SEEDS) {
      const { plan, site } = townFor(seed);
      const ground = walkGround(seed);
      const est = site.estuary!;
      const g = estuaryGroundOf(site)!;
      for (const j of plan.junctions) {
        if (j.kind === "alley" || j.kind === "road end" || j.kind === "stair" || j.kind === "rail") continue;
        // The junctions the estuary plane grades: on the road's bank between the water's edge and the road's level strip (beyond the road the ground is the valley's own, which the plan's rules allow up to 14 percent).
        const r = inlandRoadAt(seed, 0, site.anchor.x + j.x);
        if (r === null) continue;
        const d = (j.z - est.axisZ) * est.road.side;
        const rd = (r.centreZ - COVE_Z - est.axisZ) * est.road.side;
        lineInto(g, est.road.side > 0 ? g.waterN : g.waterS, j.x);
        if (d < AT.v + 8 || d > rd + 12) continue;
        for (const l of j.legs) {
          if (l.engine) continue;
          const len = Math.min(l.mouth, 14);
          if (len < 4) continue;
          // The leg is on the plane along its whole length: a leg that leaves the road's level strip (a street that climbs the valley's side from the road, which the plan's rules allow up to the hill's own grade, or runs on over a ravine of a world whose cove has one) is the hill's, as a junction beyond the road is.
          const dEnd = (l.z + l.dz * len - est.axisZ) * est.road.side;
          if (dEnd > rd + 12 || dEnd < AT.v + 8) continue;
          const x0 = site.anchor.x + l.x;
          const z0 = site.anchor.z + l.z;
          const h0 = ground.heightAt(x0, z0);
          const h1 = ground.heightAt(x0 + l.dx * len, z0 + l.dz * len);
          const grade = Math.abs(h1 - h0) / len;
          worst = Math.max(worst, grade);
          legs++;
          expect(grade, `seed ${seed} junction ${j.id} leg on street ${l.street}`).toBeLessThanOrEqual(0.08);
        }
      }
    }
    expect(legs).toBeGreaterThan(100);
    process.stderr.write(`junction legs: ${legs} over ${SEEDS.length} worlds, steepest ${(worst * 100).toFixed(2)} percent\n`);
  }, 600_000);

  it("is driven without a step where the road leaves the highway at the bridge's end: the walked ground along the road's first 128 m and across the highway's bed, no vertical jump (the change of one 25 cm step to the next under 6 cm)", () => {
    // (The engine's corridor eases the embankment down from the bed's edge with a quintic, whose curvature is 3 to 5 cm from one 25 cm step to the next at its worst: a step is a jump where it differs from the one before by more.)
    let worst = 0;
    let slope = 0;
    for (const seed of SEEDS) {
      const { site } = townFor(seed);
      const ground = walkGround(seed);
      const est = site.estuary!;
      for (let k = -4; k <= 4; k++) {
        const x0 = site.anchor.x + est.road.startX - 4;
        let last = Number.NaN;
        let lastStep = Number.NaN;
        for (let s = 0; s <= 128; s += 0.25) {
          const x = x0 + s;
          const r = inlandRoadAt(seed, 0, x + 0.01) ?? inlandRoadAt(seed, 0, site.anchor.x + est.road.startX + 0.01)!;
          const h = ground.heightAt(x, r.centreZ + k * 0.9);
          if (!Number.isNaN(last)) {
            const step = h - last;
            slope = Math.max(slope, Math.abs(step));
            if (!Number.isNaN(lastStep)) {
              worst = Math.max(worst, Math.abs(step - lastStep));
              expect(Math.abs(step - lastStep), `seed ${seed} lane ${k} at ${s} m`).toBeLessThan(0.06);
            }
            lastStep = step;
          }
          last = h;
        }
      }
    }
    process.stderr.write(`walked ground along the road's first 128 m: steepest step over 0.25 m ${(slope * 100).toFixed(2)} cm, worst change from one step to the next ${(worst * 100).toFixed(2)} cm\n`);
  }, 600_000);
});
