// Who is with whom: outside a bar, a restaurant or a cafe most are two or three together and at most one stands alone at once, about half of those
// out for anything but shopping are with someone, and in those rooms the customers come two together.
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { tradeAt } from "../../src/game/town/handHeld.js";
import { SOCIAL, isThere, outdoorPeopleFor, stayHolds, unitCap, type OutdoorPerson } from "../../src/game/town/outdoorPeople.js";
import { TOGETHER, peopleFor, type Person } from "../../src/game/town/people.js";
import { pairUp } from "../../src/game/town/peopleReact.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { WORLD_SEEDS } from "./world.js";

/** The reasons a person outside may be alone for: shopping, keeping a shop, a bench, a corner. */
const ALONE_FOR = ["window shopping", "errand", "shopkeeper", "night shop", "bench", "corner", "round the clock"];

describe("who is with whom", () => {
  for (const seed of WORLD_SEEDS) {
    const ground = townGround(seed);
    const plan = ground.plan;
    const outside = outdoorPeopleFor(plan, ground.anchor);
    const rooms = peopleFor(plan);

    // (Nobody stood alone at such a door; now one may at a time, a smoker at the wall or one waiting for the rest, so that the street is not all pairs:
    // "two pairs and one" at a busy door.)
    it(`seed ${seed}: outside a bar, a restaurant or a cafe most are two or three together, and at most one stands alone at once but the shopkeeper`, () => {
      let there = 0;
      let together = 0;
      for (const p of outside) {
        const trade = tradeAt(plan, p.building, p.unit);
        if (trade === null || !SOCIAL.includes(trade)) continue;
        there++;
        if (p.reason === "shopkeeper") continue;
        if (p.company.length === 0) {
          const alone = outside.filter((q) => q.place === p.place && q.company.length === 0 && q.reason !== "shopkeeper" && stayHolds(q, p.start));
          expect(alone.length, `#${p.id} at a ${trade} for ${p.reason}`).toBeLessThanOrEqual(1);
          continue;
        }
        together++;
        expect(p.partner, `#${p.id} at a ${trade} for ${p.reason}`).toBeGreaterThanOrEqual(0);
        for (const o of p.company) {
          const q = outside[o] as OutdoorPerson;
          expect(q.company).toContain(p.id);
          // The two or three are there for the same hours, at the same door.
          expect([q.start, q.length, q.building, q.unit]).toEqual([p.start, p.length, p.building, p.unit]);
        }
      }
      expect(there).toBeGreaterThan(10);
      expect(together / there).toBeGreaterThan(0.6);
      // Two pairs and one, or three and a pair, have room at such a door.
      for (const trade of SOCIAL) expect(unitCap(trade)).toBe(5);
    }, timeLimit(120_000));

    // (Most of those out for company were with someone (three in four) and of everyone more than half; now that one alone stands at a wall or a post, a
    // street is more than half people alone, as a real one is: half of those out for company are with someone, and of everyone a third to a half.)
    it(`seed ${seed}: through the day, about half of those outside for anything but shopping, a bench or a corner are with someone`, () => {
      let all = 0;
      let paired = 0;
      let everyone = 0;
      let everyonePaired = 0;
      for (let h = 10; h <= 20; h += 0.5) {
        for (const p of outside) {
          if (!isThere(p, h)) continue;
          everyone++;
          if (p.partner >= 0) everyonePaired++;
          if (ALONE_FOR.includes(p.reason)) continue;
          all++;
          if (p.partner >= 0) paired++;
        }
      }
      process.stderr.write(`seed ${seed}: of those out for company ${paired}/${all} are with someone; of everyone outside ${everyonePaired}/${everyone}\n`);
      expect(all).toBeGreaterThan(40);
      expect(paired / all).toBeGreaterThan(0.45);
      // And of everyone out, the shoppers and the shopkeepers with them, a third to a half.
      expect(everyonePaired / everyone).toBeGreaterThan(0.3);
      expect(everyonePaired / everyone).toBeLessThan(0.55);
    }, timeLimit(120_000));

    it(`seed ${seed}: in a bar's, a restaurant's or a cafe's room the customers are two together: an even number, each within a table's width of another`, () => {
      const byRoom = new Map<string, Person[]>();
      for (const p of rooms) {
        const trade = tradeAt(plan, p.building, p.unit);
        if (trade === null || !SOCIAL.includes(trade) || p.role !== "customer") continue;
        const key = `${p.building}:${p.unit}`;
        byRoom.set(key, [...(byRoom.get(key) ?? []), p]);
      }
      let customers = 0;
      for (const [key, list] of byRoom) {
        customers += list.length;
        expect(list.length % 2, `room ${key} has ${list.length}`).toBe(0);
        for (const p of list) {
          const near = list.filter((q) => q !== p && Math.hypot(q.s - p.s, q.d - p.d) <= TOGETHER + 1e-9).length;
          expect(near, `room ${key}, the one at ${p.s.toFixed(1)}, ${p.d.toFixed(1)}`).toBeGreaterThanOrEqual(1);
        }
        // And they are paired for talk by where they are (`pairUp`: the nearest two first, so of four at one table two may be left to listen).
        const partner = pairUp(list.map((p) => ({ x: p.s, z: p.d, group: key })), TOGETHER);
        expect(partner.filter((q) => q >= 0).length, `room ${key}`).toBeGreaterThanOrEqual(2);
        expect(partner.filter((q) => q < 0).length, `room ${key}`).toBeLessThanOrEqual(list.length / 2);
      }
      // (Four before the downtown shrank: a smaller downtown has fewer rooms to sit in, and seed 6's has two customers at that hour.)
      expect(customers).toBeGreaterThanOrEqual(2);
    }, timeLimit(120_000));
  }
});
