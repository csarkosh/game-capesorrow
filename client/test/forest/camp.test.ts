/**
 * The camp's plan (`sim/forest/camp.ts`) over 40 camps of world 20261121 found by scanning cells: null where the cell is not a camp, frames exact, every ground the engine's, everything within 7.5 m of the centre, all four
 * variants with what each holds, nothing nearer than 0.5 m to anything else, and the same plan twice.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { campPlan, type CampPlan } from "../../src/sim/forest/camp.js";
import { KIND_CAMP } from "../../src/sim/forest/kinds.js";
import { PLACE_KIND, forestPlace } from "../../src/sim/forest/record.js";

const SEED = 20261121;

let scanned = 0;
/** Cells i 0..39, j -40..39 scanned: every camp found, then 40 of them spread evenly (the variant follows the cell, so a run of neighbours would miss some). */
function scan(count: number): { camps: { i: number; j: number; plan: CampPlan }[]; others: { i: number; j: number }[] } {
  const all: { i: number; j: number; plan: CampPlan }[] = [];
  const others: { i: number; j: number }[] = [];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      scanned++;
      const plan = campPlan(SEED, i, j);
      if (plan !== null) all.push({ i, j, plan });
      else if (others.length < 40 && (i + j) % 7 === 0) others.push({ i, j });
    }
  }
  const camps: { i: number; j: number; plan: CampPlan }[] = [];
  for (let k = 0; k < count && all.length >= count; k++) camps.push(all[Math.floor((k * all.length) / count)] as { i: number; j: number; plan: CampPlan });
  return { camps, others };
}

const world = (p: CampPlan, s: number, f: number): [number, number] => [p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f];
const planDist = (p: CampPlan, s: number, f: number): number => Math.hypot(s, f);
const ground = (p: CampPlan, s: number, f: number): number => {
  const [x, z] = world(p, s, f);
  return elevationSampleAt(SEED, x, z).h;
};

