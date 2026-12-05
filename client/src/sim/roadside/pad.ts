/**
 * What stands on a pull-off, and what the car meets of it: the layout of every land-side pull-off of a world's table (`stops.ts`), as the simulation and the drawing both read it, so a wall stands where a rail is drawn
 * and a thing falls where it was knocked. A pure function of the table, the town's reach, the bridges and the power line's poles, made once for a world when something first asks for it (a car's step or a frame, once
 * the table is held: it never makes the table) and kept as typed arrays for the car and a list of records for the drawing.
 *
 * - **The drive.** The table's mouth (`mouthIn`, the station of the pad's middle for a pull-off) moved along the pad by the least of 0, 2, 4, ... 12 m that leaves no pole of the power line (`powerLine.ts`: 9 m
 *   inland of the centre, every 45 m or so) within `MOUTH_POLE_CLEAR` of it: the line is not the stage's to move, so the drive stands clear of its poles.
 * - **The rail** along the pad's near edge, `RAIL_U` from the centre line, two runs from `RAIL_HALF` to either side of the mouth's gap (`RAIL_GAP`), in panels of at most `RAIL_PANEL` m: where a pull-off is, the sea is across
 *   the road (the walk's rule: the sea side no higher than the grade line within 150 m), so the view is over the road's side of the pad. A wall to a car (`constrainPad`); a walker steps round it, and is held by nothing.
 * - **A bench** (a box a car knocks down: the town's `bench`), **a bin** (a round thing: the town's `trash can`) and, on those pads whose hash has the bit (`TABLE_BIT`), **a picnic table** (a wall, as the rail).
 * - **A sign ahead**, before the mouth in each direction at `SIGN_AHEAD` m, on the right of the traffic that reads it (`SIGN_U` from the centre line): a post a car knocks down (the town's `sign post`), and a plate
 *   with a pictogram, no word. Left out where it would stand in the town's reach or on a bridge (`sim/furniture/slots.ts` keeps its own furniture out of both).
 * Every id is `PAD_ID_BASE` (after the highway furniture's, `FURNITURE_ID_BASE`) and 16 for each stop's number in the world (the home window's are the table's order: `windows.ts`); a far window's are `FAR_ID_BASE` and 16 for each of its lattice positions (`farLattice.ts`).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. The car's lookups make nothing: the pool is typed arrays, the world asked for is held in a register, and the one record a callback is handed is the same each time.
 */
import type { Car } from "../car/types.js";
import { CAR_LENGTH, CAR_WIDTH } from "../car/tuning.js";
import { spanAt } from "../town/bridgeDeck.js";
import { KNOCK_BOX, KNOCK_LOSS, KNOCK_RADIUS, type Knockable } from "../town/knockables.js";
import { pushOut, STRIDE, type TownSolids } from "../town/solid.js";
import { reachOf } from "../furniture/slots.js";
import { mouthFor } from "./mouth.js";
import { layoutStation, type StationBox, type StationLayout } from "./station.js";
import { railBoxes, railBoxesOf, waysOfWindow } from "./wayStops.js";
import { PAD_U_HI, PAD_U_LO, PAD_HALF, PAD_Z, PAD_KIND, PAD_SIDE, loadPad, padAtU } from "./lookup.js";
import { ASK, homeWindow, stopNumber, windowFor, type StopWindow } from "./windows.js";
import { FAR_ID_BASE, FAR_NUMBER_BASE } from "./farLattice.js";
import type { StopTable } from "./stops.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, APRON_ROAD_U, BEACH, CURB_HALF, GAS, LAMP_HALF, LOT_INSET, LOT_KIND_MASK, PULLOFF, RAIL_GAP, RAIL_HALF, RAIL_U, SHED_HALF_ACROSS, SHED_HALF_ALONG, SHED_U, SIGN_AHEAD, SIGN_POST_HALF, SIGN_U, STATION } from "./tunables.js";

const floor = Math.floor;
const abs = Math.abs;
const max = Math.max;
const sqrt = Math.sqrt;

