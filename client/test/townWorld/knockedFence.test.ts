import { describe, expect, it } from "vitest";
import { knockGrid, knockableAt, type Knockable } from "../../src/sim/town/knockables.js";
import { DOWN_SECONDS, FALL_SECONDS, KNOCK_SHAPE, RISE_SECONDS, fallenBy, lieSeconds, newKnocked, stepKnocked, tipEdge, turnedBox, type Down, type KnockCar } from "../../src/game/town/knocked.js";

const DT = 1 / 60;
const flat = (): number => 0;
const NONE: KnockCar[] = [];
/** A panel 2.4 m long lying along x, 0.14 m thick, centred at (0, 5): a car heading +z or -z meets it across its line. */
const panel = (ux = 1, uz = 0): Knockable => knockableAt(0, "fence", 0, 5, { ux, uz, hu: 1.2, hv: 0.07 });
const car = (z: number, hz: number, speed: number, hx = 0): KnockCar => ({ x: 0, z, hx, hz, speed, slip: 0 });

describe("a fence panel a car has run through, drawn", () => {
  it("falls across its own line toward where the car goes, from either side", () => {
    for (const [z, hz] of [[2.5, 1], [7.5, -1]] as const) {
      const set = newKnocked();
      expect(stepKnocked(set, knockGrid([panel()]), [car(z, hz, 12)], DT, flat)).toBe(1);
      const d = set.list[0] as Down;
      // The panel's normal is z: the way the car goes.
      expect(d.dx).toBeCloseTo(0, 9);
      expect(d.dz).toBeCloseTo(hz, 9);
      // Tipped over its own foot: no more than its half width from its line.
      expect(d.edge).toBeCloseTo(0.07, 9);
      expect(fallenBy(d)).toBe(0);
    }
  });

  it("falls across its line even when the car arrives at a slant or by a corner, and for a panel along z or turned", () => {
    for (const [ux, uz] of [[0, 1], [0.6, 0.8], [-0.8, 0.6]] as const) {
      const k = panel(ux, uz);
      const nx = -uz;
      const nz = ux;
      // A car heading along the normal, or slanted, the right way.
      for (const side of [1, -1]) {
        const set = newKnocked();
        const hx = nx * side;
        const hz = nz * side;
        const sl = { x: k.x - hx * 2.5 + hz * 0.3, z: k.z - hz * 2.5 - hx * 0.3, hx: hx * 0.96 + hz * 0.28, hz: hz * 0.96 - hx * 0.28, speed: 10, slip: 0 };
        stepKnocked(set, knockGrid([k]), [sl], DT, flat);
        const d = set.list[0] as Down;
        expect(d).toBeDefined();
        // Parallel to the normal, signed by the car's velocity.
        expect(Math.abs(d.dx * ux + d.dz * uz)).toBeLessThan(1e-9);
        expect(d.dx * hx + d.dz * hz).toBeGreaterThan(0.9);
      }
    }
  });

  it("is turned as its own box, lies to a right angle, and lies for 45 s, not 12", () => {
    const k = panel();
    expect(KNOCK_SHAPE.fence.rest).toBe(Math.PI / 2);
    expect(turnedBox(k).hu).toBeGreaterThan(1.2);
    expect(tipEdge(k, 0, 1)).toBeCloseTo(0.07, 9);
    expect(lieSeconds("fence")).toBe(45);
    expect(lieSeconds("trash can")).toBe(DOWN_SECONDS);
    const grid = knockGrid([k]);
    const set = newKnocked();
    stepKnocked(set, grid, [car(2.5, 1, 12)], DT, flat);
    const d = set.list[0] as Down;
    for (let t = 0; t < FALL_SECONDS + 0.2; t += DT) stepKnocked(set, grid, NONE, DT, flat);
    expect(fallenBy(d)).toBeCloseTo(Math.PI / 2, 9);
    // Past what everything else lies for, still down.
    for (let t = 0; t < DOWN_SECONDS + 5; t += DT) stepKnocked(set, grid, NONE, DT, flat);
    expect(set.list.length).toBe(1);
    expect(d.rising).toBe(0);
    for (let t = 0; t < 45 - DOWN_SECONDS - 5 - 1; t += DT) stepKnocked(set, grid, NONE, DT, flat);
    expect(d.rising).toBe(0);
    // Then up.
    for (let t = 0; t < 3 + RISE_SECONDS + 0.5; t += DT) stepKnocked(set, grid, NONE, DT, flat);
    expect(set.list.length).toBe(0);
  });
});
