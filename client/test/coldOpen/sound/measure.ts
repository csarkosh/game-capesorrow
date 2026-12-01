/**
 * Measurements of rendered sound for the cold open's instruments' tests: hashes, peaks, loudness, spectra, envelopes, voicing and a
 * loop's seam. Plain arithmetic over the samples, so a test can say how a sound will be heard without anyone listening.
 */
import { createHash } from "node:crypto";

export type Samples = { readonly left: Float32Array; readonly right: Float32Array; readonly sampleRate: number };

export const hashOf = (s: Samples): string =>
  createHash("sha256").update(new Uint8Array(s.left.buffer, s.left.byteOffset, s.left.byteLength)).update(new Uint8Array(s.right.buffer, s.right.byteOffset, s.right.byteLength)).digest("hex");

export function peakOf(s: Samples): number {
  let p = 0;
  for (const ch of [s.left, s.right]) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i] as number));
  return p;
}

/** RMS of one channel, or of both, over [from, to) samples. */
export function rmsOf(s: Samples | Float32Array, from = 0, to?: number): number {
  const chs = s instanceof Float32Array ? [s] : [s.left, s.right];
  const end = to ?? (chs[0] as Float32Array).length;
  let sum = 0;
  for (const ch of chs) for (let i = from; i < end; i++) sum += (ch[i] as number) ** 2;
  return Math.sqrt(sum / (chs.length * Math.max(end - from, 1)));
}

export const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-12));

/** The mono sum (L + R) / 2. */
export function mono(s: Samples): Float32Array {
  const out = new Float32Array(s.left.length);
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * ((s.left[i] as number) + (s.right[i] as number));
  return out;
}

/** An in-place radix-2 FFT of a power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(w * k), sn = Math.sin(w * k);
        const a = i + k, b = a + len / 2;
        const xr = (re[b] as number) * c - (im[b] as number) * sn, xi = (re[b] as number) * sn + (im[b] as number) * c;
        re[b] = (re[a] as number) - xr;
        im[b] = (im[a] as number) - xi;
        re[a] = (re[a] as number) + xr;
        im[a] = (im[a] as number) + xi;
      }
    }
  }
}

export type Spectrum = { readonly power: Float64Array; readonly binHz: number };

/**
 * The average power spectrum of channels over [from, to) samples: Hann windows of `size`, half overlapped. A stretch shorter than two
 * windows is taken whole, unwindowed and zero-padded to a power of two (a one-shot starts and ends in silence, and a taper would hide its
 * first moments), and its bins are then folded to `size` so every spectrum has the same bins.
 */
export function spectrumOf(chs: readonly Float32Array[], rate: number, from = 0, to?: number, size = 4096): Spectrum {
  const end = to ?? (chs[0] as Float32Array).length;
  if (end - from < 2 * size) {
    let big = size;
    while (big < end - from) big *= 2;
    const re = new Float64Array(big), im = new Float64Array(big);
    const fine = new Float64Array(big / 2);
    for (const ch of chs) {
      re.fill(0);
      im.fill(0);
      for (let i = from; i < end; i++) re[i - from] = ch[i] as number;
      fft(re, im);
      for (let k = 0; k < big / 2; k++) fine[k] = (fine[k] as number) + (re[k] as number) ** 2 + (im[k] as number) ** 2;
    }
    const fold = big / size;
    const power = new Float64Array(size / 2);
    for (let k = 0; k < big / 2; k++) power[Math.floor(k / fold)] = (power[Math.floor(k / fold)] as number) + (fine[k] as number);
    return { power, binHz: rate / size };
  }
  const power = new Float64Array(size / 2);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (const ch of chs) {
    const span = end - from;
    const hop = size / 2;
    const starts: number[] = [];
    if (span <= size) starts.push(from);
    else for (let at = from; at + size <= end; at += hop) starts.push(at);
    for (const at of starts) {
      const len = Math.min(size, end - at);
      for (let i = 0; i < size; i++) {
        re[i] = i < len ? (ch[at + i] as number) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1))) : 0;
        im[i] = 0;
      }
      fft(re, im);
      for (let k = 0; k < size / 2; k++) power[k] = (power[k] as number) + (re[k] as number) ** 2 + (im[k] as number) ** 2;
    }
  }
  return { power, binHz: rate / size };
}

export function centroidOf(sp: Spectrum): number {
  let total = 0, weighted = 0;
  for (let k = 1; k < sp.power.length; k++) {
    total += sp.power[k] as number;
    weighted += k * sp.binHz * (sp.power[k] as number);
  }
  return weighted / total;
}

/** The share of the power between `lo` and `hi` Hz, 0 to 1. */
export function bandShare(sp: Spectrum, lo: number, hi: number): number {
  let total = 0, band = 0;
  for (let k = 1; k < sp.power.length; k++) {
    const f = k * sp.binHz, p = sp.power[k] as number;
    total += p;
    if (f >= lo && f < hi) band += p;
  }
  return band / total;
}

