/**
 * The finish's sound as the scene's graph plays it (and, with `through`, on through the patterned stretch and the black to the card's
 * beat: the blast held, into the same shaper at `blast`, its course timed from the finish's end as `coldSound.ts`'s `layersOf` times it,
 * the roar's layers cut over the join where the finish ends before them (calm), the finish's level cut at the blast's end) (`coldSound.ts`), from the real instruments and the real mix, at full volume: the hit
 * (at `hit + hitUnderRoar`) and the crack (at `crack`) from the sting, the roar (at `roarIn`, its pause hold whole) and, where the full
 * finish plays, the air and the shriek (at `air` and `shriek`, their holds whole) summed into the finish's input, driven by `finishDrive`
 * over the curve's span, through the shaper's curve as a `WaveShaperNode` with no oversampling maps it (Web Audio: the input's place along the curve,
 * linear between its points, its ends held beyond them), then the finish's level after the shaper: the roar's course as the score in
 * use has it (`coldScore()`'s finish, full or calm: its held gain frame by frame, and its held look after), times `roar` and the calm
 * variant's drop, whole at the sting's first sample (set there, as the scene sets it), each later change eased over `roarEdge` as
 * `setTargetAtTime` eases it.
 */
import { COLD_MIX, FINISH_SPAN, dbGain, finishCurve, type ColdMix } from "../../src/game/coldOpen/coldMix.js";
import { COLD_FINISH, coldScore, finishEnd } from "../../src/game/coldOpen/coldScore.js";
import { BLAST_FADES_AT, BLAST_JOIN, renderBlast } from "../../src/game/coldOpen/sound/blast.js";
import { EDGE_TAUS } from "../../src/game/coldOpen/coldSound.js";
import { renderAir } from "../../src/game/coldOpen/sound/air.js";
import { renderCrack } from "../../src/game/coldOpen/sound/crack.js";
import { renderRoar } from "../../src/game/coldOpen/sound/roar.js";
import { renderShriek } from "../../src/game/coldOpen/sound/shriek.js";
import { renderHit } from "../../src/game/coldOpen/sound/sting.js";
import { SCARE_FPS, type ScareLook, type ScarePart } from "../../src/game/scare/score.js";
import { fft } from "./sound/measure.js";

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
  /** What went into the shaper (after the drive, before the curve's span), each part alone, the left ear's: the hit's, the roar's, and the rest's (the crack, the air and the shriek). */
  readonly hitIn: Float32Array;
  readonly roarIn: Float32Array;
  readonly layersIn: Float32Array;
  /** The blast's, the left ear's (after the drive). */
  readonly blastIn: Float32Array;
  /** When (s from the sting) the blast starts, its fade begins (the finish's end) and it ends. */
  readonly blastFrom: number;
  readonly fadeFrom: number;
  readonly blastEnd: number;
  /** The level after the shaper, sample by sample. */
  readonly level: Float32Array;
};

type Rendered = { left: Float32Array; right: Float32Array };
const renders = new Map<number, { hit: Rendered; roar: Rendered; crack: Rendered; air: Rendered; shriek: Rendered; blast: Rendered }>();
const rendered = (rate: number) => {
  let r = renders.get(rate);
  if (!r) renders.set(rate, (r = { hit: renderHit(rate), roar: renderRoar(rate), crack: renderCrack(rate), air: renderAir(rate), shriek: renderShriek(rate), blast: renderBlast(rate) }));
  return r;
};
const sample = (s: Rendered, ear: 0 | 1, i: number): number => (i < s.left.length ? ((ear === 0 ? s.left : s.right)[i] as number) : 0);

/**
 * The finish at a rate, as heard at full volume, from the sting (its first sample) to the hit's end. Under calm the air and the shriek do
 * not sound, and the whole is `calmDrop` less after the shaper; `layers: false` leaves the air and the shriek out of the full finish too.
 */
