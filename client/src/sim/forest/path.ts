/**
 * The forest's foot paths: each glade has a link to the glade east of it and to the glade north of it where both exist. A link's curve is fixed by the seed and the cell alone: the straight segment between the two
 * centres, trimmed by `PATH_END` at each end, with stations every `PATH_STEP` metres, each moved sideways by a value noise (a smootherstep between hash lattice values, no trig) that eases in over the first and last 20 m so
 * the ends stay on the straight line. Pure, nothing allocated, so a later stage may shut a feature mask along it. Where the land says no is `game/forest/pathRoute.ts`'s.
 */
import { cellHash, GLADE_R, gladeInto } from "./cells.js";

/** Metres between the curve's stations, nominally. Along the straight line they are at most `ALONG` apart, so that the wobble's steepest stretch still leaves them under 2.6 m apart. */
export const PATH_STEP = 2;
const ALONG = PATH_STEP * 0.9;
/** The most the curve leaves the straight line, metres. */
export const PATH_WOBBLE = 9;
/** The wobble's wavelength, metres. */
export const PATH_WAVE = 70;
/** A path ends this far from a glade's centre. */
export const PATH_END = 9;
export const LINK_EAST = 0;
export const LINK_NORTH = 1;
/** The metres over which the wobble eases in and out at each end. */
const EASE = 20;

/** The answer of `linkStationInto`: `x`, `z`. */
export const PATH_R = new Float64Array(2);

/** The first glade's centre, the second's, as left by the last `linkSetup`: ax, az, bx, bz, length. */
const SEG = new Float64Array(5);

/** The segments the run is cut into (its ceiling over `ALONG`, with no `Math.ceil`). */
function segments(run: number): number {
  const q = run / ALONG;
  const f = Math.floor(q);
  return f < q ? f + 1 : f;
}

/** Fills `SEG` for the link and returns whether it exists. */
function linkSetup(seed: number, i: number, j: number, kind: number): boolean {
  if (!gladeInto(seed, i, j)) return false;
  SEG[0] = GLADE_R[0] as number;
  SEG[1] = GLADE_R[1] as number;
  if (!gladeInto(seed, kind === LINK_EAST ? i + 1 : i, kind === LINK_EAST ? j : j + 1)) return false;
  const dx = (GLADE_R[0] as number) - (SEG[0] as number);
  const dz = (GLADE_R[1] as number) - (SEG[1] as number);
  SEG[2] = GLADE_R[0] as number;
  SEG[3] = GLADE_R[1] as number;
  SEG[4] = Math.sqrt(dx * dx + dz * dz);
  return true;
}

/** Whether cell (i, j) has a link of this kind: its own glade and the glade of (i + 1, j) (east) or (i, j + 1) (north) both exist. */
export function linkIn(seed: number, i: number, j: number, kind: number): boolean {
  return linkSetup(seed, i, j, kind);
}

/** How many stations the link's curve has, or 0 where there is no link. */
export function linkStations(seed: number, i: number, j: number, kind: number): number {
  if (!linkSetup(seed, i, j, kind)) return 0;
  const run = (SEG[4] as number) - 2 * PATH_END;
  if (run <= 0) return 0;
  return segments(run) + 1;
}

/** Lattice value m of the link's noise, in [-1, 1]. */
function lattice(base: number, m: number): number {
  let h = Math.imul(base ^ Math.imul(m, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return ((h >>> 3) & 1023) / 511.5 - 1;
}

/** Leaves station k of the link's curve in PATH_R. Station 0 is PATH_END from the first glade's centre, the last PATH_END from the second's. */
export function linkStationInto(seed: number, i: number, j: number, kind: number, k: number): void {
  if (!linkSetup(seed, i, j, kind)) {
    PATH_R[0] = 0;
    PATH_R[1] = 0;
    return;
  }
  const len = SEG[4] as number;
  const run = len - 2 * PATH_END;
  const last = segments(run);
  const along = PATH_END + (run * Math.min(Math.max(k, 0), last)) / last;
  const ux = ((SEG[2] as number) - (SEG[0] as number)) / len;
  const uz = ((SEG[3] as number) - (SEG[1] as number)) / len;
  const half = PATH_WAVE / 2;
  const u = along / half;
  const m = Math.floor(u);
  const f = u - m;
  const base = cellHash(seed ^ 0x50415448, i * 2 + kind, j);
  const v0 = lattice(base, m);
  const v1 = lattice(base, m + 1);
  const w = f * f * f * (f * (f * 6 - 15) + 10);
  const noise = v0 + (v1 - v0) * w;
  const edge = Math.min(along - PATH_END, len - PATH_END - along) / EASE;
  const ec = edge >= 1 ? 1 : edge <= 0 ? 0 : edge;
  const ease = ec * ec * ec * (ec * (ec * 6 - 15) + 10);
  const off = PATH_WOBBLE * noise * ease;
  PATH_R[0] = (SEG[0] as number) + ux * along - uz * off;
  PATH_R[1] = (SEG[1] as number) + uz * along + ux * off;
}
