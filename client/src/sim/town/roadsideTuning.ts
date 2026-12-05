/**
 * The highway's stops: every number that shapes where a stop can stand and what it is, in one record, as the railroad's bed has `RAIL_TUNABLES`. (Written in the town's folder, with no import, so that the place can spread it into its tunables;
 * `sim/roadside/tunables.ts` is this file as the stops' code reads it.)
 *
 * A stop is a place beside the coast highway: a pull-off with a view, a beach access, a gas station with a small store. This folder makes the table of them for a world
 * (`walk.ts` reads the land beside the road, `stops.ts` keeps the records, `lookup.ts` answers which stop a point is in) and nothing else: no ground, no mask, no drawing.
 *
 * `ROADSIDE_TUNABLES` is spread into the place's tunables (`place.ts`) since the stage that first laid a stop on the ground (the pull-off's pad, `groundStop.ts`), so the level id moves
 * with it. `ROADSIDE_GEN` is raised whenever the same world would give different stops, `ROADSIDE_GROUND` whenever the same stop would lay a different ground.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */

/** The version of the table: raised whenever the same world gives different stops. */
export const ROADSIDE_GEN = 4;
/**
 * The version of the far windows' stops (`sim/roadside/farWalk.ts`): raised whenever the same world gives different stops beyond the home stretch (the window's length, the lattice, the pacing, the share left out, the hash salts), so that
 * peers whose far stops differ do not meet (the level id carries it). The far windows' own numbers, ids and keys are the `FAR_*` below.
 */
export const ROADSIDE_FAR_GEN = 1;
/** The version of the ground a pull-off lays (`groundStop.ts`, with the mask and the paved ground that go with it): raised whenever the same stop would give a different ground, mask or paving. 2: a beach access's lot is laid as a pull-off's pad is (the kinds that lay a lot are `LOT_KIND_MASK`); a pull-off's own ground is as it was. 3: a gas station's lot is laid too (and the engine's cliff bands are kept off its far side, `groundStop.ts`, `stopKeepD`). */
export const ROADSIDE_GROUND = 3;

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
export const LAND_REACH = 80;

/**
 * How deep a cut the owner will allow, metres: 6, 10 or 20, the three tiers below. A stop exists when its footprint holds at a tier whose cut is at most this; the choice is
 * this number and nothing else, so changing it re-pins counts and rewrites no code.
 */
export const MAX_CUT = 20;
/**
 * The face rule: a footprint is no candidate where the ground behind its far edge would stand against it as a wall. Behind the pad the stage that grades it (`groundStop.ts`) eases the ground to the land's over the railroad's
 * bank (`railBank.ts`, at most 30 m wide however high the hill), so the step it makes in one metre is the land's own slope across the bank plus the bank's peak, `FACE_PEAK` (a cubic ease's steepest slope) times the hill's height over
 * the plane and over the bank's width for that height. The walk reads it from the survey over `FACE_ZONE` metres beyond the footprint's far edge and keeps out a footprint whose worst sample is over `FACE_MAX` (the ground test's
 * wall is a step of 3 m in a metre that the land did not have: the land's own slope is most of the sum, and the sum is held well under what the bank can add to it).
 */
export const FACE_ZONE = 25;
export const FACE_PEAK = 1.5;
export const FACE_MAX = 4;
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
/** The kinds whose lot is laid on the ground (graded, with a drive from the highway): a pull-off's and a beach access's (gravel) and a gas station's (asphalt). */
export const LOT_KIND_MASK = (1 << PULLOFF) | (1 << BEACH) | (1 << GAS);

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

