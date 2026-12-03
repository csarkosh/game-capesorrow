/**
 * The street's echo for the footsteps: a slap-back from the facades on both sides of a narrow street, as a handful of discrete early
 * reflections between `ECHO_FIRST` and `ECHO_LAST` seconds after the sound, each darker than the last (a low-pass at the tap's `dark`
 * Hz: wet stone and brick give back less of the highs, and the further reflections have bounced more often). No diffuse tail:
 * the street is short and open to the sky, and the rain covers the rest.
 *
 * The taps (`TAPS`) are the facades of a street about 20 m wide heard from a little off its middle: the near facade (8 m, 47 ms) on the
 * left, the far one (11.7 m, 68 ms) on the right, then the flutter between them, each heard mostly from its own side.
 *
 * It is given two ways, the same reflections either way:
 *   - `streetEchoIR(rate)`: the reflections alone as a stereo impulse response of a mono input (the steps' mid, (L + R) / 2), for the
 *     scene to play the dry steps through a convolver on a send whose gain the lull takes to nothing (so the echo of a step already sounding dies with it, and the dry steps are rendered
 *     once);
 *   - `streetEcho(dry)`: a dry sound with its reflections added, computed tap by tap (cheap at any length), for renders made offline.
 * Why both: a convolver is the scene's cheapest way to play every step through one echo and lose it in the lull without re-rendering
 * anything, and offline a sum of six filtered delays is far cheaper than a convolution over two minutes of steps.
 */
import { GRAIN, fadeTail, finishWork, lowPass, tick, whole, type Stereo, type Work } from "./dsp.js";

/** A reflection: its delay (s), its level against the dry sound, the side it comes from (-1 left, 1 right), and how dark it is (Hz). */
type Tap = { readonly time: number; readonly level: number; readonly side: -1 | 1; readonly dark: number };

/** The facades' reflections, first to last. */
export const TAPS: readonly Tap[] = [
  { time: 0.047, level: 0.36, side: -1, dark: 5000 },
  { time: 0.068, level: 0.3, side: 1, dark: 4200 },
  { time: 0.106, level: 0.2, side: -1, dark: 3500 },
  { time: 0.129, level: 0.15, side: 1, dark: 2800 },
  { time: 0.153, level: 0.1, side: -1, dark: 2300 },
  { time: 0.176, level: 0.07, side: 1, dark: 1800 },
];
/** The first and last reflections, seconds. */
export const ECHO_FIRST = (TAPS[0] as Tap).time, ECHO_LAST = (TAPS[TAPS.length - 1] as Tap).time;
/** How much longer a sound is with its echo, and the impulse response's length, seconds. */
export const ECHO_TAIL = 0.25;
/** The darkening low-pass's Q (gentler than a Butterworth's knee). */
const DARK_Q = 0.6;
/** A reflection's level on its own side and on the other. */
const NEAR_SIDE = 0.92, FAR_SIDE = 0.38;
/** The fade to exact silence at the end of the tail, seconds. */
const END_FADE = 0.01;

/** One tap's reflection of a channel, added into `out` (a low-pass at the tap's `dark` after the delay). */
function* addTap(src: Float32Array, out: Float64Array, tap: Tap, gain: number, rate: number): Work<void> {
  const d = Math.round(tap.time * rate);
  const lp = lowPass(tap.dark, DARK_Q, rate);
  for (let g0 = d; g0 < out.length; g0 += GRAIN) {
    const g1 = Math.min(out.length, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      out[i] = (out[i] as number) + gain * tick(lp, i - d < src.length ? (src[i - d] as number) : 0);
    }
    yield g1 - g0;
  }
}

/** The reflections of a sound's mid ((L + R) / 2): each tap to both sides, louder on its own. */
function* reflect(mid: Float32Array, n: number, rate: number): Work<{ l: Float64Array; r: Float64Array }> {
  const l = new Float64Array(n), r = new Float64Array(n);
  for (const tap of TAPS) {
    yield* addTap(mid, tap.side < 0 ? l : r, tap, tap.level * NEAR_SIDE, rate);
    yield* addTap(mid, tap.side < 0 ? r : l, tap, tap.level * FAR_SIDE, rate);
  }
  return { l, r };
}

/** The reflections alone, as a stereo impulse response `ECHO_TAIL` long: a unit impulse at the mid, reflected to each side. */
export function streetEchoIR(rate: number): Stereo {
  return whole(echoIRWork(rate));
}

/** `streetEchoIR` as work, a grain at a time. */
export function* echoIRWork(rate: number): Work<Stereo> {
  const n = Math.round(ECHO_TAIL * rate);
  const impulse = new Float32Array(1);
  impulse[0] = 1;
  const { l, r } = yield* reflect(impulse, n, rate);
  fadeTail(l, Math.round(END_FADE * rate));
  fadeTail(r, Math.round(END_FADE * rate));
  return yield* finishWork(l, r, 1, rate);
}

/** A dry sound with the street's reflections added: `ECHO_TAIL` longer, ending in exact silence. */
export function streetEcho(dry: Stereo): Stereo {
  return whole(echoWork(dry));
}

/** `streetEcho` as work, a grain at a time. */
export function* echoWork(dry: Stereo): Work<Stereo> {
  const rate = dry.sampleRate;
  const n = dry.left.length + Math.round(ECHO_TAIL * rate);
  const mid = new Float32Array(dry.left.length);
  for (let i = 0; i < mid.length; i++) mid[i] = 0.5 * ((dry.left[i] as number) + (dry.right[i] as number));
  const { l, r } = yield* reflect(mid, n, rate);
  for (let i = 0; i < dry.left.length; i++) {
    l[i] = (l[i] as number) + (dry.left[i] as number);
    r[i] = (r[i] as number) + (dry.right[i] as number);
  }
  fadeTail(l, Math.round(END_FADE * rate));
  fadeTail(r, Math.round(END_FADE * rate));
  return yield* finishWork(l, r, 1, rate);
}