/** A sound's centroid over both channels (Hz). */
export const centroid = (s: Samples, from = 0, to?: number): number => centroidOf(spectrumOf([s.left, s.right], s.sampleRate, from, to));

/** RMS in consecutive windows of `seconds`. */
export function envelope(ch: Float32Array, rate: number, seconds: number): Float64Array {
  const w = Math.max(1, Math.round(seconds * rate));
  const n = Math.floor(ch.length / w);
  const out = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sum = 0;
    for (let i = k * w; i < (k + 1) * w; i++) sum += (ch[i] as number) ** 2;
    out[k] = Math.sqrt(sum / w);
  }
  return out;
}

/** How long a one-shot sounds: from its start to the end of the last 5 ms window within `floorDb` of its loudest, seconds. */
export function soundingFor(s: Samples, floorDb = -40): number {
  const env = envelope(mono(s), s.sampleRate, 0.005);
  let top = 0;
  for (const v of env) top = Math.max(top, v);
  let last = 0;
  for (let k = 0; k < env.length; k++) if (db((env[k] as number) / top) > floorDb) last = k;
  return ((last + 1) * Math.round(0.005 * s.sampleRate)) / s.sampleRate;
}

/**
 * Voicing: the largest normalised autocorrelation at a lag of a voice's pitch (70 to 400 Hz) in 40 ms frames whose loudness is within
 * 30 dB of the loudest. A voiced sound (a hum, an "ah") is near 1; breath and noise stay low.
 */
export function voicing(ch: Float32Array, rate: number): number {
  const frame = Math.round(0.04 * rate);
  const env = envelope(ch, rate, 0.04);
  let top = 0;
  for (const v of env) top = Math.max(top, v);
  const lo = Math.floor(rate / 400), hi = Math.ceil(rate / 70);
  let worst = 0;
  for (let k = 0; k < env.length; k++) {
    if (db((env[k] as number) / top) < -30) continue;
    const at = k * frame;
    if (at + frame + hi >= ch.length) break;
    let e0 = 0;
    for (let i = 0; i < frame; i++) e0 += (ch[at + i] as number) ** 2;
    for (let lag = lo; lag <= hi; lag++) {
      let c = 0, e1 = 0;
      for (let i = 0; i < frame; i++) {
        c += (ch[at + i] as number) * (ch[at + i + lag] as number);
        e1 += (ch[at + i + lag] as number) ** 2;
      }
      worst = Math.max(worst, c / Math.sqrt(e0 * e1 + 1e-30));
    }
  }
  return worst;
}

/** The q-quantile of |values|. */
function quantile(values: Float64Array, q: number): number {
  const sorted = Float64Array.from(values, Math.abs).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number;
}

/**
 * A loop's seam, played round: the step from its last sample to its first and the change of slope there, against the loop's own
 * 99.9th percentile of each (a click is a step or a bend far beyond what the sound does anywhere else).
 */
export function seamOf(ch: Float32Array): { step: number; bend: number; typicalStep: number; typicalBend: number } {
  const n = ch.length;
  const d1 = new Float64Array(n - 1), d2 = new Float64Array(n - 2);
  for (let i = 1; i < n; i++) d1[i - 1] = (ch[i] as number) - (ch[i - 1] as number);
  for (let i = 2; i < n; i++) d2[i - 2] = (ch[i] as number) - 2 * (ch[i - 1] as number) + (ch[i - 2] as number);
  const last = ch[n - 1] as number, prev = ch[n - 2] as number, first = ch[0] as number, second = ch[1] as number;
  const step = Math.abs(first - last);
  const bend = Math.max(Math.abs(first - 2 * last + prev), Math.abs(second - 2 * first + last));
  return { step, bend, typicalStep: quantile(d1, 0.999), typicalBend: quantile(d2, 0.999) };
}

/** The power of the envelope's fluctuation in a band of modulation rates (Hz), as a share of the envelope's variance: roughness. */
export function modulationShare(ch: Float32Array, rate: number, lo: number, hi: number, from = 0, to?: number): number {
  const end = to ?? ch.length;
  // The envelope at 1 kHz: rectified, averaged over 1 ms.
  const step = Math.round(rate / 1000);
  const n = Math.floor((end - from) / step);
  const env = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let sum = 0;
    for (let i = 0; i < step; i++) sum += Math.abs(ch[from + k * step + i] as number);
    env[k] = sum / step;
  }
  let mean = 0;
  for (const v of env) mean += v;
  mean /= n;
  for (let k = 0; k < n; k++) env[k] = (env[k] as number) - mean;
  const sp = spectrumOf([env], 1000, 0, n, 1024);
  return bandShare(sp, lo, hi);
}
