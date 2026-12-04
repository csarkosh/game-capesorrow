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
import { clearAt, DRIVE_CLEAR_PAST_M, DRIVE_LEAD_M, DRIVE_LEAST_SPEED, DRIVE_SPEED, driveRun, driveStart, findRun, runCar, type DriveRun } from "../../src/sim/car/driveRun.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { PAVED } from "../../src/sim/car/types.js";
import { standingVehicles } from "../../src/sim/town/parked.js";
import { carPropSolids, propSolids } from "../../src/sim/town/propSolid.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { railCenterX, RAIL_BED_HALF } from "../../src/sim/town/rail.js";
import { crossingsFor } from "../../src/sim/town/railCrossings.js";
import { railSpansIn } from "../../src/sim/town/railSpans.js";
import { spurOf } from "../../src/sim/town/railSpur.js";
import { roadCentreX } from "../../src/sim/town/roadCentre.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { STRIDE, townSolids } from "../../src/sim/town/solid.js";
import { ALL_SEEDS, HEAVY_SEEDS } from "../inside/seeds.js";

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
 * What stands within `CLEAR` m of the lane from the run's start to the town's edge on it (`townEdge`), named: the buildings a walker is held out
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
  // A crossing at the town's edge (`townEdge`: the estuary town's spur may cross the highway south of its blocks) is the town's: the lane a metre (the edge's own step) short of it is asked.
  for (const c of crossingsFor(planFor(seed), seed, anchor)) {
    const reach = c.width / 2 + CLEAR;
    if (!near(c.z, reach)) continue;
    for (let z = Math.max(z0, c.z - reach); z <= Math.min(z1 - 1, c.z + reach); z += 1) {
      if (Math.hypot(laneX(seed, z) - c.x, z - c.z) <= reach) {
        out.push(`crossing ${c.id} at z ${c.z.toFixed(0)}`);
        break;
      }
    }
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

/** A run that must be there. */
function runOf(run: DriveRun | null): DriveRun {
  if (run === null) throw new Error("the world has no run");
  return run;
}

/** Everything that makes a place not clear, worked out apart from `clearAt` from the game's own lists: a test takes a place where one reason stands alone. */
function reasonsAt(seed: number, x: number, z: number): string[] {
  const out: string[] = [];
  if (surfaceAt(seed, x, z) !== PAVED) out.push("off the paving");
  const solids = townSolids(seed);
  for (let i = 0; i < solids.ids.length; i++) if (rectDistance(solids.rects, i * STRIDE, x, z) < CLEAR) { out.push("building"); break; }
  const props = propSolids(seed).rects;
  for (let o = 0; o < props.length; o += STRIDE) if (rectDistance(props, o, x, z) < CLEAR) { out.push("prop"); break; }
  if (knockablesFor(seed).list.some((k) => Math.sqrt((k.x - x) ** 2 + (k.z - z) ** 2) <= CLEAR + k.r)) out.push("knockable");
  if (crossingsFor(planFor(seed), seed, siteFor(seed).anchor).some((c) => Math.sqrt((c.x - x) ** 2 + (c.z - z) ** 2) <= CLEAR + c.width / 2)) out.push("crossing");
  return out;
}

/** The first place of those offered over the named seeds where `reason` is the only one, or null. */
function onlyPlace(reason: string, places: (seed: number) => Iterable<readonly [number, number]>): { seed: number; x: number; z: number } | null {
  for (const seed of HEAVY_SEEDS) for (const [x, z] of places(seed)) if (reasonsAt(seed, x, z).join() === reason) return { seed, x, z };
  return null;
}

/** The places 1 m off the four sides of each rectangle. */
function* besideRects(r: Float64Array, n: number): Iterable<readonly [number, number]> {
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE;
    const [cx, cz, ux, uz, hu, hv] = [r[o], r[o + 1], r[o + 2], r[o + 3], r[o + 4], r[o + 5]] as [number, number, number, number, number, number];
    for (const g of [1, -1]) {
      yield [cx + g * ux * (hu + 1), cz + g * uz * (hu + 1)];
      yield [cx + g * uz * (hv + 1), cz - g * ux * (hv + 1)];
    }
  }
}

