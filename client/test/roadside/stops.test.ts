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
import { buildStops, countByKind, stopsDigest, type Candidates, type StopTable } from "../../src/sim/roadside/stops.js";
import {
  BAY_LENGTH, BEACH, BRIDGE_CLEAR, COVE_CLEAR, GAS, GAS_MOUTHS_LARGE, GAS_MOUTHS_SMALL, KINDS, LOT_LENGTH, PULLOFF, SLOT, SLOT_FIRST, TIERS, TIER_CUT, MAX_CUT, NEAR_LAND, NEAR_SEA, PACE_MIN, PACE_MAX, PACE_FLOOR, PACE_WIDE, GAS_DUE, BEACH_DUE,
} from "../../src/sim/roadside/tunables.js";
import { WORLDS, walked } from "./worlds.js";

/**
 * Pinned: the count of stops of each kind (pull-off, beach access, gas station) and the digest of the table, per world, at the default cut. Restated at `ROADSIDE_GEN` 2: the table is now the stops
 * the pacing chooses from the candidates (a stop about every 1 to 2.2 km, the rarer kinds where due), not every slot that can hold one, so every count and digest moved.
 */
const PINS: Record<number, { kinds: readonly [number, number, number]; digest: string }> = {
  1: { kinds: [15, 0, 1], digest: "046755be" },
  2: { kinds: [13, 2, 1], digest: "eb75c536" },
  3: { kinds: [16, 0, 1], digest: "6519c3c5" },
  4: { kinds: [16, 1, 0], digest: "691cda5f" },
  5: { kinds: [14, 0, 2], digest: "0596bd44" },
  6: { kinds: [12, 1, 2], digest: "80890506" },
  7: { kinds: [14, 0, 0], digest: "aa06fb73" },
  8: { kinds: [15, 1, 0], digest: "1f560dd9" },
  9: { kinds: [16, 1, 1], digest: "9e6faaf2" },
  10: { kinds: [12, 0, 1], digest: "53f8c7a8" },
  11: { kinds: [13, 1, 3], digest: "e1ca0c85" },
  12: { kinds: [18, 0, 0], digest: "a08bfe31" },
  13: { kinds: [16, 0, 1], digest: "da15ab77" },
  14: { kinds: [16, 1, 0], digest: "1431585c" },
  15: { kinds: [11, 1, 2], digest: "038c616e" },
  16: { kinds: [13, 1, 2], digest: "0b0c9c5f" },
  17: { kinds: [13, 0, 0], digest: "7912e341" },
  18: { kinds: [17, 0, 0], digest: "7fd38590" },
  19: { kinds: [13, 1, 2], digest: "88a9b6dd" },
  20: { kinds: [13, 0, 1], digest: "3c3deb0a" },
  21: { kinds: [13, 0, 1], digest: "84e0854d" },
  22: { kinds: [12, 0, 2], digest: "c2819a63" },
  23: { kinds: [14, 1, 3], digest: "b274f339" },
  24: { kinds: [14, 0, 1], digest: "c18039e1" },
  25: { kinds: [13, 1, 0], digest: "e004b998" },
  26: { kinds: [16, 0, 1], digest: "0cd59e73" },
  27: { kinds: [10, 2, 2], digest: "6fd4521d" },
  28: { kinds: [13, 2, 3], digest: "8cdfb476" },
  29: { kinds: [11, 2, 2], digest: "36a526d4" },
  30: { kinds: [15, 1, 1], digest: "0e40d63b" },
  31: { kinds: [19, 1, 1], digest: "ac010025" },
  32: { kinds: [15, 2, 1], digest: "890af784" },
  33: { kinds: [13, 2, 0], digest: "c29abc99" },
  34: { kinds: [16, 0, 2], digest: "59bf6dbc" },
  35: { kinds: [13, 0, 2], digest: "90537c22" },
  36: { kinds: [15, 0, 3], digest: "68d21448" },
  99: { kinds: [15, 0, 2], digest: "ec7d18a0" },
  123: { kinds: [14, 0, 1], digest: "ff7dfe7e" },
  424242: { kinds: [14, 1, 1], digest: "78c4be42" },
  20261121: { kinds: [19, 0, 1], digest: "78a9d8b7" },
  2234311469: { kinds: [13, 1, 1], digest: "77cd7918" },
};

