import { describe, expect, it, vi } from "vitest";
import type { FeatureMask } from "@csarkosh/engine/sim/features";

const town = vi.hoisted(() => ({ shut: false }));
vi.mock("../../src/sim/town/clearing.js", async (orig) => {
  const real = (await orig()) as typeof import("../../src/sim/town/clearing.js");
  return { ...real, beyondTown: (s: number, x: number, z: number): boolean => (town.shut ? false : real.beyondTown(s, x, z)) };
});

import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { gladeFeatureMask } from "../../src/sim/forest/gladeMask.js";
import { beyondTown } from "../../src/sim/town/clearing.js";

const SEED = 20261121;

function centre(): { x: number; z: number } {
  for (let i = 0; i < 40; i++) for (let j = -20; j < 20; j++) {
    if (!gladeInto(SEED, i, j)) continue;
    const x = GLADE_R[0] as number;
    const z = GLADE_R[1] as number;
    if (beyondTown(SEED, x, z) && beyondTown(SEED, x + 25, z) && beyondTown(SEED, x - 25, z)) return { x, z };
  }
  throw new Error("no glade");
}
const open = (): FeatureMask => ({ tree: 1, clutter: 1, meadow: 1, bare: 0 });

describe("gladeFeatureMask", () => {
  const { x, z } = centre();

  it("is shut at the centre: no trees, thinned cover and loose rock", () => {
    const m = gladeFeatureMask(SEED, x, z, open());
    expect(m.tree).toBe(0);
    expect(m.clutter).toBe(0.35);
    expect(m.meadow).toBe(0.35);
    expect(m.loose).toBe(0.2);
  });

  it("opens over the ramp and returns the very input beyond it", () => {
    const m = gladeFeatureMask(SEED, x + 17, z, open());
    expect(m.tree).toBeGreaterThan(0);
    expect(m.tree).toBeLessThan(1);
    expect(m.clutter).toBe(1);
    for (const d of [19.01, 200]) {
      const input = open();
      expect(gladeFeatureMask(SEED, x + d, z, input)).toBe(input);
    }
  });

  it("multiplies and never raises, from a partly shut input", () => {
    const m = gladeFeatureMask(SEED, x, z, { tree: 0.5, clutter: 0.4, meadow: 2, bare: 0.3, loose: 0.5 });
    expect(m.tree).toBeCloseTo(0, 12);
    expect(m.clutter).toBeCloseTo(0.14, 12);
    expect(m.meadow).toBeCloseTo(0.7, 12);
    expect(m.bare).toBeCloseTo(0.3, 12);
    expect(m.loose).toBeCloseTo(0.1, 12);
    let k = 1;
    for (let n = 0; n < 2000; n++) {
      k = (Math.imul(k, 1664525) + 1013904223) | 0;
      const a = ((k >>> 8) & 0xffff) / 0xffff * 2 * Math.PI;
      const r = (((k >>> 4) & 0xfff) / 0xfff) * 24;
      const input = { tree: 0.5, clutter: 0.4, meadow: 2, bare: 0.3, loose: 0.5 };
      const o = gladeFeatureMask(SEED, x + r * Math.cos(a), z + r * Math.sin(a), input);
      expect(o.tree).toBeLessThanOrEqual(0.5);
      expect(o.clutter).toBeLessThanOrEqual(0.4);
      expect(o.meadow).toBeLessThanOrEqual(2);
      expect(o.bare).toBe(0.3);
      expect(o.loose as number).toBeLessThanOrEqual(0.5 + 1e-15);
    }
  });

  it("treats a missing loose as 1", () => {
    expect(gladeFeatureMask(SEED, x, z, open()).loose).toBe(0.2);
  });

  it("is open where the town's reach is, whatever the glade says", () => {
    town.shut = true;
    try {
      const input = open();
      expect(gladeFeatureMask(SEED, x, z, input)).toBe(input);
    } finally {
      town.shut = false;
    }
  });

  it("never lets the trees fall as the distance grows", () => {
    let last = -1;
    for (let d = 0; d <= 25; d += 0.05) {
      const t = gladeFeatureMask(SEED, x + d, z, open()).tree;
      expect(t).toBeGreaterThanOrEqual(last - 1e-15);
      last = t;
    }
  });
});
