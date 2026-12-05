/**
 * Which stop a point is in: `roadsideAt(seed, x, z)` answers the index of the stop whose pad, grown by `REACH` on every side, holds it, or -1.
 *
 * It is made to be asked at every terrain sample within a stop's reach of the road: nothing here makes an object, an array, a closure or a spread, or a `Map` lookup by a double, and no double
 * is stored in an object's field (a store into a typed array makes nothing; a field makes a heap number). The tables are module-level typed arrays; the world asked about is held in a register,
 * so that the same world asked again is one comparison and another world is a switch (`use`, out of line, which may make the table where it was not made: the walk). A point out of band
 * costs a division, a floor, two comparisons and one `Uint8Array` read (`touch`: whether any stop's reach meets the slot); a point in the band of a stop's slot, a read of the centre line's x
 * (two array reads and a blend) and the rectangle's four comparisons for each of at most three stops (the slot's own and the neighbours' that reach into it).
 *
 * The frame is the road's: across is `u = x - centreX(z)`, along is z, as the engine measures its bed. `centreX` is the engine's `roadCenterX` at every station of the walk (10 m) and a straight
 * line between two of them; the engine's own line stands within `ROADSIDE_FRAME_ERROR` of that (a test measures it), small against `REACH`. A hook that is handed the engine's `u` asks
 * `roadsideAtU`, which reads no centre line at all.
 *
 * Where two reaches hold a point the lower index answers. Beyond the slots walked (z under -19,968 or over 20,224 less a reach) the answer is -1.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { INDEX_COUNT, INDEX_FIRST, buildStops, emptyStops, type StopTable } from "./stops.js";
import { ASK, HOME_KEY, StopWindow, addWindow, homeWindow, onDrop, windowFor, windowsOf } from "./windows.js";
import { FAR_LENGTH, farWindowEmpty } from "./farLattice.js";
import { WAY_STRIDE, W_CX, W_CZ, W_DX, W_DZ, W_FX, W_FZ, W_HX, W_HZ } from "./stair.js";
import { walkWorld } from "./walk.js";
import { CROSS_HALF, REACH, SLOT, STATION, WAY_MASK_REACH } from "./tunables.js";

/** The farthest the centre line stands from the engine's own between stations, metres: set by the test that measures it, here as the bound the frame is promised within. */
export const ROADSIDE_FRAME_ERROR = 0.1;

/** A table made ready to be asked: the stops' reaches as arrays, a flag per slot. Held by its window (`windows.ts`). */
export type Ready = {
  readonly table: StopTable;
  /** Per stop: the reach's bounds along z and across u. */
  readonly zLo: Float64Array;
  readonly zHi: Float64Array;
  readonly uLo: Float64Array;
  readonly uHi: Float64Array;
  /** Per slot of the index: 1 where some stop's reach meets the slot. */
  readonly touch: Uint8Array;
  /**
   * Per stop, a beach access's way down as the feature mask reads it: the box it lies in grown by `WAY_MASK_REACH` (NaN where the stop has none), the polyline of its line (the crossing's landward end, the head, the foot) as three points,
   * and per slot 1 where any such box meets it.
   */
  readonly wayBox: Float64Array;
  readonly wayLine: Float64Array;
  readonly wayTouch: Uint8Array;
  /** Per stop, `GRADE_NODES` nodes 4 m apart from `z - GRADE_SPAN / 2`: the highway's grade line's height and its slope along z, read from the engine once (`loadGrade` interpolates them; a sample asks the engine nothing). */
  readonly grade: Float64Array;
};

/** The grade line's nodes about a stop: this many, `GRADE_STEP` m apart, centred on the station (124 m: the longest pad's half length, a bank's 30 m and room). */
export const GRADE_NODES = 32;
export const GRADE_STEP = 4;
const GRADE_SPAN = GRADE_NODES * GRADE_STEP;

