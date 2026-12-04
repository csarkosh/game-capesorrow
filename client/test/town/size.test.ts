import { describe, expect, it } from "vitest";
import { planTown } from "../../src/sim/town/plan.js";
import { SEEDS, realSite, townFor } from "./sites.js";

describe("the large port's size and speed", () => {
  it("has 20 to 65 blocks (the history's budget is 28 to 55 for the company's plat, with the downtown's ten blocks laid on the waterfront on top of it) and 150 to 440 buildings outside the downtown, outlying ones included, over forty world seeds (the downtown's own are about 190 more: the main city's waterfront is dense, and the caps count what stands outside it)", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const inDowntown = plan.buildings.filter((b) => b.lot >= 0 && plan.downtown.includes(plan.lots[b.lot]!.block)).length;
      expect(plan.counts.blocks, `seed ${seed}`).toBeGreaterThanOrEqual(20);
      expect(plan.counts.blocks, `seed ${seed}`).toBeLessThanOrEqual(65);
      expect(plan.counts.buildings, `seed ${seed}`).toBeGreaterThanOrEqual(150);
      expect(plan.counts.buildings - inDowntown, `seed ${seed}`).toBeLessThanOrEqual(440);
      expect(plan.counts.open + plan.counts.vacant + plan.counts.ruin).toBe(plan.counts.buildings);
    }
  });

  it("uses the real dimensions: blocks, rights of way, alleys, lots", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      for (const p of plan.plats) {
        const lo = Math.min(p.block.along, p.block.across);
        const hi = Math.max(p.block.along, p.block.across);
        // The waterfront plat's block is 65 m deep at most (row 0 is 55 to 65 m: shops along the quay's front street, double-loaded); the company's keeps the open coast's 76 m and more.
        expect(lo, `${seed} ${p.id}`).toBeGreaterThanOrEqual(p.id === "old" ? 52 : 76);
        expect(lo).toBeLessThanOrEqual(115);
        // The waterfront plat's columns are 72 to 104 m between cross streets' centres (86.4 to 90 m of block over the 41 seeds); the company's are the open coast's.
        expect(hi).toBeGreaterThanOrEqual(p.id === "old" ? 86 : 90);
        expect(hi).toBeLessThanOrEqual(141);
        expect([14, 15, 16]).toContain(p.streetWidth);
        expect(p.alley === null || p.alley === 4).toBe(true);
      }
      for (const s of plan.streets) {
        if (s.kind === "alley") expect(s.width).toBe(4);
        if (s.kind === "street") expect([14, 15, 16]).toContain(s.width);
      }
      // Commercial lots are 7.5 to 15 m wide: no core lot wider along its street than 15 m or so, but for the reserved ones.
      for (const b of plan.buildings) {
        if (b.lot < 0 || plan.lots[b.lot]!.district !== "core" || plan.lots[b.lot]!.role !== null) continue;
        // A shop's frontage is its narrow side: 15 m at most.
        const narrow = Math.min(b.halfAlong, b.halfAcross) * 2;
        expect(narrow, `seed ${seed} ${b.kind}`).toBeLessThanOrEqual(15.5);
      }
    }
  });

  it("draws every street at its true width: roadways of 7.5 to 9 m in rights of way of 14 to 16 m, the main street's 11 or 12 m between sidewalks of 3.5 or 4, the avenue's 12 m, alleys of 4 m, and nothing wider than the highway's bed by more than a lane's margin", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      for (const s of plan.streets) {
        // Roadway, two sidewalks and the verges that are left fit the right of way.
        expect(s.roadway + 2 * s.walk, `seed ${seed} street ${s.id} ${s.kind}`).toBeLessThanOrEqual(s.width + 1e-9);
        if (s.kind === "street") {
          expect(s.roadway).toBeGreaterThanOrEqual(7.5);
          expect(s.roadway).toBeLessThanOrEqual(9);
          expect(s.walk).toBeGreaterThanOrEqual(1.5);
          expect(s.walk).toBeLessThanOrEqual(3.5);
        }
        if (s.kind === "main") {
          expect([11, 12]).toContain(s.roadway);
          expect([3.5, 4]).toContain(s.walk);
        }
        if (s.kind === "avenue") {
          expect(s.roadway).toBe(12);
          expect(s.width).toBe(20);
        }
        if (s.kind === "alley") {
          expect(s.width).toBe(4);
          expect(s.walk).toBe(0);
        }
        if (s.kind !== "highway" && s.kind !== "rail" && s.kind !== "wharf") expect(s.roadway, `seed ${seed} ${s.kind}`).toBeLessThanOrEqual(12);
      }
    }
  });

  // The estuary town's plan takes about 0.13 s at the median and 0.24 s at the worst of the 40 worlds on a quiet machine (it was 0.3 and 0.85 s before `trim` and the spur's smoothing were made quicker), and 1.7 to 1.9 s at the worst on the cloud
  // runner before that, 0.63 s after. The bound is the loaded runner's: the worst of the 40 plans under 1,000 ms.
  it("is made in about 0.13 s at the median and 0.24 s at the worst of 40 worlds on a quiet machine (asserted under 1,000 ms at the worst, for a loaded runner) and reports the real figure", () => {
    const times: number[] = [];
    planTown(realSite(1), "port"); // warm up
    for (const seed of SEEDS) {
      const site = realSite(seed);
      // The faster of two runs: one stall of a shared runner is not the plan's cost, and a plan that is slower is slower both times.
      let best = Infinity;
      for (let run = 0; run < 2; run++) {
        const t0 = performance.now();
        planTown(site, "port");
        best = Math.min(best, performance.now() - t0);
      }
      times.push(best);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)]!;
    const max = times[times.length - 1]!;
    console.log(`planTown, 40 seeds: median ${median.toFixed(1)} ms, max ${max.toFixed(1)} ms`);
    expect(max).toBeLessThan(1000);
  });
});
