/** The HUD's fade at the hand-over: each part's level by the time since it, the map first and the controls' hint last. */
import { describe, expect, it } from "vitest";
import { REVEAL_FADE_MS, REVEAL_FROM_MS, REVEAL_MS, revealAt } from "../../src/game/driveIn/reveal.js";

describe("the HUD's fade at the hand-over", () => {
  it("starts with every part at nought and ends whole at 1.2 s", () => {
    expect(revealAt(0)).toEqual({ map: 0, gauges: 0, buttons: 0, hint: 0 });
    expect(REVEAL_MS).toBe(1200);
    expect(revealAt(REVEAL_MS)).toEqual({ map: 1, gauges: 1, buttons: 1, hint: 1 });
    expect(revealAt(5000)).toEqual({ map: 1, gauges: 1, buttons: 1, hint: 1 });
    expect(revealAt(-10)).toEqual({ map: 0, gauges: 0, buttons: 0, hint: 0 });
  });

  it("brings the map first, then the gauges, the buttons and the hint, each over 450 ms", () => {
    expect([REVEAL_FADE_MS, REVEAL_FROM_MS]).toEqual([450, { map: 0, gauges: 250, buttons: 500, hint: 750 }]);
    expect(revealAt(450).map).toBe(1);
    expect(revealAt(449).map).toBeLessThan(1);
    expect(revealAt(250).gauges).toBe(0);
    expect(revealAt(700).gauges).toBe(1);
    expect(revealAt(500).buttons).toBe(0);
    expect(revealAt(950).buttons).toBe(1);
    expect(revealAt(750).hint).toBe(0);
    expect(revealAt(1199).hint).toBeLessThan(1);
    // A smoothstep: half way at the middle of its own time, and slow at both ends.
    expect(revealAt(225).map).toBeCloseTo(0.5, 9);
    expect(revealAt(10).map).toBeLessThan(10 / 450);
    expect(1 - revealAt(440).map).toBeLessThan(10 / 450);
  });

  it("never brings a later part ahead of an earlier one", () => {
    for (let ms = 0; ms <= 1300; ms += 10) {
      const r = revealAt(ms);
      expect(r.map, `${ms}`).toBeGreaterThanOrEqual(r.gauges);
      expect(r.gauges, `${ms}`).toBeGreaterThanOrEqual(r.buttons);
      expect(r.buttons, `${ms}`).toBeGreaterThanOrEqual(r.hint);
      for (const v of [r.map, r.gauges, r.buttons, r.hint]) expect(v >= 0 && v <= 1, `${ms}`).toBe(true);
    }
  });
});
