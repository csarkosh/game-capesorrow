// Measurements of rendered sound for the tools that write it: level, peak and spectral centroid. Pure: samples in, numbers out.

const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-12));

/** RMS of a channel over [from, to) samples, in dB of full scale. */
export function rmsDb(ch, from = 0, to = ch.length) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += ch[i] * ch[i];
  return toDb(Math.sqrt(sum / Math.max(1, to - from)));
}

/** RMS over several channels, in dB. */
export function rmsDbOf(chs, from = 0, to = chs[0].length) {
  let sum = 0;
  for (const ch of chs) for (let i = from; i < to; i++) sum += ch[i] * ch[i];
  return toDb(Math.sqrt(sum / Math.max(1, chs.length * (to - from))));
}

/** The largest sample over channels, in dB of full scale. */
export function peakDb(chs) {
  let p = 0;
  for (const ch of chs) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return toDb(p);
}

/** An in-place radix-2 FFT. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(w * k), s = Math.sin(w * k);
        const a = i + k, b = a + len / 2;
        const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

/**
 * The spectral centroid (Hz) of channels: the power-weighted mean frequency of Hann windows of 4096, at most `windows` of them spread
 * evenly over the sound (so a long render costs no more than a short one).
 */
export function centroidHz(chs, rate, windows = 64) {
  const N = 4096;
  const re = new Float64Array(N), im = new Float64Array(N);
  let total = 0, weighted = 0;
  for (const ch of chs) {
    const span = Math.max(0, ch.length - N);
    const count = span === 0 ? 1 : Math.min(windows, Math.floor(span / (N / 2)) + 1);
    for (let w = 0; w < count; w++) {
      const at = count === 1 ? 0 : Math.round((span * w) / (count - 1));
      for (let i = 0; i < N; i++) {
        re[i] = at + i < ch.length ? ch[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))) : 0;
        im[i] = 0;
      }
      fft(re, im);
      for (let k = 1; k < N / 2; k++) {
        const p = re[k] * re[k] + im[k] * im[k];
        total += p;
        weighted += ((k * rate) / N) * p;
      }
    }
  }
  return total > 0 ? weighted / total : 0;
}
