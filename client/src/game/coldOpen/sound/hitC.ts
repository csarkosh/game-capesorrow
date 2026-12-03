/**
 * Hit C, the static and the cry: a visit's hit as the scene's own static bursting over everything, and out of it a bowed tone that cries
 * like a throat, as plain arithmetic. `HIT_C_LENGTH` long, at its loudest within its first milliseconds and out of the way of what follows
 * within half a second.
 *
 * - **The static**: the crackle's own grain (a value held for each step of a `GRAIN_HZ` grid, cut to `STEPS` levels) at full on its first
 *   sample, broken into bursts (`BURST` seconds each, ever more of them near silent as it goes: `GAPS_FROM` to `GAPS_TO`), with a few
 *   grains struck `CLICK` times as hard (`CLICKS`), bounded to `STATIC_FROM` to `STATIC_TO` Hz, driven into tanh (`STATIC_DRIVE`) so it is
 *   dense and harsh; held whole for `STATIC_HELD`, then gone on
 *   `STATIC_DECAY`. Each ear its own stream, so it is wide.
 * - **The cry**: a bowed tone (a sawtooth's partials, 1/k, to `TONE_TOP` Hz), coming in from `CRY_AT` over `CRY_IN`, its pitch rising
 *   from `PITCH_FROM` to `PITCH_PEAK` Hz and sagging to `PITCH_LAST` as it goes, wavering wider as it goes (`VIBRATO_HZ`, `VIBRATO_FROM` to
 *   `VIBRATO_TO` of its pitch) and unsteady under the bow (`BOW`: its level shaken `BOW_HZ` times a second); with an undertone an octave
 *   down (`UNDER`: the throat's break) and the motif's own wrong interval over it (`WRONG`, 1.506 times its pitch); voiced through two
 *   throat-like resonances (`THROAT_HZ`), a breath torn through it (`RASP`: noise from `RASP_FROM` to `RASP_TO` Hz, pulsed with its
 *   cycle), held for `CRY_HELD` and gone on `CRY_DECAY`. The right ear hears it `LATE` after the left.
 * - Everything after its strike held under `HOLD` of the strike's loudest (`holdUnderStrikeWork`), bounded at `TOP_HZ`, and faded to
 *   exact silence over its last `END` seconds.
 *
 * The same samples every time for a seed.
 */
import {
  GRAIN, bandPass, fadeTail, finishWork, gridNoise, highPass, holdUnderStrikeWork, large, lowPass, mixSeed, noiseNorm, seeded, smoothNoise, tick, whole, type Stereo, type Work,
} from "./dsp.js";

/** Its length (s). */
export const HIT_C_LENGTH = 1.05;
/** The static's grain: its grid (Hz) and its levels; its bursts (s) and the share of them near silent from its start to its end, and how near. */
const GRAIN_HZ = 9000, STEPS = 3, BURST = 0.006, GAPS_FROM = 0.08, GAPS_TO = 0.7, GAP_LEVEL = 0.05;
/** Its struck grains (s) and how much harder; its band (Hz); how long it holds whole (s), its decay after (s), its drive and its level. */
export const CLICKS: readonly number[] = [0.0135, 0.031, 0.052, 0.074];
const CLICK = 2, STATIC_FROM = 500, STATIC_TO = 9000, STATIC_HELD = 0.07, STATIC_DECAY = 0.045, STATIC_DRIVE = 1.5, STATIC_LEVEL = 0.6;
/** The cry: when it begins and how long it comes in over (s); its pitch from, at its peak, and last (Hz), and when it peaks (s). */
export const CRY_AT = 0.035, PITCH_FROM = 560, PITCH_PEAK = 790, PITCH_LAST = 690;
const CRY_IN = 0.04, PITCH_TOP_AT = 0.14;
/** Its partials' top (Hz); its waver's rate (Hz) and depth from and to (of its pitch); the bow's shake (Hz) and depth; its jitter. */
const TONE_TOP = 9000, VIBRATO_HZ = 6.3, VIBRATO_FROM = 0.006, VIBRATO_TO = 0.03, BOW_HZ = 90, BOW = 0.3, JITTER_HZ = 30, JITTER = 0.008;
/** The undertone an octave down and the wrong interval over it (their levels against the tone), and the motif's ratio. */
const UNDER = 0.3, WRONG = 0.22, WRONG_RATIO = 1.506;
/** The throat: its two resonances (Hz) and their widths (Q), their share against the dry tone. */
const THROAT_HZ: readonly number[] = [1150, 2750];
const THROAT_Q = 4, THROAT = 0.7;
/** The breath torn through it: noise from `RASP_FROM` to `RASP_TO` Hz, pulsed by its own cycle, at this level against the tone. */
const RASP_FROM = 1800, RASP_TO = 7000, RASP = 0.5, RASP_GRID_HZ = 24_000;
/** How long it holds (s) and its decay after (s), its level against the static, and how much later the right ear hears it (s). */
const CRY_HELD = 0.16, CRY_DECAY = 0.075, CRY_LEVEL = 0.75, LATE = 0.0004;
/** What follows the strike is held under, the top (Hz), the fade to silence (s), and the whole, of full scale. */
const HOLD = 0.85, TOP_HZ = 12_000, END = 0.15, GAIN = 0.8;
const HIT_C_SEED = 0x417c_c41e;
/** A grain of the cry's partials, samples. */
const TONE_GRAIN = GRAIN / 16;

