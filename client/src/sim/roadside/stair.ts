/**
 * A beach access's way down on foot: where the walker crosses the highway and the railroad, and how the seaward bank is gone down. Found from the seed and the land, by exact arithmetic (no trigonometry: the road's
 * tangent is read off the centre line's stations, the lines are sheared by a number and normalised), outside any terrain sample, with the stops' table (`stops.ts` holds the result in typed arrays; `wayStops.ts` makes
 * the walked ground and the car's walls of it).
 *
 * - **The crossing** is `CROSS_DZ` along the road from the drive's mouth, one way or the other: the line across the railroad's centre (perpendicular to the road's tangent there) from the walker's side to the seaward
 *   end of its boards, which lie over the bench the rails are laid on, their top `CROSS_TOP` over it (the rails' heads are 0.36 over it) on ramps. Nothing is drawn across the highway: a walker crosses its paving.
 * - **The way** goes on from the boards' seaward end (the head, on the bench, at the grade line's height) down the bank on a line sheared by `0`, `+WAY_SHEAR` or `-WAY_SHEAR` of the crossing's, to the first place where the
 *   ground is `WAY_FOOT_H` over the sea or less (the foot). It must not run into water (`WAY_FOOT_MIN`) and is no longer than `WAY_LENGTH_MOST`. Where the ground along it never climbs or falls faster than
 *   `WAY_PATH_SLOPE` over 2 m it is a gravel path (the walker walks the land); otherwise a stair, its treads those of the town's public stairs (`stairOver`: each runs on while the ground under it keeps within a
 *   step's rise, so the long ones are the landings), no riser over `WAY_RISER_MOST` and no post under it over `WAY_POST_MOST` tall.
 * The six options (the crossing's side and the shear) are tried in order and the first that serves is the way: `chooseWay` answers its number, which the walk keeps in its drafts (a beach access with none is no
 * candidate), and `planWay` is the way itself, made again from that number when the table is built.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { RAIL_OFFSET } from "../town/rail.js";
import type { PublicStair, Tread } from "../town/steps/entries.js";
import {
  CROSS_DZ, CROSS_HALF, WAY_CLEAR, WAY_FLIGHT, WAY_FOOT_H, WAY_FOOT_MIN, WAY_HALF, WAY_LENGTH_MOST, WAY_PATH_SLOPE, WAY_POST_MOST, WAY_RISE, WAY_RISER_MOST, WAY_RUN, WAY_SHEAR, WAY_LANDING,
} from "./tunables.js";

const { abs, max, sqrt } = Math;

/** The number of options: the crossing on either side of the mouth, each with the line unsheared and sheared both ways. */
export const WAY_OPTIONS = 6;
/** The way's form: none, a gravel path, a stair. */
export const WAY_NONE = 0;
export const WAY_PATH = 1;
export const WAY_STAIR = 2;

/** The numbers of a way a table keeps for each stop, in `stops.ts`'s `wayAt`, in this order. */
export const WAY_STRIDE = 14;
export const W_CX = 0;
export const W_CZ = 1;
export const W_CY = 2;
export const W_DX = 3;
export const W_DZ = 4;
export const W_HX = 5;
export const W_HZ = 6;
export const W_HY = 7;
export const W_UX = 8;
export const W_UZ = 9;
export const W_LEN = 10;
export const W_FX = 11;
export const W_FZ = 12;
export const W_FY = 13;

/** A way as the planner makes it: the crossing's middle on the railroad's centre and its bench's height, the crossing's direction seaward, the head, the stair's or path's direction, the length to the foot, the foot, and the treads. */
export type WayPlan = {
  readonly form: number;
  readonly option: number;
  readonly cx: number;
  readonly cz: number;
  readonly cy: number;
  readonly dx: number;
  readonly dz: number;
  readonly hx: number;
  readonly hz: number;
  readonly hy: number;
  readonly ux: number;
  readonly uz: number;
  readonly length: number;
  readonly fx: number;
  readonly fz: number;
  readonly fy: number;
  readonly treads: readonly Tread[];
};

