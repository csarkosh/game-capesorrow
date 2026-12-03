/**
 * The car's drivetrain: an engine with a torque curve, a torque converter, and a three-speed automatic gearbox. `drivetrain`
 * is one tick of it: it chooses the gear, and says what the engine pulls the car with along its heading, what the engine
 * turns at, and how much of the pull the driven tyres could not put down.
 *
 * The engine's revolutions are worked out from the speed, the gear and the throttle each tick and are kept nowhere: the
 * converter lets the engine turn faster than the gearbox (at a standstill it turns at the stall speed the throttle asks
 * for, and multiplies the torque), and once the gearbox has caught up the two turn nearly together. The only things kept
 * are the gear and the ticks left of a change (`car.gear`, `car.shift`), so a joined machine's replay needs no more than
 * the car's record. The gearbox decides by the revolutions the wheels would turn it at, never by the engine's own, so
 * spinning wheels change no gear.
 *
 * Simulation code: `+ - * /`, `min`, `max` only.
 */
import {
  AXLE, CG_HEIGHT, CONVERTER_COUPLED, CONVERTER_GAIN, CONVERTER_SLIP, DRIVE_EFF, DRIVE_RADIUS, GEARS, GRAVITY, IDLE_RPM, KICK_RPM, MASS,
  MOST_RPM, NORMAL_SPIN, NORMAL_THROTTLE, REAR_SHARE, RED_RPM, SHIFT_DOWN_FULL, SHIFT_DOWN_LIGHT, SHIFT_PULL, SHIFT_TICKS, SHIFT_UP_BOOST,
  SHIFT_UP_FULL, SHIFT_UP_LIGHT, SPIN_HOLD, STALL_RPM, TORQUE_NM, TORQUE_RPM, WHEELBASE,
} from "./tuning.js";
import type { Car, CarControls, CarEnv } from "./types.js";

const min = Math.min;
const max = Math.max;

/** Revolutions a minute for each radian a second. */
const RPM = 30 / Math.PI;

/** The top gear. */
export const TOP_GEAR = GEARS.length - 1;

/**
 * How much heavier the car is to the engine in each gear than its mass alone: the wheels, the shafts and the engine itself
 * must be spun up too, the more the lower the gear.
 */
const INERTIA: readonly number[] = GEARS.map((ratio) => 1.04 + 0.0025 * ratio * AXLE * ratio * AXLE);

/** What a tick of the drivetrain gives: the pull along the heading before any resistance (m/s²), the engine's revolutions a minute, and the share of the pull lost to wheelspin (0 to 1). */
export type Pull = { accel: number; rpm: number; spin: number };

/** The engine's torque at full throttle (N m) at `rpm`: the table, straight between its points, its first value below it and nothing past its end. */
export function torqueAt(rpm: number): number {
  const last = TORQUE_RPM.length - 1;
  if (rpm <= (TORQUE_RPM[0] as number)) return TORQUE_NM[0] as number;
  for (let i = 1; i <= last; i++) {
    const hi = TORQUE_RPM[i] as number;
    if (rpm <= hi) {
      const lo = TORQUE_RPM[i - 1] as number;
      const a = TORQUE_NM[i - 1] as number;
      return a + ((TORQUE_NM[i] as number) - a) * (rpm - lo) / (hi - lo);
    }
  }
  return 0;
}

/** The revolutions a minute the wheels turn the gearbox's input at, at `speed` (m/s, taken as its size) in `gear`. */
export function coupledRpm(speed: number, gear: number): number {
  return max(speed, -speed) * (GEARS[gear] as number) * AXLE * RPM / DRIVE_RADIUS;
}

/** The most the driven wheels can put down on ground of `traction`, m/s²: their share of the weight, and what the pull itself moves back on to them. */
export function tractionLimit(traction: number): number {
  return traction * REAR_SHARE / (1 - traction / GRAVITY * CG_HEIGHT / WHEELBASE);
}

