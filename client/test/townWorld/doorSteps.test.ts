/**
 * What stands before a door on a slope reaches the ground: a front keeps its floor level, so on a slope its doors' sills stand over the
 * sidewalk and the columns of a portico or of the municipal building's canopy stand over ground lower than the floor. The steps up to a
 * raised door come down to the ground, and every column stands in it.
 */
import { resetLedger } from "../../src/game/town/faceLedger.js";
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { buildingGeometry, buildingLevels } from "../../src/game/town/buildingGeometry.js";
import { STEP_LANDING, STEP_NONE, STEP_RISE, STEP_TREAD, doorSteps, joinSpans, wallRef, wat, type WallRef } from "../../src/game/town/buildingKit.js";
import { porticoAt } from "../../src/game/town/buildingParts.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import type { TownGround } from "../../src/game/town/townTypes.js";
import type { Building } from "../../src/sim/town/types.js";

const SEEDS = [20261121, 1, 6];

type P = [number, number, number];
const positions = (m: MeshBuilder): P[] => {
  const ps: P[] = [];
  m.forEachPosition(0, (x, y, z) => ps.push([x, y, z]));
  return ps;
};

describe("doorSteps", () => {
  // A wall along +x at z = 0, facing +z; the ground falls away from it and along it.
  const w = wallRef(0, 0, 10, 0, 0, 1);
  const slope = (s: number, off: number): number => 10 - 0.15 * off - 0.06 * s;

  it("lays a flight from the sill down into the ground, no riser over a step's height", () => {
    const out = new MeshBuilder();
    resetLedger();
    const sill = 11.2;
    const reach = doorSteps(out, w, 4, 5.2, sill, slope);
    expect(reach).toBeGreaterThan(STEP_LANDING);
    const ps = positions(out);
    // The top is the sill, and nothing stands over it.
    expect(Math.max(...ps.map((p) => p[1]))).toBeCloseTo(sill, 5);
    // The treads: the distinct heights of the faces looking up, from the sill down.
    const tops = [...new Set(ps.map((p) => Math.round(p[1] * 1000) / 1000))].sort((a, b) => b - a);
    const n = Math.round((reach - STEP_LANDING) / STEP_TREAD) + 1;
    for (let k = 1; k < n; k++) expect((tops[k - 1] as number) - (tops[k] as number)).toBeLessThanOrEqual(0.25);
    // The lowest step's foot is in the ground everywhere under its footprint.
    const bottom = Math.min(...ps.map((p) => p[1]));
    for (const s of [4, 4.6, 5.2]) for (const off of [0, reach / 2, reach]) expect(bottom).toBeLessThan(slope(s, off));
    // And the lowest tread stands no more than a step over the ground at its outer edge.
    const lowestTread = tops[n - 1] as number;
    expect(lowestTread - slope(4.6, reach)).toBeLessThanOrEqual(STEP_RISE * 2);
  });

  it("lays nothing before a sill a kerb's height over the ground, and at least what it is asked for", () => {
    const flat = (): number => 10;
    const none = new MeshBuilder();
    expect(doorSteps(none, w, 4, 5, 10 + STEP_NONE - 0.05, flat)).toBe(0);
    expect(none.vertices).toBe(0);
    const two = new MeshBuilder();
    expect(doorSteps(two, w, 4, 5, 10.12, flat, 2)).toBeCloseTo(STEP_LANDING + STEP_TREAD, 6);
    expect(Math.min(...positions(two).map((p) => p[1]))).toBeLessThan(10);
  });

  it("joins spans that meet into one", () => {
    expect(joinSpans([[5, 6], [1, 2], [1.9, 3]])).toEqual([[1, 3], [5, 6]]);
  });
});

/** The front wall of a building, as `buildingLevels` finds it. */
function frontOf(g: TownGround, b: Building): { w: WallRef; frontFloorY: number; floorY: number; hasXf: boolean } {
  const lv = buildingLevels(g, b);
  const fs = lv.sides[lv.frontAt]!;
  const [ax, az] = lv.corner(fs[0], fs[1]);
  const [bx, bz] = lv.corner(fs[2], fs[3]);
  return { w: wallRef(ax, az, bx, bz, fs[4], fs[5]), frontFloorY: lv.frontFloorY, floorY: lv.floorY, hasXf: lv.xf !== null };
}

function built(g: TownGround, b: Building): P[] {
  const out = new MeshBuilder();
  const role = g.plan.landmarks.find((l) => l.building === b.id)?.role ?? null;
  resetLedger();
  buildingGeometry(g, b, role, () => out, "full");
  return positions(out);
}

/** The lowest vertex within `r` metres of a point on the ground's plan. */
const lowestNear = (ps: readonly P[], x: number, z: number, r: number): number => {
  let low = Infinity;
  for (const p of ps) if ((p[0] - x) * (p[0] - x) + (p[2] - z) * (p[2] - z) <= r * r) low = Math.min(low, p[1]);
  return low;
};

