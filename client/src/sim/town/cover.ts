/**
 * How much the town covers a place: the weight of the made ground, 0 to 1 with an exact gradient. It follows what
 * the plan built and not a rectangle: a smooth union of one window per block polygon, each window 1 up to `COVER_HOLD`
 * metres beyond the block's edges (the streets between blocks, the highway's width and the rail's corridor all lie
 * inside that) and falling to 0 over the next `COVER_FADE` metres, so the town's edge is the ragged edge of its outer
 * blocks and what lies beyond is the coast's own ground and forest.
 *
 * A window is the product, over a convex polygon's edges, of a smooth step of the distance outside each edge (as the
 * fill's is, `fill.ts`); a point finds the few windows near it through a grid of `CELL` metre cells, so a terrain sample
 * tests only the blocks within reach, and stops at the first window that holds it whole.
 *
 * The plan is read in its own frame (+x inland, +z north, origin at the anchor); `xf` and `zr` here are that frame's.
 */
import { orient } from "./geom.js";
import { smootherstepInto, STEP_R } from "./fill.js";
import { planFor } from "./planFor.js";
import type { TownPlan } from "./types.js";
import { regs, readView } from "./regs.js";
import type { R3 } from "./regs.js";

/** The made ground is whole this far beyond a block's edges, metres. */
export const COVER_HOLD = 16;
/** And falls to the coast's own over this many metres beyond that. */
export const COVER_FADE = 160;
/** The side of a grid cell, metres. */
const CELL = 24;
/**
 * How far past a cell's nominal box a point can still be indexed to it, with room to spare: the index is `floor((x - origin) / CELL)` in floating point, so a point within a few
 * units in the last place of a boundary (under 1e-11 m at the town's distances from the origin) may land either side of it; a millimetre is eight orders more.
 */
const CELL_PAD = 1e-3;

/** A lone outlying lot's window holds only this far beyond its edges and falls over this much more (its ground is levelled for the building, not the town's), metres. */
export const COVER_OUT_HOLD = 6;
export const COVER_OUT_FADE = 30;

/** The spur's own ground: a strip of the made ground (the plane) laid along its line so the track stands on level ground and not on the tideflat: whole this far from its centre and falling over the next `COVER_SPUR_FADE` metres. */
export const COVER_SPUR_HOLD = 6;
export const COVER_SPUR_FADE = 24;
/** Half the width of the quad a spur segment's window is made from, metres. */
const SPUR_HALF = 3;

export const COVER_TUNABLES: Readonly<Record<string, number>> = { COVER_HOLD, COVER_FADE, COVER_OUT_HOLD, COVER_OUT_FADE, COVER_SPUR_HOLD, COVER_SPUR_FADE };

type Edge = { readonly nx: number; readonly nz: number; readonly c: number };
type Window = { readonly edges: readonly Edge[]; readonly hold: number; readonly fade: number; /** A lone outlying lot's: it levels nothing (the ground is the land's own there) but holds the cliff bands and the forest off. */ readonly lot: boolean };

export type CoverIndex = {
  readonly windows: readonly Window[];
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;
  /** The windows each cell must test, by cell. */
  readonly cells: readonly (readonly number[])[];
  /** The same, with each window left out that answers 0 over the whole of the cell (one of its edges is beyond its fade at the four corners of the cell's box, grown by `CELL_PAD`), in the same order. */
  readonly live: readonly (readonly number[])[];
  /** By cell, 1 where some window holds the whole of the cell: every edge of it is within its hold at the four corners of the cell's box grown by `CELL_PAD`, so every point of the cell answers (1, 0, 0). */
  readonly whole: Uint8Array;
  /** The same, counting only the windows that are not an outlying lot's (the answer where `withLots` is false). */
  readonly wholeSolid: Uint8Array;
};

const INDEX = new WeakMap<TownPlan, CoverIndex>();

