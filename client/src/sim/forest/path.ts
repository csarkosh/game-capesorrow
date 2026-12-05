/**
 * The forest's foot paths: each glade has a link to the glade east of it and to the glade north of it where both exist. A link's curve is fixed by the seed and the cell alone: the straight segment between the two
 * centres, trimmed by `PATH_END` at each end, with stations every `PATH_STEP` metres, each moved sideways by a value noise (a smootherstep between hash lattice values, no trig) that eases in over the first and last 20 m so
 * the ends stay on the straight line. Pure, nothing allocated, so a later stage may shut a feature mask along it. Where the land says no is `game/forest/pathRoute.ts`'s.
 */
import { GLADE_R, gladeInto } from "./cells.js";
import { PATH_END, PATH_EASE, PATH_SALT, PATH_STEP, PATH_WAVE, PATH_WOBBLE } from "./tunables.js";

export { PATH_END, PATH_STEP, PATH_WAVE, PATH_WOBBLE };

const ALONG = PATH_STEP * 0.9;
/** `PATH_SALT ^ 0x9e3779b9`: `cellHash`'s first xor, with the salt folded in. */
const MIX = PATH_SALT ^ 0x9e3779b9;
export const LINK_EAST = 0;
export const LINK_NORTH = 1;

/** The answer of `linkStationInto`: `x`, `z`. */
export const PATH_R = new Float64Array(2);

/** The first glade's centre, the second's, as left by the last `linkSetup`: ax, az, bx, bz, length. */
export const SEG = new Float64Array(5);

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

/** Lattice value m of the link's noise, as an integer in [0, 1023] (a small integer is never boxed); the noise is `bits / 511.5 - 1`, in [-1, 1]. */
function lattice(base: number, m: number): number {
  let h = Math.imul(base ^ Math.imul(m, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 3) & 1023;
}

/** The input of `curveInto`, `CURVE_AT[0]`: the distance along the link; its answer, `CURVE_OFF[0]`: the sideways offset. Registers: a double passed to or returned from a call that is not inlined is boxed. */
export const CURVE_AT = new Float64Array(1);
export const CURVE_OFF = new Float64Array(1);

/** The link's noise seed: a hash of the world's seed, the cell and the kind. */
export function linkBase(seed: number, i: number, j: number, kind: number): number {
  // `cellHash(seed ^ PATH_SALT, i * 2 + kind, j)`, written out with the two constants folded: `seed ^ PATH_SALT` is past 2^30, a heap number as the argument of a call that is not inlined, and this is asked at every mask ask.
  let h = Math.imul(seed ^ MIX, 0x85ebca6b);
  h ^= Math.imul(i * 2 + kind, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(j, 0x1b873593);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  h ^= h >>> 16;
  return h >>> 2;
}

/**
 * Leaves in `CURVE_OFF[0]` how far the curve stands to the left of the straight segment (along its direction, `(-uz, ux)`) at `CURVE_AT[0]` metres from the first glade's centre, for the link `SEG` holds (as left
 * by `linkIn` or `linkStationInto`'s setup) and noise seed `base`: the wobble's value noise times the ease at the ends. Continuous in `along`, and 0 at and beyond `PATH_END` from either end. The one function of `along` that both the stations and the mask's band
 * use. Left in a register: a double returned from a call that is not inlined is a heap number, and the mask asks this at every feature-mask ask.
 */
export function curveInto(base: number): void {
  const along = CURVE_AT[0] as number;
  const len = SEG[4] as number;
  const half = PATH_WAVE / 2;
  const u = along / half;
  // An integer, so that the call to `lattice` below passes a small integer and not a boxed double.
  const m = Math.floor(u) | 0;
  const f = u - m;
  const v0 = lattice(base, m) / 511.5 - 1;
  const v1 = lattice(base, m + 1) / 511.5 - 1;
  const w = f * f * f * (f * (f * 6 - 15) + 10);
  const noise = v0 + (v1 - v0) * w;
  const edge = Math.min(along - PATH_END, len - PATH_END - along) / PATH_EASE;
  const ec = edge >= 1 ? 1 : edge <= 0 ? 0 : edge;
  const ease = ec * ec * ec * (ec * (ec * 6 - 15) + 10);
  CURVE_OFF[0] = PATH_WOBBLE * noise * ease;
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
  CURVE_AT[0] = along;
  curveInto(linkBase(seed, i, j, kind));
  const off = CURVE_OFF[0] as number;
  PATH_R[0] = (SEG[0] as number) + ux * along - uz * off;
  PATH_R[1] = (SEG[1] as number) + uz * along + ux * off;
}
