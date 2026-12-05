/**
 * What stands beside the highway where the road inland of a valley leaves it (`Bridge.cross`, `valleyCrossOf`): the guardrail of the bridge's approach, its posts, the post line and the power line's poles keep out of the whole of the road's bed and a margin,
 * at k = -2, -1, 1, 2 of seed 20261121 (valley mouths: k=-2 road side +1, k=-1 side -1, k=1 side +1, k=2 side -1), and the rail still stands past it. A car's circles go across the road's full width at the mouth, from the road to the highway and back.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import { LAND, NOTHING, P0, SLOT_PANELS, slotTable, type SlotTable } from "../../src/sim/furniture/slots.js";
import { constrainFurniture } from "../../src/sim/furniture/lookup.js";
import { bridgeOfValley, constrainBridge, constrainPylons } from "../../src/sim/town/bridgeDeck.js";
import { FURNITURE_SLOT_STATIONS, FURNITURE_STATION, ROADSIDE_FURNITURE_TUNABLES } from "../../src/sim/town/furnitureTuning.js";
import { polesIn } from "../../src/sim/town/powerLine.js";
import { roadStartOf } from "../../src/sim/town/valleyRoad.js";

const SEED = 20261121;
const VALLEYS: readonly number[] = [-2, -1, 1, 2];
const SLOT = FURNITURE_SLOT_STATIONS * FURNITURE_STATION;

function slotsOver(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let s = Math.floor(lo / SLOT); s <= Math.floor(hi / SLOT); s++) out.push(s);
  return out;
}

/** The land side's panels of a slot: [low z, high z] of each run of rail. */
function panels(t: SlotTable): [number, number][] {
  const out: [number, number][] = [];
  for (let p = 0; p < SLOT_PANELS; p++) {
    const i = p + P0;
    if (((t.flags[LAND] as Uint8Array)[i] as number) === 0) continue;
    out.push([(t.za[LAND] as Float64Array)[i] as number, (t.zb[LAND] as Float64Array)[i] as number]);
  }
  return out;
}

describe("the highway's roadside where a valley's road leaves it", () => {
  for (const k of VALLEYS) {
    const b = bridgeOfValley(SEED, k) as NonNullable<ReturnType<typeof bridgeOfValley>>;
    const cross = b.cross as readonly [number, number];
    const end = (b.mouth as NonNullable<typeof b.mouth>).end;
    it(`valley ${k}: the bridge knows the crossing, which holds the road's whole bed at the rail's and the poles' x`, () => {
      expect(cross).toBeDefined();
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      for (let dx = 0; dx <= 14; dx += 1) {
        const r = inlandRoadAt(SEED, k, s.x + dx) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        expect(r.centreZ - ROAD_BED_HALF - 1).toBeGreaterThan(cross[0]);
        expect(r.centreZ + ROAD_BED_HALF + 1).toBeLessThan(cross[1]);
      }
    });
    it(`valley ${k}: no run of guardrail, no post and no rail post stands in the crossing, and the rail still stands 15 m past it`, () => {
      let edge = false;
      let reach = 0;
      for (const slot of slotsOver(cross[0] - 80, cross[1] + 80)) {
        const t = slotTable(SEED, slot);
        for (const [za, zb] of panels(t)) {
          expect(zb > cross[0] && za < cross[1], `a run ${za.toFixed(1)} to ${zb.toFixed(1)} meets ${cross[0].toFixed(1)} to ${cross[1].toFixed(1)}`).toBe(false);
          // The rail past the crossing, away from the bridge: 15 m of it.
          if (end === "B") {
            if (Math.abs(za - cross[1]) < 0.01) edge = true;
            reach = Math.max(reach, zb - cross[1]);
          } else {
            if (Math.abs(zb - cross[0]) < 0.01) edge = true;
            reach = Math.max(reach, cross[0] - za);
          }
        }
        for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
          const z = (slot * FURNITURE_SLOT_STATIONS + e) * FURNITURE_STATION;
          if (z > cross[0] && z < cross[1]) expect(t.land[e], `a post at ${z}`).toBe(NOTHING);
        }
      }
      expect(edge, "a run ends at the crossing's edge, a proper end").toBe(true);
      expect(reach, "and goes on 15 m past it").toBeGreaterThan(15);
    });
    it(`valley ${k}: a car's circles cross the road's full width at the mouth, from the road to the highway and back, with nothing solid in the way`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      const still = { x: 0, y: 0, z: 0 };
      for (const off of [-4, 0, 4]) {
        for (let x = s.x + 60; x >= s.x - 2; x -= 0.25) {
          const r = inlandRoadAt(SEED, k, Math.max(x, s.x)) as NonNullable<ReturnType<typeof inlandRoadAt>>;
          const z = r.centreZ + off;
          const p = { x, y: b.gradeAt(z) + PLAYER_HALF.y + 0.1, z };
          expect(constrainFurniture(SEED, { ...p }, { ...still }, CAR_RADIUS), `furniture at x ${x} offset ${off}`).toBe(false);
          expect(constrainBridge(SEED, { ...p }, { ...still }, undefined, CAR_RADIUS), `rail at x ${x} offset ${off}`).toBe(false);
          expect(constrainPylons(SEED, { ...p }, { ...still }, undefined, CAR_RADIUS), `pylon at x ${x} offset ${off}`).toBe(false);
        }
      }
    });
    it(`valley ${k}: no pole stands within the road's bed and a metre`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      for (const pole of polesIn(SEED, cross[0] - 100, cross[1] + 100)) {
        if (pole.x < s.x - 1) continue;
        const r = inlandRoadAt(SEED, k, pole.x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        expect(Math.abs(pole.z - r.centreZ), `a pole at ${pole.x.toFixed(1)}, ${pole.z.toFixed(1)}`).toBeGreaterThan(ROAD_BED_HALF + 1);
      }
    });
  }
  it("raises the furniture's version to 3", () => {
    expect(ROADSIDE_FURNITURE_TUNABLES.ROADSIDE_FURNITURE_GEN).toBe(3);
  });
});
