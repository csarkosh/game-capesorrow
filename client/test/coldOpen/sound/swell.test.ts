import { describe, expect, it } from "vitest";
import { SWELL_BEATS_HZ, SWELL_LOOP, SWELL_NOTES_HZ, renderSwell } from "../../../src/game/coldOpen/sound/swell.js";
import { bandShare, centroid, db, envelope, hashOf, mono, rmsOf, seamOf, spectrumOf } from "./measure.js";

const RATE = 48_000;
const at48 = renderSwell(RATE);

/** The swell's body: a dark drone under the catch's chord, as a loop its level is driven over (`coldSound.ts`). */
describe("the swell's drone", () => {
  it("is a loop of four seconds at either rate whose seam continues the sound", () => {
    expect(SWELL_LOOP).toBe(4);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderSwell(rate);
      expect(s.left.length).toBe(SWELL_LOOP * rate);
      for (const ch of [s.left, s.right]) {
        const seam = seamOf(ch);
        expect(seam.score).toBeLessThanOrEqual(seam.typicalScore);
        expect(seam.step).toBeLessThanOrEqual(seam.typicalStep);
      }
    }
  });

  it("is in the motif's key: B flat and the E a tritone over it, low, under the catch's chord (B flat 4, B 4, E 5, F 5)", () => {
    // Bb1 and E2 (and Bb0 under), each a pair a fraction of a hertz apart that beats slowly.
    const near = (hz: number, midi: number): boolean => Math.abs(12 * Math.log2(hz / 440) + 69 - midi) < 0.1;
    expect(SWELL_NOTES_HZ.some((f) => near(f, 34))).toBe(true);
    expect(SWELL_NOTES_HZ.some((f) => near(f, 40))).toBe(true);
    for (const f of SWELL_NOTES_HZ) expect(f, `${f}`).toBeLessThan(120);
    for (const b of SWELL_BEATS_HZ) {
      expect(b).toBeGreaterThan(0.1);
      expect(b).toBeLessThan(1);
    }
    const sp = spectrumOf([at48.left, at48.right], RATE, 0, at48.left.length, 32_768);
    // Most of it within a few hertz of B flat 1.
    expect(bandShare(sp, 55, 62)).toBeGreaterThan(0.25);
  });

  it("is dark: its centre low, almost nothing over 1 kHz", () => {
    expect(centroid(at48)).toBeLessThan(250);
    const sp = spectrumOf([at48.left, at48.right], RATE, 0, at48.left.length, 8192);
    expect(bandShare(sp, 1000, RATE / 2)).toBeLessThan(0.01);
  });

  it("beats slowly: its level moves by some decibels over the loop, never more than a little from a tenth of a second to the next", () => {
    const env = envelope(mono(at48), RATE, 0.1);
    let lo = Infinity, hi = 0;
    for (const v of env) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(db(hi / lo)).toBeGreaterThan(3);
    expect(db(hi / lo)).toBeLessThan(20);
    for (let k = 1; k < env.length; k++) expect(Math.abs(db((env[k] as number) / (env[k - 1] as number))), `${k}`).toBeLessThan(2);
  });

  it("is a drone: as loud in each second of the loop as in the whole, within 4 dB", () => {
    const whole = rmsOf(at48);
    for (let k = 0; k < SWELL_LOOP; k++) expect(Math.abs(db(rmsOf(at48, k * RATE, (k + 1) * RATE) / whole)), `${k}`).toBeLessThan(4);
  });

  it("is the same every time", () => {
    expect(hashOf(renderSwell(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderSwell(RATE, 3))).not.toBe(hashOf(at48));
  });
});
