/**
 * The car over the town's spur where it crosses the coast highway at grade: the rails lie in the paving, so the ground under a wheel does not change across them (no step, no hole: the spur's bed is pinned under the paving
 * and the ground the car reads is the highway's bed), the surface is paved over the crossing, and a car at 15 and at 30 m/s goes over it with no tick undone and its speed kept.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { driveCar, wheelPoints } from "../../src/sim/car/body.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { PAVED, type Car, type CarControls } from "../../src/sim/car/types.js";
import { crossingsFor } from "../../src/sim/town/railCrossings.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEEDS: readonly number[] = [20261121, 99, 2];
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };

function direction(seed: number, z: number): [number, number] {
  const m = roadCenterX(seed, z + 0.5) - roadCenterX(seed, z - 0.5);
  const len = Math.sqrt(1 + m * m);
  return [m / len, 1 / len];
}

function carAt(seed: number, z: number, speed: number, u: number): Car {
  const [hx, hz] = direction(seed, z);
  const x = roadCenterX(seed, z) + u;
  return { id: 1, x, y: groundOf(worldFor(seed)).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: speed >= 25 ? 3 : speed >= 12 ? 2 : 1, rpm: 650, shift: 0, controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0] };
}

function steer(seed: number, c: Car, u: number, target: number): CarControls {
  const ahead = c.z + 12 * c.hz;
  const tx = roadCenterX(seed, ahead) + u - c.x;
  const tz = ahead - c.z;
  const len = Math.sqrt(tx * tx + tz * tz);
  const cross = (tx * c.hz - tz * c.hx) / len;
  return { throttle: c.speed < target ? 1 : 0, turn: Math.max(-1, Math.min(1, cross * 2.5)), handbrake: false, boost: false, horn: false };
}

describe("the car over the spur's crossing of the highway", () => {
  for (const seed of SEEDS) {
    for (const speed of [15, 30]) {
      it(`goes over at ${speed} m/s with the wheels' ground changing by no more than 3 cm across the rails, on paving (seed ${seed})`, () => {
        const plan = planFor(seed);
        const a = siteFor(seed).anchor;
        const c = crossingsFor(plan, seed, a).find((q) => q.line === "spur" && !q.road && plan.streets[q.way]?.kind === "highway");
        expect(c, `seed ${seed} has a spur and its crossing of the highway`).toBeDefined();
        const zc = (c as NonNullable<typeof c>).z;
        const world = worldFor(seed);
        const ground = groundOf(world);
        const w = new Float64Array(8);
        const prev = new Float64Array(4);
        const car = carAt(seed, zc - 90, speed, 1.8);
        let worst = 0;
        let near = 0;
        let undone = 0;
        let slowest = Infinity;
        for (let t = 0; t < 1400 && car.z < zc + 40; t++) {
          const before = { x: car.x, z: car.z };
          driveCar(world, car, steer(seed, car, 1.8, speed));
          if (car.x === before.x && car.z === before.z) undone++;
          wheelPoints(car, w);
          for (let i = 0; i < 4; i++) {
            const x = w[i * 2] as number;
            const z = w[i * 2 + 1] as number;
            const h = ground.heightAt(x, z);
            if (Math.abs(z - zc) < 14 && t > 0) {
              worst = Math.max(worst, Math.abs(h - (prev[i] as number)));
              near++;
              expect(surfaceAt(seed, x, z), `wheel at z ${z.toFixed(1)}`).toBe(PAVED);
              // The highway's bed is the grade line there, and the wheel's ground is it.
              expect(Math.abs(h - roadGradeAt(seed, z).h), `wheel at z ${z.toFixed(1)}`).toBeLessThan(0.03);
            }
            prev[i] = h;
          }
          if (Math.abs(car.z - zc) < 14) slowest = Math.min(slowest, car.speed);
        }
        if (process.env.CAR_MEASURE) console.info(`seed ${seed} speed ${speed}: worst wheel ground change per tick ${(worst * 100).toFixed(2)} cm, slowest ${slowest.toFixed(1)} m/s`);
        expect(near).toBeGreaterThan(20);
        expect(worst, "the wheels' ground across the rails").toBeLessThanOrEqual(0.03);
        expect(undone).toBe(0);
        expect(slowest, "speed kept over the crossing").toBeGreaterThan(speed * 0.85);
      });
    }
  }
});
