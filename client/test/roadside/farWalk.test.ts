/**
 * The far windows' tables (`farWalk.ts`): 8,192 m of the highway each, keyed by an integer `w`, a pure function of the world's seed, `w` and the land. Held here: the table is the same whichever other windows were made and
 * in whatever order; the lattice (one stop at most in each of seven ranges, nothing within 512 m of an edge) and the spacing it gives across a window's edge; a window that meets the home stretch is empty; every stop keeps
 * the lot rules the home table's test checks (the land side, the lot's size, the cut and tier, bridges and the cove) and is the shallowest-cut candidate the walk's own rules leave in its range; and the numbers and ids
 * of the stops, which never meet the home window's or the furniture's. Printed: the mean stops by kind per window over the sample.
 */
import "../../src/terrain.js";
import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { spansWithin } from "../../src/sim/town/bridgeDeck.js";
import { FURNITURE_ID_BASE, furnitureId } from "../../src/sim/furniture/lookup.js";
import {
  FAR_BIAS, FAR_EDGE, FAR_ID_BASE, FAR_LENGTH, FAR_NUMBER_BASE, FAR_Q, FAR_SLOTS, LATTICE_HI, LATTICE_KIND, LATTICE_LO, farFirstNumber, farIdBase, farKey, farOfKey, latticeOf,
} from "../../src/sim/roadside/farLattice.js";
import { FAR_GAS_WIDE_HI, FAR_GAS_WIDE_LO } from "../../src/sim/roadside/tunables.js";
import { SHARE_BEACH, SHARE_PULL, farHash, farIsEmpty, holdFarWindow, walkWindow, walkWindowLattice, type FarTable } from "../../src/sim/roadside/farWalk.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";
import { PAD_ID_BASE, padsOfWindow } from "../../src/sim/roadside/pad.js";
import { candidatesOf, stopsDigest } from "../../src/sim/roadside/stops.js";
import { draftAt, walkSlots } from "../../src/sim/roadside/walk.js";
import {
  BAY_LENGTH, BEACH, BRIDGE_CLEAR, COVE_CLEAR, GAS, GAS_MOUTHS_LARGE, GAS_MOUTHS_SMALL, LOT_LENGTH, MAX_CUT, NEAR_LAND, PACE_FLOOR, PULLOFF, SEA_STOPS, SLOT, TIERS, TIER_CUT,
} from "../../src/sim/roadside/tunables.js";
import { homeWindow, stopNumber, windowOfStop, windowsOf } from "../../src/sim/roadside/windows.js";
import { WORLDS } from "./worlds.js";

/** The windows a seed is sampled at: two neighbours north (so an edge between windows is in the sample), one south, all outside the home stretch's windows (-3 to 2). */
function sampleOf(seed: number): readonly number[] {
  const a = 3 + ((seed * 31) % 36);
  const b = -(5 + ((seed * 17 + 5) % 35));
  return [a, a + 1, b];
}

const CACHE = new Map<string, FarTable>();
/** A far window made once for the file. */
function far(seed: number, w: number): FarTable {
  const key = `${seed}:${w}`;
  let r = CACHE.get(key);
  if (r === undefined) {
    r = walkWindowLattice(seed, w);
    CACHE.set(key, r);
  }
  return r;
}