/**
 * What a pull-off lays on the ground and over it, metres, from the highway's centre line across (`u`, the engine's offset) and along z from the pad's centre. A pull-off's pad is the table's
 * (`near` 10 and `depth` 10: u 10 to 20, `length` 40 along); the ground is graded flat over the pad *and the strip between it and the highway's bed* (`PAD_FLAT_NEAR` on), so there is no berm to
 * drive over between the paving and the lot, and falls to the land over a bank on the three other sides (the railroad's bank, `railBank.ts`: 2 m on level ground, 20 m for 10 m of difference).
 * The weight is nothing on the bed and within `PAD_RAMP` of it (`ROAD_BED_HALF`, 5.5: the engine's corridor holds the bed whatever the stage says), and the engine's corridor, which is still 95 percent
 * of the ground at the pad's near edge, carries the rest.
 */
export const PAD_FLAT_NEAR = 6.5;
export const PAD_RAMP = 1;
/** The widest a bank is, metres (the railroad's `RAIL_BANK_MIN` + `RAIL_BANK_EXTRA`): the reach a pad's stage asks the lookup for must hold it (`REACH`). */
export const PAD_BANK_MOST = 30;
/** What grows near a pad: trees are shut within `PAD_TREE_SHUT` of the flat (a tree's jitter is 3.5 m and its trunk's room another metre) and open over `PAD_TREE_RAMP`; ground cover and loose rock likewise. */
export const PAD_TREE_SHUT = 4.5;
export const PAD_TREE_RAMP = 3;
export const PAD_CLUTTER_SHUT = 2.5;
export const PAD_CLUTTER_RAMP = 2;
/** The drive: a tapered apron of gravel from `APRON_ROAD_U` (inside the asphalt's edge, 3.5) to the lot, `2 * APRON_ROAD_HALF` m wide at the highway and `2 * APRON_LOT_HALF` at the lot. */
export const APRON_ROAD_U = 3;
export const APRON_ROAD_HALF = 6;
export const APRON_LOT_HALF = 4;
/** The lot is the pad less this much on every side, metres, flat gravel; the apron meets it along its near edge. */
export const LOT_INSET = 0.5;
/** What stands on a pull-off, from the pad's centre (`PAD_*` offsets across from the highway's centre line, along z from the station), metres. */
export const RAIL_U = 10.4;
export const RAIL_GAP = 5;
export const RAIL_HALF = 18.6;
export const SIGN_AHEAD = 402;
export const SIGN_U = 8.2;

/**
 * What stands on a beach access's lot, from the pad's centre (across from the highway's centre line, along z), metres: a toilet shed at the lot's far end (a solid box, its door toward the road), half along and half across.
 * The bench and the bin stand where a pull-off's do (`pad.ts`).
 */
export const SHED_U = 28.5;
export const SHED_HALF_ALONG = 1.5;
export const SHED_HALF_ACROSS = 1.2;
export const SHED_HEIGHT = 2.5;
/**
 * The way down on foot (`stair.ts`), metres. From the drive's mouth, `CROSS_DZ` along the road either way (the first that serves), a walker crosses the highway (nothing is drawn there) and the railroad on a boarded crossing
 * across the line: its boards `CROSS_HALF` each side of the track's centre and `CROSS_WIDE` each side of its axis, their top `CROSS_TOP` over the bed (the rails' heads are 0.36) on ramps `CROSS_RAMP` long; then
 * down the seaward bank on a line sheared up to `WAY_SHEAR` of its length along the road, to where the ground is `WAY_FOOT_H` over the sea or less (and `WAY_FOOT_MIN` or more: not water). The flight is
 * `WAY_HALF` each side of its line, within `WAY_LENGTH_MOST` long, its treads laid down it by `stair.ts`'s rule (a riser of `WAY_RISE` wherever the ground leaves room, a level landing after `WAY_FLIGHT` risers), its risers at most `WAY_RISER_MOST`, its posts at most `WAY_POST_MOST` tall; where the ground along the line never climbs steeper than `WAY_PATH_SLOPE` over 2 m it is a gravel path, not a stair.
 */
