/**
 * The cold open's own sounds on the engine's bus (`SoundGame`, as the motif's player is): the steps and the street's echo, the two
 * breaths, the creature's creak, the gutter, the riser and the hit. The instruments under `sound/` are pure: each job here renders one of
 * them at the context's rate, once, into AudioBuffers (`coldPrepare`, run one a frame from the scene's render queue, `coldQueue.ts`);
 * nothing is rendered on a beat, and a sound whose samples are not ready when its beat comes is skipped.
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
 *     swell ─ level (from the lull's clock) ─ loops ──────────────┤
 *     riser ─ level ───────────────────────────────────────────┤
 *     tear, crackle ─ level (the scare's state's, times the mix's) ┘
 *     hit ─ level ─ the bus's master (volume, mute; not the scene's gain, which the cut to black takes away)
 *     roar ─ level (the finish's state's) ─ hold (pause) ─ the bus's master
 *
 * - **Steps** from the player's own movement (`coldStride.ts`), dry and close on the scene's bus (each foot's render is already a little
 *   to its side), and through the street's echo: a convolver of the instrument's impulse response, unnormalised, fed by a mono send.
 * - **Breath**: the settled loop from the start, the frightened from the first appearance, equal-power over `breathFade`; a little louder
 *   and quicker at a sprint.
 * - **The creak** placed where the director says: summed to mono and panned equal-power (`PAN_LAW`) by its bearing from the player's
 *   facing, levelled and darkened by its distance,
 *   each frame while it sounds. The omen's `creakAfterOmen` seconds of play after the omen (the motif's omen first); each appearance's as
 *   it comes, rendered at that rung's nearness. Never two at once: a new one takes the last away over `creakCut` (0.15 s).
 * - **The gutter** at the downpipe by the bar's door (`gutterPlace`), by distance to nothing at `gutterGone`.
 * - **The world's beds** (the rain, the wind, the surf) stand lower and duller in the scene from its first frame (`worldShare`,
 *   `worldLowpassHz`), through the bus's muffle of the world, the one ask of it a frame. **The lull** takes them `lullDrop` under that
 *   over `lullFade`, and closes the echo's send over the same; the scene's end opens the world fully.
 * - **The catch**: the riser started so that it ends on the strike's cut (`CATCH_STRIKE_MS`). **The sting**: the hit at once, on the master,
 *   and everything else of the scene's cut within `cut` (the side takes the world out with it: `fadeWorld`).
 * - **The scare** (`coldScare.ts`) plays its sound here, by its score's states and the scene's beats:
 *   - its sounds: `coldTear` (the tear, `sound/tear.ts`) and `coldCrackle` (`sound/crackle.ts`), each at a state's level times the mix's,
 *     on the scene's own bus, as its frame comes (none after the sting);
 *   - its duck, `coldDuck`: the bus's whole scene (the scene's own bus, the motif and the world) held at a share, never deeper than the
 *     mix's `duck`, its edges eased over `duckEdge`, and given back whole (never after the sting, whose cut takes the bus away); a sound
 *     asked for on a held frame starts once the edge is down, so it is under the hole from its first sample;
 *   - **the swell** (`coldSwell`, asked for at the lull where the scare plays its full variant): its drone (`sound/swell.ts`) looped
 *     under the loops' hold from the lull, its level `swellLevel` from the lull's clock (seconds played) and the catch, eased a frame at
 *     a time; cut with the rest on the sting;
 *   - **the roar** (`sound/roar.ts`): started with the hit where the finish plays, on the master; its level is the finish's state's
 *     (`coldRoar`, the scare's held gain: full, nothing, a notch, nothing from frame 30) times the mix's, each cut eased over
 *     `roarEdge`; under reduced motion it and the hit are `calmDrop` less. In a pause it is held within 100 ms and started again, with
 *     play, where it was, as the picture's clock is.
 * - **Paused** (the controls let go), nothing is triggered and the loops are held down within 100 ms; under the opening's cover too.
 *
 * Per frame (`coldFrame`) it does a handful of arithmetic and allocates nothing; the graph is built once.
 */
