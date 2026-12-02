/**
 * The finish's sound as the scene's graph plays it (`coldSound.ts`), from the real instruments and the real mix, at full volume: the hit
 * (at `hit + hitUnderRoar`) and the roar (its pause hold whole) summed into the finish's input, driven by `finishDrive` over the curve's
 * span, through the shaper's curve as a `WaveShaperNode` with no oversampling maps it (Web Audio: the input's place along the curve,
 * linear between its points, its ends held beyond them), then the finish's level after the shaper: the roar's course as the score in
 * use has it (`coldScore()`'s finish, full or calm: its held gain frame by frame, and its held look after), times `roar` and the calm
 * variant's drop, each change eased over `roarEdge` as `setTargetAtTime` eases it, from nothing at the sting.
 */
import { COLD_MIX, FINISH_SPAN, dbGain, finishCurve, type ColdMix } from "../../src/game/coldOpen/coldMix.js";
import { COLD_FINISH, coldScore } from "../../src/game/coldOpen/coldScore.js";
import { EDGE_TAUS } from "../../src/game/coldOpen/coldSound.js";
import { renderRoar } from "../../src/game/coldOpen/sound/roar.js";
import { renderHit } from "../../src/game/coldOpen/sound/sting.js";
import { SCARE_FPS, type ScareLook, type ScarePart } from "../../src/game/scare/score.js";

/** The roar's level by frame (0 on, from the sting) of a finish section: its looks' held gain, and its held look's after its end. */
function courseOf(part: ScarePart): (f: number) => number {
  const of = (l: ScareLook | null | undefined): number => (l !== null && l !== undefined && l.gain === "roar" ? l.gainLevel : 0);
  return (f) => (f < part.end ? of(part.looks[f - part.from]) : of(part.held));
}
const finishOfScore = (calm: boolean): ScarePart => {
  const parts = calm ? coldScore().calm : coldScore().full;
  const part = parts.find((p) => p.name === COLD_FINISH);
  if (part === undefined) throw new Error("the score has no finish");
  return part;
};
/** The roar's level by frame of the finish, as the score in use has it; and calm's. */
export const scoredRoar = (f: number): number => courseOf(finishOfScore(false))(f);
export const scoredCalm = (f: number): number => courseOf(finishOfScore(true))(f);

/** A `WaveShaperNode`'s mapping with no oversampling: where the input falls along the curve, linear between its two nearest points. */
export function shapeBy(curve: Float32Array, x: number): number {
  const n = curve.length;
  const v = ((n - 1) / 2) * (x + 1);
  if (v <= 0) return curve[0] as number;
  if (v >= n - 1) return curve[n - 1] as number;
  const k = Math.floor(v), f = v - k;
  return (1 - f) * (curve[k] as number) + f * (curve[k + 1] as number);
}

export type Finish = {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  /** What went into the shaper (after the drive, before the curve's span), each part alone: the hit's and the roar's. */
  readonly hitIn: Float32Array;
  readonly roarIn: Float32Array;
  /** The level after the shaper, sample by sample. */
  readonly level: Float32Array;
};

const renders = new Map<number, { hit: ReturnType<typeof renderHit>; roar: ReturnType<typeof renderRoar> }>();
const rendered = (rate: number) => {
  let r = renders.get(rate);
  if (!r) renders.set(rate, (r = { hit: renderHit(rate), roar: renderRoar(rate) }));
  return r;
};

/** The finish at a rate, as heard at full volume, from the sting (its first sample) to the hit's end. */
export function finishOf(rate: number, o: { calm?: boolean; mix?: ColdMix } = {}): Finish {
  const mix = o.mix ?? COLD_MIX;
  const { hit, roar } = rendered(rate);
  const curve = finishCurve();
  const n = hit.left.length;
  const left = new Float32Array(n), right = new Float32Array(n), hitIn = new Float32Array(n), roarIn = new Float32Array(n), level = new Float32Array(n);
  const drive = dbGain(mix.finishDrive);
  const hk = dbGain(mix.hit + mix.hitUnderRoar);
  const course = courseOf(finishOfScore(o.calm === true));
  const k = Math.min(1, dbGain(mix.roar)) * (o.calm === true ? dbGain(mix.calmDrop) : 1);
  const ease = 1 - Math.exp(-1 / (rate * (mix.roarEdge / EDGE_TAUS)));
  let v = 0;
  for (let i = 0; i < n; i++) {
    const f = Math.floor((i / rate) * SCARE_FPS + 1e-9);
    v += (course(f) * k - v) * ease;
    level[i] = v;
    for (const [out, h, r] of [[left, hit.left, roar.left], [right, hit.right, roar.right]] as const) {
      const a = (h[i] as number) * hk * drive, b = (i < r.length ? (r[i] as number) : 0) * drive;
      if (out === left) {
        hitIn[i] = a;
        roarIn[i] = b;
      }
      out[i] = shapeBy(curve, (a + b) / FINISH_SPAN) * v;
    }
  }
  return { left, right, sampleRate: rate, hitIn, roarIn, level };
}

/** The finish's three runs at full (frames 0 to 4, 11 to 17, 21 to 29), as sample ranges. */
export const RUNS: readonly (readonly [number, number])[] = [[0, 5], [11, 18], [21, 30]];
export const frameAt = (f: number, rate: number): number => Math.round((f / SCARE_FPS) * rate);
