/**
 * The cold open's mix: every level, time and distance the scene's sound is played at, as one record of named numbers (`COLD_MIX`), and
 * the laws the per-frame sound reads it through. Levels are dB of each sound's own samples (0 is the render as it is), times seconds,
 * distances metres. It starts from the two-minute mock the instruments were mixed at by measurement (`tools/audio/coldSounds.mjs`,
 * `MOCK_LEVELS`); the owner tunes it by ear from a recording, which is changing numbers here, or live through the measuring hook's
 * `mix()` (`coldDebug.ts`), which sets them on the scene's own copy.
 */
import { CATCH_SWELL_MS } from "./coldCatch.js";
import { DIRECTOR } from "./director.js";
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

  // ---- The visits: the creature's voice as the view reaches it, and the snaps of its joints.
  /**
   * The creature's line at the first visit (dBFS peak at the page's full volume), and how much louder each visit after it (dB): -14 at the
   * first, -5 at the seventh, nearer each time. Levelled by its file's own peak, and brought down where it would sum over the scene's
   * ceiling with what sounds with it (`voiceLevel`). The motif's phrase and the snaps are levelled under it.
   */
  visitVoice: -14,
  visitVoiceRise: 1.5,
  /** A snap of the joints at its loudest, against the visit's voice (dB, peak on peak): far under it, a sound of the body. */
  snapUnder: -18,

  // ---- The gutter by the bar.
  /** The gutter's level at its downpipe: the mock's "near at the start" (-31 dB RMS in its mix, about the rain's). */
  gutter: -6,
  /** Full within this of the downpipe, and gone by this (m): the design's "fading with distance to nothing by about 40 m". */
  gutterNear: 3,
  gutterGone: 40,

  // ---- The catch.
  /**
   * The motif's top chord in the catch's swell (dB, a cut only, on top of `motifCatch`): -14, so the swell stage measures as the target's
   * (RMS -23.0 against -22.5; its 250 to 500 Hz band, the chord's, within 2 dB): a colour under the low swell and the bright swell, not
   * on top of them. Its 500 Hz to 1 kHz band then sits 3.4 to 5.2 dB under the target's. Turn it up here to bring the chord forward.
   */
  chord: -14,
  /** The hit on the cut: its samples' own, the loudest moment of the scene. */
  hit: 0,
  /**
   * The tear (`sound/tear.ts`) on each red frame of the scare's build (the black warnings before the sting are silent), at the frame's own level
   * (0 to 1, rising through the build) times this: at level 1 it peaks at about -16.8 dBFS at full volume, 13 dB or more under the
   * finish's hit and roar together, so the sting is a jump; its RMS (about -28 dBFS over its 45 ms) stands over the lull's rain (-38.4).
   * Over the rain is claimed by peak at every level the build plays (the first flicker, 0.3, peaks 11 dB over the rain's RMS); by RMS
   * the first flickers sit at the rain's own level: barely there as the build begins, by design.
   */
  tear: -12,

  // ---- The scare's sound (`coldScore.ts` drives the crackle, the duck and the roar by frame; the swell is driven from the lull's clock).
  /** How far into the lull the swell begins (s of play): the build's third burst, after two flickers heard as the lull's own thinned rain. */
  swellFrom: 2,
  /** How long the swell's drone takes to come in from silence at its start (s), so it begins with no edge. */
  swellIn: 0.25,
  /**
   * The swell's drone (`sound/swell.ts`, its samples about -13.6 dBFS RMS) at its start and at the catch's swell's end (dB): its floor under
   * the lull's rain (about -43.6 dBFS RMS against the rain's -38.4), over it by 3.0 s of the lull; its peak (about -21.6) over the
   * catch's top chord at its level in the swell, and some 13 dB under the finish's body, the jump; the rise 22 dB, the build's "about 20 dB over the last
   * seconds", along a power of `swellCurve`, steepest at the end (`swellLevel`). It is cut to nothing at the silence before the sting,
   * so its level is free of the sting's sum.
   */
  swellFloor: -30,
  swellPeak: -8,
  /** The power of the swell's rise over the lull (1: even in dB; more: steeper at the end). */
  swellCurve: 1.5,
  /**
   * The crackle on each glimpse (`sound/crackle.ts`), at the frame's level (rising through the build) times this: at level 1 about 7 dB
   * under the tear at level 1 (RMS), its bright edge, peaking at about -16.5 dBFS (its clicks), over the rain by peak at every level
   * the build plays it at (by RMS its first glimpses sit at the rain's level); a glimpse's pair is levelled under
   * `burst` from about level 0.55 up (at level 1, 5.4 dB).
   */
  crackle: -15,
  /**
   * The most the scare's one-shots (the tears and the crackles) started in one screen frame may reach together, peak on peak (dBFS at
   * full volume): those of one frame, or of every frame a screen frame passed (one of each name, `player.ts`), levelled together under
   * it. 12 dB or more under the finish's peak (the hit and the roar), so the build's ticks are never as loud as the sting, and no batch
   * of passed frames can reach over one loud frame.
   */
  burst: -16,
  /**
   * The finish's level after its shaper (dB, a cut only: the shaper's ceiling is the finish's loudest): the roar's course through the
   * finish (`coldScore.ts`: full, nothing on the black, full, the notch, full, nothing from frame 30) times this, and the hit with it,
   * so the black frames are silent and the notch is the scored cut of the whole finish. 0: the finish as the shaper makes it.
   */
  roar: 0,
  /**
   * Where the finish plays, the hit goes into the finish's shaper this much under the roar (dB): its transient leads the finish and
   * meets the ceiling, and the roar's first run (frames 0 to 4, where the hit is) stays within about half a dB of the other two.
   */
  hitUnderRoar: -12,
  /**
   * **The finish's body, one number for the ear**: the drive (dB) into the finish's shaper (`finishCurve`), which the hit, the crack, the
   * roar, the air and the shriek pass through together on the master. The roar's render carries the density (its own saturation and
   * levelling), the crack, the air and the shriek the top; the shaper holds the ceiling, capping the transients and taking the highest
   * peaks. At 6.25, with the layers' levels below, the finish measures against the target (mono RMS, dBFS at the page's full volume):
   * its runs -9.2, -9.9 and -9.8 (the target's -9.9, -10.2, -10.3), every band from 60 Hz to 16 kHz within 3 dB of the target's, the
   * ears' correlation 0.70 to 0.75, its peak -1.9. Whatever it is set to, nothing passes the shaper's ceiling (`FINISH_CEILING_DB`), so
   * the sting's worst case holds; turned, the runs move with it and the table's bands with them.
   */
  finishDrive: 6.25,
  /**
   * **The silence before the sting** (`CATCH_SILENCE_MS`, from the end of the catch's swell): the bus's whole scene (the scene's own
   * sounds and every scare sound, the motif, the rain) held this far under itself (dB: the measured target's 0.012), reached within
   * `silenceEdge` (s) and held to the sting, so the sting comes out of nothing: with the low swell, the motif's top chord, the bright
   * swell and any creak still ringing cut there, what can still sound under it (the beds, the breaths, the build's ticks, the gutter, a
   * step begun just before), each by its loudest 0.39 s, adds up to -57.9 dBFS RMS at full volume at most; usually the rain and the
   * breath, about -64. It may be set deeper, never shallower than its bound (the sting's worst case).
   */
  silence: -38.4,
  silenceEdge: 0.012,
  /**
   * **The bright swell** the catch cuts off (`sound/zip.ts`, from the catch to the silence, right to left), at this (dB of its samples):
   * peaking about -6.4 dBFS; in the swell stage its 4 to 8 and 8 to 16 kHz bands within 2.5 dB of the measured target's (-33 and -37).
   * It is the riser now: no other riser plays.
   */
  zip: -1,
  /**
   * The finish's own layers into its shaper beside the hit and the roar (dB of their samples; anything here is held under the shaper's
   * ceiling): **the crack** (`sound/crack.ts`) with the hit (its click, at 4, puts the finish's first millisecond at -1.95 dBFS peak and
   * -6.3 RMS against the target's -1.0 and -4.75: as near as the shaper's ceiling lets it), and **the air** (`sound/air.ts`) and **the shriek** (`sound/shriek.ts`) with
   * the roar, cut with it by the finish's course (not under calm). Set together against the measured target: each run within a dB of its
   * RMS (mono), every band from 60 Hz to 16 kHz within 3 dB, the ears' correlation 0.69 to 0.75.
   */
  crack: 4,
  air: -10.5,
  shriek: -9,
  /** The roar into the shaper (dB of its samples): 1.75 under them, so out of the shaper, alone, about 1.5 dB under where it stood. */
  roarIn: -1.75,
  /**
   * **The blast held** (`sound/blast.ts`: the last run carried on through the patterned stretch, then faded over the black, closing from
   * the top) into the finish's shaper (dB of its samples): the patterned stretch -10.1 dBFS RMS at full volume (the measured target's
   * -10.0), its peak -2.5 riding the shaper's ceiling (-2.0), its crest 7.6 dB (8.0), its nine bands within 1.2 dB of the target's at
   * either rate; the black's quarters -16.0, -35.3, -51.4 and -68.5 (the target's -16.4, -34.1, -50.8, -69.2). Anything set here is held
   * under the ceiling.
   */
  blast: -3.3,
  /** Under reduced motion the finish is this much less (dB), after its shaper (the same sound), for the half second the still is held. */
  calmDrop: -6,
  /** How far a score's duck takes the scene's whole bus down at most (dB): "near nothing" (the scene's score ducks no frame now: its warnings fall in the silence). */
  duck: -24,
  /** The duck's edges, and the roar's cuts, 99 % there within this (s): no click, and no fade heard. */
  duckEdge: 0.005,
  roarEdge: 0.005,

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
  /**
   * **The title card's music** (`sound/strings.ts`, on the page's own audio: `coldPageAudio.ts`), a cut only (dB of its samples: its first
   * second -12.5 dBFS RMS at full volume, 1 to 4 s -12.5, the measured target's -12.3 and -12.8).
   */
  card: 0,
});

