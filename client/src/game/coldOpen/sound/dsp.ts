/**
 * What the cold open's synthesized sounds share, and only that: a seeded generator, the stereo type they return, the filters and
 * resonators more than one of them runs, the soft ceiling they are held under, and the two ways a sound is ended (a fade to exact silence,
 * or a loop's overhang joined onto its head). Pure arithmetic, the same samples every time; no Web Audio.
 *
 * Every frequency handed to a filter or an oscillator here is first held under `TOP_OF_RATE` of the sample rate (`capHz`), so a sound
 * is the same sound at 44.1 kHz and at 48 kHz and nothing is set near the top of either.
 *
 * **Work**: every render is also work a grain at a time (`Work`), so that the scene can render it a slice a frame
 * (`../renderSlices.ts`, which times the slices): a grain is at most `GRAIN` samples of one of its loops (a loop whose sample is dear
 * yields more often, and counts each of its samples as more than one), or one step that is not a loop (an array made), and each yield
 * says how many samples the grain was. `whole` runs work to its end at once: a render's whole form is its work run so, the same samples
 * however it is sliced. What runs over a whole render here (the band of noise, the loop's seam, the ceiling) is work too.
 */

/** A rendered sound: stereo, at its rate. */
export type Stereo = {
  readonly left: Float32Array<ArrayBuffer>;
  readonly right: Float32Array<ArrayBuffer>;
  readonly sampleRate: number;
};

/** A render as work: it yields the samples of each grain as it does it, and returns what it made. */
export type Work<T> = Generator<number, T, void>;

/** The most samples a grain is. */
export const GRAIN = 256;
/**
 * Yielded before a step that makes or copies a large array (`LARGE` samples or more): the step is to start a slice of its own, not end
 * one already spent (`../renderSlices.ts`). Whole, it means nothing.
 */
export const FRESH = -1;
/** Samples from which an array is large: its making or copying starts a slice of its own. */
export const LARGE = 65_536;

/** `FRESH` where an array of `n` samples is large. */
export function* large(n: number): Work<void> {
  if (n >= LARGE) yield FRESH;
}

/** Work run to its end now. */
export function whole<T>(work: Work<T>): T {
  for (;;) {
    const next = work.next();
    if (next.done === true) return next.value;
  }
}

/** No sample is louder than this. */
export const SOUND_PEAK = 0.98;
/** Above this the peak is bent toward `SOUND_PEAK` (`knee`). */
export const KNEE = 0.7;
/** Nothing is pitched or tuned above this share of the rate. */
export const TOP_OF_RATE = 0.45;

