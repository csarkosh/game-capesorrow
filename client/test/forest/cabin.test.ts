/**
 * The cabin's plan (`sim/forest/cabin.ts`) over 40 cabins of world 20261121 found by scanning cells: null where the cell is not a cabin, frames exact, piers meeting the ground at every corner, the sizes by variant,
 * all four variants and all three door states, and the same plan twice.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { CABIN_DEPTH, CABIN_WIDTH, cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";
import { KIND_CABIN } from "../../src/sim/forest/kinds.js";
import { PLACE_KIND, forestPlace } from "../../src/sim/forest/record.js";

const SEED = 20261121;

/** Cells i 0..39, j -40..39 scanned: every cabin found, then `count` of them spread evenly (the variant follows the cell, so a run of neighbours would miss some). */
function scan(count: number): { cabins: { i: number; j: number; plan: CabinPlan }[]; nonCabin: { i: number; j: number }[] } {
  const all: { i: number; j: number; plan: CabinPlan }[] = [];
  const nonCabin: { i: number; j: number }[] = [];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const plan = cabinPlan(SEED, i, j);
      if (plan !== null) all.push({ i, j, plan });
      else if (nonCabin.length < 40 && (i + j) % 7 === 0) nonCabin.push({ i, j });
    }
  }
  const cabins: { i: number; j: number; plan: CabinPlan }[] = [];
  for (let k = 0; k < count && all.length >= count; k++) cabins.push(all[Math.floor((k * all.length) / count)] as { i: number; j: number; plan: CabinPlan });
  return { cabins, nonCabin };
}

describe("the cabin's plan", () => {
  const { cabins, nonCabin } = scan(40);

  it("is null where the cell holds no cabin (a camp, a lookout, nothing)", () => {
    expect(nonCabin.length).toBeGreaterThan(10);
    let camps = 0;
    for (const c of nonCabin) {
      expect(cabinPlan(SEED, c.i, c.j)).toBeNull();
      const s = forestPlace(SEED, c.i, c.j);
      expect(PLACE_KIND[s]).not.toBe(KIND_CABIN);
      if (PLACE_KIND[s] === 2) camps++;
    }
    expect(camps).toBeGreaterThan(0);
  }, 120_000);

  it("finds forty cabins", () => {
    expect(cabins.length).toBe(40);
  }, 120_000);

  it("has a unit front direction, a floor over every pier and piers that reach the ground", () => {
    for (const { plan: p } of cabins) {
      expect(Math.abs(p.fx * p.fx + p.fz * p.fz - 1)).toBeLessThan(1e-12);
      expect(p.piers.length).toBeGreaterThanOrEqual(6);
      for (const q of p.piers) {
        expect(q.ground).toBeLessThanOrEqual(p.floor - 0.15);
        expect(q.ground).toBeGreaterThanOrEqual(p.floor - 0.35 - 0.22 * 8 - 0.5);
        // The ground read again is the ground the plan holds.
        const x = p.x - p.fz * q.s + p.fx * q.f;
        const z = p.z + p.fx * q.s + p.fz * q.f;
        expect(elevationSampleAt(SEED, x, z).h).toBe(q.ground);
      }
      // The highest pier is 0.35 under the floor.
      const high = Math.max(...p.piers.map((q) => q.ground));
      expect(p.floor - high).toBeCloseTo(0.35, 9);
    }
  }, 120_000);

  it("has the sizes of its variant", () => {
    for (const { plan: p } of cabins) {
      expect(p.width).toBe(CABIN_WIDTH[p.variant]);
      expect(p.depth).toBe(CABIN_DEPTH[p.variant]);
      expect(p.porch).toBe(p.variant === 0 || p.variant === 2);
      expect(p.roof).toBe(p.variant === 2 ? 1 : 0);
      expect(p.eave).toBe(p.variant === 1 ? 2.0 : 2.2);
      expect(p.ridge).toBeCloseTo(p.eave + 0.3 * p.width, 12);
      expect(p.sag).toBeGreaterThanOrEqual(0);
      expect(p.sag).toBeLessThanOrEqual(0.25);
      expect([-1, 1]).toContain(p.windowSide);
      expect(p.panes).toBeGreaterThanOrEqual(0);
      expect(p.panes).toBeLessThan(16);
    }
    expect([...CABIN_WIDTH]).toEqual([4.2, 3.6, 4.8, 4.2]);
    expect([...CABIN_DEPTH]).toEqual([5.4, 4.8, 6.0, 4.2]);
  }, 120_000);

  it("spaces its piers by 1.8 m or less along each side of the footprint", () => {
    for (const { plan: p } of cabins) {
      const fs = p.piers.map((q) => q.f);
      const ss = p.piers.map((q) => q.s);
      const f0 = Math.min(...fs);
      const f1 = Math.max(...fs);
      const s1 = Math.max(...ss);
      const run = (xs: number[]): void => {
        xs.sort((a, b) => a - b);
        expect(xs.length).toBeGreaterThanOrEqual(2);
        for (let k = 1; k < xs.length; k++) expect((xs[k] as number) - (xs[k - 1] as number)).toBeLessThanOrEqual(1.8 + 1e-9);
      };
      run(p.piers.filter((q) => q.f === f0).map((q) => q.s));
      run(p.piers.filter((q) => q.f === f1).map((q) => q.s));
      run(p.piers.filter((q) => q.s === s1).map((q) => q.f));
      run(p.piers.filter((q) => q.s === -s1).map((q) => q.f));
    }
  }, 120_000);

  it("shows all four variants and all three door states, and two cells of one variant differ in the hash's fields", () => {
    expect(new Set(cabins.map((c) => c.plan.variant)).size).toBe(4);
    expect(new Set(cabins.map((c) => c.plan.door)).size).toBe(3);
    const fields = (p: CabinPlan): string => [p.door, p.windowSide, p.panes, p.boarded, p.sag, p.stovepipe, p.woodpile, p.chair, p.barrel].join(",");
    for (let v = 0; v < 4; v++) {
      const same = cabins.filter((c) => c.plan.variant === v);
      expect(same.length).toBeGreaterThanOrEqual(2);
      expect(fields((same[0] as { plan: CabinPlan }).plan) === fields((same[1] as { plan: CabinPlan }).plan) && (same[0] as { plan: CabinPlan }).plan.hash === (same[1] as { plan: CabinPlan }).plan.hash).toBe(false);
      expect(new Set(same.map((c) => fields(c.plan))).size).toBeGreaterThan(1);
    }
  }, 120_000);

  it("is the same plan twice", () => {
    for (const c of cabins.slice(0, 10)) expect(cabinPlan(SEED, c.i, c.j)).toEqual(c.plan);
  }, 120_000);
});
