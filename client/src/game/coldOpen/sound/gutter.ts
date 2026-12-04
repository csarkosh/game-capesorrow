/**
 * A gutter running in the rain, as plain arithmetic: a loop of `GUTTER_LOOP` seconds of water down a downpipe and along a gutter, the same
 * samples every time for the same seed. Placed near the start of the walk, and left behind.
 *
 * Three layers:
 *   - **the bubbles**: dense small bubbles, `BUBBLES` a second on average, each a ringing note that rises as it dies (a bubble's
 *     Minnaert note, 3.26 kHz over its radius in mm: radii from `RADIUS_MIN` to `RADIUS_MAX` mm, 0.8 to 2.7 kHz; rising by `CHIRP` of
 *     itself over its life; dying in 2 to 8 ms by its size); their rate swells and eases with the water's slow gushes (`GUSH`);
 *   - **the trickle**: a steady wash of noise in two broad bands (`TRICKLE`), the sheet of water over the gutter's lip;
 *   - **the downpipe**: a hollow note of the pipe, noise rung at `PIPE_HZ` and its octave, and now and then a glug (`GLUGS` a second: a big
 *     bubble at 270 to 540 Hz, dying in 20 to 40 ms) as water gulps down it.
 * Every slow change is a sum of sines with a whole number of cycles in the loop, so the loop's end is in the same state as its start; the
 * render runs `OVERHANG` past the end and is laid over its head (`loopSeam`), so it loops without a click or a dip.
 *
 * Mono-compatible: the trickle and the pipe are in the middle and each bubble is placed within `BUBBLE_SPREAD` of it by level alone (no
 * delay between the sides), so the sum loses nothing to cancellation; the bubbles' scatter gives it a little width.
 */
import { GRAIN, large, bandPass, capHz, finishWork, loopSeamWork, mixSeed, panGains, resonator, ring, seeded, tick, whole, type Biquad, type Stereo, type Work } from "./dsp.js";

/** The loop, seconds. */
export const GUTTER_LOOP = 10;
/** Bubbles a second on average, their radii (mm), how far each rises (of its note) over its life, and how far from the middle they are heard. */
const BUBBLES = 420, RADIUS_MIN = 1.2, RADIUS_MAX = 4, CHIRP = 0.15, BUBBLE_SPREAD = 0.35;
/** A bubble's note (Hz) by its radius (mm), its decay (s) at the smallest and the largest radius, its level. */
const MINNAERT = 3260, DECAY_SMALL = 0.002, DECAY_LARGE = 0.008, BUBBLE_LEVEL = 0.22;
/** The gushes: cycles in the loop, depth, for the bubbles' rate and the trickle's level. */
const GUSH: readonly [number, number][] = [[2, 0.35], [5, 0.2], [13, 0.1]];
/** The trickle's bands: centre (Hz), Q, level. */
const TRICKLE: readonly [number, number, number][] = [[900, 0.8, 0.1], [2300, 1, 0.07]];
/** The downpipe's hollow note and its octave (Hz), how long they ring (s), their level; the glugs a second, their notes (Hz), decay (s) and level. */
const PIPE_HZ = 180, PIPE_RING = 0.08, PIPE_LEVEL = 0.006, GLUGS = 1.6, GLUG_LOW_HZ = 270, GLUG_HIGH_HZ = 540, GLUG_DECAY = 0.03, GLUG_LEVEL = 0.12;
/** A bubble is rung for this many of its decays (to -43 dB), its note retuned every so often (s). */
const BUBBLE_SPAN = 5, RETUNE_S = 0.00033;
/** A bubble's onset, seconds. */
const ONSET = 0.00017;
/** The render runs this far past the loop and is laid over its head, seconds. */
const OVERHANG = 0.3;
/** The whole, of full scale. */
const GAIN = 0.5;
const GUTTER_SEED = 0x6077_e2a1;
/** A grain of the bubbles' draws. */
const DRAW_GRAIN = GRAIN / 4;

/** The water's slow swell at `t` seconds, about 1, periodic over the loop. */
function gush(t: number, phases: readonly number[]): number {
  let g = 1;
  for (let k = 0; k < GUSH.length; k++) {
    const [cycles, depth] = GUSH[k] as [number, number];
    g += depth * Math.sin((2 * Math.PI * cycles * t) / GUTTER_LOOP + (phases[k] as number));
  }
  return g;
}

/** A bubble: when (s), its note's step a sample at the start (radians), its decay (s), its level into each side. */
type Bubble = { at: number; f: number; decay: number; l: number; r: number };

/** The gutter's loop at a rate, from a seed. */
export function renderGutter(rate: number, seed = 0): Stereo {
  return whole(gutterWork(rate, seed));
}

