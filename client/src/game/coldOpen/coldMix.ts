/**
 * The cold open's mix: every level, time and distance the scene's sound is played at, as one record of named numbers (`COLD_MIX`), and
 * the laws the per-frame sound reads it through. Levels are dB of each sound's own samples (0 is the render as it is), times seconds,
 * distances metres. It starts from the two-minute mock the instruments were mixed at by measurement (`tools/audio/coldSounds.mjs`,
 * `MOCK_LEVELS`); the owner tunes it by ear from a recording, which is changing numbers here, or live through the measuring hook's
 * `mix()` (`coldDebug.ts`), which sets them on the scene's own copy.
 */
import type { MotifVariant } from "./motif.js";
import { stepWeight } from "./sound/steps.js";

export const COLD_MIX = Object.freeze({
  // ---- The steps: close and dry, the street's echo on a send.
  /** The steps' level: the mock's, where their peaks (about 9 dB under full scale) are what is heard of them, under the motif and around the rain. */
  steps: -7,
  /** The echo's return: the six reflections at the levels the instrument gives them (together about 9 dB under the dry step), as the mock had them. */
  echo: 0,
  /** A run's stride walking and sprinting (m): a step each time this much ground is covered, by the speed between the walk's and the sprint's. */
  strideWalk: 1.25,
  strideSprint: 1.45,

  // ---- The breath: the player's own, under the steps.
  /** The settled breath from the start, low: the mock's (-32.6 dB RMS in its mix, under the rain). */
  breathSettled: -5,
  /** The frightened breath from the first sighting: the mock's (-28.3 dB RMS, its samples about 4.5 dB hotter than the settled). */
  breathFrightened: -5,
  /** How long the settled breath takes to give way to the frightened, equal-power (s): about 2 s, never both at full. */
  breathFade: 2,
  /** At a sprint the breath is this much louder (dB) and its loop played this much faster: a little, so it reads as effort, not as a new sound. */
  breathSprint: 1.5,
  breathPace: 1.06,

  // ---- The creature's creak: by its distance from the player, through the mock's levels at the ladder's rungs.
  /**
   * dB at each distance (m), linear between, and past 160 m less 6 dB a doubling: the mock's levels at the omen's 160 m and the
   * appearances' 110, 80 and 60 m (each about 7 dB RMS under its beat's phrase, audible over the mock's rain at 110 m); 45 and 32 m on
   * up toward the samples' own, so the nearest still sits under the motif's near phrases.
   */
  creak160: -5.7,
  creak110: -5.2,
  creak80: -3.6,
  creak60: -1.2,
  creak45: -0.6,
  creak32: 0,
  /** Added to the omen's creak (dB): the omen is "low and wrong, unplaceable", rendered at 160 m's darkness but placed where the director says (about 100 m); a knob of its own. */
  creakOmen: 0,
  /** The creak's low-pass (Hz) at 160 m and beyond, and at 30 m: it opens as it nears (on top of the nearness each render carries), so a creature walked toward brightens. */
  creakDarkHz: 1500,
  creakOpenHz: 16000,
  /** How long after the motif's omen begins the omen's creak comes (s of play): the design's "just before the first creak". */
  creakAfterOmen: 2,
  /** How quickly a creak still sounding is taken away under the next (s): never two at once. */
  creakCut: 0.15,

  // ---- The gutter by the bar.
  /** The gutter's level at its downpipe: the mock's "near at the start" (-31 dB RMS in its mix, about the rain's). */
  gutter: -6,
  /** Full within this of the downpipe, and gone by this (m): the design's "fading with distance to nothing by about 40 m". */
  gutterNear: 3,
  gutterGone: 40,

  // ---- The catch.
  /** The riser under the motif's top chord: the mock's, 6 dB under its samples so the chord stays on top. */
  riser: -6,
  /** The hit on the cut: its samples' own, the loudest moment of the scene. */
  hit: 0,
  /**
   * The tear (`sound/tear.ts`) on each red frame of the scare's build and each black warning before the sting, at the frame's own level
   * (0 to 1, rising through the build) times this: at level 1 its samples' own, which is about 6 dB under the hit (their RMS against the
   * hit's loudest 45 ms).
   */
  tear: 0,

  // ---- The motif, at the levels motifCues plays it (its variants unchanged): each its own level, as rendered. The motif is the
  // reference the rest is mixed under: these are cuts only (0 dB or less); the motif's player never raises a variant over its own level,
  // and `setMix` holds them there.
  motifOmen: 0,
  motifA0: 0,
  motifA1: 0,
  motifA2: 0,
  motifA3: 0,
  motifA4: 0,
  motifCatch: 0,
  /** The fall under the title card: its own soft level, as the mock played it. */
  motifFall: 0,

  // ---- The world's beds in the scene: the engine's rain and wind, levelled by the title's weather (rain 0.45), against the scene's
  // rain (`COLD_RAIN`). Heard against the picture, the hiss was too loud for the rain seen.
  /** The share of the world's bus the scene stands it at, 0 to 1: about -6 dB, so the rain's hiss sits under what is seen of it. */
  worldShare: 0.5,
  /** The world's low-pass in the scene (Hz): less of the hiss, more of the rain's body; the steps, breath and creak are not under it. */
  worldLowpassHz: 5000,

  // ---- The lull, the cut and the card.
  /** The rain in the lull, under its standing level (dB), and how long it and the steps' echo take to go (s): the design's "the rain thins in the mix and the footsteps stop echoing". */
  lullDrop: -6,
  lullFade: 0.8,
  /** How quickly everything but the hit goes on the cut to black (s): the motif's own cut. */
  cut: 0.03,
  /** The time constant the loops are held down by when the scene is paused, and come back by (s): 99 % within 100 ms. */
  hold: 0.02,
  /** The fall: this long after the cut to black (s), and how long it takes to go if the card goes before it ends. */
  fallAfter: 1,
  fallFade: 0.5,
});

