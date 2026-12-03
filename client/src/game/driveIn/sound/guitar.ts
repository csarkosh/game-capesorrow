/**
 * The guitar under the drive: a steel-string guitar fingerpicked in G, quiet, as plain arithmetic. It is one loop, the eight-bar round
 * (`ROUND`), at one level throughout: nothing in it rises where the voice rests.
 *
 * - **A note** (`pluck`) is a string: a loop of noise one period long, less a copy of itself a sixth further round (where the pick is), read
 *   round and round and averaged with its neighbour each time, so it dulls and dies as a string does. It is `NOTE_S` long, and let go of over its
 *   last `LET_GO_S`. Each pitch is one sound, however often it is played.
 * - **The hand** (`PATTERN`): the thumb's bass on the first beat and its alternate on the third, the fingers on the half beats between; each
 *   note up to `LOOSE_S` off its time and up to a fifth softer, drawn once, so the loop has it the same each time.
 * - **The box** (`box`): two low bumps, the top rolled off, nothing under `LOWEST_HZ`; and the range a voice is in, `THIN_FROM` to `THIN_TO` Hz,
 *   thinned by `THIN_DB`. One filter, the same either side of its middle, so it delays nothing.
 * - **The room**: noise dying away in each ear, at `ROOM` of the dry.
 * - **The level**: the loop brought to `BED_DB` (dB RMS of both ears).
 *
 * **There is no seam.** A note that runs past the loop's end goes on at its start, and the box and the room are taken round the loop
 * (`convolve.ts`): the first sample is the one that follows the last.
 *
 * It is rendered at `GUITAR_RATE` whatever the context's (a buffer keeps its own rate), so there is one sound. It is some hundreds of
 * milliseconds of arithmetic, in slices (`createGuitar`, `step`) of about a millisecond, fewer of them than a title card has frames. Held while
 * it renders: two loops of both ears and the notes (about 22 MB); the loop itself is 8 MB. The same samples every time for a seed.
 */
import { mixSeed, panGains, seeded, type Stereo } from "../../coldOpen/sound/dsp.js";
import { loopThrough, transform, type Kernel } from "./convolve.js";

/** The rate it is rendered at, and its pace. */
export const GUITAR_RATE = 48_000, GUITAR_BPM = 92;
/** The loop's level: the RMS of both ears (dBFS, before the page's volume). */
export const BED_DB = -42.3;
/** A note's length and its let-go, its time's and its loudness's looseness (s, s, s, a share). */
const NOTE_S = 2.4, LET_GO_S = 0.05, LOOSE_S = 0.008, SOFTER = 0.2;
/** Nothing under this; the range thinned for the voice, and by how much. */
const LOWEST_HZ = 72, THIN_FROM = 180, THIN_TO = 5000, THIN_DB = -6;
/** The room's share of the dry, how long it is and its time constant (s). */
const ROOM = 0.12, ROOM_S = 0.8, ROOM_DIES_S = 0.22;
/** The box's filter's length (samples). */
const BOX = 16_384;
/** How many samples of a string and of the room, and how many notes put in their places, a slice does. */
const STRING_SLICE = 38_400, ROOM_SLICE = 9600, PLACE_SLICE = 4;
const GUITAR_SEED = 0x8d84_2bef;

/** A chord as the hand has it: the thumb's two notes, the middle string, and the three treble strings from the lowest. */
export type Chord = { readonly bass: string; readonly alternate: string; readonly middle: string; readonly treble: readonly [string, string, string] };
const G: Chord = { bass: "G2", alternate: "D3", middle: "G3", treble: ["B3", "D4", "G4"] };
const C: Chord = { bass: "C3", alternate: "G3", middle: "E3", treble: ["C4", "E4", "G4"] };
const D: Chord = { bass: "D3", alternate: "A3", middle: "D3", treble: ["A3", "D4", "F#4"] };
/** The eight bars. */
export const ROUND: readonly Chord[] = [G, G, C, G, G, D, C, G];
/** The loop's length, to the sample. */
export const LOOP_SAMPLES = Math.round((ROUND.length * 4 * 60 * GUITAR_RATE) / GUITAR_BPM);
/** A bar, a note each half beat: which, how loud, and where between the ears (-1 to 1). */
const PATTERN: readonly (readonly [(c: Chord) => string, number, number])[] = [
  [(c) => c.bass, 1, -0.1],
  [(c) => c.treble[1], 0.55, 0.25],
  [(c) => c.middle, 0.7, -0.05],
  [(c) => c.treble[2], 0.6, 0.3],
  [(c) => c.alternate, 0.9, -0.1],
  [(c) => c.treble[0], 0.55, 0.2],
  [(c) => c.middle, 0.7, -0.05],
  [(c) => c.treble[1], 0.6, 0.25],
];

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** A note's pitch (Hz): its name and octave, A4 440. */
export const hzOf = (note: string): number => 440 * 2 ** ((NAMES.indexOf(note.slice(0, -1)) + 12 * (Number(note.slice(-1)) + 1) - 69) / 12);