/** The cover's index for a plan, made once. */
export function coverIndexOf(plan: TownPlan): CoverIndex {
  const hit = INDEX.get(plan);
  if (hit !== undefined) return hit;
  const windows: Window[] = [];
  const boxes: { x0: number; z0: number; x1: number; z1: number }[] = [];
  for (const block of plan.blocks) {
    const poly = orient(block.polygon);
    const n = poly.length;
    const edges: Edge[] = [];
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = poly[i] as { x: number; z: number };
      const b = poly[(i + 1) % n] as { x: number; z: number };
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len = Math.sqrt(ex * ex + ez * ez);
      if (!(len > 1e-9)) continue;
      // The inward normal of a counter-clockwise edge is its left.
      const nx = -ez / len;
      const nz = ex / len;
      edges.push({ nx, nz, c: nx * a.x + nz * a.z });
      x0 = Math.min(x0, a.x);
      z0 = Math.min(z0, a.z);
      x1 = Math.max(x1, a.x);
      z1 = Math.max(z1, a.z);
    }
    if (edges.length < 3) continue;
    const out = block.district === "outskirts";
    const hold = out ? COVER_OUT_HOLD : COVER_HOLD;
    const fade = out ? COVER_OUT_FADE : COVER_FADE;
    const reach = hold + fade;
    windows.push({ edges, hold, fade, lot: out });
    boxes.push({ x0: x0 - reach, z0: z0 - reach, x1: x1 + reach, z1: z1 + reach });
  }
  // The town's own track carries a strip of made ground along it, a window to each of its segments.
  for (const spur of plan.rail.spurs) {
    for (let i = 1; i < spur.points.length; i++) {
      const a = spur.points[i - 1] as { x: number; z: number };
      const b = spur.points[i] as { x: number; z: number };
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len = Math.sqrt(ex * ex + ez * ez);
      if (!(len > 1e-6)) continue;
      const nx = (-ez / len) * SPUR_HALF;
      const nz = (ex / len) * SPUR_HALF;
      const poly = orient([
        { x: a.x + nx, z: a.z + nz },
        { x: b.x + nx, z: b.z + nz },
        { x: b.x - nx, z: b.z - nz },
        { x: a.x - nx, z: a.z - nz },
      ]);
      const edges: Edge[] = [];
      for (let k = 0; k < 4; k++) {
        const p = poly[k] as { x: number; z: number };
        const q = poly[(k + 1) % 4] as { x: number; z: number };
        const dx = q.x - p.x;
        const dz = q.z - p.z;
        const l = Math.sqrt(dx * dx + dz * dz);
        const inx = -dz / l;
        const inz = dx / l;
        edges.push({ nx: inx, nz: inz, c: inx * p.x + inz * p.z });
      }
      const reach = COVER_SPUR_HOLD + COVER_SPUR_FADE;
      windows.push({ edges, hold: COVER_SPUR_HOLD, fade: COVER_SPUR_FADE, lot: false });
      boxes.push({ x0: Math.min(a.x, b.x) - SPUR_HALF - reach, z0: Math.min(a.z, b.z) - SPUR_HALF - reach, x1: Math.max(a.x, b.x) + SPUR_HALF + reach, z1: Math.max(a.z, b.z) + SPUR_HALF + reach });
    }
  }
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  for (const b of boxes) {
    bx0 = Math.min(bx0, b.x0);
    bz0 = Math.min(bz0, b.z0);
    bx1 = Math.max(bx1, b.x1);
    bz1 = Math.max(bz1, b.z1);
  }
  if (boxes.length === 0) {
    const empty: CoverIndex = { windows, x0: 0, z0: 0, nx: 0, nz: 0, cells: [], live: [], whole: new Uint8Array(0), wholeSolid: new Uint8Array(0) };
    INDEX.set(plan, empty);
    return empty;
  }
  const nx = Math.floor((bx1 - bx0) / CELL) + 1;
  const nz = Math.floor((bz1 - bz0) / CELL) + 1;
  const cells: number[][] = [];
  for (let i = 0; i < nx * nz; i++) cells.push([]);
  for (let k = 0; k < boxes.length; k++) {
    const b = boxes[k] as (typeof boxes)[number];
    const i0 = Math.floor((b.x0 - bx0) / CELL);
    const i1 = Math.floor((b.x1 - bx0) / CELL);
    const j0 = Math.floor((b.z0 - bz0) / CELL);
    const j1 = Math.floor((b.z1 - bz0) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) (cells[i * nz + j] as number[]).push(k);
  }
  // What each cell can say of a window, from the four corners of its box grown by `CELL_PAD`. A window's edge test is `dist = nx * x + nz * z - c`, which in floating point
  // never falls as x rises (for nx >= 0, and never rises for nx < 0) and likewise in z, so over the box its least and greatest values are at corners, evaluated here
  // by the very expression `windowAt` uses: no point of the cell has a smaller `dist` than the least corner, or a greater than the greatest.
  const live: number[][] = [];
  const whole = new Uint8Array(nx * nz);
  const wholeSolid = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const cell = i * nz + j;
      const cx0 = bx0 + i * CELL - CELL_PAD;
      const cx1 = bx0 + (i + 1) * CELL + CELL_PAD;
      const cz0 = bz0 + j * CELL - CELL_PAD;
      const cz1 = bz0 + (j + 1) * CELL + CELL_PAD;
      const kept: number[] = [];
      for (const k of cells[cell] as readonly number[]) {
        const w = windows[k] as Window;
        const near = -w.hold;
        const far = -(w.hold + w.fade);
        // Holds whole: at every corner of every edge, the loop's test `dist < near` fails (and a not-a-number fails this one too).
        let holds = true;
        // Nothing: one edge at which the loop's test `dist <= far` passes at every corner.
        let nothing = false;
        for (const e of w.edges) {
          const d00 = e.nx * cx0 + e.nz * cz0 - e.c;
          const d01 = e.nx * cx0 + e.nz * cz1 - e.c;
          const d10 = e.nx * cx1 + e.nz * cz0 - e.c;
          const d11 = e.nx * cx1 + e.nz * cz1 - e.c;
          if (!(d00 >= near && d01 >= near && d10 >= near && d11 >= near)) holds = false;
          if (d00 <= far && d01 <= far && d10 <= far && d11 <= far) nothing = true;
        }
        if (nothing) continue;
        kept.push(k);
        if (holds) {
          whole[cell] = 1;
          if (!w.lot) wholeSolid[cell] = 1;
        }
      }
      live.push(kept);
    }
  }
  const index: CoverIndex = { windows, x0: bx0, z0: bz0, nx, nz, cells, live, whole, wholeSolid };
  INDEX.set(plan, index);
  return index;
}

