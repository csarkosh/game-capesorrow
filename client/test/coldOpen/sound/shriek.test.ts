import { describe, expect, it } from "vitest";
import { FALL_AT, LATE, SHRIEK_FROM, SHRIEK_HZ, SHRIEK_LENGTH, SHRIEK_TO, renderShriek } from "../../../src/game/coldOpen/sound/shriek.js";
import { bandShare, db, hashOf, mono, rmsOf, spectrumOf, voicing } from "./measure.js";

const RATE = 48_000;
const at48 = renderShriek(RATE);

/** The shriek: an inharmonic cluster over the finish, falling an octave over its last run. Not a voice. */
describe("the shriek", () => {
  it("is a second at either rate, and ends in exact silence", () => {
    expect(SHRIEK_LENGTH).toBe(1);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderShriek(rate);
      expect(s.left.length).toBe(rate);
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("is the cluster: its power at 930, 1170, 1490, 1880 and 2370 Hz and their partials, bounded to 0.7 to 6 kHz", () => {
    expect(SHRIEK_HZ).toEqual([930, 1170, 1490, 1880, 2370]);
    expect([SHRIEK_FROM, SHRIEK_TO]).toEqual([700, 6000]);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderShriek(rate);
      // Before the fall: each tone of the cluster a peak (within its 3 % waver) over the valley under it.
      const sp = spectrumOf([s.left], rate, 0, Math.round(FALL_AT * rate), 8192);
      for (const hz of SHRIEK_HZ) expect(bandShare(sp, hz * 0.96, hz * 1.04), `${rate}: ${hz}`).toBeGreaterThan(3 * bandShare(sp, hz * 0.88, hz * 0.96));
      const all = spectrumOf([s.left, s.right], rate, 0, s.left.length, 4096);
      expect(bandShare(all, SHRIEK_FROM * 0.85, SHRIEK_TO * 1.15), `${rate}`).toBeGreaterThan(0.97);
    }
  });

  it("falls an octave over the last run (from frame 21 to the end): its lowest tone gone under the band, the next where half its pitch is", () => {
    expect(FALL_AT).toBe(0.7);
    // Over its last 65 ms the fall has gone 0.77 to 0.98 of an octave. The lowest tone (930 Hz) has left its place (fallen under the band's
    // 700 Hz), and the third (1490 Hz) has come to 0.49 to 0.6 of itself, where nothing was before the fall: each by 10 dB or more of
    // the whole, at either rate.
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderShriek(rate);
      const share = (from: number, to: number, lo: number, hi: number): number => bandShare(spectrumOf([s.left], rate, Math.round(from * rate), Math.round(to * rate), 4096), lo, hi);
      const [lowest, , third] = SHRIEK_HZ as [number, number, number];
      expect(db(share(0.93, 0.995, third * 0.49, third * 0.6) / share(0.6, 0.695, third * 0.49, third * 0.6)), `${rate}`).toBeGreaterThan(10);
      expect(db(share(0.93, 0.995, lowest * 0.97, lowest * 1.03) / share(0.6, 0.695, lowest * 0.97, lowest * 1.03)), `${rate}`).toBeLessThan(-10);
    }
  });

  it("is heard by the right ear 0.7 ms after the left", () => {
    expect(LATE).toBe(0.0007);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderShriek(rate);
      let best = -1, bestLag = -1;
      for (let lag = 0; lag < Math.round(0.002 * rate); lag++) {
        let c = 0;
        for (let i = 0; i + lag < s.left.length; i++) c += (s.left[i] as number) * (s.right[i + lag] as number);
        if (c > best) [best, bestLag] = [c, lag];
      }
      expect(bestLag, `${rate}`).toBe(Math.round(LATE * rate));
    }
  });

  it("is not a voice: no steady pitch a voice would have in it, and a level that never settles", () => {
    expect(voicing(mono(at48), RATE)).toBeLessThan(0.8);
    expect(Math.abs(db(rmsOf(at48) / rmsOf(renderShriek(44_100))))).toBeLessThan(0.5);
  });

  it("is the same every time", () => {
    expect(hashOf(renderShriek(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderShriek(RATE, 3))).not.toBe(hashOf(at48));
  });
});
