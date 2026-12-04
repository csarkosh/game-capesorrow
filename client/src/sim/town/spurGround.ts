/**
 * The spur's bed, as ground (on a river's estuary): along the town's own track (`railSpur.ts`) the ground is a level bench across the track at the bed's height for that place along it, `SPUR_BENCH_HALF` metres either side of the
 * centre, falling or rising to the land's own shape over a bank: a fill on the downhill side and a cut on the uphill, as the main line's bench is (`railGround.ts`). The bed's height is the plan's (`Spur.bed`: its grade of two in a
 * hundred is the plan's to keep, `spurBed.ts`), so the valley's flats, which rise a percent or two and have ridges across them, are cut and filled to it and not followed.
 *
 * The weight of the bed at a point is 1 on the bench and eases (a cubic) to 0 over a bank whose width grows with how far the bed stands off the land at the nearest point of the track (`bankWidthD`, as the main line's), interpolated
 * along each segment, so it is continuous, and exact in its partials: the nearest point of a segment is where the distance, the bed's height and the bank's width are read, and each has a known gradient there (the distance's is the
 * unit vector from the nearest point, the bed's height and the width vary along the segment's unit tangent). The answer is `staged + k (bed - staged)`.
 *
 * Over a trestle (the plan's wet stretches) the ground is left alone. Far from every segment (the grid's cells hold only the segments whose reach touches them) a sample costs a box test and a cell lookup.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { bankWidthD } from "./railBank.js";
import { RAIL_BENCH_HALF } from "./railBank.js";
import { spurOf } from "./railSpur.js";
import { planFor } from "./planFor.js";
import { regs, readView } from "./regs.js";
import type { R3 } from "./regs.js";

/** The bench's half width, metres. */
export const SPUR_BENCH_HALF = RAIL_BENCH_HALF;
/** The grid's cells, metres. */
const CELL = 64;

export const SPUR_GROUND_TUNABLES: Readonly<Record<string, number>> = { SPUR_BENCH_HALF, SPUR_GROUND: 1 };

type Seg = {
  readonly ax: number;
  readonly az: number;
  readonly ex: number;
  readonly ez: number;
  readonly len: number;
  readonly h0: number;
  readonly h1: number;
  readonly w0: number;
  readonly w1: number;
  readonly reach: number;
};

type Field = {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly cols: number;
  readonly rows: number;
  readonly cells: readonly (readonly Seg[])[];
};

const FIELDS = new Map<number, Field | null>();

function fieldOf(seed: number): Field | null {
  let hit = FIELDS.get(seed);
  if (hit !== undefined) return hit;
  hit = build(seed);
  FIELDS.set(seed, hit);
  return hit;
}

function build(seed: number): Field | null {
  const spur = planFor(seed).rail.spurs[0];
  if (spur === undefined || spur.bed === undefined) return null;
  const track = spurOf(seed);
  if (track === null) return null;
  const pts = track.points;
  const offs = spur.bed.offs;
  const segs: Seg[] = [];
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as (typeof pts)[number];
    const b = pts[i] as (typeof pts)[number];
    if (a.wet || b.wet) continue;
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.sqrt(ex * ex + ez * ez);
    if (!(len > 1e-6)) continue;
    const w0 = bankWidthD(Math.abs(offs[i - 1] as number)).v;
    const w1 = bankWidthD(Math.abs(offs[i] as number)).v;
    const reach = SPUR_BENCH_HALF + Math.max(w0, w1);
    segs.push({ ax: a.x, az: a.z, ex: ex / len, ez: ez / len, len, h0: a.h, h1: b.h, w0, w1, reach });
    x0 = Math.min(x0, a.x - reach, b.x - reach);
    x1 = Math.max(x1, a.x + reach, b.x + reach);
    z0 = Math.min(z0, a.z - reach, b.z - reach);
    z1 = Math.max(z1, a.z + reach, b.z + reach);
  }
  if (segs.length === 0) return null;
  const cols = Math.floor((x1 - x0) / CELL) + 1;
  const rows = Math.floor((z1 - z0) / CELL) + 1;
  const cells: Seg[][] = [];
  for (let c = 0; c < cols * rows; c++) cells.push([]);
  for (const s of segs) {
    const bx = s.ax + s.ex * s.len;
    const bz = s.az + s.ez * s.len;
    const c0 = Math.floor((Math.min(s.ax, bx) - s.reach - x0) / CELL);
    const c1 = Math.floor((Math.max(s.ax, bx) + s.reach - x0) / CELL);
    const r0 = Math.floor((Math.min(s.az, bz) - s.reach - z0) / CELL);
    const r1 = Math.floor((Math.max(s.az, bz) + s.reach - z0) / CELL);
    for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(cols - 1, c1); c++) (cells[r * cols + c] as Seg[]).push(s);
  }
  return { x0, z0, x1, z1, cols, rows, cells };
}