/** Pinned: over the 41 worlds at each cut limit, the stops chosen by kind, the slots that can hold each kind (the candidates') and the slots that can hold any. */
const TOTALS: Record<number, { stops: number[]; candidates: number[]; slots: number }> = {
  6: { stops: [194, 6, 5], candidates: [282, 52, 56], slots: 333 },
  10: { stops: [583, 27, 51], candidates: [1245, 206, 220], slots: 1430 },
  20: { stops: [592, 147, 142], candidates: [3073, 1082, 1204], slots: 4024 },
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
    const totals: Record<number, { stops: number[]; candidates: number[]; slots: number }> = {};
    for (const cut of [6, 10, 20]) {
      const stops = [0, 0, 0];
      const candidates = [0, 0, 0];
      let slots = 0;
      for (const seed of WORLDS) {
        const r = buildStops(walked(seed).drafts, { maxCut: cut });
        const c = countByKind(r.table);
        for (let k = 0; k < 3; k++) {
          stops[k] = (stops[k] as number) + (c[k] as number);
          candidates[k] = (candidates[k] as number) + (r.stats.capable[k] as number);
        }
        slots += r.stats.held;
      }
      totals[cut] = { stops, candidates, slots };
    }
    expect(totals).toEqual(TOTALS);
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
      for (let i = 0; i < t.n; i++) {
        const side = t.side[i] as number;
        const z = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const near = t.near[i] as number;
        const depth = t.depth[i] as number;
        const lo = side > 0 ? near : near - depth;
        const hi = side > 0 ? near + depth : near;
        const where = `seed ${seed} stop ${i}`;
        // No two stops closer than the pacing's floor between pad centres, on either walk (so no two pads touch).
        if (i > 0) expect(z - (t.z[i - 1] as number), `${where}: too near the last stop`).toBeGreaterThanOrEqual(PACE_FLOOR);
        expect(half * 2, where).toBeLessThan(PACE_FLOOR);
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
      const at = (maxCut: number, seaStops = 0): { table: StopTable; capable: readonly number[]; candidates: Candidates } => {
        const r = buildStops(w.drafts, { maxCut, seaStops });
        return { table: r.table, capable: r.stats.capable, candidates: r.candidates };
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
      expect(c20.candidates.n, `seed ${seed}`).toBeGreaterThanOrEqual(c10.candidates.n);
      expect(c10.candidates.n, `seed ${seed}`).toBeGreaterThanOrEqual(c6.candidates.n);
      expect(c10.candidates.n, `seed ${seed}`).toBe(w.candidates.n);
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

/** The candidates' own, as plain records. */
type Cand = { z: number; kind: number; variant: number; cut: number; hash: number };
function candsOf(c: Candidates): Cand[] {
  const out: Cand[] = [];
  for (let i = 0; i < c.n; i++) out.push({ z: c.z[i] as number, kind: c.kind[i] as number, variant: c.variant[i] as number, cut: c.cut[i] as number, hash: c.hash[i] as number });
  return out;
}

/** The best of some candidates: the least cut, then the least hash, then the lower station. */
function best(list: Cand[]): Cand | null {
  let b: Cand | null = null;
  for (const c of list) if (b === null || c.cut < b.cut || (c.cut === b.cut && (c.hash < b.hash || (c.hash === b.hash && c.z < b.z)))) b = c;
  return b;
}

/** The pacing rule, written out again from the candidates alone: one walk outward from `start` in direction `dir` (+1 north, -1 south). */
function oracle(cands: Cand[], start: number, dir: number): Cand[] {
  const out: Cand[] = [];
  const dist = (c: Cand, from: number): number => dir * (c.z - from);
  let last = start;
  let gasRef = start;
  let beachRef = start;
  for (;;) {
    const inWindow = (lo: number, hi: number, f: (c: Cand) => boolean): Cand[] => cands.filter((c) => f(c) && dist(c, last) >= lo && dist(c, last) <= hi);
    const gasDue = dir * (last - gasRef) >= GAS_DUE;
    const beachDue = dir * (last - beachRef) >= BEACH_DUE;
    let pick: Cand | null = null;
    const gasIn = (lo: number, hi: number): Cand | null => best(inWindow(lo, hi, (c) => c.kind === GAS && c.variant === 3)) ?? best(inWindow(lo, hi, (c) => c.kind === GAS && c.variant === 2));
    if (gasDue) pick = gasIn(PACE_FLOOR, PACE_WIDE);
    if (pick === null && beachDue) pick = best(inWindow(PACE_FLOOR, PACE_WIDE, (c) => c.kind === BEACH));
    if (pick === null) pick = best(inWindow(PACE_MIN, PACE_MAX, (c) => c.kind === PULLOFF));
    if (pick === null) pick = gasIn(PACE_MIN, PACE_MAX);
    if (pick === null) pick = best(inWindow(PACE_MIN, PACE_MAX, (c) => c.kind === BEACH));
    if (pick === null) {
      // The nearest beyond the window, of any kind.
      let nearest = Infinity;
      for (const c of cands) if (dist(c, last) > PACE_MAX && dist(c, last) < nearest) nearest = dist(c, last);
      if (nearest < Infinity) pick = best(cands.filter((c) => dist(c, last) === nearest));
    }
    if (pick === null) return out;
    out.push(pick);
    last = pick.z;
    if (pick.kind === GAS) gasRef = pick.z;
    if (pick.kind === BEACH) beachRef = pick.z;
  }
}

describe("the pacing of the stops", () => {
  it("chooses the stops the rule says, walking north and south from the edge of the town's band: the table is the oracle's (written again from the candidates)", () => {
    let stops = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const c = w.candidates;
      expect(c.startNorth, `seed ${seed}`).toBeGreaterThanOrEqual(COVE_Z + COVE_CLEAR);
      expect(c.startNorth, `seed ${seed}`).toBeGreaterThanOrEqual(w.reachZ[1]);
      expect(c.startSouth, `seed ${seed}`).toBeLessThanOrEqual(COVE_Z - COVE_CLEAR);
      expect(c.startSouth, `seed ${seed}`).toBeLessThanOrEqual(w.reachZ[0]);
      const cands = candsOf(c);
      const north = oracle(cands, c.startNorth, 1);
      const south = oracle(cands, c.startSouth, -1);
      const want = [...south.map((x) => x.z).reverse(), ...north.map((x) => x.z)];
      expect(Array.from(w.table.z), `seed ${seed}`).toEqual(want);
      const kinds = [...south.reverse(), ...north].map((x) => x.kind);
      expect(Array.from(w.table.kind), `seed ${seed}`).toEqual(kinds);
      stops += w.table.n;
    }
    expect(stops).toBeGreaterThan(41 * 8);
  });

  it("keeps no two stops closer than the floor, and no gap longer than the window unless a due kind was taken from the wide window or the candidates have none between", () => {
    let longGaps = 0;
    let dueGaps = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const t = w.table;
      const cands = candsOf(w.candidates);
      for (const [start, dir] of [[w.candidates.startNorth, 1], [w.candidates.startSouth, -1]] as const) {
        const idx = Array.from({ length: t.n }, (_, i) => i).filter((i) => dir * ((t.z[i] as number) - start) > 0).sort((p, q) => dir * ((t.z[p] as number) - (t.z[q] as number)));
        let last = start;
        let gasRef = start;
        let beachRef = start;
        for (const i of idx) {
          const z = t.z[i] as number;
          const gap = dir * (z - last);
          expect(gap, `seed ${seed}: ${last} to ${z}`).toBeGreaterThanOrEqual(PACE_FLOOR);
          if (gap > PACE_MAX) {
            longGaps++;
            const dueKind = (t.kind[i] === GAS && dir * (last - gasRef) >= GAS_DUE) || (t.kind[i] === BEACH && dir * (last - beachRef) >= BEACH_DUE);
            if (dueKind && gap <= PACE_WIDE) {
              // A due kind is taken from the wide window, a pull-off in the window or not.
              dueGaps++;
            } else {
              // No candidate of any kind at the window's distance or more from the last stop and short of this one: the land had no room in between.
              const between = cands.filter((c) => dir * (c.z - last) >= PACE_MIN && dir * (c.z - z) < 0);
              expect(between.length, `seed ${seed}: a gap of ${gap} m from ${last} with candidates at ${between.map((c) => c.z)}`).toBe(0);
            }
          }
          last = z;
          if (t.kind[i] === GAS) gasRef = z;
          if (t.kind[i] === BEACH) beachRef = z;
        }
      }
    }
    expect(longGaps, "long gaps over the 41 worlds").toBeGreaterThan(0);
    expect(dueGaps).toBeGreaterThan(0);
  });

  it("takes a gas station that is not due only where no pull-off candidate stood in the window, and takes a due one before a beach access and a pull-off when one stands in the wide window", () => {
    let gas = 0;
    let notDue = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const t = w.table;
      const cands = candsOf(w.candidates);
      for (const [start, dir] of [[w.candidates.startNorth, 1], [w.candidates.startSouth, -1]] as const) {
        const idx = Array.from({ length: t.n }, (_, i) => i).filter((i) => dir * ((t.z[i] as number) - start) > 0).sort((p, q) => dir * ((t.z[p] as number) - (t.z[q] as number)));
        let last = start;
        let gasRef = start;
        for (const i of idx) {
          const z = t.z[i] as number;
          const due = dir * (last - gasRef) >= GAS_DUE;
          const bDue = dir * (last - start) >= 0 && dir * (last - gasRef) >= 0;
          void bDue;
          if (t.kind[i] === GAS) {
            gas++;
            if (!due) {
              notDue++;
              const pulls = cands.filter((c) => c.kind === PULLOFF && dir * (c.z - last) >= PACE_MIN && dir * (c.z - last) <= PACE_MAX);
              expect(pulls.length, `seed ${seed}: a gas station at ${z} not due (${dir * (last - gasRef)} m) with pull-offs in the window from ${last}`).toBe(0);
            }
            gasRef = z;
          } else if (due) {
            // A due gas station that stood in the wide window would have been taken first.
            const gases = cands.filter((c) => c.kind === GAS && dir * (c.z - last) >= PACE_FLOOR && dir * (c.z - last) <= PACE_WIDE);
            expect(gases.length, `seed ${seed}: a gas station was due at ${last} and one stood in the wide window`).toBe(0);
          }
          last = z;
        }
      }
    }
    expect(gas).toBeGreaterThan(41);
    expect(notDue, "gas stations taken when not due").toBeGreaterThanOrEqual(0);
  });
});