/** The ids of what stands on a pull-off: from here, 16 to a stop (a bench 0, a bin 1, the sign for northbound traffic 2, for southbound 3). */
export const PAD_ID_BASE = 1 << 25;
export const CODE_BENCH = 0;
export const CODE_BIN = 1;
export const CODE_SIGN_NORTH = 2;
export const CODE_SIGN_SOUTH = 3;
/** A gas station's cans (two, at the store's ends): the ids 4 and 5 of its 16. */
export const CODE_CAN = 4;

/** The panels the rail is cut into along z, metres at most; its wall's half depth, a rail's post spacing. */
export const RAIL_PANEL = 4;
export const RAIL_HALF_DEPTH = 0.075;
/** A picnic table's wall: half along z and half across, metres, and where it stands (across, and along from the station). */
export const TABLE_HALF_ALONG = 0.95;
export const TABLE_HALF_ACROSS = 0.85;
export const TABLE_U = 17.6;
export const TABLE_DZ = -3;
/** The bit of a stop's hash that gives its pad a picnic table. */
export const TABLE_BIT = 4;
/** Where the bench and the bin stand: across from the centre line and along from the station, metres; the bench's half length and half width are the town's (`KNOCK_BOX`). */
export const BENCH_U = 12;
export const BENCH_DZ = -9;
export const BIN_U = 11.7;
export const BIN_DZ = 10;
export { MOUTH_POLE_CLEAR, MOUTH_SHIFT_MOST } from "./mouth.js";

/** The base of the ids of stop `i` of a window (`null`: the table with no window, the home one): the home window's `PAD_ID_BASE + 16 i`, a far window's `farIdBase(w, q)` (`farLattice.ts`), 16 ids to a stop. */
function idBaseOf(w: StopWindow | null, i: number): number {
  if (w === null) return PAD_ID_BASE + 16 * i;
  if (w.lattice === null) return PAD_ID_BASE + 16 * (w.firstNumber + i);
  return FAR_ID_BASE + 16 * (stopNumber(w, i) - FAR_NUMBER_BASE);
}

/** A run of rail, a bench and the rest, as the drawing reads them: all by (across from the centre line, along z). */
export type PadSign = { readonly u: number; readonly z: number; /** +1 read by northbound traffic (faces -z), -1 by southbound. */ readonly reads: 1 | -1; readonly id: number };
export type PadRun = { readonly u: number; readonly z0: number; readonly z1: number };
export type PadLayout = {
  readonly stop: number;
  readonly zc: number;
  /** The drive's mouth along z: the table's, moved clear of the power line's poles. */
  readonly mouth: number;
  readonly rail: readonly PadRun[];
  readonly bench: { readonly u: number; readonly z: number; readonly id: number };
  readonly bin: { readonly u: number; readonly z: number; readonly id: number };
  readonly table: { readonly u: number; readonly z: number } | null;
  readonly signs: readonly PadSign[];
  /** 0 a pull-off, 1 a beach access. */
  readonly kind: number;
  /** A beach access's toilet shed: its middle (across from the centre line, along z) and the unit vector along its length; null for a pull-off. A wall to the car, and to a walker (`wayStops.ts`). */
  readonly shed: { readonly u: number; readonly z: number; readonly x: number; readonly ux: number; readonly uz: number } | null;
};

/** A gas station as the car and the drawing have it: its layout (`station.ts`) and the signs ahead of it. */
export type PadStation = StationLayout & { readonly signs: readonly PadSign[] };

