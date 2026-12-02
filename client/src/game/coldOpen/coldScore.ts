/**
 * The cold open's scare as a score (`../scare/score.ts`): a build over the director's lull and a finish on the catch's sting, frame by
 * frame (thirtieths of a second), and the calm variant reduced motion plays.
 *
 * - **The build** (anchor `lull`, from the lull's start): single frames of the game's picture turned red, then glimpses of the creature
 *   screened over them (a position in the clip, its opacity and brightness), coming faster, longer and brighter, some torn, with the
 *   picture untouched between. Every red frame carries a tear (`sound/tear.ts`), its level rising from 0.3 at the lull's start to 1 at
 *   the build's last red frame (`tearLevel`), and each glimpse (a red frame with the clip) a crackle with it at the same level
 *   (`sound/crackle.ts`). The swell under it is the scene's, driven from the lull's clock (`coldSound.ts`). It runs to frame 107 (3.6 s); the lull is at most 4 s, and a catch that comes sooner cuts it
 *   short with the finish.
 * - **The finish** (anchor `sting`, which the catch's strike gives 770 ms of warning of, `CATCH_STRIKE_MS`, so its frames from -10 are
 *   reached): three silent black frames before the sting, which fall in the scene's silence (the last 450 ms before the sting, the
 *   scene's own, from the catch: `coldSound.ts`); then the clip drawn dark on bright white static, a frame of it screened on dim static;
 *   the patterned static (`../scare/pattern.ts`) for six frames (5 to 10, the pattern's frames 25 to 30 of 60); the clip dark on static,
 *   cut up and shifted, a frame of it on black; mirrored and screened on dim static; the clip on black through the mouth's opening; the
 *   patterned stretch, frames 30 to 56 (27 frames, 0.9 s: the pattern from its start to its end, its last seven shutting like a picture
 *   tube, `PATTERN_FRAMES`); and black held from frame 57, where the scene's own black takes over (the held black and the end are timed
 *   from there: `coldCatch.ts`). The finish's level (`gain` "roar", the level after the finish's shaper: `coldSound.ts`) is held on every
 *   frame of it: full, full through the patterned black (5 to 10: the roar, the high layer and the shriek go on through it), a notch
 *   (`ROAR_NOTCH`) on the mirrored frames (18 to 20), full through the mouth, the patterned stretch and the black after it, where the
 *   scene's blast held carries on from the last run and fades (its course timed from the finish's end, so retiming the picture retimes
 *   the sound).
 * - **Calm** (reduced motion): nothing of the build, no static, no pattern, no tear, no warning: on the sting one still of the clip on black
 *   for half a second, then black; the finish's level full throughout (the scene takes the calm variant's 6 dB off all of it), the roar
 *   cut at the still's end and the blast's fade from there over the black.
 *
 * The score in use (`coldScore`) is this one, or one a measuring tool has handed the hook (`setColdScore`, refused whole unless it is
 * sound for the scene: its anchors, its sounds, and a finish on the sting in both variants). It is read when a scare's first section
 * starts (the lull, or the catch where there is no lull): a score taken before then is this session's, after then the next session's.
 */
import { SCARE_FPS, checkScore, makeScore, type ResolvedScore, type ScareScore, type ScareState } from "../scare/score.js";

/** The scene's anchors, as the side tells them (`coldSide.ts`), and its sounds (`coldSound.ts`'s table). */
export const COLD_ANCHORS: readonly string[] = ["lull", "sting"];
export const COLD_SOUNDS: readonly string[] = ["tear", "crackle"];
/** The scene's held gains (`coldSound.ts`'s table): the roar's level. */
export const COLD_GAINS: readonly string[] = ["roar"];
/** The roar's level on the finish's mirrored frames (18 to 20): a notch, about 10 dB down, not a cut. */
export const ROAR_NOTCH = 0.3;
/** The patterned stretch after the mouth: its frames (from frame 30), and the pattern's frames inside the finish (frames 5 to 10: 25 to 30 of a pattern of 60). */
export const PATTERN_FRAMES = 27;
const INNER_FROM = 20, INNER_OF = 60;
/** The section the catch waits on: the finish, on the sting. */
export const COLD_FINISH = "finish";

/** The red the build turns the picture to (the hue is what the blend takes). */
export const COLD_RED = "#ff0000";

/** The tear's level on a red frame of the build: 0.3 at the lull's start to 1 at its last red frame (105), to the hundredth. */
function tearLevel(frame: number): number {
  return Math.round((0.3 + (0.7 * frame) / 105) * 100) / 100;
}

/**
 * A run of the build from frame `from`: `R` the picture red (with its tear), `{}` the picture untouched; a red frame's other fields given,
 * and a glimpse (one with the clip) with a crackle beside its tear, at its level.
 */
function build(from: number, states: readonly (ScareState | "R" | "T")[]): { at: number; states: ScareState[] } {
  return {
    at: from,
    states: states.map((s, k) => {
      if (s === "T") return {};
      const red = s === "R" ? {} : s;
      const level = tearLevel(from + k);
      const tear = { name: "tear", level };
      return { tint: COLD_RED, ...red, sound: red.clip === undefined ? tear : [tear, { name: "crackle", level }] };
    }),
  };
}

