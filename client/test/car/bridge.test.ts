/**
 * The car on the coast highway's bridge (`sim/town/bridgeDeck.ts`): it crosses the span at 30 m/s with every wheel's ground on the deck and never below it, with no tick undone and
 * its speed kept; it is held by the parapet when driven into it at 20 m/s at a shallow angle; the deck is paved; and the water and steep-ground undo never fires over the channel.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { carEnv, driveCar, wheelPoints } from "../../src/sim/car/body.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { PAVED, type Car, type CarControls } from "../../src/sim/car/types.js";
import { BRIDGE_HALF, BRIDGE_PARAPET, bridgeTopAt, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { FULL_SPEED } from "../../src/sim/car/tuning.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEEDS: readonly number[] = [20261121, 1, 7];

const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };

/** The centre line's heading (hx, hz) at z, a unit vector toward +z. */
function direction(seed: number, z: number): [number, number] {
  const m = roadCenterX(seed, z + 0.5) - roadCenterX(seed, z - 0.5);
  const len = Math.sqrt(1 + m * m);
  return [m / len, 1 / len];
}

/** A car on the centre line at z heading along it, `speed` m/s, `u` metres from the centre across in x. */
function carAt(seed: number, z: number, speed: number, u = 0): Car {
  const [hx, hz] = direction(seed, z);
  const x = roadCenterX(seed, z) + u;
  return {
    // (A car from rest takes 15 to 25 s to reach 30 m/s: one that is to cross at speed starts at it, in the gear its revs call for.)
    id: 1, x, y: groundOf(worldFor(seed)).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: speed >= 25 ? 3 : speed >= 12 ? 2 : 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

/** A driver that follows the road: the turn that points the car at the centre line 12 m ahead, plus a pull toward `u` metres off it. The right of the heading is (hz, -hx). */
function steer(seed: number, c: Car, u = 0): CarControls {
  const ahead = c.z + 12 * c.hz;
  const tx = roadCenterX(seed, ahead) + u - c.x;
  const tz = ahead - c.z;
  const len = Math.sqrt(tx * tx + tz * tz);
  // The target's side of the heading: positive to the right.
  const cross = (tx * c.hz - tz * c.hx) / len;
  return { throttle: 1, turn: Math.max(-1, Math.min(1, cross * 2.5)), handbrake: false, boost: false, horn: false };
}

function bridgeOf(seed: number): Bridge {
  return worldSpans(seed)[0] as Bridge;
}

describe("the car on the bridge", () => {
  for (const seed of SEEDS) {
    it(`crosses at 30 m/s with every wheel on the deck and never below it, no tick undone and its speed kept (seed ${seed})`, () => {
      const world = worldFor(seed);
      const b = bridgeOf(seed);
      const car = carAt(seed, b.zA - 60, FULL_SPEED);
      const w = new Float64Array(8);
      let slowest = Infinity;
      let ticks = 0;
      let before = { x: car.x, z: car.z };
      let undone = 0;
      let worstBelow = 0;
      let highest = -Infinity;
      for (let t = 0; t < 1200 && car.z < b.zB + 40; t++) {
        before = { x: car.x, z: car.z };
        driveCar(world, car, steer(seed, car));
        if (car.x === before.x && car.z === before.z) undone++;
        if (car.z >= b.zA && car.z <= b.zB) {
          ticks++;
          slowest = Math.min(slowest, car.speed);
          wheelPoints(car, w);
          for (let i = 0; i < 8; i += 2) {
            const x = w[i] as number;
            const z = w[i + 1] as number;
            const top = bridgeTopAt(seed, x, z);
            // Every wheel stands on the deck and the world's ground there is the deck's top, never under it.
            if (z >= b.zA && z <= b.zB) {
              expect(top, `wheel at z ${z.toFixed(1)}`).not.toBeNull();
              const ground = groundOf(world).heightAt(x, z);
              worstBelow = Math.max(worstBelow, (top as number) - ground);
              expect(ground).toBeGreaterThanOrEqual((top as number) - 1e-9);
              expect(Math.abs(ground - roadGradeAt(seed, z).h)).toBeLessThan(0.02);
              expect(surfaceAt(seed, x, z)).toBe(PAVED);
            }
          }
          highest = Math.max(highest, car.y);
          expect(Math.abs(car.y - roadGradeAt(seed, car.z).h)).toBeLessThan(0.02);
        }
      }
      expect(car.z).toBeGreaterThan(b.zB + 30);
      // The span is 200 and more metres: seven seconds at 30 m/s.
      expect(ticks).toBeGreaterThan(300);
      expect(undone).toBe(0);
      expect(worstBelow).toBe(0);
      expect(slowest).toBeGreaterThan(FULL_SPEED - 1.5);
      expect(highest).toBeLessThan(roadGradeAt(seed, b.zA).h + 0.05);
    });
  }

  it("is on the deck's paving, the bed and the sidewalks, across the channel", () => {
    for (const seed of SEEDS) {
      const b = bridgeOf(seed);
      for (let z = b.zA; z <= b.zB; z += 6) {
        for (const u of [-ROAD_BED_HALF, -3, 0, 3, ROAD_BED_HALF]) {
          const x = roadCenterX(seed, z) + u;
          expect(surfaceAt(seed, x, z)).toBe(PAVED);
        }
        // The sidewalks are paved too.
        for (const u of [-BRIDGE_HALF + 0.05, BRIDGE_HALF - 0.05]) expect(surfaceAt(seed, roadCenterX(seed, z) + u, z)).toBe(PAVED);
      }
    }
  });

  it("is over the sea at the channel, which the undo of water and of steep ground never reads: the wheels' ground is the deck, 9 m over it", () => {
    for (const seed of SEEDS) {
      const world = worldFor(seed);
      const b = bridgeOf(seed);
      const x = roadCenterX(seed, b.axisZ);
      // The terrain under the deck is below the sea there; the world's ground is the deck.
      expect(elevationSampleAt(seed, x, b.axisZ).h).toBeLessThan(-2);
      expect(groundOf(world).heightAt(x, b.axisZ)).toBeCloseTo(roadGradeAt(seed, b.axisZ).h, 9);
      const car = carAt(seed, b.axisZ - 20, 10);
      const env = carEnv(world, car);
      expect(Math.abs(env.slope)).toBeLessThan(0.01);
      // Standing on the deck over the channel, a tick on does not put it back.
      const start = { x: car.x, z: car.z };
      driveCar(world, car, { throttle: 1, turn: 0, handbrake: false, boost: false, horn: false });
      expect(car.speed).toBeGreaterThan(10);
      expect(car.z).toBeGreaterThan(start.z);
    }
  });

  for (const side of [-1, 1]) {
    for (const seed of SEEDS) {
      it(`is held by the ${side < 0 ? "left" : "right"} parapet when driven into it at 20 m/s at a shallow angle, and stays on the deck (seed ${seed})`, () => {
        const world = worldFor(seed);
        const b = bridgeOf(seed);
        // Over the channel's south half, on the water's side of the first pier: the wide-open deck.
        const z0 = b.axisZ - 70;
        const car = carAt(seed, z0, 20);
        // Turned a shallow angle (7.6 degrees: the triple 15, 112, 113) off the road toward the side, the wheel held straight and the throttle off.
        const [hx, hz] = direction(seed, z0);
        const cs = 112 / 113;
        const sn = (side * 15) / 113;
        // Rotating (hx, hz) toward the right-hand normal for side +1: the right of the heading is (hz, -hx).
        car.hx = hx * cs + hz * sn;
        car.hz = hz * cs - hx * sn;
        const w = new Float64Array(8);
        let widest = 0;
        let contact = false;
        for (let t = 0; t < 360 && car.z < b.zB - 10 && car.z > b.zA + 10; t++) {
          driveCar(world, car, { throttle: 0.2, turn: 0, handbrake: false, boost: false, horn: false });
          wheelPoints(car, w);
          for (let i = 0; i < 8; i += 2) {
            const x = w[i] as number;
            const z = w[i + 1] as number;
            const off = Math.abs(x - roadCenterX(seed, z));
            widest = Math.max(widest, off);
            // A wheel is on the deck, over the rail's line or beyond only by its own radius.
            expect(off, `tick ${t}`).toBeLessThanOrEqual(BRIDGE_HALF);
            expect(groundOf(world).heightAt(x, z)).toBeGreaterThanOrEqual(roadGradeAt(seed, z).h - 1e-9);
          }
          const centreOff = Math.abs(car.x - roadCenterX(seed, car.z));
          if (centreOff > BRIDGE_PARAPET - 3) contact = true;
          expect(Math.abs(car.y - roadGradeAt(seed, car.z).h)).toBeLessThan(0.02);
        }
        // It reached the rail (the shallow angle runs it into it within the time), was not stopped dead by it (it slid along), and never left.
        expect(contact).toBe(true);
        expect(widest).toBeGreaterThan(BRIDGE_PARAPET - 1.4);
        expect(car.speed).toBeGreaterThan(8);
        expect(Math.abs(car.x - roadCenterX(seed, car.z))).toBeLessThanOrEqual(BRIDGE_PARAPET);
      });
    }
  }
});