/** Hit C at a rate: `HIT_C_LENGTH` long, struck at once, ending in exact silence. */
export function renderHitC(rate: number, seed = 0): Stereo {
  return whole(hitCWork(rate, seed));
}

/** The static's level at `t` (s): whole for `STATIC_HELD`, then dying. */
function staticAt(t: number): number {
  return t < STATIC_HELD ? 1 : Math.exp(-(t - STATIC_HELD) / STATIC_DECAY);
}

/** The cry's level at `t` (s): in from `CRY_AT` over `CRY_IN` (a raised cosine), held, then dying. */
function cryAt(t: number): number {
  if (t < CRY_AT) return 0;
  if (t < CRY_AT + CRY_IN) return 0.5 - 0.5 * Math.cos((Math.PI * (t - CRY_AT)) / CRY_IN);
  if (t < CRY_AT + CRY_IN + CRY_HELD) return 1;
  return Math.exp(-(t - CRY_AT - CRY_IN - CRY_HELD) / CRY_DECAY);
}

/** The cry's pitch at `t` (s): rising to its peak at `PITCH_TOP_AT` (quick first), then sagging toward its last. */
function pitchAt(t: number): number {
  if (t < PITCH_TOP_AT) return PITCH_FROM + (PITCH_PEAK - PITCH_FROM) * Math.sqrt(Math.max(0, t - CRY_AT) / (PITCH_TOP_AT - CRY_AT));
  return PITCH_LAST + (PITCH_PEAK - PITCH_LAST) * Math.exp(-(t - PITCH_TOP_AT) / 0.15);
}

/** One ear's static: its grain held and cut to steps, its bursts and gaps, its struck grains, bounded to its band, at its level. */
function* staticWork(out: Float64Array, rate: number, rand: () => number): Work<void> {
  const n = out.length, hold = rate / GRAIN_HZ, burstN = BURST * rate;
  const chain = [highPass(STATIC_FROM, Math.SQRT1_2, rate), highPass(STATIC_FROM, Math.SQRT1_2, rate), lowPass(STATIC_TO, Math.SQRT1_2, rate), lowPass(STATIC_TO, Math.SQRT1_2, rate)];
  const clicks = CLICKS.map((c) => Math.floor(c * GRAIN_HZ));
  // Run ahead, so its first sample is already in its band.
  let value = 0, step = Number.NaN, burst = -1, gate = 1;
  for (let i = -Math.round(0.005 * rate); i < n; i++) {
    const g = Math.floor((i + 0.5) / hold);
    if (g !== step) {
      step = g;
      value = (Math.round((2 * rand() - 1) * STEPS) / STEPS) * (clicks.includes(g) ? CLICK : 1);
    }
    const b = Math.floor(Math.max(0, i) / burstN);
    if (b !== burst) {
      burst = b;
      const u = Math.min(1, (b * BURST) / (n / rate));
      gate = rand() < GAPS_FROM + (GAPS_TO - GAPS_FROM) * u ? GAP_LEVEL : 1;
    }
    let v = value * (i < Math.round(0.002 * rate) ? 1 : gate);
    for (const f of chain) v = tick(f, v);
    if (i >= 0) out[i] = STATIC_LEVEL * Math.tanh(STATIC_DRIVE * v) * staticAt(i / rate);
    // A sample of its four filters counts as two.
    if (i >= 0 && i % (GRAIN / 2) === GRAIN / 2 - 1) yield GRAIN;
  }
}