/** The run's numbers as a digest: equal on every machine and every process. */
function digest(run: DriveRun): string {
  return createHash("sha256").update(JSON.stringify(run)).digest("hex").slice(0, 16);
}

/** Each seed's run, pinned: its digest. */
const PINNED: Readonly<Record<number, string>> = {
  20261121: "d2ebab065bc91604",
  1: "654c7f92d3f16a7c",
  6: "b1ee2154badb73b3",
  1175766972: "518e4b7301fa8ed3",
  20: "7b42eb810b354b57",
  7: "6df078fd4c35ae70",
  8: "5403457a37878511",
  11: "30ae9a0a717090ce",
};

describe("a run with something standing on the lane", () => {
  const seed = 1;
  /** A clear road but for the stretch from `from` to `to` metres south of the hand-over (negative: north of it). */
  const blocked = (from: number, to: number) => (_seed: number, _x: number, z: number): boolean => {
    const south = runOf(driveRun(seed, SECONDS)).handoverZ - z;
    return south < from || south > to;
  };

  it("starts at the nearest clear place north of it", () => {
    const run = runOf(findRun(seed, SECONDS, blocked(600, 620)));
    const south = run.handoverZ - run.z;
    expect(south).toBeLessThan(600);
    expect(south).toBeGreaterThanOrEqual(599);
    expect(run.x).toBeCloseTo(laneX(seed, run.z), 6);
  }, timeLimit(120_000));

  it("goes slower, so that the scene keeps its length", () => {
    const run = runOf(findRun(seed, SECONDS, blocked(600, 620)));
    expect(run.speed).toBeLessThan(DRIVE_SPEED);
    expect(run.length).toBe(run.speed * SECONDS);
    // The lane's own length over those 600 m of z or so: never less than the z, and a few percent more at the most where it bends.
    expect(run.length).toBeGreaterThanOrEqual(run.handoverZ - run.z);
    expect(run.length).toBeLessThan((run.handoverZ - run.z) * 1.1);
  }, timeLimit(120_000));

  it("hands over where it would have", () => {
    const run = runOf(findRun(seed, SECONDS, blocked(600, 620)));
    expect(run.handoverZ).toBe(runOf(driveRun(seed, SECONDS)).handoverZ);
    expect(run.townZ).toBe(runOf(driveRun(seed, SECONDS)).townZ);
  }, timeLimit(120_000));

  it("is null where nothing is clear", () => {
    expect(findRun(seed, SECONDS, () => false)).toBeNull();
  }, timeLimit(120_000));

  it("is null where the lane is blocked just south of the hand-over, at once or after a metre or two", () => {
    expect(findRun(seed, SECONDS, blocked(0.5, 5000))).toBeNull();
    expect(findRun(seed, SECONDS, blocked(2.5, 4))).toBeNull();
  }, timeLimit(120_000));

  it("is null where something stands at the hand-over or within the metres past it that must be clear, and not where it stands beyond them", () => {
    expect(findRun(seed, SECONDS, blocked(-0.5, 0.5))).toBeNull();
    expect(findRun(seed, SECONDS, blocked(-100, -90))).toBeNull();
    // Far enough for a car whose hand-over comes 8 s late (a sentence spoken again after a pause) and which then carries on for 4 s: 12 s at the drive's speed.
    expect(DRIVE_CLEAR_PAST_M).toBeGreaterThanOrEqual(12 * DRIVE_SPEED);
    expect(DRIVE_CLEAR_PAST_M).toBeLessThan(DRIVE_LEAD_M);
    expect(findRun(seed, SECONDS, blocked(-260, -255))).toBeNull();
    expect(findRun(seed, SECONDS, blocked(-DRIVE_CLEAR_PAST_M - 0.5, -DRIVE_CLEAR_PAST_M + 0.5))).toBeNull();
    expect(findRun(seed, SECONDS, blocked(-DRIVE_LEAD_M, -DRIVE_CLEAR_PAST_M - 0.5))).toEqual(driveRun(seed, SECONDS));
  }, timeLimit(120_000));

  it("is a run at exactly the least speed, and null under it", () => {
    // For a block k metres south, the seconds that make its length's speed the least: some k gives it to the bit.
    let at: { k: number; seconds: number } | null = null;
    for (let k = 400; k < 520 && at === null; k++) {
      const seconds = runOf(findRun(seed, 25, blocked(k + 0.5, 5000))).length / DRIVE_LEAST_SPEED;
      if (findRun(seed, seconds, blocked(k + 0.5, 5000))?.speed === DRIVE_LEAST_SPEED) at = { k, seconds };
    }
    expect(at).not.toBeNull();
    expect(findRun(seed, at!.seconds * 1.0001, blocked(at!.k + 0.5, 5000))).toBeNull();
    expect(findRun(seed, at!.seconds * 0.9999, blocked(at!.k + 0.5, 5000))).not.toBeNull();
  }, timeLimit(120_000));

  it("holds exactly the drive's speed on a full run, whatever the seconds", () => {
    // The seconds (30 to 50, in hundredths) where the length divided back by them is not 22 to the bit.
    const rounded: number[] = [];
    for (let i = 3000; i < 5000; i++) if ((DRIVE_SPEED * (i / 100)) / (i / 100) !== DRIVE_SPEED) rounded.push(i / 100);
    expect(rounded.length).toBe(83);
    expect(rounded[0]).toBe(30.03);
    for (const seconds of rounded) {
      const run = runOf(findRun(seed, seconds, () => true));
      expect(run.speed).toBe(DRIVE_SPEED);
      expect(run.length).toBe(DRIVE_SPEED * seconds);
    }
  }, timeLimit(120_000));

  it("gives no car and no start where the world has no run", () => {
    // A scene of no length has no run in any world.
    expect(driveRun(seed, 0)).toBeNull();
    expect(runCar(seed, 0)).toBeNull();
    expect(driveStart(seed, 0)).toBeNull();
  }, timeLimit(120_000));
});

