/**
 * The walk: for a world seed, the highway read in slots of `SLOT` metres from `SLOT_FIRST` to `SLOT_LAST`, as the survey read it, and for each slot the footprints that can stand there.
 *
 * The method, which is the specification: stations every `STATION` metres along z, and across them every `OFFSET_STEP` metres in x from the highway's centre line (`SEA_REACH` seaward,
 * `LAND_REACH` inland), the ground's height at each from the engine's coast with the game's place over it. A candidate is a footprint of a kind's size (a bay, a bench, a lot) whose
 * centre stands on a station of the slot (its overhang may reach into the next) with its near edge `NEAR_LAND` (inland) or `NEAR_SEA` (seaward) metres from the centre line. Its cut or
 * fill at a sample is `d = ground - grade line` there, the grade line being the highway's own at that station; the footprint's measures are the 90th percentile of |d| (the element at index floor(0.9 n) of those in order),
 * its largest and its mean. It holds at a tier (`TIER_P90`, `TIER_MAX`, `TIER_CUT`: 6, 10 or 20 m of cut) when both are within the tier's, or as a terrace (a plane fitted to the ground whose
 * residuals, slopes and height are within `TERRACE_*`) at the lay tier. The slot's best candidate at each tier is the one of least `p90 + SCORE_MAX_SHARE * max`.
 * A kind then asks of the slot what its own rules say (`PULLOFF_*`, `BEACH_*`, `GAS_GRADE`), and each (side, variant, tier) keeps its best candidate: that is `Drafts`, the whole of what the
 * land says, every tier recorded; which of it becomes a stop is `stops.ts`'s filter by `MAX_CUT`.
 *
 * The walk allocates (it runs once for a world); what it makes is typed arrays, and the working (the strip of ground heights, the scratch) is let go of when it returns.
 * It keeps clear of the town's reach, 900 m of the cove, and every bridge's span and `BRIDGE_CLEAR` metres past each end: a footprint whose length meets one is no candidate.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { COVE_Z, roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { spansWithin } from "../town/bridgeDeck.js";
import { bankWidthD } from "../town/railBank.js";
import { townReachOf } from "../town/clearing.js";
import { planFor } from "../town/planFor.js";
import { whileReadingWithoutStops } from "./reading.js";
import { mouthFor } from "./mouthFor.js";
import { chooseWay } from "./stair.js";
import {
  BAY_DEPTH, BAY_LENGTH, BEACH_FROM, FACE_MAX, FACE_PEAK, FACE_ZONE, BEACH_MAX_HEIGHT, BEACH_SHORE, BEACH_SLOPE, BENCH_DEPTH, BENCH_LENGTH, BRIDGE_CLEAR, COVE_CLEAR, GAS_GRADE, LAND_REACH, LOT_DEPTH, LOT_LENGTH,
  NEAR_LAND, NEAR_SEA, OFFSET_STEP, PULLOFF_MIN_HEIGHT, SCORE_MAX_SHARE, SEA_REACH, SLOT, SLOT_FIRST, SLOT_LAST, STATION, TERRACE_ALONG, TERRACE_CROSS, TERRACE_HEIGHT,
  TERRACE_P90, TERRACE_RMAX, TIERS, TIER_MAX, TIER_P90, VIEW_RISE, WET,
} from "./tunables.js";

/** The variants a footprint is asked for: a pull-off's bay, a beach access's bench, a small gas station's bench and a large one's lot. */
export const V_PULL = 0;
export const V_BEACH = 1;
export const V_GAS_SMALL = 2;
export const V_GAS_LARGE = 3;
export const VARIANTS = 4;

/** The sides: index 0 the land (inland, +x), 1 the sea (seaward, past the railroad). */
export const SIDES = 2;

/** Slots walked. */
export const SLOTS = SLOT_LAST - SLOT_FIRST + 1;

