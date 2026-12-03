/**
 * The crack: the top of the sting's first instant, as plain arithmetic. A click `CLICK` seconds long (a half raised cosine from full to
 * nothing) and over it a burst of wide noise (`BURST_FROM` to `BURST_TO` Hz) dying on a time constant of `BURST_DECAY`, `CRACK_LENGTH`
 * in all, the whole through two low-passes at the burst's top (so its first sample's step from silence carries nothing near the top of the
 * rate), the same in both ears (it is struck in the middle), ending in exact silence. It sounds with the hit, through the finish's shaper.
 * The same samples every time for a seed.
 */
import { GRAIN, bandNoiseWork, fadeTail, finishWork, lowPass, mixSeed, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s). */
export const CRACK_LENGTH = 0.045;
/** The click's length (s); the burst's band (Hz), its time constant (s) and its level against the click. */
export const CLICK = 0.0015, BURST_FROM = 1500, BURST_TO = 16_000, BURST_DECAY = 0.009;
const BURST_LEVEL = 0.5;
/** The fade to exact silence at its end (s), and the whole, of full scale. */
const END = 0.003, GAIN = 0.2;
const CRACK_SEED = 0xc2ac_0b17;

/** The crack at a rate: `CRACK_LENGTH` long, at full on its first sample, ending in exact silence. */
export function renderCrack(rate: number, seed = 0): Stereo {
  return whole(crackWork(rate, seed));
}

/** The crack as work, a grain at a time. */
export function* crackWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(CRACK_LENGTH * rate);
  const noise = yield* bandNoiseWork(seeded(mixSeed(CRACK_SEED, seed)), n, BURST_FROM, BURST_TO, rate);
  const click = Math.round(CLICK * rate);
  const top = [lowPass(BURST_TO, Math.SQRT1_2, rate), lowPass(BURST_TO, Math.SQRT1_2, rate)];
  const left = new Float64Array(n);
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const c = i < click ? 0.5 + 0.5 * Math.cos((Math.PI * i) / click) : 0;
      let v = c + BURST_LEVEL * (noise[i] as number) * Math.exp(-i / (BURST_DECAY * rate));
      for (const f of top) v = tick(f, v);
      left[i] = v;
    }
    yield g1 - g0;
  }
  fadeTail(left, Math.round(END * rate));
  return yield* finishWork(left, left.slice(), GAIN, rate);
}
