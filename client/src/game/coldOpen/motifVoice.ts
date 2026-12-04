/**
 * The motif's instrument, as plain arithmetic: a score (`motif.ts`) in, stereo samples out, the same samples every time for the same score
 * and rate. No sample file and no Web Audio node: the game turns the result into an AudioBuffer (`motifSound.ts`), and a tool writes it to
 * a WAV file to be heard before it goes into a scene (`tools/audio/motif.mjs`).
 *
 * The voice is bowed steel, plate and beam, drawn slowly:
 *   - each note is its fundamental three times over, at -9, 0 and +8 cents and spread across the field, so the copies beat slowly against
 *     each other, pairwise at about 0.68, 0.76 and 1.44 beats a second at D3, and the note never sits still;
 *   - over it, in place of harmonics, a plate's and a bar's inharmonic modes: 1.506 and 2.756 times the fundamental, each in a pair a
 *     fraction of a percent apart so the pair beats slowly (about 0.6 and 1 Hz at D3), then 3.42, 4.13 and 5.404, fainter (`PARTIALS`);
 *   - the modes follow the square of the note's swell, so the note blooms brighter and more metallic as the bow bites and darkens as it
 *     dies;
 *   - each partial is darkened by its own height (its level divided by 1 + (f / `BRIGHT_HZ`)^2) and higher notes are a little quieter, so
 *     the top of the rise clangs without shrilling;
 *   - the bow's pressure wavers slowly (`WAVER_DEPTH`, at under a cycle a second); the bow's hair is a broad scrape of noise rung at the
 *     note's pitch and its octave (`AIR_Q`, `AIR_Q2`), loudest as the note swells in and settling to `AIR_HELD` of that, low-passed twice at
 *     `AIR_DARK_HZ` so its skirts do not hiss;
 *   - the stick and slip: the note's level shaken by smooth noise (a fresh random value twice per cycle of `GRIT_HZ`, smoothstepped
 *     between, so it adds no hiss of its own), by `GRIT_UPPER` in the modes and `GRIT_LOWER` in the fundamentals;
 *   - under the lowest note of every chord, its octave below, slower still to swell in, shaken by the same grit.
 * A note swells in as a smoothstep over the chord's `swell` (slow at first, as a bow is drawn), holds with a slight easing, then dies
 * exponentially to exact silence over `release`, sinking by `sag` cents as it goes.
 *
 * The voices' sum, straight and to the reverb, is driven into tanh(`DRIVE` x) / `DRIVE`, so the cluster's close notes grind against each
 * other. The saturation is heavy: at the cluster's peaks the sum is driven to about 99.5 % of the curve's ceiling. It comes before the
 * variant's level is applied, so the omen and the last appearance grind alike, the one soft and the other loud.
 *
 * The reverb is long and dark, so the motif seems to come from the whole town and from nowhere in particular: a pre-delay, a few early
 * reflections as of far facades, four allpass diffusers a side, then an eight-line feedback delay network (Hadamard mixing, each line's
 * length slowly wavering so its tail does not ring metallic) whose loop is damped by a one-pole low-pass, so the highs die first. About
 * 7.5 s to fall 60 dB in the lows. The octave below is sent to it only a little, so the tail does not boom.
 *
 * The mix's peak is held under `MOTIF_PEAK` by a soft knee above 0.7, and the last second of the tail fades to exact silence. `MASTER` sets
 * the loudness of the arc (the omen and the five appearances) at about -20.5 dB RMS over their phrases.
 *
 * It is work a grain at a time (`motifWork`, `sound/dsp.ts`), which the game renders a slice a frame (`renderSlices.ts`); `renderMotif`
 * runs it whole, the same samples. Its two dearest loops, a voice's samples and the reverb's network, are plain functions run a grain at a
 * call (`voiceBlocks`, `network`), so that they run as fast as whole.
 */
import type { MotifScore, ScoredChord } from "./motif.js";
import { GRAIN, large, onePole, seeded, whole, type Work } from "./sound/dsp.js";

export type MotifSamples = {
  readonly left: Float32Array<ArrayBuffer>;
  readonly right: Float32Array<ArrayBuffer>;
  readonly sampleRate: number;
};

/** The reverb's tail rendered after the phrase's last sound, seconds. */
export const MOTIF_TAIL = 6;
/** No sample is louder than this. */
export const MOTIF_PEAK = 0.98;

