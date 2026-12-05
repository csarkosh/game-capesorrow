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
import { polesIn } from "../town/powerLine.js";
import { heldTable } from "./lookup.js";
import { APRON_ROAD_HALF, LOT_KIND_MASK } from "./tunables.js";

/** How far the drive's mouth may be moved along the pad to clear a pole, and the clearance it keeps of one, metres. */
export const MOUTH_SHIFT_MOST = 12;
export const MOUTH_POLE_CLEAR = 6.5;
/** The furniture keeps this far clear of the apron's edge along the road, metres. */
export const MOUTH_MARGIN = 2;

/** The drive's mouth for a pad centred on station `zc`: moved along the pad by the least of 0, +-2, ... that keeps `MOUTH_POLE_CLEAR` of every pole of the power line. */
export function mouthFor(seed: number, zc: number): number {
  const poles = polesIn(seed, zc - MOUTH_SHIFT_MOST - MOUTH_POLE_CLEAR - 2, zc + MOUTH_SHIFT_MOST + MOUTH_POLE_CLEAR + 2);
  for (let shift = 0; shift <= MOUTH_SHIFT_MOST; shift += 2) {
    for (const sign of shift === 0 ? [1] : [1, -1]) {
      const m = zc + sign * shift;
      let clear = true;
      for (const p of poles) if (Math.abs(p.z - m) < MOUTH_POLE_CLEAR) clear = false;
      if (clear) return m;
    }
  }
  return zc;
}

/** Per seed, the spans as triples (low z, high z, side: +1 land, -1 sea), in the table's order of z. */
const SPANS = new Map<number, Float64Array>();

/** The spans of the pull-offs of a world, or null where this thread holds no table (nothing is made). Made once for the table held. */
export function mouthSpans(seed: number): Float64Array | null {
  const t = heldTable(seed);
  if (t === null) return null;
  let s = SPANS.get(seed);
  if (s === undefined) {
    const list: number[] = [];
    for (let i = 0; i < t.n; i++) {
      if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 0) continue;
      const m = mouthFor(seed, t.z[i] as number);
      list.push(m - APRON_ROAD_HALF - MOUTH_MARGIN, m + APRON_ROAD_HALF + MOUTH_MARGIN, t.side[i] as number);
    }
    s = Float64Array.from(list);
    SPANS.set(seed, s);
  }
  return s;
}

/** 1 where this thread holds the world's table, 0 where it does not: what a cached slot of furniture was laid under. */
export function stopsEpoch(seed: number): number {
  return heldTable(seed) === null ? 0 : 1;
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
