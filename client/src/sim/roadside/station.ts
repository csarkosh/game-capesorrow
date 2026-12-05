/**
 * A gas station: what stands on a gas stop's lot (the table's `GAS` record, 60 by 40 m for the large form and 40 by 25 for the small), as the simulation and the drawing both read it: where its mouths, curb, islands, pumps, canopy,
 * store, pole sign, lamp posts and cans stand, in the road's frame (`u` across from the centre line, `z` along), its state (open round the clock, shut, long dead: the record's hash), its name (`names.ts`), and the records the
 * town's builders draw its store from (`stationRecords`: a `Building`, its lot and its `BuildingUse`, which `game/town/padStation.ts` puts in a plan of one building). A station is made from its own record alone.
 *
 * **The form** is the record's: a lot 60 m long and 40 across is large (two mouths, two islands of three pumps, a 14 m store), 40 by 25 small (a drive through, one island of two pumps, a 10 m store). A large station whose
 * mouths cannot both clear the power line's poles keeps one mouth (`gasMouths`).
 * **The state** is `STATE_OPEN` percent open round the clock, up to `STATE_SHUT` shut (the store boarded, the lamps and the sign unlit, the pumps capped), the rest long dead (a ruin, no canopy panel lit, its sign dark and faded).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { polesIn } from "../town/powerLine.js";
import { centreOf } from "./frame.js";
import { gasMouths } from "./mouthFor.js";
import { stationName } from "./names.js";
import type { StopTable } from "./stops.js";
import {
  APRON_LOT_HALF, APRON_ROAD_HALF, APRON_ROAD_U, BENCH_LENGTH, CANOPY_FROM_LARGE, CANOPY_FROM_SMALL, CANOPY_HALF_LARGE, CANOPY_HALF_SMALL, CANOPY_TO_LARGE, CANOPY_TO_SMALL, CAN_U_LARGE, CAN_U_SMALL,
  CURB_GAP, CURB_U, ISLAND_AT_LARGE_0, ISLAND_AT_LARGE_1, ISLAND_AT_SMALL, ISLAND_HALF, ISLAND_HALF_LONG_LARGE, ISLAND_HALF_LONG_SMALL, LAMP_U_LARGE, LAMP_U_SMALL, LAMP_Z_LARGE, LAMP_Z_SMALL, LOT_INSET,
  PUMP_SPACING, SALT_STATE, SIGN_MOUTH_CLEAR, SIGN_POLE_CLEAR, SIGN_POST_U, STATE_OPEN, STATE_SHUT, STORE_DEPTH_LARGE, STORE_DEPTH_SMALL, STORE_FRONT_LARGE, STORE_FRONT_SMALL, STORE_WIDTH_LARGE,
  STORE_WIDTH_SMALL,
} from "./tunables.js";

const floor = Math.floor;
const abs = Math.abs;

export const STATE_OPEN_ROUND_THE_CLOCK = 0;
export const STATE_SHUT_DOWN = 1;
export const STATE_LONG_DEAD = 2;

/** A place on the lot in the road's frame. */
export type Spot = { readonly u: number; readonly z: number };
/** An upright box on the lot: its centre, half extent along z and half across (u). */
export type StationBox = { readonly u: number; readonly z: number; readonly hz: number; readonly hu: number };
/** A run of curb along the frontage: its `u` and the stretch of z it covers. */
export type CurbRun = { readonly u: number; readonly z0: number; readonly z1: number };

export type StationLayout = {
  readonly stop: number;
  readonly large: boolean;
  /** `STATE_OPEN_ROUND_THE_CLOCK`, `STATE_SHUT_DOWN` or `STATE_LONG_DEAD`. */
  readonly state: number;
  readonly name: string;
  readonly zc: number;
  /** The drive's mouths on the road, one or two, in order of z. */
  readonly mouths: readonly number[];
  readonly curb: readonly CurbRun[];
  /** The islands, and for each the stations of its pumps along z. */
  readonly islands: readonly StationBox[];
  readonly pumps: readonly Spot[];
  /** The canopy's roof: its extent across and along. */
  readonly canopy: { readonly u0: number; readonly u1: number; readonly z0: number; readonly z1: number };
  readonly store: StationBox;
  /** The pole sign's post, or null where no station along the frontage clears the poles. */
  readonly sign: Spot | null;
  /** The lamp posts, and the canopy's lit panels. */
  readonly posts: readonly Spot[];
  readonly panels: readonly Spot[];
  readonly cans: readonly Spot[];
  /** The three prices, in tenths of a cent over $4 ... as three digits (a 3-digit numeral each). */
  readonly prices: readonly [number, number, number];
};

