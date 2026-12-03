/**
 * The car over a private drive's crossing of the main line (`plan.rail.drives`, `kind: "private"`): from the highway's edge over the apron and the line's bench (the rails lie in the bench: no step, no hole) and on to the yard, at 5 and at 10 m/s. The
 * wheels' ground changes by no more than 3 cm a tick across the rails, the surface is gravel on the strip, no tick is undone and the speed is kept.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { driveCar, wheelPoints } from "../../src/sim/car/body.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { GRAVEL, PAVED, type Car, type CarControls } from "../../src/sim/car/types.js";
import { railCenterX } from "../../src/sim/town/rail.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEEDS: readonly number[] = [20261121, 99, 2];
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };

describe("the car over a private drive's crossing of the main line", () => {
  for (const seed of SEEDS) {
    for (const speed of [5, 10]) {
      it(`goes over at ${speed} m/s with the wheels' ground changing by no more than 3 cm across the rails, on gravel (seed ${seed})`, () => {
        const plan = planFor(seed);
        const a = siteFor(seed).anchor;
        const drive = plan.rail.drives[0];
        expect(drive, `seed ${seed} has a drive`).toBeDefined();
        const d = drive as NonNullable<typeof drive>;
        const p0 = d.points[0] as (typeof d.points)[number];
        const p1 = d.points[1] as (typeof d.points)[number];
        const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const hx = (p1.x - p0.x) / len;
        const hz = (p1.z - p0.z) / len;
        const world = worldFor(seed);
        const ground = groundOf(world);
        // The car starts 6 m back on the apron's line, at the drive's heading, and held straight along the first leg's line.
        const sx = a.x + p0.x - hx * 6;
        const sz = a.z + p0.z - hz * 6;
        const car: Car = { id: 1, x: sx, y: ground.heightAt(sx, sz), z: sz, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { ...none }, lights: false, horn: false } as unknown as Car;
        const w = new Float64Array(8);
        const prev = new Float64Array(4);
        let worst = 0;
        let near = 0;
        let undone = 0;
        let slowest = Infinity;
        let onStrip = 0;
        for (let t = 0; t < 900; t++) {
          const before = { x: car.x, z: car.z };
          // (The car is put on the leg's line at its heading and held straight: the leg is a straight line.)
          driveCar(world, car, { throttle: car.speed < speed ? 1 : 0, turn: 0, handbrake: false, boost: false, horn: false });
          if (car.x === before.x && car.z === before.z) undone++;
          // Over the first leg only, from the apron to 2 m past the line (the leg turns at its end, and a car held straight would leave the strip there).
          const along = (car.x - (a.x + p0.x)) * hx + (car.z - (a.z + p0.z)) * hz;
          if (along > 12.5) break;
          wheelPoints(car, w);
          for (let i = 0; i < 4; i++) {
            const x = w[i * 2] as number;
            const z = w[i * 2 + 1] as number;
            const h = ground.heightAt(x, z);
            if (Math.abs(x - railCenterX(seed, z)) < 3 && t > 0) {
              worst = Math.max(worst, Math.abs(h - (prev[i] as number)));
              near++;
            }
            const s = surfaceAt(seed, x, z);
            if (along > 4 && along < 12) {
              expect(s === GRAVEL || s === PAVED, `wheel at ${along.toFixed(1)} m along`).toBe(true);
              if (s === GRAVEL) onStrip++;
            }
            prev[i] = h;
          }
          if (along > 3 && along < 12) slowest = Math.min(slowest, car.speed);
        }
        if (process.env.CAR_MEASURE) console.info(`seed ${seed} speed ${speed}: worst wheel ground change per tick ${(worst * 100).toFixed(2)} cm, slowest ${slowest.toFixed(1)} m/s`);
        expect(near).toBeGreaterThan(4);
        expect(onStrip).toBeGreaterThan(12);
        expect(worst, "the wheels' ground across the rails").toBeLessThanOrEqual(0.03);
        expect(undone).toBe(0);
        expect(slowest, "speed kept over the crossing").toBeGreaterThan(speed * 0.8);
      });
    }
  }
});
