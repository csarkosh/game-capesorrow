import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { APPEARANCES, MOTIF_VARIANTS, motifScore, type MotifVariant } from "../../src/game/coldOpen/motif.js";
import { MOTIF_PEAK, MOTIF_TAIL, motifLength, renderMotif, type MotifSamples } from "../../src/game/coldOpen/motifVoice.js";

const RATE = 48_000;
const cache = new Map<MotifVariant, MotifSamples>();
const render = (v: MotifVariant): MotifSamples => {
  let s = cache.get(v);
  if (!s) cache.set(v, (s = renderMotif(motifScore(v), RATE)));
  return s;
};
const hash = (s: MotifSamples): string =>
  createHash("sha256").update(new Uint8Array(s.left.buffer)).update(new Uint8Array(s.right.buffer)).digest("hex");
const peak = (s: MotifSamples): number => {
  let p = 0;
  for (const ch of [s.left, s.right]) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i] as number));
  return p;
};
const rms = (s: MotifSamples, from = 0, to = s.left.length): number => {
  let sum = 0;
  for (const ch of [s.left, s.right]) for (let i = from; i < to; i++) sum += (ch[i] as number) ** 2;
  return Math.sqrt(sum / (2 * Math.max(to - from, 1)));
};

describe("the motif's instrument", () => {
  it("gives the same samples every time", () => {
    const a = render("a2");
    const b = renderMotif(motifScore("a2"), RATE);
    expect(hash(b)).toBe(hash(a));
    expect(hash(render("a3"))).not.toBe(hash(a));
  });

  it("is as long as its phrase and its reverb's tail, at any rate, and ends at rest", () => {
    for (const v of MOTIF_VARIANTS) {
      const s = render(v);
      const n = Math.ceil((motifScore(v).end + MOTIF_TAIL) * RATE);
      expect(s.left.length).toBe(n);
      expect(s.right.length).toBe(n);
      expect(motifLength(motifScore(v), RATE)).toBe(n);
      expect(s.sampleRate).toBe(RATE);
      expect(s.left[n - 1]).toBe(0);
      expect(s.right[n - 1]).toBe(0);
    }
    const at44 = renderMotif(motifScore("catch"), 44_100);
    expect(at44.left.length).toBe(Math.ceil((motifScore("catch").end + MOTIF_TAIL) * 44_100));
  });

  it("never clips, and none of it is silent", () => {
    expect(MOTIF_PEAK).toBeLessThanOrEqual(0.98);
    for (const v of MOTIF_VARIANTS) {
      const s = render(v);
      const p = peak(s);
      expect(p, v).toBeLessThanOrEqual(0.98);
      expect(p, v).toBeGreaterThan(0.02);
      for (const ch of [s.left, s.right]) expect(ch.every(Number.isFinite)).toBe(true);
    }
  });

  it("grows louder with each appearance, the omen and the title card's fall the softest", () => {
    const levels = APPEARANCES.map((_, i) => rms(render(`a${i}` as MotifVariant)));
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeGreaterThan(levels[i - 1] as number);
    expect(rms(render("omen"))).toBeLessThan(levels[0] as number);
    expect(peak(render("fall"))).toBeLessThan(peak(render("a0")));
    expect(peak(render("a4"))).toBeGreaterThan(peak(render("a0")) * 1.5);
  });

  it("holds its pause: with no reverb nothing sounds between the rise and the fall", () => {
    for (const v of ["omen", "a0", "a2", "a4"] as const) {
      const score = motifScore(v);
      const dry = renderMotif(score, RATE, { reverb: false });
      const from = Math.ceil(score.riseEnd * RATE) + 1, to = Math.floor(score.fallStart * RATE) - 1;
      expect(to - from).toBeGreaterThan(RATE);
      expect(rms(dry, from, to)).toBeLessThan(1e-6);
      // And the reverb carries the town's ring into it.
      expect(rms(render(v), from, to)).toBeGreaterThan(1e-4);
    }
  });

  it("is heard climbing through the rise and sinking through the fall", () => {
    // The dry voice's zero crossings over each chord's held stretch follow its pitch.
    const score = motifScore("a0");
    const dry = renderMotif(score, RATE, { reverb: false });
    const crossings = (t0: number, t1: number): number => {
      let n = 0;
      const a = Math.floor(t0 * RATE), b = Math.floor(t1 * RATE);
      for (let i = a + 1; i < b; i++) if (((dry.left[i - 1] as number) < 0) !== ((dry.left[i] as number) < 0)) n++;
      return n / (t1 - t0);
    };
    const rate = score.chords.map((c) => {
      const top = c.at + c.swell + c.spread * (c.notes.length - 1);
      return crossings(top, top + Math.max(c.hold, 0.2));
    });
    expect(rate[1]).toBeGreaterThan(rate[0] as number);
    expect(rate[2]).toBeGreaterThan(rate[1] as number);
    expect(rate[4]).toBeLessThan(rate[3] as number);
    expect(rate[5]).toBeLessThan(rate[4] as number);
  });
});
