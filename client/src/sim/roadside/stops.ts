/**
 * The stops of a world, as records: a table of typed arrays, one slot a field (struct of arrays, as `regs.ts` holds registers), made once from the walk's drafts and read by the lookup.
 *
 * **The record** `stop`, field by field (index `i`):
 * - `kind`: `PULLOFF`, `BEACH` or `GAS`; `kinds`: a mask (`1 << kind`) of every kind the slot can hold at the cut allowed, the chosen kind among them (a large gas station, a beach access, a small gas station,
 *   a pull-off: the scarcest by the land first).
 * - `slot`: `floor(z / SLOT)` of the centre; `side`: +1 land (inland, +x), -1 sea (past the railroad).
 * - the pad, an oriented rectangle in the road's frame (along z, across x from the centre line, as the engine measures its bed): its centre station `z`, its near edge `near` (signed offset from the
 *   centre line), `depth` across (away from the road) and `length` along; so it spans `[uLo, uHi]` across and `z ± length / 2` along. The plane it is graded to is
 *   `h(u, z) = h0 + sa * (z - zc) + sc * (u - uMid)`, `uMid` the middle of the pad's depth: level across and along the highway's own grade, or a terrace (`terraced` 1) at its own height.
 * - `mouthIn`, `mouthOut`: the stations of its drive's mouths on the road, the first and the second a car driving toward +z meets (the same station for a kind with one mouth).
 * - `cut`: the deepest cut or fill the pad needs, metres (a terrace's largest residual); `tier`: 0, 1 or 2 for the 6, 10 or 20 m cut it stands for (`TIER_CUT`).
 * - `hash`: a 32-bit hash of the world, the slot, the kind and the side, which a later stage draws the stop's state and name from (`SALT_STATE`, `SALT_NAME`).
 * The table also holds the highway's centre line's x at every 10 m station of the walk (`cx`): the road's frame the pads are measured in, between stations a straight line through them
 * (`ROADSIDE_FRAME_ERROR` of `lookup.ts` says how far that stands from the engine's own).
 *
 * Which stops exist is `MAX_CUT` and `SEA_STOPS` applied to the walk's drafts: for each slot in order, the kind that holds at the least cut within `MAX_CUT`, on a side `SEA_STOPS` allows,
 * so long as its pad stands `PAD_GAP` clear of the last pad on its side. Everything else about the land is in the drafts, whatever the filter says.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { draftAt, SLOTS, V_BEACH, V_GAS_LARGE, V_GAS_SMALL, V_PULL, type Drafts } from "./walk.js";
import {
  BAY_DEPTH, BAY_LENGTH, BEACH, BENCH_DEPTH, BENCH_LENGTH, GAS, GAS_MOUTHS_LARGE, GAS_MOUTHS_SMALL, LOT_DEPTH, LOT_LENGTH, MAX_CUT, NEAR_LAND, NEAR_SEA, PAD_GAP, PULLOFF, SALT_STOP, SEA_STOPS,
  SLOT_FIRST, SLOT_LAST, TIERS, TIER_CUT,
} from "./tunables.js";

/** The slots the index covers: one before the first and one after the last, so that a pad's reach into the next slot is found. */
export const INDEX_FIRST = SLOT_FIRST - 1;
export const INDEX_COUNT = SLOT_LAST - SLOT_FIRST + 3;

/** What a world's stops are, as typed arrays. `n` records; the index and the centre line are per slot and per station. */
export type StopTable = {
  readonly seed: number;
  readonly n: number;
  readonly kind: Uint8Array;
  readonly kinds: Uint8Array;
  readonly slot: Int32Array;
  readonly side: Int8Array;
  readonly z: Float64Array;
  readonly near: Float64Array;
  readonly depth: Float64Array;
  readonly length: Float64Array;
  readonly h0: Float64Array;
  readonly sa: Float64Array;
  readonly sc: Float64Array;
  readonly mouthIn: Float64Array;
  readonly mouthOut: Float64Array;
  readonly cut: Float64Array;
  readonly tier: Uint8Array;
  readonly terraced: Uint8Array;
  readonly hash: Uint32Array;
  /** Per slot from `INDEX_FIRST` (`INDEX_COUNT` of them): the index of the stop standing in it, or -1. */
  readonly index: Int32Array;
  /** The centre line's x at the stations from `cxFirst` (an index: z = cxFirst * STATION). */
  readonly cx: Float64Array;
  readonly cxFirst: number;
};

