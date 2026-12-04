import { describe, expect, it } from "vitest";
import { CREAK_VARIANTS, creakNearness, creakPlan, renderCreak } from "../../../src/game/coldOpen/sound/creak.js";
import { resonator, ring, seeded } from "../../../src/game/coldOpen/sound/dsp.js";
import { bandShare, centroid, centroidOf, hashOf, modulationShare, mono, peakOf, pulseRegularity, spectrumOf, type Samples } from "./measure.js";

const RATE = 48_000;
const cache = new Map<string, Samples>();
const creak = (variant: number, nearness: number, rate = RATE): Samples => {
  const key = `${variant} ${nearness} ${rate}`;
  let s = cache.get(key);
  if (!s) cache.set(key, (s = renderCreak({ variant, nearness }, rate)));
  return s;
};

/** Third-octave band levels (dB) from 60 Hz to 6 kHz: the shape of a sound's long spectrum. */
function shape(s: Samples): number[] {
  const sp = spectrumOf([s.left, s.right], s.sampleRate);
  const out: number[] = [];
  for (let f = 60; f < 6000; f *= 2 ** (1 / 3)) out.push(10 * Math.log10(bandShare(sp, f, f * 2 ** (1 / 3)) + 1e-12));
  return out;
}
const correlation = (a: number[], b: number[]): number => {
  const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
  let c = 0, ea = 0, eb = 0;
  for (let i = 0; i < a.length; i++) {
    c += ((a[i] as number) - ma) * ((b[i] as number) - mb);
    ea += ((a[i] as number) - ma) ** 2;
    eb += ((b[i] as number) - mb) ** 2;
  }
  return c / Math.sqrt(ea * eb);
};