/** A world's pull-offs laid out: the records, and the typed arrays the car asks. */
export class Pads {
  seed = NaN;
  n = 0;
  /** The drive's mouth (z) by stop index: NaN where the stop is not a pull-off. */
  mouth = new Float64Array(0);
  /** A gas station's second mouth (z) by stop index: NaN where it has one or the stop is no gas station. */
  mouth2 = new Float64Array(0);
  layouts: PadLayout[] = [];
  /** The gas stations, in the table's order: not in `layouts` (a pull-off's and a beach access's things are not theirs). */
  stations: PadStation[] = [];
  /** The things a car knocks down, by z: id, kind (0 bench, 1 bin, 2 sign), centre, along-axis, half extents. */
  kn = 0;
  kId = new Float64Array(0);
  kKind = new Uint8Array(0);
  kX = new Float64Array(0);
  kZ = new Float64Array(0);
  kUx = new Float64Array(0);
  kUz = new Float64Array(0);
  kHu = new Float64Array(0);
  kHv = new Float64Array(0);
  /** The walls (rail panels and tables), by z: centre, along-axis, half extents. */
  wn = 0;
  wX = new Float64Array(0);
  wZ = new Float64Array(0);
  wUx = new Float64Array(0);
  wUz = new Float64Array(0);
  wHu = new Float64Array(0);
  wHv = new Float64Array(0);
}

const EMPTY = new Pads();

import { centreOf, padX, tangentOf } from "./frame.js";
export { centreOf, padX, tangentOf };

type Wall = { x: number; z: number; ux: number; uz: number; hu: number; hv: number };
type Knock = { id: number; kind: number; x: number; z: number; ux: number; uz: number; hu: number; hv: number };

/** The longest a wall panel of a station is along z, metres (as the rail's panels: a car's reach in `constrainPad` is by a panel's centre). */
const STATION_PANEL = 4;

/** An upright box of a station as walls: panels along z of at most `STATION_PANEL`, each oriented along the road at its own z. */
function stationWalls(t: StopTable, b: StationBox, walls: Wall[]): void {
  const n = max(1, -floor(-(2 * b.hz) / STATION_PANEL));
  for (let k = 0; k < n; k++) {
    const za = b.z - b.hz + ((2 * b.hz) * k) / n;
    const zb = b.z - b.hz + ((2 * b.hz) * (k + 1)) / n;
    const z = (za + zb) / 2;
    const tan = tangentOf(t, z);
    walls.push({ x: padX(t, b.u, z), z, ux: tan[0], uz: tan[1], hu: (zb - za) / 2 + 0.05, hv: b.hu });
  }
}

/**
 * What a gas station is to the car: the walls (the store, each island, the pole sign's post, the lamp posts, the curb's runs), the things it knocks down (two cans, the signs ahead), and its mouths and signs, into the
 * pads' lists. A gas station is a record of the table (`station.ts`): nothing here is made from anything else.
 */
function stationThings(seed: number, t: StopTable, i: number, p: Pads, reach: Float64Array, kn: Knock[], walls: Wall[], w: StopWindow | null): void {
  const st = layoutStation(seed, t, i);
  p.mouth[i] = st.mouths[0] as number;
  if (st.mouths.length > 1) p.mouth2[i] = st.mouths[1] as number;
  stationWalls(t, st.store, walls);
  for (const isle of st.islands) stationWalls(t, isle, walls);
  if (st.sign !== null) stationWalls(t, { u: st.sign.u, z: st.sign.z, hz: SIGN_POST_HALF, hu: SIGN_POST_HALF }, walls);
  for (const post of st.posts) stationWalls(t, { u: post.u, z: post.z, hz: LAMP_HALF, hu: LAMP_HALF }, walls);
  for (const run of st.curb) stationWalls(t, { u: run.u, z: (run.z0 + run.z1) / 2, hz: (run.z1 - run.z0) / 2, hu: CURB_HALF }, walls);
  const idBase = idBaseOf(w, i);
  for (let k = 0; k < st.cans.length; k++) {
    const c = st.cans[k] as { u: number; z: number };
    kn.push({ id: idBase + CODE_CAN + k, kind: 1, x: padX(t, c.u, c.z), z: c.z, ux: 1, uz: 0, hu: KNOCK_RADIUS["trash can"], hv: KNOCK_RADIUS["trash can"] });
  }
  const signs: PadSign[] = [];
  const first = st.mouths[0] as number;
  const last = st.mouths[st.mouths.length - 1] as number;
  for (const [reads, z, u, code] of [[1, first - SIGN_AHEAD, SIGN_U, CODE_SIGN_NORTH], [-1, last + SIGN_AHEAD, -SIGN_U, CODE_SIGN_SOUTH]] as const) {
    if (z >= (reach[1] as number) - 4 && z <= (reach[2] as number) + 4) continue;
    if (spanAt(seed, z) !== null) continue;
    if (z < t.cxFirst * STATION + STATION || z > (t.cxFirst + t.cx.length - 2) * STATION) continue;
    signs.push({ u, z, reads, id: idBase + code });
    kn.push({ id: idBase + code, kind: 2, x: padX(t, u, z), z, ux: 1, uz: 0, hu: KNOCK_RADIUS["sign post"], hv: KNOCK_RADIUS["sign post"] });
  }
  p.stations.push({ ...st, signs });
}

