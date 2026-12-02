/**
 * The car's voice, synthesised: an engine note, tyre noise that changes with the ground, a thud and a door. It is the game's own part of
 * the engine's audio bus (`SoundGame`): made when the browser unlocks audio, joined to the world's bus, so the page's mute, hush and
 * muffle reach it as they reach the rain.
 *
 * The graph (every level is a peak; the oscillators and the noise are at most 1 before their gains):
 *   saw (the note) ---- 0.6 --\
 *   saw (a fifth over, +7 cents) -- 0.3 --+-- low-pass 700 Hz -- engine gain (<= 0.15) --\
 *   looped noise -- band-pass (by surface) -- tyre gain (<= 0.12) ------------------------+-- the world's bus
 *   a thud or a door: noise -- low-pass -- envelope gain (<= 0.3 and 0.16) ---------------/
 *   saw 420 Hz --\
 *   saw 525 Hz ---+-- low-pass 2,200 Hz -- horn gain (<= 0.22) -- the world's bus
 * The two saws and the noise start once and run at zero gain until the car is heard; the horn's two saws (a 1980 American sedan's pair of
 * notes, a major third apart) likewise until a horn sounds. The engine and the tyres together peak at 0.27 of full scale; with a thud and
 * a door on top, 0.73; the horn on its own peaks at 0.22.
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { IDLE_RPM, NORMAL_THROTTLE } from "../../sim/car/tuning.js";
import { PAVED, type Surface } from "../../sim/car/types.js";

export type CarSoundApi = {
  /** The nearest car as it sounds now (every frame), or null when there is none within earshot. */
  car(s: { speed: number; throttle: number; surface: Surface; distance: number; driven: boolean; /** Sideways, m/s: a slide is heard. */ slip?: number; /** The engine's revolutions a minute. */ rpm?: number; /** Whether the driver has the pedal to the floor. */ boost?: boolean } | null): void;
  /** A hard stop, 0 to 1. */
  thud(strength: number): void;
  /** A door. */
  door(): void;
  /** The nearest sounding horn (every frame it sounds): 0 is silence, otherwise how loud, 0 to 1. Not fed for `STALE`, it falls silent. */
  horn(level: number): void;
  /** The voice the last `car(...)` worked out: one record, written in place, for a measuring tool to read. */
  voice(): VoiceRecord;
};

/** The note's pitch (Hz) and the levels of the engine and the tyres, 0 to 1. */
export type VoiceRecord = { hz: number; engine: number; tyres: number };

/** How far a car is heard, metres. */
export const HEARD_WITHIN = 80;
/** The note's pitch (Hz) at idle and at `TOP_RPM`, the revolutions a minute at which it stops rising. */
export const IDLE_HZ = 40, TOP_HZ = 110, TOP_RPM = 5000;
/** How much a surface lets the tyres be heard, by `Surface`. */
const TYRE_SURFACE: readonly number[] = [0.5, 1, 0.85, 0.9];
/** The tyres' band-pass centre, Hz, by `Surface`: duller on pavement, brighter on gravel. */
const TYRE_HZ: readonly number[] = [700, 1600, 1200, 1000];
/** The speed at which the tyres are as loud as the surface lets them be, m/s. */
const TYRE_FULL = 20;
/** A slide: the sideways speed (m/s) at which the tyres are at their loudest whatever the surface, and the band-pass centre they rise to on each (Hz): a howl on pavement, a hiss of stones on the rest. */
export const SLIDE_FULL = 5;
const SLIDE_HZ: readonly number[] = [1500, 2000, 1500, 1300];

/** How much of a slide the sideways speed is, 0 to 1. */
export function slideShare(slip: number): number {
  const v = Math.abs(slip);
  return Number.isFinite(v) ? Math.min(v / SLIDE_FULL, 1) : 0;
}

