import { describe, expect, it } from "vitest";
import { ROAR_LENGTH, renderRoar } from "../../../src/game/coldOpen/sound/roar.js";
import { bandShare, centroid, db, envelope, hashOf, modulationShare, mono, rmsOf, spectrumOf, voicing } from "./measure.js";

const RATE = 48_000;
const at48 = renderRoar(RATE);

/** The roar on the sting: the creature's mass, low, heavy and rough, held a second and cut. */
describe("the roar", () => {
  it("is a second at either rate, and ends in exact silence on its last sample", () => {
    expect(ROAR_LENGTH).toBe(1);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderRoar(rate);
      expect(s.left.length).toBe(ROAR_LENGTH * rate);
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("jumps in at once, is held flat the whole second, its three runs alike, and stops dead", () => {
    const env = envelope(mono(at48), RATE, 0.05);
    const top = Math.max(...env);
    // Within 3 dB of its loudest from its first 50 ms to its last (a sustained body, not a struck one: the hit is the strike).
    for (let k = 0; k < env.length; k++) expect(db((env[k] as number) / top), `${k * 50} ms`).toBeGreaterThan(-3);
    // The finish's three runs at full (frames 0 to 4, 11 to 17 and 21 to 29) within 2 dB of each other, at either rate.
    for (const rate of [48_000, 44_100]) {
      const s = rate === RATE ? at48 : renderRoar(rate);
      const run = (from: number, to: number): number => db(rmsOf(s, Math.round((from / 30) * rate), Math.round((to / 30) * rate)));
      const runs = [run(0, 5), run(11, 18), run(21, 30)];
      expect(Math.max(...runs) - Math.min(...runs), `${rate}: ${runs.map((x) => x.toFixed(2)).join(" ")}`).toBeLessThanOrEqual(2);
    }
    // Its first 10 ms already near full, its last 5 ms going to nothing.
    expect(db(rmsOf(at48, 0, 480) / top)).toBeGreaterThan(-9);
    expect(rmsOf(at48, RATE - 48, RATE)).toBeLessThan(0.2 * rmsOf(at48, RATE - 960, RATE - 480));
  });

  it("is low and heavy, with a gritty edge: most of it under 400 Hz, some of it over 1 kHz", () => {
    expect(centroid(at48)).toBeLessThan(500);
    const sp = spectrumOf([at48.left, at48.right], RATE, 0, at48.left.length, 8192);
    expect(bandShare(sp, 20, 400)).toBeGreaterThan(0.6);
    expect(bandShare(sp, 1000, 5000)).toBeGreaterThan(0.005);
    expect(bandShare(sp, 8000, RATE / 2)).toBeLessThan(0.01);
  });

  it("is rough, not a voice: its level shaken tens of times a second, and no steady pitch in it", () => {
    // Its growl, given back after the finish was made dense: 0.32 at 48 kHz, 0.35 at 44.1.
    expect(modulationShare(mono(at48), RATE, 15, 60)).toBeGreaterThan(0.3);
    expect(modulationShare(mono(renderRoar(44_100)), 44_100, 15, 60)).toBeGreaterThan(0.3);
    expect(voicing(mono(at48), RATE)).toBeLessThan(0.8);
  });

  it("is the same every time", () => {
    expect(hashOf(renderRoar(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderRoar(RATE, 3))).not.toBe(hashOf(at48));
  });
});
