/**
 * A pull-off's ground, for the stops' table (`stops.ts`): a pad graded level at the highway's own grade line along the road (a terrace, at its own plane) over the land, cut or filled, with a bank, laid in
 * the place's `shapeD` beside the railroad's bed (`railGround.ts`, whose arithmetic and register pattern it follows), the feature mask kept shut over it, and the paved ground the renderer's patches keep off.
 *
 * **The pad** is the table's: across `u` from `near` to `near + depth` (10 to 20 m from the centre line), along z `length` (40 m) about the station. The stage grades **the strip between the pad and the highway's bed
 * with it** (`PAD_FLAT_NEAR` = 6.5 m on): the engine's corridor is still 95 percent of the ground at the pad's near edge, so there is no berm to build or to drive over between the paving and the lot, and the weight
 * is nothing on the bed and for `PAD_RAMP` beyond it (so a bank never reaches the bed: the corridor holds it). On the three other sides a **bank** falls to the land over the width the railroad's bank has for the
 * difference between the plane and the land there (`bankWidthD`: 2 m on level ground, 20 m for 10 m, at most 30 m), a cubic ease, in the euclidean distance from the flat, so a corner is round.
 *
 * The engine lays the highway's corridor over the place's ground, `w g + (1 - w) S`, `g` the grade line, `S` this stage's answer and `w` the corridor's weight at that offset. To make the engine's final ground
 * `(1 - k) N + k P` (`N` the ground with no pad, `P` the pad's plane, `k` the weight) the stage answers `S = (1 - k) staged + k Q` with `Q = g + (P - g) / (1 - w)`: for a pad at the grade line `P = g` and
 * `Q = g`, which is the railroad's own answer, and only a terrace, whose plane is not the grade line's, asks the corridor's weight. Every partial derivative is exact.
 *
 * **What it reads.** The lookup's `padAtU`, which never makes the table (a thread without it sees no stop and counts the ask: `missed`), and nothing while the ground is read for the stops' walk
 * (`reading.ts`) or for the town's site (`town/reading.ts`): the survey, and the plan made from the site, see the land with no stop laid on it. A sample farther than the reach of any pad costs the lookup's few
 * comparisons.
 *
 * **Not here:** the engine's cliff bands (`cliffKeepD`): a pull-off's pad lies at `|u|` of 20 or less, where the engine's cliff mask is exactly zero (`CLIFF_ROAD_NEAR` 30), so keeping the bands off it changes
 * nothing; the stage that lays a lot as wide as a gas station's adds the keep. A beach access's lot is laid the same way (`LOT_KIND_MASK`: its bench is 40 by 25, a pull-off's bay 40 by 10); a gas station's (and every sea-side record, which the table does not hold at `SEA_STOPS` 0) lays nothing here.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. Nothing is allocated per sample (`test/roadside/groundNoAlloc.test.ts`).
 */
import { CLIFF_ROAD_NEAR } from "@csarkosh/engine/sim/cliffs";
import { ROAD_BED_HALF, ROAD_CORRIDOR_HALF } from "@csarkosh/engine/sim/road";
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { smootherstepInto, STEP_R } from "../town/fill.js";
import { RAIL_BANK_EXTRA, RAIL_BANK_MIN, RAIL_BANK_SLOPE } from "../town/railBank.js";
import { readingSite } from "../town/reading.js";
import { regs, readView } from "../town/regs.js";
import type { R3 } from "../town/regs.js";
import { wayNear, WAY_R, PAD_HALF, PAD_H0, PAD_KIND, PAD_SA, PAD_SC, PAD_SIDE, PAD_TERRACED, PAD_U_HI, PAD_U_LO, PAD_Z, loadGrade, loadPad, offsetAt, padAt, padAtU } from "./lookup.js";
import { readingWithoutStops } from "./reading.js";
import { CLIFF_KEEP_RAMP, GAS, LOT_KIND_MASK, PAD_CLUTTER_RAMP, PAD_CLUTTER_SHUT, PAD_FLAT_NEAR, PAD_RAMP, PAD_TREE_RAMP, PAD_TREE_SHUT } from "./tunables.js";

/** Where `padGroundInto` leaves the ground with the pad laid over it. Read at once, before any other call. */
export const PAD_GROUND_R = regs<R3>(3);
/** `PAD_GROUND_R` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `PAD_GROUND_R`. */
export const PAD_GROUND = readView(PAD_GROUND_R, ["h", "dx", "dz"] as const);

