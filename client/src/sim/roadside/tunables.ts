/**
 * The highway's stops: every number that shapes where a stop can stand and what it is, in one record, as the railroad's bed has `RAIL_TUNABLES`.
 *
 * A stop is a place beside the coast highway: a pull-off with a view, a beach access, a gas station with a small store. This folder makes the table of them for a world
 * (`walk.ts` reads the land beside the road, `stops.ts` keeps the records, `lookup.ts` answers which stop a point is in) and nothing else: no ground, no mask, no drawing.
 *
 * `ROADSIDE_TUNABLES` is deliberately not spread into the place's tunables yet: until a stage changes what a player sees or feels, the level id does not move. The stage that
 * first lays a stop on the ground adds it there, and raises `ROADSIDE_GEN` whenever the same world would give different stops.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */

/** The version of the table: raised whenever the same world gives different stops. */
export const ROADSIDE_GEN = 3;

/** A slot is this much of the highway's length, metres: `s = floor(z / SLOT)`. */
export const SLOT = 256;
/** The first and last slot walked: 156 slots, z from -19,968 to 19,968. (The highway runs on without end; a bridge stands at every valley.) */
export const SLOT_FIRST = -78;
export const SLOT_LAST = 77;
/** A station every this many metres of z, and a ground sample every `OFFSET_STEP` metres across (in x from the highway's centre line, as the engine measures its bed). Candidates stand on stations. */
export const STATION = 10;
export const OFFSET_STEP = 5;
/** The reading reaches this far seaward and inland of the centre line, metres. */
export const SEA_REACH = 150;
export const LAND_REACH = 50;

/**
 * How deep a cut the owner will allow, metres: 6, 10 or 20, the three tiers below. A stop exists when its footprint holds at a tier whose cut is at most this; the choice is
 * this number and nothing else, so changing it re-pins counts and rewrites no code.
 */
export const MAX_CUT = 10;
/** Whether a stop may stand on the sea side, past the railroad: 0 (the land side only), 1 (both). */
export const SEA_STOPS = 0;

/**
 * The tiers, by the level footprint's measures: its 90th percentile of |cut or fill| (the element at index floor(0.9 n) of those in order) and its largest, metres, and the cut a tier stands for (the number `MAX_CUT` is compared with).
 * Lay (up to 6 m, or a terrace: a plane the ground nearly is), graded (up to 10 m) and cut (up to 20 m, a rock face behind the pad).
 */
export const TIER_P90: readonly number[] = [3, 6, 12];
export const TIER_MAX: readonly number[] = [6, 10, 20];
export const TIER_CUT: readonly number[] = [6, 10, 20];
export const TIERS = 3;

/** A terraced footprint: a plane fitted to the ground. Its residuals' largest and 90th percentile, its slopes across and along, and how far its middle may stand from the grade line, metres. */
export const TERRACE_RMAX = 3;
export const TERRACE_P90 = 1.5;
export const TERRACE_CROSS = 0.1;
export const TERRACE_ALONG = 0.08;
export const TERRACE_HEIGHT = 8;
/** The score a candidate is chosen by (the least wins): its 90th percentile plus this share of its largest. */
export const SCORE_MAX_SHARE = 0.3;

/** The kinds, as the records hold them. */
export const PULLOFF = 0;
export const BEACH = 1;
export const GAS = 2;
export const KINDS = 3;

/** A footprint (along the road by across it), metres: a bay for a pull-off, a bench for a beach access and a small gas station, a lot for a large one. */
export const BAY_LENGTH = 40;
export const BAY_DEPTH = 10;
export const BENCH_LENGTH = 40;
export const BENCH_DEPTH = 25;
export const LOT_LENGTH = 60;
export const LOT_DEPTH = 40;

/**
 * A pad's near edge, metres from the centre line: clear of the bed (5.5 m) and the power line's poles (9 m) on the land side, of the railroad's bench (16 m seaward, 2.75 m half width)
 * on the sea. (The survey wrote 24 for the sea side; its grid is 5 m and its footprints read from 25, which is what is held to here.)
 */
export const NEAR_LAND = 10;
export const NEAR_SEA = 25;