/** What the walk made: typed arrays only. A draft is indexed by `draftAt(slotIndex, side, variant, tier)`; an empty one has z NaN. */
export type Drafts = {
  readonly seed: number;
  /** Per slot (index `s - SLOT_FIRST`): 1 where the town's reach, the cove or a bridge meets the slot, or no station of it could be read. */
  readonly blocked: Uint8Array;
  /** Per slot: the grade line's mean height over the sea, its steepest grade, the nearest wet ground seaward (m) and the beach's mean slope to the water. */
  readonly hRoad: Float64Array;
  readonly gradeMax: Float64Array;
  readonly shoreMin: Float64Array;
  readonly pathMean: Float64Array;
  /** Per draft: the candidate's centre station (NaN: none), the cut it needs (its largest |d|, or a terrace's largest residual), its 90th percentile, its score, its plane (height at the centre, slope along z, slope across x), and 1 for a terrace. */
  readonly z: Float64Array;
  readonly cut: Float64Array;
  readonly p90: Float64Array;
  readonly score: Float64Array;
  readonly h0: Float64Array;
  readonly sa: Float64Array;
  readonly sc: Float64Array;
  readonly terraced: Uint8Array;
  /** Per draft: for a beach access on the land side, the way down's option plus one (`stair.ts`), 0 for the rest: a beach access the land gives no way down is no draft. */
  readonly way: Uint8Array;
  /** Where the two walks of the pacing start, z: the north one at the edge of the town's excluded band (the cove's 900 m or the town's reach, whichever is further out), the south one likewise. */
  readonly startNorth: number;
  readonly startSouth: number;
  /** The highway's centre line's x at the stations from `cxFirst` (an index: z = cxFirst * STATION) on, `cx.length` of them. */
  readonly cx: Float64Array;
  readonly cxFirst: number;
  /** The first slot walked and how many (`SLOT_FIRST` and `SLOTS` for the home walk): per-slot arrays are indexed from `slotFirst`. */
  readonly slotFirst: number;
  readonly slotCount: number;
};

/** The index of a draft. */
export function draftAt(slotIndex: number, side: number, variant: number, tier: number): number {
  return ((slotIndex * SIDES + side) * VARIANTS + variant) * TIERS + tier;
}

/** The offsets read, seaward first: offset j is `-SEA_REACH + j * OFFSET_STEP`, and `J0` is the centre line's. */
const J0 = SEA_REACH / OFFSET_STEP;
const OFFSETS = (SEA_REACH + LAND_REACH) / OFFSET_STEP + 1;

/** The intervals of z the walk keeps clear of, as pairs: the town's reach, the cove, every bridge and its margin; and where the pacing's two walks start (the town's band: the reach or the cove's clearance, the further out). */
function clearOf(seed: number, firstSlot: number, lastSlot: number): { clear: Float64Array; north: number; south: number } {
  const out: number[] = [];
  const reach = townReachOf(planFor(seed));
  let north = COVE_Z + COVE_CLEAR;
  let south = COVE_Z - COVE_CLEAR;
  if (Number.isFinite(reach.z0) && Number.isFinite(reach.z1)) {
    out.push(COVE_Z + reach.z0, COVE_Z + reach.z1);
    if (COVE_Z + reach.z1 > north) north = COVE_Z + reach.z1;
    if (COVE_Z + reach.z0 < south) south = COVE_Z + reach.z0;
  }
  out.push(COVE_Z - COVE_CLEAR, COVE_Z + COVE_CLEAR);
  const spans = spansWithin(seed, firstSlot * SLOT - 400, (lastSlot + 1) * SLOT + 400);
  for (const b of spans) out.push(b.zA - BRIDGE_CLEAR, b.zB + BRIDGE_CLEAR);
  return { clear: Float64Array.from(out), north, south };
}

/** Whether the open stretch (lo, hi) meets any interval of `clear`. */
function meets(clear: Float64Array, lo: number, hi: number): boolean {
  for (let i = 0; i < clear.length; i += 2) if (hi > (clear[i] as number) && lo < (clear[i + 1] as number)) return true;
  return false;
}

