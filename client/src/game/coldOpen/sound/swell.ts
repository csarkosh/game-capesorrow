/**
 * The swell's drone: the low body the scare's build rises on, as plain arithmetic. A loop of `SWELL_LOOP` seconds that the scene plays
 * over the build with its level driven from the lull's clock (`coldSound.ts`, `swellLevel` in `coldMix.ts`); the drone itself holds still.
 *
 * In the motif's key, under the catch's chord (the rise's top chord at the last appearance's height: B flat 4, B 4, E 5, F 5, with B
 * flat 3 under it): B flat 1, the E a tritone over it, and B flat 0 under both, each a pair of tones a fraction of a hertz apart that
 * beats slowly (`SWELL_BEATS_HZ`), each tone a few dark partials falling steeply (k^-`ROLL`); under them a rumble of low inharmonic
 * partials. Every frequency is a whole number of cycles in the loop (a multiple of 1 / `SWELL_LOOP` Hz), so the loop's last sample runs
 * on into its first with no seam to join. Each ear has its own phases, so it is wide. The same samples every time for a seed.
 *
 * The tones are run as rotating phasors (one complex multiply a partial a sample), not a sine each, so the four seconds cost little.
 */
import { GRAIN, large, finishWork, mixSeed, seeded, whole, type Stereo, type Work } from "./dsp.js";

/** The loop's length (s); every frequency is a multiple of its inverse. */
export const SWELL_LOOP = 4;

/** The notes (Hz, on the loop's grid): B flat 1, the E a tritone over it (E 2), and B flat 0; how far each pair's second tone is above it (Hz); and its level. */
export const SWELL_NOTES_HZ: readonly number[] = [58.25, 82.5, 29.25];
export const SWELL_BEATS_HZ: readonly number[] = [0.5, 0.25, 0.25];
const NOTE_LEVELS: readonly number[] = [1, 0.5, 0.6];
/** The pair's second tone against its first, so a beat swells and sinks without falling to nothing. */
const PAIR = 0.45;
/** Partials a tone, and how steeply they fall. */
const PARTIALS = 6, ROLL = 1.8;
/** The rumble: how many partials, between which frequencies (Hz), and each one's level. */
const RUMBLE = 14, RUMBLE_FROM = 32, RUMBLE_TO = 95, RUMBLE_LEVEL = 0.05;
/** The whole, of full scale. */
const GAIN = 0.2;
const SWELL_SEED = 0x5e11_d70e;
/** A grain of the partials, samples. */
const PARTIAL_GRAIN = GRAIN / 8;

/** The swell's drone at a rate: `SWELL_LOOP` long, a loop whose end runs on into its start. */
export function renderSwell(rate: number, seed = 0): Stereo {
  return whole(swellWork(rate, seed));
}

/** The swell as work, a grain at a time (a sample of its fifty partials counts as eight). */
export function* swellWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(SWELL_LOOP * rate);
  const grid = 1 / SWELL_LOOP;
  const out: Float64Array[] = [];
  for (const ear of [0x1e, 0x41]) {
    const rand = seeded(mixSeed(SWELL_SEED ^ ear, seed));
    // Every partial: its rotation a sample (cos, sin) and its phasor, at its level.
    const cs: number[] = [], sn: number[] = [], re: number[] = [], im: number[] = [];
    const add = (hz: number, level: number): void => {
      const w = (2 * Math.PI * hz) / rate;
      const phase = 2 * Math.PI * rand();
      cs.push(Math.cos(w));
      sn.push(Math.sin(w));
      re.push(level * Math.cos(phase));
      im.push(level * Math.sin(phase));
    };
    SWELL_NOTES_HZ.forEach((f, v) => {
      const level = NOTE_LEVELS[v] as number;
      for (const [hz, share] of [[f, 1], [f + (SWELL_BEATS_HZ[v] as number), PAIR]] as const) {
        for (let k = 1; k <= PARTIALS; k++) add(hz * k, (level * share) / k ** ROLL);
      }
    });
    for (let r = 0; r < RUMBLE; r++) {
      const hz = Math.round((RUMBLE_FROM + (RUMBLE_TO - RUMBLE_FROM) * rand()) / grid) * grid;
      add(hz, RUMBLE_LEVEL);
    }
    yield* large(n);
    const ch = new Float64Array(n);
    yield GRAIN;
    const m = cs.length;
    for (let g0 = 0; g0 < n; g0 += PARTIAL_GRAIN) {
      const g1 = Math.min(n, g0 + PARTIAL_GRAIN);
      for (let i = g0; i < g1; i++) {
        let sum = 0;
        for (let p = 0; p < m; p++) {
          const a = re[p] as number, b = im[p] as number, c = cs[p] as number, s = sn[p] as number;
          sum += b;
          re[p] = a * c - b * s;
          im[p] = a * s + b * c;
        }
        ch[i] = sum;
      }
      yield ((g1 - g0) * GRAIN) / PARTIAL_GRAIN;
    }
    out.push(ch);
  }
  return yield* finishWork(out[0] as Float64Array, out[1] as Float64Array, GAIN, rate);
}
