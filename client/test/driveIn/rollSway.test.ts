/**
 * The drawn body on the rolling start, stepped through the car's own frames (`carParts.ts`) as the renderer steps them, from a host
 * session's cars: the body rests through the tick that puts the car at the run's speed, whatever the frame rate. A hit of the same
 * size, and the hardest pull from rest, sway it as they did before a rolling start was known of: those are pinned.
 */
import "../../src/terrain.js";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { createHostSession } from "@csarkosh/engine/net/host";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { createForest } from "@csarkosh/engine/sim/forest";
import { createCarParts } from "../../src/game/car/carParts.js";
import type { Sway } from "../../src/game/car/bodySway.js";
import { createDriveWorld, driveWalk } from "../../src/game/driveIn/driveWorld.js";
import { DRIVE_LEAST_SPEED, runCar } from "../../src/sim/car/driveRun.js";
import { driveCar } from "../../src/sim/car/body.js";
import { walkGround } from "../../src/sim/car/start.js";
import type { Car } from "../../src/sim/car/types.js";
import { startRolling } from "../../src/sim/driveIn.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

/** The springs the frames step: `carParts.ts` keeps them to itself, so they are noted as it hands them to the real `stepSway`. */
const seen = vi.hoisted(() => ({ sway: null as unknown }));
vi.mock("../../src/game/car/bodySway.js", async (load) => {
  const real = await load<typeof import("../../src/game/car/bodySway.js")>();
  return { ...real, stepSway: (...args: Parameters<typeof real.stepSway>) => { seen.sway = args[0]; real.stepSway(...args); } };
});
const sway = (): Sway => seen.sway as Sway;
beforeEach(() => { seen.sway = null; });

const SEED = 20261121;
const SECONDS = 37;

/** Draws `seconds` of a car at `fps`, its frames `phase` of a frame off the ticks; `tick(n)` steps the simulation's tick n and answers the car after it. */
function draw(seed: number, seconds: number, fps: number, phase: number, start: Car, tick: (n: number) => Car, each: (t: number) => void): void {
  const ground = walkGround(seed);
  const parts = createCarParts({ groundAt: (x: number, z: number) => ground.heightAt(x, z) } as unknown as Parameters<typeof createCarParts>[0]);
  let car = start;
  let n = 0;
  for (let k = 0; k < seconds * fps; k++) {
    const t = (k + phase) / fps;
    while (n < Math.floor(t / TICK_DT + 1e-9)) car = tick(++n);
    parts.frame([car], n, Math.min(Math.max(t / TICK_DT - n, 0), 0.999999), 1 / fps, 1);
    each(t);
  }
}

const digest = (rows: number[]): string => createHash("sha256").update(rows.map((v) => (Math.round(v * 1e8) / 1e8 + 0).toFixed(8)).join()).digest("hex").slice(0, 16);

describe("the drawn body on the rolling start", () => {
  it("stays within a hair of rest for the second after it, at any frame rate, on every named seed", () => {
    for (const seed of HEAVY_SEEDS) {
      const forest = createForest(seed);
      for (const [fps, phase] of [[60, 0], [60, 0.03], [60, 0.5], [60, 0.97], [120, 0.3], [144, 0.1], [240, 0.7], [30, 0.4]] as const) {
        const world = createDriveWorld(forest, true, SECONDS);
        const host = createHostSession(driveWalk(SECONDS), world, () => 0, { levelId: forest.levelId });
        let pitch = 0;
        let heave = 0;
        let roll = 0;
        // A quarter of a second held, then the throttle that keeps about the run's speed.
        draw(seed, 1.25, fps, phase, world.state.cars[0] as Car, (n) => {
          host.tick({ seq: n, moveX: 0, moveZ: n > 15 ? 0.15 : 0, yaw: 0, pitch: 0, buttons: 0 });
          return world.state.cars[0] as Car;
        }, () => {
          pitch = Math.max(pitch, Math.abs(sway().pitch));
          heave = Math.max(heave, Math.abs(sway().heave));
          roll = Math.max(roll, Math.abs(sway().roll));
        });
        const where = `seed ${seed}, ${fps} frames a second, phase ${phase}: pitch ${pitch}, heave ${heave}, roll ${roll}`;
        expect((world.state.cars[0] as Car).speed).toBeGreaterThan(21);
        expect(pitch, where).toBeLessThan(0.005);
        expect(heave, where).toBeLessThan(0.01);
        expect(roll, where).toBeLessThan(0.005);
      }
    }
  }, timeLimit(240_000));

  it("rests on the slowest run's start too", () => {
    for (const phase of [0.03, 0.5, 0.97]) {
      const car = runCar(SEED, SECONDS) as Car;
      const world = createDriveWorld(createForest(SEED), true, SECONDS);
      let pitch = 0;
      draw(SEED, 1.25, 60, phase, car, (n) => {
        if (n === 16) startRolling(car, DRIVE_LEAST_SPEED);
        driveCar({ ...world, ground: world.carGround }, car, { throttle: n > 15 ? 0.15 : 0, turn: 0, handbrake: false, boost: false, horn: false });
        return car;
      }, () => { pitch = Math.max(pitch, Math.abs(sway().pitch)); });
      expect(pitch).toBeLessThan(0.005);
    }
  }, timeLimit(120_000));
});

describe("what sways the body as it did", () => {
  it("a hit of the same size, the other way: 22 m/s lost in a tick", () => {
    const car = Object.assign(runCar(SEED, SECONDS) as Car, { speed: 22 });
    const rows: number[] = [];
    let low = 0;
    draw(SEED, 2, 60, 0.4, car, (n) => {
      car.speed = n < 30 ? 22 : 0;
      car.x += car.hx * car.speed * TICK_DT;
      car.z += car.hz * car.speed * TICK_DT;
      return car;
    }, () => {
      rows.push(sway().pitch, sway().heave, sway().roll);
      low = Math.min(low, sway().pitch);
    });
    expect(low).toBeLessThan(-0.06);
    expect(digest(rows)).toBe("e4dd7c6bb554a331");
  }, timeLimit(120_000));

  it("the hardest pull from rest, and reverse", () => {
    const world = createDriveWorld(createForest(SEED), true, SECONDS);
    for (const [throttle, boost, pin] of [[1, true, "7ebc2fbe69ab3c3d"], [1, false, "571c281091cabc86"], [-1, false, "815219ba02dc7869"]] as const) {
      const car = runCar(SEED, SECONDS) as Car;
      const rows: number[] = [];
      draw(SEED, 3, 60, 0.4, car, () => {
        driveCar({ ...world, ground: world.carGround }, car, { throttle, turn: 0, handbrake: false, boost, horn: false });
        return car;
      }, () => rows.push(sway().pitch, sway().heave, sway().roll));
      expect.soft(digest(rows), `throttle ${throttle}, boost ${boost}`).toBe(pin);
    }
  }, timeLimit(120_000));
});
