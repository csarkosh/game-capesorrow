/**
 * The blast held: the finish's last run carried on through the patterned stretch after it, then faded over the black, as plain
 * arithmetic. One render, `BLAST_LENGTH` long: a join, the held stretch, the fade.
 *
 * - **The body**: noise with the last run's spectrum and width: nine bands (`BANDS`, the finish's measured bands) at their own levels
 *   (`BAND_DB`, each band's power), made as windowed frames of random phase overlapped and added, the right ear's phases each drawn a
 *   little off the left's (`SPREAD`), so the ears correlate about as the run's do; made rough `ROUGH_HZ` times a second as the run is (a
 *   gate between about a tenth and all of it).
 * - **The fall**: the shriek's cluster an octave down where the finish's last run left it (`FALL_HZ`), each tone in `FALL_OCTAVES`
 *   copies an octave apart, each copy falling through all of them in `FALL_CYCLE` seconds and fading in and out as it goes (so a tone
 *   leaving the bottom is replaced from above: falling on and on), each wavering on its own, the whole rough `FALL_ROUGH_HZ` times a
 *   second, `FALL_DB` under the body, the right ear `LATE` behind.
 * - **The motion**: a comb sweeping between `COMB_FROM` and `COMB_TO` seconds of delay `COMB_HZ` times a second; and the two ears beating
 *   against each other (one up as the other goes down, by `BEAT_DEPTH`) at a rate rising from `BEAT_FROM` to `BEAT_TO` Hz over
 *   `BEAT_RISE` seconds.
 * - **Its weight**: the whole through a gentle soft clip at its own level (`DRIVE`), rounding its loudest peaks only: the rest of its
 *   peaks are left to ride the finish's shaper's ceiling as the run's do (its crest about 7.6 dB there, as the measured target's 8).
 * - **Its shape**: in over `BLAST_JOIN` (the finish's last run goes out over the same, so the two join with no gap and no click), held
 *   for `BLAST_HELD`, then over `BLAST_FADE` down by about `FADE_DB` (along u^`FADE_CURVE` in dB, and its share left to the root), and
 *   closing from the top as it goes (a low-pass of eight poles falling from `CLOSE_FROM` to `CLOSE_TO` Hz), to exact silence at its end.
 *
 * About 90 ms to render at 48 kHz (the body's frames and the fall's phasors are the most of it).
 *
 * The same samples every time for a seed.
 */
import { GRAIN, large, fadeTail, finishWork, lowPass, mixSeed, seeded, tick, whole, type Biquad, type Stereo, type Work } from "./dsp.js";

/** The join, the held stretch (the patterned stretch's 27 frames) and the fade (the black's 1.6 s), seconds; and the whole. */
export const BLAST_JOIN = 0.008, BLAST_HELD = 0.9, BLAST_FADE = 1.6;
export const BLAST_LENGTH = BLAST_JOIN + BLAST_HELD + BLAST_FADE;
/** Where the fade begins in the render (s). */
export const BLAST_FADES_AT = BLAST_JOIN + BLAST_HELD;
/** The body's bands (Hz, each from the last edge to the next) and their levels (dB). */
export const BANDS: readonly number[] = [20, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 16_000];
export const BAND_DB: readonly number[] = [-12, -17, -21, -28, -26, -18, -26, -27, -41];
/**
 * The body's frames (samples at 48 kHz, scaled with the rate: about 85 ms) and their hop (a quarter); how far the right ear's phase is
 * drawn off the left's (radians, a normal spread: their correlation about e^(-spread^2 / 2), 0.7); its roughness (Hz) and the gate's
 * floor and depth.
 */
