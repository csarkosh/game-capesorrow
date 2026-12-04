/**
 * The car and the walker on the coast highway's bridge at every valley (`sim/town/bridgeDeck.ts`), as `bridge.test.ts` holds them on the town's: a car crosses each span at 30 m/s with every wheel on the deck
 * and never below it, is held by the parapet at 20 m/s, a walker crosses, and the car as it is drawn (`drivenGround`) stands where the simulation has it.
 *
 * The spans are the engine's own (`bridgeSpanFor`), at valleys -2 to 2 of five worlds.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF, TICK_DT } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { stepMovement, type MoveState } from "@csarkosh/engine/sim/movement";
import { bridgeSpanFor, roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { drivenGround } from "../../src/game/car/drivenGround.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { carEnv, driveCar, wheelPoints } from "../../src/sim/car/body.js";
import { FULL_SPEED } from "../../src/sim/car/tuning.js";
import { walkGround } from "../../src/sim/car/start.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { BRIDGE_HALF, BRIDGE_PARAPET, constrainBridge, constrainPylons } from "../../src/sim/town/bridgeDeck.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEEDS: readonly number[] = [20261121, 1, 7, 5, 11];
const VALLEYS: readonly number[] = [-2, -1, 0, 1, 2];
/** How far the drawn car's ground may stand from the simulation's, metres, as `drivenGround.test.ts` holds it. */
const NEAR = 0.1;
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };

type Span = { readonly zA: number; readonly zB: number };
function spanOf(seed: number, k: number): Span {
  const s = bridgeSpanFor(seed, k);
  if (s === null) throw new Error("no valleys");
  return { zA: s.zA, zB: s.zB };
}

/** The centre line's heading (hx, hz) at z, a unit vector toward +z. */
function direction(seed: number, z: number): [number, number] {
  const m = roadCenterX(seed, z + 0.5) - roadCenterX(seed, z - 0.5);
  const len = Math.sqrt(1 + m * m);
  return [m / len, 1 / len];
}

