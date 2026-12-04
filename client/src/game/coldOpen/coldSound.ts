/**
 * The cold open's own sounds on the engine's bus (`SoundGame`, as the motif's player is): the steps and the street's echo, the two
 * breaths, the creature's creak, the gutter, the visits' hits and the snaps of its joints, and the hit. The instruments under `sound/` are pure: each job here renders one of
 * them at the context's rate, once, into AudioBuffers (`coldPrepare`, run a slice a frame from the scene's render queue, `coldQueue.ts`,
 * `renderSlices.ts`); nothing is rendered on a beat, and a sound whose samples are not whole when its beat comes is skipped.
 *
 * Only the cold open's bus wears this (`coldBus.ts`, made by `coldGame.ts`; play's game never loads it), and it makes nothing, not a node,
 * until the cold open's side starts it (`coldStart`).
 *
 *     steps ─┬───────────────────────────────────────────────┐
 *            └─ send (mono) ─ convolver (street echo) ─ echo ─┤
 *     breath settled ─┐                                        │
 *     breath frightened ┴─ breath ─┐                           ├─ out ─ the bus's scene (volume, mute, fadeWorld)
 *     gutter ─ level ─ mono ─ pan ─┴─ loops (held in pause) ───┤
 *     creak ─ low-pass ─ level ─ mono ─ pan ───────────────────┤
 *     visit's hit ─ level (by its visit) ─────────────────────┤
 *     snap ─ level (under the visit's hit) ─ mono ─ pan ─────────┤
 *     swell ─ level (from the lull's clock; cut at the silence) ─ loops ┤
 *     zip ─ level (the catch's bright swell, ending at the silence) ┤
 *     tear, crackle ─ level (the scare's state's, times the mix's) ┘   (the bus's scene: held at `silence` from the swell's end to the sting)
 *     hit (no finish) ─ level (its own, the drive taken back) ─ into the same shaper, its level after it whole (the bound is the finish's)
 *     hit (the finish's) ─ level (under the roar) ──────────┐
 *     crack ─ level (`crack`) ──────────────────────────────┤
 *     roar ─ hold (pause) ─ level (`roarIn`) ─────────────────┤
 *     air ─ hold (pause) ─ level (`air`) ─────────────────────┤
 *     shriek ─ hold (pause) ─ level (`shriek`) ─────────────────┤
 *     blast ─ hold (pause, its join) ─ level (`blast`) ─────────┴─ drive (`finishDrive`) ─ shaper (`finishCurve`) ─ level (the finish's
 *                                                            course, times `roar`, less under calm; cut at the blast's end) ─ the bus's
 *                                                            master (volume, mute)
 *
 * - **Steps** from the player's own movement (`coldStride.ts`), dry and close on the scene's bus (each foot's render is already a little
 *   to its side), and through the street's echo: a convolver of the instrument's impulse response, unnormalised, fed by a mono send.
 * - **Breath**: the settled loop from the start, the frightened from the first visit on (it never settles again), equal-power over
 *   `breathFade`; a little louder and quicker at a sprint; held `BREATH_HELD_DB` down (`coldHoldBreath`) from a visit's coming to the end
 *   of her reaction, as one startled holds it, so her reaction and the hit have the room under the ceiling (`herLevel`).
 * - **The creak** at the first visit, far off, placed where it stands: summed to mono and panned equal-power (`PAN_LAW`) by its bearing
 *   from the player's facing, levelled and darkened by its distance, each frame while it sounds, rendered at the first visit's distance
 *   (`creak1`); the nearer visits have their hits.
 * - **The visits' hits** (`coldVisitHit`, and the `hit` beat): the hit `VISIT_HIT` names (`coldRenders.ts`), each visit its own variant, as the view reaches the
 *   creature, at once and whole, at its visit's peak (`visitHitDb`: -14 dBFS at the first to -5 at the seventh), levelled by its samples'
 *   own peak, in the middle; **the snaps** (`coldSnap`) of its joints' rattle as they shake, each dry variant in its turn (never the wet
 *   creak: a rattle is dry), `snapUnder` under the
 *   visit's hit at their loudest in either ear once placed where the joint is heard (`panPeak`). Neither waits on its samples: one asked
 *   before they are whole is skipped, never played late; none after the catch. A visit that is gone between two frames (from the third)
 *   goes with a tick of static (the crackle, at `LEAVE_TICK` of the mix's).
 * - **The gutter** at the downpipe by the bar's door (`gutterPlace`), by distance to nothing at `gutterGone`.
 * - **The world's beds** (the rain, the wind, the surf) stand lower and duller in the scene from its first frame (`worldShare`,
 *   `worldLowpassHz`), through the bus's muffle of the world, the one ask of it a frame. **The lull** takes them `lullDrop` under that
 *   over `lullFade`, and closes the echo's send over the same; the scene's end opens the world fully.
 * - **The catch** (`CATCH_STRIKE_MS`: its swell, `CATCH_SWELL_MS`, then its silence, `CATCH_SILENCE_MS`): the sting's time and the
 *   silence's taken on the audio clock. **The swell**: the motif's top chord at `chord` under its level (its own cue), the low swell at its
 *   last rise, and, where the scare plays its full variant, the bright swell (`coldZip`, `sound/zip.ts`: right to left, ending exactly
 *   where the silence begins: it is the riser now, and no other plays; stopped over the roar's edge on a way out); the low swell, the
 *   chord and any creak still ringing each cut there on their own, over `silenceEdge` (no creak starts after the catch). **The
 *   silence**:
 *   the bus's whole scene (the scene's own bus and every scare sound, the motif, the rain) held at `silence` (about -38 dB) from the
 *   swell's end, reached within `silenceEdge`, to the sting: nothing raises it once begun (a duck's giving back, a whole frame, the
 *   scare's let-go), and only the scene's being let go (`coldEnd`, `disposed`) gives it back. **The sting**: the finish's level set
 *   whole at once (not eased up: nothing reaches the shaper before the hit, and the curve maps nothing to nothing, so the crack's click
 *   is heard whole from the hit's first sample); the hit, at once or, where
 *   the sting comes very early on the audio clock, a silence's edge before its time (never before); everything else of the scene's cut
 *   within `cut` (the side takes the world out with it: `fadeWorld`). The master has no limiter (the engine's limiter is the world's
 *   bus's alone): the sting is held under -1 dBFS at full volume by the silence and by the finish's shaper: where the finish plays, the
 *   hit, the crack (`sound/crack.ts`), the roar, the air (`sound/air.ts`) and the shriek (`sound/shriek.ts`) go into one
 *   static shaper of their own (a `WaveShaperNode`, its curve `finishCurve` made once, no oversampling: the curve's ceiling is then a
 *   bound sample by sample, where an oversampler's filters ring over a clipped peak, measured up to 0.6 dB over it driven hard, and
 *   what the shaper folds back at the default drive is far under audibility), driven by `finishDrive`. The roar's render carries the
 *   finish's density, the crack, the air and the shriek its top, change and width; the shaper holds them under `FINISH_CEILING_DB`.
 *   After it only the finish's level, at most whole: the finish's course cuts the air and the shriek with the roar.
 * - **The scare** (`coldScare.ts`) plays its sound here, by its score's states and the scene's beats:
 *   - its sounds: `coldTear` (the tear, `sound/tear.ts`) and `coldCrackle` (`sound/crackle.ts`), each at a state's level times the mix's,
 *     on the scene's own bus, as its frame comes (none after the sting); those one screen frame starts together are levelled so their
 *     peaks' sum stays under the mix's `burst` (the player plays a name once a screen frame, so a batch of passed frames is no louder);
 *   - its duck, `coldDuck` (the scene's score ducks no frame: its warnings fall in the silence; a score handed the hook may): the bus's
 *     whole scene held at a share, never deeper than the mix's `duck`, its edges eased over `duckEdge`,
 *     and given back whole on the audio clock at the end of its frames or of the sounds started on its frames, whichever is later
 *     (a sound started in a hole's tail with no duck asking does not extend it) (so a stall
 *     can never hold a hole, and a warning's 45 ms tear is under its hole to its last sample), and on every way out (never after the
 *     sting, whose cut takes the bus away); a sound asked for on a held frame starts once the edge is down, so it is under the hole from
 *     its first sample. A give-back that would come within two edges of the silence, or after it, is not written, by the scheduled
 *     give-back or by a whole frame: the silence takes the hole on. The duck and the silence write the engine's own `scene` gain, which only `fadeWorld` otherwise writes,
 *     and only from the sting on, after which neither does: a coupling to the engine's bus that its contract does not promise;
 *   - **the swell** (`coldSwell`, asked for at the lull where the scare plays its full variant): its drone (`sound/swell.ts`) looped
 *     under the loops' hold from the lull, its level `swellLevel` from its own clock, the audio clock's time while the scene is played
 *     (so a stall's time counts, as the picture's build's does), and the catch, eased a frame at a time; cut at the silence (scheduled
 *     at the catch, and not written again), and over the roar's edge on a way out;
 *   - **the blast held** (`sound/blast.ts`, one render: a join, the patterned stretch, the black's fade, closing from the top): the
 *     finish's last layer, started with the roar on the audio clock to come in over the join (`BLAST_JOIN`) as the roar's, the air's and
 *     the shriek's samples end (frame 30), its fade beginning on the finish's end (the sting beat's `end`: frame 57, where the held black
 *     begins) and ending in exact silence 1.6 s on, on the card's beat, where the finish's level is cut too. Where the finish ends before
 *     the roar's samples do (calm: the still's half second), the roar is taken out over the join before it on its own hold and the blast
 *     comes in over the same join part way into its samples, at its fade: no held stretch. Held in a pause and started again with the
 *     roar, from where the finish's course is, so its fade is kept; stopped with the roar on every way out;
 *   - **the roar** (`sound/roar.ts`): started with the hit where the finish plays, the two into the finish's shaper on the master, the
 *     air and the shriek started, held and started again with it (not under calm), each under a hold of its own;
 *     the finish's level after the shaper (the roar's and the hit's) is the finish's course (`coldRoarPlan`, the scare's held gain
 *     through the finish as its anchor comes: full, nothing, a notch, nothing from frame 30) times the mix's, the whole of it scheduled
 *     on the audio clock as it starts, each cut eased over `roarEdge`, so no missing screen frame holds or delays any of it, and the
 *     black frames and the notch are the whole finish's, cut after the shaper (a cut before it would be bent back up by it); a pause
 *     cancels what is scheduled and holds the level, play schedules the rest again from where the roar (and the picture's clock)
 *     stood; a screen frame's word (`coldRoar`) is not taken once the course is scheduled, but for the scare's let-go, which cuts it at
 *     once; under reduced motion the finish is `calmDrop` less, after the shaper, so it is the same sound. In a pause the roar is held
 *     within 100 ms (its hold, before the shaper) and started again, with play, where it was, as the picture's clock is (the held
 *     source stopped then, so two never sound); let go once its samples end. The hit is not held in a pause, as before.
 * - **Paused** (the controls let go), nothing is triggered and the loops are held down within 100 ms; under the opening's cover too.
 *
 * Per frame (`coldFrame`) it does a handful of arithmetic and allocates nothing; the graph is built once.
 */