/** A string picked: `out` filled, a slice at a time. */
function* pluck(hz: number, rand: () => number, out: Float32Array): Generator<void, void> {
  const n = Math.floor(GUITAR_RATE / hz), pick = Math.floor(n / 6), decay = 0.9975 - Math.min(0.004, hz / 200_000);
  const noise = Float64Array.from({ length: n }, () => 2 * rand() - 1);
  const soft = noise.map((x, i) => (x + (i > 0 ? (noise[i - 1] as number) : 0)) / 2);
  const string = soft.map((x, i) => x - (soft[(i - pick + n) % n] as number));
  let before = 0;
  for (let from = 0; from < out.length; from += STRING_SLICE) {
    before = sound(string, out, from, Math.min(out.length, from + STRING_SLICE), before, decay);
    yield;
  }
}
function sound(string: Float64Array, out: Float32Array, from: number, to: number, before: number, decay: number): number {
  const n = string.length, rise = 0.002 * GUITAR_RATE, fall = LET_GO_S * GUITAR_RATE;
  for (let i = from, at = from % n; i < to; i++) {
    const x = string[at] as number;
    out[i] = x * Math.min(1, i / rise, (out.length - i) / fall);
    string[at] = decay * 0.5 * (x + before);
    before = x;
    if (++at === n) at = 0;
  }
  return before;
}

/** A note put in its place in the loop: what runs past the end goes on at the start. */
function place(note: Float32Array, left: Float32Array, right: Float32Array, at: number, gl: number, gr: number): void {
  const n = left.length;
  for (let i = 0, j = ((at % n) + n) % n; i < note.length; i++) {
    left[j] = (left[j] as number) + (note[i] as number) * gl;
    right[j] = (right[j] as number) + (note[i] as number) * gr;
    if (++j === n) j = 0;
  }
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** The box and the thinning at a frequency: a gain. */
function boxAt(f: number): number {
  if (f < LOWEST_HZ) return 0;
  const body = (1 + 0.9 * Math.exp(-(((f - 105) / 30) ** 2)) + 0.6 * Math.exp(-(((f - 210) / 45) ** 2))) / (1 + (f / 6500) ** 4);
  return body * (1 - clamp01((f - THIN_FROM) / 120) * clamp01((THIN_TO - f) / 1500) * (1 - 10 ** (THIN_DB / 20)));
}
/** The box as a kernel, its middle at `BOX` / 2: in slices, each the first time its arithmetic is run, which is slow. */
function* box(): Generator<void, Kernel> {
  const re = new Float64Array(BOX), im = new Float64Array(BOX), left = new Float64Array(BOX);
  for (let k = 0; k <= BOX / 2; k++) re[k] = re[(BOX - k) % BOX] = boxAt((k * GUITAR_RATE) / BOX);
  yield;
  const fft = transform(BOX);
  yield;
  fft(re, im);
  yield;
  // A Blackman window: what its edge at `LOWEST_HZ` lets through a few hertz under is some 75 dB down.
  for (let i = 0; i < BOX; i++) {
    const u = (2 * Math.PI * i) / BOX;
    left[i] = ((re[(i + BOX / 2) % BOX] as number) / BOX) * (0.42 - 0.5 * Math.cos(u) + 0.08 * Math.cos(2 * u));
  }
  yield;
  return { left, right: left };
}
/** The room in one ear. */
function* roomOf(rand: () => number): Generator<void, Float64Array> {
  const out = new Float64Array(Math.round(ROOM_S * GUITAR_RATE));
  for (let from = 0; from < out.length; from += ROOM_SLICE) {
    for (let i = from; i < Math.min(out.length, from + ROOM_SLICE); i++) {
      out[i] = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()) * Math.exp(-i / (ROOM_DIES_S * GUITAR_RATE));
    }
    yield;
  }
  return out;
}