/** Makes a table ready: the reaches and the slots they touch. The index covers the table's slots from `firstSlot - 1`, `slotCount + 2` of them. */
export function ready(table: StopTable): Ready {
  const n = table.n;
  const zLo = new Float64Array(n);
  const zHi = new Float64Array(n);
  const uLo = new Float64Array(n);
  const uHi = new Float64Array(n);
  const count = table.index.length;
  const first = table.firstSlot - 1;
  const touch = new Uint8Array(count);
  for (let i = 0; i < n; i++) {
    const half = (table.length[i] as number) / 2;
    zLo[i] = (table.z[i] as number) - half - REACH;
    zHi[i] = (table.z[i] as number) + half + REACH;
    const near = table.near[i] as number;
    const depth = table.depth[i] as number;
    const side = table.side[i] as number;
    uLo[i] = (side > 0 ? near : near - depth) - REACH;
    uHi[i] = (side > 0 ? near + depth : near) + REACH;
    const a = Math.floor((zLo[i] as number) / SLOT) - first;
    const b = Math.floor((zHi[i] as number) / SLOT) - first;
    for (let s = a < 0 ? 0 : a; s <= b && s < count; s++) touch[s] = 1;
  }
  // The highway's grade line at the nodes about each stop: what the engine gives, once, here (where the table is made or taken, outside any sample).
  const grade = new Float64Array(n * GRADE_NODES * 2);
  for (let i = 0; i < n; i++) {
    const z0 = (table.z[i] as number) - GRADE_SPAN / 2;
    for (let k = 0; k < GRADE_NODES; k++) {
      const g = roadGradeAt(table.seed, z0 + k * GRADE_STEP);
      grade[(i * GRADE_NODES + k) * 2] = g.h;
      grade[(i * GRADE_NODES + k) * 2 + 1] = g.dz;
    }
  }
  // The beach accesses' ways: where nothing is to grow.
  const wayBox = new Float64Array(n * 4).fill(NaN);
  const wayLine = new Float64Array(n * 6).fill(NaN);
  const wayTouch = new Uint8Array(count);
  for (let i = 0; i < n; i++) {
    if ((table.wayForm[i] as number) === 0) continue;
    const o = i * WAY_STRIDE;
    const ax = (table.wayAt[o + W_CX] as number) - (table.wayAt[o + W_DX] as number) * CROSS_HALF;
    const az = (table.wayAt[o + W_CZ] as number) - (table.wayAt[o + W_DZ] as number) * CROSS_HALF;
    const hx = table.wayAt[o + W_HX] as number;
    const hz = table.wayAt[o + W_HZ] as number;
    const fx = table.wayAt[o + W_FX] as number;
    const fz = table.wayAt[o + W_FZ] as number;
    wayLine.set([ax, az, hx, hz, fx, fz], i * 6);
    wayBox[i * 4] = Math.min(ax, hx, fx) - WAY_MASK_REACH;
    wayBox[i * 4 + 1] = Math.max(ax, hx, fx) + WAY_MASK_REACH;
    wayBox[i * 4 + 2] = Math.min(az, hz, fz) - WAY_MASK_REACH;
    wayBox[i * 4 + 3] = Math.max(az, hz, fz) + WAY_MASK_REACH;
    const a = Math.floor((wayBox[i * 4 + 2] as number) / SLOT) - first;
    const b = Math.floor((wayBox[i * 4 + 3] as number) / SLOT) - first;
    for (let s = a < 0 ? 0 : a; s <= b && s < count; s++) wayTouch[s] = 1;
  }
  return { table, zLo, zHi, uLo, uHi, touch, grade, wayBox, wayLine, wayTouch };
}

// The window asked about now (its table and what is read of it), and its seed. `WFIRST` and `WCOUNT` are the slots its index covers: a place whose slot is outside them is for another window, or none.
const SEED = new Float64Array(1);
SEED[0] = NaN;
let TABLE: StopTable = emptyStops();
let ZLO: Float64Array = new Float64Array(0);
let ZHI: Float64Array = new Float64Array(0);
let ULO: Float64Array = new Float64Array(0);
let UHI: Float64Array = new Float64Array(0);
let TOUCH: Uint8Array = new Uint8Array(INDEX_COUNT);
let INDEX: Int32Array = new Int32Array(INDEX_COUNT).fill(-1);
let CX: Float64Array = new Float64Array(0);
let CX0 = 0;
let GRADE: Float64Array = new Float64Array(0);
let WAY_BOX: Float64Array = new Float64Array(0);
let WAY_LINE: Float64Array = new Float64Array(0);
let WAY_TOUCH: Uint8Array = new Uint8Array(INDEX_COUNT);
let WFIRST = INDEX_FIRST;
let WCOUNT = INDEX_COUNT;

