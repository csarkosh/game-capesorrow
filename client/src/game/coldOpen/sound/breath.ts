/**
 * The runner's breath, as plain arithmetic: a loop of a few in-and-out cycles at one of two intensities, the same samples every time for
 * the same seed. It is air and nothing else: white noise shaped by a mouth, never a pitch, never a vowel.
 *
 * A cycle is an inhale, an exhale and a short rest (`Shape`). The inhale is air drawn in over the teeth and lips: brighter (a band from
 * `IN_LOW_HZ` to `IN_HIGH_HZ` with gentle peaks at 1.8, 3.2 and 5 kHz), swelling and falling as sin(pi u)^1.4. The exhale is air pushed
 * out through an open mouth: darker (`OUT_LOW_HZ` to `OUT_HIGH_HZ`, gentle peaks at 0.7, 1.4 and 2.5 kHz), louder, with a quick push and a
 * long fall. The peaks are broad (Q 1.3 to 2) and lie on a floor of the band's own noise louder than any of them, and each cycle moves
 * them by up to `WANDER` either way, so no vowel stands still in them: a whisper, not a word. The whole is rolled off over `TOP_HZ`.
 *
 * The two intensities:
 *   - settled: a runner at an easy pace, `settled.period` s a cycle, smooth, a little uneven from cycle to cycle;
 *   - frightened: running scared, faster (`frightened.period`), louder, rougher (its level shaken by smooth noise at `roughHz` to
 *     `rough` deep, a flutter of the lips and throat), and with a catch in some inhales: the breath all but stops for 45 to 75 ms
 *     (`CATCH_*`) and comes back in a gulp.
 * Each loop is `cycles` cycles drawn from the seed (lengths, levels, the catches), so it does not machine-gun, and it loops without a
 * click: it starts on an inhale's first breath of air and ends on the last cycle's rest, and the render runs on past the end and is laid
 * over its head (`loopSeam`). It is mono, in both channels: the player's own breath, close and dry. The scene paces it with the loop's
 * cycle starts (`BreathLoop.cycles`) and may play it a little faster or slower.
 */
import { GRAIN, large, bandPass, capHz, clamp, finishWork, highPass, lowPass, loopSeamWork, mixSeed, seeded, smoothNoise, tick, tune, whole, type Biquad, type Stereo, type Work } from "./dsp.js";

export type BreathKind = "settled" | "frightened";
export const BREATH_KINDS: readonly BreathKind[] = ["settled", "frightened"];

/** One cycle of a loop, seconds: when it starts, its three parts, its level (of the kind's), and its catch (into the inhale), if it has one. */
export type BreathCycle = {
  readonly start: number;
  readonly inhale: number;
  readonly exhale: number;
  readonly rest: number;
  readonly level: number;
  readonly catchAt: number | null;
  readonly catchFor: number;
};
export type BreathPlan = { readonly kind: BreathKind; readonly cycles: readonly BreathCycle[]; readonly length: number };
/** A loop's samples, and when each of its cycles starts (s). */
export type BreathLoop = Stereo & { readonly cycles: readonly number[] };

type Shape = {
  /** The mean cycle, seconds, and how much each part of a cycle varies, ± of itself. */
  readonly period: number;
  readonly jitter: number;
  /** The parts' shares of a cycle. */
  readonly inhale: number;
  readonly exhale: number;
  readonly rest: number;
  /** The inhale's and the exhale's levels, and how much a cycle's level varies, ± of itself. */
  readonly inLevel: number;
  readonly outLevel: number;
  readonly levelJitter: number;
  /** The exhale's push: the time constant of its rise, of the exhale. */
  readonly push: number;
  /** How deep the flutter shakes the level, and how fast (Hz). */
  readonly rough: number;
  readonly roughHz: number;
  /** The chance an inhale catches. */
  readonly catchChance: number;
  readonly cycles: number;
  /** The whole, of full scale. */
  readonly gain: number;
};

const SHAPES: Record<BreathKind, Shape> = {
  settled: {
    period: 1.45, jitter: 0.08, inhale: 0.4, exhale: 0.48, rest: 0.12, inLevel: 0.5, outLevel: 0.8, levelJitter: 0.1, push: 0.12,
    rough: 0.1, roughHz: 20, catchChance: 0, cycles: 4, gain: 0.11,
  },
  frightened: {
    period: 0.9, jitter: 0.14, inhale: 0.4, exhale: 0.5, rest: 0.1, inLevel: 0.65, outLevel: 1, levelJitter: 0.15, push: 0.06,
    rough: 0.5, roughHz: 32, catchChance: 0.35, cycles: 6, gain: 0.12,
  },
};

