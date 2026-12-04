import { describe, expect, it } from "vitest";
import { newCues, stepCues, type Cue } from "../../src/game/needs/cues.js";

const run = (hunger: 0 | 1 | 2, thirst: 0 | 1 | 2, seconds: number): { at: number; cue: Cue }[] => {
  const s = newCues();
  const out: { at: number; cue: Cue }[] = [];
  for (let t = 0; t < seconds; t += 0.5) {
    const c = stepCues(s, hunger, thirst, t);
    if (c !== null) out.push({ at: t, cue: c });
  }
  return out;
};

describe("the body's sounds", () => {
  it("are silent while nothing is due", () => expect(run(0, 0, 600)).toEqual([]));
  it("growl for hunger and swallow for thirst", () => {
    expect(run(1, 0, 600).every((c) => c.cue === "growl")).toBe(true);
    expect(run(0, 1, 600).every((c) => c.cue === "swallow")).toBe(true);
    expect(run(1, 0, 600).length).toBeGreaterThan(0);
  });
  it("are never closer than a minute, and are closer when strong", () => {
    for (const level of [1, 2] as const) {
      const r = run(level, 0, 1800);
      for (let i = 1; i < r.length; i++) expect((r[i] as { at: number }).at - (r[i - 1] as { at: number }).at).toBeGreaterThanOrEqual(60);
    }
    expect(run(2, 0, 1800).length).toBeGreaterThan(run(1, 0, 1800).length);
  });
  it("take turns when both are up", () => {
    const kinds = new Set(run(1, 1, 1800).map((c) => c.cue));
    expect(kinds.size).toBe(2);
  });
});