/** Sorts `a[0..n)` ascending (insertion: n is at most 63) and answers the survey's 90th percentile: the element at index `floor(0.9 n)` (the last, where that is past the end). */
function p90Of(a: Float64Array, n: number): number {
  for (let i = 1; i < n; i++) {
    const v = a[i] as number;
    let j = i - 1;
    while (j >= 0 && (a[j] as number) > v) {
      a[j + 1] = a[j] as number;
      j--;
    }
    a[j + 1] = v;
  }
  const r = Math.floor(0.9 * n);
  return a[r > n - 1 ? n - 1 : r] as number;
}

/** The footprints asked for: variant, footprint (length, depth) by variant. */
const FP_LENGTH: readonly number[] = [BAY_LENGTH, BENCH_LENGTH, BENCH_LENGTH, LOT_LENGTH];
const FP_DEPTH: readonly number[] = [BAY_DEPTH, BENCH_DEPTH, BENCH_DEPTH, LOT_DEPTH];

/** The walk of a world: its drafts, over the home slots `SLOT_FIRST` to `SLOT_LAST`. Reads the ground without stops (`reading.ts`). */
export function walkWorld(seed: number): Drafts {
  return whileReadingWithoutStops(() => walk(seed, SLOT_FIRST, SLOTS));
}

/**
 * The walk over any run of slots, `count` of them from slot `first`: the same method and the same arithmetic as the home walk, which is this with the home slots. A slot's drafts depend on its own stations (30 m
 * past each end of the slot), the clear bands and the face rule's survey, so the drafts of a slot are those of the whole walk's, except for a beach access's way down within about 120 m of the range's ends,
 * where the way's planner reads the centre line past the strip (`test/roadside/walkRange.test.ts` pins both).
 */
export function walkSlots(seed: number, first: number, count: number): Drafts {
  return whileReadingWithoutStops(() => walk(seed, first, count));
}