export type ColdMix = { -readonly [K in keyof typeof COLD_MIX]: number };

/** The tick of static as a visit is gone between two frames: the crackle at this share of the mix's level. */
export const LEAVE_TICK = 0.4;

/** A level in dB as a gain. */
export const dbGain = (db: number): number => Math.pow(10, db / 20);

/** The loudest the creature's line may be set to play (dBFS peak), whatever the mix's numbers: well under the master's -1. */
export const VISIT_VOICE_MOST_DB = -3;

/** The creature's line's peak at visit `n` (1 to 7; dBFS at full volume): the first's, `visitVoiceRise` louder a visit, never over `VISIT_VOICE_MOST_DB`. */
export function visitVoiceDb(n: number, mix: ColdMix): number {
  const k = Math.min(7, Math.max(1, Math.round(n)));
  return Math.min(VISIT_VOICE_MOST_DB, mix.visitVoice + mix.visitVoiceRise * (k - 1));
}

/** A snap's peak at its loudest during visit `n` (dBFS at full volume): `snapUnder` under the visit's voice. */
export function snapDb(n: number, mix: ColdMix): number {
  return visitVoiceDb(n, mix) + mix.snapUnder;
}

/**
 * The louder ear's gain of a mono sound placed at `pan` (-1 left to 1 right) by the scene's placing: the pan law's gain (`PAN_LAW`, √2,
 * in `coldSound.ts`) through the panner's equal-power law: 1 in the middle, √2 at either side.
 */
