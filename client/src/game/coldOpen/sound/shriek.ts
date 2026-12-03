/**
 * The shriek: the finish's piercing layer, as plain arithmetic. Not a voice (no vowel, no word, nothing human): an inharmonic cluster of
 * `SHRIEK_HZ` (no two in a small whole ratio), each with four partials falling as 1/k, each wavering on its own (`VIBRATO` of its pitch,
 * `VIBRATO_FROM` to `VIBRATO_TO` times a second), the whole made rough `ROUGH_HZ` times a second, bounded to `SHRIEK_FROM` to `SHRIEK_TO`
 * Hz, and falling an octave over the finish's last run (from `FALL_AT` to its end at `SHRIEK_LENGTH`). The right ear hears it `LATE`
 * seconds after the left, so it stands off the middle. Gone to exact silence over its last `END` seconds. The same samples every time for a
 * seed.
 */
import { GRAIN, fadeTail, finishWork, highPass, lowPass, mixSeed, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s), the cluster (Hz), and the band it is bounded to (Hz). */
export const SHRIEK_LENGTH = 1;
export const SHRIEK_HZ: readonly number[] = [930, 1170, 1490, 1880, 2370];
export const SHRIEK_FROM = 700, SHRIEK_TO = 6000;
/** When it begins to fall (s from its start: the finish's frame 21), and how far by its end (octaves). */
export const FALL_AT = 0.7, FALL_OCTAVES = 1;
/** How much later the right ear hears it (s). */
export const LATE = 0.0007;
/** Its partials a tone, its waver (share of the pitch) and the waver's rates (Hz), and its roughness (Hz). */
const PARTIALS = 4, VIBRATO = 0.03, VIBRATO_FROM = 9, VIBRATO_TO = 14, ROUGH_HZ = 88;
/** The band's skirts: how many high-passes and low-passes. */
const POLES = 4;
/** The fade to exact silence (s), and the whole, of full scale (the cluster at an RMS of one). */
const END = 0.005, GAIN = 0.18;
const SHRIEK_SEED = 0x5421_ee6c;
/** A grain of the tones, samples. */
const TONE_GRAIN = GRAIN / 16;

/** The shriek at a rate: `SHRIEK_LENGTH` long, the right ear `LATE` behind the left, ending in exact silence. */
export function renderShriek(rate: number, seed = 0): Stereo {
  return whole(shriekWork(rate, seed));
}

/** The shriek as work, a grain at a time (a sample of its twenty partials and eight filters counts as sixteen). */
export function* shriekWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(SHRIEK_LENGTH * rate);
  const rand = seeded(mixSeed(SHRIEK_SEED, seed));
  const tones = SHRIEK_HZ.map((hz) => ({ hz, rate: VIBRATO_FROM + (VIBRATO_TO - VIBRATO_FROM) * rand(), phase: 2 * Math.PI * rand(), at: 0 }));
  const chain = [
    ...Array.from({ length: POLES }, () => highPass(SHRIEK_FROM, Math.SQRT1_2, rate)),
    ...Array.from({ length: POLES }, () => lowPass(SHRIEK_TO, Math.SQRT1_2, rate)),
  ];
  const raw = new Float64Array(n);
  let sum = 0;
  for (let g0 = 0; g0 < n; g0 += TONE_GRAIN) {
    const g1 = Math.min(n, g0 + TONE_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const fall = t > FALL_AT ? Math.pow(2, (-FALL_OCTAVES * (t - FALL_AT)) / (SHRIEK_LENGTH - FALL_AT)) : 1;
      let y = 0;
      for (const tone of tones) {
        const f = tone.hz * (1 + VIBRATO * Math.sin(2 * Math.PI * tone.rate * t + tone.phase)) * fall;
        tone.at += (2 * Math.PI * f) / rate;
        for (let k = 1; k <= PARTIALS; k++) y += Math.sin(k * tone.at) / k;
      }
      const rough = Math.sin(2 * Math.PI * ROUGH_HZ * t);
      let v = y * (0.5 + 0.5 * rough * rough);
      for (const f of chain) v = tick(f, v);
      raw[i] = v;
      sum += v * v;
    }
    yield ((g1 - g0) * GRAIN) / TONE_GRAIN;
  }
  const k = sum > 0 ? 1 / Math.sqrt(sum / n) : 0;
  const late = Math.round(LATE * rate);
  const left = new Float64Array(n), right = new Float64Array(n);
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      left[i] = (raw[i] as number) * k;
      right[i] = i >= late ? (raw[i - late] as number) * k : 0;
    }
    yield g1 - g0;
  }
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, GAIN, rate);
}
