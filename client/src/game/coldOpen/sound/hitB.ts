/**
 * Hit B, the low thud and the screech: a visit's hit as a blow felt in the chest, and out of it a shriek that climbs, as plain arithmetic.
 * `HIT_B_LENGTH` long, at its loudest on its first millisecond and out of the way of what follows within half a second.
 *
 * - **The thud**: a knock falling from `THUD_FROM` to `THUD_TO` Hz within `THUD_FALL`, dying on `THUD_DECAY` into and `THUD_BODY` out of
 *   it, driven hard into an
 *   uneven clip (`THUD_DRIVE`, leaning `THUD_LEAN` to one side: torn, not round); a click on its first sample and a burst of low noise
 *   (`SLAM_HZ`) under it; its torn edge closed over `THUD_TOP_HZ`, so the screech is what is heard over it.
 * - **The screech**: the shriek's own inharmonic cluster (`SCREECH_HZ`, four partials each falling as 1/k, each wavering on its own,
 *   the whole made rough `ROUGH_HZ` times a second, bounded from `SCREECH_FROM` Hz and under a top that opens from `OPEN_FROM` to
 *   `SCREECH_TO` Hz as it climbs), climbing from `CLIMB_FROM` to
 *   `CLIMB_TO` times its pitch as it swells in from `SCREECH_AT`, at its fullest at `SCREECH_TOP`, then gone on `SCREECH_DECAY`. The
 *   cluster torn by `SCREECH_DRIVE` so it is hoarse, not pure; the right ear hears it `LATE` after the left, so it stands off the middle, and it is held under the thud's first instant.
 * - Everything after its strike held under `HOLD` of the strike's loudest (`holdUnderStrikeWork`), and faded to exact silence over its
 *   last `END` seconds.
 *
 * The same samples every time for a seed.
 */
import { GRAIN, fadeTail, finishWork, gridNoise, highPass, holdUnderStrikeWork, large, lowNorm, lowPass, mixSeed, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s). */
export const HIT_B_LENGTH = 1.05;
/** The thud: its pitch from and to (Hz), how fast it falls (s), its decay into the clip and out of it (s), its drive and lean, and its level. */
const THUD_FROM = 170, THUD_TO = 38, THUD_FALL = 0.04, THUD_DECAY = 0.12, THUD_BODY = 0.07, THUD_DRIVE = 5, THUD_LEAN = 0.4, THUD_LEVEL = 0.6;
/** The thud's torn edge closed over this (Hz), so the screech is what is heard over it. */
const THUD_TOP_HZ = 900;
/** The click (s) and its level; the slam's low noise: its low-pass (Hz), its grid (Hz), decay (s) and level. */
const CLICK = 0.0008, CLICK_LEVEL = 0.25, SLAM_HZ = 500, SLAM_GRID_HZ = 24_000, SLAM_DECAY = 0.03, SLAM_LEVEL = 0.4;
/** The screech: its cluster (Hz), its band (Hz) and where its top opens from (Hz) as it climbs, retuned every `RETUNE` s, its waver (share of the pitch) and the waver's rates (Hz), its roughness (Hz). */
export const SCREECH_HZ: readonly number[] = [930, 1170, 1490, 1880, 2370];
const SCREECH_FROM = 700, SCREECH_TO = 7000, OPEN_FROM = 1800, RETUNE = 0.00067, PARTIALS = 4, VIBRATO = 0.03, VIBRATO_FROM = 9, VIBRATO_TO = 14, ROUGH_HZ = 88;
/** Its climb: from and to (times its pitch), and its shape (a power: 1 even, under 1 quick first). */
export const CLIMB_FROM = 0.35, CLIMB_TO = 1.35;
const CLIMB_POWER = 1;
/** When it begins (s), when it is at its fullest (s), its decay after (s), and its level against the thud's first instant. */
export const SCREECH_AT = 0.012, SCREECH_TOP = 0.26;
const SCREECH_DECAY = 0.075, SCREECH_LEVEL = 0.8, SWELL_POWER = 1;
/** The cluster's own RMS (about), and the drive it is torn by over that: hoarse, its peaks near its body. */
const CLUSTER_RMS = 1.1, SCREECH_DRIVE = 1.6;
/** How much later the right ear hears it (s). */
const LATE = 0.0007;
/** What follows the strike is held under (a share of its loudest), the fade to silence (s), and the whole, of full scale. */
const HOLD = 0.85, END = 0.15, GAIN = 0.9;
const HIT_B_SEED = 0x417b_7d0d;
/** A grain of the screech's twenty partials and filters, samples. */
const TONE_GRAIN = GRAIN / 16;

/** Hit B at a rate: `HIT_B_LENGTH` long, struck at once, ending in exact silence. */
export function renderHitB(rate: number, seed = 0): Stereo {
  return whole(hitBWork(rate, seed));
}

/** The screech's swell at `t` (s): nothing before `SCREECH_AT`, rising as u^`SWELL_POWER` to its fullest at `SCREECH_TOP`, then dying. */
function swellAt(t: number): number {
  if (t < SCREECH_AT) return 0;
  if (t < SCREECH_TOP) return Math.pow((t - SCREECH_AT) / (SCREECH_TOP - SCREECH_AT), SWELL_POWER);
  return Math.exp(-(t - SCREECH_TOP) / SCREECH_DECAY);
}

