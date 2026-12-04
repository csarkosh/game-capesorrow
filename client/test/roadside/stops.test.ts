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
  BAY_LENGTH, BEACH, BRIDGE_CLEAR, COVE_CLEAR, GAS, GAS_MOUTHS_LARGE, GAS_MOUTHS_SMALL, KINDS, LOT_LENGTH, PULLOFF, SLOT, SLOT_FIRST, TIERS, TIER_CUT, MAX_CUT, NEAR_LAND, NEAR_SEA, PACE_MIN, PACE_MAX, PACE_FLOOR, PACE_PICK, GAS_GAP, BEACH_GAP,
} from "../../src/sim/roadside/tunables.js";
import { WORLDS, walked } from "./worlds.js";

/**
 * Pinned: the count of stops of each kind (pull-off, beach access, gas station) and the digest of the table, per world, at the default cut. Restated at `ROADSIDE_GEN` 3: the table is the stops
 * the pacing chooses from the candidates (gas stations and beach accesses first, then pull-offs about every 1 to 2.2 km), not every slot that can hold one, and the rule that chooses moved again.
 */
const PINS: Record<number, { kinds: readonly [number, number, number]; digest: string }> = {
  1: { kinds: [14, 0, 2], digest: "e2d457ad" },
  2: { kinds: [13, 1, 2], digest: "9b7f1858" },
  3: { kinds: [16, 0, 1], digest: "6519c3c5" },
  4: { kinds: [17, 0, 1], digest: "f22ad154" },
  5: { kinds: [13, 0, 3], digest: "7aee6fa2" },
  6: { kinds: [12, 1, 2], digest: "80890506" },
  7: { kinds: [14, 0, 0], digest: "aa06fb73" },
  8: { kinds: [15, 0, 1], digest: "f38cd023" },
  9: { kinds: [16, 1, 1], digest: "9e6faaf2" },
  10: { kinds: [12, 0, 1], digest: "53f8c7a8" },
  11: { kinds: [12, 3, 3], digest: "e64546c9" },
  12: { kinds: [18, 0, 1], digest: "9d478846" },
  13: { kinds: [15, 0, 2], digest: "cba0280a" },
  14: { kinds: [16, 0, 2], digest: "5fbd3fa4" },
  15: { kinds: [12, 1, 2], digest: "47fd179d" },
  16: { kinds: [12, 2, 2], digest: "27de6c62" },
  17: { kinds: [13, 0, 0], digest: "7912e341" },
  18: { kinds: [17, 0, 0], digest: "7fd38590" },
  19: { kinds: [13, 1, 2], digest: "88a9b6dd" },
  20: { kinds: [13, 0, 1], digest: "3c3deb0a" },
  21: { kinds: [14, 0, 1], digest: "21e1d471" },
  22: { kinds: [11, 0, 3], digest: "c0b4df78" },
  23: { kinds: [14, 1, 3], digest: "b274f339" },
  24: { kinds: [15, 0, 1], digest: "02bc297b" },
  25: { kinds: [12, 0, 2], digest: "1e8dde33" },
  26: { kinds: [16, 0, 2], digest: "3ce4bad7" },
  27: { kinds: [11, 1, 3], digest: "bfe19cff" },
  28: { kinds: [14, 1, 4], digest: "e5e42998" },
  29: { kinds: [12, 1, 3], digest: "8589238c" },
  30: { kinds: [15, 0, 3], digest: "3cfc80e0" },
  31: { kinds: [20, 0, 2], digest: "129daa6e" },
  32: { kinds: [15, 2, 2], digest: "25f44957" },
  33: { kinds: [12, 0, 3], digest: "c42f7739" },
  34: { kinds: [16, 0, 2], digest: "27b194b1" },
  35: { kinds: [12, 0, 3], digest: "cca1d94f" },
  36: { kinds: [15, 0, 3], digest: "637a068f" },
  99: { kinds: [16, 0, 2], digest: "2ccb13d6" },
  123: { kinds: [15, 0, 1], digest: "4c54e65d" },
  424242: { kinds: [15, 0, 2], digest: "3d4aabc0" },
  20261121: { kinds: [17, 0, 3], digest: "01575936" },
  2234311469: { kinds: [13, 1, 1], digest: "21d01195" },
};

