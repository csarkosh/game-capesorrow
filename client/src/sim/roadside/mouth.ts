/**
 * Where a pull-off's drive meets the road, for what must keep clear of it: the mouth of each land-side pull-off of the held table (the table's station moved along the pad by the least of 0, 2, ... 12 m that keeps
 * `MOUTH_POLE_CLEAR` of every pole of the power line: the one rule `pad.ts` lays the drive by) and the stretch of z about it that the highway's roadside furniture (`sim/furniture/`) leaves empty on the pull-off's side:
 * the apron's half width at the road and `MOUTH_MARGIN` more.
 *
 * Read held-only: a thread that holds no table has no span (`mouthSpans` answers null) and nothing is made. `stopsEpoch` says whether the thread holds the table, so that a slot of furniture laid before it was held can be laid
 * again (the car's pool keeps what it lays).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { ASK, homeWindow, windowFor, type StopWindow } from "./windows.js";
import { WAY_STRIDE, W_CZ } from "./stair.js";
import { APRON_ROAD_HALF, BEACH, CROSS_HALF, GAS, LOT_KIND_MASK } from "./tunables.js";

import { MOUTH_MARGIN, MOUTH_POLE_CLEAR, MOUTH_SHIFT_MOST, gasMouths, mouthFor } from "./mouthFor.js";
export { MOUTH_MARGIN, MOUTH_POLE_CLEAR, MOUTH_SHIFT_MOST, gasMouths, mouthFor };

/**
 * The spans of a window's pull-offs, as triples (low z, high z, side: +1 land, -1 sea), in the table's order of z: made once for the window and held by it.
 */
export function mouthSpansOfWindow(w: StopWindow): Float64Array {
  let s = w.spans;
  if (s === null) {
    const seed = w.seed;
    const t = w.table;
    const list: number[] = [];
    for (let i = 0; i < t.n; i++) {
      if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 0) continue;
      // A gas station has one mouth or two (`gasMouths`: the ones its station is laid by).
      const ms = t.kind[i] === GAS ? gasMouths(seed, t.z[i] as number, (t.mouthOut[i] as number) - (t.mouthIn[i] as number), t.length[i] as number) : [mouthFor(seed, t.z[i] as number)];
      for (const m of ms) list.push(m - APRON_ROAD_HALF - MOUTH_MARGIN, m + APRON_ROAD_HALF + MOUTH_MARGIN, t.side[i] as number);
      // A beach access's crossing, on the sea side: the posts and the guardrail keep clear of the walker's way across the highway to the railroad.
      if (t.kind[i] === BEACH && (t.wayForm[i] as number) !== 0) {
        const cz = t.wayAt[i * WAY_STRIDE + W_CZ] as number;
        list.push(cz - CROSS_HALF - MOUTH_MARGIN, cz + CROSS_HALF + MOUTH_MARGIN, -1);
      }
    }
    s = Float64Array.from(list);
    w.spans = s;
  }
  return s;
}

/** The spans of the pull-offs of the window of `seed` that holds `z`, or null where this thread holds none (nothing is made). Made once for the window held. */
export function mouthSpansAt(seed: number, z: number): Float64Array | null {
  ASK[0] = z;
  const w = windowFor(seed);
  return w === null ? null : mouthSpansOfWindow(w);
}

/** The spans of the pull-offs of a world's home window, or null where this thread holds no table (nothing is made). */
export function mouthSpans(seed: number): Float64Array | null {
  const w = homeWindow(seed);
  return w === null ? null : mouthSpansOfWindow(w);
}

/** 1 where this thread holds the world's home table, 0 where it does not: what a cached slot of furniture was laid under. */
export function stopsEpoch(seed: number): number {
  return homeWindow(seed) === null ? 0 : 1;
}

/** 1 where this thread holds the window that holds the z in `ASK[0]` (the caller writes it first: a fraction is not handed to a call), 0 where it does not: what a cached slot of furniture was laid under, the slot's own window. Makes nothing. */
export function stopsEpochAsked(seed: number): number {
  return windowFor(seed) === null ? 0 : 1;
}

/** Whether z, on the side (+1 land, -1 sea), lies in a span (the span's edges inclusive). */
export function inMouth(spans: Float64Array, z: number, side: number): boolean {
  for (let i = 0; i < spans.length; i += 3) if (spans[i + 2] === side && z >= (spans[i] as number) && z <= (spans[i + 1] as number)) return true;
  return false;
}

/** Whether the stretch [z0, z1] on the side meets a span. */
export function meetsMouth(spans: Float64Array, z0: number, z1: number, side: number): boolean {
  for (let i = 0; i < spans.length; i += 3) if (spans[i + 2] === side && z1 > (spans[i] as number) && z0 < (spans[i + 1] as number)) return true;
  return false;
}