type Overtone = { readonly ratio: number; readonly cents: number; readonly amp: number; readonly pan: number; readonly upper: boolean };

/** The partials of a note: its ratio to the fundamental, its detune (cents), its level, its place in the field (-1 left to 1 right), and whether it blooms with the bow (the modes). */
const PARTIALS: readonly Overtone[] = [
  { ratio: 1, cents: -9, amp: 0.4, pan: -0.7, upper: false },
  { ratio: 1, cents: 0, amp: 0.46, pan: 0, upper: false },
  { ratio: 1, cents: 8, amp: 0.4, pan: 0.7, upper: false },
  { ratio: 1.506, cents: 0, amp: 0.18, pan: 0.4, upper: true },
  { ratio: 1.51, cents: 0, amp: 0.13, pan: -0.4, upper: true },
  { ratio: 2.756, cents: 0, amp: 0.2, pan: -0.5, upper: true },
  { ratio: 2.763, cents: 0, amp: 0.15, pan: 0.5, upper: true },
  { ratio: 3.42, cents: 0, amp: 0.1, pan: 0.2, upper: true },
  { ratio: 4.13, cents: 0, amp: 0.07, pan: -0.2, upper: true },
  { ratio: 5.404, cents: 0, amp: 0.05, pan: 0.6, upper: true },
];
/** The octave below the lowest note: two copies that beat once in several seconds. */
const SUB_PARTIALS: readonly Overtone[] = [
  { ratio: 1, cents: 0, amp: 0.32, pan: -0.15, upper: false },
  { ratio: 1, cents: 3, amp: 0.26, pan: 0.15, upper: false },
];
/** How much slower the octave below swells in than its chord. */
const SUB_SWELL = 1.3;
/** Above this a partial is darkened: its level is divided by 1 + (f / this)^2. */
const BRIGHT_HZ = 2000;
/** A note's level against its pitch: (f / 220 Hz) to this power, within the bounds below. */
const NOTE_TILT = -0.3;
/** How far the held note eases down over its hold, of full. */
const HOLD_EASE = 0.06;
/** The bow's pressure: how deep it wavers, and the slowest rate (Hz); each note wavers `WAVER_STEP` Hz faster than the one below, the octave below at `SUB_WAVER` of the slowest. */
const WAVER_DEPTH = 0.05, WAVER_HZ = 0.45, WAVER_STEP = 0.11, SUB_WAVER = 0.7;
/** The bow's hair, a scrape: its level at the height of the swell against the note's, what is left of it once the note is held, the band's width (Q) at the fundamental and at its octave, and the two low-passes after it (Hz). */
const AIR_LEVEL = 0.14, AIR_HELD = 0.55, AIR_Q = 5, AIR_Q2 = 3, AIR_DARK_HZ = 1800;
/** The stick and slip: the fastest rate of its noise (Hz), and how deep it shakes the modes and the fundamentals (and the octave below). */
const GRIT_HZ = 70, GRIT_UPPER = 0.6, GRIT_LOWER = 0.25;
/** The grit's smooth noise: uniform values smoothstepped between have about half a unit's spread, so this brings it to about one. */
const GRIT_SCALE = 2;
/** The voices' sum through tanh(this x) / this. */
const DRIVE = 0.9;
/** How much of the voice goes to the reverb: the notes and the octave below. */
const SEND = 1, SUB_SEND = 0.25;
/** Each note's place in the field, from the chord's lowest (left of centre) to its highest. */
const NOTE_SPREAD = 0.35;
/** Each sample block shares one pitch (the sag is moved between blocks) and one renormalisation of the oscillators. */
const BLOCK = 64;
/** Grains: a voice's `BLOCK`s (a sample of its partials, grit and hair counts as four), and the reverb's network's samples. */
const VOICE_BLOCKS = GRAIN / 4 / BLOCK, NETWORK_GRAIN = GRAIN / 2;

