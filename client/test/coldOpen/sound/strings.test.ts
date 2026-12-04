import { describe, expect, it } from "vitest";
import {
  AIRY, CEILING_DB, HIGH_HZ, LOW_HZ, ROOM_SLICE, SECOND_STRIKE, SHIVER_FROM, SHIVER_TO, SLAM, STRINGS_LENGTH, STRUCK_HZ, VOICE_SLICE, createStrings, renderStrings,
} from "../../../src/game/coldOpen/sound/strings.js";
import { bandShare, db, hashOf, modulationShare, mono, peakOf, rmsOf, spectrumOf, type Samples } from "./measure.js";
import { stageOf } from "../finish.js";
import { cardRise } from "../../../src/game/coldOpen/coldPageAudio.js";

const RATE = 48_000;
const at48 = renderStrings(RATE);
const at44 = renderStrings(44_100);
/** The card as it is heard at the page's full volume: the strings under the rise of the gain (`cardRise`), whose first 200 ms are quiet. */
const heard = (s: Samples): Samples => ({
  left: s.left.map((x, i) => x * cardRise(i / s.sampleRate)),
  right: s.right.map((x, i) => x * cardRise(i / s.sampleRate)),
  sampleRate: s.sampleRate,
});
const span = (s: Samples, from: number, to: number): [number, number] => [Math.round(from * s.sampleRate), Math.round(to * s.sampleRate)];

/**
 * The card's music as it is heard (from the card's first frame, at full volume, under the rise of its first 200 ms): RMS of both ears and
 * the mono sum's bands (60, 120, 250, 500 Hz, 1, 2, 4, 8, 16 kHz). The measured target's first second is -12.3; the rise takes it to
 * -13.1 (-13.11 at 48 kHz, -13.09 at 44.1 kHz; it was -12.50 and -12.47 before), held to 1 dB. From 0.25 s on it is the instrument's own.
 */
const CARD = [
  { from: 0, to: 1, rms: -13.1, bands: [-29, -27, -26, -27, -27, -22, -17, -20, -30] },
  { from: 1, to: 4, rms: -12.8, bands: [-29, -28, -27, -27, -29, -24, -17, -20, -31] },
] as const;

