import { describe, expect, it } from "vitest";
import { ALLEY, STAIR, STREET, type Seg } from "../../src/game/map/mapData.js";
import { buildGraph } from "../../src/game/map/mapRoute.js";
import { CROSSING_REACH, LOOKOUT_STEP, SPOT_STEP, crossingsAhead, lookoutsAhead, spotsOf } from "../../src/game/coldOpen/coldTown.js";
import { PITCH, gridGraph } from "./fixtureTown.js";

/** The town as the director reads it: where the creature may stand, and the crossing the player comes to next. */

const seg = (x0: number, z0: number, x1: number, z1: number, cls = STREET): Seg => ({ x0, z0, x1, z1, w: 8, cls, name: "s", rw: 20 });

describe("the spots the creature may stand on", () => {
  it("are the streets' nodes and points every ten metres along them, never on an alley or a stair, a junction where three ways meet", () => {
    // A tee: a street along x, a street up from its middle, an alley and a stair off its far end.
    const g = buildGraph([seg(0, 0, 100, 0), seg(50, 0, 50, 60), seg(100, 0, 100, 40, ALLEY), seg(0, 0, 0, -40, STAIR)]);
    const s = spotsOf(g);
    const at = (x: number, z: number): number => {
      for (let i = 0; i < s.count; i++) if (Math.hypot((s.x[i] as number) - x, (s.z[i] as number) - z) < 0.01) return i;
      return -1;
    };
    // The tee's node is a junction; a street's end is a spot, not a junction.
    expect(s.junction[at(50, 0)]).toBe(1);
    expect(at(0, 0)).toBeGreaterThanOrEqual(0);
    expect(s.junction[at(0, 0)]).toBe(0);
    // Along the streets every SPOT_STEP metres.
    expect(SPOT_STEP).toBe(10);
    for (const [x, z] of [[10, 0], [40, 0], [60, 0], [50, 30]]) expect(at(x as number, z as number), `${x},${z}`).toBeGreaterThanOrEqual(0);
    // Nothing on the alley or the stair, but for the alley's mouth, which is the street's end.
    for (let i = 0; i < s.count; i++) {
      const x = s.x[i] as number;
      const z = s.z[i] as number;
      expect(x === 100 && z > 0, `${x},${z}`).toBe(false);
      expect(x === 0 && z < 0, `${x},${z}`).toBe(false);
    }
  });
});

describe("the crossings ahead", () => {
  it("are the junctions along the street the way the player goes, nearest first", () => {
    const g = gridGraph();
    // On the street at x = 240, going north from z = 100: the crossings at z = 160 and 240 (the next, at 320, is past the reach).
    expect(crossingsAhead(g, 240, 100, 0, 1)).toEqual([{ x: 240, z: 160 }, { x: 240, z: 240 }]);
    // Going south: at z = 80, then the tee at the grid's edge.
    expect(crossingsAhead(g, 240, 100, 0, -1)).toEqual([{ x: 240, z: 80 }, { x: 240, z: 0 }]);
    // No more than asked for.
    expect(crossingsAhead(g, 240, 100, 0, 1, 400, 3)).toHaveLength(3);
    // A step past a crossing, it is the next one, not the one just crossed.
    expect(crossingsAhead(g, 240, PITCH * 2 + 2, 0, 1)[0]).toEqual({ x: 240, z: 240 });
  });

  it("go on round a bend, and are none across the street, off the streets, or past its reach", () => {
    // A street that bends, then meets a cross street 120 m on.
    const g = buildGraph([seg(0, 0, 0, 50), seg(0, 50, 40, 110), seg(-30, 110, 80, 110)]);
    const [c] = crossingsAhead(g, 0, 10, 0, 1);
    expect(c).toBeDefined();
    expect(c!.z).toBeCloseTo(110, 6);
    expect(c!.x).toBeCloseTo(40, 6);
    // Facing across the street, not along it.
    expect(crossingsAhead(g, 0, 10, 1, 0)).toEqual([]);
    // Far from every street.
    expect(crossingsAhead(g, 500, 500, 0, 1)).toEqual([]);
    // A dead end ahead.
    expect(crossingsAhead(buildGraph([seg(0, 0, 0, 100)]), 0, 10, 0, 1)).toEqual([]);
    // Beyond the reach asked.
    expect(crossingsAhead(g, 0, 10, 0, 1, 50)).toEqual([]);
  });
});

