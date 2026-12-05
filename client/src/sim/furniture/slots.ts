/**
 * The highway's roadside furniture as data, one slot of 250 m of z at a time (`FURNITURE_SLOT_STATIONS` stations of `FURNITURE_STATION` m): what stands at each station on each side, and the guardrail's panels. A pure
 * function of the world's seed and the slot, read by the car (`lookup.ts`: what it knocks down, what it is held by) and by the drawing (`game/town/roadsideGeometry.ts`), so what is drawn is what the car meets.
 *
 * - **Stations.** z = 50 k. On each side of the centre line (the inland side is +x, the sea side -x), `FURNITURE_POST_OFF` m across in x, a post: a delineator with a reflector, white to the traffic that has it on its right and amber to
 *   the other way. In place of it, where it is wanted: a **chevron** on the outside of a bend tighter than `FURNITURE_CURVE_RADIUS` (every station of the bend); a **curve sign** a hundred metres before the bend, on the right
 *   of the traffic that comes to it; a **grade sign** a hundred metres before a descent steeper than `FURNITURE_GRADE`, likewise; and a **marker** on the inland post at every kilometre and every 1.6 km (`marker`: a
 *   bit for each, the player's units choosing which is drawn: the posts stand the same for everyone, so the car's world does not depend on them). Where a guardrail stands at the station the post is on the rail (`ON_RAIL`).
 * - **Guardrail.** In panels of `FURNITURE_PANEL` m along z, on the sea side where the ground `FURNITURE_DROP_AT` m seaward of the centre line stands `FURNITURE_DROP` m or more under the grade line (the interval of a
 *   station and the next is guarded if either has the drop), and on both sides at both approaches of every bridge outside the town's reach, from the parapet's end back `FURNITURE_APPROACH` m. A panel is a wall: a box
 *   from `FURNITURE_RAIL_FRONT` (the parapet's inner line) `FURNITURE_RAIL_DEPTH` m back, along the chord between its ends. A run that does not end at a bridge ends in a terminal post just past its end.
 * - **Where nothing stands.** Inside the town's reach (`townReachOf`: its own street furniture stands there), and on a bridge's deck and its first `BRIDGE_END` m either side.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. The table's arrays are typed and reused: building a slot makes no array of its own (the engine's calls make a few numbers).
 */
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { spanAt, spansWithin, type Bridge } from "../town/bridgeDeck.js";
import { townReachOf } from "../town/clearing.js";
import {
  FURNITURE_APPROACH, FURNITURE_CURVE_RADIUS, FURNITURE_DROP, FURNITURE_DROP_AT, FURNITURE_GRADE, FURNITURE_KM, FURNITURE_MILE, FURNITURE_PANEL, FURNITURE_RAIL_DEPTH,
  FURNITURE_RAIL_FRONT, FURNITURE_SLOT_STATIONS, FURNITURE_STATION,
} from "../town/furnitureTuning.js";
import { planFor } from "../town/planFor.js";
import { inMouth, meetsMouth, mouthSpansAt, stopsEpochAsked } from "../roadside/mouth.js";
import { ASK } from "../roadside/windows.js";
import { regs, type R3 } from "../town/regs.js";

const floor = Math.floor;
const abs = Math.abs;
const min = Math.min;
const max = Math.max;
const sqrt = Math.sqrt;

/** A slot's stations and panels: 5 of 50 m and 20 of 12.5 m, 250 m. */
export const SLOT_LENGTH = FURNITURE_STATION * FURNITURE_SLOT_STATIONS;
export const SLOT_PANELS = SLOT_LENGTH / FURNITURE_PANEL;
const STEPS = FURNITURE_STATION / FURNITURE_PANEL;
/** The grid of panel ends the centre line is read at: from -16 to 36 (stations -4 to 9), and the stations' and panels' offsets in their arrays. */
const NG = 53;
const G0 = 16;
const NE = 14;
const E0 = 4;
const NP = 22;
const P0 = 1;

/** What stands on a side of a station. */
export const NOTHING = 0;
export const DELINEATOR = 1;
export const CHEVRON = 2;
export const CURVE_SIGN = 3;
export const GRADE_SIGN = 4;
/** The post is on the guardrail's top there (a reflector on the rail's post): nothing a car can knock down. */
export const ON_RAIL = 6;

