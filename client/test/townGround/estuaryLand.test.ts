import { describe, expect, it } from "vitest";
import { LAND_MIN_HEIGHT, bankOf, gradedHeight, heightAt, inChannel, inEstuaryWater, landOf, slopeAt } from "../../src/sim/town/land.js";
import { estuaryEnd, footAt, mouthHalfAt, waterlineAt } from "../../src/sim/town/shore.js";
import { groundAt, type TownSite } from "../../src/sim/town/site.js";
import { syntheticSite } from "../../src/townMap/syntheticSite.js";
import { CASES, ESTUARY_SEEDS, estuaryFor } from "../town/estuarySite.js";

/** A small deterministic stream of points (an LCG; the test's own, not the town's). */
function points(n: number, seed: number, x0: number, x1: number, z0: number, z1: number): { x: number; z: number }[] {
  let s = seed >>> 0;
  const r = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  return Array.from({ length: n }, () => ({ x: x0 + r() * (x1 - x0), z: z0 + r() * (z1 - z0) }));
}

describe("land on the synthetic estuary", () => {
  for (const seed of ESTUARY_SEEDS) {
    for (const which of CASES) {
      const site = estuaryFor(seed, which);
      const e = site.estuary!;
      const land = landOf(site);
      const tag = `seed ${seed}, ${which}`;

      it(`has no buildable cell on the water or in the channel (${tag})`, () => {
        let water = 0;
        let channel = 0;
        for (let ix = 0; ix < land.nx; ix++) {
          const x = land.x0 + ix * land.step;
          for (let iz = 0; iz < land.nz; iz++) {
            const z = land.z0 + iz * land.step;
            if (land.ok[ix * land.nz + iz] !== 1) continue;
            expect(inEstuaryWater(site, { x, z }), `${x},${z}`).toBe(false);
            // Seaward of the narrows the channel's water is the eased half width, and the channel proper from 60 m out.
            if (x < e.x0) expect(Math.abs(z - e.axisZ), `${x},${z}`).toBeGreaterThanOrEqual(mouthHalfAt(e, x) - 1e-9);
            if (x <= e.x0 - 60) expect(inChannel(site, { x, z }), `${x},${z}`).toBe(false);
            if (x < e.x0 && Math.abs(z) < mouthHalfAt(e, x)) channel++;
          }
        }
        for (let ix = 0; ix < land.nx; ix++) {
          for (let iz = 0; iz < land.nz; iz++) {
            const x = land.x0 + ix * land.step;
            const z = land.z0 + iz * land.step;
            if (inEstuaryWater(site, { x, z })) water++;
          }
        }
        expect(channel).toBe(0);
        expect(water).toBeGreaterThan(1000);
      });

      it(`has land on the flats of both banks along the straight run (${tag})`, () => {
        for (const [bank, run] of [[1, e.straight.N], [-1, e.straight.S]] as const) {
          let cells = 0;
          let ok = 0;
          for (let x = run.x0 + 40; x <= run.x1 - 40; x += land.step) {
            const edge = waterlineAt(site, bank, x)!;
            const foot = footAt(site, bank, x)!;
            for (let u = 20; u < Math.abs(foot) - 40 - Math.abs(edge); u += land.step) {
              cells++;
              const z = bank * (Math.abs(edge) + u);
              if (landOf(site).ok[Math.round((x - land.x0) / land.step) * land.nz + Math.round((z - land.z0) / land.step)] === 1) ok++;
            }
          }
          expect(cells).toBeGreaterThan(100);
          expect(ok / cells).toBeGreaterThan(0.95);
        }
      });

      it(`holds the sides of the valley out beyond the floor's foot (${tag})`, () => {
        for (const bank of [1, -1] as const) {
          let seen = 0;
          for (let x = e.x0 + 100; x <= e.headX; x += 40) {
            const z = bank * (Math.abs(footAt(site, bank, x)!) + 30);
            if (Math.abs(z) > 880) continue;
            seen++;
            expect(slopeAt(land, x, z)).toBeGreaterThan(0.14);
          }
          expect(seen).toBeGreaterThan(20);
        }
      });
    }
  }

  it("agrees with the grid on the water, at thousands of points", () => {
    for (const seed of ESTUARY_SEEDS) {
      for (const which of CASES) {
        const site = estuaryFor(seed, which);
        const e = site.estuary!;
        const grid = site.ground!;
        let judged = 0;
        for (const p of points(1500, seed + 1, e.x0, estuaryEnd(e), -420, 420)) {
          const n = waterlineAt(site, 1, p.x)!;
          const s = waterlineAt(site, -1, p.x)!;
          const u = p.z >= 0 ? p.z - n : s - p.z; // negative in the water
          if (Math.abs(u) < 5) continue;
          judged++;
          const wet = groundAt(grid, p.x, p.z) < LAND_MIN_HEIGHT;
          expect(inEstuaryWater(site, p), `${p.x},${p.z}`).toBe(wet);
          // A margin widens the water, a negative one narrows it.
          expect(inEstuaryWater(site, p, 20)).toBe(u < 20);
          expect(inEstuaryWater(site, p, -10)).toBe(u < -10);
        }
        expect(judged).toBeGreaterThan(1300);
      }
    }
  });

  it("agrees with the grid on the banks, at thousands of points", () => {
    for (const seed of ESTUARY_SEEDS) {
      for (const which of CASES) {
        const site = estuaryFor(seed, which);
        const e = site.estuary!;
        const land = landOf(site);
        let wet = 0;
        for (const p of points(1500, seed + 2, land.x0, land.x0 + (land.nx - 1) * land.step, -800, 800)) {
          const inReach = p.x >= e.x0 && p.x <= estuaryEnd(e);
          expect(bankOf(site, p)).toBe(inReach ? (p.z >= 0 ? 1 : -1) : 0);
          if (inReach && inEstuaryWater(site, p)) {
            wet++;
            expect(heightAt(land, p.x, p.z)).toBeLessThan(LAND_MIN_HEIGHT + 1.5);
          }
        }
        expect(wet).toBeGreaterThan(30);
      }
    }
  });

  it("knows nothing of an estuary on a coast without one", () => {
    const plain = syntheticSite(7);
    for (const p of points(200, 5, -300, 1800, -800, 800)) {
      expect(bankOf(plain, p)).toBe(0);
      expect(inEstuaryWater(plain, p, 50)).toBe(false);
      expect(inChannel(plain, p, 50)).toBe(false);
    }
  });

  it("keeps the valley's own height inside the floor, and the graded plane elsewhere", () => {
    const site = estuaryFor(7);
    const e = site.estuary!;
    const land = landOf(site);
    const stripped: TownSite = { ...site, estuary: undefined };
    const strippedLand = landOf(stripped);
    let inside = 0;
    let outside = 0;
    for (const p of points(2000, 9, -300, estuaryEnd(e) + 50, -800, 800)) {
      const foot = Math.abs(footAt(site, p.z >= 0 ? 1 : -1, Math.min(p.x, estuaryEnd(e)))!);
      const floor = p.x > e.narrowsX + 60 && p.x <= estuaryEnd(e) && Math.abs(p.z) < foot;
      if (floor) {
        inside++;
        expect(gradedHeight(site, land, p.x, p.z)).toBe(heightAt(land, p.x, p.z));
      } else {
        outside++;
        expect(gradedHeight(site, land, p.x, p.z)).toBe(gradedHeight(stripped, strippedLand, p.x, p.z));
      }
    }
    expect(inside).toBeGreaterThan(300);
    expect(outside).toBeGreaterThan(300);
  });

  it("is the same land on every run", () => {
    const a = landOf(syntheticSite(21, { estuary: true }));
    const b = landOf(syntheticSite(21, { estuary: true }));
    expect(a).not.toBe(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