/** Makes the window's table the one asked about. */
function select(seed: number, w: StopWindow): void {
  const r = w.ready as Ready;
  WFIRST = r.table.firstSlot - 1;
  WCOUNT = r.table.index.length;
  TABLE = r.table;
  ZLO = r.zLo;
  ZHI = r.zHi;
  ULO = r.uLo;
  UHI = r.uHi;
  TOUCH = r.touch;
  INDEX = r.table.index;
  CX = r.table.cx;
  CX0 = r.table.cxFirst;
  GRADE = r.grade;
  WAY_BOX = r.wayBox;
  WAY_LINE = r.wayLine;
  WAY_TOUCH = r.wayTouch;
  SEED[0] = seed;
}

// A window let go (`windows.ts`, `dropWindow`) is forgotten here when it is the one held in the registers: the next ask for its z finds the registry without it.
onDrop((w) => {
  if (w.table !== TABLE) return;
  SEED[0] = NaN;
  TABLE = emptyStops();
  ZLO = new Float64Array(0);
  ZHI = new Float64Array(0);
  ULO = new Float64Array(0);
  UHI = new Float64Array(0);
  TOUCH = new Uint8Array(INDEX_COUNT);
  INDEX = new Int32Array(INDEX_COUNT).fill(-1);
  CX = new Float64Array(0);
  CX0 = 0;
  GRADE = new Float64Array(0);
  WAY_BOX = new Float64Array(0);
  WAY_LINE = new Float64Array(0);
  WAY_TOUCH = new Uint8Array(INDEX_COUNT);
  WFIRST = INDEX_FIRST;
  WCOUNT = INDEX_COUNT;
});

/** The home window of `seed` with its table made ready. */
function homeOf(seed: number, table: StopTable): StopWindow {
  const w = new StopWindow(seed, HOME_KEY, table, 0);
  w.ready = ready(table);
  addWindow(w);
  return w;
}

/** The home table of `seed` made ready and asked about, made by the walk where it was not made or installed before. Out of line: the answer's slow road. */
export function use(seed: number): void {
  let w = homeWindow(seed);
  if (w === null) w = homeOf(seed, buildStops(walkWorld(seed)).table);
  select(seed, w);
}

/**
 * Makes the window of the world that holds the z in `ASK[0]` the one asked about, where this thread holds it, and answers whether it does: where it does not, **nothing is made**. This is the road of a terrain
 * sample, a car's step and a frame to a table (`padAtU`, `padAt`): none of them may build it (the walk reads the ground, and takes seconds), so a thread that was not given the table (`prepare.ts`) sees no stop
 * at all and counts the ask in `missed`. A place no held window covers (past the slots walked) is no stop, as ever, and is not a miss.
 */
export function adopt(seed: number): boolean {
  const w = windowFor(seed);
  if (w === null) {
    if (windowsOf(seed).length === 0) MISSED[0] = (MISSED[0] as number) + 1;
    else if (!farWindowEmpty(Math.floor((ASK[0] as number) / FAR_LENGTH))) FAR_MISSED[0] = (FAR_MISSED[0] as number) + 1;
    return false;
  }
  select(seed, w);
  return true;
}

/** How many times a sample, a step or a frame asked for a world's table that this thread did not hold, since it began: nothing in a running game should leave this above zero once the world is ready. */
const MISSED = new Float64Array(1);
export function missed(): number {
  return MISSED[0] as number;
}

/**
 * How many times a sample, a step or a frame asked about a place in a far window (`farWalk.ts`) that this thread did not hold, since it began: each is a seam in the terrain or a desync waiting, a bug of whatever did not hold the window first
 * (`farHold.ts`, `ensureFarFor`). A place in no window because the window meets the home stretch is not one.
 */
