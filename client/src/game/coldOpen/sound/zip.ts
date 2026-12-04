/**
 * The zip: the bright swell the catch cuts off, as plain arithmetic. Noise between `ZIP_FROM` and `ZIP_TO` Hz rising on a time constant of
 * `ZIP_RISE` toward its end (so it is loudest at its last moment), moving from the right to the left as it rises (equal-power, from
 * `ZIP_PAN` to its mirror), and gone to exact silence over its last `END` seconds: no tail, the silence after it is the cut. Its length is
 * the scene's to give (the catch's swell, `CATCH_SWELL_MS`); the same samples every time for a seed and a length.
 */
import { GRAIN, large, bandNoiseWork, fadeTail, finishWork, mixSeed, panGains, seeded, whole, type Stereo, type Work } from "./dsp.js";

/** Its length as the scene plays it (s): the catch's swell before the silence. */
export const ZIP_LENGTH = 0.32;
/** Its band (Hz), its rise's time constant (s), and where it starts in the field (it ends at the mirror of it). */
export const ZIP_FROM = 4000, ZIP_TO = 11_000, ZIP_RISE = 0.07, ZIP_PAN = 0.8;
/** The fade to exact silence at its end (s): a millisecond, so the cut is a cut and not a fade. */
const END = 0.001;
/** The whole, of full scale (the band's noise at an RMS of one at its loudest). */
const GAIN = 0.17;
const ZIP_SEED = 0x2195_e11a;

/** The zip at a rate, `length` seconds long: rising to its end, right to left, ending in exact silence. */
export function renderZip(rate: number, length = ZIP_LENGTH, seed = 0): Stereo {
  return whole(zipWork(rate, length, seed));
}

/** The bright swell as work, a grain at a time. */
export function* zipWork(rate: number, length = ZIP_LENGTH, seed = 0): Work<Stereo> {
  const n = Math.max(2, Math.round(length * rate));
  const noise = yield* bandNoiseWork(seeded(mixSeed(ZIP_SEED, seed)), n, ZIP_FROM, ZIP_TO, rate);
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n);
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const rise = Math.exp((i - (n - 1)) / (ZIP_RISE * rate));
      const [l, r] = panGains(ZIP_PAN - (2 * ZIP_PAN * i) / (n - 1));
      const v = (noise[i] as number) * rise;
      left[i] = v * l;
      right[i] = v * r;
    }
    yield g1 - g0;
  }
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, GAIN, rate);
}