describe("the lookouts ahead", () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

  it("are points every ten metres along the street the way the player goes, as far as asked, and the crossings within that, in order along it, each with the way out of it", () => {
    const g = gridGraph();
    expect(LOOKOUT_STEP).toBe(10);
    // To 60 m: the points at 110 ... 160 (the last one the crossing's place), and the crossing at 160.
    expect(lookoutsAhead(g, 240, 100, 0, 1, 60).map((l) => [l.x, l.z, l.along, l.crossing])).toEqual([
      [240, 110, 10, false], [240, 120, 20, false], [240, 130, 30, false], [240, 140, 40, false], [240, 150, 50, false],
      [240, 160, 60, true], [240, 160, 60, false],
    ]);
    // To the crossings' reach: the points every ten metres to 150 m on, and the crossings at 160 and 240 among them.
    const looks = lookoutsAhead(g, 240, 100, 0, 1, CROSSING_REACH);
    expect(looks.filter((l) => !l.crossing).map((l) => [l.x, l.z, l.along])).toEqual(Array.from({ length: 15 }, (_, k) => [240, 110 + 10 * k, 10 + 10 * k]));
    expect(looks.filter((l) => l.crossing).map((l) => [l.x, l.z, l.along])).toEqual([[240, 160, 60], [240, 240, 140]]);
    expect(looks.findIndex((l) => l.crossing && l.z === 240)).toBe(looks.findIndex((l) => l.z === 240));
    for (const l of looks) expect([l.dx, l.dz]).toEqual([0, 1]);
    // The crossings are the crossings ahead.
    expect(looks.filter((l) => l.crossing).map(({ x, z }) => ({ x, z }))).toEqual(crossingsAhead(g, 240, 100, 0, 1));
  });

  it("follow the street round a bend, the way out of a crossing being the way straight on", () => {
    const g = buildGraph([seg(0, 0, 0, 50), seg(0, 50, 40, 110), seg(-30, 110, 80, 110)]);
    const looks = lookoutsAhead(g, 0, 10, 0, 1, CROSSING_REACH);
    const points = looks.filter((l) => !l.crossing);
    expect(points.map((l) => l.along).slice(0, 6)).toEqual([10, 20, 30, 40, 50, 60]);
    // Up the first leg, then along the bend's.
    expect(near(points[2]!.x, 0) && near(points[2]!.z, 40)).toBe(true);
    const leg = Math.hypot(40, 60);
    expect(points[4]!.x).toBeCloseTo((40 * 10) / leg, 6);
    expect(points[4]!.z).toBeCloseTo(50 + (60 * 10) / leg, 6);
    expect(points[5]!.dx).toBeCloseTo(40 / leg, 6);
    expect(points[5]!.dz).toBeCloseTo(60 / leg, 6);
    // The crossing at the cross street, its way out straight on: east.
    const [c] = looks.filter((l) => l.crossing);
    expect(c!.x).toBeCloseTo(40, 6);
    expect(c!.z).toBeCloseTo(110, 6);
    expect(c!.along).toBeCloseTo(40 + leg, 6);
    expect([c!.dx, c!.dz]).toEqual([1, 0]);
  });

  it("are points straight along the way, and no crossing, off the streets or across one", () => {
    const g = gridGraph();
    const straight = (x: number, z: number, dx: number, dz: number) => [10, 20, 30, 40, 50, 60].map((s) => [x + dx * s, z + dz * s]);
    for (const [x, z, dx, dz] of [[500, 5000, 0, 1], [240, 100, 1, 0]] as const) {
      const looks = lookoutsAhead(g, x, z, dx, dz, 60);
      expect(looks.some((l) => l.crossing)).toBe(false);
      expect(looks.map((l) => [l.x, l.z])).toEqual(straight(x, z, dx, dz));
    }
  });
});
