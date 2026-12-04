import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { LINE_AT, ZOOM, barExitStop, openingZoom } from "../../src/game/coldOpen/barExit.js";
import { coldOpening } from "../../src/game/coldOpen/coldWorld.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import {
  FLAT_KINDS, FLAT_LENS_MOST, HOUSE_RULES, PLAIN_SHARE, ROUTE_STRETCH, SIGHT_OUT, SIGHT_REACH, chooseFrom, flatCandidates, homeCandidates, homeFor, pickFlat, pickHome,
  type FlatCandidate, type HomeCandidate,
} from "../../src/game/coldOpen/home.js";
import { eaveOf, sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { arriveOut, insideRooms } from "../../src/sim/inside/rooms.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { stepGround } from "../../src/sim/town/steps/field.js";
import { buildingLevels, wallsOf } from "../../src/sim/town/steps/levels.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * Home in the estuary town: the nearest flat in sight. Of the apartment buildings, boarding houses and hotels (not the places every town
 * has), the nearest to the bar's door whose building is in plain sight from it, within `SIGHT_REACH`, with an honest way along the streets,
 * and far enough off that the opening's zoom on it is a push in; where none is, home is chosen as before. Over the 28 worlds the tests
 * name (`ALL_SEEDS`: the four game seeds and 1 to 24).
 */

/**
 * The worlds of the 28 with no flat that qualifies, whose home is chosen as before (a hidden house 421 to 463 m off): their flats in
 * plain sight within the reach stand too near the bar for the zoom to push in (on seed 10 at 53 m, on 3 at 46 m, on 23 at 14 m).
 */
const NO_FLAT = [3, 10, 23];

/** The bar's door, the eyes the sight test looks from (the door, and the street's middle beside it), and the town's skyline. */
function eyesOf(seed: number) {
  const bar = insideRooms(seed).find((r) => r.name === "bar")!;
  const door = arriveOut(bar);
  const foot = footGround(seed);
  const g = graphFor(mapDataFor(seed));
  const mid = snapTo(g, "foot", door.x, door.z);
  const eyes = [door, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: foot.heightAt(e.x, e.z) + 1.6, z: e.z }));
  return { door, eyes, g, sky: townSkyline(seed, walkGround(seed)) };
}

/** Whether a building is in plain sight from the eyes, checked here point by point: half or more of the points over a wall turned to an eye, `SIGHT_OUT` out of it, between its floor and its eave, are clear. */
function plainlySeen(seed: number, id: number): boolean {
  const { eyes, sky } = eyesOf(seed);
  const g = stepGround(seed);
  const b = g.plan.buildings[id]!;
  const lv = buildingLevels(g, b);
  const eave = eaveOf(b, siteFor(seed).anchor, walkGround(seed));
  for (const w of wallsOf(lv)) {
    const mx = w.ax + w.tx * (w.length / 2);
    const mz = w.az + w.tz * (w.length / 2);
    const facing = eyes.filter((e) => (e.x - mx) * w.nx + (e.z - mz) * w.nz > 0);
    if (facing.length === 0) continue;
    let n = 0;
    let clear = 0;
    for (const s of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      for (const h of [0.25, 0.5, 0.75, 0.95]) {
        n++;
        const x = w.ax + w.tx * w.length * s + w.nx * SIGHT_OUT;
        const z = w.az + w.tz * w.length * s + w.nz * SIGHT_OUT;
        const y = lv.floorY + (eave - lv.floorY) * h;
        if (facing.some((e) => !sightBlocked(sky, e.x, e.y, e.z, x, y, z))) clear++;
      }
    }
    if (clear >= PLAIN_SHARE * n) return true;
  }
  return false;
}

/** The places every town has: none of them is home. */
function placeIds(seed: number): number[] {
  const p = planFor(seed).places;
  return [p.office.building, p.lodging.building, p.bar.building, p.cafe.building, p.restaurant.building];
}

/** The opening's zoom on a world, as the scene plays it (its lens), from its stop to its aim. */
function zoomOf(seed: number) {
  const { door, aim } = coldOpening(seed)!;
  const stop = barExitStop(door, aim).pos;
  const marks = (HER_LINES[0]?.marks ?? []).map((m) => LINE_AT + m);
  return { stop, aim, zoom: openingZoom(marks, stop, aim, 20) };
}

