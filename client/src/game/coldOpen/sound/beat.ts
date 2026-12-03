/**
 * A visit's beat: the finale's jump scare in little, as plain arithmetic, from a plan each hit draws for each visit (`hitF.ts`, `hitG.ts`).
 * Its layers are the finale's own instruments made small and its own:
 *
 * - **The crack** (`crack`): a click `CLICK` seconds long at full on its first sample, and a burst of bright noise from `BURST_FROM` to
 *   `crackTop` Hz gone on `BURST_DECAY`: the strike, and the beat's loudest moment.
 * - **The slam** (`slam`): the hit's low knock, from `SLAM_FROM` to `SLAM_TO` Hz within `SLAM_FALL`, driven into tanh, gone on
 *   `SLAM_DECAY`, with a burst of low noise under it.
 * - **The roar** (`roar`): a burst of the roar's kind, its inharmonic partials over `roarHz`, pulsed by a growl `growlHz` times a second
 *   with grit at its edge, driven and closed over `ROAR_TOP_HZ`, gone on `roarDecay`.
 * - **The air** (`air`): the high layer, noise from `AIR_FROM` to `airTop` Hz made rough `roughHz` times a second, gone on `airDecay`.
 * - **The shriek** (`shriek`): the shriek's inharmonic cluster moved `semitones` off its own (`count` of its tones), four partials each, each wavering on its own,
 *   made rough, bounded to `SHRIEK_FROM` to `SHRIEK_TO` Hz; held `hold`, then falling `fall` octaves toward its end (on `fallTime`) as it
 *   dies (on `decay`); the right ear `LATE` behind.
 * - **Its shape**: everything but the crack through a soft clip (`drive`), so it is dense; the whole under `TOP_HZ`; then everything after the strike held under
 *   `HOLD` of the strike's loudest (`holdUnderStrikeWork`), brought to a peak of `PEAK`, `length` long, faded to exact silence over its
 *   last `END` seconds.
 *
 * Its noises are drawn on a fixed grid (so it is the same sound at any rate). The same samples every time for a plan.
 */
import { SHRIEK_HZ } from "./shriek.js";
import { GRAIN, clamp, fadeTail, finishWork, gridNoise, highPass, holdUnderStrikeWork, large, lowPass, mixSeed, seeded, tick, type Biquad, type Stereo, type Work } from "./dsp.js";

/**
 * A beat's shriek: its level, how far off the shriek's own cluster (semitones), how many of the cluster's tones (from its lowest), its hold
 * (s), its fall (octaves) on `fallTime` (s), its decay (s).
 */
export type BeatShriek = {
  readonly level: number; readonly semitones: number; readonly count: number; readonly hold: number; readonly fall: number; readonly fallTime: number; readonly decay: number;
};

/** A beat: what a hit draws for a visit. */
export type Beat = {
  /** Its length (s). */
  readonly length: number;
  /** The crack's level and its burst's top (Hz). */
  readonly crack: number;
  readonly crackTop: number;
  /** The slam's level. */
  readonly slam: number;
  /** The roar's level, its lowest partial (Hz), its growl (Hz) and its decay (s). */
  readonly roar: number;
  readonly roarHz: number;
  readonly growlHz: number;
  readonly roarDecay: number;
  /** The air's level, its top (Hz), its roughness (Hz) and its decay (s). */
  readonly air: number;
  readonly airTop: number;
  readonly roughHz: number;
  readonly airDecay: number;
  readonly shriek: BeatShriek;
  /** The soft clip over all but the crack (1: gentle). */
  readonly drive: number;
  readonly seed: number;
};