export type ColdMix = { -readonly [K in keyof typeof COLD_MIX]: number };

/** A level in dB as a gain. */
export const dbGain = (db: number): number => Math.pow(10, db / 20);

/** The creak's table: the distances (m) and the record's names for their levels. */
const CREAK_AT = [32, 45, 60, 80, 110, 160] as const;
const CREAK_KEYS = ["creak32", "creak45", "creak60", "creak80", "creak110", "creak160"] as const;

/** The creak's level (dB) at a distance (m). */
export function creakDb(distance: number, mix: ColdMix): number {
  const last = CREAK_AT.length - 1;
  if (!(distance > CREAK_AT[0])) return mix.creak32;
  if (distance >= CREAK_AT[last]!) return mix.creak160 - 20 * Math.log10(distance / CREAK_AT[last]!);
  for (let i = 1; i <= last; i++) {
    const d1 = CREAK_AT[i]!;
    if (distance <= d1) {
      const d0 = CREAK_AT[i - 1]!;
      const u = (distance - d0) / (d1 - d0);
      return mix[CREAK_KEYS[i - 1]!] * (1 - u) + mix[CREAK_KEYS[i]!] * u;
    }
  }
  return mix.creak160;
}

/** The creak's low-pass (Hz) at a distance (m): from `creakDarkHz` at 160 m to `creakOpenHz` at 30 m, even in pitch between. */
export function creakCutoff(distance: number, mix: ColdMix): number {
  const u = Math.min(1, Math.max(0, (distance - 30) / (160 - 30)));
  return mix.creakOpenHz * Math.pow(mix.creakDarkHz / mix.creakOpenHz, u);
}

/** The gutter's gain at a distance (m) from its downpipe: full near, falling as a square to nothing at `gutterGone`. */
export function gutterLevel(distance: number, mix: ColdMix): number {
  if (distance >= mix.gutterGone) return 0;
  const u = distance <= mix.gutterNear ? 1 : 1 - (distance - mix.gutterNear) / (mix.gutterGone - mix.gutterNear);
  return dbGain(mix.gutter) * u * u;
}

