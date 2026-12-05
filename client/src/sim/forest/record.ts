/**
 * The record of a forest cell's place: whether one stands in the cell's glade, its kind, variant and facing, and the ground it stands on. Made on first ask, outside any terrain sample, from the
 * engine's ground, the highway's centre line, the valley roads and the town's reach (all pure, so every thread agrees), and kept in a small pool of typed arrays per thread. A record made again after
 * the pool evicted it is the same to the bit. Nothing reads it yet.
 */
import { inlandRoadAt, inlandRoadValley, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { beyondTown } from "../town/clearing.js";
import { cellHash, GLADE_R, gladeInto } from "./cells.js";
import { KIND_CABIN, KIND_CAMP, KIND_LOOKOUT, KIND_NONE, WHY_FAR, WHY_LOW, WHY_NO_GLADE, WHY_PLACE, WHY_ROAD, WHY_STEEP, WHY_TOWN, WHY_VALLEY } from "./kinds.js";
import { FOREST_SALT } from "./tunables.js";

/** The steepest a glade's ground may be (rise over run), measured over `SLOPE_REACH` metres either side of the centre. */
export const SLOPE_MAX = 0.22;
export const SLOPE_REACH = 8;
/** The least height over the sea of the centre. */
export const SEA_MIN = 4;
/** A place keeps this far inland of the highway's centre line. */
export const ROAD_KEEP = 250;
/** A valley's floor: within this of the road inland's centre in z, and under its grade plus `VALLEY_OVER`. */
export const VALLEY_NEAR = 1100;
export const VALLEY_OVER = 14;
/** The town's reach plus this margin is held clear. */
export const TOWN_MARGIN = 150;
/** A lookout stands where the ground this far east, west, north and south is under the centre's height less `TOP_OVER`. */
export const TOP_REACH = 160;
export const TOP_OVER = 1;
/** Past this x no cell is a place, and no valley function is asked (the engine's valley sample throws near 250 km). */
export const FOREST_MAX_X = 200000;
/** The pool's slots. */
export const POOL = 16;

export const PLACE_KIND = new Uint8Array(POOL);
export const PLACE_VARIANT = new Uint8Array(POOL);
export const PLACE_FACING = new Uint8Array(POOL);
export const PLACE_WHY = new Uint8Array(POOL);
export const PLACE_X = new Float64Array(POOL);
export const PLACE_Z = new Float64Array(POOL);
export const PLACE_H = new Float64Array(POOL);

const KEY_SEED = new Float64Array(POOL);
const KEY_I = new Int32Array(POOL);
const KEY_J = new Int32Array(POOL);
const FILLED = new Uint8Array(POOL);
/** The tick of each slot's last ask; the clock is `CLOCK[0]`. */
const USED = new Float64Array(POOL);
const CLOCK = new Float64Array(2);

/** How many records this thread has made. */
export function placesMade(): number {
  return CLOCK[1] as number;
}

/** The slot holding cell `(i, j)`'s record, or -1. */
export function held(seed: number, i: number, j: number): number {
  for (let s = 0; s < POOL; s++) {
    if (FILLED[s] === 1 && KEY_I[s] === i && KEY_J[s] === j && KEY_SEED[s] === seed) {
      CLOCK[0] = (CLOCK[0] as number) + 1;
      USED[s] = CLOCK[0] as number;
      return s;
    }
  }
  return -1;
}

const ground = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;

/** Whether `(x, z)` and the four points `TOWN_MARGIN` from it are all outside the town's reach. */
function clearOfTown(seed: number, x: number, z: number): boolean {
  return beyondTown(seed, x, z) && beyondTown(seed, x + TOWN_MARGIN, z) && beyondTown(seed, x - TOWN_MARGIN, z) && beyondTown(seed, x, z + TOWN_MARGIN) && beyondTown(seed, x, z - TOWN_MARGIN);
}

/** Whether the centre `(x, z)` at height `h` is on the floor of the road inland of a valley near `z`. */
function onValleyFloor(seed: number, x: number, z: number, h: number): boolean {
  const k0 = inlandRoadValley(seed, z);
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const road = inlandRoadAt(seed, k, x);
    if (road !== null && Math.abs(road.centreZ - z) < VALLEY_NEAR && h < road.grade + VALLEY_OVER) return true;
  }
  return false;
}