/** The stop's fields, loaded for the sample being answered: `lookup.ts`'s `PAD_*` slots. */
const PAD = new Float64Array(10);
/** The grade line's height and slope along z at the sample's z (`loadGrade`). */
const GRADE_R = new Float64Array(2);

/** Where the ramp over the bed ends: a constant read from the module and passed as it is (a sum made at the call would be boxed at every call). */
const RAMP_END = ROAD_BED_HALF + PAD_RAMP;
const sqrt = Math.sqrt;
const floor = Math.floor;

/**
 * The place's ground with a pull-off's pad laid over it: `sh`, `sdx`, `sdz` are the ground the stages before this one leave (height and slopes) at a point whose offset from the highway's centre line is `u` (slope `uDz`
 * along z). Leaves the result in `PAD_GROUND_R` and answers true; answers false, writing nothing, where the staged ground stands: no land-side pull-off's reach holds the point, or the weight is nothing there, or the
 * ground is being read without stops.
 */
export function padGroundInto(seed: number, z: number, u: number, uDz: number, sh: number, sdx: number, sdz: number): boolean {
  if (u <= ROAD_BED_HALF) return false;
  if (readingWithoutStops() || readingSite()) return false;
  const i = padAtU(seed, u, z);
  if (i < 0) return false;
  loadPad(i, PAD);

  if (((LOT_KIND_MASK >> (PAD[PAD_KIND] as number)) & 1) === 0 || (PAD[PAD_SIDE] as number) < 0) return false;
  const dzc = z - (PAD[PAD_Z] as number);
  const along = (dzc < 0 ? -dzc : dzc) - (PAD[PAD_HALF] as number);
  const across = u - (PAD[PAD_U_HI] as number);
  // The distance outside the flat on the three sides that have a bank: across past the pad's far edge and along past either end. (The road's side has none.)
  const dz = along > 0 ? along : 0;
  const du = across > 0 ? across : 0;
  const dist = sqrt(du * du + dz * dz);
  // The grade line here (from the nodes read when the table was held: the engine's is asked nothing).
  loadGrade(i, z, GRADE_R);
  const gH = GRADE_R[0] as number;
  const gDz = GRADE_R[1] as number;
  // The ground the engine leaves here with no pad: the staged ground with the highway's corridor cut through it (the engine's arithmetic, `corridorInto`, here, because the engine's answers a record of doubles that
  // is made anew at every store). `sV` is the corridor's smootherstep at |u|, 1 - w, and `sD` its slope in u (u is over the bed: positive).
  smootherstepInto(ROAD_BED_HALF, ROAD_CORRIDOR_HALF, u);
  const sV = STEP_R[0] as number;
  const sD = STEP_R[1] as number;
  const diff = gH - sh;
  const nH = (1 - sV) * gH + sV * sh;
  const nDx = -sD * diff + sV * sdx;
  const nDz = (1 - sV) * gDz - sD * uDz * diff + sV * sdz;
  // The plane the pad is graded to, and its partials in x and z: the grade line itself, or a terrace's own.
  const terraced = PAD[PAD_TERRACED] === 1;
  let pH = gH;
  let pDx = 0;
  let pDz = gDz;
  if (terraced) {
    pH = (PAD[PAD_H0] as number) + (PAD[PAD_SA] as number) * dzc + (PAD[PAD_SC] as number) * (u - ((PAD[PAD_U_LO] as number) + (PAD[PAD_U_HI] as number)) / 2);
    pDx = PAD[PAD_SC] as number;
    pDz = (PAD[PAD_SA] as number) + (PAD[PAD_SC] as number) * uDz;
  }
  const m = pH - nH;
  const mDx = pDx - nDx;
  const mDz = pDz - nDz;
  // The bank's width where the plane stands `m` over the land (`railBank.ts`'s `bankWidthD`, in numbers): `bV`, and its slope in m, `bDm`.
  const root = sqrt(m * m + 1);
  const q = RAIL_BANK_SLOPE * (root - 1);
  const den = RAIL_BANK_EXTRA + q;
  const bV = RAIL_BANK_MIN + (RAIL_BANK_EXTRA * q) / den;
  const bDm = ((RAIL_BANK_EXTRA * RAIL_BANK_EXTRA) / (den * den)) * ((RAIL_BANK_SLOPE * m) / root);
  // The bank's weight: 1 on the flat, easing to 0 over `B(m)` metres of distance.
  const t = dist / bV;
  if (t >= 1) return false;
  let kbV = 1;
  let kbDx = 0;
  let kbDz = 0;
  if (dist > 0) {
    const ssV = t * t * (3 - 2 * t);
    const ssD = 6 * t * (1 - t);
    kbV = 1 - ssV;
    const dDx = du / dist;
    const dDz = (du * uDz + (dzc < 0 ? -dz : dz)) / dist;
    // t = dist / B(m): its partials.
    const tDx = (dDx - t * bDm * mDx) / bV;
    const tDz = (dDz - t * bDm * mDz) / bV;
    kbDx = -ssD * tDx;
    kbDz = -ssD * tDz;
  }
  // The road's side: no weight on the bed, and a ramp over the next metre (the corridor holds the bed whatever this says).
  smootherstepInto(ROAD_BED_HALF, RAMP_END, u);
  const rV = STEP_R[0] as number;
  const rD = STEP_R[1] as number;
  const kV = kbV * rV;
  if (kV === 0) return false;
  const kDx = kbDx * rV + kbV * rD;
  const kDz = kbDz * rV + kbV * rD * uDz;
  // The answer is `staged + k (Q - staged)`; `Q` is the grade line for a pad at the grade line, and `g + (P - g) / (1 - w)` (`1 - w` being `sV`) for a terrace.
  let qH = gH;
  let qDx = 0;
  let qDz = gDz;
  if (terraced) {
    const eps = pH - gH;
    qH = gH + eps / sV;
    qDx = pDx / sV - (eps * sD) / (sV * sV);
    qDz = gDz + (pDz - gDz) / sV - (eps * sD * uDz) / (sV * sV);
  }
  const gap = qH - sh;
  PAD_GROUND_R[0] = sh + kV * gap;
  PAD_GROUND_R[1] = sdx + kDx * gap + kV * (qDx - sdx);
  PAD_GROUND_R[2] = sdz + kDz * gap + kV * (qDz - sdz);
  return true;
}

