/**
 * A running footstep on wet pavement, as plain arithmetic: one step's parameters in, stereo samples out, the same every time. No reverb:
 * the street's echo is `echo.ts`, which the scene can take away (the lull).
 *
 * A step is three sounds, a few milliseconds apart:
 *   - the heel's thud: a low knock at `THUD_HZ` (a little higher at a sprint) that drops to `THUD_DROP` of its pitch as it dies over
 *     `THUD_DECAY`, under a burst of noise low-passed at `CONTACT_HZ` (the shoe's body meeting the ground);
 *   - the sole's slap, `GAP` later (the foot rolling flat): noise through a broad band at `SLAP_HZ`, gone in `SLAP_DECAY`;
 *   - the wet tail, just after the slap: the film of water spat out from under the sole, a brief bright hiss between `SPIT_LOW_HZ` and
 *     `SPIT_HIGH_HZ` with a scatter of droplets (tiny ringing ticks at 2.4 to 6.5 kHz) in it, gone in `SPIT_DECAY`.
 * The weight (0 at the walk's pace, a run at 5.25 m/s; 1 at a sprint, 7 m/s) makes the step harder (louder, more thud), brighter (the slap
 * higher, more spit) and shorter (the contact `GAP` and every decay shorter): the buffer is `STEP_SECONDS` at the walk and
 * `STEP_SECONDS_SPRINT` at a sprint, its last 12 ms faded to exact silence.
 *
 * `STEP_VARIANTS` variants are drawn from a seed: each its own thud pitch, contact gap, slap band, level and spit, ±12 to 20 %, so no two
 * consecutive steps (`stepOrder`) are the same. The right foot lands a little heavier and lower than the left (`RIGHT_FOOT`), and each foot
 * is heard a little to its own side (`FOOT_PAN`).
 */
