import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HALO, HOME_FAR, HOME_NEAR, homeFor } from "../../src/game/coldOpen/home.js";
import { sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";

/**
 * Home's light in sight from the start, counted over the first 24 world seeds (a Play draws a new town each time): the arrival is "far up
 * the street, a lit porch light", and with no words on the screen a light that cannot be seen gives the walk no goal. The count is pinned
 * as a floor, and how many of those are 300 to 700 m off along the streets; `HOME_SIGHT_TABLE=1` prints each town's line (in sight or
 * not, how far along the streets, where the light stands).
 */

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
/**
 * The towns of the 24 whose light is in sight from the start, at least: what the choice reaches, pinned. The five that miss (5, 6, 8,
 * 16 and 22) have no house whose porch or upper window is in sight from the bar's door within 700 m along the streets: the downtown's
 * fronts close the view (seed 16's first houses in sight are over a kilometre off); each of them has a hidden home 460 to 540 m off.
 */
const IN_SIGHT_FLOOR = 19;
/**
 * Of those, the towns whose light in sight is in the span, 300 to 700 m along the streets, at least. The other six (3, 4, 10, 12, 17 and
 * 23) have none in sight in the span, and take one in sight 140 to 270 m off, in the nearer spans.
 */
const IN_SPAN_FLOOR = 13;

describe("home's light from the start", () => {
  it(`is in sight from the bar's door in ${IN_SIGHT_FLOOR} towns of 24 or more, ${IN_SPAN_FLOOR} or more of them 300 to 700 m off`, () => {
    const lines: string[] = [];
    let inSight = 0;
    let inSpan = 0;
    for (const seed of SEEDS) {
      const home = homeFor(seed);
      if (home === null) {
        lines.push(`${seed}: no home`);
        continue;
      }
      const ground = walkGround(seed);
      const sky = townSkyline(seed, ground);
      const g = graphFor(mapDataFor(seed));
      const s = home.start;
      // Checked here by the skyline itself, from the door or the street's middle beside it, to the light or its glow over it.
      const mid = snapTo(g, "foot", s.x, s.z)!;
      const clear = [s, mid].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, ground.heightAt(e.x, e.z) + 1.6, e.z, home.porch.x, home.porch.y + up, home.porch.z)));
      expect(home.seen, `seed ${seed}`).toBe(clear);
      if (clear) inSight++;
      const [along] = routeLengths(g, "foot", s.x, s.z, [home.porch]);
      if (clear && along! >= HOME_NEAR && along! <= HOME_FAR) inSpan++;
      lines.push(`${seed}: ${clear ? "in sight" : "hidden"}, ${Math.round(along!)} m along the streets (${Math.round(Math.hypot(home.porch.x - s.x, home.porch.z - s.z))} m straight), at the ${home.light} of house #${home.building}, ${(home.porch.y - ground.heightAt(home.porch.x, home.porch.z)).toFixed(1)} m up`);
    }
    if (process.env.HOME_SIGHT_TABLE) console.info(`home in sight from the start: ${inSight} of ${SEEDS.length}, ${inSpan} of them in the span\n${lines.join("\n")}`);
    expect(inSight).toBeGreaterThanOrEqual(IN_SIGHT_FLOOR);
    expect(inSpan).toBeGreaterThanOrEqual(IN_SPAN_FLOOR);
  }, timeLimit(600_000));
});
