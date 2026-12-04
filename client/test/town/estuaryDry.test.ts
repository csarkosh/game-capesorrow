/**
 * Nothing the plan lays stands in the estuary's water or on ground under the sea: every street's centre line (but the highway's, which crosses on its bridge, and a wharf's, which is a deck), every junction and every lot's
 * corners, on the world's own ground, over the played world, the forty test seeds, the one the map's sheet shows and ten more of the sixty-four small seeds. Two faults held it: the estuary plane's ramps ran below the quay where the road inland
 * stands within a few metres of the water (a pit 40 m deep behind the road, across the streets that cross the road), and a world whose road inland begins further inland than three stations from the narrows (world 47's) was
 * given the wrong bank.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { terrainVariant } from "@csarkosh/engine/sim/terrain";
import { inChannel, inEstuaryWater } from "../../src/sim/town/land.js";
import { ALL_SEEDS } from "./estuaryZones.js";
import { townFor } from "./sites.js";

/** The worlds past the sample's own where the faults were found (37 to 47 and 61 to 63 of the sixty-four small seeds). */
const MORE = [37, 40, 42, 43, 44, 46, 47, 61, 62, 63];
const SAMPLE: readonly number[] = [...ALL_SEEDS, ...MORE.filter((s) => !ALL_SEEDS.includes(s))];
/** A point is above the sea when the ground stands this much over it, metres (a quay's apron and a bank's foot stand 2 m or more). */
const DRY = 0.05;

describe("the plan's streets, junctions and lots over the estuary", () => {
  it("stand on ground over the sea and out of the estuary's water, in every world of the sample", () => {
    const sample = (terrainVariant("olympic") as NonNullable<ReturnType<typeof terrainVariant>>).sample as (seed: number, x: number, z: number) => { h: number };
    const bad: string[] = [];
    for (const seed of SAMPLE) {
      const { plan, site } = townFor(seed);
      const high = (p: { x: number; z: number }): number => sample(seed, site.anchor.x + p.x, site.anchor.z + p.z).h;
      const wet = (p: { x: number; z: number }): boolean => inEstuaryWater(site, p, 0) || inChannel(site, p, 0);
      for (const s of plan.streets) {
        if (s.kind === "highway" || s.kind === "wharf") continue;
        const len = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z);
        let under = 0;
        let water = 0;
        for (let t = 0; t <= len; t += 2) {
          const p = { x: s.a.x + ((s.b.x - s.a.x) * t) / len, z: s.a.z + ((s.b.z - s.a.z) * t) / len };
          if (high(p) < DRY) under += 2;
          if (wet(p)) water += 2;
        }
        if (under > 0 || water > 0) bad.push(`world ${seed}: street ${s.id} ${s.name} (${s.kind}): ${under} m on ground under the sea, ${water} m in the estuary's water`);
      }
      for (const j of plan.junctions) if (high(j) < DRY || wet(j)) bad.push(`world ${seed}: junction ${j.id} (${j.kind}) is over water`);
      for (const l of plan.lots) for (const q of l.polygon) if (high(q) < DRY || wet(q)) { bad.push(`world ${seed}: lot ${l.id} has a corner over water`); break; }
    }
    expect(bad).toEqual([]);
  }, 600000);
});
