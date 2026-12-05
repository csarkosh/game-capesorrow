/**
 * The stops of a world, as records: a table of typed arrays, one slot a field (struct of arrays, as `regs.ts` holds registers), made once from the walk's drafts and read by the lookup.
 *
 * **The record** `stop`, field by field (index `i`):
 * - `kind`: `PULLOFF`, `BEACH` or `GAS`; `kinds`: a mask (`1 << kind`) of every kind the slot can hold at the cut allowed, the chosen kind among them.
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
 * Which stops exist is two steps from the walk's drafts. First the **candidates**: `MAX_CUT` and `SEA_STOPS` filter what the land can hold (a kind's pad at the least tier within the cut, on a side
 * `SEA_STOPS` allows), a candidate for each variant a slot holds. Then the **pacing**: two walks outward from the town's band, north and south, choose from the candidates about one stop every
 * `PACE_MIN` to `PACE_MAX` metres, the rare kinds first (`pace`). The table is the stops chosen; the candidates are returned beside it, for tests and the dev page, and let go
 * of with the walk's other working. Everything else about the land is in the drafts, whatever the filter says.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { whileReadingWithoutStops } from "./reading.js";
import { mouthFor } from "./mouthFor.js";
import { WAY_NONE, WAY_STRIDE, planWay, W_CX, W_CY, W_CZ, W_DX, W_DZ, W_FX, W_FY, W_FZ, W_HX, W_HY, W_HZ, W_LEN, W_UX, W_UZ, type WayPlan } from "./stair.js";
import { draftAt, V_BEACH, V_GAS_LARGE, V_GAS_SMALL, V_PULL, type Drafts } from "./walk.js";
import {
  BAY_DEPTH, BAY_LENGTH, BEACH, BENCH_DEPTH, BENCH_LENGTH, GAS, GAS_MOUTHS_LARGE, GAS_MOUTHS_SMALL, LOT_DEPTH, LOT_LENGTH, MAX_CUT, NEAR_LAND, NEAR_SEA, BEACH_GAP, GAS_GAP, PACE_FLOOR, PACE_MAX, PACE_MIN, PACE_PICK, PULLOFF, SALT_STOP, SEA_STOPS,
  SLOT_FIRST, SLOT_LAST, STATION, TIERS, TIER_CUT,
} from "./tunables.js";

/** The slots the home table's index covers: one before the first and one after the last, so that a pad's reach into the next slot is found. (Any table's own are `firstSlot - 1` and `slotCount + 2`.) */
export const INDEX_FIRST = SLOT_FIRST - 1;
export const INDEX_COUNT = SLOT_LAST - SLOT_FIRST + 3;

/** What a world's stops are, as typed arrays. `n` records; the index and the centre line are per slot and per station. */
export type StopTable = {
  readonly seed: number;
  readonly n: number;
  /** The first slot the table was made over and how many (the home table's are `SLOT_FIRST` and `SLOTS`): its `index` has `slotCount + 2` entries from slot `firstSlot - 1`. Not part of the digest. */
  readonly firstSlot: number;
  readonly slotCount: number;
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
  /**
   * A beach access's way down (`stair.ts`): per stop, `way` the option the walk chose plus one (0: none), `wayForm` its form (`WAY_NONE`, `WAY_PATH`, `WAY_STAIR`), `wayAt` its numbers (`WAY_STRIDE` a stop: the crossing, the head, the line, the foot) and
   * `trFirst`, `trCount` the stop's treads in the pool `trFrom`, `trTo`, `trTop`, `trUnder` (from where to where along the line, the top and the box's bottom of each). Made with the table, outside any sample.
   */
  readonly way: Uint8Array;
  readonly wayForm: Uint8Array;
  readonly wayAt: Float64Array;
  readonly trFirst: Int32Array;
  readonly trCount: Int32Array;
  readonly trFrom: Float64Array;
  readonly trTo: Float64Array;
  readonly trTop: Float64Array;
  readonly trUnder: Float64Array;
  /** Per slot from `INDEX_FIRST` (`INDEX_COUNT` of them): the index of the stop standing in it, or -1. */
  readonly index: Int32Array;
  /** The centre line's x at the stations from `cxFirst` (an index: z = cxFirst * STATION). */
  readonly cx: Float64Array;
  readonly cxFirst: number;
};

/** The options of the filter: the cut allowed (metres) and whether the sea side may hold a stop. */
export type StopOptions = { readonly maxCut?: number; readonly seaStops?: number };