export function panPeak(pan: number): number {
  const p = Math.min(1, Math.max(-1, Number.isFinite(pan) ? pan : 0));
  const a = ((p + 1) * Math.PI) / 4;
  return Math.SQRT2 * Math.max(Math.cos(a), Math.sin(a));
}

/** How far under the creature's voice the motif's phrase plays at visits 1 to 4, dB, peak on peak. */
export const MOTIF_UNDER_VOICE = 12;

/** The phrases the visits play (visits 1 to 4, in turn), with each one's samples' own peak, dBFS as rendered (`motif.json`'s pins hold it). */
export const VISIT_MOTIF: readonly { readonly variant: MotifVariant; readonly peakDb: number }[] = [
  { variant: "a0", peakDb: -8.11 },
  { variant: "a1", peakDb: -7.05 },
  { variant: "a2", peakDb: -5.31 },
  { variant: "a3", peakDb: -3.57 },
];

/** The level (0 to 1) the motif's phrase is played at, at visit `n`: its peak `MOTIF_UNDER_VOICE` under the creature's voice's, under the mix's own cut; none past visit 4. */
export function visitMotifLevel(n: number, mix: ColdMix): number {
  const m = VISIT_MOTIF[Math.round(n) - 1];
  if (m === undefined) return 0;
  return Math.min(1, dbGain(visitVoiceDb(n, mix) - MOTIF_UNDER_VOICE - m.peakDb)) * motifLevel(mix, m.variant);
}

