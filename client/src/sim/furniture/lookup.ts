/**
 * What the car meets of the highway's roadside furniture (`slots.ts`): the posts and signs it knocks down, and the guardrail that holds it. Asked for by arithmetic on z, from a small pool of slot tables
 * (typed arrays, reused: a slot is built when the car first comes to it, 250 m of road, and a lookup in a slot built makes no object), so a car that drives the highway for as long as it likes meets furniture all the way,
 * and nothing is allocated for a car's step, a terrain sample or a frame: no closure, no list, no record, the things found left in a typed register.
 *
 * - **Knocked down** (`furnitureKnock`, `furnitureTouching`): a post, a chevron's or a sign's post, a guardrail's terminal post: round things of the kinds the town has (a sign post, a diamond sign), with ids that come
 *   after every id of the town's list (`FURNITURE_ID_BASE`, and 16 for each panel step of the road). The kind's loss is `knockables.ts`'s own.
 * - **A wall** (`constrainFurniture`): each panel of guardrail is a box a hull of any radius is pushed out of, as the town's walls are (`solid.ts`, `pushOut`).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { CAR_LENGTH, CAR_WIDTH } from "../car/tuning.js";
import type { Car } from "../car/types.js";
import { FURNITURE_PANEL, FURNITURE_POST_OFF, FURNITURE_RAIL_DEPTH, FURNITURE_SLOT_STATIONS, FURNITURE_STATION } from "../town/furnitureTuning.js";
import { KNOCK_LOSS, KNOCK_RADIUS, type Knockable } from "../town/knockables.js";
import { pushOut, STRIDE, type TownSolids } from "../town/solid.js";
import { stopsEpochAsked } from "../roadside/mouth.js";
import { ASK } from "../roadside/windows.js";
import { CURVE_SIGN, GRADE_SIGN, NOTHING, ON_RAIL, P0, SEA, SLOT_LENGTH, SLOT_PANELS, SlotTable, buildSlot, reachOf, terminalHigh, terminalLow } from "./slots.js";

const floor = Math.floor;
const abs = Math.abs;
const max = Math.max;
const sqrt = Math.sqrt;

/** The least speed over the ground (m/s) at which a car knocks a thing down: `knock.ts`'s own. */
const KNOCK_FROM = 0.5;
/** How far from a station or a terminal along z the car's body can touch it: half the body's length and a radius, with room, metres. */
const REACH_Z = 4;

/**
 * The ids of the roadside furniture: from here, 16 to a panel step of the road (a station is four steps), after any id of the town's list. The furniture's ids for z of 0 or more share a range with the pull-offs' pads' near the town (`PAD_ID_BASE`), which
 * is known and left; they meet the far windows' stops' ids (from `FAR_ID_BASE`, `sim/roadside/farLattice.ts`: 2^28) only beyond z of about 1.8e8 m, 180,000 km of highway.
 */
export const FURNITURE_ID_BASE = 1 << 24;
const ID_STEP_OFFSET = 1 << 20;

/** The id of a thing at panel step `j` of the road (z = 12.5 j): its `code` is 0 for the inland side's post, 1 the sea side's, 2 to 5 a guardrail's terminal (sea low, sea high, land low, land high). */
export function furnitureId(j: number, code: number): number {
  return FURNITURE_ID_BASE + 16 * (j + ID_STEP_OFFSET) + code;
}

const POOL: SlotTable[] = [new SlotTable(), new SlotTable(), new SlotTable(), new SlotTable(), new SlotTable(), new SlotTable(), new SlotTable(), new SlotTable()];

/** The table of slot `slot` of a seed's world, from the pool (built when the pool holds another): shared, read at once and not kept. */
export function poolTable(seed: number, slot: number): SlotTable {
  const t = POOL[slot & 7] as SlotTable;
  // Under the window that holds the slot's middle (`roadside/windows.ts`): a slot laid before that window was held is laid again once it is.
  ASK[0] = slot * SLOT_LENGTH + SLOT_LENGTH / 2;
  if (t.seed !== seed || t.slot !== slot || t.epoch !== stopsEpochAsked(seed)) buildSlot(seed, slot, t);
  return t;
}

/** The terminal post's distance past a guardrail's end along its line, metres. */
export const TERMINAL_BEYOND = 0.5;

/** What `gather` leaves: how many things, and for each its id, whether it is a diamond sign (1) or a sign post (0), its x and z. */
const FOUND = new Float64Array(4 * 24);
let found = 0;

/** The index of the next free place in `FOUND` (and takes it), or -1 where it is full: the caller writes the thing's id, kind and place there. A fraction is not handed to a call (it is a number on the heap wherever the call is not folded into its caller). */
function reserve(): number {
  if (found >= 24) return -1;
  return found++;
}

