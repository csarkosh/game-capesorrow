/**
 * The sting on the catch's cut, as plain arithmetic, in two parts so the scene can time the hit on the cut: a riser under the motif's
 * catch chord, and the hit itself. The same samples every time.
 *
 * **The riser** (`RISER_LENGTH`, 0.35 s; the scene no longer plays it: the catch's bright swell is its riser): a band of noise sweeping up from `SWEEP_FROM`
 * to `SWEEP_TO` Hz, swelling as u^`SWELL` (u from 0 to 1 over the riser), under a low tone gliding up an octave from `GLIDE_HZ`, shaken by
 * a flutter that quickens from `FLUTTER_FROM` to `FLUTTER_TO` Hz. It is at its loudest and brightest at its last moment and stops dead on
 * the cut (a `CUT` fade to exact silence: the hit covers it).
 *
 * **The hit** (`HIT_LENGTH`): a slammed low body and a steel edge, hard and fast, with no tail of its own (the cut goes to black):
 *   - the body: a knock at `BODY_FROM` Hz falling to `BODY_TO` Hz within tens of milliseconds, driven into tanh(`DRIVE` x) so it slams,
 *     dying with a time constant of `BODY_DECAY`; under it a burst of low noise (`SLAM_HZ`), shorter still;
 *   - the steel: the motif's own inharmonic modes (1, 1.506, 2.756, 3.42, 4.13 and 5.404 times `STEEL_HZ`), struck, each in a pair a
 *     fraction apart so it beats, the higher dying faster (`STEEL_DECAY` over the mode's ratio to the power 0.3);
 *   - a click of bright noise in its first two milliseconds (`CLICK`), the moment of impact.
 * Everything is gone 60 dB within a second, and the last `END_FADE` seconds fade to exact silence.
 */
import { GRAIN, bandPass, capHz, clamp, fadeTail, finishWork, gridNoise, lowNorm, lowPass, mixSeed, panGains, seeded, smoothNoise, tick, tune, whole, type Stereo, type Work } from "./dsp.js";

/** The riser's and the hit's lengths, seconds. */
export const RISER_LENGTH = 0.35, HIT_LENGTH = 1.1;

/** The riser's sweep (Hz), the roll-off over it (Hz) and its noise's grid (Hz), its width (Q), its swell's power, the glide's start (Hz, up an octave), the flutter's rates (Hz) and depth. */
const SWEEP_FROM = 400, SWEEP_TO = 6000, SWEEP_TOP_HZ = 8000, NOISE_GRID_HZ = 24_000, SWEEP_Q = 1.4, SWELL = 2.2, GLIDE_HZ = 55, FLUTTER_FROM = 12, FLUTTER_TO = 40, FLUTTER_DEPTH = 0.3;
/** The riser's noise and tone against each other, and the whole riser, of full scale. */
const RISER_NOISE = 0.5, RISER_TONE = 0.35, RISER_GAIN = 0.75;
/** How often the sweep is retuned, seconds. */
const RETUNE = 0.00067;
/** The cut at the riser's end, seconds. */
const CUT = 0.003;
/** The hit's body: its pitch from and to (Hz), how fast it falls (s), its decay (s), its drive and level. */
const BODY_FROM = 95, BODY_TO = 42, BODY_FALL = 0.05, BODY_DECAY = 0.12, DRIVE = 3, BODY_LEVEL = 0.55;
/** The slam's noise: its low-pass (Hz), decay (s) and level. */
const SLAM_HZ = 900, SLAM_DECAY = 0.03, SLAM_LEVEL = 0.35;
/** The steel: its lowest mode (Hz), the modes (ratio, level, place in the field), its decay (s) at the lowest mode, the beat between a pair (of the mode). */
const STEEL_HZ = 233;
const STEEL: readonly [number, number, number][] = [[1, 0.6, 0], [1.506, 0.65, -0.4], [2.756, 0.75, 0.4], [3.42, 0.6, -0.25], [4.13, 0.5, 0.3], [5.404, 0.4, -0.5]];
const STEEL_DECAY = 0.12, STEEL_BEAT = 0.004;
/** The click: its band (Hz), length (s), level. */
const CLICK_HZ = 3500, CLICK = 0.002, CLICK_LEVEL = 0.5;
/** The hit's attack (s), its fade to silence at the end (s), and the whole, of full scale. */
const ATTACK = 0.0008, END_FADE = 0.15, HIT_GAIN = 0.5;
const STING_SEED = 0x5719_6a11;
/** A grain of the hit's steel, samples. */
const STEEL_GRAIN = GRAIN / 16;

/** The riser at a rate: `RISER_LENGTH` long, loudest and brightest at its end, ending in exact silence. */
export function renderRiser(rate: number, seed = 0): Stereo {
  return whole(riserWork(rate, seed));
}