import { WORLD_OPEN_HZ, type SoundGame, type SoundHost } from "@csarkosh/engine/game/ambientAudio";
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { CATCH_STRIKE_MS, CATCH_SWELL_MS } from "./coldCatch.js";
import type { ColdBeat } from "./coldCues.js";
import { finishEnd } from "./coldScore.js";
import { BREATH_HELD_DB, BREATH_HOLD_TAU, COLD_MIX, FINISH_SPAN, bearingPan, creakCutoff, creakDb, dbGain, finishCurve, gutterLevel, panPeak, setMix, snapDb, swellLevel, visitHitDb, type ColdMix } from "./coldMix.js";
import { createStride, type StepCue } from "./coldStride.js";
import { CREAK_RUNGS, renderWork } from "./coldRenders.js";
import { bufferWork, slices, type Slices } from "./renderSlices.js";
import type { Stereo, Work } from "./sound/dsp.js";
import { BLAST_FADES_AT, BLAST_JOIN } from "./sound/blast.js";
import { SNAP_WET } from "./sound/snap.js";
import { STEP_VARIANTS, stepWeight } from "./sound/steps.js";

export { CREAK_RUNGS, OMEN_CREAK_AT } from "./coldRenders.js";

/** What renders the scene's buffers, one job at a time (the render queue's order is its own: `coldQueue.ts`). */
export const COLD_JOBS = [
  "echo", "stepsWalk", "stepsSprint", "breathSettled", "gutter", "creak0", "breathFrightened",
  "creak1", "creak2", "creak3", "creak4", "creak5", "tear", "crackle", "swell", "hit", "roar", "zip", "crack", "air", "shriek", "blast",
  "visitSwell1", "visitHit1", "visitSwell2", "visitHit2", "visitSwell3", "visitHit3", "visitSwell4", "visitHit4", "visitSwell5", "visitHit5",
  "visitSwell6", "visitHit6", "visitSwell7", "visitHit7", "snap",
] as const;
export type ColdJob = (typeof COLD_JOBS)[number];

/** What the side hands the sound each frame: one record, written in place. */
export type ColdFeed = { dt: number; playing: boolean; x: number; z: number; yaw: number; grounded: boolean };

export type ColdSoundApi = {
  /** The scene is the cold open's: its graph is built now, or at the unlock. Nothing of it is made before. */
  coldStart(): void;
  /** Whether the scene's sound is started and its bus unlocked: its jobs can be rendered. */
  coldUnlocked(): boolean;
  /**
   * A slice of a job now (`renderSlices.ts`): its samples rendered (or `given`, rendered elsewhere) and made into its buffers, a slice a
   * call: `"again"` where more is to come, true where this slice finished it, false where there is nothing to do (done, or not yet started
   * and unlocked). A job asked while another is under way is begun in its place.
   */
  coldPrepare(job: ColdJob, given?: readonly Stereo[]): boolean | "again";
  /** The rate the scene's buffers are rendered at (its context's), or null before it is started and unlocked. */
  coldRate(): number | null;
  coldReady(job: ColdJob): boolean;
  /** Where the gutter runs, in the world. */
  coldGutterAt(x: number, z: number): void;
  /** One frame. */
  coldFrame(feed: ColdFeed): void;
  /** A beat of the scene. */
  coldBeat(beat: ColdBeat): void;
  /** The mix in force, a copy; with values, any of its numbers set on the live scene first. */
  coldMix(values?: Partial<ColdMix>): ColdMix;
  /** The bus's master, for the measuring hook's stream; null before the unlock. */
  coldMaster(): AudioNode | null;
  /** The scene's end: the world's sound whole again, and what plays stopped. */
  coldEnd(): void;
  /**
   * The hit of visit `n` (1 to 7) now, at that visit's peak: nothing where its samples are not whole (skipped, never played late), after
   * the catch, or after the scene's end.
   */
  coldVisitHit(n: number): void;
  /**
   * The swell before visit `n`'s hit (1 to 7) from now, its loudest `visitSwellUnder` under that visit's beat: to start `visitHitLead(n)`
   * (`coldRenders.ts`) before the beat, so its cut and silence end on it; the beat takes it away if it still sounds. Nothing where the hit
   * has no swell or its samples are not whole (skipped, never played late), after the catch, or after the scene's end.
   */
  coldVisitSwell(n: number): void;
  /**
   * A dry snap of the joints' rattle now, at `level` (0 to 1) of its loudest (`snapUnder` under the last visit's hit), heard at `pan` (-1
   * left to 1 right), `after` seconds from now (none: now): the next dry variant in turn (never the wet creak, `SNAP_WET`, which is not
   * rendered). Nothing where its samples are not whole, after the catch, or after the scene's end.
   */
  coldSnap(level: number, pan: number, after?: number): void;
  /** Her breath held (`BREATH_HELD_DB` on the breath's bus, within `BREATH_HOLD_TAU`) from now for `seconds`, then let go over its ease. */
  coldHoldBreath(seconds: number): void;
  /** Visit `n`'s hit's loudest (its own variant; the first's by default) from `seconds` into it on, as a share of its loudest (1 where its samples are not whole). */
  coldHitAfter(seconds: number, n?: number): number;
  /** The tear once, at `level` (0 to 1) of the mix's: nothing where it is not rendered, or after the sting. */
  coldTear(level: number): void;
  /**
   * The scene's whole bus held at `share` (1: whole; never deeper than the mix's duck), eased over its edge, and given back on the audio
   * clock `holdFor` seconds on (a hole's own frames: never held past them, though no screen frame comes); nothing after the sting.
   */
  coldDuck(share: number, holdFor?: number): void;
  /** The crackle once, at `level` (0 to 1) of the mix's: nothing where it is not rendered, or after the sting. */
  coldCrackle(level: number): void;
  /** The swell from now, the lull's start: where the scare plays its full variant. Nothing where it is not rendered, or after the sting. */
  coldSwell(): void;
  /**
   * The bright swell from the catch (asked as the catch begins, where the scare plays its full variant), ending where the silence begins;
   * asked a little late, it starts part way into its samples so that it still ends there. Once a catch; nothing before a catch, after the
   * silence has begun, or where it is not rendered.
   */
  coldZip(): void;
  /**
   * The roar's level, `level` (0 to 1) of the mix's, held from now: the finish's state's, until the finish's course is scheduled
   * (`coldRoarPlan`), after which only a cut (`cut`: the scare let go) is taken: the schedule is the level.
   */
  coldRoar(level: number, cut?: boolean): void;
  /** The roar's course through the finish, from the sting (s) and each level from then: scheduled on the audio clock as the roar starts. */
  coldRoarPlan(steps: readonly { readonly at: number; readonly level: number }[]): void;
  /** For a measuring tool: the audio clock, and the swell's and the roar's gains as last asked (a record made each call). */
  coldLevels(): { audio: number; swell: number; roar: number };
};

/** The scene's sound where a bus wears it, else null (a bus that is not the game's, or a stand-in). */
export function coldSoundOf<T extends object>(ambient: T): (T & ColdSoundApi) | null {
  return typeof (ambient as Partial<ColdSoundApi>).coldStart === "function" ? (ambient as T & ColdSoundApi) : null;
}