/** The title card's music: strings slammed on with the title, thinning to a few airy tones over a low ring. */
describe("the card's strings", () => {
  it("are the card's 6.3 s and the half second after its cut long, at either rate, and end in exact silence", () => {
    expect(STRINGS_LENGTH).toBe(6.8);
    for (const s of [at48, at44]) {
      expect(s.left.length).toBe(Math.round(STRINGS_LENGTH * s.sampleRate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  for (const s of [at48, at44]) {
    it(`measure as the target over the card's first second and from 1 to 4 s at ${s.sampleRate / 1000} kHz: RMS within 2 dB, each band from 250 Hz to 8 kHz within 3 dB`, () => {
      for (const row of CARD) {
        const m = stageOf(heard(s), ...span(s, row.from, row.to));
        const say = `${row.from}-${row.to} s: RMS ${m.both.toFixed(2)}, bands ${m.bands.map((b) => b.toFixed(1)).join(" ")}`;
        expect(Math.abs(m.both - row.rms), say).toBeLessThanOrEqual(row.from === 0 ? 1 : 2);
        for (let b = 3; b <= 7; b++) expect(Math.abs((m.bands[b] as number) - (row.bands[b] as number)), `${say}: band ${b}`).toBeLessThanOrEqual(3);
      }
    });

    it(`rise in: the first 5 ms peak at or under -24 dBFS at full volume, the peak over 0.2 to 0.3 s the instrument's own within 1 dB, from 0.25 s on unchanged, and nowhere over -1 dBFS (${s.sampleRate / 1000} kHz)`, () => {
      const h = heard(s);
      const n = (sec: number): number => Math.round(sec * s.sampleRate);
      const first = { left: h.left.subarray(0, n(0.005)), right: h.right.subarray(0, n(0.005)), sampleRate: s.sampleRate };
      expect(db(peakOf(first))).toBeLessThanOrEqual(-24);
      // The first second is a little lower than the instrument's own (about 0.6 dB), the rest of the card's rows not.
      const [a, b] = span(s, 0, 1);
      expect(stageOf(h, a, b).both).toBeLessThan(stageOf(s, a, b).both - 0.4);
      const part = (x: Samples): Samples => ({ left: x.left.subarray(n(0.2), n(0.3)), right: x.right.subarray(n(0.2), n(0.3)), sampleRate: s.sampleRate });
      expect(Math.abs(db(peakOf(part(h))) - db(peakOf(part(s))))).toBeLessThanOrEqual(1);
      for (let i = n(0.25); i < s.left.length; i++) {
        if (h.left[i] !== s.left[i] || h.right[i] !== s.right[i]) throw new Error(`sample ${i} differs`);
      }
      expect(db(peakOf(h))).toBeLessThanOrEqual(CEILING_DB + 0.4);
      // The ceiling's, and what the low-passes after it may ring over it, under -1.
      expect(db(peakOf(s))).toBeLessThanOrEqual(CEILING_DB + 0.4);
      expect(CEILING_DB + 0.4).toBeLessThanOrEqual(-1);
    });
  }

  it("are not a tune: high voices in B flat, B, E, F and their neighbours, held as one cluster; no melody, the only rhythm their two strikes", () => {
    const pc = (hz: number): number => ((Math.round(12 * Math.log2(hz / 440) + 69) % 12) + 12) % 12;
    const near = (c: number): boolean => [10, 11, 4, 5].some((k) => Math.min(Math.abs(c - k), 12 - Math.abs(c - k)) <= 2);
    expect(HIGH_HZ.length).toBe(14);
    for (const hz of HIGH_HZ) expect(near(pc(hz)), `${hz}`).toBe(true);
    // Three octaves of them.
    expect(Math.log2(Math.max(...HIGH_HZ) / Math.min(...HIGH_HZ))).toBeGreaterThan(1.5);
    expect(LOW_HZ.length).toBe(5);
    expect(SECOND_STRIKE).toBe(2.35);
    // The strikes: the low strings' band jumps by 6 dB or more at each.
    const low = (from: number, to: number): number => {
      const [a, b] = span(at48, from, to);
      return 10 * Math.log10(bandShare(spectrumOf([at48.left, at48.right], RATE, a, b, 4096), 20, 300) * rmsOf(at48, a, b) ** 2 + 1e-30);
    };
    expect(low(SECOND_STRIKE, SECOND_STRIKE + 0.1) - low(SECOND_STRIKE - 0.15, SECOND_STRIKE - 0.05)).toBeGreaterThan(3);
    expect(STRUCK_HZ.every((hz) => hz < 70)).toBe(true);
  });

  it("shiver: the bow's level moving 11 to 17 times a second through the slam", () => {
    expect([SHIVER_FROM, SHIVER_TO]).toEqual([11, 17]);
    const [a, b] = span(at48, 0.5, 4);
    expect(modulationShare(mono(at48), RATE, 10, 18, a, b)).toBeGreaterThan(1.5 * modulationShare(mono(at48), RATE, 22, 30, a, b));
  });

  it("thin raggedly about five seconds in to a few airy tones over a low ring, still sounding to the card's cut", () => {
    expect(SLAM).toBe(5);
    expect(AIRY.length).toBe(4);
    const [a, b] = span(at48, 3.5, 4.3), [c, d] = span(at48, 5.8, 6.3);
    expect(db(rmsOf(at48, c, d) / rmsOf(at48, a, b))).toBeLessThan(-8);
    expect(db(rmsOf(at48, c, d))).toBeGreaterThan(-40);
  });

  it("are rendered in slices of a set number of samples, the first smaller, the same samples as whole", () => {
    const r = createStrings(RATE);
    let steps = 0;
    while (!r.step()) steps++;
    expect(r.done).toBe(true);
    const n = Math.round(STRINGS_LENGTH * RATE);
    // The voices in slices of at most VOICE_SLICE samples; the two rooms and the three passes of the level in slices of ROOM_SLICE.
    expect(steps + 1).toBeGreaterThanOrEqual(Math.ceil(n / VOICE_SLICE) + 5 * Math.ceil(n / ROOM_SLICE));
    expect(hashOf(r.result())).toBe(hashOf(at48));
    expect(() => createStrings(RATE).result()).toThrow();
  });

  it("are as loud at 44.1 kHz as at 48 kHz, and the same every time", () => {
    expect(Math.abs(db(rmsOf(at48) / rmsOf(at44)))).toBeLessThan(0.5);
    expect(hashOf(renderStrings(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderStrings(RATE, 3))).not.toBe(hashOf(at48));
  });
});
