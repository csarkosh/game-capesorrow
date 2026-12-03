/**
 * A visit's swell: the catch's bright swell in little, as plain arithmetic, from a plan (`hitF.ts`). Noise from `from` to `to` Hz moving
 * from the right to the left as it rises, and under it a low rumble of a few beating tones (`RUMBLE_HZ` times `rumbleLift`, `rumble`
 * strong), both rising together on a time constant of a fifth of its length (no less than `LEAST_RISE`) toward its end, so it is loudest
 * at its last moment; then cut dead (`END`, a millisecond, to exact silence): the silence after it is the plan's (`silence`), and the
 * beat comes on its end. The same samples every time for a plan.
 */
import { GRAIN, bandNoiseWork, fadeTail, finishWork, large, mixSeed, panGains, seeded, type Stereo, type Work } from "./dsp.js";

/** A swell: what a hit draws for a visit. */
export type Rise = {
  /** Its length (s), and the silence after it to the beat (s). */
  readonly length: number;
  readonly silence: number;
  /** Its band (Hz). */
  readonly from: number;
  readonly to: number;
  /** The rumble's level against the noise, and how far its tones are lifted (a ratio). */
  readonly rumble: number;
  readonly rumbleLift: number;
  readonly seed: number;
};

/** The rumble's tones (Hz) and each one's partner a beat apart (Hz). */
const RUMBLE_HZ: readonly number[] = [33.5, 50.3, 71.1];
const RUMBLE_BEAT = 0.7;
/** Where the noise starts in the field (it ends at the mirror), the least rise's time constant (s), the cut (s), and the whole. */
const PAN = 0.8, LEAST_RISE = 0.04, END = 0.001, GAIN = 0.2;

/** A swell at a rate: rising to its end, right to left, cut dead to exact silence. */
export function* riseWork(p: Rise, rate: number): Work<Stereo> {
  const n = Math.max(2, Math.round(p.length * rate));
  // The band's noise at an RMS of one over its length, so it is as loud at any rate.
  const noise = yield* bandNoiseWork(seeded(mixSeed(0x7153_0001, p.seed)), n, p.from, p.to, rate);
  const rand = seeded(mixSeed(0x7153_0002, p.seed));
  const tones = RUMBLE_HZ.flatMap((hz) => [0, RUMBLE_BEAT].map((beat) => ({ w: (2 * Math.PI * (hz * p.rumbleLift + beat)) / rate, phase: 2 * Math.PI * rand() })));
  const tau = Math.max(LEAST_RISE, p.length / 5) * rate;
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n);
  yield GRAIN;
  // A sample of its filters and tones counts as four.
  const STEP = GRAIN / 4;
  for (let g0 = 0; g0 < n; g0 += STEP) {
    const g1 = Math.min(n, g0 + STEP);
    for (let i = g0; i < g1; i++) {
      const rise = Math.exp((i - (n - 1)) / tau);
      const v = noise[i] as number;
      let low = 0;
      for (const t of tones) low += Math.sin(t.w * i + t.phase);
      low *= p.rumble / tones.length;
      const [l, r] = panGains(PAN - (2 * PAN * i) / (n - 1));
      left[i] = (v * l + low) * rise;
      right[i] = (v * r + low) * rise;
    }
    yield ((g1 - g0) * GRAIN) / STEP;
  }
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, GAIN, rate);
}