describe("whether a place is clear", () => {
  it("is clear on an empty piece of the lane", () => {
    for (const seed of HEAVY_SEEDS) {
      const run = runOf(driveRun(seed, SECONDS));
      for (const d of [0, 200, 500]) {
        expect(reasonsAt(seed, laneX(seed, run.z + d), run.z + d)).toEqual([]);
        expect(clearAt(seed, laneX(seed, run.z + d), run.z + d)).toBe(true);
      }
    }
  }, timeLimit(120_000));

  const cases: readonly (readonly [string, string, (seed: number) => Iterable<readonly [number, number]>])[] = [
    ["a building's wall", "building", (seed) => besideRects(townSolids(seed).rects, townSolids(seed).ids.length)],
    ["a parked vehicle", "prop", (seed) => {
      const { anchor } = siteFor(seed);
      const v = standingVehicles(seed);
      return besideRects(Float64Array.from(v.flatMap((q) => [anchor.x + q.x, anchor.z + q.z, q.hx, q.hz, q.length / 2, q.width / 2])), v.length);
    }],
    ["a knockable", "knockable", (seed) => knockablesFor(seed).list.flatMap((k) => [[k.x + 1, k.z], [k.x - 1, k.z], [k.x, k.z + 1], [k.x, k.z - 1]] as const)],
    ["a railroad crossing", "crossing", (seed) => crossingsFor(planFor(seed), seed, siteFor(seed).anchor).map((c) => [c.x, c.z] as const)],
    ["a place off the paving", "off the paving", (seed) => [0, 200, 500].map((d) => [laneX(seed, runOf(driveRun(seed, SECONDS)).z + d) + 8, runOf(driveRun(seed, SECONDS)).z + d] as const)],
  ];
  for (const [name, reason, places] of cases) {
    it(`is not clear at ${name}, with nothing else against the place`, () => {
      const at = onlyPlace(reason, places);
      expect(at).not.toBeNull();
      expect(clearAt(at!.seed, at!.x, at!.z)).toBe(false);
    }, timeLimit(120_000));
  }

  it("is not clear on a trestle, the town's spur's or the main line's: no trestle's deck is paving", () => {
    // The estuary towns' spurs cross no water on a trestle (none of the 28 worlds has one), so the main line's trestles about the runs are asked too.
    let points = 0;
    for (const seed of ALL_SEEDS) {
      const track = spurOf(seed);
      if (track === null) continue;
      for (const t of track.trestles) for (const p of track.points.slice(t.from, t.to + 1)) {
        points++;
        expect(clearAt(seed, p.x, p.z), `seed ${seed} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false);
      }
    }
    for (const seed of HEAVY_SEEDS) {
      const run = runOf(driveRun(seed, SECONDS));
      for (const span of railSpansIn(seed, run.z - 2000, run.townZ + 2000)) {
        if (span.kind !== "trestle") continue;
        for (let z = span.a; z <= span.b; z += 5) {
          points++;
          expect(clearAt(seed, railCenterX(seed, z), z), `seed ${seed} at z ${z.toFixed(1)}`).toBe(false);
        }
      }
    }
    expect(points).toBeGreaterThan(0);
  }, timeLimit(120_000));
});

describe("the run up the highway", () => {
  for (const seed of HEAVY_SEEDS) {
    it(`seed ${seed}: heads north on clear paving and hands over ${DRIVE_LEAD_M} m before the town`, () => {
      const run = runOf(driveRun(seed, SECONDS));
      // North, as the highway runs 1.5 to 2 km south of the estuary towns: it bends up to 26 degrees off north there on seeds 7 and 8.
      expect(run.hz).toBeGreaterThan(0.89);
      expect(headingAgainstLane(seed, run)).toBeGreaterThan(0.9999);
      expect(run.speed).toBeGreaterThan(0);
      expect(run.speed).toBeLessThanOrEqual(DRIVE_SPEED);
      expect(run.length).toBeCloseTo(run.speed * SECONDS, 0);
      expect(run.townZ - run.handoverZ).toBeGreaterThanOrEqual(DRIVE_LEAD_M - 1);
      for (let d = 0; d <= run.length + DRIVE_LEAD_M; d += 8) expect(surfaceAt(seed, laneX(seed, run.z + d), run.z + d)).toBe(PAVED);
      expect(clearOf(seed, run)).toEqual([]);
      expect(driveRun(seed, SECONDS)).toBe(driveRun(seed, SECONDS));
      expect(digest(run)).toBe(PINNED[seed]);
      const car = runCar(seed, SECONDS)!;
      expect(car.speed).toBe(0);
      expect(car.seats).toEqual([0, 0, 0, 0]);
    }, timeLimit(120_000));
  }

  it("has the town's southern edge at the least z of the plan's blocks in the world, or at the lane's first touch of a railroad crossing up to the lead south of them, and the start in the lane", () => {
    let crossed = 0;
    for (const seed of HEAVY_SEEDS) {
      const run = runOf(driveRun(seed, SECONDS));
      const { anchor } = siteFor(seed);
      let least = Infinity;
      for (const b of planFor(seed).blocks) for (const p of b.polygon) least = Math.min(least, anchor.z + p.z);
      // Walked south from the blocks a metre at a time: the town's edge is the southernmost lane point a crossing touches before a clear lead.
      let edge = least;
      for (let z = least; z >= least - DRIVE_LEAD_M; z -= 1) {
        const x = laneX(seed, z);
        if (crossingsFor(planFor(seed), seed, anchor).some((c) => Math.sqrt((c.x - x) ** 2 + (c.z - z) ** 2) <= CLEAR + c.width / 2)) edge = z;
      }
      if (edge < least) crossed++;
      expect(run.townZ, `seed ${seed}`).toBeLessThanOrEqual(least);
      expect(run.townZ, `seed ${seed}`).toBeGreaterThan(edge - 1);
      expect(run.townZ, `seed ${seed}`).toBeLessThanOrEqual(edge);
      expect(run.x).toBeCloseTo(laneX(seed, run.z), 6);
      const car = runCar(seed, SECONDS)!;
      expect([car.id, car.x, car.z, car.hx, car.hz]).toEqual([1, run.x, run.z, run.hx, run.hz]);
      const start = driveStart(seed, SECONDS);
      expect(start).toEqual({ x: run.x, z: run.z, yaw: 0 });
    }
    // The estuary town's spur crosses the highway just south of its blocks on some of these worlds.
    expect(crossed).toBeGreaterThan(0);
  }, timeLimit(120_000));

  it("drives the full 37 s at 22 m/s on every seed the tests name: no run had to be shortened", () => {
    expect(HEAVY_SEEDS.filter((seed) => runOf(driveRun(seed, SECONDS)).speed < DRIVE_SPEED)).toEqual([]);
  }, timeLimit(120_000));
});
