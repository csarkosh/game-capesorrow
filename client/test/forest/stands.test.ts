/**
 * What the glade stage moves and what it does not: the forest's tunables are in the place's (so the level id moves, and a thread that lacks them does not meet one that has them), and the town's and the stops' versions stand.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { WALK_PROTOCOL } from "../../src/net.js";
import { FOREST_GEN, FOREST_TUNABLES } from "../../src/sim/forest/tunables.js";
import { GROUND_TUNABLES } from "../../src/sim/town/ground.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { TOWN_GEN } from "../../src/sim/town/version.js";
import { VERGE_TUNABLES } from "../../src/sim/town/verge.js";
import { ROADSIDE_GEN } from "../../src/sim/roadside/tunables.js";

describe("the versions and the level id", () => {
  it("leave the town's and the stops' versions where they stand", () => {
    expect(TOWN_GEN).toBe(44);
    expect(GROUND_TUNABLES.TOWN_GROUND).toBe(20);
    expect(VERGE_TUNABLES.VERGE_GEN).toBe(5);
    expect(WALK_PROTOCOL).toBe(9);
    expect(ROADSIDE_GEN).toBe(4);
  });

  it("spreads the forest's tunables into the place's, each with its own value", () => {
    expect(FOREST_GEN).toBe(3);
    const placed = PORTASHTON_PLACE.tunables ?? {};
    for (const [key, v] of Object.entries(FOREST_TUNABLES)) expect(placed[key], `${key} is in the place's tunables`).toBe(v);
    for (const key of ["PATH_STEP", "PATH_WOBBLE", "PATH_WAVE", "PATH_END", "PATH_EASE", "PATH_SALT", "PATH_BAND_COVER", "PATH_BAND_COVER_RAMP", "PATH_BAND_TREE", "PATH_BAND_TREE_RAMP", "VALLEY_KEEP"]) expect(Object.keys(placed), key).toContain(key);
    expect(Object.keys(FOREST_TUNABLES)).toHaveLength(22);
  });
});