const FRAME_AT_48K = 4096, SPREAD = 0.85;
export const ROUGH_HZ = 73;
const ROUGH_FLOOR = 0.55, ROUGH_DEPTH = 0.45;
/** The body over the fall (dB, as the measured target had them: the body 1.5 dB up, the fall 9 dB under the body's own level). */
const BODY_DB = 1.5, FALL_DB = -9;
/** The fall: the cluster (Hz), its copies an octave apart, how long a copy takes to fall through them all (s), its waver and roughness. */
export const FALL_HZ: readonly number[] = [465, 585, 745, 940, 1185];
export const FALL_OCTAVES = 3, FALL_CYCLE = 7.2;
const FALL_WAVER = 0.03, WAVER_FROM = 9, WAVER_TO = 14, FALL_ROUGH_HZ = 88;
/** How often the fall's pitches are set again (samples). */
const STEP = 16;
/** How much later the right ear hears the fall (s). */
export const LATE = 0.0007;
/** The comb: its delay's least and most (s), how often it sweeps (Hz), and its wet share. */
export const COMB_FROM = 0.0008, COMB_TO = 0.0034, COMB_HZ = 0.9;
const COMB_WET = 0.7;
/** The ears' beat: from this rate to this (Hz) over this long (s), and how deep. */
export const BEAT_FROM = 4, BEAT_TO = 11, BEAT_RISE = 1.8, BEAT_DEPTH = 0.45;
/** The fade: how far down by its end (dB), along this power, and the low-pass that closes it (from and to Hz). */
export const FADE_DB = 58, CLOSE_FROM = 12_000, CLOSE_TO = 200;
const FADE_CURVE = 0.85;
/** The closing low-pass's sections: a Butterworth of eight poles (each section's Q). */
const CLOSE_Q: readonly number[] = [0.5098, 0.6013, 0.9, 2.5629];
/** How often the closing low-pass is tuned again (samples). */
const RETUNE = 32;
/** The drive into its own gentle soft clip (its RMS one: at a half, only its loudest peaks are rounded), and the whole, of full scale. */
export const DRIVE = 0.5;
const GAIN = 0.3;
const BLAST_SEED = 0xb1a5_7e1d;
/** Grains: the fall's `STEP`s of samples, the closing's samples, and the body's frequencies drawn. */
const FALL_STEPS = GRAIN / 8 / STEP, CLOSE_GRAIN = GRAIN / 4, BIN_GRAIN = GRAIN / 8;

/** The fade's level at `u` (0 to 1) through it: about `FADE_DB` down by its end, and nothing at it. */
export function fadeLevel(u: number): number {
  const v = Math.min(1, Math.max(0, u));
  return Math.pow(10, (-FADE_DB * Math.pow(v, FADE_CURVE)) / 20) * Math.sqrt(1 - v);
}

/** Where copy `o` of a tone is through its fall at `t` (s): 0 (an octave over the tone) to 1 (`FALL_OCTAVES` under that), then again. */
export function fallAt(o: number, t: number): number {
  return (((t / FALL_CYCLE) * FALL_OCTAVES + o) % FALL_OCTAVES) / FALL_OCTAVES;
}

/** A copy's pitch (Hz) at `pos` through its fall: from an octave over its tone down through `FALL_OCTAVES` octaves. */
export function fallHz(hz: number, pos: number): number {
  return hz * 2 * Math.pow(2, -FALL_OCTAVES * pos);
}

/** A copy's level at `pos` through its fall: nothing at its top and its bottom, all of it halfway. */
export function fallWindow(pos: number): number {
  const w = Math.sin(Math.PI * pos);
  return w * w;
}

/** The closing low-pass's cutoff (Hz) at `u` (0 to 1) through the fade: from `CLOSE_FROM` down to `CLOSE_TO`, even in pitch. */
export function closeHz(u: number): number {
  const v = Math.min(1, Math.max(0, u));
  return CLOSE_FROM * Math.pow(CLOSE_TO / CLOSE_FROM, v);
}

/** The blast at a rate: `BLAST_LENGTH` long, in over its join, held, faded and closed, ending in exact silence. */
export function renderBlast(rate: number, seed = 0): Stereo {
  return whole(blastWork(rate, seed));
}

