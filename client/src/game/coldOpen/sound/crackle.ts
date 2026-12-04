/**
 * The crackle: the sound of a glimpse of the creature in the scare's build, as plain arithmetic. About 80 ms (`CRACKLE_LENGTH`) of
 * bit-grained noise (a value held for each step of a `GRAIN_HZ` grid, cut to a few levels: `STEPS`) broken into bursts (`BURST` seconds
 * each, some near silent), through a band-pass at `BAND_HZ` with its skirts bounded (a high-pass under it, two low-passes over it), with a
 * few clicks in it (`CRACKLE_CLICKS`: a grain of the grid struck `CLICK` times as hard), struck at full on its first sample (the filters
 * are run ahead), falling by half over its length and ending in exact silence. The grain is drawn on a fixed grid in time, so it is the
 * same sound at any rate; each ear its own stream, the clicks in both. The same samples every time for a seed.
 */
import { GRAIN, bandPass, fadeTail, finishWork, highPass, lowPass, mixSeed, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s), and where its clicks fall (s from its start). */
export const CRACKLE_LENGTH = 0.08;
export const CRACKLE_CLICKS: readonly number[] = [0.0045, 0.021, 0.038, 0.059];

/** The grain's grid (Hz) and the levels a grain is cut to either side of nothing. */
const GRAIN_HZ = 7000, STEPS = 3;
/** The bursts: each this long (s), at a level drawn from `BURST_LOW` to 1, or, one in `GAP_ODDS`, near silent (`GAP_LEVEL`). */
const BURST = 0.008, BURST_LOW = 0.35, GAP_ODDS = 5, GAP_LEVEL = 0.06;
/** A click, against a grain at full. */
const CLICK = 3;
/** The band (Hz) and its width (Q); under it (Hz) and over it (Hz). */
const BAND_HZ = 3200, Q = 0.8, UNDER_HZ = 700, OVER_HZ = 9000;
/** How far it falls over its length, its fade to silence (s), and the whole, of full scale. */
const FALL = 0.5, END = 0.003, GAIN = 0.2;
const CRACKLE_SEED = 0xc7ac_41e5;
/** A grain of an ear, samples (each through four filters). */
const EAR_GRAIN = GRAIN / 8;

/** The crackle at a rate: `CRACKLE_LENGTH` long, loudest from its first sample, ending in exact silence. */
export function renderCrackle(rate: number, seed = 0): Stereo {
  return whole(crackleWork(rate, seed));
}

/** The crackle as work, a grain at a time (a sample through its filters counts as eight). */
export function* crackleWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(CRACKLE_LENGTH * rate);
  // The bursts' levels, drawn once for both ears.
  const draw = seeded(mixSeed(CRACKLE_SEED ^ 0xb0, seed));
  const bursts = Array.from({ length: Math.ceil(CRACKLE_LENGTH / BURST) + 1 }, (_, k) => (k > 0 && Math.floor(draw() * GAP_ODDS) === 0 ? GAP_LEVEL : BURST_LOW + (1 - BURST_LOW) * draw()));
  // The band's own gain grows with the root of the rate (it is set for noise drawn a sample); the grain is drawn on a fixed grid, so that is taken back.
  const gridGain = Math.sqrt(48_000 / rate);
  // The filters run on the grain a little before it begins, so its first sample is already full.
  const lead = Math.round(0.003 * rate);
  const out: Float64Array[] = [];
  for (const ear of [0x1e, 0x41]) {
    const rand = seeded(mixSeed(CRACKLE_SEED ^ ear, seed));
    const chain = [highPass(UNDER_HZ, 0.7, rate), bandPass(BAND_HZ, Q, rate), lowPass(OVER_HZ, 0.7, rate), lowPass(OVER_HZ, 0.7, rate)];
    let grain = -1, value = 0;
    /** The grain at time t (s): a value held for each step of the grid, cut to `STEPS` levels either side of nothing, a click where one falls. */
    const at = (t: number): number => {
      const g = Math.floor(t * GRAIN_HZ);
      if (g !== grain) {
        grain = g;
        value = Math.round((2 * rand() - 1) * STEPS) / STEPS;
        for (const c of CRACKLE_CLICKS) if (Math.floor(c * GRAIN_HZ) === g) value = (grain % 2 === 0 ? 1 : -1) * CLICK;
      }
      const b = bursts[Math.max(0, Math.floor(t / BURST))] as number;
      return Math.abs(value) > 1 ? value : value * b;
    };
    const run = (x: number): number => {
      let y = x;
      for (const f of chain) y = tick(f, y);
      return y;
    };
    for (let i = -lead; i < 0; i++) run(at(i / rate));
    const ch = new Float64Array(n);
    for (let g0 = 0; g0 < n; g0 += EAR_GRAIN) {
      const g1 = Math.min(n, g0 + EAR_GRAIN);
      for (let i = g0; i < g1; i++) {
        ch[i] = run(at(i / rate)) * gridGain * (1 - (FALL * i) / n);
      }
      yield ((g1 - g0) * GRAIN) / EAR_GRAIN;
    }
    fadeTail(ch, Math.round(END * rate));
    out.push(ch);
  }
  return yield* finishWork(out[0] as Float64Array, out[1] as Float64Array, GAIN, rate);
}