/** The crack: its click (s), its burst's floor (Hz) and decay (s). */
const CLICK = 0.0015, BURST_FROM = 1500, BURST_DECAY = 0.009;
/** The slam: its pitch from and to (Hz), how fast it falls (s), its decay (s); its low noise's top (Hz) and decay (s). */
const SLAM_FROM = 95, SLAM_TO = 42, SLAM_FALL = 0.05, SLAM_DECAY = 0.12, SLAM_NOISE_HZ = 900, SLAM_NOISE_DECAY = 0.03;
/** The roar: its partials' ratios (its own, not the finale's), their fall, its grit's band (Hz) and level, its drive and its top (Hz). */
const ROAR_RATIOS: readonly number[] = [1, 1.37, 1.93, 2.51, 3.08, 4.11, 4.87, 6.59];
const ROAR_ROLL = 1.1, ROAR_GRIT_FROM = 300, ROAR_GRIT_TO = 2200, ROAR_GRIT = 0.65, ROAR_DRIVE = 3, ROAR_TOP_HZ = 3500, GROWL_FLOOR = 0.4;
/** The air's floor (Hz), its gate's floor and depth. */
const AIR_FROM = 3000, ROUGH_FLOOR = 0.55, ROUGH_DEPTH = 0.45;
/** The shriek: its band (Hz), partials, waver (share of its pitch) and the waver's rates (Hz), roughness (Hz), and the right ear's lateness (s). */
const SHRIEK_FROM = 300, SHRIEK_TO = 7000, PARTIALS = 4, VIBRATO = 0.03, VIBRATO_FROM = 9, VIBRATO_TO = 14, SHRIEK_ROUGH_HZ = 88, LATE = 0.0007;
/** Every layer but the crack comes in over this (s); and the top over the whole (Hz), over what the drive makes near the rate's. */
const ATTACK = 0.006, TOP_HZ = 12_000;
/** The noise's grid (Hz), and the block the shriek's pitch is set again over (samples). */
const NOISE_GRID_HZ = 24_000, BLOCK = 16;
/** Under this a decaying layer is not made (some 100 dB down). */
const GONE = 1e-5;
/**
 * What a sample costs, counted as samples (`Work`): of the layers (the shriek's and the roar's phasors, the noises and their filters), and
 * of a pass of a few filters over both ears (the shriek's band; the drive and the top).
 */
const SOURCES_COST = 16, FILTER_COST = 4;
/** What follows the strike is held under, the peak it is brought to, and the fade to silence (s). */
const HOLD = 0.85, PEAK = 0.6, END = 0.01;
/** The layers' levels against each other at 1 (each its own RMS about one at its loudest). */
const SHRIEK_RMS = 1.2, AIR_NORM = 2.2, ROAR_NORM = 1;

/** Noise on the grid through a chain. */
function chained(rand: () => number, chain: Biquad[], rate: number): () => number {
  const noise = gridNoise(rand, NOISE_GRID_HZ, rate);
  return () => {
    let v = noise();
    for (const f of chain) v = tick(f, v);
    return v;
  };
}