/** The riser as work, a grain at a time. */
export function* riserWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(RISER_LENGTH * rate);
  const bl = bandPass(SWEEP_FROM, SWEEP_Q, rate), br = bandPass(SWEEP_FROM, SWEEP_Q, rate);
  // The band's upper skirt bounded, so the noise over the sweep is the same at any rate.
  const tops = [lowPass(SWEEP_TOP_HZ, 0.7, rate), lowPass(SWEEP_TOP_HZ, 0.7, rate), lowPass(SWEEP_TOP_HZ, 0.7, rate), lowPass(SWEEP_TOP_HZ, 0.7, rate)];
  // The flutter draws from its own stream, so it moves alike at any rate.
  const flutter = smoothNoise(seeded(mixSeed(STING_SEED ^ 0xf1, seed)), 2 * FLUTTER_TO, rate);
  // The noise on a fixed grid, so the riser is the same sound at any rate; the band-pass's own gain (`noiseNorm`, for noise of a draw a
  // sample) grows with the root of the rate, which `gridGain` takes back.
  const gridGain = Math.sqrt(48_000 / rate);
  const noiseL = gridNoise(seeded(mixSeed(STING_SEED ^ 0x1e, seed)), NOISE_GRID_HZ, rate), noiseR = gridNoise(seeded(mixSeed(STING_SEED ^ 0x41, seed)), NOISE_GRID_HZ, rate);
  const left = new Float64Array(n), right = new Float64Array(n);
  const retune = Math.max(1, Math.round(RETUNE * rate));
  let phase = 0, flutterPhase = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const u = i / n;
      // The sweep is retuned every `RETUNE` seconds (its state kept): a slow glide, so no zipper.
      if (i % retune === 0) {
        const f = SWEEP_FROM * (SWEEP_TO / SWEEP_FROM) ** u;
        tune(bl, f, SWEEP_Q, rate);
        tune(br, f, SWEEP_Q, rate);
      }
      const swell = u ** SWELL;
      flutterPhase += (2 * Math.PI * (FLUTTER_FROM + (FLUTTER_TO - FLUTTER_FROM) * u)) / rate;
      const shake = 1 + FLUTTER_DEPTH * u * (0.6 * Math.sin(flutterPhase) + 0.4 * flutter());
      phase += (2 * Math.PI * GLIDE_HZ * 2 ** u) / rate;
      const tone = RISER_TONE * swell * Math.tanh(1.5 * Math.sin(phase));
      const nl = tick(tops[1]!, tick(tops[0]!, tick(bl, noiseL()))), nr = tick(tops[3]!, tick(tops[2]!, tick(br, noiseR())));
      left[i] = (RISER_NOISE * gridGain * nl * swell + tone) * shake;
      right[i] = (RISER_NOISE * gridGain * nr * swell + tone) * shake;
    }
    yield g1 - g0;
  }
  fadeTail(left, Math.round(CUT * rate));
  fadeTail(right, Math.round(CUT * rate));
  return yield* finishWork(left, right, RISER_GAIN, rate);
}

/** The hit at a rate: `HIT_LENGTH` long, a slam at once and gone within a second, ending in exact silence. */
export function renderHit(rate: number, seed = 0): Stereo {
  return whole(hitWork(rate, seed));
}

/** The hit as work, a grain at a time (a sample of its twelve partials counts as sixteen). */
export function* hitWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(HIT_LENGTH * rate);
  const rand = seeded(mixSeed(STING_SEED ^ 0x417, seed));
  const slam = lowPass(SLAM_HZ, 0.7, rate), slamNorm = lowNorm(SLAM_HZ, rate);
  const click = bandPass(CLICK_HZ, 0.8, rate);
  // The steel's partials: each mode twice, a fraction apart, at its place; phases drawn.
  const partials = STEEL.flatMap(([ratio, level, pan]) =>
    [1 - STEEL_BEAT / 2, 1 + STEEL_BEAT / 2].map((detune) => {
      const f = capHz(STEEL_HZ * ratio * detune, rate);
      const [l, r] = panGains(pan);
      return { w: (2 * Math.PI * f) / rate, phase: 2 * Math.PI * rand(), level: level / 2, l, r, decay: STEEL_DECAY / ratio ** 0.3 };
    }),
  );
  const left = new Float64Array(n), right = new Float64Array(n);
  let phase = 0;
  for (let g0 = 0; g0 < n; g0 += STEEL_GRAIN) {
    const g1 = Math.min(n, g0 + STEEL_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const attack = clamp(t / ATTACK, 0, 1);
      phase += (2 * Math.PI * (BODY_TO + (BODY_FROM - BODY_TO) * Math.exp(-t / BODY_FALL))) / rate;
      const knock = Math.exp(-t / BODY_DECAY) * Math.sin(phase);
      const body = (BODY_LEVEL * Math.tanh(DRIVE * knock)) / Math.tanh(DRIVE);
      const noise = 2 * rand() - 1;
      let m = body + SLAM_LEVEL * Math.exp(-t / SLAM_DECAY) * tick(slam, noise) * slamNorm * 0.577;
      const c = tick(click, noise);
      if (t < CLICK) m += CLICK_LEVEL * (1 - t / CLICK) * c;
      let l = m * attack, r = m * attack;
      for (const p of partials) {
        const v = p.level * Math.exp(-t / p.decay) * Math.sin(p.w * i + p.phase) * attack;
        l += v * p.l;
        r += v * p.r;
      }
      left[i] = l;
      right[i] = r;
    }
    yield ((g1 - g0) * GRAIN) / STEEL_GRAIN;
  }
  fadeTail(left, Math.round(END_FADE * rate));
  fadeTail(right, Math.round(END_FADE * rate));
  return yield* finishWork(left, right, HIT_GAIN, rate);
}
