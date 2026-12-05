/**
 * A foot path drawn: a narrow worn strip laid on the ground along a piece of a route (`pathRoute.ts`), in the town's flat layer (drawn ahead of the terrain, as the pull-offs' gravel is) at the lift the pads' gravel has, in
 * the mud layer's dark damp earth. Each cross-section is two vertices, at the ground's own height at each edge (the ground is sampled at the edge, not only on the line), the half width ragged between 0.28 and 0.42 m from a hash of
 * the station's place, and tapering to nothing over the first and last 3 m of the piece. A piece is cut into chunks of about `PATH_CHUNK` metres that share their end station, so that the chunks are built apart and no
 * gap shows between them: what a station gives (its width, its edge heights, its colour) is a function of the station alone, so both chunks give the same bits.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { GRAVEL_LIFT } from "../town/padGeometry.js";
import type { PathPiece } from "./pathRoute.js";

/** A chunk spans this many metres of a piece, to the next station. */
export const PATH_CHUNK = 48;
/** The least a chunk may leave of a piece's end: less is taken into the chunk before. */
export const PATH_TAIL = 10;
/** The strip's half width runs from `HALF_MIN` to `HALF_MIN + HALF_SPAN`, metres, and tapers to nothing over `TAPER` at each end of a piece. */
export const HALF_MIN = 0.28;
export const HALF_SPAN = 0.14;
export const TAPER = 3;
/** The strip's lift over the ground: the pads' gravel's. */
export const PATH_LIFT = GRAVEL_LIFT;
/** The mud layer's own tint is 1; the path's is a third darker, and varies a little from station to station. */
const EARTH: Rgb = [0.62 * 0.67, 0.55 * 0.67, 0.42 * 0.67];

/** The metres along the piece to each station. */
function alongOf(piece: PathPiece): Float64Array {
  const s = new Float64Array(piece.xs.length);
  for (let k = 1; k < s.length; k++) s[k] = (s[k - 1] as number) + Math.hypot((piece.xs[k] as number) - (piece.xs[k - 1] as number), (piece.zs[k] as number) - (piece.zs[k - 1] as number));
  return s;
}

/** The stations at which the piece's chunks begin and end: each chunk runs from one to the next, so a chunk's last cross-section is the next one's first. At least two entries for a piece of two stations or more. */
export function pathChunks(piece: PathPiece): number[] {
  const s = alongOf(piece);
  const last = s.length - 1;
  const out = [0];
  let at = 0;
  for (let k = 1; k <= last; k++) {
    // A chunk ends once it is `PATH_CHUNK` long, unless the piece's end is under `PATH_TAIL` further on: that is the chunk's own (so no sliver stands in the taper).
    if (k === last || ((s[k] as number) - (s[at] as number) >= PATH_CHUNK && (s[last] as number) - (s[k] as number) >= PATH_TAIL)) {
      out.push(k);
      at = k;
    }
  }
  return out;
}

/** The hash that makes a station's raggedness: of its own place, so that both chunks that hold it agree. */
function stationHash(piece: PathPiece, k: number, salt: number): number {
  return hash01(Math.round((piece.xs[k] as number) * 64) + Math.imul(Math.round((piece.zs[k] as number) * 64), 7919), salt);
}

/** The strip of a piece between stations `from` and `to` (inclusive), in slices of the scheduler. */
export function* pathSlices(seed: number, piece: PathPiece, from: number, to: number): Slices<{ flat: MeshArrays | null }> {
  const n = piece.xs.length;
  if (n < 2 || to <= from) return { flat: null };
  const s = alongOf(piece);
  const total = s[n - 1] as number;
  const rows: Vec3[][] = [];
  const insides: Vec3[] = [];
  const along: number[] = [];
  const half: number[] = [];
  const colours: Rgb[] = [];
  for (let k = from; k <= to; k++) {
    const a = Math.max(0, k - 1);
    const b = Math.min(n - 1, k + 1);
    let tx = (piece.xs[b] as number) - (piece.xs[a] as number);
    let tz = (piece.zs[b] as number) - (piece.zs[a] as number);
    const tl = Math.sqrt(tx * tx + tz * tz);
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    const sk = s[k] as number;
    const taper = Math.min(1, sk / TAPER, (total - sk) / TAPER);
    const w = (HALF_MIN + HALF_SPAN * stationHash(piece, k, 1)) * taper;
    const x = piece.xs[k] as number;
    const z = piece.zs[k] as number;
    const lx = x + nx * w;
    const lz = z + nz * w;
    const rx = x - nx * w;
    const rz = z - nz * w;
    const lh = elevationSampleAt(seed, lx, lz).h + PATH_LIFT;
    const rh = elevationSampleAt(seed, rx, rz).h + PATH_LIFT;
    rows.push([[lx, lh, lz], [rx, rh, rz]]);
    insides.push([x, (piece.hs[k] as number) - 20, z]);
    along.push(sk);
    half.push(w);
    const v = 0.88 + 0.24 * stationHash(piece, k, 2);
    colours.push([EARTH[0] * v, EARTH[1] * v, EARTH[2] * v]);
    if (sliceDue()) yield;
  }
  const b = new MeshBuilder();
  b.grid(rows, insides, {
    colour: (i: number) => colours[i] as Rgb,
    layer: "mud",
    uv: (i: number, j: number) => [along[i] as number, j === 0 ? 0 : 2 * (half[i] as number)],
  });
  return { flat: b.vertices > 0 ? b.take() : null };
}

/** The strip's arrays, built at once. */
export function pathArrays(seed: number, piece: PathPiece, from: number, to: number): { flat: MeshArrays | null } {
  const it = pathSlices(seed, piece, from, to);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