/** Where `spurGroundInto` leaves the ground with the bed laid over it. Read at once, before any other call. */
export const SPUR_GROUND_R = regs<R3>(3);
/** `SPUR_GROUND` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `SPUR_GROUND_R`. */
export const SPUR_GROUND = readView(SPUR_GROUND_R, ["h", "dx", "dz"] as const);

/**
 * The staged ground (`sh` with slopes `sdx`, `sdz`) at a world point with the spur's bed laid over it, left in `SPUR_GROUND` and answered true; answers false, and writes nothing, where the bed is not there.
 */
export function spurGroundInto(seed: number, x: number, z: number, sh: number, sdx: number, sdz: number): boolean {
  const f = fieldOf(seed);
  if (f === null || x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) return false;
  const cell = f.cells[Math.floor((z - f.z0) / CELL) * f.cols + Math.floor((x - f.x0) / CELL)] as readonly Seg[];
  if (cell.length === 0) return false;
  let best: Seg | null = null;
  let bd2 = Infinity;
  let bt = 0;
  let bqx = 0;
  let bqz = 0;
  for (let i = 0; i < cell.length; i++) {
    const s = cell[i] as Seg;
    const px = x - s.ax;
    const pz = z - s.az;
    let t = (px * s.ex + pz * s.ez) / s.len;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = s.ax + s.ex * s.len * t;
    const qz = s.az + s.ez * s.len * t;
    const dx = x - qx;
    const dz = z - qz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bd2) {
      bd2 = d2;
      best = s;
      bt = t;
      bqx = qx;
      bqz = qz;
    }
  }
  if (best === null) return false;
  const s = best;
  const d = Math.sqrt(bd2);
  const W = s.w0 + (s.w1 - s.w0) * bt;
  const a = d - SPUR_BENCH_HALF;
  const interior = bt > 0 && bt < 1;
  const T = s.h0 + (s.h1 - s.h0) * bt;
  const slope = (s.h1 - s.h0) / s.len;
  const dW = (s.w1 - s.w0) / s.len;
  let kV = 1;
  let kDx = 0;
  let kDz = 0;
  if (a > 0) {
    const tt = a / W;
    if (tt >= 1) return false;
    const ssV = tt * tt * (3 - 2 * tt);
    const ssD = 6 * tt * (1 - tt);
    const nx = d > 1e-9 ? (x - bqx) / d : 0;
    const nz = d > 1e-9 ? (z - bqz) / d : 0;
    // tt = a / W: its partials, the distance's being the unit vector from the nearest point, the width's along the tangent.
    const wx = interior ? dW * s.ex : 0;
    const wz = interior ? dW * s.ez : 0;
    const ttDx = (nx - tt * wx) / W;
    const ttDz = (nz - tt * wz) / W;
    kV = 1 - ssV;
    kDx = -ssD * ttDx;
    kDz = -ssD * ttDz;
  }
  const tDx = interior ? slope * s.ex : 0;
  const tDz = interior ? slope * s.ez : 0;
  const gap = T - sh;
  SPUR_GROUND_R[0] = sh + kV * gap;
  SPUR_GROUND_R[1] = sdx + kDx * gap + kV * (tDx - sdx);
  SPUR_GROUND_R[2] = sdz + kDz * gap + kV * (tDz - sdz);
  return true;
}
