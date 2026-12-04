import { describe, expect, it } from "vitest";
import { motifScore } from "../../src/game/coldOpen/motif.js";
import { renderMotif } from "../../src/game/coldOpen/motifVoice.js";
import { renderBreath } from "../../src/game/coldOpen/sound/breath.js";
import { seeded } from "../../src/game/coldOpen/sound/dsp.js";
import { renderGutter } from "../../src/game/coldOpen/sound/gutter.js";
import { renderHit } from "../../src/game/coldOpen/sound/sting.js";
import { renderStep } from "../../src/game/coldOpen/sound/steps.js";
import { fingerprintOf, matches, WINDOWS, type StereoLike } from "./fingerprint.js";

/**
 * The fingerprint does what it is for: it lets rounding through and catches a real change.
 *
 * The least it catches, measured on the motif's a0 (windows of 13 005 samples) and the hit (windows of 825), against the overall RMS R: one
 * sample raised by about 0.004 R when it is the loudest of its window (the change in the window's RMS is then about the raise times the
 * sample over the window's length times its RMS), and 0.0004 R in a short window; but a near-zero sample in a loud, long window must be raised
 * by about 0.2 R, and one sample raised by less than that may slip under. A change to any note, filter, gain or seed moves whole windows,
 * not one sample, and is caught at far less than that (the nudged renders below differ by tens of percent).
 */
const A0 = renderMotif(motifScore("a0"), 48_000);
const HIT = renderHit(48_000);
const rmsOfAll = (s: StereoLike): number => {
  const f = fingerprintOf(s);
  return Math.sqrt((f.left.rms ** 2 + f.right.rms ** 2) / 2);
};
/** The index of the loudest (or the quietest) sample of the left channel in window `w`. */
function inWindow(s: StereoLike, w: number, which: "loudest" | "quietest"): number {
  const n = s.left.length, from = Math.floor((w * n) / WINDOWS), to = Math.floor(((w + 1) * n) / WINDOWS);
  let at = from;
  for (let i = from; i < to; i++) {
    const a = Math.abs(s.left[i] as number), b = Math.abs(s.left[at] as number);
    if (which === "loudest" ? a > b : a < b) at = i;
  }
  return at;
}
const raised = (s: StereoLike, at: number, by: number): StereoLike => {
  const left = Float32Array.from(s.left);
  left[at] = (left[at] as number) + by;
  return { left, right: s.right };
};

describe("the fingerprint", () => {
  it("lets rounding-sized noise through (every sample times 1 plus or minus 1e-7, seeded)", () => {
    const rand = seeded(11);
    for (const s of [A0, HIT, renderStep({ variant: 2, foot: "left", weight: 0.5 }, 44_100)]) {
      const noisy = {
        left: Float32Array.from(s.left, (v) => v * (1 + (rand() * 2 - 1) * 1e-7)),
        right: Float32Array.from(s.right, (v) => v * (1 + (rand() * 2 - 1) * 1e-7)),
      };
      expect(noisy.left).not.toEqual(s.left);
      expect(matches(fingerprintOf(s), fingerprintOf(noisy))).toBe(true);
    }
  });

  it("catches one sample raised by 2% of the render's RMS, when it is the loudest of its window", () => {
    for (const s of [A0, HIT]) {
      const R = rmsOfAll(s);
      for (const w of [2, 10, 60]) expect(matches(fingerprintOf(s), fingerprintOf(raised(s, inWindow(s, w, "loudest"), 0.02 * R))), `window ${w}`).toBe(false);
    }
  });

  it("does not catch what is smaller than its own tolerance: a near-silent sample raised by 1% of the RMS", () => {
    // The limit, stated: one sample, near zero, in a long window, is under the tolerance until it is raised by about 0.2 R.
    const s = A0;
    expect(matches(fingerprintOf(s), fingerprintOf(raised(s, inWindow(s, 10, "quietest"), 0.01 * rmsOfAll(s))))).toBe(true);
    expect(matches(fingerprintOf(s), fingerprintOf(raised(s, inWindow(s, 10, "quietest"), 0.5 * rmsOfAll(s))))).toBe(false);
  });

  it("catches a length that differs by one sample", () => {
    const longer = { left: new Float32Array(A0.left.length + 1), right: new Float32Array(A0.right.length + 1) };
    longer.left.set(A0.left);
    longer.right.set(A0.right);
    expect(matches(fingerprintOf(A0), fingerprintOf(longer))).toBe(false);
  });

  it("catches one of an instrument's parameters nudged, by calling the real render with another variant or seed", () => {
    const same = (a: StereoLike, b: StereoLike): boolean => matches(fingerprintOf(a), fingerprintOf(b));
    expect(same(renderMotif(motifScore("a0"), 48_000), A0)).toBe(true);
    expect(same(renderMotif(motifScore("a1"), 48_000), A0)).toBe(false);
    expect(same(renderMotif(motifScore("a0"), 48_000, { reverb: false }), A0)).toBe(false);
    expect(same(renderBreath("settled", 48_000), renderBreath("settled", 48_000))).toBe(true);
    expect(same(renderBreath("settled", 48_000, 5), renderBreath("settled", 48_000))).toBe(false);
    expect(same(renderGutter(48_000, 3), renderGutter(48_000))).toBe(false);
    expect(same(renderStep({ variant: 3, foot: "right", weight: 0.7, seed: 99 }, 48_000), renderStep({ variant: 3, foot: "right", weight: 0.7 }, 48_000))).toBe(false);
    expect(same(renderStep({ variant: 4, foot: "right", weight: 0.7 }, 48_000), renderStep({ variant: 3, foot: "right", weight: 0.7 }, 48_000))).toBe(false);
  });
});