/** The reverb: pre-delay (s), the early reflections (time s, level, side), the diffusers (s), the network's lines (s), how long the lows take to fall 60 dB (s), the loop's damping (Hz), how far and how fast the lines waver (s, Hz), the filters on what goes in and comes out (Hz). */
const PRE_DELAY = 0.05;
const EARLY: readonly [number, number, number][] = [[0.071, 0.32, 0], [0.113, 0.26, 1], [0.167, 0.2, 0], [0.229, 0.15, 1], [0.307, 0.1, 0], [0.389, 0.08, 1]];
const DIFFUSERS: readonly number[] = [0.0047, 0.0036, 0.0127, 0.0093];
const DIFFUSE_G = 0.62;
const LINES: readonly number[] = [0.0531, 0.0613, 0.0709, 0.0797, 0.0887, 0.0983, 0.1091, 0.1201];
const RT60 = 7.5;
const DAMP_HZ = 2200;
const WOBBLE_S = 0.0011, WOBBLE_HZ = 0.13;
/** The sign each line is fed and read with. */
const NETWORK_SIGNS: readonly number[] = [1, -1, 1, -1, -1, 1, -1, 1];
const SEND_HIGHPASS_HZ = 140, WET_LOWPASS_HZ = 3800;
/** The mix: the voice as it is, and the town's ring. */
const DRY = 0.5, WET = 0.25;
/** The whole at a variant's level of 1, of full scale (the loudest appearance and the catch reach the knee). */
const MASTER = 0.592;
/** Above this the peak is softened, never past `MOTIF_PEAK`. */
const KNEE = 0.7;
/** The fade at the end of the tail, seconds. */
const FADE = 1;
const SEED = 0x6d07_1f5a;

/** How many samples a score renders to at a rate. */
export function motifLength(score: MotifScore, rate: number): number {
  return Math.ceil((score.end + MOTIF_TAIL) * rate);
}

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** The four buses a voice is written into: the dry field and the reverb's send. */
type Buses = { dryL: Float64Array; dryR: Float64Array; sendL: Float64Array; sendR: Float64Array };

/** A note's envelope at `t` seconds after it began: the swell, the eased hold, the release to exact silence. */
function envelope(t: number, swell: number, hold: number, release: number): number {
  if (t <= 0) return 0;
  if (t < swell) {
    const s = t / swell;
    return s * s * (3 - 2 * s);
  }
  const h = t - swell;
  if (h < hold) return 1 - HOLD_EASE * (h / hold);
  const r = (h - hold) / release;
  if (r >= 1) return 0;
  return (1 - HOLD_EASE) * Math.exp(-3 * r) * (1 - r);
}

/** A biquad's five coefficients. */
type Coefficients = [number, number, number, number, number];

/** An RBJ band-pass at `f` with a peak of 1, as its five coefficients. */
function bandPass(f: number, q: number, rate: number): Coefficients {
  const w = (2 * Math.PI * Math.min(f, rate * 0.45)) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  return [alpha / a0, 0, -alpha / a0, (-2 * Math.cos(w)) / a0, (1 - alpha) / a0];
}

type Voice = {
  readonly freq: number;
  readonly onset: number;
  readonly swell: number;
  readonly hold: number;
  readonly release: number;
  readonly sag: number;
  readonly level: number;
  readonly pan: number;
  readonly partials: readonly Overtone[];
  readonly air: boolean;
  readonly send: number;
  readonly waverHz: number;
};

/**
 * A voice under way: what its sample loop reads (`voiceBlocks`), and what it carries from one block to the next (its filters', its
 * darkening's and its grit's state).
 */
type VoiceRun = {
  readonly start: number; readonly end: number; readonly count: number; readonly rate: number; readonly rand: () => number;
  readonly x: Float64Array; readonly y: Float64Array; readonly c: Float64Array; readonly s: Float64Array;
  readonly gl: Float64Array; readonly gr: Float64Array; readonly w0: Float64Array; readonly upper: Uint8Array;
  readonly air: boolean; readonly air1: Coefficients; readonly air2: Coefficients; readonly airGain1: number; readonly airGain2: number;
  readonly airL: number; readonly airR: number; readonly darkPole: number; readonly waverPhase: number; readonly releaseAt: number; readonly gritStep: number;
  readonly onset: number; readonly swell: number; readonly hold: number; readonly release: number; readonly sag: number; readonly send: number; readonly waverHz: number;
  readonly dryL: Float64Array; readonly dryR: Float64Array; readonly sendL: Float64Array; readonly sendR: Float64Array;
  /** a1x1, a1x2, a1y1, a1y2, a2x1, a2x2, a2y1, a2y2, dark1, dark2, gritAt, gritFrom, gritTo. */
  readonly state: Float64Array;
};

