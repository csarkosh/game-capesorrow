/**
 * The forest's places over the project's 41 worlds (`test/town/estuaryZones.ts`'s `ALL_SEEDS`), cells `i` 0..11, `j` -12..11 (288 cells a world): every place is `ROAD_KEEP` or more inland of the highway's
 * centre line, clear of the town's reach by its margin and `SEA_MIN` or more over the sea, and every record (kind, variant, facing, reason) is re-derived by this test's own plain code from the rules.
 * One line a world is printed: the counts by kind and by reason.
 */
import "../../src/terrain.js";
import { inlandRoadAt, inlandRoadValley, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { cellHash, GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { KIND_CABIN, KIND_CAMP, KIND_LOOKOUT, KIND_NONE, WHY_FAR, WHY_LOW, WHY_NO_GLADE, WHY_PLACE, WHY_ROAD, WHY_STEEP, WHY_TOWN, WHY_VALLEY } from "../../src/sim/forest/kinds.js";
import { FOREST_MAX_X, PLACE_FACING, PLACE_H, PLACE_KIND, PLACE_VARIANT, PLACE_WHY, PLACE_X, PLACE_Z, ROAD_KEEP, SEA_MIN, SLOPE_MAX, SLOPE_REACH, TOP_OVER, TOP_REACH, TOWN_MARGIN, VALLEY_NEAR, VALLEY_OVER, forestPlace } from "../../src/sim/forest/record.js";
import { FOREST_SALT } from "../../src/sim/forest/tunables.js";
import { beyondTown } from "../../src/sim/town/clearing.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const h = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;

/** The rules, written out plainly: [why, kind, variant, facing]. */
function expected(seed: number, i: number, j: number): [number, number, number, number] {
  if (!gladeInto(seed, i, j)) return [WHY_NO_GLADE, KIND_NONE, 0, 0];
  const x = GLADE_R[0] as number;
  const z = GLADE_R[1] as number;
  if (x > FOREST_MAX_X) return [WHY_FAR, KIND_NONE, 0, 0];
  for (const [dx, dz] of [[0, 0], [TOWN_MARGIN, 0], [-TOWN_MARGIN, 0], [0, TOWN_MARGIN], [0, -TOWN_MARGIN]]) if (!beyondTown(seed, x + (dx as number), z + (dz as number))) return [WHY_TOWN, KIND_NONE, 0, 0];
  if (x < roadCenterX(seed, z) + ROAD_KEEP) return [WHY_ROAD, KIND_NONE, 0, 0];
  const g = h(seed, x, z);
  if (g < SEA_MIN) return [WHY_LOW, KIND_NONE, 0, 0];
  const k0 = inlandRoadValley(seed, z);
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const r = inlandRoadAt(seed, k, x);
    if (r !== null && Math.abs(r.centreZ - z) < VALLEY_NEAR && g < r.grade + VALLEY_OVER) return [WHY_VALLEY, KIND_NONE, 0, 0];
  }
  let slope = 0;
  for (const [dx, dz] of [[SLOPE_REACH, 0], [-SLOPE_REACH, 0], [0, SLOPE_REACH], [0, -SLOPE_REACH]]) slope = Math.max(slope, Math.abs(h(seed, x + (dx as number), z + (dz as number)) - g) / SLOPE_REACH);
  if (slope > SLOPE_MAX) return [WHY_STEEP, KIND_NONE, 0, 0];
  const facing = (cellHash(seed, i, j) >>> 4) & 15;
  const top = [[TOP_REACH, 0], [-TOP_REACH, 0], [0, TOP_REACH], [0, -TOP_REACH]].every(([dx, dz]) => h(seed, x + (dx as number), z + (dz as number)) < g - TOP_OVER);
  const m = ((i + 2 * j) % 4 + 4) % 4;
  if (top) return [WHY_PLACE, KIND_LOOKOUT, m, facing];
  const even = ((i + 2 * j) % 2 + 2) % 2 === 0;
  return [WHY_PLACE, even ? KIND_CABIN : KIND_CAMP, (((j + (cellHash(seed ^ FOREST_SALT, i, 0) & 3)) % 4) + 4) % 4, facing];
}

describe("the forest's places over the 41 worlds", () => {
  it("holds the rules in every world, and between 15 and 45 percent of all cells hold a place", () => {
    expect(ALL_SEEDS.length).toBe(41);
    let cells = 0;
    let places = 0;
    const least: number[] = [];
    for (const seed of ALL_SEEDS) {
      const kinds = new Int32Array(4);
      const whys = new Int32Array(8);
      for (let i = 0; i <= 11; i++) for (let j = -12; j <= 11; j++) {
        const s = forestPlace(seed, i, j);
        const want = expected(seed, i, j);
        const got = [PLACE_WHY[s], PLACE_KIND[s], PLACE_VARIANT[s], PLACE_FACING[s]];
        if (got.join() !== want.join()) throw new Error(`seed ${seed} cell ${i},${j}: got ${got.join()} want ${want.join()}`);
        cells++;
        kinds[PLACE_KIND[s] as number] = (kinds[PLACE_KIND[s] as number] as number) + 1;
        whys[PLACE_WHY[s] as number] = (whys[PLACE_WHY[s] as number] as number) + 1;
        if (PLACE_WHY[s] !== WHY_PLACE) continue;
        places++;
        const x = PLACE_X[s] as number;
        const z = PLACE_Z[s] as number;
        expect(x, `seed ${seed} cell ${i},${j} inland of the highway`).toBeGreaterThanOrEqual(roadCenterX(seed, z) + ROAD_KEEP);
        expect(beyondTown(seed, x, z) && beyondTown(seed, x + TOWN_MARGIN, z) && beyondTown(seed, x - TOWN_MARGIN, z) && beyondTown(seed, x, z + TOWN_MARGIN) && beyondTown(seed, x, z - TOWN_MARGIN)).toBe(true);
        expect(PLACE_H[s] as number).toBeGreaterThanOrEqual(SEA_MIN);
      }
      least.push((kinds[1] as number) + (kinds[2] as number) + (kinds[3] as number));
      process.stderr.write(`seed ${seed}: cabin ${kinds[KIND_CABIN]} camp ${kinds[KIND_CAMP]} lookout ${kinds[KIND_LOOKOUT]} | place ${whys[WHY_PLACE]} no-glade ${whys[WHY_NO_GLADE]} steep ${whys[WHY_STEEP]} low ${whys[WHY_LOW]} road ${whys[WHY_ROAD]} valley ${whys[WHY_VALLEY]} town ${whys[WHY_TOWN]} far ${whys[WHY_FAR]}\n`);
    }
    process.stderr.write(`all: ${places} places in ${cells} cells (${((100 * places) / cells).toFixed(1)} percent), the fewest in a world ${Math.min(...least)}\n`);
    expect(cells).toBe(41 * 288);
    expect(places / cells).toBeGreaterThan(0.15);
    expect(places / cells).toBeLessThan(0.45);
    for (const n of least) expect(n).toBeGreaterThanOrEqual(20);
  }, 600_000);
});
