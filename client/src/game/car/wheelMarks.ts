/**
 * What the car's wheels leave on the ground off the road: grass pressed down along the path each wheel really took, and
 * earth torn where a wheel spun, locked or slid. It is drawn only (the engine's ground marks, `game/groundMarks.ts`
 * there): nothing of the simulation reads it. Every screen works it out for every car it draws, from the car's own
 * record, so a joined player sees the same ruts behind the same car with nothing more on the wire.
 *
 * A wheel marks open ground and wheel tracks. Pavement, gravel and the decks take no mark: a street stays a street.
 * The weight alone presses grass, deeper the faster the car goes; the earth is torn by the driven wheels spinning (the
 * pedal to the floor in first gear), by brakes hard on, by the handbrake's locked rear wheels, and by any wheel going
 * sideways in a slide.
 *
 * The car's body pushes what grows aside as well: bushes, ferns and tall grass bend away from it and are pressed down
 * under it while it is there, and stand again as it leaves (`pushBody`: three circles along the body, where the
 * renderer takes them). What the wheels ran over stays down by their marks.
 */
import { CAR_CIRCLES, wheelPoints } from "../../sim/car/body.js";
import { surfaceAt } from "../../sim/car/surface.js";
import { OPEN, TRACKS, type Car, type Surface } from "../../sim/car/types.js";

/** Half a tyre's width, metres: a 205 mm tyre. */
export const TYRE_HALF = 0.11;
/** How pressed the grass is under a wheel that only rolls, at a crawl and at `PRESS_FAST` m/s and over. */
export const PRESS_SLOW = 0.45, PRESS_MOST = 0.85, PRESS_FAST = 15;
/** How torn the earth is under a spinning driven wheel, a braked one, a locked rear one, and a wheel sliding `SLIDE_TEARS` m/s sideways or more. */
export const TORN_SPIN = 0.7, TORN_BRAKE = 0.45, TORN_LOCKED = 0.75, TORN_SLIDE = 0.85, SLIDE_TEARS = 5;
/** Under this speed over the ground (m/s) a wheel leaves nothing new; the speed (m/s) under which the pedal to the floor spins the wheels in first gear; the braking speed over which the brakes tear. */
export const MARKS_FROM = 0.3, SPIN_UNDER = 14, BRAKE_TEARS_FROM = 3;
/** Further than this between two frames (m) a wheel was put somewhere, not driven: no mark joins the two places. */
export const MARK_JUMP = 4;

/** How far from each of the body's three circles a plant is pushed (m), and how far the top of one right under it is pushed aside (m). */
export const BODY_PUSH_REACH = 1.5, BODY_PUSH = 0.85;
/** The circles of the body that push, a car. */
export const BODY_PUSHERS = CAR_CIRCLES.length;

/**
 * What stamps the marks: the engine's, or a test's. `push` sets one of the renderer's circles that push what grows aside (its place,
 * its reach and how far it pushes, metres) and `pushNone` takes them all away; a renderer that keeps marks and no such circles has neither.
 */
export type MarkSink = {
  stamp(x0: number, z0: number, x1: number, z1: number, half: number, pressed: number, torn: number): void;
  push?(index: number, x: number, z: number, radius: number, strength: number): void;
  pushNone?(): void;
  readonly pushers?: number;
};

/** What of a car the marks are worked out from. */
export type MarkCar = Pick<Car, "x" | "z" | "hx" | "hz" | "speed" | "slip" | "gear"> & { readonly controls: Pick<Car["controls"], "throttle" | "handbrake" | "boost"> };

/** Where a car's four wheels were when it was last seen, x then z (front left, front right, rear left, rear right), and whether it has been seen. */
export type WheelTrail = { readonly at: Float64Array; seen: boolean };

export function newWheelTrail(): WheelTrail {
  return { at: new Float64Array(8), seen: false };
}

/** How pressed and how torn the ground is left by one of `car`'s wheels (`rear`: a driven one) on `surface`. Written into `out`. */
export function wheelMark(car: MarkCar, surface: Surface, rear: boolean, out: { pressed: number; torn: number }): void {
  out.pressed = 0;
  out.torn = 0;
  if (surface !== OPEN && surface !== TRACKS) return;
  const over = Math.hypot(car.speed, car.slip);
  if (!(over >= MARKS_FROM)) return;
  out.pressed = PRESS_SLOW + (PRESS_MOST - PRESS_SLOW) * Math.min(over / PRESS_FAST, 1);
  let torn = TORN_SLIDE * Math.min(Math.abs(car.slip) / SLIDE_TEARS, 1);
  const t = car.controls.throttle;
  if (rear && car.controls.handbrake) torn = Math.max(torn, TORN_LOCKED);
  if (rear && car.controls.boost && t > 0 && car.gear === 1 && car.speed < SPIN_UNDER && car.speed > -0.5) torn = Math.max(torn, TORN_SPIN * t);
  // The brake is the throttle against the way the car goes.
  if (t * car.speed < 0 && Math.abs(car.speed) > BRAKE_TEARS_FROM) torn = Math.max(torn, TORN_BRAKE * Math.abs(t));
  out.torn = torn;
}

const NOW = new Float64Array(8);
const MARK = { pressed: 0, torn: 0 };

/**
 * Stamps what `car`'s wheels left since `trail` last saw it, on the world of `seed`: for each wheel a mark from where it was to
 * where it is, by the ground it is on now. A car seen for the first time, or put somewhere, only has its wheels' places noted. A wheel
 * where `overSpan` says a deck or a span stands over the land leaves no mark: the marks are the land's, under it.
 */
export function stampWheels(sink: MarkSink, seed: number, car: MarkCar, trail: WheelTrail, overSpan?: (x: number, z: number) => boolean): void {
  wheelPoints(car as Car, NOW);
  if (trail.seen) {
    for (let i = 0; i < 4; i++) {
      const x = NOW[i * 2] as number;
      const z = NOW[i * 2 + 1] as number;
      const px = trail.at[i * 2] as number;
      const pz = trail.at[i * 2 + 1] as number;
      const moved = Math.hypot(x - px, z - pz);
      if (!(moved > 1e-4) || moved > MARK_JUMP) continue;
      // A wheel on a deck or a span over the land (a jetty's cap, a trestle) leaves nothing on the ground under it.
      if (overSpan !== undefined && overSpan(x, z)) continue;
      wheelMark(car, surfaceAt(seed, x, z), i >= 2, MARK);
      if (MARK.pressed > 0 || MARK.torn > 0) sink.stamp(px, pz, x, z, TYRE_HALF, MARK.pressed, MARK.torn);
    }
  }
  trail.at.set(NOW);
  trail.seen = true;
}

/**
 * Sets the circles `car`'s body pushes what grows aside with: three along its length, the `nth` car drawn taking the `nth` three of
 * the renderer's. A car past the renderer's count is left out. The caller takes every circle away first (`pushNone`) each frame.
 */
export function pushBody(sink: MarkSink, nth: number, car: Pick<MarkCar, "x" | "z" | "hx" | "hz">): void {
  if (sink.push === undefined) return;
  const first = nth * BODY_PUSHERS;
  if (nth < 0 || first + BODY_PUSHERS > (sink.pushers ?? 0)) return;
  for (let i = 0; i < BODY_PUSHERS; i++) {
    const along = CAR_CIRCLES[i] as number;
    sink.push(first + i, car.x + car.hx * along, car.z + car.hz * along, BODY_PUSH_REACH, BODY_PUSH);
  }
}