/** A voice made ready to be written into the buses: its oscillators, its hair's filters and its levels. */
function voiceRun(v: Voice, buses: Buses, rate: number, rand: () => number): VoiceRun {
  const n = buses.dryL.length;
  const start = Math.max(0, Math.floor(v.onset * rate));
  const end = Math.min(n, Math.ceil((v.onset + v.swell + v.hold + v.release) * rate) + 1);
  const count = v.partials.length;
  // The oscillators: each a rotating phasor (x, y), turned by (c, s) a sample, its levels into the left and right of its group.
  const x = new Float64Array(count), y = new Float64Array(count), c = new Float64Array(count), s = new Float64Array(count);
  const gl = new Float64Array(count), gr = new Float64Array(count), w0 = new Float64Array(count);
  const upper = new Uint8Array(count);
  const tilt = clamp((v.freq / 220) ** NOTE_TILT, 0.6, 1.3);
  for (let i = 0; i < count; i++) {
    const p = v.partials[i] as Overtone;
    const f = v.freq * p.ratio * 2 ** (p.cents / 1200);
    const amp = (p.amp * tilt * v.level) / (1 + (f / BRIGHT_HZ) ** 2);
    const pan = clamp(v.pan + p.pan * 0.6, -1, 1);
    const angle = ((pan + 1) * Math.PI) / 4;
    gl[i] = amp * Math.cos(angle);
    gr[i] = amp * Math.sin(angle);
    w0[i] = f < rate * 0.45 ? (2 * Math.PI * f) / rate : 0;
    const phase = 2 * Math.PI * rand();
    x[i] = Math.cos(phase);
    y[i] = Math.sin(phase);
    upper[i] = p.upper ? 1 : 0;
  }
  // The bow's hair: noise through band-passes at the fundamental and its octave, scaled so each comes out at about `AIR_LEVEL` of the note.
  const air = v.air;
  const air1 = bandPass(v.freq, AIR_Q, rate), air2 = bandPass(v.freq * 2, AIR_Q2, rate);
  const airGain1 = air ? (AIR_LEVEL * v.level * tilt) / (0.577 * Math.sqrt((Math.PI * v.freq) / (AIR_Q * rate))) : 0;
  const airGain2 = air ? (0.5 * AIR_LEVEL * v.level * tilt) / (0.577 * Math.sqrt((Math.PI * 2 * v.freq) / (AIR_Q2 * rate))) : 0;
  const airL = Math.cos(((v.pan + 1) * Math.PI) / 4), airR = Math.sin(((v.pan + 1) * Math.PI) / 4);
  const darkPole = onePole(AIR_DARK_HZ, rate);
  const waverPhase = 2 * Math.PI * rand();
  const releaseAt = v.onset + v.swell + v.hold;
  // The stick and slip: a fresh random value twice per cycle of `GRIT_HZ`, smoothstepped between.
  const gritStep = (2 * GRIT_HZ) / rate;
  const state = new Float64Array(13);
  // The grit starts by drawing.
  state[10] = 1;
  return {
    start, end, count, rate, rand, x, y, c, s, gl, gr, w0, upper, air, air1, air2, airGain1, airGain2, airL, airR, darkPole, waverPhase, releaseAt, gritStep,
    onset: v.onset, swell: v.swell, hold: v.hold, release: v.release, sag: v.sag, send: v.send, waverHz: v.waverHz,
    dryL: buses.dryL, dryR: buses.dryR, sendL: buses.sendL, sendR: buses.sendR, state,
  };
}