/** The sides: the sea side is -x and the inland side +x; a guardrail's side index is the sea's 0 and the land's 1. */
export const SEA = 0;
export const LAND = 1;

/** A panel's flags: it stands; it meets a bridge's parapet at its low end or at its high end. */
export const PANEL = 1;
export const ATTACH_LOW = 2;
export const ATTACH_HIGH = 4;

/** The wall's centre line stands this far from the highway's centre line across in x, metres. */
export const RAIL_CENTRE = FURNITURE_RAIL_FRONT + FURNITURE_RAIL_DEPTH / 2;

/** One slot's furniture. A table is filled by `buildSlot` and read by index: no object is made to ask it anything. */
export class SlotTable {
  seed = NaN;
  slot = NaN;
  /** 1 where the slot was laid by a thread that held the world's stops (`roadside/mouth.ts`), 0 where it held none: a slot laid under 0 is laid again once the table is held. */
  epoch = 0;
  /** The centre line's x at the panel grid (`z = 12.5 (20 slot + g)`, g from -16): index g + 16. */
  readonly cx = new Float64Array(NG);
  /** The grade line's height at stations -4 to 9 (index e + 4), the road's grade there and its signed curvature (stations -3 to 8), and the ground's drop past the track (stations -1 to 6). */
  readonly h = new Float64Array(NE);
  readonly grade = new Float64Array(NE);
  readonly kappa = new Float64Array(NE);
  readonly drop = new Float64Array(NE);
  /** What stands at stations 0 to 4 on the sea side and the inland side, and its detail: a bend's direction (+1 toward +x), a descent's percent. */
  readonly sea = new Uint8Array(FURNITURE_SLOT_STATIONS);
  readonly land = new Uint8Array(FURNITURE_SLOT_STATIONS);
  readonly seaInfo = new Int8Array(FURNITURE_SLOT_STATIONS);
  readonly landInfo = new Int8Array(FURNITURE_SLOT_STATIONS);
  /** A marker's bits at each station: 1 a kilometre, 2 a mile. */
  readonly marker = new Uint8Array(FURNITURE_SLOT_STATIONS);
  /** The guardrail's panels -1 to 20 (index p + 1), a side's each: flags, and the wall's centre line ends (x, z) low then high. */
  readonly flags = [new Uint8Array(NP), new Uint8Array(NP)] as const;
  readonly xa = [new Float64Array(NP), new Float64Array(NP)] as const;
  readonly za = [new Float64Array(NP), new Float64Array(NP)] as const;
  readonly xb = [new Float64Array(NP), new Float64Array(NP)] as const;
  readonly zb = [new Float64Array(NP), new Float64Array(NP)] as const;
}

/** The z a panel grid step `g` of a slot stands at. */
export function gridZ(slot: number, g: number): number {
  return (slot * SLOT_PANELS + g) * FURNITURE_PANEL;
}

/** The town's reach in z for a seed: the seed, its low z and its high z. A typed register: asked for every car tick. */
const REACH = regs<R3>(3);
REACH[0] = NaN;

/** Loads the town's reach in z for `seed` (the box `townReachOf` gives, in z). */
export function reachOf(seed: number): R3 {
  if (REACH[0] !== seed) {
    const r = townReachOf(planFor(seed));
    REACH[0] = seed;
    REACH[1] = r.z0;
    REACH[2] = r.z1;
  }
  return REACH;
}

/** Whether z is inside the town's reach (the register is loaded). */
function inReach(z: number): boolean {
  return z >= (REACH[1] as number) && z <= (REACH[2] as number);
}

/** Whether nothing of the roadside stands at z: in the town's reach, or on a bridge's deck and its ends. */
function blocked(seed: number, z: number): boolean {
  return inReach(z) || spanAt(seed, z) !== null;
}

/**
 * What the engine says of a station, kept: a station is read by every slot whose table reaches it (3 of them), and the engine's grade line and ground make some kilobytes of garbage a call. A direct-mapped memo of
 * 512 stations (the seed and station named in the entry), so a drive down the road asks the engine once for each station: the grade line's height there, and the ground's drop 30 m seaward of it.
 */
const MEMO = 512;
const memoSeed = new Float64Array(MEMO).fill(NaN);
const memoK = new Int32Array(MEMO);
const memoH = new Float64Array(MEMO);
const memoDrop = new Float64Array(MEMO);

