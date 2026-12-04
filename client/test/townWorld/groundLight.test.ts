/**
 * The ground at night: a pool of light under each lamp, and no black holes in the road (`townMaterial.ts`). The shader's arithmetic has a pure form each, which is what is pinned here; the pictures are the owner's.
 */
import { describe, expect, it } from "vitest";
import { LAMP_CODE, LAMP_POOL_REACH, NIGHT_GROUND_FLOOR, NIGHT_GROUND_GAIN_MAX, lampPoolShare, nightGroundColour, townSurfaceCode } from "../../src/game/town/townMaterial.js";

/** The linear luminance of a colour. */
const lum = (c: readonly number[]): number => 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);

describe("the pool under a lamp", () => {
  it("is full under the lamp, falls smoothly to nothing at a share of its range out, and is nothing beyond", () => {
    expect(lampPoolShare(0, 24)).toBe(1);
    expect(lampPoolShare(24 * LAMP_POOL_REACH, 24)).toBe(0);
    expect(lampPoolShare(40, 24)).toBe(0);
    let last = 1;
    for (let h = 0; h <= 24 * LAMP_POOL_REACH; h += 0.1) {
      const s = lampPoolShare(h, 24);
      expect(s).toBeLessThanOrEqual(last + 1e-12);
      // No hard edge: a tenth of a metre moves it by less than a tenth of its height.
      expect(last - s).toBeLessThan(0.1);
      last = s;
    }
  });
  it("is wider for a lamp that throws farther, and is in the shader's loop with the same constants", () => {
    expect(lampPoolShare(5, 24)).toBeGreaterThan(lampPoolShare(5, 12));
    expect(LAMP_CODE).toContain(`lp.w*${LAMP_POOL_REACH.toFixed(6).replace(/0+$/, "")}`);
    expect(LAMP_CODE).toContain("tsPool");
  });
});

describe("the flat ground in the dark", () => {
  const black: [number, number, number] = [0.012, 0.012, 0.012];
  const road: [number, number, number] = [0.125, 0.124, 0.11];
  it("lifts a mark that is a tenth of the road's brightness to at least 0.6 of the road's, and keeps its hue", () => {
    const dark = nightGroundColour(black, 0);
    expect(lum(dark) / lum(road)).toBeGreaterThanOrEqual(0.6);
    // A mud-brown soak keeps its warm cast.
    const soak = nightGroundColour([0.03, 0.02, 0.01], 0);
    expect(soak[0] / soak[2]).toBeCloseTo(3, 5);
    expect(lum(soak) / lum(road)).toBeGreaterThanOrEqual(0.6);
  });
  it("never makes a mark as bright as the road, nor lifts what is already above the floor", () => {
    expect(lum(nightGroundColour(black, 0))).toBeLessThanOrEqual(lum(road));
    expect(nightGroundColour(road, 0)).toEqual(road);
    expect(nightGroundColour([0.28, 0.25, 0.17], 0)).toEqual([0.28, 0.25, 0.17]);
  });
  it("changes nothing by day, and by how dark it is at dusk", () => {
    expect(nightGroundColour(black, 1)).toEqual(black);
    expect(lum(nightGroundColour(black, 0.5))).toBeGreaterThan(lum(black));
    expect(lum(nightGroundColour(black, 0.5))).toBeLessThan(lum(nightGroundColour(black, 0)));
  });
  it("limits the gain, so a black is not given a hue it has not", () => {
    const k = nightGroundColour([0.001, 0.0005, 0.0002], 0);
    expect(k[0] / 0.001).toBeLessThanOrEqual(NIGHT_GROUND_GAIN_MAX + 1e-9);
  });
  it("is in the flat ground's shader and not the solids'", () => {
    expect(townSurfaceCode(false, false, true)).toContain(`ngf=${NIGHT_GROUND_FLOOR.toFixed(6).replace(/0+$/, "")}`);
    expect(townSurfaceCode(false, false, false)).not.toContain("ngf=");
  });
});
