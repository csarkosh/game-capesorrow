import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { FENCE_HALF, fencePanels, isFenceBox, knockablesFor, knockablesOf } from "../../src/sim/town/knockables.js";
import { carPropSolids, propSolids } from "../../src/sim/town/propSolid.js";
import type { Fence } from "../../src/sim/town/types.js";
import { WORLD_SEEDS, planFor, siteFor } from "./world.js";

const fence = (kind: Fence["kind"], len: number, gate: Fence["gate"] = null, ax = 10, az = 20): Fence => ({ id: 0, lot: 0, kind, ax, az, bx: ax + len, bz: az, wear: 0, paint: 0, seed: 1, gate });
/** The mesh's division (`fenceGeometry.ts`, `panelsOf`, which is private): the same arithmetic, with its `Math.hypot`. */
const panelsOf = (f: Fence, len: number): number => Math.max(1, Math.round(len / (f.kind === "wire" || f.kind === "chain" ? 3 : 2.4)));
const near = (x: number): unknown => expect.closeTo(x, 9);

describe("a run of fence in panels", () => {
  it("cuts a 7.2 m picket run into three panels of 2.4 m, and a 7 m chain run into two of 3.5 m", () => {
    const a = fencePanels(fence("picket", 7.2));
    expect(a.map((p) => p.cx)).toEqual([11.2, 13.6, 16].map(near));
    for (const p of a) expect([p.hu, p.hv, p.ux, p.uz, p.cz]).toEqual([near(1.2), FENCE_HALF, 1, 0, 20]);
    const b = fencePanels(fence("chain", 7));
    expect(b.map((p) => p.hu)).toEqual([near(1.75), near(1.75)]);
    expect(b.map((p) => p.cx)).toEqual([near(11.75), near(15.25)]);
  });

  it("leaves out the panel whose middle is in a gate's gap, and has none for a run under half a metre", () => {
    const g = fencePanels(fence("picket", 7.2, { at: 3.6, width: 1.2, open: 0 }));
    expect(g.map((p) => p.cx)).toEqual([near(11.2), near(16)]);
    expect(fencePanels(fence("board", 0.4))).toEqual([]);
    expect(fencePanels(fence("wire", 0.6)).length).toBe(1);
  });

  it("divides every fence of the test seeds as the mesh does, and lists the panels last, after every id the list had before", () => {
    for (const seed of WORLD_SEEDS) {
      const plan = planFor(seed);
      const { anchor } = siteFor(seed);
      let total = 0;
      for (const f of plan.props.fences) {
        const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
        const ps = fencePanels(f);
        if (len < 0.5) {
          expect(ps.length).toBe(0);
          continue;
        }
        const n = panelsOf(f, len);
        for (const p of ps) expect(p.hu).toBeCloseTo(len / n / 2, 9);
        if (f.gate === null) expect(ps.length).toBe(n);
        total += ps.length;
      }
      const list = knockablesFor(seed).list;
      expect(list.filter((k) => k.kind === "fence").length).toBe(total);
      expect(total).toBeGreaterThan(20);
      const first = list.findIndex((k) => k.kind === "fence");
      expect(first).toBe(list.length - total);
      list.forEach((k, i) => expect(k.id).toBe(i));
      const without = knockablesOf({ ...plan, props: { ...plan.props, fences: [] } }, anchor);
      expect(without.length).toBe(first);
      expect(list.slice(0, first).map((k) => [k.kind, k.x, k.z])).toEqual(without.map((k) => [k.kind, k.x, k.z]));
      console.log(`seed ${seed}: ${total} fence panels, ${plan.props.solids.filter((b) => isFenceBox(b, plan.props.fences)).length} fence solids of ${plan.props.solids.length}`);
    }
  }, timeLimit(120_000));

  it("claims, as a fence's, the solids the fences stage wrote for fences and none of the vehicles' or dumpsters'", () => {
    for (const seed of WORLD_SEEDS) {
      const plan = planFor(seed);
      const claimed = plan.props.solids.filter((b) => isFenceBox(b, plan.props.fences));
      // One box for each 2.4 m step of each run, but a box that overlaps one a run laid before (a corner, or the same lot line fenced by two lots) is dropped.
      let steps = 0;
      for (const f of plan.props.fences) steps += Math.ceil((Math.hypot(f.bx - f.ax, f.bz - f.az) - 0.01) / 2.4);
      expect(claimed.length).toBeGreaterThan(20);
      expect(claimed.length).toBeLessThanOrEqual(steps);
      // (Restated for the estuary: its lots share more lines, so more boxes overlap one a run laid before and are dropped: 44.6 to 48 percent of the steps in the three worlds, where 50 was the bound.)
      expect(claimed.length).toBeGreaterThan(steps * 0.4);
      // No solid of a fence's width is left unclaimed.
      expect(plan.props.solids.filter((b) => Math.abs(b.hv - FENCE_HALF) < 1e-9 && !isFenceBox(b, plan.props.fences)).length).toBe(0);
      // A walker's grid holds every one; a car's, none of them.
      expect(propSolids(seed).rects.length / 6 - carPropSolids(seed).rects.length / 6).toBeGreaterThanOrEqual(claimed.length);
      for (const v of plan.props.vehicles) expect(isFenceBox({ cx: v.x, cz: v.z, ux: v.hx, uz: v.hz, hu: v.length / 2, hv: v.width / 2 }, plan.props.fences)).toBe(false);
      for (const b of plan.props.bins) if (b.kind === "dumpster") expect(isFenceBox({ cx: b.x, cz: b.z, ux: b.hx, uz: b.hz, hu: 1.2, hv: 0.9 }, plan.props.fences)).toBe(false);
      expect(plan.props.solids.length - claimed.length).toBeGreaterThan(50);
    }
  }, timeLimit(120_000));
});
