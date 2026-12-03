/**
 * A screech of bowed strings, of the title card's family (`strings.ts`) but short: the stab a visit's hit is made of, as plain arithmetic.
 * One render from a `Screech`, the plan a hit draws for each visit (`hitD.ts`, `hitE.ts`).
 *
 * - **The voices**: a cluster of bowed strings (`voices`), each its fundamental as a turning phasor and its partials its powers, falling as
 *   k^-`roll`, none over `top` Hz (a fixed top, so it is the same sound at any rate) and no more than `MOST_PARTIALS`; scooping up into the note (`scoop` semitones under,
 *   gone on `SCOOP_S`), then gliding `glide` semitones (up or down) over `glideTime` along u^`glidePower`; a wide, uneven vibrato
 *   (`vibrato` semitones, each voice its own rate); the bow shivering `shiverFrom` to `shiverTo` times a second (`shiverDepth`); grit on the
 *   string's every other half cycle (`grit`: noise from `GRIT_FROM` to `GRIT_TO` Hz); and, glassy, a partial at the motif's 2.756 over each
 *   voice (`glass`).
 * - **Its grind** (`grind` deep, at `grindHz` a second, each voice a little off it): the bow sticking and slipping; and its **drive**, the
 *   whole of the voices into tanh (`drive`; 0 none), so it tears.
 * - **The strike** on its first sample: the title's scrape (noise from `SCRAPE_FROM` to `SCRAPE_TO` Hz, gone on `SCRAPE_S`, `scrape`
 *   strong) and its thud (noise under `THUD_HZ`, gone on `THUD_S`, `thud` strong).
 * - Bounded over `TOP_HZ`, so nothing the drive and the grit make is near the top of the rate.
 * - **Its shape**: the voices in over `ATTACK`, whole for `hold`, then gone on `decay`; through the strings' two broad body bumps
 *   (`BUMP_1`, `BUMP_2`); everything after its strike held under `HOLD` of the strike's loudest (`holdUnderStrikeWork`), brought to a peak
 *   of `PEAK`, faded to exact silence over its last `END` seconds, `length` long.
 *
 * The voices' parameters move every `BLOCK` samples, as the strings' do. The same samples every time for a plan.
 */
import { BUMP_1, BUMP_2 } from "./strings.js";
import { GRAIN, clamp, fadeTail, finishWork, gridNoise, highPass, holdUnderStrikeWork, large, lowPass, mixSeed, seeded, tick, type Biquad, type Stereo, type Work } from "./dsp.js";

/** One voice of the cluster: its pitch (Hz), its place (-1 left to 1 right) and its level. */
export type ScreechVoice = { readonly hz: number; readonly pan: number; readonly level: number };

/** A screech: what a hit draws for a visit. */
export type Screech = {
  /** Its length (s). */
  readonly length: number;
  readonly voices: readonly ScreechVoice[];
  /** Its glide (semitones: up over 0, down under), over how long (s), along u^`glidePower`. */
  readonly glide: number;
  readonly glideTime: number;
  readonly glidePower: number;
  /** How far under the note each voice scoops up into it (semitones). */
  readonly scoop: number;
  /** The partials' fall (k^-roll), and the highest a partial may be (Hz). */
  readonly roll: number;
  readonly top: number;
  /** The glassy partial over each voice (its level against the fundamental; 0 none). */
  readonly glass: number;
  /** The vibrato's depth (semitones), the bow's shiver (Hz, from and to) and its depth (0 to 1). */
  readonly vibrato: number;
  readonly shiverFrom: number;
  readonly shiverTo: number;
  readonly shiverDepth: number;
  /** The grit on every other half cycle (its level), the stick and slip (its depth, 0 none, and its rate, Hz) and the drive (0 none). */
  readonly grit: number;
  readonly grind: number;
  readonly grindHz: number;
  readonly drive: number;
  /** How long the voices are whole (s), and their decay after (s). */
  readonly hold: number;
  readonly decay: number;
  /** The strike: the scrape's and the thud's levels against the voices. */
  readonly scrape: number;
  readonly thud: number;
  /** Its draws' seed. */
  readonly seed: number;
};