/**
 * The rectangle of the plan's frame the cover's grid spans, null where it has no cell: a point outside it is in no cell, so no block's or
 * spur's window is tested there and the blocks' cover is 0 (`blocksCoverInto`). The quay's window is not in the grid.
 */
export function coverExtentOf(plan: TownPlan): { x0: number; z0: number; x1: number; z1: number } | null {
  const index = coverIndexOf(plan);
  if (!(index.nx > 0 && index.nz > 0)) return null;
  return { x0: index.x0, z0: index.z0, x1: index.x0 + index.nx * CELL, z1: index.z0 + index.nz * CELL };
}

// The windows are asked at every point the ground is read at, several windows a point and several edges a window, and each answer was a
// small object made and dropped: about 2 GB of them while a town loads. A window's answer is three numbers, so they are left in a register
// and read at once by the one caller; the arithmetic, and its order, is what it was.

/** Where `windowAt` leaves its answer: the weight, with its gradient (0 and no slope where it is out of reach, 1 and no slope where it holds whole). */
const WIN_R = regs<R3>(3);

/** One window's weight at a point, with its gradient, left in `WIN`: 0 if it is out of reach, 1 and no slope where it holds whole. */
function windowAt(w: Window, x: number, z: number): void {
  const edges = w.edges;
  const n = edges.length;
  const near = -w.hold;
  const far = -(w.hold + w.fade);
  let v = 1;
  WIN_R[1] = 0;
  WIN_R[2] = 0;
  for (let i = 0; i < n; i++) {
    const e = edges[i] as Edge;
    const dist = e.nx * x + e.nz * z - e.c;
    if (dist <= far) {
      WIN_R[0] = 0;
      return;
    }
    if (dist < near) {
      smootherstepInto(far, near, dist);
      v *= STEP_R[0];
    }
  }
  if (v === 1) {
    WIN_R[0] = 1;
    return;
  }
  let dx = 0;
  let dz = 0;
  for (let i = 0; i < n; i++) {
    const e = edges[i] as Edge;
    const dist = e.nx * x + e.nz * z - e.c;
    if (dist >= near) continue;
    smootherstepInto(far, near, dist);
    const sv = STEP_R[0];
    const sd = STEP_R[1];
    // The product of the other edges' factors.
    const others = v / sv;
    dx += sd * e.nx * others;
    dz += sd * e.nz * others;
  }
  WIN_R[1] = dx;
  WIN_R[2] = dz;
  WIN_R[0] = v;
}

/** Where `quayWindowInto` leaves its answer. */
const QUAY_R = regs<R3>(3);