/** The loudest the scene may sum to at its peaks (dBFS): the master has no limiter. Her line's level keeps `SUM_MARGIN_DB` under it. */
export const SUM_CEILING_DB = -1;
export const SUM_MARGIN_DB = 0.5;
/**
 * Her breath while the creature speaks and she reacts (dB, on the breath's bus): held, from the visit's coming to her line's end, as one
 * startled holds it; the frightened loop goes on under it, and comes back after. Deep enough that under the last's build the creature's
 * voice, the build's frame and the held breath have their room under the ceiling.
 */
export const BREATH_HELD_DB = -20;
/** How quickly the breath is held (s, a time constant): down well within the least time before the creature's voice. */
export const BREATH_HOLD_TAU = 0.02;
/** The frightened breath's and the swell's renders' peaks, as rendered (`scene.json`'s pins hold them, under these). */
export const BREATH_FRIGHTENED_PEAK = 0.62;
export const BREATH_SETTLED_PEAK = 0.34;
export const SWELL_PEAK = 0.62;
/** The crackle's render's peak, as rendered (`scene.json`'s pins hold it, under this): the tick a visit leaves with is a share of it. */
export const CRACKLE_PEAK = 0.85;
/** The least of her file her reaction is spoken at over the creature's line (visits 5 to 7): the creature's line is brought down under it. */
export const HER_OVER_LEAST = 0.4;
/** The most the creature's line is brought down under its own level for her reaction over it (dB). */
export const EASE_MOST_DB = -10;
/**
 * What else sounds with a visit's voice, at its loudest: under the last's hold the swell's and the build's peaks (each frame's tear and
 * crackle levelled together up to `burst`); and the creature's rattle (`rattle`). For her reaction, also the share of the creature's line's
 * peak still sounding under it (`voiceAfter`: none where she speaks once its line has ended).
 */
export type VoiceReserve = {
  readonly swell?: number;
  readonly build?: number;
  readonly rattle?: number;
};
export type HerReserve = VoiceReserve & { readonly voiceAfter: number };

/** Each rattle's snap as a share of a snap's own level: a third, about 9.5 dB under it, so three at once are one snap. */
export const RATTLE_GAIN = 1 / 3;
/**
 * The creature's rattle at its loudest, in snaps at their own level: at most 3 struck in any 33 ms, each at `RATTLE_GAIN`, each dry snap
 * down to 12 % of its peak 33 ms after its strike and to nothing by 67 ms, so 3 x 1/3 x (1 + 0.12 + 0.001), rounded up.
 */
export const RATTLE_SUM = 1.13;

/**
 * What sounds under a visit's voices besides them: the motif's phrase (visits 1 to 4), the held breath (both loops, at its sprint's lift),
 * the tick of static a figure leaves with (it may leave while they sound), and the reserve's.
 */
function under(n: number, mix: ColdMix, reserve: VoiceReserve): number {
  const motif = Math.round(n) <= VISIT_MOTIF.length ? dbGain(visitVoiceDb(n, mix) - MOTIF_UNDER_VOICE) : 0;
  // Both breaths, as the first visit's crossfade from the settled one may still have them both.
  const breath = (BREATH_FRIGHTENED_PEAK * dbGain(mix.breathFrightened) + BREATH_SETTLED_PEAK * dbGain(mix.breathSettled)) * dbGain(Math.max(0, mix.breathSprint) + BREATH_HELD_DB);
  const tick = LEAVE_TICK * dbGain(mix.crackle) * CRACKLE_PEAK;
  return motif + breath + tick + Math.max(0, reserve.swell ?? 0) + Math.max(0, reserve.build ?? 0) + Math.max(0, reserve.rattle ?? 0);
}