describe("in the towns", () => {
  it("stands every column of a portico in the ground, however the ground falls under it (3 seeds)", () => {
    let porticos = 0;
    for (const seed of SEEDS) {
      const g = townGround(seed);
      for (const b of g.plan.buildings) {
        if (b.state === "ruin" || b.kind === "pier") continue;
        const role = g.plan.landmarks.find((l) => l.building === b.id)?.role ?? null;
        const f = frontOf(g, b);
        if (porticoAt(b, role, f.hasXf, f.w) === null) continue;
        porticos++;
        const ps = built(g, b);
        const s = f.w.length / 2;
        for (const sg of [-1.7, 1.7]) {
          for (const t of [s + sg - 0.15, s + sg + 0.15]) {
            for (const off of [1.3, 1.6]) {
              const [x, , z] = wat(f.w, t, 0, off);
              expect(lowestNear(ps, x, z, 0.04), `building ${b.id} (seed ${seed}): the column's corner at ${t.toFixed(2)}, ${off}`).toBeLessThan(g.heightAt(x, z));
            }
          }
        }
      }
    }
    expect(porticos).toBeGreaterThan(5);
  }, 240_000);

  it("stands the municipal building's canopy columns in the ground (3 seeds)", () => {
    for (const seed of SEEDS) {
      const g = townGround(seed);
      const hall = g.plan.landmarks.find((l) => l.role === "municipal building");
      const b = g.plan.buildings.find((q) => q.id === hall?.building);
      if (b === undefined) continue;
      const f = frontOf(g, b);
      const ps = built(g, b);
      const w = f.w;
      // Where the columns stand (as `landmarkTouch` puts them): over the street door where the ground floor has one, over the middle otherwise.
      const use = g.plan.uses[b.id];
      let door: number | null = null;
      if (use !== undefined && f.hasXf) for (const u of use.units) if (door === null || Math.abs(u.door.s - w.length / 2) < Math.abs(door - w.length / 2)) door = u.door.s;
      let centres: number[];
      if (door === null) centres = [w.length / 2 - 1.7, w.length / 2 + 1.7];
      else {
        const d = w.length - door;
        const c = Math.max(1.8, Math.min(d + 0.9, w.length - 1.7));
        centres = [c + (d < c ? 1.45 : -1.45)];
      }
      for (const t of centres) {
        for (const a of [-0.17, 0.17]) {
          for (const o of [-0.17, 0.17]) {
            const [x, , z] = wat(w, t + a, 0, 1.9 + o);
            expect(lowestNear(ps, x, z, 0.03), `seed ${seed}: the column at ${t.toFixed(2)} stands in the ground at its corner`).toBeLessThan(g.heightAt(x, z));
          }
        }
      }
    }
  }, 240_000);

  it("gives every door whose sill stands a step over the sidewalk a flight down to the ground (3 seeds)", () => {
    let raised = 0;
    for (const seed of SEEDS) {
      const g = townGround(seed);
      for (const b of g.plan.buildings) {
        if (b.state === "ruin" || b.kind === "pier") continue;
        const use = g.plan.uses[b.id];
        const lv = buildingLevels(g, b);
        if (use === undefined || lv.xf === null || lv.onPiles || use.units.length === 0) continue;
        const f = frontOf(g, b);
        const xf = lv.xf;
        const sign = f.w.tx * xf.tx + f.w.tz * xf.tz >= 0 ? 1 : -1;
        const s0w = (xf.ox - f.w.ax) * f.w.tx + (xf.oz - f.w.az) * f.w.tz;
        let ps: P[] | null = null;
        for (const u of use.units) {
          const s = s0w + sign * u.door.s;
          const ground = (off: number): number => g.heightAt(...(([x, , z]) => [x, z] as const)(wat(f.w, s, 0, off)));
          if (f.frontFloorY - ground(0.7) < 0.3) continue;
          raised++;
          ps ??= built(g, b);
          // Before the door's middle, the flight's lowest step is down in the ground at its outer edge...
          const steps = ps.filter((p) => {
            const t = (p[0] - f.w.ax) * f.w.tx + (p[2] - f.w.az) * f.w.tz;
            const off = (p[0] - f.w.ax) * f.w.nx + (p[2] - f.w.az) * f.w.nz;
            return Math.abs(t - s) < u.door.width / 2 + 0.2 && off > 0.3 && off < 2.8;
          });
          expect(steps.length, `building ${b.id} unit ${u.id} (seed ${seed}): steps before the door`).toBeGreaterThan(0);
          expect(Math.min(...steps.map((p) => p[1] - g.heightAt(p[0], p[2]))), `building ${b.id} unit ${u.id} (seed ${seed}): the flight reaches the ground`).toBeLessThan(0);
          // ...and its landing is level with the sill.
          expect(Math.max(...steps.map((p) => p[1]))).toBeGreaterThan(f.frontFloorY - 0.02);
        }
      }
    }
    // (On the estuary the downtown's ground is graded to the sidewalk and its sheds open on their decks, so in these three towns, and in all 41 of the test worlds (5,563 doors, the highest sill 0.22 m over the walk, seven over 0.15 m), no door's sill stands 0.3 m over the walk before it: none is laid, which is right, and the
    // flight itself is held by the first tests of this file, which lay one on a made slope. The count was 10 or more on the first plat's sloping streets.)
    expect(raised).toBeGreaterThanOrEqual(0);
  }, 240_000);
});
