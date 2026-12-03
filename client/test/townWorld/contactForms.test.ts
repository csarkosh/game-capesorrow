/** The contact sheets many things share (`contactShade.ts`, `props/propShade.ts`): a box's, a fence's ribbon's and a wall's, and that a thing a car moves takes its own along. */
import { describe, expect, it } from "vitest";
import "./world.js";
import { finish } from "@csarkosh/engine/game/syncJobs";
import { BOX_SEED, FENCE_SEED, PANELS_MOST, contactBox, contactRibbon, contactRing, contactWall, lessHoles, withContact, type ContactGround } from "../../src/game/town/contactShade.js";
import { turnedBox } from "../../src/game/town/knocked.js";
import { KNOCK_OVER, KNOCK_UNDER } from "../../src/game/town/paint.js";
import { MeshBuilder, SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { propReach } from "../../src/game/town/props/propShade.js";
import { SHOVE_MARGIN } from "../../src/game/town/struck.js";
import { SEED_STEPS } from "../../src/game/town/surfacePack.js";
import { KNOCK_VERTEX, townAlphaCode } from "../../src/game/town/townMaterial.js";
import { townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import { knockablesOf } from "../../src/sim/town/knockables.js";

const flat: ContactGround = { heightAt: () => 0, inside: () => false };
const origin = { x: 0, z: 0, fx: 1, fz: 0, planeAt: () => 0 };
const laid = (fn: () => void): ReturnType<MeshBuilder["take"]> & { n: number } => {
  const m = new MeshBuilder();
  withContact(m, fn);
  const n = m.vertices;
  return { ...m.take(), n };
};

describe("a box's dark", () => {
  it("is one quad on level ground, and nothing where there is no sheet", () => {
    const a = laid(() => contactBox(origin, flat, [0.5, 0.3], 0.05, 0.6, 0.9));
    expect(a.n).toBe(4);
    expect(Math.max(...a.positions.filter((_, i) => i % 3 === 0))).toBeCloseTo(1.1);
    const m = new MeshBuilder();
    withContact(undefined, () => contactBox(origin, flat, [0.5, 0.3], 0.05, 0.6, 0.9));
    expect(m.vertices).toBe(0);
  });

  it("is cut in four where the ground bends under it", () => {
    const bowl: ContactGround = { heightAt: (x, z) => 0.05 * (x * x + z * z), inside: () => false };
    expect(laid(() => contactBox(origin, bowl, [0.5, 0.5], 0.05, 0.7, 0.9)).n).toBe(9);
  });

  it("stops at a curb's edge and at a wall, to a couple of centimetres", () => {
    const curb: ContactGround = { heightAt: (x) => (x > 0.8 ? -0.15 : 0), inside: (_, z) => z > 0.5 };
    const a = laid(() => contactBox(origin, curb, [0.3, 0.3], 0.3, 0.7, 0.9));
    const xs = a.positions.filter((_, i) => i % 3 === 0);
    const zs = a.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...xs)).toBeLessThanOrEqual(0.8);
    expect(Math.max(...xs)).toBeGreaterThan(0.76);
    expect(Math.min(...xs)).toBeCloseTo(-1);
    expect(Math.max(...zs)).toBeLessThanOrEqual(0.5);
    expect(Math.max(...zs)).toBeGreaterThan(0.46);
    // Nothing of it hangs over the road.
    expect(Math.min(...a.positions.filter((_, i) => i % 3 === 1))).toBeGreaterThan(0);
  });

  it("reaches out from the sides of what is built against a wall, and stops at the wall", () => {
    const wall: ContactGround = { heightAt: () => 0, inside: (_, z) => z < -0.5 + 0.02 };
    const a = laid(() => contactBox(origin, wall, [1, 0.5], 0.05, 0.7, 0.9));
    const xs = a.positions.filter((_, i) => i % 3 === 0);
    const zs = a.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...xs)).toBeGreaterThan(1.65);
    expect(Math.min(...xs)).toBeLessThan(-1.65);
    expect(Math.max(...zs)).toBeCloseTo(1.2);
    expect(Math.min(...zs)).toBeGreaterThan(-0.55);
  });

  it("follows any ground round what runs down into it", () => {
    const slope: ContactGround = { heightAt: (x) => 0.3 * x, inside: () => false, any: true };
    const xs = laid(() => contactBox(origin, slope, [1, 0.5], 0.05, 0.7, 0.9)).positions.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs)).toBeCloseTo(1.7);
    expect(Math.min(...xs)).toBeCloseTo(-1.7);
  });

  it("keeps its numbers inside the packed record's bounds however big the thing is, and the same dark in metres", () => {
    for (const [half, round] of [[[0.5, 0.3], 0.2], [[4.5, 4.5], 4.5], [[9, 12], 0.1], [[2, 2], 2]] as const) {
      const a = laid(() => contactBox(origin, flat, half, round, 0.8, 0.9));
      const at = (c: number): number => a.surface[c] as number;
      // Float 8 holds up to 4, float 9 up to 16 (`surfacePack.ts`), and float 10 is a window's blinds over a half.
      expect(at(8)).toBeLessThan(1023 / 256);
      expect(at(9)).toBeLessThan(1023 / 64);
      expect(at(10)).toBeLessThanOrEqual(0.5);
      // Everything the material takes a distance from is on one scale: the footprint, its rounding, the reach and the corner's place.
      const k = half[0] / at(8);
      expect(half[1] / at(9)).toBeCloseTo(k, 4);
      expect(0.8 / at(1)).toBeCloseTo(k, 4);
      expect(round / at(10)).toBeCloseTo(k, 4);
      expect(Math.max(...a.uvs.filter((_, i) => i % 2 === 0)) * k).toBeCloseTo(half[0] + 0.8, 4);
    }
  });

  it("reaches as far as the thing is tall: little from litter, no further than a pole's from anything", () => {
    expect(propReach(0.07)).toBeLessThan(0.2);
    expect(propReach(0.45)).toBeGreaterThan(0.5);
    for (let h = 0.05; h < 3; h += 0.05) {
      expect(propReach(h + 0.05)).toBeGreaterThanOrEqual(propReach(h));
      expect(propReach(h)).toBeLessThan(0.8);
    }
  });
});

