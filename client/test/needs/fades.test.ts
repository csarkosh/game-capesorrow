import { describe, expect, it } from "vitest";
import { needsDark, WASH_CLEAR_TICKS } from "../../src/game/needs/fades.js";
import { ASLEEP, INSIDE, OUTSIDE, SITTING, WASHING } from "../../src/sim/inside/rooms.js";
import { WASH_TICKS } from "../../src/sim/needs/rules.js";

describe("the dark of the bed and the shower", () => {
  it("is dark the whole time asleep", () => {
    expect(needsDark(ASLEEP, 0)).toBe(true);
  });
  it("is dark through a wash and clears for its last stretch", () => {
    expect(needsDark(WASHING, WASH_TICKS)).toBe(true);
    expect(needsDark(WASHING, WASH_CLEAR_TICKS + 1)).toBe(true);
    expect(needsDark(WASHING, WASH_CLEAR_TICKS)).toBe(false);
    expect(needsDark(WASHING, 1)).toBe(false);
  });
  it("is never dark in any other phase", () => {
    for (const phase of [OUTSIDE, INSIDE, SITTING]) expect(needsDark(phase, 300)).toBe(false);
  });
});