/**
 * `padGroundInto` as a record, for what asks once (a test): the answer, or null where the staged ground stands.
 */
export function padGroundD(seed: number, z: number, u: number, uDz: number, sh: number, sdx: number, sdz: number): { h: number; dx: number; dz: number } | null {
  if (!padGroundInto(seed, z, u, uDz, sh, sdx, sdz)) return null;
  return { h: PAD_GROUND_R[0] as number, dx: PAD_GROUND_R[1] as number, dz: PAD_GROUND_R[2] as number };
}

/**
 * The feature mask `mask` (the town's, with the railroad's corridor shut in it) with a pull-off's pad and drive shut in it: nothing grows on the flat (the pad and the strip to the bed, which holds the drive)
 * and the forest stands back from it, a tree's jitter and trunk's room (`PAD_TREE_SHUT`), opening over `PAD_TREE_RAMP`; ground cover and loose rock keep off by their own distances. `mask` itself where no
 * pad is near. The frame is the table's (`offsetAt`), a tenth of a metre from the engine's, small against the ramps.
 */
export function padFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  const i = padAt(seed, x, z);
  // A beach access's way down: the mask is shut about its line as about the flat.
  const wd = wayNear(seed, x, z) ? (WAY_R[0] as number) : Infinity;
  let d = wd;
  if (i >= 0) {
    loadPad(i, PAD);
    if (((LOT_KIND_MASK >> (PAD[PAD_KIND] as number)) & 1) === 1 && (PAD[PAD_SIDE] as number) >= 0) {
      const fd = flatDistance(offsetAt(x, z), z);
      if (fd < d) d = fd;
    }
  }
  if (d === Infinity) return mask;
  const tree = d < PAD_TREE_SHUT + PAD_TREE_RAMP ? (smootherstepInto(PAD_TREE_SHUT, PAD_TREE_SHUT + PAD_TREE_RAMP, d), STEP_R[0] as number) : 1;
  const clutter = d < PAD_CLUTTER_SHUT + PAD_CLUTTER_RAMP ? (smootherstepInto(PAD_CLUTTER_SHUT, PAD_CLUTTER_SHUT + PAD_CLUTTER_RAMP, d), STEP_R[0] as number) : 1;
  if (tree === 1 && clutter === 1) return mask;
  return { tree: mask.tree * tree, clutter: mask.clutter * clutter, meadow: mask.meadow * clutter, bare: mask.bare, loose: (mask.loose ?? 1) * tree };
}