/** A car on the centre line at z heading along it at `speed`, in the gear its revs call for. */
function carAt(seed: number, z: number, speed: number, u = 0): Car {
  const [hx, hz] = direction(seed, z);
  const x = roadCenterX(seed, z) + u;
  return {
    id: 1, x, y: groundOf(worldFor(seed)).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: speed >= 25 ? 3 : speed >= 12 ? 2 : 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

/** A driver that follows the road: the turn that points the car at the centre line 12 m ahead. */
function steer(seed: number, c: Car, u = 0, look = 12, throttle = 1): CarControls {
  const ahead = c.z + look * c.hz;
  const tx = roadCenterX(seed, ahead) + u - c.x;
  const tz = ahead - c.z;
  const len = Math.sqrt(tx * tx + tz * tz);
  const cross = (tx * c.hz - tz * c.hx) / len;
  return { throttle, turn: Math.max(-1, Math.min(1, cross * 2.5)), handbrake: false, boost: false, horn: false };
}

describe("the car at every valley's span", () => {
  for (const seed of SEEDS) {
    for (const k of VALLEYS) {
      it(`crosses at 30 m/s with every wheel on the deck and never below it, no tick undone and its speed kept (seed ${seed}, valley ${k})`, () => {
        const world = worldFor(seed);
        const { zA, zB } = spanOf(seed, k);
        const car = carAt(seed, zA - 60, FULL_SPEED);
        const w = new Float64Array(8);
        let slowest = Infinity;
        let ticks = 0;
        let undone = 0;
        for (let t = 0; t < 1200 && car.z < zB + 40; t++) {
          const before = { x: car.x, z: car.z };
          driveCar(world, car, steer(seed, car));
          if (car.x === before.x && car.z === before.z) undone++;
          if (car.z >= zA && car.z <= zB) {
            ticks++;
            slowest = Math.min(slowest, car.speed);
            wheelPoints(car, w);
            for (let i = 0; i < 8; i += 2) {
              const x = w[i] as number;
              const z = w[i + 1] as number;
              if (z < zA || z > zB) continue;
              const ground = groundOf(world).heightAt(x, z);
              // The world's ground under a wheel on the span is the deck, the grade line, and never under it.
              expect(Math.abs(ground - roadGradeAt(seed, z).h), `wheel at z ${z.toFixed(1)}`).toBeLessThan(0.02);
            }
            expect(Math.abs(car.y - roadGradeAt(seed, car.z).h), `car at z ${car.z.toFixed(1)}`).toBeLessThan(0.02);
          }
        }
        expect(car.z).toBeGreaterThan(zB + 30);
        // The shortest span is 135 m: four and a half seconds at 30 m/s.
        expect(ticks).toBeGreaterThan(200);
        expect(undone).toBe(0);
        expect(slowest).toBeGreaterThan(FULL_SPEED - 1.5);
      });
    }
  }

  for (const side of [-1, 1]) {
    for (const seed of SEEDS) {
      for (const k of [-1, 1]) {
        it(`is held by the ${side < 0 ? "left" : "right"} parapet when driven into it at 20 m/s at a shallow angle, and stays on the deck (seed ${seed}, valley ${k})`, () => {
          const world = worldFor(seed);
          const { zA, zB } = spanOf(seed, k);
          const z0 = zA + 15;
          const car = carAt(seed, z0, 20);
          const [hx, hz] = direction(seed, z0);
          const cs = 112 / 113;
          const sn = (side * 15) / 113;
          car.hx = hx * cs + hz * sn;
          car.hz = hz * cs - hx * sn;
          // (The road bends over a span: the driver keeps the wheel pointed at the line 40 m ahead and 9 m to the side, past the rail, so the car is run into it at a shallow angle all the way.)
          const w = new Float64Array(8);
          let widest = 0;
          let contact = false;
          for (let t = 0; t < 360 && car.z < zB - 10 && car.z > zA + 10; t++) {
            driveCar(world, car, steer(seed, car, side * 9, 40, 0.2));
            wheelPoints(car, w);
            for (let i = 0; i < 8; i += 2) {
              const x = w[i] as number;
              const z = w[i + 1] as number;
              const off = Math.abs(x - roadCenterX(seed, z));
              widest = Math.max(widest, off);
              expect(off, `tick ${t}`).toBeLessThanOrEqual(BRIDGE_HALF);
              expect(groundOf(world).heightAt(x, z)).toBeGreaterThanOrEqual(roadGradeAt(seed, z).h - 1e-9);
            }
            if (Math.abs(car.x - roadCenterX(seed, car.z)) > BRIDGE_PARAPET - 3) contact = true;
            expect(Math.abs(car.y - roadGradeAt(seed, car.z).h)).toBeLessThan(0.02);
          }
          expect(contact).toBe(true);
          expect(widest).toBeGreaterThan(BRIDGE_PARAPET - 1.4);
          expect(car.speed).toBeGreaterThan(8);
          expect(Math.abs(car.x - roadCenterX(seed, car.z))).toBeLessThanOrEqual(BRIDGE_PARAPET);
        });
      }
    }
  }

  it("does not undo a tick over any channel: the wheels' ground is the deck, never the river's bed", () => {
    for (const seed of SEEDS) {
      const world = worldFor(seed);
      for (const k of VALLEYS) {
        const { zA, zB } = spanOf(seed, k);
        const z = (zA + zB) / 2;
        const car = carAt(seed, z - 20, 10);
        const env = carEnv(world, car);
        // The slope under the wheels is the grade line's (the deck climbs with it, up to three in a hundred), not the river bed's walls.
        expect(Math.abs(Math.abs(env.slope) - Math.abs(roadGradeAt(seed, z).dz)), `seed ${seed} valley ${k}`).toBeLessThan(0.01);
        const start = car.z;
        driveCar(world, car, { throttle: 1, turn: 0, handbrake: false, boost: false, horn: false });
        expect(car.z, `seed ${seed} valley ${k}`).toBeGreaterThan(start);
      }
    }
  });
});

describe("a walker at every valley's span", () => {
  const cmd = (seq: number, moveZ: number, yaw: number, buttons = 0): InputCommand => ({ seq, moveX: 0, moveZ, yaw, pitch: 0, buttons });

  // (Valley 0's span stands in the town, whose streets, props and the bascule's operator houses stop a walker that has no one steering round them: the town's own tests walk it.)
  for (const seed of SEEDS) {
    for (const k of VALLEYS.filter((v) => v !== 0)) {
      it(`crosses it with its feet on the grade line, held inboard of the parapets (seed ${seed}, valley ${k})`, () => {
        const field = walkGround(seed);
        const { zA, zB } = spanOf(seed, k);
        const z0 = zA - 14;
        const x0 = roadCenterX(seed, z0) + 1.5;
        let s: MoveState = { pos: { x: x0, y: field.heightAt(x0, z0) + PLAYER_HALF.y + 0.01, z: z0 }, vel: { x: 0, y: 0, z: 0 }, grounded: false };
        let seq = 0;
        let lowest = Infinity;
        for (let t = 0; t < 6000 && s.pos.z < zB + 14; t++) {
          // (The road bends over a span: the walker faces the line 6 m ahead of it, 1.5 m off the centre line.)
          const yaw = Math.atan2(roadCenterX(seed, s.pos.z + 6) + 1.5 - s.pos.x, 6);
          const after = stepMovement(s, cmd(++seq, 1, yaw, 1), TICK_DT, [], PLAYER_HALF, null, field, false);
          constrainBridge(seed, after.pos, after.vel);
          constrainPylons(seed, after.pos, after.vel);
          s = after;
          if (s.pos.z > zA && s.pos.z < zB) {
            lowest = Math.min(lowest, s.pos.y - PLAYER_HALF.y - roadGradeAt(seed, s.pos.z).h);
            expect(Math.abs(s.pos.x - roadCenterX(seed, s.pos.z)), `at z ${s.pos.z.toFixed(1)}`).toBeLessThanOrEqual(BRIDGE_PARAPET);
          }
        }
        // (A walker stands its feet on the ground within a hair, and never falls to the bed under the deck.)
        expect(s.pos.z).toBeGreaterThan(zB + 10);
        expect(lowest).toBeGreaterThan(-0.2);
      });
    }
  }
});

describe("the car as it is drawn, at every valley's span", () => {
  for (const seed of SEEDS) {
    it(`stands on the deck the simulation has it on, centre line and lanes, along each span and its approaches (world ${seed})`, () => {
      const sim = walkGround(seed);
      const drawn = drivenGround(townGround(seed));
      for (const k of VALLEYS) {
        const { zA, zB } = spanOf(seed, k);
        let gap = 0;
        let at = "";
        for (let z = zA - 12; z <= zB + 12; z += 2) {
          for (const u of [-3, 0, 3]) {
            const x = roadCenterX(seed, z) + u;
            const d = Math.abs(drawn(x, z) - sim.heightAt(x, z));
            if (d > gap) {
              gap = d;
              at = `valley ${k} x ${x.toFixed(1)} z ${z.toFixed(1)}: drawn ${drawn(x, z).toFixed(2)}, driven ${sim.heightAt(x, z).toFixed(2)}`;
            }
          }
        }
        expect(gap, at).toBeLessThan(NEAR);
      }
    });
  }
});