/** Its climb at `t` (s): `CLIMB_FROM` at its start to `CLIMB_TO` at its fullest, evenly, held there after. */
function climbAt(t: number): number {
  const u = Math.min(1, Math.max(0, (t - SCREECH_AT) / (SCREECH_TOP - SCREECH_AT)));
  return CLIMB_FROM + (CLIMB_TO - CLIMB_FROM) * Math.pow(u, CLIMB_POWER);
}

/** Hit B as work, a grain at a time (a sample of the screech's twenty partials and eight filters counts as sixteen). */
export function* hitBWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(HIT_B_LENGTH * rate);
  const rand = seeded(mixSeed(HIT_B_SEED, seed));
  const tones = SCREECH_HZ.map((hz) => ({ hz, rate: VIBRATO_FROM + (VIBRATO_TO - VIBRATO_FROM) * rand(), phase: 2 * Math.PI * rand(), at: 0 }));
  const under = Array.from({ length: 4 }, () => highPass(SCREECH_FROM, Math.SQRT1_2, rate));
  const over = Array.from({ length: 4 }, () => lowPass(OPEN_FROM, Math.SQRT1_2, rate));
  const retune = Math.max(1, Math.round(RETUNE * rate));
  const slam = lowPass(SLAM_HZ, Math.SQRT1_2, rate), slamNorm = lowNorm(SLAM_HZ, 48_000);
  const closed = [lowPass(THUD_TOP_HZ, 0.5412, rate), lowPass(THUD_TOP_HZ, 1.3066, rate)];
  const slamNoise = gridNoise(seeded(mixSeed(HIT_B_SEED ^ 0x51, seed)), SLAM_GRID_HZ, rate);
  const late = Math.round(LATE * rate);
  const click = Math.round(CLICK * rate);
  // The clip's far side, which the lean makes the larger: brought to one.
  const top = 1 + Math.tanh(THUD_LEAN);
  yield* large(n);
  const thud = new Float64Array(n), screech = new Float64Array(n);
  yield GRAIN;
  let phase = 0, loudest = 0;
  for (let g0 = 0; g0 < n; g0 += TONE_GRAIN) {
    const g1 = Math.min(n, g0 + TONE_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      phase += (2 * Math.PI * (THUD_TO + (THUD_FROM - THUD_TO) * Math.exp(-t / THUD_FALL))) / rate;
      const knock = Math.exp(-t / THUD_DECAY) * Math.sin(phase);
      const torn = (Math.tanh(THUD_DRIVE * knock + THUD_LEAN) - Math.tanh(THUD_LEAN)) / top;
      let m = tick(closed[1]!, tick(closed[0]!, THUD_LEVEL * torn * Math.exp(-t / THUD_BODY)));
      m += SLAM_LEVEL * Math.exp(-t / SLAM_DECAY) * tick(slam, slamNoise()) * slamNorm;
      if (i < click) m += CLICK_LEVEL * (0.5 + 0.5 * Math.cos((Math.PI * i) / click));
      thud[i] = m;
      if (i < Math.round(0.01 * rate)) loudest = Math.max(loudest, Math.abs(m));
      // The screech, climbing.
      const climb = climbAt(t);
      let y = 0;
      for (const tone of tones) {
        const f = tone.hz * climb * (1 + VIBRATO * Math.sin(2 * Math.PI * tone.rate * t + tone.phase));
        tone.at += (2 * Math.PI * f) / rate;
        for (let k = 1; k <= PARTIALS; k++) if (k * f < 0.4 * rate) y += Math.sin(k * tone.at) / k;
      }
      const rough = Math.sin(2 * Math.PI * ROUGH_HZ * t);
      let v = Math.tanh((SCREECH_DRIVE * y * (0.5 + 0.5 * rough * rough)) / CLUSTER_RMS);
      // Its top opening as it climbs: a mouth opening into it.
      if (i % retune === 0) {
        const hz = OPEN_FROM + (SCREECH_TO - OPEN_FROM) * ((climb - CLIMB_FROM) / (CLIMB_TO - CLIMB_FROM));
        for (const c of over) {
          const fresh = lowPass(hz, Math.SQRT1_2, rate);
          c.b0 = fresh.b0;
          c.b1 = fresh.b1;
          c.b2 = fresh.b2;
          c.a1 = fresh.a1;
          c.a2 = fresh.a2;
        }
      }
      for (const c of under) v = tick(c, v);
      for (const c of over) v = tick(c, v);
      screech[i] = v * swellAt(t);
    }
    yield ((g1 - g0) * GRAIN) / TONE_GRAIN;
  }
  // The screech held under the thud's first instant: its own loudest brought to `SCREECH_LEVEL` of it.
  let most = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) most = Math.max(most, Math.abs(screech[i] as number));
    yield g1 - g0;
  }
  const k = most > 0 ? (SCREECH_LEVEL * loudest) / most : 0;
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n);
  yield GRAIN;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      left[i] = (thud[i] as number) + (screech[i] as number) * k;
      right[i] = (thud[i] as number) + (i >= late ? (screech[i - late] as number) * k : 0);
    }
    yield g1 - g0;
  }
  yield* holdUnderStrikeWork(left, right, HOLD, rate);
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, GAIN, rate);
}
