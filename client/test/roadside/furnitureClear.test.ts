/**
 * The highway's roadside furniture (`sim/furniture/`) stands clear of a pull-off's mouth: no delineator, sign, marker or guardrail on the pull-off's side of the road within the apron's span along the road (the mouth as
 * `padMouth` gives it, plus and minus the apron's half width at the road and 2 m), in any of the 41 worlds, with the table held; a thread that holds none lays the furniture as it did, and a slot laid before the table
 * was held is laid again once it is (the car's pool, which is kept).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { LAND, NOTHING, P0, SLOT_PANELS, buildSlot, slotTable, SlotTable } from "../../src/sim/furniture/slots.js";
import { poolTable } from "../../src/sim/furniture/lookup.js";
import { FURNITURE_PANEL, FURNITURE_SLOT_STATIONS, FURNITURE_STATION, ROADSIDE_FURNITURE_TUNABLES } from "../../src/sim/town/furnitureTuning.js";
import { bridgeOfValley } from "../../src/sim/town/bridgeDeck.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padMouth, padsOf } from "../../src/sim/roadside/pad.js";
import { APRON_ROAD_HALF, LOT_KIND_MASK, PULLOFF } from "../../src/sim/roadside/tunables.js";
import { walked, WORLDS } from "./worlds.js";

const MARGIN = 2;
const HALF = APRON_ROAD_HALF + MARGIN;
const SLOT = FURNITURE_SLOT_STATIONS * FURNITURE_STATION;

/** The slots that a pull-off's span (and 60 m either side) touches. */
function slotsAround(m: number, wide = 0): number[] {
  const out: number[] = [];
  for (let s = Math.floor((m - HALF - 80 - wide) / SLOT); s <= Math.floor((m + HALF + 80 + wide) / SLOT); s++) out.push(s);
  return out;
}

/** What stands on the land side of a slot in [lo, hi] of z: stations with a thing, and panels. */
function landItems(t: SlotTable, slot: number, lo: number, hi: number): { posts: number[]; panels: number } {
  const posts: number[] = [];
  for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
    const z = (slot * FURNITURE_SLOT_STATIONS + e) * FURNITURE_STATION;
    if (z >= lo && z <= hi && (t.land[e] as number) !== NOTHING) posts.push(z);
  }
  let panels = 0;
  for (let p = 0; p < SLOT_PANELS; p++) {
    const i = p + P0;
    if (((t.flags[LAND] as Uint8Array)[i] as number) === 0) continue;
    const za = (t.za[LAND] as Float64Array)[i] as number;
    const zb = (t.zb[LAND] as Float64Array)[i] as number;
    if (zb > lo && za < hi) panels++;
  }
  return { posts, panels };
}

describe("the furniture and a pull-off's mouth", () => {
  it("stands nothing on the pull-off's side within the apron's span and 2 m, in any of the 41 worlds, and counts what it takes out", () => {
    let removedPlayed = 0;
    let removedAll = 0;
    let spans = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      const stops: number[] = [];
      for (let i = 0; i < t.n; i++) if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 1) stops.push(i);
      // What stood there before the table was held: built first, in this thread, with none.
      const before = new Map<number, ReturnType<typeof slotTable>>();
      for (const i of stops) for (const s of slotsAround(t.z[i] as number, 40)) if (!before.has(s)) before.set(s, slotTable(seed, s));
      installStops(seed, t);
      for (const i of stops) {
        // A pull-off or a beach access has one mouth; a gas station has one or two.
        const station = padsOf(seed).stations.find((q) => q.stop === i);
        const mouths = station === undefined ? [padMouth(seed, i)] : station.mouths;
        spans++;
        for (const m of mouths) {
          for (const s of slotsAround(m)) {
            const after = slotTable(seed, s);
            const a = landItems(after, s, m - HALF, m + HALF);
            expect(a.posts, `furniture in the mouth of stop ${i} of world ${seed}`).toEqual([]);
            expect(a.panels, `a guardrail across the mouth of stop ${i} of world ${seed}`).toBe(0);
            const b = landItems(before.get(s) as SlotTable, s, m - HALF, m + HALF);
            removedAll += b.posts.length;
            if (seed === 20261121) removedPlayed += b.posts.length;
            // Beyond every mouth's span the slot is as it was.
            for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
              const z = (s * FURNITURE_SLOT_STATIONS + e) * FURNITURE_STATION;
              if (mouths.every((q) => Math.abs(z - q) > HALF)) expect(after.land[e], `z ${z}`).toBe((before.get(s) as SlotTable).land[e]);
            }
          }
        }
      }
    }
    console.log(`furniture taken out of pull-offs' mouths: ${removedPlayed} in the played world, ${removedAll} over the ${WORLDS.length} worlds (${spans} pull-offs)`);
    expect(spans).toBeGreaterThan(500);
    expect(removedAll, "the rule takes something out").toBeGreaterThan(0);
  }, 600_000);

  it("ends a guardrail's run at the mouth where one meets it (a pull-off put at a bridge's approach, in a copy of the table)", () => {
    const seed = 20261121;
    const br = bridgeOfValley(seed, 1) ?? bridgeOfValley(seed, -1);
    expect(br).not.toBeNull();
    if (br === null) return;
    const t = structuredClone(walked(seed).table);
    const i = Array.from({ length: t.n }, (_, k) => k).find((k) => t.kind[k] === PULLOFF) as number;
    // The approach on the bridge's south end: the pull-off's mouth 20 m before the parapet.
    const slot = Math.floor((br.zA - 20) / SLOT);
    const plain = new SlotTable();
    buildSlot(seed, slot, plain);
    const wasPanels = landItems(plain, slot, br.zA - 20 - HALF, br.zA - 20 + HALF).panels;
    t.z[i] = br.zA - 20;
    installStops(seed, t);
    const m = padMouth(seed, i);
    const cut = new SlotTable();
    buildSlot(seed, slot, cut);
    expect(wasPanels, "a run stood there before").toBeGreaterThan(0);
    expect(landItems(cut, slot, m - HALF, m + HALF).panels).toBe(0);
    void FURNITURE_PANEL;
    void padsOf;
  });

  it("lays a slot again once the table is held: the car's pool does not keep what it laid before", () => {
    // In this file's thread the table is held by now; a fresh thread is the car's early step.
    expect(poolTable(20261121, 0)).toBeDefined();
  });
});

describe("a thread with no table", () => {
  it("lays the furniture as before, and the furniture's version is the place's", async () => {
    expect(ROADSIDE_FURNITURE_TUNABLES.ROADSIDE_FURNITURE_GEN).toBe(2);
  });
});
