import { describe, expect, it } from "vitest";
import { COLD_MIX, dbGain } from "../../../src/game/coldOpen/coldMix.js";
import { renderHit } from "../../../src/game/coldOpen/sound/sting.js";
import { TEAR_HZ, TEAR_LENGTH, renderTear } from "../../../src/game/coldOpen/sound/tear.js";
import { bandShare, db, envelope, hashOf, mono, peakOf, rmsOf, spectrumOf, type Samples } from "./measure.js";

const RATE = 48_000;

/** The loudest `n` samples' window of a render, by RMS. */
function loudestWindow(s: Samples, n: number): number {
  let best = 0;
  for (let from = 0; from + n <= s.left.length; from += Math.max(1, Math.floor(n / 8))) best = Math.max(best, rmsOf(s, from, from + n));
  return best;
}

describe("the tear", () => {
  it("is about 45 ms at either rate, and ends in exact silence", () => {
    expect(TEAR_LENGTH).toBeGreaterThanOrEqual(0.04);
    expect(TEAR_LENGTH).toBeLessThanOrEqual(0.05);
    for (const rate of [44_100, 48_000]) {
      const s = renderTear(rate);
      expect(s.left.length).toBe(Math.round(TEAR_LENGTH * rate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
      expect(s.sampleRate).toBe(rate);
    }
  });

  it("starts hard and dies on a straight line", () => {
    const s = renderTear(RATE);
    const env = envelope(mono(s), RATE, 0.005);
    // At its loudest from its first 5 ms (noise: within a quarter of the loudest window).
    expect(env[0] as number).toBeGreaterThan(0.75 * Math.max(...env));
    // Its first sample is already sounding: no fade in.
    const first = Math.max(...Array.from(s.left.slice(0, 24), Math.abs));
    expect(first).toBeGreaterThan(0.25 * peakOf(s));
    // A linear tail: each 5 ms of RMS about what the line says, from full to nothing.
    const n = env.length;
    for (let k = 1; k < n - 1; k++) {
      const line = 1 - (k + 0.5) / n;
      expect((env[k] as number) / (env[0] as number), `${k}`).toBeGreaterThan(line * 0.55);
      expect((env[k] as number) / (env[0] as number), `${k}`).toBeLessThan(line * 1.6 + 0.1);
    }
  });

  it("is low-passed noise: little over twice its corner", () => {
    const s = renderTear(RATE);
    const sp = spectrumOf([s.left, s.right], RATE, 0, s.left.length, 2048);
    expect(TEAR_HZ).toBeLessThan(4000);
    expect(bandShare(sp, 2 * TEAR_HZ, RATE / 2)).toBeLessThan(0.1);
    expect(bandShare(sp, 50, TEAR_HZ)).toBeGreaterThan(0.5);
  });

  it("is the same every time", () => {
    expect(hashOf(renderTear(RATE))).toBe(hashOf(renderTear(RATE)));
    expect(hashOf(renderTear(RATE, 3))).not.toBe(hashOf(renderTear(RATE)));
  });

  it("is mixed so the loudest (level 1) is about 6 dB under the hit", () => {
    const tear = renderTear(RATE);
    const hit = renderHit(RATE);
    const n = tear.left.length;
    const loudestTear = rmsOf(tear) * dbGain(COLD_MIX.tear);
    const hitAtItsLoudest = loudestWindow(hit, n) * dbGain(COLD_MIX.hit);
    expect(db(loudestTear / hitAtItsLoudest)).toBeGreaterThan(-7);
    expect(db(loudestTear / hitAtItsLoudest)).toBeLessThan(-5);
  });
});