export const CROSS_DZ = 9;
export const CROSS_HALF = 1.9;
export const CROSS_WIDE = 0.7;
export const CROSS_TOP = 0.34;
export const CROSS_RAMP = 0.55;
export const WAY_SHEAR = 0.35;
export const WAY_HALF = 0.6;
export const WAY_FOOT_H = 3;
export const WAY_FOOT_MIN = 0.7;
export const WAY_LENGTH_MOST = 80;
export const WAY_RISER_MOST = 0.3;
export const WAY_POST_MOST = 2.5;
export const WAY_PATH_SLOPE = 0.25;
/** The stair's treads: its rise and its run, a flight is at most `WAY_FLIGHT` risers and is followed by a level landing `WAY_LANDING` long; a tread stands `WAY_CLEAR` over the highest ground under it where it lies on the ground. */
/** The feature mask keeps trees, ground cover and rocks off the way down as it does the pad (`PAD_TREE_SHUT` and the rest, measured from the line), and a source's box reaches this far past it. */
export const WAY_MASK_REACH = 12;
export const WAY_RISE = 0.17;
export const WAY_RUN = 0.3;
export const WAY_FLIGHT = 10;
export const WAY_LANDING = 1.2;
export const WAY_CLEAR = 0.05;


/**
 * A gas station (`station.ts`), metres, from the pad's near edge (`NEAR_LAND`, 10 from the centre line) across and from the pad's centre along z; every number the walls and the car's surface read, so each is in the level id.
 * - **The frontage.** A curb of `CURB_HALF` half width at `CURB_U` from the centre line, with a gap at each mouth (the apron's half width there and `CURB_GAP` more), and a planter behind it to the lot's edge.
 * - **The islands.** Lanes of `LANE` across, an island `ISLAND_HALF` half wide between them, its half length `ISLAND_HALF_LONG_*` and its pumps `PUMP_SPACING` apart (3 on a large island, 2 on a small), under a canopy `CANOPY_HALF_*` half long, from `CANOPY_FROM_*` to
 *   `CANOPY_TO_*` across (offsets from the near edge). The large form has two islands (`ISLAND_AT_LARGE`, offsets of their centres) and the small one (`ISLAND_AT_SMALL`).
 * - **The store.** A box `STORE_WIDTH_*` along the road and `STORE_DEPTH_*` across, its front wall `STORE_FRONT_*` from the near edge, its door toward the road.
 * - **The pole sign** stands at `SIGN_POST_U` in the planter, on the first of the stations `SIGN_ALONG` from the pad's centre that clears the power line's poles by `SIGN_POLE_CLEAR` and the mouths' aprons by `SIGN_MOUTH_CLEAR`.
 * - **The lamp posts** stand at `LAMP_U_*` across and `LAMP_Z_*` along from the centre.
 * - **The states** (`STATE_OPEN`, `STATE_SHUT`: the cumulative percents of the record's hash; the rest is long dead).
 */