/** Pinned: over the 41 worlds at each cut limit, the stops chosen by kind, the slots that can hold each kind (the candidates') and the slots that can hold any. */
const TOTALS: Record<number, { stops: number[]; candidates: number[]; slots: number }> = {
  6: { stops: [189, 2, 14], candidates: [282, 52, 56], slots: 333 },
  10: { stops: [583, 17, 78], candidates: [1245, 206, 220], slots: 1430 },
  20: { stops: [654, 171, 198], candidates: [3073, 1082, 1204], slots: 4024 },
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

/** One walk's view of a candidate: its distance outward from the walk's start. */
type Walk = { start: number; dir: number };
const dist = (w: Walk, c: Cand): number => w.dir * (c.z - w.start);

/** The best of some candidates: the least cut, then the least hash, then the lower distance from the walk's start. */
function best(w: Walk, list: Cand[]): Cand | null {
  let b: Cand | null = null;
  for (const c of list) if (b === null || c.cut < b.cut || (c.cut === b.cut && (c.hash < b.hash || (c.hash === b.hash && dist(w, c) < dist(w, b))))) b = c;
  return b;
}

/** The nearest of the candidates at `minD` or more from the start, or, among those within `PACE_PICK` beyond it, the best (a large lot first where `largeFirst`). */
function nearestPick(w: Walk, list: Cand[], minD: number, largeFirst: boolean): Cand | null {
  const ok = list.filter((c) => dist(w, c) >= minD);
  if (ok.length === 0) return null;
  const nearest = Math.min(...ok.map((c) => dist(w, c)));
  let near = ok.filter((c) => dist(w, c) <= nearest + PACE_PICK);
  if (largeFirst && near.some((c) => c.variant === 3)) near = near.filter((c) => c.variant === 3);
  return best(w, near);
}

/** The pacing rule, written out again from the candidates alone: one walk outward from `start` in direction `dir` (+1 north, -1 south). */
function oracle(cands: Cand[], start: number, dir: number): Cand[] {
  const w: Walk = { start, dir };
  // 1. The gas stations: the nearest at the window's start or more from the walk's start, then each at GAS_GAP or more beyond the last.
  const gas: Cand[] = [];
  for (let minD = PACE_MIN; ; ) {
    const p = nearestPick(w, cands.filter((c) => c.kind === GAS), minD, true);
    if (p === null) break;
    gas.push(p);
    minD = dist(w, p) + GAS_GAP;
  }
  // 2. The beach accesses, the same with BEACH_GAP, over those at the floor or more from every gas station.
  const beach: Cand[] = [];
  for (let minD = PACE_MIN; ; ) {
    const p = nearestPick(w, cands.filter((c) => c.kind === BEACH && gas.every((g) => Math.abs(g.z - c.z) >= PACE_FLOOR)), minD, false);
    if (p === null) break;
    beach.push(p);
    minD = dist(w, p) + BEACH_GAP;
  }
  // 3. The pull-offs fill the rest, the two others fixed as anchors.
  const anchors = [...gas, ...beach].sort((p, q) => dist(w, p) - dist(w, q));
  const pulls = cands.filter((c) => c.kind === PULLOFF && anchors.every((a) => Math.abs(a.z - c.z) >= PACE_FLOOR));
  const out: Cand[] = [];
  let last = 0;
  for (;;) {
    const inWin = pulls.filter((c) => dist(w, c) >= last + PACE_MIN && dist(w, c) <= last + PACE_MAX);
    const p = best(w, inWin);
    const a = anchors.find((x) => dist(w, x) > last) ?? null;
    let next: Cand | null = null;
    if (p !== null) next = a !== null && dist(w, a) < dist(w, p) ? a : p;
    else if (a !== null && dist(w, a) <= last + PACE_MAX) next = a;
    else {
      const beyond = [...pulls.filter((c) => dist(w, c) > last + PACE_MAX), ...(a !== null && dist(w, a) > last + PACE_MAX ? [a] : [])];
      if (beyond.length > 0) {
        const nearest = Math.min(...beyond.map((c) => dist(w, c)));
        const tied = beyond.filter((c) => dist(w, c) === nearest);
        next = tied.find((c) => c.kind !== PULLOFF) ?? best(w, tied);
      }
    }
    if (next === null) return out;
    out.push(next);
    last = dist(w, next);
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

  /** A walk's stops in order outward, with the walk. */
  function walks(w: ReturnType<typeof walked>): { walk: Walk; idx: number[] }[] {
    const t = w.table;
    return ([[w.candidates.startNorth, 1], [w.candidates.startSouth, -1]] as const).map(([start, dir]) => ({
      walk: { start, dir },
      idx: Array.from({ length: t.n }, (_, i) => i).filter((i) => dir * ((t.z[i] as number) - start) > 0).sort((p, q) => dir * ((t.z[p] as number) - (t.z[q] as number))),
    }));
  }

  it("keeps no two stops closer than the floor, no two gas stations closer than the gas gap and no two beach accesses closer than the beach gap on one walk", () => {
    for (const seed of WORLDS) {
      const w = walked(seed);
      const t = w.table;
      for (const { walk, idx } of walks(w)) {
        let last = 0;
        let lastGas = -Infinity;
        let lastBeach = -Infinity;
        for (const i of idx) {
          const d = walk.dir * ((t.z[i] as number) - walk.start);
          expect(d - last, `seed ${seed}: stop at ${t.z[i]}`).toBeGreaterThanOrEqual(PACE_FLOOR);
          if (t.kind[i] === GAS) {
            expect(d - lastGas, `seed ${seed}: gas at ${t.z[i]}`).toBeGreaterThanOrEqual(GAS_GAP);
            lastGas = d;
          }
          if (t.kind[i] === BEACH) {
            expect(d - lastBeach, `seed ${seed}: beach at ${t.z[i]}`).toBeGreaterThanOrEqual(BEACH_GAP);
            lastBeach = d;
          }
          last = d;
        }
      }
    }
  });

  it("has a gas station on a walk unless the walk has no gas-capable candidate at the window's start or more from it, and a beach access likewise (at the floor or more from every gas station)", () => {
    let noGas = 0;
    let noBeach = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const t = w.table;
      const cands = candsOf(w.candidates);
      for (const { walk, idx } of walks(w)) {
        const gases = idx.filter((i) => t.kind[i] === GAS).map((i) => t.z[i] as number);
        const beaches = idx.filter((i) => t.kind[i] === BEACH);
        const capableGas = cands.filter((c) => c.kind === GAS && dist(walk, c) >= PACE_MIN);
        if (gases.length === 0) {
          noGas++;
          expect(capableGas.length, `seed ${seed}: a walk with no gas station and ${capableGas.length} gas-capable candidates`).toBe(0);
        } else expect(capableGas.length).toBeGreaterThan(0);
        const capableBeach = cands.filter((c) => c.kind === BEACH && dist(walk, c) >= PACE_MIN && gases.every((g) => Math.abs(g - c.z) >= PACE_FLOOR));
        if (beaches.length === 0) {
          noBeach++;
          expect(capableBeach.length, `seed ${seed}: a walk with no beach access and ${capableBeach.length} beach candidates`).toBe(0);
        } else expect(capableBeach.length).toBeGreaterThan(0);
      }
    }
    expect(noGas).toBeGreaterThan(0);
    expect(noBeach).toBeGreaterThan(0);
  });

  it("has no gap over the window between consecutive stops unless no eligible candidate lies between", () => {
    let longGaps = 0;
    for (const seed of WORLDS) {
      const w = walked(seed);
      const t = w.table;
      const cands = candsOf(w.candidates);
      for (const { walk, idx } of walks(w)) {
        // The pull-offs the anchors leave: at the floor or more from every gas station and beach access chosen on this walk.
        const anchors = idx.filter((i) => t.kind[i] !== PULLOFF).map((i) => t.z[i] as number);
        const eligible = cands.filter((c) => c.kind === PULLOFF && anchors.every((a) => Math.abs(a - c.z) >= PACE_FLOOR));
        let last = 0;
        for (const i of idx) {
          const d = walk.dir * ((t.z[i] as number) - walk.start);
          if (d - last > PACE_MAX) {
            longGaps++;
            const between = eligible.filter((c) => dist(walk, c) >= last + PACE_MIN && dist(walk, c) < d);
            expect(between.length, `seed ${seed}: a gap of ${d - last} m past ${last} with eligible pull-offs at ${between.map((c) => c.z)}`).toBe(0);
          }
          last = d;
        }
      }
    }
    expect(longGaps, "long gaps over the 41 worlds").toBeGreaterThan(0);
  });
});