describe("home in the estuary town", () => {
  it("is the nearest flat in plain sight from the bar's door, within the reach, with an honest way, not one of the places, on every world but those with none", () => {
    const fell: number[] = [];
    const lines: string[] = [];
    for (const seed of ALL_SEEDS) {
      const home = homeFor(seed)!;
      expect(home, `seed ${seed}`).not.toBeNull();
      const { door: from, g: graph } = eyesOf(seed);
      const flat = flatCandidates(seed)!.find((f) => f.building === home.building);
      const { zoom } = zoomOf(seed);
      const [way] = routeLengths(graph, "foot", from.x, from.z, [home.porch]);
      lines.push(
        `| ${seed} | ${home.rule} | ${planFor(seed).buildings[home.building]!.kind} #${home.building} | ${Math.hypot(home.porch.x - from.x, home.porch.z - from.z).toFixed(0)} m | ${way!.toFixed(0)} m | ${zoom.lens.toFixed(2)} | ${flat === undefined ? "" : `${(flat.share * 100).toFixed(0)} %, ${flat.facing.toFixed(2)}`} |`,
      );
      if (home.rule !== "flat") {
        fell.push(seed);
        continue;
      }
      const b = planFor(seed).buildings[home.building]!;
      expect(FLAT_KINDS, `seed ${seed}`).toContain(b.kind);
      expect(b.state, `seed ${seed}`).toBe("open");
      expect(placeIds(seed), `seed ${seed}`).not.toContain(b.id);
      expect(home.kind, `seed ${seed}`).toBe("flat");
      expect(home.seen, `seed ${seed}`).toBe(true);
      expect(plainlySeen(seed, b.id), `seed ${seed}`).toBe(true);
      const { door, g } = eyesOf(seed);
      const straight = Math.hypot(home.porch.x - door.x, home.porch.z - door.z);
      const [along] = routeLengths(g, "foot", door.x, door.z, [home.porch]);
      expect(straight, `seed ${seed}`).toBeLessThanOrEqual(SIGHT_REACH);
      expect(along!, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
      // The nearest of those that qualify: no flat nearer to the door is in plain sight with an honest way and far enough for a push in.
      for (const f of flatCandidates(seed)!) {
        if (f.building === b.id || !(f.straight < straight)) continue;
        const ok = f.seen && f.length <= ROUTE_STRETCH * f.straight && f.lens <= FLAT_LENS_MOST && !placeIds(seed).includes(f.building);
        expect(ok, `seed ${seed}: flat #${f.building} at ${f.straight.toFixed(0)} m is nearer`).toBe(false);
      }
    }
    // `HOME_FLAT_TABLE=<file>` writes each world's line: the rule, the building, its door's straight distance and way, the zoom's lens, and its best wall's share in sight and how far that wall is turned to her (a cosine).
    if (process.env.HOME_FLAT_TABLE) writeFileSync(process.env.HOME_FLAT_TABLE, `| Seed | Rule | Home | Straight | Along the streets | Lens | Wall in sight, turned |\n|---|---|---|---|---|---|---|\n${lines.join("\n")}\n`);
    expect(fell).toEqual(NO_FLAT);
  }, timeLimit(900_000));

  it("is pushed in on by the opening's zoom, its lens a real push in, with the whole building in the frame", () => {
    let flats = 0;
    for (const seed of ALL_SEEDS) {
      const home = homeFor(seed)!;
      if (home.rule !== "flat") continue;
      flats++;
      const { stop, aim, zoom } = zoomOf(seed);
      // Looked at: the building's middle, at half its height.
      expect(aim, `seed ${seed}`).toEqual(home.aim);
      expect(coldOpening(seed)!.framed, `seed ${seed}`).toBe(true);
      expect(zoom.lens, `seed ${seed}`).toBeLessThan(0.8);
      expect(zoom.lens, `seed ${seed}`).toBeLessThanOrEqual(FLAT_LENS_MOST + 1e-9);
      expect(zoom.lens, `seed ${seed}`).toBeGreaterThanOrEqual(ZOOM.lens);
      expect(zoom.lens, `seed ${seed}`).toBeLessThan(GAME_FOV);
      // Every corner of the building, at its foot and its eave, inside the lens's frame looking at the aim (a 16:9 screen).
      const g = stepGround(seed);
      const b = g.plan.buildings[home.building]!;
      const lv = buildingLevels(g, b);
      const eave = eaveOf(b, siteFor(seed).anchor, walkGround(seed));
      const eye = { x: stop.x, y: coldOpening(seed)!.door.y + 1.6, z: stop.z };
      const fx = aim.x - eye.x;
      const fy = aim.y! - eye.y;
      const fz = aim.z - eye.z;
      const fl = Math.hypot(fx, fy, fz);
      const f = { x: fx / fl, y: fy / fl, z: fz / fl };
      const rl = Math.hypot(f.z, f.x);
      const r = { x: f.z / rl, y: 0, z: -f.x / rl };
      const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
      const half = Math.tan(zoom.lens / 2);
      for (const su of [-1, 1]) {
        for (const sv of [-1, 1]) {
          const [cx, cz] = lv.corner(su, sv);
          for (const y of [lv.baseY, eave]) {
            const d = { x: cx - eye.x, y: y - eye.y, z: cz - eye.z };
            const depth = d.x * f.x + d.y * f.y + d.z * f.z;
            expect(depth, `seed ${seed}`).toBeGreaterThan(0);
            expect(Math.abs((d.x * u.x + d.y * u.y + d.z * u.z) / depth), `seed ${seed}: up`).toBeLessThan(half);
            expect(Math.abs((d.x * r.x + d.y * r.y + d.z * r.z) / depth), `seed ${seed}: across`).toBeLessThan(half * (16 / 9));
          }
        }
      }
    }
    expect(flats).toBe(ALL_SEEDS.length - NO_FLAT.length);
  }, timeLimit(900_000));

  it("is walked to at its street door, the route ending at it", () => {
    let flats = 0;
    for (const seed of ALL_SEEDS) {
      const home = homeFor(seed)!;
      if (home.rule !== "flat") continue;
      flats++;
      expect(home.light, `seed ${seed}`).toBe("door");
      const end = home.route.pts.slice(-2);
      expect(Math.hypot(end[0]! - home.porch.x, end[1]! - home.porch.z), `seed ${seed}`).toBeLessThan(1e-9);
      // At one of the building's own street doors, on its front: out of its front wall (a metre, or a metre past a porch's deck), inside its ends.
      const g = stepGround(seed);
      const b = g.plan.buildings[home.building]!;
      const lv = buildingLevels(g, b);
      const w = wallsOf(lv)[lv.frontAt]!;
      const s = (home.porch.x - w.ax) * w.tx + (home.porch.z - w.az) * w.tz;
      const o = (home.porch.x - w.ax) * w.nx + (home.porch.z - w.az) * w.nz;
      expect(s, `seed ${seed}`).toBeGreaterThan(0);
      expect(s, `seed ${seed}`).toBeLessThan(w.length);
      expect(o, `seed ${seed}`).toBeGreaterThan(0);
      expect(o, `seed ${seed}`).toBeLessThan(3.5);
    }
    expect(flats).toBe(ALL_SEEDS.length - NO_FLAT.length);
  }, timeLimit(900_000));

  it("on the worlds with no flat that qualifies, is chosen as before: a house, by the house rules", () => {
    for (const seed of NO_FLAT) {
      const home = homeFor(seed)!;
      expect(home.kind, `seed ${seed}`).toBe("house");
      expect(HOUSE_RULES, `seed ${seed}`).toContain(home.rule);
      expect(planFor(seed).buildings[home.building]!.kind, `seed ${seed}`).toBe("house");
      const picked = pickHome(homeCandidates(seed)!)!;
      expect(homeCandidates(seed)![picked.index]!.building, `seed ${seed}`).toBe(home.building);
      expect(pickFlat(flatCandidates(seed)!), `seed ${seed}`).toBe(-1);
      // Its flats in sight are all too near the bar for a push in.
      for (const f of flatCandidates(seed)!) if (f.seen && f.straight <= SIGHT_REACH) expect(f.lens, `seed ${seed}, flat #${f.building}`).toBeGreaterThan(FLAT_LENS_MOST);
    }
  }, timeLimit(600_000));
});

describe("the flat's choice, on made candidates", () => {
  const flat = (o: Partial<FlatCandidate>): FlatCandidate => ({ straight: 120, length: 140, seen: true, lens: ZOOM.lens, ...o });
  const house = (o: Partial<HomeCandidate>): HomeCandidate => ({ straight: 200, length: 230, seen: true, ...o });

  it("chooses the nearest that qualifies: in sight, within the reach, an honest way, a push in; ties to the shorter way, then the first", () => {
    expect(pickFlat([flat({ straight: 200 }), flat({ straight: 90 }), flat({ straight: 150 })])).toBe(1);
    // Hidden; beyond the reach; the long way about; too near for a push in: none of them.
    expect(pickFlat([flat({ straight: 60, seen: false }), flat({ straight: 270, length: 280 }), flat({ straight: 70, length: 70 * ROUTE_STRETCH + 1 }), flat({ straight: 30, length: 40, lens: FLAT_LENS_MOST + 0.01 }), flat({ straight: 100 })])).toBe(4);
    expect(pickFlat([flat({ straight: 100, length: 130 }), flat({ straight: 100, length: 120 }), flat({ straight: 100, length: 120 })])).toBe(1);
    expect(pickFlat([])).toBe(-1);
  });

  it("falls back to the house rules where no flat qualifies, and chooses the flat over any house where one does", () => {
    const houses = [house({ straight: 300, length: 320 }), house({ straight: 240, length: 260 })];
    const none = [flat({ seen: false }), flat({ straight: 30, length: 40, lens: 0.9 }), flat({ straight: 300, length: 310 })];
    expect(chooseFrom(none, houses)).toEqual({ kind: "house", index: 1, rule: "within" });
    expect(chooseFrom([], houses)).toEqual({ kind: "house", index: 1, rule: "within" });
    expect(chooseFrom([...none, flat({ straight: 110 })], houses)).toEqual({ kind: "flat", index: 3, rule: "flat" });
    expect(chooseFrom(none, [])).toBeNull();
  });
});
