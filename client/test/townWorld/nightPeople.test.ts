/**
 * The downtown's night life, in the drawing: who is in the bars and the dining rooms, who stands outside on the front street, and the lamps the front street is lit by (the plan's night life is `test/town/nightLife.test.ts`).
 * Written before the drawing made them true. The played town is world seed 20261121.
 */
import { describe, expect, it } from "vitest";
import { isOpen } from "../../src/game/town/hours.js";
import { LAMP_REACH, LOOP_KINDS, emptyLampList, fillLamps, lampShare } from "../../src/game/town/lampLight.js";
import { ceilingAt, isThere, openDowntownUnits, outdoorPeopleFor } from "../../src/game/town/outdoorPeople.js";
import { peopleFor } from "../../src/game/town/people.js";
import { lampSites } from "../../src/game/town/props/lamps.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { walkCeilingAt } from "../../src/game/town/walkers.js";
import { segDist } from "../../src/sim/town/geom.js";
import { frontStreetOf } from "../../src/sim/town/port/frontStreet.js";
import type { Street, Trade, TownPlan } from "../../src/sim/town/types.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";
import { downtownUnits, openAt } from "../town/nightLife.js";
import { townFor } from "../town/sites.js";

const PLAYED = 20261121;

/** The customers (not the staff) of the open units of these trades in the downtown at `hour`, and how many such units are open. */
function customers(plan: TownPlan, trades: readonly Trade[], hour: number): { units: number; people: number } {
  const open = downtownUnits(plan).filter((u) => u.unit.tenant !== null && trades.includes(u.unit.tenant.trade) && openAt(u, hour));
  const mine = new Set(open.map((u) => `${u.b.id}/${u.unit.id}`));
  const people = peopleFor(plan).filter((p) => p.role === "customer" && mine.has(`${p.building}/${p.unit}`) && (p.hours === null || isOpen(p.hours, hour))).length;
  return { units: open.length, people };
}

describe("the bars and the dining rooms fill in the evening", () => {
  it("a bar has at least 3 customers at 22:00 on average over the 41 towns, in the played town too, and a town whose bars have none is rare (a town of a bar or two whose rooms have no place deep in them: three at the most of 41)", () => {
    let units = 0;
    let people = 0;
    let empty = 0;
    for (const seed of ALL_SEEDS) {
      const c = customers(townFor(seed).plan, ["tavern"], 22);
      units += c.units;
      people += c.people;
      if (c.units > 0 && c.people === 0) empty++;
      if (seed === PLAYED) expect(c.people / c.units, `${seed}: ${c.people} customers in ${c.units} bars`).toBeGreaterThanOrEqual(3);
    }
    expect(people / units, `${people} customers in ${units} bars`).toBeGreaterThanOrEqual(3);
    expect(empty, "towns whose bars at 22:00 have no customer").toBeLessThanOrEqual(3);
  });

  it("the evening is a bar's peak, not its trough: more at 22:00, and at 00:30, than at 15:00; a dining room is fullest from 18:00 to 21:00", () => {
    let bar15 = 0;
    let bar22 = 0;
    let bar00 = 0;
    let eat14 = 0;
    let eat20 = 0;
    for (const seed of ALL_SEEDS) {
      const plan = townFor(seed).plan;
      bar15 += customers(plan, ["tavern"], 15).people;
      bar22 += customers(plan, ["tavern"], 22).people;
      bar00 += customers(plan, ["tavern"], 0.5).people;
      eat14 += customers(plan, ["restaurant", "diner", "pizza and burgers"], 14).people;
      eat20 += customers(plan, ["restaurant", "diner", "pizza and burgers"], 20).people;
    }
    expect(bar22, `bars: ${bar15} at 15:00, ${bar22} at 22:00, ${bar00} at 00:30`).toBeGreaterThan(bar15 * 1.2);
    expect(bar00, `bars: ${bar15} at 15:00, ${bar22} at 22:00, ${bar00} at 00:30`).toBeGreaterThan(bar15);
    expect(eat20, `dining rooms: ${eat14} at 14:00, ${eat20} at 20:00`).toBeGreaterThan(eat14 * 1.2);
  });
});

describe("the people outside", () => {
  it("the ceilings follow the downtown's open units: a town of 126 open units has about twice the curve at night, a town of 46 or fewer the curve it had", () => {
    expect(ceilingAt(22, 46)).toBe(13);
    expect(ceilingAt(12, 46)).toBe(40);
    expect(ceilingAt(22, 23)).toBe(6);
    expect(ceilingAt(22, 126), "the outdoor ceiling at 22:00").toBeGreaterThanOrEqual(24);
    expect(ceilingAt(22, 126)).toBeLessThanOrEqual(30);
    expect(walkCeilingAt(22, 46)).toBe(3);
    expect(walkCeilingAt(22, 126), "the walkers' ceiling at 22:00").toBeGreaterThanOrEqual(6);
  });

  // (Twenty again at generator 41. It had been lowered to 18 and 16 as the plan's draws moved: the venues on the front street had fallen to 19 open at 22:00 and the ceiling's pass took people out of the evening's busiest hour for the sake of the small hours' ceiling, leaving 19 of 26 at 22:00. The evening venues' weight on the front street is 8 (22 open at 22:00), and the pass takes one person at a time, the fewest, those by the front street last: `thinned`.)
  it("at least 20 stand within 10 m of the front street at 22:00 in the played town", () => {
    const ground = townGround(PLAYED);
    const plan = ground.plan;
    const st = frontStreetOf(plan) as Street;
    const out = outdoorPeopleFor(plan, ground.anchor).filter((p) => isThere(p, 22) && segDist({ x: p.px, z: p.pz }, st.a, st.b) <= 10);
    expect(out.length, `${out.length} people outside by the front street at 22:00 (${openDowntownUnits(plan)} open units in the day)`).toBeGreaterThanOrEqual(20);
  });
});

describe("the lamps of the front street", () => {
  it("no lit lamp of the loop's kinds within 130 m of its middle is left out of the list at 20:00, 22:00 and 00:00", () => {
    const ground = townGround(PLAYED);
    const plan = ground.plan;
    const st = frontStreetOf(plan) as Street;
    const lamps = lampSites(ground);
    const ex = ground.anchor.x + (st.a.x + st.b.x) / 2;
    const ez = ground.anchor.z + (st.a.z + st.b.z) / 2;
    const ey = ground.heightAt(ex, ez) + 1.7;
    for (const hour of [20, 22, 24]) {
      const list = emptyLampList();
      fillLamps(lamps, ex, ey, ez, hour, list);
      const kept = new Set<string>();
      for (let k = 0; k < list.count; k++) kept.add(`${list.pos[k * 4]!.toFixed(2)},${list.pos[k * 4 + 2]!.toFixed(2)}`);
      const lit = lamps.filter((l) => {
        const d = Math.hypot(l.x - ex, l.y - ey, l.z - ez);
        return l.kind !== undefined && LOOP_KINDS.includes(l.kind) && d < LAMP_REACH && lampShare(l, hour) > 0;
      });
      const dropped = lit.filter((l) => !kept.has(`${Math.fround(l.x).toFixed(2)},${Math.fround(l.z).toFixed(2)}`));
      expect(lit.length, `${hour}:00: ${lit.length} lit lamps of the loop's kinds`).toBeGreaterThan(10);
      expect(dropped.map((l) => `${l.kind}@${l.x.toFixed(0)},${l.z.toFixed(0)}`), `at ${hour}:00 ${dropped.length} of ${lit.length} lit lamps are dropped`).toEqual([]);
    }
  });
});