import { GRAIN, bandPass, capHz, clamp, fadeTail, finishWork, highPass, lowNorm, lowPass, mixSeed, panGains, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

export type Foot = "left" | "right";
export type Step = {
  /** Which of the `STEP_VARIANTS` steps, 0 to 7. */
  readonly variant: number;
  readonly foot: Foot;
  /** 0 at the walk's pace to 1 at a sprint (`stepWeight`). */
  readonly weight: number;
  /** The set of variants drawn from; `STEP_SEED` by default. */
  readonly seed?: number;
};

export const STEP_VARIANTS = 8;
export const STEP_SEED = 0x57e9_0b11;
/** The player's two speeds, m/s: the walk (a run) and the sprint. */
export const WALK_SPEED = 5.25, SPRINT_SPEED = 7;
/** Steps a second at those speeds: a runner's cadence, about 165 and 180 a minute (strides of 1.9 and 2.3 m). */
export const WALK_CADENCE = 2.75, SPRINT_CADENCE = 3;
/** A step's buffer at the walk and at a sprint, seconds. */
export const STEP_SECONDS = 0.14, STEP_SECONDS_SPRINT = 0.11;

/** The heel: its pitch (Hz) at the walk and how much higher at a sprint, how far it drops as it dies, its decay (s) at the walk and a sprint. */
const THUD_HZ = 86, THUD_SPRINT_HZ = 24, THUD_DROP = 0.7, THUD_DROP_S = 0.02, THUD_DECAY = 0.015, THUD_DECAY_SPRINT = 0.01;
/** The heel's level at the walk and its gain at a sprint; the contact's noise: its low-pass (Hz), decay (s) and level against the thud. */
const THUD_LEVEL = 0.4, THUD_SPRINT_LEVEL = 0.5, CONTACT_HZ = 300, CONTACT_DECAY = 0.01, CONTACT_LEVEL = 0.35;
/** The sole: its delay after the heel (s) at the walk and a sprint, its band (Hz) at the walk and a sprint, its width (Q), decay (s), level. */
const GAP = 0.022, GAP_SPRINT = 0.011, SLAP_HZ = 1000, SLAP_SPRINT_HZ = 2000, SLAP_Q = 0.9;
const SLAP_DECAY = 0.009, SLAP_DECAY_SPRINT = 0.006, SLAP_LEVEL = 0.22, SLAP_SPRINT_LEVEL = 0.2;
/** The wet tail: its start after the slap (s), its band (Hz), decay (s) at the walk and a sprint, level at the walk and its gain at a sprint. */
const SPIT_AFTER = 0.003, SPIT_LOW_HZ = 2600, SPIT_HIGH_HZ = 8500, SPIT_DECAY = 0.03, SPIT_DECAY_SPRINT = 0.026;
const SPIT_LEVEL = 0.1, SPIT_SPRINT_LEVEL = 0.08;
/** The droplets: how many at the walk and how many more at a sprint, their mean delay into the tail (s), their pitch range (Hz), decay (s). */
const DROPS = 5, DROPS_SPRINT = 6, DROP_MEAN = 0.014, DROP_LOW_HZ = 2400, DROP_HIGH_HZ = 6500, DROP_DECAY = 0.0018;
const DROP_LEVEL = 0.07;
/** The right foot: its thud's pitch, its level, its gap, of the left's. */
const RIGHT_FOOT = { thud: 0.94, level: 1.08, gap: 1.1 };
/** How far to its own side each foot is heard (-1 to 1), and how far each variant moves it. */
const FOOT_PAN = 0.12, PAN_JITTER = 0.04;
/** The fade to exact silence at the end, seconds. */
const END_FADE = 0.012;
/** A grain of a step, samples. */
const STEP_GRAIN = GRAIN / 8;

/** 0 at the walk's speed to 1 at a sprint's. */
export function stepWeight(speed: number): number {
  return clamp((speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED), 0, 1);
}

/** Steps a second at a speed (m/s): the walk's cadence up to a sprint's. */
export function stepsPerSecond(speed: number): number {
  return WALK_CADENCE + (SPRINT_CADENCE - WALK_CADENCE) * stepWeight(speed);
}

/** A step's length in samples at a weight. */
export function stepLength(weight: number, rate: number): number {
  const w = clamp(weight, 0, 1);
  return Math.round((STEP_SECONDS + (STEP_SECONDS_SPRINT - STEP_SECONDS) * w) * rate);
}

/** `count` variants to play in turn, from a seed, never the same one twice running. */
export function stepOrder(count: number, seed: number = STEP_SEED): number[] {
  const rand = seeded(mixSeed(seed, 0x0de5));
  const out: number[] = [];
  let last = -1;
  for (let i = 0; i < count; i++) {
    let v: number;
    if (last < 0) v = Math.floor(rand() * STEP_VARIANTS);
    else {
      // One of the others, alike in chance.
      v = Math.floor(rand() * (STEP_VARIANTS - 1));
      if (v >= last) v++;
    }
    out.push(v);
    last = v;
  }
  return out;
}

const lerp = (a: number, b: number, w: number): number => a + (b - a) * w;

/** One step's samples at a rate. */
export function renderStep(step: Step, rate: number): Stereo {
  return whole(stepWork(step, rate));
}

/** A step as work, a grain at a time (a sample of the heel, the slap, the spit and the droplets counts as eight). */
export function* stepWork(step: Step, rate: number): Work<Stereo> {
  const w = clamp(step.weight, 0, 1);
  const right = step.foot === "right";
  // The variant's own draws, always in this order, the same at every weight and on either foot.
  const vr = seeded(mixSeed(step.seed ?? STEP_SEED, step.variant));
  const vary = (by: number): number => 1 + by * (2 * vr() - 1);
  const thudVar = vary(0.18), gapVar = vary(0.2), slapVar = vary(0.2), levelVar = vary(0.15), spitVar = 0.7 + 0.6 * vr(), panVar = PAN_JITTER * (2 * vr() - 1);
  const noiseSeed = (vr() * 4294967296) >>> 0;
  const foot = right ? RIGHT_FOOT : { thud: 1, level: 1, gap: 1 };

  const n = stepLength(w, rate);
  const thudHz = (THUD_HZ + THUD_SPRINT_HZ * w) * thudVar * foot.thud;
  const thudDecay = lerp(THUD_DECAY, THUD_DECAY_SPRINT, w);
  const thudLevel = THUD_LEVEL * (1 + THUD_SPRINT_LEVEL * w) * levelVar * foot.level;
  const gap = lerp(GAP, GAP_SPRINT, w) * gapVar * foot.gap;
  const slapDecay = lerp(SLAP_DECAY, SLAP_DECAY_SPRINT, w);
  const slapLevel = (SLAP_LEVEL + SLAP_SPRINT_LEVEL * w) * levelVar * foot.level;
  const spitAt = gap + SPIT_AFTER;
  const spitDecay = lerp(SPIT_DECAY, SPIT_DECAY_SPRINT, w);
  const spitLevel = SPIT_LEVEL * (1 + SPIT_SPRINT_LEVEL / SPIT_LEVEL * w) * spitVar * levelVar;

  const nr = seeded(noiseSeed);
  const contact = lowPass(CONTACT_HZ, 0.7, rate), contactNorm = lowNorm(CONTACT_HZ, rate);
  const slap = bandPass((SLAP_HZ + (SLAP_SPRINT_HZ - SLAP_HZ) * w) * slapVar, SLAP_Q, rate);
  const spitHp = highPass(SPIT_LOW_HZ, 0.7, rate), spitLp1 = lowPass(SPIT_HIGH_HZ, 0.7, rate), spitLp2 = lowPass(SPIT_HIGH_HZ, 0.7, rate);
  // The spit band's share of white noise, so its level is the same at any rate.
  const spitNorm = 1 / Math.sqrt(Math.max(0.05, (capHz(SPIT_HIGH_HZ, rate) - SPIT_LOW_HZ) / (rate / 2)));

  // The droplets: when, how high, how loud.
  const drops = Math.round((DROPS + DROPS_SPRINT * w) * spitVar);
  const dropAt: number[] = [], dropW: number[] = [], dropAmp: number[] = [];
  for (let k = 0; k < drops; k++) {
    dropAt.push(spitAt - DROP_MEAN * Math.log(1 - 0.95 * nr()));
    dropW.push((2 * Math.PI * capHz(DROP_LOW_HZ + (DROP_HIGH_HZ - DROP_LOW_HZ) * nr(), rate)) / rate);
    dropAmp.push(DROP_LEVEL * (0.4 + 0.6 * nr()) * (1 + w) * spitVar);
  }

  const m = new Float64Array(n);
  let phase = 0;
  for (let g0 = 0; g0 < n; g0 += STEP_GRAIN) {
    const g1 = Math.min(n, g0 + STEP_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      // The heel: a dropping knock and the contact's dull noise.
      const hz = thudHz * (THUD_DROP + (1 - THUD_DROP) * Math.exp(-t / THUD_DROP_S));
      phase += (2 * Math.PI * hz) / rate;
      const hEnv = (1 - Math.exp(-t / 0.0012)) * Math.exp(-t / thudDecay);
      let x = thudLevel * hEnv * Math.sin(phase);
      const noise = 2 * nr() - 1;
      x += thudLevel * CONTACT_LEVEL * contactNorm * (1 - Math.exp(-t / 0.0008)) * Math.exp(-t / CONTACT_DECAY) * tick(contact, noise);
      // The slap.
      const sl = tick(slap, noise);
      if (t >= gap) {
        const ts = t - gap;
        x += slapLevel * (1 - Math.exp(-ts / 0.0005)) * Math.exp(-ts / slapDecay) * sl;
      }
      // The spit: a bright hiss and its droplets.
      const sp = tick(spitLp2, tick(spitLp1, tick(spitHp, noise))) * spitNorm;
      if (t >= spitAt) {
        const tw = t - spitAt;
        x += spitLevel * (1 - Math.exp(-tw / 0.001)) * Math.exp(-tw / spitDecay) * sp;
      }
      for (let k = 0; k < drops; k++) {
        const td = t - (dropAt[k] as number);
        if (td >= 0 && td < 10 * DROP_DECAY) x += (dropAmp[k] as number) * Math.exp(-td / DROP_DECAY) * Math.sin((dropW[k] as number) * td * rate);
      }
      m[i] = x;
    }
    yield ((g1 - g0) * GRAIN) / STEP_GRAIN;
  }
  fadeTail(m, Math.round(END_FADE * rate));
  const [gl, gr] = panGains((right ? FOOT_PAN : -FOOT_PAN) + panVar);
  const l = new Float64Array(n), r = new Float64Array(n);
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      l[i] = (m[i] as number) * gl * Math.SQRT2;
      r[i] = (m[i] as number) * gr * Math.SQRT2;
    }
    yield g1 - g0;
  }
  return yield* finishWork(l, r, 1, rate);
}
