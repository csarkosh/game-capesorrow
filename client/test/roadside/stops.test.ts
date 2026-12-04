/**
 * The stops' table over the 41 worlds the project's determinism tests use (`worlds.ts`): what the walk finds, pinned (the count of stops by kind in each world and one digest of its whole
 * table), the rules it keeps (no stop in a blocked slot, in the town's reach, within 900 m of the cove, on a bridge's span or within 60 m of its ends; pads clear of each other, the bed and the
 * railroad's bench), the filter by the cut allowed, and the walk's working let go of. Each world is walked once for the file (`worlds.ts`).
 */
import { describe, expect, it } from "vitest";
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { spansWithin } from "../../src/sim/town/bridgeDeck.js";
import { RAIL_BED_HALF, RAIL_OFFSET } from "../../src/sim/town/rail.js";
import { RAIL_BENCH_HALF } from "../../src/sim/town/railBank.js";
import { SLOTS, V_BEACH, V_GAS_LARGE, V_GAS_SMALL, V_PULL, VARIANTS, draftAt, type Drafts } from "../../src/sim/roadside/walk.js";
import { buildStops, countByKind, stopsDigest, type StopTable } from "../../src/sim/roadside/stops.js";
import {
  BAY_LENGTH, BEACH, BRIDGE_CLEAR, COVE_CLEAR, GAS, GAS_MOUTHS_LARGE, GAS_MOUTHS_SMALL, KINDS, LOT_LENGTH, PAD_GAP, PULLOFF, SLOT, SLOT_FIRST, TIERS, TIER_CUT, MAX_CUT, NEAR_LAND, NEAR_SEA,
} from "../../src/sim/roadside/tunables.js";
import { WORLDS, walked } from "./worlds.js";

/** Pinned: the count of stops of each kind (pull-off, beach access, gas station) and the digest of the table, per world, at the default cut. */
const PINS: Record<number, { kinds: readonly [number, number, number]; digest: string }> = {
  1: { kinds: [26, 4, 3], digest: "3391b12e" },
  2: { kinds: [20, 2, 5], digest: "9efec120" },
  3: { kinds: [26, 1, 1], digest: "efea4719" },
  4: { kinds: [30, 2, 1], digest: "c47dc690" },
  5: { kinds: [28, 5, 1], digest: "e49770ac" },
  6: { kinds: [22, 4, 1], digest: "6fd6b856" },
  7: { kinds: [31, 0, 1], digest: "9abffe21" },
  8: { kinds: [24, 1, 1], digest: "2e654d3c" },
  9: { kinds: [33, 2, 0], digest: "c896c919" },
  10: { kinds: [21, 2, 1], digest: "6962794d" },
  11: { kinds: [28, 7, 4], digest: "99f4fabd" },
  12: { kinds: [38, 2, 1], digest: "e23c809a" },
  13: { kinds: [26, 2, 1], digest: "c098a1f7" },
  14: { kinds: [27, 3, 2], digest: "0f37af81" },
  15: { kinds: [20, 6, 1], digest: "a9de6522" },
  16: { kinds: [28, 6, 3], digest: "f47702ed" },
  17: { kinds: [23, 0, 2], digest: "2fc1e709" },
  18: { kinds: [24, 0, 2], digest: "a8225162" },
  19: { kinds: [28, 6, 3], digest: "d479edbc" },
  20: { kinds: [21, 0, 1], digest: "60440482" },
  21: { kinds: [28, 2, 0], digest: "9ab921e5" },
  22: { kinds: [23, 3, 0], digest: "72db2417" },
  23: { kinds: [24, 6, 3], digest: "b9b58328" },
  24: { kinds: [26, 2, 1], digest: "fc18b675" },
  25: { kinds: [21, 5, 1], digest: "1adfb0d4" },
  26: { kinds: [35, 4, 1], digest: "617f85c2" },
  27: { kinds: [23, 5, 2], digest: "e554e441" },
  28: { kinds: [34, 5, 3], digest: "60e5bd0e" },
  29: { kinds: [26, 6, 0], digest: "0d5944be" },
  30: { kinds: [23, 5, 2], digest: "cd281f96" },
  31: { kinds: [33, 4, 0], digest: "295560d5" },
  32: { kinds: [33, 5, 1], digest: "0bd02af1" },
  33: { kinds: [24, 3, 0], digest: "e0a7540e" },
  34: { kinds: [28, 2, 2], digest: "cf8e5f5d" },
  35: { kinds: [23, 4, 2], digest: "4a38822d" },
  36: { kinds: [27, 7, 3], digest: "cd4fe507" },
  99: { kinds: [37, 2, 3], digest: "69311f2f" },
  123: { kinds: [27, 1, 1], digest: "ac1553c3" },
  424242: { kinds: [24, 3, 1], digest: "bceca1fb" },
  20261121: { kinds: [35, 5, 0], digest: "f23fbce9" },
  2234311469: { kinds: [27, 3, 1], digest: "2d7418d8" },
};

