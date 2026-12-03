import { describe, expect, it } from "vitest";
import { BLUR_TOP, blurOf, bodyRoll, swayAmount, swayOf } from "../../src/game/needs/drunkLook.js";
import { blinking, newBlinks } from "../../src/game/needs/blinks.js";

const peak = (drinks: number, reduced: boolean): number => {
  let m = 0;
  for (let t = 0; t < 60; t += 0.05) m = Math.max(m, Math.abs(swayOf(drinks, t, reduced).roll));
  return m;
};

describe("the drunk look", () => {
  it("sways not at all at 1 drink, a little at 2, more at 4", () => {
    expect(peak(1, false)).toBe(0);
    expect(peak(2, false)).toBeGreaterThan(0);
    expect(peak(4, false)).toBeGreaterThan(peak(2, false));
    expect(swayAmount(6)).toBeGreaterThan(swayAmount(4));
  });
  it("is at most a tenth under Reduce Motion", () => {
    expect(peak(4, true)).toBeLessThanOrEqual(peak(4, false) * 0.1 + 1e-12);
    expect(peak(4, true)).toBeGreaterThan(0);
  });
  it("blurs not at 3 and some at 4, to the top at 6", () => {
    expect(blurOf(3)).toBe(0);
    expect(blurOf(4)).toBeGreaterThan(0);
    expect(blurOf(5)).toBeGreaterThan(blurOf(4));
    expect(blurOf(6)).toBe(BLUR_TOP);
    expect(blurOf(15)).toBe(BLUR_TOP);
  });
  it("sways another player's body from 4 drinks only", () => {
    let m3 = 0, m4 = 0;
    for (let t = 0; t < 30; t += 0.1) {
      m3 = Math.max(m3, Math.abs(bodyRoll(3, t, 1)));
      m4 = Math.max(m4, Math.abs(bodyRoll(4, t, 1)));
    }
    expect(m3).toBe(0);
    expect(m4).toBeGreaterThan(0);
  });
});

describe("tired blinks", () => {
  const darkSeconds = (level: 0 | 1 | 2): { dark: number; blinks: number } => {
    const s = newBlinks();
    let dark = 0, blinks = 0, was = false;
    for (let t = 0; t < 300; t += 0.05) {
      const d = blinking(s, level, t);
      if (d) dark += 0.05;
      if (d && !was) blinks++;
      was = d;
    }
    return { dark, blinks };
  };
  it("never blinks while sleep is not due", () => expect(darkSeconds(0)).toEqual({ dark: 0, blinks: 0 }));
  it("blinks every so often while due, and more while strong", () => {
    const due = darkSeconds(1);
    const strong = darkSeconds(2);
    expect(due.blinks).toBeGreaterThan(0);
    expect(strong.blinks).toBeGreaterThan(due.blinks);
    expect(strong.dark).toBeGreaterThan(due.dark);
  });
});
