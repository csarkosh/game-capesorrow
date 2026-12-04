import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coldStart } from "../../src/game/coldOpen/coldWorld.js";
import {
  FACE_ALONG, HALO, HOME_AIM, HOME_FALLBACKS, HOME_FAR, HOME_NEAR, HOME_RULES, HOUSE_RULES, PORCH_LIFT, PORCH_OUT, ROUTE_STRETCH, SIGHT_REACH, WINDOW_BELOW_EAVE, WINDOW_OUT, homeCandidates, homeFor, pickHome, pointAlong,
  type HomeCandidate,
} from "../../src/game/coldOpen/home.js";
import { eaveOf, sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { buildingSteps, stepGround } from "../../src/sim/town/steps/field.js";
import { houseEntry } from "../../src/sim/town/steps/entries.js";
import { buildingLevels, roofHeights, wallsOf } from "../../src/sim/town/steps/levels.js";
import type { Building } from "../../src/sim/town/types.js";
import { porchRoof, underPorchRoof } from "../../src/game/town/porchRoof.js";
import { arriveOut, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { bearingU } from "../../src/sim/town/bearings.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/**
 * Home's house: where no flat qualifies (`homeFlat.test.ts`), the house the walk heads to, its light, the way there; and the start that
 * faces along the way home, on the game's seed and two others.
 */

const SEEDS = [20261121, 1, 6];
/** The worlds of the 26 whose home is a house: no flat in plain sight within the reach stands far enough off for the zoom to push in. */
const HOUSE_SEEDS = [3, 10, 23];

/** Whether (x, z) is under a house's porch roof as it is drawn (`porchRoof.ts`). */
function underAPorch(seed: number, b: Building, x: number, z: number): boolean {
  const g = stepGround(seed);
  const lv = buildingLevels(g, b);
  const use = g.plan.uses[b.id];
  if (lv.onPiles || lv.xf === null || use === undefined || use.door === null) return false;
  const w = wallsOf(lv)[lv.frontAt]!;
  const p = houseEntry(g, b, w, lv.xf, use.door.s, lv.frontFloorY).porch;
  if (p === null) return false;
  const roof = porchRoof(b, p, roofHeights(b, lv).wallTop, lv.frontFloorY);
  return underPorchRoof(roof, (x - w.ax) * w.tx + (z - w.az) * w.tz, (x - w.ax) * w.nx + (z - w.az) * w.nz);
}

describe("home", () => {
  it("is an open house whose light is in sight within the reach, else in sight beyond it, else hidden in the old span; its light at its front door or an upper window", () => {
    for (const seed of HOUSE_SEEDS) {
      const ground = walkGround(seed);
      const home = homeFor(seed)!;
      expect(home, `seed ${seed}`).not.toBeNull();
      const b = planFor(seed).buildings[home.building]!;
      expect([b.kind, b.state]).toEqual(["house", "open"]);
      expect(home.kind, `seed ${seed}`).toBe("house");
      // A house is looked at where its light stands.
      expect(home.aim, `seed ${seed}`).toEqual(home.porch);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      const [length] = routeLengths(graphFor(mapDataFor(seed)), "foot", door.x, door.z, [home.porch]);
      const straight = Math.hypot(home.porch.x - door.x, home.porch.z - door.z);
      // The rule that chose it holds of it: in sight and within the reach in a straight line; in sight and beyond it; or hidden, in the
      // old span along the streets or one of the nearer spans.
      expect(HOUSE_RULES, `seed ${seed}`).toContain(home.rule);
      expect(home.seen, `seed ${seed}`).toBe(home.rule !== "hidden");
      if (home.rule === "within") expect(straight, `seed ${seed}`).toBeLessThanOrEqual(SIGHT_REACH);
      else if (home.rule === "beyond") expect(straight, `seed ${seed}`).toBeGreaterThan(SIGHT_REACH);
      // A light in sight has an honest way to it: no longer along the streets than `ROUTE_STRETCH` times its straight distance.
      if (home.rule !== "hidden") expect(length!, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
      else {
        const spans = [[HOME_NEAR, HOME_FAR] as const, ...HOME_FALLBACKS];
        expect(spans.some(([near, far]) => length! >= near && length! <= far), `seed ${seed}: ${length} m`).toBe(true);
      }
      // The light stands at the house's front, over the floor there: at the porch, or under the eave at an upper window. In the open
      // `PORCH_LIFT` over the floor; under a porch's roof (seed 3's) no higher (the rule under a roof is held on every porch light of 25
      // seeds in `steppedGround.test.ts`).
      const out = home.light === "porch" ? PORCH_OUT : WINDOW_OUT;
      if (home.light === "porch") {
        const lift = footGround(seed).heightAt(home.porch.x, home.porch.z) + PORCH_LIFT;
        if (underAPorch(seed, b, home.porch.x, home.porch.z)) expect(home.porch.y, `seed ${seed}`).toBeLessThanOrEqual(lift + 1e-9);
        else expect(home.porch.y, `seed ${seed}`).toBeCloseTo(lift, 6);
      } else {
        expect(b.storeys, `seed ${seed}`).toBeGreaterThanOrEqual(2);
        expect(home.porch.y).toBeCloseTo(eaveOf(b, siteFor(seed).anchor, ground) - WINDOW_BELOW_EAVE, 6);
      }
      // Just behind the light is the house; the light itself is out in front of its wall.
      const inside = (x: number, z: number): boolean => {
        const { anchor } = siteFor(seed);
        const u = bearingU(b.bearing);
        const dx = x - (anchor.x + b.centre.x);
        const dz = z - (anchor.z + b.centre.z);
        return Math.abs(dx * u.x + dz * u.z) <= b.halfAlong && Math.abs(dx * u.z - dz * u.x) <= b.halfAcross;
      };
      // (Or the porch it was closed in to: then the light stands out in front of that.)
      const closed = buildingSteps(stepGround(seed), b).bars.filter((q) => q.radius === HULL_RADIUS);
      const inPorch = (x: number, z: number): boolean => closed.some((q) => Math.abs((x - q.cx) * q.ux + (z - q.cz) * q.uz) <= q.hu && Math.abs((x - q.cx) * q.uz - (z - q.cz) * q.ux) <= q.hv);
      expect(inside(home.porch.x, home.porch.z) || inPorch(home.porch.x, home.porch.z)).toBe(false);
      const bx = home.porch.x - home.front.x * (out + 0.5);
      const bz = home.porch.z - home.front.z * (out + 0.5);
      expect(inside(bx, bz) || inPorch(bx, bz)).toBe(true);
      // The route goes from the door to the light.
      expect(home.route.pts[0]).toBeCloseTo(door.x, 6);
      expect(home.route.pts[1]).toBeCloseTo(door.z, 6);
      expect(home.route.pts[home.route.pts.length - 2]).toBeCloseTo(home.porch.x, 6);
      expect(home.route.pts[home.route.pts.length - 1]).toBeCloseTo(home.porch.z, 6);
    }
  }, timeLimit(240_000));

  it("is the furthest in a straight line whose light is in sight within the reach; else the nearest in sight beyond it; else a hidden one in the old span; else none", () => {
    expect(SIGHT_REACH).toBe(260);
    expect(ROUTE_STRETCH).toBe(1.6);
    // The fallbacks, in their order, after a flat in sight (`pickFlat`).
    expect(HOUSE_RULES).toEqual(["within", "beyond", "hidden"]);
    expect(HOME_RULES).toEqual(["flat", "within", "beyond", "hidden"]);
    // The old span and its aim, read now only by the hidden fallback.
    expect([HOME_NEAR, HOME_FAR, HOME_AIM]).toEqual([300, 700, 500]);
    expect(HOME_FALLBACKS).toEqual([[180, 420], [120, 600]]);
    const c = (straight: number, seen: boolean, length = straight): HomeCandidate => ({ length, straight, seen });
    // In sight within the reach: the furthest in a straight line, the reach itself included.
    expect(pickHome([c(120, true), c(241, true), c(200, true)])).toEqual({ index: 1, rule: "within" });
    expect(pickHome([c(200, true), c(260, true)])).toEqual({ index: 1, rule: "within" });
    // Before any in sight beyond the reach and any hidden one, however near.
    expect(pickHome([c(360, true), c(500, false), c(150, true)])).toEqual({ index: 2, rule: "within" });
    expect(pickHome([c(500, false), c(90, true)])).toEqual({ index: 1, rule: "within" });
    // The way's length does not steer it, within its bound: a longer way to the furthest still wins.
    expect(pickHome([c(230, true, 240), c(240, true, 380)])).toEqual({ index: 1, rule: "within" });
    // A light across a long way round does not qualify: a slightly nearer one with a straight way is taken; the bound itself qualifies.
    expect(pickHome([c(250, true, 1300), c(240, true, 250)])).toEqual({ index: 1, rule: "within" });
    expect(pickHome([c(250, true, 400), c(240, true, 250)])).toEqual({ index: 0, rule: "within" });
    expect(pickHome([c(250, true, 400.1), c(240, true, 250)])).toEqual({ index: 1, rule: "within" });
    // Ties in a straight line go to the shorter way, then to the first house.
    expect(pickHome([c(200, true, 320), c(200, true, 250), c(200, true, 250)])).toEqual({ index: 1, rule: "within" });
    // None in sight within the reach: the nearest in sight beyond it, however far, before any hidden one.
    expect(pickHome([c(500, false), c(900, true), c(380, true)])).toEqual({ index: 2, rule: "beyond" });
    expect(pickHome([c(500, false), c(1200, true)])).toEqual({ index: 1, rule: "beyond" });
    expect(pickHome([c(261, true, 410), c(261, true, 400)])).toEqual({ index: 1, rule: "beyond" });
    // The same bound beyond the reach: the nearest with an honest way.
    expect(pickHome([c(300, true, 900), c(400, true, 420)])).toEqual({ index: 1, rule: "beyond" });
    // In sight within the reach only by a long way round: the fallback beyond the reach.
    expect(pickHome([c(250, true, 1300), c(400, true, 420)])).toEqual({ index: 1, rule: "beyond" });
    // No light in sight with an honest way: a hidden one.
    expect(pickHome([c(250, true, 1300), c(300, true, 900), c(500, false)])).toEqual({ index: 2, rule: "hidden" });
    // None in sight: a hidden one in the old span, nearest 500 m along the streets and most nearly straight; then the nearer spans.
    expect(pickHome([c(500, false), c(250, false)])).toEqual({ index: 0, rule: "hidden" });
    expect(pickHome([c(320, false), c(480, false), c(690, false)])).toEqual({ index: 1, rule: "hidden" });
    expect(pickHome([c(300, false, 520), c(560, false)])).toEqual({ index: 1, rule: "hidden" });
    expect(pickHome([c(150, false, 250)])).toEqual({ index: 0, rule: "hidden" });
    // Nothing in sight, and nothing hidden in any span: no home.
    expect(pickHome([c(90, false), c(900, false)])).toBeNull();
    // Lights in sight only the long way about, and no hidden house: no home (a seen house is never the hidden fallback's).
    expect(pickHome([c(250, true, 1300), c(300, true, 900)])).toBeNull();
    expect(pickHome([])).toBeNull();
  });

  it("chooses a house in sight from the start within the reach where the town has one (seed 17), though a flat is home there", () => {
    // The estuary towns of the game's seeds hide every house from the bar's door: seed 17's house in sight is 248 m off. Its home is a
    // flat in sight (the nearest that qualifies 150 m off or more), which comes first; the house rules would choose this one.
    const seed = 17;
    expect(homeFor(seed)!.rule).toBe("flat");
    const houses = homeCandidates(seed)!;
    const pick = pickHome(houses)!;
    expect(pick.rule).toBe("within");
    const h = houses[pick.index]!;
    expect(h.seen).toBe(true);
    const door = arriveOut(roomOf(seed, 1) as InsideRoom);
    expect(Math.round(h.straight)).toBe(248);
    expect(Math.hypot(h.light.x - door.x, h.light.z - door.z)).toBeLessThanOrEqual(SIGHT_REACH);
    // From the door or the middle of the street beside it, to the lamp or its glow over it.
    const mid = snapTo(graphFor(mapDataFor(seed)), "foot", door.x, door.z)!;
    const foot = footGround(seed);
    const sky = townSkyline(seed, walkGround(seed));
    const clear = [door, mid].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, foot.heightAt(e.x, e.z) + 1.6, e.z, h.light.x, h.light.y + up, h.light.z)));
    expect(clear).toBe(true);
  }, timeLimit(120_000));
});

