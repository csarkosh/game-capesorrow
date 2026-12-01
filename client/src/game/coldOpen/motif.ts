/**
 * The creature's motif, as data: a phrase of three chords climbing, a pause, and three chords falling to a chord that is not the one it
 * began on, so it never comes home. `motifVoice.ts` plays it; `motifSound.ts` plays that in the game.
 *
 * Every chord is a close cluster built on a minor second and a tritone, with no major triad in it and nothing that cadences. The notes are
 * MIDI numbers (60 is middle C):
 *   the rise   D3 Eb3 A3          Bb3 B3 E4 F4        F#4 G4 C5 C#5      lowest notes D3, Bb3, F#4: an augmented triad, no key
 *   the fall   G4 Ab4 C#5 D5      A3 Bb3 Eb4 E4       C#3 D3 G3          lowest notes G4, A3, C#3: the end a semitone under the start
 * The fall answers from a semitone above the rise's peak and sinks to a bare tritone a semitone under where the rise began, and each of
 * its chords sags a little flat as it dies (`sag`). Under the lowest note of every chord sounds its octave below (`motifVoice.ts`).
 *
 * Times are seconds. A chord's notes enter `spread` apart from the bottom (the rise) or the top (the fall), each swells in over `swell`,
 * is held for `hold`, then dies over `release`.
 */

export type MotifChord = {
  /** MIDI note numbers, low to high. */
  readonly notes: readonly number[];
  /** When the chord begins, from the start of its half (or, in a score, of the phrase). */
  readonly at: number;
  /** How long each note swells in, as a bow drawn slowly. */
  readonly swell: number;
  /** How long it is held at full after the swell. */
  readonly hold: number;
  /** How long it dies away. */
  readonly release: number;
  /** Its level against the other chords, 0 to 1. */
  readonly level: number;
  /** The time between one note's entry and the next's. */
  readonly spread: number;
  /** How far it sinks (cents, negative is flat) over its release. */
  readonly sag: number;
};

/** A chord of a score: which half of the phrase it is in. */
export type ScoredChord = MotifChord & { readonly half: "rise" | "fall" };

/** The rise: low to high over about 3 s, each chord swelling in under the last. The top chord stops short and leaves the reverb to ring. */
export const RISE: readonly MotifChord[] = [
  { notes: [50, 51, 57], at: 0, swell: 1.1, hold: 0.55, release: 1.0, level: 0.85, spread: 0.05, sag: 0 },
  { notes: [58, 59, 64, 65], at: 0.85, swell: 1.0, hold: 0.4, release: 0.85, level: 0.92, spread: 0.045, sag: 0 },
  { notes: [66, 67, 72, 73], at: 1.7, swell: 0.95, hold: 0.25, release: 0.4, level: 1, spread: 0.04, sag: 0 },
];

/** The fall: high to low, each chord arriving sooner than the rise's did and sinking flat as it goes; the last dies slowly. */
export const FALL: readonly MotifChord[] = [
  { notes: [67, 68, 73, 74], at: 0, swell: 0.35, hold: 0.5, release: 0.9, level: 1, spread: 0.035, sag: -10 },
  { notes: [57, 58, 63, 64], at: 0.9, swell: 0.45, hold: 0.5, release: 1.0, level: 0.92, spread: 0.04, sag: -15 },
  { notes: [49, 50, 55], at: 1.8, swell: 0.6, hold: 0.6, release: 1.8, level: 0.85, spread: 0.06, sag: -30 },
];

/** One appearance of the motif: how far it is moved up (semitones), how loud it is (0 to 1, of the loudest), and its pause (s). */
export type Appearance = { readonly transpose: number; readonly level: number; readonly pause: number };

