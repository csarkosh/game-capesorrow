import { describe, expect, it } from "vitest";
import { HIT_LENGTH, RISER_LENGTH, renderHit, renderRiser } from "../../../src/game/coldOpen/sound/sting.js";
import { centroid, db, envelope, hashOf, mono, peakOf, rmsOf, spectrumOf, bandShare } from "./measure.js";

const RATE = 48_000;

describe("the sting's riser", () => {
  it("is 0.35 s long at either rate and ends in exact silence on the cut", () => {
    expect(RISER_LENGTH).toBe(0.35);
    for (const rate of [44_100, 48_000]) {
      const s = renderRiser(rate);
      expect(s.left.length).toBe(Math.round(RISER_LENGTH * rate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("rises: louder and brighter to its last moment", () => {
    const s = renderRiser(RATE);
    const n = s.left.length, q = Math.floor(n / 4);
    expect(db(rmsOf(s, n - q - 200, n - 200) / rmsOf(s, 0, q))).toBeGreaterThan(15);
    expect(centroid(s, n - q - 200, n - 200)).toBeGreaterThan(centroid(s, 0, q) * 1.5);
    const env = envelope(mono(s), RATE, 0.025);
    // Each 25 ms louder than the one two before it.
    for (let k = 2; k < env.length - 1; k++) expect(env[k] as number, `${k}`).toBeGreaterThan(env[k - 2] as number);
  });
});

describe("the sting's hit", () => {
  it("is a slam at once, gone in under 1.2 s, ending in exact silence", () => {
    expect(HIT_LENGTH).toBeLessThanOrEqual(1.2);
    for (const rate of [44_100, 48_000]) {
      const s = renderHit(rate);
      expect(s.left.length).toBe(Math.round(HIT_LENGTH * rate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
      const env = envelope(mono(s), rate, 0.01);
      let top = 0, at = 0;
      env.forEach((v, k) => {
        if (v > top) {
          top = v;
          at = k;
        }
      });
      expect(at * 0.01).toBeLessThan(0.03);
      // Fast: 20 dB down by 0.35 s, and 60 dB down by 1 s.
      expect(db((env[Math.round(0.35 / 0.01)] as number) / top)).toBeLessThan(-20);
      for (let k = Math.round(1 / 0.01); k < env.length; k++) expect(db((env[k] as number) / top)).toBeLessThan(-60);
    }
  });

  it("is a low body with a steel edge, and the loudest of the scene's sounds", () => {
    const s = renderHit(RATE);
    const body = spectrumOf([mono(s)], RATE, 0, Math.round(0.3 * RATE));
    expect(bandShare(body, 30, 200)).toBeGreaterThan(0.4);
    expect(bandShare(body, 500, 4000)).toBeGreaterThan(0.08);
    // Loud by its weight (its driven low body and its length), not by the ceiling: its first 0.3 s are over -16 dBFS RMS, while its peak
    // into the ceiling stays under the safety bound every instrument is held to (rules.test.ts). Until now this test asked for a peak
    // over 0.7, the ceiling's own knee: the rule is now that the hit's loudness is its own.
    const first = rmsOf(s, 0, Math.round(0.3 * RATE));
    expect(db(first)).toBeGreaterThan(-16);
    expect(peakOf(s)).toBeLessThan(0.98);
  });

  it("is the same every time", () => {
    expect(hashOf(renderHit(RATE))).toBe(hashOf(renderHit(RATE)));
    expect(hashOf(renderRiser(RATE))).toBe(hashOf(renderRiser(RATE)));
  });
});