/** The tyres' band-pass centre (Hz) on a surface for a share of slide. */
export function tyreHz(surface: Surface, slide: number): number {
  const base = TYRE_HZ[surface] as number;
  return base + ((SLIDE_HZ[surface] as number) - base) * slide;
}

/** The greatest gain of each stage. */
export const ENGINE_PEAK = 0.15, TYRE_PEAK = 0.12, THUD_PEAK = 0.3, DOOR_PEAK = 0.16;
const SAW_LOW = 0.6, SAW_HIGH = 0.3;
/** The horn's greatest gain, its two notes (Hz), the cutoff of the low-pass they share (Hz), and the time constants of its gain rising and falling (s). */
export const HORN_PEAK = 0.22, HORN_LOW_HZ = 420, HORN_HIGH_HZ = 525, HORN_CUTOFF = 2200, HORN_RISE = 0.012, HORN_FALL = 0.05;
/** Every change of a parameter eases over this time constant, seconds. */
const SMOOTH = 0.06;
/** A voice not fed for this long, seconds, is let go to silence (a page that stopped drawing). */
const STALE = 0.4;
const THUD_SECONDS = 0.35, DOOR_SECONDS = 0.14, ATTACK = 0.006;

/** How much of a sound is left at `distance` from the listener, 0 to 1: all of it beside the car, none at `HEARD_WITHIN`. */
export function earshot(distance: number): number {
  return distance >= HEARD_WITHIN ? 0 : (1 - Math.max(distance, 0) / HEARD_WITHIN) ** 2;
}

/**
 * The engine note's pitch (Hz) and the levels of the engine and the tyres, 0 to 1, for a moment of driving. A car with nobody at the wheel
 * (`driven` false) has no engine running; its tyres sound while it rolls. The note follows the engine's `rpm`, and the engine is louder
 * for the throttle the driver gives: all of it with `boost`, `NORMAL_THROTTLE` of it without. Written into `out` when given (so a frame allocates nothing).
 */
export function carVoice(speed: number, throttle: number, surface: Surface, distance: number, driven = true, out: VoiceRecord = { hz: 0, engine: 0, tyres: 0 }, slip = 0, rpm = IDLE_RPM, boost = false): VoiceRecord {
  const v = Math.abs(speed);
  const f = Math.min(Math.max((rpm - IDLE_RPM) / (TOP_RPM - IDLE_RPM), 0), 1);
  const hz = IDLE_HZ + (TOP_HZ - IDLE_HZ) * f;
  const near = earshot(distance);
  const load = Math.min(Math.abs(throttle), 1) * (boost ? 1 : NORMAL_THROTTLE);
  const engine = driven ? (0.3 + 0.7 * load) * (0.6 + 0.4 * f) * near : 0;
  // The tyres roll, and slide: a slide is as loud as the tyres get, on any surface.
  const tyres = Math.min(Math.max(Math.min(v / TYRE_FULL, 1) * (TYRE_SURFACE[surface] as number), slideShare(slip)), 1) * near;
  out.hz = hz;
  out.engine = engine;
  out.tyres = tyres;
  return out;
}

/** What a car was at the last frame that saw it: the tick, its place and its speed. */
export type CarMark = { tick: number; x: number; z: number; speed: number };

/** A fall in speed of more than this in one tick is a hard stop, m/s. */
export const THUD_DROP = 3;
/** Frames further apart than this many ticks are not compared (a tab come back). */
const THUD_GAP = 30;

/**
 * How hard a car hit, 0 to 1, from where it was at the last frame and where it is now; 0 when it did not. The fall in speed must exceed
 * `THUD_DROP` for every tick the frames span. A car that has moved further than its speed could take it was put somewhere (brought back,
 * or corrected by a snapshot), not stopped.
 */