const FAR_MISSED = new Float64Array(1);
export function farMissed(): number {
  return FAR_MISSED[0] as number;
}

/** Keeps a table made elsewhere (`prepare.ts`) as the world's, and answers whether it was taken. */
export function keep(seed: number, table: StopTable): boolean {
  if (homeWindow(seed) !== null) return false;
  homeOf(seed, table);
  SEED[0] = NaN;
  return true;
}

/** The world's home table, where this thread holds it; null where it does not: nothing is made. */
export function heldTable(seed: number): StopTable | null {
  const w = homeWindow(seed);
  return w === null ? null : w.table;
}

/** Whether the world's home table is held by this thread. */
export function held(seed: number): boolean {
  return homeWindow(seed) !== null;
}

/** The windows this thread holds for the world, the home one first: the registry's own list, to be read and not kept (`windows.ts`). Nothing is made. */
export function heldWindows(seed: number): readonly StopWindow[] {
  return windowsOf(seed);
}

/** The table of a world (made if it was not): for what asks once, a test, the dev page. */
export function stopsFor(seed: number): StopTable {
  use(seed);
  return TABLE;
}

/** The number of stops of the world asked about last (`use`, or any lookup). */
export function stopCount(): number {
  return TABLE.n;
}

/**
 * The index of the stop whose reach holds the world point (x, z), or -1. The centre line is the table's: see this file's head.
 */
export function roadsideAt(seed: number, x: number, z: number): number {
  if (seed !== SEED[0]) use(seed);
  const s = Math.floor(z / SLOT) - WFIRST;
  if (s < 0 || s >= WCOUNT || TOUCH[s] === 0) return -1;
  // The centre line at z: between the two stations either side, straight.
  const f = z / STATION - CX0;
  const k = Math.floor(f);
  if (k < 0 || k + 1 >= CX.length) return -1;
  const u = x - ((CX[k] as number) + ((CX[k + 1] as number) - (CX[k] as number)) * (f - k));
  for (let c = s - 1; c <= s + 1; c++) {
    if (c < 0 || c >= WCOUNT) continue;
    const i = INDEX[c] as number;
    if (i < 0) continue;
    if (z >= (ZLO[i] as number) && z <= (ZHI[i] as number) && u >= (ULO[i] as number) && u <= (UHI[i] as number)) return i;
  }
  return -1;
}

/** `roadsideAt` for a hook that is handed the engine's offset `u` from the highway's centre line: no centre line is read. */
export function roadsideAtU(seed: number, u: number, z: number): number {
  if (seed !== SEED[0]) use(seed);
  const s = Math.floor(z / SLOT) - WFIRST;
  if (s < 0 || s >= WCOUNT || TOUCH[s] === 0) return -1;
  for (let c = s - 1; c <= s + 1; c++) {
    if (c < 0 || c >= WCOUNT) continue;
    const i = INDEX[c] as number;
    if (i < 0) continue;
    if (z >= (ZLO[i] as number) && z <= (ZHI[i] as number) && u >= (ULO[i] as number) && u <= (UHI[i] as number)) return i;
  }
  return -1;
}

/**
 * `roadsideAt` for a terrain sample, a car's step or a frame: where this thread holds the world's table, the same answer; where it does not, -1, and nothing is made (`adopt`).
 */
export function padAt(seed: number, x: number, z: number): number {
  let s = Math.floor(z / SLOT) - WFIRST;
  if (seed !== SEED[0] || s < 0 || s >= WCOUNT) {
    ASK[0] = z;
    if (!adopt(seed)) return -1;
    s = Math.floor(z / SLOT) - WFIRST;
  }
  if (TOUCH[s] === 0) return -1;
  const f = z / STATION - CX0;
  const k = Math.floor(f);
  if (k < 0 || k + 1 >= CX.length) return -1;
  const u = x - ((CX[k] as number) + ((CX[k + 1] as number) - (CX[k] as number)) * (f - k));
  for (let c = s - 1; c <= s + 1; c++) {
    if (c < 0 || c >= WCOUNT) continue;
    const i = INDEX[c] as number;
    if (i < 0) continue;
    if (z >= (ZLO[i] as number) && z <= (ZHI[i] as number) && u >= (ULO[i] as number) && u <= (UHI[i] as number)) return i;
  }
  return -1;
}