function walk(seed: number, first: number, count: number): Drafts {
  const last = first + count - 1;
  /** The z range of the stations read: the first and last station index. */
  const K_FIRST = Math.floor((first * SLOT - 30) / STATION);
  const K_LAST = Math.floor(((last + 1) * SLOT - 1 + 30) / STATION);
  const STATIONS = K_LAST - K_FIRST + 1;
  const band = clearOf(seed, first, last);
  const clear = band.clear;
  const blocked = new Uint8Array(count);
  const need = new Uint8Array(STATIONS);
  for (let si = 0; si < count; si++) {
    const lo = (first + si) * SLOT;
    if (meets(clear, lo, lo + SLOT)) {
      blocked[si] = 1;
      continue;
    }
    const k0 = Math.floor((lo - 30) / STATION) - K_FIRST;
    const k1 = Math.floor((lo + SLOT - 1 + 30) / STATION) - K_FIRST;
    for (let k = k0; k <= k1; k++) need[k] = 1;
  }

  // The strip: the centre line and the grade line at each station needed, and the ground across it.
  const cx = new Float64Array(STATIONS);
  const G = new Float64Array(STATIONS);
  const GDZ = new Float64Array(STATIONS);
  const H = new Float64Array(STATIONS * OFFSETS);
  for (let k = 0; k < STATIONS; k++) {
    const z = (K_FIRST + k) * STATION;
    cx[k] = roadCenterX(seed, z);
    if (need[k] === 0) continue;
    const g = roadGradeAt(seed, z);
    G[k] = g.h;
    GDZ[k] = g.dz;
    for (let j = 0; j < OFFSETS; j++) H[k * OFFSETS + j] = elevationSampleAt(seed, (cx[k] as number) + (j - J0) * OFFSET_STEP, z).h;
  }

  // Per station: how far the sea side rises over the grade line (the view), the shore's offset and the way down to it.
  const rise = new Float64Array(STATIONS);
  const shore = new Float64Array(STATIONS);
  const down = new Float64Array(STATIONS);
  for (let k = 0; k < STATIONS; k++) {
    if (need[k] === 0) continue;
    let r = -Infinity;
    for (let j = 0; j < J0; j++) {
      const d = (H[k * OFFSETS + j] as number) - (G[k] as number);
      if (d > r) r = d;
    }
    rise[k] = r;
    let s = Infinity;
    for (let j = J0 - 1; j >= 0; j--) {
      if ((H[k * OFFSETS + j] as number) < WET) {
        s = (J0 - j) * OFFSET_STEP;
        break;
      }
    }
    shore[k] = s;
    down[k] = s === Infinity ? 0 : (s > BEACH_FROM ? ((H[k * OFFSETS + J0 - BEACH_FROM / OFFSET_STEP] as number) - (H[k * OFFSETS + J0 - s / OFFSET_STEP] as number)) / (s - BEACH_FROM) : 0);
  }

  const n = count * SIDES * VARIANTS * TIERS;
  const out: Drafts = {
    seed,
    blocked,
    hRoad: new Float64Array(count),
    gradeMax: new Float64Array(count),
    shoreMin: new Float64Array(count),
    pathMean: new Float64Array(count),
    z: new Float64Array(n).fill(NaN),
    cut: new Float64Array(n),
    p90: new Float64Array(n),
    score: new Float64Array(n).fill(Infinity),
    h0: new Float64Array(n),
    sa: new Float64Array(n),
    sc: new Float64Array(n),
    terraced: new Uint8Array(n),
    way: new Uint8Array(n),
    startNorth: band.north,
    startSouth: band.south,
    cx: cx.slice(),
    cxFirst: K_FIRST,
    slotFirst: first,
    slotCount: count,
  };

  /** What the way down's planner reads: the ground and the centre line, as the table keeps it. */
  const way_world = {
    heightAt: (x: number, z: number): number => elevationSampleAt(seed, x, z).h,
    centreAt: (z: number): number => {
      const f = z / STATION - K_FIRST;
      const k = Math.floor(f);
      return (cx[k] as number) + ((cx[k + 1] as number) - (cx[k] as number)) * (f - k);
    },
  };
  const buf = new Float64Array(64);
  // What a candidate's evaluation leaves: p90, max, mean, plane height, along slope, across slope, residual p90, residual max, plane height less the grade line's at the centre, and 1 where any sample of it is water.
  const st = new Float64Array(10);

  /** The footprint of `len` by `depth` on `side` (0 land, 1 sea) centred on station k: its measures into `st`. */
  function measure(side: number, len: number, depth: number, k: number): void {
    const ns = len / STATION + 1;
    const no = depth / OFFSET_STEP + 1;
    const near = side === 0 ? NEAR_LAND : NEAR_SEA;
    const kLo = k - (ns - 1) / 2;
    let m = 0;
    let max = 0;
    let sum = 0;
    let sumH = 0;
    let wet = 0;
    for (let i = 0; i < ns; i++) {
      const kk = kLo + i;
      const g = G[kk] as number;
      for (let q = 0; q < no; q++) {
        const off = side === 0 ? near + q * OFFSET_STEP : -(near + q * OFFSET_STEP);
        const h = H[kk * OFFSETS + J0 + off / OFFSET_STEP] as number;
        if (h < WET) wet = 1;
        const d = h - g;
        const a = d < 0 ? -d : d;
        buf[m++] = a;
        if (a > max) max = a;
        sum += a;
        sumH += h;
      }
    }
    st[9] = wet;
    st[1] = max;
    st[2] = sum / m;
    st[0] = p90Of(buf, m);
    // The plane fitted to the ground: the stations and the offsets are a full grid, so the fit separates into the mean and a slope along each axis.
    const meanH = sumH / m;
    let sa = 0;
    let saDen = 0;
    let sc = 0;
    let scDen = 0;
    const midU = side === 0 ? near + (depth / 2) : -(near + depth / 2);
    for (let i = 0; i < ns; i++) {
      const kk = kLo + i;
      const dz = (i - (ns - 1) / 2) * STATION;
      for (let q = 0; q < no; q++) {
        const off = side === 0 ? near + q * OFFSET_STEP : -(near + q * OFFSET_STEP);
        const du = off - midU;
        const h = H[kk * OFFSETS + J0 + off / OFFSET_STEP] as number;
        sa += h * dz;
        saDen += dz * dz;
        sc += h * du;
        scDen += du * du;
      }
    }
    sa = saDen === 0 ? 0 : sa / saDen;
    sc = scDen === 0 ? 0 : sc / scDen;
    let rmax = 0;
    m = 0;
    for (let i = 0; i < ns; i++) {
      const kk = kLo + i;
      const dz = (i - (ns - 1) / 2) * STATION;
      for (let q = 0; q < no; q++) {
        const off = side === 0 ? near + q * OFFSET_STEP : -(near + q * OFFSET_STEP);
        const du = off - midU;
        const h = H[kk * OFFSETS + J0 + off / OFFSET_STEP] as number;
        const r = h - meanH - sa * dz - sc * du;
        const a = r < 0 ? -r : r;
        buf[m++] = a;
        if (a > rmax) rmax = a;
      }
    }
    st[3] = meanH;
    st[4] = sa;
    st[5] = sc;
    st[6] = p90Of(buf, m);
    st[7] = rmax;
    st[8] = meanH - (G[k] as number);
  }

  /**
   * The face rule (`FACE_MAX`): the worst, over the survey's samples within `FACE_ZONE` beyond the footprint's far edge and along its length, of the land's own slope there (across the road, between neighbouring samples,
   * and along it) plus the bank's peak slope for the height `m` of the ground over the pad's plane, `FACE_PEAK * m / B(m)` (`bankWidthD`: the railroad's width for that height). `st` holds the footprint's fit (a terrace's plane).
   */
  function face(side: number, len: number, depth: number, k: number, terraced: number): number {
    const ns = len / STATION + 1;
    const near = side === 0 ? NEAR_LAND : NEAR_SEA;
    const kLo = k - (ns - 1) / 2;
    const midU = side === 0 ? near + depth / 2 : -(near + depth / 2);
    const sgn = side === 0 ? 1 : -1;
    const far = near + depth;
    let worst = 0;
    for (let i = 0; i < ns; i++) {
      const kk = kLo + i;
      const dz = (i - (ns - 1) / 2) * STATION;
      for (let off = far + OFFSET_STEP; off <= far + FACE_ZONE; off += OFFSET_STEP) {
        const jj = J0 + (sgn * off) / OFFSET_STEP;
        if (jj < 0 || jj >= OFFSETS) break;
        const h = H[kk * OFFSETS + jj] as number;
        const plane = terraced === 1 ? (st[3] as number) + (st[4] as number) * dz + (st[5] as number) * (sgn * off - midU) : (G[kk] as number);
        const m = h > plane ? h - plane : plane - h;
        const jn = jj + sgn;
        let slope = 0;
        if (jn >= 0 && jn < OFFSETS) {
          const a = ((H[kk * OFFSETS + jn] as number) - h) / OFFSET_STEP;
          slope = a < 0 ? -a : a;
        }
        if (i + 1 < ns) {
          const b = ((H[(kk + 1) * OFFSETS + jj] as number) - h) / STATION;
          const bb = b < 0 ? -b : b;
          if (bb > slope) slope = bb;
        }
        const e = slope + (FACE_PEAK * m) / bankWidthD(m).v;
        if (e > worst) worst = e;
      }
    }
    return worst;
  }

  for (let si = 0; si < count; si++) {
    if (blocked[si] === 1) continue;
    const s = first + si;
    const lo = s * SLOT;
    // The slot's own stations: the grade line, the beach and the way down.
    const kA = -Math.floor(-(lo / STATION)) - K_FIRST;
    const kB = Math.floor((lo + SLOT - 1) / STATION) - K_FIRST;
    let hSum = 0;
    let gMax = 0;
    let shMin = Infinity;
    let pSum = 0;
    let pN = 0;
    for (let k = kA; k <= kB; k++) {
      hSum += G[k] as number;
      const gd = GDZ[k] as number;
      if ((gd < 0 ? -gd : gd) > gMax) gMax = gd < 0 ? -gd : gd;
      if ((shore[k] as number) < shMin) shMin = shore[k] as number;
      if ((shore[k] as number) !== Infinity) {
        pSum += down[k] as number;
        pN++;
      }
    }
    const hRoad = hSum / (kB - kA + 1);
    const pathMean = pN === 0 ? Infinity : pSum / pN;
    out.hRoad[si] = hRoad;
    out.gradeMax[si] = gMax;
    out.shoreMin[si] = shMin;
    out.pathMean[si] = pathMean;
    const pullOk = hRoad >= PULLOFF_MIN_HEIGHT;
    const beachOk = hRoad <= BEACH_MAX_HEIGHT && shMin <= BEACH_SHORE && pathMean <= BEACH_SLOPE;
    const gasOk = gMax <= GAS_GRADE;
    for (let side = 0; side < SIDES; side++) {
      for (let variant = 0; variant < VARIANTS; variant++) {
        if (variant === V_PULL && !pullOk) continue;
        if (variant === V_BEACH && !beachOk) continue;
        if ((variant === V_GAS_SMALL || variant === V_GAS_LARGE) && !gasOk) continue;
        const len = FP_LENGTH[variant] as number;
        const depth = FP_DEPTH[variant] as number;
        // Candidates: the stations of the slot, nearest the slot's start first.
        for (let k = kA; k <= kB; k++) {
          const zc = (K_FIRST + k) * STATION;
          if (meets(clear, zc - len / 2, zc + len / 2)) continue;
          // The pull-off keeps its view: no rise of the sea side over the grade line beyond VIEW_RISE at any station of the footprint.
          if (variant === V_PULL) {
            let open = true;
            const half = len / STATION / 2;
            for (let kk = k - half; kk <= k + half; kk++) if ((rise[kk] as number) > VIEW_RISE) open = false;
            if (!open) continue;
          }
          measure(side, len, depth, k);
          // Any water in the footprint disqualifies it.
          if (st[9] === 1) continue;
          let tier = TIERS;
          for (let t = 0; t < TIERS; t++) {
            if ((st[0] as number) <= (TIER_P90[t] as number) && (st[1] as number) <= (TIER_MAX[t] as number)) {
              tier = t;
              break;
            }
          }
          let terraced = 0;
          if (
            tier > 0 &&
            (st[7] as number) <= TERRACE_RMAX &&
            (st[6] as number) <= TERRACE_P90 &&
            Math.abs(st[5] as number) <= TERRACE_CROSS &&
            Math.abs(st[4] as number) <= TERRACE_ALONG &&
            Math.abs(st[8] as number) <= TERRACE_HEIGHT
          ) {
            tier = 0;
            terraced = 1;
          }
          if (tier === TIERS) continue;
          // The face rule: no pad against a wall of hill.
          if (face(side, len, depth, k, terraced) > FACE_MAX) continue;
          const cutNeeded = terraced === 1 ? (st[7] as number) : (st[1] as number);
          const p = terraced === 1 ? (st[6] as number) : (st[0] as number);
          const score = p + SCORE_MAX_SHARE * cutNeeded;
          // Every tier at or above the one it holds at keeps its best, when it would win at one.
          let wins = false;
          for (let t = tier; t < TIERS; t++) if (score < (out.score[draftAt(si, side, variant, t)] as number)) wins = true;
          if (!wins) continue;
          // A beach access on the land side needs a way down on foot that the land gives (`stair.ts`): none, no candidate.
          let way = 0;
          if (variant === V_BEACH && side === 0) {
            way = chooseWay(way_world, mouthFor(seed, zc));
            if (way === 0) continue;
          }
          for (let t = tier; t < TIERS; t++) {
            const at = draftAt(si, side, variant, t);
            if (score < (out.score[at] as number)) {
              out.score[at] = score;
              out.z[at] = zc;
              out.cut[at] = cutNeeded;
              out.p90[at] = p;
              out.terraced[at] = terraced;
              out.way[at] = way;
              if (terraced === 1) {
                // A terrace stands at its own height: its plane is the ground's fit (slopes in x and z), through its middle.
                out.h0[at] = st[3] as number;
                out.sa[at] = st[4] as number;
                out.sc[at] = st[5] as number;
              } else {
                // A bench graded to the grade line: level across, along the highway's own grade.
                out.h0[at] = G[k] as number;
                out.sa[at] = GDZ[k] as number;
                out.sc[at] = 0;
              }
            }
          }
        }
      }
    }
  }
  return out;
}
