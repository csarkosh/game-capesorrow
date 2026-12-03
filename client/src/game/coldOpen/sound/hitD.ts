/**
 * Hit D, the glassy climb: a visit's hit as a high cluster of bowed strings, of the title card's family but its own, screeching up and
 * gone, as plain arithmetic (`screech.ts`). Each of the seven visits draws its own (`hitDScreech`): its pitch (`ROOT_HZ` raised by one of
 * `BASES`, no two visits the same), its cluster (`VOICES_FROM` to `VOICES_TO` voices, each a draw of `CLUSTER` over it), its length (one
 * of `LENGTHS`, no two the same) and how far it climbs (more the nearer the visit). Glassy: few partials, falling steeply, each with the
 * motif's steel ratio over it, a quick shiver, no grind and no drive; struck with a little of the title's scrape and thud.
 *
 * Its pitches sit about 14 cents off the title's tuning, so no voice is one of the title's. The same samples every time for a
 * visit.
 */
import { mixSeed, seeded, whole, type Stereo, type Work } from "./dsp.js";
import { screechWork, type Screech } from "./screech.js";

/** Its lowest pitch (Hz: under C sharp 6 by about 14 cents), the visits' pitches over it (semitones), and the cluster's intervals over each. */
export const ROOT_HZ = 1100;
const BASES: readonly number[] = [0, 1, 3, 4, 6, 7, 9];
const CLUSTER: readonly number[] = [1, 2, 6, 11, 13, 14, 18];
const VOICES_FROM = 3, VOICES_TO = 5;
/** The visits' lengths (s). */
const LENGTHS: readonly number[] = [0.62, 0.69, 0.76, 0.83, 0.9, 0.97, 1.04];
const HIT_D_SEED = 0x417d_91a5;

/** Each visit's place in `BASES` and in `LENGTHS`: two fixed shuffles, so the seven differ in both. */
const ORDER = shuffled(0xd1), LONG = shuffled(0xd2);

function shuffled(salt: number): number[] {
  const rand = seeded(mixSeed(HIT_D_SEED, salt));
  const out = [0, 1, 2, 3, 4, 5, 6];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/** Visit `visit`'s screech (1 to 7). */
export function hitDScreech(visit: number): Screech {
  const v = Math.min(7, Math.max(1, Math.round(visit)));
  const rand = seeded(mixSeed(HIT_D_SEED, v));
  const base = ROOT_HZ * Math.pow(2, (BASES[ORDER[v - 1] as number] as number) / 12);
  const count = VOICES_FROM + Math.floor(rand() * (VOICES_TO - VOICES_FROM + 1));
  const pool = [...CLUSTER];
  const over: number[] = [0];
  while (over.length < count) over.push(pool.splice(Math.floor(rand() * pool.length), 1)[0] as number);
  over.sort((a, b) => a - b);
  return {
    length: LENGTHS[LONG[v - 1] as number] as number,
    voices: over.map((o, k) => ({ hz: base * Math.pow(2, o / 12), pan: k === 0 ? 0 : 1.6 * rand() - 0.8, level: 1 / Math.sqrt(count) })),
    glide: 4 + 0.6 * (v - 1) + rand(),
    glideTime: 0.12 + 0.06 * rand(),
    glidePower: 0.7,
    scoop: 2,
    roll: 1.3,
    top: 9000,
    glass: 0.35,
    vibrato: 0.35,
    shiverFrom: 14,
    shiverTo: 20,
    shiverDepth: 0.55,
    grit: 0.08,
    grind: 0,
    grindHz: 0,
    drive: 0,
    hold: 0.04 + 0.012 * rand(),
    decay: 0.065 + 0.012 * rand(),
    scrape: 0.15,
    thud: 0.25,
    seed: mixSeed(HIT_D_SEED, v + 100),
  };
}

/** Hit D for a visit at a rate. */
export function renderHitD(visit: number, rate: number): Stereo {
  return whole(hitDWork(visit, rate));
}

/** Hit D for a visit as work, a grain at a time. */
export function hitDWork(visit: number, rate: number): Work<Stereo> {
  return screechWork(hitDScreech(visit), rate);
}
