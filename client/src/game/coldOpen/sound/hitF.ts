/**
 * Hit F, the finale's shape in little: a bright swell rising through the view's turn (`hitFSwell`, `rise.ts`), cut dead to a short
 * silence, then on the beat (`hitFBeat`, `beat.ts`) the crack with the high layer over it and a falling shriek, a little of the slam
 * under them. Each of the seven visits draws its own, the same every time: its shriek moved off the finale's by one of `SHRIEKS` (no two
 * visits the same, and never the finale's own), its silence one of `SILENCES`, and the rest from its own seed; and it grows visit by
 * visit: brighter (the air and the crack opening upward, the swell's band rising), heavier (the slam and the swell's rumble) and longer.
 * The swell's length is the turn's less its silence, so the beat comes as the turn ends: `hitFLead`.
 */
import { mixSeed, seeded, whole, type Stereo, type Work } from "./dsp.js";
import { beatWork, type Beat } from "./beat.js";
import { riseWork, type Rise } from "./rise.js";

/** The visits' shrieks, semitones off the finale's own cluster, and the silences before the beat (s): each visit takes one of each. */
const SHRIEKS: readonly number[] = [-5, -4, -3, -2, 2, 3, 4];
const SILENCES: readonly number[] = [0.12, 0.133, 0.146, 0.16, 0.173, 0.186, 0.2];
const HIT_F_SEED = 0x417f_5c4e;

/** Each visit's place in `SHRIEKS` and in `SILENCES`: two fixed shuffles. */
const ORDER = shuffled(0xf1), QUIET = shuffled(0xf2);

function shuffled(salt: number): number[] {
  const rand = seeded(mixSeed(HIT_F_SEED, salt));
  const out = [0, 1, 2, 3, 4, 5, 6];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

const visitOf = (visit: number): number => Math.min(7, Math.max(1, Math.round(visit)));
/** How far through the seven a visit is, 0 at the first, 1 at the last. */
const grow = (v: number): number => (v - 1) / 6;

/** Visit `visit`'s beat (1 to 7). */
export function hitFBeat(visit: number): Beat {
  const v = visitOf(visit), u = grow(v);
  const rand = seeded(mixSeed(HIT_F_SEED, v));
  return {
    length: 0.62 + 0.05 * (v - 1) + 0.02 * rand(),
    crack: 1,
    crackTop: 8000 + 4000 * u,
    slam: 0.35 + 0.35 * u,
    roar: 0,
    roarHz: 40,
    growlHz: 31,
    roarDecay: 0.1,
    air: 0.35 + 0.35 * u,
    airTop: 8000 + 3000 * u,
    roughHz: 64 + 18 * rand(),
    airDecay: 0.1 + 0.04 * u,
    shriek: { level: 1.4, semitones: SHRIEKS[ORDER[v - 1] as number] as number, count: 3 + Math.floor(3 * rand()), hold: 0.08 + 0.04 * u, fall: 0.6 + 0.4 * u + 0.1 * rand(), fallTime: 0.12, decay: 0.09 + 0.02 * u },
    drive: 1.6 + 0.8 * u,
    seed: mixSeed(HIT_F_SEED, v + 100),
  };
}

/** Visit `visit`'s swell for a turn of `turn` seconds: its length the turn's less its silence. */
export function hitFSwell(visit: number, turn: number): Rise {
  const v = visitOf(visit), u = grow(v);
  const silence = SILENCES[QUIET[v - 1] as number] as number;
  return { length: Math.max(0.05, turn - silence), silence, from: 3500 + 1500 * u, to: 9000 + 3000 * u, rumble: 0.3 + 0.5 * u, rumbleLift: 1 + 0.1 * u, seed: mixSeed(HIT_F_SEED, v + 200) };
}

/** The seconds from the swell's start to the beat, for a turn: the swell and its silence, the turn's length. */
export function hitFLead(visit: number, turn: number): number {
  const s = hitFSwell(visit, turn);
  return s.length + s.silence;
}

/** Hit F's beat for a visit at a rate. */
export function renderHitF(visit: number, rate: number): Stereo {
  return whole(hitFWork(visit, rate));
}
export function hitFWork(visit: number, rate: number): Work<Stereo> {
  return beatWork(hitFBeat(visit), rate);
}

/** Hit F's swell for a visit and its turn at a rate. */
export function renderHitFSwell(visit: number, turn: number, rate: number): Stereo {
  return whole(hitFSwellWork(visit, turn, rate));
}
export function hitFSwellWork(visit: number, turn: number, rate: number): Work<Stereo> {
  return riseWork(hitFSwell(visit, turn), rate);
}
