/**
 * The run up the highway: the stretch of the coast highway's northbound lane that the opening's car drives itself along toward the
 * town, a pure function of the world's seed and the scene's length.
 *
 * The hand-over is `DRIVE_LEAD_M` south of the town's southernmost block, and the start is as far south of that, along the lane, as
 * the car goes in the scene at `DRIVE_SPEED`. Nothing may stand within `CLEAR` m of the lane's centre from the start to the first
 * block. Where something does, the start is moved north to the nearest z past it and the speed drops, so that the scene keeps its length.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only; the cache is only a lookup.
 */
import { knockablesFor } from "../town/knockables.js";
import { planFor } from "../town/planFor.js";
import { RAIL_BED_HALF, railCenterX } from "../town/rail.js";
import { crossingsFor } from "../town/railCrossings.js";
import { trestleNear } from "../town/railSpans.js";
import { roadCentreX, RURAL_HALF } from "../town/roadCentre.js";
import { siteFor } from "../town/siteFor.js";
import { constrainCircle } from "../town/solid.js";
import { groundCar, newCar, walkGround } from "./start.js";
import { surfaceAt } from "./surface.js";
import { PAVED, type Car } from "./types.js";

const abs = Math.abs;
const min = Math.min;
const sqrt = Math.sqrt;

/** The speed the car holds, m/s, and how far before the town's first blocks the player is given the wheel, metres. */
export const DRIVE_SPEED = 22, DRIVE_LEAD_M = 300;

/** How near the lane's centre nothing may stand, metres. */
const CLEAR = 4;
/** The step along z at which the lane is walked and looked at, metres. */
const STEP = 1;

export type DriveRun = {
  /** The start in the world, and the heading there, a unit vector along the lane. */
  readonly x: number;
  readonly z: number;
  readonly hx: number;
  readonly hz: number;
  /** The speed to hold, m/s. */
  readonly speed: number;
  /** The metres along the lane from the start to the hand-over. */
  readonly length: number;
  readonly handoverZ: number;
  /** The z of the town's southernmost block. */
  readonly townZ: number;
};

/** The centre of the lane a car heading north keeps to, at z: east of the highway's centre line by half a lane. */
function laneX(seed: number, z: number): number {
  return roadCentreX(seed, z) + RURAL_HALF / 2;
}

const POS = { x: 0, y: 0, z: 0 };
const VEL = { x: 0, y: 0, z: 0 };

/** Whether the lane at z is paved, with no building, prop, knockable, crossing or trestle within `CLEAR` m of its centre. */
function clearAt(seed: number, z: number): boolean {
  const x = laneX(seed, z);
  if (surfaceAt(seed, x, z) !== PAVED) return false;
  POS.x = x;
  POS.y = 0;
  POS.z = z;
  VEL.x = 0;
  VEL.y = 0;
  VEL.z = 0;
  if (constrainCircle(seed, POS, VEL, CLEAR)) return false;
  for (const k of knockablesFor(seed).list) {
    const dx = k.x - x;
    const dz = k.z - z;
    if (dx * dx + dz * dz <= (CLEAR + k.r) * (CLEAR + k.r)) return false;
  }
  for (const c of crossingsFor(planFor(seed), seed, siteFor(seed).anchor)) {
    const dx = c.x - x;
    const dz = c.z - z;
    if (dx * dx + dz * dz <= (CLEAR + c.width / 2) * (CLEAR + c.width / 2)) return false;
  }
  return abs(railCenterX(seed, z) - x) - RAIL_BED_HALF > CLEAR || !trestleNear(seed, z, z);
}

const RUNS = new Map<string, DriveRun>();

/** The run of a world seed for a scene of `seconds` to the hand-over, made once. */
export function driveRun(seed: number, seconds: number): DriveRun {
  const key = `${seed}:${seconds}`;
  let made = RUNS.get(key);
  if (made === undefined) {
    made = findRun(seed, seconds);
    RUNS.set(key, made);
  }
  return made;
}

/**
 * The search behind `driveRun`, not kept: `clear` says whether the lane at a z is free (the world's own answer unless a test gives another).
 * Throws where the lane is not clear between the hand-over and the town, or straight south of the hand-over: no start would do.
 */
export function findRun(seed: number, seconds: number, clear: (seed: number, z: number) => boolean = clearAt): DriveRun {
  const { anchor } = siteFor(seed);
  let townZ = Infinity;
  for (const b of planFor(seed).blocks) for (const p of b.polygon) townZ = min(townZ, anchor.z + p.z);
  const handoverZ = townZ - DRIVE_LEAD_M;
  // The lead is the hand-over's: with something standing on it there is no run to make.
  for (let z = townZ; z >= handoverZ; z -= STEP) if (!clear(seed, z)) throw new Error(`seed ${seed}: the highway is not clear at z ${z}, between the hand-over and the town`);
  // South along the lane from the hand-over, until the scene's length is walked or something stands in the way.
  const full = DRIVE_SPEED * seconds;
  let z = handoverZ;
  let length = 0;
  while (length < full) {
    const next = z - STEP;
    if (!clear(seed, next)) break;
    const dx = laneX(seed, z) - laneX(seed, next);
    const step = sqrt(dx * dx + STEP * STEP);
    const part = min(1, (full - length) / step);
    z -= STEP * part;
    length = part < 1 ? full : length + step;
  }
  if (length <= 0) throw new Error(`seed ${seed}: the highway is not clear south of the hand-over`);
  const dx = laneX(seed, z + STEP) - laneX(seed, z);
  const d = sqrt(dx * dx + STEP * STEP);
  const speed = length / seconds;
  return { x: laneX(seed, z), z, hx: dx / d, hz: STEP / d, speed, length: speed * seconds, handoverZ, townZ };
}

/** The car at the run's start, heading north along the lane, at rest on the ground with its seats empty. */
export function runCar(seed: number, seconds: number): Car {
  const run = driveRun(seed, seconds);
  const car = newCar(seed, 1);
  car.x = run.x;
  car.z = run.z;
  car.hx = run.hx;
  car.hz = run.hz;
  groundCar(walkGround(seed), car);
  return car;
}

/** The run's start as the game's start: where the first player and the world around them begin, facing north (a yaw of 0 is +z). */
export function driveStart(seed: number, seconds: number): { x: number; z: number; yaw: number } {
  const run = driveRun(seed, seconds);
  return { x: run.x, z: run.z, yaw: 0 };
}
