/**
 * Hit E, the grinding fall: a visit's hit as a lower cluster of bowed strings, of the title card's family but its own, ground against the
 * bow and torn, falling as it goes, as plain arithmetic (`screech.ts`). Each of the seven visits draws its own (`hitEScreech`): its pitch
 * (`ROOT_HZ` raised by one of `BASES`, no two visits the same), its cluster (`VOICES_FROM` to `VOICES_TO` voices, each a draw of `CLUSTER`
 * over it), its length (one of `LENGTHS`, no two the same) and how far it falls (further the nearer the visit). Grinding: bright partials,
 * heavy grit, the bow sticking and slipping (`GRIND_HZ` a second, deep) and the whole driven into tanh; struck with the title's thud and
 * scrape.
 *
 * Its pitches sit nearly half a semitone off the title's tuning, so no voice is one of the title's. The same samples every time for a
 * visit.
 */
import { mixSeed, seeded, whole, type Stereo, type Work } from "./dsp.js";
import { screechWork, type Screech } from "./screech.js";

/** Its lowest pitch (Hz: over G sharp 3 by about 44 cents), the visits' pitches over it (semitones), and the cluster's intervals over each. */
export const ROOT_HZ = 213;
const BASES: readonly number[] = [0, 1, 2, 4, 5, 7, 8];
const CLUSTER: readonly number[] = [1, 2, 5, 6, 7];
const VOICES_FROM = 3, VOICES_TO = 5;
/** The visits' lengths (s). */
const LENGTHS: readonly number[] = [0.64, 0.71, 0.78, 0.85, 0.92, 0.99, 1.06];
/** The stick and slip's rate (Hz). */
const GRIND_HZ = 38;
const HIT_E_SEED = 0x417e_6a1d;

/** Each visit's place in `BASES` and in `LENGTHS`: two fixed shuffles, so the seven differ in both. */
const ORDER = shuffled(0xe1), LONG = shuffled(0xe2);

function shuffled(salt: number): number[] {
  const rand = seeded(mixSeed(HIT_E_SEED, salt));
  const out = [0, 1, 2, 3, 4, 5, 6];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/** Visit `visit`'s screech (1 to 7). */
export function hitEScreech(visit: number): Screech {
  const v = Math.min(7, Math.max(1, Math.round(visit)));
  const rand = seeded(mixSeed(HIT_E_SEED, v));
  const base = ROOT_HZ * Math.pow(2, (BASES[ORDER[v - 1] as number] as number) / 12);
  const count = VOICES_FROM + Math.floor(rand() * (VOICES_TO - VOICES_FROM + 1));
  const pool = [...CLUSTER];
  const over: number[] = [0];
  while (over.length < count) over.push(pool.splice(Math.floor(rand() * pool.length), 1)[0] as number);
  over.sort((a, b) => a - b);
  return {
    length: LENGTHS[LONG[v - 1] as number] as number,
    voices: over.map((o, k) => ({ hz: base * Math.pow(2, o / 12), pan: k === 0 ? 0 : 1.6 * rand() - 0.8, level: 1 / Math.sqrt(count) })),
    glide: -(4 + 0.5 * (v - 1) + rand()),
    glideTime: 0.14 + 0.06 * rand(),
    glidePower: 1.3,
    scoop: 0,
    roll: 0.5,
    top: 8000,
    glass: 0,
    vibrato: 0.5,
    shiverFrom: 9,
    shiverTo: 13,
    shiverDepth: 0.4,
    grit: 0.2,
    grind: 0.6,
    grindHz: GRIND_HZ,
    drive: 2.5,
    hold: 0.04 + 0.012 * rand(),
    decay: 0.065 + 0.012 * rand(),
    scrape: 0.3,
    thud: 0.8,
    seed: mixSeed(HIT_E_SEED, v + 100),
  };
}

/** Hit E for a visit at a rate. */
export function renderHitE(visit: number, rate: number): Stereo {
  return whole(hitEWork(visit, rate));
}

/** Hit E for a visit as work, a grain at a time. */
export function hitEWork(visit: number, rate: number): Work<Stereo> {
  return screechWork(hitEScreech(visit), rate);
}