/** The creature's line under her reaction: its file's peak, the level it is spoken at, and its loudest from her start on as a share of its peak. */
export type Over = { readonly theirPeak: number; readonly theirLevel: number; readonly after: number };

/**
 * Her reaction spoken over the creature's line (visits 5 and 6, and at the last over its room's ring), for her file's peak: at full, or
 * less where with the creature's line from her start on and what sounds under them it would pass the ceiling less the margin. Under
 * `HER_OVER_LEAST` the creature's line is brought down from her start to make her room (`creature`, its new level), but never more than
 * `EASE_MOST_DB` under its own; she takes what room is left.
 */
export function overLevels(n: number, herPeak: number, over: Over, mix: ColdMix, reserve: VoiceReserve = {}): { level: number; creature: number } {
  const ceiling = dbGain(SUM_CEILING_DB - SUM_MARGIN_DB);
  const room = ceiling - under(n, mix, reserve);
  const theirs = Math.max(0, over.theirPeak * Math.min(1, Math.max(0, over.after)));
  if (!(herPeak > 0)) return { level: 1, creature: over.theirLevel };
  const level = Math.min(1, (room - over.theirLevel * theirs) / herPeak);
  if (level >= HER_OVER_LEAST) return { level, creature: over.theirLevel };
  const wanted = theirs > 0 ? (room - HER_OVER_LEAST * herPeak) / theirs : over.theirLevel;
  const creature = Math.min(over.theirLevel, Math.max(over.theirLevel * dbGain(EASE_MOST_DB), wanted));
  return { level: Math.max(0, Math.min(1, (room - creature * theirs) / herPeak)), creature };
}

/**
 * The level (0 to 1, the voice's own) the creature's line is spoken at, at visit `n` (1 to 7), for a file whose samples peak at `peak`:
 * its peak at the visit's (`visitVoiceDb`), or less where at their peaks its sum with the motif, the held breath, the swell, the build's
 * frames and its rattle (`reserve`) would come within `SUM_MARGIN_DB` of `SUM_CEILING_DB`.
 */
export function voiceLevel(n: number, peak: number, mix: ColdMix, reserve: VoiceReserve = {}): number {
  if (!(peak > 0)) return 0;
  const ceiling = dbGain(SUM_CEILING_DB - SUM_MARGIN_DB);
  const room = Math.max(0, ceiling - under(n, mix, reserve));
  return Math.max(0, Math.min(1, dbGain(visitVoiceDb(n, mix)) / peak, room / peak));
}

/**
 * The level (0 to 1) her line is spoken at after visit `n`'s creature's line (0: the opening, which nothing is under), for a file whose
 * samples peak at `peak`: full, or less where at their peaks its sum with what is left of the creature's line under it (`voiceAfter` of
 * its peak at the visit's), the motif (at visits 1 to 4), the held breath, the swell, the build's frames and the creature's rattle
 * (`reserve`) would come within `SUM_MARGIN_DB` of `SUM_CEILING_DB`.
 */
export function herLevel(n: number, peak: number, mix: ColdMix, reserve: HerReserve = { voiceAfter: 0, swell: 0 }): number {
  if (!(n >= 1) || !(peak > 0)) return 1;
  const ceiling = dbGain(SUM_CEILING_DB - SUM_MARGIN_DB);
  const voice = dbGain(visitVoiceDb(n, mix)) * Math.min(1, Math.max(0, reserve.voiceAfter));
  return Math.max(0, Math.min(1, (ceiling - voice - under(n, mix, reserve)) / peak));
}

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
  omen: "motifOmen", a0: "motifA0", a1: "motifA1", a2: "motifA2", a3: "motifA3", a4: "motifA4", catch: "motifCatch",
};

