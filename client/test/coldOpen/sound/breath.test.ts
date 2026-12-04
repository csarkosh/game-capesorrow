import { describe, expect, it } from "vitest";
import { BREATH_KINDS, breathPlan, renderBreath, type BreathKind } from "../../../src/game/coldOpen/sound/breath.js";
import { bandShare, centroid, db, hashOf, modulationShare, rmsOf, seamOf, spectrumOf, voicing } from "./measure.js";

const RATE = 48_000;
const cache = new Map<string, ReturnType<typeof renderBreath>>();
const breath = (kind: BreathKind, rate = RATE) => {
  const key = `${kind}${rate}`;
  let s = cache.get(key);
  if (!s) cache.set(key, (s = renderBreath(kind, rate)));
  return s;
};

describe("the runner's breath", () => {
  it("is a loop of a few in-and-out cycles, as long as its plan, at either rate", () => {
    for (const kind of BREATH_KINDS) {
      const plan = breathPlan(kind);
      expect(plan.cycles.length).toBeGreaterThanOrEqual(4);
      expect(plan.cycles[0]?.start).toBe(0);
      for (const rate of [44_100, 48_000]) {
        const s = breath(kind, rate);
        expect(s.left.length).toBe(Math.round(plan.length * rate));
        expect(s.cycles).toEqual(plan.cycles.map((c) => c.start));
      }
      // The cycles tile the loop.
      for (let i = 0; i < plan.cycles.length; i++) {
        const c = plan.cycles[i]!;
        const next = i + 1 < plan.cycles.length ? plan.cycles[i + 1]!.start : plan.length;
        expect(c.start + c.inhale + c.exhale + c.rest).toBeCloseTo(next, 9);
      }
    }
  });

  it("does not machine-gun: no two cycles alike in length", () => {
    for (const kind of BREATH_KINDS) {
      const lens = breathPlan(kind).cycles.map((c) => c.inhale + c.exhale + c.rest);
      for (let a = 0; a < lens.length; a++) for (let b = a + 1; b < lens.length; b++) expect(Math.abs((lens[a] as number) - (lens[b] as number))).toBeGreaterThan(0.005);
    }
  });

  it("loops without a click", () => {
    for (const kind of BREATH_KINDS) {
      for (const rate of [44_100, 48_000]) {
        const s = breath(kind, rate);
        for (const ch of [s.left, s.right]) {
          const seam = seamOf(ch);
          // The seam's join is no more unlike its surroundings than the body's joins are, and its step no larger than the body's steps.
          expect(seam.score).toBeLessThanOrEqual(seam.typicalScore);
          expect(seam.step).toBeLessThanOrEqual(seam.typicalStep);
          // The control: the measure catches most splices of this very sound (a splice in its broadband noise is caught least, and heard least).
          expect(seam.caught).toBeGreaterThan(0.9);
        }
      }
    }
  });

  it("frightened is faster, rougher and louder than settled, with a catch in it", () => {
    const settled = breathPlan("settled"), frightened = breathPlan("frightened");
    const period = (p: typeof settled) => p.length / p.cycles.length;
    expect(period(frightened)).toBeLessThan(period(settled) * 0.75);
    expect(settled.cycles.every((c) => c.catchAt === null)).toBe(true);
    const caught = frightened.cycles.filter((c) => c.catchAt !== null);
    expect(caught.length).toBeGreaterThanOrEqual(1);
    expect(caught.length).toBeLessThan(frightened.cycles.length);
    // The catch is heard: the breath all but stops for its length, inside the inhale.
    const s = breath("frightened");
    for (const c of caught) {
      const at = c.start + (c.catchAt as number);
      expect(c.catchAt as number).toBeGreaterThan(0);
      expect((c.catchAt as number) + c.catchFor).toBeLessThan(c.inhale);
      const inside = rmsOf(s.left, Math.round((at + 0.012) * RATE), Math.round((at + c.catchFor - 0.008) * RATE));
      const before = rmsOf(s.left, Math.round((at - 0.06) * RATE), Math.round((at - 0.01) * RATE));
      expect(db(inside / before)).toBeLessThan(-15);
    }
    // Rougher: more of its envelope's movement at a flutter's rates (15 to 60 Hz).
    const rough = (k: BreathKind) => modulationShare(breath(k).left, RATE, 15, 60);
    expect(rough("frightened")).toBeGreaterThan(rough("settled") * 1.5);
    expect(rmsOf(breath("frightened"))).toBeGreaterThan(rmsOf(breath("settled")));
  });

  it("is air, never a voice: no pitch, and no formant standing far out of the noise", () => {
    // The measure tells a voice: a 110 Hz buzz through the same band reads near 1.
    const buzz = Float32Array.from({ length: RATE }, (_, i) => {
      const t = i / RATE;
      return (0.3 * Math.sin(2 * Math.PI * 110 * t) + 0.2 * Math.sin(2 * Math.PI * 770 * t) + 0.1 * Math.sin(2 * Math.PI * 1430 * t)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.7 * t));
    });
    expect(voicing(buzz, RATE)).toBeGreaterThan(0.8);
    for (const kind of BREATH_KINDS) {
      const s = breath(kind);
      expect(voicing(s.left, RATE), kind).toBeLessThan(0.5);
      // The spectrum's strongest third-octave in 300 Hz to 4 kHz stands under 10 dB over their median.
      const sp = spectrumOf([s.left], RATE);
      const bands: number[] = [];
      for (let f = 300; f < 4000; f *= 2 ** (1 / 3)) bands.push(bandShare(sp, f, f * 2 ** (1 / 3)) / (f * (2 ** (1 / 3) - 1)));
      const sorted = [...bands].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] as number;
      expect(10 * Math.log10((sorted[sorted.length - 1] as number) / median), kind).toBeLessThan(10);
      const c = centroid(s);
      expect(c, kind).toBeGreaterThan(900);
      expect(c, kind).toBeLessThan(3500);
    }
  });

  it("breathes in brighter than it breathes out", () => {
    const plan = breathPlan("settled");
    const s = breath("settled");
    let inC = 0, outC = 0;
    for (const c of plan.cycles) {
      const a = Math.round((c.start + 0.2 * c.inhale) * RATE), b = Math.round((c.start + 0.8 * c.inhale) * RATE);
      const e0 = Math.round((c.start + c.inhale + 0.1 * c.exhale) * RATE), e1 = Math.round((c.start + c.inhale + 0.6 * c.exhale) * RATE);
      inC += centroid(s, a, b);
      outC += centroid(s, e0, e1);
    }
    expect(inC).toBeGreaterThan(outC * 1.15);
  });

  it("is the same every time, and another seed breathes otherwise", () => {
    expect(hashOf(renderBreath("settled", RATE))).toBe(hashOf(breath("settled")));
    expect(hashOf(renderBreath("settled", RATE, 5))).not.toBe(hashOf(breath("settled")));
    expect(breathPlan("frightened", 5)).not.toEqual(breathPlan("frightened"));
  });
});