/**
 * The engine's revolutions with the gearbox turning at `coupled` and the pedal at `pedal` (0 to 1): the stall speed the pedal asks
 * for while the gearbox is slower than that, and a little over the gearbox once it has caught up.
 */
function engineRpm(coupled: number, pedal: number): number {
  return max(coupled / CONVERTER_SLIP, IDLE_RPM + pedal * (STALL_RPM - IDLE_RPM));
}

/**
 * One tick of the drivetrain of a car going forward or at rest: the gear chosen (`car.gear` and `car.shift` are changed), and the
 * pull, the revolutions and the wheelspin written to `out`. `speed` is the car's speed along its heading, taken as no less than 0.
 * A throttle of 0 or less is a shut one: the gearbox still follows the speed, and the pull is 0.
 */
export function drivetrain(car: Car, controls: CarControls, env: CarEnv, out: Pull): void {
  const speed = max(car.speed, 0);
  const t = max(controls.throttle, 0);
  const pedal = controls.boost ? t : t * NORMAL_THROTTLE;

  // The gearbox. Out of reverse at once; then one change at a time, each taking `SHIFT_TICKS`.
  if (car.gear < 1) {
    car.gear = 1;
    car.shift = 0;
  }
  if (car.shift > 0) {
    car.shift--;
  } else {
    let gear = car.gear;
    if (controls.boost && t > 0) {
      // Held to the red line, and kicked down to the lowest gear the engine can take.
      if (gear < TOP_GEAR && coupledRpm(speed, gear) >= SHIFT_UP_BOOST) gear++;
      else while (gear > 1 && coupledRpm(speed, gear - 1) < KICK_RPM) gear--;
    } else {
      const up = SHIFT_UP_LIGHT + (SHIFT_UP_FULL - SHIFT_UP_LIGHT) * t;
      const down = SHIFT_DOWN_LIGHT + (SHIFT_DOWN_FULL - SHIFT_DOWN_LIGHT) * t;
      if (gear < TOP_GEAR && coupledRpm(speed, gear) >= up) gear++;
      else if (gear > 1 && coupledRpm(speed, gear - 1) < down) gear--;
    }
    if (gear !== car.gear) {
      car.gear = gear;
      car.shift = SHIFT_TICKS;
    }
  }

  // The engine and the converter.
  const coupled = coupledRpm(speed, car.gear);
  const rpm = engineRpm(coupled, pedal);
  const behind = max(1 - coupled / rpm / CONVERTER_COUPLED, 0);
  let accel = torqueAt(rpm) * pedal * (1 + CONVERTER_GAIN * behind) * (GEARS[car.gear] as number) * AXLE * DRIVE_EFF
    / (DRIVE_RADIUS * MASS * (INERTIA[car.gear] as number));
  if (car.shift > 0) accel *= SHIFT_PULL;

  // What the tyres can put down. The rest is wheelspin: the engine runs away toward the red line, and a driver without `boost` eases off most of it.
  // A climb is held on the engine's pull, and the tyres' limit is on what is left to gather speed with: ground the engine can climb is
  // climbed whatever it is made of, as it was before the car had an engine, and loose ground is slow to gather speed on, not a wall.
  const limit = tractionLimit(env.traction) + GRAVITY * max(env.slope, 0);
  let spin = 0;
  if (accel > limit) {
    spin = (accel - limit) / accel;
    if (controls.boost) accel = limit * SPIN_HOLD;
    else {
      accel = limit;
      spin *= NORMAL_SPIN;
    }
  }
  out.accel = accel;
  out.rpm = min(rpm + spin * max(RED_RPM - rpm, 0), MOST_RPM);
  out.spin = spin;
}

/** The engine's revolutions in reverse or rolling back, with the throttle's size `t` (0 to 1): the converter's stall for a part throttle, or what the wheels turn it at. */
export function reverseRpm(speed: number, t: number): number {
  return min(engineRpm(coupledRpm(speed, 0), t * NORMAL_THROTTLE), MOST_RPM);
}