/** The layout of a window's stops from its table held by this thread (a table with no window, the home one: numbered from 0). Every id is `PAD_ID_BASE` and 16 for each stop's number in the world (`windows.ts`, `stopNumber`). */
export function layoutPads(seed: number, t: StopTable, w: StopWindow | null = null): Pads {
  const p = new Pads();
  p.seed = seed;
  p.n = t.n;
  p.mouth = new Float64Array(t.n).fill(NaN);
  p.mouth2 = new Float64Array(t.n).fill(NaN);
  const reach = reachOf(seed);
  const kn: Knock[] = [];
  const walls: Wall[] = [];
  for (let i = 0; i < t.n; i++) {
    const kind = t.kind[i] as number;
    if (kind === GAS && (t.side[i] as number) > 0) {
      stationThings(seed, t, i, p, reach, kn, walls, w);
      continue;
    }
    if (((LOT_KIND_MASK >> kind) & 1) === 0 || (t.side[i] as number) < 0) continue;
    const zc = t.z[i] as number;
    const mouth = mouthFor(seed, zc);
    p.mouth[i] = mouth;
    // A pull-off's view is over the road: a rail along its near edge. A beach access has no rail: the way down is across the road.
    const rail: PadRun[] =
      kind === PULLOFF
        ? [
            { u: RAIL_U, z0: zc - RAIL_HALF, z1: mouth - RAIL_GAP },
            { u: RAIL_U, z0: mouth + RAIL_GAP, z1: zc + RAIL_HALF },
          ]
        : [];
    for (const run of rail) {
      const n = max(1, -floor(-(run.z1 - run.z0) / RAIL_PANEL));
      for (let k = 0; k < n; k++) {
        const za = run.z0 + ((run.z1 - run.z0) * k) / n;
        const zb = run.z0 + ((run.z1 - run.z0) * (k + 1)) / n;
        const xa = padX(t, run.u, za);
        const xb = padX(t, run.u, zb);
        const len = sqrt((xb - xa) * (xb - xa) + (zb - za) * (zb - za));
        walls.push({ x: (xa + xb) / 2, z: (za + zb) / 2, ux: (xb - xa) / len, uz: (zb - za) / len, hu: len / 2 + 0.05, hv: RAIL_HALF_DEPTH });
      }
    }
    const idBase = idBaseOf(w, i);
    const bz = zc + BENCH_DZ;
    const nz = zc + BIN_DZ;
    const tangentB = tangentOf(t, bz);
    kn.push({ id: idBase + CODE_BENCH, kind: 0, x: padX(t, BENCH_U, bz), z: bz, ux: tangentB[0], uz: tangentB[1], hu: (KNOCK_BOX.bench[0] as number) / 2, hv: (KNOCK_BOX.bench[1] as number) / 2 });
    kn.push({ id: idBase + CODE_BIN, kind: 1, x: padX(t, BIN_U, nz), z: nz, ux: 1, uz: 0, hu: KNOCK_RADIUS["trash can"], hv: KNOCK_RADIUS["trash can"] });
    const table = kind === PULLOFF && ((t.hash[i] as number) & TABLE_BIT) !== 0 ? { u: TABLE_U, z: zc + TABLE_DZ } : null;
    if (table !== null) {
      const tan = tangentOf(t, table.z);
      walls.push({ x: padX(t, table.u, table.z), z: table.z, ux: tan[0], uz: tan[1], hu: TABLE_HALF_ALONG, hv: TABLE_HALF_ACROSS });
    }
    const signs: PadSign[] = [];
    // Northbound traffic comes from lower z and has +x on its right; southbound from higher z with -x on its right.
    for (const [reads, z, u, code] of [[1, mouth - SIGN_AHEAD, SIGN_U, CODE_SIGN_NORTH], [-1, mouth + SIGN_AHEAD, -SIGN_U, CODE_SIGN_SOUTH]] as const) {
      if (z >= (reach[1] as number) - 4 && z <= (reach[2] as number) + 4) continue;
      if (spanAt(seed, z) !== null) continue;
      if (z < t.cxFirst * STATION + STATION || z > (t.cxFirst + t.cx.length - 2) * STATION) continue;
      signs.push({ u, z, reads, id: idBase + code });
      kn.push({ id: idBase + code, kind: 2, x: padX(t, u, z), z, ux: 1, uz: 0, hu: KNOCK_RADIUS["sign post"], hv: KNOCK_RADIUS["sign post"] });
    }
    let shed: PadLayout["shed"] = null;
    if (kind === BEACH) {
      const tan = tangentOf(t, zc);
      shed = { u: SHED_U, z: zc, x: padX(t, SHED_U, zc), ux: tan[0], uz: tan[1] };
      walls.push({ x: shed.x, z: zc, ux: tan[0], uz: tan[1], hu: SHED_HALF_ALONG, hv: SHED_HALF_ACROSS });
    }
    p.layouts.push({
      kind,
      shed,
      stop: i,
      zc,
      mouth,
      rail,
      bench: { u: BENCH_U, z: bz, id: idBase + CODE_BENCH },
      bin: { u: BIN_U, z: nz, id: idBase + CODE_BIN },
      table,
      signs,
    });
  }
  // The handrails of the beach stairs: walls to the car.
  for (const b of w === null ? railBoxes(seed) : railBoxesOf(waysOfWindow(w))) walls.push({ x: b.cx, z: b.cz, ux: b.ux, uz: b.uz, hu: b.hu, hv: b.hv });
  kn.sort((a, b) => a.z - b.z || a.id - b.id);
  walls.sort((a, b) => a.z - b.z);
  p.kn = kn.length;
  p.kId = Float64Array.from(kn, (k) => k.id);
  p.kKind = Uint8Array.from(kn, (k) => k.kind);
  p.kX = Float64Array.from(kn, (k) => k.x);
  p.kZ = Float64Array.from(kn, (k) => k.z);
  p.kUx = Float64Array.from(kn, (k) => k.ux);
  p.kUz = Float64Array.from(kn, (k) => k.uz);
  p.kHu = Float64Array.from(kn, (k) => k.hu);
  p.kHv = Float64Array.from(kn, (k) => k.hv);
  p.wn = walls.length;
  p.wX = Float64Array.from(walls, (w) => w.x);
  p.wZ = Float64Array.from(walls, (w) => w.z);
  p.wUx = Float64Array.from(walls, (w) => w.ux);
  p.wUz = Float64Array.from(walls, (w) => w.uz);
  p.wHu = Float64Array.from(walls, (w) => w.hu);
  p.wHv = Float64Array.from(walls, (w) => w.hv);
  return p;
}

