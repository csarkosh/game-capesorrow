/**
 * Where each valley's road inland begins, for the car's surface and the streamed cells that draw it (`game/town/inlandRoadCells.ts`): the engine grades a road inland for every valley of the coast (`inlandRoadAt`), starting at
 * the highway's bridge end on the valley's bank, and the world is endless, so nothing here is a table over all valleys: a valley's start is read from the engine when first asked and kept by seed and valley, and a question about a place
 * is answered by arithmetic on z (the valley whose cell holds it).
 *
 * - `INLAND_FAR`: the engine's valley ground is not asked past this x (it can throw far inland), so there the road is neither paved nor drawn.
 * - `roadStartX(seed, k)`: world x where valley `k`'s road begins (the span's end on the road's bank), or Infinity where the valley has none.
 * - `roadStartOf(seed, k)`: its start's x and z and its side, for the cells' first line.
 *
 * - `onValleyRoad(seed, x, z)`: whether a world point is on the bed of the road inland of any valley (within `ROAD_BED_HALF` of its centre), for the car's surface (`CAR_SURFACE_RULE` 4).
 *
 * Simulation code: `+ - * /`, `abs`, `floor`, `min`, `max`, `sqrt` only, and the cache is only a lookup.
 */
import { bridgeSpanFor, inlandRoadAt, inlandRoadFrameAt, inlandRoadValley } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";

/** How far inland (world x, metres) the roads inland are paved and drawn: the engine's valley ground is not asked past it. */
export const INLAND_FAR = 200000;

const abs = Math.abs;
const floor = Math.floor;
const max = Math.max;
const min = Math.min;
const sqrt = Math.sqrt;

/** Where a valley's road begins: x, z, and which bank (`side` 1 is the span's end `zB`). */
export type RoadStart = { readonly x: number; readonly z: number; readonly side: number };

/** The starts made, by seed and valley (`seed * 65536 + k`): looked up by key, never walked. A valley with no road is null. */
const STARTS = new Map<number, RoadStart | null>();
/** The starts' x, by the same key, for the car's question (a number, so that a lookup makes no object). */
const START_X = new Map<number, number>();

/** The start of valley `k`'s road inland, or null where the valley has no span or no road. Made on first asking and kept. */
export function roadStartOf(seed: number, k: number): RoadStart | null {
  const key = seed * 65536 + k;
  let made = STARTS.get(key);
  if (made === undefined) {
    made = null;
    const span = bridgeSpanFor(seed, k);
    if (span !== null) {
      // The road exists from its start on, and its start is at one end of the span or the other: at the larger of the two x it is always there.
      const r = inlandRoadAt(seed, k, max(span.xA, span.xB));
      if (r !== null) made = { x: r.startX, z: r.startZ, side: r.side };
    }
    STARTS.set(key, made);
    START_X.set(key, made === null ? Infinity : made.x);
  }
  return made;
}

/** World x where valley `k`'s road begins, or Infinity where it has none. */
export function roadStartX(seed: number, k: number): number {
  const key = seed * 65536 + k;
  const x = START_X.get(key);
  if (x !== undefined) return x;
  roadStartOf(seed, k);
  return START_X.get(key) as number;
}

/** The length along x of a bucket of the bounds table, metres. */
const BUCKET = 64;
/** How far apart the road's centre is sampled inside a bucket for its bounds, metres, and the slack added to them for what lies between samples. */
const BOUND_STEP = 8;
const BOUND_SLACK = 1;

/** Each valley's table of bounds, by seed and valley: for each bucket from the road's start, the lowest and highest z the bed's edge reaches (two numbers), NaN where not yet made. Looked up by key, never walked. */
const BOUNDS = new Map<number, Float64Array>();

/** The valley asked of last (seed, valley, the road's start x: Infinity where it has none) and its table. */
const HELD = new Float64Array(3).fill(NaN);
const NO_TABLE = new Float64Array(0);
let held: Float64Array = NO_TABLE;

function boundsOf(seed: number, k: number, start: number): Float64Array {
  const key = seed * 65536 + k;
  let t = BOUNDS.get(key);
  if (t === undefined) {
    t = new Float64Array(2 * (floor((INLAND_FAR - start) / BUCKET) + 2)).fill(NaN);
    BOUNDS.set(key, t);
  }
  return t;
}

/** Fills bucket `i` of a valley's table: the z the bed reaches over it, from the road's centre at every `BOUND_STEP` m and the longest slope's length, with a metre of slack. */
function fillBounds(t: Float64Array, seed: number, k: number, start: number, i: number): void {
  let lo = Infinity;
  let hi = -Infinity;
  let len = 1;
  for (let j = 0; j <= BUCKET / BOUND_STEP; j++) {
    const r = inlandRoadAt(seed, k, start + i * BUCKET + j * BOUND_STEP);
    if (r === null) continue;
    lo = min(lo, r.centreZ);
    hi = max(hi, r.centreZ);
    len = max(len, sqrt(1 + r.centreDz * r.centreDz));
  }
  // The bed's edge is `ROAD_BED_HALF * len` from the centre along z, the slope's length taken a little over the greatest of the samples' (it changes little in 8 m).
  const pad = (ROAD_BED_HALF * len * 1.05) + BOUND_SLACK;
  t[2 * i] = lo - pad;
  t[2 * i + 1] = hi + pad;
}

/**
 * Whether (x, z) is on the bed of the road inland of the valley nearest z: past the road's start (the engine is not asked before it: the highway, the town's side and the open coast), before `INLAND_FAR`, and within `ROAD_BED_HALF`
 * of its centre line, measured across it. A table of bounds by valley and bucket of x (made when first asked) answers a place that is plainly off the bed with comparisons alone, and only a place within a few metres of it asks the engine.
 */
export function onValleyRoad(seed: number, x: number, z: number): boolean {
  if (!(x < INLAND_FAR)) return false;
  const k = inlandRoadValley(seed, z);
  // The valley asked of last, its start and its table: held in a register, so that the common ask (the same valley as the last) looks nothing up and makes nothing.
  if (HELD[0] !== seed || HELD[1] !== k) {
    HELD[0] = seed;
    HELD[1] = k;
    HELD[2] = roadStartX(seed, k);
    held = HELD[2] === Infinity ? NO_TABLE : boundsOf(seed, k, HELD[2] as number);
  }
  const start = HELD[2] as number;
  if (x < start) return false;
  const t = held;
  const i = floor((x - start) / BUCKET);
  if (t[2 * i] !== t[2 * i]) fillBounds(t, seed, k, start, i);
  if (z < (t[2 * i] as number) || z > (t[2 * i + 1] as number)) return false;
  const f = inlandRoadFrameAt(seed, x, z);
  return f !== null && abs(f.u) <= ROAD_BED_HALF;
}
