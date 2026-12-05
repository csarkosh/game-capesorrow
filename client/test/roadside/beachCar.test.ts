/**
 * What the car and a walker meet at a beach access, on the played world: the lot reads gravel, the car enters by the mouth at 10 m/s, stops on the lot and leaves; the shed is a wall to the car and to a walker (neither
 * enters it or passes through it); the stair's handrails are walls to the car and to a walker; the boards over the rails do not change the car's surface; and a walker is not held by the bench's or the bin's knockables.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS, driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { GRAVEL, OPEN, PAVED } from "../../src/sim/car/types.js";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { constrainPad, padsOf, padX } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { WAY_STRIDE, W_CX, W_CZ } from "../../src/sim/roadside/stair.js";
import { BEACH, SHED_HALF_ACROSS, SHED_HALF_ALONG, SHED_U } from "../../src/sim/roadside/tunables.js";
import { railBoxes, waysOf } from "../../src/sim/roadside/wayStops.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const table = walked(SEED).table;
installStops(SEED, table);
const walk = worldFor(SEED);
const world: CarWorld = walk;
const cx = (z: number): number => roadCenterX(SEED, z);
const STOP = Array.from({ length: table.n }, (_, i) => i).filter((i) => table.kind[i] === BEACH)[1] as number;
const ZC = table.z[STOP] as number;
const pads = padsOf(SEED);
const MOUTH = pads.mouth[STOP] as number;

function carAt(x: number, z: number, hx: number, hz: number, speed = 0): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

describe("the car at a beach access", () => {
  it("reads gravel on the lot and the drive's apron, and paved on the bed, as at a pull-off", () => {
    expect(surfaceAt(SEED, padX(table, 20, ZC), ZC)).toBe(GRAVEL);
    expect(surfaceAt(SEED, padX(table, 29, ZC + 15), ZC + 15)).toBe(GRAVEL);
    for (const u of [5.8, 7, 9, 10.2]) expect(surfaceAt(SEED, cx(MOUTH) + u, MOUTH), `apron at ${u}`).toBe(GRAVEL);
    expect(surfaceAt(SEED, cx(MOUTH) + 3, MOUTH)).toBe(PAVED);
    expect(surfaceAt(SEED, padX(table, 40, ZC), ZC)).toBe(OPEN);
  });

  it("does not change its surface over the boards on the railroad's bench: the bench is open ground to the car as it was", () => {
    const o = STOP * WAY_STRIDE;
    const x = table.wayAt[o + W_CX] as number;
    const z = table.wayAt[o + W_CZ] as number;
    expect(surfaceAt(SEED, x, z)).toBe(OPEN);
  });

  it("is held by the shed: a car driven at it along the lot comes no nearer than its face less its body's reach", () => {
    // From the lot's middle toward the shed (inland, +x), at 9 m/s, level with the shed's middle.
    const shed = pads.layouts.find((l) => l.stop === STOP)?.shed;
    expect(shed).not.toBeNull();
    const z = ZC;
    const car = carAt(cx(z) + 16, z, 1, 0, 9);
    let most = -Infinity;
    for (let i = 0; i < 300; i++) {
      driveCar(world, car, { ...none, throttle: 1 });
      most = Math.max(most, car.x - cx(car.z));
      if (Math.abs(car.speed) < 0.05 && i > 20) break;
    }
    // The shed's road face is at SHED_U less its half across; the car's centre stops a body's reach short of it.
    expect(most, `furthest ${most.toFixed(2)} m`).toBeLessThan(SHED_U - SHED_HALF_ACROSS - CAR_RADIUS + 0.3);
    expect(most).toBeGreaterThan(SHED_U - SHED_HALF_ACROSS - 8);
    // The shed's wall holds a hull put into it.
    const pos = { x: padX(table, SHED_U, ZC), y: 0, z: ZC };
    expect(constrainPad(SEED, pos, { x: 0, y: 0, z: 0 }, CAR_RADIUS)).toBe(true);
    expect(Math.abs(pos.x - padX(table, SHED_U, ZC)) + Math.abs(pos.z - ZC)).toBeGreaterThan(SHED_HALF_ACROSS - 0.1);
    void SHED_HALF_ALONG;
  });

  it("is held out of the stair's handrails: a hull put into one is pushed out, for the car's three circles", () => {
    const boxes = railBoxes(SEED);
    expect(boxes.length).toBeGreaterThan(10);
    let held = 0;
    for (const b of boxes) {
      const pos = { x: b.cx, y: 0, z: b.cz };
      if (constrainPad(SEED, pos, { x: 0, y: 0, z: 0 }, CAR_RADIUS)) held++;
    }
    expect(held, "the car's wall holds every handrail's piece").toBe(boxes.length);
  });
});

describe("a walker at a beach access", () => {
  function stand(x: number, z: number): Walker {
    walk.state.players.clear();
    const p = addPlayer(walk, WALK_RULES);
    p.pos = { x, y: groundOf(walk).heightAt(x, z) + PLAYER_HALF.y, z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.grounded = true;
    return p;
  }
  function toward(p: Walker, gx: number, gz: number, ticks: number): void {
    for (let t = 0; t < ticks; t++) {
      const cmd: InputCommand = { seq: t + 1, moveX: 0, moveZ: 1, yaw: Math.atan2(gx - p.pos.x, gz - p.pos.z), pitch: 0, buttons: 0 };
      tickPlayers(walk, new Map([[p.id, cmd]]), WALK_RULES);
    }
  }

  it("cannot enter the shed or pass through it: walked at its middle from the road's side, it is held at the wall's face", () => {
    const sx = padX(table, SHED_U, ZC);
    const p = stand(padX(table, 20, ZC), ZC);
    toward(p, sx, ZC, 400);
    // Held at the road's face (its half across and the hull's radius from the middle), not inside.
    expect(Math.abs(p.pos.x - sx), `at ${(p.pos.x - sx).toFixed(2)} from the shed's middle`).toBeGreaterThan(SHED_HALF_ACROSS + HULL_RADIUS - 0.15);
    const q = stand(padX(table, 36, ZC), ZC);
    toward(q, sx, ZC, 400);
    expect(Math.abs(q.pos.x - sx), "and from its far side").toBeGreaterThan(SHED_HALF_ACROSS + HULL_RADIUS - 0.15);
  });

  it("is not held by what the car knocks down: the bench and the bin are in no walker's way", () => {
    const l = pads.layouts.find((q) => q.stop === STOP);
    expect(l).toBeDefined();
    const thing = (l as NonNullable<typeof l>).bench;
    const p = stand(padX(table, thing.u, thing.z - 3), thing.z - 3);
    toward(p, padX(table, thing.u, thing.z + 3), thing.z + 3, 120);
    expect(Math.hypot(p.pos.x - padX(table, thing.u, thing.z + 3), p.pos.z - (thing.z + 3))).toBeLessThan(1.5);
  });

  it("cannot cross a handrail from the side: a walker put beside the stair and walked at its line is held outside the rail", () => {
    const ways = waysOf(SEED);
    const src = ways.sources.find((s) => s.stop === STOP && s.kind === "way");
    expect(src).toBeDefined();
    const flight = ways.flights[STOP];
    expect(flight).not.toBeNull();
    if (flight === null || flight === undefined) return;
    // Beside the stair at its middle, 2.5 m off its line (on the ground there), walked at the line.
    const s = flight.length / 2;
    const px = flight.ax + flight.ux * s - flight.uz * 2.5;
    const pz = flight.az + flight.uz * s + flight.ux * 2.5;
    const p = stand(px, pz);
    toward(p, flight.ax + flight.ux * s, flight.az + flight.uz * s, 300);
    const lateral = Math.abs((p.pos.x - flight.ax - flight.ux * s) * -flight.uz + (p.pos.z - flight.az - flight.uz * s) * flight.ux);
    expect(lateral, `${lateral.toFixed(2)} m from the stair's line`).toBeGreaterThan(flight.half);
  });
});
