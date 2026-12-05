/**
 * The far windows' lattice and numbering, in a file of its own with no import of the table so that `windows.ts` can read it.
 *
 * A far window is `FAR_LENGTH` (8,192 m, 32 slots) of the highway, keyed by an integer `w`: it covers z from `w * FAR_LENGTH` (included) to `(w + 1) * FAR_LENGTH` (excluded). Inside it the stops stand on a fixed lattice
 * of seven ranges (`LATTICE`), offsets from the window's low edge, one stop at most in each, and nothing within `FAR_EDGE` (512 m) of either edge:
 *
 *   q  range            kind
 *   0  [  512,  1536)   pull-off
 *   1  [ 1536,  2560)   beach access
 *   2  [ 2560,  3072)   pull-off
 *   3  [ 3072,  5120)   gas station
 *   4  [ 5120,  5632)   pull-off
 *   5  [ 5632,  6656)   beach access
 *   6  [ 6656,  7680)   pull-off
 *
 * So across a window's edge two gas stations are at least 6,144 m apart (3,072 + 8,192 - 5,119) and two beach accesses at least 3,072 m (1,536 + 8,192 - 6,655), whatever either window holds.
 *
 * **Numbers and ids.** A far stop's number is `FAR_NUMBER_BASE + 8 * (w + FAR_BIAS) + q` (the home window's are `0 .. n - 1`, the drawing's item keys `number * 8 + k`), and its ids are
 * `FAR_ID_BASE + 16 * (8 * (w + FAR_BIAS) + q) + code` (the home pads' are `PAD_ID_BASE + 16 i + code`, the furniture's from `FURNITURE_ID_BASE`, both under `1 << 25`). A far window's registry key is `w + FAR_BIAS + 1`: never 0, the home window's.
 * All of it holds for |w| up to `FAR_BIAS` (2^20): the largest id is under 2^29.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */

/** A far window's length (metres) and slots. */
export const FAR_LENGTH = 8192;
export const FAR_SLOTS = 32;
/** Nothing stands this near either edge of a far window, metres. */
export const FAR_EDGE = 512;
/** The lattice's positions. */
export const FAR_Q = 7;
/** The kinds of the lattice's ranges, by position (`PULLOFF` 0, `BEACH` 1, `GAS` 2 of `tunables.ts`, written here as numbers: this file imports nothing). */
export const LATTICE_KIND: readonly number[] = [0, 1, 0, 2, 0, 1, 0];
/** The ranges' low (included) and high (excluded) offsets from a window's low edge, by position. */
export const LATTICE_LO: readonly number[] = [512, 1536, 2560, 3072, 5120, 5632, 6656];
export const LATTICE_HI: readonly number[] = [1536, 2560, 3072, 5120, 5632, 6656, 7680];

/** The window numbers (and keys) are made for |w| up to this. */
export const FAR_BIAS = 1 << 20;
/** The first number and the first id of the far windows' stops. */
export const FAR_NUMBER_BASE = 1 << 20;
export const FAR_ID_BASE = 1 << 28;

/** The registry key of far window `w`. */
export function farKey(w: number): number {
  return w + FAR_BIAS + 1;
}

/** The far window of a registry key. */
export function farOfKey(key: number): number {
  return key - FAR_BIAS - 1;
}

/** The number of the first stop position (`q` 0) of far window `w`: stop `q` of it is this plus `q`. */
export function farFirstNumber(w: number): number {
  return FAR_NUMBER_BASE + 8 * (w + FAR_BIAS);
}

/** The id base of the stop at position `q` of far window `w`: its ids are this plus the thing's code (0 to 15). */
export function farIdBase(w: number, q: number): number {
  return FAR_ID_BASE + 16 * (8 * (w + FAR_BIAS) + q);
}

/** The lattice position whose range holds `offset` (from a window's low edge), or -1. */
export function latticeOf(offset: number): number {
  for (let q = 0; q < FAR_Q; q++) if (offset >= (LATTICE_LO[q] as number) && offset < (LATTICE_HI[q] as number)) return q;
  return -1;
}

/** Whether far window `w` meets the home stretch (the slots the home walk reads and the margin of its index, `zLo` to `zHi`): such a window holds nothing, the home table owns the stretch. */
export function overlapsHome(w: number, zLo: number, zHi: number): boolean {
  return w * FAR_LENGTH < zHi && (w + 1) * FAR_LENGTH > zLo;
}
