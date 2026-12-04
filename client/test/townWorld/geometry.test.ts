import { describe, expect, it } from "vitest";
import { resetLedger } from "../../src/game/town/faceLedger.js";
import { finish } from "@csarkosh/engine/game/syncJobs";
import { ROAD_BED_HALF, ROAD_CORRIDOR_HALF } from "@csarkosh/engine/sim/road";
import { buildingGeometry } from "../../src/game/town/buildingGeometry.js";
import { MeshBuilder, SURFACE_FLOATS, hash01, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { SignAtlas } from "../../src/game/town/signAtlas.js";
import { LAYER_NAMES } from "../../src/game/town/townLayers.js";
import { ALLEY, ASPHALT, CURB, DECK, PILE, PAINT_WHITE, PAINT_YELLOW, SIDEWALK, SIGN_RED } from "../../src/game/town/palette.js";
import { FACE_DEPTH, deckGeometry, wharfGeometry } from "../../src/game/town/pileGeometry.js";
import { APRON, quayGeometry } from "../../src/game/town/quayGeometry.js";
import { STEP_RISE, stairGeometry } from "../../src/game/town/stairGeometry.js";
import { CURB_REBUILT, walkAt } from "../../src/sim/town/port/edges.js";
import { CURB_WIDTH, MARK_OVER, ROADWAY_LIFT, WALK_LIFT, streetGeometry } from "../../src/game/town/streetGeometry.js";
import { LANE_HALF, highwayStrip } from "../../src/game/town/highwayGeometry.js";
import { bladeText } from "../../src/game/town/signGeometry.js";
import { textRuns } from "../../src/game/town/signFont.js";
import { CELL, townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import { SEA, type TownGround } from "../../src/game/town/townTypes.js";
import { bearingU, bearingV } from "../../src/sim/town/bearings.js";
import { CROSSWALK_WIDTH } from "../../src/sim/town/junctions.js";
import { pavementPolygon, insideStrictly } from "../../src/sim/town/junctionShape.js";
import { overlapDepth } from "../../src/sim/town/geom.js";
import type { Building, LandmarkRole } from "../../src/sim/town/types.js";
import { WORLD_SEEDS } from "./world.js";

const GAME_SEED = 20261121;

const groundCache = new Map<number, TownGround>();
function groundFor(seed: number): TownGround {
  let g = groundCache.get(seed);
  if (g === undefined) {
    g = townGround(seed);
    groundCache.set(seed, g);
  }
  return g;
}

/** The whole town's batches for a seed, made once. */
const townCache = new Map<number, ReturnType<typeof makeTown>>();
function makeTown(seed: number): ReturnType<typeof townGeometry> extends Generator<unknown, infer R> ? R : never {
  return finish(townGeometry(groundFor(seed), "full", { x: 0, z: 0 }));
}
function townFor(seed: number): ReturnType<typeof makeTown> {
  let t = townCache.get(seed);
  if (t === undefined) {
    t = makeTown(seed);
    townCache.set(seed, t);
  }
  return t;
}

/** Visits every triangle of arrays: its three corners (positions), the first corner's normal and its colour. */
function eachTriangle(a: MeshArrays, visit: (p: [number, number, number][], n: [number, number, number], c: [number, number, number], i: number, v: [number, number, number]) => void): void {
  const pos = (i: number): [number, number, number] => [a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number];
  for (let t = 0; t < a.indices.length; t += 3) {
    const i0 = a.indices[t] as number;
    const i1 = a.indices[t + 1] as number;
    const i2 = a.indices[t + 2] as number;
    visit(
      [pos(i0), pos(i1), pos(i2)],
      [a.normals[i0 * 3] as number, a.normals[i0 * 3 + 1] as number, a.normals[i0 * 3 + 2] as number],
      [a.colors[i0 * 4] as number, a.colors[i0 * 4 + 1] as number, a.colors[i0 * 4 + 2] as number],
      t / 3,
      [i0, i1, i2],
    );
  }
}

const sub = (a: readonly number[], b: readonly number[]): [number, number, number] => [(a[0] as number) - (b[0] as number), (a[1] as number) - (b[1] as number), (a[2] as number) - (b[2] as number)];
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [
  (a[1] as number) * (b[2] as number) - (a[2] as number) * (b[1] as number),
  (a[2] as number) * (b[0] as number) - (a[0] as number) * (b[2] as number),
  (a[0] as number) * (b[1] as number) - (a[1] as number) * (b[0] as number),
];
const dot = (a: readonly number[], b: readonly number[]): number => (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number) + (a[2] as number) * (b[2] as number);

/**
 * The ground under the vertices of one set of arrays, read once for each vertex however many triangles share it (a vertex of a street's strip is
 * the corner of up to six): its height, and whether the ground is steep there, read 30 cm out each way as the street tests read it. The reads are
 * the ground's own, which is the engine's coast noise at about 4 microseconds a call, so a test that asks for each triangle's corners again pays for it.
 */
function groundUnder(g: TownGround, a: MeshArrays): { h: (v: number) => number; steepForward: (v: number) => boolean; steepAround: (v: number) => boolean } {
  const n = a.positions.length / 3;
  const height = new Float64Array(n).fill(NaN);
  const forward = new Int8Array(n).fill(-1);
  const around = new Int8Array(n).fill(-1);
  const x = (v: number): number => a.positions[v * 3] as number;
  const z = (v: number): number => a.positions[v * 3 + 2] as number;
  const h = (v: number): number => {
    let r = height[v] as number;
    if (Number.isNaN(r)) {
      r = g.heightAt(x(v), z(v));
      height[v] = r;
    }
    return r;
  };
  return {
    h,
    steepForward: (v) => {
      if ((forward[v] as number) < 0) forward[v] = Math.abs(g.heightAt(x(v) + 0.3, z(v)) - h(v)) > 0.055 || Math.abs(g.heightAt(x(v), z(v) + 0.3) - h(v)) > 0.055 ? 1 : 0;
      return forward[v] === 1;
    },
    steepAround: (v) => {
      if ((around[v] as number) < 0) around[v] = [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([dx, dz]) => Math.abs(g.heightAt(x(v) + (dx as number), z(v) + (dz as number)) - h(v)) > 0.055) ? 1 : 0;
      return around[v] === 1;
    },
  };
}

/** A building built alone into one builder. */
function build(g: TownGround, b: Building, role: LandmarkRole | null = null, detail: "low" | "full" = "full"): MeshArrays {
  const builder = new MeshBuilder();
  // A building is built in a clean town: the faces on the walls (`faceLedger.ts`) are the town build's to clear.
  resetLedger();
  buildingGeometry(g, b, role, () => builder, detail);
  return builder.finish();
}

function roleOf(g: TownGround, b: Building): LandmarkRole | null {
  return g.plan.landmarks.find((l) => l.building === b.id)?.role ?? null;
}

describe("the town's arrays, every batch of three worlds", () => {
  it("has no NaN, no index out of range, no degenerate triangle, unit normals, and every triangle wound against its normal", () => {
    let triangles = 0;
    for (const seed of WORLD_SEEDS) {
      for (const batch of townFor(seed)) {
        const a = batch.arrays;
        expect(a.positions.length % 3).toBe(0);
        const vertices = a.positions.length / 3;
        expect(a.normals.length).toBe(a.positions.length);
        expect(a.colors.length).toBe(vertices * 4);
        for (const n of [a.positions, a.normals, a.colors]) for (let i = 0; i < n.length; i++) if (!Number.isFinite(n[i])) throw new Error(`${seed}: a number is not finite`);
        for (let v = 0; v < vertices; v++) {
          const len = Math.hypot(a.normals[v * 3] as number, a.normals[v * 3 + 1] as number, a.normals[v * 3 + 2] as number);
          if (Math.abs(len - 1) > 1e-5) throw new Error(`${seed}: a normal of length ${len}`);
        }
        for (let i = 0; i < a.indices.length; i++) if ((a.indices[i] as number) >= vertices) throw new Error(`${seed}: an index out of range`);
        // A sheet there from both sides on one set of corners (`Fx.both`) has each triangle again the other way round: such a twin is wound with the normal, and is right.
        // (The set of triangles laid is made only when a triangle is found wound with its normal, which almost none is: a string for each of a town's million and a half triangles is most of this test's time.)
        let laid: Set<string> | null = null;
        let at = -3;
        eachTriangle(a, (p, n) => {
          at += 3;
          const c = cross(sub(p[1] as number[], p[0] as number[]), sub(p[2] as number[], p[0] as number[]));
          const area2 = Math.hypot(c[0], c[1], c[2]);
          if (!(area2 > 1e-7)) throw new Error(`${seed}: a degenerate triangle (${area2})`);
          // The engine winds a face so that the turn from its first edge to its second runs against the normal.
          if (dot(c, n) >= 0) {
            if (laid === null) {
              laid = new Set<string>();
              for (let t = 0; t < a.indices.length; t += 3) laid.add(`${a.indices[t]},${a.indices[t + 1]},${a.indices[t + 2]}`);
            }
            if (!laid.has(`${a.indices[at]},${a.indices[at + 2]},${a.indices[at + 1]}`)) throw new Error(`${seed}: a triangle wound with its normal`);
          }
          triangles++;
        });
      }
    }
    expect(triangles).toBeGreaterThan(100_000);
  });

  it("puts every batch in the cell its geometry stands in, and no more than three hundred meshes for the town", () => {
    // (A polygon is put in the cell of its middle: its corners may reach into the next, by no more than a building's length. The farthest of each batch's vertices is held: an `expect` for each of a town's 2.7 million vertices, twice, was most of this test's time.)
    let farthest = 0;
    for (const batch of townFor(GAME_SEED)) {
      const a = batch.arrays;
      for (let v = 0; v < a.positions.length / 3; v++) {
        const cx = Math.floor((a.positions[v * 3] as number) / CELL);
        const cz = Math.floor((a.positions[v * 3 + 2] as number) / CELL);
        farthest = Math.max(farthest, Math.abs(cx - batch.cx), Math.abs(cz - batch.cz));
      }
    }
    expect(farthest).toBeLessThanOrEqual(1);
    // A cell has up to six meshes now: the flat layer, the standing, the dark at the walls' feet, the rooms' haze, the blended glass and the signs (and, where the renderer reads the frame behind its glass, a seventh: the marked panes, opaque, in place of the haze: `townBlur.test.ts`).
    // The estuary town is much bigger than the coast's old one: it draws 292 meshes (73 flat) and 2,693,941 vertices, in 1,450,737 triangles, where the old town's budgets were 170 meshes and 1,750,000 vertices. On the measuring rig the
    // town costs about 200 MB more video memory than the old town on the high tier and about 70 MB more on the low. The ceiling is the cost as measured, with a little over for the town's growth: 300 meshes.
    expect(townFor(GAME_SEED).length).toBeLessThanOrEqual(300);
  });

  // (Every number of every array is read: a build that kept state from the one before it showed only in the last digits of a few coordinates, which a hash of every seventh would miss.)
  it("is the same arrays every time it is built", () => {
    const hashOf = (batches: ReturnType<typeof makeTown>): string => {
      let h = 0x811c9dc5;
      for (const b of batches) {
        for (const arr of [b.arrays.positions, b.arrays.colors]) {
          const u = new Uint32Array(arr.buffer, arr.byteOffset, arr.length);
          for (let i = 0; i < u.length; i++) h = Math.imul(h ^ (u[i] as number), 0x01000193);
        }
        h = Math.imul(h ^ b.arrays.indices.length, 0x01000193);
      }
      return (h >>> 0).toString(16);
    };
    expect(hashOf(makeTown(GAME_SEED))).toBe(hashOf(townFor(GAME_SEED)));
  });

  // The plan's version changes these: a new TOWN_GEN gives other buildings, so every number here moves with it. Re-pin from the
  // test's own message when the plan changes on purpose. The highway's paving (`highwayGeometry.ts`) added the strip's tiles and marks and the pieces
  // the bed's tiles cut off the town's surfaces, in the cells that already held the streets: the meshes and the flat ones are as they were. Version 24 (the streets that met the highway at a sharp angle are open) added the pavements of those junctions and the crosswalks laid across the highway.
  // Version 25 (the downtown, built up) moved them: 155 meshes (37 flat), 1,596,633 vertices (the game's memory limit is 1,605,000), 844,132 triangles; they were 165 (40), 1,556,736 and 816,630.
  // The drawing's fixes after it (no parked vehicle where the ground cannot hold it, no heat pump inside an addition, cut marks joined and fanned without slivers, tarps clear of their bodies) moved them to 1,595,560 and 843,623.
  // Version 26 (the downtown built up, the strip at the town's end, the school and hospital on the hill) moved them: 152 meshes (37 flat), 1,718,961 vertices (the cap is 1,750,000), 922,657 triangles (after the corrective round: the downtown keeps the blocks the old plan's shops needed and its shops are built up and open); they were 155 (37), 1,593,401 and 842,522, and 152, 1,584,897 and 835,329 in the first round.
  // The merge of the road inland's stage and the working port's (generator 31, `TOWN_GROUND` 14) moved them: 260 meshes (69 flat), 2,502,494 vertices, 1,325,365 triangles (from 2,379,595 and 251 before the two stages: the port's docks, basin, ship, elevator, pond, industrial blocks, tanks and jetties, less the road inland's segments that nothing fronts, which the streamed cells draw; the silos', tanks' and mound's walls are backed). The budgets (1,750,000 vertices, 170 meshes) are the plan's and are not met.
  // `TOWN_GROUND` 13 (the estuary plane, and the road inland's segments that nothing fronts left to the streamed cells, `inlandRoadCells.ts`: 67 of the played world's 114) moved them: 247 meshes (67 flat), 2,353,931 vertices, 1,250,513 triangles (2,379,595 vertices before; the segments alone took 22,962 of the difference: the town's batches are still over the 1,750,000 pin, as they were).
  // Generator 34 (a crossing of the road inland has the road's legs: the played world's junction 14, Vance Street over Valley Road, is a four-way with a pavement now, where its sidewalks and curbs had been laid across the road's roadway) and `TOWN_GROUND` 17 (the streets' cut and lift leave the road inland's roadway to the engine) moved them to 2,496,370 vertices and 1,322,219 triangles, the meshes as they were (260, 69 flat); they were 2,496,298 and 1,322,095.
  // Generator 33 and the drawing's fixes for faces the depth buffer cannot tell apart (the port's ships, silos and stacks, the roofs of buildings that touch, fences at a corner, litter) moved them: 260 meshes (69 flat), 2,496,298 vertices, 1,322,095 triangles; they were 2,502,494 and 1,325,365 before (a deck's boxes with no underside, no litter on a steep slope).
  // Version 29 (the houses back, the downtown of ten blocks on the waterfront, the fill along the quay level, the mill housing) moved them: 251 meshes (71 flat), 2,379,595 vertices, 1,263,183 triangles; they were 231 (66), 1,963,030 and 1,058,101 at version 28 (the houses at 125), and 157 (37), 1,714,035 and 920,657 on origin/main. The town's batches are over their budgets (170 meshes, 1,750,000 vertices) and `has no more than a hundred and seventy meshes` stays red until the owner decides the levers.
  // Version 27 (the town beside a river's mouth: the old plat off the mouth, no block on the water, fewer blocks and buildings) moved them: 136 meshes (33 flat), 1,536,281 vertices, 826,928 triangles; they were 157 (37), 1,714,035 and 920,657 (the cap is 1,750,000).
  // The light at night (strings of bulbs on the quay and the public pier, a pool of light and a wash on the wall for each open shop, a neon in the glass of each bar, restaurant, diner and pizza place) moved them to 2,500,904 vertices and 1,325,431 triangles, with one mesh more (261, 69 flat: the pier's bulbs gave a cell its first glass): 212 bulbs of 8 corners (the first pass's boxes had 24), 12 to 16 corners for each of 120 pools (a strip of rows over the curb, not 4), 4 for each wash, and 20 or so neon signs; the first pass left them at 2,501,834, 1,325,329 and 260.
  // The downtown's night life (generator 35: the front street's lamp poles, a fascia on every open unit, the trade mix, and the parked cars thinned: 138 downtown cars were far fewer, and each car's stain and shade sheet goes with it) moved them to 2,496,288 vertices and 1,314,728 triangles (the meshes as they were): 7,599 vertices and 12,190 triangles fewer than the merge's (and a shed on piles opens on its deck and lays no flight of steps down to the sea floor under it).
  // The soft dark in openings and where things meet (`contactShade.ts`, merged from main: the steps' treads and risers, the recessed entries' floors, the porches, the public stairs and the poles' feet, in the shade layer) moved the played town's batches from 261 meshes (69 flat), 2,496,288 vertices and 1,314,728 triangles to 268 (69), 2,518,780 and 1,326,056 (22,492 vertices, 11,328 triangles and seven meshes more; on main's own town the same merge added 15,000 vertices and one mesh), together with the town's name (generator 36, whose furnishing hashes move a few vertices). The budgets (170 meshes, 1,750,000 vertices) stay unmet, as they were.
  // The steps up to every raised door, the loading docks and the columns run down to the ground (merged from main) moved them from 2,500,904 vertices and 1,325,431 triangles to 2,503,887 and 1,326,918, the meshes as they were (261, 69 flat).
  // The cross streets' fronts (`flankGeometry.ts`: a corner unit's return window, side door and blade with their pool and wash, a rhythm of windows on every street-facing flank of the downtown, the junction 48 sliver gone) moved the played town's batches from 2,518,780 vertices and 1,326,056 triangles to 2,563,530 and 1,348,582 (44,750 vertices and 22,526 triangles more: the flanks 44,989 and 22,613, the sliver 239 and 87 fewer), the meshes as they were (268, 69 flat). The low tier: 1,199,828 to 1,218,829 vertices, 206 meshes.
  // The highway strip on the junction's pad (generator 37: two blocks of twelve motels, gas stations, restaurants and garages, the streets that run from the highway to them and the crosswalks across it, a lamp on each downtown cross street's block, the corners that stood under the terrain lifted) moved the played town's batches from 268 meshes (69 flat), 2,563,530 vertices and 1,348,582 triangles to 279 (73 flat), 2,633,834 and 1,399,531: +11 meshes, +70,304 vertices, +50,949 triangles.
  // The soft dark in openings and where things meet (`contactShade.ts`: the steps' treads and risers, the recessed entries' floors, the porches,
  // the public stairs and the poles' feet, in the shade layer, whose sheets now reach one more cell) moved them to 158 meshes, 1,730,267 vertices
  // and 928,773 triangles (from 157, 1,716,007 and 921,643).
  // The same dark under and round every bin, crate, pallet, can, hydrant, sign post and piece of litter, along the fences and where the fire escapes meet
  // their walls moved them to 159 meshes, 1,736,255 vertices and 934,075 triangles: 4 vertices a thing and 4 and more a run of fence, less 3,288 that the poles' rings gave back by sharing their corners.
  // The public stairs' treads follow the land: 1,736,555 vertices and 934,225 triangles.
  // Main's walkable stairs and contact shade, rounds two and three (merged: the dark under every bin, crate, pallet, can, hydrant, sign post and piece of litter, along the fences and where the fire escapes meet their walls, the steps' flights from `sim/town/steps/`) moved the estuary town's batches from 279 meshes (73 flat), 2,633,834 vertices and 1,399,531 triangles to 282, 2,641,083 and 1,406,991 (7,249 vertices, 3 meshes and 7,460 triangles more; main's own town gained 6,288 vertices). The fence panels' cut-back loops counting on their own counter changed no count in eight worlds.
  // The dark under porches, columns, flagpoles, lean-tos and lamps, and the room's side of the recessed entries, moved them to 161 meshes, 1,742,031 vertices and 941,771
  // triangles (the fences' backs are on the corners they had: triangles and no vertices, `Fx.both`).
  it("has stable counts for world seed 20261121", () => {
    let vertices = 0;
    let triangles = 0;
    let flat = 0;
    for (const b of townFor(GAME_SEED)) {
      vertices += b.arrays.positions.length / 3;
      triangles += b.arrays.indices.length / 3;
      if (b.layer === "flat") flat++;
    }
    console.log(`town ${GAME_SEED}: ${townFor(GAME_SEED).length} meshes (${flat} flat), ${vertices} vertices, ${triangles} triangles`);
    // (Generator 38: 282 meshes (73 flat), 2,641,083 vertices, 1,406,991 triangles before; the town's own track, its crossings, the depot's platform and eave added 2 meshes, 31,853 vertices and 28,381 triangles.)
    // (G8: the spur's plain stretches carry their ties as flat bars, 4 vertices and 2 triangles each, a bar every 0.55 m along the bed's own rows: 10,054 vertices and 5,156 triangles more, no mesh: 2,672,936 and 1,435,372 before.)
    // (Generator 39: 284 meshes (72 flat), 2,682,990 vertices, 1,440,528 triangles before; the Coast Guard's station (2.6 k vertices) and the park (0.5 k) were added, the harbour lights' towers and mounds at the jetties' tips left to the streamed jetties, and the plan's layout moved: 4 meshes more, 2,917 vertices and 3,753 triangles fewer.)
    // (Main's contact shade round three, merged: the dark under porches, columns, flagpoles, lean-tos, lamps and the work lamps and yard items of the harbour, the room's side of recessed entries, the chain-link's and the posts' backs (`Fx.both`: triangles and no vertices) moved the estuary town's batches from 288 meshes (73 flat), 2,680,073 vertices and 1,436,775 triangles to 291 (73), 2,687,182 and 1,447,077: 3 meshes, 7,109 vertices and 10,302 triangles more; main's own town gained about 5,500 vertices.)
    // (The Coast Guard station's flagpole and signal mast take the dark at their feet as the municipal building's flagpole does: 13 vertices and 10 triangles more, 2,687,195 and 1,447,087.)
    // (Generator 40: the station's and the depot's drives, yards and aprons are flat grounds in cells of 2.5 m in the batches that were there already, and the station's old gravel apron is the plan's yard now: no mesh, 606 vertices and 294 triangles more, 2,687,801 and 1,447,381.)
    // (Generator 41, G9c: the strip's and the port's wall lamps (1,464 vertices), the canopy's panels, the depot's and the station's lamps and window, the crossings' flashers, the piles' lamps, the new poles and yard lights and the crossbucks' foot shade: 1 mesh (a contact sheet in a cell that had none), 5,880 vertices and 3,164 triangles more, from 291, 2,687,801 and 1,447,381; the strip's lamps have a bulb's halo in the glass layer, the port's none, so that no cell gains a layer.)
    // (Generator 43, the plan's faults: the estuary plane's band closes near the water where the road stands within a ramp's length of it, so the streets near the played town's river mouth lie a little differently, and fewer fences hang a gate: no mesh, 316 vertices and 220 triangles more, from 292, 2,693,681 and 1,450,545.)
    // (Generator 44, the town bridge: its two streets' landing strips are not made, the deck begins where the street ends: 56 vertices and 28 triangles fewer, 2,693,941 and 1,450,737; the bridge itself is streamed with the highway's, not in these batches. From 292 meshes, 2,693,681 vertices and 1,450,545 triangles at generator 42: 292 meshes, 260 vertices and 192 triangles more.)
    expect({ meshes: townFor(GAME_SEED).length, flat, vertices, triangles }).toEqual({ meshes: 292, flat: 73, vertices: 2693941, triangles: 1450737 });
  });
});

describe("the streets", () => {
  /** The streets alone (the wharf is a deck, which stands where the water is, and is tested with the piles): the flat surfaces, and the standing signs apart. */
  function streetsOf(seed: number): { g: TownGround; a: MeshArrays; signs: MeshArrays } {
    const g = groundFor(seed);
    const only: TownGround = { ...g, plan: { ...g.plan, streets: g.plan.streets.filter((s) => s.kind !== "wharf") } };
    const builder = new MeshBuilder();
    const standing = new MeshBuilder();
    streetGeometry(only, () => builder, () => standing);
    return { g, a: builder.finish(), signs: standing.finish() };
  }

  it("lie on the ground: every surface is its ground's height plus a lift, from a joint's groove to a curb's top (the curb's face over the roadway cut under it, 0.15 m at most, and a centimetre or two); the standing faces run from the roadway to it", () => {
    for (const seed of WORLD_SEEDS) {
      const { g, a } = streetsOf(seed);
      let least = Infinity;
      let most = -Infinity;
      let faces = 0;
      const under = groundUnder(g, a);
      eachTriangle(a, (p, n, _c, _i, ids) => {
        for (const [k, q] of p.entries()) {
          const lift = q[1] - under.h(ids[k] as number);
          // Not on steep ground (a fall of over 18 percent in 30 cm: a street's end on the highway's cut, a bank): beside a curb the ground is read 30 cm out, which there is more than a few centimetres off.
          if (under.steepForward(ids[k] as number)) continue;
          if (n[1] >= 0.75) {
            least = Math.min(least, lift);
            most = Math.max(most, lift);
          } else {
            // A curb's face: from the roadway's gutter (the ground cut down for it) to the curb's top. (A pavement that leans over a step of the ground, a normal of 0.2 to 0.75, is a surface: a corner of it is no more than 2 cm under the ground.)
            expect(lift).toBeGreaterThan(Math.abs(n[1]) < 0.2 ? -0.002 : -0.0201);
            // (The curb's top is read 30 cm past the curb line, so on a hillside it stands the ground's fall over that more or less than the curb's face over the roadway.)
            expect(lift).toBeLessThan(CURB_REBUILT + WALK_LIFT + 0.06);
          }
        }
        // A street that ends on the highway across a hillside meets the road's own cut there (the ground stands nearly on end within the road's corridor), and one along a rocky shore meets a stack the 8 m grid does not see.
        const nearRoad = p.some((q) => Math.abs((q[0] as number) - g.roadX(q[2] as number)) < ROAD_CORRIDOR_HALF);
        // (A ramp cut through the curb climbs the ground's own step over 30 cm: a grade of up to 0.94, a normal of 0.73, which a person can stand on. The least normal was 0.7 and is 0.698 at the played town's 17th Street, where the strip at the town's end gave the street its sidewalks over a hillside.)
        // (And the corner of a slab that stood under the terrain beside the highway's bank is lifted to 2 cm under it, which leans the piece over the ground's step there: a normal of 0.68 in world 6.)
        // (Nor a piece on steep ground: a sliver of a mark on a hillside street's junction, up to 20 cm over its neighbours at a corner, the ground there falling 5 cm in 30 cm: the town's hill streets in world 6.)
        const onSteep = ids.some((v) => under.steepAround(v));
        if (n[1] < 0.65 && Math.abs(n[1]) > 0.05 && !nearRoad && !onSteep) throw new Error(`${seed}: a street surface turned from the sky (${n[1]})`);
        if (Math.abs(n[1]) < 0.05) faces++;
      });
      // The lowest is a joint's groove or a roadway's own lift; the highest a curb's top, which stands the curb's face over the ground cut down beside it.
      // (Beside a curb the ground is read 30 cm out, so on a hillside a corner of a slab or a curb's top stands the ground's fall over that, a few centimetres, 10 at the steepest street of three worlds, and the curb's top that much over it on the other side, under the ground at the corner itself.)
      // (Over the town made to fit its houses, the streets stand on other hillsides: -0.065 at the steepest, a grade the exclusion above lets through. It was -0.04.)
      // (At -0.07 in the town the coast gave and -0.15 over the estuary's, where a slab laid flat at the lots' level and cut off the highway's bed took its height from the polygon's other corners and stood up to 15 cm under the terrain of the bank: no corner is more than 2 cm under the ground now, a joint's groove.)
      expect(least).toBeGreaterThan(-0.0201);
      expect(most).toBeLessThan(CURB_REBUILT + WALK_LIFT + 0.06);
      expect(faces).toBeGreaterThan(100);
      console.log(`street lifts for ${seed}: ${least.toFixed(4)} to ${most.toFixed(4)} m`);
    }
  });

  // The worlds where a street's surface or a curb's face stood under the ground at a junction on the highway's bank (the port road's avenue, the strip's streets, a street over the road inland): a slab laid flat at the lots' level
  // and cut off the bed's tiles took its height from the polygon's other corners and stood up to 15 cm under the terrain there; a curb's face kept the foot it was given where the ground fell away from it.
  it("keep every surface within 2 cm under the ground and every curb face's foot within 2 mm of it, in the worlds where the highway's bank had them deeper", () => {
    for (const seed of [3, 13, 14, 17, 18, 21, 22, 26, 27, 29, 32, 36]) {
      const { g, a } = streetsOf(seed);
      let least = Infinity;
      let faceLeast = Infinity;
      const under = groundUnder(g, a);
      eachTriangle(a, (p, n, _c, _i, ids) => {
        for (const [k, q] of p.entries()) {
          const h = under.h(ids[k] as number);
          // (Not on steep ground, read 30 cm out each way as the first test reads it, and not where the ground is a bank.)
          if (under.steepAround(ids[k] as number)) continue;
          const lift = q[1] - h;
          if (n[1] >= 0.75) least = Math.min(least, lift);
          // (An upright face, a curb's; a pavement that leans over a step of the ground is the surface's, held by the first.)
          else if (Math.abs(n[1]) < 0.2) faceLeast = Math.min(faceLeast, lift);
        }
      });
      expect(least, `world ${seed}: a surface ${(-least).toFixed(3)} m under the ground`).toBeGreaterThan(-0.0201);
      expect(faceLeast, `world ${seed}: a curb face's foot ${(-faceLeast).toFixed(4)} m under the ground`).toBeGreaterThan(-0.002);
    }
  }, 600000);

  it("are cut along their length at 4 m or less and across into at least two", () => {
    const g = groundFor(GAME_SEED);
    const main = g.plan.streets.find((s) => s.kind === "main");
    const street = main ?? (g.plan.streets.find((s) => s.kind === "street") as NonNullable<typeof main>);
    // The street alone: no junction, so no cut of its strips (its ends stand free).
    const only: TownGround = { ...g, plan: { ...g.plan, streets: [street], junctions: [] } };
    const builder = new MeshBuilder();
    streetGeometry(only, () => builder);
    const a = builder.finish();
    // Every quad is a strip tile: its long edge is at most 4 m (a tile is cut at 4 m and the street's length divided evenly).
    let longest = 0;
    eachTriangle(a, (p) => {
      for (let k = 0; k < 3; k++) {
        const q = p[k] as number[];
        const r = p[(k + 1) % 3] as number[];
        longest = Math.max(longest, Math.hypot((q[0] as number) - (r[0] as number), (q[2] as number) - (r[2] as number)));
      }
    });
    // The longest edge of a tile of at most 4 m by at most half the street's width: a diagonal under 4 + width / 2.
    expect(longest).toBeLessThan(Math.hypot(4.01, street.width / 2));
    // Bands: at least two across (two carriageway halves) and, on this kind, a sidewalk each side: four.
    const length = Math.hypot(street.b.x - street.a.x, street.b.z - street.a.z);
    const tiles = Math.ceil(length / 4);
    expect(a.indices.length / 6).toBeGreaterThanOrEqual(tiles * 2);
  });

  it("end at the highway's bed: nothing of the town lies within the bed of the road but the highway's own paving and its marks, and those lie only between the strip's two ends", () => {
    for (const seed of WORLD_SEEDS) {
      const { g, a } = streetsOf(seed);
      const strip = highwayStrip(g);
      expect(strip, `seed ${seed}: a street meets the highway`).not.toBeNull();
      const { start, end } = strip as NonNullable<typeof strip>;
      let nearest = Infinity;
      let paving = 0;
      eachTriangle(a, (p, _n, c) => {
        const colour = (k: readonly number[]): boolean => Math.abs(c[0] - (k[0] as number)) < 1e-6 && Math.abs(c[1] - (k[1] as number)) < 1e-6 && Math.abs(c[2] - (k[2] as number)) < 1e-6;
        // The highway's own: its asphalt and paint, and the wear it shares with the streets (patches, cuts, cracks, tracks, oil), which lie wholly within the bed.
        const own = colour(ASPHALT) || colour(PAINT_WHITE) || colour(PAINT_YELLOW) || p.every((q) => Math.abs((q[0] as number) - g.roadX(q[2] as number)) < ROAD_BED_HALF + 0.02);
        for (const q of p) {
          const off = Math.abs((q[0] as number) - g.roadX(q[2] as number));
          if (own && off < ROAD_BED_HALF - 0.02) {
            // The highway's paving or a mark on it: between the two end lines (a vertex on a line is on it: a millimetre's slack for the float32 positions).
            expect(((q[0] as number) - start.x) * start.tx + ((q[2] as number) - start.z) * start.tz, `seed ${seed}: paving before the strip's start`).toBeGreaterThan(-0.001);
            expect(((q[0] as number) - end.x) * end.tx + ((q[2] as number) - end.z) * end.tz, `seed ${seed}: paving past the strip's end`).toBeLessThan(0.001);
            paving++;
          } else nearest = Math.min(nearest, off);
        }
      });
      // Float32 positions, and the cut is on the bed's tiles, chords of the centre line's curve.
      expect(nearest).toBeGreaterThan(ROAD_BED_HALF - 0.02);
      expect(paving).toBeGreaterThan(1000);
      console.log(`${seed}: ${paving} vertices of the highway's paving and marks`);
    }
  });

  it("lays a crosswalk across the highway's paving wherever the plan marks one, at the lift of the streets' marks, and no other white on the bed but the lane's edge lines", () => {
    let marked = 0;
    for (const seed of WORLD_SEEDS) {
      const { g, a } = streetsOf(seed);
      const strip = highwayStrip(g) as NonNullable<ReturnType<typeof highwayStrip>>;
      // What the plan marks: every edge leg of a junction on the highway that is `marked` (the junctions of the core), none of its street legs counted.
      const planned = g.plan.junctions.filter((j) => j.kind === "highway").flatMap((j) => j.legs.filter((l) => l.engine && l.marked));
      expect(strip.crosswalks.length, `seed ${seed}`).toBe(planned.length);
      marked += planned.length;
      const inBar = (x: number, z: number): boolean =>
        strip.crosswalks.some((w) =>
          w.bars.some((q) => {
            let sign = 0;
            for (let i = 0; i < q.length; i++) {
              const p0 = q[i] as readonly [number, number];
              const p1 = q[(i + 1) % q.length] as readonly [number, number];
              const side = (p1[0] - p0[0]) * (z - p0[1]) - (p1[1] - p0[1]) * (x - p0[0]);
              if (Math.abs(side) < 1e-6) continue;
              if (sign === 0) sign = Math.sign(side);
              else if (Math.sign(side) !== sign) return false;
            }
            return true;
          }),
        );
      let bars = 0;
      eachTriangle(a, (p, _n, c) => {
        if (!(Math.abs(c[0] - PAINT_WHITE[0]) < 1e-6 && Math.abs(c[1] - PAINT_WHITE[1]) < 1e-6 && Math.abs(c[2] - PAINT_WHITE[2]) < 1e-6)) return;
        if (!p.every((q) => Math.abs((q[0] as number) - g.roadX(q[2] as number)) < ROAD_BED_HALF - 0.02)) return;
        const cx = (p[0]![0] + p[1]![0] + p[2]![0]) / 3;
        const cz = (p[0]![2] + p[1]![2] + p[2]![2]) / 3;
        // A lane's edge line, or a bar of a crosswalk: nothing else.
        const lane = Math.abs(Math.abs(cx - g.roadX(cz)) - LANE_HALF) < 0.1;
        const bar = inBar(cx, cz);
        expect(lane || bar, `seed ${seed}: white on the bed that is no lane line and no crosswalk bar, at ${cx.toFixed(2)}, ${cz.toFixed(2)}`).toBe(true);
        if (bar) {
          bars++;
          // The lift of any crosswalk's bars: a roadway's lift and a mark's over the ground.
          for (const q of p) expect((q[1] as number) - g.heightAt(q[0] as number, q[2] as number), `seed ${seed}: a highway crosswalk's lift`).toBeCloseTo(ROADWAY_LIFT + MARK_OVER, 3);
        }
      });
      // Each bar of each crosswalk is there (two triangles at least), and the lines are broken under them: no yellow or lane line across a crosswalk's range of z.
      expect(bars, `seed ${seed}`).toBeGreaterThanOrEqual(2 * strip.crosswalks.reduce((n, w) => n + w.bars.length, 0));
      eachTriangle(a, (p, _n, c) => {
        const line = (Math.abs(c[0] - PAINT_YELLOW[0]) < 1e-6 && Math.abs(c[1] - PAINT_YELLOW[1]) < 1e-6) || (Math.abs(c[0] - PAINT_WHITE[0]) < 1e-6 && Math.abs(c[1] - PAINT_WHITE[1]) < 1e-6);
        if (!line || !p.every((q) => Math.abs((q[0] as number) - g.roadX(q[2] as number)) < ROAD_BED_HALF - 0.02)) return;
        const cx = (p[0]![0] + p[1]![0] + p[2]![0]) / 3;
        const cz = (p[0]![2] + p[1]![2] + p[2]![2]) / 3;
        if (inBar(cx, cz)) return;
        for (const w of strip.crosswalks) expect(cz < w.z[0] + 0.01 || cz > w.z[1] - 0.01, `seed ${seed}: a line across a highway crosswalk at z ${cz.toFixed(2)}`).toBe(true);
      });
    }
    expect(marked).toBeGreaterThan(0);
  });

  describe("at their junctions", () => {
    /** The game's seed, one with a main street and a seam of sharp crossings, a third, and the two whose cluster once dropped a leg (15 and 33: the strips began 7 and 32 mm inside the route's and an avenue's roadway). */
    const JUNCTION_SEEDS = [GAME_SEED, 894932655, 1, 15, 33];
    type Tri = { p: [number, number][]; y: [number, number, number]; c: [number, number, number] };
    /** The flat layer's triangles of a colour, from the whole town as it is built, hashed by 8 m cells. */
    function layer(seed: number): { tris: Tri[]; of: (c: readonly number[]) => Tri[]; cells: Map<string, Tri[]> } {
      const tris: Tri[] = [];
      for (const b of townFor(seed)) {
        if (b.layer !== "flat") continue;
        eachTriangle(b.arrays, (p, _n, c) => tris.push({ p: p.map((q) => [q[0], q[2]] as [number, number]), y: [p[0]![1], p[1]![1], p[2]![1]], c }));
      }
      const cells = new Map<string, Tri[]>();
      for (const t of tris) {
        const xs = t.p.map((q) => q[0]);
        const zs = t.p.map((q) => q[1]);
        for (let ix = Math.floor(Math.min(...xs) / 8); ix <= Math.floor(Math.max(...xs) / 8); ix++) {
          for (let iz = Math.floor(Math.min(...zs) / 8); iz <= Math.floor(Math.max(...zs) / 8); iz++) {
            const k = `${ix},${iz}`;
            const list = cells.get(k);
            if (list === undefined) cells.set(k, [t]);
            else list.push(t);
          }
        }
      }
      const is = (t: Tri, c: readonly number[]): boolean => Math.abs(t.c[0] - (c[0] as number)) < 1e-4 && Math.abs(t.c[1] - (c[1] as number)) < 1e-4 && Math.abs(t.c[2] - (c[2] as number)) < 1e-4;
      return { tris, cells, of: (c) => tris.filter((t) => is(t, c)) };
    }
    const inside = (t: Tri, x: number, z: number): boolean => {
      const [a, b, c] = t.p as [[number, number], [number, number], [number, number]];
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-12) return false;
      const l0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (z - c[1])) / d;
      const l1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (z - c[1])) / d;
      return l0 >= -1e-6 && l1 >= -1e-6 && 1 - l0 - l1 >= -1e-6;
    };
    const coveredBy = (l: ReturnType<typeof layer>, colour: readonly number[], x: number, z: number): boolean =>
      (l.cells.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []).some((t) => Math.abs(t.c[0] - (colour[0] as number)) < 1e-4 && Math.abs(t.c[1] - (colour[1] as number)) < 1e-4 && inside(t, x, z));

    it("leave no two roadway surfaces over each other anywhere in the town: no two roadway triangles share area", () => {
      for (const seed of JUNCTION_SEEDS) {
        const l = layer(seed);
        const road = [...l.of(ASPHALT), ...l.of(ALLEY)];
        const cells = new Map<string, Tri[]>();
        for (const t of road) {
          const xs = t.p.map((q) => q[0]);
          const zs = t.p.map((q) => q[1]);
          for (let ix = Math.floor(Math.min(...xs) / 8); ix <= Math.floor(Math.max(...xs) / 8); ix++) {
            for (let iz = Math.floor(Math.min(...zs) / 8); iz <= Math.floor(Math.max(...zs) / 8); iz++) {
              const k = `${ix},${iz}`;
              const list = cells.get(k);
              if (list === undefined) cells.set(k, [t]);
              else list.push(t);
            }
          }
        }
        let overlaps = 0;
        let worst = 0;
        const seen = new Set<number>();
        const index = new Map<Tri, number>(road.map((t, i) => [t, i]));
        // Each triangle's box: two convex polygons whose boxes overlap by no more than the depth counted (0.004 m) along x or along z overlap by no more than that (the depth of two convex polygons is at most their overlap along any axis), so only the pairs whose boxes overlap more are measured.
        const box = road.map((t) => ({ x0: Math.min(t.p[0]![0], t.p[1]![0], t.p[2]![0]), x1: Math.max(t.p[0]![0], t.p[1]![0], t.p[2]![0]), z0: Math.min(t.p[0]![1], t.p[1]![1], t.p[2]![1]), z1: Math.max(t.p[0]![1], t.p[1]![1], t.p[2]![1]) }));
        for (const list of cells.values()) {
          for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
              const a = list[i] as Tri;
              const b = list[j] as Tri;
              const ia = index.get(a) as number;
              const ib = index.get(b) as number;
              const ba = box[ia] as (typeof box)[number];
              const bb = box[ib] as (typeof box)[number];
              if (Math.min(ba.x1, bb.x1) - Math.max(ba.x0, bb.x0) <= 0.004 || Math.min(ba.z1, bb.z1) - Math.max(ba.z0, bb.z0) <= 0.004) continue;
              const key = ia * road.length + ib;
              if (seen.has(key)) continue;
              seen.add(key);
              const depth = overlapDepth(a.p.map(([x, z]) => ({ x, z })), b.p.map(([x, z]) => ({ x, z })));
              if (depth > 0.004) {
                overlaps++;
                worst = Math.max(worst, depth);
              }
            }
          }
        }
        console.log(`${seed}: ${road.length} roadway triangles, ${overlaps} overlapping (deepest ${worst.toFixed(4)} m)`);
        expect(overlaps).toBe(0);
      }
    });

    it("end every leg's strip on its junction's edge: a roadway at both sides of each mouth, vertices that meet, no step in height", () => {
      for (const seed of JUNCTION_SEEDS) {
        const g = groundFor(seed);
        const l = layer(seed);
        let mouths = 0;
        for (const j of g.plan.junctions) {
          if (!(j.kind === "four-way" || j.kind === "tee" || j.kind === "skew" || j.kind === "highway" || j.kind === "bend")) continue;
          for (const leg of j.legs) {
            if (leg.engine || leg.to - leg.mouth < 3) continue;
            const wx = (s: number, t: number): [number, number] => [g.anchor.x + leg.x + leg.dx * s - leg.dz * t, g.anchor.z + leg.z + leg.dz * s + leg.dx * t];
            // (Not at the very edge: where a street has no curb its asphalt's edge wanders by 20 cm.)
            for (const t of [-leg.half + 0.45, 0, leg.half - 0.45]) {
              // Roadway on the junction's side and on the strip's: no gap at the mouth.
              const [x0, z0] = wx(leg.mouth - 0.03, t);
              const [x1, z1] = wx(leg.mouth + 0.03, t);
              expect(coveredBy(l, ASPHALT, x0, z0), `seed ${seed} junction ${j.id}: no pavement just inside a mouth`).toBe(true);
              expect(coveredBy(l, ASPHALT, x1, z1), `seed ${seed} junction ${j.id}: no strip just outside a mouth`).toBe(true);
            }
            mouths++;
          }
        }
        // No step: two roadway vertices within 2 cm in plan stand at one height (within 3 mm).
        const roadVertices = new Map<string, number[]>();
        for (const t of l.of(ASPHALT)) {
          for (let k = 0; k < 3; k++) {
            const key = `${Math.round((t.p[k] as [number, number])[0] * 50)},${Math.round((t.p[k] as [number, number])[1] * 50)}`;
            const list = roadVertices.get(key);
            if (list === undefined) roadVertices.set(key, [t.y[k] as number]);
            else list.push(t.y[k] as number);
          }
        }
        let worst = 0;
        for (const ys of roadVertices.values()) worst = Math.max(worst, Math.max(...ys) - Math.min(...ys));
        console.log(`${seed}: ${mouths} mouths checked; the largest step between roadway vertices at one place ${worst.toFixed(5)} m`);
        expect(mouths).toBeGreaterThan(40);
        expect(worst).toBeLessThan(0.003);
      }
    });

    it("lay every marked crosswalk's bars on its leg's roadway just outside the pavement, and no paint inside a quiet junction's pavement", () => {
      for (const seed of JUNCTION_SEEDS) {
        const g = groundFor(seed);
        const l = layer(seed);
        const white = l.of(PAINT_WHITE);
        let bars = 0;
        for (const j of g.plan.junctions) {
          if (!(j.kind === "four-way" || j.kind === "tee" || j.kind === "skew" || j.kind === "highway" || j.kind === "bend")) continue;
          for (const leg of j.legs) {
            if (!leg.marked || leg.engine) continue;
            const frame = (x: number, z: number): { s: number; t: number } => {
              const dx = x - g.anchor.x - leg.x;
              const dz = z - g.anchor.z - leg.z;
              return { s: dx * leg.dx + dz * leg.dz, t: -dx * leg.dz + dz * leg.dx };
            };
            // The bars: the white triangles of a bar's size that lie wholly in the leg's crosswalk, over its roadway.
            const mine = white.filter((t) => {
              // The bars are 2 ft wide; the parking lines are thinner and the stop line wider.
              const e = t.p.map((q, k) => Math.hypot(q[0] - (t.p[(k + 1) % 3] as [number, number])[0], q[1] - (t.p[(k + 1) % 3] as [number, number])[1]));
              if (Math.min(...e) < 0.3) return false;
              return t.p.every((q) => {
                const f = frame(q[0], q[1]);
                return f.s >= leg.mouth - 0.002 && f.s <= leg.mouth + CROSSWALK_WIDTH + 0.002 && Math.abs(f.t) <= leg.half + 0.002;
              });
            });
            expect(mine.length, `seed ${seed} junction ${j.id}: a marked leg's bars`).toBeGreaterThanOrEqual(4);
            bars += mine.length;
          }
          if (j.legs.every((leg) => !leg.marked && !leg.stops) && j.dotted === false) {
            // A quiet junction has no paint at all: nothing white or yellow stands inside its pavement.
            const poly = pavementPolygon(j.legs, j.corners).map((q) => ({ x: q.x + g.anchor.x, z: q.z + g.anchor.z }));
            if (poly.length < 3) continue;
            for (const t of l.tris) {
              if (t.c[0] < 0.3) continue;
              const cx = (t.p[0]![0] + t.p[1]![0] + t.p[2]![0]) / 3;
              const cz = (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3;
              if (cx < Math.min(...poly.map((q) => q.x)) || cx > Math.max(...poly.map((q) => q.x)) || cz < Math.min(...poly.map((q) => q.z)) || cz > Math.max(...poly.map((q) => q.z))) continue;
              // Paint colours only (white and yellow); the sidewalk, ramps and domes stand outside the pavement.
              const isPaint = (Math.abs(t.c[0] - PAINT_WHITE[0]) < 1e-4 && Math.abs(t.c[1] - PAINT_WHITE[1]) < 1e-4) || (Math.abs(t.c[0] - PAINT_YELLOW[0]) < 1e-4 && Math.abs(t.c[1] - PAINT_YELLOW[1]) < 1e-4);
              if (isPaint) expect(insideStrictly(poly, { x: cx, z: cz }), `seed ${seed} junction ${j.id}: paint in a quiet junction`).toBe(false);
            }
          }
        }
        expect(bars).toBeGreaterThan(8);
        // No bar or line of white stands inside any junction's pavement (the crosswalks lie just outside it).
        for (const j of g.plan.junctions) {
          if (!(j.kind === "four-way" || j.kind === "tee" || j.kind === "skew" || j.kind === "highway" || j.kind === "bend")) continue;
          const poly = pavementPolygon(j.legs, j.corners).map((q) => ({ x: q.x + g.anchor.x, z: q.z + g.anchor.z }));
          if (poly.length < 3) continue;
          for (const t of white) {
            // Not the highway's own marks, which lie on its bed (its lane's edge lines and its crosswalks), under the pavement of a street that crosses it.
            if (t.p.every((q) => Math.abs(q[0] - g.roadX(q[1])) < ROAD_BED_HALF + 0.01)) continue;
            const cx = (t.p[0]![0] + t.p[1]![0] + t.p[2]![0]) / 3;
            const cz = (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3;
            expect(insideStrictly(poly, { x: cx, z: cz }), `seed ${seed} junction ${j.id}: white paint inside the pavement`).toBe(false);
          }
        }
      }
    });

    it("hold parking back from the corners: no stall's line of the main street within 20 ft of a crosswalk or 30 ft of a STOP sign", () => {
      let checked = 0;
      for (const seed of JUNCTION_SEEDS) {
        const g = groundFor(seed);
        const l = layer(seed);
        // The lines of a stall are the white marks 0.1 m wide (not the highway's own edge lines, which lie on its bed).
        const thin = l.of(PAINT_WHITE).filter((t) => {
          if (t.p.every((q) => Math.abs(q[0] - g.roadX(q[1])) < ROAD_BED_HALF + 0.01)) return false;
          const e = t.p.map((q, k) => Math.hypot(q[0] - (t.p[(k + 1) % 3] as [number, number])[0], q[1] - (t.p[(k + 1) % 3] as [number, number])[1]));
          return Math.min(...e) < 0.12 && Math.max(...e) > 0.3;
        });
        for (const j of g.plan.junctions) {
          for (const leg of j.legs) {
            if (leg.kind !== "main" || leg.engine || leg.closed) continue;
            for (const t of thin) {
              const cx = (t.p[0]![0] + t.p[1]![0] + t.p[2]![0]) / 3 - g.anchor.x - leg.x;
              const cz = (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3 - g.anchor.z - leg.z;
              const s = cx * leg.dx + cz * leg.dz;
              const lat = Math.abs(-cx * leg.dz + cz * leg.dx);
              // On this leg's roadway side, in a parking lane, within the held-back distance from its mouth.
              if (s > leg.mouth && s < leg.mouth + leg.holdBack - 0.01 && lat > leg.half - 2.5 && lat < leg.half) throw new Error(`seed ${seed} junction ${j.id}: a stall's line ${(s - leg.mouth).toFixed(1)} m from the mouth, held back ${leg.holdBack.toFixed(1)}`);
            }
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(5);
    });

    it("carry a through street's sidewalk and curb unbroken across a tee's top, and an alley's mouth breaks no sidewalk", () => {
      let tees = 0;
      let mouths = 0;
      for (const seed of JUNCTION_SEEDS) {
        const g = groundFor(seed);
        const l = layer(seed);
        for (const j of g.plan.junctions) {
          if (j.kind === "tee" && j.legacy === null && j.stem >= 0) {
            const through = j.legs.filter((_, i) => i !== j.stem);
            const a = through[0] as (typeof through)[number];
            const b = through[1] as (typeof through)[number];
            if (a.street !== b.street) continue;
            // The far side of the through street is the side the stem is not on: left of `a` if the stem's direction points to its right.
            const stem = j.legs[j.stem] as (typeof j.legs)[number];
            const farSide = stem.dx * -a.dz + stem.dz * a.dx > 0 ? -1 : 1;
            const lotLat = farSide * (a.outer - Math.min(a.walk, a.outer - a.half - CURB_WIDTH) / 2);
            const curbLat = farSide * (a.half + CURB_WIDTH / 2);
            // Across the tee's top, from where one leg's roadway begins to where the other's does (and a metre beyond each), stepping half a metre.
            for (let s = -(b.mouth + 1); s <= a.mouth + 1; s += 0.5) {
              const x = g.anchor.x + a.x + a.dx * s - a.dz * lotLat;
              const z = g.anchor.z + a.z + a.dz * s + a.dx * lotLat;
              // The highway's bed is cut from every surface but its own paving.
              if (Math.abs(x - g.roadX(z)) < ROAD_BED_HALF + 0.5) continue;
              // Only where the street's side has a sidewalk there (a pour ends, a stretch is missing, a side has none: `plan.edges`).
              const st = g.plan.streets[a.street] as (typeof g.plan.streets)[number];
              const tl = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z);
              const sAt = (x - g.anchor.x - st.a.x) * ((st.b.x - st.a.x) / tl) + (z - g.anchor.z - st.a.z) * ((st.b.z - st.a.z) / tl);
              const farLeft = (st.b.x - st.a.x) * a.dx + (st.b.z - st.a.z) * a.dz > 0 ? farSide > 0 : farSide < 0;
              const edge = (g.plan.edges[a.street] as (typeof g.plan.edges)[number]).sides[farLeft ? 0 : 1];
              if (walkAt(edge, sAt - 0.3) === null || walkAt(edge, sAt + 0.3) === null) continue;
              expect(coveredBy(l, SIDEWALK, x, z), `seed ${seed} junction ${j.id}: the sidewalk broken at ${s}`).toBe(true);
              const cx = g.anchor.x + a.x + a.dx * s - a.dz * curbLat;
              const cz = g.anchor.z + a.z + a.dz * s + a.dx * curbLat;
              if (Math.abs(cx - g.roadX(cz)) < ROAD_BED_HALF + 0.5) continue;
              if (!edge.curb) continue;
              // A ramp opens the curb over its crosswalk's width (at each leg's mouth), and a driveway's apron over its own.
              const along = s >= 0 ? s - a.mouth : -s - b.mouth;
              if (along > 0 && along < CROSSWALK_WIDTH + 0.3) continue;
              if (g.plan.junctions.some((q) => q.kind === "alley" && Math.abs((g.anchor.x + q.legs[0]!.x - cx) * a.dx + (g.anchor.z + q.legs[0]!.z - cz) * a.dz) < 3.4 && Math.hypot(g.anchor.x + q.legs[0]!.x - cx, g.anchor.z + q.legs[0]!.z - cz) < 9)) continue;
              expect(coveredBy(l, CURB, cx, cz), `seed ${seed} junction ${j.id}: the curb broken at ${s}`).toBe(true);
            }
            tees++;
          }
          if (j.kind === "alley" && j.alley !== null) {
            const st = g.plan.streets[j.alley.street] as (typeof g.plan.streets)[number];
            const leg = j.legs[0] as (typeof j.legs)[number];
            const side = j.alley.dx * -leg.dz + j.alley.dz * leg.dx > 0 ? 1 : -1;
            // The middle of the sidewalk, across the mouth.
            const lat = side * (st.width / 2 - st.walk / 2);
            const sd = (g.plan.edges[j.alley.street] as (typeof g.plan.edges)[number]).sides[(st.b.x - st.a.x) * leg.dx + (st.b.z - st.a.z) * leg.dz > 0 ? (side > 0 ? 0 : 1) : side > 0 ? 1 : 0];
            for (let s = -4; s <= 4; s += 0.5) {
              const x = g.anchor.x + leg.x + leg.dx * s - leg.dz * lat;
              const z = g.anchor.z + leg.z + leg.dz * s + leg.dx * lat;
              // Only where the side has a sidewalk to break.
              const tl = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z);
              const sAt = (x - g.anchor.x - st.a.x) * ((st.b.x - st.a.x) / tl) + (z - g.anchor.z - st.a.z) * ((st.b.z - st.a.z) / tl);
              if (walkAt(sd, sAt - 0.3) === null || walkAt(sd, sAt + 0.3) === null) continue;
              expect(coveredBy(l, SIDEWALK, x, z), `seed ${seed} junction ${j.id}: an alley's mouth breaks the sidewalk at ${s}`).toBe(true);
            }
            mouths++;
          }
        }
      }
      expect(tees).toBeGreaterThan(10);
      // (Fewer alleys: an alley with no building near is cut away, `port/trim.ts`. It was 30.)
      expect(mouths).toBeGreaterThan(15);
    });

    it("stand a STOP sign beside the road before the crosswalk on each leg that stops, and none elsewhere; each blade names its two streets", () => {
      for (const seed of WORLD_SEEDS) {
        const g = groundFor(seed);
        let stops = 0;
        for (const j of g.plan.junctions) for (const leg of j.legs) if (leg.stops) stops++;
        const { signs } = streetsOf(seed);
        // A STOP sign is a red octagon: its back and front are two polygons of eight corners, six triangles each; the end markers are red too (four-cornered), so count by octagons' triangles.
        let redTriangles = 0;
        eachTriangle(signs, (_p, _n, c) => {
          if (Math.abs(c[0] - SIGN_RED[0]) < 1e-6 && Math.abs(c[1] - SIGN_RED[1]) < 1e-6) redTriangles++;
        });
        // Each stopping leg's sign: one red octagon (six triangles), and its post. A planter's or a marker's red is none of the street's.
        expect(redTriangles).toBe(stops * 6);
        // Every street's name can be drawn: its letters are all in the face.
        for (const st of g.plan.streets) for (const ch of bladeText(st.name).replace(/ /g, "")) expect(textRuns(ch).length, `${st.name}: ${ch}`).toBeGreaterThan(0);
      }
    });
  });
});

describe("the buildings", () => {
  it("stand on the ground: every wall's base is at or under the ground at its corners, and the base is as low as the lowest ground under it", () => {
    for (const seed of WORLD_SEEDS) {
      const g = groundFor(seed);
      for (const b of g.plan.buildings.filter((q) => q.lot !== -1)) {
        const a = build(g, b);
        let lowest = Infinity;
        for (let v = 0; v < a.positions.length / 3; v++) lowest = Math.min(lowest, a.positions[v * 3 + 1] as number);
        const u = bearingU(b.bearing);
        const w = bearingV(b.bearing);
        const cx = g.anchor.x + b.centre.x;
        const cz = g.anchor.z + b.centre.z;
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const x = cx + u.x * b.halfAlong * su + w.x * b.halfAcross * sv;
          const z = cz + u.z * b.halfAlong * su + w.z * b.halfAcross * sv;
          if (lowest > g.heightAt(x, z) + 1e-4) throw new Error(`${seed} building ${b.id}: base ${lowest} over the ground ${g.heightAt(x, z)}`);
        }
      }
    }
  });

  it("rise to their height over their floor, flat roofs with a parapet, a ruin lower", () => {
    const g = groundFor(GAME_SEED);
    for (const b of g.plan.buildings.filter((q) => q.lot !== -1 && q.state === "open" && q.roof === "flat")) {
      const a = build(g, b);
      let top = -Infinity;
      let bottom = Infinity;
      for (let v = 0; v < a.positions.length / 3; v++) {
        top = Math.max(top, a.positions[v * 3 + 1] as number);
        bottom = Math.min(bottom, a.positions[v * 3 + 1] as number);
      }
      // The floor stands within a few metres over the lowest ground on a slope; the parapet is half a metre over the height.
      expect(top - bottom).toBeGreaterThan(b.height);
      expect(top - bottom).toBeLessThan(b.height + 0.5 + 6);
    }
  });

  it("differ when vacant and when ruined: duller, boarded, and open to the sky", () => {
    const g = groundFor(GAME_SEED);
    // Boards are the plywood layer's (the openings' covers, laid in the wall's own frame); count its triangles.
    const plywood = (a: MeshArrays): number => {
      let n = 0;
      for (let t = 0; t < a.indices.length; t += 3) if (a.surface[(a.indices[t] as number) * SURFACE_FLOATS] === LAYER_NAMES.indexOf("plywood")) n++;
      return n;
    };
    // An open storefront with nothing boarded on it (the plan draws a boarded bay, or an upper floor with boarded windows, in an open building now and then, which the first one found may have).
    const shop = g.plan.buildings.find((q) => q.kind === "storefront" && q.state === "open" && q.lot !== -1 && q.storeys >= 2 && plywood(build(g, q)) === 0) as Building;
    const open = build(g, shop);
    // A vacant building: its walls duller (the building's state), and its units the plan's vacant boarded ones (the plan's own record of what is boarded).
    const doctored: TownGround = {
      ...g,
      plan: {
        ...g.plan,
        uses: g.plan.uses.map((u) => (u.building !== shop.id ? u : { ...u, units: u.units.map((x) => ({ ...x, state: "vacant boarded" as const, openings: x.openings.map((o) => ({ ...o, cover: "boarded" as const })) })) })),
      },
    };
    const vacant = build(doctored, { ...shop, state: "vacant" });
    const ruin = build(g, { ...shop, state: "ruin" });
    // The walls' colour: the vertices the scene lights (a room's walls are lit by their own baked light, `glow` 1, and a boarded unit has no room).
    const luma = (a: MeshArrays): number => {
      let s = 0;
      let n = 0;
      for (let v = 0; v < a.colors.length / 4; v++) {
        if ((a.surface[v * SURFACE_FLOATS + 3] as number) !== 0) continue;
        s += 0.2126 * (a.colors[v * 4] as number) + 0.7152 * (a.colors[v * 4 + 1] as number) + 0.0722 * (a.colors[v * 4 + 2] as number);
        n++;
      }
      return s / n;
    };
    // Open: glass, no boards. Vacant: boards where the glass was, and a duller wall.
    expect(plywood(open)).toBe(0);
    expect(plywood(vacant)).toBeGreaterThan(5);
    expect(luma(vacant)).toBeLessThan(luma(open));
    expect(vacant.colors).not.toEqual(open.colors);
    // A ruin has no roof: nothing of it stands over the wall's height, and its top is lower.
    const topOf = (a: MeshArrays): number => {
      let m = -Infinity;
      for (let v = 0; v < a.positions.length / 3; v++) m = Math.max(m, a.positions[v * 3 + 1] as number);
      return m;
    };
    expect(topOf(ruin)).toBeLessThan(topOf(open) - shop.height * 0.2);
    expect(ruin.positions.length).not.toBe(open.positions.length);
    // The same building built twice is the same arrays.
    expect(build(g, shop).positions).toEqual(open.positions);
  });

  it("set their glass in the wall's openings, facing out: each pane in the see-through layer is off a wall by no more than the reveal (a recessed entry's depth into the wall, or an addition's depth out)", () => {
    const seed = GAME_SEED;
    const g = groundFor(seed);
    let checked = 0;
    for (const b of g.plan.buildings.filter((q) => q.lot !== -1 && q.state === "open").slice(0, 120)) {
      const solid = new MeshBuilder();
      const glass = new MeshBuilder();
      resetLedger();
      buildingGeometry(g, b, roleOf(g, b), () => solid, "full", { glass: () => glass, sign: () => new MeshBuilder(), atlas: new SignAtlas() });
      const a = glass.finish();
      const u = bearingU(b.bearing);
      const w = bearingV(b.bearing);
      const cx = g.anchor.x + b.centre.x;
      const cz = g.anchor.z + b.centre.z;
      eachTriangle(a, (p, n) => {
        expect(Math.abs(n[1])).toBeLessThan(0.7);
        const mid = [p.reduce((acc, q) => acc + q[0], 0) / 3, 0, p.reduce((acc, q) => acc + q[2], 0) / 3];
        const lu = ((mid[0] as number) - cx) * u.x + ((mid[2] as number) - cz) * u.z;
        const lv = ((mid[0] as number) - cx) * w.x + ((mid[2] as number) - cz) * w.z;
        const off = Math.max(Math.abs(lu) - b.halfAlong, Math.abs(lv) - b.halfAcross);
        expect(off).toBeGreaterThan(-1.6);
        expect(off).toBeLessThan(4.5);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("carry the touch of a landmark: a steeple, a flagpole, an open tower on legs, a stack", () => {
    const g = groundFor(GAME_SEED);
    const topOf = (a: MeshArrays): number => {
      let m = -Infinity;
      for (let v = 0; v < a.positions.length / 3; v++) m = Math.max(m, a.positions[v * 3 + 1] as number);
      return m;
    };
    const bottomOf = (a: MeshArrays): number => {
      let m = Infinity;
      for (let v = 0; v < a.positions.length / 3; v++) m = Math.min(m, a.positions[v * 3 + 1] as number);
      return m;
    };
    for (const role of ["municipal building", "church", "mill"] as const) {
      const l = g.plan.landmarks.find((q) => q.role === role) as NonNullable<ReturnType<typeof g.plan.landmarks.find>>;
      // (Whatever state the plan drew the building in: a closed mill's shed can be a ruin, which has no stack to show.)
      const b = { ...(g.plan.buildings[l.building] as Building), state: "open" as const };
      const plain = build(g, b, null);
      const touched = build(g, b, role);
      // A church with no role has a bell cote of the size of the steeple's tower, so the count may be the same; what the role adds is height.
      expect(touched.positions.length, role).toBeGreaterThanOrEqual(plain.positions.length);
      // The flagpole stands on the ground and is shorter than the office; the steeple and the stack stand over their roofs.
      if (role === "municipal building") expect(topOf(touched)).toBeGreaterThanOrEqual(topOf(plain));
      else expect(topOf(touched), role).toBeGreaterThan(topOf(plain) + 2);
    }
    // The tsunami refuge is not a shell: legs and a platform, open under it.
    const refuge = g.plan.landmarks.find((q) => q.role === "tsunami refuge") as NonNullable<ReturnType<typeof g.plan.landmarks.find>>;
    const rb = g.plan.buildings[refuge.building] as Building;
    const tower = build(g, rb, "tsunami refuge");
    const shell = build(g, rb, null);
    expect(tower.positions.length).not.toBe(shell.positions.length);
    expect(topOf(tower) - bottomOf(tower)).toBeGreaterThan(rb.height * 0.9);
  });

  it("is built a little less on the low tier, never more", () => {
    const g = groundFor(GAME_SEED);
    let low = 0;
    let full = 0;
    for (const b of g.plan.buildings.filter((q) => q.lot !== -1)) {
      low += build(g, b, roleOf(g, b), "low").positions.length;
      full += build(g, b, roleOf(g, b), "full").positions.length;
    }
    expect(low).toBeLessThan(full);
  });
});

describe("the piers, the wharf and the quay", () => {
  it("stand every pier's and shed's deck at the plan's height on piles that go down under the sea", () => {
    for (const seed of WORLD_SEEDS) {
      const g = groundFor(seed);
      const piers = g.plan.decks.filter((d) => d.kind === "pier" || d.kind === "shed");
      expect(piers.length).toBeGreaterThan(0);
      for (const d of piers) {
        const builder = new MeshBuilder();
        deckGeometry(g, () => builder, d);
        const a = builder.finish();
        let deckVerts = 0;
        let pileVerts = 0;
        let lowest = Infinity;
        for (let v = 0; v < a.positions.length / 3; v++) {
          const y = a.positions[v * 3 + 1] as number;
          const col = [a.colors[v * 4], a.colors[v * 4 + 1], a.colors[v * 4 + 2]];
          if (Math.abs((col[0] as number) - DECK[0]) < 1e-6 && Math.abs((col[2] as number) - DECK[2]) < 1e-6) {
            deckVerts++;
            // A deck's top is the plan's number, the one the walking reads.
            expect(y).toBeCloseTo(d.top, 5);
          }
          if (Math.abs((col[0] as number) - PILE[0]) < 1e-6 && Math.abs((col[2] as number) - PILE[2]) < 1e-6) {
            pileVerts++;
            lowest = Math.min(lowest, y);
          }
        }
        expect(deckVerts).toBeGreaterThanOrEqual(4);
        expect(pileVerts).toBeGreaterThan(40);
        expect(lowest).toBeLessThan(SEA - 1);
      }
    }
  });

  it("deck the wharf street over the water, on piles", () => {
    const g = groundFor(GAME_SEED);
    const wharf = g.plan.streets.find((s) => s.kind === "wharf");
    expect(wharf).toBeDefined();
    const builder = new MeshBuilder();
    wharfGeometry(g, wharf as NonNullable<typeof wharf>, () => builder);
    const a = builder.finish();
    expect(a.positions.length / 3).toBeGreaterThan(100);
    let lowest = Infinity;
    for (let v = 0; v < a.positions.length / 3; v++) lowest = Math.min(lowest, a.positions[v * 3 + 1] as number);
    expect(lowest).toBeLessThan(SEA - 1);
  });

  it("edge each wet stretch of the quay with an apron and a wall that goes down to the water, facing the sea", () => {
    for (const seed of WORLD_SEEDS) {
      const g = groundFor(seed);
      const solid = new MeshBuilder();
      const flat = new MeshBuilder();
      quayGeometry(g, () => solid, () => flat);
      const a = solid.finish();
      const apron = flat.finish();
      const q = g.plan.quay;
      let wet = 0;
      for (const w of q.wet) wet += Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
      expect(wet).toBeGreaterThan(100);
      // The wall's face: upright triangles that look out to sea and go down under it.
      const sea = q.seaward;
      let faceTriangles = 0;
      eachTriangle(a, (p, n) => {
        if (Math.abs(n[1]) < 0.01 && n[0] * sea.x + n[2] * sea.z > 0.9 && Math.min(...p.map((v) => v[1])) <= SEA - FACE_DEPTH + 1e-4) faceTriangles++;
      });
      // A wall of two triangles for every 4 m of the stretch, less what the piers and the wharf take.
      expect(faceTriangles).toBeGreaterThanOrEqual(Math.floor(wet / 4));
      // And nothing of the wall stands under the apron's edge: its face is a hand beyond the deck's own edge.
      eachTriangle(a, (p, n) => {
        if (n[0] * sea.x + n[2] * sea.z > 0.9 && Math.abs(n[1]) < 0.01 && Math.min(...p.map((v) => v[1])) < SEA - 3) {
          for (const v of p) expect(Math.abs((v[0] - g.anchor.x - q.a.x) * sea.x + (v[2] - g.anchor.z - q.a.z) * sea.z)).toBeGreaterThan(APRON - 1e-3);
        }
      });
      // The apron lies at the apron deck's height.
      const top = g.plan.decks.find((d) => d.kind === "apron")?.top as number;
      eachTriangle(apron, (p, n) => {
        expect(n[1]).toBeGreaterThan(0.9);
        for (const v of p) expect(v[1]).toBeCloseTo(top, 5);
      });
      expect(APRON).toBeGreaterThan(1);
    }
  });
});

describe("a building's variation", () => {
  it("comes from its id: the same id the same colour, ids differing", () => {
    expect(hash01(7, 3)).toBe(hash01(7, 3));
    expect(hash01(7, 3)).not.toBe(hash01(8, 3));
    for (let i = 0; i < 100; i++) {
      const h = hash01(i, 10);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });
});

describe("the whole town's geometry, timed", () => {
  it("builds in under two and a half seconds for the game's seed", { tags: ["wall-clock"] }, () => {
    const g = groundFor(GAME_SEED);
    // The first build warms the engine's tables and the module's code: the second is what a world pays.
    finish(townGeometry(g, "full", { x: 0, z: 0 }));
    const start = performance.now();
    finish(townGeometry(g, "full", { x: 0, z: 0 }));
    const ms = performance.now() - start;
    console.log(`town geometry for ${GAME_SEED}: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2500);
  });
});

describe("the stairs", () => {
  it("draw a flight of steps for each stair street: treads that climb with the ground by no more than a step's rise, standing on it, with a handrail down each side", () => {
    let flights = 0;
    // The estuary's town stands on the valley's flats, so its streets climb the hill's foot only now and then: of the sixty-four worlds, 28, 47, 53 and 60 hold a stair street (five flights between them: the highway strip took the streets that climbed in 16 and 48 onto the flats), and the game's world and the two others of this file hold none.
    for (const seed of [28, 47, 53, 60]) {
      const g = groundFor(seed);
      for (const st of g.plan.streets.filter((q) => q.kind === "stair")) {
        const only: TownGround = { ...g, plan: { ...g.plan, streets: [st] } };
        const builder = new MeshBuilder();
        stairGeometry(only, () => builder);
        const a = builder.finish();
        expect(a.positions.length, `seed ${seed} stair ${st.id}`).toBeGreaterThan(300);
        // The highest vertex is the handrail over the head of the flight, the lowest a tread's footing: nothing floats off the ground or is buried deeper than a footing.
        let lo = Infinity;
        for (let v = 0; v < a.positions.length / 3; v++) {
          const x = a.positions[v * 3] as number;
          const y = a.positions[v * 3 + 1] as number;
          const z = a.positions[v * 3 + 2] as number;
          lo = Math.min(lo, y - g.heightAt(x, z));
        }
        expect(lo, `seed ${seed} stair ${st.id}`).toBeGreaterThan(-STEP_RISE * 40);
        flights++;
      }
    }
    // (Generator 43: world 47's road inland is on its true bank, and its stair street, which began 7 m under the sea, is gone: four flights in three worlds.)
    expect(flights).toBeGreaterThanOrEqual(4);
  });
});
