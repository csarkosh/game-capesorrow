/**
 * What a wheel runs on over a rail trestle's deck and on a jetty's cap: the deck is the railroad's (TRACKS, as the rails are), the cap is paved. Both read open ground before, so a car there had the
 * open ground's grip, its rough ride and the grass's sound. The rule is a version of the place's tunables (`CAR_SURFACE_RULE`), not the wire's: two builds whose cars grip differently must not meet.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PAVED, TRACKS, OPEN } from "../../src/sim/car/types.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { CAR_SURFACE_TUNABLES } from "../../src/sim/town/carSurfaceVersion.js";
import { WALK_PROTOCOL } from "../../src/net.js";
import { bridgeOfValley, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { worldJetties } from "../../src/sim/town/jettyDeck.js";
import { railCenterX } from "../../src/sim/town/rail.js";
import { TRESTLE_HALF, trestleTopAt } from "../../src/sim/town/railDeck.js";
import { railSpansIn } from "../../src/sim/town/railSpans.js";
import { SEEDS } from "../town/sites.js";

const WORLDS: readonly number[] = [-1611845083, ...SEEDS];

describe("the surface on a trestle's deck", () => {
  it("is TRACKS along every main-line trestle of the 41 worlds, on the deck's width, and what it was beside it", () => {
    let trestles = 0;
    let samples = 0;
    for (const seed of WORLDS) {
      // Trestles stand where the line meets the sea: at the valleys' mouths.
      for (const k of [-2, -1, 0, 1, 2]) for (const s of railSpansIn(seed, (bridgeOfValley(seed, k) as Bridge).zA - 150, (bridgeOfValley(seed, k) as Bridge).zB + 150)) {
        if (s.kind !== "trestle") continue;
        trestles++;
        for (let z = s.a + 1; z <= s.b - 1; z += 5) {
          const cx = railCenterX(seed, z);
          for (const u of [-TRESTLE_HALF + 0.1, 0, TRESTLE_HALF - 0.1]) {
            expect(trestleTopAt(seed, cx + u, z), `seed ${seed} z ${z.toFixed(0)}`).not.toBeNull();
            expect(surfaceAt(seed, cx + u, z), `seed ${seed} trestle z ${z.toFixed(0)} u ${u}`).toBe(TRACKS);
            samples++;
          }
          // Just outside the deck's side: not the deck's rule.
          expect(surfaceAt(seed, cx + TRESTLE_HALF + 0.6, z), `seed ${seed} z ${z.toFixed(0)} beside`).not.toBe(TRACKS);
        }
      }
    }
    expect(trestles, "trestles in the worlds").toBeGreaterThan(20);
    expect(samples).toBeGreaterThan(500);
  }, 600_000);

  it("is TRACKS at the played world's main line trestle (x -316, z 6)", () => {
    expect(surfaceAt(20261121, railCenterX(20261121, 6), 6)).toBe(TRACKS);
  });
});

describe("the surface on a jetty's cap", () => {
  it("is PAVED along every jetty's cap of the 41 worlds, and open on its rubble mound", () => {
    let jetties = 0;
    for (const seed of WORLDS) {
      for (const j of worldJetties(seed)) {
        jetties++;
        for (let x = j.x0 + 0.5; x <= j.x1 - 0.5; x += 4) {
          for (const u of [-j.half + 0.2, 0, j.half - 0.2]) {
            expect(surfaceAt(seed, x, j.z + u), `seed ${seed} jetty x ${x.toFixed(0)} u ${u.toFixed(1)}`).toBe(PAVED);
          }
          expect(surfaceAt(seed, x, j.z + j.half + 1.5), `seed ${seed} jetty x ${x.toFixed(0)} beside`).toBe(OPEN);
        }
      }
    }
    expect(jetties, "jetties in the worlds").toBeGreaterThan(30);
  }, 600_000);
});

describe("the version", () => {
  it("is a tunable of the place (the level id), and the wire's protocol stands at 9", () => {
    expect(CAR_SURFACE_TUNABLES.CAR_SURFACE_RULE).toBe(4);
    expect(PORTASHTON_PLACE.tunables?.CAR_SURFACE_RULE).toBe(4);
    expect(WALK_PROTOCOL).toBe(9);
  });
});