/** The quay's own window: 1 within `COVER_HOLD` metres of the quay's line, falling to 0 over `COVER_FADE` beyond, so the waterfront's ground is whole to its ends. Left in `QUAY`. */
function quayWindowInto(plan: TownPlan, xf: number, zr: number): void {
  const { a, b } = plan.quay;
  const qx = b.x - a.x;
  const qz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((xf - a.x) * qx + (zr - a.z) * qz) / (qx * qx + qz * qz)));
  const ex = xf - (a.x + t * qx);
  const ez = zr - (a.z + t * qz);
  const d = Math.sqrt(ex * ex + ez * ez);
  if (d >= COVER_HOLD + COVER_FADE) {
    QUAY_R[0] = 0;
    QUAY_R[1] = 0;
    QUAY_R[2] = 0;
    return;
  }
  if (d <= COVER_HOLD) {
    QUAY_R[0] = 1;
    QUAY_R[1] = 0;
    QUAY_R[2] = 0;
    return;
  }
  smootherstepInto(COVER_HOLD, COVER_HOLD + COVER_FADE, d);
  const sv = STEP_R[0];
  const sd = STEP_R[1];
  QUAY_R[0] = 1 - sv;
  QUAY_R[1] = (-sd * ex) / d;
  QUAY_R[2] = (-sd * ez) / d;
}

/** Where `coverInto` leaves its answer: the cover and its gradient. Read at once, before any other call. */
export const COVER_R = regs<R3>(3);
/** `COVER` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `COVER_R`. */
export const COVER = readView(COVER_R, ["v", "dx", "dz"] as const);

/** The last answer for each `withLots`: the plan, the point and the three numbers `COVER` was left with. */
type CoverKept = { plan: TownPlan | null; xf: number; zr: number; v: number; dx: number; dz: number };
const KEPT_WITH: CoverKept = { plan: null, xf: NaN, zr: NaN, v: 0, dx: 0, dz: 0 };
const KEPT_WITHOUT: CoverKept = { plan: null, xf: NaN, zr: NaN, v: 0, dx: 0, dz: 0 };

/** The town's cover at a point of the plan's frame, with its gradient, left in `COVER`: the smooth union of the block windows near it, and the quay's. `withLots` false leaves out the outlying lots' windows: the ground they stand on is the land's own, and only the forest and the cliff bands keep off them. One terrain evaluation asks the same point up to three times, so the last answer of each `withLots` is kept (used only for the very same point: a +0 is not a -0), and `COVER` is left as `coverIntoFull` leaves it. */
export function coverInto(plan: TownPlan, xf: number, zr: number, withLots = true): void {
  const kept = withLots ? KEPT_WITH : KEPT_WITHOUT;
  if (kept.plan === plan && kept.xf === xf && (xf !== 0 || 1 / xf === 1 / kept.xf) && kept.zr === zr && (zr !== 0 || 1 / zr === 1 / kept.zr)) {
    COVER_R[0] = kept.v;
    COVER_R[1] = kept.dx;
    COVER_R[2] = kept.dz;
    return;
  }
  coverUnionInto(plan, xf, zr, withLots, true);
  kept.plan = plan;
  kept.xf = xf;
  kept.zr = zr;
  kept.v = COVER_R[0];
  kept.dx = COVER_R[1];
  kept.dz = COVER_R[2];
}

/** `coverInto` with nothing kept and every window of the cell's list asked: the reference. */
export function coverIntoFull(plan: TownPlan, xf: number, zr: number, withLots = true): void {
  coverUnionInto(plan, xf, zr, withLots, false);
}

/** The quay's window united with the blocks'. `fast` takes the blocks' from the cell's flag and its pruned list (`blocksCoverInto`), not from the full list (`blocksCoverIntoFull`); the rest is the same code. */
function coverUnionInto(plan: TownPlan, xf: number, zr: number, withLots: boolean, fast: boolean): void {
  quayWindowInto(plan, xf, zr);
  const qv = QUAY_R[0];
  const qdx = QUAY_R[1];
  const qdz = QUAY_R[2];
  if (qv === 1) {
    COVER_R[0] = qv;
    COVER_R[1] = qdx;
    COVER_R[2] = qdz;
    return;
  }
  if (fast) blocksCoverInto(plan, xf, zr, withLots);
  else blocksCoverIntoFull(plan, xf, zr, withLots);
  const bv = BLOCKS_R[0];
  const bdx = BLOCKS_R[1];
  const bdz = BLOCKS_R[2];
  if (qv === 0 || bv === 1) {
    COVER_R[0] = bv;
    COVER_R[1] = bdx;
    COVER_R[2] = bdz;
    return;
  }
  // The union: 1 - w = (1 - quay)(1 - blocks).
  COVER_R[0] = 1 - (1 - qv) * (1 - bv);
  COVER_R[1] = (1 - bv) * qdx + (1 - qv) * bdx;
  COVER_R[2] = (1 - bv) * qdz + (1 - qv) * bdz;
}

