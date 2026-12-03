/**
 * One tick of the car on its own: what its controls and the ground under it do to its speed, its steering, its
 * heading and its place. It reads no world; the ground arrives as a `CarEnv` (the surface's grip, traction and
 * resistance, and the slope along the heading).
 *
 * Along the heading the car is pulled by its drivetrain (`engine.ts`: an engine, a torque converter and a three-speed
 * automatic) and held back by its brakes, the air, the rolling of its tyres, the drag of soft ground and, with the
 * throttle shut, the engine. Nothing caps its speed by the ground it is on: off the road it goes as fast as that pull
 * and that resistance leave it. `FULL_SPEED` is the one limit, and the pull fades toward it.
 *
 * Sideways it is a car of two axles. Its velocity is its own (the `speed` along the heading and the `slip` across it)
 * and so is its turn rate (`yaw`). Each axle's tyres push against their own sideways slip, as hard as their share of
 * the car's weight and the ground under them allow: gently while they grip, most at a slip of a few degrees, and less
 * once they slide. The front tyres' slip is measured from where the steered wheels point, which is what turns the car;
 * the two axles' pushes, ahead of and behind the car's middle, are what turn its nose. Everything a driver can do to a
 * car comes from that one rule. Braking moves the weight forward and spends the tyres' grip, so the tail goes light
 * and steps out in a turn; power moves it back and spends the rear's grip, so a spinning rear slides; the handbrake
 * locks the rear and lets it go; on loose ground everything holds less and slides further; and at speed the narrowed
 * lock asks more of the front tyres than they have, so the car pushes wide. The steering's own help turns the front
 * wheels toward where the car is going, which is what brings a slide straight on a keyboard.
 *
 * Simulation code: `+ - * /` and `sqrt`, `min`, `max`, `abs` only.
 */
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import type { Car, CarControls, CarEnv } from "./types.js";
import { drivetrain, reverseRpm, type Pull } from "./engine.js";
import {
  AIR_DRAG, BRAKE_FRONT, BRAKE_HOLD, CG_HEIGHT, CLIMB_MAX, COUNTER_FROM, COUNTER_MOST, COUNTER_RATE, COUNTER_SLIDE, COUNTER_STEER, COUNTER_YAW, CRAWL, ENGINE_BRAKE, FULL_SPEED, GEARS,
  GOVERNOR, GRAVITY, GRIP, FRONT_LOCKED, HANDBRAKE_GRIP, LOAD_LEAST, NORMAL_USE, PEAK_LOOSE, PEAK_SLIP, REAR_BIAS, REAR_SHARE, REST_SLIP, REST_YAW,
  REAR_BRAKED, REVERSE_ACCEL, REVERSE_TOP, SLIDE_FADE, SLIDE_GRIP, SPEED_EASE, SPIN_SIDE, STEER_FADE, STEER_LOCK, STEER_RATE, STEER_RETURN, TRACK,
  WHEELBASE,
} from "./tuning.js";
import { PAVED } from "./types.js";

const abs = Math.abs;
const min = Math.min;
const max = Math.max;
const sqrt = Math.sqrt;

/** How far the front and the rear axle are from the car's centre of mass, by the share of its weight each carries at rest, and their product: the car's resistance to being turned, for each unit of its mass. */
const TO_FRONT = WHEELBASE * REAR_SHARE;
const TO_REAR = WHEELBASE * (1 - REAR_SHARE);
const TURNING = TO_FRONT * TO_REAR;
/** The steps the sideways motion is worked out in each tick: the tyres are stiff, and two steps keep a car at a crawl steady. */
const STEPS = 2;

/** The share of its most that a tyre holds at a slip of `x` peaks: rising to all of it at one peak, then falling toward `SLIDE_GRIP` as it slides. Odd in `x`. */
function hold(x: number): number {
  const m = abs(x);
  const c = m <= 1 ? m * (2 - m) : SLIDE_GRIP + (1 - SLIDE_GRIP) / (1 + SLIDE_FADE * (m - 1));
  return x < 0 ? -c : c;
}

/** The slip at which a tyre holds most, on ground of `grip`: later the looser the ground. */
function peakOn(grip: number): number {
  return PEAK_SLIP + PEAK_LOOSE * max(1 - grip / (GRIP[PAVED] as number), 0);
}

/** What is left of a tyre's sideways hold when `used` of its grip (0 to 1 and over) is spent along the heading, and no less than `least`. */
function left(used: number, least: number): number {
  const u = min(used, 1);
  return max(sqrt(1 - u * u), least);
}

/** The drivetrain's answer for the tick, reused. */
const PULL: Pull = { accel: 0, rpm: 0, spin: 0 };

