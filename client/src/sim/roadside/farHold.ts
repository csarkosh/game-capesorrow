/**
 * Holding the far windows (`farWalk.ts`) before anything samples them. The rule every thread keeps (the page, the engine's prep worker, each world worker, and every peer of a party): **a far window is held before the first sample that
 * falls inside its range of z** (a window holds nothing out of its own `[w * FAR_LENGTH, (w + 1) * FAR_LENGTH)`: a stop stands at least `FAR_EDGE`, 512 m, from either edge and what a stop lays on the ground reaches under 200 m from it, a sign ahead
 * stands 402 m from its mouth, so no stop's ground, signs or furniture exclusions are read in a window other than its own), and holds the same data as every other thread (a pure function of `(seed, w)`). A sample never makes a table,
 * never allocates and never answers differently on two threads: a thread that would sample a far window it does not hold is a bug that shows as a seam in the terrain or a desync (`farMissed` in `lookup.ts` counts each such ask).
 *
 * **Ensure at the entry points, never in a sample.** `ensureFarFor` (and `ensureFarAsk`, which takes the span in a register, for what runs every tick) makes and holds, here and now, every far window that meets a span of z which is not held:
 * the walk is about 0.1 to 0.2 s. A world worker calls it at the head of each job for the job's span of z and its reach; the page calls it for each body before the tick steps it and for the camera's place, where it is the **late fallback**
 * (the windows come to the page ahead of the bodies, made by a worker and sent, `client/src/farKeep.ts`; each window the page has to walk itself instead is counted, `farCounts().walked`). A thread with no workers (a test, a browser
 * without them) is correct through the ensure alone.
 *
 * `adoptFar` holds a window from a table another thread made (a structured clone), and `dropFar` lets one go: both count. Nothing here reads the clock or a worker: the policy of when to ask for a window, adopt or drop one is the page's.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { FAR_LENGTH, farWindowEmpty } from "./farLattice.js";
import { adoptFarWindow, dropFarWindow, farHeld, holdFarWindow } from "./farWalk.js";

/** How far from a place the terrain's rings sample around a camera or a start, metres: the outermost of the seven rings, at the low tier's spacing (128 cells of 64 m is 8,192 m wide, half of it either way, doubled at the low tier, and a margin). What a thread that makes rings or a scene holds the far windows for. */
export const SPAN_RINGS = 8448;

/** The span of z `ensureFarAsk` makes sure of, written by the caller first (a fraction is not handed to a call that is not folded into its caller). */
export const FAR_ASK = new Float64Array(2);

/** The most windows one ensure makes sure of (a span wider than this is a caller's mistake, not a drive: it holds the first of them). */
const SPAN_MOST = 16;

/** What this thread has done with far windows since it began: walked here, adopted from a table sent, let go. */
const COUNT = new Float64Array(3);
const WALKED = 0;
const ADOPTED = 1;
const DROPPED = 2;

/** The counts, for a debug hook or a test (an object: not for a frame). */
export function farCounts(): { walked: number; adopted: number; dropped: number } {
  return { walked: COUNT[WALKED] as number, adopted: COUNT[ADOPTED] as number, dropped: COUNT[DROPPED] as number };
}

/** Makes the counts zero again (a test). */
export function resetFarCounts(): void {
  COUNT.fill(0);
}

/** How many far windows this thread has walked itself because an ensure found them not held: on the page, the late fallback. */
export function farWalked(): number {
  return COUNT[WALKED] as number;
}

/**
 * Makes sure this thread holds every far window of `seed` that meets the span `FAR_ASK[0]` to `FAR_ASK[1]` (z, metres), walking any it does not. Answers whether it walked any. Makes nothing, and allocates nothing, where all are held.
 */
export function ensureFarAsk(seed: number): boolean {
  const a = Math.floor((FAR_ASK[0] as number) / FAR_LENGTH);
  const b = Math.floor((FAR_ASK[1] as number) / FAR_LENGTH);
  // A span that is not a span (NaN, or wider than a drive can mean) is left alone rather than looped over.
  if (!(b - a >= 0) || b - a >= SPAN_MOST) return false;
  let made = false;
  for (let w = a; w <= b; w++) {
    if (farWindowEmpty(w) || farHeld(seed, w)) continue;
    holdFarWindow(seed, w);
    COUNT[WALKED] = (COUNT[WALKED] as number) + 1;
    made = true;
  }
  return made;
}

/** `ensureFarAsk` for a caller that is not on a hot road: the span as arguments. Answers how many windows it walked. */
export function ensureFarFor(seed: number, zLo: number, zHi: number): number {
  const before = COUNT[WALKED] as number;
  FAR_ASK[0] = zLo;
  FAR_ASK[1] = zHi;
  ensureFarAsk(seed);
  return (COUNT[WALKED] as number) - before;
}

/** Holds far window `w` from a table another thread made (`adoptFarWindow`): answers whether it was taken (not where it is held already, meets the home stretch or is not whole). */
export function adoptFar(seed: number, w: number, table: unknown, lattice: unknown): boolean {
  if (farHeld(seed, w)) return false;
  if (adoptFarWindow(seed, w, table, lattice) === null) return false;
  COUNT[ADOPTED] = (COUNT[ADOPTED] as number) + 1;
  return true;
}

/** Lets far window `w` go (`dropFarWindow`), and counts it where this thread held it. */
export function dropFar(seed: number, w: number): boolean {
  const gone = dropFarWindow(seed, w);
  if (gone) COUNT[DROPPED] = (COUNT[DROPPED] as number) + 1;
  return gone;
}
