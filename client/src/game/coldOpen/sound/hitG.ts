/**
 * Hit G, no warning: on the beat (`hitGBeat`, `beat.ts`) the crack, a burst of the roar and the shriek together, the slam under them, and
 * nothing before. Each of the seven visits draws its own, the same every time: its shriek moved off the finale's by one of `SHRIEKS` (no
 * two visits the same, and never the finale's own), its roar's pitch and growl from its own seed; and it grows visit by visit: heavier
 * (the roar and the slam), longer, and driven harder.
 */
import { mixSeed, seeded, whole, type Stereo, type Work } from "./dsp.js";
import { beatWork, type Beat } from "./beat.js";

/** The visits' shrieks, semitones off the finale's own cluster: each visit takes one. */
const SHRIEKS: readonly number[] = [-6, -5, -4, -3, -2, -1, 1];
const HIT_G_SEED = 0x4176_6a0e;

/** Each visit's place in `SHRIEKS`: a fixed shuffle. */
const ORDER = ((): number[] => {
  const rand = seeded(mixSeed(HIT_G_SEED, 0x91));
  const out = [0, 1, 2, 3, 4, 5, 6];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
})();

/** Visit `visit`'s beat (1 to 7). */
export function hitGBeat(visit: number): Beat {
  const v = Math.min(7, Math.max(1, Math.round(visit))), u = (v - 1) / 6;
  const rand = seeded(mixSeed(HIT_G_SEED, v));
  return {
    length: 0.6 + 0.055 * (v - 1) + 0.02 * rand(),
    crack: 1,
    crackTop: 10_000,
    slam: 0.4 + 0.5 * u,
    roar: 0.45 + 0.45 * u,
    roarHz: 36 + 10 * rand(),
    growlHz: 27 + 8 * rand(),
    roarDecay: 0.09 + 0.05 * u,
    air: 0.1,
    airTop: 9000,
    roughHz: 70 + 10 * rand(),
    airDecay: 0.08,
    shriek: { level: 1.2, semitones: SHRIEKS[ORDER[v - 1] as number] as number, count: 3 + Math.floor(3 * rand()), hold: 0.07 + 0.04 * u, fall: 0.5 + 0.3 * u + 0.1 * rand(), fallTime: 0.12, decay: 0.09 + 0.02 * u },
    drive: 2 + u,
    seed: mixSeed(HIT_G_SEED, v + 100),
  };
}

/** Hit G's beat for a visit at a rate. */
export function renderHitG(visit: number, rate: number): Stereo {
  return whole(hitGWork(visit, rate));
}
export function hitGWork(visit: number, rate: number): Work<Stereo> {
  return beatWork(hitGBeat(visit), rate);
}
