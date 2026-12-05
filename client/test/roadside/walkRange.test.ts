/**
 * The walk over a run of slots (`walkSlots`) is the same walk as the home one over its own slots: the home walk is it with the home range, and any other run gives, slot by slot, the drafts the whole walk gives for
 * those slots. What a stage that cuts the highway into windows leans on: a window's candidates are the whole walk's, whichever slots it was made over.
 *
 * Two things differ near the ends of a run and are left out of the comparison: a beach access's way down is planned from the centre line, which the strip holds only 30 m past the run, and the way reads up to
 * about 100 m past the footprint; so a beach candidate within two slots of an end of the run may be judged on a shorter line. Everything else a slot's drafts are made of lies within 30 m of the slot.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { SLOT_FIRST, TIERS } from "../../src/sim/roadside/tunables.js";
import { SIDES, SLOTS, VARIANTS, draftAt, walkSlots, walkWorld, type Drafts } from "../../src/sim/roadside/walk.js";

/** A slot's drafts as plain numbers: its per-slot records, then every draft of every side, variant and tier. */
function slotOf(d: Drafts, slot: number): number[] {
  const si = slot - d.slotFirst;
  const out: number[] = [d.blocked[si] as number, d.hRoad[si] as number, d.gradeMax[si] as number, d.shoreMin[si] as number, d.pathMean[si] as number];
  for (let side = 0; side < SIDES; side++) {
    for (let variant = 0; variant < VARIANTS; variant++) {
      for (let tier = 0; tier < TIERS; tier++) {
        const at = draftAt(si, side, variant, tier);
        out.push(d.z[at] as number, d.cut[at] as number, d.p90[at] as number, d.score[at] as number, d.h0[at] as number, d.sa[at] as number, d.sc[at] as number, d.terraced[at] as number, d.way[at] as number);
      }
    }
  }
  return out;
}

describe("the walk over a run of slots", () => {
  it("is the home walk when the run is the home slots: every array the same", () => {
    const seed = 20261121;
    const a = walkWorld(seed);
    const b = walkSlots(seed, SLOT_FIRST, SLOTS);
    expect(b.slotFirst).toBe(SLOT_FIRST);
    expect(b.slotCount).toBe(SLOTS);
    expect(a.slotFirst).toBe(SLOT_FIRST);
    expect(a.slotCount).toBe(SLOTS);
    for (const key of ["blocked", "hRoad", "gradeMax", "shoreMin", "pathMean", "z", "cut", "p90", "score", "h0", "sa", "sc", "terraced", "way", "cx"] as const) expect(b[key], key).toEqual(a[key]);
    expect(b.cxFirst).toBe(a.cxFirst);
    expect(b.startNorth).toBe(a.startNorth);
    expect(b.startSouth).toBe(a.startSouth);
  }, 120_000);

  it("gives, for the slots a run holds, the drafts the whole walk gives them: runs north, south, across the town and across a bridge, in three worlds", () => {
    for (const seed of [20261121, 7, 424242]) {
      const whole = walkWorld(seed);
      let compared = 0;
      let candidates = 0;
      // Runs of 32 slots (a window's length) at the starts below, in slots: south, across the town's band, north.
      for (const first of [-70, -20, -3, 40]) {
        const run = walkSlots(seed, first, 32);
        expect(run.slotFirst).toBe(first);
        expect(run.slotCount).toBe(32);
        expect(run.blocked.length).toBe(32);
        for (let slot = first + 2; slot <= first + 29; slot++) {
          const mine = slotOf(run, slot);
          const theirs = slotOf(whole, slot);
          expect(mine, `world ${seed}, run from ${first}, slot ${slot}`).toEqual(theirs);
          compared++;
          for (let side = 0; side < SIDES; side++) for (let v = 0; v < VARIANTS; v++) if (!Number.isNaN(run.z[draftAt(slot - first, side, v, TIERS - 1)] as number)) candidates++;
        }
      }
      expect(compared).toBe(4 * 28);
      expect(candidates, `world ${seed}: the comparison saw candidates`).toBeGreaterThan(30);
    }
  }, 240_000);

  it("keeps every table's index its own: a table made from a run has `slotCount + 2` entries from `firstSlot - 1`", async () => {
    const { buildStops } = await import("../../src/sim/roadside/stops.js");
    const seed = 20261121;
    const run = walkSlots(seed, 40, 32);
    const { table } = buildStops(run);
    expect(table.firstSlot).toBe(40);
    expect(table.slotCount).toBe(32);
    expect(table.index.length).toBe(34);
    for (let i = 0; i < table.n; i++) {
      const slot = table.slot[i] as number;
      expect(slot).toBeGreaterThanOrEqual(40);
      expect(slot).toBeLessThan(72);
      expect(table.index[slot - 39], `stop ${i} is in the index at its slot`).toBe(i);
    }
  }, 120_000);
});
