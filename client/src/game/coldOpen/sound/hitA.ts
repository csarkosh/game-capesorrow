/**
 * Hit A, the metallic slam: a visit's hit as a heavy steel door slammed by something that should not be able to, as plain arithmetic.
 * `HIT_A_LENGTH` long, at its loudest on its first millisecond and out of the way of what follows within half a second.
 *
 * - **The strike**: the crack's click and a burst of bright noise (`STRIKE_FROM` to `STRIKE_TO` Hz) dying in `STRIKE_DECAY`.
 * - **The slam**: a knock falling from `SLAM_FROM` to `SLAM_TO` Hz within `SLAM_FALL`, driven into tanh (`SLAM_DRIVE`) so it lands
 *   flat and heavy, dying on `SLAM_DECAY`; under it a burst of low noise.
 * - **The steel**: the motif's own inharmonic modes (`STEEL`: 1, 1.506, 2.756, 3.42, 4.13 and 5.404 times `STEEL_HZ`, and three higher
 *   for the clang), each struck as a pair a fraction apart so it beats, each starting `BEND` sharp and sagging to its pitch over
 *   `BEND_TIME` (the plate bent by the blow) and then sinking `SAG` under it, a sickening sag, the higher dying faster; its upper modes then made rough by the roar's own growl
 *   (`GROWL_HZ`) from `GROWL_AT`, so the ring is not clean, and the right ear hears the steel `LATE` after the left, so it is wide.
 * - The whole through a gentle soft clip (`DRIVE`), bounded at `TOP_HZ`, and faded to exact silence over its last `END` seconds.
 *
 * The same samples every time for a seed.
 */
import { GRAIN, bandNoiseWork, capHz, fadeTail, finishWork, gridNoise, large, lowNorm, lowPass, mixSeed, panGains, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s). */
export const HIT_A_LENGTH = 1;
/** The strike: its click (s), its burst's band (Hz) and time constant (s), and its level. */
const CLICK = 0.0012, STRIKE_FROM = 1800, STRIKE_TO = 12_000, STRIKE_DECAY = 0.007, STRIKE_LEVEL = 0.9, CLICK_LEVEL = 0.6;
/** The slam: its pitch from and to (Hz), how fast it falls (s), its decay (s), drive and level; the low noise's low-pass (Hz), decay (s) and level. */
const SLAM_FROM = 150, SLAM_TO = 46, SLAM_FALL = 0.035, SLAM_DECAY = 0.045, SLAM_DRIVE = 4, SLAM_LEVEL = 0.4;
const THUMP_HZ = 600, THUMP_DECAY = 0.03, THUMP_LEVEL = 0.35, THUMP_GRID_HZ = 24_000;
/** The steel: its lowest mode (Hz); each mode's ratio, level, place in the field and decay (s); the beat within a pair (of the mode). */
export const STEEL_HZ = 176;
const STEEL: readonly [number, number, number, number][] = [
  [1, 1.0, 0, 0.16],
  [1.506, 1.2, -0.45, 0.14],
  [2.756, 1.3, 0.4, 0.12],
  [3.42, 1.1, -0.25, 0.1],
  [4.13, 1.0, 0.3, 0.085],
  [5.404, 0.8, -0.5, 0.07],
  [7.11, 0.65, 0.55, 0.055],
  [9.37, 0.5, -0.6, 0.04],
  [12.83, 0.35, 0.2, 0.03],
];
const STEEL_BEAT = 0.006;
/** How sharp the steel starts (a share of its pitch) and over how long it sags to it (s); then how far under it it sinks, over how long (s). */
const BEND = 0.045, BEND_TIME = 0.05, SAG = 0.035, SAG_TIME = 0.6;
/** The growl that roughens the upper modes: its rate (Hz, the roar's), from when (s), how deep, and from which mode. */
const GROWL_HZ = 31, GROWL_AT = 0.03, GROWL_DEPTH = 0.55, GROWL_FROM_MODE = 2;
/** How much later the right ear hears the steel (s). */
const LATE = 0.0005;
/** The whole's drive into its soft clip, its top (Hz), its fade to silence (s), and its gain of full scale. */
const DRIVE = 1.4, TOP_HZ = 13_000, END = 0.15, GAIN = 0.62;
const HIT_A_SEED = 0x417a_51a3;
/** A grain of the steel's partials, samples. */
const STEEL_GRAIN = GRAIN / 16;