describe("a fence's dark", () => {
  it("is two corners at each end on level ground, however long, and one more pair where the ground bends", () => {
    expect(laid(() => contactRibbon([0, 0], 1, 0, 2.4, 16, 0.8, [0.8, 0.8], 1, 0.9, () => 0)).n).toBe(4);
    expect(laid(() => contactRibbon([0, 0], 1, 0, 2.4, 16, 0.8, [0.8, 0.8], 1, 0.9, (x) => Math.max(0, x - 12) * 0.1)).n).toBe(6);
  });

  it("goes no further toward a building on one side than it is told", () => {
    const z = laid(() => contactRibbon([0, 0], 1, 0, 2.4, 4, 0.8, [0.8, 0.15], 1, 0.9, () => 0)).positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...z)).toBeCloseTo(0.15);
    expect(Math.min(...z)).toBeCloseTo(-0.8);
  });

  it("carries no number in the blinds' float that the material cuts stripes for", () => {
    const a = laid(() => contactRibbon([0, 0], 1, 0, 2.4, 40, 0.8, [0.8, 0.8], 1, 0.9, () => 0));
    expect(a.surface[10]).toBeCloseTo(40 / PANELS_MOST);
    expect(a.surface[10] as number).toBeLessThan(0.5);
  });
});

describe("a ring's dark", () => {
  it("shares its corners", () => {
    expect(laid(() => contactRing([0, 0, 0], 0.15, 0.8, 0.9, () => 0)).n).toBe(24);
  });
});