/** The home window's layout, kept for `padsOf`. */
let NOW: Pads = EMPTY;

/** The layout of the world's home window's stops, made once from the table this thread holds: an empty one, and nothing made, where it holds none. For what asks once (the drawing, a test, `installStops`). */
export function padsOf(seed: number): Pads {
  if (NOW.seed === seed) return NOW;
  return padsSwitch(seed);
}

/** Out of line: the slow road of `padsOf`. */
function padsSwitch(seed: number): Pads {
  const w = homeWindow(seed);
  if (w === null) return EMPTY;
  NOW = padsOfWindow(w);
  return NOW;
}

/** The pads of a window, made once from its table (the window holds them, and lets them go with itself). */
export function padsOfWindow(w: StopWindow): Pads {
  let p = w.pads;
  if (p === null) {
    p = layoutPads(w.seed, w.table, w);
    w.pads = p;
  }
  return p;
}

/**
 * The layout of the window of `seed` that holds the z in `ASK[0]`: what a car's step asks (the caller writes its z there first: a fraction is not handed to a call). An empty one, and nothing made but the
 * window's own layout once, where this thread holds none.
 */
export function padsFor(seed: number): Pads {
  const w = windowFor(seed);
  if (w === null) return EMPTY;
  const p = w.pads;
  return p === null ? padsOfWindow(w) : p;
}

