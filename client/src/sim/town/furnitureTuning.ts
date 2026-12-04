/**
 * The highway's roadside furniture's numbers (`sim/furniture/`): a post line with reflectors on both sides every `FURNITURE_STATION` m, chevrons and a curve sign where the road bends tighter than
 * `FURNITURE_CURVE_RADIUS`, a grade sign where its grade is over `FURNITURE_GRADE`, distance markers every `FURNITURE_KM` m (every `FURNITURE_MILE` m for an imperial player's), and a guardrail on the
 * sea side where the ground falls `FURNITURE_DROP` m or more by 30 m past the track and at both approaches of every bridge outside the town's reach.
 *
 * These are the place's tunables (`ROADSIDE_FURNITURE_*`, in the level id): the simulation holds the posts and signs as things a car knocks down and the guardrail as a wall, so peers that differ here do not
 * meet. It is a record of its own (no import) so that the place can read it without reading the furniture, which reads the town.
 */

/** The spacing of the stations along the highway (a post on each side stands at each), metres of z. */
export const FURNITURE_STATION = 50;
/** A guardrail's panel along z, metres: a station is four panels. */
export const FURNITURE_PANEL = 12.5;
/** The stations of a slot (the stream's item and the simulation's table): 250 m. */
export const FURNITURE_SLOT_STATIONS = 5;
/** The posts' offset from the centre line across in x, metres: just outside the bed's edge (`ROAD_BED_HALF`, 5.5). */
export const FURNITURE_POST_OFF = 6;
/** The guardrail's front face stands on the bridge's parapet line (`BRIDGE_PARAPET`, 6.85 across in x), and the wall is this deep behind it (the beam, its blocks and the posts), metres. */
export const FURNITURE_RAIL_FRONT = 6.85;
export const FURNITURE_RAIL_DEPTH = 0.4;
/** The radius under which a bend is signed (chevrons and a warning), metres, and the grade over which a descent is signed (a fraction). */
export const FURNITURE_CURVE_RADIUS = 800;
export const FURNITURE_GRADE = 0.05;
/** The sea side's guardrail: where the ground at `FURNITURE_DROP_AT` m seaward of the centre line stands this far under the grade line, metres. */
export const FURNITURE_DROP = 10;
export const FURNITURE_DROP_AT = 30;
/** How far back from each end of every bridge outside the town's reach the approach guardrail runs, metres (it begins at the parapet's end). */
export const FURNITURE_APPROACH = 37.5;
/** The kilometre markers' spacing and the mile markers' (1.6 km), metres of z. */
export const FURNITURE_KM = 1000;
export const FURNITURE_MILE = 1600;

export const ROADSIDE_FURNITURE_TUNABLES: Readonly<Record<string, number>> = {
  ROADSIDE_FURNITURE_GEN: 2,
  ROADSIDE_FURNITURE_STATION: FURNITURE_STATION,
  ROADSIDE_FURNITURE_PANEL: FURNITURE_PANEL,
  ROADSIDE_FURNITURE_SLOT_STATIONS: FURNITURE_SLOT_STATIONS,
  ROADSIDE_FURNITURE_POST_OFF: FURNITURE_POST_OFF,
  ROADSIDE_FURNITURE_RAIL_FRONT: FURNITURE_RAIL_FRONT,
  ROADSIDE_FURNITURE_RAIL_DEPTH: FURNITURE_RAIL_DEPTH,
  ROADSIDE_FURNITURE_CURVE_RADIUS: FURNITURE_CURVE_RADIUS,
  ROADSIDE_FURNITURE_GRADE: FURNITURE_GRADE,
  ROADSIDE_FURNITURE_DROP: FURNITURE_DROP,
  ROADSIDE_FURNITURE_DROP_AT: FURNITURE_DROP_AT,
  ROADSIDE_FURNITURE_APPROACH: FURNITURE_APPROACH,
  ROADSIDE_FURNITURE_KM: FURNITURE_KM,
  ROADSIDE_FURNITURE_MILE: FURNITURE_MILE,
};
