/**
 * What is drawn round a car a scene holds: the cameras that trail it stand as it does, though its record keeps its speed, and go on with
 * it after as if there had been no stop.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { CAR_HELD, heldStep } from "../../src/game/car/carHeld.js";
import { newCarPose } from "../../src/game/car/carPose.js";
import { newChase, stepChase } from "../../src/game/car/chaseCamera.js";
import { HIGH, newCine, stepCine } from "../../src/game/car/cineCamera.js";

afterEach(() => {
  CAR_HELD.on = false;
});

const DT = 1 / 60;
const SPEED = 22;
const pose = (): CameraPose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
const free = (): boolean => false;
const flat = (): number => 0;

describe("the seconds a held car's followers are stepped by", () => {
  it("are none while the car is held and stands, and the frame's own otherwise", () => {
    expect([heldStep(DT, true), heldStep(DT, false)]).toEqual([DT, DT]);
    CAR_HELD.on = true;
    expect([heldStep(DT, true), heldStep(DT, false)]).toEqual([0, DT]);
  });
});

for (const view of ["chase", "high"] as const) {
  it(`the ${view} view stands still while the car is held, and goes on with no jerk`, () => {
    const car = newCarPose();
    Object.assign(car, { id: 1, x: 0, y: 0, z: 0, hx: 0, hz: 1, speed: SPEED });
    const chase = newChase();
    const cine = Object.assign(newCine(), { forced: HIGH, assume: SPEED });
    const out = pose();
    let was = NaN;
    const frame = (moves: number): number => {
      car.z += moves;
      const dt = heldStep(DT, car.z === was);
      was = car.z;
      const before = out.z;
      if (view === "chase") stepChase(chase, car, { yaw: 0, pitch: 0 }, 1, dt, free, flat, pose(), out);
      else stepCine(cine, car, dt, free, flat, out);
      return out.z - before;
    };
    for (let i = 0; i < 300; i++) frame(SPEED * DT);
    CAR_HELD.on = true;
    // What is left of the last tick, drawn in the first held frame.
    frame(SPEED * DT * 0.3);
    const held = { ...out };
    for (let i = 0; i < 120; i++) frame(0);
    expect(out).toEqual(held);
    CAR_HELD.on = false;
    for (let i = 0; i < 120; i++) {
      const moved = frame(SPEED * DT);
      expect(Math.abs(moved - SPEED * DT), `frame ${i}`).toBeLessThan(0.04);
    }
  });
}