/** What a pull-off needs: the road this high over the sea (slot mean), and the sea side no higher than the grade line by more than this within `SEA_REACH`. */
export const PULLOFF_MIN_HEIGHT = 12;
export const VIEW_RISE = 1;
/** What a beach access needs: the road no higher than this over the sea, the shore within this of the centre line, and the way down no steeper than this on average. */
export const BEACH_MAX_HEIGHT = 14;
export const BEACH_SHORE = 80;
export const BEACH_SLOPE = 0.8;
/** The beach's way down is read from this offset seaward (the railroad's bank; the survey says 24, its grid is 5 m) to the water. */
export const BEACH_FROM = 25;
/** What a gas station needs: the road's grade along the slot at most this. */
export const GAS_GRADE = 0.05;
/** Ground this low is water, metres over the sea. */
export const WET = 0.4;

/** The drive mouths of a kind, metres apart along the road: two for a gas station (a large one and a small), one for the rest (the mouths are then the same station). */
export const GAS_MOUTHS_LARGE = 50;
export const GAS_MOUTHS_SMALL = 40;

/** What the walk keeps clear of, metres: the town's reach is kept whole, the cove by this much each way (the town's ground digests read 850 m), a bridge's span by this much past each end. */
export const COVE_CLEAR = 900;
export const BRIDGE_CLEAR = 60;
/**
 * The pacing: the stops are chosen from the candidates by two walks outward from the town's band (`stops.ts`), the rare kinds first. A gas station is the nearest gas-capable candidate `PACE_MIN` or
 * more from the walk's start, then each `GAS_GAP` or more beyond the last; a beach access likewise with `BEACH_GAP`; where several lie within `PACE_PICK` beyond the nearest, the best of them. The
 * pull-offs fill the rest, one `PACE_MIN` to `PACE_MAX` on from the last stop, and no two stops are nearer than `PACE_FLOOR` between pad centres.
 */
export const PACE_MIN = 1000;
export const PACE_MAX = 2200;
export const PACE_FLOOR = 600;
export const PACE_PICK = 1000;
export const GAS_GAP = 6000;
export const BEACH_GAP = 3000;
/** A point this near a pad (along and across) is the pad's for `roadsideAt`: the room the stage that grades it will want for its banks. */
export const REACH = 30;

/** The salts the records' hashes are drawn from (state and name are made of them by a later stage): never renumbered, a new one is added. */
export const SALT_STOP = 0x5bd1e995;
export const SALT_NAME = 0x27d4eb2f;
export const SALT_STATE = 0x165667b1;

/** What the table declares of itself for the level id, for the stage that spreads it into the place's tunables. Not spread yet. */
export const ROADSIDE_TUNABLES: Readonly<Record<string, number>> = {
  ROADSIDE_GEN,
  SLOT,
  SLOT_FIRST,
  SLOT_LAST,
  STATION,
  OFFSET_STEP,
  SEA_REACH,
  LAND_REACH,
  MAX_CUT,
  SEA_STOPS,
  TIER_P90_0: TIER_P90[0] as number,
  TIER_P90_1: TIER_P90[1] as number,
  TIER_P90_2: TIER_P90[2] as number,
  TIER_MAX_0: TIER_MAX[0] as number,
  TIER_MAX_1: TIER_MAX[1] as number,
  TIER_MAX_2: TIER_MAX[2] as number,
  TERRACE_RMAX,
  TERRACE_P90,
  TERRACE_CROSS,
  TERRACE_ALONG,
  TERRACE_HEIGHT,
  SCORE_MAX_SHARE,
  BAY_LENGTH,
  BAY_DEPTH,
  BENCH_LENGTH,
  BENCH_DEPTH,
  LOT_LENGTH,
  LOT_DEPTH,
  NEAR_LAND,
  NEAR_SEA,
  PULLOFF_MIN_HEIGHT,
  VIEW_RISE,
  BEACH_MAX_HEIGHT,
  BEACH_SHORE,
  BEACH_SLOPE,
  BEACH_FROM,
  GAS_GRADE,
  WET,
  GAS_MOUTHS_LARGE,
  GAS_MOUTHS_SMALL,
  COVE_CLEAR,
  BRIDGE_CLEAR,
  PACE_MIN,
  PACE_MAX,
  PACE_FLOOR,
  PACE_PICK,
  GAS_GAP,
  BEACH_GAP,
  REACH,
  SALT_STOP,
  SALT_NAME,
  SALT_STATE,
};