/** What the planner reads of the world: the ground's height, the highway's centre line's x at z (the table's frame: straight between its stations). */
export type WayWorld = { heightAt(x: number, z: number): number; centreAt(z: number): number };

/** The metres between samples of the line, down it. */
const SAMPLE = 0.5;

/**
 * The way for option `option` (0 to `WAY_OPTIONS - 1`) of a beach access whose pad is centred on `zc` with its drive's mouth at `mouth`, or null where the land does not serve it.
 */
export function planWay(w: WayWorld, mouth: number, option: number): WayPlan | null {
  const side = option % 2 === 0 ? 1 : -1;
  const shear = (option >> 1) === 0 ? 0 : (option >> 1) === 1 ? WAY_SHEAR : -WAY_SHEAR;
  const cz = mouth + side * CROSS_DZ;
  // The road's tangent at the crossing (a station each side), its normal toward the sea (-x), and the railroad's centre on that line.
  const tx0 = w.centreAt(cz + 5) - w.centreAt(cz - 5);
  const tl = sqrt(tx0 * tx0 + 100);
  const tx = tx0 / tl;
  const tz = 10 / tl;
  const dx = -tz;
  const dz = tx;
  const cx = w.centreAt(cz) - RAIL_OFFSET;
  const cy = w.heightAt(cx, cz);
  const hx = cx + dx * CROSS_HALF;
  const hz = cz + dz * CROSS_HALF;
  // The stair's line: the crossing's, sheared along the road.
  const sx = dx + tx * shear;
  const sz = dz + tz * shear;
  const sl = sqrt(sx * sx + sz * sz);
  const ux = sx / sl;
  const uz = sz / sl;
  const hy = w.heightAt(hx, hz);
  // The line from the head, every SAMPLE m, to the foot: the first place the ground is `WAY_FOOT_H` over the sea or less.
  const n = Math.floor(WAY_LENGTH_MOST / SAMPLE);
  const g: number[] = [hy];
  let foot = -1;
  if (hy <= WAY_FOOT_H) foot = 0;
  for (let i = 1; i <= n && foot < 0; i++) {
    const h = w.heightAt(hx + ux * SAMPLE * i, hz + uz * SAMPLE * i);
    g.push(h);
    if (h < WAY_FOOT_MIN) return null;
    if (h <= WAY_FOOT_H) foot = i;
  }
  if (foot < 0) return null;
  // A head already on the beach: a way of the least length, over the ground there (a path).
  const last = max(foot, 4);
  while (g.length <= last) g.push(w.heightAt(hx + ux * SAMPLE * g.length, hz + uz * SAMPLE * g.length));
  for (let i = 0; i <= last; i++) if ((g[i] as number) < WAY_FOOT_MIN) return null;
  const length = SAMPLE * last;
  const fx = hx + ux * length;
  const fz = hz + uz * length;
  const fy = g[last] as number;
  // A path where the ground is gentle along the whole line, over 2 m chords.
  let steep = 0;
  for (let i = 0; i + 4 <= last; i++) steep = max(steep, abs((g[i] as number) - (g[i + 4] as number)) / (4 * SAMPLE));
  const base = { option, cx, cz, cy, dx, dz, hx, hz, hy, ux, uz, length, fx, fz, fy };
  if (steep <= WAY_PATH_SLOPE) return { form: WAY_PATH, ...base, treads: [] };
  const flight = landingStair(w, hx, hz, ux, uz, WAY_HALF);
  if (flight === null || flight.treads.length < 2) return null;
  for (let i = 0; i + 1 < flight.treads.length; i++) if (abs((flight.treads[i] as Tread).top - (flight.treads[i + 1] as Tread).top) > WAY_RISER_MOST) return null;
  return { form: WAY_STAIR, ...base, length: flight.length, fx: hx + ux * flight.length, fz: hz + uz * flight.length, fy: w.heightAt(hx + ux * flight.length, hz + uz * flight.length), treads: flight.treads };
}