/** Index of the memo's entry for station `k` of `seed`, made if it is not there: the entry's `h` and `drop` are filled. */
function memoFor(seed: number, k: number, z: number, x: number): number {
  const i = k & (MEMO - 1);
  if (memoSeed[i] !== seed || memoK[i] !== k) {
    memoSeed[i] = seed;
    memoK[i] = k;
    memoH[i] = roadGradeAt(seed, z).h;
    memoDrop[i] = blocked(seed, z) ? -Infinity : (memoH[i] as number) - elevationAt(seed, x - FURNITURE_DROP_AT, z);
  }
  return i;
}

/** The sign of a number, with 0 for 0. */
function signOf(v: number): number {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

/** Whether z is in the stretch beside a span's end where a valley's road inland crosses the highway's roadside (`Bridge.cross`): nothing stands there on the land side. */
function inCross(bridges: readonly Bridge[], z: number): boolean {
  for (let b = 0; b < bridges.length; b++) {
    const c = (bridges[b] as Bridge).cross;
    if (c !== undefined && z > c[0] && z < c[1]) return true;
  }
  return false;
}

/** Fills `t` with the furniture of slot `slot` of the world `seed`. */
export function buildSlot(seed: number, slot: number, t: SlotTable): void {
  t.seed = seed;
  t.slot = slot;
  // The window that holds the slot's middle (`roadside/windows.ts`) is the slot's: its pull-offs' mouths, on their side of the road, are where nothing stands and no run of rail crosses (`roadside/mouth.ts`). Null where the thread holds none.
  ASK[0] = slot * SLOT_LENGTH + SLOT_LENGTH / 2;
  t.epoch = stopsEpochAsked(seed);
  const mouths = mouthSpansAt(seed, slot * SLOT_LENGTH + SLOT_LENGTH / 2);
  reachOf(seed);
  const j0 = slot * SLOT_PANELS;
  const zOf = (g: number): number => (j0 + g) * FURNITURE_PANEL;
  for (let g = -G0; g <= NG - G0 - 1; g++) t.cx[g + G0] = roadCenterX(seed, zOf(g));
  const cxAt = (g: number): number => t.cx[g + G0] as number;
  for (let e = -E0; e <= NE - E0 - 1; e++) {
    const i = memoFor(seed, slot * FURNITURE_SLOT_STATIONS + e, zOf(e * STEPS), cxAt(e * STEPS));
    t.h[e + E0] = memoH[i] as number;
    t.grade[e + E0] = 0;
    t.kappa[e + E0] = 0;
    t.drop[e + E0] = memoDrop[i] as number;
  }
  const S = FURNITURE_STATION;
  for (let e = -E0 + 1; e <= NE - E0 - 2; e++) {
    const xm = cxAt((e - 1) * STEPS);
    const x0 = cxAt(e * STEPS);
    const xp = cxAt((e + 1) * STEPS);
    const dh = (t.h[e + 1 + E0] as number) - (t.h[e - 1 + E0] as number);
    t.grade[e + E0] = dh / sqrt(4 * S * S + (xp - xm) * (xp - xm));
    const s = (xp - xm) / (2 * S);
    const q = 1 + s * s;
    t.kappa[e + E0] = (xp - 2 * x0 + xm) / (S * S) / (q * sqrt(q));
  }

  // ---- The guardrail: panels -1 to 20 on each side.
  const bridges: readonly Bridge[] = spansWithin(seed, zOf(-G0) - FURNITURE_APPROACH - 20, zOf(NG - G0) + FURNITURE_APPROACH + 20);
  for (let side = 0; side < 2; side++) {
    const sgn = side === SEA ? -1 : 1;
    for (let p = -P0; p <= SLOT_PANELS; p++) {
      const i = p + P0;
      const fl = t.flags[side] as Uint8Array;
      fl[i] = 0;
      const z0 = zOf(p);
      const z1 = zOf(p + 1);
      const mid = (z0 + z1) / 2;
      if (inReach(mid)) continue;
      if (mouths !== null && meetsMouth(mouths, z0, z1, sgn)) continue;
      // The sea side's run along a drop: whole panels, clear of every deck's end.
      let lo = z0;
      let hi = z1;
      let flag = 0;
      let whole = false;
      if (side === SEA) {
        const e = floor(p / STEPS);
        whole = ((t.drop[e + E0] as number) >= FURNITURE_DROP || (t.drop[e + 1 + E0] as number) >= FURNITURE_DROP) && !blocked(seed, z0) && !blocked(seed, mid) && !blocked(seed, z1);
        if (whole) flag = PANEL;
      }
      if (!whole) {
        // An approach: the stretch before a span's start and after its end, clipped to the panel.
        for (let b = 0; b < bridges.length; b++) {
          const br = bridges[b] as Bridge;
          // Where the road inland leaves the highway beside this end (`Bridge.cross`) the rail stops short of the road's bed and a margin, on the land side: a proper end, not a rail across the road.
          const cr = side === LAND && br.mouth !== undefined ? br.cross : undefined;
          const a0 = max(z0, br.zA - FURNITURE_APPROACH);
          const a1 = min(z1, cr !== undefined && br.mouth?.end === "A" ? min(br.zA, cr[0]) : br.zA);
          if (a1 - a0 > 0.01) {
            lo = a0;
            hi = a1;
            flag = PANEL | (a1 === br.zA ? ATTACH_HIGH : 0);
            break;
          }
          const c0 = max(z0, cr !== undefined && br.mouth?.end === "B" ? max(br.zB, cr[1]) : br.zB);
          const c1 = min(z1, br.zB + FURNITURE_APPROACH);
          if (c1 - c0 > 0.01) {
            lo = c0;
            hi = c1;
            flag = PANEL | (c0 === br.zB ? ATTACH_LOW : 0);
            break;
          }
        }
      }
      if (flag === 0) continue;
      fl[i] = flag;
      const xLo = lo === z0 ? cxAt(p) : roadCenterX(seed, lo);
      const xHi = hi === z1 ? cxAt(p + 1) : roadCenterX(seed, hi);
      (t.za[side] as Float64Array)[i] = lo;
      (t.zb[side] as Float64Array)[i] = hi;
      (t.xa[side] as Float64Array)[i] = xLo + sgn * RAIL_CENTRE;
      (t.xb[side] as Float64Array)[i] = xHi + sgn * RAIL_CENTRE;
    }
  }
  const railAt = (side: number, z: number, p: number): boolean => {
    for (let q = p - 1; q <= p; q++) {
      const i = q + P0;
      if (((t.flags[side] as Uint8Array)[i] as number) === 0) continue;
      if ((t.za[side] as Float64Array)[i] as number <= z + 1e-6 && (t.zb[side] as Float64Array)[i] as number >= z - 1e-6) return true;
    }
    return false;
  };

  // ---- The stations 0 to 4.
  const curved = (e: number): boolean => abs(t.kappa[e + E0] as number) * FURNITURE_CURVE_RADIUS > 1;
  const G = FURNITURE_GRADE;
  for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
    const z = zOf(e * STEPS);
    t.sea[e] = NOTHING;
    t.land[e] = NOTHING;
    t.seaInfo[e] = 0;
    t.landInfo[e] = 0;
    const k = slot * FURNITURE_SLOT_STATIONS + e;
    const z50 = k * S;
    t.marker[e] = (z50 % FURNITURE_KM === 0 ? 1 : 0) | (z50 % FURNITURE_MILE === 0 ? 2 : 0);
    if (blocked(seed, z)) continue;
    const seaOpen = mouths === null || !inMouth(mouths, z, -1);
    const landOpen = (mouths === null || !inMouth(mouths, z, 1)) && !inCross(bridges, z);
    t.sea[e] = !seaOpen ? NOTHING : railAt(SEA, z, e * STEPS) ? ON_RAIL : DELINEATOR;
    t.land[e] = !landOpen ? NOTHING : railAt(LAND, z, e * STEPS) ? ON_RAIL : DELINEATOR;
    const put = (side: number, what: number, info: number): void => {
      if ((side === SEA ? t.sea : t.land)[e] === ON_RAIL || (side === SEA ? !seaOpen : !landOpen)) return;
      (side === SEA ? t.sea : t.land)[e] = what;
      (side === SEA ? t.seaInfo : t.landInfo)[e] = info;
    };
    // A chevron on the outside of the bend: the sea side where it bends toward +x.
    if (curved(e)) {
      const turn = signOf(t.kappa[e + E0] as number);
      put(turn > 0 ? SEA : LAND, CHEVRON, turn);
    }
    // A curve sign two stations before a bend, on the right of the traffic that comes to it: northbound's right is the inland side, southbound's the sea's.
    if (curved(e + 2) && !curved(e + 1) && !curved(e)) put(LAND, CURVE_SIGN, signOf(t.kappa[e + 2 + E0] as number));
    if (curved(e - 2) && !curved(e - 1) && !curved(e)) put(SEA, CURVE_SIGN, signOf(t.kappa[e - 2 + E0] as number));
    // A grade sign two stations before a descent steeper than the limit: going north the road falls where the grade is negative, going south where it is positive.
    const g = (n: number): number => t.grade[n + E0] as number;
    if (g(e + 2) < -G && g(e + 1) >= -G && g(e) >= -G) put(LAND, GRADE_SIGN, floor(-g(e + 2) * 100 + 0.5));
    if (g(e - 2) > G && g(e - 1) <= G && g(e) <= G) put(SEA, GRADE_SIGN, floor(g(e - 2) * 100 + 0.5));
  }
}

