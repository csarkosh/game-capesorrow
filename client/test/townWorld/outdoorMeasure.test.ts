// A measure of the people outside, printed and not held: for each seed at 08:00, 12:30, 18:00 and 21:00, how many are out (standers, sitters and
// walkers), the shares alone, in pairs and in threes, the walkers, how many are within 60 m of the busiest point, of the player's start and of a quiet
// side street (the median of the downtown's side-street points more than 120 m from the busiest), the share of those who stand alone within 0.7 m of
// something to stand by, and how many of them stand in the middle third of a walk; each the mean over the hour about the time. It is a tool for looking, not a rule: it runs only with PEOPLE_MEASURE=1
// (`PEOPLE_MEASURE=1 npx vitest run test/townWorld/outdoorMeasure.test.ts` from `client/`), and the rules it measures are held by
// `outdoorPeople.test.ts` and `walkers.test.ts`.
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { describe, expect, it } from "vitest";
import { QUAY_APRON } from "../../src/sim/town/levels.js";
import { groundOf, inRoadway, isDowntown, isThere, outdoorPeopleFor, rectDist, walkAt, blockNear } from "../../src/game/town/outdoorPeople.js";
import { alongAt, pathPoint, walkersFor } from "../../src/game/town/walkers.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { WORLD_SEEDS } from "./world.js";

const SEEDS = [seedFromToken("sorrow"), ...WORLD_SEEDS];
const HOURS = [8, 12.5, 18, 21];
const REACH = 60;

