/**
 * The ground a car is drawn on (`game/car/drivenGround.ts`) is the ground the simulation drives it on, wherever a deck or a span stands
 * over the land: on the highway's bridge, on the town bridge, on a jetty's cap and on the approaches to them, the height the drawn car
 * is stood at is the simulation's ground there, not the bank's or the river bed's under the deck.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { carPose, newCarPose } from "../../src/game/car/carPose.js";
import { drivenGround } from "../../src/game/car/drivenGround.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { newCar, walkGround } from "../../src/sim/car/start.js";
import { worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { worldJetties } from "../../src/sim/town/jettyDeck.js";
import { townSpanOf } from "../../src/sim/town/townBridgeDeck.js";

const SEEDS: readonly number[] = [20261121, 1, 7, 5, 11];
/** How far the drawn ground may stand from the simulation's under a wheel, metres: the drawn ground's own small lift, and the land's on an approach. */
const NEAR = 0.1;
/** How far past a span's ends the approach is read, metres. */
const APPROACH = 12;

/** The largest distance between the drawn car's ground and the simulation's along a span and its approaches, across the lanes, and where. */
function worst(seed: number, b: Bridge, across: number): { gap: number; at: string } {
  const sim = walkGround(seed);
  const drawn = drivenGround(townGround(seed));
  let gap = 0;
  let at = "";
  for (let z = b.zA - APPROACH; z <= b.zB + APPROACH; z += 2) {
    for (let u = -across; u <= across; u += across) {
      const x = b.centreX(z) + u;
      const d = Math.abs(drawn(x, z) - sim.heightAt(x, z));
      if (d > gap) {
        gap = d;
        at = `x ${x.toFixed(1)} z ${z.toFixed(1)}: drawn ${drawn(x, z).toFixed(2)}, driven ${sim.heightAt(x, z).toFixed(2)}`;
      }
    }
  }
  return { gap, at };
}

describe("the ground a car is drawn on", () => {
  for (const seed of SEEDS) {
    it(`is the highway bridge's deck along its span and approaches (world ${seed})`, () => {
      const spans = worldSpans(seed);
      expect(spans.length).toBeGreaterThan(0);
      for (const b of spans) {
        const w = worst(seed, b, 3);
        expect(w.gap, w.at).toBeLessThan(NEAR);
      }
    });

    it(`is the town bridge's deck where the world has one (world ${seed})`, () => {
      const span = townSpanOf(seed);
      if (span === null) return;
      const w = worst(seed, span, 2);
      expect(w.gap, w.at).toBeLessThan(NEAR);
    });

    it(`is a jetty's cap along it (world ${seed})`, () => {
      const sim = walkGround(seed);
      const drawn = drivenGround(townGround(seed));
      for (const j of worldJetties(seed)) {
        for (let x = j.x0 + 2; x <= j.x1 - 2; x += 5) {
          expect(Math.abs(drawn(x, j.z) - sim.heightAt(x, j.z)), `jetty at x ${x.toFixed(1)} z ${j.z.toFixed(1)}`).toBeLessThan(NEAR);
        }
      }
    });
  }

  it("stands the drawn car on the highway bridge's deck at the middle of the span, level", () => {
    const seed = 20261121;
    const b = worldSpans(seed)[0] as Bridge;
    const z = (b.zA + b.zB) / 2;
    const m = b.centreX(z + 0.5) - b.centreX(z - 0.5);
    const len = Math.sqrt(1 + m * m);
    const car = { ...newCar(seed, 1), x: b.centreX(z), z, hx: m / len, hz: 1 / len };
    const pose = newCarPose();
    carPose(null, car, 1, drivenGround(townGround(seed)), pose);
    expect(Math.abs(pose.y - b.gradeAt(z))).toBeLessThan(NEAR);
    // The body's up axis (the matrix's second column) is upright: every wheel is on the deck, none on the river's bed.
    expect(pose.matrix[5] as number).toBeGreaterThan(0.999);
  });

  it("has a town bridge to read on the played world", () => {
    expect(townSpanOf(20261121)).not.toBeNull();
  });
});