/** The blast as work, a grain at a time (a sample of the fall's fifteen copies counts as eight, of the closing filters as four). */
export function* blastWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(BLAST_LENGTH * rate);
  yield* large(n);
  const left = new Float64Array(n), right = new Float64Array(n);
  yield GRAIN;
  // The body: noise with the bands' spectrum, made as the sum of windowed frames of it, each with its own random phases; the right ear's
  // phases each a draw off the left's, so the two ears are alike but not the same.
  yield* bodyInto(left, right, rate, seeded(mixSeed(BLAST_SEED ^ 0x5a, seed)));
  let bodyPower = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const w = Math.sin(2 * Math.PI * ROUGH_HZ * (i / rate));
      const gate = ROUGH_FLOOR + ROUGH_DEPTH * Math.sign(w) * Math.sqrt(Math.abs(w));
      left[i] = (left[i] as number) * gate;
      right[i] = (right[i] as number) * gate;
      bodyPower += ((left[i] as number) ** 2 + (right[i] as number) ** 2) / 2;
    }
    yield g1 - g0;
  }
  const bodyRms = Math.sqrt(bodyPower / n);
  // The fall: every copy of every tone, at its place in its fall.
  const rand = seeded(mixSeed(BLAST_SEED ^ 0xfa11, seed));
  const copies = FALL_HZ.flatMap((hz) => Array.from({ length: FALL_OCTAVES }, (_, o) => ({ hz, o, rate: WAVER_FROM + (WAVER_TO - WAVER_FROM) * rand(), phase: 2 * Math.PI * rand(), re: 1, im: 0, cs: 1, sn: 0, w: 0 })));
  yield* large(n);
  const fall = new Float64Array(n);
  let fallPower = 0;
  // Each copy a phasor turned a sample at a time; its pitch, its waver and its window set again every `STEP` samples (a third of a ms).
  for (let i0 = 0; i0 < n; i0 += STEP) {
    const t = i0 / rate;
    for (const c of copies) {
      const pos = fallAt(c.o, t);
      const f = fallHz(c.hz, pos) * (1 + FALL_WAVER * Math.sin(2 * Math.PI * c.rate * t + c.phase));
      const turn = (2 * Math.PI * f) / rate;
      c.cs = Math.cos(turn);
      c.sn = Math.sin(turn);
      c.w = fallWindow(pos);
      // Kept on the unit circle.
      const m = Math.hypot(c.re, c.im);
      c.re /= m;
      c.im /= m;
    }
    for (let i = i0; i < Math.min(n, i0 + STEP); i++) {
      let y = 0;
      for (const c of copies) {
        const re = c.re * c.cs - c.im * c.sn;
        c.im = c.re * c.sn + c.im * c.cs;
        c.re = re;
        y += c.im * c.w;
      }
      const rough = Math.sin(2 * Math.PI * FALL_ROUGH_HZ * (i / rate));
      y *= 0.5 + 0.5 * rough * rough;
      fall[i] = y;
      fallPower += y * y;
    }
    if ((i0 / STEP) % FALL_STEPS === FALL_STEPS - 1) yield GRAIN;
  }
  const fallK = (bodyRms * Math.pow(10, FALL_DB / 20)) / Math.sqrt(fallPower / n || 1);
  const bodyK = Math.pow(10, BODY_DB / 20);
  const late = Math.round(LATE * rate);
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      left[i] = (left[i] as number) * bodyK + (fall[i] as number) * fallK;
      right[i] = (right[i] as number) * bodyK + (i >= late ? (fall[i - late] as number) : 0) * fallK;
    }
    yield g1 - g0;
  }
  // The motion: the comb sweeping (a delay read between its samples), then the ears beating against each other, quickening.
  yield* large(n);
  const out: Float64Array[] = [new Float64Array(n), new Float64Array(n)];
  yield GRAIN;
  let beat = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const d = (COMB_FROM + (COMB_TO - COMB_FROM) * (0.5 + 0.5 * Math.sin(2 * Math.PI * COMB_HZ * t))) * rate;
      const at = i - d, k = Math.floor(at), f = at - k;
      beat += (2 * Math.PI * (BEAT_FROM + (BEAT_TO - BEAT_FROM) * Math.min(1, t / BEAT_RISE))) / rate;
      const swing = BEAT_DEPTH * Math.sin(beat);
      for (let e = 0; e < 2; e++) {
        const ch = e === 0 ? left : right;
        const wet = k >= 0 ? (ch[k] as number) * (1 - f) + (k + 1 < n ? (ch[k + 1] as number) : 0) * f : 0;
        (out[e] as Float64Array)[i] = (((ch[i] as number) + COMB_WET * wet) / (1 + COMB_WET)) * (1 + (e === 0 ? swing : -swing));
      }
    }
    yield g1 - g0;
  }
  // Through a gentle soft clip at its own level (its RMS brought to one first): its loudest peaks rounded, the rest left to the shaper.
  let power = 0;
  for (const ch of out) {
    for (let g0 = 0; g0 < n; g0 += GRAIN) {
      const g1 = Math.min(n, g0 + GRAIN);
      for (let i = g0; i < g1; i++) {
        power += (ch[i] as number) ** 2;
      }
      yield g1 - g0;
    }
  }
  const unit = 1 / Math.sqrt(power / (2 * n) || 1);
  for (const ch of out) {
    for (let g0 = 0; g0 < n; g0 += GRAIN) {
      const g1 = Math.min(n, g0 + GRAIN);
      for (let i = g0; i < g1; i++) {
        ch[i] = Math.tanh(DRIVE * unit * (ch[i] as number)) / DRIVE;
      }
      yield g1 - g0;
    }
  }
  // Its shape: in over the join, held, then faded and closed from the top.
  const join = Math.round(BLAST_JOIN * rate), fades = Math.round(BLAST_FADES_AT * rate), fadeN = n - fades;
  const close = out.map(() => CLOSE_Q.map((q) => lowPass(CLOSE_FROM, q, rate)));
  for (let g0 = 0; g0 < n; g0 += CLOSE_GRAIN) {
    const g1 = Math.min(n, g0 + CLOSE_GRAIN);
    for (let i = g0; i < g1; i++) {
      let level = 1;
      if (i < join) level = 0.5 - 0.5 * Math.cos((Math.PI * i) / join);
      else if (i >= fades) {
        const u = (i - fades) / fadeN;
        level = fadeLevel(u);
        if ((i - fades) % RETUNE === 0) {
          const hz = closeHz(u);
          for (const chain of close) chain.forEach((bq, k) => retune(bq, hz, CLOSE_Q[k] as number, rate));
        }
      }
      for (let e = 0; e < 2; e++) {
        let v = (out[e] as Float64Array)[i] as number;
        if (i >= fades) for (const bq of close[e] as Biquad[]) v = tick(bq, v);
        (out[e] as Float64Array)[i] = v * level;
      }
    }
    yield ((g1 - g0) * GRAIN) / CLOSE_GRAIN;
  }
  for (const ch of out) fadeTail(ch, Math.round(0.005 * rate));
  return yield* finishWork(out[0] as Float64Array, out[1] as Float64Array, GAIN, rate);
}