/** The inhale's band (Hz) and its peaks: centre (Hz), Q, level against the band's floor of 1. */
const IN_LOW_HZ = 700, IN_HIGH_HZ = 6500;
const IN_PEAKS: readonly [number, number, number][] = [[1800, 1.6, 0.5], [3200, 2, 0.5], [5000, 2, 0.35]];
/** The exhale's band (Hz) and its peaks. */
const OUT_LOW_HZ = 280, OUT_HIGH_HZ = 3800;
const OUT_PEAKS: readonly [number, number, number][] = [[700, 1.3, 0.5], [1400, 1.5, 0.55], [2500, 2, 0.4]];
/** Over this (Hz) the whole is rolled off, so no peak's skirt reaches the top of the rate. */
const TOP_HZ = 7500;
/** How far each cycle moves the peaks, ± of their centre. */
const WANDER = 0.08;
/** The catch: where in the inhale it falls (a share, from and over), how long (s, from and over), how far the level drops, and the gulp after (a rise of the level and its time constant, s). */
const CATCH_FROM = 0.35, CATCH_SPAN = 0.25, CATCH_MIN = 0.045, CATCH_MORE = 0.03, CATCH_FLOOR = 0.02, GULP = 0.25, GULP_S = 0.05;
const CATCH_CLOSE = 0.005, CATCH_OPEN = 0.006;
/** The render runs this far past the loop and is laid over its head, seconds. */
const OVERHANG = 0.05;
/** No two cycles closer in length than this, seconds. */
const APART = 0.008;
const BREATH_SEED = 0x0b4e_a7e5;
/** A grain of the breath, samples (each through two banks of filters). */
const BREATH_GRAIN = GRAIN / 4;

/** The cycles of a loop: their lengths, levels and catches drawn from the seed. */
export function breathPlan(kind: BreathKind, seed = 0): BreathPlan {
  const shape = SHAPES[kind];
  const rand = seeded(mixSeed(BREATH_SEED + (kind === "settled" ? 0 : 1), seed));
  const vary = (x: number, by: number): number => x * (1 + by * (2 * rand() - 1));
  const drawn: { inhale: number; exhale: number; rest: number; level: number; catchAt: number | null; catchFor: number }[] = [];
  for (let k = 0; k < shape.cycles; k++) {
    const inhale = vary(shape.period * shape.inhale, shape.jitter);
    const exhale = vary(shape.period * shape.exhale, shape.jitter);
    let rest = vary(shape.period * shape.rest, shape.jitter);
    // Never two cycles alike: a cycle too close in length to one before it rests a little longer.
    for (let tries = 0; tries < 8; tries++) {
      const len = inhale + exhale + rest;
      if (!drawn.some((d) => Math.abs(d.inhale + d.exhale + d.rest - len) < APART)) break;
      rest += 1.5 * APART;
    }
    const level = vary(1, shape.levelJitter);
    const caught = rand() < shape.catchChance;
    const at = inhale * (CATCH_FROM + CATCH_SPAN * rand());
    const span = CATCH_MIN + CATCH_MORE * rand();
    drawn.push({ inhale, exhale, rest, level, catchAt: caught ? at : null, catchFor: caught ? span : 0 });
  }
  // A frightened loop catches at least once, and never on every cycle.
  if (shape.catchChance > 0) {
    if (!drawn.some((d) => d.catchAt !== null)) {
      const d = drawn[Math.floor(shape.cycles / 2)]!;
      d.catchAt = d.inhale * (CATCH_FROM + 0.5 * CATCH_SPAN);
      d.catchFor = CATCH_MIN + 0.5 * CATCH_MORE;
    }
    if (drawn.every((d) => d.catchAt !== null)) {
      const d = drawn[0]!;
      d.catchAt = null;
      d.catchFor = 0;
    }
  }
  const cycles: BreathCycle[] = [];
  let at = 0;
  for (const d of drawn) {
    cycles.push({ start: at, ...d });
    at += d.inhale + d.exhale + d.rest;
  }
  return { kind, cycles, length: at };
}

const smooth = (u: number): number => {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
};

/** The catch's hold on the level at `tau` seconds into a cycle's inhale. */
function catchGate(c: BreathCycle, tau: number): number {
  if (c.catchAt === null || tau < c.catchAt) return 1;
  const t = tau - c.catchAt, end = c.catchFor;
  if (t < CATCH_CLOSE) return 1 - (1 - CATCH_FLOOR) * smooth(t / CATCH_CLOSE);
  if (t < end - CATCH_OPEN) return CATCH_FLOOR;
  if (t < end) return CATCH_FLOOR + (1 + GULP - CATCH_FLOOR) * smooth((t - end + CATCH_OPEN) / CATCH_OPEN);
  return 1 + GULP * Math.exp(-(t - end) / GULP_S);
}

/** A bank of a band's floor and its peaks, on one noise. */
type Bank = { hp: Biquad; lp: Biquad; floorNorm: number; peaks: Biquad[]; levels: number[]; centres: number[]; qs: number[] };

