import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { stepCar } from "../../src/sim/car/step.js";
import { coupledRpm } from "../../src/sim/car/engine.js";
import { CLIMB_MAX, FULL_SPEED, GRAVITY, GRIP, IDLE_RPM, REVERSE_ACCEL, ROLL, SHIFT_UP_BOOST, SOFT, TRACTION } from "../../src/sim/car/tuning.js";
import type { Car, CarControls, CarEnv } from "../../src/sim/car/types.js";

/** Level ground of a surface, as `carEnv` gives it with all four wheels on it. */
function ground(surface: number): CarEnv {
  return { grip: GRIP[surface] as number, slope: 0, traction: TRACTION[surface] as number, roll: ROLL[surface] as number, soft: SOFT[surface] as number };
}
const flat = ground(0);
const gravel = ground(1);
const tracks = ground(2);
const open = ground(3);
/** The pedal to the floor. */
const floored: CarControls = { throttle: 1, turn: 0, handbrake: false, boost: true };
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false };
const full: CarControls = { throttle: 1, turn: 0, handbrake: false, boost: false };

function car(): Car {
  return {
    id: 1, x: 0, y: 0, z: 0, hx: 0, hz: 1, speed: 0, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: IDLE_RPM, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

/** The throttle that holds a car at `v` m/s: all of it under the speed, none over. */
function holding(c: Car, v: number): number {
  return c.speed < v ? 1 : 0;
}

/** Seconds for a car from rest to reach `v` m/s on `env`, at most `limit` s; Infinity if it does not. */
function secondsTo(v: number, controls: CarControls, env: CarEnv, limit = 120): number {
  const c = car();
  for (let i = 1; i <= limit * 60; i++) {
    stepCar(c, controls, env);
    if (c.speed >= v) return i / 60;
  }
  return Infinity;
}

/** The speed a car settles at on `env` after two minutes of `controls`, and the gears it went through. */
function settled(controls: CarControls, env: CarEnv): { speed: number; peak: number; changes: number[]; car: Car } {
  const c = car();
  const changes: number[] = [];
  let peak = 0;
  let gear = c.gear;
  for (let i = 0; i < 120 * 60; i++) {
    stepCar(c, controls, env);
    peak = Math.max(peak, c.speed);
    if (c.gear !== gear) { changes.push(c.speed); gear = c.gear; }
  }
  return { speed: c.speed, peak, changes, car: c };
}

describe("the drivetrain in the step", () => {
  it("reaches 60 mph in about 11 s with the pedal down and about 17 s without, as the real car does", () => {
    const sixty = 26.82, thirty = 13.41;
    const down = secondsTo(sixty, floored, flat);
    expect(down).toBeGreaterThan(10.3);
    expect(down).toBeLessThan(11.9);
    const plain = secondsTo(sixty, full, flat);
    expect(plain).toBeGreaterThan(16);
    expect(plain).toBeLessThan(18.5);
    expect(secondsTo(thirty, floored, flat)).toBeGreaterThan(3.8);
    expect(secondsTo(thirty, floored, flat)).toBeLessThan(4.8);
    expect(secondsTo(thirty, full, flat)).toBeGreaterThan(4.5);
    expect(secondsTo(thirty, full, flat)).toBeLessThan(5.6);
  }, timeLimit(30_000));

  it("eases into the full speed and never passes it on the level, with the pedal down or not", () => {
    expect(secondsTo(29.5, floored, flat)).toBeLessThan(17);
    expect(secondsTo(29.5, full, flat)).toBeLessThan(28);
    for (const controls of [floored, full]) {
      const run = settled(controls, flat);
      expect(run.peak).toBeLessThanOrEqual(FULL_SPEED);
      expect(run.speed).toBeGreaterThan(29.9);
    }
  }, timeLimit(30_000));

  it("holds first gear to the red line with the pedal down, and changes up early without", () => {
    const down = settled(floored, flat);
    expect(down.changes.length).toBe(1);
    expect(down.changes[0]).toBeGreaterThan(24);
    expect(down.changes[0]).toBeLessThan(27.5);
    expect(coupledRpm(down.changes[0] as number, 1)).toBeGreaterThan(SHIFT_UP_BOOST - 150);
    expect(down.car.gear).toBe(2);
    const plain = settled(full, flat);
    expect(plain.changes.length).toBe(2);
    expect(plain.changes[0]).toBeGreaterThan(12);
    expect(plain.changes[0]).toBeLessThan(16.5);
    expect(plain.changes[1]).toBeGreaterThan(23);
    expect(plain.changes[1]).toBeLessThan(27);
    expect(plain.car.gear).toBe(3);
    expect(plain.car.rpm).toBeGreaterThan(2000);
    expect(plain.car.rpm).toBeLessThan(2350);
  }, timeLimit(30_000));

  it("is slowed off the road by the ground and not by a cap: it settles where the pull meets the resistance", () => {
    expect(settled(full, gravel).speed).toBeGreaterThan(29.5);
    expect(settled(floored, gravel).speed).toBeGreaterThan(29.5);
    const onTracks = [settled(full, tracks).speed, settled(floored, tracks).speed];
    expect(onTracks[0]).toBeGreaterThan(20);
    expect(onTracks[0]).toBeLessThan(24);
    expect(onTracks[1]).toBeGreaterThan(25);
    expect(onTracks[1]).toBeLessThan(29);
    const onOpen = [settled(full, open).speed, settled(floored, open).speed];
    expect(onOpen[0]).toBeGreaterThan(13);
    expect(onOpen[0]).toBeLessThan(15.5);
    expect(onOpen[1]).toBeGreaterThan(17.5);
    expect(onOpen[1]).toBeLessThan(20.5);
  }, timeLimit(30_000));

  it("spins its wheels on open ground with the pedal down: the engine races and the car gathers speed slower than the tyres' grip alone would let it", () => {
    const c = car();
    stepCar(c, floored, open);
    expect(c.rpm).toBeGreaterThan(3000);
    const calm = car();
    stepCar(calm, full, open);
    expect(calm.rpm).toBeLessThan(c.rpm);
    expect(calm.speed).toBeGreaterThan(c.speed);
  }, timeLimit(30_000));

  it("is brought back under the full speed when a hill has put it over, and coasts down with the throttle shut", () => {
    const c = car();
    c.speed = 34;
    c.gear = 3;
    for (let i = 0; i < 60; i++) stepCar(c, full, { ...flat, slope: -0.1 });
    expect(c.speed).toBeLessThanOrEqual(FULL_SPEED);
    const coasting = car();
    coasting.speed = 30;
    coasting.gear = 3;
    let before = 30;
    for (let i = 0; i < 10 * 60; i++) {
      stepCar(coasting, none, flat);
      expect(coasting.speed).toBeLessThanOrEqual(before);
      before = coasting.speed;
    }
    // Ten seconds off the throttle from 30 m/s: the air, the tyres and the engine have taken 5 to 9 m/s.
    expect(coasting.speed).toBeGreaterThan(21);
    expect(coasting.speed).toBeLessThan(25);
  }, timeLimit(30_000));

  it("does not hunt between gears on a climb", () => {
    const c = car();
    let changes = 0;
    let gear = c.gear;
    let last = -1000;
    for (let i = 0; i < 60 * 60; i++) {
      stepCar(c, full, { ...flat, slope: 0.06 });
      if (c.gear !== gear) {
        // No two changes within two seconds of each other.
        expect(i - last).toBeGreaterThan(120);
        last = i;
        changes++;
        gear = c.gear;
      }
    }
    expect(changes).toBeLessThanOrEqual(3);
    expect(c.speed).toBeGreaterThan(15);
  }, timeLimit(30_000));

  it("pulls away on a part throttle", () => {
    const light: CarControls = { throttle: 0.3, turn: 0, handbrake: false, boost: false };
    expect(secondsTo(10, light, flat)).toBeLessThan(30);
  }, timeLimit(30_000));

  it("shows reverse and its engine's turning while it backs, and first gear again when driven forward", () => {
    const c = car();
    for (let i = 0; i < 60; i++) stepCar(c, { throttle: -1, turn: 0, handbrake: false, boost: false }, flat);
    expect(c.gear).toBe(0);
    expect(c.rpm).toBeGreaterThan(IDLE_RPM);
    for (let i = 0; i < 120; i++) stepCar(c, full, flat);
    expect(c.gear).toBe(1);
    expect(c.speed).toBeGreaterThan(0);
  }, timeLimit(30_000));
});

describe("stepCar", () => {
  it("reverses harder than gravity pulls on the steepest ground the car may be on", () => {
    expect(REVERSE_ACCEL).toBeGreaterThan(GRAVITY * CLIMB_MAX);
  }, timeLimit(30_000));

  it("makes no NaN of a car with no heading: it is turned to +x", () => {
    const c = car();
    c.hx = 0;
    c.hz = 0;
    stepCar(c, full, flat);
    for (const v of [c.x, c.z, c.hx, c.hz, c.speed, c.slip, c.steer]) expect(Number.isFinite(v)).toBe(true);
    expect([c.hx, c.hz]).toEqual([1, 0]);
  }, timeLimit(30_000));

  it("stops from 30 m/s in about 50 m and rests at exactly zero", () => {
    const c = car();
    c.speed = 30;
    const z0 = c.z;
    const brake: CarControls = { throttle: -1, turn: 0, handbrake: false, boost: false };
    while (c.speed > 0.5) stepCar(c, brake, flat);
    for (let i = 0; i < 120; i++) stepCar(c, none, flat);
    expect(c.z - z0).toBeGreaterThan(45);
    expect(c.z - z0).toBeLessThan(56);
    expect(c.speed).toBe(0);
  }, timeLimit(30_000));

  it("reverses to 6 m/s and no faster", () => {
    const c = car();
    const back: CarControls = { throttle: -1, turn: 0, handbrake: false, boost: false };
    for (let i = 0; i < 20 * 60; i++) stepCar(c, back, flat);
    expect(c.speed).toBeCloseTo(-6, 1);
    expect(c.speed).toBeGreaterThanOrEqual(-6);
  }, timeLimit(30_000));

  it("turns right with a positive turn, in a circle of about 4.3 m at a crawl", () => {
    const c = car();
    const lock: CarControls = { throttle: 0, turn: 1, handbrake: false, boost: false };
    c.speed = 2;
    let minX = 0, maxX = 0, minZ = 0, maxZ = 0;
    let hxAfterFirstSecond = 0;
    let lapped = false;
    for (let i = 1; i <= 60 * 30; i++) {
      stepCar(c, { ...lock, throttle: c.speed < 2 ? 1 : 0 }, flat);
      minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
      minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
      if (i === 60) hxAfterFirstSecond = c.hx;
      if (i > 5 * 60 && c.hx >= 0 && c.hz > 0) { lapped = true; break; }
    }
    expect(lapped).toBe(true);
    const radius = (maxX - minX + (maxZ - minZ)) / 4;
    expect(radius).toBeGreaterThan(4.0);
    expect(radius).toBeLessThan(4.8);
    expect(hxAfterFirstSecond).toBeGreaterThan(0);
  }, timeLimit(30_000));

  it("keeps its heading a unit vector", () => {
    const c = car();
    for (let i = 0; i < 20 * 60; i++) {
      stepCar(c, { throttle: 1, turn: i % 200 < 100 ? 1 : -1, handbrake: i % 300 > 250, boost: false }, flat);
    }
    expect(Math.abs(c.hx * c.hx + c.hz * c.hz - 1)).toBeLessThan(1e-12);
  }, timeLimit(30_000));

  it("slides on gravel where it holds on pavement", () => {
    const run = (env: CarEnv): Car => {
      const c = car();
      c.speed = 18;
      for (let i = 0; i < 60; i++) stepCar(c, { throttle: 1, turn: 1, handbrake: false, boost: false }, env);
      return c;
    };
    const onGravel = run(gravel);
    const onPaved = run(flat);
    expect(Math.abs(onGravel.slip)).toBeGreaterThan(Math.abs(onPaved.slip) + 0.5);
  }, timeLimit(30_000));

  it("is the same to the bit for the same inputs", () => {
    const runOnce = (): Car => {
      const c = car();
      for (let i = 0; i < 1000; i++) {
        stepCar(c, { throttle: i % 400 < 300 ? 1 : -1, turn: i % 170 < 85 ? 0.7 : -0.3, handbrake: i % 500 > 450, boost: false }, i % 2 ? flat : gravel);
      }
      return c;
    };
    expect(runOnce()).toEqual(runOnce());
  }, timeLimit(30_000));

  it("rests on a slope with no throttle, and cannot climb past the limit", () => {
    const still = car();
    stepCar(still, none, { ...flat, slope: 0.2 });
    expect(still.speed).toBe(0);
    const c = car();
    for (let i = 0; i < 5 * 60; i++) stepCar(c, full, { ...flat, slope: 0.5 });
    expect(c.speed).toBeLessThanOrEqual(0);
  }, timeLimit(30_000));

  it("records the controls it took", () => {
    const c = car();
    const taken: CarControls = { throttle: 0.5, turn: -0.5, handbrake: true, boost: false };
    stepCar(c, taken, flat);
    expect(c.controls).toEqual(taken);
  }, timeLimit(30_000));

  it("does not hold a reversing car at rest on a steep slope", () => {
    const steep = { ...flat, slope: 0.5 };
    for (const controls of [{ throttle: 1, turn: 0, handbrake: false, boost: false }, { throttle: 0, turn: 0, handbrake: true, boost: false }]) {
      const c = car();
      c.speed = -5;
      stepCar(c, controls, steep);
      expect(c.speed).toBeLessThan(-4.5);
      expect(c.speed).toBeGreaterThan(-5.5);
      expect(c.speed).not.toBe(0);
    }
  }, timeLimit(30_000));

  it("slides outward: to the left after a hard right turn, to the right after a hard left", () => {
    const slide = (turn: number): Car => {
      const c = car();
      c.speed = 25;
      for (let i = 0; i < 60; i++) stepCar(c, { throttle: 1, turn, handbrake: false, boost: false }, flat);
      return c;
    };
    expect(slide(1).slip).toBeLessThan(-0.5);
    expect(slide(-1).slip).toBeGreaterThan(0.5);
  }, timeLimit(30_000));

  it("costs no speed and leaves no slide in a turn the tyres hold", () => {
    const c = car();
    c.speed = 10;
    const top = flat;
    for (let i = 0; i < 120; i++) {
      stepCar(c, { throttle: holding(c, 10), turn: 0.4, handbrake: false, boost: false }, top);
      expect(c.slip).toBe(0);
    }
    expect(c.speed).toBeGreaterThan(9.95);
    expect(c.hx).toBeGreaterThan(0.5);
  }, timeLimit(30_000));

  it("settles into a small slide at full lock, nose inside its path, at 10, 20 and 30 m/s", () => {
    for (const v of [10, 20, 30]) {
      const c = car();
      c.speed = v;
      const top = flat;
      const tangents: number[] = [];
      for (let i = 0; i < 4 * 60; i++) {
        stepCar(c, { throttle: holding(c, v), turn: 1, handbrake: false, boost: false }, top);
        tangents.push(-c.slip / c.speed);
      }
      // A right turn slides the car to its left (the slip is negative), by 2 to 12 degrees of its heading, and holds there.
      const last = tangents[tangents.length - 1] as number;
      expect(last).toBeGreaterThan(0.035);
      expect(last).toBeLessThan(0.21);
      expect(Math.max(...tangents)).toBeLessThan(0.21);
      expect(Math.abs(last - (tangents[tangents.length - 61] as number))).toBeLessThan(0.02);
    }
  }, timeLimit(30_000));

  it("throws the tail out with the handbrake: the car turns further and slides wider than it does without", () => {
    const turn = (handbrake: boolean): { turned: number; tangent: number } => {
      const c = car();
      c.speed = 10;
      const top = flat;
      for (let i = 0; i < 42; i++) stepCar(c, { throttle: 0, turn: 1, handbrake, boost: false }, top);
      return { turned: Math.atan2(c.hx, c.hz), tangent: -c.slip / Math.max(c.speed, 0.01) };
    };
    const thrown = turn(true);
    const plain = turn(false);
    expect(thrown.turned).toBeGreaterThan(plain.turned);
    // Past 25 degrees of slide in 0.7 s, where the plain turn has not reached 6.
    expect(thrown.tangent).toBeGreaterThan(0.46);
    expect(plain.tangent).toBeLessThan(0.1);
  }, timeLimit(30_000));

  it("comes straight when the wheel is let go in a slide: the front wheels turn against it, and the slide is over in a second and a half", () => {
    for (const v of [10, 20, 30]) {
      const c = car();
      c.speed = v;
      const top = flat;
      for (let i = 0; i < 42; i++) stepCar(c, { throttle: 0, turn: 1, handbrake: true, boost: false }, top);
      expect(c.slip).toBeLessThan(-2);
      let against = false;
      for (let i = 0; i < 90; i++) {
        stepCar(c, { throttle: 1, turn: 0, handbrake: false, boost: false }, top);
        // The car slides to its left, so the wheels are turned left of centre.
        if (c.steer < -0.05) against = true;
      }
      expect(against).toBe(true);
      expect(c.slip).toBe(0);
      expect(c.steer).toBe(0);
      expect(c.speed).toBeGreaterThan(0);
    }
  }, timeLimit(30_000));

  it("gains no speed from a slide: with no throttle the car's speed over the ground only falls", () => {
    const c = car();
    c.speed = 20;
    let before = 20;
    for (let i = 0; i < 180; i++) {
      stepCar(c, { throttle: 0, turn: i < 60 ? 1 : -1, handbrake: i % 90 < 45, boost: false }, flat);
      const now = Math.hypot(c.speed, c.slip);
      expect(now).toBeLessThanOrEqual(before + 1e-9);
      before = now;
    }
  }, timeLimit(30_000));

  it("opens no lock as a slide takes speed from along the heading", () => {
    // Two cars going 20 m/s over the ground, one of them sliding: the wheels are asked for the same lock (the steering's help aside, which the handbrake leaves out).
    const straight = car();
    straight.speed = 20;
    const sliding = car();
    sliding.speed = 16;
    sliding.slip = -12;
    for (let i = 0; i < 12; i++) {
      stepCar(straight, { throttle: 0, turn: 1, handbrake: true, boost: false }, { ...flat, grip: 0 });
      stepCar(sliding, { throttle: 0, turn: 1, handbrake: true, boost: false }, { ...flat, grip: 0 });
    }
    // At 16 m/s along the heading alone the lock would be 0.27; at 20 over the ground it is 0.21.
    expect(Math.abs(sliding.steer - straight.steer)).toBeLessThan(0.02);
    expect(sliding.steer).toBeLessThan(0.24);
  }, timeLimit(30_000));

  it("backs with the nose swinging away from the lock", () => {
    const c = car();
    for (let i = 0; i < 120; i++) stepCar(c, { throttle: -1, turn: 1, handbrake: false, boost: false }, flat);
    expect(c.speed).toBeLessThan(0);
    expect(c.hx).toBeLessThan(0);
  }, timeLimit(30_000));
});