describe("the camp's plan", () => {
  const { camps, others } = scan(40);

  it("is null where the cell holds no camp (a cabin, a lookout, nothing), and finds forty camps", () => {
    console.log(`camp scan: ${scanned} cells scanned, camps found for 40 spread evenly`);
    expect(camps.length).toBe(40);
    expect(others.length).toBeGreaterThan(10);
    let cabins = 0;
    for (const c of others) {
      expect(campPlan(SEED, c.i, c.j)).toBeNull();
      const s = forestPlace(SEED, c.i, c.j);
      expect(PLACE_KIND[s]).not.toBe(KIND_CAMP);
      if (PLACE_KIND[s] === 1) cabins++;
    }
    expect(cabins).toBeGreaterThan(0);
  }, 120_000);

  it("has unit directions throughout", () => {
    for (const { plan: p } of camps) {
      expect(Math.abs(p.fx * p.fx + p.fz * p.fz - 1)).toBeLessThan(1e-12);
      for (const t of p.tents) expect(Math.abs(t.ax * t.ax + t.az * t.az - 1)).toBeLessThan(1e-12);
      for (const t of p.things) expect(Math.abs(t.ax * t.ax + t.az * t.az - 1)).toBeLessThan(1e-12);
      if (p.tarp !== null) expect(Math.abs(p.tarp.ax * p.tarp.ax + p.tarp.az * p.tarp.az - 1)).toBeLessThan(1e-12);
    }
  }, 120_000);

  it("keeps everything within 7.5 m of the centre in plan", () => {
    for (const { plan: p } of camps) {
      expect(planDist(p, p.fire.s, p.fire.f) + 0.55).toBeLessThan(7.5);
      for (const t of p.tents) {
        const l = t.length / 2;
        const w = t.width / 2;
        const us = -p.fz * t.ax + p.fx * t.az;
        const uf = p.fx * t.ax + p.fz * t.az;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) expect(planDist(p, t.s + us * a * l + uf * b * w, t.f + uf * a * l - us * b * w)).toBeLessThan(7.5);
      }
      for (const t of p.things) expect(planDist(p, t.s, t.f)).toBeLessThan(7.5);
      if (p.tarp !== null) {
        const q = p.tarp;
        const us = -p.fz * q.ax + p.fx * q.az;
        const uf = p.fx * q.ax + p.fz * q.az;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) expect(planDist(p, q.s + us * a * 1.2 + uf * b * 1.5, q.f + uf * a * 1.2 - us * b * 1.5)).toBeLessThan(7.5);
      }
      if (p.line !== null) {
        expect(planDist(p, p.line.s0, p.line.f0)).toBeLessThan(7.5);
        expect(planDist(p, p.line.s1, p.line.f1)).toBeLessThan(7.5);
      }
    }
  }, 120_000);

  it("holds the engine's ground under every stored height", () => {
    for (const { plan: p } of camps) {
      expect(p.fire.ground).toBe(ground(p, p.fire.s, p.fire.f));
      for (const t of p.things) expect(t.ground).toBe(ground(p, t.s, t.f));
      for (const t of p.tents) {
        expect(t.ground[4]).toBe(ground(p, t.s, t.f));
        const l = t.length / 2;
        const w = t.width / 2;
        const us = -p.fz * t.ax + p.fx * t.az;
        const uf = p.fx * t.ax + p.fz * t.az;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => expect(t.ground[k]).toBe(ground(p, t.s + us * (a as number) * l + uf * (b as number) * w, t.f + uf * (a as number) * l - us * (b as number) * w)));
      }
      if (p.tarp !== null) {
        const q = p.tarp;
        const us = -p.fz * q.ax + p.fx * q.az;
        const uf = p.fx * q.ax + p.fz * q.az;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => expect(q.ground[k]).toBe(ground(p, q.s + us * (a as number) * 1.2 + uf * (b as number) * 1.5, q.f + uf * (a as number) * 1.2 - us * (b as number) * 1.5)));
      }
      if (p.line !== null) {
        expect(p.line.g0).toBe(ground(p, p.line.s0, p.line.f0));
        expect(p.line.g1).toBe(ground(p, p.line.s1, p.line.f1));
      }
    }
  }, 120_000);

  it("shows all four variants, each with what it holds", () => {
    expect(new Set(camps.map((c) => c.plan.variant)).size).toBe(4);
    for (const { plan: p } of camps) {
      const chairs = p.things.filter((t) => t.kind === 0);
      const towardFire = (t: { s: number; f: number; ax: number; az: number }): number => {
        const ds = p.fire.s - t.s;
        const df = p.fire.f - t.f;
        const wx = -p.fz * ds + p.fx * df;
        const wz = p.fx * ds + p.fz * df;
        return (t.ax * wx + t.az * wz) / Math.hypot(ds, df);
      };
      expect(p.fire.stones).toBeGreaterThanOrEqual(9);
      expect(p.fire.stones).toBeLessThanOrEqual(12);
      if (p.variant === 0) {
        expect(p.tents.length).toBe(1);
        expect((p.tents[0] as { state: number }).state).toBe(1);
        expect(chairs.length).toBe(2);
        expect(chairs.filter((c) => c.tipped).length).toBe(1);
        expect(p.things.filter((t) => t.kind === 2).length).toBe(1);
        expect(p.fire.pot).toBe(true);
      } else if (p.variant === 1) {
        expect(p.tents.length).toBe(1);
        expect((p.tents[0] as { state: number; bagOut: boolean }).state).toBe(2);
        expect((p.tents[0] as { bagOut: boolean }).bagOut).toBe(true);
        expect(p.things.filter((t) => t.kind === 1).length).toBe(1);
        expect(p.things.filter((t) => t.kind === 3).length).toBe(1);
        expect(p.fire.pot).toBe(false);
        // The bag points away from the fire.
        const t = p.tents[0] as { s: number; f: number; ax: number; az: number };
        expect(towardFire(t)).toBeLessThan(0);
      } else if (p.variant === 2) {
        expect(p.tents.length).toBe(2);
        expect(p.tents.map((t) => t.state)).toEqual([0, 3]);
        expect((p.tents[0] as { colour: number }).colour).not.toBe((p.tents[1] as { colour: number }).colour);
        expect(p.line).not.toBeNull();
        expect(chairs.length).toBe(3);
        expect(chairs.filter((c) => c.tipped).length).toBe(0);
        expect(chairs.filter((c) => towardFire(c) < 0).length).toBe(1);
      } else {
        expect(p.tents.length).toBe(0);
        expect(p.tarp).not.toBeNull();
        expect(p.things.filter((t) => t.kind === 6).length).toBe(1);
        expect(p.things.filter((t) => t.kind === 1).length).toBe(1);
        expect(p.things.filter((t) => t.kind === 4).length).toBe(1);
        expect(p.things.filter((t) => t.kind === 5).length).toBe(1);
        expect(p.fire.grate && p.fire.pot).toBe(true);
      }
      if (p.variant !== 3) expect(p.tarp).toBeNull();
      if (p.variant !== 2) expect(p.line).toBeNull();
    }
  }, 120_000);

  it("keeps the tents, things and the fire 0.5 m or more apart", () => {
    for (const { plan: p } of camps) {
      const pts: [number, number][] = [[p.fire.s, p.fire.f], ...p.tents.map((t): [number, number] => [t.s, t.f]), ...p.things.map((t): [number, number] => [t.s, t.f])];
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) expect(Math.hypot((pts[a] as number[])[0]! - (pts[b] as number[])[0]!, (pts[a] as number[])[1]! - (pts[b] as number[])[1]!), `variant ${p.variant}`).toBeGreaterThanOrEqual(0.5);
    }
  }, 120_000);

  it("is the same plan twice, and two camps of one variant differ", () => {
    for (const c of camps.slice(0, 10)) expect(campPlan(SEED, c.i, c.j)).toEqual(c.plan);
    for (let v = 0; v < 4; v++) {
      const same = camps.filter((c) => c.plan.variant === v);
      expect(same.length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify((same[0] as { plan: CampPlan }).plan)).not.toBe(JSON.stringify((same[1] as { plan: CampPlan }).plan));
    }
  }, 120_000);
});
