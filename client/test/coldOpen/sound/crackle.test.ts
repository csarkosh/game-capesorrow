import { describe, expect, it } from "vitest";
import { CRACKLE_CLICKS, CRACKLE_LENGTH, renderCrackle } from "../../../src/game/coldOpen/sound/crackle.js";
import { COLD_MIX, dbGain } from "../../../src/game/coldOpen/coldMix.js";
import { coldScore } from "../../../src/game/coldOpen/coldScore.js";
import { bandShare, centroid, db, envelope, hashOf, mono, peakOf, rmsOf, spectrumOf } from "./measure.js";

const RATE = 48_000;

/** The crackle on a glimpse of the build: short, bright, bit-grained noise with a few clicks in it. */
describe("the crackle", () => {
  it("is 60 to 120 ms at either rate, and ends in exact silence", () => {
    expect(CRACKLE_LENGTH).toBeGreaterThanOrEqual(0.06);
    expect(CRACKLE_LENGTH).toBeLessThanOrEqual(0.12);
    for (const rate of [44_100, 48_000]) {
      const s = renderCrackle(rate);
      expect(s.left.length).toBe(Math.round(CRACKLE_LENGTH * rate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("is bright and band-passed: its centre in the kilohertz, little under 500 Hz or near the top", () => {
    const s = renderCrackle(RATE);
    const c = centroid(s);
    expect(c).toBeGreaterThan(1500);
    expect(c).toBeLessThan(6000);
    const sp = spectrumOf([s.left, s.right], RATE, 0, s.left.length, 4096);
    expect(bandShare(sp, 0, 500)).toBeLessThan(0.05);
    expect(bandShare(sp, 12_000, RATE / 2)).toBeLessThan(0.05);
  });

  it("starts at once and crackles: its first 5 ms already sounding, a few clicks well over its body", () => {
    const s = renderCrackle(RATE);
    const env = envelope(mono(s), RATE, 0.005);
    expect(env[0] as number).toBeGreaterThan(0.3 * Math.max(...env));
    expect(CRACKLE_CLICKS.length).toBeGreaterThanOrEqual(3);
    expect(CRACKLE_CLICKS.length).toBeLessThanOrEqual(6);
    for (const t of CRACKLE_CLICKS) expect(t).toBeLessThan(CRACKLE_LENGTH - 0.005);
    // The clicks stand out of the grain: the peak far over the RMS.
    expect(peakOf(s) / rmsOf(s)).toBeGreaterThan(4);
    // Each click is a moment louder than the 2 ms around it.
    const m = mono(s);
    for (const t of CRACKLE_CLICKS) {
      const at = Math.round(t * RATE);
      const here = Math.max(...Array.from(m.subarray(at, at + 48), Math.abs));
      const around = rmsOf(m, Math.max(0, at - 240), at - 48);
      expect(here, `${t}`).toBeGreaterThan(2 * around);
    }
  });

  it("is the same every time", () => {
    expect(hashOf(renderCrackle(RATE))).toBe(hashOf(renderCrackle(RATE)));
    expect(hashOf(renderCrackle(RATE, 3))).not.toBe(hashOf(renderCrackle(RATE)));
  });
});

describe("the crackle in the scene's mix", () => {
  it("is over the lull's rain by its peak at every level the build plays it at (by RMS its first glimpses sit at the rain's level)", () => {
    const levels = coldScore().full.find((p) => p.name === "build")!.looks.flatMap((l) => (l === null ? [] : l.sounds.filter((x) => x.name === "crackle").map((x) => x.level)));
    expect(levels.length).toBe(12);
    for (const level of levels) expect(db(peakOf(renderCrackle(RATE)) * dbGain(COLD_MIX.crackle) * level), `${level}`).toBeGreaterThan(-38.4 + 10);
  });
});
