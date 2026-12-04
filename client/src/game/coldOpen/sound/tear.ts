/**
 * The tear: the sound of a frame of the scare's build torn into the picture, as plain arithmetic. About 45 ms (`TEAR_LENGTH`) of noise
 * through a low-pass at `TEAR_HZ` (twice, so little is left above twice it), struck at full on its first sample and dying on a straight
 * line to exact silence at its end. The noise is drawn on a fixed grid (`gridNoise`), so it is the same sound at any rate; each ear its own
 * stream, so it is a little wide. The same samples every time for a seed.
 */
import { GRAIN, finishWork, gridNoise, lowPass, mixSeed, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s) and its low-pass's corner (Hz). */
export const TEAR_LENGTH = 0.045, TEAR_HZ = 1400;

/** The noise's grid (Hz), the low-pass's width (Q), and the whole of full scale. */
const NOISE_GRID_HZ = 24_000, Q = 0.7, GAIN = 1.7;
const TEAR_SEED = 0x7ea2_51c3;
/** A grain of the tear, samples (each through four filters). */
const NOISE_GRAIN = GRAIN / 4;

/** The tear at a rate: `TEAR_LENGTH` long, loudest at its first sample, falling linearly to exact silence at its last. */
export function renderTear(rate: number, seed = 0): Stereo {
  return whole(tearWork(rate, seed));
}

/** The tear as work, a grain at a time (a sample through its four filters counts as four). */
export function* tearWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(TEAR_LENGTH * rate);
  const left = new Float64Array(n), right = new Float64Array(n);
  const filters = [lowPass(TEAR_HZ, Q, rate), lowPass(TEAR_HZ, Q, rate), lowPass(TEAR_HZ, Q, rate), lowPass(TEAR_HZ, Q, rate)];
  const noiseL = gridNoise(seeded(mixSeed(TEAR_SEED ^ 0x1e, seed)), NOISE_GRID_HZ, rate);
  const noiseR = gridNoise(seeded(mixSeed(TEAR_SEED ^ 0x41, seed)), NOISE_GRID_HZ, rate);
  // The filters run on the noise a little before the tear begins, so its first sample is already full: a hard start, not a filter's rise.
  const lead = Math.round(0.004 * rate);
  for (let i = 0; i < lead; i++) {
    tick(filters[1]!, tick(filters[0]!, noiseL()));
    tick(filters[3]!, tick(filters[2]!, noiseR()));
  }
  for (let g0 = 0; g0 < n; g0 += NOISE_GRAIN) {
    const g1 = Math.min(n, g0 + NOISE_GRAIN);
    for (let i = g0; i < g1; i++) {
      const line = 1 - i / (n - 1);
      left[i] = tick(filters[1]!, tick(filters[0]!, noiseL())) * line;
      right[i] = tick(filters[3]!, tick(filters[2]!, noiseR())) * line;
    }
    yield ((g1 - g0) * GRAIN) / NOISE_GRAIN;
  }
  left[n - 1] = 0;
  right[n - 1] = 0;
  return yield* finishWork(left, right, GAIN, rate);
}