describe("the dark on a wall", () => {
  it("is cut round the wall's openings and covers all the rest", () => {
    const r = { s0: 0, s1: 4, y0: 0, y1: 3 };
    const holes = [{ s0: 1, s1: 2, y0: 1, y1: 2 }, { s0: 3, s1: 5, y0: -1, y1: 1 }];
    const pieces = lessHoles(r, holes);
    const area = pieces.reduce((t, p) => t + (p.s1 - p.s0) * (p.y1 - p.y0), 0);
    expect(area).toBeCloseTo(12 - 1 - 1);
    for (const p of pieces) for (const h of holes) expect(Math.min(p.s1, h.s1) - Math.max(p.s0, h.s0) > 1e-6 && Math.min(p.y1, h.y1) - Math.max(p.y0, h.y0) > 1e-6).toBe(false);
    expect(laid(() => contactWall({ s0: 1, s1: 2, y0: 1, y1: 2 }, (s, y) => [s, y, 0], [0, 0, 1], [], 0.1, 0.5, 0.9)).n).toBe(4);
  });
});

describe("the material", () => {
  it("tells the two forms from the strip's and from each other as their seeds come back from the packed record", () => {
    const packed = (s: number): number => Math.floor(s) + Math.round((s % 1) * SEED_STEPS) / SEED_STEPS;
    expect(packed(BOX_SEED)).toBeGreaterThan(3.3);
    expect(packed(BOX_SEED)).toBeLessThan(3.4);
    expect(packed(FENCE_SEED)).toBeGreaterThan(3.4);
    expect(packed(FENCE_SEED)).toBeLessThan(3.5);
    const code = townAlphaCode();
    expect(code.indexOf("tsSeed>3.3&&tsSeed<3.5")).toBeLessThan(code.indexOf("tsSeed>2.5&&tsSeed<3.5"));
    expect(KNOCK_VERTEX).toContain("z>3.3&&");
  });
});

describe("the town's", () => {
  const g = townGround(20261121);
  const batches = finish(townGeometry(g, "full", { x: 0, z: 0 }));

  it("sheets of what a car moves are found by the thing's middle, as the vertex stage finds them", () => {
    const knockables = knockablesOf(g.plan, g.anchor);
    const dumpsters = g.plan.props.bins.filter((b) => b.kind === "dumpster").map((b) => ({ x: g.anchor.x + b.x, z: g.anchor.z + b.z }));
    let seen = 0;
    for (const b of batches) {
      if (b.layer !== "shade") continue;
      const { positions, normals, uvs, colors, surface } = b.arrays;
      for (let v = 0; v < positions.length / 3; v++) {
        const alpha = colors[v * 4 + 3] as number;
        if (alpha <= KNOCK_OVER || alpha >= KNOCK_UNDER) continue;
        expect(surface[v * SURFACE_FLOATS + 2]).toBeCloseTo(BOX_SEED);
        const lean = Math.hypot(normals[v * 3] as number, normals[v * 3 + 2] as number);
        const nx = (normals[v * 3] as number) / lean;
        const nz = (normals[v * 3 + 2] as number) / lean;
        const u = uvs[v * 2] as number;
        const w = uvs[v * 2 + 1] as number;
        const x = (positions[v * 3] as number) - (nx * u - nz * w);
        const z = (positions[v * 3 + 2] as number) - (nz * u + nx * w);
        const own = knockables.some((k) => {
          const t = turnedBox(k);
          return Math.abs((x - k.x) * t.ux + (z - k.z) * t.uz) < t.hu && Math.abs((x - k.x) * t.uz - (z - k.z) * t.ux) < t.hv;
        }) || dumpsters.some((d) => Math.hypot(d.x - x, d.z - z) < SHOVE_MARGIN);
        expect(own, `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(true);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(400);
  });

  it("has none of the shade layer on the low tier", () => {
    expect(finish(townGeometry(townGround(20261121), "low", { x: 0, z: 0 })).some((b) => b.layer === "shade")).toBe(false);
  });
});
