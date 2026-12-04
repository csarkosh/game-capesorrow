import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coverD } from "../../src/sim/town/cover.js";
import { planFor } from "../../src/sim/town/planFor.js";

/**
 * The town's cover, to the bit. The cover is read wherever the ground is, and its windows were made to answer in plain
 * numbers and not in small objects (they were about 2 GB of a load's short-lived memory). A change of that kind must
 * change no number: these digests are of the value and both slopes at 200,000 points a seed, with the outlying lots'
 * windows and without, as they were before it. They were taken again at generator 30 (350f0e25, 9247e518 and 8b46ae71 were generator 29's: the working port's blocks (the terminal's row along its berth, the mill's, the industrial blocks), the terminal's made ground and the docks moved every window; the arithmetic of the cover did not change). They were taken again at generator 29 (c164e1fd, d7654ccf and 3c167146 were generator 28's, over the window that began at x = -700: the houses came back and the company's plat moved, and the window now begins at x = 200, over the town; the arithmetic of the cover did not change). They were taken again at generator 28 (84f22fab, d33025a2 and 956c3921 were generator 27's: the blocks were laid on the river's banks, so every plan moved and every block's window did; the arithmetic of the cover was not touched).
 */
// (Taken again at generator 39 for world 1 alone (44658c2f before: its Coast Guard's block is a block of the cover's); the played world's and world 6's stood.)
// (Taken again at generator 37 for worlds 20261121 and 1, 13e97d51 and 979b9894 before: the highway strip's blocks and the houses beside it; world 6's stood.)
const DIGESTS: readonly (readonly [number, string])[] = [[20261121, "696ba3a1"], [1, "36109ab7"], [6, "42704c59"]];

describe("the town's cover", () => {
  it("is to the bit what it was, on three seeds", () => {
    const f = new Float64Array(1);
    const u = new Uint32Array(f.buffer);
    for (const [seed, digest] of DIGESTS) {
      const plan = planFor(seed);
      let h = 0x811c9dc5;
      let edge = 0;
      const mix = (v: number): void => {
        f[0] = v;
        h = Math.imul(h ^ (u[0] as number), 0x01000193);
        h = Math.imul(h ^ (u[1] as number), 0x01000193);
      };
      for (let i = 0; i < 400; i++) {
        for (let j = 0; j < 500; j++) {
          // The window starts at x = 200 (it began at -700 on the cove): the town on the estuary stands from x = 250 to 1,550, so the window lies over the waterfront, the hill and the industrial bank.
          const x = 200 + i * 3.37 + (j % 7) * 0.13;
          const z = -900 + j * 3.61 + (i % 5) * 0.11;
          for (const lots of [true, false]) {
            const c = coverD(plan, x, z, lots);
            mix(c.v);
            mix(c.dx);
            mix(c.dz);
            if (c.v > 0 && c.v < 1) edge++;
          }
        }
      }
      // Enough of the points are on a window's fading edge, where the arithmetic is: a digest of zeros and ones would hold nothing (155,000 to 175,000 of the 400,000 on the three seeds; the old window over the cove held 49,000 to 63,000 and its floor was 50,000).
      expect(edge, String(seed)).toBeGreaterThan(100000);
      expect((h >>> 0).toString(16), String(seed)).toBe(digest);
    }
  }, timeLimit(120_000));
});
