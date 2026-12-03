/**
 * The run up the highway: per world seed, the stretch of the highway's northbound lane the opening's car drives, from its start to
 * the hand-over about `DRIVE_LEAD_M` before the town's southernmost block, on clear paving with nothing within 4 m of the lane.
 */
import "../../src/terrain.js";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { RURAL_HALF } from "../../src/game/town/highwayLook.js";
import { DRIVE_LEAD_M, DRIVE_SPEED, driveRun, driveStart, findRun, runCar, type DriveRun } from "../../src/sim/car/driveRun.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { PAVED } from "../../src/sim/car/types.js";
import { carPropSolids } from "../../src/sim/town/propSolid.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { railCenterX, RAIL_BED_HALF } from "../../src/sim/town/rail.js";
import { crossingsFor } from "../../src/sim/town/railCrossings.js";
import { railSpansIn } from "../../src/sim/town/railSpans.js";
import { roadCentreX } from "../../src/sim/town/roadCentre.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { STRIDE, townSolids } from "../../src/sim/town/solid.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SECONDS = 37;
/** How near the lane's centre nothing may stand, metres. */
const CLEAR = 4;

/** The northbound lane's centre at z: east of the highway's centre line by half a lane, a lane being the rural asphalt's half width (`highwayLook.ts`). */
function laneX(seed: number, z: number): number {
  return roadCenterX(seed, z) + RURAL_HALF / 2;
}

/** How nearly the run's heading is the lane's direction at its start: their dot product, the direction read from the centre line a metre either side. */
function headingAgainstLane(seed: number, run: DriveRun): number {
  const dx = roadCentreX(seed, run.z + 1) - roadCentreX(seed, run.z - 1);
  const d = Math.sqrt(dx * dx + 4);
  return (run.hx * dx + run.hz * 2) / d;
}

/** The distance from (x, z) to an oriented rectangle of `STRIDE` numbers at `o` (centre, along axis, half along, half across). */
function rectDistance(r: Float64Array, o: number, x: number, z: number): number {
  const dx = x - (r[o] as number);
  const dz = z - (r[o + 1] as number);
  const ux = r[o + 2] as number;
  const uz = r[o + 3] as number;
  const du = Math.max(0, Math.abs(dx * ux + dz * uz) - (r[o + 4] as number));
  const dv = Math.max(0, Math.abs(dx * uz - dz * ux) - (r[o + 5] as number));
  return Math.sqrt(du * du + dv * dv);
}

/**
 * What stands within `CLEAR` m of the lane from the run's start to the town's southernmost block, named: the buildings a walker is held out
 * of (`townConstrain`'s), the props' boxes a car is held out of (`carPropSolids`), what a car knocks down (`knockablesFor`), the railroad's
 * crossings (`crossingsFor`) and its trestles (`railSpans.ts`). The lane is sampled every metre of z.
 */
function clearOf(seed: number, run: DriveRun): string[] {
  const out: string[] = [];
  const z0 = run.z;
  const z1 = run.townZ;
  const near = (z: number, reach: number): boolean => z >= z0 - reach && z <= z1 + reach;
  const rects = (name: string, r: Float64Array, n: number): void => {
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      const reach = (r[o + 4] as number) + (r[o + 5] as number) + CLEAR;
      if (!near(r[o + 1] as number, reach)) continue;
      for (let z = Math.max(z0, (r[o + 1] as number) - reach); z <= Math.min(z1, (r[o + 1] as number) + reach); z += 1) {
        if (rectDistance(r, o, laneX(seed, z), z) <= CLEAR) {
          out.push(`${name} ${i} at z ${z.toFixed(0)}`);
          break;
        }
      }
    }
  };
  const solids = townSolids(seed);
  rects("building", solids.rects, solids.ids.length);
  const props = carPropSolids(seed);
  rects("prop", props.rects, props.rects.length / STRIDE);
  for (const k of knockablesFor(seed).list) {
    if (!near(k.z, k.r + CLEAR)) continue;
    for (let z = Math.max(z0, k.z - k.r - CLEAR); z <= Math.min(z1, k.z + k.r + CLEAR); z += 1) {
      const dx = laneX(seed, z) - k.x;
      const dz = z - k.z;
      if (Math.sqrt(dx * dx + dz * dz) - k.r <= CLEAR) {
        out.push(`${k.kind} ${k.id} at z ${z.toFixed(0)}`);
        break;
      }
    }
  }
  const { anchor } = siteFor(seed);
  for (const c of crossingsFor(planFor(seed), seed, anchor)) {
    if (!near(c.z, c.width + CLEAR)) continue;
    if (Math.abs(c.x - laneX(seed, c.z)) - c.width / 2 <= CLEAR) out.push(`crossing ${c.id} at z ${c.z.toFixed(0)}`);
  }
  for (const s of railSpansIn(seed, z0, z1)) {
    if (s.kind !== "trestle") continue;
    for (let z = Math.max(z0, s.a); z <= Math.min(z1, s.b); z += 1) {
      if (Math.abs(railCenterX(seed, z) - laneX(seed, z)) - RAIL_BED_HALF <= CLEAR) {
        out.push(`trestle at z ${s.a.toFixed(0)}`);
        break;
      }
    }
  }
  return out;
}

