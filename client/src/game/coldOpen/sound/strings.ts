/**
 * The title card's music: a loud, screeching mass of strings that slams on with the title, as plain arithmetic. Not a tune: no melody, no
 * rhythm but its two strikes; the notes are the motif's key (B flat, B, E, F) and their neighbours, held as a cluster.
 *
 * - **The slam** (from the first sample): `HIGH_HZ`, fourteen high bowed voices over three octaves, each bright (a bowed string's
 *   harmonics near the bridge), with a wide, uneven vibrato, the bow shivering `SHIVER_FROM` to `SHIVER_TO` times a second, grit (noise
 *   in `GRIT_FROM` to `GRIT_TO` Hz on the string's every other half cycle) and a quick scoop up into the note (`SCOOP_S`); every third
 *   sliding up five semitones and every fifth (the rest) down two over `SLIDE_S`. Five low bowed voices under them (`LOW_HZ`). Low strings
 *   struck hard at 0 and `SECOND_STRIKE` and left to ring (`STRUCK_HZ`: stiff strings' partials, each falling the quicker the higher, a
 *   thud and a scrape with each strike). The voices leave raggedly about `SLAM` seconds in.
 * - **What is left**: four high, airy, shivering tones (`AIRY`) from before the slam ends, over a beating low ring (`RING`) coming in
 *   under them.
 * - **Its body and room**: the strings' two broad bumps (`BUMP_1`, `BUMP_2`) and a small room (four combs and two all-passes an ear,
 *   its return band-limited and set to a share of the dry): cheap, no long convolution.
 * - **Its level**: the slam brought to `SLAM_DB` (dB RMS over its first `SLAM` seconds), what is left to `AFTER_DB` (over its last
 *   stretch), then held under a soft ceiling at `CEILING_DB` (dBFS), so it is nowhere over -1 dBFS at the page's full volume and its first
 *   milliseconds are at it: it slams, with no fade in. `STRINGS_LENGTH` long (the card's 6.3 s and the half second it is scaled to
 *   silence over on the page's own clock: `coldPageAudio.ts`), ending in exact silence.
 *
 * It is long and dear (about 0.5 s of arithmetic at 48 kHz), so it is work (`stringsWork`) a grain at a time: each grain runs a set
 * number of samples of the phase it is in (the voices; the body and room on the slam; on what is left; the level), and the page renders
 * it a slice a frame (`../coldPageAudio.ts`, `../renderSlices.ts`), so a frame of the walk pays a few milliseconds at most for it while it
 * renders; `createStrings` runs it a grain a step. The same samples every time for a seed, however it is sliced.
 */
import { GRAIN, large, clamp, highPass, lowPass, mixSeed, seeded, tick, whole, type Biquad, type Stereo, type Work } from "./dsp.js";

