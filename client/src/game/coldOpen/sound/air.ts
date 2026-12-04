/**
 * The air: the finish's high layer, as plain arithmetic. Noise between `AIR_FROM` and `AIR_TO` Hz, made rough by a gate `ROUGH_HZ` times a
 * second (each cycle's half signed by a cycle a little out of step with it, rooted, so the level lurches between about a tenth and all of
 * it), and fluttering slowly (`FLUTTER_POINTS` levels drawn over its length between `FLUTTER_LOW` and 1, joined by straight lines), then
 * through two low-passes at the band's top (the gate's steps carry nothing near the top of the rate). A
 * second long (`AIR_LENGTH`, the finish's whole course: the scene cuts it with the roar), the same in both ears, gone to exact silence over
 * its last `END` seconds. The same samples every time for a seed.
 */
import { GRAIN, bandNoiseWork, fadeTail, finishWork, lowPass, mixSeed, seeded, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s). */
export const AIR_LENGTH = 1;
/** Its band (Hz), its roughness (Hz) and the gate's floor and depth, its flutter (levels over its length) and the flutter's least. */
export const AIR_FROM = 3000, AIR_TO = 10_000, ROUGH_HZ = 73;
const ROUGH_FLOOR = 0.55, ROUGH_DEPTH = 0.45, FLUTTER_POINTS = 40, FLUTTER_LOW = 0.7;
/** The fade to exact silence (s), and the whole, of full scale. */
const END = 0.005, GAIN = 0.17;
const AIR_SEED = 0xa125_3e7f;
/** A grain of the gate and the flutter, samples. */
const GATE_GRAIN = GRAIN / 4;

/** The air at a rate: `AIR_LENGTH` long, rough and fluttering, ending in exact silence. */
export function renderAir(rate: number, seed = 0): Stereo {
  return whole(airWork(rate, seed));
}

/** The air as work, a grain at a time (a sample of its gate counts as four). */
export function* airWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(AIR_LENGTH * rate);
  const rand = seeded(mixSeed(AIR_SEED, seed));
  const step = rand() * 2 * Math.PI;
  const flutter = Array.from({ length: FLUTTER_POINTS }, () => rand());
  const noise = yield* bandNoiseWork(rand, n, AIR_FROM, AIR_TO, rate);
  const top = [lowPass(AIR_TO, Math.SQRT1_2, rate), lowPass(AIR_TO, Math.SQRT1_2, rate)];
  const out = new Float64Array(n);
  for (let g0 = 0; g0 < n; g0 += GATE_GRAIN) {
    const g1 = Math.min(n, g0 + GATE_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const w = 2 * Math.PI * ROUGH_HZ * t;
      const gate = ROUGH_FLOOR + ROUGH_DEPTH * Math.sign(Math.sin(w + step)) * Math.sqrt(Math.abs(Math.sin(w)));
      const u = (t / AIR_LENGTH) * (FLUTTER_POINTS - 1);
      const k = Math.min(FLUTTER_POINTS - 2, Math.floor(u));
      const f = (flutter[k] as number) + ((flutter[k + 1] as number) - (flutter[k] as number)) * (u - k);
      let v = (noise[i] as number) * gate * (FLUTTER_LOW + (1 - FLUTTER_LOW) * f);
      for (const lp of top) v = tick(lp, v);
      out[i] = v;
    }
    yield ((g1 - g0) * GRAIN) / GATE_GRAIN;
  }
  fadeTail(out, Math.round(END * rate));
  return yield* finishWork(out, out.slice(), GAIN, rate);
}
