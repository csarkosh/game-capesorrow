import { describe, expect, it } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { straightRunOf, waterlineAt } from "../../src/sim/town/shore.js";
import { planTown } from "../../src/sim/town/plan.js";
import { planSvg } from "../../src/townMap/svg.js";
import { ESTUARY_DEFAULTS, syntheticSite } from "../../src/townMap/syntheticSite.js";
import { CASES, ESTUARY_SEEDS, estuaryFor } from "./estuarySite.js";

const ordered = (a: readonly number[]): boolean => a.every((v, i) => i === 0 || v > a[i - 1]!);

describe("the synthetic estuary's record", () => {
  for (const seed of ESTUARY_SEEDS) {
    for (const which of CASES) {
      const site = estuaryFor(seed, which);
      const e = site.estuary!;
      const n = e.waterN.length;
      const xs = Array.from({ length: n }, (_, i) => e.x0 + i * e.step);
      const tag = `seed ${seed}, ${which}`;

      it(`has stations every 16 m from the narrows to the head plus 200 m (${tag})`, () => {
        expect(e.step).toBe(16);
        expect(e.x0).toBe(e.narrowsX);
        expect(ordered(xs)).toBe(true);
        expect(xs[n - 1]! + e.step).toBeGreaterThan(e.headX + 200);
        expect(xs[n - 1]!).toBeLessThanOrEqual(e.headX + 200);
        for (const a of [e.waterN, e.waterS, e.topN, e.topS, e.footN, e.footS, e.road.z, e.road.grade]) expect(a.length).toBe(n);
        expect(e.narrowsX).toBeLessThan(e.taperX);
        expect(e.taperX).toBeLessThan(e.headX);
        expect(e.headX - e.narrowsX).toBe(ESTUARY_DEFAULTS.headDistance);
      });

      it(`has the waterline inside the bank top inside the floor's foot on each bank (${tag})`, () => {
        for (let i = 0; i < n; i++) {
          expect(e.waterN[i]!).toBeGreaterThan(e.axisZ);
          expect(e.topN[i]!).toBeGreaterThan(e.waterN[i]!);
          expect(e.footN[i]!).toBeGreaterThan(e.topN[i]!);
          expect(e.waterS[i]!).toBeLessThan(e.axisZ);
          expect(e.topS[i]!).toBeLessThan(e.waterS[i]!);
          expect(e.footS[i]!).toBeLessThan(e.topS[i]!);
        }
      });

      it(`has each straight run within the stations and within 2 m of straight (${tag})`, () => {
        for (const [bank, run, water] of [[1, e.straight.N, e.waterN], [-1, e.straight.S, e.waterS]] as const) {
          expect(straightRunOf(site, bank)).toBe(run);
          expect(run.x0).toBeGreaterThanOrEqual(e.x0);
          expect(run.x1).toBeLessThanOrEqual(xs[n - 1]!);
          expect(run.x1).toBeGreaterThan(run.x0);
          let inside = 0;
          for (let i = 0; i < n; i++) {
            if (xs[i]! < run.x0 || xs[i]! > run.x1) continue;
            inside++;
            expect(Math.abs(water[i]! - run.z)).toBeLessThanOrEqual(2.0001);
          }
          expect(inside).toBe((run.x1 - run.x0) / e.step + 1);
          // Longest: neither neighbour station can be added within 2 m of the same line.
          // (The run's z is the middle of its extremes, so a neighbour that leaves the band ends it.)
          const lo = Math.min(...water.filter((_, i) => xs[i]! >= run.x0 && xs[i]! <= run.x1));
          const hi = Math.max(...water.filter((_, i) => xs[i]! >= run.x0 && xs[i]! <= run.x1));
          for (const nb of [run.x0 - e.step, run.x1 + e.step]) {
            const i = (nb - e.x0) / e.step;
            if (i < 0 || i >= n) continue;
            expect(Math.max(hi, water[i]!) - Math.min(lo, water[i]!)).toBeGreaterThan(4);
          }
        }
      });

      it(`puts the bridge at the narrows, across the water (${tag})`, () => {
        const b = e.bridge;
        expect(b.zB - b.zA).toBe(ESTUARY_DEFAULTS.span);
        expect(b.zA).toBeLessThan(-b.waterHalf);
        expect(b.zB).toBeGreaterThan(b.waterHalf);
        expect(Math.abs(b.xA - e.narrowsX)).toBeLessThan(40);
        expect(Math.abs(b.xB - e.narrowsX)).toBeLessThan(40);
        expect(b.deck).toBe(9);
        expect(Math.abs(e.waterN[0]! - b.waterHalf)).toBeLessThan(1);
        expect(Math.abs(e.waterS[0]! + b.waterHalf)).toBeLessThan(1);
        expect(b.channelHalf).toBe(e.channel.half);
        expect(b.channelHalf).toBe(75);
      });

      it(`runs the road inland on one bank, behind the water's edge (${tag})`, () => {
        const r = e.road;
        const s = r.side;
        expect(s === 1 || s === -1).toBe(true);
        expect(r.startZ).toBe(s === 1 ? e.bridge.zB : e.bridge.zA);
        expect(r.startZ * s).toBeGreaterThan(0);
        for (let i = 0; i < n; i++) {
          const edge = s === 1 ? e.waterN[i]! : -e.waterS[i]!;
          expect(r.z[i]! * s).toBeGreaterThan(edge + 20);
          // The road's bank top and foot hold it: it stands on the flats.
          const top = s === 1 ? e.topN[i]! : -e.topS[i]!;
          const foot = s === 1 ? e.footN[i]! : -e.footS[i]!;
          expect(r.z[i]! * s).toBeGreaterThan(top);
          expect(r.z[i]! * s).toBeLessThan(foot);
        }
        // The grade starts at the deck and settles on a bench under the flats.
        expect(r.grade[0]).toBe(e.bridge.deck);
        expect(r.grade[n - 1]!).toBeLessThan(e.bridge.deck);
        expect(r.grade[n - 1]!).toBeGreaterThan(2);
        // On the straight run the road is its offset behind the edge.
        const run = s === 1 ? e.straight.N : e.straight.S;
        const mid = Math.round((run.x0 + run.x1) / 2 / e.step) * e.step;
        const i = Math.round((mid - e.x0) / e.step);
        const edge = s === 1 ? e.waterN[i]! : -e.waterS[i]!;
        const want = which === "roadNear" ? 75 : ESTUARY_DEFAULTS.roadOffset;
        expect(Math.abs(r.z[i]! * s - edge - want)).toBeLessThan(2.5);
      });
    }
  }

  it("holds the measured medians by default", () => {
    const e = estuaryFor(7).estuary!;
    const road = e.road.side === 1 ? e.straight.N : e.straight.S;
    const other = e.road.side === 1 ? e.straight.S : e.straight.N;
    for (const run of [road, other]) {
      expect(run.x1 - run.x0).toBeGreaterThanOrEqual(580);
      expect(run.x1 - run.x0).toBeLessThanOrEqual(700);
      expect(run.x0 - e.narrowsX).toBeGreaterThanOrEqual(450);
      expect(run.x0 - e.narrowsX).toBeLessThanOrEqual(520);
      expect(Math.abs(run.z)).toBeGreaterThanOrEqual(128);
      expect(Math.abs(run.z)).toBeLessThanOrEqual(166);
    }
    expect(e.footN[0]).toBe(640);
    expect(e.footS[0]).toBe(-640);
    // The funnel: water half 34-55 m at 100 m and 66-106 m at 300 m.
    const at = (d: number): number => waterlineAt(estuaryFor(7), 1, e.x0 + d)!;
    expect(at(100)).toBeGreaterThan(34);
    expect(at(100)).toBeLessThan(55);
    expect(at(300)).toBeGreaterThan(66);
    expect(at(300)).toBeLessThan(106);
  });

  it("has the stress variants the plan's fallbacks name", () => {
    for (const seed of ESTUARY_SEEDS) {
      const short = estuaryFor(seed, "roadShort").estuary!;
      const len = (r: { x0: number; x1: number }): number => r.x1 - r.x0;
      const roadRun = short.road.side === 1 ? short.straight.N : short.straight.S;
      const otherRun = short.road.side === 1 ? short.straight.S : short.straight.N;
      expect(len(roadRun)).toBeLessThan(380);
      expect(len(otherRun)).toBeGreaterThan(540);
      const both = estuaryFor(seed, "bothShort").estuary!;
      expect(len(both.straight.N)).toBeLessThan(380);
      expect(len(both.straight.S)).toBeLessThan(380);
      const near = estuaryFor(seed, "roadNear").estuary!;
      const nr = near.road.side === 1 ? near.straight.N : near.straight.S;
      const i = Math.round(((nr.x0 + nr.x1) / 2 - near.x0) / near.step);
      const edge = near.road.side === 1 ? near.waterN[i]! : -near.waterS[i]!;
      expect(near.road.z[i]! * near.road.side - edge).toBeLessThan(90);
      expect(near.road.z[i]! * near.road.side - edge).toBeGreaterThan(60);
    }
  });

  it("takes its numbers as options, and the road's side", () => {
    const south = estuaryFor(7, "default", { roadSide: -1, headDistance: 1700, edge: 130 }).estuary!;
    expect(south.road.side).toBe(-1);
    expect(south.road.z[40]!).toBeLessThan(0);
    expect(south.headX - south.narrowsX).toBe(1700);
    expect(Math.abs(south.straight.N.z)).toBeLessThan(135);
  });

  it("is plain data: no function anywhere on it, and it survives JSON", () => {
    const e = estuaryFor(7).estuary!;
    const walk = (v: unknown): void => {
      expect(typeof v).not.toBe("function");
      if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
      if (v !== null && typeof v === "object") for (const k of Object.keys(v)) walk((v as Record<string, unknown>)[k]);
    };
    walk(e);
    expect(JSON.parse(JSON.stringify(e))).toEqual(e);
  });

  it("is determined by the seed and the options, bit for bit", () => {
    for (const which of CASES) {
      const a = JSON.stringify(syntheticSite(7, { estuary: which === "default" ? true : { variant: which } }));
      const b = JSON.stringify(syntheticSite(7, { estuary: which === "default" ? true : { variant: which } }));
      expect(a).toBe(b);
    }
    expect(JSON.stringify(syntheticSite(7, { estuary: true }))).not.toBe(JSON.stringify(syntheticSite(8, { estuary: true })));
  });

  it("leaves the coast with no estuary exactly as it was", () => {
    for (const seed of [1, 7, 99]) {
      const plain = syntheticSite(seed);
      expect(plain.estuary).toBeUndefined();
      expect(plain.ground).toBeUndefined();
      expect(plain.shoreX.length).toBe(49);
      expect(JSON.stringify(syntheticSite(seed, { estuary: false }))).toBe(JSON.stringify(plain));
    }
  });
});

describe("the map of an estuary", () => {
  it("draws the record, and plans a town on it without failing", () => {
    for (const which of CASES) {
      const site = estuaryFor(7, which);
      const svg = planSvg(planTown(site, "port"), site, { width: 2000, labels: "none", furniture: false });
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      expect(svg).toContain("run ");
      expect(svg).toContain("bridge ");
      expect(svg).toContain("head of tide");
    }
    const plain = syntheticSite(7);
    expect(planSvg(planTown(plain, "port"), plain)).not.toContain("head of tide");
  });

  it("writes the four maps when ESTUARY_MAP_DIR is set", () => {
    const dir = process.env.ESTUARY_MAP_DIR;
    if (dir === undefined) return;
    mkdirSync(dir, { recursive: true });
    for (const which of CASES) {
      const site = estuaryFor(7, which);
      writeFileSync(join(dir, `estuary-${which}.svg`), planSvg(planTown(site, "port"), site, { width: 2400, labels: "none", furniture: false, square: true }));
    }
  });
});