/** Writes a voice's blocks from `from` (a block's start) up to `to` into the buses: a plain loop, so that it runs as fast as the page can. */
function voiceBlocks(run: VoiceRun, from: number, to: number): void {
  const { end, count, rate, rand, x, y, c, s, gl, gr, w0, upper, air, air1, air2, airGain1, airGain2, airL, airR, darkPole, waverPhase, releaseAt, gritStep } = run;
  const { onset, swell, hold, release, sag, send, waverHz, dryL, dryR, sendL, sendR, state } = run;
  let a1x1 = state[0] as number, a1x2 = state[1] as number, a1y1 = state[2] as number, a1y2 = state[3] as number;
  let a2x1 = state[4] as number, a2x2 = state[5] as number, a2y1 = state[6] as number, a2y2 = state[7] as number;
  let dark1 = state[8] as number, dark2 = state[9] as number, gritAt = state[10] as number, gritFrom = state[11] as number, gritTo = state[12] as number;
  for (let b = from; b < to; b += BLOCK) {
    // This block's pitch: the sag moves only through the release.
    const tb = b / rate;
    const r = tb > releaseAt ? clamp((tb - releaseAt) / release, 0, 1) : 0;
    const bend = sag === 0 ? 1 : 2 ** ((sag * r) / 1200);
    for (let i = 0; i < count; i++) {
      const w = (w0[i] as number) * bend;
      c[i] = Math.cos(w);
      s[i] = Math.sin(w);
      // Hold each phasor on the unit circle against rounding.
      const xi = x[i] as number, yi = y[i] as number;
      const g = 1.5 - 0.5 * (xi * xi + yi * yi);
      x[i] = xi * g;
      y[i] = yi * g;
    }
    const stop = Math.min(b + BLOCK, end);
    for (let j = b; j < stop; j++) {
      const t = j / rate - onset;
      const env = envelope(t, swell, hold, release);
      if (env === 0) {
        // Still turn the phasors, so the note's phase does not depend on where its silence falls.
        for (let i = 0; i < count; i++) {
          const xi = x[i] as number, yi = y[i] as number, ci = c[i] as number, si = s[i] as number;
          x[i] = xi * ci - yi * si;
          y[i] = xi * si + yi * ci;
        }
        continue;
      }
      const waver = 1 + WAVER_DEPTH * Math.sin(2 * Math.PI * waverHz * t + waverPhase);
      let lowEnv = env * waver, highEnv = env * env * waver;
      if (gritAt >= 1) {
        gritAt -= 1;
        gritFrom = gritTo;
        gritTo = 2 * rand() - 1;
      }
      const u = gritAt * gritAt * (3 - 2 * gritAt);
      const grit = (gritFrom + (gritTo - gritFrom) * u) * GRIT_SCALE;
      gritAt += gritStep;
      lowEnv *= Math.max(0, 1 + GRIT_LOWER * grit);
      highEnv *= Math.max(0, 1 + GRIT_UPPER * grit);
      let l = 0, rr = 0;
      for (let i = 0; i < count; i++) {
        const xi = x[i] as number, yi = y[i] as number, ci = c[i] as number, si = s[i] as number;
        const nx = xi * ci - yi * si, ny = xi * si + yi * ci;
        x[i] = nx;
        y[i] = ny;
        const e = upper[i] === 1 ? highEnv : lowEnv;
        l += ny * (gl[i] as number) * e;
        rr += ny * (gr[i] as number) * e;
      }
      if (air) {
        const noise = 2 * rand() - 1;
        const o1 = air1[0] * noise + air1[1] * a1x1 + air1[2] * a1x2 - air1[3] * a1y1 - air1[4] * a1y2;
        a1x2 = a1x1; a1x1 = noise; a1y2 = a1y1; a1y1 = o1;
        const o2 = air2[0] * noise + air2[1] * a2x1 + air2[2] * a2x2 - air2[3] * a2y1 - air2[4] * a2y2;
        a2x2 = a2x1; a2x1 = noise; a2y2 = a2y1; a2y1 = o2;
        // Strongest as the bow takes hold, then settling to `AIR_HELD` of that, then darkened.
        const settle = 1 - (1 - AIR_HELD) * clamp((t - 0.6 * swell) / (0.8 * swell), 0, 1);
        const a = (o1 * airGain1 + o2 * airGain2) * env * settle;
        dark1 += darkPole * (a - dark1);
        dark2 += darkPole * (dark1 - dark2);
        l += dark2 * airL;
        rr += dark2 * airR;
      }
      dryL[j] = (dryL[j] as number) + l;
      dryR[j] = (dryR[j] as number) + rr;
      sendL[j] = (sendL[j] as number) + l * send;
      sendR[j] = (sendR[j] as number) + rr * send;
    }
  }
  state[0] = a1x1;
  state[1] = a1x2;
  state[2] = a1y1;
  state[3] = a1y2;
  state[4] = a2x1;
  state[5] = a2x2;
  state[6] = a2y1;
  state[7] = a2y2;
  state[8] = dark1;
  state[9] = dark2;
  state[10] = gritAt;
  state[11] = gritFrom;
  state[12] = gritTo;
}