/** Hit A at a rate: `HIT_A_LENGTH` long, struck at once, ending in exact silence. */
export function renderHitA(rate: number, seed = 0): Stereo {
  return whole(hitAWork(rate, seed));
}

/** Hit A as work, a grain at a time (a sample of its eighteen partials counts as sixteen). */
export function* hitAWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(HIT_A_LENGTH * rate);
  const rand = seeded(mixSeed(HIT_A_SEED, seed));
  const strikeN = Math.round(0.06 * rate);
  const burst = yield* bandNoiseWork(seeded(mixSeed(HIT_A_SEED ^ 0xb5, seed)), strikeN, STRIKE_FROM, STRIKE_TO, rate);
  const thump = lowPass(THUMP_HZ, Math.SQRT1_2, rate), thumpNorm = lowNorm(THUMP_HZ, 48_000);
  const thumpNoise = gridNoise(seeded(mixSeed(HIT_A_SEED ^ 0x7f, seed)), THUMP_GRID_HZ, rate);
  const partials = STEEL.flatMap(([ratio, level, pan, decay], mode) =>
    [1 - STEEL_BEAT / 2, 1 + STEEL_BEAT / 2].map((detune) => {
      const [l, r] = panGains(pan);
      return { hz: STEEL_HZ * ratio * detune, level: level / 2, l, r, decay, growl: mode >= GROWL_FROM_MODE, phase: 2 * Math.PI * rand(), at: 0 };
    }),
  );
  const late = Math.round(LATE * rate);
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n), steelR = new Float64Array(n + late);
  yield GRAIN;
  let phase = 0;
  const click = Math.round(CLICK * rate);
  for (let g0 = 0; g0 < n; g0 += STEEL_GRAIN) {
    const g1 = Math.min(n, g0 + STEEL_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      // The strike and the slam, in the middle.
      let m = i < click ? CLICK_LEVEL * (0.5 + 0.5 * Math.cos((Math.PI * i) / click)) : 0;
      if (i < strikeN) m += STRIKE_LEVEL * (burst[i] as number) * Math.exp(-t / STRIKE_DECAY);
      phase += (2 * Math.PI * (SLAM_TO + (SLAM_FROM - SLAM_TO) * Math.exp(-t / SLAM_FALL))) / rate;
      const knock = Math.exp(-t / SLAM_DECAY) * Math.sin(phase);
      m += (SLAM_LEVEL * Math.tanh(SLAM_DRIVE * knock)) / Math.tanh(SLAM_DRIVE);
      m += THUMP_LEVEL * Math.exp(-t / THUMP_DECAY) * tick(thump, thumpNoise()) * thumpNorm;
      // The steel: bent at the blow, sagging to its pitch, the upper modes roughened by the growl.
      const bend = 1 + BEND * Math.exp(-t / BEND_TIME) - SAG * Math.min(1, t / SAG_TIME);
      const growl = t < GROWL_AT ? 1 : 1 - GROWL_DEPTH * Math.min(1, (t - GROWL_AT) / 0.05) * (0.5 + 0.5 * Math.sin(2 * Math.PI * GROWL_HZ * (t - GROWL_AT)));
      let sl = 0, sr = 0;
      for (const p of partials) {
        p.at += (2 * Math.PI * capHz(p.hz * bend, rate)) / rate;
        const v = p.level * Math.exp(-t / p.decay) * Math.sin(p.at + p.phase) * (p.growl ? growl : 1);
        sl += v * p.l;
        sr += v * p.r;
      }
      left[i] = m + sl;
      right[i] = m;
      steelR[i + late] = sr;
    }
    yield ((g1 - g0) * GRAIN) / STEEL_GRAIN;
  }
  const tops = [lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate)];
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      left[i] = tick(tops[1]!, tick(tops[0]!, Math.tanh(DRIVE * (left[i] as number)) / DRIVE));
      right[i] = tick(tops[3]!, tick(tops[2]!, Math.tanh(DRIVE * ((right[i] as number) + (steelR[i] as number))) / DRIVE));
    }
    yield g1 - g0;
  }
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, GAIN, rate);
}
