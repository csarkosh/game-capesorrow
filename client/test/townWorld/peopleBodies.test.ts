// Nobody in a shop straddles its walls: every person placed in a room, standing or sitting, keeps the whole of their body (its reach behind,
// ahead and to each side, turned as they face) inside the room, off its side and back walls, behind its front wall and glass and out of the
// door's recess, by a margin. Over many towns, for the people seen through the glass (`peopleFor`) and for a whole room's (`roomPeople`).
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { BODY_CLEAR, BODY_REACH, SEATED_REACH, peopleFor, roomPeople, type Person } from "../../src/game/town/people.js";
import { FACE_D } from "../../src/game/town/roomKit.js";
import { glassOffOf } from "../../src/game/town/windowGeometry.js";
import { planFor } from "../../src/sim/town/planFor.js";
import type { TownPlan, Unit } from "../../src/sim/town/types.js";

/** Towns enough to meet most kinds of room many times over. */
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** The deepest a front's glass stands in its wall, from its street face: a masonry front's, at the full tier. */
const GLASS_IN = Math.max(-glassOffOf(true, true), -glassOffOf(true, false), -glassOffOf(false, true));

/** What is wrong with where a person's body is in their unit's room, or null. Written out here, not by `bodyInside`. */
function straddles(unit: Unit, p: Person): string | null {
  const r = p.seat === null ? BODY_REACH : SEATED_REACH;
  // Any body less than the margin reaches no further than this.
  expect(r.back).toBeGreaterThanOrEqual(0.35);
  const s0 = unit.s0 + 0.04 + BODY_CLEAR - 1e-6;
  const s1 = unit.s1 - 0.04 - BODY_CLEAR + 1e-6;
  const d0 = Math.max(FACE_D, GLASS_IN) + BODY_CLEAR - 1e-6;
  const d1 = unit.interior.depth - BODY_CLEAR + 1e-6;
  const side = { s: -p.face.d, d: p.face.s };
  for (const a of [r.ahead, -r.back]) {
    for (const b of [r.side, -r.side]) {
      const cs = p.s + p.face.s * a + side.s * b;
      const cd = p.d + p.face.d * a + side.d * b;
      if (cd < d0) return `reaches ${(d0 - cd).toFixed(2)} m into the front wall or glass`;
      if (cd > d1) return `reaches ${(cd - d1).toFixed(2)} m into the back wall`;
      if (cs < s0 || cs > s1) return `reaches ${Math.max(s0 - cs, cs - s1).toFixed(2)} m into a side wall`;
      // The door's recess, the width of its opening and the returns' thickness, to its leaf.
      const rec = unit.door.recess;
      if (rec > 0 && Math.abs(cs - unit.door.s) < unit.door.width / 2 + 0.1 + BODY_CLEAR && cd < rec + 0.1 + BODY_CLEAR) return "reaches into the door's recess";
    }
  }
  return null;
}

function check(plan: TownPlan, people: readonly Person[], what: string): number {
  const units = new Map<string, Unit>();
  for (const use of plan.uses) for (const u of use.units) units.set(`${use.building}:${u.id}`, u);
  let n = 0;
  for (const p of people) {
    const unit = units.get(`${p.building}:${p.unit}`);
    if (unit === undefined) throw new Error("a person with no unit");
    const wrong = straddles(unit, p);
    expect(wrong, `${what}: building ${p.building} unit ${p.unit} (${unit.interior.type}), ${p.seat === null ? "standing" : "seated"} ${p.activity} at s ${p.s} d ${p.d} facing (${p.face.s.toFixed(2)}, ${p.face.d.toFixed(2)})`).toBeNull();
    n++;
  }
  return n;
}

describe("the people in the shops are wholly inside their rooms", () => {
  it(
    "over 40 towns, nobody's body reaches into a wall, the glass or the door's recess",
    () => {
      let towns = 0;
      let seen = 0;
      let whole = 0;
      for (const seed of SEEDS) {
        let plan: TownPlan;
        try {
          plan = planFor(seed);
        } catch {
          // (A seed whose plan cannot be made has no people to place: the plan's own tests answer for it.)
          continue;
        }
        towns++;
        seen += check(plan, peopleFor(plan), `seed ${seed}`);
        for (const use of plan.uses) {
          const b = plan.buildings.find((c) => c.id === use.building);
          if (b === undefined || use.frame === null) continue;
          for (const u of use.units) whole += check(plan, roomPeople(b, u), `seed ${seed} whole room`);
        }
      }
      expect(towns).toBeGreaterThanOrEqual(30);
      // Bodies kept off the walls still leave the shops their people.
      expect(seen / towns).toBeGreaterThan(40);
      expect(whole).toBeGreaterThan(seen);
    },
    timeLimit(240_000),
  );
});