/** How far out of its front wall the bar's downpipe stands (m), and how far along it from the door, at least and at most. */
const PIPE_OUT = 0.3, PIPE_NEAREST = 2, PIPE_FURTHEST = 8;

/**
 * The gutter's place: the downpipe at the end of the bar's front nearer its door (where the unit's front ends), kept between 2 and 8 m along
 * the wall from the door, a hand's breadth out of the wall.
 */
export function gutterPlace(room: Pick<InsideRoom, "ox" | "oz" | "nx" | "nz" | "tx" | "tz" | "s0" | "s1" | "doorS">): { x: number; z: number } {
  const toS0 = room.doorS - room.s0;
  const toS1 = room.s1 - room.doorS;
  const way = toS0 <= toS1 ? -1 : 1;
  const along = Math.min(PIPE_FURTHEST, Math.max(PIPE_NEAREST, way < 0 ? toS0 : toS1));
  const s = room.doorS + way * along;
  return { x: room.ox + room.tx * s + room.nx * PIPE_OUT, z: room.oz + room.tz * s + room.nz * PIPE_OUT };
}

/** The page's gestures a browser may count as leave to start sound: any of them may be the one that is. */
const GESTURES = ["keydown", "pointerdown", "touchend"] as const;

/**
 * Lets a context run on the page's next gesture, where the browser made it suspended (a context made outside a gesture, as the scene
 * unlocks its bus at its first frame, is held so by some browsers; the engine's own click path does not resume a context it already
 * has). Every key, click and touch asks again until the context runs: a key a browser does not count (Escape, a modifier) or a resume it
 * refuses uses nothing up, and a refusal is caught. The listeners go once the context runs (seen after each ask and on its
 * `statechange`), or is closed, or when the returned call takes them away.
 */