function bank(low: number, high: number, peaks: readonly [number, number, number][], rate: number): Bank {
  return {
    hp: highPass(low, 0.7, rate),
    lp: lowPass(high, 0.7, rate),
    // The band's share of white noise, so its floor comes out at about unit RMS at any rate.
    floorNorm: 1 / Math.sqrt(Math.min(1, Math.max(0.02, (2.22 * (capHz(high, rate) - low)) / rate))),
    peaks: peaks.map(([f, q]) => bandPass(f, q, rate)),
    levels: peaks.map(([, , l]) => l),
    centres: peaks.map(([f]) => f),
    qs: peaks.map(([, q]) => q),
  };
}

function bankTick(b: Bank, x: number): number {
  let y = tick(b.lp, tick(b.hp, x)) * b.floorNorm;
  for (let k = 0; k < b.peaks.length; k++) y += (b.levels[k] as number) * tick(b.peaks[k] as Biquad, x);
  return y;
}

/** A breath loop of a kind at a rate, from a seed. */
export function renderBreath(kind: BreathKind, rate: number, seed = 0): BreathLoop {
  return whole(breathWork(kind, rate, seed));
}

/** The breath as work, a grain at a time (a sample through its banks counts as four). */
export function* breathWork(kind: BreathKind, rate: number, seed = 0): Work<BreathLoop> {
  const shape = SHAPES[kind];
  const plan = breathPlan(kind, seed);
  const n = Math.round(plan.length * rate);
  const total = n + Math.round(OVERHANG * rate);
  const rand = seeded(mixSeed(BREATH_SEED ^ 0x5eed, seed * 2 + (kind === "settled" ? 0 : 1)));
  const inBank = bank(IN_LOW_HZ, IN_HIGH_HZ, IN_PEAKS, rate), outBank = bank(OUT_LOW_HZ, OUT_HIGH_HZ, OUT_PEAKS, rate);
  // Each cycle's wander of the peaks, drawn once so the overhang's first cycle is the loop's first.
  const wander = plan.cycles.map(() => [...IN_PEAKS, ...OUT_PEAKS].map(() => 1 + WANDER * (2 * rand() - 1)));
  // The flutter draws from its own stream, so it moves alike at any rate (the noise beside it draws a value a sample).
  const flutter = smoothNoise(seeded(mixSeed(BREATH_SEED ^ 0xf1, seed * 2 + (kind === "settled" ? 0 : 1))), shape.roughHz * 2, rate);
  const top = lowPass(TOP_HZ, 0.7, rate);
  yield* large(total);
  const raw = new Float64Array(total);
  let k = -1;
  const count = plan.cycles.length;
  for (let g0 = 0; g0 < total; g0 += BREATH_GRAIN) {
    const g1 = Math.min(total, g0 + BREATH_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i < n ? i / rate : (i - n) / rate;
      // Which cycle: the next one when its start has come (the overhang starts again from the first).
      if (i === n) k = -1;
      while (k + 1 < count && t >= (plan.cycles[k + 1] as BreathCycle).start) {
        k++;
        const w = wander[k] as number[];
        inBank.peaks.forEach((p, j) => tune(p, (inBank.centres[j] as number) * (w[j] as number), inBank.qs[j] as number, rate));
        outBank.peaks.forEach((p, j) => tune(p, (outBank.centres[j] as number) * (w[IN_PEAKS.length + j] as number), outBank.qs[j] as number, rate));
      }
      const c = plan.cycles[Math.max(k, 0)] as BreathCycle;
      const tau = t - c.start;
      let inEnv = 0, outEnv = 0;
      if (tau < c.inhale) inEnv = shape.inLevel * c.level * Math.sin((Math.PI * tau) / c.inhale) ** 1.4 * catchGate(c, tau);
      else if (tau < c.inhale + c.exhale) {
        const u = (tau - c.inhale) / c.exhale;
        outEnv = shape.outLevel * c.level * (1 - Math.exp(-u / shape.push)) * (1 - u) ** 1.3 * 1.35;
      }
      // The flutter is held within ±`rough` (its noise through tanh), so its crests add roughness, not spikes.
      const shake = 1 + shape.rough * Math.tanh(flutter());
      const x = 2 * rand() - 1;
      // A bank is run only while its half of the breath sounds. Its state is held through the silence, not reset; that is never heard, since
      // each half's envelope starts again from zero.
      const a = inEnv > 0 ? inEnv * bankTick(inBank, x) : 0, b = outEnv > 0 ? outEnv * bankTick(outBank, x) : 0;
      raw[i] = tick(top, (a + b) * shake);
    }
    yield ((g1 - g0) * GRAIN) / BREATH_GRAIN;
  }
  const loop = yield* loopSeamWork(raw, n);
  const s = yield* finishWork(loop, loop, shape.gain, rate);
  return { ...s, cycles: plan.cycles.map((c) => c.start) };
}
