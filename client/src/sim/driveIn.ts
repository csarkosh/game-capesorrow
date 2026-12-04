/**
 * The car at the start of the run up the highway (`car/driveRun.ts`): whether it still stands there, and its rolling start, which puts
 * it at the run's speed at once, and the same car brought to rest. Who is given one, and when, is the scene's own rules' (`game/driveIn/driveWorld.ts`).
 *
 * Simulation code: `+ - * /` only.
 */
import type { DriveRun } from "./car/driveRun.js";
import { coupledRpm, TOP_GEAR } from "./car/engine.js";
import { IDLE_RPM, SHIFT_DOWN_FULL } from "./car/tuning.js";
import type { Car } from "./car/types.js";

/** Whether the car is at rest exactly at the run's start, heading along the lane. */
export function atRunStart(car: Car, run: DriveRun): boolean {
  return car.x === run.x && car.z === run.z && car.hx === run.hx && car.hz === run.hz && car.speed === 0 && car.slip === 0 && car.yaw === 0;
}

/** The gear the gearbox holds at `speed` with all the throttle given and no boost: the highest it does not change down from (`drivetrain`). */
export function heldGear(speed: number): number {
  let gear = TOP_GEAR;
  while (gear > 1 && coupledRpm(speed, gear - 1) < SHIFT_DOWN_FULL) gear--;
  return gear;
}

/** Puts the car at `speed` straight along its heading, its wheels straight whatever turn was held before, in the gear the gearbox holds there, with no change under way. The revolutions are the next step's to work out. */
export function startRolling(car: Car, speed: number): void {
  car.speed = speed;
  car.slip = 0;
  car.yaw = 0;
  car.steer = 0;
  car.gear = heldGear(speed);
  car.shift = 0;
}

/** Puts the car at rest where it stands, its wheels straight and its engine idling, with no control held. */
export function stopCar(car: Car): void {
  car.speed = 0;
  car.slip = 0;
  car.yaw = 0;
  car.steer = 0;
  car.gear = 1;
  car.shift = 0;
  car.rpm = IDLE_RPM;
  car.owed = 0;
  car.controls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
}