/** The scoop's time constant (s), the voices' attack (s), the slow parameters' block (samples), and the most partials a voice has. */
const SCOOP_S = 0.03, ATTACK = 0.003, BLOCK = 16, MOST_PARTIALS = 12;
/** The grit's band (Hz, the title's) and the grid its noise is drawn on (Hz). */
const GRIT_FROM = 2200, GRIT_TO = 9000, NOISE_GRID_HZ = 24_000;
/** The glassy partial's ratio (the motif's steel). */
const GLASS_RATIO = 2.756;
/** The strike: the scrape's band (Hz) and decay (s), the thud's top (Hz) and decay (s). */
const SCRAPE_FROM = 900, SCRAPE_TO = 5200, SCRAPE_S = 0.025, THUD_HZ = 320, THUD_S = 0.06;
/** What follows the strike is held under, the peak it is brought to, and its fade to silence (s). */
const HOLD = 0.85, PEAK = 0.6, END = 0.02;
/** The top over the whole (Hz). */
const TOP_HZ = 10_000;

/** A peaking filter (RBJ): `gain` (a ratio) at `f`, `q` wide, as the strings' body has it. */
function peaking(f: number, gain: number, q: number, rate: number): Biquad {
  const A = Math.sqrt(gain), w = (2 * Math.PI * Math.min(f, 0.45 * rate)) / rate, alpha = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + alpha / A;
  return { b0: (1 + alpha * A) / a0, b1: (-2 * c) / a0, b2: (1 - alpha * A) / a0, a1: (-2 * c) / a0, a2: (1 - alpha / A) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}

/** Noise drawn on a fixed grid (so it is the same at any rate) through a chain of filters. */
function filtered(rand: () => number, chain: Biquad[], rate: number): () => number {
  const noise = gridNoise(rand, NOISE_GRID_HZ, rate);
  return () => {
    let v = noise();
    for (const f of chain) v = tick(f, v);
    return v;
  };
}

/** A screech at a rate: its plan rendered, struck at once, ending in exact silence. */
export function* screechWork(s: Screech, rate: number): Work<Stereo> {
  const n = Math.round(s.length * rate);
  const rand = seeded(mixSeed(0x5c4e_ec40, s.seed));
  const ln2 = Math.LN2 / 12;
  const voices = s.voices.map((v) => {
    const partials = Math.max(1, Math.min(MOST_PARTIALS, Math.floor(s.top / (v.hz * Math.pow(2, Math.max(0, s.glide) / 12) * 1.03))));
    const roll = Float64Array.from({ length: partials + 1 }, (_, k) => (k === 0 ? 0 : Math.pow(k, -s.roll)));
    const phase = Float64Array.from({ length: partials + 1 }, () => 2 * Math.PI * rand());
    const a = ((clamp(v.pan, -1, 1) + 1) * Math.PI) / 4;
    return {
      hz: v.hz, level: v.level, gl: Math.cos(a), gr: Math.sin(a), partials, roll, pc: phase.map(Math.cos), ps: phase.map(Math.sin),
      re: 1, im: 0, cs: 1, sn: 0, gre: 1, gim: 0, gcs: 1, gsn: 0, glassOn: v.hz * GLASS_RATIO < s.top,
      vibRate: 5.5 + 2.5 * rand(), vibPhase: 2 * Math.PI * rand(), shiverRate: s.shiverFrom + (s.shiverTo - s.shiverFrom) * rand(), shiverPhase: 2 * Math.PI * rand(),
      grindRate: s.grindHz * (0.92 + 0.16 * rand()), grindPhase: 2 * Math.PI * rand(), shiver: 1, grind: 1,
    };
  });
  const gritL = filtered(seeded(mixSeed(0x9e17, s.seed)), [highPass(GRIT_FROM, Math.SQRT1_2, rate), highPass(GRIT_FROM, Math.SQRT1_2, rate), lowPass(GRIT_TO, Math.SQRT1_2, rate), lowPass(GRIT_TO, Math.SQRT1_2, rate)], rate);
  const gritR = filtered(seeded(mixSeed(0x9e18, s.seed)), [highPass(GRIT_FROM, Math.SQRT1_2, rate), highPass(GRIT_FROM, Math.SQRT1_2, rate), lowPass(GRIT_TO, Math.SQRT1_2, rate), lowPass(GRIT_TO, Math.SQRT1_2, rate)], rate);
  const scrape = filtered(seeded(mixSeed(0x5c, s.seed)), [highPass(SCRAPE_FROM, Math.SQRT1_2, rate), highPass(SCRAPE_FROM, Math.SQRT1_2, rate), lowPass(SCRAPE_TO, Math.SQRT1_2, rate), lowPass(SCRAPE_TO, Math.SQRT1_2, rate)], rate);
  const thud = filtered(seeded(mixSeed(0x7d, s.seed)), [highPass(30, Math.SQRT1_2, rate), lowPass(THUD_HZ, Math.SQRT1_2, rate), lowPass(THUD_HZ, Math.SQRT1_2, rate)], rate);
  // The body's bumps, then a top over what the drive and the grit put near the rate's.
  // What a sample costs, counted as samples: one, and one for each eight partials (the glassy ones among them).
  const cost = 1 + voices.reduce((sum, v) => sum + v.partials + (s.glass > 0 ? 1 : 0), 0) / 8;
  const bodies = [0, 1].map(() => [peaking(BUMP_1[0], BUMP_1[1], BUMP_1[2], rate), peaking(BUMP_2[0], BUMP_2[1], BUMP_2[2], rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate)]);
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n);
  yield GRAIN;
  for (let i0 = 0; i0 < n; i0 += BLOCK) {
    const t = i0 / rate;
    const glide = s.glide * Math.pow(clamp(t / s.glideTime, 0, 1), s.glidePower) - s.scoop * Math.exp(-t / SCOOP_S);
    for (const v of voices) {
      v.vibPhase += (2 * Math.PI * v.vibRate * BLOCK) / rate;
      v.shiverPhase += (2 * Math.PI * v.shiverRate * BLOCK) / rate;
      v.grindPhase += (2 * Math.PI * v.grindRate * BLOCK) / rate;
      const sh = 0.5 + 0.5 * Math.sin(v.shiverPhase);
      v.shiver = 1 - s.shiverDepth * sh * sh;
      const gr = 0.5 + 0.5 * Math.sin(v.grindPhase);
      v.grind = 1 - s.grind * Math.pow(gr, 4);
      const f = v.hz * Math.exp((glide + s.vibrato * Math.sin(v.vibPhase)) * ln2);
      const turn = (2 * Math.PI * f) / rate, gturn = turn * GLASS_RATIO;
      v.cs = Math.cos(turn);
      v.sn = Math.sin(turn);
      v.gcs = Math.cos(gturn);
      v.gsn = Math.sin(gturn);
      // Kept on the unit circle.
      const m = Math.hypot(v.re, v.im), gm = Math.hypot(v.gre, v.gim);
      v.re /= m;
      v.im /= m;
      v.gre /= gm;
      v.gim /= gm;
    }
    const end = Math.min(n, i0 + BLOCK);
    for (let i = i0; i < end; i++) {
      const ti = i / rate;
      const env = clamp(ti / ATTACK, 0, 1) * (ti < s.hold ? 1 : Math.exp(-(ti - s.hold) / s.decay));
      const gl = gritL(), grr = gritR();
      let l = 0, r = 0;
      for (const v of voices) {
        const re = v.re * v.cs - v.im * v.sn;
        v.im = v.re * v.sn + v.im * v.cs;
        v.re = re;
        let pr = 1, pi = 0, x = 0;
        for (let k = 1; k <= v.partials; k++) {
          const r2 = pr * v.re - pi * v.im;
          pi = pr * v.im + pi * v.re;
          pr = r2;
          x += (pi * (v.pc[k] as number) + pr * (v.ps[k] as number)) * (v.roll[k] as number);
        }
        x /= Math.sqrt(v.partials);
        if (s.glass > 0 && v.glassOn) {
          const gre = v.gre * v.gcs - v.gim * v.gsn;
          v.gim = v.gre * v.gsn + v.gim * v.gcs;
          v.gre = gre;
          x += s.glass * v.gim;
        }
        const half = v.im > 0 ? 1 : 0;
        const y = x * v.shiver * v.grind * v.level;
        l += (y + s.grit * gl * half) * v.gl;
        r += (y + s.grit * grr * half) * v.gr;
      }
      if (s.drive > 0) {
        l = Math.tanh(s.drive * l) / s.drive;
        r = Math.tanh(s.drive * r) / s.drive;
      }
      const strike = s.scrape * scrape() * Math.exp(-ti / SCRAPE_S) + s.thud * thud() * Math.exp(-ti / THUD_S);
      let a = l * env + strike, b = r * env + strike;
      for (const f of bodies[0] as Biquad[]) a = tick(f, a);
      for (const f of bodies[1] as Biquad[]) b = tick(f, b);
      left[i] = a;
      right[i] = b;
    }
    yield Math.round((end - i0) * cost);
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
