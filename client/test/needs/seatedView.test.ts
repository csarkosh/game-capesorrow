import { describe, expect, it } from "vitest";
import { EYE_EASE_SECONDS, SEATED_DROP, seatYaw, seatedDrop, stepEyeDrop } from "../../src/game/needs/seatedView.js";

describe("the seated eye", () => {
  it("comes down by 0.45 m in 0.3 s and no further, and goes back up the same way", () => {
    let d = 0;
    const frames = Math.round(EYE_EASE_SECONDS / (1 / 60));
    for (let i = 0; i < frames - 1; i++) d = stepEyeDrop(d, SEATED_DROP, 1 / 60);
    expect(d).toBeLessThan(SEATED_DROP);
    d = stepEyeDrop(d, SEATED_DROP, 1 / 60);
    d = stepEyeDrop(d, SEATED_DROP, 1 / 60);
    expect(d).toBeCloseTo(SEATED_DROP, 9);
    expect(stepEyeDrop(d, SEATED_DROP, 1)).toBe(SEATED_DROP);
    for (let i = 0; i < frames + 2; i++) d = stepEyeDrop(d, 0, 1 / 60);
    expect(d).toBe(0);
    expect(stepEyeDrop(0, 0, 0.1)).toBe(0);
  });
  it("stays put with no time passed, and never takes more than a quarter second of a long frame", () => {
    expect(stepEyeDrop(0.1, SEATED_DROP, 0)).toBe(0.1);
    expect(stepEyeDrop(0, SEATED_DROP, 5)).toBeCloseTo((0.25 / EYE_EASE_SECONDS) * SEATED_DROP, 9);
  });
});

describe("the eye on each kind of seat", () => {
  it("a bar stool's high seat keeps the eye higher than a chair's, about 0.75 m over the seat", () => {
    expect(seatedDrop("chair")).toBeCloseTo(SEATED_DROP, 6);
    expect(seatedDrop("stool")).toBeLessThan(0.2);
    expect(seatedDrop("bistro_stool")).toBe(seatedDrop("stool"));
    expect(1.66 - seatedDrop("stool")).toBeCloseTo(0.76 + 0.75, 6);
    expect(seatedDrop("sofa")).toBeGreaterThan(seatedDrop("chair"));
  });
  it("eases to a stool's drop and stops there", () => {
    let d = 0;
    for (let i = 0; i < 60; i++) d = stepEyeDrop(d, seatedDrop("stool"), 1 / 60);
    expect(d).toBeCloseTo(seatedDrop("stool"), 9);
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