/** Hit C as work, a grain at a time (a sample of the cry's partials and resonances counts as sixteen). */
export function* hitCWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(HIT_C_LENGTH * rate);
  const late = Math.round(LATE * rate);
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n), cry = new Float64Array(n);
  yield GRAIN;
  yield* staticWork(left, rate, seeded(mixSeed(HIT_C_SEED ^ 0x1e, seed)));
  yield* staticWork(right, rate, seeded(mixSeed(HIT_C_SEED ^ 0x41, seed)));
  // The cry.
  const bow = smoothNoise(seeded(mixSeed(HIT_C_SEED ^ 0xb0, seed)), BOW_HZ, rate);
  const jitter = smoothNoise(seeded(mixSeed(HIT_C_SEED ^ 0x77, seed)), JITTER_HZ, rate);
  const throats = THROAT_HZ.map((hz) => ({ bq: bandPass(hz, THROAT_Q, rate), k: 1 / noiseNorm(hz, THROAT_Q, rate) }));
  const rasp = gridNoise(seeded(mixSeed(HIT_C_SEED ^ 0x2a, seed)), RASP_GRID_HZ, rate);
  const raspBand = [highPass(RASP_FROM, Math.SQRT1_2, rate), highPass(RASP_FROM, Math.SQRT1_2, rate), lowPass(RASP_TO, Math.SQRT1_2, rate), lowPass(RASP_TO, Math.SQRT1_2, rate)];
  let at = 0, wrongAt = 0, vibrato = 0;
  for (let g0 = 0; g0 < n; g0 += TONE_GRAIN) {
    const g1 = Math.min(n, g0 + TONE_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const level = cryAt(t);
      const u = Math.min(1, Math.max(0, (t - CRY_AT) / 0.4));
      vibrato += (2 * Math.PI * VIBRATO_HZ) / rate;
      const f = pitchAt(t) * (1 + (VIBRATO_FROM + (VIBRATO_TO - VIBRATO_FROM) * u) * Math.sin(vibrato) + JITTER * jitter());
      at += (2 * Math.PI * f) / rate;
      wrongAt += (2 * Math.PI * f * WRONG_RATIO) / rate;
      let y = 0;
      for (let k = 1; k * f < TONE_TOP; k++) y += Math.sin(k * at) / k;
      y += UNDER * Math.sin(at / 2) + WRONG * Math.sin(wrongAt);
      y *= 1 + BOW * bow();
      let voiced = (1 - THROAT) * y;
      for (const th of throats) voiced += THROAT * th.k * tick(th.bq, y);
      // The breath through it, pulsed with each cycle of the tone.
      let r = rasp();
      for (const f of raspBand) r = tick(f, r);
      voiced += RASP * r * (0.55 + 0.45 * Math.sin(at));
      cry[i] = CRY_LEVEL * level * voiced;
    }
    yield ((g1 - g0) * GRAIN) / TONE_GRAIN;
  }
  const tops = [lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate)];
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      left[i] = tick(tops[1]!, tick(tops[0]!, (left[i] as number) + (cry[i] as number)));
      right[i] = tick(tops[3]!, tick(tops[2]!, (right[i] as number) + (i >= late ? (cry[i - late] as number) : 0)));
    }
    yield g1 - g0;
  }
  yield* holdUnderStrikeWork(left, right, HOLD, rate);
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, GAIN, rate);
}
