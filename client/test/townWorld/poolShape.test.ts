/**
 * The shape of a shop's pool of light on its sidewalk (`townMaterial.ts`, `poolShare`, the pure form of the pool's arm of the shader): its sides fall off smoothly and do not end in a hard line, and the pavement from
 * 0.3 m to 2 m out from the glass is lit alike, so that the first metre is not 1.35 times the level at 1.5 to 2 m. The pictures' own measures (the three taverns of the played town at 22:00) are in the stage's notes.
 */
import { describe, expect, it } from "vitest";
import { POOL_FOOT_REACH, POOL_NEAR, poolShare } from "../../src/game/town/townMaterial.js";

/** The widest and the narrowest pools' half widths over a sidewalk (`poolLight.ts`: 1.8 to 5.5 m), and a typical depth (the curb's distance and 2.2 m more). */
const HALVES = [1.8, 2.6, 3.8, 5.5];
const DEPTHS = [5.4, 6.4, 8];

describe("a shop's pool of light", () => {
  it("falls to nothing at its sides and its far end, and has no hard line at its sides: no 0.2 m step of the fall is over a fifth of the pool's whole fall", () => {
    for (const half of HALVES) {
      for (const depth of DEPTHS) {
        expect(poolShare(1, 1.2, depth)).toBe(0);
        expect(poolShare(0, depth, depth)).toBe(0);
        // Along the pavement 1.2 m out, from the middle to the side, in steps of 0.2 m.
        const steps = Math.round(half / 0.2);
        let worst = 0;
        let prev = poolShare(0, 1.2, depth);
        for (let k = 1; k <= steps; k++) {
          const v = poolShare(k / steps, 1.2, depth);
          worst = Math.max(worst, prev - v);
          prev = v;
          expect(v, `half ${half} at ${(k * 0.2).toFixed(1)} m`).toBeLessThanOrEqual(poolShare(0, 1.2, depth) + 1e-9);
        }
        // (The narrowest pool falls over its half width of 1.8 m less its plateau: the steepest of its steps is the one the limit is set by.)
        expect(worst / poolShare(0, 1.2, depth), `half ${half}, depth ${depth}`).toBeLessThanOrEqual(half < 2 ? 0.34 : 0.22);
      }
    }
  });

  it("is as lit from 1.5 to 2 m out as at the end of its flat stretch (`POOL_NEAR`), within a fifth, and falls after it", () => {
    for (const depth of DEPTHS) {
      const flat = poolShare(0, POOL_NEAR, depth);
      for (const out of [1.5, 1.75, 2]) {
        const v = poolShare(0, out, depth);
        // (Outside the lift at the wall's foot, which reaches `POOL_FOOT_REACH`.)
        expect(out, "past the wall's lift").toBeGreaterThan(POOL_FOOT_REACH);
        expect(v / flat, `${out} m out of ${depth}`).toBeGreaterThan(0.8);
        expect(v).toBeLessThanOrEqual(flat + 1e-9);
      }
      expect(poolShare(0, depth * 0.8, depth)).toBeLessThan(poolShare(0, 2, depth) * 0.6);
    }
  });

  it("is lifted at the wall to answer the dark at its foot, and by nothing past the lift's reach", () => {
    expect(poolShare(0, 0.1, 5.4)).toBeGreaterThan(poolShare(0, 1.2, 5.4) * 1.5);
    expect(poolShare(0, POOL_FOOT_REACH + 0.01, 5.4)).toBeCloseTo(poolShare(0, POOL_NEAR, 5.4), 2);
  });
});
