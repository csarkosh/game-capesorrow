/**
 * The creature's joints as they twitch: dry snaps, and a wet creak, as plain arithmetic. `SNAP_VARIANTS` renders: the first are dry snaps
 * (a joint cracking: a few pops a few milliseconds apart, `POPS`, each ringing a hard, small body), the last (`SNAP_WET`) a wet creak (a
 * joint turned against its gristle: slips quickening, each ringing a soft body, under a wet squelch that sweeps up). Each is struck at
 * once and held under its strike (`holdUnderStrikeWork`), the same in both ears (the scene places it), and fades to exact silence.
 *
 * - **A pop**: a raised cosine `POP` seconds long, of unit area (so it rings the same at any rate), into a bank of resonators: the bone's
 *   (`BONE`: three modes from 1.9 to 4.7 kHz, damped within tens of milliseconds) and the knock's (`KNOCK`: two low modes), each variant's
 *   body moved by up to `BODY_SHIFT`; and a burst of bright noise (`TICK_FROM` to `TICK_TO` Hz) over its first `TICK` seconds.
 * - **The wet creak**: slips from `SLIP_FROM` to `SLIP_TO` a second, each gap ±`SLIP_JITTER` of itself, each a pop into the soft body
 *   (`GRISTLE`) and louder as it goes; under them noise (`WET_FROM` to `WET_TO` Hz) shaken by the slips and swept by a band-pass from
 *   `SQUELCH_FROM` to `SQUELCH_TO` Hz: the wet.
 *
 * The same samples every time for a variant and a seed.
 */
import { GRAIN, bandPass, fadeTail, finishWork, gridNoise, highPass, holdUnderStrikeWork, lowPass, mixSeed, resonator, ring, seeded, tune, whole, tick, type Stereo, type Work } from "./dsp.js";

/** How many snaps are rendered, and which of them is the wet creak (the last). */
export const SNAP_VARIANTS = 4;
export const SNAP_WET = SNAP_VARIANTS - 1;
/** Each dry snap: its length (s) and its pops (s from its start, and each one's strength). */
const DRY: readonly { readonly length: number; readonly pops: readonly (readonly [number, number])[] }[] = [
  { length: 0.09, pops: [[0, 1], [0.006, 0.55], [0.017, 0.35]] },
  { length: 0.11, pops: [[0, 1], [0.009, 0.7], [0.013, 0.4], [0.031, 0.3]] },
  { length: 0.08, pops: [[0, 1], [0.004, 0.45]] },
];
/** A pop's length (s); its bright tick's band (Hz), length (s) and level. */
const POP = 0.00025, TICK_FROM = 2000, TICK_TO = 9000, TICK = 0.003, TICK_LEVEL = 0.35;
/** The bone's modes and the knock's: (Hz, ring time to -60 dB in s, level). */
const BONE: readonly (readonly [number, number, number])[] = [[1900, 0.03, 0.9], [3100, 0.02, 0.7], [4700, 0.012, 0.5]];
const KNOCK: readonly (readonly [number, number, number])[] = [[260, 0.06, 0.8], [420, 0.045, 0.6]];
/** How far a variant's body is moved (a share of each mode). */
const BODY_SHIFT = 0.08;
/** The wet creak: its length (s); its slips' rates from and to (a second) and their jitter; its soft body (Hz, ring time, level). */
const WET_LENGTH = 0.38, SLIP_FROM = 28, SLIP_TO = 70, SLIP_JITTER = 0.3;
const GRISTLE: readonly (readonly [number, number, number])[] = [[180, 0.08, 0.9], [430, 0.06, 0.8], [960, 0.04, 0.6], [1700, 0.03, 0.4]];
/** The wet: its noise's band (Hz), its sweep (Hz), width (Q), level and what of it sounds between slips; when the slips have died away (s). */
const WET_FROM = 400, WET_TO = 2500, SQUELCH_FROM = 700, SQUELCH_TO = 1500, SQUELCH_Q = 3, WET_LEVEL = 0.3, WET_FLOOR = 0.03, SLIPS_END = 0.3;
/** What follows the strike is held under, the fade to silence (s), and the whole, of full scale. */
const HOLD = 0.85, END = 0.01, GAIN = 0.3;
/** The noise's grid (Hz), and what brings grid noise of the band's width to about an RMS of one. */
const NOISE_GRID_HZ = 24_000, NOISE_NORM = 1.7;
const SNAP_SEED = 0x5a4b_0e57;
/** A grain of the body's resonators and the noises' filters, samples. */
const BODY_GRAIN = GRAIN / 4;

/** A snap at a rate (`variant` from 0 to `SNAP_VARIANTS` - 1; the last is the wet creak): struck at once, ending in exact silence. */
export function renderSnap(variant: number, rate: number, seed = 0): Stereo {
  return whole(snapWork(variant, rate, seed));
}

/**
 * Noise on a fixed grid in time (so the same sound at any rate) bounded to a band by two high-passes and four low-passes, each run ahead
 * on it first so its first sample is already in the band, at about an RMS of one.
 */
