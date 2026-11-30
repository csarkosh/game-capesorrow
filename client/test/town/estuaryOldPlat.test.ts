/**
 * The old layout on a river's estuary, with its blocks not yet moved to the banks: it still plans, with nothing in the water. The old plat's quay window keeps `MOUTH_CLEAR` (105 m) from the
 * axis; no block stands on the estuary's water or the channel, so no lot has more than 2 percent of its area on it (the plan's rule Z14: unless it is on piles, and no lot is); no fill comes within 75 m of
 * the axis; the town's own track and its mill and terminal stand on its bank and never cross the mouth.
 */
import { describe, expect, it } from "vitest";
import { contains } from "../../src/sim/town/geom.js";
import { fillWindowD } from "../../src/sim/town/fill.js";
import { inChannel, inEstuaryWater, onEstuaryWater } from "../../src/sim/town/land.js";
import { MOUTH_CLEAR } from "../../src/sim/town/port/layout.js";
import { SEEDS, townFor } from "./sites.js";

const ALL: readonly number[] = [...SEEDS, 2234311469];

describe("the old layout on the estuary", () => {
  it("keeps its quay window clear of the mouth: the quay's line, every old block and every fill stay out of |z| < 105 and the fill out of 75 m of the axis", () => {
    for (const seed of ALL) {
      const { site, plan } = townFor(seed);
      const axis = site.estuary!.axisZ;
      const zs = [plan.quay.a.z, plan.quay.b.z];
      // The quay's line is on one bank: both ends beyond the clear stretch, on the same side.
      expect(Math.min(...zs.map((z) => Math.abs(z - axis))), `seed ${seed} quay`).toBeGreaterThanOrEqual(MOUTH_CLEAR - 8);
      expect(Math.sign(zs[0]! - axis), `seed ${seed} quay`).toBe(Math.sign(zs[1]! - axis));
      for (const b of plan.blocks) if (b.plat === "old") for (const p of b.polygon) expect(Math.abs(p.z - axis), `seed ${seed} old block ${b.id}`).toBeGreaterThan(MOUTH_CLEAR - 8);
      // No fill within 75 m of the axis: its window answers 0 across the channel and the first of the water.
      for (let x = -460; x <= 700; x += 6) for (let z = -75; z <= 75; z += 5) expect(fillWindowD(plan.fill, x, axis + z).v, `seed ${seed} fill at ${x}, ${z}`).toBe(0);
    }
  });

  it("puts nothing on the water: no block touches the estuary's water or the channel, and no lot has more than 2 percent of its area on them (Z14)", () => {
    let lots = 0;
    for (const seed of ALL) {
      const { site, plan } = townFor(seed);
      for (const b of plan.blocks) expect(onEstuaryWater(site, b.polygon), `seed ${seed} block ${b.id}`).toBe(false);
      for (const lot of plan.lots) {
        const poly = lot.polygon;
        let x0 = Infinity;
        let x1 = -Infinity;
        let z0 = Infinity;
        let z1 = -Infinity;
        for (const p of poly) {
          x0 = Math.min(x0, p.x);
          x1 = Math.max(x1, p.x);
          z0 = Math.min(z0, p.z);
          z1 = Math.max(z1, p.z);
        }
        let n = 0;
        let wet = 0;
        for (let x = x0 + 1; x < x1; x += 2) {
          for (let z = z0 + 1; z < z1; z += 2) {
            if (!contains(poly, { x, z })) continue;
            n++;
            if (inEstuaryWater(site, { x, z }) || inChannel(site, { x, z })) wet++;
          }
        }
        expect(n === 0 ? 0 : wet / n, `seed ${seed} lot ${lot.id}`).toBeLessThanOrEqual(0.02);
        lots++;
      }
    }
    expect(lots).toBeGreaterThan(40 * 150);
  });

  it("keeps the town's own track, its mill and its terminal on its bank, off the water, and plans a town of its own on every seed", () => {
    for (const seed of ALL) {
      const { site, plan } = townFor(seed);
      const axis = site.estuary!.axisZ;
      const side = Math.sign(plan.quay.a.z - axis);
      for (const sp of plan.rail.spurs) {
        for (const p of sp.points) {
          expect(inEstuaryWater(site, p) || inChannel(site, p), `seed ${seed} spur at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(false);
          expect(Math.sign(p.z - axis), `seed ${seed} spur`).toBe(side);
        }
      }
      const roles = plan.landmarks.map((l) => l.role);
      for (const role of ["municipal building", "hotel", "hospital", "high school", "church", "mill"] as const) expect(roles, `seed ${seed}`).toContain(role);
      expect(plan.blocks.length, `seed ${seed}`).toBeGreaterThan(10);
      expect(plan.buildings.length, `seed ${seed}`).toBeGreaterThan(100);
    }
  });

  it("reports what the town is on each seed (blocks, buildings, houses) when ESTUARY_OLD_PLAT_LOG is set", () => {
    if (process.env.ESTUARY_OLD_PLAT_LOG === undefined) return;
    for (const seed of ALL) {
      const { plan } = townFor(seed);
      process.stderr.write(`${seed}\t${plan.blocks.length}\t${plan.buildings.length}\t${plan.buildings.filter((b) => b.kind === "house").length}\n`);
    }
  });
});
