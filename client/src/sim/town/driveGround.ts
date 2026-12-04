/**
 * The drives' beds, as ground (`drives.ts` plans them: the gravel drive to the Coast Guard's station and the passenger depot, from the highway's edge over the main line's bench to the yard): along each drive the ground is a level bench across it at the bed's
 * height for that place along it, `DRIVE_BENCH_HALF` metres either side of the centre, falling or rising to the land's own shape over a bank, a fill on the downhill side and a cut on the uphill, as the spur's and the main line's benches are
 * (`spurGround.ts`, `railGround.ts`; one bank rule, `railBank.ts`). The bed's height is the plan's (`Drive.points`' `h`: the grade line over the crossing, then falling at the drive's grade to the yard), so the strip beside the corridor, which steps down
 * seaward of the bench, is cut and filled to it and not followed. It is laid over the railroad's bench (`place.ts` asks it after `railGroundInto`), which it meets flush at the crossing, where both are the grade line.
 *
 * The weight of the bed at a point is 1 on the bench and eases (a cubic) to 0 over a bank whose width grows with how far the bed stands off the land at the nearest point of the drive; the answer is `staged + k (bed - staged)`, with exact partials
 * (the nearest point of a segment is where the distance, the bed's height and the bank's width are read).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { bankWidthD } from "./railBank.js";
import { planFor } from "./planFor.js";
import { siteFor } from "./siteFor.js";
import { regs } from "./regs.js";
import type { R3 } from "./regs.js";

/** The bench's half width, metres: the roadway's half and a margin. */
export const DRIVE_BENCH_HALF = 2.7;
/** The grid's cells, metres. */
const CELL = 32;

export const DRIVE_GROUND_TUNABLES: Readonly<Record<string, number>> = { DRIVE_BENCH_HALF, DRIVE_GROUND: 1 };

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
  const drives = planFor(seed).rail.drives;
  if (drives.length === 0) return null;
  const a0 = siteFor(seed).anchor;
  const segs: Seg[] = [];
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const d of drives) {
    for (let i = 1; i < d.points.length; i++) {
      const a = d.points[i - 1] as (typeof d.points)[number];
      const b = d.points[i] as (typeof d.points)[number];
      const ax = a0.x + a.x;
      const az = a0.z + a.z;
      const bx = a0.x + b.x;
      const bz = a0.z + b.z;
      const ex = bx - ax;
      const ez = bz - az;
      const len = Math.sqrt(ex * ex + ez * ez);
      if (!(len > 1e-6)) continue;
      const w0 = bankWidthD(Math.abs(d.offs[i - 1] as number)).v;
      const w1 = bankWidthD(Math.abs(d.offs[i] as number)).v;
      const reach = DRIVE_BENCH_HALF + Math.max(w0, w1);
      segs.push({ ax, az, ex: ex / len, ez: ez / len, len, h0: a.h, h1: b.h, w0, w1, reach });
      x0 = Math.min(x0, ax - reach, bx - reach);
      x1 = Math.max(x1, ax + reach, bx + reach);
      z0 = Math.min(z0, az - reach, bz - reach);
      z1 = Math.max(z1, az + reach, bz + reach);
    }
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

/** Where `driveGroundInto` leaves the ground with the bed laid over it. Read at once, before any other call. */
export const DRIVE_GROUND_R = regs<R3>(3);

/**
 * The staged ground (`sh` with slopes `sdx`, `sdz`) at a world point with the drive's bed laid over it, left in `DRIVE_GROUND` and answered true; answers false, and writes nothing, where the bed is not there.
 */
export function driveGroundInto(seed: number, x: number, z: number, sh: number, sdx: number, sdz: number): boolean {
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
  const a = d - DRIVE_BENCH_HALF;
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
  DRIVE_GROUND_R[0] = sh + kV * gap;
  DRIVE_GROUND_R[1] = sdx + kDx * gap + kV * (tDx - sdx);
  DRIVE_GROUND_R[2] = sdz + kDz * gap + kV * (tDz - sdz);
  return true;
}
