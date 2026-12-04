/**
 * The run up the highway: the stretch of the coast highway's northbound lane that the opening's car drives itself along toward the
 * town, a pure function of the world's seed and the scene's length.
 *
 * The hand-over is `DRIVE_LEAD_M` south of the town's edge on the lane (its southernmost block, or, where the town's railroad crosses the
 * highway within `DRIVE_LEAD_M` south of that, the first metre of the lane the crossing touches: `townEdge`), and the start is as far south of that, along the lane, as
 * the car goes in the scene at `DRIVE_SPEED`. Nothing may stand within `CLEAR` m of the lane's centre from the start to
 * `DRIVE_CLEAR_PAST_M` past the hand-over. Where something stands south of the hand-over, the start is moved north to the nearest z past it
 * and the speed drops, so that the scene keeps its length. A world where that would be slower than `DRIVE_LEAST_SPEED`, or where the road
 * past the hand-over is not clear, has no run: null, and no scene. Nothing here throws.
 *
 * Simulation code: `+ - * /`, `min`, `sqrt` only; the cache is only a lookup.
 */
import { knockablesFor } from "../town/knockables.js";
import { planFor } from "../town/planFor.js";
import { crossingsFor } from "../town/railCrossings.js";
import { roadCentreX, RURAL_HALF } from "../town/roadCentre.js";
import { siteFor } from "../town/siteFor.js";
import { constrainCircle } from "../town/solid.js";
import { groundCar, newCar, walkGround } from "./start.js";
import { surfaceAt } from "./surface.js";
import { PAVED, type Car } from "./types.js";

const min = Math.min;
const sqrt = Math.sqrt;

/** The speed the car holds, m/s, and how far before the town's first blocks the player is given the wheel, metres. */
export const DRIVE_SPEED = 22, DRIVE_LEAD_M = 300;
/** The slowest run that is still a scene, m/s. */
export const DRIVE_LEAST_SPEED = 14;
/**
 * How far past the hand-over's place the lane must be clear, metres: more than the car goes by itself where the hand-over comes as late as it
 * can (8 s of a sentence spoken again after a pause, 176 m) and the car then carries on for its 4 s (88 m).
 */
export const DRIVE_CLEAR_PAST_M = 270;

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
  /** The z of the town's edge on the lane: its southernmost block's, or a railroad crossing's just south of it (`townEdge`). */
  readonly townZ: number;
};

/** The centre of the lane a car heading north keeps to, at z: east of the highway's centre line by half a lane. */
function laneX(seed: number, z: number): number {
  return roadCentreX(seed, z) + RURAL_HALF / 2;
}

const POS = { x: 0, y: 0, z: 0 };
const VEL = { x: 0, y: 0, z: 0 };

/** Whether a railroad crossing stands within `CLEAR` m of the place (x, z), its width's half added. */
function crossingAt(seed: number, x: number, z: number): boolean {
  for (const c of crossingsFor(planFor(seed), seed, siteFor(seed).anchor)) {
    const dx = c.x - x;
    const dz = c.z - z;
    if (dx * dx + dz * dz <= (CLEAR + c.width / 2) * (CLEAR + c.width / 2)) return true;
  }
  return false;
}

/**
 * The z where the town begins on the lane: its southernmost block's, unless the town's railroad crosses the highway within `DRIVE_LEAD_M`
 * south of it (the estuary town's spur may), where it is the southernmost metre of the lane that a crossing touches, walked south from the
 * blocks a metre at a time. The hand-over is a lead short of the first of the town the car meets, so the lane past it stays clear.
 */
export function townEdge(seed: number): number {
  const { anchor } = siteFor(seed);
  let least = Infinity;
  for (const b of planFor(seed).blocks) for (const p of b.polygon) least = min(least, anchor.z + p.z);
  let edge = least;
  for (let z = least; z >= least - DRIVE_LEAD_M; z -= STEP) if (crossingAt(seed, laneX(seed, z), z)) edge = z;
  return edge;
}

/** Whether the place (x, z) is paved, with no building, prop, knockable or railroad crossing within `CLEAR` m of it. The main line's trestles are not asked: the line runs 16 m seaward of the highway's centre, so never near the lane. */
export function clearAt(seed: number, x: number, z: number): boolean {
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
  return !crossingAt(seed, x, z);
}

const RUNS = new Map<string, DriveRun | null>();

/** The run of a world seed for a scene of `seconds` to the hand-over, made once; null where the world has none. */
export function driveRun(seed: number, seconds: number): DriveRun | null {
  const key = `${seed}:${seconds}`;
  let made = RUNS.get(key);
  if (made === undefined) {
    made = findRun(seed, seconds);
    RUNS.set(key, made);
  }
  return made;
}

/** The search behind `driveRun`, not kept: `clear` says whether the lane at (x, z) is free (the world's own answer unless a test gives another). */
export function findRun(seed: number, seconds: number, clear: (seed: number, x: number, z: number) => boolean = clearAt): DriveRun | null {
  const townZ = townEdge(seed);
  const handoverZ = townZ - DRIVE_LEAD_M;
  for (let d = 0; d <= DRIVE_CLEAR_PAST_M; d += STEP) if (!clear(seed, laneX(seed, handoverZ + d), handoverZ + d)) return null;
  // South along the lane from the hand-over, until the scene's length is walked or something stands in the way.
  const full = DRIVE_SPEED * seconds;
  let z = handoverZ;
  let length = 0;
  while (length < full) {
    const next = z - STEP;
    const nextX = laneX(seed, next);
    if (!clear(seed, nextX, next)) break;
    const dx = laneX(seed, z) - nextX;
    const step = sqrt(dx * dx + STEP * STEP);
    const part = min(1, (full - length) / step);
    z -= STEP * part;
    length = part < 1 ? full : length + step;
  }
  // A full run's speed is the drive's own, not `full / seconds`, which can come out a bit over or under it.
  const speed = length === full ? DRIVE_SPEED : length / seconds;
  if (!(length > 0 && speed >= DRIVE_LEAST_SPEED)) return null;
  const dx = laneX(seed, z + STEP) - laneX(seed, z);
  const d = sqrt(dx * dx + STEP * STEP);
  return { x: laneX(seed, z), z, hx: dx / d, hz: STEP / d, speed, length: speed * seconds, handoverZ, townZ };
}

/** The car at the run's start, heading north along the lane, at rest on the ground with its seats empty; null where the world has no run. */
export function runCar(seed: number, seconds: number): Car | null {
  const run = driveRun(seed, seconds);
  if (run === null) return null;
  const car = newCar(seed, 1);
  car.x = run.x;
  car.z = run.z;
  car.hx = run.hx;
  car.hz = run.hz;
  groundCar(walkGround(seed), car);
  return car;
}

/** The run's start as the game's start: where the first player and the world around them begin, facing north (a yaw of 0 is +z); null where the world has no run. */
export function driveStart(seed: number, seconds: number): { x: number; z: number; yaw: number } | null {
  const run = driveRun(seed, seconds);
  if (run === null) return null;
  return { x: run.x, z: run.z, yaw: 0 };
}