/** Leaves in `FOUND` the things of the roadside whose z is within the body's reach of `z`: the posts and signs of the stations near, and the terminal posts of the panels near. Makes no object. */
function gather(seed: number, z: number): void {
  found = 0;
  const reach = reachOf(seed);
  if (z >= (reach[1] as number) && z <= (reach[2] as number)) return;
  const kLo = -floor(-(z - REACH_Z) / FURNITURE_STATION);
  const kHi = floor((z + REACH_Z) / FURNITURE_STATION);
  for (let k = kLo; k <= kHi; k++) {
    const slot = floor(k / FURNITURE_SLOT_STATIONS);
    const e = k - slot * FURNITURE_SLOT_STATIONS;
    const t = poolTable(seed, slot);
    const cx = t.cx[e * 4 + 16] as number;
    for (let s = 0; s < 2; s++) {
      const w = (s === 0 ? t.land : t.sea)[e] as number;
      if (w === NOTHING || w === ON_RAIL) continue;
      const at = reserve();
      if (at < 0) continue;
      FOUND[at * 4] = furnitureId(k * 4, s);
      FOUND[at * 4 + 1] = w === CURVE_SIGN || w === GRADE_SIGN ? 1 : 0;
      FOUND[at * 4 + 2] = cx + (s === 0 ? FURNITURE_POST_OFF : -FURNITURE_POST_OFF);
      FOUND[at * 4 + 3] = k * FURNITURE_STATION;
    }
  }
  const pLo = floor((z - REACH_Z) / FURNITURE_PANEL) - 1;
  const pHi = floor((z + REACH_Z) / FURNITURE_PANEL) + 1;
  for (let j = pLo; j <= pHi; j++) {
    const slot = floor(j / SLOT_PANELS);
    const i = j - slot * SLOT_PANELS + P0;
    const t = poolTable(seed, slot);
    for (let side = 0; side < 2; side++) {
      const fl = (t.flags[side] as Uint8Array)[i] as number;
      if (fl === 0) continue;
      const xa = (t.xa[side] as Float64Array)[i] as number;
      const za = (t.za[side] as Float64Array)[i] as number;
      const xb = (t.xb[side] as Float64Array)[i] as number;
      const zb = (t.zb[side] as Float64Array)[i] as number;
      const dx = xb - xa;
      const dz = zb - za;
      const len = sqrt(dx * dx + dz * dz);
      const ux = dx / len;
      const uz = dz / len;
      if (terminalLow(t, side, i, fl)) {
        const at = reserve();
        if (at >= 0) {
          FOUND[at * 4] = furnitureId(j, side === SEA ? 2 : 4);
          FOUND[at * 4 + 1] = 0;
          FOUND[at * 4 + 2] = xa - ux * TERMINAL_BEYOND;
          FOUND[at * 4 + 3] = za - uz * TERMINAL_BEYOND;
        }
      }
      if (terminalHigh(t, side, i, fl)) {
        const at = reserve();
        if (at >= 0) {
          FOUND[at * 4] = furnitureId(j, side === SEA ? 3 : 5);
          FOUND[at * 4 + 1] = 0;
          FOUND[at * 4 + 2] = xb + ux * TERMINAL_BEYOND;
          FOUND[at * 4 + 3] = zb + uz * TERMINAL_BEYOND;
        }
      }
    }
  }
}

/** The body `touchesFound` is asked about: its place (x, z) and heading (hx, hz), left here, not handed over in arguments (a fraction in an argument is a number on the heap wherever the call is not folded into its caller). */
const BODY = new Float64Array(4);

/** Whether the round thing at place `n` of `FOUND`, touches the body in `BODY`: `knock.ts`'s own test of a round thing. */
function touchesFound(n: number, diamond: boolean): boolean {
  const r = diamond ? R_DIAMOND : R_POST;
  const dx = (FOUND[n * 4 + 2] as number) - (BODY[0] as number);
  const dz = (FOUND[n * 4 + 3] as number) - (BODY[1] as number);
  const hx = BODY[2] as number;
  const hz = BODY[3] as number;
  return abs(dx * hx + dz * hz) < CAR_LENGTH / 2 + r && abs(dx * hz - dz * hx) < CAR_WIDTH / 2 + r;
}

/** What the knockable kinds of the roadside lose a car: a diamond sign is the town's `pavement ends`, the rest its `sign post`. */
const LOSS_POST = KNOCK_LOSS["sign post"];
const LOSS_DIAMOND = KNOCK_LOSS["pavement ends"];
const R_POST = KNOCK_RADIUS["sign post"];
const R_DIAMOND = KNOCK_RADIUS["pavement ends"];

/**
 * The hits of one tick: the car as the tick leaves it, against where it stood as the tick began, as `knockCar` does for the town's: each post or sign its body touches now and did not then takes its
 * share of the car's speed (mutating `car.speed` and `car.slip`). Answers how many it hit. Makes no object.
 */