const PAD = new Float64Array(11);

/**
 * Whether (u, z) is on a pull-off's gravel: its lot (the pad less `LOT_INSET` all round) or its drive's apron (from `APRON_ROAD_U` to the lot, `2 * APRON_ROAD_HALF` wide at the highway and `2 * APRON_LOT_HALF` at
 * the lot, about the mouth). `u` is the engine's offset from the highway's centre line. Makes nothing, and makes no table.
 */
export function padSurfaceAtU(seed: number, u: number, z: number): boolean {
  const i = padAtU(seed, u, z);
  if (i < 0) return false;
  loadPad(i, PAD);
  if (((LOT_KIND_MASK >> (PAD[PAD_KIND] as number)) & 1) === 0 || (PAD[PAD_SIDE] as number) < 0 || PAD[PAD_KIND] === GAS) return false;
  const lotLo = (PAD[PAD_U_LO] as number) + LOT_INSET;
  const dz = z - (PAD[PAD_Z] as number);
  if (u >= lotLo && u <= (PAD[PAD_U_HI] as number) - LOT_INSET && abs(dz) <= (PAD[PAD_HALF] as number) - LOT_INSET) return true;
  if (u < APRON_ROAD_U || u > lotLo) return false;
  ASK[0] = z;
  const mouth = padsFor(seed).mouth[i] as number;
  const half = APRON_ROAD_HALF + ((APRON_LOT_HALF - APRON_ROAD_HALF) * (u - APRON_ROAD_U)) / (lotLo - APRON_ROAD_U);
  return abs(z - mouth) <= half;
}

/**
 * Whether (u, z) is on a gas station's asphalt: its lot (the pad less `LOT_INSET` all round) or the apron of either of its mouths, as a pull-off's gravel is (`padSurfaceAtU`). `u` is the engine's offset from the highway's
 * centre line. Makes nothing, and makes no table.
 */
export function stationSurfaceAtU(seed: number, u: number, z: number): boolean {
  const i = padAtU(seed, u, z);
  if (i < 0) return false;
  loadPad(i, PAD);
  if (PAD[PAD_KIND] !== GAS || (PAD[PAD_SIDE] as number) < 0) return false;
  const lotLo = (PAD[PAD_U_LO] as number) + LOT_INSET;
  const dz = z - (PAD[PAD_Z] as number);
  if (u >= lotLo && u <= (PAD[PAD_U_HI] as number) - LOT_INSET && abs(dz) <= (PAD[PAD_HALF] as number) - LOT_INSET) return true;
  if (u < APRON_ROAD_U || u > lotLo) return false;
  ASK[0] = z;
  const p = padsFor(seed);
  const half = APRON_ROAD_HALF + ((APRON_LOT_HALF - APRON_ROAD_HALF) * (u - APRON_ROAD_U)) / (lotLo - APRON_ROAD_U);
  return abs(z - (p.mouth[i] as number)) <= half || abs(z - (p.mouth2[i] as number)) <= half;
}

// ---- What a car meets.

/** The least speed (m/s) at which a car knocks a thing down: `knock.ts`'s own. */
const KNOCK_FROM = 0.5;
/** How far from a thing's z the car's body can touch it: half the body's length, the thing's half length and room. */
const REACH_Z = 6;

