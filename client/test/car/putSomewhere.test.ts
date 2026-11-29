import { describe, expect, it } from "vitest";
import { EYE_SNAP_M } from "@csarkosh/engine/game/eyeBlend";
import { putSomewhere } from "../../src/game/car/putSomewhere.js";

describe("whether a car was put somewhere", () => {
  it("is the engine's teleport distance for a car at rest", () => {
    expect(putSomewhere(EYE_SNAP_M, 0, 1 / 60)).toBe(false);
    expect(putSomewhere(EYE_SNAP_M + 1e-9, 0, 1 / 60)).toBe(true);
    expect(putSomewhere(EYE_SNAP_M + 1e-9, 0, 0)).toBe(true);
  });

  it("lets a car have gone as far as its speed carries it in the frame, and that distance more", () => {
    // 30 m/s for a sixtieth of a second is half a metre.
    expect(putSomewhere(0.5, 30, 1 / 60)).toBe(false);
    expect(putSomewhere(EYE_SNAP_M + 0.5, 30, 1 / 60)).toBe(false);
    expect(putSomewhere(EYE_SNAP_M + 0.51, 30, 1 / 60)).toBe(true);
    // A tenth of a second at 36 m/s is 3.6 m driven.
    expect(putSomewhere(3.6, 36, 0.1)).toBe(false);
    expect(putSomewhere(50, 36, 0.1)).toBe(true);
  });

  it("takes a distance or a speed that is not a number for a jump", () => {
    expect(putSomewhere(Number.NaN, 30, 1 / 60)).toBe(true);
    expect(putSomewhere(1, Number.NaN, 1 / 60)).toBe(true);
    expect(putSomewhere(Number.POSITIVE_INFINITY, 30, 1 / 60)).toBe(true);
  });
});