function banded(noise: () => number, lo: number, hi: number, rate: number): () => number {
  const chain = [highPass(lo, Math.SQRT1_2, rate), highPass(lo, Math.SQRT1_2, rate), ...Array.from({ length: 4 }, () => lowPass(hi, Math.SQRT1_2, rate))];
  const k = NOISE_NORM * Math.sqrt(NOISE_GRID_HZ / (2 * (hi - lo)));
  const next = (): number => {
    let v = noise();
    for (const f of chain) v = tick(f, v);
    return v * k;
  };
  for (let i = 0; i < Math.round(0.005 * rate); i++) next();
  return next;
}

/** A pop's samples: a raised cosine of unit area, so a resonator rings to the same level at any rate. */
function popShape(rate: number): Float64Array {
  const m = Math.max(1, Math.round(POP * rate));
  const shape = Float64Array.from({ length: m }, (_, k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (k + 0.5)) / m));
  const area = shape.reduce((a, b) => a + b, 0);
  return shape.map((v) => v / area);
}

/** A snap as work, a grain at a time (a sample of its resonators and filters counts as four). */
export function* snapWork(variant: number, rate: number, seed = 0): Work<Stereo> {
  const v = Math.min(SNAP_VARIANTS - 1, Math.max(0, Math.floor(variant)));
  const rand = seeded(mixSeed(SNAP_SEED ^ v, seed));
  const shift = (): number => 1 + BODY_SHIFT * (2 * rand() - 1);
  const wet = v === SNAP_WET;
  const length = wet ? WET_LENGTH : (DRY[v] as (typeof DRY)[number]).length;
  const n = Math.round(length * rate);
  // Where the pops fall (samples) and how hard: the dry snap's own, or the creak's slips, quickening.
  const pops: [number, number][] = [];
  if (!wet) for (const [at, strength] of (DRY[v] as (typeof DRY)[number]).pops) pops.push([Math.round(at * rate), strength]);
  else {
    for (let t = 0; t < SLIPS_END; ) {
      const u = t / SLIPS_END;
      pops.push([Math.round(t * rate), t === 0 ? 1 : 0.35 + 0.45 * u]);
      t += (1 / (SLIP_FROM + (SLIP_TO - SLIP_FROM) * u)) * (1 + SLIP_JITTER * (2 * rand() - 1));
    }
  }
  const body = (wet ? GRISTLE : [...BONE, ...KNOCK]).map(([hz, t60, level]) => resonator(hz * shift(), t60, level, rate));
  const shape = popShape(rate);
  const excite = new Float64Array(n);
  for (const [at, strength] of pops) for (let k = 0; k < shape.length && at + k < n; k++) excite[at + k] = (excite[at + k] as number) + strength * (shape[k] as number);
  const tickN = Math.min(n, Math.round(TICK * rate));
  const tickNoise = banded(gridNoise(seeded(mixSeed(SNAP_SEED ^ 0x7c ^ v, seed)), NOISE_GRID_HZ, rate), TICK_FROM, TICK_TO, rate);
  const wetNoise = wet ? banded(gridNoise(seeded(mixSeed(SNAP_SEED ^ 0xe7, seed)), NOISE_GRID_HZ, rate), WET_FROM, WET_TO, rate) : null;
  const squelch = bandPass(SQUELCH_FROM, SQUELCH_Q, rate);
  const left = new Float64Array(n);
  // The wet's shake: the slips' own train, smoothed (a few milliseconds).
  let shake = 0;
  const smooth = 1 - Math.exp(-1 / (0.004 * rate));
  for (let g0 = 0; g0 < n; g0 += BODY_GRAIN) {
    const g1 = Math.min(n, g0 + BODY_GRAIN);
    for (let i = g0; i < g1; i++) {
      const x = excite[i] as number;
      let y = 0;
      for (const r of body) y += ring(r, x);
      if (i < tickN) y += TICK_LEVEL * tickNoise() * (1 - i / tickN);
      if (wetNoise !== null) {
        const t = i / rate;
        if (i % 32 === 0) tune(squelch, SQUELCH_FROM + (SQUELCH_TO - SQUELCH_FROM) * Math.min(1, t / SLIPS_END), SQUELCH_Q, rate);
        shake += (Math.min(1, x * rate * POP) - shake) * smooth;
        const fade = t < SLIPS_END ? 1 : Math.max(0, 1 - (t - SLIPS_END) / (length - SLIPS_END));
        y += WET_LEVEL * tick(squelch, wetNoise()) * (WET_FLOOR + 4 * shake) * fade;
      }
      left[i] = y;
    }
    yield ((g1 - g0) * GRAIN) / BODY_GRAIN;
  }
  const right = left.slice();
  yield* holdUnderStrikeWork(left, right, HOLD, rate);
  fadeTail(left, Math.round(END * rate));
  for (let i = 0; i < n; i++) right[i] = left[i] as number;
  return yield* finishWork(left, right, GAIN, rate);
}
