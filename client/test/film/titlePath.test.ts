import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COMFORT, checkPath } from "@csarkosh/engine/game/film/cameraPath";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { TITLE_SEED, titlePath } from "../../src/film/titlePath.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { planFor } from "../../src/sim/town/planFor.js";

const SEEDS = [TITLE_SEED, 7, 20261121];

describe("the title path", () => {
  for (const seed of SEEDS) {
    it(`is comfortable and starts over water, seed ${seed}`, () => {
      const path = titlePath(seed);
      expect(checkPath(path, 24, COMFORT, filmGroundAt(seed))).toEqual([]);
      const k = path.keys[0]!;
      expect(elevationAt(seed, k.at[0], k.at[2])).toBeLessThan(SEA_LEVEL);
    });
    it(`looks inland across the water at the waterfront at every key, and stays over water, seed ${seed}`, () => {
      const { seaward } = planFor(seed).quay;
      for (const k of titlePath(seed).keys) {
        // The point looked at is on the land side of the camera, along the shore's seaward normal.
        expect((k.look[0] - k.at[0]) * seaward.x + (k.look[2] - k.at[2]) * seaward.z).toBeLessThan(0);
        expect(elevationAt(seed, k.at[0], k.at[2])).toBeLessThan(SEA_LEVEL);
      }
    });
  }
  it("sees the town's made ground", () => {
    const { anchor } = siteFor(TITLE_SEED);
    const q = planFor(TITLE_SEED).quay;
    const w = q.wet[0]!;
    const wx = (w.a.x + w.b.x) / 2 + anchor.x, wz = (w.a.z + w.b.z) / 2 + anchor.z;
    // The quay's own ground stands well above the sea: the town's made ground is in elevationAt (the coast there is a shelf of a few metres).
    expect(elevationAt(TITLE_SEED, wx - q.seaward.x * 10, wz - q.seaward.z * 10)).toBeGreaterThan(SEA_LEVEL + 1);
  });
});