/** Makes cell `(i, j)`'s record in the slot least recently asked, by the rules in this order; the first that holds sets the reason. */
function make(seed: number, i: number, j: number): number {
  let s = 0;
  for (let t = 1; t < POOL; t++) if ((USED[t] as number) < (USED[s] as number)) s = t;
  CLOCK[1] = (CLOCK[1] as number) + 1;
  CLOCK[0] = (CLOCK[0] as number) + 1;
  USED[s] = CLOCK[0] as number;
  KEY_SEED[s] = seed;
  KEY_I[s] = i;
  KEY_J[s] = j;
  FILLED[s] = 1;
  PLACE_KIND[s] = KIND_NONE;
  PLACE_VARIANT[s] = 0;
  PLACE_FACING[s] = 0;
  PLACE_X[s] = 0;
  PLACE_Z[s] = 0;
  PLACE_H[s] = 0;
  if (!gladeInto(seed, i, j)) {
    PLACE_WHY[s] = WHY_NO_GLADE;
    return s;
  }
  const x = GLADE_R[0] as number;
  const z = GLADE_R[1] as number;
  PLACE_X[s] = x;
  PLACE_Z[s] = z;
  if (x > FOREST_MAX_X) {
    PLACE_WHY[s] = WHY_FAR;
    return s;
  }
  if (!clearOfTown(seed, x, z)) {
    PLACE_WHY[s] = WHY_TOWN;
    return s;
  }
  if (x < roadCenterX(seed, z) + ROAD_KEEP) {
    PLACE_WHY[s] = WHY_ROAD;
    return s;
  }
  const h = ground(seed, x, z);
  PLACE_H[s] = h;
  if (h < SEA_MIN) {
    PLACE_WHY[s] = WHY_LOW;
    return s;
  }
  if (onValleyFloor(seed, x, z, h)) {
    PLACE_WHY[s] = WHY_VALLEY;
    return s;
  }
  const slope = Math.max(
    Math.abs(ground(seed, x + SLOPE_REACH, z) - h),
    Math.abs(ground(seed, x - SLOPE_REACH, z) - h),
    Math.abs(ground(seed, x, z + SLOPE_REACH) - h),
    Math.abs(ground(seed, x, z - SLOPE_REACH) - h),
  ) / SLOPE_REACH;
  if (slope > SLOPE_MAX) {
    PLACE_WHY[s] = WHY_STEEP;
    return s;
  }
  PLACE_WHY[s] = WHY_PLACE;
  const parity = (i + 2 * j) & 1;
  const lookTop = h - TOP_OVER;
  const top = ground(seed, x + TOP_REACH, z) < lookTop && ground(seed, x - TOP_REACH, z) < lookTop && ground(seed, x, z + TOP_REACH) < lookTop && ground(seed, x, z - TOP_REACH) < lookTop;
  if (top) {
    PLACE_KIND[s] = KIND_LOOKOUT;
    PLACE_VARIANT[s] = (i + 2 * j) & 3;
  } else {
    PLACE_KIND[s] = parity === 0 ? KIND_CABIN : KIND_CAMP;
    PLACE_VARIANT[s] = (j + (cellHash(seed ^ FOREST_SALT, i, 0) & 3)) & 3;
  }
  PLACE_FACING[s] = (cellHash(seed, i, j) >>> 4) & 15;
  return s;
}

/** The pool slot holding cell `(i, j)`'s record, made on first ask. Never call inside a terrain sample. */
export function forestPlace(seed: number, i: number, j: number): number {
  const s = held(seed, i, j);
  if (s >= 0) return s;
  return make(seed, i, j);
}
