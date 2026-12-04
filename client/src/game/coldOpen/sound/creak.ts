/**
 * The creature's creak, as plain arithmetic: "a long creak like a mast under load, with something breathing inside it", low and wrong.
 * Kin to the motif's bowed steel (its steel modes stand at the motif's own inharmonic ratios) but never a note: a stick and slip.
 *
 * The model:
 *   - **the load**: a tension that rises slowly (as u^1.6) to its peak at 55 to 80 % of the creak, then lets go (`creakPlan`);
 *   - **the slips**: each time the load overcomes the grip it slips, `SLIP_LOW` slips a second at no tension up to `SLIP_HIGH` at full,
 *     each gap ±`SLIP_JITTER` of itself, never faster than `SLIP_FASTEST` (so it rasps, it never buzzes into a pitch); a slip is a short
 *     burst of noise, sharper the higher the tension, and louder (`amps`), now and then a hard one (`POP_CHANCE`, `POP`);
 *   - **the body**: the slips ring a bank of resonators (`MODES`): eight wood-and-hull modes from 72 to 790 Hz, damped in a tenth of a
 *     second or so, and five steel modes at 1, 1.506, 2.756, 3.42 and 4.13 times 410 Hz that ring for about half a second: the groan is these modes answering
 *     each slip, and its roughness is the slips' own rate;
 *   - **the breath inside it**: dark noise (between `BREATH_FLOOR_HZ` and `BREATH_DARK_HZ`) breathing in as the load rises and out
 *     as it lets go, a little of it rung through the body too, so it seems to breathe inside the timber.
 * The creak's `nearness` (0 far, 1 near; `creakNearness` from the creature's distance) changes its colour, not its loudness: far, the body
 * is darkened (each mode divided by 1 + (f / `DARK_FAR_HZ` to `DARK_NEAR_HZ`)^2 and the whole low-passed) so it is mostly the low groan;
 * near, the slips' edges (`EDGE`: the bursts themselves, high-passed) and the breath come forward. The scene's distance gain does the rest.
 *
 * Five variants (`CREAK_VARIANTS`), drawn from their index: their lengths (`LENGTHS`), the load's curve, the slips and the breath all their
 * own, the body the same body moved by at most `BODY_SHIFT` (one animal, a different strain). Each ends on `RING_OUT` seconds of the body
 * dying away and a fade to exact silence.
 */
import { GRAIN, large, capHz, clamp, fadeTail, finishWork, highPass, lowNorm, lowPass, mixSeed, onePole, panGains, resonator, ring, seeded, smoothNoise, tick, whole, type Resonator, type Stereo, type Work } from "./dsp.js";

export const CREAK_VARIANTS = 5;
export type Creak = { readonly variant: number; readonly nearness: number };
/** A variant's events, seconds: its length, its slips and their strengths, and when its breath is strongest. */
export type CreakPlan = {
  readonly length: number;
  readonly slips: readonly number[];
  readonly amps: readonly number[];
  readonly sharp: readonly number[];
  readonly peakAt: number;
  readonly breathPeak: number;
};

/** Each variant's length, seconds. */
const LENGTHS: readonly number[] = [2.6, 3.2, 2.9, 3.6, 3.4];
/** The body's ring after the last slip, seconds. */
const RING_OUT = 0.5;
/** The slips: a second at no tension and at full, how much each gap varies, the shortest gap (s). */
const SLIP_LOW = 9, SLIP_HIGH = 40, SLIP_JITTER = 0.35, SLIP_FASTEST = 1 / 85;
/** How the slips come in and go out, seconds; a hard slip's chance and strength. */
const SLIP_IN = 0.3, SLIP_OUT = 0.35, POP_CHANCE = 0.05, POP = 1.4;
/** A slip's strength, of what the tension gives it: from this, and up to this much more. */
const SLIP_LEAST = 0.7, SLIP_MORE = 0.6;
/** A slip's burst: its time constant (s) at no tension and how much shorter at full, the grid its noise is drawn on (Hz), and its strength into the body (over the rate). */
const BURST = 0.0018, BURST_SHARPER = 0.0012, BURST_GRID_HZ = 16000, EXCITE = 3400;
/** The body: frequency (Hz), the time to die 60 dB (s), level, place in the field. */
const MODES: readonly [number, number, number, number][] = [
  [72, 0.14, 0.35, -0.2], [118, 0.13, 0.4, 0.25], [166, 0.12, 0.5, -0.3], [231, 0.11, 0.6, 0.3], [313, 0.1, 0.7, -0.15], [441, 0.1, 0.7, 0.2],
  [587, 0.09, 0.6, -0.1], [790, 0.08, 0.5, 0.15],
  [410, 0.6, 0.35, -0.35], [617.5, 0.5, 0.5, 0.35], [1130, 0.45, 0.5, -0.25], [1402, 0.4, 0.4, 0.3], [1693, 0.35, 0.35, -0.2],
];
/** How far a variant moves the body, ± of itself. */
const BODY_SHIFT = 0.02;
/** The darkening: the corner of the modes' roll-off far and near (Hz), and of the whole's low-pass far and near (Hz). */
const DARK_FAR_HZ = 300, DARK_NEAR_HZ = 3000, LOW_FAR_HZ = 700, LOW_NEAR_HZ = 7000;
/** The slips' edges heard straight: their high-pass (Hz) and level far and near. */
const EDGE_HZ = 1500, EDGE_FAR = 0.05, EDGE_NEAR = 2.7;
/** The breath: its dark low-pass and its floor's high-pass (Hz), its level far and near, how much of it is rung through the body, its flutter (Hz, depth). */
const BREATH_DARK_HZ = 380, BREATH_FLOOR_HZ = 70, BREATH_FAR = 0.05, BREATH_NEAR = 0.3, BREATH_BODY = 0.01;
const BREATH_FLUTTER_HZ = 14, BREATH_FLUTTER = 0.3;
/** The whole, of full scale, and how much more of it far (the darkening takes about 10 dB away; this gives most of it back). */
const GAIN = 0.21, FAR_LIFT = 1.5;
/** The fade at the end, seconds. */
const END_FADE = 0.15;
const CREAK_SEED = 0xc4ea_4b0d;
/** A grain of the body, samples. */
const BODY_GRAIN = GRAIN / 8;