export const CURB_U = 7.15;
export const CURB_HALF = 0.15;
export const CURB_GAP = 0.3;
export const LANE = 3.5;
export const ISLAND_HALF = 0.6;
export const ISLAND_HALF_LONG_LARGE = 5;
export const ISLAND_HALF_LONG_SMALL = 3.8;
export const PUMP_SPACING = 4;
export const ISLAND_AT_LARGE_0 = 10.1;
export const ISLAND_AT_LARGE_1 = 14.8;
export const ISLAND_AT_SMALL = 8.5;
export const CANOPY_FROM_LARGE = 6;
export const CANOPY_TO_LARGE = 19;
export const CANOPY_FROM_SMALL = 4.4;
export const CANOPY_TO_SMALL = 12.6;
export const CANOPY_HALF_LARGE = 8.5;
export const CANOPY_HALF_SMALL = 6.5;
export const STORE_WIDTH_LARGE = 14;
export const STORE_DEPTH_LARGE = 9;
export const STORE_FRONT_LARGE = 26;
export const STORE_WIDTH_SMALL = 10;
export const STORE_DEPTH_SMALL = 8;
export const STORE_FRONT_SMALL = 16;
export const SIGN_POST_U = 8.5;
export const SIGN_POST_HALF = 0.25;
export const SIGN_POLE_CLEAR = 4.5;
export const SIGN_MOUTH_CLEAR = 3;
export const LAMP_U_LARGE = 36;
export const LAMP_Z_LARGE = 22;
export const LAMP_U_SMALL = 23;
export const LAMP_Z_SMALL = 12;
export const LAMP_HALF = 0.12;
export const CAN_U_LARGE = 25.2;
export const CAN_U_SMALL = 15.4;
export const STATE_OPEN = 70;
export const STATE_SHUT = 90;
/** The mouths of a gas station keep this far from a power pole, and their aprons stay this far inside the lot's ends (`LOT_INSET` and the apron's lot half width are in the pad's own numbers). */
export const GAS_MOUTH_POLE_CLEAR = 6.5;
/** The engine's cliff bands are kept off a gas station's pad and this far beyond its flat (ramped), metres. */
export const CLIFF_KEEP_RAMP = 20;

/**
 * The far windows (`sim/roadside/farLattice.ts`, `farWalk.ts`): the highway beyond the home stretch, `FAR_LENGTH` metres at a time. Inside a window the stops stand on a lattice of seven ranges, offsets from its low edge (`FAR_LO_q`
 * included to `FAR_HI_q` excluded, one stop at most in each; the kinds by position are the lattice's own, `farLattice.ts`), nothing within `FAR_EDGE` of an edge. A stop in a range stands at least `FAR_PACE_FLOOR` from every stop
 * chosen before it in the window. `FAR_SHARE_*` is the share of the ranges of a kind that are filled where a candidate passes (1: all; the rest are left out by a hash of the window and the range, drawn with `FAR_SALT_FILL`); a
 * stop's record hash is drawn with `FAR_SALT_STOP`. A far stop's number is `FAR_NUMBER_BASE + 8 * (w + FAR_BIAS) + q` and its ids `FAR_ID_BASE + 16 * (8 * (w + FAR_BIAS) + q) + code`, for |w| up to `FAR_BIAS`.
 */
export const FAR_LENGTH = 8192;
export const FAR_EDGE = 512;
export const FAR_LO: readonly number[] = [512, 1536, 2560, 3072, 5120, 5632, 6656];
export const FAR_HI: readonly number[] = [1536, 2560, 3072, 5120, 5632, 6656, 7680];
/** Where the gas station may stand when its own range holds no lot that passes: the best candidate from `FAR_GAS_WIDE_LO` to `FAR_GAS_WIDE_HI` (the two pull-off ranges beside its range give way). Across a window's edge two gas stations are then still at least `8192 - (FAR_GAS_WIDE_HI - 1) + FAR_GAS_WIDE_LO` (5,121) m apart. */
export const FAR_GAS_WIDE_LO = 2560;
export const FAR_GAS_WIDE_HI = 5632;
export const FAR_PACE_FLOOR = 600;
export const FAR_SHARE_PULL = 1;
export const FAR_SHARE_BEACH = 1;
export const FAR_SHARE_GAS = 1;
export const FAR_SALT_STOP = 0x5bd1e995;
export const FAR_SALT_FILL = 0x3c6ef372;
export const FAR_BIAS = 1 << 20;
export const FAR_NUMBER_BASE = 1 << 20;
export const FAR_ID_BASE = 1 << 28;

