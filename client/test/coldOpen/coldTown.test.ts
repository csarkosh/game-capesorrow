import { describe, expect, it } from "vitest";
import { ALLEY, STAIR, STREET, type Seg } from "../../src/game/map/mapData.js";
import { buildGraph } from "../../src/game/map/mapRoute.js";
import { SPOT_STEP, crossingsAhead, spotsOf } from "../../src/game/coldOpen/coldTown.js";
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