import { WORLD_OPEN_HZ, type SoundGame, type SoundHost } from "@csarkosh/engine/game/ambientAudio";
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { CATCH_STRIKE_MS } from "./coldCatch.js";
import type { ColdBeat } from "./coldCues.js";
import { COLD_MIX, bearingPan, creakCutoff, creakDb, dbGain, gutterLevel, setMix, swellLevel, type ColdMix } from "./coldMix.js";
import { DIRECTOR } from "./director.js";
import { createStride, type StepCue } from "./coldStride.js";
import { renderBreath } from "./sound/breath.js";
import { CREAK_VARIANTS, creakNearness, renderCreak } from "./sound/creak.js";
import type { Stereo } from "./sound/dsp.js";
import { streetEchoIR } from "./sound/echo.js";
import { renderGutter } from "./sound/gutter.js";
import { RISER_LENGTH, renderHit, renderRiser } from "./sound/sting.js";
import { renderTear } from "./sound/tear.js";
import { renderCrackle } from "./sound/crackle.js";
import { renderRoar } from "./sound/roar.js";
import { renderSwell } from "./sound/swell.js";
import { STEP_VARIANTS, renderStep, stepWeight, type Foot } from "./sound/steps.js";

/** What renders the scene's buffers, one job at a time: in the order the render queue runs them (`coldQueue.ts`). */
export const COLD_JOBS = [
  "echo", "stepsWalk", "stepsSprint", "breathSettled", "gutter", "creak0", "breathFrightened",
  "creak1", "creak2", "creak3", "creak4", "creak5", "tear", "crackle", "swell", "riser", "hit", "roar",
] as const;
export type ColdJob = (typeof COLD_JOBS)[number];

/** How far off the omen's creak is rendered as heard (m): the mock's, far and dark, "unplaceable". */
export const OMEN_CREAK_AT = 160;

/** The creaks rendered: the omen's, then one for each rung of the ladder (110, 80, 60, 45 and 32 m), each at its rung's nearness. */
export const CREAK_RUNGS: readonly { readonly variant: number; readonly at: number }[] = [
  { variant: 0, at: OMEN_CREAK_AT },
  ...DIRECTOR.ladder.map((at, i) => ({ variant: (i + 1) % CREAK_VARIANTS, at })),
];

/** What the side hands the sound each frame: one record, written in place. */
export type ColdFeed = { dt: number; playing: boolean; x: number; z: number; yaw: number; grounded: boolean };

