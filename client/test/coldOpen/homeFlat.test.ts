import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { SPRINT_SPEED, WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { LINE_AT, ZOOM, barExitStop, openingZoom } from "../../src/game/coldOpen/barExit.js";
import { coldOpening } from "../../src/game/coldOpen/coldWorld.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import {
  FLAT_KINDS, FLAT_LEAST, FLAT_LENS_MOST, HOUSE_RULES, PLAIN_SHARE, ROUTE_STRETCH, SIGHT_OUT, SIGHT_REACH, chooseFrom, flatCandidates, homeCandidates, homeFor, pickFlat, pickHome,
  type FlatCandidate, type FlatWeighed, type HomeCandidate,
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
import { VISITS } from "../../src/game/coldOpen/visits.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * Home in the estuary town: a flat in sight, further from the bar. Of the apartment buildings, boarding houses and hotels (not the places
 * every town has) that qualify (the building in plain sight from the bar's door, within `SIGHT_REACH`, with an honest way along the streets,
 * and far enough off that the opening's zoom on it is a push in), the nearest at least `FLAT_LEAST` (150 m) from the door; where none stands
 * that far, the farthest; where none qualifies, home is chosen as before. Over the 26 worlds the tests name (`ALL_SEEDS`: the four game
 * seeds and 1 to 24).
 */

/**
 * The worlds of the 26 with no flat that qualifies, whose home is chosen as before (a hidden house 421 to 463 m off): their flats in
 * plain sight within the reach stand too near the bar for the zoom to push in (on seed 10 at 53 m, on 3 at 46 m, on 23 at 14 m).
 */
const NO_FLAT = [3, 10, 23];

/** The worlds of the 26 with a flat that qualifies 150 to 260 m from the bar's door, whose home stands in that band. */
const BANDED: readonly number[] = [20261121, 4, 5, 8, 9, 11, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24];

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
  it("is the nearest flat that qualifies at least 150 m from the bar's door, else the farthest within the reach, never one of the places, on every world but those with none", () => {
    const fell: number[] = [];
    const banded: number[] = [];
    const lines: string[] = [];
    type Row = { seed: number; home: ReturnType<typeof homeFor>; straight: number; ok: FlatWeighed[]; band: FlatWeighed[] };
    const rows: Row[] = [];
    for (const seed of ALL_SEEDS) {
      const home = homeFor(seed)!;
      expect(home, `seed ${seed}`).not.toBeNull();
      const { door, g } = eyesOf(seed);
      const flats = flatCandidates(seed)!;
      // Those that qualify, checked here: in plain sight, within the reach, an honest way, a push in, not one of the places.
      const ok = flats.filter((f) => f.seen && f.straight <= SIGHT_REACH && f.length <= ROUTE_STRETCH * f.straight && f.lens <= FLAT_LENS_MOST && !placeIds(seed).includes(f.building));
      const band = ok.filter((f) => f.straight >= FLAT_LEAST);
      const nearest = [...ok].sort((p, q) => p.straight - q.straight)[0];
      const flat = flats.find((f) => f.building === home.building);
      const { zoom } = zoomOf(seed);
      const straight = Math.hypot(home.porch.x - door.x, home.porch.z - door.z);
      const [along] = routeLengths(g, "foot", door.x, door.z, [home.porch]);
      const walked = home.route.length;
      const kindOf = (id: number): string => `${planFor(seed).buildings[id]!.kind} #${id}`;
      lines.push(
        `| ${seed} | ${band.length} | ${nearest === undefined ? "none" : `${kindOf(nearest.building)}, ${nearest.straight.toFixed(0)} m, ${nearest.length.toFixed(0)} m`} | ${home.rule} | ${kindOf(home.building)} | ${straight.toFixed(0)} m | ${along!.toFixed(0)} m | ${walked.toFixed(0)} m | ${zoom.lens.toFixed(3)} | ${flat === undefined ? "" : `${(flat.share * 100).toFixed(0)} %, ${flat.facing.toFixed(2)}`} | ${(walked / WALK_SPEED).toFixed(0)} s, ${(walked / SPRINT_SPEED).toFixed(0)} s |`,
      );
      rows.push({ seed, home, straight, ok, band });
    }
    // `HOME_FLAT_TABLE=<file>` writes each world's line: how many flats qualify in the band, the nearest that qualifies at all (what home was when the nearest was taken), and home: its rule, building, its door's straight distance, its way along the streets as measured and as walked, the zoom's lens, its best wall's share in sight and how far that wall is turned to her (a cosine), and how long the walk takes at a walk and at a sprint.
    if (process.env.HOME_FLAT_TABLE) {
      const head = "| Seed | In the band | Nearest that qualifies | Rule | Home | Straight | Along the streets | Walked | Lens | Wall in sight, turned | Walk, sprint |\n|---|---|---|---|---|---|---|---|---|---|---|\n";
      writeFileSync(process.env.HOME_FLAT_TABLE, `${head}${lines.join("\n")}\n`);
    }
    for (const { seed, home, straight, ok, band } of rows) {
      if (home!.rule !== "flat") {
        fell.push(seed);
        expect(ok, `seed ${seed}`).toEqual([]);
        continue;
      }
      const b = planFor(seed).buildings[home!.building]!;
      expect(FLAT_KINDS, `seed ${seed}`).toContain(b.kind);
      expect(b.state, `seed ${seed}`).toBe("open");
      expect(placeIds(seed), `seed ${seed}`).not.toContain(b.id);
      expect(home!.kind, `seed ${seed}`).toBe("flat");
      expect(home!.seen, `seed ${seed}`).toBe(true);
      expect(plainlySeen(seed, b.id), `seed ${seed}`).toBe(true);
      const mine = ok.find((f) => f.building === b.id);
      expect(mine, `seed ${seed}: home qualifies`).toBeDefined();
      // Never over the reach.
      expect(straight, `seed ${seed}`).toBeLessThanOrEqual(SIGHT_REACH);
      if (band.length > 0) {
        // A flat qualifies at 150 to 260 m: home is at least 150 m off, the nearest of those.
        banded.push(seed);
        expect(straight, `seed ${seed}`).toBeGreaterThanOrEqual(FLAT_LEAST - 1e-9);
        for (const f of band) expect(f.straight, `seed ${seed}: flat #${f.building} in the band is nearer`).toBeGreaterThanOrEqual(mine!.straight);
      } else {
        // None in the band: the farthest that qualifies.
        for (const f of ok) expect(f.straight, `seed ${seed}: flat #${f.building} is farther`).toBeLessThanOrEqual(mine!.straight);
      }
    }
    expect(fell).toEqual(NO_FLAT);
    expect(banded).toEqual(BANDED);
  }, timeLimit(900_000));

  it("is walked to no sooner than the first visit comes, at a walk and at a sprint, where it stands 150 m off or more", () => {
    for (const seed of BANDED) {
      const home = homeFor(seed)!;
      expect(home.route.length / WALK_SPEED, `seed ${seed}`).toBeGreaterThan(VISITS[0]!.at);
      expect(home.route.length / SPRINT_SPEED, `seed ${seed}`).toBeGreaterThan(VISITS[0]!.at);
    }
  }, timeLimit(600_000));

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
      if (BANDED.includes(seed)) {
        // 150 m off or more, the push in is narrower: the lens that frames `ZOOM.frame` at its distance, under 0.3 rad.
        expect(zoom.lens, `seed ${seed}`).toBeCloseTo(2 * Math.atan(ZOOM.frame / 2 / Math.hypot(aim.x - stop.x, aim.z - stop.z)), 12);
        expect(zoom.lens, `seed ${seed}`).toBeLessThan(0.3);
      }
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

  it("chooses the nearest that qualifies at least 150 m off: in sight, within the reach, an honest way, a push in; ties to the shorter way, then the first", () => {
    expect(pickFlat([flat({ straight: 200 }), flat({ straight: 90 }), flat({ straight: 160 })])).toBe(2);
    expect(pickFlat([flat({ straight: 90 }), flat({ straight: FLAT_LEAST }), flat({ straight: 151 })])).toBe(1);
    // Hidden; beyond the reach; the long way about; too near for a push in: none of them.
    expect(pickFlat([flat({ straight: 160, seen: false }), flat({ straight: 270, length: 280 }), flat({ straight: 170, length: 170 * ROUTE_STRETCH + 1 }), flat({ straight: 30, length: 40, lens: FLAT_LENS_MOST + 0.01 }), flat({ straight: 200 })])).toBe(4);
    expect(pickFlat([flat({ straight: 180, length: 200 }), flat({ straight: 180, length: 190 }), flat({ straight: 180, length: 190 })])).toBe(1);
    expect(pickFlat([])).toBe(-1);
  });

  it("where none qualifies at 150 m or more, chooses the farthest that qualifies nearer; ties to the shorter way, then the first", () => {
    expect(pickFlat([flat({ straight: 90 }), flat({ straight: 140 }), flat({ straight: 60 })])).toBe(1);
    // One in the band that does not qualify (hidden, the long way about, beyond the reach) does not count.
    expect(pickFlat([flat({ straight: 90 }), flat({ straight: 200, seen: false }), flat({ straight: 180, length: 180 * ROUTE_STRETCH + 1 }), flat({ straight: 270, length: 280 }), flat({ straight: 120 })])).toBe(4);
    expect(pickFlat([flat({ straight: 120, length: 140 }), flat({ straight: 120, length: 130 }), flat({ straight: 120, length: 130 })])).toBe(1);
  });

  it("falls back to the house rules where no flat qualifies, and chooses the flat over any house where one does", () => {
    const houses = [house({ straight: 300, length: 320 }), house({ straight: 240, length: 260 })];
    const none = [flat({ seen: false }), flat({ straight: 30, length: 40, lens: 0.9 }), flat({ straight: 300, length: 310 })];
    expect(chooseFrom(none, houses)).toEqual({ kind: "house", index: 1, rule: "within" });
    expect(chooseFrom([], houses)).toEqual({ kind: "house", index: 1, rule: "within" });
    expect(chooseFrom([...none, flat({ straight: 110 })], houses)).toEqual({ kind: "flat", index: 3, rule: "flat" });
    expect(chooseFrom([...none, flat({ straight: 110 }), flat({ straight: 190 })], houses)).toEqual({ kind: "flat", index: 4, rule: "flat" });
    expect(chooseFrom(none, [])).toBeNull();
  });
});
