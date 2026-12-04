// The people outside in the downtown: counts by reason and by clip through the day on four seeds (printed), and the rules a street keeps: out of
// roadways, props, buildings and strangers, inside the unit's hours, downtown only, the same twice; few at a place at once, a few in the whole
// downtown at every tenth of an hour, long stays, a pair that is one who talks and one who listens, three who talk in an L or a loose circle, a leaner
// with a wall behind and no glass, nobody facing a wall, one alone at an edge (never mid-walk) and turned to the street, two side by side on a bench,
// and a few places busy while the side streets stay quiet.
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { describe, expect, it } from "vitest";
import { ACTIVITIES, PERSON_MODELS } from "../../src/game/town/people.js";
import {
  ANCHOR, BENCH_HALF, BENCH_MIDDLE, CORNER_ASIDE, CORNER_IN, GROUP_OUT, LEAN_BLANK, LEAN_OUT, PAIR_APART, PAIR_FAR, PEOPLE_APART, PROP_CLEAR, REASONS, SOLO_OUT, THREE_FAR, THREE_NEAR, WAIT_TURN, anchorDist,
  ceilingAt, facingClear, groundOf, groupPasses, inRoadway, isDowntown, isThere, leanStretches, midWalk, openDowntownUnits, outdoorPeopleFor, outdoorWorld, sameTime, stayHolds, unitCap,
  walkAt, SIGN_POST, type OutdoorPerson,
} from "../../src/game/town/outdoorPeople.js";
import { POST_BEHIND, junctionSigns, signedJunctions } from "../../src/sim/town/junctionSigns.js";
import { alongAt, pathPoint, walkersFor } from "../../src/game/town/walkers.js";
import { QUAY_APRON } from "../../src/sim/town/levels.js";
import { isOpen } from "../../src/game/town/hours.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { WORLD_SEEDS } from "./world.js";

const SORROW = seedFromToken("sorrow");
/** The three seeds the other tests use, and "sorrow", the town the numbers were set on. */
const SEEDS = [SORROW, ...WORLD_SEEDS];
const PRINT = [8, 12, 15, 17, 20, 23, 3];
const TENTHS = Array.from({ length: 240 }, (_, i) => i / 10);
/** What a clip's person holds or does with a pair, a bench or a wall. */
const NO_DRINK = ["drink"];

