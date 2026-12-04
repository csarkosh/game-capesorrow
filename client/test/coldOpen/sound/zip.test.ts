import { describe, expect, it } from "vitest";
import { ZIP_FROM, ZIP_LENGTH, ZIP_RISE, ZIP_TO, renderZip } from "../../../src/game/coldOpen/sound/zip.js";
import { bandShare, db, hashOf, peakOf, rmsOf, spectrumOf } from "./measure.js";

const RATE = 48_000;
const at48 = renderZip(RATE);

/** The zip: the bright swell the catch cuts off at the silence. */
describe("the zip", () => {
  it("is 0.32 s long (the catch's swell), at either rate and at any length it is given, and ends in exact silence on its last sample", () => {
    expect(ZIP_LENGTH).toBe(0.32);
    for (const rate of [44_100, 48_000]) {
      for (const length of [ZIP_LENGTH, 0.25, 0.4]) {
        const s = renderZip(rate, length);
        expect(s.left.length).toBe(Math.round(length * rate));
        expect(s.left[s.left.length - 1]).toBe(0);
        expect(s.right[s.right.length - 1]).toBe(0);
      }
    }
  });

  it("is bright: nine tenths of it between 4 and 11 kHz, almost none under 3 kHz", () => {
    expect([ZIP_FROM, ZIP_TO]).toEqual([4000, 11_000]);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderZip(rate);
      const sp = spectrumOf([s.left, s.right], rate, 0, s.left.length, 4096);
      expect(bandShare(sp, ZIP_FROM * 0.9, ZIP_TO * 1.1), `${rate}`).toBeGreaterThan(0.9);
      expect(bandShare(sp, 0, 3000), `${rate}`).toBeLessThan(0.01);
    }
  });

  it("rises on a time constant of about 70 ms to its very end, loudest in its last moments, with no tail", () => {
    expect(ZIP_RISE).toBe(0.07);
    const w = Math.round(0.035 * RATE);
    const n = at48.left.length;
    // Each 35 ms half a time constant: about 4.3 dB louder than the one before (an e-fold of the amplitude every 70 ms), all the way.
    const end = n - Math.round(0.002 * RATE);
    for (let k = 1; k < 6; k++) {
      const a = rmsOf(at48, end - (k + 1) * w, end - k * w), b = rmsOf(at48, end - k * w, end - (k - 1) * w);
      expect(db(b / a), `${k}`).toBeGreaterThan(4.3 - 1.5);
      expect(db(b / a), `${k}`).toBeLessThan(4.3 + 1.5);
    }
    // From some 40 dB under its end at its start.
    expect(db(rmsOf(at48, 0, w) / rmsOf(at48, n - w, n))).toBeLessThan(-30);
    // No tail: its last 2 ms before the millisecond's cut within 3 dB of the loudest 2 ms; the cut itself a millisecond.
    const ms2 = Math.round(0.002 * RATE), ms1 = Math.round(0.001 * RATE);
    let top = 0;
    for (let i = 0; i + ms2 <= n; i += ms2 / 2) top = Math.max(top, rmsOf(at48, i, i + ms2));
    expect(db(rmsOf(at48, n - ms1 - ms2, n - ms1) / top)).toBeGreaterThan(-3);
  });

  it("moves from the right to the left as it rises, equal-power: the right ear first, the left last, both alike at its middle", () => {
    const n = at48.left.length, w = Math.round(0.03 * RATE);
    const side = (from: number, to: number): number => db(rmsOf(at48.right, from, to) / rmsOf(at48.left, from, to));
    // At 0.8 to the right: the right about 16 dB over the left; at the end, the mirror.
    expect(side(0, w)).toBeGreaterThan(12);
    expect(side(n - w, n)).toBeLessThan(-12);
    expect(Math.abs(side(Math.round(n / 2) - w / 2, Math.round(n / 2) + w / 2))).toBeLessThan(2.5);
    // Equal power: the two ears' power together follows the rise alone (within the noise's own wobble), never a hole in the middle.
    const both = (from: number, to: number): number => rmsOf(at48, from, to);
    const mid = Math.round(n / 2);
    const expected = Math.exp((mid - n) / (ZIP_RISE * RATE));
    expect(Math.abs(db(both(mid - w / 2, mid + w / 2) / both(n - 3 * w, n - 2 * w)) - db(expected / Math.exp((n - 2.5 * w - n) / (ZIP_RISE * RATE))))).toBeLessThan(2);
  });

  it("is as loud and as bright at either rate, and its peak under the ceiling's knee", () => {
    const b = renderZip(44_100);
    expect(Math.abs(db(rmsOf(at48) / rmsOf(b)))).toBeLessThan(0.5);
    expect(peakOf(at48)).toBeLessThan(0.75);
  });

  it("is the same every time", () => {
    expect(hashOf(renderZip(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderZip(RATE, ZIP_LENGTH, 3))).not.toBe(hashOf(at48));
  });
});
