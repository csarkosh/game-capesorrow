import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { CAR_CIRCLES, CAR_RADIUS, driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { touches, touching } from "../../src/sim/car/knock.js";
import { FENCE_BREAK } from "../../src/sim/car/tuning.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { KNOCK_LOSS, knockablesFor, type Knockable } from "../../src/sim/town/knockables.js";
import { constrainCircle } from "../../src/sim/town/solid.js";
import { WORLD_SEEDS, groundOf, worldFor } from "../townWorld/world.js";

const seed = WORLD_SEEDS[0] as number;
const walk = worldFor(seed);
const world: CarWorld = walk;
const grid = knockablesFor(seed);
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const hold = (throttle: number): CarControls => ({ ...none, throttle });

function carAt(x: number, z: number, hx: number, hz: number, speed = 0): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

/** Whether the three circles of a car at (x, z) heading (hx, hz) stand in nothing solid but fence panels. */
function free(x: number, z: number, hx: number, hz: number): boolean {
  for (const along of CAR_CIRCLES) {
    const pos = { x: x + hx * along, y: 0, z: z + hz * along };
    if (constrainCircle(seed, pos, { x: 0, y: 0, z: 0 }, CAR_RADIUS, true)) return false;
  }
  return true;
}

/** A fence panel with a straight run across its middle, either way, that nothing else stands in and no other knockable lies near: where a car is driven at it. */
function approach(): { k: Knockable; hx: number; hz: number } {
  const g = groundOf(walk);
  for (const k of grid.list) {
    if (k.kind !== "fence") continue;
    for (const sign of [1, -1]) {
      const hx = -k.uz * sign;
      const hz = k.ux * sign;
      // (Restated for the estuary: a fence there is a long run of panels, not a lone one: the panels of the run beside this one, which the car drives past at a body's half width and does not touch, are left out of "no other knockable lies near". Everything else near still counts.)
      const beside = (o: Knockable): boolean => o.kind === "fence" && Math.abs(o.ux * k.ux + o.uz * k.uz) > 0.999999 && Math.abs((o.x - k.x) * k.uz - (o.z - k.z) * k.ux) < 0.01 && Math.abs((o.x - k.x) * k.ux + (o.z - k.z) * k.uz) < 2 * (k.hu + o.hu);
      let clear = grid.list.every((o) => o.id === k.id || beside(o) || Math.hypot(o.x - k.x, o.z - k.z) > 9 + o.r);
      const h0 = g.heightAt(k.x, k.z);
      for (let d = -22; d <= 8 && clear; d += 0.5) {
        const x = k.x + hx * d;
        const z = k.z + hz * d;
        clear = free(x, z, hx, hz) && Math.abs(g.heightAt(x, z) - h0) < 0.4;
      }
      if (clear) return { k, hx, hz };
    }
  }
  throw new Error("no fence panel with a free run across it");
}

const { k: panel, hx, hz } = approach();
/** How far past the panel's middle the car's centre is, along the run. */
const along = (c: Car): number => (c.x - panel.x) * hx + (c.z - panel.z) * hz;

describe("a car and a fence", () => {
  it("is stopped by a fence at a slow speed, and never comes to touch it", () => {
    const c = carAt(panel.x - hx * 12, panel.z - hz * 12, hx, hz, 4);
    let top = 0;
    for (let i = 0; i < 60 * 8; i++) {
      driveCar(world, c, hold(0.25));
      top = Math.max(top, Math.hypot(c.speed, c.slip));
      expect(touches(panel, c.x, c.z, c.hx, c.hz)).toBe(false);
    }
    expect(top).toBeLessThan(FENCE_BREAK);
    expect(top).toBeGreaterThan(3);
    expect(along(c)).toBeLessThan(0);
    expect(along(c)).toBeGreaterThan(-3.2);
    expect(Math.abs(c.speed)).toBeLessThan(0.5);
  }, timeLimit(120_000));

  it("goes through at speed, loses the fence's share and flat once, on the tick its body first touches the panel, and ends up past it", () => {
    const c = carAt(panel.x - hx * 14, panel.z - hz * 14, hx, hz, 15);
    const [share, flat] = KNOCK_LOSS.fence;
    let hits = 0;
    let lost = 0;
    let before = 0;
    for (let i = 0; i < 60 * 4 && along(c) < 8; i++) {
      const was = Math.hypot(c.speed, c.slip);
      const touched = touches(panel, c.x, c.z, c.hx, c.hz);
      driveCar(world, c, hold(1));
      if (!touched && touches(panel, c.x, c.z, c.hx, c.hz)) {
        hits++;
        before = was;
        lost = was - Math.hypot(c.speed, c.slip);
      }
    }
    expect(hits).toBe(1);
    expect(lost).toBeGreaterThan(before * share + flat - 0.4);
    expect(lost).toBeLessThan(before * share + flat + 0.4);
    expect(along(c)).toBeGreaterThan(6);
    expect(Math.abs((c.x - panel.x) * hz - (c.z - panel.z) * hx)).toBeLessThan(0.5);
  }, timeLimit(120_000));

  it("keeps going through a panel it has broken into though it is slowed under the break speed while it still overlaps it", () => {
    // Put right across the panel, as a car that broke in and was slowed there: overlapping, at 2 m/s, throttle on.
    const c = carAt(panel.x - hx * 1.5, panel.z - hz * 1.5, hx, hz, 2);
    expect(touches(panel, c.x, c.z, c.hx, c.hz)).toBe(true);
    for (let i = 0; i < 60 * 6 && along(c) < 6; i++) {
      driveCar(world, c, hold(0.5));
      expect(Math.hypot(c.speed, c.slip)).toBeLessThan(FENCE_BREAK);
    }
    expect(along(c)).toBeGreaterThan(5);
  }, timeLimit(120_000));

  it("lets a car standing still inside a panel drive out, forward or back", () => {
    for (const dir of [1, -1]) {
      const c = carAt(panel.x, panel.z, hx * dir, hz * dir, 0);
      expect(touches(panel, c.x, c.z, c.hx, c.hz)).toBe(true);
      for (let i = 0; i < 60 * 5 && touches(panel, c.x, c.z, c.hx, c.hz); i++) driveCar(world, c, hold(0.5));
      expect(touches(panel, c.x, c.z, c.hx, c.hz)).toBe(false);
      expect(Math.abs(c.x - panel.x) + Math.abs(c.z - panel.z)).toBeGreaterThan(2);
    }
  }, timeLimit(120_000));

  it("gives the same car to the bit from the same inputs", () => {
    const run = (): Car => {
      const c = carAt(panel.x - hx * 14, panel.z - hz * 14, hx, hz, 12);
      for (let i = 0; i < 240; i++) driveCar(world, c, hold(i < 100 ? 1 : 0));
      return c;
    };
    expect(run()).toEqual(run());
  });

  it("finds the panel by the knockables' own grid", () => {
    let found = 0;
    touching(grid, panel.x, panel.z, hx, hz, (k) => {
      if (k.id === panel.id) found++;
    });
    expect(found).toBe(1);
  });
});