/** The run's numbers as a digest: equal on every machine and every process. */
function digest(run: DriveRun): string {
  return createHash("sha256").update(JSON.stringify(run)).digest("hex").slice(0, 16);
}

/** Each seed's run, pinned: its digest. */
const PINNED: Readonly<Record<number, string>> = {
  20261121: "9afc186d1b2e444f",
  1: "b55972fee1a3e618",
  6: "a6aba39c274360d4",
  1175766972: "a79373ff5b9bd674",
  20: "209503fafcee6566",
  7: "535f968dee4531f8",
  8: "0f2bc05aaa1bd212",
  11: "9ac0623072e3db90",
};

describe("a run with something standing on the lane", () => {
  const seed = 1;
  /** A clear road but for the stretch from `from` to `to` metres south of the hand-over (negative: north of it). */
  const blocked = (from: number, to: number) => (_seed: number, z: number): boolean => {
    const south = driveRun(seed, SECONDS).handoverZ - z;
    return south < from || south > to;
  };

  it("starts at the nearest clear place north of it", () => {
    const run = findRun(seed, SECONDS, blocked(500, 520));
    const south = run.handoverZ - run.z;
    expect(south).toBeLessThan(500);
    expect(south).toBeGreaterThanOrEqual(499);
    expect(run.x).toBeCloseTo(laneX(seed, run.z), 6);
  }, timeLimit(120_000));

  it("goes slower, so that the scene keeps its length", () => {
    const run = findRun(seed, SECONDS, blocked(500, 520));
    expect(run.speed).toBeLessThan(DRIVE_SPEED);
    expect(run.length).toBe(run.speed * SECONDS);
    // The lane's own length over those 500 m of z or so: never less than the z, and a few percent more at the most where it bends.
    expect(run.length).toBeGreaterThanOrEqual(run.handoverZ - run.z);
    expect(run.length).toBeLessThan((run.handoverZ - run.z) * 1.1);
  }, timeLimit(120_000));

  it("hands over where it would have", () => {
    const run = findRun(seed, SECONDS, blocked(500, 520));
    expect(run.handoverZ).toBe(driveRun(seed, SECONDS).handoverZ);
    expect(run.townZ).toBe(driveRun(seed, SECONDS).townZ);
  }, timeLimit(120_000));

  it("throws where nothing is clear, or the lead is not", () => {
    expect(() => findRun(seed, SECONDS, () => false)).toThrow("between the hand-over and the town");
    expect(() => findRun(seed, SECONDS, blocked(-200, -190))).toThrow("between the hand-over and the town");
  }, timeLimit(120_000));

  it("throws where the lane is blocked straight south of the hand-over", () => {
    expect(() => findRun(seed, SECONDS, blocked(0.5, 5000))).toThrow("not clear south of the hand-over");
  }, timeLimit(120_000));
});

describe("the run up the highway", () => {
  for (const seed of HEAVY_SEEDS) {
    it(`seed ${seed}: heads north on clear paving and hands over ${DRIVE_LEAD_M} m before the town`, () => {
      const run = driveRun(seed, SECONDS);
      expect(run.hz).toBeGreaterThan(0.95);
      expect(headingAgainstLane(seed, run)).toBeGreaterThan(0.9999);
      expect(run.speed).toBeGreaterThan(0);
      expect(run.speed).toBeLessThanOrEqual(DRIVE_SPEED);
      expect(run.length).toBeCloseTo(run.speed * SECONDS, 0);
      expect(run.townZ - run.handoverZ).toBeGreaterThanOrEqual(DRIVE_LEAD_M - 1);
      for (let d = 0; d <= run.length + DRIVE_LEAD_M; d += 8) expect(surfaceAt(seed, laneX(seed, run.z + d), run.z + d)).toBe(PAVED);
      expect(clearOf(seed, run)).toEqual([]);
      expect(driveRun(seed, SECONDS)).toBe(driveRun(seed, SECONDS));
      expect(digest(run)).toBe(PINNED[seed]);
      const car = runCar(seed, SECONDS);
      expect(car.speed).toBe(0);
      expect(car.seats).toEqual([0, 0, 0, 0]);
    }, timeLimit(120_000));
  }

  it("takes the town's southern edge as the least z of the plan's blocks in the world, and the start in the lane", () => {
    for (const seed of HEAVY_SEEDS) {
      const run = driveRun(seed, SECONDS);
      const { anchor } = siteFor(seed);
      let least = Infinity;
      for (const b of planFor(seed).blocks) for (const p of b.polygon) least = Math.min(least, anchor.z + p.z);
      expect(run.townZ).toBe(least);
      expect(run.x).toBeCloseTo(laneX(seed, run.z), 6);
      const car = runCar(seed, SECONDS);
      expect([car.id, car.x, car.z, car.hx, car.hz]).toEqual([1, run.x, run.z, run.hx, run.hz]);
      const start = driveStart(seed, SECONDS);
      expect(start).toEqual({ x: run.x, z: run.z, yaw: 0 });
    }
  }, timeLimit(120_000));

  it("drives the full 37 s at 22 m/s on every seed the tests name: no run had to be shortened", () => {
    expect(HEAVY_SEEDS.filter((seed) => driveRun(seed, SECONDS).speed < DRIVE_SPEED)).toEqual([]);
  }, timeLimit(120_000));
});