export type ColdSoundApi = {
  /** The scene is the cold open's: its graph is built now, or at the unlock. Nothing of it is made before. */
  coldStart(): void;
  /** Whether the scene's sound is started and its bus unlocked: its jobs can be rendered. */
  coldUnlocked(): boolean;
  /** Renders a job's samples now; false where there is nothing to do (done, or not yet started and unlocked). */
  coldPrepare(job: ColdJob): boolean;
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
  /** The tear once, at `level` (0 to 1) of the mix's: nothing where it is not rendered, or after the sting. */
  coldTear(level: number): void;
  /** The scene's whole bus held at `share` (1: whole; never deeper than the mix's duck), eased over its edge; nothing after the sting. */
  coldDuck(share: number): void;
  /** The crackle once, at `level` (0 to 1) of the mix's: nothing where it is not rendered, or after the sting. */
  coldCrackle(level: number): void;
  /** The swell from now, the lull's start: where the scare plays its full variant. Nothing where it is not rendered, or after the sting. */
  coldSwell(): void;
  /** The roar's level, `level` (0 to 1) of the mix's, held from now: the finish's state's. */
  coldRoar(level: number): void;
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

/** A rendered sound as an AudioBuffer at its own rate. */
function bufferOf(ctx: BaseAudioContext, s: Stereo): AudioBuffer {
  const b = ctx.createBuffer(2, s.left.length, s.sampleRate);
  b.copyToChannel(s.left, 0);
  b.copyToChannel(s.right, 1);
  return b;
}

/** The time constant a per-frame level, pan or filter follows by (s): smooth across frames, quick to the ear. */
const FOLLOW = 0.05;
/** The swell's level follows its law by this (s): a frame's step smoothed, and the strike's last rise not lagged. */
const SWELL_EASE = 0.02;
/** Time constants in an edge that is to be 99 % there by its end. */
const EDGE_TAUS = 4.6;
/** A held roar's source is stopped this many of the hold's time constants after its hold starts down (it is under 1 % by then). */
const HOLD_OUT = 5;
/** The breath's sprint lift and pace follow the speed by this (s). */
const BREATH_EASE = 0.3;
/** How many steps are kept to be cut on the sting: a step is under 0.15 s and come four a second. */
const STEP_RING = 4;
const FEET: readonly Foot[] = ["left", "right"];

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
  /** The roar's level (the finish's state's) and its hold (the pause's), on the master. */
  roarLevel: GainNode;
  roarHold: GainNode;
};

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
  let riserBuf: AudioBuffer | null = null;
  let hitBuf: AudioBuffer | null = null;
  let tearBuf: AudioBuffer | null = null;
  let crackleBuf: AudioBuffer | null = null;
  let swellBuf: AudioBuffer | null = null;
  let roarBuf: AudioBuffer | null = null;
  // What plays.
  const loopSources: AudioBufferSourceNode[] = [];
  let gutterSrc: AudioBufferSourceNode | null = null;
  let gutterAt: { x: number; z: number } | null = null;
  let creak: Creak | null = null;
  let riserSrc: AudioBufferSourceNode | null = null;
  /** The swell: its source and level, its clock (s of play since the lull) and the catch's time on it. */
  let swell: { src: AudioBufferSourceNode; gain: GainNode; t: number; caught: number | null } | null = null;
  /**
   * The roar: its source while it sounds (none while held in a pause), where in its buffer that source was started and when, and where it
   * was held. `asked` is the finish's level, `trim` the calm variant's.
   */
  let roar: { src: AudioBufferSourceNode | null; offset: number; at: number; held: boolean } | null = null;
  let roarAsked = 0;
  let roarTrim = 1;
  /** The share the duck holds the bus at (1: whole). */
  let ducked = 1;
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
  let omenIn: number | null = null;
  let omenX = 0, omenZ = 0;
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
    const roarHold = gain(1, h.master);
    const roarLevel = gain(0, roarHold);
    unhookResume = resumeOnGesture(ctx);
    return { out, loops, steps: stepsBus, send, convolver, echo, breath, settled, frightened, gutter, gutterPan, roarLevel, roarHold };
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

  const render = (h: SoundHost, job: ColdJob): void => {
    const ctx = h.ctx;
    const rate = ctx.sampleRate;
    const graph = g as Graph;
    switch (job) {
      case "echo":
        echoIR = bufferOf(ctx, streetEchoIR(rate));
        graph.convolver.buffer = echoIR;
        return;
      case "stepsWalk":
      case "stepsSprint": {
        const weight = job === "stepsWalk" ? 0 : 1;
        steps[weight] = FEET.map((foot) => Array.from({ length: STEP_VARIANTS }, (_, variant) => bufferOf(ctx, renderStep({ variant, foot, weight }, rate))));
        return;
      }
      case "breathSettled":
        breaths.settled = bufferOf(ctx, renderBreath("settled", rate));
        if (!ended) loopOn(breaths.settled, graph.settled);
        return;
      case "breathFrightened":
        breaths.frightened = bufferOf(ctx, renderBreath("frightened", rate));
        if (!ended) loopOn(breaths.frightened, graph.frightened);
        return;
      case "gutter":
        gutterBuf = bufferOf(ctx, renderGutter(rate));
        startGutter();
        return;
      case "riser":
        riserBuf = bufferOf(ctx, renderRiser(rate));
        return;
      case "hit":
        hitBuf = bufferOf(ctx, renderHit(rate));
        return;
      case "tear":
        tearBuf = bufferOf(ctx, renderTear(rate));
        return;
      case "crackle":
        crackleBuf = bufferOf(ctx, renderCrackle(rate));
        return;
      case "swell":
        swellBuf = bufferOf(ctx, renderSwell(rate));
        return;
      case "roar":
        roarBuf = bufferOf(ctx, renderRoar(rate));
        return;
      default: {
        const i = Number(job.slice(5));
        const rung = CREAK_RUNGS[i] as { variant: number; at: number };
        creaks[i] = bufferOf(ctx, renderCreak({ variant: rung.variant, nearness: creakNearness(rung.at) }, rate));
      }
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
      case "riser":
        return riserBuf !== null;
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
      default:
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
    if (buffer === null || buffer === undefined || g === null || host === null || ended) return;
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

  const oneShot = (buffer: AudioBuffer, level: number, to: AudioNode, at: number): AudioBufferSourceNode => {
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
    };
    src.start(at);
    return src;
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
    if (riserSrc !== null) {
      riserSrc.stop(at);
      riserSrc = null;
    }
    if (swell !== null) {
      swell.src.stop(at);
      swell = null;
    }
  };

  /** The roar's level as the finish asks it, times the mix's and the calm variant's, eased over the mix's edge. */
  const writeRoar = (now: number): void => {
    if (g === null) return;
    g.roarLevel.gain.setTargetAtTime(roarAsked * dbGain(mix.roar) * roarTrim, now, mix.roarEdge / EDGE_TAUS);
  };
  /** The roar's samples from `offset` (s) on, now, under its hold. */
  const sounding = (r: NonNullable<typeof roar>, offset: number, now: number): void => {
    const ctx = (host as SoundHost).ctx;
    const src = ctx.createBufferSource();
    src.buffer = roarBuf;
    src.connect((g as Graph).roarLevel);
    src.onended = () => src.disconnect();
    src.start(now, offset);
    r.src = src;
    r.offset = offset;
    r.at = now;
  };
  /** The roar held (a pause), or sounding again from where it was held (play), within the loops' hold time. */
  const holdRoar = (playing: boolean, now: number): void => {
    const r = roar;
    if (r === null || g === null || roarBuf === null) return;
    if (!playing && !r.held) {
      r.held = true;
      if (r.src !== null) {
        r.offset += now - r.at;
        g.roarHold.gain.setTargetAtTime(0, now, mix.hold);
        r.src.stop(now + HOLD_OUT * mix.hold);
        r.src = null;
      }
    } else if (playing && r.held) {
      r.held = false;
      if (r.offset < roarBuf.length / roarBuf.sampleRate) {
        g.roarHold.gain.setTargetAtTime(1, now, mix.hold);
        sounding(r, r.offset, now);
      } else roar = null;
    }
  };
  /** The roar stopped by a way out: its hold down over its edge, its source after it. */
  const stopRoar = (now: number): void => {
    const r = roar;
    roar = null;
    if (r === null || g === null) return;
    g.roarHold.gain.cancelScheduledValues(now);
    g.roarHold.gain.setTargetAtTime(0, now, mix.roarEdge / EDGE_TAUS);
    r.src?.stop(now + 2 * mix.roarEdge);
  };
  /** The bus's whole scene, which the duck holds: the engine's gain beside the world. */
  const sceneGain = (h: SoundHost): AudioParam | null => {
    const node = h.scene as Partial<GainNode>;
    return node.gain ?? null;
  };
  const duckTo = (share: number, now: number): void => {
    const p = host === null ? null : sceneGain(host);
    ducked = share;
    if (p === null) return;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(Math.max(share, dbGain(mix.duck)), now, mix.duckEdge / EDGE_TAUS);
  };
  /** When a one-shot of the scene's own bus starts: now, or once a duck's edge is down where one holds the bus. */
  const startOf = (now: number): number => (ducked < 1 ? now + mix.duckEdge : now);

  const forget = (): void => {
    echoIR = null;
    steps = [null, null];
    breaths = { settled: null, frightened: null };
    gutterBuf = null;
    creaks = CREAK_RUNGS.map(() => null);
    riserBuf = null;
    hitBuf = null;
    tearBuf = null;
    crackleBuf = null;
    swellBuf = null;
    roarBuf = null;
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
          stopAll(now);
          stopRoar(now);
          if (ducked < 1 && !ended) duckTo(1, now);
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
      coldPrepare(job) {
        if (g === null || host === null || ready(job)) return false;
        render(host, job);
        return true;
      },
      coldReady: (job) => g !== null && ready(job),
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
        if (feed.playing && omenIn !== null) {
          omenIn -= feed.dt;
          if (omenIn <= 0) {
            omenIn = null;
            playCreak(0, omenX, omenZ, mix.creakOmen);
          }
        }
        if (creak !== null) placeCreak(creak, now, false);
        // The swell: its level from the lull's clock, which runs only while the scene is played.
        if (swell !== null) {
          if (feed.playing) swell.t += feed.dt;
          follow(S_SWELL, swell.gain.gain, swellLevel(swell.t, swell.caught, mix), now, SWELL_EASE);
        }
        if (gutterAt !== null) {
          const dx = gutterAt.x - px;
          const dz = gutterAt.z - pz;
          const level = gutterLevel(Math.hypot(dx, dz), mix);
          follow(S_GUTTER, g.gutter.gain, level, now, FOLLOW);
          // Out of hearing, its side is left as it was.
          if (level > 0) follow(S_GUTTER_PAN, g.gutterPan.pan, bearingPan(dx, dz, yaw), now, FOLLOW, 1e-3);
        }
        // The breath: settled giving way to frightened from the first sighting, equal-power; a little up at a sprint.
        const u = frightAt === null ? 0 : Math.min(1, Math.max(0, (now - frightAt) / mix.breathFade));
        follow(S_SETTLED, g.settled.gain, Math.cos((Math.PI / 2) * u) * dbGain(mix.breathSettled), now, FOLLOW);
        follow(S_FRIGHT, g.frightened.gain, Math.sin((Math.PI / 2) * u) * dbGain(mix.breathFrightened), now, FOLLOW);
        const w = stepWeight(stride.speed);
        follow(S_BREATH, g.breath.gain, dbGain(mix.breathSprint * w), now, BREATH_EASE);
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
          case "omen":
            omenIn = mix.creakAfterOmen;
            omenX = beat.x;
            omenZ = beat.z;
            return;
          case "appearance":
            omenIn = null;
            frightAt ??= now;
            playCreak(Math.min(beat.n, CREAK_RUNGS.length - 1), beat.x, beat.z, 0);
            return;
          case "lull": {
            lullAt = now;
            const p = g.send.gain;
            p.cancelScheduledValues(now);
            p.setValueAtTime(1, now);
            p.linearRampToValueAtTime(0, now + mix.lullFade);
            return;
          }
          case "catch":
            if (swell !== null) swell.caught ??= swell.t;
            if (riserBuf !== null) riserSrc = oneShot(riserBuf, dbGain(mix.riser), g.out, now + Math.max(0, CATCH_STRIKE_MS / 1000 - RISER_LENGTH));
            return;
          case "sting": {
            ended = true;
            omenIn = null;
            const out = g.out.gain;
            out.cancelScheduledValues(now);
            out.setValueAtTime(out.value, now);
            out.linearRampToValueAtTime(0, now + mix.cut);
            stopAll(now + mix.cut);
            const calm = beat.finish === true && beat.calm === true;
            // The roar, where the finish plays, at its state's level (already asked by the finish's first frame), less under calm;
            // held from its start where the scene is paused.
            if (beat.finish === true && roarBuf !== null) {
              roarTrim = calm ? dbGain(mix.calmDrop) : 1;
              writeRoar(now);
              roar = { src: null, offset: 0, at: now, held: !held };
              if (held) sounding(roar, 0, now);
            }
            if (hitBuf !== null) oneShot(hitBuf, dbGain(mix.hit + (calm ? mix.calmDrop : 0)), host.master, now);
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
            // The per-frame levels are written again on the next frame; the roar's now.
            last.fill(Number.NaN);
            writeRoar(now);
          }
        }
        return { ...mix };
      },
      coldMaster: () => host?.master ?? null,
      coldTear(level) {
        if (g === null || host === null || ended || tearBuf === null) return;
        oneShot(tearBuf, level * dbGain(mix.tear), g.out, startOf(host.ctx.currentTime));
      },
      coldCrackle(level) {
        if (g === null || host === null || ended || crackleBuf === null) return;
        oneShot(crackleBuf, level * dbGain(mix.crackle), g.out, startOf(host.ctx.currentTime));
      },
      coldDuck(share) {
        if (g === null || host === null || ended) return;
        duckTo(share, host.ctx.currentTime);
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
        swell = { src, gain, t: 0, caught: null };
        last[S_SWELL] = 0;
      },
      coldRoar(level) {
        if (g === null || host === null) return;
        roarAsked = level;
        writeRoar(host.ctx.currentTime);
      },
      coldEnd() {
        if (g === null || host === null) return;
        const now = host.ctx.currentTime;
        if (!Number.isNaN(worldShare)) host.muffle(WORLD_OPEN_HZ, 1);
        if (ducked < 1 && !ended) duckTo(1, now);
        if (!ended) stopAll(now);
        stopRoar(now);
        ended = true;
      },
    },
  };
};