describe.skipIf(process.env.PEOPLE_MEASURE !== "1")("a measure of the people outside", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}`, () => {
      const ground = townGround(seed);
      const plan = ground.plan;
      const g = groundOf(plan);
      const people = outdoorPeopleFor(plan, ground.anchor);
      const walkers = walkersFor(plan, ground.anchor);
      // How far a point is from the nearest thing a person stands by: a wall, a prop's box, a bench, a post or a sign; at the curb beside a parked
      // vehicle; the bull rail at the quay's edge. A corner's waiter is at the curb's ramp, which counts where they are within 0.75 m of the roadway.
      const anchorDist = (x: number, z: number, reason: string): number => {
        let d = Infinity;
        for (const b of g.buildings) if (Math.abs(x - b.cx) < b.hu + b.hv + 3 && Math.abs(z - b.cz) < b.hu + b.hv + 3) d = Math.min(d, rectDist(b, x, z));
        for (const b of g.boxes) if (Math.abs(x - b.cx) < b.hu + b.hv + 3 && Math.abs(z - b.cz) < b.hu + b.hv + 3) d = Math.min(d, rectDist(b, x, z));
        for (const b of g.benches) d = Math.min(d, rectDist(b, x, z));
        for (const t of g.things) d = Math.min(d, Math.hypot(x - t.x, z - t.z) - t.r);
        if (reason === "corner" && inRoadway(plan, x, z, 0.75)) d = Math.min(d, 0.5);
        for (const w of plan.quay.wet) {
          const off = (x - w.a.x) * plan.quay.seaward.x + (z - w.a.z) * plan.quay.seaward.z;
          const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
          const s = ((x - w.a.x) * (w.b.x - w.a.x) + (z - w.a.z) * (w.b.z - w.a.z)) / len;
          if (s > 0 && s < len && off > 0 && off < QUAY_APRON) d = Math.min(d, QUAY_APRON - off);
        }
        return d;
      };
      // The midpoints of the downtown's side streets (not main, not an avenue), where a sidewalk is.
      const sides: { x: number; z: number }[] = [];
      for (const s of g.segs) {
        if (s.street.kind !== "street") continue;
        for (const f of [0.25, 0.5, 0.75]) {
          for (const sgn of [1, -1]) {
            const e = s.edge.sides[sgn > 0 ? 0 : 1];
            if (e === undefined || e.walk <= 0) continue;
            const out = s.cw + e.verge + e.walk / 2;
            const x = s.ax + s.tx * s.len * f + s.nx * out * sgn;
            const z = s.az + s.tz * s.len * f + s.nz * out * sgn;
            const near = blockNear(plan, x, z, 16);
            if (near !== null && isDowntown(near.block.district)) sides.push({ x, z });
          }
        }
      }
      const lines = [`seed ${seed}: ${people.length} stays, ${walkers.length} trips, ${sides.length} side-street points`];
      for (const h of HOURS) {
        // Each figure is the mean over the hour about `h` (eleven instants a tenth apart), since one instant is a street's luck.
        const sum = { all: 0, alone: 0, twos: 0, threes: 0, walking: 0, busy: 0, start: 0, quiet: 0, quietMax: 0, solo: 0, anchored: 0, middle: 0 };
        const T = Array.from({ length: 11 }, (_, i) => h - 0.5 + i / 10);
        for (const t of T) {
          const here = people.filter((p) => isThere(p, t));
          const moving = walkers.filter((w) => alongAt(w, t) >= 0);
          const walking = moving.map((w) => pathPoint(w, alongAt(w, t)));
          const pts = [...here.map((p) => ({ x: p.px, z: p.pz })), ...walking];
          const within = (x: number, z: number): number => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= REACH).length;
          let busy = { x: 0, z: 0, n: 0 };
          for (const p of pts) {
            const n = within(p.x, p.z);
            if (n > busy.n) busy = { x: p.x, z: p.z, n };
          }
          const quiet = sides.filter((s) => Math.hypot(s.x - busy.x, s.z - busy.z) > 120).map((s) => within(s.x, s.z)).sort((a, b) => a - b);
          const sizeOf = (p: (typeof here)[number]): number => (p.partner < 0 ? 1 : here.filter((q) => q.place === p.place && q.partner >= 0 && q.start === p.start && q.length === p.length).length);
          const groups = here.map(sizeOf);
          sum.alone += groups.filter((n) => n === 1).length + moving.filter((w) => w.partner < 0).length;
          sum.twos += groups.filter((n) => n === 2).length + moving.filter((w) => w.partner >= 0).length;
          sum.threes += groups.filter((n) => n >= 3).length;
          sum.all += here.length + walking.length;
          sum.walking += walking.length;
          sum.busy += busy.n;
          sum.start += within(plan.spawn.x, plan.spawn.z);
          sum.quiet += quiet[Math.floor(quiet.length / 2)] ?? 0;
          sum.quietMax = Math.max(sum.quietMax, quiet[quiet.length - 1] ?? 0);
          const solo = here.filter((p) => p.partner < 0 && p.bench < 0);
          sum.solo += solo.length;
          sum.anchored += solo.filter((p) => anchorDist(p.px, p.pz, p.reason) <= 0.7 + 1e-6).length;
          // (A corner's waiter is at the end of one walk, at the other street's curb: the middle of a walk's width is not theirs to keep out of.)
          sum.middle += solo.filter((p) => {
            const w = walkAt(g, p.px, p.pz);
            if (w === null || p.reason === "corner") return false;
            const f = (w.d - w.lo) / (w.hi - w.lo);
            return f > 1 / 3 && f < 2 / 3;
          }).length;
        }
        const m = (n: number): string => (n / T.length).toFixed(1).padStart(4);
        const pc = (n: number): string => `${String(Math.round((100 * n) / Math.max(1, sum.all))).padStart(2)}%`;
        lines.push(
          `  ${h.toFixed(1).padStart(4)}h  out ${m(sum.all)}  alone ${pc(sum.alone)} pairs ${pc(sum.twos)} threes ${pc(sum.threes)}  walkers ${m(sum.walking)}` +
            `  busiest ${m(sum.busy)}  start ${m(sum.start)}  side street median ${m(sum.quiet)} (most ${sum.quietMax})` +
            `  solo anchored ${Math.round((100 * sum.anchored) / Math.max(1, sum.solo))}% of ${m(sum.solo)}  mid-walk ${m(sum.middle)}`,
        );
      }
      process.stderr.write(`${lines.join("\n")}\n`);
      expect(people.length).toBeGreaterThanOrEqual(0);
    }, 600_000);
  }
});