/** How near the creature sounds at a distance (m): 0 at 140 m and beyond, 1 at 30 m and nearer, eased between. */
export function creakNearness(distance: number): number {
  const u = clamp((140 - distance) / 110, 0, 1);
  return u * (2 - u);
}

/** The load's tension at `u` of the slipping time, 0 to 1, for a peak at `p`. */
function tension(u: number, p: number): number {
  if (u <= 0) return 0;
  if (u < p) return (u / p) ** 1.6;
  return 1 - 0.85 * ((u - p) / (1 - p)) ** 0.7;
}

/** A variant's slips and breath, from its index. */
export function creakPlan(variant: number): CreakPlan {
  const v = ((variant % CREAK_VARIANTS) + CREAK_VARIANTS) % CREAK_VARIANTS;
  const rand = seeded(mixSeed(CREAK_SEED, v));
  const length = LENGTHS[v] as number;
  const active = length - RING_OUT;
  const p = 0.55 + 0.25 * rand();
  const slips: number[] = [], amps: number[] = [], sharp: number[] = [];
  let t = 0.04 + 0.04 * rand();
  while (t < active) {
    const k = tension(t / active, p);
    const shape = Math.min(1, t / SLIP_IN) * Math.min(1, (active - t) / SLIP_OUT);
    const pop = rand() < POP_CHANCE ? POP : 1;
    slips.push(t);
    amps.push((0.35 + 0.65 * k) * (SLIP_LEAST + SLIP_MORE * rand()) * pop * shape * shape * (3 - 2 * shape));
    sharp.push(k);
    const gap = (1 + SLIP_JITTER * (2 * rand() - 1)) / (SLIP_LOW + (SLIP_HIGH - SLIP_LOW) * k);
    t += Math.max(SLIP_FASTEST, gap);
  }
  const peakAt = p * active;
  // The breath lets out as the load lets go; strongest a little after the peak.
  const breathPeak = peakAt + 0.15 * (active + 0.2 - peakAt);
  return { length, slips, amps, sharp, peakAt, breathPeak };
}

/** The breath's level at `t` (s): in from 0.15 s to the peak, out from the peak to 0.2 s past the slips. */
function breathEnv(t: number, plan: CreakPlan): number {
  const inFrom = 0.15, outTo = plan.length - RING_OUT + 0.2;
  if (t < inFrom) return 0;
  if (t < plan.peakAt) return 0.5 * Math.sin((0.5 * Math.PI * (t - inFrom)) / (plan.peakAt - inFrom)) ** 2;
  if (t < outTo) {
    const u = (t - plan.peakAt) / (outTo - plan.peakAt);
    return 0.5 + 0.5 * (1 - Math.exp(-u / 0.06)) * (1 - u) ** 1.5 * 1.6 - 0.5 * u;
  }
  return 0;
}

/** A creak's samples at a rate. */
export function renderCreak(c: Creak, rate: number): Stereo {
  return whole(creakWork(c, rate));
}

