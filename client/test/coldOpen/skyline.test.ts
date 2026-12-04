import { describe, expect, it } from "vitest";
import { eaveOf, roofRise, sightBlocked, sightClear, skylineOf } from "../../src/game/coldOpen/skyline.js";
import type { Building } from "../../src/sim/town/types.js";

/** What the buildings hide from an eye, in 2.5D: each building a box from the ground to its eave over its turned footprint. */

const EYE = 1.6;

describe("a line of sight through the town's boxes", () => {
  it("is blocked by a box between the eye and the point, under its top, and not by one beside the line", () => {
    const sky = skylineOf([{ x: 50, z: 0, ux: 1, uz: 0, hu: 10, hv: 10, top: 12 }]);
    expect(sightBlocked(sky, 0, EYE, 0, 100, 5, 0)).toBe(true);
    // The same line moved 11 m to the side passes the box's flank.
    expect(sightBlocked(sky, 0, EYE, 11, 100, 5, 11)).toBe(false);
    // A point in front of the box is not hidden by it.
    expect(sightBlocked(sky, 0, EYE, 0, 35, 5, 0)).toBe(false);
    // Either way along the line.
    expect(sightBlocked(sky, 100, EYE, 0, 0, 5, 0)).toBe(true);
  });

  it("says how far along a line it is clear: to the nearest box it passes under the top of, whichever cell lists it, or the whole way", () => {
    // Two boxes on the line, the nearer at 40 m, and a third beside it.
    const sky = skylineOf([
      { x: 80, z: 0, ux: 1, uz: 0, hu: 5, hv: 5, top: 12 },
      { x: 45, z: 0, ux: 1, uz: 0, hu: 5, hv: 30, top: 12 },
      { x: 20, z: 20, ux: 1, uz: 0, hu: 5, hv: 5, top: 12 },
    ]);
    expect(sightClear(sky, 0, EYE, 0, 100, 5, 0)).toBeCloseTo(0.4, 9);
    // The other way, to the far box's far face.
    expect(sightClear(sky, 100, EYE, 0, 0, 5, 0)).toBeCloseTo(0.15, 9);
    // Over a low box: the line goes under its top only where it has come down to it.
    const low = skylineOf([{ x: 50, z: 0, ux: 1, uz: 0, hu: 10, hv: 10, top: 6 }]);
    expect(sightClear(low, 0, 10, 0, 100, 0, 0)).toBeCloseTo(0.4, 9);
    // Clear all the way, and the same answer as the plain test.
    expect(sightClear(sky, 0, EYE, 35, 100, 5, 35)).toBe(1);
    expect(sightBlocked(sky, 0, EYE, 35, 100, 5, 35)).toBe(false);
    expect(sightClear(skylineOf([]), 0, EYE, 0, 100, 5, 0)).toBe(1);
  });

  it("lets a ten-metre figure's head show over a low roof near it, while its feet are hidden", () => {
    // A one-storey building 10 m in front of a figure 100 m off.
    const sky = skylineOf([{ x: 85, z: 0, ux: 1, uz: 0, hu: 4, hv: 6, top: 5 }]);
    expect(sightBlocked(sky, 0, EYE, 0, 100, 9.6, 0)).toBe(false);
    expect(sightBlocked(sky, 0, EYE, 0, 100, 0.5, 0)).toBe(true);
    // A tall one hides it whole.
    const tall = skylineOf([{ x: 85, z: 0, ux: 1, uz: 0, hu: 4, hv: 6, top: 14 }]);
    expect(sightBlocked(tall, 0, EYE, 0, 100, 9.6, 0)).toBe(true);
  });

  it("clips the line to a turned footprint: through its middle it is blocked, past its corner it is not", () => {
    // A square 20 m a side turned by the 3-4-5 bearing; its corners lie 14.1 m from its centre.
    const sky = skylineOf([{ x: 0, z: 50, ux: 0.6, uz: 0.8, hu: 10, hv: 10, top: 20 }]);
    expect(sightBlocked(sky, 0, EYE, 0, 0, 5, 100)).toBe(true);
    // The footprint's reach along x at z = 50: |0.6| * 10 + |0.8| * 10 = 14; a line at x = 14.5 clears it, one at x = 9 does not.
    expect(sightBlocked(sky, 14.5, EYE, 0, 14.5, 5, 100)).toBe(false);
    expect(sightBlocked(sky, 9, EYE, 0, 9, 5, 100)).toBe(true);
  });

  it("finds a box across many cells of the grid, and none where there is none", () => {
    const sky = skylineOf([{ x: 300, z: 200, ux: 1, uz: 0, hu: 5, hv: 5, top: 30 }, { x: -200, z: -200, ux: 1, uz: 0, hu: 5, hv: 5, top: 30 }]);
    expect(sightBlocked(sky, 0, EYE, 0, 600, 5, 400)).toBe(true);
    expect(sightBlocked(sky, 0, EYE, 0, 600, 5, 380)).toBe(false);
    expect(sightBlocked(skylineOf([]), 0, EYE, 0, 600, 5, 400)).toBe(false);
  });
});

describe("a building's eave", () => {
  const house = (roof: Building["roof"], height: number, state: Building["state"] = "open"): Building =>
    ({ id: 0, lot: 0, centre: { x: 10, z: 20 }, halfAlong: 6, halfAcross: 4, bearing: { a: 0, b: 1, c: 1, deg: 0 }, storeys: 1, height, roof, kind: "house", era: 1900, material: "wood", state, front: { x: 0, z: -1 } }) as Building;

  it("is its floor (the highest ground under it) plus its height, less a pitched roof's rise as the town draws it", () => {
    const sloped = { heightAt: (x: number) => x * 0.1 };
    const anchor = { x: 100, z: 0 };
    // Along the compass its half along (6 m) runs north and its half across (4 m) east: x spans 106 to 114, and the floor is the ground at
    // x = 114, plus 0.1.
    const floor = 11.4 + 0.1;
    expect(eaveOf(house("flat", 7), anchor, sloped)).toBeCloseTo(floor + 7, 6);
    // A gable over a 4 m half width: rise min(max(2.2, 1.2), 4, ...) = 2.2.
    expect(roofRise(house("gable", 7), floor)).toBeCloseTo(2.2, 6);
    expect(eaveOf(house("gable", 7), anchor, sloped)).toBeCloseTo(floor + 7 - 2.2, 6);
    // A ruin's walls stand at 60 % of its height, at least 2.6 m, with no roof.
    expect(eaveOf(house("gable", 7, "ruin"), anchor, sloped)).toBeCloseTo(floor + 4.2, 6);
  });
});