/** The table made over, for a reader that must not share the car's pool (the drawing: a build is sliced, and the car's pool is evicted between its slices). */
export function slotTable(seed: number, slot: number): SlotTable {
  const t = new SlotTable();
  buildSlot(seed, slot, t);
  return t;
}

/** What a table holds, counted: the post line's stations (both sides, a post or a rail's post), the chevrons, curve signs, grade signs, the markers of each kind and the guardrail's length in metres. */
export type SlotTally = { posts: number; chevrons: number; curves: number; grades: number; km: number; miles: number; rail: number; knocks: number };

export function tallySlot(t: SlotTable, into: SlotTally): SlotTally {
  for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
    for (let side = 0; side < 2; side++) {
      const w = (side === SEA ? t.sea : t.land)[e] as number;
      if (w === NOTHING) continue;
      into.posts++;
      if (w === CHEVRON) into.chevrons++;
      else if (w === CURVE_SIGN) into.curves++;
      else if (w === GRADE_SIGN) into.grades++;
      if (w !== ON_RAIL) into.knocks++;
    }
    const m = t.marker[e] as number;
    if (m !== 0 && (t.land[e] as number) === DELINEATOR) {
      if ((m & 1) !== 0) into.km++;
      if ((m & 2) !== 0) into.miles++;
    }
  }
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < NP; i++) {
      const p = i - P0;
      if (p < 0 || p >= SLOT_PANELS) continue;
      if ((t.flags[side] as Uint8Array)[i] === 0) continue;
      const dx = (t.xb[side] as Float64Array)[i] as number - ((t.xa[side] as Float64Array)[i] as number);
      const dz = (t.zb[side] as Float64Array)[i] as number - ((t.za[side] as Float64Array)[i] as number);
      into.rail += sqrt(dx * dx + dz * dz);
      // A run's end that is not at a bridge has a terminal post.
      const fl = (t.flags[side] as Uint8Array)[i] as number;
      if (terminalLow(t, side, i, fl)) into.knocks++;
      if (terminalHigh(t, side, i, fl)) into.knocks++;
    }
  }
  return into;
}