export function resumeOnGesture(ctx: BaseAudioContext): () => void {
  const g = globalThis as { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
  if (ctx.state !== "suspended" || typeof g.addEventListener !== "function") return () => undefined;
  const c = ctx as BaseAudioContext & { resume?: () => Promise<void>; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
  let on = true;
  const off = (): void => {
    if (!on) return;
    on = false;
    for (const type of GESTURES) g.removeEventListener?.(type, ask);
    c.removeEventListener?.("statechange", check);
  };
  function check(): void {
    if (c.state !== "suspended") off();
  }
  function ask(): void {
    if (!on) return;
    let asked: Promise<void> | undefined;
    try {
      asked = c.resume?.();
    } catch {
      return;
    }
    void Promise.resolve(asked).then(check, () => undefined);
  }
  for (const type of GESTURES) g.addEventListener(type, ask);
  c.addEventListener?.("statechange", check);
  return off;
}

/**
 * The pan law: a positioned sound is mixed to mono and panned by the panner's equal-power law, which puts each ear at -3 dB at the
 * centre; this gain before it gives that back, so the mix's levels (measured with each channel at unity ahead) hold, and a sound at the
 * side carries the same power as one ahead.
 */
export const PAN_LAW = Math.SQRT2;

/** The mono downmix before a panner (`PAN_LAW`): a gain of one channel, explicitly, so a stereo render is summed before it is placed. */
function mono(ctx: BaseAudioContext, to: AudioNode): GainNode {
  const n = ctx.createGain();
  n.channelCount = 1;
  n.channelCountMode = "explicit";
  n.gain.value = PAN_LAW;
  n.connect(to);
  return n;
}

/** A buffer's length (s). */
const lengthOf = (b: AudioBuffer): number => b.length / b.sampleRate;

/** The largest magnitude of a render's samples. */
function peakOf(s: Stereo): number {
  let top = 0;
  for (const ch of [s.left, s.right]) for (let i = 0; i < ch.length; i++) top = Math.max(top, Math.abs(ch[i] as number));
  return top;
}

/** The time constant a per-frame level, pan or filter follows by (s): smooth across frames, quick to the ear. */
const FOLLOW = 0.05;
/** The swell's level follows its law by this (s): a frame's step smoothed, and the strike's last rise not lagged. */
const SWELL_EASE = 0.02;
/** Time constants in an edge that is to be 99 % there by its end. */
export const EDGE_TAUS = 4.6;
/** The most of the scare's one-shots one screen frame is levelled together (more are not played). */
const BURST_MOST = 8;
/** A held roar's source is stopped this many of the hold's time constants after its hold starts down (it is under 1 % by then). */
const HOLD_OUT = 5;
/** The breath's sprint lift and pace follow the speed by this (s). */
const BREATH_EASE = 0.3;
/** The tick of static as a visit is gone between two frames: the crackle at this share of the mix's level. */
export const LEAVE_TICK = 0.4;
/** The creak heard at the first visit: the render at its distance (`CREAK_RUNGS`' second, 110 m). */
const VISIT_CREAK = 1;
/** How many steps are kept to be cut on the sting: a step is under 0.15 s and come four a second. */
const STEP_RING = 4;

type Graph = {
  out: GainNode;
  loops: GainNode;
  steps: GainNode;
  send: GainNode;
  convolver: ConvolverNode;
  echo: GainNode;
  breath: GainNode;
  settled: GainNode;
  frightened: GainNode;
  gutter: GainNode;
  gutterPan: StereoPannerNode;
  /**
   * The finish: the roar's hold (the pause's), the drive into the shaper (where the finish's hit joins it), and the finish's level after
   * the shaper (the finish's course, the roar's and the hit's both), on the master.
   */
  roarHold: GainNode;
  finishIn: GainNode;
  roarLevel: GainNode;
  /** The roar's level into the shaper (`roarIn`), after its hold; the air's and the shriek's holds (with the roar's) and levels. */
  roarIn: GainNode;
  airHold: GainNode;
  air: GainNode;
  shriekHold: GainNode;
  shriek: GainNode;
  /** The blast held after the last run, and its fade over the black: its hold and its level into the shaper (`blast`). */
  blastHold: GainNode;
  blast: GainNode;
};

/**
 * One of the finish's layers on its course from the sting (s): it sounds from `from` to `to`, `offset` seconds into its buffer at `from`;
 * where `cut`, its hold takes it out over the join before `to` (it does not end there by itself); where `ramp`, its hold brings it in over
 * the join from `from` (it starts part way into its samples).
 */
type FinishLayer = { buf: AudioBuffer; hold: GainNode; from: number; to: number; offset: number; cut: boolean; ramp: boolean };

type Creak = { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; mono: GainNode; pan: StereoPannerNode; x: number; z: number; trim: number };

export const coldSound: SoundGame<ColdSoundApi> = () => {
  const mix: ColdMix = { ...COLD_MIX };
  let host: SoundHost | null = null;
  let wanted = false;
  let g: Graph | null = null;
  let unhookResume: () => void = () => undefined;
  // The samples, as each job makes them.
  let echoIR: AudioBuffer | null = null;
  /** By weight (the walk's, the sprint's), foot and variant. */
  let steps: (AudioBuffer[][] | null)[] = [null, null];
  let breaths: { settled: AudioBuffer | null; frightened: AudioBuffer | null } = { settled: null, frightened: null };
  let gutterBuf: AudioBuffer | null = null;
  let creaks: (AudioBuffer | null)[] = CREAK_RUNGS.map(() => null);
  let hitBuf: AudioBuffer | null = null;
  let tearBuf: AudioBuffer | null = null;
  let crackleBuf: AudioBuffer | null = null;
  let swellBuf: AudioBuffer | null = null;
  let roarBuf: AudioBuffer | null = null;
  let zipBuf: AudioBuffer | null = null;
  let crackBuf: AudioBuffer | null = null;
  let airBuf: AudioBuffer | null = null;
  let shriekBuf: AudioBuffer | null = null;
  let blastBuf: AudioBuffer | null = null;
  /** The visits' hit and the snaps, each with its samples' peak; the visit last struck, and the snap to play next. */
  /** Each visit's hit (by visit, from 1: index 0), each with its peak, as its job makes it. */
  let visitHitBufs: ({ buf: AudioBuffer; peak: number; samples: Stereo } | null)[] = [null, null, null, null, null, null, null];
  /** Each visit's swell (none where the hit has none: `false`), with its peak; and the one sounding, to be taken away by its beat. */
  let visitSwellBufs: ({ buf: AudioBuffer; peak: number } | false | null)[] = [null, null, null, null, null, null, null];
  let swelling: (AudioBufferSourceNode & { gainNode: GainNode }) | null = null;
  /** Until when her breath is held (audio clock). */
  let breathHeldUntil = Number.NEGATIVE_INFINITY;
  let snapBufs: { buf: AudioBuffer; peak: number }[] | null = null;
  let visitAt = 1;
  let snapNext = 0;
  /** The job under way, a slice a call (none between jobs). */
  let making: { job: ColdJob; slices: Slices<void> } | null = null;
  // What plays.
  const loopSources: AudioBufferSourceNode[] = [];
  let gutterSrc: AudioBufferSourceNode | null = null;
  let gutterAt: { x: number; z: number } | null = null;
  let creak: Creak | null = null;
  /** The swell: its source and level, its clock (s of play since the lull) and the catch's time on it. */
  let swell: { src: AudioBufferSourceNode; gain: GainNode; t: number; caught: number | null; last: number } | null = null;
  /**
   * The roar, and with it the air and the shriek where the full finish plays, and the blast held after them and faded over the black
   * (`layers`, each on its own course from the sting); their sources while they sound (none while held in a pause; the roar's first), where
   * the finish's course was (`offset`, s from the sting) at `at` on the audio clock, and where they were held; `end`, the last layer's
   * end. The finish's level is `asked`, `trim` the calm variant's.
   */
  let roar: { srcs: AudioBufferSourceNode[]; layers: FinishLayer[]; offset: number; at: number; held: boolean; fading: AudioBufferSourceNode[]; fadesBy: number; end: number } | null = null;
  let roarAsked = 0;
  let roarTrim = 1;
  /** Whether the sting came with no finish: the hit alone through the shaper, its level whole after it. */
  let bare = false;
  /** The finish's course of the roar's level, as the scare told it at the sting (null before, and after a cut). */
  let roarPlan: { at: number; level: number }[] | null = null;
  /** The share the duck holds the bus at (1: whole), and until when on the audio clock. */
  let ducked = 1;
  let duckUntil = Number.POSITIVE_INFINITY;
  /** Until when the one-shots started under a hole sound (audio clock), and the hole's depth then: the hole holds until they end. */
  let holeUntil = 0;
  let holeDepth = 1;
  /** The sting as the catch times it, on the audio clock (null before the catch), and the silence before it, from the catch's swell's end. */
  let stingAt: number | null = null;
  let silenceAt = Number.POSITIVE_INFINITY;
  /** The depth the silence was last scheduled at (a hole deeper than it, run on into it, is held at its own). */
  let silenceInto = 1;
  /** Whether the bright swell has been asked for at this catch, and it while it sounds (to be stopped on a way out). */
  let zipped = false;
  let zipSrc: { src: AudioBufferSourceNode; gain: GainNode; ends: number } | null = null;
  /** The peaks of the tear's and the crackle's samples, for the burst's ceiling. */
  let tearPeak = 0, cracklePeak = 0;
  /** The scare's one-shots started together (one screen frame's), levelled under the burst's ceiling: made once, reused. */
  let burstAt = Number.NaN;
  let burstN = 0;
  const burstGains: (GainNode | null)[] = new Array<GainNode | null>(BURST_MOST).fill(null);
  const burstLevels = new Float64Array(BURST_MOST);
  const burstPeaks = new Float64Array(BURST_MOST);
  const ring: { src: AudioBufferSourceNode | null; ends: number }[] = Array.from({ length: STEP_RING }, () => ({ src: null, ends: 0 }));
  let ringAt = 0;
  // The scene's state.
  const stride = createStride();
  let px = 0, pz = 0, yaw = 0;
  let held = false;
  let ended = false;
  let frightAt: number | null = null;
  let lullAt: number | null = null;
  /** The world's share and low-pass as last asked of the bus's muffle (NaN before the scene's first frame asks). */
  let worldShare = Number.NaN;
  let worldHz = Number.NaN;
  /** The last value written to each per-frame parameter, so a frame writes only what changed. */
  const last = new Float64Array(10).fill(Number.NaN);
  const S_SETTLED = 0, S_FRIGHT = 1, S_BREATH = 2, S_RATE = 3, S_GUTTER = 4, S_GUTTER_PAN = 5, S_CREAK = 6, S_CREAK_HZ = 7, S_CREAK_PAN = 8, S_SWELL = 9;

  /** Writes a per-frame parameter only when it has moved more than `step` since it was last written. */
  const follow = (slot: number, p: AudioParam, v: number, now: number, tau: number, step = 1e-5): void => {
    const was = last[slot] as number;
    // Silence is always written: a small step must not leave a sound a hair above it.
    if (Math.abs(v - was) < step && !(v === 0 && was !== 0)) return;
    last[slot] = v;
    p.setTargetAtTime(v, now, tau);
  };

  const build = (h: SoundHost): Graph => {
    const ctx = h.ctx;
    const gain = (v: number, to: AudioNode): GainNode => {
      const n = ctx.createGain();
      n.gain.value = v;
      n.connect(to);
      return n;
    };
    const out = gain(1, h.scene);
    // Held down until the scene is played (under the opening's cover, it is not).
    const loops = gain(0, out);
    const stepsBus = gain(dbGain(mix.steps), out);
    const send = ctx.createGain();
    send.channelCount = 1;
    send.channelCountMode = "explicit";
    send.gain.value = 1;
    stepsBus.connect(send);
    const convolver = ctx.createConvolver();
    // Before any buffer: a browser rescales the response of a normalised convolver.
    convolver.normalize = false;
    send.connect(convolver);
    const echo = gain(dbGain(mix.echo), out);
    convolver.connect(echo);
    const breath = gain(1, loops);
    const settled = gain(dbGain(mix.breathSettled), breath);
    const frightened = gain(0, breath);
    const gutterPan = ctx.createStereoPanner();
    gutterPan.connect(loops);
    const gutter = gain(0, mono(ctx, gutterPan));
    // The finish, on the master (so under the page's volume and mute): the shaper's curve made once, here.
    const roarLevel = gain(0, h.master);
    const shaper = ctx.createWaveShaper();
    shaper.curve = finishCurve();
    shaper.oversample = "none";
    shaper.connect(roarLevel);
    const finishIn = gain(dbGain(mix.finishDrive) / FINISH_SPAN, shaper);
    const roarIn = gain(dbGain(mix.roarIn), finishIn);
    const roarHold = gain(1, roarIn);
    const air = gain(dbGain(mix.air), finishIn);
    const airHold = gain(1, air);
    const shriek = gain(dbGain(mix.shriek), finishIn);
    const shriekHold = gain(1, shriek);
    const blast = gain(dbGain(mix.blast), finishIn);
    const blastHold = gain(1, blast);
    unhookResume = resumeOnGesture(ctx);
    return { out, loops, steps: stepsBus, send, convolver, echo, breath, settled, frightened, gutter, gutterPan, roarHold, finishIn, roarLevel, roarIn, airHold, air, shriekHold, shriek, blastHold, blast };
  };

  const loopOn = (buffer: AudioBuffer, to: AudioNode): AudioBufferSourceNode => {
    const ctx = (host as SoundHost).ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(to);
    src.start();
    loopSources.push(src);
    return src;
  };

  const startGutter = (): void => {
    if (g === null || gutterBuf === null || gutterAt === null || gutterSrc !== null || ended) return;
    gutterSrc = loopOn(gutterBuf, g.gutter);
  };

  /**
   * A job as work: its samples (handed over, rendered in the scene's render worker, or rendered here), made into buffers, and what it
   * starts started (the loops), once all of it is done.
   */
  const render = function* (h: SoundHost, job: ColdJob, given?: readonly Stereo[]): Work<void> {
    const ctx = h.ctx;
    const samples = given ?? (yield* renderWork({ kind: "scene", job }, ctx.sampleRate));
    const made: AudioBuffer[] = [];
    for (const s of samples) made.push(yield* bufferWork(ctx, s));
    const one = made[0] as AudioBuffer;
    switch (job) {
      case "echo":
        echoIR = one;
        (g as Graph).convolver.buffer = one;
        return;
      case "stepsWalk":
      case "stepsSprint":
        // The left foot's variants, then the right's.
        steps[job === "stepsWalk" ? 0 : 1] = [made.slice(0, STEP_VARIANTS), made.slice(STEP_VARIANTS, 2 * STEP_VARIANTS)];
        return;
      case "breathSettled":
        breaths.settled = one;
        if (!ended) loopOn(one, (g as Graph).settled);
        return;
      case "breathFrightened":
        breaths.frightened = one;
        if (!ended) loopOn(one, (g as Graph).frightened);
        return;
      case "gutter":
        gutterBuf = one;
        startGutter();
        return;
      case "hit":
        hitBuf = one;
        return;
      case "tear":
        tearPeak = peakOf(samples[0] as Stereo);
        tearBuf = one;
        return;
      case "crackle":
        cracklePeak = peakOf(samples[0] as Stereo);
        crackleBuf = one;
        return;
      case "swell":
        swellBuf = one;
        return;
      case "roar":
        roarBuf = one;
        return;
      case "zip":
        zipBuf = one;
        return;
      case "crack":
        crackBuf = one;
        return;
      case "air":
        airBuf = one;
        return;
      case "shriek":
        shriekBuf = one;
        return;
      case "blast":
        blastBuf = one;
        return;
      case "snap":
        snapBufs = made.map((buf, k) => ({ buf, peak: peakOf(samples[k] as Stereo) }));
        return;
      default:
        if (job.startsWith("visitHit")) visitHitBufs[Number(job.slice(8)) - 1] = { buf: one, peak: peakOf(samples[0] as Stereo), samples: samples[0] as Stereo };
        else if (job.startsWith("visitSwell")) visitSwellBufs[Number(job.slice(10)) - 1] = made.length === 0 ? false : { buf: one, peak: peakOf(samples[0] as Stereo) };
        else creaks[Number(job.slice(5))] = one;
    }
  };

  const ready = (job: ColdJob): boolean => {
    switch (job) {
      case "echo":
        return echoIR !== null;
      case "stepsWalk":
        return steps[0] !== null;
      case "stepsSprint":
        return steps[1] !== null;
      case "breathSettled":
        return breaths.settled !== null;
      case "breathFrightened":
        return breaths.frightened !== null;
      case "gutter":
        return gutterBuf !== null;
      case "hit":
        return hitBuf !== null;
      case "tear":
        return tearBuf !== null;
      case "crackle":
        return crackleBuf !== null;
      case "swell":
        return swellBuf !== null;
      case "roar":
        return roarBuf !== null;
      case "zip":
        return zipBuf !== null;
      case "crack":
        return crackBuf !== null;
      case "air":
        return airBuf !== null;
      case "shriek":
        return shriekBuf !== null;
      case "blast":
        return blastBuf !== null;
      case "snap":
        return snapBufs !== null;
      default:
        if (job.startsWith("visitHit")) return visitHitBufs[Number(job.slice(8)) - 1] !== null;
        if (job.startsWith("visitSwell")) return visitSwellBufs[Number(job.slice(10)) - 1] !== null;
        return creaks[Number(job.slice(5))] !== null;
    }
  };

  const playStep = (cue: StepCue, now: number): void => {
    const set = steps[cue.weight >= 0.5 ? 1 : 0] ?? steps[0] ?? steps[1];
    const buffer = set?.[cue.foot]?.[cue.variant];
    if (buffer === undefined || g === null) return;
    const src = (host as SoundHost).ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(g.steps);
    src.start();
    const slot = ring[ringAt] as { src: AudioBufferSourceNode | null; ends: number };
    slot.src = src;
    slot.ends = now + buffer.length / buffer.sampleRate;
    ringAt = (ringAt + 1) % STEP_RING;
  };

  /** The creak's level, darkness and side for where it stands from the player now. */
  const placeCreak = (c: Creak, now: number, at: boolean): void => {
    const dx = c.x - px;
    const dz = c.z - pz;
    const d = Math.hypot(dx, dz);
    const level = dbGain(creakDb(d, mix) + c.trim);
    const cutoff = creakCutoff(d, mix);
    const pan = bearingPan(dx, dz, yaw);
    if (at) {
      c.gain.gain.setValueAtTime(level, now);
      c.filter.frequency.setValueAtTime(cutoff, now);
      c.pan.pan.setValueAtTime(pan, now);
      last[S_CREAK] = level;
      last[S_CREAK_HZ] = cutoff;
      last[S_CREAK_PAN] = pan;
    } else {
      // Only what has moved: a level by a thousandth of itself, the low-pass by a hertz, the side by a thousandth.
      follow(S_CREAK, c.gain.gain, level, now, FOLLOW, level * 1e-3);
      follow(S_CREAK_HZ, c.filter.frequency, cutoff, now, FOLLOW, 1);
      follow(S_CREAK_PAN, c.pan.pan, pan, now, FOLLOW, 1e-3);
    }
  };

  const cutCreak = (now: number, seconds: number): void => {
    const c = creak;
    if (c === null) return;
    creak = null;
    c.gain.gain.cancelScheduledValues(now);
    c.gain.gain.setTargetAtTime(0, now, seconds / 4);
    c.src.stop(now + seconds);
  };

  const playCreak = (i: number, x: number, z: number, trim: number): void => {
    const buffer = creaks[i];
    // None after the catch: the silence before the sting holds nothing new.
    if (buffer === null || buffer === undefined || g === null || host === null || ended || stingAt !== null) return;
    const ctx = host.ctx;
    const now = ctx.currentTime;
    cutCreak(now, mix.creakCut);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = Math.SQRT1_2;
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.connect(g.out);
    const down = mono(ctx, pan);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(down);
    const c: Creak = { src, filter, gain, mono: down, pan, x, z, trim };
    placeCreak(c, now, true);
    src.onended = () => {
      if (creak === c) creak = null;
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
      down.disconnect();
      pan.disconnect();
    };
    src.start();
    creak = c;
  };

  /** A buffer once from `at`, at a level, into `to`; let go when it ends (and `after` with it: nodes of its own after its level). */
  const oneShot = (buffer: AudioBuffer, level: number, to: AudioNode, at: number, after?: () => void): AudioBufferSourceNode & { gainNode: GainNode } => {
    const ctx = (host as SoundHost).ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(gain);
    gain.connect(to);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      after?.();
    };
    src.start(at);
    return Object.assign(src, { gainNode: gain });
  };

  /** Everything of the scene's that plays, stopped by `at`. */
  const stopAll = (at: number): void => {
    for (const src of loopSources) src.stop(at);
    loopSources.length = 0;
    gutterSrc = null;
    if (creak !== null) {
      creak.src.stop(at);
      creak = null;
    }
    const now = (host as SoundHost).ctx.currentTime;
    for (const slot of ring) {
      if (slot.src !== null && slot.ends > now) slot.src.stop(at);
      slot.src = null;
    }
    if (swell !== null) {
      swell.src.stop(at);
      swell = null;
    }
  };

  /**
   * The finish's level after its shaper for a level of its course: never over whole (the course's 0 to 1, `roar` a cut, calm's a cut),
   * so nothing after the shaper can raise it over the curve's ceiling.
   */
  const finishLevel = (level: number): number => Math.min(1, Math.max(0, level)) * Math.min(1, dbGain(mix.roar)) * Math.min(1, roarTrim);
  /** The roar's level as the finish asks it, times the mix's and the calm variant's, eased over the mix's edge. */
  const writeRoar = (now: number): void => {
    if (g === null) return;
    g.roarLevel.gain.setTargetAtTime(finishLevel(roarAsked), now, mix.roarEdge / EDGE_TAUS);
  };
  /** The plan's level at `o` seconds into the finish. */
  const planAt = (o: number): number => {
    let level = 0;
    for (const step of roarPlan as { at: number; level: number }[]) if (step.at <= o + 1e-9) level = step.level;
    return level;
  };
  /**
   * The roar's level on the audio clock from now, the finish's offset 0 at `base`: the level it has now, and each later step of the plan
   * at its own time, each eased over the roar's edge. Nothing waits on a screen frame.
   */
  const scheduleRoar = (now: number, base: number): void => {
    if (g === null || roarPlan === null) return;
    const p = g.roarLevel.gain;
    const tau = mix.roarEdge / EDGE_TAUS;
    const o = Math.max(0, now - base);
    p.cancelScheduledValues(now);
    // Before or at the finish's start it is set whole at once, not eased: nothing reaches the shaper before the hit and the crack, and
    // the curve maps nothing to nothing, so the hit's first sample is under the finish's whole level.
    if (now <= base) p.setValueAtTime(finishLevel(planAt(0)), now);
    else p.setTargetAtTime(finishLevel(planAt(o)), now, tau);
    for (const step of roarPlan) if (step.at > o + 1e-9) p.setTargetAtTime(finishLevel(step.level), base + step.at, tau);
    // Nothing of the finish after its last layer's end (the blast's fade, to exact silence on the card's beat): its level cut there.
    if (roar !== null && roar.end > o) p.setTargetAtTime(0, base + roar.end, tau);
  };
  /** The roar's level held where its plan has it at `o` (a pause): nothing of the schedule left after now. */
  const holdPlan = (now: number, o: number): void => {
    if (g === null || roarPlan === null) return;
    const p = g.roarLevel.gain;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(finishLevel(planAt(o)), now, mix.roarEdge / EDGE_TAUS);
  };
  /**
   * The finish's layers from `offset` (s of its course) on, now: each that is not over started where its course has it (later, where it is
   * still to come; part way into its samples, where it has begun), under its hold; and its hold's join scheduled where it comes in part way
   * (`ramp`) or is cut (`cut`), over `BLAST_JOIN`, so a layer handing on to the next does so with no gap and no click.
   */
  const sounding = (r: NonNullable<typeof roar>, offset: number, now: number): void => {
    const ctx = (host as SoundHost).ctx;
    r.srcs.length = 0;
    for (const l of r.layers) {
      if (l.to <= offset + 1e-9) continue;
      const src = ctx.createBufferSource();
      src.buffer = l.buf;
      src.connect(l.hold);
      src.onended = () => src.disconnect();
      const starts = now + Math.max(0, l.from - offset);
      src.start(starts, l.offset + Math.max(0, offset - l.from));
      const h = l.hold.gain;
      if (l.ramp && l.from >= offset) {
        h.setValueAtTime(0, starts);
        h.linearRampToValueAtTime(1, starts + BLAST_JOIN);
      }
      if (l.cut) {
        const ends = now + (l.to - offset);
        if (l.to - BLAST_JOIN > offset) h.setValueAtTime(1, ends - BLAST_JOIN);
        h.linearRampToValueAtTime(0, ends);
        src.stop(ends);
      }
      r.srcs.push(src);
    }
    r.offset = offset;
    r.at = now;
  };
  /**
   * The finish's layers for a finish whose section ends `end` seconds after the sting (its held black's start): the roar (the air and the
   * shriek with it, where the full finish plays) to its own end or the finish's, whichever is first (cut there over the join where it is
   * the finish's); and the blast from the join before that, its fade beginning on the finish's end (part way into it, where the finish
   * leaves it less than its held stretch: the calm still's end), to its own end on the card's beat.
   */
  const layersOf = (end: number, highs: boolean): FinishLayer[] => {
    const graph = g as Graph;
    const out: FinishLayer[] = [];
    const run = roarBuf === null ? end : Math.min(end, lengthOf(roarBuf));
    const add = (buf: AudioBuffer | null, hold: GainNode): void => {
      if (buf !== null) out.push({ buf, hold, from: 0, to: Math.min(run, lengthOf(buf)), offset: 0, cut: run < lengthOf(buf) - 1e-9, ramp: false });
    };
    add(roarBuf, graph.roarHold);
    if (highs) {
      add(airBuf, graph.airHold);
      add(shriekBuf, graph.shriekHold);
    }
    if (blastBuf !== null) {
      const from = Math.max(run - BLAST_JOIN, end - BLAST_FADES_AT);
      // (Under a nanosecond is none: the finish that leaves it its whole held stretch starts it from its start.)
      const into = BLAST_FADES_AT - (end - from), offset = into > 1e-9 ? into : 0;
      out.push({ buf: blastBuf, hold: graph.blastHold, from, to: from + lengthOf(blastBuf) - offset, offset, cut: false, ramp: offset > 0 });
    }
    return out;
  };
  /** The roar's hold, and the air's and the shriek's, eased to `level` from now over `tau`. */
  const holdsTo = (level: number, now: number, tau: number, cancel = false): void => {
    const graph = g as Graph;
    for (const h of [graph.roarHold, graph.airHold, graph.shriekHold, graph.blastHold]) {
      if (cancel) h.gain.cancelScheduledValues(now);
      h.gain.setTargetAtTime(level, now, tau);
    }
  };
  /** The roar held (a pause), or sounding again from where it was held (play), within the loops' hold time: the air and the shriek with it. */
  const holdRoar = (playing: boolean, now: number): void => {
    const r = roar;
    if (r === null || g === null || roarBuf === null) return;
    const length = r.end;
    // Its samples run out: let go, so a pause after it leaves its hold whole.
    if (r.srcs.length > 0 && r.offset + (now - r.at) >= length) {
      roar = null;
      return;
    }
    if (!playing && !r.held) {
      r.held = true;
      if (r.srcs.length > 0) {
        // Never a negative place: a roar whose start is still to come (a sting a little early) is held from its start.
        r.offset += Math.max(0, now - r.at);
        holdPlan(now, r.offset);
        // Nothing of the layers' joins left to come while it is held: they are scheduled again with play.
        holdsTo(0, now, mix.hold, true);
        for (const src of r.srcs) src.stop(now + HOLD_OUT * mix.hold);
        r.fading = [...r.srcs];
        r.fadesBy = now + HOLD_OUT * mix.hold;
        r.srcs.length = 0;
      }
    } else if (playing && r.held) {
      r.held = false;
      // Play within the hold's time: the held sources, still going down, stopped now (their holds at their lowest), so two never sound.
      if (now < r.fadesBy) for (const src of r.fading) src.stop(now);
      r.fading = [];
      if (r.offset < length) {
        holdsTo(1, now, mix.hold, true);
        sounding(r, r.offset, now);
        // The rest of its course from where the picture's clock is.
        scheduleRoar(now, now - r.offset);
      } else roar = null;
    }
  };
  /** The roar (and the air and the shriek) stopped by a way out: their holds down over the roar's edge, their sources after it. */
  const stopRoar = (now: number): void => {
    const r = roar;
    roar = null;
    if (r === null || g === null) return;
    holdsTo(0, now, mix.roarEdge / EDGE_TAUS, true);
    for (const src of r.srcs) src.stop(now + 2 * mix.roarEdge);
  };
  /** The bus's whole scene, which the duck holds: the engine's gain beside the world. */
  const sceneGain = (h: SoundHost): AudioParam | null => {
    const node = h.scene as Partial<GainNode>;
    return node.gain ?? null;
  };
  /**
   * The bus's whole scene, written from now: the duck's share (eased over its edge) and its giving back at the end of its frames; and,
   * once the catch has timed the sting, the silence: down to `silence` from the catch's swell's end, reached within `silenceEdge` (a time
   * constant of a 4.6th of it), and held to the sting. Every write rewrites all of it, so a duck never undoes the silence, and from the
   * silence's start nothing is written over its depth.
   */
  const sceneTo = (now: number): void => {
    const p = host === null ? null : sceneGain(host);
    if (p === null) return;
    p.cancelScheduledValues(now);
    const depth = dbGain(mix.silence);
    const silenceTau = mix.silenceEdge / EDGE_TAUS;
    if (now >= silenceAt) {
      p.setTargetAtTime(Math.min(depth, silenceInto), now, silenceTau);
      return;
    }
    const edge = mix.duckEdge / EDGE_TAUS;
    const ducking = ducked < 1 && now < duckUntil;
    // A hole that runs on into the silence holds its own depth into it where that is deeper: the silence never raises it.
    let into = depth;
    if (ducking || now < holeUntil) {
      // The hole: held for its frames and for the sounds started in it, whichever ends later; given back on the audio clock then, but
      // only where that comes two edges or more before the silence: past it, the silence takes it on.
      const floor = Math.max(ducking ? Math.min(ducked, holeDepth) : holeDepth, dbGain(mix.duck));
      p.setTargetAtTime(floor, now, edge);
      const back = Math.max(ducking ? duckUntil : 0, holeUntil, now + 2 * mix.duckEdge);
      if (back + 2 * mix.duckEdge <= silenceAt) p.setTargetAtTime(1, back, edge);
      else into = Math.min(depth, floor);
    } else if (now + 2 * mix.duckEdge <= silenceAt) p.setTargetAtTime(1, now, edge);
    // (Within two edges of the silence, nothing: the floor already written holds into it.)
    if (stingAt !== null) {
      silenceInto = into;
      p.setTargetAtTime(into, silenceAt, silenceTau);
    }
  };
  const duckTo = (share: number, now: number, holdFor = Number.POSITIVE_INFINITY): void => {
    ducked = share;
    duckUntil = share < 1 ? now + holdFor : Number.POSITIVE_INFINITY;
    if (share < 1 && !(now < holeUntil)) holeDepth = share;
    sceneTo(now);
  };
  /** When a one-shot of the scene's own bus starts: now, or once a duck's edge is down where one holds the bus. */
  const startOf = (now: number): number => (ducked < 1 && now < duckUntil ? now + mix.duckEdge : now);
  /**
   * A one-shot of the scare's (a tear, a crackle) at `at`: those started at the same moment (one screen frame's) are levelled together
   * so their peaks' sum stays under the mix's `burst`; past `BURST_MOST` of them, no more.
   */
  const burstShot = (buffer: AudioBuffer, peak: number, level: number, at: number): void => {
    if (at !== burstAt) {
      burstAt = at;
      burstN = 0;
    }
    if (burstN >= BURST_MOST) return;
    const src = oneShot(buffer, level, (g as Graph).out, at);
    // Started on a ducked frame (the sound the hole was made for): the hole holds until it ends. A sound started in a hole's tail
    // alone (no duck asking) plays under the tail and does not extend it.
    const now = (host as SoundHost).ctx.currentTime;
    if (ducked < 1 && now < duckUntil) {
      if (ducked < 1 && now < duckUntil) holeDepth = Math.min(holeDepth < 1 && now < holeUntil ? holeDepth : 1, ducked);
      holeUntil = Math.max(holeUntil, at + buffer.length / buffer.sampleRate);
      sceneTo(now);
    }
    burstGains[burstN] = src.gainNode;
    burstLevels[burstN] = level;
    burstPeaks[burstN] = level * peak;
    burstN++;
    let sum = 0;
    for (let i = 0; i < burstN; i++) sum += burstPeaks[i] as number;
    const k = sum > 0 ? Math.min(1, dbGain(mix.burst) / sum) : 1;
    for (let i = 0; i < burstN; i++) (burstGains[i] as GainNode).gain.value = (burstLevels[i] as number) * k;
  };
  /** The bright swell taken away over the roar's edge and stopped after it, where it still sounds (a way out: no click). */
  const fadeZip = (now: number): void => {
    const z = zipSrc;
    zipSrc = null;
    if (z === null || now >= z.ends) return;
    z.gain.gain.cancelScheduledValues(now);
    z.gain.gain.setTargetAtTime(0, now, mix.roarEdge / EDGE_TAUS);
    z.src.stop(now + 2 * mix.roarEdge);
  };
  /** The swell taken away over the roar's edge and stopped after it (a way out: no click). */
  const fadeSwell = (now: number): void => {
    const sw = swell;
    swell = null;
    if (sw === null) return;
    sw.gain.gain.cancelScheduledValues(now);
    sw.gain.gain.setTargetAtTime(0, now, mix.roarEdge / EDGE_TAUS);
    sw.src.stop(now + 2 * mix.roarEdge);
  };

  /** The hit of visit `n` now (see `coldVisitHit`). */
  const visitHit = (n: number): void => {
    visitAt = Math.min(7, Math.max(1, Math.round(n)));
    // None before its samples are whole (skipped, not kept for later), none after the catch or the end.
    const h = visitHitBufs[visitAt - 1] ?? null;
    if (g === null || host === null || ended || stingAt !== null || h === null) return;
    const now = host.ctx.currentTime;
    // A swell still sounding (a beat early: no turn, or the swell late) taken away at once, over its edge: the beat is the jump.
    const sw = swelling;
    swelling = null;
    if (sw !== null) {
      sw.gainNode.gain.cancelScheduledValues(now);
      sw.gainNode.gain.setTargetAtTime(0, now, mix.roarEdge / EDGE_TAUS);
      sw.stop(now + mix.roarEdge);
    }
    // The visit's own variant.
    oneShot(h.buf, dbGain(visitHitDb(visitAt, mix)) / Math.max(h.peak, 1e-9), g.out, now);
  };

  /** The swell before visit `n`'s hit now (see `coldVisitSwell`). */
  const visitSwell = (n: number): void => {
    const v = Math.min(7, Math.max(1, Math.round(n)));
    const s = visitSwellBufs[v - 1];
    if (g === null || host === null || ended || stingAt !== null || s === null || s === undefined || s === false) return;
    const src = oneShot(s.buf, dbGain(visitHitDb(v, mix) + mix.visitSwellUnder) / Math.max(s.peak, 1e-9), g.out, host.ctx.currentTime, () => {
      if (swelling === src) swelling = null;
    });
    swelling = src;
  };

  const forget = (): void => {
    making = null;
    echoIR = null;
    steps = [null, null];
    breaths = { settled: null, frightened: null };
    gutterBuf = null;
    creaks = CREAK_RUNGS.map(() => null);
    hitBuf = null;
    tearBuf = null;
    crackleBuf = null;
    swellBuf = null;
    roarBuf = null;
    zipBuf = null;
    crackBuf = null;
    airBuf = null;
    shriekBuf = null;
    blastBuf = null;
    visitHitBufs = visitHitBufs.map(() => null);
    visitSwellBufs = visitSwellBufs.map(() => null);
    swelling = null;
    snapBufs = null;
  };

  return {
    side: {
      unlocked(h) {
        host = h;
        if (wanted) g = build(h);
      },
      disposed() {
        if (g !== null && host !== null) {
          const now = host.ctx.currentTime;
          fadeSwell(now);
          fadeZip(now);
          stopAll(now);
          stopRoar(now);
          if (!ended) {
            stingAt = null;
            silenceAt = Number.POSITIVE_INFINITY;
            holeUntil = 0;
            duckTo(1, now);
          }
        }
        unhookResume();
        unhookResume = () => undefined;
        forget();
        g = null;
        host = null;
      },
    },
    api: {
      coldStart() {
        wanted = true;
        if (host !== null && g === null) g = build(host);
      },
      coldUnlocked: () => g !== null,
      coldPrepare(job, given) {
        if (g === null || host === null || ready(job)) return false;
        if (making?.job !== job) making = { job, slices: slices(render(host, job, given)) };
        if (!making.slices.step()) return "again";
        making = null;
        return true;
      },
      coldReady: (job) => g !== null && ready(job),
      coldRate: () => (g === null || host === null ? null : host.ctx.sampleRate),
      coldGutterAt(x, z) {
        gutterAt = { x, z };
        startGutter();
      },
      coldFrame(feed) {
        if (g === null || host === null) return;
        const now = host.ctx.currentTime;
        holdRoar(feed.playing, now);
        if (ended) return;
        if (feed.playing !== held) {
          held = feed.playing;
          g.loops.gain.setTargetAtTime(held ? 1 : 0, now, mix.hold);
        }
        // The world's beds where the scene stands them (lower and duller), and in the lull its drop under that: the one ask of the
        // muffle, made only when either moves.
        let lull = 1;
        if (lullAt !== null) {
          const u = (now - lullAt) / mix.lullFade;
          const drop = dbGain(mix.lullDrop);
          lull = u >= 1 ? drop : 1 + (drop - 1) * Math.max(0, u);
        }
        const share = mix.worldShare * lull;
        if (share !== worldShare || mix.worldLowpassHz !== worldHz) {
          worldShare = share;
          worldHz = mix.worldLowpassHz;
          host.muffle(worldHz, worldShare);
        }
        const cue = stride.step(feed.dt, feed.x, feed.z, feed.grounded, feed.playing, mix);
        px = feed.x;
        pz = feed.z;
        yaw = feed.yaw;
        if (cue !== null) playStep(cue, now);
        // A creak still ringing is cut at the silence (scheduled at the catch): not placed again from there.
        if (creak !== null && now < silenceAt) placeCreak(creak, now, false);
        // The swell: its level from the lull's clock, which runs only while the scene is played.
        // Its clock is the audio clock's while played (the picture's build runs on time played too), so a stall's time is counted.
        // From the silence on it is cut (scheduled at the catch), and nothing writes it again.
        if (swell !== null) {
          if (feed.playing) swell.t += now - swell.last;
          swell.last = now;
          if (now < silenceAt) follow(S_SWELL, swell.gain.gain, swellLevel(swell.t, swell.caught, mix), now, SWELL_EASE);
        }
        if (gutterAt !== null) {
          const dx = gutterAt.x - px;
          const dz = gutterAt.z - pz;
          const level = gutterLevel(Math.hypot(dx, dz), mix);
          follow(S_GUTTER, g.gutter.gain, level, now, FOLLOW);
          // Out of hearing, its side is left as it was.
          if (level > 0) follow(S_GUTTER_PAN, g.gutterPan.pan, bearingPan(dx, dz, yaw), now, FOLLOW, 1e-3);
        }
        // The breath: settled giving way to frightened from the first visit, for good, equal-power; a little up at a sprint.
        const u = frightAt === null ? 0 : Math.min(1, Math.max(0, (now - frightAt) / mix.breathFade));
        follow(S_SETTLED, g.settled.gain, Math.cos((Math.PI / 2) * u) * dbGain(mix.breathSettled), now, FOLLOW);
        follow(S_FRIGHT, g.frightened.gain, Math.sin((Math.PI / 2) * u) * dbGain(mix.breathFrightened), now, FOLLOW);
        const w = stepWeight(stride.speed);
        // Held while she is struck and speaks; let go over its ease.
        const holding = now < breathHeldUntil;
        follow(S_BREATH, g.breath.gain, dbGain(mix.breathSprint * w + (holding ? BREATH_HELD_DB : 0)), now, holding ? BREATH_HOLD_TAU : BREATH_EASE);
        const rate = 1 + (mix.breathPace - 1) * w;
        if (!(Math.abs(rate - (last[S_RATE] as number)) < 1e-5)) {
          last[S_RATE] = rate;
          for (const src of loopSources) if (src !== gutterSrc) src.playbackRate.setTargetAtTime(rate, now, BREATH_EASE);
        }
      },
      coldBeat(beat) {
        if (g === null || host === null || ended) return;
        const now = host.ctx.currentTime;
        switch (beat.kind) {
          case "visit":
            frightAt ??= now;
            if (beat.n === 1) playCreak(VISIT_CREAK, beat.x, beat.z, 0);
            return;
          case "hit":
            visitHit(beat.n);
            return;
          case "leave":
            // Gone between two frames, with a tick of static.
            if (beat.how === "cut" && crackleBuf !== null && stingAt === null) burstShot(crackleBuf, cracklePeak, LEAVE_TICK * dbGain(mix.crackle), startOf(now));
            return;
          case "lull": {
            lullAt = now;
            const p = g.send.gain;
            p.cancelScheduledValues(now);
            p.setValueAtTime(1, now);
            p.linearRampToValueAtTime(0, now + mix.lullFade);
            return;
          }
          case "catch": {
            if (swell !== null) swell.caught ??= swell.t + (held ? now - swell.last : 0);
            // The sting's time on the audio clock, and the silence before it from the catch's swell's end.
            stingAt = now + CATCH_STRIKE_MS / 1000;
            silenceAt = now + CATCH_SWELL_MS / 1000;
            zipped = false;
            sceneTo(now);
            // The low swell at its peak cut at the silence on its own (so the sting's sum is free of it); the motif's top chord is cut by
            // its own cue (`coldCues.ts`). No riser: the bright swell (`coldZip`) is the riser now.
            swell?.gain.gain.setTargetAtTime(0, silenceAt, mix.silenceEdge / EDGE_TAUS);
            // A creak still ringing is cut there too, on its own (its tail would be the loudest thing in the silence).
            if (creak !== null) {
              creak.gain.gain.setTargetAtTime(0, silenceAt, mix.silenceEdge / EDGE_TAUS);
              creak.src.stop(silenceAt + 2 * mix.silenceEdge);
            }
            return;
          }
          case "sting": {
            ended = true;
            const out = g.out.gain;
            out.cancelScheduledValues(now);
            out.setValueAtTime(out.value, now);
            out.linearRampToValueAtTime(0, now + mix.cut);
            stopAll(now + mix.cut);
            const finish = beat.finish === true;
            const calm = finish && beat.calm === true;
            // Never before the silence is down: a sting that comes very early on the audio clock waits until a silence's edge before
            // its time (a timer is never early in wall time; the audio clock moves in quanta of a few milliseconds).
            const at = stingAt === null ? now : Math.max(now, stingAt - mix.silenceEdge);
            // Where the finish plays: its level at its state's (already asked by the finish's first frame), less under calm; the roar
            // into the shaper, with the air and the shriek where the full finish plays, held from their start where the scene is
            // paused; and the crack and the hit into the shaper with them, the hit under the roar.
            const level = g.roarLevel.gain;
            if (finish) {
              roarTrim = calm ? dbGain(mix.calmDrop) : 1;
              // Whole from the hit's first sample (set, not eased up from nothing under the crack): nothing reaches the shaper before.
              level.cancelScheduledValues(now);
              level.setValueAtTime(finishLevel(roarAsked), now);
              if (roarBuf !== null) {
                const layers = layersOf(beat.end ?? finishEnd(calm), !calm);
                roar = { srcs: [], layers, offset: 0, at, held: !held, fading: [], fadesBy: 0, end: Math.max(...layers.map((l) => l.to)) };
                if (held) {
                  sounding(roar, 0, at);
                  scheduleRoar(now, at);
                }
              }
              if (crackBuf !== null) oneShot(crackBuf, dbGain(mix.crack), g.finishIn, at);
            }
            if (hitBuf !== null) {
              if (finish) oneShot(hitBuf, dbGain(mix.hit + mix.hitUnderRoar), g.finishIn, at);
              else {
                // With no finish (no clip, or the scare not ready), the hit alone through the same shaper at its own level (the drive
                // taken back), whole after it: under the same ceiling, so under the same bound.
                bare = true;
                level.cancelScheduledValues(now);
                level.setValueAtTime(finishLevel(1), now);
                oneShot(hitBuf, dbGain(mix.hit) / dbGain(mix.finishDrive), g.finishIn, at);
              }
            }
            return;
          }
        }
      },
      coldMix(values) {
        if (values !== undefined) {
          setMix(mix, values);
          if (g !== null && host !== null) {
            const now = host.ctx.currentTime;
            g.steps.gain.setTargetAtTime(dbGain(mix.steps), now, FOLLOW / 2);
            g.echo.gain.setTargetAtTime(dbGain(mix.echo), now, FOLLOW / 2);
            g.finishIn.gain.setTargetAtTime(dbGain(mix.finishDrive) / FINISH_SPAN, now, FOLLOW / 2);
            g.roarIn.gain.setTargetAtTime(dbGain(mix.roarIn), now, FOLLOW / 2);
            g.air.gain.setTargetAtTime(dbGain(mix.air), now, FOLLOW / 2);
            g.shriek.gain.setTargetAtTime(dbGain(mix.shriek), now, FOLLOW / 2);
            g.blast.gain.setTargetAtTime(dbGain(mix.blast), now, FOLLOW / 2);
            // The silence and its edge as set (written again only before it has begun: once begun, nothing raises the scene).
            if (stingAt !== null && !ended && now < silenceAt) sceneTo(now);
            // The per-frame levels are written again on the next frame; the roar's now.
            last.fill(Number.NaN);
            if (roar !== null && roarPlan !== null) {
              if (roar.held) holdPlan(now, roar.offset);
              else scheduleRoar(now, roar.at - roar.offset);
            } else if (!bare) writeRoar(now);
          }
        }
        return { ...mix };
      },
      coldMaster: () => host?.master ?? null,
      coldTear(level) {
        if (g === null || host === null || ended || tearBuf === null) return;
        burstShot(tearBuf, tearPeak, level * dbGain(mix.tear), startOf(host.ctx.currentTime));
      },
      coldCrackle(level) {
        if (g === null || host === null || ended || crackleBuf === null) return;
        burstShot(crackleBuf, cracklePeak, level * dbGain(mix.crackle), startOf(host.ctx.currentTime));
      },
      coldDuck(share, holdFor) {
        if (g === null || host === null || ended) return;
        // Whole at once (a way out of the scare): no hole held for its sounds either.
        if (share >= 1 && holdFor === 0) holeUntil = 0;
        duckTo(share, host.ctx.currentTime, holdFor === undefined || !(holdFor > 0) ? Number.POSITIVE_INFINITY : holdFor);
      },
      coldSwell() {
        if (g === null || host === null || ended || swellBuf === null || swell !== null) return;
        const ctx = host.ctx;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(g.loops);
        const src = ctx.createBufferSource();
        src.buffer = swellBuf;
        src.loop = true;
        src.connect(gain);
        src.onended = () => {
          src.disconnect();
          gain.disconnect();
        };
        src.start();
        swell = { src, gain, t: 0, caught: null, last: ctx.currentTime };
        last[S_SWELL] = 0;
      },
      coldZip() {
        if (g === null || host === null || ended || zipBuf === null || stingAt === null || zipped) return;
        const ctx = host.ctx;
        const now = ctx.currentTime;
        if (now >= silenceAt) return;
        zipped = true;
        // Its samples end where the silence begins: started at the catch, or, asked late, part way into them.
        const length = zipBuf.length / zipBuf.sampleRate;
        const from = silenceAt - length;
        const src = ctx.createBufferSource();
        src.buffer = zipBuf;
        const gain = ctx.createGain();
        gain.gain.value = dbGain(mix.zip);
        src.connect(gain);
        gain.connect(g.out);
        src.onended = () => {
          src.disconnect();
          gain.disconnect();
        };
        if (from >= now) src.start(from);
        else src.start(now, now - from);
        zipSrc = { src, gain, ends: silenceAt };
      },
      coldRoar(level, cut) {
        if (g === null || host === null) return;
        const now = host.ctx.currentTime;
        if (cut === true) {
          // The scare let go: the roar to nothing at once, its schedule gone.
          roarPlan = null;
          roarAsked = 0;
          g.roarLevel.gain.cancelScheduledValues(now);
          writeRoar(now);
          return;
        }
        // Once the finish's course is scheduled, it is the level: a screen frame's word adds nothing to it.
        if (roarPlan !== null && roar !== null) return;
        roarAsked = level;
        writeRoar(now);
      },
      coldRoarPlan(steps) {
        roarPlan = steps.map((x) => ({ at: x.at, level: x.level }));
      },
      coldLevels() {
        const now = host?.ctx.currentTime ?? 0;
        const r = roar;
        const asked = r !== null && roarPlan !== null ? planAt(r.held || r.srcs.length === 0 ? r.offset : r.offset + Math.max(0, now - r.at)) : roarAsked;
        return { audio: now, swell: swell === null ? 0 : (last[S_SWELL] as number), roar: finishLevel(asked) };
      },
      coldVisitHit: (n) => visitHit(n),
      coldVisitSwell: (n) => visitSwell(n),
      coldHoldBreath(seconds) {
        if (g === null || host === null || ended || !(seconds > 0)) return;
        const now = host.ctx.currentTime;
        breathHeldUntil = Math.max(breathHeldUntil, now + seconds);
        // Down at once, not on the next frame: the hit may come in this one.
        const w = stepWeight(stride.speed);
        const v = dbGain(mix.breathSprint * w + BREATH_HELD_DB);
        last[S_BREATH] = v;
        g.breath.gain.setTargetAtTime(v, now, BREATH_HOLD_TAU);
      },
      coldHitAfter(seconds, n = 1) {
        const h = visitHitBufs[Math.min(7, Math.max(1, Math.round(n))) - 1] ?? null;
        if (h === null) return 1;
        const rate = h.buf.sampleRate;
        let top = 0;
        for (const ch of [h.samples.left, h.samples.right]) for (let i = Math.max(0, Math.floor(seconds * rate)); i < ch.length; i++) top = Math.max(top, Math.abs(ch[i] as number));
        return h.peak > 0 ? top / h.peak : 1;
      },
      coldSnap(level, pan, after = 0) {
        if (g === null || host === null || ended || stingAt !== null || snapBufs === null || !(level > 0)) return;
        // The dry snaps only: those before the wet creak.
        const dry = Math.max(1, Math.min(SNAP_WET, snapBufs.length));
        const snap = snapBufs[snapNext % dry] as { buf: AudioBuffer; peak: number };
        snapNext = (snapNext + 1) % dry;
        const ctx = host.ctx;
        const place = ctx.createStereoPanner();
        place.pan.value = Math.min(1, Math.max(-1, pan));
        place.connect(g.out);
        const down = mono(ctx, place);
        // Its peak in the louder ear once placed, not only in the middle: under the hit by `snapUnder` wherever it is heard.
        const at = ctx.currentTime + (after > 0 && Number.isFinite(after) ? after : 0);
        oneShot(snap.buf, (Math.min(1, level) * dbGain(snapDb(visitAt, mix))) / (Math.max(snap.peak, 1e-9) * panPeak(pan)), down, at, () => {
          down.disconnect();
          place.disconnect();
        });
      },
      coldEnd() {
        if (g === null || host === null) return;
        const now = host.ctx.currentTime;
        if (!Number.isNaN(worldShare)) host.muffle(WORLD_OPEN_HZ, 1);
        // The bus's scene whole again: no hole, and no silence for a sting that will not come.
        if (!ended) {
          stingAt = null;
          silenceAt = Number.POSITIVE_INFINITY;
          holeUntil = 0;
          duckTo(1, now);
        }
        fadeSwell(now);
        fadeZip(now);
        if (!ended) stopAll(now);
        stopRoar(now);
        ended = true;
      },
    },
  };
};