/** The gutter as work, a grain at a time. */
export function* gutterWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(GUTTER_LOOP * rate);
  const total = n + Math.round(OVERHANG * rate);
  const rand = seeded(mixSeed(GUTTER_SEED, seed));
  const phases = GUSH.map(() => 2 * Math.PI * rand());
  const phases2 = GUSH.map(() => 2 * Math.PI * rand());

  // The bubbles and glugs, drawn as a Poisson stream whose rate follows the gushes (by thinning against the highest rate).
  const bubbles: Bubble[] = [];
  const most = BUBBLES * 1.7;
  for (let t = 0, k = 1; ; k++) {
    // The draws a grain at a time, a draw counting as four samples.
    if (k % DRAW_GRAIN === 0) yield GRAIN;
    t += -Math.log(1 - rand()) / most;
    if (t * rate >= total) break;
    const keep = rand() < (BUBBLES * gush(t % GUTTER_LOOP, phases)) / most;
    const radius = RADIUS_MIN * (RADIUS_MAX / RADIUS_MIN) ** rand();
    const level = BUBBLE_LEVEL * (radius / RADIUS_MAX) ** 0.6 * (0.3 + 0.7 * rand());
    const [l, r] = panGains(BUBBLE_SPREAD * (2 * rand() - 1));
    if (!keep) continue;
    const size = (radius - RADIUS_MIN) / (RADIUS_MAX - RADIUS_MIN);
    bubbles.push({ at: t, f: capHz(MINNAERT / radius, rate), decay: DECAY_SMALL + (DECAY_LARGE - DECAY_SMALL) * size, l: l * level, r: r * level });
  }
  for (let t = 0, k = 1; ; k++) {
    if (k % DRAW_GRAIN === 0) yield GRAIN;
    t += -Math.log(1 - rand()) / GLUGS;
    if (t * rate >= total) break;
    const f = GLUG_LOW_HZ * (GLUG_HIGH_HZ / GLUG_LOW_HZ) ** rand();
    const level = GLUG_LEVEL * (0.4 + 0.6 * rand());
    bubbles.push({ at: t, f, decay: GLUG_DECAY * (0.7 + 0.6 * rand()), l: level * Math.SQRT1_2, r: level * Math.SQRT1_2 });
  }

  const retune = Math.max(1, Math.round(RETUNE_S * rate)), onset = Math.max(1, Math.round(ONSET * rate));
  yield GRAIN;
  yield* large(total);
  const left = new Float64Array(total);
  yield GRAIN;
  yield* large(total);
  const right = new Float64Array(total);
  yield GRAIN;
  // Each bubble rung into its place: a note rising by `CHIRP` of itself as it dies, turned a sample at a time as a phasor whose step is
  // retuned every `RETUNE_S` seconds (so the rise is smooth and costs two sines a stretch, not one a sample).
  let rung = 0;
  for (const b of bubbles) {
    const start = Math.round(b.at * rate), len = Math.min(total - start, Math.ceil(BUBBLE_SPAN * b.decay * rate));
    // The phasor's turn carries the decay (its step is k (cos w, sin w)), so the envelope costs nothing a sample.
    const k = Math.exp(-1 / (b.decay * rate)), kStretch = k ** retune;
    let x = 1, y = 0, c = 1, sn = 0, env = 1;
    const bl = b.l, br = b.r;
    for (let g0 = 0; g0 < len; g0 += GRAIN) {
      const g1 = Math.min(len, g0 + GRAIN);
      for (let i = g0; i < g1; i++) {
        if (i % retune === 0) {
          const w = (2 * Math.PI * capHz(b.f * (1 + CHIRP * (1 - env)), rate)) / rate;
          c = k * Math.cos(w);
          sn = k * Math.sin(w);
          env *= kStretch;
        }
        const nx = x * c - y * sn;
        y = x * sn + y * c;
        x = nx;
        const v = i < onset ? (y * i) / onset : y;
        left[start + i] = (left[start + i] as number) + v * bl;
        right[start + i] = (right[start + i] as number) + v * br;
      }
      // The bubbles a grain at a time, however short each is.
      rung += g1 - g0;
      if (rung >= GRAIN) {
        yield GRAIN;
        rung -= GRAIN;
      }
    }
  }
  // The trickle and the pipe's hollow, in the middle.
  const [low, high] = TRICKLE.map(([f, q]) => bandPass(f, q, rate)) as [Biquad, Biquad];
  const lowLevel = (TRICKLE[0] as [number, number, number])[2], highLevel = (TRICKLE[1] as [number, number, number])[2];
  const pipe = [resonator(PIPE_HZ, PIPE_RING, 1, rate), resonator(2 * PIPE_HZ, PIPE_RING, 0.6, rate)];
  // A resonator rings white noise of one draw a sample louder the higher the rate (by its root): held to the same loudness at any rate.
  const pipeIn = PIPE_LEVEL * Math.sqrt(48_000 / rate);
  let swell = 1;
  for (let g0 = 0; g0 < total; g0 += GRAIN) {
    const g1 = Math.min(total, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      // The swell is slow: worked out once every `RETUNE_S` seconds.
      if (i % retune === 0) swell = gush((i < n ? i : i - n) / rate, phases2);
      const x = 2 * rand() - 1;
      let m = (lowLevel * tick(low, x) + highLevel * tick(high, x)) * swell;
      m += ring(pipe[0]!, x * pipeIn) + ring(pipe[1]!, x * pipeIn);
      left[i] = (left[i] as number) + m;
      right[i] = (right[i] as number) + m;
    }
    yield g1 - g0;
  }
  const l = yield* loopSeamWork(left, n), r = yield* loopSeamWork(right, n);
  return yield* finishWork(l, r, GAIN, rate);
}
