/**
 * What stands round the coast highway's bridges at the valleys other than the town's: the corridor's verge paint does not run across the river's bank under the deck (it gives way over the channel as the
 * town's does, `mouthOpen`), and no tree stands against a tower or beside the deck's ends (`bridgeForestOpen`). The town's own valley is as it was: its mouth is the estuary record's, and its forest is the plan's.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { bridgeOfValley, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { VERGE_MOUTH_RAMP, VERGE_TUNABLES, bridgeForestOpen, corridorWeight, mouthOpen } from "../../src/sim/town/verge.js";

const SEEDS: readonly number[] = [20261121, 7, 1];
const FAR_VALLEYS: readonly number[] = [-2, -1, 1, 2];
const bridge = (seed: number, k: number): Bridge => bridgeOfValley(seed, k) as Bridge;

describe("the corridor's verge across a river's mouth", () => {
  it("gives way over the channel at every valley's bridge, as it does at the town's: 0 within the channel's half width of the axis, 1 past its ramp, in between rising", () => {
    for (const seed of SEEDS) {
      for (const k of FAR_VALLEYS) {
        const b = bridge(seed, k);
        for (const side of [-1, 1]) {
          expect(mouthOpen(seed, b.axisZ + side * (b.channelHalf - 1)), `seed ${seed} valley ${k}`).toBe(0);
          expect(mouthOpen(seed, b.axisZ + side * (b.channelHalf + VERGE_MOUTH_RAMP + 1)), `seed ${seed} valley ${k}`).toBe(1);
          const mid = mouthOpen(seed, b.axisZ + side * (b.channelHalf + VERGE_MOUTH_RAMP / 2));
          expect(mid, `seed ${seed} valley ${k}`).toBeGreaterThan(0.3);
          expect(mid, `seed ${seed} valley ${k}`).toBeLessThan(0.7);
        }
        // The corridor's own weight on the highway's line and on its verge, over the channel: none.
        const z = b.axisZ;
        for (const u of [0, ROAD_BED_HALF + 2, -12, -30]) expect(corridorWeight(seed, roadCenterX(seed, z) + u, z), `seed ${seed} valley ${k} u ${u}`).toBe(0);
      }
    }
  });

  it("is monotone from the channel out to the open road at a far valley, and 1 on the open road between valleys", () => {
    const seed = 20261121;
    const b = bridge(seed, 1);
    let last = 0;
    for (let d = b.channelHalf; d <= b.channelHalf + VERGE_MOUTH_RAMP; d += 0.5) {
      const v = mouthOpen(seed, b.axisZ + d);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    for (const z of [-3000, 3000, 5000, (b.zB + (bridge(seed, 2).zA)) / 2]) expect(mouthOpen(seed, z)).toBe(1);
  });

  it("leaves the town's mouth as it was: the estuary record's axis and channel, none farther than the cove's reach of it", () => {
    for (const seed of SEEDS) {
      const est = siteFor(seed).estuary;
      expect(est, `seed ${seed}`).toBeDefined();
      if (est === undefined) continue;
      for (let zr = -400; zr <= 400; zr += 7) {
        const d = Math.abs(zr - est.axisZ);
        const inside = d <= est.channel.half;
        if (inside) expect(mouthOpen(seed, COVE_Z + zr), `seed ${seed} zr ${zr}`).toBe(0);
        if (d >= est.channel.half + VERGE_MOUTH_RAMP || Math.abs(zr) > 160) {
          if (Math.abs(zr) > 160 || d >= est.channel.half + VERGE_MOUTH_RAMP) expect(mouthOpen(seed, COVE_Z + zr), `seed ${seed} zr ${zr}`).toBe(1);
        }
      }
    }
  });
});

describe("the forest round a bridge", () => {
  /** The feature mask's tree weight the place gives at a point (the engine's own question, with the place's hooks). */
  const tree = (seed: number, x: number, z: number): number => (PORTASHTON_PLACE.featureMask as NonNullable<typeof PORTASHTON_PLACE.featureMask>)(seed, x, z, elevationAt(seed, x, z)).tree;

  it("is shut on the span, at the pylons and beside the deck's ends at every valley's bridge, either side of the road, and open past the clearing", () => {
    for (const seed of SEEDS) {
      for (const k of FAR_VALLEYS) {
        const b = bridge(seed, k);
        for (const z of [b.zA - 20, b.zA - 8, b.zA, (b.zA + b.zB) / 2, b.zB, b.zB + 8, b.zB + 20]) {
          for (const u of [-18, -12, 10, 12, 14, 18]) {
            expect(tree(seed, roadCenterX(seed, z) + u, z), `seed ${seed} valley ${k} z ${z.toFixed(0)} u ${u}`).toBe(0);
          }
        }
        // Beyond the clearing and its ramp the forest is the forest's own (the engine's mask there is the town's: open where no plan reaches).
        expect(tree(seed, roadCenterX(seed, b.zA - 80) + 40, b.zA - 80), `seed ${seed} valley ${k}: open 80 m before the span`).toBe(1);
        expect(tree(seed, roadCenterX(seed, b.zB + 80) + 40, b.zB + 80), `seed ${seed} valley ${k}: open 80 m after the span`).toBe(1);
        expect(tree(seed, roadCenterX(seed, b.zA - 20) + 60, b.zA - 20), `seed ${seed} valley ${k}: open 60 m inland`).toBe(1);
      }
    }
  });

  it("rises over a ramp, never a step: the tree weight along a line away from the span is non-decreasing", () => {
    const seed = 20261121;
    const b = bridge(seed, -1);
    let last = 0;
    for (let d = 0; d <= 60; d += 1) {
      const z = b.zA - d;
      const v = tree(seed, roadCenterX(seed, z) + 40, z);
      expect(v).toBeGreaterThanOrEqual(last - 1e-9);
      last = v;
    }
    expect(last).toBe(1);
  });

  it("leaves the town's own bridge to the plan: the mask there is the one the plan and the rail give", () => {
    // (Its answers are held to the bit by groundDigest.test.ts; here that the new function has no say at valley 0.)
    const seed = 20261121;
    const b = bridge(seed, 0);
    for (const z of [b.zA - 30, b.zA - 10, b.zB + 10, b.zB + 30]) {
      for (const u of [12, 24, 40]) expect(bridgeForestOpen(seed, roadCenterX(seed, z) + u, z), `z ${z.toFixed(0)} u ${u}`).toBe(1);
    }
  });

  it("is named in the verge's tunables, which are the place's, so the level id moves with it", () => {
    expect(VERGE_TUNABLES.VERGE_GEN).toBe(5);
    for (const key of ["VERGE_BRIDGE_ALONG", "VERGE_BRIDGE_ACROSS", "VERGE_BRIDGE_RAMP"]) {
      expect(Number.isFinite(VERGE_TUNABLES[key]), key).toBe(true);
      expect(PORTASHTON_PLACE.tunables?.[key], key).toBe(VERGE_TUNABLES[key]);
    }
  });
});