/** Writes one voice into the buses, a grain at a time (`VOICE_BLOCKS` of its `BLOCK`s), and returns the sample after its last. */
function* renderVoice(v: Voice, buses: Buses, rate: number, rand: () => number): Work<number> {
  const run = voiceRun(v, buses, rate, rand);
  for (let b = run.start; b < run.end; b += VOICE_BLOCKS * BLOCK) {
    voiceBlocks(run, b, Math.min(run.end, b + VOICE_BLOCKS * BLOCK));
    yield GRAIN;
  }
  return run.end;
}

/** A chord's voices: its notes, entering from the bottom (the rise) or the top (the fall), and the octave below its lowest. */
function chordVoices(chord: ScoredChord): Voice[] {
  const notes = [...chord.notes].sort((a, b) => a - b);
  const last = notes.length - 1;
  const voices: Voice[] = notes.map((midi, k) => {
    const order = chord.half === "rise" ? k : last - k;
    return {
      freq: hz(midi),
      onset: chord.at + order * chord.spread,
      swell: chord.swell,
      hold: chord.hold,
      release: chord.release,
      sag: chord.sag,
      level: chord.level,
      pan: last === 0 ? 0 : -NOTE_SPREAD + (2 * NOTE_SPREAD * k) / last,
      partials: PARTIALS,
      air: true,
      send: SEND,
      waverHz: WAVER_HZ + WAVER_STEP * k,
    };
  });
  const low = voices[0] as Voice;
  // The octave below swells in more slowly but dies with its lowest note.
  const swell = Math.min(chord.swell * SUB_SWELL, chord.swell + chord.hold);
  voices.push({
    ...low,
    freq: low.freq / 2,
    swell,
    hold: chord.swell + chord.hold - swell,
    partials: SUB_PARTIALS,
    air: false,
    send: SUB_SEND,
    pan: 0,
    waverHz: WAVER_HZ * SUB_WAVER,
  });
  return voices;
}

/** The town's ring: the reverb of the send, written as the wet left and right, a grain at a time (a sample of its network counts as two). */
function* reverb(sendL: Float64Array, sendR: Float64Array, rate: number): Work<{ wetL: Float64Array; wetR: Float64Array }> {
  const n = sendL.length;
  yield* large(n);
  const wetL = new Float64Array(n);
  yield GRAIN;
  yield* large(n);
  const wetR = new Float64Array(n);
  yield GRAIN;
  // What goes in: high-passed (no boom), then delayed.
  const hp = onePole(SEND_HIGHPASS_HZ, rate);
  const pre = Math.round(PRE_DELAY * rate);
  yield* large(n);
  const inL = new Float64Array(n);
  yield GRAIN;
  yield* large(n);
  const inR = new Float64Array(n);
  yield GRAIN;
  let lpL = 0, lpR = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      lpL += hp * ((sendL[i] as number) - lpL);
      lpR += hp * ((sendR[i] as number) - lpR);
      if (i + pre < n) {
        inL[i + pre] = (sendL[i] as number) - lpL;
        inR[i + pre] = (sendR[i] as number) - lpR;
      }
    }
    yield g1 - g0;
  }
  // The early reflections, as far facades, each from the other side's input for width.
  for (const [time, level, side] of EARLY) {
    const d = Math.round(time * rate);
    const src = side === 0 ? inR : inL, dst = side === 0 ? wetL : wetR;
    for (let g0 = d; g0 < n; g0 += GRAIN) {
      const g1 = Math.min(n, g0 + GRAIN);
      for (let i = g0; i < g1; i++) {
        dst[i] = (dst[i] as number) + level * (src[i - d] as number);
      }
      yield g1 - g0;
    }
  }
  // The diffusers: allpasses in series, a little longer on the right.
  for (const [ch, stretch] of [[inL, 1], [inR, 1.07]] as const) {
    for (const time of DIFFUSERS) {
      const d = Math.max(1, Math.round(time * stretch * rate));
      const buf = new Float64Array(d);
      let k = 0;
      for (let g0 = 0; g0 < n; g0 += GRAIN) {
        const g1 = Math.min(n, g0 + GRAIN);
        for (let i = g0; i < g1; i++) {
          const delayed = buf[k] as number;
          const xin = ch[i] as number;
          const v = xin + DIFFUSE_G * delayed;
          ch[i] = delayed - DIFFUSE_G * v;
          buf[k] = v;
          k = k + 1 === d ? 0 : k + 1;
        }
        yield g1 - g0;
      }
    }
  }
  // The network.
  const N = LINES.length;
  const len = LINES.map((t) => Math.round(t * rate) | 1);
  const wobble = WOBBLE_S * rate;
  const size = len.map((l) => l + Math.ceil(wobble) + 4);
  const lines = size.map((s) => new Float64Array(s));
  const write = new Int32Array(N);
  const gain = len.map((l) => 10 ** ((-3 * l) / (RT60 * rate)));
  const damp = onePole(DAMP_HZ, rate);
  const z = new Float64Array(N);
  const out = new Float64Array(N);
  // The lines' wavers: phasors at slightly different slow rates.
  const lx = new Float64Array(N), ly = new Float64Array(N), lc = new Float64Array(N), ls = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const w = (2 * Math.PI * WOBBLE_HZ * (1 + 0.37 * i)) / rate;
    lc[i] = Math.cos(w);
    ls[i] = Math.sin(w);
    lx[i] = Math.cos(i * 1.7);
    ly[i] = Math.sin(i * 1.7);
  }
  const net: Network = { N, len, wobble, size, lines, write, gain, damp, z, out, lx, ly, lc, ls, norm: 1 / Math.sqrt(N), outLp: onePole(WET_LOWPASS_HZ, rate), o: new Float64Array(2) };
  for (let g0 = 0; g0 < n; g0 += NETWORK_GRAIN) {
    const g1 = Math.min(n, g0 + NETWORK_GRAIN);
    network(net, inL, inR, wetL, wetR, g0, g1);
    yield ((g1 - g0) * GRAIN) / NETWORK_GRAIN;
  }
  return { wetL, wetR };
}

