import { describe, expect, it } from "vitest";
import {
  APPEARANCES, FALL, MOTIF_VARIANTS, OMEN, RISE, chordEnd, chordRoot, motifScore, type MotifChord,
} from "../../src/game/coldOpen/motif.js";

const pcs = (c: MotifChord): number[] => [...new Set(c.notes.map((n) => ((n % 12) + 12) % 12))];
const intervals = (c: MotifChord): Set<number> => {
  const out = new Set<number>();
  for (const a of c.notes) for (const b of c.notes) if (a < b) out.add((b - a) % 12);
  return out;
};
/** Whether three of the chord's pitch classes make a major triad (a root, its major third and its fifth). */
const hasMajorTriad = (c: MotifChord): boolean => {
  const set = new Set(pcs(c));
  return [...set].some((r) => set.has((r + 4) % 12) && set.has((r + 7) % 12));
};

describe("the motif's notes", () => {
  it("rises in three chords, each lower note and each top note above the last", () => {
    expect(RISE.length).toBe(3);
    for (let i = 1; i < RISE.length; i++) {
      const a = RISE[i - 1] as MotifChord, b = RISE[i] as MotifChord;
      expect(chordRoot(b)).toBeGreaterThan(chordRoot(a));
      expect(Math.max(...b.notes)).toBeGreaterThan(Math.max(...a.notes));
    }
  });

  it("falls in three chords, each lower than the last, and ends below where it began", () => {
    expect(FALL.length).toBe(3);
    for (let i = 1; i < FALL.length; i++) {
      const a = FALL[i - 1] as MotifChord, b = FALL[i] as MotifChord;
      expect(chordRoot(b)).toBeLessThan(chordRoot(a));
      expect(Math.max(...b.notes)).toBeLessThan(Math.max(...a.notes));
    }
    expect(chordRoot(FALL[0] as MotifChord)).toBeGreaterThanOrEqual(chordRoot(RISE[2] as MotifChord));
  });

  it("never comes home: the fall's last chord is not the rise's first, in notes or in root", () => {
    const first = RISE[0] as MotifChord, last = FALL[2] as MotifChord;
    expect(chordRoot(last)).not.toBe(chordRoot(first));
    expect(pcs(last).sort()).not.toEqual(pcs(first).sort());
    for (const v of MOTIF_VARIANTS) {
      const s = motifScore(v);
      const rise = s.chords.filter((c) => c.half === "rise"), fall = s.chords.filter((c) => c.half === "fall");
      if (rise.length === 0 || fall.length === 0) continue;
      expect([...(fall.at(-1) as MotifChord).notes]).not.toEqual([...(rise[0] as MotifChord).notes]);
    }
  });

  it("voices every chord as a close cluster with a minor second and a tritone, and nothing major", () => {
    for (const c of [...RISE, ...FALL]) {
      const iv = intervals(c);
      expect(iv.has(1), `${c.notes} has a minor second`).toBe(true);
      expect(iv.has(6), `${c.notes} has a tritone`).toBe(true);
      expect(hasMajorTriad(c), `${c.notes} has no major triad`).toBe(false);
      expect(Math.max(...c.notes) - Math.min(...c.notes)).toBeLessThanOrEqual(12);
    }
  });
});

describe("the motif's time", () => {
  it("swells each chord of a half in before the last has gone, the rise lasting about 3 s", () => {
    for (const half of [RISE, FALL]) {
      for (let i = 1; i < half.length; i++) {
        const a = half[i - 1] as MotifChord, b = half[i] as MotifChord;
        expect(b.at).toBeGreaterThan(a.at);
        expect(b.at).toBeLessThan(chordEnd(a));
      }
    }
    const rise = Math.max(...RISE.map(chordEnd));
    expect(rise).toBeGreaterThan(2.6);
    expect(rise).toBeLessThan(3.6);
    // The fall's three chords have all begun and swelled within about 3 s; the last then dies away.
    const last = FALL[2] as MotifChord;
    expect(last.at + last.swell + last.hold).toBeLessThan(3.3);
    expect(Math.max(...FALL.map(chordEnd))).toBeLessThan(5.2);
  });

  it("places the pause between the rise's end and the fall's start", () => {
    for (const v of ["omen", "a0", "a1", "a2", "a3", "a4"] as const) {
      const s = motifScore(v);
      const rise = s.chords.filter((c) => c.half === "rise"), fall = s.chords.filter((c) => c.half === "fall");
      expect(rise.length).toBe(3);
      expect(fall.length).toBe(3);
      expect(s.riseEnd).toBeCloseTo(Math.max(...rise.map(chordEnd)), 9);
      expect(s.fallStart).toBeCloseTo(Math.min(...fall.map((c) => c.at)), 9);
      expect(s.fallStart - s.riseEnd).toBeCloseTo(s.pause as number, 9);
      expect(s.end).toBeCloseTo(Math.max(...s.chords.map(chordEnd)), 9);
    }
  });
});

describe("the motif's appearances", () => {
  it("grows louder and a little higher each time, its pause shortening from 3 s through 2 s to 1.2 s", () => {
    expect(APPEARANCES.length).toBe(5);
    expect(APPEARANCES.map((a) => a.pause)).toEqual([3, 2.5, 2, 1.6, 1.2]);
    for (let i = 1; i < APPEARANCES.length; i++) {
      const a = APPEARANCES[i - 1]!, b = APPEARANCES[i]!;
      expect(b.level).toBeGreaterThan(a.level);
      expect(b.transpose).toBeGreaterThan(a.transpose);
      expect(b.transpose - a.transpose).toBeLessThanOrEqual(1);
      expect(b.pause).toBeLessThan(a.pause);
    }
    for (let i = 0; i < APPEARANCES.length; i++) {
      const s = motifScore(`a${i}` as "a0");
      expect(s.level).toBe(APPEARANCES[i]!.level);
      expect(chordRoot(s.chords[0] as MotifChord)).toBe(chordRoot(RISE[0] as MotifChord) + APPEARANCES[i]!.transpose);
    }
  });

  it("has an omen softer than the first appearance, a fall alone for the title card and the top chord alone for the catch", () => {
    expect(OMEN.level).toBeLessThan(APPEARANCES[0]!.level);
    const omen = motifScore("omen");
    expect(omen.level).toBe(OMEN.level);

    const fall = motifScore("fall");
    expect(fall.chords.every((c) => c.half === "fall")).toBe(true);
    expect(fall.chords.map((c) => c.notes)).toEqual(FALL.map((c) => c.notes));
    expect(fall.chords[0]!.at).toBe(0);
    expect(fall.pause).toBeNull();
    expect(fall.level).toBeLessThan(APPEARANCES[0]!.level);

    const caught = motifScore("catch");
    expect(caught.chords.length).toBe(1);
    const top = RISE[2] as MotifChord, last = APPEARANCES.at(-1)!;
    expect(caught.chords[0]!.notes).toEqual(top.notes.map((n) => n + last.transpose));
    expect(caught.level).toBeGreaterThanOrEqual(last.level);
  });
});
