/**
 * A render made a slice a frame, so that rendering never holds one: the scene's own sounds (`coldSound.ts`), the motif's variants
 * (`motifSound.ts`) and the card's music (`coldPageAudio.ts`) are each work a grain at a time (`Work`, `sound/dsp.ts`), run by the scene's
 * render queue (`coldQueue.ts`) one slice a frame.
 *
 * - **A slice** (`slices`, `step`) runs grains until the next would take it past `SLICE_MS` by the page's clock (`performance.now()`): the
 *   next grain is taken to cost the most of the dearest grain so far in the slice and of `GRAIN` samples at the slice's rate so far. Only
 *   the clock stops it: a fast machine does more in a slice. A slice runs one grain at least, so that every slice moves the work on.
 * - **A large array** (`FRESH`, `large`): a step that makes or copies one is run first in a slice of its own, never after a slice's
 *   budget is spent, since its cost is not known ahead. An AudioBuffer is made and each ear copied into it so (`bufferWork`).
 * - **The samples** are those of the whole render (`whole`, which runs the same work to its end at once), however it is sliced: a grain
 *   only stops the arithmetic between two samples and starts it again where it stopped.
 *
 * The clock is the page's; a test hands it one of its own (`useSliceClock`), told of the samples of each grain, which it may charge for.
 */
import { FRESH, GRAIN, large, type Stereo, type Work } from "./sound/dsp.js";

/** The longest a slice may run, by the page's clock (ms). */
export const SLICE_MS = 4;

/** The clock a slice is timed by: the time now (ms), and the samples of a grain just rendered (which the page's clock has no use for). */
export type SliceClock = { now(): number; charge(samples: number): void };

/** The page's own clock. */
export const PAGE_CLOCK: SliceClock = { now: () => performance.now(), charge: () => undefined };

let clock: SliceClock = PAGE_CLOCK;

/** The clock slices are timed by from now on: a test's, or the page's again (null). */
export function useSliceClock(c: SliceClock | null): void {
  clock = c ?? PAGE_CLOCK;
}

export type Slices<T> = {
  /** Runs one slice; true once the whole is rendered. */
  step(): boolean;
  /** What the work made, once it is done. */
  result(): T;
};

/** A piece of work, to be run a slice at a time. */
export function slices<T>(work: Work<T>): Slices<T> {
  let out: { value: T } | null = null;
  return {
    step() {
      if (out !== null) return true;
      const start = clock.now();
      let last = start, samples = 0, dearest = 0;
      for (;;) {
        const next = work.next();
        if (next.done === true) {
          out = { value: next.value };
          return true;
        }
        if (next.value === FRESH) {
          // A large array next: in a slice of its own, unless this one has done nothing yet.
          if (samples > 0) return false;
          continue;
        }
        clock.charge(next.value);
        samples += next.value;
        const now = clock.now();
        dearest = Math.max(dearest, now - last);
        last = now;
        const spent = now - start;
        const ahead = Math.max(dearest, samples > 0 ? (spent / samples) * GRAIN : 0);
        if (spent + ahead > SLICE_MS) return false;
      }
    },
    result() {
      if (out === null) throw new Error("the render is not done yet");
      return out.value;
    },
  };
}

/** A render as an AudioBuffer at its own rate: made, then each ear copied into it, each a grain (a large one first in a slice of its own). */
export function* bufferWork(ctx: BaseAudioContext, s: Stereo): Work<AudioBuffer> {
  yield* large(s.left.length);
  const b = ctx.createBuffer(2, s.left.length, s.sampleRate);
  yield GRAIN;
  yield* large(s.left.length);
  b.copyToChannel(s.left, 0);
  yield GRAIN;
  yield* large(s.right.length);
  b.copyToChannel(s.right, 1);
  return b;
}