/** The reverb's network: its lines and their wavers, its damping, and the filtered outputs (`o`: left, right) carried from sample to sample. */
type Network = {
  readonly N: number; readonly len: readonly number[]; readonly wobble: number; readonly size: readonly number[]; readonly lines: readonly Float64Array[];
  readonly write: Int32Array; readonly gain: readonly number[]; readonly damp: number; readonly z: Float64Array; readonly out: Float64Array;
  readonly lx: Float64Array; readonly ly: Float64Array; readonly lc: Float64Array; readonly ls: Float64Array; readonly norm: number; readonly outLp: number;
  readonly o: Float64Array;
};

/** The network's samples from `from` up to `to`, added to the wet left and right: a plain loop, so that it runs as fast as the page can. */
function network(net: Network, inL: Float64Array, inR: Float64Array, wetL: Float64Array, wetR: Float64Array, from: number, to: number): void {
  const { N, len, wobble, size, lines, write, gain, damp, z, out, lx, ly, lc, ls, norm, outLp, o } = net;
  const SIGN = NETWORK_SIGNS;
  let oL = o[0] as number, oR = o[1] as number;
  for (let i = from; i < to; i++) {
    // Read each line, its length wavering.
    for (let k = 0; k < N; k++) {
      const xk = lx[k] as number, yk = ly[k] as number;
      lx[k] = xk * (lc[k] as number) - yk * (ls[k] as number);
      ly[k] = xk * (ls[k] as number) + yk * (lc[k] as number);
      const delay = (len[k] as number) + wobble * (1 + (ly[k] as number)) * 0.5;
      const sz = size[k] as number;
      let pos = (write[k] as number) - delay;
      while (pos < 0) pos += sz;
      const p0 = Math.floor(pos), frac = pos - p0;
      const line = lines[k] as Float64Array;
      const a = line[p0] as number, b = line[p0 + 1 === sz ? 0 : p0 + 1] as number;
      // Damped in the loop: the highs fall faster than the lows.
      const zk = (z[k] as number) + damp * (a + (b - a) * frac - (z[k] as number));
      z[k] = zk;
      out[k] = zk * (gain[k] as number);
    }
    // Hadamard mixing of eight, in three butterflies.
    for (let h = 1; h < N; h <<= 1) {
      for (let k = 0; k < N; k += h << 1) {
        for (let m = k; m < k + h; m++) {
          const u = out[m] as number, v = out[m + h] as number;
          out[m] = u + v;
          out[m + h] = u - v;
        }
      }
    }
    const l = inL[i] as number, r = inR[i] as number;
    let accL = 0, accR = 0;
    for (let k = 0; k < N; k++) {
      const fed = (out[k] as number) * norm + (k % 2 === 0 ? l : r) * (SIGN[k] as number);
      const line = lines[k] as Float64Array;
      const w = write[k] as number;
      line[w] = fed;
      write[k] = w + 1 === (size[k] as number) ? 0 : w + 1;
      if (k % 2 === 0) accL += (z[k] as number) * (SIGN[k] as number);
      else accR += (z[k] as number) * (SIGN[k] as number);
    }
    oL += outLp * (accL * 0.5 - oL);
    oR += outLp * (accR * 0.5 - oR);
    wetL[i] = (wetL[i] as number) * 0.5 + oL;
    wetR[i] = (wetR[i] as number) * 0.5 + oR;
  }
  o[0] = oL;
  o[1] = oR;
}

