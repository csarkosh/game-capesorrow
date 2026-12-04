import { describe, expect, it } from "vitest";
import { BURST_DECAY, BURST_FROM, BURST_TO, CLICK, CRACK_LENGTH, renderCrack } from "../../../src/game/coldOpen/sound/crack.js";
import { bandShare, db, hashOf, peakOf, rmsOf, spectrumOf } from "./measure.js";

const RATE = 48_000;
const at48 = renderCrack(RATE);

/** The crack on the sting: a click and a wide burst dying at once, the top of the hit's first instant. */
describe("the crack", () => {
  it("is 45 ms at either rate, and ends in exact silence", () => {
    expect(CRACK_LENGTH).toBe(0.045);
    for (const rate of [44_100, 48_000]) {
      const s = renderCrack(rate);
      expect(s.left.length).toBe(Math.round(CRACK_LENGTH * rate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("strikes at full on its first sample: a click of 1.5 ms, the loudest of it", () => {
    expect(CLICK).toBe(0.0015);
    // The click a pulse of one sign over its 1.5 ms (the burst's noise under it averages out), and those 1.5 ms louder than any after.
    const w = Math.round(CLICK * RATE);
    let sum = 0;
    for (let i = 0; i < w; i++) sum += at48.left[i] as number;
    expect(sum / w).toBeGreaterThan(0.2 * peakOf(at48));
    const first = rmsOf(at48, 0, w);
    for (let i = w; i + w <= at48.left.length; i += w) expect(rmsOf(at48, i, i + w), `${i}`).toBeLessThan(first);
  });

  it("dies in about 9 ms: each 9 ms after the click about an e-fold (8.7 dB) under the one before", () => {
    expect(BURST_DECAY).toBe(0.009);
    const w = Math.round(BURST_DECAY * RATE), from = Math.round(0.002 * RATE);
    for (let k = 0; k < 3; k++) {
      const a = rmsOf(at48, from + k * w, from + (k + 1) * w), b = rmsOf(at48, from + (k + 1) * w, from + (k + 2) * w);
      expect(db(b / a), `${k}`).toBeGreaterThan(-8.7 - 3);
      expect(db(b / a), `${k}`).toBeLessThan(-8.7 + 3);
    }
  });

  it("is wide: its burst from 1.5 to 16 kHz, little under 1 kHz; the same in both ears (struck in the middle)", () => {
    expect([BURST_FROM, BURST_TO]).toEqual([1500, 16_000]);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderCrack(rate);
      const from = Math.round(0.002 * rate);
      const sp = spectrumOf([s.left], rate, from, s.left.length, 2048);
      expect(bandShare(sp, 1300, 17_000), `${rate}`).toBeGreaterThan(0.9);
      expect(bandShare(sp, 0, 1000), `${rate}`).toBeLessThan(0.03);
      expect(Array.from(s.right)).toEqual(Array.from(s.left));
    }
  });

  it("is the same every time", () => {
    expect(hashOf(renderCrack(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderCrack(RATE, 3))).not.toBe(hashOf(at48));
  });
});