/** The body's level (a gain) at `hz`: each band's power over its width at its middle (in pitch), straight in dB between, gone under 20 Hz and over 16 kHz. */
export function bodyLevel(hz: number): number {
  const lo = BANDS[0] as number, hi = BANDS[BANDS.length - 1] as number;
  if (!(hz > lo) || !(hz < hi)) return 0;
  const mids = BAND_DB.map((_, b) => Math.log2(Math.sqrt((BANDS[b] as number) * (BANDS[b + 1] as number))));
  // Each band's power spread over its width: its level a hertz.
  const dense = BAND_DB.map((v, b) => v - 10 * Math.log10((BANDS[b + 1] as number) - (BANDS[b] as number)));
  const x = Math.log2(hz);
  let db: number;
  if (x <= (mids[0] as number)) db = dense[0] as number;
  else if (x >= (mids[mids.length - 1] as number)) db = dense[dense.length - 1] as number;
  else {
    let b = 0;
    while (x > (mids[b + 1] as number)) b++;
    const u = (x - (mids[b] as number)) / ((mids[b + 1] as number) - (mids[b] as number));
    db = (dense[b] as number) * (1 - u) + (dense[b + 1] as number) * u;
  }
  return Math.pow(10, db / 20);
}

/** An in-place radix-2 FFT (`inverse`: unscaled), of a power-of-two length. */
function* fft(re: Float64Array, im: Float64Array, inverse: boolean): Work<void> {
  const n = re.length;
  let done = 0;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i] as number, m = im[i] as number;
      re[i] = re[j] as number;
      im[i] = im[j] as number;
      re[j] = r;
      im[j] = m;
    }
  }
  yield GRAIN;
  for (let len = 2; len <= n; len <<= 1) {
    const w = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(w), wi = Math.sin(w);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = (re[b] as number) * cr - (im[b] as number) * ci, xi = (re[b] as number) * ci + (im[b] as number) * cr;
        re[b] = (re[a] as number) - xr;
        im[b] = (im[a] as number) - xi;
        re[a] = (re[a] as number) + xr;
        im[a] = (im[a] as number) + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
      // Its butterflies a grain at a time, eight counting as a sample.
      done += len / 2;
      if (done >= 8 * GRAIN) {
        yield done / 8;
        done = 0;
      }
    }
  }
  if (done > 0) yield done / 8;
}

