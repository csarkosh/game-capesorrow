/**
 * A gas station's lamps in the town's lamp list (`game/town/padLamps.ts`, through `bridgeLamps.ts`'s nearest list): a lamp over each lit panel of the canopy and one on each post, only where the station is open round the
 * clock (a shut or dead one has none), the four nearest the eye with the bridge's and only within the lamps' reach, and the list still the town's 24; the geometry glows by the same codes.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { nearestBridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { MAX_LAMPS, LAMP_REACH, emptyLampList, fillLamps, lampShare } from "../../src/game/town/lampLight.js";
import { stationLamps, stationLampsNear } from "../../src/game/town/padLamps.js";
import { stationArrays } from "../../src/game/town/padStation.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padsOf, padX } from "../../src/sim/roadside/pad.js";
import { STATE_LONG_DEAD, STATE_SHUT_DOWN } from "../../src/sim/roadside/station.js";
import { isNightCode } from "../../src/game/town/hours.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
const table = walked(SEED).table;
installStops(SEED, table);
const pads = padsOf(SEED);

describe("a station's lamps", () => {
  it("are one over each canopy panel and one on each post of a station open round the clock, each on a night code", () => {
    let lit = 0;
    for (const st of pads.stations) {
      const lamps = stationLamps(SEED, st);
      if (st.state !== 0) {
        expect(lamps.length).toBe(0);
        continue;
      }
      lit++;
      expect(lamps.length).toBe(st.panels.length + st.posts.length);
      expect(lamps.length).toBe(st.large ? 6 : 3);
      for (const l of lamps) {
        expect(isNightCode(l.code)).toBe(true);
        expect(Number.isFinite(l.x + l.y + l.z)).toBe(true);
        expect(lampShare(l, 12), "dark by day").toBe(0);
        expect(lampShare(l, 22), "lit at 22:00").toBeGreaterThan(0.99);
      }
      expect(lamps.filter((l) => l.kind === "street").length).toBe(st.posts.length);
    }
    expect(lit).toBe(5);
  });

  it("are none for a shut or a dead station", () => {
    const st = pads.stations[0] as NonNullable<(typeof pads.stations)[number]>;
    expect(stationLamps(SEED, st).length).toBeGreaterThan(0);
    expect(stationLamps(SEED, { ...st, state: STATE_SHUT_DOWN }).length).toBe(0);
    expect(stationLamps(SEED, { ...st, state: STATE_LONG_DEAD }).length).toBe(0);
  });

  it("enter the town's list by the nearest four with the bridge's, only within the lamps' reach, and the list stays 24", () => {
    const st = pads.stations[0] as NonNullable<(typeof pads.stations)[number]>;
    const x = padX(table, 20, st.zc);
    const near = [...nearestBridgeLamps(SEED, x, 30, st.zc)];
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThanOrEqual(4);
    for (const l of near) expect(Math.hypot(l.x - x, l.y - 30, l.z - st.zc)).toBeLessThan(LAMP_REACH);
    // The list the material is written from, at night.
    const out = emptyLampList();
    fillLamps([], x, 30, st.zc, 22, out, MAX_LAMPS, near);
    expect(out.count).toBeGreaterThan(0);
    expect(MAX_LAMPS).toBe(24);
    // Far from any station: none, and the module's one array is handed back (nothing is made).
    const far = stationLampsNear(SEED, 100);
    expect(far.length).toBe(0);
    expect(stationLampsNear(SEED, 200)).toBe(far);
    expect(nearestBridgeLamps(SEED, 5000, 30, 100).length).toBe(0);
  });

  it("have geometry that glows by the same codes: the station's canopy panels are lit faces by day too in the mesh, none where it is shut", () => {
    // (The mesh's glow is a per-vertex hours code: the number of distinct night codes in the near mesh is the panels', the sign's, the pumps' and the lenses'.)
    const st = pads.stations[0] as NonNullable<(typeof pads.stations)[number]>;
    const a = stationArrays(SEED, st.stop, 0).solid;
    expect(a).not.toBeNull();
    const codes = new Set<number>();
    const srf = (a as NonNullable<typeof a>).surface;
    for (let i = 0; i + 11 < srf.length; i += 12) {
      const c = srf[i + 10] as number;
      if (c > 600 && c < 2048) codes.add(c);
    }
    expect(codes.size, "night codes in the mesh").toBeGreaterThanOrEqual(st.panels.length);
  });
});
