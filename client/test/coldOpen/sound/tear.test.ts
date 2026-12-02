import { describe, expect, it } from "vitest";
import { COLD_MIX, dbGain } from "../../../src/game/coldOpen/coldMix.js";
import { renderHit } from "../../../src/game/coldOpen/sound/sting.js";
import { renderRoar } from "../../../src/game/coldOpen/sound/roar.js";
import { coldScore } from "../../../src/game/coldOpen/coldScore.js";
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

  it("is mixed so the loudest (level 1) is at least 12 dB under the finish's hit and roar (peak), and heard over the lull's rain", () => {
    // The finish's peak: the hit (under the roar) and the roar together, sample by sample (-1.8 dBFS at 48 kHz).
    const hit = renderHit(RATE), roar = renderRoar(RATE);
    let finish = 0;
    for (let i = 0; i < hit.left.length; i++) {
      for (const [a, b] of [[hit.left, roar.left], [hit.right, roar.right]] as const) finish = Math.max(finish, Math.abs((a[i] as number) * dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar) + (b[i] ?? 0) * dbGain(COLD_MIX.roar)));
    }
    const tear = renderTear(RATE);
    expect(db((peakOf(tear) * dbGain(COLD_MIX.tear)) / finish)).toBeLessThanOrEqual(-12);
    // Pinned from both sides: 14 to 16 dB under the finish at 48 kHz (its peak), and its RMS at level 1 -28.1 dBFS within 1.5 dB.
    expect(db((peakOf(tear) * dbGain(COLD_MIX.tear)) / finish)).toBeGreaterThanOrEqual(-16);
    expect(Math.abs(db(rmsOf(tear) * dbGain(COLD_MIX.tear)) + 28.1)).toBeLessThanOrEqual(1.5);
    // Over the lull's rain (-38.4 dBFS RMS in the scene's mix) by its peak at every level the build plays it at, from its first
    // flicker (0.3), by 10 dB or more; by RMS the first flickers sit at the rain's own level: barely there, as the build begins.
    const levels = coldScore().full[0]!.looks.flatMap((l) => (l === null ? [] : l.sounds.filter((x) => x.name === "tear").map((x) => x.level)));
    expect(Math.min(...levels)).toBe(0.3);
    for (const level of levels) expect(db(peakOf(tear) * dbGain(COLD_MIX.tear) * level), `${level}`).toBeGreaterThan(-38.4 + 10);
    void loudestWindow;
  });
});