/** A number in [0, 1) from a hash and a salt (integer arithmetic only). */
export function h01(sig: number, salt: number): number {
  let h = Math.imul((sig | 0) ^ Math.imul(salt | 0, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The state of a stop from its hash: the cumulative percents `STATE_OPEN` and `STATE_SHUT`. */
export function stationState(hash: number): number {
  const pc = floor(h01(hash, SALT_STATE) * 100);
  return pc < STATE_OPEN ? STATE_OPEN_ROUND_THE_CLOCK : pc < STATE_SHUT ? STATE_SHUT_DOWN : STATE_LONG_DEAD;
}

/** Whether a gas record is the large form: its lot is longer than a bench. */
export function isLarge(t: StopTable, i: number): boolean {
  return (t.length[i] as number) > BENCH_LENGTH;
}

/** The apron's half width at `u` (the pad's own trapezoid: `APRON_ROAD_HALF` at `APRON_ROAD_U` to `APRON_LOT_HALF` at the lot's edge). */
export function apronHalfAt(near: number, u: number): number {
  const lotLo = near + LOT_INSET;
  return APRON_ROAD_HALF + ((APRON_LOT_HALF - APRON_ROAD_HALF) * (u - APRON_ROAD_U)) / (lotLo - APRON_ROAD_U);
}

/** The station of gas stop `i` of a table: pure from the table's record and the world's power line. Made once for a world by `layoutPads`. */
export function layoutStation(seed: number, t: StopTable, i: number): StationLayout {
  const large = isLarge(t, i);
  const zc = t.z[i] as number;
  const near = t.near[i] as number;
  const hash = t.hash[i] as number;
  const mouths = gasMouths(seed, zc, (t.mouthOut[i] as number) - (t.mouthIn[i] as number), t.length[i] as number);
  const halfLen = (t.length[i] as number) / 2;
  // The curb: along the frontage, cut at each mouth by the apron's width there and a little more.
  const gapHalf = apronHalfAt(near, CURB_U) + CURB_GAP;
  const curb: CurbRun[] = [];
  let from = zc - halfLen + 0.5;
  for (const m of mouths) {
    if (m - gapHalf > from + 0.5) curb.push({ u: CURB_U, z0: from, z1: m - gapHalf });
    from = m + gapHalf;
  }
  if (zc + halfLen - 0.5 > from + 0.5) curb.push({ u: CURB_U, z0: from, z1: zc + halfLen - 0.5 });
  const islandAt = large ? [near + ISLAND_AT_LARGE_0, near + ISLAND_AT_LARGE_1] : [near + ISLAND_AT_SMALL];
  const hz = large ? ISLAND_HALF_LONG_LARGE : ISLAND_HALF_LONG_SMALL;
  const islands: StationBox[] = islandAt.map((u) => ({ u, z: zc, hz, hu: ISLAND_HALF }));
  const nPumps = large ? 3 : 2;
  const pumps: Spot[] = [];
  for (const u of islandAt) for (let k = 0; k < nPumps; k++) pumps.push({ u, z: zc + (k - (nPumps - 1) / 2) * PUMP_SPACING });
  const canopy = large
    ? { u0: near + CANOPY_FROM_LARGE, u1: near + CANOPY_TO_LARGE, z0: zc - CANOPY_HALF_LARGE, z1: zc + CANOPY_HALF_LARGE }
    : { u0: near + CANOPY_FROM_SMALL, u1: near + CANOPY_TO_SMALL, z0: zc - CANOPY_HALF_SMALL, z1: zc + CANOPY_HALF_SMALL };
  const sw = large ? STORE_WIDTH_LARGE : STORE_WIDTH_SMALL;
  const sd = large ? STORE_DEPTH_LARGE : STORE_DEPTH_SMALL;
  const sf = near + (large ? STORE_FRONT_LARGE : STORE_FRONT_SMALL);
  const store: StationBox = { u: sf + sd / 2, z: zc, hz: sw / 2, hu: sd / 2 };
  // The pole sign: the first station along the frontage that clears the poles and the aprons.
  const poles = polesIn(seed, zc - halfLen - 10, zc + halfLen + 10);
  let sign: Spot | null = null;
  for (const off of [0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15]) {
    const z = zc + off;
    if (abs(off) > halfLen - 4) continue;
    let ok = true;
    for (const p of poles) if (abs(p.z - z) < SIGN_POLE_CLEAR) ok = false;
    for (const m of mouths) if (abs(m - z) < gapHalf + SIGN_MOUTH_CLEAR) ok = false;
    if (ok) {
      sign = { u: SIGN_POST_U, z };
      break;
    }
  }
  const posts: Spot[] = large
    ? [{ u: near + LAMP_U_LARGE, z: zc - LAMP_Z_LARGE }, { u: near + LAMP_U_LARGE, z: zc + LAMP_Z_LARGE }]
    : [{ u: near + LAMP_U_SMALL, z: zc + LAMP_Z_SMALL }];
  const uMid = (canopy.u0 + canopy.u1) / 2;
  const panels: Spot[] = large
    ? [-6, -2, 2, 6].map((d) => ({ u: uMid, z: zc + d }))
    : [-3, 3].map((d) => ({ u: uMid, z: zc + d }));
  const canU = near + (large ? CAN_U_LARGE : CAN_U_SMALL);
  const cans: Spot[] = [{ u: canU, z: zc - sw / 2 - 0.8 }, { u: canU, z: zc + sw / 2 + 0.8 }];
  const p = (k: number): number => 459 + floor(h01(hash, 0x5e11 + k) * 70);
  const regular = p(0);
  const prices: [number, number, number] = [regular, regular + 20 + floor(h01(hash, 0x5e21) * 20), regular + 50 + floor(h01(hash, 0x5e22) * 30)];
  return { stop: i, large, state: stationState(hash), name: stationName(hash), zc, mouths, curb, islands, pumps, canopy, store, sign, posts, panels, cans, prices };
}

/** The stretch of the road's centre line a station stands at, for a test that the layout is in the road's frame: x of the centre line at z. */
export function stationCentre(t: StopTable, z: number): number {
  return centreOf(t, z);
}