/** Its length (s): the card's 6.3 s and the half second after its cut. */
export const STRINGS_LENGTH = 6.8;
/** When the voices of the slam leave (s, raggedly about it), and when the second strike comes. */
export const SLAM = 5, SECOND_STRIKE = 2.35;
/** The high voices (Hz): B flat, B, E, F and their neighbours over three octaves. */
export const HIGH_HZ: readonly number[] = [932.3, 987.8, 1046.5, 1318.5, 1396.9, 1480.0, 1864.7, 1975.5, 2093.0, 2637.0, 2793.8, 1244.5, 1661.2, 2217.5];
/** The low bowed voices (Hz), the struck strings (Hz), and what is left: the airy tones (Hz, side) and the low ring (Hz, level). */
export const LOW_HZ: readonly number[] = [58.27, 61.74, 82.41, 116.54, 123.47];
export const STRUCK_HZ: readonly number[] = [29.14, 30.87, 41.2, 43.65, 58.27, 61.74];
export const AIRY: readonly (readonly [number, number])[] = [[1864.7, -0.6], [1975.5, 0.6], [2793.8, 0.1], [466.2, -0.2]];
export const RING: readonly (readonly [number, number])[] = [[29.14, 1], [29.5, 0.8], [58.27, 0.8], [58.7, 0.6], [82.41, 0.35]];
/** The bow's shiver (Hz), the grit's band (Hz), the scoop's time constant (s) and depth (semitones), and the slides' time (s). */
export const SHIVER_FROM = 11, SHIVER_TO = 17, GRIT_FROM = 2200, GRIT_TO = 9000, SCOOP_S = 0.07, SCOOP = 3, SLIDE_S = 4.2;
/** The body's two bumps: (Hz, gain at the top, Q). */
export const BUMP_1 = [2900, 1.9, 2.5] as const, BUMP_2 = [4600, 1.6, 3.1] as const;
/** The levels: the slam's RMS, what is left's, and the soft ceiling (dBFS at full volume). */
export const SLAM_DB = -11.8, AFTER_DB = -27, CEILING_DB = -1.9;
/** The low-passes after the ceiling (Hz). */
const TOP_HZ = 15_000;
/** The room's share of the dry (the slam's, what is left's), its decay (s to 60 dB) and its return's band (Hz). */
const ROOM_SLAM = 0.3, ROOM_AFTER = 0.5, ROOM_T60 = 2.4, ROOM_FROM = 200, ROOM_TO = 7000;
/** The partials' slow parameters are set again every `BLOCK` samples. */
const BLOCK = 16;
/** Each part's channels and their rooms (by index into the dry and wet channels: the slam's, then what is left's). */
const SLAM_PAIRS = [[0, 0], [1, 1]] as const, AFTER_PAIRS = [[2, 2], [3, 3]] as const;
/**
 * Samples a grain of the voices (a `BLOCK`: a sample of the strings and the struck strings counts as sixteen), and of the rooms and the
 * level (a sample counts as four).
 */
export const VOICE_SLICE = BLOCK, ROOM_SLICE = GRAIN / 4;
const STRINGS_SEED = 0x57a1_9c4d;