/** The car put in reverse, its engine turning as the wheels and the throttle's size `t` have it. */
function inReverse(car: Car, t: number): void {
  car.gear = 0;
  car.shift = 0;
  car.rpm = reverseRpm(car.speed, t);
}

/** `value` moved toward zero by `amount`, stopping at zero. */
function toZero(value: number, amount: number): number {
  return value > 0 ? max(value - amount, 0) : min(value + amount, 0);
}

/** `value` moved toward `target` by at most `amount`. */
function toward(value: number, target: number, amount: number): number {
  return value < target ? min(value + amount, target) : max(value - amount, target);
}

/**
 * One tick of the car on its own: controls, speed, steering, heading, place. Mutates `car`. Reads no world.
 * Precondition: the heading is a unit vector.
 */
export function stepCar(car: Car, controls: CarControls, env: CarEnv): void {
  const dt = TICK_DT;
  const t = controls.throttle;

  // Steering: the lock narrows with speed; the wheels turn to it, and come back to centre faster. In a slide going forward they are
  // turned toward where the car is going as well (the slip over the speed is that direction's tangent) and against its turning, within
  // the lock, unless the handbrake is on: a driver who pulls it is throwing the car round.
  // The lock is narrowed by how fast the car travels, sliding or not, so a slide that takes speed from along the heading opens no lock.
  const fade = (car.speed * car.speed + car.slip * car.slip) / (STEER_FADE * STEER_FADE);
  let target = controls.turn * STEER_LOCK / (1 + fade);
  let helped = 0;
  if (car.speed > COUNTER_FROM && !controls.handbrake) {
    const tangent = car.slip / car.speed;
    helped = min(abs(tangent) / COUNTER_SLIDE, 1);
    const counter = COUNTER_STEER * tangent - COUNTER_YAW * car.yaw * helped;
    target += max(-COUNTER_MOST, min(COUNTER_MOST, counter));
    target = max(-STEER_LOCK, min(STEER_LOCK, target));
  }
  const hands = abs(target) < abs(car.steer) ? STEER_RETURN : STEER_RATE;
  car.steer = toward(car.steer, target, (hands + (COUNTER_RATE - hands) * helped) * dt);

  // Along the heading. The air, the tyres' rolling and soft ground hold the car back whatever it is doing. What the tyres push and
  // brake with is kept (`drive`, `braking`, m/s²): it moves the car's weight between its axles and is taken from their sideways hold.
  const before = car.speed;
  let speed = before;
  let spin = 0;
  let drive = 0;
  let braking = 0;
  const resist = AIR_DRAG * speed * speed + env.roll + env.soft * abs(speed);
  const brakes = env.traction * BRAKE_HOLD;
  if (t > 0 && speed > -0.5) {
    // The engine's pull, which fades to nothing over the last of the way to the full speed.
    drivetrain(car, controls, env, PULL);
    car.rpm = PULL.rpm;
    spin = PULL.spin;
    const net = PULL.accel - resist;
    if (net > 0) {
      const eased = net * min(max((FULL_SPEED - speed) / SPEED_EASE, 0), 1);
      speed += eased * dt;
      drive = resist + eased;
    } else {
      if (speed > 0) speed = max(speed + net * dt, 0);
      drive = PULL.accel;
    }
  } else if (t < 0 && speed > 0.5) {
    drivetrain(car, controls, env, PULL);
    car.rpm = PULL.rpm;
    braking = brakes * -t;
    speed = max(speed - braking * dt, 0);
  } else if (t < 0) {
    inReverse(car, -t);
    speed = min(speed, max(speed - REVERSE_ACCEL * -t * dt, -REVERSE_TOP));
  } else if (t > 0) {
    inReverse(car, 0);
    braking = brakes * t;
    speed = min(speed + braking * dt, 0);
  } else if (speed > 0 || (speed === 0 && car.gear > 0)) {
    // The throttle shut, going forward: the gearbox follows the speed down and the engine holds the car back, the more the lower the gear.
    drivetrain(car, controls, env, PULL);
    car.rpm = PULL.rpm;
    speed = toZero(speed, (resist + ENGINE_BRAKE * (GEARS[car.gear] as number) / (GEARS[1] as number)) * dt);
  } else {
    inReverse(car, 0);
    speed = toZero(speed, (resist + ENGINE_BRAKE) * dt);
  }
  // The handbrake locks the rear wheels: they slow the car by what their share of its weight can.
  const locked = controls.handbrake ? env.traction * REAR_SHARE : 0;
  speed = toZero(speed, locked * dt);

  // The slope. A car at rest with no throttle stays at rest; a slope too steep to climb only slows a car moving forward.
  if (!(speed === 0 && t === 0)) {
    speed -= GRAVITY * env.slope * dt;
    if (env.slope > CLIMB_MAX && before >= 0 && speed > before) speed = before;
  }
  // The one limit: a car over the full speed, which only a hill can have made it, is brought back to it.
  if (speed > FULL_SPEED) speed = max(speed - GOVERNOR * dt, FULL_SPEED);

  let hx = car.hx;
  let hz = car.hz;
  if (!(hx * hx + hz * hz > 0)) {
    // A car of no heading (which the wire refuses) is turned to +x rather than to NaN.
    hx = 1;
    hz = 0;
  }
  let u = speed;
  let w = car.slip;
  let r = car.yaw;
  if (u === 0 && abs(w) < REST_SLIP && abs(r) < REST_YAW) {
    // At rest along its heading and all but still across it: at rest.
    w = 0;
    r = 0;
  } else {
    // The weight on each axle: what the tyres push the car forward with moves it back, and what they brake with moves it forward.
    const forward = before < 0 ? -1 : 1;
    const along = drive - (braking + locked) * forward;
    const rearLoad = max(LOAD_LEAST, min(1 - LOAD_LEAST, REAR_SHARE + forward * along * CG_HEIGHT / (WHEELBASE * GRAVITY)));
    const frontLoad = 1 - rearLoad;
    // What each axle can hold sideways: its weight's share of the ground's grip, less what its tyres spend along the heading. The
    // front brakes spend the front's; the pull and the rear brakes spend the rear's, a spinning rear holds little, and a locked one less.
    const frontMost = env.front * frontLoad * left(braking * BRAKE_FRONT / (env.traction * frontLoad), FRONT_LOCKED);
    let rearSide: number;
    if (controls.handbrake) rearSide = HANDBRAKE_GRIP;
    else if (spin > 0 && controls.boost) rearSide = SPIN_SIDE;
    else rearSide = left(min((drive + braking * (1 - BRAKE_FRONT)) / (env.traction * rearLoad), controls.boost ? 1 : NORMAL_USE), braking > 0 ? REAR_BRAKED : SPIN_SIDE);
    const rearMost = env.rear * REAR_BIAS * rearLoad * rearSide;
    const frontPeak = peakOn(env.front);
    const rearPeak = peakOn(env.rear);
    // Ground that holds one side's wheels back more than the other's turns the car toward it, while it moves.
    const twist = u > 0.5 ? env.pull * TRACK / (4 * TURNING) : u < -0.5 ? -env.pull * TRACK / (4 * TURNING) : 0;
    // The steered wheels' direction is (1, steer) along and across the heading, over its length.
    const steer = car.steer;
    const wheel = sqrt(1 + steer * steer);
    const h = dt / STEPS;
    for (let i = 0; i < STEPS; i++) {
      // Each axle's sideways speed, and the front's as its steered wheels see it: along them and across them.
      const frontAcross = w + r * TO_FRONT;
      const wheelAlong = (u + steer * frontAcross) / wheel;
      const wheelAcross = (frontAcross - steer * u) / wheel;
      const rearAcross = w - r * TO_REAR;
      // The tyres push against their slip.
      const front = -frontMost * hold(wheelAcross / max(abs(wheelAlong), CRAWL) / frontPeak);
      const rear = -rearMost * hold(rearAcross / max(abs(u), CRAWL) / rearPeak);
      // The front's push is across its wheels: mostly across the car, and a little against its going. The pushes ahead of and behind the middle turn the nose.
      r += ((front / wheel * TO_FRONT - rear * TO_REAR) / TURNING + twist) * h;
      u -= front * steer / wheel * h;
      w += (front / wheel + rear) * h;
      // The heading turns under the velocity, which stays where it pointed. The right of the heading is (hz, -hx).
      const vx = hx * u + hz * w;
      const vz = hz * u - hx * w;
      const nx = hx + hz * r * h;
      const nz = hz - hx * r * h;
      const length = sqrt(nx * nx + nz * nz);
      hx = nx / length;
      hz = nz / length;
      u = vx * hx + vz * hz;
      w = vx * hz - vz * hx;
    }
  }
  car.hx = hx;
  car.hz = hz;
  car.speed = u;
  car.slip = w;
  car.yaw = r;
  car.x += (hx * u + hz * w) * dt;
  car.z += (hz * u - hx * w) * dt;

  car.controls = { throttle: controls.throttle, turn: controls.turn, handbrake: controls.handbrake, boost: controls.boost, horn: controls.horn };
}