/** The stride (m) at a speed (m/s): the walk's up to the sprint's, by the instruments' walk-to-sprint weight. */
export function strideOf(speed: number, mix: ColdMix): number {
  return mix.strideWalk + (mix.strideSprint - mix.strideWalk) * stepWeight(speed);
}

/**
 * Where a sound at (dx, dz) from the player is heard, -1 left to 1 right, for a player facing `yaw` (the world's: forward is
 * (sin yaw, cos yaw), right is (cos yaw, -sin yaw)): the sine of its bearing, so ahead and behind are centred. 0 at the player.
 */
export function bearingPan(dx: number, dz: number, yaw: number): number {
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return 0;
  const p = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d;
  return p < -1 ? -1 : p > 1 ? 1 : p;
}

const MOTIF_KEYS: Readonly<Record<MotifVariant, keyof ColdMix>> = {
  omen: "motifOmen", a0: "motifA0", a1: "motifA1", a2: "motifA2", a3: "motifA3", a4: "motifA4", catch: "motifCatch", fall: "motifFall",
};

/** The level (0 to 1) a motif variant is played at in the mix. */
export function motifLevel(mix: ColdMix, variant: MotifVariant): number {
  return dbGain(mix[MOTIF_KEYS[variant]]);
}

/** A time the frame loop divides by or schedules with is never under this (s). */
const LEAST_TIME = 0.005;
type Bound = readonly [number, number];
const TIME: Bound = [LEAST_TIME, 60];
const LEVEL: Bound = [-60, 12];
const CUT_ONLY: Bound = [-60, 0];
const HZ: Bound = [20, 20_000];
const METRES: Bound = [0.1, 1000];

/** What each number of the record may be set to, least and most: times positive, levels a sane range, the motif's cuts only. */
const BOUNDS: Readonly<Record<keyof ColdMix, Bound>> = {
  steps: LEVEL, echo: LEVEL, strideWalk: [0.3, 5], strideSprint: [0.3, 5],
  breathSettled: LEVEL, breathFrightened: LEVEL, breathFade: TIME, breathSprint: LEVEL, breathPace: [0.5, 2],
  creak160: LEVEL, creak110: LEVEL, creak80: LEVEL, creak60: LEVEL, creak45: LEVEL, creak32: LEVEL, creakOmen: LEVEL,
  creakDarkHz: HZ, creakOpenHz: HZ, creakAfterOmen: TIME, creakCut: TIME,
  gutter: LEVEL, gutterNear: METRES, gutterGone: METRES,
  riser: LEVEL, hit: LEVEL, tear: LEVEL,
  motifOmen: CUT_ONLY, motifA0: CUT_ONLY, motifA1: CUT_ONLY, motifA2: CUT_ONLY, motifA3: CUT_ONLY, motifA4: CUT_ONLY, motifCatch: CUT_ONLY, motifFall: CUT_ONLY,
  worldShare: [0.01, 1], worldLowpassHz: HZ,
  lullDrop: LEVEL, lullFade: TIME, cut: TIME, hold: TIME, fallAfter: TIME, fallFade: TIME,
};

/** Least distance between the gutter's full and its silence (m), so its fade never divides by nothing. */
const GUTTER_SPAN = 0.5;

/**
 * Sets the record's numbers given on `live`, each held within its bounds (`BOUNDS`), and the gutter's silence kept beyond its full: only
 * its own names, and only finite numbers (anything else is not taken). The names set, in the order given.
 */
export function setMix(live: ColdMix, values: Partial<ColdMix>): (keyof ColdMix)[] {
  const set: (keyof ColdMix)[] = [];
  for (const key of Object.keys(values) as (keyof ColdMix)[]) {
    if (!Object.prototype.hasOwnProperty.call(COLD_MIX, key)) continue;
    const v = values[key];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const [lo, hi] = BOUNDS[key];
    live[key] = Math.min(hi, Math.max(lo, v));
    set.push(key);
  }
  if (live.gutterGone < live.gutterNear + GUTTER_SPAN) live.gutterGone = live.gutterNear + GUTTER_SPAN;
  return set;
}