export function thudStrength(prev: CarMark, cur: CarMark): number {
  const ticks = cur.tick - prev.tick;
  if (ticks < 1 || ticks > THUD_GAP) return 0;
  const drop = Math.abs(prev.speed) - Math.abs(cur.speed);
  const over = drop - THUD_DROP * ticks;
  if (over <= 0) return 0;
  const moved = Math.hypot(cur.x - prev.x, cur.z - prev.z);
  if (moved > Math.abs(prev.speed) * ticks * TICK_DT * 1.5 + 2) return 0;
  return Math.min(0.35 + over / 12, 1);
}

type Graph = {
  host: SoundHost;
  nodes: AudioNode[];
  sources: (AudioScheduledSourceNode)[];
  saw: OscillatorNode;
  fifth: OscillatorNode;
  engine: GainNode;
  tyres: GainNode;
  tyreFilter: BiquadFilterNode;
  hornGain: GainNode;
  shots: Set<AudioBufferSourceNode>;
};

/** Eases a parameter to `value`, and on to `rest` if nothing feeds it again within `STALE`. */
function follow(p: AudioParam, now: number, value: number, rest: number | null): void {
  p.cancelScheduledValues(now);
  p.setTargetAtTime(value, now, SMOOTH);
  if (rest !== null) p.setTargetAtTime(rest, now + STALE, SMOOTH);
}