describe("the far windows' tables", () => {
  it("is the same table whether its window is made alone, after its neighbours, or in the other order", () => {
    for (const seed of [20261121, 7, 424242, 99]) {
      const [a, a1, b] = sampleOf(seed) as [number, number, number];
      const alone = walkWindowLattice(seed, a1);
      walkWindowLattice(seed, a);
      walkWindowLattice(seed, b);
      const after = walkWindowLattice(seed, a1);
      walkWindowLattice(seed, a1 + 1);
      walkWindowLattice(seed, b + 1);
      const reversed = walkWindowLattice(seed, a1);
      for (const other of [after, reversed]) {
        expect(stopsDigest(other.table), `seed ${seed} window ${a1}`).toBe(stopsDigest(alone.table));
        expect(Array.from(other.lattice)).toEqual(Array.from(alone.lattice));
      }
      expect(stopsDigest(walkWindow(seed, b)), `seed ${seed} window ${b}: walkWindow is the table`).toBe(stopsDigest(far(seed, b).table));
    }
  }, 240_000);

  it("holds the lattice: a stop in each range at most, in the range's offsets, of the range's kind, nothing within 512 m of an edge, no two stops closer than the pacing's floor", () => {
    expect(LATTICE_LO.length).toBe(FAR_Q);
    expect(LATTICE_LO[0]).toBe(FAR_EDGE);
    expect(LATTICE_HI[FAR_Q - 1]).toBe(FAR_LENGTH - FAR_EDGE);
    for (let q = 0; q < FAR_Q; q++) if (q > 0) expect(LATTICE_LO[q], `range ${q} begins where the one before ends or later`).toBeGreaterThanOrEqual(LATTICE_HI[q - 1] as number);
    let stops = 0;
    for (const seed of WORLDS) {
      for (const w of sampleOf(seed)) {
        const { table: t, lattice } = far(seed, w);
        const low = w * FAR_LENGTH;
        expect(t.firstSlot).toBe(w * FAR_SLOTS);
        expect(t.slotCount).toBe(FAR_SLOTS);
        expect(t.index.length).toBe(FAR_SLOTS + 2);
        expect(lattice.length).toBe(t.n);
        for (let i = 0; i < t.n; i++) {
          stops++;
          const where = `seed ${seed} window ${w} stop ${i}`;
          const z = t.z[i] as number;
          const q = lattice[i] as number;
          // A gas station that found no lot in its own range stands in the wider one (the pull-off ranges beside it give way).
          if (q === 3) expect([z - low >= FAR_GAS_WIDE_LO, z - low < FAR_GAS_WIDE_HI], where).toEqual([true, true]);
          else expect(latticeOf(z - low), where).toBe(q);
          expect(t.kind[i], where).toBe(LATTICE_KIND[q]);
          if (i > 0) expect(q, `${where}: ascending`).toBeGreaterThan(lattice[i - 1] as number);
          expect(z - low, where).toBeGreaterThanOrEqual(FAR_EDGE);
          expect(low + FAR_LENGTH - z, where).toBeGreaterThan(FAR_EDGE);
          expect(t.hash[i], where).toBe(farHash(seed, w, q));
          expect(t.index[(t.slot[i] as number) - (t.firstSlot - 1)], `${where}: in the index`).toBe(i);
          for (let j = 0; j < i; j++) expect(Math.abs(z - (t.z[j] as number)), `${where}: clear of stop ${j}`).toBeGreaterThanOrEqual(PACE_FLOOR);
        }
      }
    }
    expect(stops).toBeGreaterThan(41 * 3);
  }, 240_000);

  it("gives, across the edge between two windows, gas stations at least 5,120 m apart (6,144 where each is in its own range) and beach accesses at least 3,072 m apart, whatever the windows hold", () => {
    // By construction from the ranges alone.
    expect(FAR_LENGTH + 3072 - 5119).toBeGreaterThanOrEqual(6144);
    expect(FAR_LENGTH + FAR_GAS_WIDE_LO - (FAR_GAS_WIDE_HI - 1)).toBeGreaterThanOrEqual(5120);
    expect(FAR_LENGTH + 1536 - 6655).toBeGreaterThanOrEqual(3072);
    let pairs = 0;
    let gasGaps = 0;
    let beachGaps = 0;
    for (const seed of WORLDS) {
      const [a, a1] = sampleOf(seed) as [number, number];
      const zs: Record<number, number[]> = { [GAS]: [], [BEACH]: [] };
      for (const w of [a, a1]) {
        const t = far(seed, w).table;
        for (let i = 0; i < t.n; i++) if (t.kind[i] === GAS || t.kind[i] === BEACH) (zs[t.kind[i] as number] as number[]).push(t.z[i] as number);
      }
      pairs++;
      for (const [kind, least] of [[GAS, 5120], [BEACH, 3072]] as const) {
        const list = zs[kind] as number[];
        for (let i = 1; i < list.length; i++) {
          expect((list[i] as number) - (list[i - 1] as number), `seed ${seed}: kind ${kind}`).toBeGreaterThanOrEqual(least);
          if (kind === GAS) gasGaps++;
          else beachGaps++;
        }
      }
    }
    expect(pairs).toBe(41);
    expect(gasGaps + beachGaps).toBeGreaterThan(20);
  }, 240_000);

  it("is empty where the window meets the home stretch, and holds nothing of it", () => {
    for (const seed of [20261121, 7]) {
      for (let w = -3; w <= 2; w++) {
        expect(farIsEmpty(w), `window ${w}`).toBe(true);
        const t = walkWindow(seed, w);
        expect(t.n).toBe(0);
        expect(t.firstSlot).toBe(w * FAR_SLOTS);
        expect(Array.from(t.index).every((v) => v === -1)).toBe(true);
        expect(holdFarWindow(seed, w), `window ${w} is not held`).toBeNull();
      }
    }
    expect(farIsEmpty(3)).toBe(false);
    expect(farIsEmpty(-4)).toBe(false);
    expect(farIsEmpty(-3)).toBe(true);
    expect(farIsEmpty(2)).toBe(true);
  });

  it("keeps the home table's lot rules in every record, and every stop is the shallowest-cut candidate the walk leaves in its range", () => {
    let checked = 0;
    for (const seed of WORLDS) {
      const spansFor = (w: number): ReturnType<typeof spansWithin> => spansWithin(seed, w * FAR_LENGTH - 400, (w + 1) * FAR_LENGTH + 400);
      for (const w of sampleOf(seed)) {
        const { table: t, lattice } = far(seed, w);
        const spans = spansFor(w);
        for (let i = 0; i < t.n; i++) {
          checked++;
          const where = `seed ${seed} window ${w} stop ${i}`;
          const z = t.z[i] as number;
          const half = (t.length[i] as number) / 2;
          const kind = t.kind[i] as number;
          expect([PULLOFF, BEACH, GAS], where).toContain(kind);
          expect(t.side[i], where).toBe(SEA_STOPS === 0 ? 1 : t.side[i]);
          expect(t.near[i]).toBe(NEAR_LAND);
          expect(Math.floor(z / SLOT), where).toBe(t.slot[i]);
          const len = t.length[i] as number;
          const depth = t.depth[i] as number;
          if (kind === PULLOFF) expect([len, depth], where).toEqual([BAY_LENGTH, 10]);
          if (kind === BEACH) expect([len, depth], where).toEqual([40, 25]);
          if (kind === GAS) expect([[40, 25], [LOT_LENGTH, 40]], where).toContainEqual([len, depth]);
          expect((t.mouthOut[i] as number) - (t.mouthIn[i] as number), where).toBe(kind !== GAS ? 0 : len === LOT_LENGTH ? GAS_MOUTHS_LARGE : GAS_MOUTHS_SMALL);
          const tier = t.tier[i] as number;
          expect(tier, where).toBeLessThan(TIERS);
          expect(TIER_CUT[tier] as number, where).toBeLessThanOrEqual(MAX_CUT);
          expect(t.cut[i] as number, where).toBeLessThanOrEqual(TIER_CUT[tier] as number);
          expect(Math.abs(z - COVE_Z), `${where}: far from the cove`).toBeGreaterThan(COVE_CLEAR + half);
          for (const b of spans) expect(z - half >= b.zB + BRIDGE_CLEAR || z + half <= b.zA - BRIDGE_CLEAR, `${where}: near the bridge ${b.zA}..${b.zB}`).toBe(true);
          expect(lattice[i]).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(checked).toBeGreaterThan(41 * 3);
    // The rule, for three windows: the drafts' own record of the stop, and no candidate of the kind in its range with a shallower cut that clears every stop chosen.
    for (const [seed, w] of [[20261121, 5], [7, -9], [424242, 12]] as const) {
      const { table: t, lattice } = far(seed, w);
      const d = walkSlots(seed, w * FAR_SLOTS, FAR_SLOTS);
      const { cands } = candidatesOf(d, MAX_CUT, 1);
      const low = w * FAR_LENGTH;
      for (let i = 0; i < t.n; i++) {
        const q = lattice[i] as number;
        const si = (t.slot[i] as number) - d.slotFirst;
        const variant = t.kind[i] === PULLOFF ? 0 : t.kind[i] === BEACH ? 1 : t.length[i] === LOT_LENGTH ? 3 : 2;
        const at = draftAt(si, 0, variant, t.tier[i] as number);
        expect(d.z[at], `stop ${i}: its draft`).toBe(t.z[i]);
        expect(d.cut[at]).toBe(t.cut[i]);
        for (let c = 0; c < cands.n; c++) {
          if (cands.kind[c] !== t.kind[i]) continue;
          const off = (cands.z[c] as number) - low;
          // The stop's own range; a gas station outside its own range is the best of the wider one.
          const ownOff = (t.z[i] as number) - low;
          const wide = q === 3 && (ownOff < (LATTICE_LO[q] as number) || ownOff >= (LATTICE_HI[q] as number));
          const lo = wide ? FAR_GAS_WIDE_LO : (LATTICE_LO[q] as number);
          const hi = wide ? FAR_GAS_WIDE_HI : (LATTICE_HI[q] as number);
          if (off < lo || off >= hi) continue;
          if ((cands.cut[c] as number) >= (t.cut[i] as number)) continue;
          let clear = true;
          for (let j = 0; j < t.n; j++) if (j !== i && Math.abs((cands.z[c] as number) - (t.z[j] as number)) < PACE_FLOOR) clear = false;
          expect(clear, `seed ${seed} window ${w} stop ${i}: the candidate at ${cands.z[c]} is shallower (${cands.cut[c]} against ${t.cut[i]}) and clear of every stop`).toBe(false);
        }
      }
    }
  }, 240_000);

  it("numbers and ids the far stops so that none meets the home window's, another far window's or the furniture's", () => {
    const seed = 20261121;
    const home = stopsFor(seed);
    expect(farKey(0)).not.toBe(0);
    expect(farOfKey(farKey(-17))).toBe(-17);
    const windows = [...new Set([...sampleOf(seed), -4, 3])];
    const held = windows.map((w) => holdFarWindow(seed, w));
    for (const w of held) expect(w).not.toBeNull();
    expect(holdFarWindow(seed, windows[0] as number), "held once: the same window").toBe(held[0]);
    const numbers = new Map<number, string>();
    const ids = new Map<number, string>();
    const keys = new Map<number, string>();
    const take = (m: Map<number, string>, n: number, what: string): void => {
      expect(m.has(n), `${what} meets ${m.get(n)}`).toBe(false);
      m.set(n, what);
    };
    const hw = homeWindow(seed);
    if (hw === null) throw new Error("no home window");
    for (let i = 0; i < home.n; i++) {
      take(numbers, stopNumber(hw, i), `home ${i}`);
      for (let k = 0; k < 8; k++) take(keys, stopNumber(hw, i) * 8 + k, `home ${i} key ${k}`);
      expect(stopNumber(hw, i)).toBeLessThan(FAR_NUMBER_BASE);
    }
    const homePads = padsOfWindow(hw);
    const allIds = (p: ReturnType<typeof padsOfWindow>): number[] => {
      const out: number[] = [];
      for (const l of p.layouts) out.push(l.bench.id, l.bin.id, ...l.signs.map((s) => s.id));
      for (const s of p.stations) out.push(...s.signs.map((g) => g.id));
      for (let k = 0; k < p.kn; k++) out.push(p.kId[k] as number);
      return out;
    };
    const homeIds = new Set(allIds(homePads));
    expect(homeIds.size).toBeGreaterThan(20);
    for (const id of homeIds) {
      expect(id).toBeGreaterThanOrEqual(PAD_ID_BASE);
      expect(id).toBeLessThan(FAR_ID_BASE);
    }
    let farStops = 0;
    let farIds = 0;
    for (const win of held) {
      if (win === null) continue;
      const t = win.table;
      const w = farOfKey(win.key);
      expect(win.firstNumber).toBe(farFirstNumber(w));
      expect(win.zLo).toBe(w * FAR_LENGTH);
      expect(win.zHi).toBe((w + 1) * FAR_LENGTH);
      for (let i = 0; i < t.n; i++) {
        farStops++;
        const q = win.lattice?.[i] as number;
        const n = stopNumber(win, i);
        expect(n).toBe(FAR_NUMBER_BASE + 8 * (w + FAR_BIAS) + q);
        take(numbers, n, `window ${w} stop ${i}`);
        for (let k = 0; k < 8; k++) take(keys, n * 8 + k, `window ${w} stop ${i} key ${k}`);
        expect(windowOfStop(seed, n)?.window).toBe(win);
        expect(windowOfStop(seed, n)?.index).toBe(i);
      }
      const pads = padsOfWindow(win);
      const mine = new Set(allIds(pads));
      for (const id of mine) {
        farIds++;
        expect(homeIds.has(id), `window ${w}: id ${id} is a home id`).toBe(false);
        expect(id).toBeGreaterThanOrEqual(FAR_ID_BASE);
        expect(id).toBeLessThan(FAR_ID_BASE + 16 * 8 * 2 * FAR_BIAS);
        for (let i = 0; i < t.n; i++) {
          const base = farIdBase(w, win.lattice?.[i] as number);
          if (id >= base && id < base + 16) take(ids, id, `window ${w} stop ${i}`);
        }
      }
      // Each stop's things are under its own position's id base.
      for (const l of pads.layouts) expect(l.bench.id).toBe(farIdBase(w, win.lattice?.[l.stop] as number));
    }
    expect(farStops).toBeGreaterThan(5);
    expect(farIds).toBeGreaterThan(10);
    expect(windowsOf(seed).length).toBe(1 + windows.length);
    expect(windowOfStop(seed, FAR_NUMBER_BASE - 1)).toBeNull();
    // The furniture's ids, over a hundred million metres of road, stay under the far ids.
    let top = 0;
    for (const z of [-1e8, -3e5, 0, 3e5, 1e8]) top = Math.max(top, furnitureId(Math.floor(z / 12.5), 5));
    expect(top).toBeLessThan(FAR_ID_BASE);
    expect(FURNITURE_ID_BASE).toBeLessThan(PAD_ID_BASE);
  }, 240_000);

  it("prints the mean stops per far window by kind over the sample, within sane bounds", () => {
    let wins = 0;
    const kinds = [0, 0, 0];
    const perQ = new Array<number>(FAR_Q).fill(0);
    const sizes = new Array<number>(8).fill(0);
    for (const seed of WORLDS) {
      for (const w of sampleOf(seed)) {
        const { table: t, lattice } = far(seed, w);
        wins++;
        sizes[t.n] = (sizes[t.n] as number) + 1;
        for (let i = 0; i < t.n; i++) {
          kinds[t.kind[i] as number] = (kinds[t.kind[i] as number] as number) + 1;
          perQ[lattice[i] as number] = (perQ[lattice[i] as number] as number) + 1;
        }
      }
    }
    const mean = kinds.map((k) => k / wins);
    const total = mean[0]! + mean[1]! + mean[2]!;
    const line = `far windows: ${wins} over ${WORLDS.length} worlds; mean stops per window ${total.toFixed(2)} (pull-offs ${mean[0]!.toFixed(2)}, beach accesses ${mean[1]!.toFixed(2)}, gas stations ${mean[2]!.toFixed(2)}); by lattice position ${perQ.map((c) => (c / wins).toFixed(2)).join(" ")}; windows with 0..7 stops ${sizes.join(" ")}; shares ${SHARE_PULL} ${SHARE_BEACH}\n`;
    process.stdout.write(line);
    try {
      appendFileSync(process.env.FAR_STATS_FILE ?? "/dev/null", line);
    } catch {
      /* a place to keep the line is optional */
    }
    expect(total).toBeGreaterThan(3);
    expect(total).toBeLessThan(5.5);
    expect(mean[2]).toBeGreaterThan(0.5);
    expect(mean[2]).toBeLessThanOrEqual(1);
    expect(mean[1]).toBeLessThanOrEqual(2);
    for (let q = 0; q < FAR_Q; q++) expect(perQ[q] as number, `position ${q} is filled somewhere`).toBeGreaterThan(0);
  });
});