/** `roadsideAtU` for a terrain sample, a car's step or a frame (`padAt`): the engine's offset `u` is handed, no centre line is read, and no table is ever made. */
export function padAtU(seed: number, u: number, z: number): number {
  let s = Math.floor(z / SLOT) - WFIRST;
  if (seed !== SEED[0] || s < 0 || s >= WCOUNT) {
    ASK[0] = z;
    if (!adopt(seed)) return -1;
    s = Math.floor(z / SLOT) - WFIRST;
  }
  if (TOUCH[s] === 0) return -1;
  for (let c = s - 1; c <= s + 1; c++) {
    if (c < 0 || c >= WCOUNT) continue;
    const i = INDEX[c] as number;
    if (i < 0) continue;
    if (z >= (ZLO[i] as number) && z <= (ZHI[i] as number) && u >= (ULO[i] as number) && u <= (UHI[i] as number)) return i;
  }
  return -1;
}

/**
 * The highway's grade line at `z` about stop `i`, left in `r[0]` (height) and `r[1]` (slope along z): the cubic through the engine's own values and slopes at the nodes 4 m apart (`GRADE_NODES`), read once when the
 * table was held. The grade line is a cubic B-spline (C², 480 m between knots), so the cubic through two nodes is the line to a millionth of a metre. Not for a z beyond the nodes (62 m either side of the station):
 * the end node's value is held there. Makes nothing.
 */
