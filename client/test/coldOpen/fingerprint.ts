/**
 * A portable fingerprint of a rendered sound, for pinning what the cold open's instruments sound like.
 *
 * The instruments are pure arithmetic, but they use `Math.sin`, `exp`, `pow`, `tanh` and the like, which the language leaves free to
 * round differently on another CPU or another build of the engine. A hash of the samples would then fail on a machine that is not the
 * one the pin was made on, though the sound is the same. So what is pinned is a fingerprint, compared within a tolerance: the length in
 * samples, and for each channel the peak, the RMS, and the RMS of each of `WINDOWS` equal windows across the render (the sound's
 * level, shape and balance over time). A change to any voice, note, filter, gain, seed or the reverb moves a window by far more than
 * the tolerance; rounding does not.
 *
 * The pins are JSON files beside the tests (`pins/`), written by the tests' own code when `UPDATE_SOUND_PINS=1` is set
 * (`UPDATE_SOUND_PINS=1 npx vitest run test/coldOpen/motifVoice.test.ts test/coldOpen/sound/pins.test.ts`) and compared otherwise. Numbers
 * are stored as `Number(x.toPrecision(12))`: twelve significant digits is far finer than the tolerance (and than float32, whose samples
 * carry about seven), so the stored value is the measured one for every purpose here, yet short enough to read in a diff.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The windows each channel's RMS is taken over, equal in length across the render. */
export const WINDOWS = 64;

/**
 * The tolerance, as `FINGERPRINT_RELATIVE` times the pinned render's own overall RMS, plus `FINGERPRINT_ABSOLUTE`.
 * Rounding in the transcendental functions differs across machines by the order of 1e-15 (relative) per operation; the instruments' paths
 * are linear filters, sums and a soft ceiling, which do not magnify it, so it stays near 1e-12 of the level or far under, nine orders of
 * magnitude below `FINGERPRINT_RELATIVE`. Any change to a sound's numbers moves some window by far more than that. The absolute part
 * only keeps a render of exact silence (RMS 0) from needing an exact match of tiny numbers.
 */
export const FINGERPRINT_RELATIVE = 1e-6;
export const FINGERPRINT_ABSOLUTE = 1e-9;

export type ChannelPrint = { peak: number; rms: number; windows: number[] };
export type Fingerprint = { length: number; left: ChannelPrint; right: ChannelPrint };
export type StereoLike = { readonly left: Float32Array; readonly right: Float32Array };

const stored = (x: number): number => Number(x.toPrecision(12));

function channelPrint(ch: Float32Array): ChannelPrint {
  const n = ch.length;
  let peak = 0, all = 0;
  const windows: number[] = [];
  for (let k = 0; k < WINDOWS; k++) {
    const from = Math.floor((k * n) / WINDOWS), to = Math.floor(((k + 1) * n) / WINDOWS);
    let sum = 0;
    for (let i = from; i < to; i++) {
      const v = ch[i] as number;
      sum += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    all += sum;
    windows.push(stored(Math.sqrt(sum / Math.max(to - from, 1))));
  }
  return { peak: stored(peak), rms: stored(Math.sqrt(all / Math.max(n, 1))), windows };
}

/** The fingerprint of a render. */
export const fingerprintOf = (s: StereoLike): Fingerprint => {
  if (s.left.length !== s.right.length) throw new Error("the channels differ in length");
  return { length: s.left.length, left: channelPrint(s.left), right: channelPrint(s.right) };
};

/** The most a number of `expected` may differ: `FINGERPRINT_RELATIVE` of its overall RMS (both channels), plus `FINGERPRINT_ABSOLUTE`. */
export const toleranceOf = (expected: Fingerprint): number =>
  FINGERPRINT_RELATIVE * Math.sqrt((expected.left.rms ** 2 + expected.right.rms ** 2) / 2) + FINGERPRINT_ABSOLUTE;

/** Where `actual` departs from `expected`: empty when they match (the length exactly, every other number within the tolerance). */
export function differences(expected: Fingerprint, actual: Fingerprint): string[] {
  if (actual.length !== expected.length) return [`length ${actual.length} samples, pinned ${expected.length}`];
  const tol = toleranceOf(expected), out: string[] = [];
  for (const side of ["left", "right"] as const) {
    const e = expected[side], a = actual[side];
    const check = (what: string, x: number, y: number): void => {
      if (!(Math.abs(x - y) <= tol)) out.push(`${side} ${what} ${x}, pinned ${y} (off by ${Math.abs(x - y)}, tolerance ${tol})`);
    };
    check("peak", a.peak, e.peak);
    check("rms", a.rms, e.rms);
    for (let k = 0; k < WINDOWS; k++) check(`window ${k}`, a.windows[k] as number, e.windows[k] as number);
  }
  return out;
}

export const matches = (expected: Fingerprint, actual: Fingerprint): boolean => differences(expected, actual).length === 0;

/** True when the pins are to be written, not compared. */
export const updating = (): boolean => process.env["UPDATE_SOUND_PINS"] === "1";

const PINS_DIR = join(dirname(fileURLToPath(import.meta.url)), "pins");

/**
 * The pins of one file under `pins/`. `check(key, render)` compares the render's fingerprint with the pinned one (a missing pin is a
 * failure that says how to write it), or, with `UPDATE_SOUND_PINS=1`, writes it.
 */
export function pinsOf(file: string): { check(key: string, s: StereoLike): string[] } {
  const path = join(PINS_DIR, file);
  const read = (): Record<string, Fingerprint> => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, Fingerprint>) : {});
  return {
    check(key, s) {
      const actual = fingerprintOf(s);
      if (updating()) {
        const all = read();
        all[key] = actual;
        mkdirSync(PINS_DIR, { recursive: true });
        writeFileSync(path, `${JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`);
        return [];
      }
      const pinned = read()[key];
      if (!pinned) return [`no pin for "${key}" in test/coldOpen/pins/${file}: write it with UPDATE_SOUND_PINS=1 npx vitest run <this test file>, and look at the diff`];
      return differences(pinned, actual).map((d) => `${key}: ${d}`);
    },
  };
}
