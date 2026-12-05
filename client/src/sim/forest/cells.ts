/**
 * The forest's cells and glades, a pure hash of the world's seed and the cell: no table, no ground read, nothing allocated. The plane east of `FOREST_ORIGIN_X` is cut into square cells of `FOREST_CELL`
 * metres; a cell holds a glade where a bit of its hash says so, and the glade's centre is jittered inside the cell, `GLADE_MARGIN` clear of every edge.
 */
import { FOREST_CELL, FOREST_ORIGIN_X, GLADE_MARGIN, GLADE_ODDS, GLADE_RADIUS, GLADE_RAMP } from "./tunables.js";

/** The cell column of world `x`. */
export function cellI(x: number): number {
  return Math.floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
}

/** The cell row of world `z`. */
export function cellJ(z: number): number {
  return Math.floor(z / FOREST_CELL);
}

/**
 * A 30-bit hash of the seed and the cell, from `Math.imul`, xor and shifts only. Thirty bits and not thirty-two: a number past 2^30 is a heap number wherever the call is not inlined, and this is asked at every
 * feature mask's ask; the fields read from it (the odds, the centre's two jitters, the facing, the cabin's) are all within its low thirty bits.
 */
export function cellHash(seed: number, i: number, j: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul(i, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(j, 0x1b873593);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  h ^= h >>> 16;
  return h >>> 2;
}

/** Whether cell `(i, j)` holds a glade. */
export function gladeIn(seed: number, i: number, j: number): boolean {
  return i >= 0 && (cellHash(seed, i, j) & 1023) < GLADE_ODDS;
}

/** The last glade's answers: its centre `x`, `z`, and (from `gladeNear`) the squared distance to the point asked. */
export const GLADE_R = new Float64Array(3);

const SPAN = FOREST_CELL - 2 * GLADE_MARGIN;
const NEAR = GLADE_RADIUS + GLADE_RAMP;

/** `gladeIn`, and where it holds leaves the glade's centre in `GLADE_R[0]`, `[1]`. */
export function gladeInto(seed: number, i: number, j: number): boolean {
  if (i < 0) return false;
  const h = cellHash(seed, i, j);
  if ((h & 1023) >= GLADE_ODDS) return false;
  GLADE_R[0] = FOREST_ORIGIN_X + FOREST_CELL * i + GLADE_MARGIN + (((h >>> 10) & 1023) / 1023) * SPAN;
  GLADE_R[1] = FOREST_CELL * j + GLADE_MARGIN + (((h >>> 20) & 1023) / 1023) * SPAN;
  return true;
}

/** Whether `(x, z)` is within the glade's radius and ramp of its own cell's glade; leaves the squared distance in `GLADE_R[2]`. */
export function gladeNear(seed: number, x: number, z: number): boolean {
  const i = Math.floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
  const j = Math.floor(z / FOREST_CELL);
  if (!gladeInto(seed, i, j)) return false;
  const dx = x - (GLADE_R[0] as number);
  const dz = z - (GLADE_R[1] as number);
  const d2 = dx * dx + dz * dz;
  GLADE_R[2] = d2;
  return d2 <= NEAR * NEAR;
}
