import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { rampsOf, walkersFor } from "../../src/game/town/walkers.js";
import { SEEDS } from "../town/sites.js";

// Where the walkers cross a corner is not a draw of each: the trips that use a corner take their places across its width from the widest gap left
// (`cornerPick` in walkers.ts). Over the forty seeds, at the ramps that five trips or more use: the crossing points of the trips are spread by the
// measure the walkers test holds (a standard deviation of 0.3 m or more) at nine in ten of them, and at seven in ten in every seed that has six or more.
// (No two trips are held 0.3 m apart: a corner that thirteen trips use has about 1.2 m of ramp to put them on, and trips from two edges of one corner cross it
// in different places; the closest pairs are printed.)
describe("the places the walkers cross a corner", () => {
  it("are spread across its width, at every corner that five trips or more use, over the forty seeds", () => {
    let corners = 0;
    let spread = 0;
    const bySeed: string[] = [];
    const worst: string[] = [];
    for (const seed of SEEDS) {
      // (The plan and its anchor are what `townGround` holds of them; its height field and decks, which the corners do not read, took a fifth of a second a world.)
      const plan = planFor(seed);
      const walkers = walkersFor(plan, siteFor(seed).anchor);
      let c0 = 0;
      let s0 = 0;
      for (const ramp of rampsOf(plan)) {
        const pts: { x: number; z: number }[] = [];
        for (const w of walkers) {
          if (w.partner >= 0 && w.id > w.partner) continue;
          let best = 3;
          let at: { x: number; z: number } | null = null;
          for (let i = 45; i < w.cum.length - 45; i++) {
            const d = Math.hypot((w.pts[i * 2] as number) - ramp.x, (w.pts[i * 2 + 1] as number) - ramp.z);
            if (d < best) {
              best = d;
              at = { x: w.pts[i * 2] as number, z: w.pts[i * 2 + 1] as number };
            }
          }
          if (at !== null) pts.push(at);
        }
        if (pts.length < 5) continue;
        let gap = Infinity;
        for (const [i, p] of pts.entries()) for (const q of pts.slice(i + 1)) gap = Math.min(gap, Math.hypot(p.x - q.x, p.z - q.z));
        const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
        const mz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
        const sd = Math.sqrt(pts.reduce((a, p) => a + (p.x - mx) ** 2 + (p.z - mz) ** 2, 0) / pts.length);
        corners++;
        c0++;
        if (sd >= 0.3) {
          spread++;
          s0++;
        }
        worst.push(`${seed} ${ramp.x.toFixed(0)},${ramp.z.toFixed(0)}: ${pts.length} trips, sd ${sd.toFixed(2)}, closest ${gap.toFixed(2)}`);
      }
      bySeed.push(`${seed}: ${s0}/${c0}`);
      if (c0 >= 6) expect(s0 / c0, `seed ${seed}`).toBeGreaterThanOrEqual(0.7);
    }
    process.stderr.write(`CS by seed ${bySeed.join(", ")}\n`);
    process.stderr.write(`CS ${corners} corners, ${spread} spread; ${worst.slice(0, 8).join("; ")}\n`);
    expect(corners).toBeGreaterThan(20);
    expect(spread / corners).toBeGreaterThanOrEqual(0.9);
  }, timeLimit(900_000));
});