/** A beat at a rate: its plan rendered, struck at once, ending in exact silence. */
export function* beatWork(b: Beat, rate: number): Work<Stereo> {
  const n = Math.round(b.length * rate);
  const rand = seeded(mixSeed(0xbea7_0001, b.seed));
  const burst = chained(seeded(mixSeed(0xbea7_0002, b.seed)), [highPass(BURST_FROM, Math.SQRT1_2, rate), highPass(BURST_FROM, Math.SQRT1_2, rate), lowPass(b.crackTop, Math.SQRT1_2, rate), lowPass(b.crackTop, Math.SQRT1_2, rate)], rate);
  const crackTops = [lowPass(b.crackTop, Math.SQRT1_2, rate), lowPass(b.crackTop, Math.SQRT1_2, rate)];
  const slamNoise = chained(seeded(mixSeed(0xbea7_0003, b.seed)), [lowPass(SLAM_NOISE_HZ, Math.SQRT1_2, rate)], rate);
  const airs = [0x11, 0x12].map((ear) => chained(seeded(mixSeed(0xbea7_0004 ^ ear, b.seed)), [highPass(AIR_FROM, Math.SQRT1_2, rate), highPass(AIR_FROM, Math.SQRT1_2, rate), lowPass(b.airTop, Math.SQRT1_2, rate), lowPass(b.airTop, Math.SQRT1_2, rate)], rate));
  const grits = [0x21, 0x22].map((ear) => chained(seeded(mixSeed(0xbea7_0005 ^ ear, b.seed)), [highPass(ROAR_GRIT_FROM, 0.7, rate), lowPass(ROAR_GRIT_TO, 0.7, rate), lowPass(ROAR_GRIT_TO, 0.7, rate)], rate));
  const roarTops = [lowPass(ROAR_TOP_HZ, 0.7, rate), lowPass(ROAR_TOP_HZ, 0.7, rate)];
  // The roar's partials as turning phasors (their pitches are fixed): each a turn a sample, kept on the unit circle a block at a time.
  const roarParts = ROAR_RATIOS.map((r) => {
    const w = (2 * Math.PI * Math.min(b.roarHz * r, 0.45 * rate)) / rate, p = 2 * Math.PI * rand();
    return { level: Math.pow(r, -ROAR_ROLL), cs: Math.cos(w), sn: Math.sin(w), re: Math.cos(p), im: Math.sin(p) };
  });
  const roarNorm = roarParts.reduce((sum, p) => sum + p.level, 0);
  const lift = Math.pow(2, b.shriek.semitones / 12);
  // The shriek's tones, each a phasor turned a sample, its partials its powers; its pitch (the fall and the waver) set again each block.
  const tones = SHRIEK_HZ.slice(0, Math.max(1, b.shriek.count)).map((hz) => {
    const p = 2 * Math.PI * rand();
    return { hz: hz * lift, rate: VIBRATO_FROM + (VIBRATO_TO - VIBRATO_FROM) * rand(), phase: 2 * Math.PI * rand(), re: Math.cos(p), im: Math.sin(p), cs: 1, sn: 0, partials: PARTIALS };
  });
  const bands = [0, 1].map(() => [highPass(SHRIEK_FROM, Math.SQRT1_2, rate), highPass(SHRIEK_FROM, Math.SQRT1_2, rate), lowPass(SHRIEK_TO, Math.SQRT1_2, rate), lowPass(SHRIEK_TO, Math.SQRT1_2, rate)]);
  const late = Math.round(LATE * rate), click = Math.round(CLICK * rate);
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n), shriek = new Float64Array(n + late), cracks = new Float64Array(n);
  yield GRAIN;
  let slamPhase = 0, growl = 0;
  // The roughening gates as phasors: the air's and the shriek's.
  const airW = (2 * Math.PI * b.roughHz) / rate, roughW = (2 * Math.PI * SHRIEK_ROUGH_HZ) / rate;
  const gates = { a: { re: 1, im: 0, cs: Math.cos(airW), sn: Math.sin(airW) }, s: { re: 1, im: 0, cs: Math.cos(roughW), sn: Math.sin(roughW) } };
  const turn = (p: { re: number; im: number; cs: number; sn: number }): number => {
    const re = p.re * p.cs - p.im * p.sn;
    p.im = p.re * p.sn + p.im * p.cs;
    p.re = re;
    return p.im;
  };
  for (let i0 = 0; i0 < n; i0 += BLOCK) {
    const t0 = i0 / rate;
    // The layers' decays this block (they move slowly: a block is a third of a millisecond); a layer gone under `GONE` is not made.
    const slamNoiseEnv = Math.exp(-t0 / SLAM_NOISE_DECAY), roarDecay = b.roar * Math.exp(-t0 / b.roarDecay), airDecay = b.air * Math.exp(-t0 / b.airDecay) * AIR_NORM;
    const shriekDecay = (b.shriek.level / SHRIEK_RMS) * Math.exp(-Math.max(0, t0 - b.shriek.hold) / b.shriek.decay);
    for (const g of [gates.a, gates.s]) {
      const m = Math.hypot(g.re, g.im);
      g.re /= m;
      g.im /= m;
    }
    // The shriek's pitch this block: held, then falling as it dies; each tone wavering on its own.
    const fall = t0 > b.shriek.hold ? Math.pow(2, -b.shriek.fall * (1 - Math.exp(-(t0 - b.shriek.hold) / b.shriek.fallTime))) : 1;
    for (const tone of tones) {
      const f = tone.hz * fall * (1 + VIBRATO * Math.sin(2 * Math.PI * tone.rate * t0 + tone.phase));
      const w = (2 * Math.PI * f) / rate;
      tone.cs = Math.cos(w);
      tone.sn = Math.sin(w);
      tone.partials = Math.max(1, Math.min(PARTIALS, Math.floor((SHRIEK_TO * 1.5) / f)));
      const m = Math.hypot(tone.re, tone.im);
      tone.re /= m;
      tone.im /= m;
    }
    for (const p of roarParts) {
      const m = Math.hypot(p.re, p.im);
      p.re /= m;
      p.im /= m;
    }
    const i1 = Math.min(n, i0 + BLOCK);
    for (let i = i0; i < i1; i++) {
      const t = i / rate;
      const attack = clamp(t / ATTACK, 0, 1);
      // The crack, in the middle.
      let crack = i < click ? 0.5 + 0.5 * Math.cos((Math.PI * i) / click) : 0;
      if (t < 12 * BURST_DECAY) crack += 0.5 * burst() * Math.exp(-t / BURST_DECAY);
      for (const f of crackTops) crack = tick(f, crack);
      // The slam.
      slamPhase += (2 * Math.PI * (SLAM_TO + (SLAM_FROM - SLAM_TO) * Math.exp(-t / SLAM_FALL))) / rate;
      const knock = Math.exp(-t / SLAM_DECAY) * Math.sin(slamPhase);
      const slam = b.slam * ((0.75 * Math.tanh(3 * knock)) / Math.tanh(3) + (slamNoiseEnv > GONE ? 0.5 * slamNoise() * slamNoiseEnv : 0));
      // The roar's burst: its partials, pulsed, the grit at its edge.
      let body = 0, pulse = 0;
      const roarOn = roarDecay > GONE;
      if (roarOn) {
        for (const p of roarParts) {
          const re = p.re * p.cs - p.im * p.sn;
          p.im = p.re * p.sn + p.im * p.cs;
          p.re = re;
          body += p.level * p.im;
        }
        growl += (2 * Math.PI * b.growlHz) / rate;
        const s = Math.sin(growl);
        pulse = GROWL_FLOOR + (1 - GROWL_FLOOR) * (s > 0 ? s * Math.sqrt(s) : 0);
      }
      const roarEnv = roarDecay * attack;
      // The air, rough.
      const w = turn(gates.a);
      const airOn = airDecay > GONE;
      const airEnv = airOn ? airDecay * attack * (ROUGH_FLOOR + ROUGH_DEPTH * Math.sign(w) * Math.sqrt(Math.abs(w))) : 0;
      // The shriek: each tone turned, its partials its powers, falling as 1/k.
      let y = 0;
      for (const tone of tones) {
        const re = tone.re * tone.cs - tone.im * tone.sn;
        tone.im = tone.re * tone.sn + tone.im * tone.cs;
        tone.re = re;
        let pr = 1, pi = 0;
        for (let k = 1; k <= tone.partials; k++) {
          const r2 = pr * tone.re - pi * tone.im;
          pi = pr * tone.im + pi * tone.re;
          pr = r2;
          y += pi / k;
        }
      }
      const rough = turn(gates.s);
      shriek[i] = y * (0.5 + 0.5 * rough * rough) * shriekDecay * attack;
      for (let e = 0; e < 2; e++) {
        let roar = 0;
        if (roarOn) {
          const x = (body / roarNorm + ROAR_GRIT * (grits[e] as () => number)()) * pulse;
          roar = tick(roarTops[e] as Biquad, Math.tanh(ROAR_DRIVE * x) / Math.tanh(ROAR_DRIVE)) * roarEnv * ROAR_NORM;
        }
        (e === 0 ? left : right)[i] = slam + roar + (airOn ? (airs[e] as () => number)() * airEnv : 0);
      }
      cracks[i] = crack * b.crack;
    }
    yield (i1 - i0) * SOURCES_COST;
  }
  // The shriek bounded to its band, each ear its own, the right late.
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      let l = shriek[i] as number, r = i >= late ? (shriek[i - late] as number) : 0;
      for (const f of bands[0] as Biquad[]) l = tick(f, l);
      for (const f of bands[1] as Biquad[]) r = tick(f, r);
      left[i] = (left[i] as number) + l;
      right[i] = (right[i] as number) + r;
    }
    yield (g1 - g0) * FILTER_COST;
  }
  // The body driven; the crack over it, clean; the whole under its top.
  const tops = [0, 1].map(() => Array.from({ length: 4 }, () => lowPass(TOP_HZ, Math.SQRT1_2, rate)));
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      let l = Math.tanh(b.drive * (left[i] as number)) / b.drive + (cracks[i] as number);
      let r = Math.tanh(b.drive * (right[i] as number)) / b.drive + (cracks[i] as number);
      for (const f of tops[0] as Biquad[]) l = tick(f, l);
      for (const f of tops[1] as Biquad[]) r = tick(f, r);
      left[i] = l;
      right[i] = r;
    }
    yield (g1 - g0) * FILTER_COST;
  }
  yield* holdUnderStrikeWork(left, right, HOLD, rate);
  let peak = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) peak = Math.max(peak, Math.abs(left[i] as number), Math.abs(right[i] as number));
    yield g1 - g0;
  }
  fadeTail(left, Math.round(END * rate));
  fadeTail(right, Math.round(END * rate));
  return yield* finishWork(left, right, peak > 0 ? PEAK / peak : 1, rate);
}