/** The level (0 to 1) a motif variant is played at in the mix: the catch's chord at `chord` under its own. */
export function motifLevel(mix: ColdMix, variant: MotifVariant): number {
  return dbGain(mix[MOTIF_KEYS[variant]] + (variant === "catch" ? mix.chord : 0));
}

/**
 * The longest the lull runs before its catch (s), and the catch's swell (s: from the catch to the silence, where the low swell is cut):
 * the swell's whole span runs to their sum.
 */
const LULL_LONGEST = DIRECTOR.catchWait;
const STRIKE = CATCH_SWELL_MS / 1000;

/**
 * The swell's level (a gain) at `t` seconds of play into the lull, the catch having come at `caught` seconds of it (null before).
 *
 * - Nothing before `swellFrom`; from there its level in dB rises from `swellFloor` along u^`swellCurve` (steepest at the end) to reach
 *   `swellPeak` at the end of a full lull's catch's swell (`catchWait` + `CATCH_SWELL_MS`).
 * - When the catch comes, its swell takes it the rest of the way to `swellPeak` in its 320 ms, along u(4 + u)/5 (steeper as it goes, in
 *   dB; no millisecond's step over 1 % of the peak even from the floor),
 *   whenever the catch comes; one before `swellFrom` begins it there, and it is the
 *   catch's rise alone. It is at its peak at the silence, where the scene cuts it (`coldSound.ts`).
 * - It comes in from silence over `swellIn` from wherever it begins, so it starts with no edge.
 */
export function swellLevel(t: number, caught: number | null, mix: ColdMix): number {
  const start = caught === null ? mix.swellFrom : Math.min(mix.swellFrom, caught);
  if (!(t > start)) return 0;
  let level: number;
  if (caught === null) level = lullDb(t, mix);
  else {
    const from = lullDb(caught, mix);
    const v = Math.min(1, Math.max(0, (t - caught) / STRIKE));
    level = from + (mix.swellPeak - from) * ((v * (4 + v)) / 5);
  }
  return Math.min(1, (t - start) / mix.swellIn) * dbGain(level);
}

/** The swell's lull curve in dB at `x` s into the lull: the floor rising on a power to the peak at the end of a full lull's catch's swell. */
function lullDb(x: number, mix: ColdMix): number {
  const span = Math.max(LEAST_TIME, LULL_LONGEST + STRIKE - mix.swellFrom);
  const u = Math.min(1, Math.max(0, (x - mix.swellFrom) / span));
  return mix.swellFloor + (mix.swellPeak - mix.swellFloor) * Math.pow(u, mix.swellCurve);
}

/**
 * The finish's shaper's ceiling (dBFS at the page's full volume): the most the hit and the roar together can reach, by construction,
 * whatever `finishDrive`, `hit`, `hitUnderRoar`, `roarIn`, the crack's, the air's and the shriek's levels are set to (after the shaper
 * only levels of at most whole). The sting's worst case is this plus everything of the scene that can still sound in the silence, at its
 * loudest, under the silence's depth (5.24 of full scale at 48 kHz, 4.65 at 44.1 kHz, times 0.012: 0.063 and 0.056; the low swell, the
 * motif's top chord and any creak still ringing are cut to nothing at the silence's start): 0.866 and 0.859 of full scale, -1.24 and
 * -1.32 dBFS. The hit with no finish passes the same shaper. Any level of the scene's mix raised, a shallower silence, or a source added
 * at the sting, eats into the 0.025 left at 48 kHz.
 */
export const FINISH_CEILING_DB = -1.9;
/** The input the finish's curve spans either way (its last point is this, as a share of full scale, times the shaper's input). */
export const FINISH_SPAN = 8;
/** How hard the curve's knee is: the power of its soft clip (2 is gentle; higher keeps it straighter, then bends it later and harder). */
const FINISH_ORDER = 8;
/** The curve's points: odd, so silence falls on its middle point, exact nothing. */
const FINISH_POINTS = 4097;

