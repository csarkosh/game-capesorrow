/**
 * The railroad's main line over a river's mouth: `groundWithoutRail` reads the valley's ground and the engine's highway corridor (`roadCorridorOverD`, which takes away the corridor's fill under
 * the bridge's span), so the water under the line is the channel's and the line crosses it on a trestle, whatever the town's made ground: on every seed.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { TRESTLE_LENGTH, WET_LEVEL, lineGroundAt, railSpansIn } from "../../src/sim/town/railSpans.js";
import { SEEDS } from "../town/sites.js";

const ALL: readonly number[] = [...SEEDS, 2234311469];

describe("the main line over the river's channel", () => {
  it("crosses it on a trestle that covers all the water under the line, on every seed", () => {
    const lengths: number[] = [];
    for (const seed of ALL) {
      // The water under the line (the scan's own step is 4 m).
      let wlo = Infinity;
      let whi = -Infinity;
      for (let z = -300; z <= 300; z += 2) {
        if (lineGroundAt(seed, z) < WET_LEVEL) {
          wlo = Math.min(wlo, z);
          whi = Math.max(whi, z);
        }
      }
      expect(whi - wlo, `seed ${seed} wet ground under the line`).toBeGreaterThan(40);
      const covering = railSpansIn(seed, -600, 600).filter((s) => s.kind === "trestle" && s.a <= wlo + 4 && s.b >= whi - 4);
      expect(covering.length, `seed ${seed} trestle`).toBe(1);
      const t = covering[0]!;
      expect(t.b - t.a, `seed ${seed}`).toBeGreaterThan(TRESTLE_LENGTH);
      expect(t.depth, `seed ${seed}`).toBeGreaterThan(2.5);
      lengths.push(t.b - t.a);
    }
    lengths.sort((a, b) => a - b);
    process.stderr.write(`trestle over the channel: ${lengths.length} seeds, ${lengths[0]} to ${lengths[lengths.length - 1]} m, median ${lengths[lengths.length >> 1]}\n`);
  });
});