describe("the table over 41 worlds", () => {
  it("is the 41 worlds of the project's determinism tests", () => {
    expect(WORLDS.length).toBe(41);
    expect(new Set(WORLDS).size).toBe(41);
    expect(WORLDS[0]).toBe(20261121);
  });

  it("has, in each world, the counts by kind and the digest it is pinned to", () => {
    const got: Record<number, { kinds: readonly [number, number, number]; digest: string }> = {};
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      got[seed] = { kinds: countByKind(t), digest: stopsDigest(t) };
    }
    expect(got).toEqual(PINS);
  });

  it("has, over the 41 worlds, the totals the cut limits 6, 10 and 20 m are pinned to (changing MAX_CUT re-pins these and nothing else)", () => {
    const totals: Record<number, { kinds: number[]; held: number; dropped: number }> = {};
    for (const cut of [6, 10, 20]) {
      const kinds = [0, 0, 0];
      let held = 0;
      let dropped = 0;
      for (const seed of WORLDS) {
        const r = buildStops(walked(seed).drafts, { maxCut: cut });
        const c = countByKind(r.table);
        for (let k = 0; k < 3; k++) kinds[k] = (kinds[k] as number) + (c[k] as number);
        held += r.stats.held;
        dropped += r.stats.dropped;
      }
      totals[cut] = { kinds, held, dropped };
    }
    expect(totals).toEqual({
      6: { kinds: [250, 19, 35], held: 333, dropped: 29 },
      10: { kinds: [1105, 137, 62], held: 1430, dropped: 126 },
      20: { kinds: [2632, 675, 389], held: 4024, dropped: 328 },
    });
  });

  it("stands in no blocked slot, in no reach of the town, within 900 m of the cove, on a bridge's span or within 60 m of its ends", () => {
    let stops = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const t = w.table;
      const spans = spansWithin(seed, -21000, 21000);
      expect(spans.length, `seed ${seed}: bridges`).toBeGreaterThanOrEqual(5);
      for (let i = 0; i < t.n; i++) {
        stops++;
        const z = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const where = `seed ${seed} stop ${i} slot ${t.slot[i]} z ${z}`;
        expect(Math.floor(z / SLOT), where).toBe(t.slot[i]);
        expect(w.drafts.blocked[(t.slot[i] as number) - SLOT_FIRST], `${where}: a blocked slot`).toBe(0);
        // The pad's whole length, grown by nothing: outside the reach, the cove's 900 m and every span with its 60 m.
        expect(z - half >= w.reachZ[1] || z + half <= w.reachZ[0], `${where}: in the town's reach ${w.reachZ}`).toBe(true);
        expect(z - half >= COVE_Z + COVE_CLEAR || z + half <= COVE_Z - COVE_CLEAR, `${where}: within 900 m of the cove`).toBe(true);
        for (const b of spans) expect(z - half >= b.zB + BRIDGE_CLEAR || z + half <= b.zA - BRIDGE_CLEAR, `${where}: near the bridge ${b.zA}..${b.zB}`).toBe(true);
      }
    }
    expect(stops).toBeGreaterThan(41 * 8);
  });

  it("keeps its pads clear of each other, of the bed and of the railroad's bench", () => {
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      const lastEnd = new Map<number, number>();
      for (let i = 0; i < t.n; i++) {
        const side = t.side[i] as number;
        const z = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const near = t.near[i] as number;
        const depth = t.depth[i] as number;
        const lo = side > 0 ? near : near - depth;
        const hi = side > 0 ? near + depth : near;
        const where = `seed ${seed} stop ${i}`;
        // Clear of the previous pad on its side by the gap.
        expect(z - half, `${where}: too near the last pad`).toBeGreaterThanOrEqual((lastEnd.get(side) ?? -Infinity) + PAD_GAP);
        lastEnd.set(side, z + half);
        // Across: on its side of the centre line, clear of the bed, and (on the sea) of the railroad's bench and its line.
        if (side > 0) expect(lo, `${where}: the bed`).toBeGreaterThan(ROAD_BED_HALF);
        else {
          expect(hi, `${where}: the bed`).toBeLessThan(-ROAD_BED_HALF);
          expect(hi, `${where}: the railroad's bench`).toBeLessThan(-(RAIL_OFFSET + RAIL_BENCH_HALF));
          expect(hi, `${where}: the railroad's line`).toBeLessThan(-(RAIL_OFFSET + RAIL_BED_HALF));
        }
        // Slots in order and the index points at it.
        expect(t.index[(t.slot[i] as number) - (SLOT_FIRST - 1)]).toBe(i);
        if (i > 0) expect(t.slot[i], where).toBeGreaterThan(t.slot[i - 1] as number);
      }
    }
  });

  it("holds a kind's own rules in every record: kind, size, plane, mouths, hash, the cut and the tier", () => {
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      for (let i = 0; i < t.n; i++) {
        const where = `seed ${seed} stop ${i}`;
        const kind = t.kind[i] as number;
        expect([PULLOFF, BEACH, GAS], where).toContain(kind);
        expect(KINDS).toBe(3);
        expect((t.kinds[i] as number) & (1 << kind), `${where}: its own kind is in its mask`).not.toBe(0);
        expect(t.side[i], `${where}: the land side only by default`).toBe(1);
        expect(t.near[i]).toBe(NEAR_LAND);
        const len = t.length[i] as number;
        const depth = t.depth[i] as number;
        if (kind === PULLOFF) expect([len, depth], where).toEqual([BAY_LENGTH, 10]);
        if (kind === BEACH) expect([len, depth], where).toEqual([40, 25]);
        if (kind === GAS) expect([[40, 25], [LOT_LENGTH, 40]], where).toContainEqual([len, depth]);
        const gap = (t.mouthOut[i] as number) - (t.mouthIn[i] as number);
        expect(gap, where).toBe(kind !== GAS ? 0 : len === LOT_LENGTH ? GAS_MOUTHS_LARGE : GAS_MOUTHS_SMALL);
        expect((t.mouthIn[i] as number) >= (t.z[i] as number) - len / 2 && (t.mouthOut[i] as number) <= (t.z[i] as number) + len / 2, `${where}: mouths inside the pad`).toBe(true);
        const tier = t.tier[i] as number;
        expect(tier, where).toBeLessThan(TIERS);
        expect(TIER_CUT[tier] as number, `${where}: the tier is within the cut allowed`).toBeLessThanOrEqual(MAX_CUT);
        expect(t.cut[i] as number, `${where}: cut ${t.cut[i]} within tier ${tier}`).toBeLessThanOrEqual(TIER_CUT[tier] as number);
        expect(t.hash[i]).toBeGreaterThan(0);
        // A level pad is graded across; a terrace is the ground's plane.
        if (t.terraced[i] === 0) expect(t.sc[i]).toBe(0);
        expect(Number.isFinite(t.h0[i] as number) && Number.isFinite(t.sa[i] as number) && Number.isFinite(t.sc[i] as number), where).toBe(true);
      }
    }
  });

  it("makes the stops of a cut limit by a filter alone: more stops for a deeper cut, every one inside it, the sea side only where allowed", () => {
    let sea = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const at = (maxCut: number, seaStops = 0): { table: StopTable; capable: readonly number[] } => {
        const r = buildStops(w.drafts, { maxCut, seaStops });
        return { table: r.table, capable: r.stats.capable };
      };
      const c6 = at(6);
      const c10 = at(10);
      const c20 = at(20);
      expect(at(MAX_CUT).table.n, `seed ${seed}: the default is the tunable's`).toBe(w.table.n);
      expect(stopsDigest(at(MAX_CUT).table)).toBe(stopsDigest(w.table));
      for (let k = 0; k < 3; k++) {
        expect(c6.capable[k] as number, `seed ${seed} kind ${k}`).toBeLessThanOrEqual(c10.capable[k] as number);
        expect(c10.capable[k] as number, `seed ${seed} kind ${k}`).toBeLessThanOrEqual(c20.capable[k] as number);
      }
      for (let i = 0; i < c6.table.n; i++) expect(c6.table.cut[i] as number).toBeLessThanOrEqual(6);
      for (let i = 0; i < c10.table.n; i++) expect(c10.table.cut[i] as number).toBeLessThanOrEqual(10);
      expect(c20.table.n, `seed ${seed}`).toBeGreaterThanOrEqual(w.table.n);
      // Both sides: the sea side's stops stand past the railroad.
      const both = at(10, 1).table;
      for (let i = 0; i < both.n; i++) {
        if (both.side[i] === -1) {
          sea++;
          expect((both.near[i] as number) - (both.depth[i] as number)).toBeLessThan(-NEAR_SEA);
          expect(both.near[i]).toBe(-NEAR_SEA);
        }
      }
    }
    expect(sea).toBeGreaterThan(0);
  });

  it("records every tier whatever the cut: the drafts hold the land's candidates at the three tiers, a deeper tier never worse placed than a shallower", () => {
    for (const seed of [20261121, 1, 7]) {
      const d: Drafts = walked(seed).drafts;
      let seen = 0;
      for (let si = 0; si < SLOTS; si++) {
        for (let side = 0; side < 2; side++) {
          for (let v = 0; v < VARIANTS; v++) {
            for (let tier = 0; tier < TIERS; tier++) {
              const at = draftAt(si, side, v, tier);
              if (Number.isNaN(d.z[at] as number)) continue;
              seen++;
              expect(d.cut[at] as number, `${seed} slot ${si + SLOT_FIRST} v${v} tier ${tier}`).toBeLessThanOrEqual(TIER_CUT[tier] as number);
              // A deeper tier's best candidate scores no worse than the shallower's (it chooses from more).
              if (tier > 0 && !Number.isNaN(d.z[draftAt(si, side, v, tier - 1)] as number)) expect(d.score[at] as number).toBeLessThanOrEqual(d.score[draftAt(si, side, v, tier - 1)] as number);
            }
          }
        }
      }
      expect(seen, `seed ${seed}`).toBeGreaterThan(100);
      expect([V_PULL, V_BEACH, V_GAS_SMALL, V_GAS_LARGE]).toEqual([0, 1, 2, 3]);
    }
  });

  it("lets go of the walk's working: a table and its drafts hold numbers and typed arrays only", () => {
    for (const seed of [20261121, 7]) {
      const w = walked(seed);
      for (const o of [w.table, w.drafts] as const) {
        for (const [key, v] of Object.entries(o)) expect(typeof v === "number" || ArrayBuffer.isView(v), `${seed}: ${key}`).toBe(true);
      }
    }
  });
});