/** A loop of silence, each ear made in a slice of its own: 4 MB put to zero. */
function* ears(): Generator<void, Stereo> {
  const left = new Float32Array(LOOP_SAMPLES);
  yield;
  const right = new Float32Array(LOOP_SAMPLES);
  yield;
  return { left, right, sampleRate: GUITAR_RATE };
}

/** The sum of both ears' squares over a stretch. */
function power(left: Float32Array, right: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (left[i] as number) ** 2 + (right[i] as number) ** 2;
  return sum;
}
/** `dry` with `share` of `wet` added, at `gain`, over a stretch. */
function mix(dry: Float32Array, wet: Float32Array, share: number, gain: number, from: number, to: number): void {
  for (let i = from; i < to; i++) dry[i] = gain * ((dry[i] as number) + share * (wet[i] as number));
}
/** The loop in eight parts, for a pass over it. */
const PARTS: readonly (readonly [number, number])[] = Array.from({ length: 8 }, (_, k) => [Math.floor((k * LOOP_SAMPLES) / 8), Math.floor(((k + 1) * LOOP_SAMPLES) / 8)]);

function* render(seed: number): Generator<void, Stereo> {
  const rand = seeded(seed === 0 ? GUITAR_SEED : mixSeed(GUITAR_SEED, seed));
  const notes = new Map<string, Float32Array>();
  const hits = ROUND.flatMap((chord, bar) =>
    PATTERN.map(([of, loud, pan], k) => ({ note: of(chord), at: ((4 * bar + k / 2) * 60) / GUITAR_BPM + LOOSE_S * (2 * rand() - 1), gain: loud * (1 - SOFTER * rand()), pan })));
  for (const { note } of hits) {
    if (notes.has(note)) continue;
    const out = new Float32Array(NOTE_S * GUITAR_RATE);
    notes.set(note, out);
    yield* pluck(hzOf(note), rand, out);
  }
  // The picked strings, then through the box into the second loop, then the room of that back into the first.
  const first = yield* ears(), dry = yield* ears();
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i]!, [gl, gr] = panGains(h.pan);
    place(notes.get(h.note)!, first.left, first.right, Math.round(h.at * GUITAR_RATE), gl * h.gain, gr * h.gain);
    if (i % PLACE_SLICE === PLACE_SLICE - 1) yield;
  }
  notes.clear();
  yield* loopThrough(first, dry, yield* box(), BOX / 2);
  const left = yield* roomOf(rand), right = yield* roomOf(rand);
  yield* loopThrough(dry, first, { left, right }, 0);
  const wet = first;
  let drySq = 0, wetSq = 0, sum = 0;
  for (const [from, to] of PARTS) {
    drySq += power(dry.left, dry.right, from, to);
    wetSq += power(wet.left, wet.right, from, to);
    yield;
  }
  const share = ROOM * Math.sqrt(drySq / wetSq);
  for (const [from, to] of PARTS) {
    mix(dry.left, wet.left, share, 1, from, to);
    mix(dry.right, wet.right, share, 1, from, to);
    sum += power(dry.left, dry.right, from, to);
    yield;
  }
  const gain = 10 ** (BED_DB / 20) / Math.sqrt(sum / (2 * LOOP_SAMPLES));
  for (const [from, to] of PARTS) {
    mix(dry.left, wet.left, 0, gain, from, to);
    mix(dry.right, wet.right, 0, gain, from, to);
    yield;
  }
  return dry;
}

export type GuitarRender = {
  /** Runs one slice; true once the whole is rendered. */
  step(): boolean;
  /** The loop, once done. */
  result(): Stereo;
};

/** The loop, to be rendered a slice at a time. */
export function createGuitar(seed = 0): GuitarRender {
  const slices = render(seed);
  let out: Stereo | null = null;
  return {
    step() {
      if (out === null) {
        const { value, done } = slices.next();
        if (done === true) out = value;
      }
      return out !== null;
    },
    result() {
      if (out === null) throw new Error("the guitar is not rendered yet");
      return out;
    },
  };
}

/** The loop, whole (as `createGuitar` renders it, slice by slice). */
export function renderGuitar(seed = 0): Stereo {
  const r = createGuitar(seed);
  while (!r.step());
  return r.result();
}