/** The soft knee: unchanged under `KNEE`, then bent toward `MOTIF_PEAK` and never past it. */
function knee(x: number): number {
  const a = Math.abs(x);
  if (a <= KNEE) return x;
  const room = MOTIF_PEAK - KNEE;
  return Math.sign(x) * (KNEE + room * Math.tanh((a - KNEE) / room));
}

/** A bus through tanh(`DRIVE` x) / `DRIVE`, in place, up to `end` (past which nothing was written, and silence stays silence). */
function* saturate(bus: Float64Array, end: number): Work<void> {
  for (let g0 = 0; g0 < end; g0 += GRAIN) {
    const g1 = Math.min(end, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      bus[i] = Math.tanh(DRIVE * (bus[i] as number)) / DRIVE;
    }
    yield g1 - g0;
  }
}

/**
 * The motif's samples for a score at a rate: stereo, `motifLength` long, deterministic. `reverb: false` gives the dry voice alone (for
 * tests that listen for the pause).
 */
export function renderMotif(score: MotifScore, rate: number, options: { reverb?: boolean } = {}): MotifSamples {
  return whole(motifWork(score, rate, options));
}

/** `renderMotif` as work, a grain at a time: each of its arrays made in a grain of its own, then the voices, the reverb and the mix. */
export function* motifWork(score: MotifScore, rate: number, options: { reverb?: boolean } = {}): Work<MotifSamples> {
  const n = motifLength(score, rate);
  const bus = function* (): Work<Float64Array> {
    yield* large(n);
    const b = new Float64Array(n);
    yield GRAIN;
    return b;
  };
  const buses: Buses = { dryL: yield* bus(), dryR: yield* bus(), sendL: yield* bus(), sendR: yield* bus() };
  const rand = seeded(SEED);
  let written = 0;
  for (const chord of score.chords) for (const v of chordVoices(chord)) written = Math.max(written, yield* renderVoice(v, buses, rate, rand));
  const withReverb = options.reverb !== false;
  yield* saturate(buses.dryL, written);
  yield* saturate(buses.dryR, written);
  if (withReverb) {
    yield* saturate(buses.sendL, written);
    yield* saturate(buses.sendR, written);
  }
  const wet = withReverb ? yield* reverb(buses.sendL, buses.sendR, rate) : null;
  yield* large(n);
  const left = new Float32Array(n);
  yield GRAIN;
  yield* large(n);
  const right = new Float32Array(n);
  yield GRAIN;
  const gain = MASTER * score.level;
  const fadeFrom = n - Math.round(FADE * rate);
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      let l = (buses.dryL[i] as number) * DRY, r = (buses.dryR[i] as number) * DRY;
      if (wet) {
        l += (wet.wetL[i] as number) * WET;
        r += (wet.wetR[i] as number) * WET;
      }
      const fade = i < fadeFrom ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - fadeFrom)) / (n - 1 - fadeFrom));
      left[i] = knee(l * gain * fade);
      right[i] = knee(r * gain * fade);
    }
    yield g1 - g0;
  }
  left[n - 1] = 0;
  right[n - 1] = 0;
  return { left, right, sampleRate: rate };
}