export function loadGrade(i: number, z: number, r: Float64Array): void {
  const t = (z - ((TABLE.z[i] as number) - GRADE_SPAN / 2)) / GRADE_STEP;
  let k = Math.floor(t);
  if (k < 0) k = 0;
  if (k > GRADE_NODES - 2) k = GRADE_NODES - 2;
  const s = t - k;
  const at = (i * GRADE_NODES + k) * 2;
  const p0 = GRADE[at] as number;
  const m0 = (GRADE[at + 1] as number) * GRADE_STEP;
  const p1 = GRADE[at + 2] as number;
  const m1 = (GRADE[at + 3] as number) * GRADE_STEP;
  const s2 = s * s;
  const s3 = s2 * s;
  r[0] = (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
  r[1] = ((6 * s2 - 6 * s) * p0 + (3 * s2 - 4 * s + 1) * m0 + (-6 * s2 + 6 * s) * p1 + (3 * s2 - 2 * s) * m1) / GRADE_STEP;
}

/** The offset of (x, z) from the table's centre line (the world asked about last: `padAt` has just answered for it), in the road's frame as the table keeps it. NaN beyond the stations read. */
export function offsetAt(x: number, z: number): number {
  const f = z / STATION - CX0;
  const k = Math.floor(f);
  if (k < 0 || k + 1 >= CX.length) return NaN;
  return x - ((CX[k] as number) + ((CX[k + 1] as number) - (CX[k] as number)) * (f - k));
}

/** The fields `loadPad` leaves in a register, by slot. */
export const PAD_Z = 0;
export const PAD_U_LO = 1;
export const PAD_U_HI = 2;
export const PAD_HALF = 3;
export const PAD_H0 = 4;
export const PAD_SA = 5;
export const PAD_SC = 6;
export const PAD_TERRACED = 7;
export const PAD_KIND = 8;
export const PAD_SIDE = 9;

/** Leaves stop `i` of the world asked about last in `r` (ten doubles, `PAD_*`): its station, the pad's offsets across, its half length, its plane, whether it is a terrace, its kind and its side. Makes nothing. */
export function loadPad(i: number, r: Float64Array): void {
  const near = TABLE.near[i] as number;
  const depth = TABLE.depth[i] as number;
  const side = TABLE.side[i] as number;
  r[PAD_Z] = TABLE.z[i] as number;
  r[PAD_U_LO] = side > 0 ? near : near - depth;
  r[PAD_U_HI] = side > 0 ? near + depth : near;
  r[PAD_HALF] = (TABLE.length[i] as number) / 2;
  r[PAD_H0] = TABLE.h0[i] as number;
  r[PAD_SA] = TABLE.sa[i] as number;
  r[PAD_SC] = TABLE.sc[i] as number;
  r[PAD_TERRACED] = TABLE.terraced[i] as number;
  r[PAD_KIND] = TABLE.kind[i] as number;
  r[PAD_SIDE] = side;
}

/**
 * The records, as numbers, of the world asked about last: each answers one field of stop `i` and makes nothing. (Kept to the reads a later stage's hook will want; the table itself,
 * `stopsFor(seed)`, has every array.)
 */
export function stopKind(i: number): number {
  return TABLE.kind[i] as number;
}
export function stopSlot(i: number): number {
  return TABLE.slot[i] as number;
}
export function stopSide(i: number): number {
  return TABLE.side[i] as number;
}
export function stopStation(i: number): number {
  return TABLE.z[i] as number;
}
export function stopNear(i: number): number {
  return TABLE.near[i] as number;
}
export function stopDepth(i: number): number {
  return TABLE.depth[i] as number;
}
export function stopLength(i: number): number {
  return TABLE.length[i] as number;
}
export function stopCut(i: number): number {
  return TABLE.cut[i] as number;
}
export function stopHeight(i: number): number {
  return TABLE.h0[i] as number;
}

/** Where `wayNear` leaves its answer: the distance (m) from the place asked to the nearest way's line. */
export const WAY_R = new Float64Array(1);

/**
 * Whether (x, z) is within `WAY_MASK_REACH` of a beach access's way down (the line from the crossing's landward end through the head to the foot), with the distance to it, metres, left in `WAY_R[0]`: what
 * the feature mask keeps trees and rocks off by. For a feature mask, a sample or a frame: where this thread holds no table, false and nothing is made (`adopt`). The answer is a truth and the distance a
 * register, never a number handed back: a fraction a function returns is a new number on the heap wherever the call is not folded into its caller, which is 12 bytes a sample (measured in the cloud's run of
 * `wayNoAlloc.test.ts`, where the fold did not happen).
 */
export function wayNear(seed: number, x: number, z: number): boolean {
  let s = Math.floor(z / SLOT) - WFIRST;
  if (seed !== SEED[0] || s < 0 || s >= WCOUNT) {
    ASK[0] = z;
    if (!adopt(seed)) return false;
    s = Math.floor(z / SLOT) - WFIRST;
  }
  if (WAY_TOUCH[s] === 0) return false;
  let best = Infinity;
  for (let c = s - 1; c <= s + 1; c++) {
    if (c < 0 || c >= WCOUNT) continue;
    const i = INDEX[c] as number;
    if (i < 0) continue;
    const b = i * 4;
    if (!(x >= (WAY_BOX[b] as number) && x <= (WAY_BOX[b + 1] as number) && z >= (WAY_BOX[b + 2] as number) && z <= (WAY_BOX[b + 3] as number))) continue;
    // The line's two segments, each the squared distance to it, in numbers only.
    for (let l = i * 6; l < i * 6 + 4; l += 2) {
      const ax = WAY_LINE[l] as number;
      const az = WAY_LINE[l + 1] as number;
      const ex = (WAY_LINE[l + 2] as number) - ax;
      const ez = (WAY_LINE[l + 3] as number) - az;
      const l2 = ex * ex + ez * ez;
      let t = l2 === 0 ? 0 : ((x - ax) * ex + (z - az) * ez) / l2;
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      const dx = x - (ax + ex * t);
      const dz = z - (az + ez * t);
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
  }
  if (best === Infinity) return false;
  WAY_R[0] = Math.sqrt(best);
  return true;
}

/** The distance `wayNear` finds, or `Infinity` where no way is near: for a test or a tool, not for a sample (a number handed back may be made on the heap). */
export function wayDistanceAt(seed: number, x: number, z: number): number {
  return wayNear(seed, x, z) ? (WAY_R[0] as number) : Infinity;
}