const KIND_NAME = ["bench", "trash can", "sign post"] as const;
const LOSS = [KNOCK_LOSS.bench, KNOCK_LOSS["trash can"], KNOCK_LOSS["sign post"]] as const;

/** The key `lowerBound` is asked for: a fraction is not handed over in an argument (a call V8 does not fold into its caller makes it a number on the heap), so it is left here. */
const LB = new Float64Array(1);

/** The first index of `z[0..n)` (ascending) that is at or above `LB[0]`. */
function lowerBound(z: Float64Array, n: number): number {
  const lo = LB[0] as number;
  let a = 0;
  let b = n;
  while (a < b) {
    const m = (a + b) >> 1;
    if ((z[m] as number) < lo) a = m + 1;
    else b = m;
  }
  return a;
}

/** The body `touchesThing` is asked about: its place (x, z) and heading (hx, hz), left here, not handed over in arguments (a fraction in an argument is a number on the heap wherever the call is not folded into its caller). */
const BODY = new Float64Array(4);

/** Whether pad thing `k` touches the body in `BODY` (x, z, hx, hz): `knock.ts`'s test of a round thing and of a box. */
function touchesThing(p: Pads, k: number): boolean {
  const x = BODY[0] as number;
  const z = BODY[1] as number;
  const hx = BODY[2] as number;
  const hz = BODY[3] as number;
  const dx = (p.kX[k] as number) - x;
  const dz = (p.kZ[k] as number) - z;
  const hu = p.kHu[k] as number;
  const hv = p.kHv[k] as number;
  if (p.kKind[k] !== 0) return abs(dx * hx + dz * hz) < CAR_LENGTH / 2 + hu && abs(dx * hz - dz * hx) < CAR_WIDTH / 2 + hu;
  const ux = p.kUx[k] as number;
  const uz = p.kUz[k] as number;
  const along = hx * ux + hz * uz;
  const across = hz * ux - hx * uz;
  if (abs(dx * hx + dz * hz) >= CAR_LENGTH / 2 + abs(along) * hu + abs(across) * hv) return false;
  if (abs(dx * hz - dz * hx) >= CAR_WIDTH / 2 + abs(across) * hu + abs(along) * hv) return false;
  if (abs(dx * ux + dz * uz) >= hu + abs(along) * (CAR_LENGTH / 2) + abs(across) * (CAR_WIDTH / 2)) return false;
  if (abs(dx * uz - dz * ux) >= hv + abs(across) * (CAR_LENGTH / 2) + abs(along) * (CAR_WIDTH / 2)) return false;
  return true;
}

/**
 * The hits of one tick against what stands on the pull-offs: each thing the car's body touches now and did not as the tick began takes its share of the car's speed (mutating `car.speed` and `car.slip`), as `knockCar`
 * does the town's. Answers how many. Makes nothing.
 */
export function padKnock(seed: number, car: Car, fromX: number, fromZ: number, fromHx: number, fromHz: number): number {
  if (car.speed * car.speed + car.slip * car.slip < KNOCK_FROM * KNOCK_FROM) return 0;
  ASK[0] = car.z;
  const p = padsFor(seed);
  if (p.kn === 0) return 0;
  let hits = 0;
  LB[0] = car.z - REACH_Z;
  for (let k = lowerBound(p.kZ, p.kn); k < p.kn && (p.kZ[k] as number) <= car.z + REACH_Z; k++) {
    BODY[0] = car.x;
    BODY[1] = car.z;
    BODY[2] = car.hx;
    BODY[3] = car.hz;
    if (!touchesThing(p, k)) continue;
    BODY[0] = fromX;
    BODY[1] = fromZ;
    BODY[2] = fromHx;
    BODY[3] = fromHz;
    if (touchesThing(p, k)) continue;
    const over = sqrt(car.speed * car.speed + car.slip * car.slip);
    if (over <= 0) break;
    const loss = LOSS[p.kKind[k] as number] as readonly [number, number];
    const keep = max(over * (1 - (loss[0] as number)) - (loss[1] as number), 0) / over;
    car.speed *= keep;
    car.slip *= keep;
    hits++;
  }
  return hits;
}

