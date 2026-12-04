// The street lights of the plan: one at every junction of the highway, an avenue or a main street, about half of the other street junctions', and along an
// avenue or main street no gap of much over 70 m; none on an alley's, a stair's or the rail's.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { planFor } from "../../src/sim/town/planFor.js";
import { frontStreetOf } from "../../src/sim/town/port/frontStreet.js";
import { CROSS_LAMP_LEAST } from "../../src/sim/town/port/props/tuning.js";
import { ALL_SEEDS } from "./estuaryZones.js";
import { townFor } from "./sites.js";

const SEEDS = [20261121, 1, 7];
const MAJOR = ["highway", "avenue", "main"];

describe("the street lights", () => {
  for (const seed of SEEDS) {
    it(`lights every major junction and half of the others, and leaves no long dark stretch of a main street, in world ${seed}`, () => {
      const plan = planFor(seed);
      const lamps = plan.props.poles.filter((p) => p.light !== null);
      const byKind: Record<string, [number, number]> = {};
      for (const p of plan.props.poles) {
        const k = (plan.streets[p.street] as { kind: string }).kind;
        const e = (byKind[k] ??= [0, 0]);
        e[0]++;
        if (p.light !== null) e[1]++;
      }
      let major = 0;
      let majorLit = 0;
      // A junction of the highway whose street runs through the railroad's clearance has no place for a pole within reach of its middle (nothing stands on the railroad): it is left dark, and only where a rail crossing lies within a lamp's reach of it.
      let darkByRail = 0;
      let minor = 0;
      let minorLit = 0;
      for (const j of plan.junctions) {
        if (j.legs.length < 3 || ["alley", "rail", "stair", "road end"].includes(j.kind)) continue;
        const isMajor = j.kind === "highway" || j.streets.some((sid) => MAJOR.includes((plan.streets[sid] as { kind: string }).kind));
        const lit = lamps.some((p) => Math.hypot(p.x - j.x, p.z - j.z) < 42);
        if (isMajor) {
          major++;
          if (lit) majorLit++;
          else if (j.kind === "highway" && plan.junctions.some((k) => k.kind === "rail" && Math.hypot(k.x - j.x, k.z - j.z) < 42)) darkByRail++;
        } else {
          minor++;
          if (lit) minorLit++;
        }
      }
      process.stderr.write(`world ${seed}: ${plan.props.poles.length} poles, ${lamps.length} with a light; by street kind (poles, lit) ${JSON.stringify(byKind)}; major junctions lit ${majorLit}/${major}, others ${minorLit}/${minor}\n`);
      expect(majorLit + darkByRail).toBe(major);
      expect(darkByRail).toBeLessThanOrEqual(1);
      expect(minorLit / minor).toBeGreaterThan(0.3);
      expect(minorLit / minor).toBeLessThan(0.8);
      // Along an avenue or a main street: the lights that serve it (within a verge of its line), its ends counted, are never far apart.
      for (const st of plan.streets) {
        if (st.kind !== "main" && st.kind !== "avenue") continue;
        const tx = st.b.x - st.a.x;
        const tz = st.b.z - st.a.z;
        const len = Math.hypot(tx, tz);
        const marks = [0, len];
        for (const p of lamps) {
          const s = ((p.x - st.a.x) * tx + (p.z - st.a.z) * tz) / len;
          const lat = Math.abs(((p.x - st.a.x) * -tz + (p.z - st.a.z) * tx) / len);
          if (lat < 14 && s > -14 && s < len + 14) marks.push(s);
        }
        marks.sort((a, b) => a - b);
        let gap = 0;
        for (let i = 1; i < marks.length; i++) gap = Math.max(gap, (marks[i] as number) - (marks[i - 1] as number));
        expect(gap, `${st.kind} ${st.name}`).toBeLessThan(85);
      }
      // No pole of an alley, a stair or the rail has a light.
      for (const p of plan.props.poles) if (p.light !== null) expect(["alley", "stair", "rail"]).not.toContain((plan.streets[p.street] as { kind: string }).kind);
    });
  }
});

describe("the lamps of the downtown's cross streets", () => {
  it("light each block of a cross street that is 60 m or longer, with a block of the downtown beside it, at about its middle (the avenues, the main street and the front street were lit and these were dark between their corners), over the 41 estuaries", () => {
    let blocks = 0;
    let lit = 0;
    const dark: string[] = [];
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const front = frontStreetOf(plan)!;
      const fl = Math.hypot(front.b.x - front.a.x, front.b.z - front.a.z);
      const lamps = plan.props.poles.filter((p) => p.light !== null);
      for (const st of plan.streets) {
        if (st.kind !== "street" || st.plat !== "old" || st.id === front.id) continue;
        const len = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z);
        const tx = (st.b.x - st.a.x) / len;
        const tz = (st.b.z - st.a.z) / len;
        // A cross street: across the front street's line.
        if (Math.abs((tx * (front.b.x - front.a.x) + tz * (front.b.z - front.a.z)) / fl) > 0.4) continue;
        const marks = [0, len];
        for (const j of plan.junctions) {
          if (j.legs.length < 3 || !j.streets.includes(st.id)) continue;
          const s = (j.x - st.a.x) * tx + (j.z - st.a.z) * tz;
          if (s > 0 && s < len) marks.push(s);
        }
        marks.sort((p, q) => p - q);
        for (let i = 1; i < marks.length; i++) {
          const lo = marks[i - 1] as number;
          const hi = marks[i] as number;
          if (hi - lo < CROSS_LAMP_LEAST) continue;
          // With a block of the downtown beside the stretch.
          if (!plan.downtown.some((id) => plan.blocks[id]!.polygon.some((q) => Math.abs((q.x - st.a.x) * -tz + (q.z - st.a.z) * tx) <= st.width / 2 + 2 && (q.x - st.a.x) * tx + (q.z - st.a.z) * tz >= lo - 2 && (q.x - st.a.x) * tx + (q.z - st.a.z) * tz <= hi + 2))) continue;
          blocks++;
          const mid = (lo + hi) / 2;
          // A lamp of the street's line (within a verge of it) at about the middle (a pole of the line, up to 14 m off it, or a lit pole already near).
          const ok = lamps.some((p) => Math.abs((p.x - st.a.x) * -tz + (p.z - st.a.z) * tx) < 14 && Math.abs((p.x - st.a.x) * tx + (p.z - st.a.z) * tz - mid) <= 16);
          if (ok) lit++;
          else dark.push(`${seed} ${st.name} block ${lo.toFixed(0)}..${hi.toFixed(0)}`);
        }
      }
    }
    expect(dark, `blocks of 60 m or more with no lamp at about the middle: ${dark.join("; ")}`).toEqual([]);
    expect(blocks).toBeGreaterThan(80);
    expect(lit).toBe(blocks);
  });
});