/** The distance from (u, z) to the flat (`PAD` is loaded): zero on it. */
function flatDistance(u: number, z: number): number {
  const dzc = z - (PAD[PAD_Z] as number);
  const along = (dzc < 0 ? -dzc : dzc) - (PAD[PAD_HALF] as number);
  const dz = along > 0 ? along : 0;
  const lo = PAD_FLAT_NEAR - u;
  const hi = u - (PAD[PAD_U_HI] as number);
  const du = lo > 0 ? lo : hi > 0 ? hi : 0;
  return sqrt(du * du + dz * dz);
}

/**
 * The renderer's paved ground for a pull-off's flat: metres to it (a lower bound, as `townHighwayBedGround`'s is: the road's centre line leans across z by 0.57 m a metre at most, so the distance across is cut by
 * the lean of one), nothing or less on it, `Infinity` where no pull-off is near. The engine's patches of finer rock make no triangle on it.
 */
export function padPavedDistance(seed: number, x: number, z: number): number {
  const i = padAt(seed, x, z);
  if (i < 0) return Infinity;
  loadPad(i, PAD);
  if (((LOT_KIND_MASK >> (PAD[PAD_KIND] as number)) & 1) === 0 || (PAD[PAD_SIDE] as number) < 0) return Infinity;
  const d = flatDistance(offsetAt(x, z), z);
  return d <= 0 ? -1 : d * SHRINK;
}

/** The lean of the centre line bounds how much a distance across x may exceed a distance across u: `1 / sqrt(1 + 1)`, as `highwayBedGround.ts`. */
const SHRINK = 1 / sqrt(2);

/**
 * The keeps the engine is answered with: a record `{ v, dx, dz }` for each of `KEEP_LEVELS + 1` shares, made once (frozen), so that answering a keep stores nothing in any object: a record's double stored in a field, or a
 * getter's returned, allocates a number on the heap (measured: about 3 bytes a sample, for the stage's own register and for a record written in place). The share is the ease's own rounded to a 128th, with no slope: the
 * bands, kept off, would have moved the ground by 26 cm at most in the six worlds `test/roadside/stationGround.test.ts` measures, so a step of a 128th of that is 2 mm.
 */
export const KEEP_LEVELS = 128;
const KEEPS: readonly { readonly v: number; readonly dx: number; readonly dz: number }[] = Array.from({ length: KEEP_LEVELS + 1 }, (_, k) => Object.freeze({ v: k / KEEP_LEVELS, dx: 0, dz: 0 }));

/**
 * The cliff bands kept off a gas station's far side (`place.ts`, `cliffKeepD`): the engine's bands (`cliffs.ts`) are exactly zero within `CLIFF_ROAD_NEAR` (30 m) of the centre line, and a large lot reaches 50 m, so
 * past 30 m the share of the bands kept is 0 on the pad's flat and rises to 1 over `CLIFF_KEEP_RAMP` metres from it (a cubic ease of the distance, in 128ths: `KEEPS`). Answers one of `KEEPS`, or null where the stage
 * leaves the keep to the town's: no gas station's pad is near, or the point is within the bands' own zero, or the ground is being read without stops. Makes nothing.
 */
export function stopKeepD(seed: number, u: number, uDz: number, z: number): { readonly v: number; readonly dx: number; readonly dz: number } | null {
  if (u <= CLIFF_ROAD_NEAR) return null;
  if (readingWithoutStops() || readingSite()) return null;
  const i = padAtU(seed, u, z);
  if (i < 0) return null;
  loadPad(i, PAD);
  if (PAD[PAD_KIND] !== GAS || (PAD[PAD_SIDE] as number) < 0) return null;
  const dzc = z - (PAD[PAD_Z] as number);
  const along = (dzc < 0 ? -dzc : dzc) - (PAD[PAD_HALF] as number);
  const dz = along > 0 ? along : 0;
  const hi = u - (PAD[PAD_U_HI] as number);
  const du = hi > 0 ? hi : 0;
  const dist = sqrt(du * du + dz * dz);
  if (dist >= CLIFF_KEEP_RAMP) return null;
  smootherstepInto(0, CLIFF_KEEP_RAMP, dist);
  return KEEPS[floor((STEP_R[0] as number) * KEEP_LEVELS + 0.5)] as { readonly v: number; readonly dx: number; readonly dz: number };
}
