import { describe, expect, it } from "vitest";
import { createGroundField, type GroundField } from "@csarkosh/engine/sim/ground";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import "../../src/coast.js";
import { walkGround } from "../../src/sim/car/start.js";
import { withBridges } from "../../src/sim/town/bridgeDeck.js";
import { withDecks } from "../../src/sim/town/decks.js";
import { withTrestles } from "../../src/sim/town/railDeck.js";
import { townStart } from "../../src/sim/town/start.js";
import { withStreets } from "../../src/sim/town/streetField.js";

/**
 * The ground the game is walked and driven on is the engine's ground field under the streets, the decks and the
 * trestles, and the engine's field keeps its last answers. A kept answer is the base field's alone, so the walked
 * ground over a field that keeps answers gives, at every point and in every order of asks, what it gives over a field
 * that keeps none.
 */
const SEED = 20261121;
type Vec = { x: number; y: number; z: number };

function asks(ground: GroundField, x: number, z: number, out: Vec): number[] {
  const h = ground.heightAt(x, z);
  ground.normalAt(x, z, out);
  const stand = ground.standNormalY?.(x, z) ?? Number.NaN;
  return [h, out.x, out.y, out.z, stand];
}

describe("the walked ground over the engine's kept answers", () => {
  it("answers as the walked ground over a field that keeps none, to the bit, along a drive through the town and out of it", () => {
    const kept = walkGround(SEED);
    // (The walked ground has the highway's bridge outermost since the bridge is ground: the bare field is wrapped as it is.)
    const bare = withBridges(withTrestles(withDecks(withStreets(createGroundField(SEED, null, true, false), SEED), SEED), SEED), SEED);
    const start = townStart(SEED);
    const a: Vec = { x: 0, y: 0, z: 0 };
    const b: Vec = { x: 0, y: 0, z: 0 };
    let points = 0;
    let differ = 0;
    const heights = new Set<number>();
    // A car's tick asks four wheel points and two axle points, then asks them again and once more at the next tick's
    // start: here six points round the highway's centre, each asked three times in the order a tick asks them, every
    // half metre for 1,500 m north from the town's start, and the same across a street beside it.
    const offsets: readonly (readonly [number, number])[] = [[-0.8, 1.4], [0.8, 1.4], [-0.8, -1.4], [0.8, -1.4], [0, 1.4], [0, -1.4]];
    for (const side of [0, 14, -9]) {
      for (let s = 0; s < 3000; s++) {
        const z = start.z - 150 + s * 0.5;
        const cx = roadCenterX(SEED, z) + side;
        for (let pass = 0; pass < 3; pass++) {
          for (const [dx, dz] of offsets) {
            const got = asks(kept, cx + dx, z + dz, a);
            const want = asks(bare, cx + dx, z + dz, b);
            for (let i = 0; i < got.length; i++) if (!Object.is(got[i], want[i])) differ++;
            points++;
            heights.add(got[0] as number);
          }
        }
      }
    }
    expect(points).toBe(3 * 3000 * 3 * 6);
    expect(differ).toBe(0);
    // The walk is over real, varied ground: many distinct heights.
    expect(heights.size).toBeGreaterThan(10_000);
  }, timeLimit(240_000));
});
