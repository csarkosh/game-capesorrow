import { describe, expect, it } from "vitest";
import { GUTTER_LOOP, renderGutter } from "../../../src/game/coldOpen/sound/gutter.js";
import { bandShare, centroid, db, envelope, hashOf, mono, rmsOf, seamOf, spectrumOf } from "./measure.js";

const RATE = 48_000;
const at48 = renderGutter(RATE);

describe("the gutter running", () => {
  it("is a loop of ten seconds at either rate", () => {
    expect(GUTTER_LOOP).toBe(10);
    expect(at48.left.length).toBe(10 * RATE);
    expect(renderGutter(44_100).left.length).toBe(10 * 44_100);
  });

  it("loops without a click, and without a dip in its level at the seam", () => {
    for (const s of [at48, renderGutter(44_100)]) {
      for (const ch of [s.left, s.right]) {
        const seam = seamOf(ch);
        // The seam's join is no more unlike its surroundings than the body's joins are, and its step no larger than the body's steps.
        expect(seam.score).toBeLessThanOrEqual(seam.typicalScore);
        expect(seam.step).toBeLessThanOrEqual(seam.typicalStep);
        // The control: the measure catches most splices of this very sound (a splice in its broadband noise is caught least, and heard least).
        expect(seam.caught).toBeGreaterThan(0.5);
      }
    }
    // The half second either side of the seam is as loud as the loop at large, within 3 dB.
    const half = RATE / 2, n = at48.left.length;
    const around = Math.sqrt((rmsOf(at48, 0, half) ** 2 + rmsOf(at48, n - half, n) ** 2) / 2);
    expect(Math.abs(db(around / rmsOf(at48)))).toBeLessThan(3);
  });

  it("is dense small bubbles over a steady trickle: never a gap, its body between 400 Hz and 5 kHz", () => {
    const env = envelope(mono(at48), RATE, 0.05);
    let lo = Infinity, hi = 0;
    for (const v of env) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    // Steady: its quietest 50 ms within 12 dB of its loudest.
    expect(db(lo / hi)).toBeGreaterThan(-12);
    const sp = spectrumOf([at48.left, at48.right], RATE);
    expect(bandShare(sp, 400, 5000)).toBeGreaterThan(0.7);
    const c = centroid(at48);
    expect(c).toBeGreaterThan(900);
    expect(c).toBeLessThan(3000);
  });

  it("is mono-compatible: its sum loses little to cancellation", () => {
    const m = rmsOf(mono(at48));
    expect(db(m / rmsOf(at48))).toBeGreaterThan(-1.5);
    // And it is not plain mono either: a little width.
    expect(hashOf({ left: at48.left, right: at48.left, sampleRate: RATE })).not.toBe(hashOf(at48));
  });

  it("is the same every time", () => {
    expect(hashOf(renderGutter(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderGutter(RATE, 3))).not.toBe(hashOf(at48));
  });
});
