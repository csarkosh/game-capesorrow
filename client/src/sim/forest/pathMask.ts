/**
 * How far a point is from a foot path's curve, for the feature mask's band (`gladeMask.ts`). The links that can pass through a cell are its own east and north links and the east link of the cell to its west and
 * the north link of the cell to its south (a link's straight segment lies in its two cells; the wobble, 9 m, is far inside a glade's 110 m margin). For each, the point is projected on the link's straight segment,
 * to the distance along it `t` and the sideways offset `s`; most links are left at once by `t` and `s` alone (no noise, no square root). Near the curve its distance is found from the curve's own sideways offset at `t`,
 * the same function the stations use (`curveInto`), corrected for the curve's slope. Pure; allocates nothing: the working values live in registers (`Float64Array`s) and the answer is a boolean with the distance in `PATH_D`. The distance is that to the curve's tangent line at `t` (from the curve's offset at `t` and at `t` +- `H`), which the test bounds against the true distance to the polyline.
 */
import { CURVE_AT, CURVE_OFF, curveInto, linkBase, linkIn, SEG } from "./path.js";
import { FOREST_CELL, FOREST_ORIGIN_X, PATH_BAND_COVER, PATH_BAND_COVER_RAMP, PATH_BAND_TREE, PATH_BAND_TREE_RAMP, PATH_END, PATH_EASE, PATH_WAVE, PATH_WOBBLE } from "./tunables.js";

/** Beyond this distance from a curve the band does nothing. */
export const PATH_REACH = Math.max(PATH_BAND_TREE + PATH_BAND_TREE_RAMP, PATH_BAND_COVER + PATH_BAND_COVER_RAMP);
/** The steepest the curve's sideways offset can change with distance along it: the noise's smootherstep (1.875 of a swing of up to 2) over half a wave, and the ends' ease. */
const MAX_SLOPE = PATH_WOBBLE * ((2 * 1.875) / (PATH_WAVE / 2) + 1.875 / PATH_EASE);
/** A point further than this sideways from the curve at its own `t` is further than `PATH_REACH` from the curve itself. */
const FAR = PATH_REACH * Math.sqrt(1 + MAX_SLOPE * MAX_SLOPE);
/** Half the step the slope is measured over, metres. */
const H = 0.25;

/** Registers: the least squared distance found so far; the point asked (so no call passes a double). */
const BEST = new Float64Array(1);
const POINT = new Float64Array(2);

/** Folds the link's squared distance into `BEST` where the link exists and the point is near it. */
function linkInto(seed: number, i: number, j: number, kind: number): void {
  const x = POINT[0] as number;
  const z = POINT[1] as number;
  if (!linkIn(seed, i, j, kind)) return;
  const len = SEG[4] as number;
  const lo = PATH_END;
  const hi = len - PATH_END;
  if (hi <= lo) return;
  const ax = SEG[0] as number;
  const az = SEG[1] as number;
  const ux = ((SEG[2] as number) - ax) / len;
  const uz = ((SEG[3] as number) - az) / len;
  const dx = x - ax;
  const dz = z - az;
  const t = dx * ux + dz * uz;
  const s = dz * ux - dx * uz;
  if (s > PATH_WOBBLE + PATH_REACH || s < -(PATH_WOBBLE + PATH_REACH)) return;
  if (t < lo - PATH_REACH || t > hi + PATH_REACH) return;
  let d2: number;
  if (t < lo || t > hi) {
    const e = t < lo ? t - lo : t - hi;
    d2 = e * e + s * s;
  } else {
    const base = linkBase(seed, i, j, kind);
    CURVE_AT[0] = t;
    curveInto(base);
    const r0 = s - (CURVE_OFF[0] as number);
    if (r0 > FAR || r0 < -FAR) return;
    CURVE_AT[0] = t + H;
    curveInto(base);
    const oa = CURVE_OFF[0] as number;
    CURVE_AT[0] = t - H;
    curveInto(base);
    const m = (oa - (CURVE_OFF[0] as number)) / (2 * H);
    d2 = (r0 * r0) / (1 + m * m);
  }
  if (d2 < (BEST[0] as number)) BEST[0] = d2;
}

/** The answer of `pathNear`: the distance, metres. */
export const PATH_D = new Float64Array(1);

/**
 * Whether any link's curve that can pass through the cell of (x, z) is within `PATH_REACH` of it; where it is, leaves the least distance in metres in `PATH_D[0]`. Pure; allocates nothing: a returned double
 * is a heap number wherever the call is not inlined, so the number is left in a register and the answer is a boolean.
 */
export function pathNear(seed: number, x: number, z: number): boolean {
  const i = Math.floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
  const j = Math.floor(z / FOREST_CELL);
  BEST[0] = PATH_REACH * PATH_REACH;
  POINT[0] = x;
  POINT[1] = z;
  linkInto(seed, i, j, 0);
  linkInto(seed, i, j, 1);
  linkInto(seed, i - 1, j, 0);
  linkInto(seed, i, j - 1, 1);
  const b = BEST[0] as number;
  if (b >= PATH_REACH * PATH_REACH) return false;
  PATH_D[0] = Math.sqrt(b);
  return true;
}

/** The least distance, metres, from (x, z) to the curve of any link that can pass through its cell, or Infinity where none is within `PATH_REACH`. Pure; allocates nothing when inlined, but returns a number: the mask asks `pathNear`. */
export function pathDistance(seed: number, x: number, z: number): number {
  return pathNear(seed, x, z) ? (PATH_D[0] as number) : Infinity;
}
