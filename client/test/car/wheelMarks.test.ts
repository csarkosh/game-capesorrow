import { describe, expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { WORLD_SEEDS, siteFor } from "../townWorld/world.js";
import { GRAVEL, OPEN, PAVED, TRACKS } from "../../src/sim/car/types.js";
import {
  MARK_JUMP, PRESS_MOST, PRESS_SLOW, TORN_BRAKE, TORN_LOCKED, TORN_SLIDE, TORN_SPIN, TYRE_HALF, newWheelTrail, stampWheels, wheelMark, type MarkCar,
} from "../../src/game/car/wheelMarks.js";

const car = (over: Partial<MarkCar> & { throttle?: number; handbrake?: boolean; boost?: boolean } = {}): MarkCar => ({
  x: 0, z: 0, hx: 0, hz: 1, speed: 8, slip: 0, gear: 2, ...over,
  controls: { throttle: over.throttle ?? 0.5, handbrake: over.handbrake ?? false, boost: over.boost ?? false },
});
const mark = (c: MarkCar, surface: 0 | 1 | 2 | 3, rear: boolean): { pressed: number; torn: number } => {
  const out = { pressed: 0, torn: 0 };
  wheelMark(c, surface, rear, out);
  return out;
};

describe("what a wheel leaves on the ground", () => {
  it("marks open ground and wheel tracks, and never pavement or gravel", () => {
    const hard = car({ slip: 6, handbrake: true });
    expect(mark(hard, PAVED, true)).toEqual({ pressed: 0, torn: 0 });
    expect(mark(hard, GRAVEL, true)).toEqual({ pressed: 0, torn: 0 });
    expect(mark(hard, OPEN, true).torn).toBeGreaterThan(0);
    expect(mark(hard, TRACKS, true).pressed).toBeGreaterThan(0);
  });

  it("presses grass by the car's weight alone, deeper the faster it goes, and leaves nothing at rest", () => {
    expect(mark(car({ speed: 0 }), OPEN, false)).toEqual({ pressed: 0, torn: 0 });
    const slow = mark(car({ speed: 1 }), OPEN, false);
    const fast = mark(car({ speed: 20 }), OPEN, false);
    expect(slow.pressed).toBeGreaterThanOrEqual(PRESS_SLOW);
    expect(fast.pressed).toBeCloseTo(PRESS_MOST, 9);
    expect(fast.pressed).toBeGreaterThan(slow.pressed);
    // Rolling tears nothing.
    expect(slow.torn).toBe(0);
    expect(fast.torn).toBe(0);
  });

  it("tears the earth under the driven wheels with the pedal to the floor in first gear, and not under the front ones or without it", () => {
    const floored = car({ speed: 6, gear: 1, throttle: 1, boost: true });
    expect(mark(floored, OPEN, true).torn).toBeCloseTo(TORN_SPIN, 9);
    expect(mark(floored, OPEN, false).torn).toBe(0);
    expect(mark(car({ speed: 6, gear: 1, throttle: 1 }), OPEN, true).torn).toBe(0);
    expect(mark(car({ speed: 20, gear: 2, throttle: 1, boost: true }), OPEN, true).torn).toBe(0);
  });

  it("tears it under braked wheels, under the handbrake's locked rear, and under any wheel that slides", () => {
    expect(mark(car({ speed: 12, throttle: -1 }), OPEN, false).torn).toBeCloseTo(TORN_BRAKE, 9);
    expect(mark(car({ speed: 12, throttle: -1 }), OPEN, true).torn).toBeCloseTo(TORN_BRAKE, 9);
    // Backing is not braking.
    expect(mark(car({ speed: -4, throttle: -1 }), OPEN, true).torn).toBe(0);
    expect(mark(car({ handbrake: true }), OPEN, true).torn).toBeCloseTo(TORN_LOCKED, 9);
    expect(mark(car({ handbrake: true }), OPEN, false).torn).toBe(0);
    expect(mark(car({ slip: -2.5 }), OPEN, false).torn).toBeCloseTo(TORN_SLIDE / 2, 9);
    expect(mark(car({ slip: 9 }), OPEN, false).torn).toBeCloseTo(TORN_SLIDE, 9);
  });
});

describe("a car's wheels stamped on the world", () => {
  const seed = WORLD_SEEDS[0] as number;
  // Open ground well clear of the highway and the town.
  const z = siteFor(seed).anchor.z + 5000;
  const x = roadCenterX(seed, z) + 60;

  it("stamps nothing the first time a car is seen, then one mark a wheel from where it was to where it is, a tyre wide", () => {
    expect(surfaceAt(seed, x, z)).toBe(OPEN);
    const stamps: number[][] = [];
    const sink = { stamp: (...a: number[]): void => { stamps.push(a); } };
    const trail = newWheelTrail();
    stampWheels(sink, seed, car({ x, z }), trail);
    expect(stamps.length).toBe(0);
    stampWheels(sink, seed, car({ x, z: z + 0.2 }), trail);
    expect(stamps.length).toBe(4);
    for (const [x0, z0, x1, z1, half, pressed, torn] of stamps as [number, number, number, number, number, number, number][]) {
      expect(x1).toBeCloseTo(x0, 9);
      expect(z1 - z0).toBeCloseTo(0.2, 9);
      expect(half).toBe(TYRE_HALF);
      expect(pressed).toBeGreaterThan(0);
      expect(torn).toBe(0);
    }
    // The four are at the four wheels: two tracks, a track's width apart.
    const xs = [...new Set(stamps.map((s) => (s[0] as number).toFixed(3)))];
    expect(xs.length).toBe(2);
  });

  it("joins no mark across a car that was put somewhere, and stamps nothing for one that stands", () => {
    const stamps: number[][] = [];
    const sink = { stamp: (...a: number[]): void => { stamps.push(a); } };
    const trail = newWheelTrail();
    stampWheels(sink, seed, car({ x, z }), trail);
    stampWheels(sink, seed, car({ x, z: z + MARK_JUMP + 1 }), trail);
    expect(stamps.length).toBe(0);
    stampWheels(sink, seed, car({ x, z: z + MARK_JUMP + 1, speed: 0 }), trail);
    expect(stamps.length).toBe(0);
    stampWheels(sink, seed, car({ x, z: z + MARK_JUMP + 1.3 }), trail);
    expect(stamps.length).toBe(4);
  });

  it("stamps nothing on the highway", () => {
    const stamps: number[][] = [];
    const sink = { stamp: (...a: number[]): void => { stamps.push(a); } };
    const trail = newWheelTrail();
    const cx = roadCenterX(seed, z);
    expect(surfaceAt(seed, cx, z)).toBe(PAVED);
    stampWheels(sink, seed, car({ x: cx, z, slip: 6 }), trail);
    stampWheels(sink, seed, car({ x: cx, z: z + 0.3, slip: 6 }), trail);
    expect(stamps.length).toBe(0);
  });
});
