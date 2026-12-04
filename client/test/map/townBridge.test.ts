/**
 * The town bridge on the map (`mapData.ts`: Bridge Street carried from landing to landing, marked a bridge) and in the routes: on foot and driving, a way from the downtown's Bridge Street to the far bank's crosses the span
 * rather than going round by the highway's bridge, in every world of the sample, and the way back too.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { ALL_SEEDS } from "../town/estuaryZones.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, planRoute, type Profile } from "../../src/game/map/mapRoute.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

describe("the town bridge on the map", () => {
  for (const seed of ALL_SEEDS) {
    it(`world ${seed}: is a segment marked a bridge from landing to landing, and a way across it is shorter than the highway's way round, on foot and driving`, () => {
      const plan = planFor(seed);
      const tb = plan.townBridge!;
      const a = siteFor(seed).anchor;
      const data = mapDataFor(seed);
      const seg = data.segments.filter((s) => s.bridge === true && s.name === "Bridge Street");
      expect(seg).toHaveLength(1);
      const g = graphFor(data);
      // From 60 m back of each landing, on the two Bridge Streets (the route from one to the other).
      const back = (landing: { x: number; z: number }): { x: number; z: number } => {
        const st = plan.streets.filter((s) => s.name === "Bridge Street").find((s) => Math.hypot(s.a.x - landing.x, s.a.z - landing.z) < 0.5 || Math.hypot(s.b.x - landing.x, s.b.z - landing.z) < 0.5)!;
        const other = Math.hypot(st.a.x - landing.x, st.a.z - landing.z) < 0.5 ? st.b : st.a;
        const len = Math.hypot(other.x - landing.x, other.z - landing.z);
        const t = Math.min(60, len - 2) / len;
        return { x: a.x + landing.x + (other.x - landing.x) * t, z: a.z + landing.z + (other.z - landing.z) * t };
      };
      const from = back(tb.a);
      const to = back(tb.b);
      for (const profile of ["foot", "drive"] as Profile[]) {
        for (const [p, q] of [[from, to], [to, from]] as const) {
          const r = planRoute(g, profile, p.x, p.z, q.x, q.z);
          expect(r.straight, `${profile}`).toBe(false);
          let crosses = false;
          for (let i = 2; i + 1 < r.pts.length; i += 2) {
            const x0 = r.pts[i - 2] as number, z0 = r.pts[i - 1] as number, x1 = r.pts[i] as number, z1 = r.pts[i + 1] as number;
            if (Math.abs(x0 - (a.x + tb.x)) < 0.5 && Math.abs(x1 - (a.x + tb.x)) < 0.5 && Math.abs(z1 - z0) >= tb.length - 1) crosses = true;
          }
          expect(crosses, `world ${seed} ${profile}: the route crosses the span`).toBe(true);
          expect(r.length, `world ${seed} ${profile}: the way is about the two streets and the span`).toBeLessThan(tb.length + 140);
        }
      }
    }, timeLimit(60_000));
  }
});
