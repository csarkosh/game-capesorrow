/**
 * What this stage does not move: the stops are in no ground, mask or surface, so the place's tunables (and so the level id) are the town's alone, and the versions that guard the town stand.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { WALK_PROTOCOL } from "../../src/net.js";
import { GROUND_TUNABLES } from "../../src/sim/town/ground.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { TOWN_GEN } from "../../src/sim/town/version.js";
import { VERGE_TUNABLES } from "../../src/sim/town/verge.js";
import { ROADSIDE_GEN, ROADSIDE_TUNABLES } from "../../src/sim/roadside/tunables.js";

describe("the versions and the level id", () => {
  it("leave the town's versions where they stand: TOWN_GEN 44, TOWN_GROUND 20, VERGE_GEN 4, WALK_PROTOCOL 7", () => {
    expect(TOWN_GEN).toBe(44);
    expect(GROUND_TUNABLES.TOWN_GROUND).toBe(20);
    expect(VERGE_TUNABLES.VERGE_GEN).toBe(4);
    expect(WALK_PROTOCOL).toBe(7);
    expect(ROADSIDE_GEN).toBe(3);
  });

  it("does not spread the stops' tunables into the place's, so the level id does not move", () => {
    const placed = PORTASHTON_PLACE.tunables ?? {};
    for (const key of Object.keys(ROADSIDE_TUNABLES)) expect(key in placed, `${key} is in the place's tunables`).toBe(false);
    for (const v of Object.values(ROADSIDE_TUNABLES)) expect(Number.isFinite(v)).toBe(true);
    expect(ROADSIDE_TUNABLES.ROADSIDE_GEN).toBe(3);
    for (const key of ["PACE_MIN", "PACE_MAX", "PACE_FLOOR", "PACE_PICK", "GAS_GAP", "BEACH_GAP"]) expect(ROADSIDE_TUNABLES[key], key).toBeGreaterThan(0);
    expect([ROADSIDE_TUNABLES.PACE_MIN, ROADSIDE_TUNABLES.PACE_MAX, ROADSIDE_TUNABLES.PACE_FLOOR, ROADSIDE_TUNABLES.PACE_PICK, ROADSIDE_TUNABLES.GAS_GAP, ROADSIDE_TUNABLES.BEACH_GAP]).toEqual([1000, 2200, 600, 1000, 6000, 3000]);
  });
});