describe("the houses weighed", () => {
  it("are measured to the light as it would stand, its way along the streets and its straight line both: the porch, or an upper window", () => {
    // Seeds 6 and 22 have houses whose porch is hidden and an upper window in sight, so some of their houses' lights stand at a window.
    for (const seed of [6, 22]) {
      const all = homeCandidates(seed)!;
      expect(all.some((h) => h.at === "window"), `seed ${seed}`).toBe(true);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      const lengths = routeLengths(graphFor(mapDataFor(seed)), "foot", door.x, door.z, all.map((h) => h.light));
      all.forEach((h, k) => {
        expect(h.length, `seed ${seed}, house #${h.building}`).toBeCloseTo(lengths[k] as number, 6);
        expect(h.straight, `seed ${seed}, house #${h.building}`).toBeCloseTo(Math.hypot(h.light.x - door.x, h.light.z - door.z), 6);
      });
    }
  }, timeLimit(240_000));
});

describe("the house rules on seeds 3 and 7", () => {
  it("choose no light in sight across a long way about: seed 3 falls back to a hidden one, seed 7 to a nearer light with an honest way", () => {
    // Seed 3's furthest light in sight within the reach is 251 m off and 665 m along the streets (across the river), and no light in sight,
    // within the reach or beyond it, has an honest way: it falls back to a hidden one, and it is home (no flat qualifies there). Seed 7's
    // is 223 m off and 363 m along; a light 219 m off with a way of 346 m is chosen instead (home there is a flat, which comes first).
    const pinned: Record<number, { rule: string; straight: number; along: number }> = {
      3: { rule: "hidden", straight: 463, along: 500 },
      7: { rule: "within", straight: 219, along: 346 },
    };
    for (const seed of [3, 7]) {
      const houses = homeCandidates(seed)!;
      const pick = pickHome(houses)!;
      const h = houses[pick.index]!;
      expect({ rule: pick.rule, straight: Math.round(h.straight), along: Math.round(h.length) }, `seed ${seed}`).toEqual(pinned[seed]);
      if (h.seen) expect(h.length, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * h.straight);
    }
    expect(homeFor(3)!.building).toBe(homeCandidates(3)![pickHome(homeCandidates(3)!)!.index]!.building);
    expect(homeFor(7)!.rule).toBe("flat");
  }, timeLimit(240_000));
});

describe("the start", () => {
  it("is at the bar's door, facing along the route home: toward its point 25 m on", () => {
    for (const seed of SEEDS) {
      const home = homeFor(seed)!;
      const start = coldStart(seed);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      expect(Math.hypot(start.x - door.x, start.z - door.z)).toBeLessThan(0.01);
      const p = pointAlong(home.route.pts, FACE_ALONG);
      const fx = Math.sin(start.yaw);
      const fz = Math.cos(start.yaw);
      const l = Math.hypot(p.x - start.x, p.z - start.z);
      expect((fx * (p.x - start.x) + fz * (p.z - start.z)) / l, `seed ${seed}`).toBeCloseTo(1, 9);
    }
  }, timeLimit(240_000));

  it("finds the point a distance along a route, or its end", () => {
    const pts = [0, 0, 10, 0, 10, 20];
    expect(pointAlong(pts, 5)).toEqual({ x: 5, z: 0 });
    expect(pointAlong(pts, 15)).toEqual({ x: 10, z: 5 });
    expect(pointAlong(pts, 100)).toEqual({ x: 10, z: 20 });
  });
});