/**
 * The flight down the bank from the head (`hx`, `hz`) along (`ux`, `uz`), `half` wide each side: treads of `WAY_RUN` with a riser of `WAY_RISE` between them wherever the ground leaves room (the next tread's top is no lower than the highest
 * ground across it and the one after, with a hand of room), and a level tread held where it does not (the bank's flat top is the first landing and its flat foot the last); after `WAY_FLIGHT` risers a level landing `WAY_LANDING` long
 * (a timber stair on posts: the ground under a landing is left as it is, and the next flight starts a riser below it). It ends where the top is within a riser of the ground and the ground is `WAY_FOOT_H` over the sea or
 * less. Null where it never gets there within `WAY_LENGTH_MOST`, runs into water, or would stand on posts taller than `WAY_POST_MOST`.
 */
function landingStair(w: WayWorld, hx: number, hz: number, ux: number, uz: number, half: number): PublicStair | null {
  // Every station is a multiple of `WAY_RUN` (a landing is four runs): the ground across the stair there is read once.
  const hiMemo: number[] = [];
  const loMemo: number[] = [];
  const across = (s: number, k: number): void => {
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of [-1, -0.5, 0, 0.5, 1]) {
      const h = w.heightAt(hx + ux * s - uz * half * c, hz + uz * s + ux * half * c);
      hi = max(hi, h);
      lo = Math.min(lo, h);
    }
    hiMemo[k] = hi;
    loMemo[k] = lo;
  };
  const hiAt = (s: number): number => {
    const k = Math.round(s / WAY_RUN);
    if (hiMemo[k] === undefined) across(s, k);
    return hiMemo[k] as number;
  };
  const loAt = (s: number): number => {
    const k = Math.round(s / WAY_RUN);
    if (loMemo[k] === undefined) across(s, k);
    return loMemo[k] as number;
  };
  const treads: Tread[] = [];
  let top = hiAt(0) + WAY_CLEAR;
  let from = 0;
  let to = WAY_RUN;
  let risers = 0;
  const close = (end: number): void => {
    const lo = Math.min(loAt(from), loAt(end));
    treads.push({ from, to: end, top, under: Math.min(top - 0.6, lo - 0.1) });
    from = end;
  };
  for (let guard = 0; guard < 4 * WAY_LENGTH_MOST / WAY_RUN; guard++) {
    if (to > WAY_LENGTH_MOST) return null;
    const here = hiAt(to);
    // The end: the top is within a riser of the ground at the end of this tread, which is the beach's.
    if (top <= here + WAY_RISE + WAY_CLEAR && here <= WAY_FOOT_H) {
      if (here < WAY_FOOT_MIN) return null;
      close(to);
      break;
    }
    if (here < WAY_FOOT_MIN) return null;
    if (top - loAt(to) > WAY_POST_MOST) return null;
    if (risers >= WAY_FLIGHT) {
      // A landing: this tread is held level for its length, then the next flight begins a riser down.
      to = from + WAY_LANDING;
      risers = 0;
      if (top - WAY_RISE < Math.max(hiAt(to), hiAt(to + WAY_RUN)) + 0.02) continue;
      close(to);
      top -= WAY_RISE;
      to += WAY_RUN;
      risers = 1;
      continue;
    }
    const next = top - WAY_RISE;
    if (next >= Math.max(hiAt(to), hiAt(to + WAY_RUN)) + 0.02) {
      close(to);
      top = next;
      to += WAY_RUN;
      risers++;
    } else {
      // The ground is too high to step down onto: this tread runs on.
      to += WAY_RUN;
    }
  }
  const last = treads[treads.length - 1];
  if (last === undefined) return null;
  return { ax: hx, az: hz, ux, uz, length: last.to, half, treads };
}

/** The option that serves a beach access with its mouth at `mouth`, plus one; 0 where none does. */
export function chooseWay(w: WayWorld, mouth: number): number {
  for (let o = 0; o < WAY_OPTIONS; o++) if (planWay(w, mouth, o) !== null) return o + 1;
  return 0;
}
