import { describe, expect, it } from "vitest";
import { isRainCover } from "../../src/game/town/townParts.js";

describe("the town's cover for the rain", () => {
  it("is what stands and the ground the town lays, so the rain lands and splashes on the streets, not under them", () => {
    expect(isRainCover("solid")).toBe(true);
    expect(isRainCover("flat")).toBe(true);
    for (const layer of ["glass", "sign", "haze", "through", "shade"]) expect(isRainCover(layer)).toBe(false);
  });
});
