import { describe, expect, it } from "vitest";
import { EYE_EASE_SECONDS, SEATED_DROP, seatYaw, stepEyeDrop } from "../../src/game/needs/seatedView.js";

describe("the seated eye", () => {
  it("comes down by 0.45 m in 0.3 s and no further, and goes back up the same way", () => {
    let d = 0;
    const frames = Math.round(EYE_EASE_SECONDS / (1 / 60));
    for (let i = 0; i < frames - 1; i++) d = stepEyeDrop(d, true, 1 / 60);
    expect(d).toBeLessThan(SEATED_DROP);
    d = stepEyeDrop(d, true, 1 / 60);
    d = stepEyeDrop(d, true, 1 / 60);
    expect(d).toBeCloseTo(SEATED_DROP, 9);
    expect(stepEyeDrop(d, true, 1)).toBe(SEATED_DROP);
    for (let i = 0; i < frames + 2; i++) d = stepEyeDrop(d, false, 1 / 60);
    expect(d).toBe(0);
    expect(stepEyeDrop(0, false, 0.1)).toBe(0);
  });
  it("stays put with no time passed, and never takes more than a quarter second of a long frame", () => {
    expect(stepEyeDrop(0.1, true, 0)).toBe(0.1);
    expect(stepEyeDrop(0, true, 5)).toBeCloseTo((0.25 / EYE_EASE_SECONDS) * SEATED_DROP, 9);
  });
});

describe("the way a seat faces", () => {
  it("is the yaw whose sine is the x of the way and whose cosine is the z (0 looks along +z)", () => {
    expect(seatYaw(0, 1)).toBe(0);
    expect(seatYaw(1, 0)).toBeCloseTo(Math.PI / 2, 9);
    expect(seatYaw(0, -1)).toBeCloseTo(Math.PI, 9);
    expect(seatYaw(-1, 0)).toBeCloseTo(-Math.PI / 2, 9);
  });
});
