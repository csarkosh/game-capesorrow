import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coupledRpm, drivetrain, reverseRpm, tractionLimit, torqueAt, type Pull } from "../../src/sim/car/engine.js";
import {
  GRIP, IDLE_RPM, KICK_RPM, MOST_RPM, NORMAL_THROTTLE, ROLL, SHIFT_PULL, SHIFT_TICKS, SHIFT_UP_BOOST, SHIFT_UP_FULL, SOFT, STALL_RPM, TRACTION,
} from "../../src/sim/car/tuning.js";
import type { Car, CarControls, CarEnv } from "../../src/sim/car/types.js";

function ground(surface: number): CarEnv {
  const grip = GRIP[surface] as number;
  return { grip, front: grip, rear: grip, slope: 0, traction: TRACTION[surface] as number, roll: ROLL[surface] as number, soft: SOFT[surface] as number, pull: 0 };
}
const paved = ground(0);
const open = ground(3);

function car(speed = 0, gear = 1): Car {
  return {
    id: 1, x: 0, y: 0, z: 0, hx: 0, hz: 1, speed, slip: 0, steer: 0, yaw: 0, gear, rpm: IDLE_RPM, shift: 0,
    controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}
function pedal(throttle: number, boost: boolean): CarControls {
  return { throttle, turn: 0, handbrake: false, boost, horn: false };
}
function pull(c: Car, controls: CarControls, env: CarEnv): Pull {
  const out: Pull = { accel: 0, rpm: 0, spin: 0 };
  drivetrain(c, controls, env, out);
  return out;
}

describe("the engine", () => {
  it("makes 240 lb-ft at 1,600 rpm and 155 hp at 4,000, and nothing by 6,000", () => {
    expect(torqueAt(1600)).toBeCloseTo(240 * 1.3558, 0);
    // Horsepower is torque in lb-ft times rpm over 5,252.
    expect(torqueAt(4000) / 1.3558 * 4000 / 5252).toBeCloseTo(155, 0);
    expect(torqueAt(6000)).toBe(0);
    expect(torqueAt(9000)).toBe(0);
    expect(torqueAt(0)).toBe(torqueAt(600));
    expect(torqueAt(1400)).toBeGreaterThan(torqueAt(1200));
    expect(torqueAt(1400)).toBeLessThan(torqueAt(1600));
  }, timeLimit(30_000));

  it("turns about 4,700 rpm at 60 mph in first, and less in each higher gear", () => {
    expect(Math.abs(coupledRpm(26.82, 1) - 4712)).toBeLessThan(25);
    expect(coupledRpm(26.82, 2)).toBeLessThan(coupledRpm(26.82, 1));
    expect(coupledRpm(26.82, 3)).toBeLessThan(coupledRpm(26.82, 2));
    expect(coupledRpm(-5, 0)).toBe(coupledRpm(5, 0));
  }, timeLimit(30_000));
});

describe("the drivetrain", () => {
  it("stands on the converter from rest: the engine at its stall speed, the pull what the tyres can put down", () => {
    const out = pull(car(), pedal(1, true), paved);
    expect(out.rpm).toBeGreaterThanOrEqual(STALL_RPM);
    expect(out.accel).toBeGreaterThan(3.3);
    expect(out.accel).toBeLessThanOrEqual(tractionLimit(TRACTION[0] as number));
    const plain = pull(car(), pedal(1, false), paved);
    expect(plain.accel).toBeGreaterThan(3.3);
    expect(plain.rpm).toBeLessThan(out.rpm);
  }, timeLimit(30_000));

  it("pulls away on a part throttle, and not at all with none", () => {
    expect(pull(car(), pedal(0.3, false), paved).accel).toBeGreaterThan(0.8);
    const shut = pull(car(), pedal(0, false), paved);
    expect(shut.accel).toBe(0);
    expect(shut.rpm).toBe(IDLE_RPM);
    // A braking or backing throttle is a shut one.
    expect(pull(car(10), pedal(-1, false), paved).accel).toBe(0);
  }, timeLimit(30_000));

  it("gives the whole throttle only with boost", () => {
    // In second at 25 m/s, clear of the converter, of the tyres' limit and of any change of gear: the pull without boost is `NORMAL_THROTTLE` of it (the engine turns the same).
    const a = pull(car(25, 2), pedal(1, true), paved).accel;
    const b = pull(car(25, 2), pedal(1, false), paved).accel;
    expect(b / a).toBeCloseTo(NORMAL_THROTTLE, 2);
  }, timeLimit(30_000));

  it("changes up at the full throttle's revs without boost and at the red line with it", () => {
    const at = (rpm: number): number => rpm / coupledRpm(1, 1);
    const early = car(at(SHIFT_UP_FULL) + 0.1);
    pull(early, pedal(1, false), paved);
    expect(early.gear).toBe(2);
    expect(early.shift).toBe(SHIFT_TICKS);
    const held = car(at(SHIFT_UP_FULL) + 0.1);
    pull(held, pedal(1, true), paved);
    expect(held.gear).toBe(1);
    const red = car(at(SHIFT_UP_BOOST) + 0.1);
    pull(red, pedal(1, true), paved);
    expect(red.gear).toBe(2);
    // With the throttle shut the box changes up sooner still.
    const lifted = car(at(SHIFT_UP_FULL) - 2);
    pull(lifted, pedal(0, false), paved);
    expect(lifted.gear).toBe(2);
  }, timeLimit(30_000));

  it("takes its time over a change: the pull cut while it lasts, and no other change begun", () => {
    const c = car(20, 3);
    const before = pull(car(20, 2), pedal(1, false), paved).accel;
    // Put into second by hand, mid change.
    c.gear = 2;
    c.shift = SHIFT_TICKS;
    const during = pull(c, pedal(1, false), paved);
    expect(c.shift).toBe(SHIFT_TICKS - 1);
    expect(during.accel).toBeCloseTo(before * SHIFT_PULL, 6);
    for (let i = 0; i < SHIFT_TICKS - 1; i++) {
      pull(c, pedal(1, true), paved);
      expect(c.gear).toBe(2);
    }
    expect(c.shift).toBe(0);
  }, timeLimit(30_000));

  it("kicks down once when the pedal goes to the floor in third, to the lowest gear the engine can take, and stays there", () => {
    const c = car(20, 3);
    expect(coupledRpm(20, 1)).toBeLessThan(KICK_RPM);
    pull(c, pedal(1, true), paved);
    expect(c.gear).toBe(1);
    let changes = 0;
    let gear = c.gear;
    for (let i = 0; i < 60; i++) {
      pull(c, pedal(1, true), paved);
      if (c.gear !== gear) { changes++; gear = c.gear; }
    }
    expect(changes).toBe(0);
    // At 25 m/s first would turn over the kick-down's revs: second is as low as it goes.
    const fast = car(25, 3);
    pull(fast, pedal(1, true), paved);
    expect(fast.gear).toBe(2);
  }, timeLimit(30_000));

  it("changes down as the car slows with the throttle shut, and is in first at rest", () => {
    const c = car(28, 3);
    const seen: number[] = [];
    for (let v = 28; v >= 0; v -= 0.05) {
      c.speed = Math.max(v, 0);
      pull(c, pedal(0, false), paved);
      if (seen[seen.length - 1] !== c.gear) seen.push(c.gear);
    }
    expect(seen).toEqual([3, 2, 1]);
  }, timeLimit(30_000));

  it("leaves reverse for first at once", () => {
    const c = car(0, 0);
    pull(c, pedal(1, false), paved);
    expect(c.gear).toBe(1);
    expect(c.shift).toBe(0);
  }, timeLimit(30_000));

  it("spins the wheels on open ground: with boost the engine races and the tyres put down less; without, the driver eases off", () => {
    const limit = tractionLimit(TRACTION[3] as number);
    const down = pull(car(), pedal(1, true), open);
    expect(down.spin).toBeGreaterThan(0.3);
    expect(down.accel).toBeLessThan(limit);
    expect(down.rpm).toBeGreaterThan(3000);
    const plain = pull(car(), pedal(1, false), open);
    expect(plain.accel).toBeCloseTo(limit, 9);
    expect(plain.spin).toBeLessThan(down.spin);
    expect(plain.rpm).toBeLessThan(down.rpm);
    // Spinning wheels change no gear: the box reads the road, not the engine.
    const c = car();
    for (let i = 0; i < 30; i++) pull(c, pedal(1, true), open);
    expect(c.gear).toBe(1);
  }, timeLimit(30_000));

  it("never shows more revs than the engine has", () => {
    for (const speed of [0, 10, 26, 30, 45, 80]) {
      for (const gear of [1, 2, 3]) {
        const out = pull(car(speed, gear), pedal(1, true), open);
        expect(out.rpm).toBeLessThanOrEqual(MOST_RPM);
        expect(Number.isFinite(out.accel)).toBe(true);
        expect(out.accel).toBeGreaterThanOrEqual(0);
      }
    }
    expect(reverseRpm(-6, 1)).toBeLessThanOrEqual(MOST_RPM);
    expect(reverseRpm(0, 0)).toBe(IDLE_RPM);
  }, timeLimit(30_000));
});