/**
 * The candidates: what the land can hold at the cut allowed, one for each variant a slot holds (a bay, a bench for a beach access, a bench for a small gas station, a lot), at the least tier within
 * the cut and on the first side that has it, in order of slot and then variant. Working of the build: released with the walk's, and kept by nothing a terrain sample reads. `at` is the draft's index.
 */
export type Candidates = {
  readonly n: number;
  readonly slot: Int32Array;
  readonly kind: Uint8Array;
  readonly variant: Uint8Array;
  readonly side: Int8Array;
  readonly tier: Uint8Array;
  readonly z: Float64Array;
  readonly cut: Float64Array;
  readonly hash: Uint32Array;
  readonly at: Int32Array;
  /** The slot's mask of kinds it can hold at the cut, for each candidate. */
  readonly mask: Uint8Array;
  /** Where the pacing's two walks start. */
  readonly startNorth: number;
  readonly startSouth: number;
};

/**
 * What was found while the table was made, for a report: the slots that hold any candidate (`held`), and the slots that can hold each kind (pull-off, beach access, gas station) at the cut: the
 * survey's supply.
 */
export type StopStats = { readonly held: number; readonly capable: readonly [number, number, number] };

/** A table of `n` empty records, with an empty index. */
export function allocate(seed: number, n: number, cx: Float64Array, cxFirst: number, firstSlot: number = SLOT_FIRST, slotCount: number = SLOT_LAST - SLOT_FIRST + 1): StopTable {
  return {
    seed,
    n,
    firstSlot,
    slotCount,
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
    way: new Uint8Array(n),
    wayForm: new Uint8Array(n),
    wayAt: new Float64Array(n * WAY_STRIDE).fill(NaN),
    trFirst: new Int32Array(n),
    trCount: new Int32Array(n),
    trFrom: new Float64Array(0),
    trTo: new Float64Array(0),
    trTop: new Float64Array(0),
    trUnder: new Float64Array(0),
    index: new Int32Array(slotCount + 2).fill(-1),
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

/** The candidates of a world from its drafts, at the cut and sides allowed. */
export function candidatesOf(d: Drafts, maxCut: number, sides: number): { cands: Candidates; held: number; capable: [number, number, number] } {
  type C = { slot: number; variant: number; side: number; tier: number; at: number; mask: number };
  const list: C[] = [];
  let held = 0;
  const capable: [number, number, number] = [0, 0, 0];
  for (let si = 0; si < d.slotCount; si++) {
    if (d.blocked[si] === 1) continue;
    const found: C[] = [];
    let mask = 0;
    for (let variant = 0; variant < 4; variant++) {
      let best: C | null = null;
      for (let side = 0; side < sides; side++) {
        for (let tier = 0; tier < TIERS; tier++) {
          if ((TIER_CUT[tier] as number) > maxCut) break;
          const at = draftAt(si, side, variant, tier);
          if (Number.isNaN(d.z[at] as number)) continue;
          if (best === null || tier < best.tier) best = { slot: d.slotFirst + si, variant, side, tier, at, mask: 0 };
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
    for (const f of found) {
      f.mask = mask;
      list.push(f);
    }
  }
  const n = list.length;
  const cands: Candidates = {
    n,
    slot: new Int32Array(n),
    kind: new Uint8Array(n),
    variant: new Uint8Array(n),
    side: new Int8Array(n),
    tier: new Uint8Array(n),
    z: new Float64Array(n),
    cut: new Float64Array(n),
    hash: new Uint32Array(n),
    at: new Int32Array(n),
    mask: new Uint8Array(n),
    startNorth: d.startNorth,
    startSouth: d.startSouth,
  };
  for (let i = 0; i < n; i++) {
    const c = list[i] as C;
    const kind = kindOf(c.variant);
    const side = c.side === 0 ? 1 : -1;
    (cands.slot as Int32Array)[i] = c.slot;
    (cands.kind as Uint8Array)[i] = kind;
    (cands.variant as Uint8Array)[i] = c.variant;
    (cands.side as Int8Array)[i] = side;
    (cands.tier as Uint8Array)[i] = c.tier;
    (cands.z as Float64Array)[i] = d.z[c.at] as number;
    (cands.cut as Float64Array)[i] = d.cut[c.at] as number;
    (cands.hash as Uint32Array)[i] = stopHash(d.seed, c.slot, kind, side);
    (cands.at as Int32Array)[i] = c.at;
    (cands.mask as Uint8Array)[i] = c.mask;
  }
  return { cands, held, capable };
}

/** The distance of candidate `i` outward from a walk's start. */
function outward(c: Candidates, dir: number, start: number, i: number): number {
  return dir * ((c.z[i] as number) - start);
}

/** Whether candidate `a` is better than `b`: the least cut, then the least hash, then the lower distance from the walk's start. */
function better(c: Candidates, dir: number, start: number, a: number, b: number): boolean {
  const ca = c.cut[a] as number;
  const cb = c.cut[b] as number;
  if (ca !== cb) return ca < cb;
  const ha = c.hash[a] as number;
  const hb = c.hash[b] as number;
  if (ha !== hb) return ha < hb;
  return outward(c, dir, start, a) < outward(c, dir, start, b);
}

/**
 * The next of a rare kind: of the candidates `ok` allows at `minD` or more from the walk's start, the nearest; and among those within `PACE_PICK` beyond that one, the best (a large gas lot before a
 * small where `largeFirst`, then the least cut, the hash, the lower distance). -1 where there is none.
 */
function nearestPick(c: Candidates, dir: number, start: number, ok: (i: number) => boolean, minD: number, largeFirst: boolean): number {
  let nearest = Infinity;
  for (let i = 0; i < c.n; i++) {
    if (!ok(i)) continue;
    const d = outward(c, dir, start, i);
    if (d >= minD && d < nearest) nearest = d;
  }
  if (nearest === Infinity) return -1;
  let anyLarge = false;
  if (largeFirst) for (let i = 0; i < c.n; i++) if (ok(i) && outward(c, dir, start, i) >= minD && outward(c, dir, start, i) <= nearest + PACE_PICK && (c.variant[i] as number) === V_GAS_LARGE) anyLarge = true;
  let pick = -1;
  for (let i = 0; i < c.n; i++) {
    if (!ok(i)) continue;
    const d = outward(c, dir, start, i);
    if (d < minD || d > nearest + PACE_PICK) continue;
    if (anyLarge && (c.variant[i] as number) !== V_GAS_LARGE) continue;
    if (pick < 0 || better(c, dir, start, i, pick)) pick = i;
  }
  return pick;
}

/**
 * One walk outward from `start` in direction `dir` (+1 north, -1 south): the rare kinds first, the pull-offs filling the rest.
 * 1. Gas stations: the first is the nearest gas candidate `PACE_MIN` or more from the start, each next the nearest `GAS_GAP` or more beyond the last; where several lie within `PACE_PICK` beyond that
 *    nearest, a large lot before a small, then the least cut, the hash, the lower distance.
 * 2. Beach accesses: the same with `BEACH_GAP`, over the beach candidates `PACE_FLOOR` or more from every gas station (the pick among those: the least cut, the hash, the lower distance).
 * 3. Pull-offs fill the rest, the gas stations and beach accesses fixed as anchors: from the last stop (an anchor counts) the next pull-off is the best of the pull-off candidates `PACE_FLOOR` or more
 *    from every anchor in [last + `PACE_MIN`, last + `PACE_MAX`]; an anchor before it (or before the window's end where none is found) is the next stop instead; where the window holds neither, the
 *    nearest eligible pull-off or anchor beyond it. It ends where there is none.
 * A gas station or a beach access is chosen by 1 and 2 alone.
 */
function pace(c: Candidates, start: number, dir: number, out: number[]): void {
  const gas: number[] = [];
  for (let minD = PACE_MIN; ; ) {
    const p = nearestPick(c, dir, start, (i) => c.kind[i] === GAS, minD, true);
    if (p < 0) break;
    gas.push(p);
    minD = outward(c, dir, start, p) + GAS_GAP;
  }
  const farFromGas = (i: number): boolean => {
    for (const g of gas) if (Math.abs((c.z[i] as number) - (c.z[g] as number)) < PACE_FLOOR) return false;
    return true;
  };
  const beach: number[] = [];
  for (let minD = PACE_MIN; ; ) {
    const p = nearestPick(c, dir, start, (i) => c.kind[i] === BEACH && farFromGas(i), minD, false);
    if (p < 0) break;
    beach.push(p);
    minD = outward(c, dir, start, p) + BEACH_GAP;
  }
  const anchors = [...gas, ...beach].sort((p, q) => outward(c, dir, start, p) - outward(c, dir, start, q));
  const eligible = (i: number): boolean => {
    if ((c.kind[i] as number) !== PULLOFF) return false;
    for (const a of anchors) if (Math.abs((c.z[i] as number) - (c.z[a] as number)) < PACE_FLOOR) return false;
    return true;
  };
  let last = 0;
  for (;;) {
    let p = -1;
    for (let i = 0; i < c.n; i++) {
      if (!eligible(i)) continue;
      const d = outward(c, dir, start, i);
      if (d < last + PACE_MIN || d > last + PACE_MAX) continue;
      if (p < 0 || better(c, dir, start, i, p)) p = i;
    }
    let a = -1;
    for (const x of anchors) {
      if (outward(c, dir, start, x) > last) {
        a = x;
        break;
      }
    }
    let next = -1;
    if (p >= 0) next = a >= 0 && outward(c, dir, start, a) < outward(c, dir, start, p) ? a : p;
    else if (a >= 0 && outward(c, dir, start, a) <= last + PACE_MAX) next = a;
    else {
      // The nearest eligible pull-off or anchor beyond the window.
      let nearest = Infinity;
      for (let i = 0; i < c.n; i++) {
        if (!eligible(i)) continue;
        const d = outward(c, dir, start, i);
        if (d > last + PACE_MAX && d < nearest) nearest = d;
      }
      if (a >= 0 && outward(c, dir, start, a) > last + PACE_MAX && outward(c, dir, start, a) <= nearest) {
        next = a;
      } else if (nearest < Infinity) {
        for (let i = 0; i < c.n; i++) {
          if (!eligible(i) || outward(c, dir, start, i) !== nearest) continue;
          if (next < 0 || better(c, dir, start, i, next)) next = i;
        }
      }
    }
    if (next < 0) return;
    out.push(next);
    last = outward(c, dir, start, next);
  }
}

/**
 * The table of a world's stops from its drafts: the candidates at the cut allowed, then the two walks of the pacing. The candidates are returned beside it for the tests and the dev page; the
 * table (and what `roadsideAt` reads) is the chosen stops alone, in order of z.
 */
export function buildStops(d: Drafts, options: StopOptions = {}): { table: StopTable; stats: StopStats; candidates: Candidates } {
  const maxCut = options.maxCut ?? MAX_CUT;
  const seaStops = options.seaStops ?? SEA_STOPS;
  const { cands, held, capable } = candidatesOf(d, maxCut, seaStops === 0 ? 1 : 2);
  const south: number[] = [];
  const north: number[] = [];
  pace(cands, cands.startSouth, -1, south);
  pace(cands, cands.startNorth, 1, north);
  const picks: number[] = [];
  for (let i = south.length - 1; i >= 0; i--) picks.push(south[i] as number);
  for (const i of north) picks.push(i);
  return { table: tableFromPicks(d, cands, picks), stats: { held, capable }, candidates: cands };
}

/**
 * The table of the stops `picks` (indices of `cands`, in order of z) over the slots the drafts were walked for: the records from the candidates and the drafts, each beach access's way down made. `hashes`, where given, are the
 * records' hashes in place of the candidates' (a far window's stops are hashed by their place in the lattice, `farWalk.ts`). The home table is this with the pacing's picks.
 */
export function tableFromPicks(d: Drafts, cands: Candidates, picks: readonly number[], hashes?: ArrayLike<number>): StopTable {
  const n = picks.length;
  const table = allocate(d.seed, n, d.cx.slice(), d.cxFirst, d.slotFirst, d.slotCount);
  const index = table.index;
  const plans: (WayPlan | null)[] = [];
  for (let i = 0; i < n; i++) {
    const p = picks[i] as number;
    const variant = cands.variant[p] as number;
    const kind = cands.kind[p] as number;
    const side = cands.side[p] as number;
    const length = FORM_LENGTH[variant] as number;
    const gap = variant === V_GAS_LARGE ? GAS_MOUTHS_LARGE : variant === V_GAS_SMALL ? GAS_MOUTHS_SMALL : 0;
    const zc = cands.z[p] as number;
    const at = cands.at[p] as number;
    table.kind[i] = kind;
    table.kinds[i] = cands.mask[p] as number;
    table.slot[i] = cands.slot[p] as number;
    table.side[i] = side;
    table.z[i] = zc;
    table.near[i] = side > 0 ? NEAR_LAND : -NEAR_SEA;
    table.depth[i] = FORM_DEPTH[variant] as number;
    table.length[i] = length;
    table.h0[i] = d.h0[at] as number;
    table.sa[i] = d.sa[at] as number;
    table.sc[i] = d.sc[at] as number;
    table.mouthIn[i] = zc - gap / 2;
    table.mouthOut[i] = zc + gap / 2;
    table.cut[i] = d.cut[at] as number;
    table.tier[i] = cands.tier[p] as number;
    table.terraced[i] = d.terraced[at] as number;
    table.hash[i] = hashes === undefined ? (cands.hash[p] as number) : (hashes[i] as number);
    table.way[i] = d.way[at] as number;
    index[(cands.slot[p] as number) - (d.slotFirst - 1)] = i;
    plans.push(null);
  }
  return withWays(table, plans);
}

/**
 * The table with each beach access's way down made (`stair.ts`) from the option the walk chose: the line, the head and the foot in `wayAt`, the treads in the pool. Reads the ground without stops (the way lies seaward of
 * the railroad's bench, where no pad's ground is, and the table is not yet held). Outside any sample.
 */
function withWays(table: StopTable, plans: (WayPlan | null)[]): StopTable {
  const n = table.n;
  let any = false;
  for (let i = 0; i < n; i++) if ((table.way[i] as number) > 0) any = true;
  if (!any) return table;
  const seed = table.seed;
  const cx = table.cx;
  const cx0 = table.cxFirst;
  const world = {
    heightAt: (x: number, z: number): number => elevationSampleAt(seed, x, z).h,
    centreAt: (z: number): number => {
      const f = z / STATION - cx0;
      const k = Math.floor(f);
      return (cx[k] as number) + ((cx[k + 1] as number) - (cx[k] as number)) * (f - k);
    },
  };
  let total = 0;
  whileReadingWithoutStops(() => {
    for (let i = 0; i < n; i++) {
      const way = table.way[i] as number;
      const plan = way > 0 ? planWay(world, mouthFor(seed, table.z[i] as number), way - 1) : null;
      if (way > 0 && plan === null) throw new Error(`stop ${i} of world ${seed}: the walk chose a way down the land does not give`);
      plans[i] = plan;
      if (plan !== null) total += plan.treads.length;
    }
  });
  const trFrom = new Float64Array(total);
  const trTo = new Float64Array(total);
  const trTop = new Float64Array(total);
  const trUnder = new Float64Array(total);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const plan = plans[i] ?? null;
    table.wayForm[i] = plan === null ? WAY_NONE : plan.form;
    if (plan === null) continue;
    const o = i * WAY_STRIDE;
    table.wayAt[o + W_CX] = plan.cx;
    table.wayAt[o + W_CZ] = plan.cz;
    table.wayAt[o + W_CY] = plan.cy;
    table.wayAt[o + W_DX] = plan.dx;
    table.wayAt[o + W_DZ] = plan.dz;
    table.wayAt[o + W_HX] = plan.hx;
    table.wayAt[o + W_HZ] = plan.hz;
    table.wayAt[o + W_HY] = plan.hy;
    table.wayAt[o + W_UX] = plan.ux;
    table.wayAt[o + W_UZ] = plan.uz;
    table.wayAt[o + W_LEN] = plan.length;
    table.wayAt[o + W_FX] = plan.fx;
    table.wayAt[o + W_FZ] = plan.fz;
    table.wayAt[o + W_FY] = plan.fy;
    table.trFirst[i] = at;
    table.trCount[i] = plan.treads.length;
    for (const t of plan.treads) {
      trFrom[at] = t.from;
      trTo[at] = t.to;
      trTop[at] = t.top;
      trUnder[at] = t.under;
      at++;
    }
  }
  return { ...table, trFrom, trTo, trTop, trUnder };
}

/** The typed arrays of a table, in the order the digest reads them. */
function arraysOf(t: StopTable): readonly ArrayBufferView[] {
  return [t.kind, t.kinds, t.slot, t.side, t.z, t.near, t.depth, t.length, t.h0, t.sa, t.sc, t.mouthIn, t.mouthOut, t.cut, t.tier, t.terraced, t.hash, t.index, t.cx, t.way, t.wayForm, t.wayAt, t.trFirst, t.trCount, t.trFrom, t.trTo, t.trTop, t.trUnder];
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
