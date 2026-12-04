/**
 * The estuary on a town's site (`EstuarySite`, `site.ts`), read off the engine's valley 0, which the coast highway crosses on a bridge at its
 * mouth: the waterline, the bank's top and the floor's foot of each bank at a station every `ESTUARY_STEP` metres from the narrows to the head of
 * tide plus 200 m, the longest straight run of each bank's waterline, the bridge, and the road inland.
 *
 * The lines are read from the valley's natural ground (`siteGround`), never from the made ground: the plan reads the site and the made ground reads
 * the plan. The waterline is where that ground meets the sea (height 0), found by a scan outward from the axis and then a fixed number of bisection
 * steps, so every machine finds the same bits. Inland of the head of tide the river's water stands over the sea's and the ground at the axis is
 * dry, so a waterline there is the river's bed's edge (`riverProfileAt`).
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only.
 */
import { bridgeSpanFor, estuaryProfileAt, inlandRoadAt, riverProfileAt, SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { BANK_CHANNEL, CHANNEL_REACH } from "@csarkosh/engine/sim/valleys";
import { siteGround } from "./siteGround.js";
import type { EstuarySite, Run } from "./site.js";

/** The spacing of the stations along x, metres, and how far past the head of tide the last one stands. */
export const ESTUARY_STEP = 16;
export const ESTUARY_PAST_HEAD = 200;
/** The bank's top is where the ground first stands this high, metres over the sea. */
export const ESTUARY_TOP_HEIGHT = 2.5;
/** The floor's foot is where the ground's slope has passed this (rise over run) for `ESTUARY_FOOT_RUN` metres. */
export const ESTUARY_FOOT_SLOPE = 0.14;
export const ESTUARY_FOOT_RUN = 16;
/** The scans' steps outward from the axis, and how far they go, metres. */
export const ESTUARY_WATER_SCAN = 4;
export const ESTUARY_TOP_SCAN = 2;
export const ESTUARY_FOOT_SCAN = 8;
export const ESTUARY_SCAN_REACH = 1200;
/** The waterline's bisection steps after the scan. */
export const ESTUARY_BISECT_STEPS = 30;
/** A straight run keeps within this band, metres (2 m either side of its line). */
export const ESTUARY_STRAIGHT_BAND = 4;
/** Where the harbour's taper to the head begins: the head of tide's x less the taper's end and its length (the engine's `HARBOUR_TAPER_END` and `HARBOUR_TAPER`). */
export const ESTUARY_TAPER_FROM_HEAD = 510;
/** The least a bank's top stands clear of its waterline and its foot of its top, metres, where the ground says no distance (the river's bed above the sea). */
export const ESTUARY_MIN_GAP = 1;
/** The channel kept clear through the beach and under the bridge: the widest the engine's channel reaches from the axis, its reach with the banks' wander at its most. */
export const ESTUARY_CHANNEL_HALF = CHANNEL_REACH * (1 + BANK_CHANNEL);

export const ESTUARY_TUNABLES: Readonly<Record<string, number>> = {
  ESTUARY_STEP,
  ESTUARY_PAST_HEAD,
  ESTUARY_TOP_HEIGHT,
  ESTUARY_FOOT_SLOPE,
  ESTUARY_FOOT_RUN,
  ESTUARY_WATER_SCAN,
  ESTUARY_TOP_SCAN,
  ESTUARY_FOOT_SCAN,
  ESTUARY_SCAN_REACH,
  ESTUARY_BISECT_STEPS,
  ESTUARY_STRAIGHT_BAND,
  ESTUARY_TAPER_FROM_HEAD,
  ESTUARY_MIN_GAP,
  ESTUARY_CHANNEL_HALF,
};

const round2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * The longest stretch of stations whose values stay within `ESTUARY_STRAIGHT_BAND` of one another (2 m of a line), as its ends' x and the line's z
 * (the middle of the stretch's extremes). The first such stretch wins a tie.
 */
export function longestRun(v: readonly number[], x0: number, step: number): Run {
  let best = { i: 0, j: 0 };
  for (let i = 0; i < v.length; i++) {
    let lo = v[i] as number;
    let hi = lo;
    let j = i;
    while (j + 1 < v.length) {
      const a = Math.min(lo, v[j + 1] as number);
      const b = Math.max(hi, v[j + 1] as number);
      if (b - a > ESTUARY_STRAIGHT_BAND) break;
      lo = a;
      hi = b;
      j++;
    }
    if (j - i > best.j - best.i) best = { i, j };
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = best.i; k <= best.j; k++) {
    lo = Math.min(lo, v[k] as number);
    hi = Math.max(hi, v[k] as number);
  }
  return { x0: x0 + best.i * step, x1: x0 + best.j * step, z: round2((lo + hi) / 2) };
}

/** What one bank's lines are at one station, as distances from the axis (the frame's z less the axis, times the bank's sign). */
type BankAt = { water: number; top: number; foot: number };

/** The ground's height at a station's cross line: world x, and z as the distance `t` from the axis (world `axisZ`) on bank `sg`. */
function heightAtDistance(worldSeed: number, x: number, axisZ: number, sg: 1 | -1, t: number): number {
  return siteGround(worldSeed, x, axisZ + sg * t).h;
}

/** The three lines of a bank at the station at world `x`. `half` is the water's half width where the ground at the axis is dry (the river above the head of tide). */
function bankAt(worldSeed: number, x: number, axisZ: number, sg: 1 | -1, riverHalf: number): BankAt {
  let water = 0;
  if (heightAtDistance(worldSeed, x, axisZ, sg, 0) > SEA_LEVEL) {
    water = riverHalf;
  } else {
    let wet = 0;
    let dry = ESTUARY_SCAN_REACH;
    for (let t = ESTUARY_WATER_SCAN; t <= ESTUARY_SCAN_REACH; t += ESTUARY_WATER_SCAN) {
      if (heightAtDistance(worldSeed, x, axisZ, sg, t) > SEA_LEVEL) {
        dry = t;
        break;
      }
      wet = t;
    }
    for (let i = 0; i < ESTUARY_BISECT_STEPS; i++) {
      const mid = (wet + dry) / 2;
      if (heightAtDistance(worldSeed, x, axisZ, sg, mid) > SEA_LEVEL) dry = mid;
      else wet = mid;
    }
    water = (wet + dry) / 2;
  }
  // The top: the first ground at the bank's height, outward from the waterline.
  let top = water + ESTUARY_MIN_GAP;
  let found = false;
  for (let t = water; t <= water + ESTUARY_SCAN_REACH; t += ESTUARY_TOP_SCAN) {
    const h = heightAtDistance(worldSeed, x, axisZ, sg, t);
    if (h >= ESTUARY_TOP_HEIGHT) {
      top = t;
      found = true;
      break;
    }
  }
  if (!found) top = water + ESTUARY_SCAN_REACH;
  if (top < water + ESTUARY_MIN_GAP) top = water + ESTUARY_MIN_GAP;
  // The foot: the first place beyond the top where the ground has stood steeper than the floor's slope for the run's length.
  let foot = top + ESTUARY_MIN_GAP;
  let found2 = false;
  let run = 0;
  let from = 0;
  for (let t = top + ESTUARY_MIN_GAP; t <= ESTUARY_SCAN_REACH; t += ESTUARY_FOOT_SCAN) {
    const g = siteGround(worldSeed, x, axisZ + sg * t);
    const slope = Math.sqrt(g.dx * g.dx + g.dz * g.dz);
    if (slope > ESTUARY_FOOT_SLOPE) {
      if (run === 0) from = t;
      run += ESTUARY_FOOT_SCAN;
      if (run >= ESTUARY_FOOT_RUN) {
        foot = from;
        found2 = true;
        break;
      }
    } else run = 0;
  }
  if (!found2) foot = ESTUARY_SCAN_REACH;
  if (foot < top + ESTUARY_MIN_GAP) foot = top + ESTUARY_MIN_GAP;
  return { water, top, foot };
}

/**
 * The estuary of valley 0 on a world's coast, in the site's frame (the anchor's x and z taken off), or undefined where the registered place has no
 * valleys or no estuary reaches the narrows. `anchor` is the highway's centre at the cove's z.
 */
export function readEstuary(worldSeed: number, anchor: { readonly x: number; readonly z: number }): EstuarySite | undefined {
  const bridge = bridgeSpanFor(worldSeed, 0);
  const at0 = estuaryProfileAt(worldSeed, 0, anchor.x);
  if (bridge === null || at0 === null) return undefined;
  const narrowsWorld = at0.narrowsX;
  const headWorld = at0.headX;
  const axisZ = at0.axisZ;
  const n = Math.floor((headWorld - narrowsWorld + ESTUARY_PAST_HEAD) / ESTUARY_STEP) + 1;
  const waterN: number[] = [];
  const waterS: number[] = [];
  const topN: number[] = [];
  const topS: number[] = [];
  const footN: number[] = [];
  const footS: number[] = [];
  const roadZ: number[] = [];
  const roadGrade: number[] = [];
  // The road's side is read where the engine's road first stands: it leaves the highway at one end of the bridge, and a world's road may start further inland than three stations from the narrows (world 47's starts 80 m in), where it is asked of nothing.
  let first = inlandRoadAt(worldSeed, 0, narrowsWorld + 3 * ESTUARY_STEP);
  for (let i = 0; first === null && i < n; i++) first = inlandRoadAt(worldSeed, 0, narrowsWorld + i * ESTUARY_STEP);
  const side = first?.side === -1 ? -1 : 1;
  const startZ = (side === 1 ? bridge.zB : bridge.zA) - anchor.z;
  for (let i = 0; i < n; i++) {
    const x = narrowsWorld + i * ESTUARY_STEP;
    // Above the head of tide the sea has no say: the river's bed (and the bend of its centre off the axis) is the water's width.
    let riverHalf = 8;
    const river = riverProfileAt(worldSeed, 0, x);
    if (river !== null) {
      const off = river.zc - axisZ;
      riverHalf = river.bedHalf + (off < 0 ? -off : off);
    }
    const nb = bankAt(worldSeed, x, axisZ, 1, riverHalf);
    const sb = bankAt(worldSeed, x, axisZ, -1, riverHalf);
    const rz = axisZ - anchor.z;
    waterN.push(round2(rz + nb.water));
    topN.push(round2(rz + nb.top));
    footN.push(round2(rz + nb.foot));
    waterS.push(round2(rz - sb.water));
    topS.push(round2(rz - sb.top));
    footS.push(round2(rz - sb.foot));
    const road = inlandRoadAt(worldSeed, 0, x);
    roadZ.push(round2(road === null ? startZ : road.centreZ - anchor.z));
    roadGrade.push(round2(road === null ? bridge.deckH : road.grade));
  }
  const x0 = narrowsWorld - anchor.x;
  const headX = headWorld - anchor.x;
  const straight = { N: longestRun(waterN, x0, ESTUARY_STEP), S: longestRun(waterS, x0, ESTUARY_STEP) };
  return {
    axisZ: round2(axisZ - anchor.z),
    x0,
    step: ESTUARY_STEP,
    waterN,
    waterS,
    topN,
    topS,
    footN,
    footS,
    narrowsX: x0,
    headX,
    taperX: headX - ESTUARY_TAPER_FROM_HEAD,
    straight,
    bridge: {
      zA: bridge.zA - anchor.z,
      zB: bridge.zB - anchor.z,
      xA: bridge.xA - anchor.x,
      xB: bridge.xB - anchor.x,
      deck: bridge.deckH,
      waterHalf: bridge.waterHalfWidth,
      channelHalf: ESTUARY_CHANNEL_HALF,
    },
    road: { side, startX: (side === 1 ? bridge.xB : bridge.xA) - anchor.x, startZ, z: roadZ, grade: roadGrade },
    channel: { half: ESTUARY_CHANNEL_HALF },
  };
}