describe("the people outside", () => {
  for (const seed of SEEDS) {
    const ground = townGround(seed);
    const plan = ground.plan;
    const people = outdoorPeopleFor(plan, ground.anchor);
    const units = openDowntownUnits(plan);
    const k = units / 46;
    const there = (hour: number): OutdoorPerson[] => people.filter((p) => isThere(p, hour));
    const front = (p: OutdoorPerson): { ox: number; oz: number; tx: number; tz: number; nx: number; nz: number } => {
      const use = plan.uses.find((u) => u.building === p.building);
      if (use === undefined || use.frame === null) throw new Error(`no front for #${p.id}`);
      return { ox: use.frame.origin.x, oz: use.frame.origin.z, tx: use.frame.t.x, tz: use.frame.t.z, nx: use.frame.n.x, nz: use.frame.n.z };
    };

    it(`seed ${seed}: counts by reason and by clip (${units} open downtown units)`, () => {
      const lines = [`seed ${seed}: ${people.length} slots, ${units} open downtown units`];
      for (const h of PRINT) {
        const here = there(h);
        const by = new Map<string, number>();
        const clip = new Map<string, number>();
        for (const p of here) {
          by.set(p.reason, (by.get(p.reason) ?? 0) + 1);
          clip.set(p.activity, (clip.get(p.activity) ?? 0) + 1);
        }
        lines.push(`  ${String(h).padStart(2, "0")}:00 ${String(here.length).padStart(3)}  ${[...by].map(([r, n]) => `${r} ${n}`).join(", ")}  |  ${[...clip].map(([r, n]) => `${r} ${n}`).join(", ")}`);
      }
      process.stderr.write(`${lines.join("\n")}\n`);
      for (const p of people) expect(ACTIVITIES, `${p.reason} #${p.id}`).toContain(p.activity);
    });

    it(`seed ${seed}: nobody stands in a junction's sign: everyone is clear of the post of the street-name blades, a STOP sign and the rest, and one who waits at a corner whose middle has a post stands beside it`, () => {
      // The signs where the drawing has them: in the world, from the plan moved by the town's anchor.
      const signs = junctionSigns(signedJunctions(plan, ground.anchor.x, ground.anchor.z), ground.anchor.x, ground.anchor.z).filter((sign) => sign.kind !== "planter");
      let nearest = Infinity;
      for (const p of people) {
        for (const sign of signs) {
          const d = Math.hypot(p.x - (sign.x - sign.nx * POST_BEHIND), p.z - (sign.z - sign.nz * POST_BEHIND));
          expect(d, `${p.reason} #${p.id} ${p.activity} at ${p.place} and a ${sign.kind} sign's post`).toBeGreaterThanOrEqual(SIGN_POST + PROP_CLEAR - 1e-6);
          if (p.reason === "corner") nearest = Math.min(nearest, d);
        }
      }
      // (Where a town has people at its corners, the nearest of them to a post is beside it, within a step: the corners with a post are not left empty.)
      if (signs.some((sign) => sign.kind === "blades") && people.filter((p) => p.reason === "corner").length >= 20) expect(nearest).toBeLessThan(CORNER_ASIDE + 0.6);
    });

    it(`seed ${seed}: the whole downtown is held to the day's count at every tenth of an hour`, () => {
      let most = 0;
      for (const h of TENTHS) {
        const n = there(h).length;
        most = Math.max(most, n);
        const cap = ceilingAt(h, units);
        expect(n, `${h.toFixed(1)}`).toBeLessThanOrEqual(cap);
        // The small hours are nearly empty: 3 at the most, and where the downtown is built up past the reference (the crowd after dark follows its open units up to twice the curve) 6.
        if (h >= 1 && h <= 5) expect(n, `${h.toFixed(1)}`).toBeLessThanOrEqual(Math.max(3, ceilingAt(h, units)));
        // A town of a fair size keeps most of its ceiling from late morning to late afternoon and a few at eight and at eight at night.
        if (k >= 0.4 && h >= 11 && h <= 16.5) expect(n, `${h.toFixed(1)}`).toBeGreaterThanOrEqual(Math.floor(0.4 * cap));
      }
      // (The day's peak ceiling is 40, raised from 28 so that a street with a reason to be busy is: the most was 30 and is now 42, and eight's and
      // eight at night's 12 is now 17. A town the reference's size keeps 22 or more out through the middle of the day, where it kept 15.)
      expect(most).toBeLessThanOrEqual(42);
      for (const h of [8, 20]) {
        const n = there(h).length;
        expect(n).toBeLessThanOrEqual(Math.ceil(17 * k));
        if (k >= 0.8) expect(n).toBeGreaterThanOrEqual(5);
      }
      if (k >= 0.8) for (const h of [11, 12, 13, 14, 15, 16]) expect(there(h).length, `${h}:00`).toBeGreaterThanOrEqual(22);
    });

    it(`seed ${seed}: a small town still has someone out at midday`, () => {
      // A town with a business, a bench or a corner to stand them at has a person or two through the day.
      if (units === 0) return;
      for (const h of [12, 13, 14]) expect(there(h).length, `${h}:00`).toBeGreaterThanOrEqual(1);
      if (units >= 5) expect(there(12).length).toBeGreaterThanOrEqual(2);
    });

    it(`seed ${seed}: the same plan gives the same people twice`, () => {
      expect(outdoorPeopleFor(plan, ground.anchor)).toBe(people);
      expect(outdoorPeopleFor({ ...plan }, ground.anchor)).toEqual(people);
    });

    it(`seed ${seed}: nobody is in a roadway, a prop's box, a building or too near a stranger, or outside downtown`, () => {
      const solids = plan.props.solids;
      for (const p of people) {
        const x = p.x - ground.anchor.x;
        const z = p.z - ground.anchor.z;
        const where = `${p.reason} #${p.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`;
        expect(inRoadway(plan, x, z, 0.3), where).toBe(false);
        // (A bench's sitter is in its own box.)
        // (The least distance to a prop is held once, and the first building a person stands in: an `expect` for each of the plan's thousands of props and its buildings for each person was most of this test's time.)
        let nearProp = Infinity;
        for (const b of p.bench >= 0 ? [] : solids) {
          const a = (x - b.cx) * b.ux + (z - b.cz) * b.uz;
          const c = -(x - b.cx) * b.uz + (z - b.cz) * b.ux;
          nearProp = Math.min(nearProp, Math.hypot(Math.max(Math.abs(a) - b.hu, 0), Math.max(Math.abs(c) - b.hv, 0)));
        }
        expect(nearProp, `${where} in a prop`).toBeGreaterThanOrEqual(PROP_CLEAR - 1e-6);
        let within = -1;
        for (const b of plan.buildings) {
          const hu = b.bearing.a / b.bearing.c;
          const hv = b.bearing.b / b.bearing.c;
          const a = (x - b.centre.x) * hu + (z - b.centre.z) * hv;
          const c = -(x - b.centre.x) * hv + (z - b.centre.z) * hu;
          if (!(Math.abs(a) > b.halfAlong || Math.abs(c) > b.halfAcross)) {
            within = b.id;
            break;
          }
        }
        expect(within, `${where} in a building`).toBe(-1);
        expect(isDowntown(p.district), where).toBe(true);
        expect(PERSON_MODELS.includes(p.model)).toBe(true);
        expect(Number.isFinite(outdoorWorld(ground, p).y)).toBe(true);
      }
      for (const [i, p] of people.entries()) {
        for (const q of people.slice(i + 1)) {
          if (!sameTime(p, q)) continue;
          const d = Math.hypot(p.x - q.x, p.z - q.z);
          if (p.company.includes(q.id)) {
            const [lo, hi] = p.company.length === 1 ? [PAIR_APART, PAIR_FAR] : [THREE_NEAR, THREE_FAR];
            expect(d, `company #${p.id} #${q.id}`).toBeGreaterThanOrEqual(lo - 0.02);
            expect(d, `company #${p.id} #${q.id}`).toBeLessThanOrEqual(hi + 0.02);
          } else if (p.bench >= 0 && p.bench === q.bench) {
            // Two on one bench, one on each half: side by side.
            expect(d, `bench #${p.id} #${q.id}`).toBeGreaterThanOrEqual(2 * BENCH_HALF[0] - 0.02);
          } else expect(d, `${p.reason} #${p.id} and ${q.reason} #${q.id} at the same time`).toBeGreaterThanOrEqual(PEOPLE_APART - 1e-6);
        }
      }
    });

    // (A cafe's, a restaurant's, a tavern's and the theater's door holds five, raised from four: two pairs and one, or three and a pair. The grocery, the
    // post office and the bank hold three, an office's break three (two or three together, or 2.5 m apart), and a bench two, raised from one.)
    it(`seed ${seed}: a place holds few at once: a window one, an office three, a cafe or a tavern five, a bench two, a corner one`, () => {
      const at = new Map<string, OutdoorPerson[]>();
      for (const p of people) at.set(p.place, [...(at.get(p.place) ?? []), p]);
      for (const [place, list] of at) {
        for (const p of list) {
          const here = list.filter((q) => stayHolds(q, p.start));
          const same = (reason: string): number => here.filter((q) => q.reason === reason).length;
          const unit = p.unit >= 0 ? plan.uses.find((u) => u.building === p.building)?.units.find((u) => u.id === p.unit) : undefined;
          if (unit?.tenant != null) expect(here.length, `${place} at ${p.start.toFixed(2)}`).toBeLessThanOrEqual(unitCap(unit.tenant.trade));
          expect(same("window shopping"), place).toBeLessThanOrEqual(1);
          expect(same("bench"), place).toBeLessThanOrEqual(2);
          expect(same("corner"), place).toBeLessThanOrEqual(1);
          expect(same("break"), place).toBeLessThanOrEqual(3);
          for (const q of here) if (q.reason === "break" && p.reason === "break" && q.id !== p.id && !q.company.includes(p.id)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(2.5 - 1e-6);
        }
      }
    });

    it(`seed ${seed}: stays are half an hour at least (a corner's 0.3), mostly 0.6 to 1.5 hours, a bench's 1 to 3`, () => {
      const rest = people.filter((p) => p.reason !== "corner" && p.reason !== "bench");
      for (const p of people) {
        expect(p.length, `${p.reason} #${p.id}`).toBeGreaterThanOrEqual(p.reason === "corner" ? 0.3 - 1e-9 : p.reason === "bench" ? 1 - 1e-9 : 0.5 - 1e-9);
        if (p.reason === "corner") expect(p.length).toBeLessThanOrEqual(0.5 + 1e-9);
        if (p.reason === "bench") expect(p.length).toBeLessThanOrEqual(3 + 1e-9);
      }
      const usual = rest.filter((p) => p.length >= 0.6 && p.length <= 1.5).length;
      expect(usual / Math.max(1, rest.length)).toBeGreaterThan(0.6);
    });

    it(`seed ${seed}: a pair is one who talks and one who listens (or two with a cup), turned to each other and opened toward the street`, () => {
      for (const p of people) {
        if (p.company.length !== 1) continue;
        const q = people[p.partner] as OutdoorPerson;
        expect(p.company).toEqual([q.id]);
        expect(q.partner).toBe(p.id);
        expect(p.hours).toEqual(q.hours);
        const set = [p.activity, q.activity].sort().join("+");
        expect(["cup+cup", "listen+talk", "cup+talk"], `${p.reason} #${p.id}`).toContain(set);
        if (set === "cup+talk") expect(p.reason).toBe("morning drink");
        // Each faces the other within 30 degrees, and not square on (15 degrees at least).
        for (const [a, b] of [[p, q], [q, p]] as const) {
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          const dot = (Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz) / d;
          expect(Math.acos(Math.min(1, dot)), `#${a.id} to #${b.id}`).toBeGreaterThan(0.2);
          expect(Math.acos(Math.min(1, dot)), `#${a.id} to #${b.id}`).toBeLessThan(0.6);
        }
      }
    });

    it(`seed ${seed}: no drink outside a tavern, a leaner has a wall behind and no glass, a window shopper faces a display window`, () => {
      for (const p of people) {
        expect(NO_DRINK.includes(p.activity), `${p.reason} #${p.id}`).toBe(false);
        if (p.activity === "cup" && (p.reason === "night shop" || p.reason === "round the clock")) {
          const trade = plan.uses.find((u) => u.building === p.building)?.units.find((u) => u.id === p.unit)?.tenant?.trade;
          expect(["convenience store", "gas station"], `${p.reason} #${p.id}`).toContain(trade);
        }
        if (p.activity === "lean") {
          const use = plan.uses.find((u) => u.building === p.building);
          const unit = use?.units.find((u) => u.id === p.unit);
          if (use === undefined || unit === undefined || use.frame === null) throw new Error("a leaner at no unit");
          const f = front(p);
          const dx = p.x - ground.anchor.x - f.ox;
          const dz = p.z - ground.anchor.z - f.oz;
          const s = dx * f.tx + dz * f.tz;
          const out = dx * f.nx + dz * f.nz;
          const where = `leaner #${p.id}`;
          expect(out, where).toBeCloseTo(LEAN_OUT, 3);
          // Facing straight out from the wall, a few degrees off square.
          expect(Math.sin(p.yaw) * f.nx + Math.cos(p.yaw) * f.nz, where).toBeGreaterThan(Math.cos(0.1));
          // On a stretch the front itself calls blank: no glass, no door, nothing at a person's height, and wide enough.
          const stretch = leanStretches(use, unit, use.frame.width).find(([a, b]) => s >= a + LEAN_BLANK / 2 - 1e-6 && s <= b - LEAN_BLANK / 2 + 1e-6);
          expect(stretch, where).toBeDefined();
          for (const o of unit.openings) if (o.cover !== "bricked") expect(s + LEAN_BLANK / 2 <= o.s0 || s - LEAN_BLANK / 2 >= o.s1, `${where} against glass`).toBe(true);
          expect(Math.abs(s - unit.door.s), `${where} by the door`).toBeGreaterThan(unit.door.width / 2 + LEAN_BLANK / 2);
          // The wall is behind them: the building's own rectangle lies within a hand of their back.
          const building = plan.buildings.find((b) => b.id === p.building);
          if (building === undefined) throw new Error("no building");
          const hu = building.bearing.a / building.bearing.c;
          const hv = building.bearing.b / building.bearing.c;
          const bx = p.x - ground.anchor.x - Math.sin(p.yaw) * (LEAN_OUT + 0.15);
          const bz = p.z - ground.anchor.z - Math.cos(p.yaw) * (LEAN_OUT + 0.15);
          const a = (bx - building.centre.x) * hu + (bz - building.centre.z) * hv;
          const c = -(bx - building.centre.x) * hv + (bz - building.centre.z) * hu;
          expect(Math.abs(a) <= building.halfAlong + 0.05 && Math.abs(c) <= building.halfAcross + 0.05, `${where} has a wall behind`).toBe(true);
        }
        if (p.reason === "window shopping") {
          const use = plan.uses.find((u) => u.building === p.building);
          const unit = use?.units.find((u) => u.id === p.unit);
          const f = front(p);
          const s = (p.x - ground.anchor.x - f.ox) * f.tx + (p.z - ground.anchor.z - f.oz) * f.tz;
          const out = (p.x - ground.anchor.x - f.ox) * f.nx + (p.z - ground.anchor.z - f.oz) * f.nz;
          expect(p.activity).toBe("look");
          // (Within reach of the glass, 0.55 to 0.7 m from it, so that they stand at it and not in the walk: it was 0.8 to 1.1 m.)
          expect(out, `window shopper #${p.id}`).toBeGreaterThanOrEqual(0.55 - 1e-6);
          expect(out, `window shopper #${p.id}`).toBeLessThanOrEqual(ANCHOR + 1e-6);
          expect(unit?.openings.some((o) => o.cover === "display" && s >= o.s0 && s <= o.s1), `window shopper #${p.id} in front of a display window`).toBe(true);
          expect(-(Math.sin(p.yaw) * f.nx + Math.cos(p.yaw) * f.nz), `window shopper #${p.id} faces the glass`).toBeGreaterThan(Math.cos(0.25));
        }
        if (p.activity === "wipe") {
          const f = front(p);
          const out = (p.x - ground.anchor.x - f.ox) * f.nx + (p.z - ground.anchor.z - f.oz) * f.nz;
          expect(out, `wiper #${p.id} at arm's length`).toBeLessThanOrEqual(0.6 + 1e-6);
        }
      }
    });

    it(`seed ${seed}: nobody faces a wall or a pole within a metre; a bench sitter faces as the bench does`, () => {
      for (const p of people) {
        const x = p.x - ground.anchor.x;
        const z = p.z - ground.anchor.z;
        const fx = Math.sin(p.yaw);
        const fz = Math.cos(p.yaw);
        // One at a window faces the glass, and a sitter faces as their bench does: the rest are clear a metre ahead.
        if (p.reason === "window shopping" || p.activity === "wipe") continue;
        if (p.bench < 0) {
          expect(facingClear(plan, x, z, fx, fz), `${p.reason} ${p.activity} #${p.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
          let faced = -1;
          for (const b of plan.buildings) {
            const hu = b.bearing.a / b.bearing.c;
            const hv = b.bearing.b / b.bearing.c;
            for (const d of [0.5, 1]) {
              const px = x + fx * d - b.centre.x;
              const pz = z + fz * d - b.centre.z;
              const a = px * hu + pz * hv;
              const c = -px * hv + pz * hu;
              if (Math.abs(a) < b.halfAlong - 0.05 && Math.abs(c) < b.halfAcross - 0.05) faced = b.id;
            }
            if (faced >= 0) break;
          }
          expect(faced, `${p.reason} #${p.id} faces a building`).toBe(-1);
        }
        if (p.bench >= 0) {
          const f = plan.props.furniture.find((q) => q.id === p.bench);
          if (f === undefined) throw new Error("no bench");
          expect(Math.abs(fx * f.hx + fz * f.hz), `bench sitter #${p.id}`).toBeLessThan(0.15);
          expect(["sit_rest", "sit_phone"]).toContain(p.activity);
        }
      }
    });

    /** How far a person on the quay's apron is from its edge (the bull rail), or null off the apron. */
    const fromEdge = (p: OutdoorPerson): number | null => {
      let best: number | null = null;
      for (const w of plan.quay.wet) {
        const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
        const along = ((p.px - w.a.x) * (w.b.x - w.a.x) + (p.pz - w.a.z) * (w.b.z - w.a.z)) / len;
        const off = (p.px - w.a.x) * plan.quay.seaward.x + (p.pz - w.a.z) * plan.quay.seaward.z;
        if (along >= 0 && along <= len && off >= 0 && off <= QUAY_APRON) best = Math.min(best ?? Infinity, QUAY_APRON - off);
      }
      return best;
    };

    it(`seed ${seed}: one alone stands at an edge (a wall, a window, a post, a bench or a prop within ${ANCHOR} m; a corner's curb; the quay's rail), never mid-walk`, () => {
      let n = 0;
      for (const p of people) {
        if (p.company.length > 0 || p.bench >= 0) continue;
        n++;
        const where = `${p.reason} ${p.activity} #${p.id} at ${p.px.toFixed(1)}, ${p.pz.toFixed(1)}`;
        if (p.reason === "corner") {
          // At the curb on the corner's ramp: within reach of the roadway they wait to cross.
          expect(inRoadway(plan, p.px, p.pz, CORNER_IN[1] + 1e-6), where).toBe(true);
          continue;
        }
        if (p.place.startsWith("q")) {
          const e = fromEdge(p);
          expect(e, where).not.toBeNull();
          expect(e as number, where).toBeLessThanOrEqual(SOLO_OUT[1] + 1e-6);
          continue;
        }
        expect(anchorDist(plan, p.px, p.pz), where).toBeLessThanOrEqual(ANCHOR + 1e-6);
        expect(midWalk(plan, p.px, p.pz), `${where} mid-walk`).toBe(false);
      }
      if (units >= 20) expect(n).toBeGreaterThan(20);
    });

    it(`seed ${seed}: two or three who talk at a front stand within ${GROUP_OUT} m of it and leave a metre of the walk to pass`, () => {
      for (const p of people) {
        if (p.company.length === 0 || p.unit < 0) continue;
        const f = front(p);
        const out = (p.px - f.ox) * f.nx + (p.pz - f.oz) * f.nz;
        expect(out, `#${p.id}`).toBeLessThanOrEqual(GROUP_OUT + 1e-6);
        expect(groupPasses(plan, p.px, p.pz), `#${p.id} leaves a metre`).toBe(true);
        // (The walk's street side is the side that is left: its inner edge is the curb's.)
        const w = walkAt(groundOf(plan), p.px, p.pz);
        expect(w, `#${p.id} on a walk`).not.toBeNull();
      }
    });

    it(`seed ${seed}: one alone who waits at a front is turned toward the street, 20 to 50 degrees off square`, () => {
      let n = 0;
      for (const p of people) {
        if (p.company.length > 0 || p.unit < 0 || !["wait", "arms", "idle"].includes(p.activity)) continue;
        const f = front(p);
        const off = Math.acos(Math.min(1, Math.sin(p.yaw) * f.nx + Math.cos(p.yaw) * f.nz));
        expect(off, `${p.reason} ${p.activity} #${p.id}`).toBeGreaterThanOrEqual(WAIT_TURN[0] - 1e-6);
        expect(off, `${p.reason} ${p.activity} #${p.id}`).toBeLessThanOrEqual(WAIT_TURN[1] + 1e-6);
        n++;
      }
      if (units >= 20) expect(n).toBeGreaterThan(5);
    });

    it(`seed ${seed}: three who talk stand 0.9 to 1.2 m from each other, one talking and two listening, each turned to their middle and the three open toward the street`, () => {
      let threes = 0;
      for (const p of people) {
        if (p.company.length !== 2 || p.company.some((o) => o < p.id)) continue;
        threes++;
        const group = [p, ...p.company.map((o) => people[o] as OutdoorPerson)];
        const where = `three #${p.id} (${p.reason})`;
        expect(group.map((q) => q.activity).sort(), where).toEqual(["listen", "listen", "talk"]);
        // Round the three by partner: each is someone's partner, and the first, who talks, is with the last.
        expect(group.map((q) => q.partner).sort((a, b) => a - b), where).toEqual(group.map((q) => q.id).sort((a, b) => a - b));
        expect(p.activity, where).toBe("talk");
        for (const q of group) {
          expect([...q.company, q.id].sort((a, b) => a - b), where).toEqual(group.map((o) => o.id).sort((a, b) => a - b));
          expect([q.start, q.length, q.place], where).toEqual([p.start, p.length, p.place]);
          for (const o of group) if (o !== q) {
            const d = Math.hypot(q.px - o.px, q.pz - o.pz);
            expect(d, where).toBeGreaterThanOrEqual(THREE_NEAR - 1e-6);
            expect(d, where).toBeLessThanOrEqual(THREE_FAR + 1e-6);
          }
        }
        const mx = group.reduce((m, q) => m + q.px, 0) / 3;
        const mz = group.reduce((m, q) => m + q.pz, 0) / 3;
        let open = 0;
        for (const q of group) {
          const dx = mx - q.px;
          const dz = mz - q.pz;
          const turned = Math.acos(Math.min(1, (Math.sin(q.yaw) * dx + Math.cos(q.yaw) * dz) / Math.hypot(dx, dz)));
          expect(turned, `${where}: #${q.id} toward the middle`).toBeLessThanOrEqual(0.31);
          // Toward the street (or the water): out from the front or the quay line.
          const n = q.unit >= 0 ? front(q) : { nx: plan.quay.seaward.x, nz: plan.quay.seaward.z };
          open += Math.sin(q.yaw) * n.nx + Math.cos(q.yaw) * n.nz;
        }
        expect(open, `${where} open toward the street`).toBeGreaterThan(0);
      }
      if (units >= 20) expect(threes).toBeGreaterThanOrEqual(3);
    });

    it(`seed ${seed}: a bench holds one near its middle or two side by side, one on each half`, () => {
      for (const p of people) {
        if (p.bench < 0) continue;
        const f = plan.props.furniture.find((q) => q.id === p.bench);
        if (f === undefined) throw new Error("no bench");
        const along = (q: OutdoorPerson): number => (q.px - f.x) * f.hx + (q.pz - f.z) * f.hz;
        const a = Math.abs(along(p));
        expect(a <= BENCH_MIDDLE + 1e-6 || (a >= BENCH_HALF[0] - 1e-6 && a <= BENCH_HALF[1] + 1e-6), `sitter #${p.id} at ${a.toFixed(2)}`).toBe(true);
        const others = people.filter((q) => q.bench === p.bench && q.id !== p.id && sameTime(p, q));
        expect(others.length, `bench ${p.bench}`).toBeLessThanOrEqual(1);
        for (const q of others) {
          expect(Math.abs(along(q)), `bench ${p.bench}`).toBeGreaterThanOrEqual(BENCH_HALF[0] - 1e-6);
          expect(a, `bench ${p.bench}`).toBeGreaterThanOrEqual(BENCH_HALF[0] - 1e-6);
          expect(Math.sign(along(q)), `bench ${p.bench}: one on each half`).toBe(-Math.sign(along(p)));
        }
      }
    });

    it(`seed ${seed}: everyone tied to a unit is inside its hours`, () => {
      for (const p of people) {
        if (p.unitHours === null) continue;
        for (let n = 0; n <= 10; n++) {
          const t = p.start + (p.length * n) / 10;
          expect(isOpen(p.unitHours, t), `${p.reason} #${p.id} at ${t.toFixed(2)}`).toBe(true);
        }
      }
    });
  }

  it("two sit side by side on a bench somewhere in the towns", () => {
    let two = 0;
    for (const seed of SEEDS) {
      const ground = townGround(seed);
      const people = outdoorPeopleFor(ground.plan, ground.anchor);
      for (const p of people) if (p.bench >= 0 && people.some((q) => q.bench === p.bench && q.id > p.id && sameTime(p, q))) two++;
    }
    expect(two).toBeGreaterThanOrEqual(2);
  });

  it("a few places are busy and the side streets quiet: at the midday peak 8 or more within 60 m of the busiest point, a side street's median under three, and most out alone", () => {
    let all = 0;
    let alone = 0;
    let twos = 0;
    let threes = 0;
    for (const seed of SEEDS) {
      const ground = townGround(seed);
      const plan = ground.plan;
      const g = groundOf(plan);
      const people = outdoorPeopleFor(plan, ground.anchor);
      const walkers = walkersFor(plan, ground.anchor);
      const units = openDowntownUnits(plan);
      const sides: { x: number; z: number }[] = [];
      for (const s of g.segs) {
        if (s.street.kind !== "street") continue;
        for (const f of [0.25, 0.5, 0.75]) for (const side of [0, 1] as const) {
          const e = s.edge.sides[side];
          if (e.walk <= 0) continue;
          const sgn = side === 0 ? 1 : -1;
          const out = s.cw + e.verge + e.walk / 2;
          sides.push({ x: s.ax + s.tx * s.len * f + s.nx * out * sgn, z: s.az + s.tz * s.len * f + s.nz * out * sgn });
        }
      }
      let busy = 0;
      let quiet = 0;
      const T = Array.from({ length: 11 }, (_, i) => 12 + i / 10);
      for (const t of T) {
        const here = people.filter((p) => isThere(p, t));
        const moving = walkers.filter((w) => alongAt(w, t) >= 0);
        const pts = [...here.map((p) => ({ x: p.px, z: p.pz })), ...moving.map((w) => pathPoint(w, alongAt(w, t)))];
        const within = (x: number, z: number): number => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= 60).length;
        let best = { x: 0, z: 0, n: 0 };
        for (const p of pts) {
          const n = within(p.x, p.z);
          if (n > best.n) best = { x: p.x, z: p.z, n };
        }
        busy += best.n;
        const far = sides.filter((q) => Math.hypot(q.x - best.x, q.z - best.z) > 120).map((q) => within(q.x, q.z)).sort((a, b) => a - b);
        quiet += far[Math.floor(far.length / 2)] ?? 0;
        all += pts.length;
        alone += here.filter((p) => p.company.length === 0).length + moving.filter((w) => w.partner < 0).length;
        twos += here.filter((p) => p.company.length === 1).length + moving.filter((w) => w.partner >= 0).length;
        threes += here.filter((p) => p.company.length === 2).length;
      }
      process.stderr.write(`seed ${seed}: at 12:00 to 13:00, ${(busy / T.length).toFixed(1)} within 60 m of the busiest point, a side street's median ${(quiet / T.length).toFixed(1)}\n`);
      if (units / 46 >= 0.6) expect(busy / T.length, `seed ${seed}`).toBeGreaterThanOrEqual(8);
      expect(busy / T.length, `seed ${seed}`).toBeLessThanOrEqual(16);
      expect(quiet / T.length, `seed ${seed}`).toBeLessThanOrEqual(3);
    }
    process.stderr.write(`at midday, of ${all} out: ${((100 * alone) / all).toFixed(0)}% alone, ${((100 * twos) / all).toFixed(0)}% in pairs, ${((100 * threes) / all).toFixed(0)}% in threes\n`);
    expect(alone / all).toBeGreaterThanOrEqual(0.5);
    expect(alone / all).toBeLessThanOrEqual(0.7);
    expect(twos / all).toBeGreaterThanOrEqual(0.25);
    expect(twos / all).toBeLessThanOrEqual(0.45);
    expect(threes / all).toBeGreaterThanOrEqual(0.03);
    expect(threes / all).toBeLessThanOrEqual(0.15);
  }, 120_000);

  it("has a reason for every reason id, each with hours, caps and clips the models carry", () => {
    for (const r of REASONS) {
      expect(r.bands.length).toBeGreaterThan(0);
      expect(r.cap).toBeGreaterThan(0);
      for (const [a] of r.acts) if (a !== "pair" && a !== "cups" && a !== "three") expect(ACTIVITIES).toContain(a);
      for (const b of r.bands) expect(b.stay[0]).toBeGreaterThanOrEqual(r.id === "corner" ? 0.3 : 0.5);
    }
  });

  // (The curve was 28 at midday and 12 at eight and at eight at night; it is scaled by 40 / 28 through the day and evening, the small hours kept at 3.)
  it("holds the ceiling to its curve: 3 in the small hours, 17 at eight, 40 at midday, for the reference town", () => {
    expect(ceilingAt(3, 46)).toBe(3);
    expect(ceilingAt(8, 46)).toBe(17);
    expect(ceilingAt(12, 46)).toBe(40);
    expect(ceilingAt(20, 46)).toBe(17);
    expect(ceilingAt(12, 23)).toBe(20);
    expect(ceilingAt(12, 3)).toBe(2);
  });
});