/** The one record a callback of `padTouching` is handed: the same object each time, to be read at once. */
const SCRATCH = { id: 0, kind: "bench", x: 0, z: 0, r: 0, box: false, ux: 1, uz: 0, hu: 0, hv: 0, px: 0, pz: 0 } as { -readonly [P in keyof Knockable]: Knockable[P] };

/** Calls `each` with every thing on the pull-offs that touches a car's body at (x, z) heading (hx, hz), through one record (`knock.ts`'s `touching` for the town's). */
export function padTouching(seed: number, x: number, z: number, hx: number, hz: number, each: (k: Knockable) => void): void {
  ASK[0] = z;
  const p = padsFor(seed);
  if (p.kn === 0) return;
  LB[0] = z - REACH_Z;
  const start = lowerBound(p.kZ, p.kn);
  for (let k = start; k < p.kn && (p.kZ[k] as number) <= z + REACH_Z; k++) {
    BODY[0] = x;
    BODY[1] = z;
    BODY[2] = hx;
    BODY[3] = hz;
    if (!touchesThing(p, k)) continue;
    const box = p.kKind[k] === 0;
    SCRATCH.id = p.kId[k] as number;
    SCRATCH.kind = KIND_NAME[p.kKind[k] as number] as (typeof KIND_NAME)[number];
    SCRATCH.x = p.kX[k] as number;
    SCRATCH.z = p.kZ[k] as number;
    SCRATCH.box = box;
    SCRATCH.ux = p.kUx[k] as number;
    SCRATCH.uz = p.kUz[k] as number;
    SCRATCH.hu = p.kHu[k] as number;
    SCRATCH.hv = p.kHv[k] as number;
    SCRATCH.r = box ? sqrt(SCRATCH.hu * SCRATCH.hu + SCRATCH.hv * SCRATCH.hv) : SCRATCH.hu;
    SCRATCH.px = SCRATCH.x;
    SCRATCH.pz = SCRATCH.z;
    each(SCRATCH);
  }
}

/** One wall's box, left where `pushOut` reads a building's. */
const WALL = { rects: new Float64Array(STRIDE) } as unknown as TownSolids;
const WALL_RECTS = (WALL as unknown as { rects: Float64Array }).rects;

type Point = { x: number; y: number; z: number };

/**
 * Holds a hull of `radius` out of the pull-offs' rails and tables near it: each panel within reach of its z is pushed out of as a box (the town's rule, `pushOut`), the velocity's part into the wall taken away.
 * Answers whether it moved the hull. Makes nothing.
 */
export function constrainPad(seed: number, pos: Point, vel: Point, radius: number): boolean {
  ASK[0] = pos.z;
  const p = padsFor(seed);
  if (p.wn === 0) return false;
  let moved = false;
  const reach = radius + 6;
  LB[0] = pos.z - reach;
  for (let k = lowerBound(p.wZ, p.wn); k < p.wn && (p.wZ[k] as number) <= pos.z + reach; k++) {
    if (abs(pos.x - (p.wX[k] as number)) > (p.wHu[k] as number) + radius + 3) continue;
    WALL_RECTS[0] = p.wX[k] as number;
    WALL_RECTS[1] = p.wZ[k] as number;
    WALL_RECTS[2] = p.wUx[k] as number;
    WALL_RECTS[3] = p.wUz[k] as number;
    WALL_RECTS[4] = p.wHu[k] as number;
    WALL_RECTS[5] = p.wHv[k] as number;
    if (pushOut(WALL, 0, pos, vel, radius)) moved = true;
  }
  return moved;
}

/** The mouth of stop `i` (z), or NaN where it is not a pull-off: for the drawing and the map. */
export function padMouth(seed: number, i: number): number {
  return padsOf(seed).mouth[i] ?? NaN;
}