/** What the table declares of itself for the level id: spread into the place's tunables (`place.ts`). */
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
  FACE_ZONE,
  FACE_PEAK,
  FACE_MAX,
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
  ROADSIDE_GROUND,
  PAD_FLAT_NEAR,
  PAD_RAMP,
  PAD_BANK_MOST,
  PAD_TREE_SHUT,
  PAD_TREE_RAMP,
  PAD_CLUTTER_SHUT,
  PAD_CLUTTER_RAMP,
  APRON_ROAD_U,
  APRON_ROAD_HALF,
  APRON_LOT_HALF,
  LOT_INSET,
  RAIL_U,
  RAIL_GAP,
  RAIL_HALF,
  SIGN_AHEAD,
  SIGN_U,
  SHED_U,
  SHED_HALF_ALONG,
  SHED_HALF_ACROSS,
  SHED_HEIGHT,
  CROSS_DZ,
  CROSS_HALF,
  CROSS_WIDE,
  CROSS_TOP,
  CROSS_RAMP,
  WAY_SHEAR,
  WAY_HALF,
  WAY_FOOT_H,
  WAY_FOOT_MIN,
  WAY_LENGTH_MOST,
  WAY_RISER_MOST,
  WAY_POST_MOST,
  WAY_PATH_SLOPE,
  WAY_RISE,
  WAY_MASK_REACH,
  WAY_RUN,
  WAY_FLIGHT,
  WAY_LANDING,
  WAY_CLEAR,
  LOT_KIND_MASK,
  CURB_U,
  CURB_HALF,
  CURB_GAP,
  LANE,
  ISLAND_HALF,
  ISLAND_HALF_LONG_LARGE,
  ISLAND_HALF_LONG_SMALL,
  PUMP_SPACING,
  ISLAND_AT_LARGE_0,
  ISLAND_AT_LARGE_1,
  ISLAND_AT_SMALL,
  CANOPY_FROM_LARGE,
  CANOPY_TO_LARGE,
  CANOPY_FROM_SMALL,
  CANOPY_TO_SMALL,
  CANOPY_HALF_LARGE,
  CANOPY_HALF_SMALL,
  STORE_WIDTH_LARGE,
  STORE_DEPTH_LARGE,
  STORE_FRONT_LARGE,
  STORE_WIDTH_SMALL,
  STORE_DEPTH_SMALL,
  STORE_FRONT_SMALL,
  SIGN_POST_U,
  SIGN_POST_HALF,
  SIGN_POLE_CLEAR,
  SIGN_MOUTH_CLEAR,
  LAMP_U_LARGE,
  LAMP_Z_LARGE,
  LAMP_U_SMALL,
  LAMP_Z_SMALL,
  LAMP_HALF,
  CAN_U_LARGE,
  CAN_U_SMALL,
  STATE_OPEN,
  STATE_SHUT,
  GAS_MOUTH_POLE_CLEAR,
  CLIFF_KEEP_RAMP,
  ROADSIDE_FAR_GEN,
  FAR_LENGTH,
  FAR_EDGE,
  FAR_LO_0: FAR_LO[0] as number,
  FAR_LO_1: FAR_LO[1] as number,
  FAR_LO_2: FAR_LO[2] as number,
  FAR_LO_3: FAR_LO[3] as number,
  FAR_LO_4: FAR_LO[4] as number,
  FAR_LO_5: FAR_LO[5] as number,
  FAR_LO_6: FAR_LO[6] as number,
  FAR_HI_0: FAR_HI[0] as number,
  FAR_HI_1: FAR_HI[1] as number,
  FAR_HI_2: FAR_HI[2] as number,
  FAR_HI_3: FAR_HI[3] as number,
  FAR_HI_4: FAR_HI[4] as number,
  FAR_HI_5: FAR_HI[5] as number,
  FAR_HI_6: FAR_HI[6] as number,
  FAR_GAS_WIDE_LO,
  FAR_GAS_WIDE_HI,
  FAR_PACE_FLOOR,
  FAR_SHARE_PULL,
  FAR_SHARE_BEACH,
  FAR_SHARE_GAS,
  FAR_SALT_STOP,
  FAR_SALT_FILL,
  FAR_BIAS,
  FAR_NUMBER_BASE,
  FAR_ID_BASE,
};