/** The options of the filter: the cut allowed (metres) and whether the sea side may hold a stop. */
export type StopOptions = { readonly maxCut?: number; readonly seaStops?: number };

/**
 * What was found while the table was made, for a report: the slots that held a kind at the cut (`held`), those of them whose pad would have stood too near the last one on its side (`dropped`),
 * and the slots that can hold each kind (pull-off, beach access, gas station) at the cut, dropped ones among them: the survey's supply.
 */
export type StopStats = { readonly held: number; readonly dropped: number; readonly capable: readonly [number, number, number] };

/** A table of `n` empty records, with an empty index. */
function allocate(seed: number, n: number, cx: Float64Array, cxFirst: number): StopTable {
  return {
    seed,
    n,
    kind: new Uint8Array(n),
    kinds: new Uint8Array(n),
    slot: new Int32Array(n),
    side: new Int8Array(n),
    z: new Float64Array(n),
    near: new Float64Array(n),
    depth: new Float64Array(n),
    length: new Float64Array(n),
    h0: new Float64Array(n),
    sa: new Float64Array(n),
    sc: new Float64Array(n),
    mouthIn: new Float64Array(n),
    mouthOut: new Float64Array(n),
    cut: new Float64Array(n),
    tier: new Uint8Array(n),
    terraced: new Uint8Array(n),
    hash: new Uint32Array(n),
    index: new Int32Array(INDEX_COUNT).fill(-1),
    cx,
    cxFirst,
  };
}

/** A table with no stop, for a world not yet asked about. */
export function emptyStops(): StopTable {
  return allocate(NaN, 0, new Float64Array(0), 0);
}

/** The kind of a variant. */
function kindOf(variant: number): number {
  return variant === V_PULL ? PULLOFF : variant === V_BEACH ? BEACH : GAS;
}

/** The order variants are chosen in: a large gas station, a beach access (it needs the shore, which a small gas station does not), a small gas station, a pull-off. */
const PRIORITY: readonly number[] = [V_GAS_LARGE, V_BEACH, V_GAS_SMALL, V_PULL];
const FORM_LENGTH: readonly number[] = [BAY_LENGTH, BENCH_LENGTH, BENCH_LENGTH, LOT_LENGTH];
const FORM_DEPTH: readonly number[] = [BAY_DEPTH, BENCH_DEPTH, BENCH_DEPTH, LOT_DEPTH];

