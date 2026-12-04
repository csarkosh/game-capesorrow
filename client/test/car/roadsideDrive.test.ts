/**
 * The roadside furniture as `driveCar` meets it (the wiring, not the lookups alone): a car driven through an inland post on the highway of the played world loses speed in the tick its body comes to touch it and carries on; a car driven at the sea-side
 * guardrail from the road is held on the road side (its offset from the centre line never passes the rail's face less its radius); and a car inside the town's reach is untouched by the furniture.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { CAR_RADIUS, driveCar, type CarWorld } from "../../src/sim/car/body.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { FURNITURE_POST_OFF, FURNITURE_RAIL_FRONT, FURNITURE_STATION } from "../../src/sim/town/furnitureTuning.js";
import { DELINEATOR, SEA, SLOT_LENGTH, reachOf, slotTable } from "../../src/sim/furniture/slots.js";
import { constrainFurniture, furnitureKnock, furnitureTouching } from "../../src/sim/furniture/lookup.js";
import { driveRun } from "../../src/sim/car/driveRun.js";
import { RURAL_HALF, roadCentreX } from "../../src/sim/town/roadCentre.js";
import { HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const seed = 20261121;
const walk = worldFor(seed);
const world: CarWorld = walk;
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const cx = (z: number): number => roadCenterX(seed, z);

function carAt(x: number, z: number, hx: number, hz: number, speed = 0): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

describe("driveCar and the highway's furniture", () => {
  it("slows a car at the tick its body comes to touch an inland post, and the car carries on", () => {
    // A plain delineator on the inland side, in a stretch with no sign: slot 17's first station.
    const slot = 17;
    const t = slotTable(seed, slot);
    const e = [0, 1, 2, 3, 4].find((q) => t.land[q] === DELINEATOR && t.land[q + 1 > 4 ? 4 : q + 1] === DELINEATOR) as number;
    const zp = (slot * 5 + e) * FURNITURE_STATION;
    const z0 = zp - 75;
    const len = Math.hypot(cx(zp) + FURNITURE_POST_OFF - (cx(z0) + FURNITURE_POST_OFF), zp - z0);
    const hx = (cx(zp) - cx(z0)) / len;
    const hz = (zp - z0) / len;
    const car = carAt(cx(z0) + FURNITURE_POST_OFF, z0, hx, hz, 6);
    let hit = -1;
    let before = 0;
    let after = 0;
    const top: number[] = [];
    for (let i = 0; i < 900; i++) {
      const was = car.speed;
      driveCar(world, car, { ...none, throttle: 1 });
      let touched = false;
      furnitureTouching(seed, car.x, car.z, car.hx, car.hz, () => {
        touched = true;
      });
      top.push(car.speed);
      if (touched && hit < 0) {
        hit = i;
        before = was;
        after = car.speed;
      }
      if (car.z > zp + 8) break;
    }
    expect(hit, "the body never came to touch the post").toBeGreaterThan(0);
    // The tick's own throttle adds speed (under 0.1 m/s a tick); the post takes a tenth of the speed and half a metre a second.
    expect(before - after, `speed ${before.toFixed(2)} before, ${after.toFixed(2)} after`).toBeGreaterThan(0.5);
    // And the car carries on past it.
    expect(car.z).toBeGreaterThan(zp + 4);
    expect(car.speed).toBeGreaterThan(3);
  });

  it("holds a car driven at the sea-side guardrail on the road side of it", () => {
    // Slot -12 is a run of rail along a drop, the whole slot (z -3000 to -2750).
    const z0 = -2990;
    const t = slotTable(seed, -12);
    expect((t.flags[SEA] as Uint8Array)[1 + 3]).not.toBe(0);
    const tan = (cx(z0 + 5) - cx(z0 - 5)) / 10;
    // Heading 0.25 rad toward the sea (-x) of the road's own.
    const base = Math.atan2(tan, 1) - 0.25;
    const car = carAt(cx(z0), z0, Math.sin(base), Math.cos(base), 12);
    let least = 0;
    let travelled = 0;
    for (let i = 0; i < 360; i++) {
      driveCar(world, car, { ...none, throttle: 1 });
      const u = car.x - cx(car.z);
      if (car.z > -2760) break;
      least = Math.min(least, u);
      travelled++;
    }
    expect(travelled, "the car drove along the run").toBeGreaterThan(100);
    // Its centre can come no nearer the sea than the rail's face less its radius (and a few centimetres for the body's corner and the road's heading).
    expect(least, `offset ${least.toFixed(2)} m`).toBeGreaterThan(-(FURNITURE_RAIL_FRONT - CAR_RADIUS) - 0.4);
    expect(least).toBeLessThan(-3);
  });

  it("leaves a car inside the town's reach alone: no hit and no wall on the post line or the rail line", () => {
    const r = reachOf(seed);
    let probes = 0;
    for (let z = Math.ceil((r[1] as number) + 10); z < (r[2] as number) - 10; z += 25) {
      for (const off of [-FURNITURE_RAIL_FRONT - 0.2, -FURNITURE_POST_OFF, FURNITURE_POST_OFF, FURNITURE_RAIL_FRONT + 0.2]) {
        const car = carAt(cx(z) + off, z, 0, 1, 10);
        expect(furnitureKnock(seed, car, car.x - 2, car.z - 2, 0, 1), `z ${z} off ${off}`).toBe(0);
        expect(car.speed).toBe(10);
        const pos = { x: cx(z) + off, y: 0, z };
        expect(constrainFurniture(seed, pos, { x: 0, y: 0, z: 0 }, CAR_RADIUS)).toBe(false);
        probes++;
      }
    }
    expect(probes).toBeGreaterThan(100);
    void SLOT_LENGTH;
  });

  it("leaves the run up the highway into town clear: the lane of the drive in meets no post, sign or rail", () => {
    // The scene's run (`driveRun.ts`) is found clear of the town's knockables and solids; the furniture is asked for by z and is not in those lists, so its clearance is held here.
    const run = driveRun(seed, HANDOVER_S);
    expect(run, "the played world has a run").not.toBeNull();
    if (run === null) return;
    let steps = 0;
    for (let z = run.z; z <= run.townZ; z += 1) {
      const x = roadCentreX(seed, z) + RURAL_HALF / 2;
      let touched = 0;
      furnitureTouching(seed, x, z, run.hx, run.hz, () => void touched++);
      expect(touched, `a post or sign in the lane at z ${z.toFixed(0)}`).toBe(0);
      const pos = { x, y: 0, z };
      expect(constrainFurniture(seed, pos, { x: 0, y: 0, z: 0 }, CAR_RADIUS), `a rail in the lane at z ${z.toFixed(0)}`).toBe(false);
      steps++;
    }
    expect(steps).toBeGreaterThan(300);
  });
});
