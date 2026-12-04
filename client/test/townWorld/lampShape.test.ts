/**
 * What a street lamp's light does on a wall and on a bright apron (`townMaterial.ts`, `LAMP_CODE`): a lamp on a pole lights the ground under it and the wall near it and low, and falls off, and the pale
 * ground under it is lit and not blown. The shader's arithmetic has a pure form each (`lampFall`, `lampWrapShare`, `lampDownShare`, `lampGroundShoulder`), which is what is pinned here; the pictures are the owner's.
 */
import { describe, expect, it } from "vitest";
import {
  LAMP_CODE,
  LAMP_DOWN_POWER,
  LAMP_POLE_FROM,
  LAMP_POLE_TO,
  LAMP_SHOULDER_KNEE,
  LAMP_SHOULDER_SPAN,
  LAMP_WALL_GAIN,
  lampDownShare,
  lampFall,
  lampGroundShoulder,
  lampWrapShare,
} from "../../src/game/town/townMaterial.js";

/** A street lamp's light on a wall point, by the shader's own terms: the fall-off, the wrap, the lobe. The wall faces +x; the lamp is `across` m from it, 11 m over the ground, at the origin along the street. */
function wallLight(along: number, height: number, across = 5.6, lampHeight = 11, range = 24): number {
  const dx = across;
  const dy = lampHeight - height;
  const dz = -along;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const facing = dx / d;
  return lampFall(d, range) * lampWrapShare(facing) * lampDownShare(dy / d, 0, range);
}

describe("a lamp on a pole lights a wall near it and low, and falls off", () => {
  it("lights brick 12 m along the street at no more than 0.3 of brick 3 m along, on either wall", () => {
    for (const across of [5.6, 8.6]) expect(wallLight(12, 2, across) / wallLight(3, 2, across)).toBeLessThanOrEqual(0.3);
  });
  it("lights brick 7 m and more over the ground at no more than 0.35 of the brick at 2 m, at the same place", () => {
    for (const across of [5.6, 8.6])
      for (const along of [0, 3, 6, 12])
        for (const h of [7, 8, 10, 12]) expect(wallLight(along, h, across) / wallLight(along, 2, across)).toBeLessThanOrEqual(0.35);
  });
  it("still lights a low wall within 3 m along, faintly (a tenth of what the fall-off alone gave)", () => {
    expect(wallLight(3, 2)).toBeGreaterThan(0.02);
    expect(wallLight(3, 2)).toBeLessThan(0.1 * lampFall(10.8, 24));
    expect(wallLight(0, 2)).toBeGreaterThan(0.02);
  });
  it("leaves the ground's term as it was (a surface that faces up takes no lobe), and a lamp that is not on a pole (a porch light, a float's) too", () => {
    expect(lampDownShare(0.3, 1, 24)).toBe(1);
    expect(lampDownShare(0.0, 0, 5)).toBe(1);
    expect(lampDownShare(0.0, 0, 6)).toBe(1);
    expect(lampDownShare(0.0, 0, 24)).toBe(0);
  });
  it("is smooth in the range at which a lamp counts as one on a pole, and in how far down the surface lies", () => {
    expect(LAMP_POLE_FROM).toBeLessThan(LAMP_POLE_TO);
    expect(lampDownShare(0.2, 0, (LAMP_POLE_FROM + LAMP_POLE_TO) / 2)).toBeGreaterThan(lampDownShare(0.2, 0, LAMP_POLE_TO));
    let last = -1;
    for (let e = 0; e <= 1.0001; e += 0.05) {
      const s = lampDownShare(e, 0, 24);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(lampDownShare(1, 0, 24)).toBeCloseTo(LAMP_WALL_GAIN, 12);
  });
  it("is in the shader's loop with the same constants", () => {
    expect(LAMP_CODE).toContain("tsLelev");
    expect(LAMP_CODE).toContain(`pow(max(tsLelev,0.0001),${LAMP_DOWN_POWER.toFixed(1)})`);
  });
});

describe("the pale ground under a lamp is lit and not blown", () => {
  const lum = (c: readonly number[]): number => 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
  it("leaves what a roadway's pool gets alone (below the knee it is the identity) and compresses what a pale apron would get", () => {
    expect(lampGroundShoulder(0)).toBe(0);
    expect(lampGroundShoulder(LAMP_SHOULDER_KNEE * 0.7)).toBeCloseTo(LAMP_SHOULDER_KNEE * 0.7, 12);
    expect(lampGroundShoulder(LAMP_SHOULDER_KNEE)).toBeCloseTo(LAMP_SHOULDER_KNEE, 12);
    expect(lampGroundShoulder(3 * LAMP_SHOULDER_KNEE)).toBeLessThan(LAMP_SHOULDER_KNEE + LAMP_SHOULDER_SPAN);
    expect(lampGroundShoulder(3 * LAMP_SHOULDER_KNEE)).toBeLessThan(2 * LAMP_SHOULDER_KNEE);
  });
  it("is monotone, continuous at the knee, and never reaches its asymptote", () => {
    let last = 0;
    for (let l = 0; l < 20; l += 0.01) {
      const s = lampGroundShoulder(l);
      expect(s).toBeGreaterThanOrEqual(last - 1e-12);
      expect(s).toBeLessThan(LAMP_SHOULDER_KNEE + LAMP_SHOULDER_SPAN);
      expect(s - last).toBeLessThan(0.011);
      last = s;
    }
  });
  it("keeps the lamp's colour: it scales a colour, it does not clip one channel", () => {
    const orange: [number, number, number] = [0.7, 0.4, 0.14];
    const k = lampGroundShoulder(lum(orange) * 4) / (lum(orange) * 4);
    const out = orange.map((c) => c * 4 * k) as [number, number, number];
    expect(out[0] / out[2]).toBeCloseTo(orange[0] / orange[2], 9);
  });
  it("is in the shader, on a surface that faces up", () => {
    expect(LAMP_CODE).toContain("tsLgl");
    expect(LAMP_CODE).toContain(`tsLgn-${LAMP_SHOULDER_KNEE}`);
  });
});