export function finishOf(rate: number, o: { calm?: boolean; mix?: ColdMix; layers?: boolean; through?: boolean; blast?: boolean } = {}): Finish {
  const mix = o.mix ?? COLD_MIX;
  const { hit, roar, crack, air, shriek, blast } = rendered(rate);
  const curve = finishCurve();
  // The layers' courses, as the scene lays them from the finish's end.
  const end = finishEnd(o.calm === true);
  const runEnd = Math.min(end, roar.left.length / rate);
  const cutRun = runEnd < roar.left.length / rate - 1e-9;
  const blastFrom = Math.max(runEnd - BLAST_JOIN, end - BLAST_FADES_AT);
  const into = BLAST_FADES_AT - (end - blastFrom), blastOffset = into > 1e-9 ? into : 0;
  const blastEnd = blastFrom + blast.left.length / rate - blastOffset;
  const bk = o.blast === false ? 0 : dbGain(mix.blast);
  /** A layer's hold over the joins: the roar's taken out before the finish's end where it is cut there, the blast's brought in where it starts part way. */
  const runHold = (t: number): number => (!cutRun || t <= runEnd - BLAST_JOIN ? 1 : t >= runEnd ? 0 : 1 - (t - (runEnd - BLAST_JOIN)) / BLAST_JOIN);
  const blastHold = (t: number): number => (blastOffset === 0 || t >= blastFrom + BLAST_JOIN ? 1 : t <= blastFrom ? 0 : (t - blastFrom) / BLAST_JOIN);
  const n = o.through === true ? Math.max(hit.left.length, Math.round((blastEnd + 0.05) * rate)) : hit.left.length;
  const left = new Float32Array(n), right = new Float32Array(n), hitIn = new Float32Array(n), roarIn = new Float32Array(n), layersIn = new Float32Array(n), blastIn = new Float32Array(n), level = new Float32Array(n);
  const drive = dbGain(mix.finishDrive);
  const hk = dbGain(mix.hit + mix.hitUnderRoar);
  const ck = dbGain(mix.crack), rk = dbGain(mix.roarIn);
  const highs = o.calm !== true && o.layers !== false;
  const ak = highs ? dbGain(mix.air) : 0, sk = highs ? dbGain(mix.shriek) : 0;
  const course = courseOf(finishOfScore(o.calm === true));
  const k = Math.min(1, dbGain(mix.roar)) * (o.calm === true ? dbGain(mix.calmDrop) : 1);
  const ease = 1 - Math.exp(-1 / (rate * (mix.roarEdge / EDGE_TAUS)));
  let v = course(0) * k;
  const bAt = Math.round(blastFrom * rate) - Math.round(blastOffset * rate);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = Math.floor(t * SCARE_FPS + 1e-9);
    v += ((t >= blastEnd ? 0 : course(f)) * k - v) * ease;
    level[i] = v;
    const rh = runHold(t), bh = blastHold(t) * bk;
    for (const ear of [0, 1] as const) {
      const a = sample(hit, ear, i) * hk * drive, b = sample(roar, ear, i) * rk * drive * rh;
      const c = (sample(crack, ear, i) * ck + (sample(air, ear, i) * ak + sample(shriek, ear, i) * sk) * rh) * drive;
      const d = t >= blastFrom && i - bAt >= 0 ? sample(blast, ear, i - bAt) * bh * drive : 0;
      if (ear === 0) {
        hitIn[i] = a;
        roarIn[i] = b;
        layersIn[i] = c;
        blastIn[i] = d;
      }
      (ear === 0 ? left : right)[i] = shapeBy(curve, (a + b + c + d) / FINISH_SPAN) * v;
    }
  }
  return { left, right, sampleRate: rate, hitIn, roarIn, layersIn, blastIn, blastFrom, fadeFrom: end, blastEnd, level };
}

/** The finish's three runs at full (frames 0 to 4, 11 to 17, 21 to 29), as sample ranges. */
export const RUNS: readonly (readonly [number, number])[] = [[0, 5], [11, 18], [21, 30]];
export const frameAt = (f: number, rate: number): number => Math.round((f / SCARE_FPS) * rate);

/** The bands the finish is measured in (Hz): nine, each from the last's end. */
export const BAND_EDGES: readonly number[] = [0, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 16_000];

/**
 * A stretch of a stereo sound measured as the target's table measures it: the RMS of its mono sum ((L + R) / 2), its peak, the
 * correlation of its two ears, the RMS of both ears together (`both`: the ending's table states its RMS so), and the power of the mono sum in each of `BAND_EDGES`' bands (one Hann window over the whole stretch,
 * zero-padded), each as dBFS (the band's share of the mono sum's power on its RMS).
 */
export function stageOf(s: { left: Float32Array; right: Float32Array; sampleRate: number }, from: number, to: number): { rms: number; both: number; peak: number; corr: number; bands: number[] } {
  const n = to - from;
  let size = 1;
  while (size < 2 * n) size *= 2;
  const re = new Float64Array(size), im = new Float64Array(size);
  let sum = 0, peak = 0, lr = 0, ll = 0, rr = 0;
  for (let i = 0; i < n; i++) {
    const l = s.left[from + i] as number, r = s.right[from + i] as number;
    const m = 0.5 * (l + r);
    sum += m * m;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    lr += l * r;
    ll += l * l;
    rr += r * r;
    re[i] = m * (n > 1 ? 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) : 1);
  }
  fft(re, im);
  const binHz = s.sampleRate / size;
  const power = new Float64Array(size / 2 + 1);
  let total = 0;
  for (let k = 0; k <= size / 2; k++) total += power[k] = (re[k] as number) ** 2 + (im[k] as number) ** 2;
  const rms = 10 * Math.log10(Math.max(sum / n, 1e-30));
  const bands = BAND_EDGES.slice(1).map((hi, b) => {
    const lo = BAND_EDGES[b] as number;
    let p = 0;
    for (let k = 0; k <= size / 2; k++) if (k * binHz >= lo && k * binHz < hi) p += power[k] as number;
    return rms + 10 * Math.log10(Math.max(p / total, 1e-30));
  });
  return { rms, both: 10 * Math.log10(Math.max((ll + rr) / (2 * n), 1e-30)), peak: 20 * Math.log10(Math.max(peak, 1e-15)), corr: lr / Math.sqrt(ll * rr + 1e-30), bands };
}

/**
 * A sound's first `n` samples, as the hit's onset is measured: the peak of either ear, the RMS of the mono sum, and the mono sum's power
 * over 4 kHz as dBFS (its share of the whole, by one rectangular window zero-padded, so the first sample counts in full, on its RMS).
 */
export function onsetOf(s: { left: Float32Array; right: Float32Array; sampleRate: number }, n: number): { peak: number; rms: number; over4k: number } {
  let size = 4096;
  while (size < 4 * n) size *= 2;
  const re = new Float64Array(size), im = new Float64Array(size);
  let sum = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const l = s.left[i] as number, r = s.right[i] as number, m = 0.5 * (l + r);
    sum += m * m;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    re[i] = m;
  }
  fft(re, im);
  let total = 0, high = 0;
  for (let k = 0; k <= size / 2; k++) {
    const p = (re[k] as number) ** 2 + (im[k] as number) ** 2;
    total += p;
    if ((k * s.sampleRate) / size >= 4000) high += p;
  }
  const rms = 10 * Math.log10(Math.max(sum / n, 1e-30));
  return { peak: 20 * Math.log10(Math.max(peak, 1e-15)), rms, over4k: rms + 10 * Math.log10(Math.max(high / total, 1e-30)) };
}