export const carSound: SoundGame<CarSoundApi> = () => {
  let g: Graph | null = null;
  // The horn's gain as last asked, to tell a rise from a fall.
  let hornTarget = 0;

  /** One burst of the bus's noise through a low-pass, with a short attack and a fall to nothing. */
  function shot(peak: number, seconds: number, cutoff: number): void {
    if (g === null) return;
    const { host, nodes, shots } = g;
    const ctx = host.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = host.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(peak, now + ATTACK);
    env.gain.linearRampToValueAtTime(0, now + seconds);
    src.connect(filter);
    filter.connect(env);
    env.connect(host.world);
    const mine = [filter, env];
    nodes.push(...mine);
    shots.add(src);
    src.onended = () => {
      shots.delete(src);
      src.disconnect();
      for (const n of mine) {
        n.disconnect();
        const at = nodes.indexOf(n);
        if (at >= 0) nodes.splice(at, 1);
      }
    };
    src.start(now, host.random() * Math.max(host.noise.duration - seconds - 0.1, 0));
    src.stop(now + seconds + 0.02);
  }

  const side = {
    unlocked(host: SoundHost): void {
      const ctx = host.ctx;
      const nodes: AudioNode[] = [];
      const make = <T extends AudioNode>(n: T): T => {
        nodes.push(n);
        return n;
      };
      const saw = make(ctx.createOscillator());
      saw.type = "sawtooth";
      saw.frequency.value = IDLE_HZ;
      const fifth = make(ctx.createOscillator());
      fifth.type = "sawtooth";
      fifth.frequency.value = IDLE_HZ * 1.5;
      fifth.detune.value = 7;
      const mixLow = make(ctx.createGain());
      mixLow.gain.value = SAW_LOW;
      const mixHigh = make(ctx.createGain());
      mixHigh.gain.value = SAW_HIGH;
      const body = make(ctx.createBiquadFilter());
      body.type = "lowpass";
      body.frequency.value = 700;
      body.Q.value = 0.5;
      const engine = make(ctx.createGain());
      engine.gain.value = 0;
      saw.connect(mixLow);
      fifth.connect(mixHigh);
      mixLow.connect(body);
      mixHigh.connect(body);
      body.connect(engine);
      engine.connect(host.world);

      const noise = ctx.createBufferSource();
      noise.buffer = host.noise;
      noise.loop = true;
      make(noise);
      const tyreFilter = make(ctx.createBiquadFilter());
      tyreFilter.type = "bandpass";
      tyreFilter.frequency.value = TYRE_HZ[PAVED] as number;
      tyreFilter.Q.value = 0.7;
      const tyres = make(ctx.createGain());
      tyres.gain.value = 0;
      noise.connect(tyreFilter);
      tyreFilter.connect(tyres);
      tyres.connect(host.world);

      // The horn: two saws through one low-pass, silent until asked.
      const hornLow = make(ctx.createOscillator());
      hornLow.type = "sawtooth";
      hornLow.frequency.value = HORN_LOW_HZ;
      const hornHigh = make(ctx.createOscillator());
      hornHigh.type = "sawtooth";
      hornHigh.frequency.value = HORN_HIGH_HZ;
      const hornMixLow = make(ctx.createGain());
      hornMixLow.gain.value = 0.5;
      const hornMixHigh = make(ctx.createGain());
      hornMixHigh.gain.value = 0.5;
      const hornFilter = make(ctx.createBiquadFilter());
      hornFilter.type = "lowpass";
      hornFilter.frequency.value = HORN_CUTOFF;
      hornFilter.Q.value = 0.5;
      const hornGain = make(ctx.createGain());
      hornGain.gain.value = 0;
      hornLow.connect(hornMixLow);
      hornHigh.connect(hornMixHigh);
      hornMixLow.connect(hornFilter);
      hornMixHigh.connect(hornFilter);
      hornFilter.connect(hornGain);
      hornGain.connect(host.world);
      hornTarget = 0;

      saw.start();
      fifth.start();
      noise.start();
      hornLow.start();
      hornHigh.start();
      g = { host, nodes, sources: [saw, fifth, noise, hornLow, hornHigh], saw, fifth, engine, tyres, tyreFilter, hornGain, shots: new Set() };
    },
    disposed(): void {
      if (g === null) return;
      const gone = g;
      g = null;
      for (const s of gone.sources) s.stop();
      for (const s of gone.shots) {
        s.onended = null;
        s.stop();
        s.disconnect();
      }
      gone.shots.clear();
      for (const n of gone.nodes) n.disconnect();
    },
  };

  const heard: VoiceRecord = { hz: IDLE_HZ, engine: 0, tyres: 0 };
  const api: CarSoundApi = {
    voice: () => heard,
    car(s) {
      if (s === null) {
        heard.engine = 0;
        heard.tyres = 0;
      } else {
        carVoice(s.speed, s.throttle, s.surface, s.distance, s.driven, heard, s.slip ?? 0, s.rpm ?? IDLE_RPM, s.boost ?? false);
      }
      if (g === null) return;
      const now = g.host.ctx.currentTime;
      if (s === null) {
        follow(g.engine.gain, now, 0, null);
        follow(g.tyres.gain, now, 0, null);
        return;
      }
      const v = heard;
      follow(g.saw.frequency, now, v.hz, null);
      follow(g.fifth.frequency, now, v.hz * 1.5, null);
      follow(g.engine.gain, now, v.engine * ENGINE_PEAK, 0);
      follow(g.tyres.gain, now, v.tyres * TYRE_PEAK, 0);
      follow(g.tyreFilter.frequency, now, tyreHz(s.surface, slideShare(s.slip ?? 0)), null);
    },
    thud(strength) {
      shot(THUD_PEAK * Math.min(Math.max(strength, 0), 1), THUD_SECONDS, 180);
    },
    door() {
      shot(DOOR_PEAK, DOOR_SECONDS, 400);
    },
    horn(level) {
      if (g === null) return;
      const want = HORN_PEAK * (Number.isFinite(level) ? Math.min(Math.max(level, 0), 1) : 0);
      const p = g.hornGain.gain;
      const now = g.host.ctx.currentTime;
      p.cancelScheduledValues(now);
      p.setTargetAtTime(want, now, want > 0 && want >= hornTarget ? HORN_RISE : HORN_FALL);
      // A horn not asked for again lets go, as the engine's note does.
      if (want > 0) p.setTargetAtTime(0, now + STALE, HORN_FALL);
      hornTarget = want;
    },
  };
  return { side, api };
};