/** The town's cover at a point of the plan's frame, with its gradient: the smooth union of the block windows near it, and the quay's. `withLots` false leaves out the outlying lots' windows: the ground they stand on is the land's own, and only the forest and the cliff bands keep off them. */
export function coverD(plan: TownPlan, xf: number, zr: number, withLots = true): { v: number; dx: number; dz: number } {
  coverInto(plan, xf, zr, withLots);
  return { v: COVER_R[0], dx: COVER_R[1], dz: COVER_R[2] };
}

/** Where `blocksCoverInto` leaves its answer. */
const BLOCKS_R = regs<R3>(3);

/**
 * The union of the block windows near a point, left in `BLOCKS`, as `blocksCoverIntoFull` leaves it. A cell some window holds whole (`CoverIndex.whole`) answers (1, 0, 0) at once: the
 * full loop returns exactly that, `BLOCKS_R[0] = 1` and both slopes the literal +0, at the first window it asks that holds the point whole, whatever the windows before it said, and
 * every point of such a cell is held whole by that window. The windows a cell has no part of (`CoverIndex.live` leaves them out) answer 0, which the loop passes over (`continue`) with no accumulator touched; the pass that found the 0 may have written `STEP`, `WIN_R[1]` and `WIN_R[2]`, which no caller of `coverInto` reads after it.
 */
function blocksCoverInto(plan: TownPlan, xf: number, zr: number, withLots: boolean): void {
  const index = coverIndexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL);
  const j = Math.floor((zr - index.z0) / CELL);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) {
    BLOCKS_R[0] = 0;
    BLOCKS_R[1] = 0;
    BLOCKS_R[2] = 0;
    return;
  }
  const cell = i * index.nz + j;
  if ((withLots ? index.whole : index.wholeSolid)[cell] === 1) {
    BLOCKS_R[0] = 1;
    BLOCKS_R[1] = 0;
    BLOCKS_R[2] = 0;
    return;
  }
  const list = index.live[cell] as readonly number[];
  // The union's complement is the product of the windows' complements: 1 - w = product of (1 - w_i).
  let rest = 1;
  let restDx = 0;
  let restDz = 0;
  for (let k = 0; k < list.length; k++) {
    const w = index.windows[list[k] as number] as Window;
    if (w.lot && !withLots) continue;
    windowAt(w, xf, zr);
    const av = WIN_R[0];
    if (av === 0) continue;
    if (av === 1) {
      BLOCKS_R[0] = 1;
      BLOCKS_R[1] = 0;
      BLOCKS_R[2] = 0;
      return;
    }
    const wdx = WIN_R[1];
    const wdz = WIN_R[2];
    restDx = (1 - av) * restDx - rest * wdx;
    restDz = (1 - av) * restDz - rest * wdz;
    rest *= 1 - av;
  }
  BLOCKS_R[0] = 1 - rest;
  BLOCKS_R[1] = 0 - restDx;
  BLOCKS_R[2] = 0 - restDz;
}

/** The union of the block windows near a point, left in `BLOCKS`: every window of the cell's list asked (the reference for `blocksCoverInto`). */
function blocksCoverIntoFull(plan: TownPlan, xf: number, zr: number, withLots: boolean): void {
  const index = coverIndexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL);
  const j = Math.floor((zr - index.z0) / CELL);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) {
    BLOCKS_R[0] = 0;
    BLOCKS_R[1] = 0;
    BLOCKS_R[2] = 0;
    return;
  }
  const list = index.cells[i * index.nz + j] as readonly number[];
  // The union's complement is the product of the windows' complements: 1 - w = product of (1 - w_i).
  let rest = 1;
  let restDx = 0;
  let restDz = 0;
  for (let k = 0; k < list.length; k++) {
    const w = index.windows[list[k] as number] as Window;
    if (w.lot && !withLots) continue;
    windowAt(w, xf, zr);
    const av = WIN_R[0];
    if (av === 0) continue;
    if (av === 1) {
      BLOCKS_R[0] = 1;
      BLOCKS_R[1] = 0;
      BLOCKS_R[2] = 0;
      return;
    }
    const wdx = WIN_R[1];
    const wdz = WIN_R[2];
    restDx = (1 - av) * restDx - rest * wdx;
    restDz = (1 - av) * restDz - rest * wdz;
    rest *= 1 - av;
  }
  BLOCKS_R[0] = 1 - rest;
  BLOCKS_R[1] = 0 - restDx;
  BLOCKS_R[2] = 0 - restDz;
}

/** The town's cover for a world's seed at a point of the plan's frame. */
export function townCoverD(seed: number, xf: number, zr: number): { v: number; dx: number; dz: number } {
  return coverD(planFor(seed), xf, zr);
}