/** The creak as work, a grain at a time (a sample through its thirteen modes counts as eight). */
export function* creakWork(c: Creak, rate: number): Work<Stereo> {
  const v = ((c.variant % CREAK_VARIANTS) + CREAK_VARIANTS) % CREAK_VARIANTS;
  const near = clamp(c.nearness, 0, 1);
  const plan = creakPlan(v);
  const n = Math.round(plan.length * rate);
  const rand = seeded(mixSeed(CREAK_SEED ^ 0x50f7, v));
  const shift = 1 + BODY_SHIFT * (2 * rand() - 1);

  // The body, darkened by distance.
  const dark = DARK_FAR_HZ + (DARK_NEAR_HZ - DARK_FAR_HZ) * near ** 1.5;
  const modes: Resonator[] = [], gl: number[] = [], gr: number[] = [];
  for (const [f, t60, level, pan] of MODES) {
    const hz = capHz(f * shift, rate);
    const g = level / (1 + (hz / dark) ** 2);
    modes.push(resonator(hz, t60, g, rate));
    const [l, r] = panGains(pan);
    gl.push(l * Math.SQRT2);
    gr.push(r * Math.SQRT2);
  }
  const edgeHp = highPass(EDGE_HZ, 0.7, rate);
  const edge = EDGE_FAR + (EDGE_NEAR - EDGE_FAR) * near * near;
  const breathLp = lowPass(BREATH_DARK_HZ, 0.7, rate), breathHp = highPass(BREATH_FLOOR_HZ, 0.7, rate), breathNorm = lowNorm(BREATH_DARK_HZ, rate);
  const breathLevel = BREATH_FAR + (BREATH_NEAR - BREATH_FAR) * near;
  // The flutter draws from its own stream, so it moves alike at any rate (the noise beside it draws a value a sample).
  const flutter = smoothNoise(seeded(mixSeed(CREAK_SEED ^ 0xf17, v)), BREATH_FLUTTER_HZ * 2, rate);
  const outLp = onePole(LOW_FAR_HZ + (LOW_NEAR_HZ - LOW_FAR_HZ) * near ** 1.5, rate);
  // The slips' bursts, as sounds in time (noise drawn on a fixed grid of `BURST_GRID_HZ` and joined by straight lines, so a burst is the
  // same at any rate), and the excitation of the body made from them: a resonator rings a sampled input in proportion to the rate, so
  // the input is scaled by `EXCITE` / rate.
  yield* large(n);
  const burst = new Float64Array(n);
  const slipRand = seeded(mixSeed(CREAK_SEED ^ 0xb125, v));
  let burstDone = 0;
  for (let k = 0; k < plan.slips.length; k++) {
    const at = plan.slips[k] as number;
    const tau = BURST - BURST_SHARPER * (plan.sharp[k] as number);
    const start = Math.round(at * rate), len = Math.min(n - start, Math.ceil(6 * tau * rate));
    const amp = (plan.amps[k] as number) * (slipRand() < 0.5 ? -1 : 1);
    const draws = Math.ceil(6 * tau * BURST_GRID_HZ) + 2;
    const grid: number[] = [];
    for (let j = 0; j < draws; j++) grid.push(2 * slipRand() - 1);
    for (let i = 0; i < len; i++) {
      const g = (i / rate) * BURST_GRID_HZ, j = Math.floor(g), f = g - j;
      const u = (grid[j] as number) + ((grid[j + 1] as number) - (grid[j] as number)) * f;
      burst[start + i] = (burst[start + i] as number) + amp * u * Math.exp(-i / (tau * rate));
    }
    // The bursts a grain at a time (each is short).
    burstDone += len;
    if (burstDone >= GRAIN) {
      yield GRAIN;
      burstDone -= GRAIN;
    }
  }
  const toBody = EXCITE / rate;
  // The breath rung through the body: a steady input, held to the same loudness at any rate the same way.
  const breathToBody = (BREATH_BODY * 48_000) / rate;

  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n);
  let zl = 0, zr = 0, zl2 = 0, zr2 = 0;
  const count = modes.length;
  for (let g0 = 0; g0 < n; g0 += BODY_GRAIN) {
    const g1 = Math.min(n, g0 + BODY_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const b = breathEnv(t, plan) * Math.max(0, 1 + BREATH_FLUTTER * flutter());
      const noise = 2 * rand() - 1;
      const dn = tick(breathHp, tick(breathLp, noise)) * breathNorm;
      const breath = b * dn;
      const x = burst[i] as number;
      const into = x * toBody + breathLevel * breath * breathToBody;
      let l = 0, r = 0;
      for (let k = 0; k < count; k++) {
        const y = ring(modes[k] as Resonator, into);
        l += y * (gl[k] as number);
        r += y * (gr[k] as number);
      }
      const e = edge * tick(edgeHp, x) + breathLevel * breath;
      l += e;
      r += e;
      zl += outLp * (l - zl);
      zr += outLp * (r - zr);
      zl2 += outLp * (zl - zl2);
      zr2 += outLp * (zr - zr2);
      left[i] = zl2;
      right[i] = zr2;
    }
    yield ((g1 - g0) * GRAIN) / BODY_GRAIN;
  }
  fadeTail(left, Math.round(END_FADE * rate));
  fadeTail(right, Math.round(END_FADE * rate));
  return yield* finishWork(left, right, GAIN * (1 + FAR_LIFT * (1 - near)), rate);
}
