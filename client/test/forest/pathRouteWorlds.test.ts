/** The routes over the project's 41 worlds, cells i 0..7, j -8..7: every station of every piece keeps every land keep-out, re-derived here; one line a world. */
import "../../src/terrain.js";
import { inlandRoadAt, inlandRoadValley, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { LINK_EAST, LINK_NORTH, linkIn, linkStations } from "../../src/sim/forest/path.js";
import { FOREST_MAX_X } from "../../src/sim/forest/record.js";
import { beyondTown } from "../../src/sim/town/clearing.js";
import { CLIMB_MAX, HIGHWAY_CLEAR, PIECE_MIN, ROAD_CLEAR, WATER_MIN, routeLink } from "../../src/game/forest/pathRoute.js";
import { WORLDS } from "../roadside/worlds.js";

describe("the routes over 41 worlds", () => {
  it("keep every keep-out at every station, and keep at least half the stations overall", () => {
    let all = 0;
    let kept = 0;
    let linksAll = 0;
    for (const seed of WORLDS) {
      let links = 0;
      let pieces = 0;
      let stations = 0;
      let keptHere = 0;
      for (let i = 0; i < 8; i++) for (let j = -8; j < 8; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
        if (!linkIn(seed, i, j, kind)) continue;
        links++;
        stations += linkStations(seed, i, j, kind);
        for (const p of routeLink(seed, i, j, kind).pieces) {
          pieces++;
          keptHere += p.xs.length;
          let len = 0;
          for (let k = 0; k < p.xs.length; k++) {
            const x = p.xs[k] as number;
            const z = p.zs[k] as number;
            expect(x).toBeLessThanOrEqual(FOREST_MAX_X);
            const h = elevationSampleAt(seed, x, z).h;
            expect(h).toBe(p.hs[k]);
            expect(h, `seed ${seed} water`).toBeGreaterThanOrEqual(WATER_MIN);
            expect(beyondTown(seed, x, z), `seed ${seed} town`).toBe(true);
            expect(Math.abs(x - roadCenterX(seed, z)), `seed ${seed} highway`).toBeGreaterThanOrEqual(HIGHWAY_CLEAR);
            const k0 = inlandRoadValley(seed, z);
            for (let q = k0 - 1; q <= k0 + 1; q++) {
              const road = inlandRoadAt(seed, q, x);
              if (road !== null) expect(Math.abs(road.centreZ - z), `seed ${seed} valley road`).toBeGreaterThanOrEqual(ROAD_CLEAR);
            }
            if (k > 0) {
              const d = Math.hypot(x - (p.xs[k - 1] as number), z - (p.zs[k - 1] as number));
              len += d;
              expect(Math.abs(h - (p.hs[k - 1] as number)) / d).toBeLessThanOrEqual(CLIMB_MAX + 1e-9);
            }
          }
          expect(len).toBeGreaterThanOrEqual(PIECE_MIN);
        }
      }
      all += stations;
      kept += keptHere;
      linksAll += links;
      process.stderr.write(`seed ${seed}: ${links} links, ${pieces} pieces, ${stations ? ((100 * keptHere) / stations).toFixed(1) : "0"} percent kept\n`);
    }
    process.stderr.write(`all worlds: ${linksAll} links, ${((100 * kept) / all).toFixed(1)} percent kept\n`);
    expect(kept / all).toBeGreaterThanOrEqual(0.5);
  }, 900_000);
});