const g = (opacity: number, clip: number, bright?: number, tear?: true): ScareState => ({ clip, opacity, ...(bright === undefined ? {} : { bright }), ...(tear === undefined ? {} : { tear }) });
const TORN: ScareState = { tear: true };
/** The roar held at a level for a frame. */
const roar = (level: number): Pick<ScareState, "gain"> => ({ gain: { name: "roar", level } });
/** The black held after the finish: the finish's level full, under which the blast held fades (`coldSound.ts`). */
const HELD: ScareState = { black: true, ...roar(1) };
/** Frame `k` of a pattern of `n` frames: its position and turn, the finish's level full. */
const pattern = (k: number, n: number): ScareState => ({ pattern: k / (n - 1), turn: k, ...roar(1) });
/** A black warning: silent (it falls in the silence before the sting, which is the scene's own: `coldSound.ts`). */
const WARN: ScareState = { black: true };

/** The 11 run's shifts, by frame of it (shares of the width and height: some tens of pixels of the 1280 frame). */
const SHIFT: readonly (readonly [number, number])[] = [[0, 0], [0.025, 0], [0, 0], [0, 0], [-0.03, 0.02], [0, 0], [0.02, -0.015]];

export const COLD_SCORE: ScareScore = {
  sections: [
    {
      name: "build",
      anchor: "lull",
      cues: [
        build(0, ["R"]),
        build(34, [g(0.25, 0.04), "T", "R"]),
        build(60, [g(0.4, 0.06), "T", g(0.45, 0.08, 1.2), TORN, "T", g(0.5, 0.1, 1.4), { bright: 1.5 }, "T"]),
        build(74, ["R", "T", g(0.4, 0.12), "T", "R"]),
        build(84, [g(0.6, 0.14, 1.3, true), g(0.6, 0.16, 1.5), "T", g(0.7, 0.18, 1.7), TORN, "T"]),
        build(99, [g(0.7, 0.2, 1.4), "T", g(0.7, 0.22, 1.6, true), "T", g(0.8, 0.24, 1.8), "T", g(0.8, 0.26, 1.8, true), "T"]),
      ],
    },
    {
      name: COLD_FINISH,
      anchor: "sting",
      cues: [
        { at: -10, states: [WARN] },
        { at: -6, states: [WARN] },
        { at: -3, states: [WARN] },
        {
          at: 0,
          states: [0, 1, 2, 3, 4].map((k): ScareState => (k === 3 ? { static: 0.3, clip: 0.16, bright: 1.6, ...roar(1) } : { static: 0.85, clip: 0.16, dark: true, ...roar(1) })),
        },
        { at: 5, states: Array.from({ length: 6 }, (_, k) => pattern(INNER_FROM + 5 + k, INNER_OF)) },
        {
          at: 11,
          states: SHIFT.map(([dx, dy], k): ScareState => {
            const at = { clip: Math.round((0.5 + 0.02 * k) * 100) / 100, scale: 1.3, ...(dx === 0 ? {} : { dx }), ...(dy === 0 ? {} : { dy }) };
            return k === 3 ? { solid: true, ...at, bright: 2, ...roar(1) } : { static: 0.9, dark: true, ...at, ...roar(1) };
          }),
        },
        { at: 18, states: Array.from({ length: 3 }, (): ScareState => ({ static: 0.4, clip: 0.78, mirror: true, opacity: 0.7, ...roar(ROAR_NOTCH) })) },
        { at: 21, states: [0.76, 0.76, 0.83, 0.83, 0.9, 0.9, 0.96, 1, 1].map((clip): ScareState => ({ solid: true, clip, scale: 1.15, bright: 1.6, ...roar(1) })) },
        { at: 30, states: Array.from({ length: PATTERN_FRAMES }, (_, k) => pattern(k, PATTERN_FRAMES)) },
        { at: 30 + PATTERN_FRAMES, states: [HELD], held: true },
      ],
    },
  ],
  calm: [
    {
      name: COLD_FINISH,
      anchor: "sting",
      cues: [
        { at: 0, states: Array.from({ length: 15 }, (): ScareState => ({ solid: true, clip: 0.16, ...roar(1) })) },
        { at: 15, states: [HELD], held: true },
      ],
    },
  ],
};

/** What is wrong with a score for this scene: the scare's checks with its anchors and sounds, and a finish on the sting in each variant. */
export function checkColdScore(score: unknown): string[] {
  const out = checkScore(score, { anchors: COLD_ANCHORS, sounds: COLD_SOUNDS, gains: COLD_GAINS });
  const s = score as Partial<ScareScore> | null;
  for (const variant of ["sections", "calm"] as const) {
    const list = s?.[variant];
    if (!Array.isArray(list) || !list.some((sec: { name?: unknown; anchor?: unknown } | null) => sec?.name === COLD_FINISH && sec.anchor === "sting")) {
      out.push(`${variant}: the scene waits on a section "${COLD_FINISH}" on the sting`);
    }
  }
  return out;
}

let inUse: ResolvedScore = makeScore(COLD_SCORE, { anchors: COLD_ANCHORS, sounds: COLD_SOUNDS, gains: COLD_GAINS });

/** The score in use, resolved: read by the scare as its first section starts. */
export function coldScore(): ResolvedScore {
  return inUse;
}

/** Takes `score` where it is sound for the scene (read by the next scare's first section); its problems otherwise (and the score in use stays). */
export function setColdScore(score: unknown): string[] {
  const problems = checkColdScore(score);
  if (problems.length === 0) inUse = makeScore(score, { anchors: COLD_ANCHORS, sounds: COLD_SOUNDS, gains: COLD_GAINS });
  return problems;
}

/** How long after the sting the finish's section ends (s), in the score in use, full or calm: where the held black begins. */
export function finishEnd(calm: boolean): number {
  const part = (calm ? inUse.calm : inUse.full).find((p) => p.name === COLD_FINISH);
  return part === undefined ? 0 : part.end / SCARE_FPS;
}