/**
 * The finish's shaper's curve, as a `WaveShaperNode` takes it (its input from -1 to 1 along it, linear between points): a soft clip of
 * `FINISH_SPAN` times the input, y = x / (1 + |x / c|^`FINISH_ORDER`)^(1 / `FINISH_ORDER`) with c the ceiling, straight (unity) up to
 * about 0.6 of the ceiling, bent over the top toward it, never past it (each point held a hair under it in single precision). Odd, so
 * silence stays silence and a cut stays dead. Made once, where the scene's graph is built.
 */
export function finishCurve(): Float32Array<ArrayBuffer> {
  const c = dbGain(FINISH_CEILING_DB);
  const top = Math.fround(c * (1 - 1e-7));
  const curve = new Float32Array(FINISH_POINTS);
  for (let i = 0; i < FINISH_POINTS; i++) {
    const x = FINISH_SPAN * ((2 * i) / (FINISH_POINTS - 1) - 1);
    const y = x / Math.pow(1 + Math.pow(Math.abs(x) / c, FINISH_ORDER), 1 / FINISH_ORDER);
    curve[i] = Math.sign(y) * Math.min(Math.abs(y), top);
  }
  return curve;
}

/** A time the frame loop divides by or schedules with is never under this (s). */
const LEAST_TIME = 0.005;
type Bound = readonly [number, number];
const TIME: Bound = [LEAST_TIME, 60];
const LEVEL: Bound = [-60, 12];
const CUT_ONLY: Bound = [-60, 0];
/** What goes into the finish's shaper: any level is held under its ceiling. */
const INTO_SHAPER: Bound = [-60, 24];
/**
 * The silence's depth (dB): as deep as wished, never shallower than -38.2 (the sting's worst case: the scene under it, 5.24 of full
 * scale at 48 kHz at its loudest, and the shaper's ceiling: -38.2 dB gives 0.868, -1.23 dBFS).
 */
const SILENCE: Bound = [-90, -38.2];
const HZ: Bound = [20, 20_000];
const METRES: Bound = [0.1, 1000];

/** What each number of the record may be set to, least and most: times positive, levels a sane range, the motif's cuts only. */
const BOUNDS: Readonly<Record<keyof ColdMix, Bound>> = {
  steps: LEVEL, echo: LEVEL, strideWalk: [0.3, 5], strideSprint: [0.3, 5],
  breathSettled: LEVEL, breathFrightened: LEVEL, breathFade: TIME, breathSprint: LEVEL, breathPace: [0.5, 2],
  creak160: LEVEL, creak110: LEVEL, creak80: LEVEL, creak60: LEVEL, creak45: LEVEL, creak32: LEVEL, creakOmen: LEVEL,
  creakDarkHz: HZ, creakOpenHz: HZ, creakAfterOmen: TIME, creakCut: TIME,
  gutter: LEVEL, gutterNear: METRES, gutterGone: METRES,
  visitVoice: [-60, VISIT_VOICE_MOST_DB], visitVoiceRise: [0, 3], snapUnder: CUT_ONLY,
  chord: CUT_ONLY, hit: LEVEL, tear: LEVEL,
  swellFrom: [0, 60], swellIn: TIME, swellFloor: LEVEL, swellPeak: LEVEL, crackle: LEVEL, roar: CUT_ONLY, finishDrive: [-24, 24], calmDrop: CUT_ONLY, duck: CUT_ONLY,
  duckEdge: TIME, roarEdge: TIME, hitUnderRoar: CUT_ONLY, burst: CUT_ONLY, swellCurve: [1, 4],
  silence: SILENCE, silenceEdge: [LEAST_TIME, 0.05], zip: LEVEL, crack: INTO_SHAPER, air: INTO_SHAPER, shriek: INTO_SHAPER, roarIn: INTO_SHAPER, blast: INTO_SHAPER,
  motifOmen: CUT_ONLY, motifA0: CUT_ONLY, motifA1: CUT_ONLY, motifA2: CUT_ONLY, motifA3: CUT_ONLY, motifA4: CUT_ONLY, motifCatch: CUT_ONLY, card: CUT_ONLY,
  worldShare: [0.01, 1], worldLowpassHz: HZ,
  lullDrop: LEVEL, lullFade: TIME, cut: TIME, hold: TIME,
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
