import { describe, expect, it, vi } from "vitest";
import type { FeatureMask } from "@csarkosh/engine/sim/features";

const town = vi.hoisted(() => ({ shut: false }));
vi.mock("../../src/sim/town/clearing.js", async (orig) => {
  const real = (await orig()) as typeof import("../../src/sim/town/clearing.js");
  return { ...real, beyondTown: (s: number, x: number, z: number): boolean => (town.shut ? false : real.beyondTown(s, x, z)) };
});

import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { LINK_EAST, LINK_NORTH, PATH_R, linkIn, linkStationInto, linkStations } from "../../src/sim/forest/path.js";
import { pathNear } from "../../src/sim/forest/pathMask.js";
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

  it("is shut at the centre: no trees, no cover in the core, thinned cover beyond it and thinned loose rock", () => {
    const m = gladeFeatureMask(SEED, x, z, open());
    expect(m.tree).toBe(0);
    expect(m.clutter).toBe(0);
    expect(m.meadow).toBe(0);
    expect(m.loose).toBe(0.2);
    // The core's edge (5 m) is still shut, half way up its ramp is between, and from 8 to 9 m the cover is the glade's thinned 0.35.
    expect(gladeFeatureMask(SEED, x + 5, z, open()).clutter).toBe(0);
    const mid = gladeFeatureMask(SEED, x + 6.5, z, open()).clutter;
    expect(mid).toBeGreaterThan(0.1);
    expect(mid).toBeLessThan(0.3);
    const ring = gladeFeatureMask(SEED, x + 8.5, z, open());
    expect(ring.clutter).toBeCloseTo(0.35, 12);
    expect(ring.meadow).toBeCloseTo(0.35, 12);
    expect(ring.tree).toBe(0);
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
    const m = gladeFeatureMask(SEED, x + 8.5, z, { tree: 0.5, clutter: 0.4, meadow: 2, bare: 0.3, loose: 0.5 });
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

/** A station well inside a link beyond the town and clear of both glades' discs, with the unit vector across the curve there. */
function pathSpot(seed: number, nth: number): { x: number; z: number; nx: number; nz: number } {
  let seen = 0;
  for (let i = 0; i < 30; i++) for (let j = -20; j < 20; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
    if (!linkIn(seed, i, j, kind)) continue;
    const n = linkStations(seed, i, j, kind);
    const k = n >> 1;
    linkStationInto(seed, i, j, kind, k - 1);
    const x0 = PATH_R[0] as number, z0 = PATH_R[1] as number;
    linkStationInto(seed, i, j, kind, k + 1);
    const x1 = PATH_R[0] as number, z1 = PATH_R[1] as number;
    linkStationInto(seed, i, j, kind, k);
    const x = PATH_R[0] as number, z = PATH_R[1] as number;
    if (!beyondTown(seed, x, z) || !beyondTown(seed, x + 3, z) || !beyondTown(seed, x - 3, z) || !beyondTown(seed, x, z + 3) || !beyondTown(seed, x, z - 3)) continue;
    const l = Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2);
    if (seen++ === nth) return { x, z, nx: -(z1 - z0) / l, nz: (x1 - x0) / l };
  }
  throw new Error("no path spot");
}

describe("the band along a foot path", () => {
  const sp = pathSpot(SEED, 0);

  it("shuts trees, cover and meadow on the curve and leaves loose rock and bare alone", () => {
    const m = gladeFeatureMask(SEED, sp.x, sp.z, { tree: 1, clutter: 1, meadow: 1, bare: 0.25, loose: 0.8 });
    expect(m.tree).toBe(0);
    expect(m.clutter).toBe(0);
    expect(m.meadow).toBe(0);
    expect(m.bare).toBe(0.25);
    expect(m.loose).toBe(0.8);
    expect(gladeFeatureMask(SEED, sp.x, sp.z, open()).loose).toBe(1);
  });

  it("opens the cover from 0.5 m and the trees from 1 m, and is the input itself from 2 m", () => {
    for (const side of [-1, 1]) {
      const at = (d: number): FeatureMask => ({ ...gladeFeatureMask(SEED, sp.x + side * d * sp.nx, sp.z + side * d * sp.nz, open()) });
      const a = at(0.7);
      expect(a.clutter).toBeGreaterThan(0);
      expect(a.clutter).toBeLessThan(1);
      expect(a.meadow).toBe(a.clutter);
      expect(a.tree).toBe(0);
      const b = at(1.5);
      expect(b.clutter).toBe(1);
      expect(b.tree).toBeGreaterThan(0);
      expect(b.tree).toBeLessThan(1);
      const input = open();
      expect(gladeFeatureMask(SEED, sp.x + side * 2.1 * sp.nx, sp.z + side * 2.1 * sp.nz, input)).toBe(input);
    }
  });

  it("grows monotonically with the distance from the curve", () => {
    let lt = -1, lc = -1;
    for (let d = 0; d <= 2.2; d += 0.02) {
      const m = gladeFeatureMask(SEED, sp.x + d * sp.nx, sp.z + d * sp.nz, open());
      expect(m.tree).toBeGreaterThanOrEqual(lt - 1e-3);
      expect(m.clutter).toBeGreaterThanOrEqual(lc - 1e-3);
      lt = m.tree;
      lc = m.clutter;
    }
  });

  it("is open where the town's reach is, whatever the band says", () => {
    town.shut = true;
    try {
      const input = open();
      expect(gladeFeatureMask(SEED, sp.x, sp.z, input)).toBe(input);
    } finally {
      town.shut = false;
    }
  });

  it("in a glade's disc on a path: shut, and no field above the input's, each factor once", () => {
    let found = 0;
    for (let i = 0; i < 30 && found < 5; i++) for (let j = -20; j < 20 && found < 5; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
      if (!linkIn(SEED, i, j, kind)) continue;
      linkStationInto(SEED, i, j, kind, 0);
      const x = PATH_R[0] as number, z = PATH_R[1] as number;
      if (!beyondTown(SEED, x, z) || !beyondTown(SEED, x + 20, z) || !beyondTown(SEED, x - 20, z)) continue;
      const input = { tree: 0.9, clutter: 0.8, meadow: 0.7, bare: 0.1, loose: 0.6 };
      const both = { ...gladeFeatureMask(SEED, x, z, input) };
      expect(both.tree).toBe(0);
      expect(both.clutter).toBe(0);
      expect(both.loose as number).toBeLessThanOrEqual(0.6);
      expect(both.bare).toBe(0.1);
      // between the glade's cover and its trees' ramp and on the band: cover multiplied by both, once
      linkStationInto(SEED, i, j, kind, 4);
      const x4 = PATH_R[0] as number, z4 = PATH_R[1] as number;
      const m = { ...gladeFeatureMask(SEED, x4, z4, { tree: 1, clutter: 1, meadow: 1, bare: 0 }) };
      expect(m.clutter).toBe(0);
      found++;
    }
    expect(found).toBeGreaterThan(0);
  });

  it("never exceeds the input, at 5,000 points on and beside paths, with a missing loose read as 1", () => {
    let k = 99, n = 0, bandHits = 0;
    for (let s = 0; s < 3; s++) {
      const p = pathSpot(SEED, s);
      for (let q = 0; q < 1700; q++) {
        k = (Math.imul(k, 1664525) + 1013904223) | 0;
        const a = (((k >>> 8) & 0xffff) / 0xffff) * 6;
        const r = ((k >>> 4) & 0xfff) / 0xfff;
        const x = p.x + (a - 3) * p.nx + (r - 0.5) * 8 * p.nz;
        const z = p.z + (a - 3) * p.nz - (r - 0.5) * 8 * p.nx;
        const input = { tree: 0.5, clutter: 0.4, meadow: 2, bare: 0.3, loose: 0.5 };
        const o = gladeFeatureMask(SEED, x, z, input);
        if (o !== input) bandHits++;
        expect(o.tree).toBeLessThanOrEqual(0.5);
        expect(o.clutter).toBeLessThanOrEqual(0.4);
        expect(o.meadow).toBeLessThanOrEqual(2);
        expect(o.bare).toBe(0.3);
        expect(o.loose as number).toBeLessThanOrEqual(0.5 + 1e-15);
        expect(pathNear(SEED, x, z) || o === input).toBe(true);
        n++;
      }
    }
    expect(n).toBe(5100);
    expect(bandHits).toBeGreaterThan(200);
  });
});