/** The creature's five appearances, each a semitone higher and louder than the last, the pause shortening from 3 s through 2 s to 1.2 s. */
export const APPEARANCES: readonly Appearance[] = [
  { transpose: 0, level: 0.44, pause: 3 },
  { transpose: 1, level: 0.52, pause: 2.5 },
  { transpose: 2, level: 0.62, pause: 2 },
  { transpose: 3, level: 0.74, pause: 1.6 },
  { transpose: 4, level: 0.88, pause: 1.2 },
];

/** The omen on the walk, before anything is seen: the first appearance's phrase, very soft. */
export const OMEN: Appearance = { transpose: 0, level: 0.16, pause: 3 };
/** The fall alone under the title card after the death, very soft. */
export const TITLE_FALL_LEVEL = 0.15;
/** The catch: the rise's top chord alone at the last appearance's height, at full, struck sooner and held for the sting to cut. */
export const CATCH_LEVEL = 1;
const CATCH_SHAPE = { swell: 0.3, hold: 2.4, release: 1.2 };

export type MotifVariant = "omen" | "a0" | "a1" | "a2" | "a3" | "a4" | "fall" | "catch";
export const MOTIF_VARIANTS: readonly MotifVariant[] = ["omen", "a0", "a1", "a2", "a3", "a4", "fall", "catch"];

/** A variant laid out in time: its chords (transposed, at their times in the phrase), its level and where its halves fall. */
export type MotifScore = {
  readonly variant: MotifVariant;
  readonly chords: readonly ScoredChord[];
  readonly level: number;
  readonly transpose: number;
  /** The silence between the rise's last sound and the fall's first (s), or null for a variant without both halves. */
  readonly pause: number | null;
  /** When the rise's last chord has died (s); 0 without a rise. */
  readonly riseEnd: number;
  /** When the fall's first chord begins (s); the end of the phrase without a fall. */
  readonly fallStart: number;
  /** When the last chord has died (s): the phrase without its reverb's tail. */
  readonly end: number;
};

/** A chord's lowest note. */
export function chordRoot(c: MotifChord): number {
  return Math.min(...c.notes);
}

/** When a chord's last note has died, in the chord's own time frame. */
export function chordEnd(c: MotifChord): number {
  return c.at + c.spread * (c.notes.length - 1) + c.swell + c.hold + c.release;
}

function moved(c: MotifChord, half: "rise" | "fall", by: number, from: number): ScoredChord {
  return { ...c, half, at: c.at + from, notes: c.notes.map((n) => n + by) };
}

function phrase(variant: MotifVariant, a: Appearance): MotifScore {
  const rise = RISE.map((c) => moved(c, "rise", a.transpose, 0));
  const riseEnd = Math.max(...rise.map(chordEnd));
  const fallStart = riseEnd + a.pause;
  const fall = FALL.map((c) => moved(c, "fall", a.transpose, fallStart));
  const chords = [...rise, ...fall];
  return { variant, chords, level: a.level, transpose: a.transpose, pause: a.pause, riseEnd, fallStart, end: Math.max(...chords.map(chordEnd)) };
}

/** A variant of the motif as a score. */
export function motifScore(variant: MotifVariant): MotifScore {
  switch (variant) {
    case "omen":
      return phrase(variant, OMEN);
    case "fall": {
      const chords = FALL.map((c) => moved(c, "fall", 0, 0));
      return { variant, chords, level: TITLE_FALL_LEVEL, transpose: 0, pause: null, riseEnd: 0, fallStart: 0, end: Math.max(...chords.map(chordEnd)) };
    }
    case "catch": {
      const last = APPEARANCES[APPEARANCES.length - 1] as Appearance;
      const top = { ...(RISE[RISE.length - 1] as MotifChord), ...CATCH_SHAPE, at: 0 };
      const chord = moved(top, "rise", last.transpose, 0);
      const end = chordEnd(chord);
      return { variant, chords: [chord], level: CATCH_LEVEL, transpose: last.transpose, pause: null, riseEnd: end, fallStart: end, end };
    }
    default:
      return phrase(variant, APPEARANCES[Number(variant.slice(1))] as Appearance);
  }
}
