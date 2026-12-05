/**
 * What the pull-off's stage moves and what it does not: the stops' tunables are in the place's (so the level id moves, and a thread that lacks them does not meet one that has them), and the versions that guard the town stand.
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
  it("leave the town's versions where they stand: TOWN_GEN 44, TOWN_GROUND 20, VERGE_GEN 5, WALK_PROTOCOL 8", () => {
    expect(TOWN_GEN).toBe(44);
    expect(GROUND_TUNABLES.TOWN_GROUND).toBe(20);
    expect(VERGE_TUNABLES.VERGE_GEN).toBe(5);
    expect(WALK_PROTOCOL).toBe(8);
    expect(ROADSIDE_GEN).toBe(4);
  });

  it("spreads the stops' tunables into the place's, each with its own value, so the level id moves with them", () => {
    const placed = PORTASHTON_PLACE.tunables ?? {};
    for (const [key, v] of Object.entries(ROADSIDE_TUNABLES)) expect(placed[key], `${key} is in the place's tunables`).toBe(v);
    expect(placed.ROADSIDE_GROUND).toBe(3);
    expect(ROADSIDE_TUNABLES.ROADSIDE_GROUND).toBe(3);
    for (const v of Object.values(ROADSIDE_TUNABLES)) expect(Number.isFinite(v)).toBe(true);
    expect(ROADSIDE_TUNABLES.ROADSIDE_GEN).toBe(4);
    // The far windows' own: the version, the window, the lattice, the pacing, the share and the salts, in the level id.
    expect(ROADSIDE_TUNABLES.ROADSIDE_FAR_GEN).toBe(1);
    expect(placed.ROADSIDE_FAR_GEN).toBe(1);
    expect([ROADSIDE_TUNABLES.FAR_LENGTH, ROADSIDE_TUNABLES.FAR_EDGE, ROADSIDE_TUNABLES.FAR_PACE_FLOOR]).toEqual([8192, 512, 600]);
    expect([0, 1, 2, 3, 4, 5, 6].map((q) => ROADSIDE_TUNABLES[`FAR_LO_${q}`])).toEqual([512, 1536, 2560, 3072, 5120, 5632, 6656]);
    expect([0, 1, 2, 3, 4, 5, 6].map((q) => ROADSIDE_TUNABLES[`FAR_HI_${q}`])).toEqual([1536, 2560, 3072, 5120, 5632, 6656, 7680]);
    expect([ROADSIDE_TUNABLES.FAR_SHARE_PULL, ROADSIDE_TUNABLES.FAR_SHARE_BEACH, ROADSIDE_TUNABLES.FAR_SHARE_GAS]).toEqual([1, 1, 1]);
    expect([ROADSIDE_TUNABLES.FAR_GAS_WIDE_LO, ROADSIDE_TUNABLES.FAR_GAS_WIDE_HI]).toEqual([2560, 5632]);
    for (const key of ["FAR_SALT_STOP", "FAR_SALT_FILL", "FAR_BIAS", "FAR_NUMBER_BASE", "FAR_ID_BASE"]) expect(ROADSIDE_TUNABLES[key], key).toBeGreaterThan(0);
    for (const key of ["PACE_MIN", "PACE_MAX", "PACE_FLOOR", "PACE_PICK", "GAS_GAP", "BEACH_GAP"]) expect(ROADSIDE_TUNABLES[key], key).toBeGreaterThan(0);
    expect([ROADSIDE_TUNABLES.PACE_MIN, ROADSIDE_TUNABLES.PACE_MAX, ROADSIDE_TUNABLES.PACE_FLOOR, ROADSIDE_TUNABLES.PACE_PICK, ROADSIDE_TUNABLES.GAS_GAP, ROADSIDE_TUNABLES.BEACH_GAP]).toEqual([1000, 2200, 600, 1000, 6000, 3000]);
  });
});