describe("the creature's creak", () => {
  it("has five variants of two to four seconds, each ending in exact silence, at either rate", () => {
    expect(CREAK_VARIANTS).toBe(5);
    for (let v = 0; v < CREAK_VARIANTS; v++) {
      const plan = creakPlan(v);
      expect(plan.length).toBeGreaterThanOrEqual(2);
      expect(plan.length).toBeLessThanOrEqual(4);
      for (const rate of [44_100, 48_000]) {
        const s = creak(v, 0.5, rate);
        expect(s.left.length).toBe(Math.round(plan.length * rate));
        expect(s.left[s.left.length - 1]).toBe(0);
        expect(s.right[s.right.length - 1]).toBe(0);
        expect(peakOf(s)).toBeLessThan(0.98);
        expect(peakOf(s)).toBeGreaterThan(0.05);
      }
    }
  });

  it("slips irregularly, faster as the tension rises: a creak, not a note", () => {
    for (let v = 0; v < CREAK_VARIANTS; v++) {
      const { slips } = creakPlan(v);
      expect(slips.length).toBeGreaterThan(30);
      const gaps = slips.slice(1).map((t, i) => t - (slips[i] as number));
      // Irregular: neighbouring gaps differ by a fifth or more on average.
      let jitter = 0;
      for (let i = 1; i < gaps.length; i++) jitter += Math.abs((gaps[i] as number) / (gaps[i - 1] as number) - 1);
      expect(jitter / (gaps.length - 1), `${v}`).toBeGreaterThan(0.2);
      // The tension: the slips in the busiest second come at least half again as fast as in the first half-second.
      const first = slips.filter((t) => t < (slips[0] as number) + 0.5).length / 0.5;
      let busiest = 0;
      for (const t of slips) busiest = Math.max(busiest, slips.filter((u) => u >= t && u < t + 1).length);
      expect(busiest, `${v}`).toBeGreaterThan(first * 1.5);
      // Never so fast that it would buzz into a pitch.
      expect(Math.min(...gaps), `${v}`).toBeGreaterThan(1 / 90);
    }
    // Heard as a creak: its envelope moves at the slips' rates far more than a steady noise's does.
    const rand = seeded(1);
    const steady = Float32Array.from({ length: RATE * 3 }, () => 2 * rand() - 1);
    // (Of the movement faster than its swell: the share from 6 to 70 Hz of that from 6 to 400 Hz.)
    const rasp = (ch: Float32Array): number => modulationShare(ch, RATE, 6, 70) / modulationShare(ch, RATE, 6, 400);
    for (let v = 0; v < CREAK_VARIANTS; v++) expect(rasp(mono(creak(v, 0.6))), `${v}`).toBeGreaterThan(1.5 * rasp(steady));
  });

  it("is never voiced: its slips never settle into the regular pulses of a creaky voice", () => {
    // The measure tells a voice: pulses at 45 Hz (a fry) or 110 Hz (a buzz) rung through a body like the creak's read near 1.
    const pulses = (hz: number): Float32Array => {
      const body = [resonator(313, 0.1, 0.5, RATE), resonator(441, 0.1, 0.5, RATE), resonator(617, 0.5, 0.4, RATE)];
      const every = Math.round(RATE / hz);
      return Float32Array.from({ length: 2 * RATE }, (_, i) => body.reduce((sum, r) => sum + ring(r, i % every === 0 ? 1 : 0), 0));
    };
    expect(pulseRegularity(pulses(45), RATE)).toBeGreaterThan(0.9);
    expect(pulseRegularity(pulses(110), RATE)).toBeGreaterThan(0.9);
    // Over its sustained part (from 0.6 s before the load's peak to 0.3 s after), at every nearness, it stays low.
    for (let v = 0; v < CREAK_VARIANTS; v++) {
      const { peakAt } = creakPlan(v);
      for (const nearness of [0, 0.5, 1]) {
        const s = mono(creak(v, nearness));
        expect(pulseRegularity(s, RATE, 30, Math.round((peakAt - 0.6) * RATE), Math.round((peakAt + 0.3) * RATE)), `${v} ${nearness}`).toBeLessThan(0.4);
      }
    }
  });

  it("is one animal: the five share a body", () => {
    const shapes = Array.from({ length: CREAK_VARIANTS }, (_, v) => shape(creak(v, 0.5)));
    for (let a = 0; a < shapes.length; a++) for (let b = a + 1; b < shapes.length; b++) expect(correlation(shapes[a]!, shapes[b]!), `${a} ${b}`).toBeGreaterThan(0.85);
    const hashes = Array.from({ length: CREAK_VARIANTS }, (_, v) => hashOf(creak(v, 0.5)));
    expect(new Set(hashes).size).toBe(CREAK_VARIANTS);
  });

  it("is dark and low far off, and near brings the slips' edges and the breath forward", () => {
    for (let v = 0; v < CREAK_VARIANTS; v++) {
      const far = creak(v, 0), near = creak(v, 1);
      const cf = centroid(far), cn = centroid(near);
      expect(cf, `${v}`).toBeLessThan(600);
      expect(cn, `${v}`).toBeGreaterThan(cf * 1.6);
      const spf = spectrumOf([far.left, far.right], RATE), spn = spectrumOf([near.left, near.right], RATE);
      expect(bandShare(spn, 2000, 8000)).toBeGreaterThan(bandShare(spf, 2000, 8000) * 5);
      // Far: nearly all of it under 1.2 kHz.
      expect(bandShare(spf, 40, 1200)).toBeGreaterThan(0.85);
    }
    // In between, in between.
    const mid = centroid(creak(2, 0.5));
    expect(mid).toBeGreaterThan(centroid(creak(2, 0)));
    expect(mid).toBeLessThan(centroid(creak(2, 1)));
  });

  it("has a slow breath inside it: a sound under the slips that swells and falls with the creak", () => {
    // Between the slips' rings the dark noise is still there; the near creak has more of it in the gaps than the far one.
    const plan = creakPlan(3);
    const s = creak(3, 1);
    const low = spectrumOf([mono(s)], RATE, Math.round(plan.breathPeak * RATE) - 4096, Math.round(plan.breathPeak * RATE) + 4096);
    expect(bandShare(low, 40, 400)).toBeGreaterThan(0.2);
    expect(plan.breathPeak).toBeGreaterThan(0.3);
    expect(plan.breathPeak).toBeLessThan(plan.length - 0.3);
  });

  it("places nearness by the creature's distance: far at 140 m and more, near at 30 m and less", () => {
    expect(creakNearness(200)).toBe(0);
    expect(creakNearness(140)).toBe(0);
    expect(creakNearness(30)).toBe(1);
    expect(creakNearness(10)).toBe(1);
    const ladder = [110, 80, 60, 45, 32].map(creakNearness);
    for (let i = 1; i < ladder.length; i++) expect(ladder[i]).toBeGreaterThan(ladder[i - 1] as number);
  });

  it("is the same every time, and its rate does not move its sound", () => {
    expect(hashOf(renderCreak({ variant: 4, nearness: 0.3 }, RATE))).toBe(hashOf(renderCreak({ variant: 4, nearness: 0.3 }, RATE)));
    const a = centroidOf(spectrumOf([creak(0, 0.7).left], RATE)), b = centroidOf(spectrumOf([creak(0, 0.7, 44_100).left], 44_100));
    expect(Math.abs(a / b - 1)).toBeLessThan(0.08);
  });
});