/** A slow random drift (semitones): `depth` times a random walk drawn `rate` times a second over the length, joined by straight lines. */
type Walk = { readonly points: Float64Array; readonly step: number };
function walkOf(rand: () => number, rate: number, depth: number): Walk {
  const k = Math.max(4, Math.floor(STRINGS_LENGTH * rate) + 2);
  const points = new Float64Array(k);
  let sum = 0;
  for (let i = 0; i < k; i++) {
    sum += normal(rand);
    points[i] = (depth * sum) / Math.sqrt(i + 1);
  }
  return { points, step: STRINGS_LENGTH / (k - 1) };
}
function walkAt(w: Walk, t: number): number {
  const u = clamp(t / w.step, 0, w.points.length - 1);
  const i = Math.min(w.points.length - 2, Math.floor(u));
  return (w.points[i] as number) + ((w.points[i + 1] as number) - (w.points[i] as number)) * (u - i);
}
function normal(rand: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

/** One bowed string: its pitch's course, its partials as phasors, its bow and its envelope. */
type Voice = {
  f0: number; start: number; stop: number; release: number; attack: number; level: number; gl: number; gr: number;
  rise: number; scoop: number; airy: boolean; drift: Walk; vibRate: number; vibDepth: number; vibWalk: Walk; vibPhase: number;
  shiverRate: number; shiverDepth: number; shiverWalk: Walk; shiverPhase: number; grit: number; noise: number;
  partials: number; roll: Float64Array; pc: Float64Array; ps: Float64Array; re: number; im: number; cs: number; sn: number;
  vib: number; shiver: number; out: "slam" | "after";
};

function voice(rand: () => number, f0: number, start: number, stop: number, level: number, pan: number, o: { rise?: number; scoop?: number; airy?: boolean; noise: number; out: "slam" | "after" }): Voice {
  const airy = o.airy === true;
  const partials = Math.max(1, Math.min(10, Math.floor(9500 / (f0 * 1.5))));
  const roll = new Float64Array(partials + 1), pc = new Float64Array(partials + 1), ps = new Float64Array(partials + 1);
  for (let k = 1; k <= partials; k++) {
    const phase = 2 * Math.PI * rand();
    roll[k] = 1 / Math.pow(k, airy ? 1.6 : 0.55);
    pc[k] = Math.cos(phase);
    ps[k] = Math.sin(phase);
  }
  const a = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return {
    f0, start, stop, level, gl: Math.cos(a), gr: Math.sin(a), airy, rise: o.rise ?? 0, scoop: o.scoop ?? SCOOP,
    attack: airy ? 0.6 : 0.004, release: airy ? 1.2 : 0.05 + 0.25 * rand(),
    drift: walkOf(rand, 0.7, 0.5), vibRate: 5.5 + 2.5 * rand(), vibDepth: 0.25 + 0.45 * rand(), vibWalk: walkOf(rand, 1.5, 0.3), vibPhase: 2 * Math.PI * rand(),
    shiverRate: SHIVER_FROM + (SHIVER_TO - SHIVER_FROM) * rand(), shiverDepth: 0.45 + 0.5 * rand(), shiverWalk: walkOf(rand, 2, 0.3), shiverPhase: 2 * Math.PI * rand(),
    grit: airy ? 0.1 : 0.32, noise: o.noise, partials, roll, pc, ps, re: 1, im: 0, cs: 1, sn: 0, vib: 0, shiver: 1, out: o.out,
  };
}

/** A peaking filter (RBJ): `gain` (a ratio) at `f`, `q` wide. */
function peaking(f: number, gain: number, q: number, rate: number): Biquad {
  const A = Math.sqrt(gain), w = (2 * Math.PI * f) / rate, alpha = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + alpha / A;
  return { b0: (1 + alpha * A) / a0, b1: (-2 * c) / a0, b2: (1 - alpha * A) / a0, a1: (-2 * c) / a0, a2: (1 - alpha / A) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}

/** A small room for one ear: four combs in parallel, two all-passes after, its return band-limited. */
type Room = { lines: Float64Array[]; at: number[]; gains: number[]; aps: Float64Array[]; apAt: number[]; band: Biquad[] };
function roomOf(rate: number, ear: number): Room {
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => s * (1 + 0.023 * ear));
  const lines = combs.map((s) => new Float64Array(Math.round(s * rate)));
  return {
    lines,
    at: lines.map(() => 0),
    gains: combs.map((s) => Math.pow(10, (-3 * s) / ROOM_T60)),
    aps: [0.005, 0.0017].map((s) => new Float64Array(Math.round(s * (1 + 0.031 * ear) * rate))),
    apAt: [0, 0],
    band: [highPass(ROOM_FROM, Math.SQRT1_2, rate), lowPass(ROOM_TO, Math.SQRT1_2, rate)],
  };
}
function roomTick(r: Room, x: number): number {
  let y = 0;
  for (let c = 0; c < r.lines.length; c++) {
    const line = r.lines[c] as Float64Array, i = r.at[c] as number;
    const out = line[i] as number;
    line[i] = x + out * (r.gains[c] as number);
    r.at[c] = (i + 1) % line.length;
    y += out;
  }
  y *= 0.25;
  for (let a = 0; a < r.aps.length; a++) {
    const line = r.aps[a] as Float64Array, i = r.apAt[a] as number;
    const d = line[i] as number, v = y + 0.5 * d;
    line[i] = v;
    r.apAt[a] = (i + 1) % line.length;
    y = d - 0.5 * v;
  }
  for (const f of r.band) y = tick(f, y);
  return y;
}

export type StringsRender = {
  /** Runs one grain; true once the whole is rendered. */
  step(): boolean;
  readonly done: boolean;
  /** The render, once done. */
  result(): Stereo;
};

/** The card's music at a rate, to be rendered a grain a step. */
export function createStrings(rate: number, seed = 0): StringsRender {
  const work = stringsWork(rate, seed);
  let out: Stereo | null = null;
  return {
    step() {
      if (out === null) {
        const next = work.next();
        if (next.done === true) out = next.value;
      }
      return out !== null;
    },
    get done() {
      return out !== null;
    },
    result() {
      if (out === null) throw new Error("the strings are not rendered yet");
      return out;
    },
  };
}

/** The card's music at a rate, as work: the voices, the two rooms, then the three passes of the level, each a grain at a time. */
export function* stringsWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(STRINGS_LENGTH * rate);
  const rand = seeded(mixSeed(STRINGS_SEED, seed));
  const voices: Voice[] = [];
  HIGH_HZ.forEach((f0, i) => {
    const rise = i % 3 === 0 ? 5 : i % 5 === 0 ? -2 : 1;
    voices.push(voice(rand, f0 * Math.pow(2, (0.6 * rand() - 0.3) / 12), 0.012 * rand(), SLAM - 0.5 + 0.95 * rand(), 1, 1.8 * rand() - 0.9, { rise, noise: i % 4, out: "slam" }));
  });
  for (const f0 of LOW_HZ) voices.push(voice(rand, f0, 0, SLAM + 0.6, 1.5, 0.8 * rand() - 0.4, { scoop: 0.5, noise: 0, out: "slam" }));
  for (const [f0, pan] of AIRY) voices.push(voice(rand, f0, SLAM - 0.8, STRINGS_LENGTH + 5, 0.5, pan, { scoop: 0, airy: true, noise: 1, out: "after" }));
  // The grit's noises (shared by the voices, each gating its own), each a band of noise.
  const grits = [0, 1, 2, 3].map(() => ({ rand: seeded(mixSeed(STRINGS_SEED ^ 0x9e17, Math.floor(rand() * 2 ** 31))), chain: [highPass(GRIT_FROM, Math.SQRT1_2, rate), highPass(GRIT_FROM, Math.SQRT1_2, rate), lowPass(GRIT_TO, Math.SQRT1_2, rate), lowPass(GRIT_TO, Math.SQRT1_2, rate)], v: 0 }));
  // The struck strings: each partial a resonator, struck at each strike; its thud and its scrape.
  const strings: { c1: number; c2: number; y1: number; y2: number; g: number }[] = [];
  for (const f0 of STRUCK_HZ) {
    for (let k = 1; k <= 21; k++) {
      const f = f0 * k * Math.sqrt(1 + 0.0009 * k * k);
      const w = (2 * Math.PI * f) / rate, r = Math.exp(-(0.35 + 0.05 * k) / rate);
      strings.push({ c1: 2 * r * Math.cos(w), c2: -r * r, y1: 0, y2: 0, g: Math.sin(w) / Math.pow(k, 0.7) / 12 });
    }
  }
  const strikes = [[0, 2.6], [SECOND_STRIKE, 1.5]] as const;
  const thud = { rand: seeded(mixSeed(STRINGS_SEED ^ 0x7d, seed)), chain: [highPass(30, Math.SQRT1_2, rate), lowPass(320, Math.SQRT1_2, rate), lowPass(320, Math.SQRT1_2, rate)] };
  const scrape = { rand: seeded(mixSeed(STRINGS_SEED ^ 0x5c, seed)), chain: [highPass(900, Math.SQRT1_2, rate), highPass(900, Math.SQRT1_2, rate), lowPass(5200, Math.SQRT1_2, rate), lowPass(5200, Math.SQRT1_2, rate)] };
  // The low ring under what is left: its tones and harmonics as phasors.
  const ring: { re: number; im: number; cs: number; sn: number; level: number }[] = [];
  for (const [f0, level] of RING) {
    for (let k = 1; k <= 5; k++) {
      const w = (2 * Math.PI * f0 * k) / rate, p = 2 * Math.PI * rand();
      ring.push({ re: Math.cos(p), im: Math.sin(p), cs: Math.cos(w), sn: Math.sin(w), level: level / Math.pow(k, 1.5) });
    }
  }
  // Its arrays, each made in a grain of its own.
  const channel = function* (): Work<Float64Array> {
    yield* large(n);
    const ch = new Float64Array(n);
    yield GRAIN;
    return ch;
  };
  const slamL = yield* channel(), slamR = yield* channel(), afterL = yield* channel(), afterR = yield* channel(), ringOut = yield* channel();
  const ln2 = Math.LN2 / 12;

  /** The voices, the strikes and the ring, from sample `from` to `to`. */
  const sources = (from: number, to: number): void => {
    for (let i0 = from; i0 < to; i0 += BLOCK) {
      const t = i0 / rate;
      for (const v of voices) {
        if (t < v.start - BLOCK / rate || t > v.stop + 0.01) continue;
        const since = Math.max(0, t - v.start);
        const semis = walkAt(v.drift, t) + v.rise * clamp(since / SLIDE_S, 0, 1) - (since < 1 ? v.scoop * Math.exp(-since / SCOOP_S) : 0);
        v.vibPhase += (2 * Math.PI * v.vibRate * (1 + 0.25 * walkAt(v.vibWalk, t)) * BLOCK) / rate;
        v.vib = v.vibDepth * Math.sin(v.vibPhase);
        v.shiverPhase += (2 * Math.PI * v.shiverRate * (1 + 0.2 * walkAt(v.shiverWalk, t)) * BLOCK) / rate;
        const sh = 0.5 + 0.5 * Math.sin(v.shiverPhase);
        v.shiver = 1 - v.shiverDepth * sh * sh;
        const turn = (2 * Math.PI * v.f0 * Math.exp((semis + v.vib) * ln2)) / rate;
        v.cs = Math.cos(turn);
        v.sn = Math.sin(turn);
        const m = Math.hypot(v.re, v.im);
        v.re /= m;
        v.im /= m;
      }
      const end = Math.min(to, i0 + BLOCK);
      for (let i = i0; i < end; i++) {
        const ti = i / rate;
        for (const gz of grits) {
          let x = 2 * gz.rand() - 1;
          for (const f of gz.chain) x = tick(f, x);
          gz.v = x;
        }
        let sl = 0, sr = 0, al = 0, ar = 0;
        for (const v of voices) {
          if (ti < v.start || ti > v.stop) continue;
          // The fundamental's phasor turned a sample, its partials its powers.
          const re = v.re * v.cs - v.im * v.sn;
          v.im = v.re * v.sn + v.im * v.cs;
          v.re = re;
          let pr = 1, pi = 0, s = 0;
          for (let k = 1; k <= v.partials; k++) {
            const r2 = pr * v.re - pi * v.im;
            pi = pr * v.im + pi * v.re;
            pr = r2;
            s += (pi * (v.pc[k] as number) + pr * (v.ps[k] as number)) * (v.roll[k] as number);
          }
          const grit = 3 * (grits[v.noise] as { v: number }).v * (v.im > 0 ? 1 : 0) * v.grit;
          const env = clamp((ti - v.start) / v.attack, 0, 1) * clamp((v.stop - ti) / v.release, 0, 1);
          const x = (s / Math.sqrt(v.partials) + grit) * v.shiver * env * v.level;
          if (v.out === "slam") {
            sl += x * v.gl;
            sr += x * v.gr;
          } else {
            al += x * v.gl;
            ar += x * v.gr;
          }
        }
        // The strikes: each string's partials rung by the strike's own sample, the thud and the scrape after it.
        let struck = 0;
        for (const [when, level] of strikes) {
          const j = i - Math.round(when * rate);
          if (j < 0) continue;
          const tt = j / rate;
          if (tt < 1.5) {
            let th = 2 * thud.rand() - 1, sc = 2 * scrape.rand() - 1;
            for (const f of thud.chain) th = tick(f, th);
            for (const f of scrape.chain) sc = tick(f, sc);
            struck += level * (4 * th * Math.exp(-tt / 0.06) * 1.2 + 2 * sc * Math.exp(-tt / 0.28) * 0.35);
          }
        }
        let rung = 0;
        const hit = i === 0 ? 2.6 : i === Math.round(SECOND_STRIKE * rate) ? 1.5 : 0;
        for (const st of strings) {
          const y = st.g * hit + st.c1 * st.y1 + st.c2 * st.y2;
          st.y2 = st.y1;
          st.y1 = y;
          rung += y;
        }
        struck += rung;
        slamL[i] = sl + struck;
        slamR[i] = sr + struck;
        afterL[i] = al;
        afterR[i] = ar;
        let lr = 0;
        for (const p of ring) {
          const re = p.re * p.cs - p.im * p.sn;
          p.im = p.re * p.sn + p.im * p.cs;
          p.re = re;
          lr += p.im * p.level;
        }
        ringOut[i] = lr * clamp((ti - SLAM + 1.5) / 2.5, 0, 1);
      }
    }
  };

  /** The body and the room, in place, on a pair of channels, from `from` to `to`, its return set by `share` of the dry once all is done. */
  const bodies = [0, 1, 2, 3].map(() => [peaking(BUMP_1[0], BUMP_1[1], BUMP_1[2], rate), peaking(BUMP_2[0], BUMP_2[1], BUMP_2[2], rate)]);
  const rooms = [0, 1, 2, 3].map((k) => roomOf(rate, k % 2));
  const wets = [yield* channel(), yield* channel(), yield* channel(), yield* channel()];
  const chans = [slamL, slamR, afterL, afterR];
  const roomPass = (pair: 0 | 1, from: number, to: number): void => {
    for (let e = 0; e < 2; e++) {
      const k = 2 * pair + e;
      const ch = chans[k] as Float64Array, wet = wets[k] as Float64Array, body = bodies[k] as Biquad[], room = rooms[k] as Room;
      for (let i = from; i < to; i++) {
        let x = ch[i] as number;
        for (const f of body) x = tick(f, x);
        ch[i] = x;
        wet[i] = roomTick(room, x);
      }
    }
  };

  /**
   * The level and the ceiling, a grain at a time: the ring added to what is left (a share of the airy tones' own level), then each part's
   * dry and room summed over its stretch, then each part brought to its level with its room at its share, added, held under the ceiling,
   * and ended in exact silence.
   */
  const slamTo = Math.round(SLAM * rate), lastFrom = Math.round((STRINGS_LENGTH - 0.8) * rate);
  yield* large(n);
  const left = new Float32Array(n);
  yield GRAIN;
  yield* large(n);
  const right = new Float32Array(n);
  yield GRAIN;
  const ceiling = Math.pow(10, CEILING_DB / 20), tail = Math.round(0.005 * rate);
  const tops = [0, 1].map(() => [lowPass(TOP_HZ, Math.SQRT1_2, rate), lowPass(TOP_HZ, Math.SQRT1_2, rate)]);
  /** Sums of squares: the airy tones' and the ring's over the last stretch; each part's dry, room and their product over its stretch. */
  let airySq = 0, ringSq = 0;
  const sums = { sd: 0, sw: 0, sx: 0, ad: 0, aw: 0, ax: 0 };
  let ringK = 0, slamWet = 0, slamGain = 0, afterWet = 0, afterGain = 0;
  /** The levels from the sums: a part with its room at `share` of its dry, brought to `db`. */
  const levels = (): void => {
    const level = (d: number, w: number, x: number, count: number, share: number, db: number): [number, number] => {
      const k = (share * Math.sqrt(d)) / (Math.sqrt(w) || 1);
      // The power of dry + k wet, from its parts.
      const power = (d + 2 * k * x + k * k * w) / count;
      return [k, Math.pow(10, db / 20) / (Math.sqrt(power) || 1)];
    };
    [slamWet, slamGain] = level(sums.sd, sums.sw, sums.sx, 2 * slamTo, ROOM_SLAM, SLAM_DB);
    [afterWet, afterGain] = level(sums.ad, sums.aw, sums.ax, 2 * (n - lastFrom), ROOM_AFTER, AFTER_DB);
  };
  const measureRing = (from: number, to: number): void => {
    for (let i = Math.max(from, lastFrom); i < to; i++) {
      airySq += ((afterL[i] as number) ** 2 + (afterR[i] as number) ** 2) / 2;
      ringSq += (ringOut[i] as number) ** 2;
    }
  };
  const addRing = (from: number, to: number): void => {
    for (let i = from; i < to; i++) {
      const r = (ringOut[i] as number) * ringK;
      afterL[i] = (afterL[i] as number) + r;
      afterR[i] = (afterR[i] as number) + r;
      if (i < slamTo) {
        for (const [d, w] of SLAM_PAIRS) {
          const dv = (chans[d] as Float64Array)[i] as number, wv = (wets[w] as Float64Array)[i] as number;
          sums.sd += dv * dv;
          sums.sw += wv * wv;
          sums.sx += dv * wv;
        }
      }
      if (i >= lastFrom) {
        for (const [d, w] of AFTER_PAIRS) {
          const dv = (chans[d] as Float64Array)[i] as number, wv = (wets[w] as Float64Array)[i] as number;
          sums.ad += dv * dv;
          sums.aw += wv * wv;
          sums.ax += dv * wv;
        }
      }
    }
  };
  const write = (from: number, to: number): void => {
    for (let i = from; i < to; i++) {
      const fade = i < n - tail ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - (n - tail))) / (tail - 1));
      const l = ((slamL[i] as number) + slamWet * ((wets[0] as Float64Array)[i] as number)) * slamGain + ((afterL[i] as number) + afterWet * ((wets[2] as Float64Array)[i] as number)) * afterGain;
      const r = ((slamR[i] as number) + slamWet * ((wets[1] as Float64Array)[i] as number)) * slamGain + ((afterR[i] as number) + afterWet * ((wets[3] as Float64Array)[i] as number)) * afterGain;
      // Under the ceiling, then two low-passes over what the ceiling's bend puts near the top of the rate.
      let a = ceiling * Math.tanh(l / ceiling), b = ceiling * Math.tanh(r / ceiling);
      for (const f of tops[0] as Biquad[]) a = tick(f, a);
      for (const f of tops[1] as Biquad[]) b = tick(f, b);
      left[i] = a * fade;
      right[i] = b * fade;
    }
    if (to >= n) {
      left[n - 1] = 0;
      right[n - 1] = 0;
    }
  };

  for (let at = 0; at < n; at += VOICE_SLICE) {
    sources(at, Math.min(n, at + VOICE_SLICE));
    yield GRAIN;
  }
  for (const pair of [0, 1] as const) {
    for (let at = 0; at < n; at += ROOM_SLICE) {
      roomPass(pair, at, Math.min(n, at + ROOM_SLICE));
      yield GRAIN;
    }
  }
  /** The passes after the voices and the rooms, each over the samples a grain at a time; the ring's share after the first, the levels after the second. */
  for (const pass of [measureRing, addRing, write]) {
    for (let at = 0; at < n; at += ROOM_SLICE) {
      pass(at, Math.min(n, at + ROOM_SLICE));
      yield GRAIN;
    }
    if (pass === measureRing) ringK = (0.6 * Math.sqrt(airySq)) / (Math.sqrt(ringSq) || 1);
    if (pass === addRing) levels();
  }
  return { left, right, sampleRate: rate };
}

/** The card's music at a rate, whole (its work run to its end at once: the same samples as in slices). */
export function renderStrings(rate: number, seed = 0): Stereo {
  return whole(stringsWork(rate, seed));
}
