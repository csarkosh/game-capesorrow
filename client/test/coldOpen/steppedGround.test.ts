import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { createForest } from "@csarkosh/engine/sim/forest";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { directorTown, spotsOf } from "../../src/game/coldOpen/coldTown.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor } from "../../src/game/map/mapRoute.js";
import { COLD_RULES, coldSpawn, coldStart, createColdWorld } from "../../src/game/coldOpen/coldWorld.js";
import { LIGHT_HALF, PORCH_CEILING_CLEAR, PORCH_LIFT, homeCandidates, homeFor, measuringRoute } from "../../src/game/coldOpen/home.js";
import { buildingGeometry } from "../../src/game/town/buildingGeometry.js";
import { wat } from "../../src/game/town/buildingKit.js";
import { resetLedger } from "../../src/game/town/faceLedger.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { porchRoof, porchRoofCorners, porchRoofUnderside } from "../../src/game/town/porchRoof.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { arriveOut, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { houseEntry } from "../../src/sim/town/steps/entries.js";
import { buildingSteps, constrainSteps, stepGround, stepsNear } from "../../src/sim/town/steps/field.js";
import { townConstrain } from "../../src/sim/town/solid.js";
import { buildingLevels, roofHeights, wallsOf } from "../../src/sim/town/steps/levels.js";

/**
 * The cold open on the town's steps, porches, docks and public stairs: its walker stands on them and is held by their sides as play's is,
 * home's light hangs over the floor a person stands on and never inside a porch, its route comes up a porch's steps, the creature's
 * places are none of them, and the measuring hook's route goes round a car parked before the bar's door.
 */

const SEED = 20261121;
/**
 * The homes the walks come to: on the estuary towns all but seed 3's are flats (their street doors, come to past the cars parked at the
 * curb before four of them: seeds 20261121, 1, 6 and 24), and seed 3's a house under a porch's roof.
 */
const WALKED = [SEED, 1, 6, 3, 14, 20, 24, 4];

describe("the cold open's walker", () => {
  it("walks the ground play walks, with the steps on it, and is held by the same sides; the car's ground has none", () => {
    const world = createColdWorld(createForest(6), true);
    expect(COLD_RULES.constrain).toBe(WALK_RULES.constrain);
    expect(COLD_RULES.move).toBe(WALK_RULES.move);
    // On a house's porch the stepped ground stands over the car's: the walker's ground is the stepped one, the car's the plain one. (No bar of
    // the estuary towns opens on to a flight of steps: the bar's door is at the street's level on all 28 worlds the tests name.)
    const deck = homeCandidates(6)!.flatMap((h) => h.wayIn.slice(1)).find((q) => footGround(6).heightAt(q.x, q.z) - walkGround(6).heightAt(q.x, q.z) > 0.2)!;
    expect(deck).toBeDefined();
    expect(world.ground!.heightAt(deck.x, deck.z)).toBe(footGround(6).heightAt(deck.x, deck.z));
    expect(world.carGround.heightAt(deck.x, deck.z)).toBe(walkGround(6).heightAt(deck.x, deck.z));
    const bar = roomOf(6, 1) as InsideRoom;
    const door = arriveOut(bar);
    const foot = footGround(6).heightAt(door.x, door.z);
    expect(world.ground!.heightAt(door.x, door.z)).toBe(foot);
    // Spawned in the doorway, it comes to stand at the door's level, as one coming out of the bar in play does (`streetY`).
    const p = addPlayer(world, COLD_RULES) as Walker;
    const at = coldSpawn(6);
    expect(Math.hypot(p.pos.x - at.x, p.pos.z - at.z)).toBeLessThan(0.01);
    expect(Math.hypot(at.x - door.x, at.z - door.z)).toBeLessThan(0.5);
    for (let t = 0; t < 30; t++) tickPlayers(world, new Map([[p.id, { seq: t + 1, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
    // On the stepped ground in the doorway, never under it.
    expect(p.pos.y - PLAYER_HALF.y).toBeCloseTo(footGround(6).heightAt(at.x, at.z), 2);
    expect(p.pos.y - PLAYER_HALF.y).toBeGreaterThanOrEqual(bar.streetY - 0.01);
    expect(bar.streetY).toBeCloseTo(foot, 6);
    // Walked out the opening's two metres onto the sidewalk, it comes down to the street's level there, as one coming out in play does.
    for (let t = 0; t < 90; t++) tickPlayers(world, new Map([[p.id, { seq: 100 + t, moveX: 0, moveZ: 0.25, yaw: p.yaw, pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
    expect(Math.hypot(p.pos.x - at.x, p.pos.z - at.z)).toBeGreaterThan(1);
    expect(p.pos.y - PLAYER_HALF.y).toBeCloseTo(footGround(6).heightAt(p.pos.x, p.pos.z), 2);
    // Put on the porch's deck, a step and more over the car's ground (where the bar's doorway once was), it stands on the deck, never under it.
    p.pos = { x: deck.x, y: footGround(6).heightAt(deck.x, deck.z) + PLAYER_HALF.y, z: deck.z };
    p.vel = { x: 0, y: 0, z: 0 };
    for (let t = 0; t < 30; t++) tickPlayers(world, new Map([[p.id, { seq: 300 + t, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
    expect(p.pos.y - PLAYER_HALF.y).toBeCloseTo(footGround(6).heightAt(p.pos.x, p.pos.z), 2);
    expect(p.pos.y - PLAYER_HALF.y).toBeGreaterThan(walkGround(6).heightAt(p.pos.x, p.pos.z) + 0.2);
  }, timeLimit(120_000));

  for (const seed of WALKED) {
    it(`comes to home's door or light on seed ${seed} along the route from its point 30 m or more before the end, past a car at the curb or up a porch's steps where there is one`, () => {
      const world = createColdWorld(createForest(seed), true);
      const home = homeFor(seed)!;
      const pts = home.route.pts;
      const foot = footGround(seed);
      // The route's point at least 30 m before its end (a leg along a street may be a hundred metres).
      let k = pts.length - 2;
      let left = 0;
      while (k > 0 && left < 30) {
        left += Math.hypot((pts[k] as number) - (pts[k - 2] as number), (pts[k + 1] as number) - (pts[k - 1] as number));
        k -= 2;
      }
      const p = addPlayer(world, COLD_RULES) as Walker;
      p.pos = { x: pts[k] as number, y: foot.heightAt(pts[k] as number, pts[k + 1] as number) + PLAYER_HALF.y, z: pts[k + 1] as number };
      p.vel = { x: 0, y: 0, z: 0 };
      k += 2;
      for (let t = 0; t < 4000 && k < pts.length; t++) {
        const dx = (pts[k] as number) - p.pos.x;
        const dz = (pts[k + 1] as number) - p.pos.z;
        if (Math.hypot(dx, dz) < (k + 2 >= pts.length ? 0.3 : 0.8)) {
          k += 2;
          continue;
        }
        tickPlayers(world, new Map([[p.id, { seq: t + 1, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
      }
      expect(Math.hypot(p.pos.x - home.porch.x, p.pos.z - home.porch.z), `seed ${seed}`).toBeLessThan(0.35);
      expect(p.pos.y - PLAYER_HALF.y, `seed ${seed}`).toBeCloseTo(foot.heightAt(p.pos.x, p.pos.z), 1);
    }, timeLimit(120_000));
  }
});

describe("home's light on the steps", () => {
  it("hangs over the floor a person stands on, at least 0.2 m under a porch's roof wherever its core reaches, never in or beside a porch's end, nor in a rail", () => {
    let porches = 0;
    let closed = 0;
    let roofed = 0;
    for (const seed of [SEED, ...Array.from({ length: 24 }, (_, i) => i + 1)]) {
      const g = stepGround(seed);
      const foot = footGround(seed);
      for (const h of homeCandidates(seed) ?? []) {
        if (h.at !== "porch") continue;
        const b = g.plan.buildings[h.building]!;
        const label = `seed ${seed}, house #${b.id}`;
        const { x, y, z } = h.light;
        const floor = foot.heightAt(x, z);
        expect(y, label).toBeLessThanOrEqual(floor + PORCH_LIFT + 1e-9);
        // Out of everything its steps hold a walker off (a porch closed in, a rail), by more than its core's half.
        for (const q of buildingSteps(g, b).bars) {
          const u = Math.abs((x - q.cx) * q.ux + (z - q.cz) * q.uz) - q.hu;
          const v = Math.abs((x - q.cx) * q.uz - (z - q.cz) * q.ux) - q.hv;
          expect(Math.max(u, v), label).toBeGreaterThan(LIGHT_HALF);
        }
        const lv = buildingLevels(g, b);
        const use = g.plan.uses[b.id]!;
        const p = lv.onPiles || lv.xf === null || use.door === null ? null : houseEntry(g, b, wallsOf(lv)[lv.frontAt]!, lv.xf, use.door.s, lv.frontFloorY).porch;
        if (p !== null) {
          porches++;
          if (p.closed) closed++;
        }
        const w = wallsOf(lv)[lv.frontAt]!;
        const s = (x - w.ax) * w.tx + (z - w.az) * w.tz;
        const o = (x - w.ax) * w.nx + (z - w.az) * w.nz;
        // The roof as it is drawn (`porchRoof.ts`, which `buildingParts.ts` draws from: see the next test).
        const roof = p === null ? null : porchRoof(b, p, roofHeights(b, lv).wallTop, lv.frontFloorY);
        const near = roof !== null && s >= roof.s0 - LIGHT_HALF && s <= roof.s1 + LIGHT_HALF && o <= roof.out + LIGHT_HALF;
        if (!near) {
          // In the open: the lamp's height over the floor.
          expect(y, label).toBeCloseTo(floor + PORCH_LIFT, 9);
          continue;
        }
        roofed++;
        // Near a roof only over an open porch's deck, where it is stood under: never beside its end, nor at a porch closed in.
        expect(p!.closed, label).toBe(false);
        expect(s >= p!.s0 && s <= p!.s1 && o < p!.depth, label).toBe(true);
        // At least `PORCH_CEILING_CLEAR` under the boards wherever its core reaches (the sag in), and as high as that lets it.
        let low = Infinity;
        for (let i = -4; i <= 4; i++) {
          for (let j = -4; j <= 4; j++) {
            const cs = Math.max(roof!.s0, Math.min(roof!.s1, s + (LIGHT_HALF * i) / 4));
            const co = Math.max(0, Math.min(roof!.out, o + (LIGHT_HALF * j) / 4));
            low = Math.min(low, porchRoofUnderside(roof!, cs, co));
          }
        }
        expect(y, label).toBeCloseTo(Math.min(floor + PORCH_LIFT, low - PORCH_CEILING_CLEAR), 9);
        expect(y, label).toBeGreaterThan(floor + 1);
      }
    }
    // The towns have porches, open and closed in, at the lights weighed, and lights under their roofs.
    expect(porches).toBeGreaterThan(100);
    expect(closed).toBeGreaterThan(10);
    expect(roofed).toBeGreaterThan(100);
  }, timeLimit(240_000));

  it("reads the porch roof the drawing draws: its corners are the drawn roof's, and its underside never over the drawn boards", () => {
    // The light's half: a porch lamp's globe, a quarter of a metre across.
    expect(LIGHT_HALF).toBe(0.125);
    // A few porches of the game's seed, drawn as the town draws them.
    const g = townGround(SEED);
    const sg = stepGround(SEED);
    let drawn = 0;
    for (const b of g.plan.buildings) {
      if (b.kind !== "house" || drawn >= 6) continue;
      const lv = buildingLevels(sg, b);
      const use = sg.plan.uses[b.id];
      if (lv.onPiles || lv.xf === null || use === undefined || use.door === null) continue;
      const w = wallsOf(lv)[lv.frontAt]!;
      const p = houseEntry(sg, b, w, lv.xf, use.door.s, lv.frontFloorY).porch;
      if (p === null) continue;
      const roof = porchRoof(b, p, roofHeights(b, lv).wallTop, lv.frontFloorY);
      const out = new MeshBuilder();
      resetLedger();
      buildingGeometry(g, b, null, () => out, "full");
      const ps: [number, number, number][] = [];
      out.forEachPosition(0, (px, py, pz) => ps.push([px, py, pz]));
      // Each corner of the roof is a vertex the drawing laid.
      for (const [cs, cy, co] of porchRoofCorners(roof)) {
        const [cx, , cz] = wat(w, cs, cy, co);
        // (The mesh keeps its positions in single precision: a millimetre.)
        expect(ps.some((q) => Math.abs(q[0] - cx) < 1e-3 && Math.abs(q[1] - cy) < 1e-3 && Math.abs(q[2] - cz) < 1e-3), `house #${b.id}`).toBe(true);
      }
      // The underside meets the boards at their corners, and lies on or under both of the quad's cuts between them.
      for (const [cs, cy, co] of porchRoofCorners(roof)) expect(porchRoofUnderside(roof, cs, co)).toBeCloseTo(cy, 9);
      const [c0, c1, c2, c3] = porchRoofCorners(roof);
      const mid = (a: readonly number[], c: readonly number[]): number => ((a[1] as number) + (c[1] as number)) / 2;
      const sm = (roof.s0 + roof.s1) / 2;
      expect(porchRoofUnderside(roof, sm, roof.out / 2)).toBeCloseTo(Math.min(mid(c0!, c2!), mid(c1!, c3!)), 9);
      // The drawn sag is in it: the `s1` end at the front is the lowest corner.
      expect(Math.min(...porchRoofCorners(roof).map((c) => c[1]))).toBe(roof.top - 0.35 - roof.sag);
      drawn++;
    }
    expect(drawn).toBe(6);
  }, timeLimit(120_000));
});

describe("the creature's places", () => {
  it("are on none of the steps: the stepped ground is the walk's at every spot, and the foot of a public stair is left out", () => {
    // Seed 28's town has two of the streets' spots at the foot of a public stair (no town of the 28 worlds the other tests name has one).
    for (const seed of [SEED, 1, 6, 28]) {
      const walk = walkGround(seed);
      const foot = footGround(seed);
      const onSteps = (x: number, z: number): boolean => foot.heightAt(x, z) !== walk.heightAt(x, z);
      const { spots } = directorTown(seed, walk);
      let on = 0;
      for (let i = 0; i < spots.count; i++) if (onSteps(spots.x[i]!, spots.z[i]!)) on++;
      expect(spots.count, `seed ${seed}`).toBeGreaterThan(100);
      expect(on, `seed ${seed}`).toBe(0);
      // The streets' own spots, less those the steps stand on, in order.
      const all = spotsOf(graphFor(mapDataFor(seed)));
      let left = 0;
      for (let i = 0; i < all.count; i++) if (onSteps(all.x[i]!, all.z[i]!)) left++;
      expect(spots.count, `seed ${seed}`).toBe(all.count - left);
      // Those left out stand at the foot of a public stair, under a riser over the street: two on seed 28, none on the others.
      expect(left, `seed ${seed}`).toBe(seed === 28 ? 2 : 0);
      for (let i = 0; i < all.count; i++) if (onSteps(all.x[i]!, all.z[i]!)) expect(stepsNear(seed, all.x[i]!, all.z[i]!).stands.some((st) => st.kind === "public stair")).toBe(true);
    }
  }, timeLimit(120_000));
});

describe("the measuring hook's route", () => {
  /** Whether a hull standing at (x, z) is pushed by nothing a walker is held by. */
  const clearAt = (seed: number, x: number, z: number): boolean => {
    const foot = footGround(seed);
    const pos = { x, y: foot.heightAt(x, z) + PLAYER_HALF.y, z };
    const vel = { x: 0, y: 0, z: 0 };
    constrainSteps(seed, foot, pos, vel);
    townConstrain({ forest: { seed } }, pos, vel);
    return Math.hypot(pos.x - x, pos.z - z) < 1e-3;
  };
  const legClear = (seed: number, ax: number, az: number, bx: number, bz: number): boolean => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05));
    for (let k = 0; k <= n; k++) if (!clearAt(seed, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  };

  for (const seed of [SEED, 4, 6, 9, 24]) {
    it(`goes round the car parked before the bar's door on seed ${seed}, and the scene's own route, start and facing are as planned`, () => {
      const home = homeFor(seed)!;
      const planned = [...home.route.pts];
      const pts = measuringRoute(seed)!;
      // The planned first leg, from the bar's door straight to the street, is stood on by something (a car at the curb).
      expect(legClear(seed, planned[0]!, planned[1]!, planned[2]!, planned[3]!)).toBe(false);
      // The measuring route starts where the scene does and joins the planned route at its first street point, every leg before clear.
      expect(pts.slice(0, 2)).toEqual(planned.slice(0, 2));
      expect(pts.slice(-(planned.length - 2))).toEqual(planned.slice(2));
      const join = pts.length - (planned.length - 2);
      expect(join).toBeGreaterThan(2);
      for (let k = 2; k <= join; k += 2) expect(legClear(seed, pts[k - 2]!, pts[k - 1]!, pts[k]!, pts[k + 1]!), `leg to point ${k / 2}`).toBe(true);
      // A walker steered along it from its first point comes to the street.
      const world = createColdWorld(createForest(seed), true);
      const p = addPlayer(world, COLD_RULES) as Walker;
      let k = 2;
      for (let t = 0; t < 900 && k <= join; t++) {
        const dx = pts[k]! - p.pos.x;
        const dz = pts[k + 1]! - p.pos.z;
        if (Math.hypot(dx, dz) < 0.5) {
          k += 2;
          continue;
        }
        tickPlayers(world, new Map([[p.id, { seq: t + 1, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 } as InputCommand]]), COLD_RULES);
      }
      expect(k, `seed ${seed}`).toBeGreaterThan(join);
      // The scene's own: its route untouched, its start and facing as planned.
      expect(home.route.pts).toEqual(planned);
      expect(coldStart(seed)).toEqual(home.start);
      expect(home.start.x).toBe(planned[0]);
      expect(home.start.z).toBe(planned[1]);
    }, timeLimit(120_000));
  }

  it("is the planned route where its first leg is clear (seeds 1, 3 and 14)", () => {
    for (const seed of [1, 3, 14]) {
      const home = homeFor(seed)!;
      expect(legClear(seed, home.route.pts[0]!, home.route.pts[1]!, home.route.pts[2]!, home.route.pts[3]!), `seed ${seed}`).toBe(true);
      expect(measuringRoute(seed)).toEqual(home.route.pts);
    }
  }, timeLimit(120_000));
});
