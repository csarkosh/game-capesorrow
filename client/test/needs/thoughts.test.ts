import { describe, expect, it } from "vitest";
import { newThoughts, stepThoughts } from "../../src/game/needs/thoughts.js";
import { THOUGHTS, THOUGHT_IDS } from "../../src/game/peopleWords.js";

const L = (thirst: 0 | 1 | 2, hunger: 0 | 1 | 2 = 0, sleep: 0 | 1 | 2 = 0, smell: 0 | 1 | 2 = 0) => ({ thirst, hunger, sleep, smell });

describe("the detective's thoughts", () => {
  it("says a thought once at due and once at strong", () => {
    const s = newThoughts();
    expect(stepThoughts(s, L(0), 2)).toBeNull();
    expect(stepThoughts(s, L(1), 2)).toEqual({ need: "thirst", level: 1, n: 0 });
    expect(stepThoughts(s, L(1), 2)).toBeNull();
    expect(stepThoughts(s, L(2), 2)).toEqual({ need: "thirst", level: 2, n: 1 });
    expect(stepThoughts(s, L(2), 2)).toBeNull();
  });
  it("does not say it again until the need is met and comes due again", () => {
    const s = newThoughts();
    stepThoughts(s, L(2), 2);
    expect(stepThoughts(s, L(2), 2)).toBeNull();
    expect(stepThoughts(s, L(0), 2)).toBeNull();
    expect(stepThoughts(s, L(1), 2)?.level).toBe(1);
  });
  it("says one thought a frame, the needs in turn, and the table's lines in turn", () => {
    const s = newThoughts();
    expect(stepThoughts(s, L(1, 1), 2)?.need).toBe("thirst");
    expect(stepThoughts(s, L(1, 1), 2)?.need).toBe("hunger");
    expect(stepThoughts(s, L(1, 1), 2)).toBeNull();
    stepThoughts(s, L(0, 1), 2);
    expect(stepThoughts(s, L(1, 1), 2)?.n).toBe(1);
  });
  it("keeps a due line said when strong falls back to due", () => {
    const s = newThoughts();
    stepThoughts(s, L(2), 2);
    expect(stepThoughts(s, L(1), 2)).toBeNull();
  });
  it("has an id for every line, in the form detective.needs.<need>.<due|strong>.<n>", () => {
    for (const need of ["thirst", "hunger", "sleep", "smell"] as const) {
      for (const level of ["due", "strong"] as const) {
        expect(THOUGHT_IDS[need][level]).toHaveLength(THOUGHTS[need][level].length);
        THOUGHT_IDS[need][level].forEach((id, i) => expect(id).toBe(`detective.needs.${need}.${level}.${i + 1}`));
      }
    }
  });
});
