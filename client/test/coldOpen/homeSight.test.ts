import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HALO, ROUTE_STRETCH, SIGHT_REACH, homeFor } from "../../src/game/coldOpen/home.js";
import { sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";

/**
 * Home in sight from the start, counted over the first 24 world seeds (a Play draws a new town each time): with no words on the screen a
 * home that cannot be seen gives the walk no goal. A flat is in plain sight by its whole building (`homeFlat.test.ts`); a house by its light. The skyline's test
 * knows the buildings only, not the trees, the ground or the fog, so a light further than `SIGHT_REACH` in a straight line may pass it and
 * still not be seen. Pinned as floors: how many towns have a home in sight within the reach, and how many in sight at all;
 * `HOME_SIGHT_TABLE=1` prints each town's line (the rule that chose it, in sight or not, how far in a straight line and along the
 * streets, where the light stands).
 */

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
/**
 * The towns of the 24 whose home is in sight from the start within the reach with an honest way (along the streets no more than
 * `ROUTE_STRETCH` times its straight distance), at least: what the choice reaches, pinned. On the estuary towns the houses stand 150 m
 * and more from the bar's door behind the downtown's fronts, and home is a flat in sight (the nearest that qualifies 150 m off or more,
 * else the farthest that qualifies): 21 of the 24, 65 to 222 m off. On
 * seeds 3, 10 and 23 every flat in sight stands too near the bar for the zoom to push in, and no house is in sight with an honest way:
 * home is a hidden house 421 to 463 m off along the streets, the opening's zoom pushing in along the way's first stretch.
 */
const WITHIN_FLOOR = 21;
/** The towns of the 24 whose home is in sight from the start at all (within the reach or beyond it, with an honest way), at least. */
const IN_SIGHT_FLOOR = 21;

describe("home's light from the start", () => {
  it(`is in sight from the bar's door within ${SIGHT_REACH} m in ${WITHIN_FLOOR} towns of 24 or more, and in sight at all in ${IN_SIGHT_FLOOR} or more`, () => {
    const lines: string[] = [];
    let inSight = 0;
    let within = 0;
    for (const seed of SEEDS) {
      const home = homeFor(seed);
      if (home === null) {
        lines.push(`| ${seed} | no home | | | | |`);
        continue;
      }
      const ground = walkGround(seed);
      // The eye stands on what the player stands on (a step at the bar's door); the skyline's buildings on the walk's ground.
      const foot = footGround(seed);
      const sky = townSkyline(seed, ground);
      const g = graphFor(mapDataFor(seed));
      const s = home.start;
      // A house checked here by the skyline itself, from the door or the street's middle beside it, to the light or its glow over it; a
      // flat is in sight by its building (`homeFlat.test.ts` checks it point by point).
      const mid = snapTo(g, "foot", s.x, s.z)!;
      const clear = home.kind === "flat" ? home.seen : [s, mid].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, foot.heightAt(e.x, e.z) + 1.6, e.z, home.porch.x, home.porch.y + up, home.porch.z)));
      expect(home.seen, `seed ${seed}`).toBe(clear);
      const straight = Math.hypot(home.porch.x - s.x, home.porch.z - s.z);
      if (clear) inSight++;
      if (clear && straight <= SIGHT_REACH) within++;
      const [along] = routeLengths(g, "foot", s.x, s.z, [home.porch]);
      expect(home.rule === "within" || home.rule === "flat", `seed ${seed}`).toBe(clear && straight <= SIGHT_REACH);
      // A light in sight has an honest way to it.
      if (clear) expect(along!, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
      lines.push(`| ${seed} | ${home.rule} | ${clear ? "in sight" : "hidden"} | ${Math.round(straight)} m | ${Math.round(along!)} m | ${home.light} of ${home.kind} #${home.building}, ${(home.porch.y - foot.heightAt(home.porch.x, home.porch.z)).toFixed(1)} m up |`);
    }
    if (process.env.HOME_SIGHT_TABLE) {
      console.info(`home in sight from the start within ${SIGHT_REACH} m: ${within} of ${SEEDS.length}; in sight at all: ${inSight}\n| Seed | Rule | Light | Straight | Along the streets | Where |\n|---|---|---|---|---|---|\n${lines.join("\n")}`);
    }
    expect(within).toBeGreaterThanOrEqual(WITHIN_FLOOR);
    expect(inSight).toBeGreaterThanOrEqual(IN_SIGHT_FLOOR);
  }, timeLimit(600_000));
});