/** A small seeded generator (mulberry32): uniform in [0, 1), the same numbers every time for the same seed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two numbers mixed into one seed, so a variant's draws are its own and another variant's are not moved by them. */
export function mixSeed(a: number, b: number): number {
  let h = Math.imul((a ^ 0x85ebca6b) >>> 0, 0xc2b2ae35) ^ Math.imul((b + 0x27d4eb2f) >>> 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

/** A one-pole low-pass coefficient for a cutoff. */
export const onePole = (f: number, rate: number): number => 1 - Math.exp((-2 * Math.PI * f) / rate);

/** A frequency held under `TOP_OF_RATE` of the rate. */
export const capHz = (f: number, rate: number): number => Math.min(f, TOP_OF_RATE * rate);

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** A biquad and its state (direct form I). */
export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number; x1: number; x2: number; y1: number; y2: number };

function biquad(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Biquad {
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}

/** RBJ low-pass. */
export function lowPass(f: number, q: number, rate: number): Biquad {
  const w = (2 * Math.PI * capHz(f, rate)) / rate, c = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  return biquad((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, -2 * c, 1 - alpha);
}

/** RBJ high-pass. */
export function highPass(f: number, q: number, rate: number): Biquad {
  const w = (2 * Math.PI * capHz(f, rate)) / rate, c = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  return biquad((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha);
}

/**
 * RBJ band-pass (the shape of one with a peak of 1), its gain raised so that white noise of unit RMS comes out at about unit RMS (`noiseNorm`): so a band's
 * level is the same at any rate and any width.
 */
export function bandPass(f: number, q: number, rate: number): Biquad {
  const bq = biquad(0, 0, 0, 1, 0, 0);
  tune(bq, f, q, rate);
  return bq;
}

/** Retunes a band-pass in place (its state kept), as `bandPass` makes it. */
export function tune(bq: Biquad, f: number, q: number, rate: number): void {
  const fc = capHz(f, rate);
  const w = (2 * Math.PI * fc) / rate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  const g = noiseNorm(fc, q, rate);
  bq.b0 = (g * alpha) / a0;
  bq.b1 = 0;
  bq.b2 = (-g * alpha) / a0;
  bq.a1 = (-2 * Math.cos(w)) / a0;
  bq.a2 = (1 - alpha) / a0;
}

/** The gain that brings white noise through a band-pass of peak 1 at `f`, `q` back to its own RMS: one over the root of its share of the band. */
export function noiseNorm(f: number, q: number, rate: number): number {
  return 1 / Math.sqrt(Math.min(1, (Math.PI * f) / (q * rate)));
}

/** The gain that brings white noise through a Butterworth low-pass at `f` back to its own RMS (its noise bandwidth is about 1.11 f). */
export function lowNorm(f: number, rate: number): number {
  return 1 / Math.sqrt(Math.min(1, (2.22 * capHz(f, rate)) / rate));
}

/**
 * Under this a recursive filter's output is taken as zero. A filter's tail decaying on silence (the echo's taps after a step, the breath's
 * roll-off through a rest) would otherwise sink into subnormal numbers, which some browsers' arithmetic handles hundreds of times slower;
 * 1e-20 is some 400 dB under full scale, and a sample above about 1e-13 comes out the same to the last bit of a Float32Array.
 */
export const FLUSH = 1e-20;

/** One sample through a biquad (its output flushed to zero under `FLUSH`). */
export function tick(b: Biquad, x: number): number {
  let y = b.b0 * x + b.b1 * b.x1 + b.b2 * b.x2 - b.a1 * b.y1 - b.a2 * b.y2;
  if (y < FLUSH && y > -FLUSH) y = 0;
  b.x2 = b.x1;
  b.x1 = x;
  b.y2 = b.y1;
  b.y1 = y;
  return y;
}

/** A two-pole resonator: a unit impulse rings as `gain` r^n sin(w (n + 1)), falling 60 dB over `t60` seconds (flushed under `FLUSH`). */
export type Resonator = { c1: number; c2: number; g: number; y1: number; y2: number };

export function resonator(f: number, t60: number, gain: number, rate: number): Resonator {
  const w = (2 * Math.PI * capHz(f, rate)) / rate;
  const r = Math.exp(-6.907755 / (t60 * rate));
  return { c1: 2 * r * Math.cos(w), c2: -r * r, g: gain * Math.sin(w), y1: 0, y2: 0 };
}

export function ring(res: Resonator, x: number): number {
  let y = res.g * x + res.c1 * res.y1 + res.c2 * res.y2;
  if (y < FLUSH && y > -FLUSH) y = 0;
  res.y2 = res.y1;
  res.y1 = y;
  return y;
}

/**
 * Smooth noise: a fresh uniform value `hz` times a second, smoothstepped between, scaled to a spread of about one (as the motif's grit
 * is). It shakes a level without adding a hiss of its own.
 */
export function smoothNoise(rand: () => number, hz: number, rate: number): () => number {
  const step = hz / rate;
  let at = 1, from = 0, to = 0;
  return () => {
    if (at >= 1) {
      at -= 1;
      from = to;
      to = 2 * rand() - 1;
    }
    const u = at * at * (3 - 2 * at);
    at += step;
    return 2 * (from + (to - from) * u);
  };
}

/**
 * Noise as a sound in time rather than a draw a sample: uniform values drawn `hz` times a second and joined by straight lines, so the
 * same seed gives the same waveform at any rate (a short burst of it sounds alike at 44.1 and 48 kHz). Its spectrum falls away toward
 * `hz` / 2 and above.
 */
export function gridNoise(rand: () => number, hz: number, rate: number): () => number {
  const step = hz / rate;
  let at = 1, from = 0, to = 2 * rand() - 1;
  return () => {
    while (at >= 1) {
      at -= 1;
      from = to;
      to = 2 * rand() - 1;
    }
    const v = from + (to - from) * at;
    at += step;
    return v;
  };
}

/** The soft ceiling: unchanged up to `KNEE`, then bent toward `SOUND_PEAK` and never past it. */
export function knee(x: number): number {
  const a = Math.abs(x);
  if (a <= KNEE) return x;
  // A thousandth short of the peak, so no float rounding lands on it.
  const room = SOUND_PEAK - 0.001 - KNEE;
  return Math.sign(x) * (KNEE + room * Math.tanh((a - KNEE) / room));
}

/**
 * What went into the ceiling for what came out of it (the inverse of `knee`), for measuring how hard a sound meets it: a sound's peak
 * into the ceiling is `unknee` of its output's peak.
 */
export function unknee(y: number): number {
  const a = Math.abs(y);
  if (a <= KNEE) return y;
  const room = SOUND_PEAK - 0.001 - KNEE;
  return Math.sign(y) * (KNEE + room * Math.atanh(Math.min((a - KNEE) / room, 1 - 1e-12)));
}

/** Constant-power gains for a place in the field, -1 (left) to 1 (right). */
export function panGains(pan: number): [number, number] {
  const angle = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

/** A raised-cosine fade over the last `samples`, in place, to exact silence at the last sample. */
export function fadeTail(ch: Float64Array, samples: number): void {
  const n = ch.length, m = Math.min(samples, n);
  for (let k = 0; k < m; k++) {
    const i = n - m + k;
    ch[i] = (ch[i] as number) * (m === 1 ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * k) / (m - 1)));
  }
  if (n > 0) ch[n - 1] = 0;
}

/**
 * A loop from a render that ran `raw.length - length` samples past it: that overhang is laid over the loop's head with an equal-power
 * crossfade (the head fading in from nothing, the overhang fading out from all of it), so the loop's first sample is the one that followed
 * its last, and the seam continues the sound in value and slope.
 */
export function loopSeam(raw: Float64Array, length: number): Float64Array {
  return whole(loopSeamWork(raw, length));
}

/** `loopSeam` as work, a grain at a time. */
export function* loopSeamWork(raw: Float64Array, length: number): Work<Float64Array> {
  yield* large(length);
  const out = raw.slice(0, length);
  yield GRAIN;
  const cross = Math.min(raw.length - length, length);
  for (let g0 = 0; g0 < cross; g0 += GRAIN) {
    const g1 = Math.min(cross, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const u = (0.5 * Math.PI * i) / cross;
      out[i] = (raw[i] as number) * Math.sin(u) + (raw[length + i] as number) * Math.cos(u);
    }
    yield g1 - g0;
  }
  return out;
}

/** How many high-passes and low-passes a band of noise is bounded by, each side (a steep skirt: about 48 dB an octave). */
const BAND_POLES = 4;
/** A grain of the band's noise, samples (each through eight filters). */
const BAND_GRAIN = GRAIN / 4;

/**
 * Noise in a band, `n` samples: drawn a sample from `rand`, bounded by `BAND_POLES` high-passes at `lo` and as many low-passes at `hi` Hz
 * (each run ahead on the noise first, so its first sample is already in the band, not a filter's rise), and brought to an RMS of one over
 * its length, so a band's level is the same at any rate and any width.
 */
export function bandNoise(rand: () => number, n: number, lo: number, hi: number, rate: number): Float64Array {
  return whole(bandNoiseWork(rand, n, lo, hi, rate));
}

/** `bandNoise` as work, a grain at a time (a sample through its eight filters counts as four). */
export function* bandNoiseWork(rand: () => number, n: number, lo: number, hi: number, rate: number): Work<Float64Array> {
  const chain = [
    ...Array.from({ length: BAND_POLES }, () => highPass(lo, Math.SQRT1_2, rate)),
    ...Array.from({ length: BAND_POLES }, () => lowPass(hi, Math.SQRT1_2, rate)),
  ];
  const through = (): number => {
    let v = 2 * rand() - 1;
    for (const f of chain) v = tick(f, v);
    return v;
  };
  const lead = Math.round(0.01 * rate);
  for (let g0 = 0; g0 < lead; g0 += BAND_GRAIN) {
    const g1 = Math.min(lead, g0 + BAND_GRAIN);
    for (let i = g0; i < g1; i++) {
      through();
    }
    yield ((g1 - g0) * GRAIN) / BAND_GRAIN;
  }
  yield* large(n);
  const out = new Float64Array(n);
  let sum = 0;
  for (let g0 = 0; g0 < n; g0 += BAND_GRAIN) {
    const g1 = Math.min(n, g0 + BAND_GRAIN);
    for (let i = g0; i < g1; i++) {
      const v = through();
      out[i] = v;
      sum += v * v;
    }
    yield ((g1 - g0) * GRAIN) / BAND_GRAIN;
  }
  const k = sum > 0 ? 1 / Math.sqrt(sum / n) : 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      out[i] = (out[i] as number) * k;
    }
    yield g1 - g0;
  }
  return out;
}

/** The strike a hit is held under: its first this many seconds, and the blocks its hold is reckoned in (s). */
export const STRIKE = 0.007, HOLD_BLOCK = 0.0025;

/**
 * A one-shot's strike kept its loudest moment: everything from `STRIKE` + `HOLD_BLOCK` on held at or under `share` of the loudest sample
 * of its first `STRIKE` seconds, in place, both ears alike. The hold is a gain reckoned in `HOLD_BLOCK`s (each block's own need, the gain
 * at each block's edge the lesser of its two blocks', straight between, so no block's samples pass the bound and the gain never steps),
 * coming in from whole over the block after the strike. So the sound is at its loudest within its first `STRIKE` + `HOLD_BLOCK` whatever
 * follows it, and what follows is only turned down where it would pass the bound.
 */
export function* holdUnderStrikeWork(left: Float64Array, right: Float64Array, share: number, rate: number): Work<void> {
  const n = left.length, s = Math.min(n, Math.round(STRIKE * rate)), b = Math.max(1, Math.round(HOLD_BLOCK * rate));
  let p = 0;
  for (let g0 = 0; g0 < s; g0 += GRAIN) {
    const g1 = Math.min(s, g0 + GRAIN);
    for (let i = g0; i < g1; i++) p = Math.max(p, Math.abs(left[i] as number), Math.abs(right[i] as number));
    yield g1 - g0;
  }
  const c = share * p, from = Math.min(n, s + b), blocks = Math.ceil((n - from) / b);
  if (blocks <= 0 || !(c > 0)) return;
  const need = new Float64Array(blocks);
  for (let k = 0; k < blocks; k++) {
    let top = 0;
    for (let i = from + k * b; i < Math.min(n, from + (k + 1) * b); i++) top = Math.max(top, Math.abs(left[i] as number), Math.abs(right[i] as number));
    need[k] = top > c ? c / top : 1;
    yield b;
  }
  // The gain at each block's edge: the lesser of the two blocks it divides (the first's own at its start, the last's own at its end).
  const edge = (k: number): number => Math.min(need[Math.max(0, k - 1)] as number, need[Math.min(blocks - 1, k)] as number);
  // In from whole over the block after the strike.
  for (let i = s; i < from; i++) {
    const g = 1 + ((edge(0) - 1) * (i - s)) / b;
    left[i] = (left[i] as number) * g;
    right[i] = (right[i] as number) * g;
  }
  for (let k = 0; k < blocks; k++) {
    const g0 = edge(k), g1 = edge(k + 1);
    for (let i = from + k * b; i < Math.min(n, from + (k + 1) * b); i++) {
      const g = g0 + ((g1 - g0) * (i - from - k * b)) / b;
      left[i] = (left[i] as number) * g;
      right[i] = (right[i] as number) * g;
    }
    yield b;
  }
}

/** Two channels at a gain, held under the ceiling, as a `Stereo`. */
export function finish(left: Float64Array, right: Float64Array, gain: number, rate: number): Stereo {
  return whole(finishWork(left, right, gain, rate));
}

/** `finish` as work, a grain at a time. */
export function* finishWork(left: Float64Array, right: Float64Array, gain: number, rate: number): Work<Stereo> {
  yield* large(left.length);
  const l = new Float32Array(left.length);
  yield GRAIN;
  yield* large(right.length);
  const r = new Float32Array(right.length);
  yield GRAIN;
  for (let g0 = 0; g0 < l.length; g0 += GRAIN) {
    const g1 = Math.min(l.length, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      l[i] = knee((left[i] as number) * gain);
    }
    yield g1 - g0;
  }
  for (let g0 = 0; g0 < r.length; g0 += GRAIN) {
    const g1 = Math.min(r.length, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      r[i] = knee((right[i] as number) * gain);
    }
    yield g1 - g0;
  }
  return { left: l, right: r, sampleRate: rate };
}