/** A 32-bit hash of a world's slot, kind and side. */
export function stopHash(seed: number, slot: number, kind: number, side: number): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ SALT_STOP;
  h = Math.imul(h ^ (slot + 0x10000), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ (kind * 2 + (side < 0 ? 1 : 0) + 1), 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The table of a world's stops from its drafts, and what the filter left out. */
export function buildStops(d: Drafts, options: StopOptions = {}): { table: StopTable; stats: StopStats } {
  const maxCut = options.maxCut ?? MAX_CUT;
  const seaStops = options.seaStops ?? SEA_STOPS;
  const sides = seaStops === 0 ? 1 : 2;
  // The records found, in order of slot, as plain numbers (the working of this function is let go of when it returns).
  type Pick = { slot: number; variant: number; side: number; tier: number; at: number; mask: number };
  const picks: Pick[] = [];
  const lastEnd = [-Infinity, -Infinity];
  let held = 0;
  let dropped = 0;
  const capable: [number, number, number] = [0, 0, 0];
  for (let si = 0; si < SLOTS; si++) {
    if (d.blocked[si] === 1) continue;
    let mask = 0;
    // Per variant: the least tier within the cut, on the first side that has one.
    const found: { variant: number; side: number; tier: number; at: number }[] = [];
    for (const variant of PRIORITY) {
      let best: { variant: number; side: number; tier: number; at: number } | null = null;
      for (let side = 0; side < sides; side++) {
        for (let tier = 0; tier < TIERS; tier++) {
          if ((TIER_CUT[tier] as number) > maxCut) break;
          const at = draftAt(si, side, variant, tier);
          if (Number.isNaN(d.z[at] as number)) continue;
          if (best === null || tier < best.tier) best = { variant, side, tier, at };
          break;
        }
      }
      if (best !== null) {
        mask |= 1 << kindOf(variant);
        found.push(best);
      }
    }
    if (found.length === 0) continue;
    held++;
    for (let k = 0; k < 3; k++) if ((mask & (1 << k)) !== 0) capable[k] = (capable[k] as number) + 1;
    let chosen: Pick | null = null;
    for (const f of found) {
      const zc = d.z[f.at] as number;
      const length = FORM_LENGTH[f.variant] as number;
      if (zc - length / 2 < (lastEnd[f.side] as number) + PAD_GAP) continue;
      chosen = { slot: SLOT_FIRST + si, variant: f.variant, side: f.side, tier: f.tier, at: f.at, mask };
      break;
    }
    if (chosen === null) {
      dropped++;
      continue;
    }
    lastEnd[chosen.side] = (d.z[chosen.at] as number) + (FORM_LENGTH[chosen.variant] as number) / 2;
    picks.push(chosen);
  }

  const n = picks.length;
  const table = allocate(d.seed, n, d.cx.slice(), d.cxFirst);
  const index = table.index;
  for (let i = 0; i < n; i++) {
    const p = picks[i] as Pick;
    const kind = kindOf(p.variant);
    const side = p.side === 0 ? 1 : -1;
    const length = FORM_LENGTH[p.variant] as number;
    const gap = p.variant === V_GAS_LARGE ? GAS_MOUTHS_LARGE : p.variant === V_GAS_SMALL ? GAS_MOUTHS_SMALL : 0;
    const zc = d.z[p.at] as number;
    table.kind[i] = kind;
    table.kinds[i] = p.mask;
    table.slot[i] = p.slot;
    table.side[i] = side;
    table.z[i] = zc;
    table.near[i] = side > 0 ? NEAR_LAND : -NEAR_SEA;
    table.depth[i] = FORM_DEPTH[p.variant] as number;
    table.length[i] = length;
    table.h0[i] = d.h0[p.at] as number;
    table.sa[i] = d.sa[p.at] as number;
    table.sc[i] = d.sc[p.at] as number;
    table.mouthIn[i] = zc - gap / 2;
    table.mouthOut[i] = zc + gap / 2;
    table.cut[i] = d.cut[p.at] as number;
    table.tier[i] = p.tier;
    table.terraced[i] = d.terraced[p.at] as number;
    table.hash[i] = stopHash(d.seed, p.slot, kind, side);
    index[p.slot - INDEX_FIRST] = i;
  }
  return { table, stats: { held, dropped, capable } };
}

/** The typed arrays of a table, in the order the digest reads them. */
function arraysOf(t: StopTable): readonly ArrayBufferView[] {
  return [t.kind, t.kinds, t.slot, t.side, t.z, t.near, t.depth, t.length, t.h0, t.sa, t.sc, t.mouthIn, t.mouthOut, t.cut, t.tier, t.terraced, t.hash, t.index, t.cx];
}

/** A 32-bit hash (FNV-1a over the bytes) of the whole table: every record's every field, the index and the centre line. */
export function stopsDigest(t: StopTable): string {
  let h = 0x811c9dc5;
  h = Math.imul(h ^ t.n, 0x01000193);
  h = Math.imul(h ^ t.cxFirst, 0x01000193);
  for (const a of arraysOf(t)) {
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ (bytes[i] as number), 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The number of stops of each kind in a table: pull-off, beach access, gas station. */
export function countByKind(t: StopTable): readonly [number, number, number] {
  const c: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < t.n; i++) {
    const k = t.kind[i] as number;
    c[k] = (c[k] as number) + 1;
  }
  return c;
}

/** The number of slots that can hold each kind (by `kinds`), pull-off, beach access, gas station: what the survey counts. */
export function countCapable(t: StopTable): readonly [number, number, number] {
  const c: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < t.n; i++) for (let k = 0; k < 3; k++) if (((t.kinds[i] as number) & (1 << k)) !== 0) c[k] = (c[k] as number) + 1;
  return c;
}