/** The body into `left` and `right` (added): frames of random phase at the bands' levels, overlapped and added under a Hann window. */
function* bodyInto(left: Float64Array, right: Float64Array, rate: number, rand: () => number): Work<void> {
  let size = 1;
  while (size < (FRAME_AT_48K * rate) / 48_000) size *= 2;
  const hop = size / 4, n = left.length;
  const mag = new Float64Array(size / 2 + 1);
  for (let g0 = 1; g0 < size / 2; g0 += BIN_GRAIN) {
    const g1 = Math.min(size / 2, g0 + BIN_GRAIN);
    for (let k = g0; k < g1; k++) mag[k] = bodyLevel((k * rate) / size);
    yield ((g1 - g0) * GRAIN) / BIN_GRAIN;
  }
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  yield GRAIN;
  const re = [new Float64Array(size), new Float64Array(size)], im = [new Float64Array(size), new Float64Array(size)];
  const [reL, reR] = re as [Float64Array, Float64Array], [imL, imR] = im as [Float64Array, Float64Array];
  const normal = (): number => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  for (let at = -size + hop; at < n; at += hop) {
    for (let e = 0; e < 2; e++) {
      (re[e] as Float64Array).fill(0);
      (im[e] as Float64Array).fill(0);
    }
    for (let g0 = 1; g0 < size / 2; g0 += BIN_GRAIN) {
      const g1 = Math.min(size / 2, g0 + BIN_GRAIN);
      for (let k = g0; k < g1; k++) {
        const m = mag[k] as number;
        if (m === 0) continue;
        const p = 2 * Math.PI * rand(), q = p + SPREAD * normal();
        const lr = m * Math.cos(p), li = m * Math.sin(p), rr = m * Math.cos(q), ri = m * Math.sin(q);
        reL[k] = lr;
        imL[k] = li;
        reL[size - k] = lr;
        imL[size - k] = -li;
        reR[k] = rr;
        imR[k] = ri;
        reR[size - k] = rr;
        imR[size - k] = -ri;
      }
      yield ((g1 - g0) * GRAIN) / BIN_GRAIN;
    }
    for (let e = 0; e < 2; e++) {
      yield* fft(re[e] as Float64Array, im[e] as Float64Array, true);
      const ch = e === 0 ? left : right, r = re[e] as Float64Array;
      for (let g0 = 0; g0 < size; g0 += GRAIN) {
        const g1 = Math.min(size, g0 + GRAIN);
        for (let i = g0; i < g1; i++) {
          const j = at + i;
          if (j >= 0 && j < n) ch[j] = (ch[j] as number) + (r[i] as number) * (window[i] as number);
        }
        yield g1 - g0;
      }
    }
  }
}

/** A low-pass tuned again in place (its state kept), as `lowPass` makes it. */
function retune(bq: Biquad, hz: number, q: number, rate: number): void {
  const fresh = lowPass(hz, q, rate);
  bq.b0 = fresh.b0;
  bq.b1 = fresh.b1;
  bq.b2 = fresh.b2;
  bq.a1 = fresh.a1;
  bq.a2 = fresh.a2;
}