export function furnitureKnock(seed: number, car: Car, fromX: number, fromZ: number, fromHx: number, fromHz: number): number {
  if (car.speed * car.speed + car.slip * car.slip < KNOCK_FROM * KNOCK_FROM) return 0;
  gather(seed, car.z);
  let hits = 0;
  for (let n = 0; n < found; n++) {
    const diamond = FOUND[n * 4 + 1] === 1;
    BODY[0] = car.x;
    BODY[1] = car.z;
    BODY[2] = car.hx;
    BODY[3] = car.hz;
    if (!touchesFound(n, diamond)) continue;
    BODY[0] = fromX;
    BODY[1] = fromZ;
    BODY[2] = fromHx;
    BODY[3] = fromHz;
    if (touchesFound(n, diamond)) continue;
    const over = sqrt(car.speed * car.speed + car.slip * car.slip);
    if (over <= 0) break;
    const loss = diamond ? LOSS_DIAMOND : LOSS_POST;
    const keep = max(over * (1 - (loss[0] as number)) - (loss[1] as number), 0) / over;
    car.speed *= keep;
    car.slip *= keep;
    hits++;
  }
  return hits;
}

/** The one record a callback of `furnitureTouching` is handed: the same object each time, to be read at once. */
const SCRATCH = { id: 0, kind: "sign post", x: 0, z: 0, r: R_POST, box: false, ux: 1, uz: 0, hu: R_POST, hv: R_POST, px: 0, pz: 0 } as { -readonly [P in keyof Knockable]: Knockable[P] };

/**
 * Calls `each` with every post and sign of the roadside that touches a car's body at (x, z) heading (hx, hz), as `touching` does the town's: through one record, the same object each call (the caller reads it at
 * once and keeps nothing of it). The screen and the car's ear read this.
 */
export function furnitureTouching(seed: number, x: number, z: number, hx: number, hz: number, each: (k: Knockable) => void): void {
  gather(seed, z);
  // `each` may ask again (the pool and the register are shared): the things found are copied out first.
  const n = found;
  if (n === 0) return;
  for (let i = 0; i < n; i++) {
    const diamond = FOUND[i * 4 + 1] === 1;
    const r = diamond ? R_DIAMOND : R_POST;
    const px = FOUND[i * 4 + 2] as number;
    const pz = FOUND[i * 4 + 3] as number;
    BODY[0] = x;
    BODY[1] = z;
    BODY[2] = hx;
    BODY[3] = hz;
    if (!touchesFound(i, diamond)) continue;
    SCRATCH.id = FOUND[i * 4] as number;
    SCRATCH.kind = diamond ? "pavement ends" : "sign post";
    SCRATCH.x = px;
    SCRATCH.z = pz;
    SCRATCH.r = r;
    SCRATCH.hu = r;
    SCRATCH.hv = r;
    SCRATCH.px = px;
    SCRATCH.pz = pz;
    each(SCRATCH);
  }
}

/** One panel's box, left where `pushOut` reads a building's: centre, unit along, half extents along and across. */
const WALL = { rects: new Float64Array(STRIDE) } as unknown as TownSolids;
const WALL_RECTS = (WALL as unknown as { rects: Float64Array }).rects;
/** A panel's box is this much longer than its chord each end, so that two panels on a bend leave no gap. */
const WALL_LAP = 0.05;

type Point = { x: number; y: number; z: number };

/**
 * Holds a hull of `radius` out of the guardrail's panels near it: the panels within reach of its z, each pushed out of as a box (the town's rule, `pushOut`), the velocity's part into the wall taken away.
 * Answers whether it moved the hull. Makes no object.
 */
export function constrainFurniture(seed: number, pos: Point, vel: Point, radius: number): boolean {
  const reach = reachOf(seed);
  const z = pos.z;
  if (z >= (reach[1] as number) && z <= (reach[2] as number)) return false;
  const pLo = floor((z - radius - 1) / FURNITURE_PANEL);
  const pHi = floor((z + radius + 1) / FURNITURE_PANEL);
  let moved = false;
  for (let j = pLo; j <= pHi; j++) {
    const slot = floor(j / SLOT_PANELS);
    const i = j - slot * SLOT_PANELS + P0;
    const t = poolTable(seed, slot);
    for (let side = 0; side < 2; side++) {
      if ((t.flags[side] as Uint8Array)[i] === 0) continue;
      const xa = (t.xa[side] as Float64Array)[i] as number;
      const za = (t.za[side] as Float64Array)[i] as number;
      const dx = ((t.xb[side] as Float64Array)[i] as number) - xa;
      const dz = ((t.zb[side] as Float64Array)[i] as number) - za;
      const len = sqrt(dx * dx + dz * dz);
      // Far from the panel's line in x: nothing to push out of.
      if (abs(pos.x - xa - dx / 2) > abs(dx) / 2 + radius + FURNITURE_RAIL_DEPTH + 1) continue;
      WALL_RECTS[0] = xa + dx / 2;
      WALL_RECTS[1] = za + dz / 2;
      WALL_RECTS[2] = dx / len;
      WALL_RECTS[3] = dz / len;
      WALL_RECTS[4] = len / 2 + WALL_LAP;
      WALL_RECTS[5] = FURNITURE_RAIL_DEPTH / 2;
      if (pushOut(WALL, 0, pos, vel, radius)) moved = true;
    }
  }
  return moved;
}