/** Whether panel index `i` of a side has a terminal post at its low end: it stands, does not meet a parapet there, and is not joined to a panel before it. */
export function terminalLow(t: SlotTable, side: number, i: number, fl: number): boolean {
  if ((fl & ATTACH_LOW) !== 0) return false;
  const prev = i > 0 ? ((t.flags[side] as Uint8Array)[i - 1] as number) : 0;
  // `gridZ`'s arithmetic, written in: a helper that hands back a fraction makes a number on the heap wherever the call is not folded into its caller.
  const z0 = (t.slot * SLOT_PANELS + (i - P0)) * FURNITURE_PANEL;
  return prev === 0 || ((t.za[side] as Float64Array)[i] as number) > z0 + 1e-9;
}

/** The same at its high end. */
export function terminalHigh(t: SlotTable, side: number, i: number, fl: number): boolean {
  if ((fl & ATTACH_HIGH) !== 0) return false;
  const next = i < NP - 1 ? ((t.flags[side] as Uint8Array)[i + 1] as number) : 0;
  const z1 = (t.slot * SLOT_PANELS + (i - P0 + 1)) * FURNITURE_PANEL;
  return next === 0 || ((t.zb[side] as Float64Array)[i] as number) < z1 - 1e-9;
}

export { E0, G0, NG, NE, NP, P0 };
