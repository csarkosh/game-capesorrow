import { describe, expect, it } from "vitest";
import { needsDark } from "../../src/game/needs/fades.js";
import { ASLEEP, INSIDE, OUTSIDE, SITTING, WASHING } from "../../src/sim/inside/rooms.js";

describe("the dark of the bed", () => {
  it("is dark the whole time asleep", () => {
    expect(needsDark(ASLEEP)).toBe(true);
  });
  it("is not dark in the shower: the water runs on the screen instead", () => {
    expect(needsDark(WASHING)).toBe(false);
  });
  it("is never dark in any other phase", () => {
    for (const phase of [OUTSIDE, INSIDE, SITTING]) expect(needsDark(phase)).toBe(false);
  });
});
