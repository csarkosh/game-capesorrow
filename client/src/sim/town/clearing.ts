/**
 * What grows where the town is, lot by lot. The engine asks the place for a feature mask at a point (its trees' cell
 * centres, its ground cover, its loose rock and driftwood), and the cliff bands' keep, and the heights its shore rules
 * read; this answers all of them from the plan:
 *
 * - **Streets, buildings, paved blocks.** (Ground cover on a street's right of way is by its parts, `gridFactor`: shut within `PAVEMENT_CLEAR` of the roadway, almost shut on the sidewalk and shoulder, the lot's own grass on the verge; and a yard is its lot's own, `YARD_MASK`.) No tree stands where its trunk could fall on a street's right of way or
 *   within `TREE_BUILDING_CLEAR` of a building, and none on a paved block (the core, the dock end, the working
 *   waterfront, the mill's site, industrial flats, the highway strip's lots) or a few metres of it. A tree is placed
 *   by its cell's centre and stands up to `TREE_JITTER` from it, so the mask is shut over that much more than the trunk's own clearance, and
 *   rises over `TREE_RAMP` beyond. No grass or ground cover stands on a street or within `CLUTTER_BUILDING_CLEAR` of a
 *   building, nor on a paved block or the apron of a lone business (`pavedGround.ts`: a gas station's forecourt, a motel's lot).
 * - **A building in a yard.** A house does not stand in a ring of bare ground: where a building's lot is a yard, the mask is shut
 *   only inside its walls and `WALL_CLEAR` beyond, so the grass (the engine's blades, which read the mask where each stands) grows
 *   to the wall's foot, and the place's `clutterStands` (`townClutterStands`) keeps each larger piece back by where it stands
 *   itself: `STAND_CLEAR` of the wall by its class. The ground before the front door, where the steps or the porch stand, stays bare (`STOOP_*`).
 * - **Yards.** On house lots (residential and mill housing blocks), the churchyard, the school's and hospital's grounds
 *   and vacant lots, ground cover grows whole and trees stand at `YARD_TREE` of the forest's density. The engine paints
 *   the ground by its height, so the made flats (2 to 3 m) would be painted as the beach's pebble, and trees and grass
 *   would not grow there; the place's `shoreStrip` hook says what the shore's rules read there, so on a yard they read
 *   the ground `YARD_LIFT` m higher, as ground that can bear grass and trees, and paints as it. `meadow` thickens the
 *   yard's grass.
 * - **Beyond the outermost blocks the forest is whole**, right up to the back fences: where the town's own windows
 *   fall away the mask is 1.
 * - **What is laid over the ground** (`Slab`): nothing grows through it. The decks (the quay's apron lies a hand over the made ground,
 *   and a pier's, the wharf's or a gangway's end may reach over land) and the gravel beyond each street's end (`endShapes.ts`, as the
 *   drawing lays it) and each junction's pavement and its corners' sidewalks (`junctionShape.ts`: where a sidewalk's run stops for a
 *   crossing street, or a street's end reaches past the curb of the one it meets, the street's own rule would let the verge's grass in).
 *   The mask is shut within `SLAB_CLEAR` of its edge and opens over `SLAB_RAMP` beyond (the grass comes to the edge,
 *   as to a wall), trees keep back as from a street, and `clutterStands` keeps each larger piece of ground cover `standClear` of it by
 *   where it stands.
 * - **Loose rock and driftwood** stay off the town, returning over its cover's fade.
 *
 * The cliff bands are still kept off the old rectangle (the engine hands `cliffKeepD` no seed, so no plan): see `townKeepD`.
 */
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { UNIT_KEEP } from "@csarkosh/engine/sim/cliffs";
import { CLUTTER_BUSH, CLUTTER_FERN, CLUTTER_FLOWER, CLUTTER_FUNGUS, CLUTTER_GRASS, CLUTTER_LITTER, CLUTTER_MEADOW, CLUTTER_SHRUB } from "@csarkosh/engine/sim/clutter";
import { NO_FEATURE_MASK, type FeatureMask } from "@csarkosh/engine/sim/features";
import { bearingU, bearingV } from "./bearings.js";
import { COVER_R, COVER_FADE, COVER_HOLD, coverExtentOf, coverInto } from "./cover.js";
import { FILL_R, QUAY_BANK, STEP_R, fillWindowInto, smootherstepInto, type FillArea } from "./fill.js";
import { isPaved as isPavedDistrict, pavedGround } from "./pavedGround.js";
import { drivePieces } from "./port/estuary/drives.js";
import { orient } from "./geom.js";
import { END_BULB_EXTRA, END_GRAVEL_LENGTH, END_LANDING_LENGTH, endStripLength } from "./endShapes.js";
import { hasPavement } from "./junctions.js";
import { cornerPolygon, pavementPolygon } from "./junctionShape.js";
import { lotIdAt } from "./lotIndex.js";
import { walkAt } from "./port/edges.js";
import { inYardRect, yardShape, type YardRect } from "./yardShapes.js";
import { planFor } from "./planFor.js";
import { readingSite } from "./reading.js";
import { roadCentreX } from "./roadCentre.js";
import { siteFor } from "./siteFor.js";
import { streetFieldExtentOf } from "./streetField.js";
import type { TownPlan, YardKind } from "./types.js";
import { regs } from "./regs.js";
import type { R3 } from "./regs.js";

/** The farthest a tree stands from its cell's centre, in x or z summed as a diagonal (the engine's jitter of 0.7 of a 10 m cell), metres. */
export const TREE_JITTER = 5.6;
/** A trunk keeps this far from a street's right of way. */
export const TREE_STREET_CLEAR = 1.5;
/** A trunk keeps this far from a building's footprint: its canopy's reach. */
export const TREE_BUILDING_CLEAR = 3.5;
/** The tree mask opens over this many metres past its shut distance. */
export const TREE_RAMP = 4;
/** Ground cover keeps this far from a building and from a street's right of way. */
export const CLUTTER_BUILDING_CLEAR = 2;
export const CLUTTER_STREET_CLEAR = 0.5;
export const CLUTTER_RAMP = 2;
/** The farthest a piece of ground cover stands from its cell's centre (the engine's jitter of its largest cell on the town), metres: the mask is shut over that much more than the clearance. */
export const CLUTTER_JITTER = 2;
/**
 * Round a building whose lot is a yard, the mask is shut to this far from the wall (the blades' own half width and lean), and opens over
 * `WALL_RAMP` more: slowly, so the grass thins toward the wall over most of a metre, where the dark at the wall's foot lies (`footShade.ts`),
 * and a wall does not stand in a lawn cut square to it.
 */
export const WALL_CLEAR = 0.3;
export const WALL_RAMP = 0.9;
/** Round what is laid over the ground (a deck, a street end's gravel, a junction's pavement and corners), the mask is shut to this far past its edge and opens over `SLAB_RAMP` more: nothing grows through it. */
export const SLAB_CLEAR = 0.3;
export const SLAB_RAMP = 0.35;
/**
 * How far from such a building's wall a piece of ground cover must stand, by its class, metres: its own half width, so that it does not
 * stand in the wall. The carpet and the leaf litter lie flat and small; a clump of grass, a flower and a fern are a few decimetres
 * across; a bush and a shrub are bodies. A class not named keeps `CLUTTER_BUILDING_CLEAR`.
 */
export const STAND_CLEAR_CARPET = 0.3;
export const STAND_CLEAR_CLUMP = 0.45;
export const STAND_CLEAR_FERN = 0.7;
export const STAND_CLEAR_BODY = 1.5;
/**
 * Before the front door of such a building stand its steps or its porch (`game/town/buildingParts.ts`: a porch is 3.6 m wide and 1.7 m deep,
 * moved along the wall where the door is near a corner), and the ground there is trodden: no cover within `STOOP_HALF` of the door along the
 * wall (more by as much as the door is nearer than `STOOP_SHIFT` to the wall's end) and `STOOP_OUT` out of it.
 */
export const STOOP_HALF = 1.9;
export const STOOP_SHIFT = 2;
export const STOOP_OUT = 2;
/** A yard's trees, as a share of the forest's density. */
export const YARD_TREE = 0.22;
/** A yard's ground cover, as a share of the forest floor's. */
export const YARD_CLUTTER = 1;
/** `meadow`: how much denser a yard's grass reads. */
export const YARD_MEADOW = 0.6;
/**
 * What each kind of yard leaves of the forest (`port/yards.ts` says which lot has which): trees as a share of the forest's, the ground cover's
 * density (the engine's blades stand taller where it is over 1) and `meadow`. A mown lawn is thin and short; a shaggy one thick and full
 * of weeds; a tall one waist-high; bare ground has next to nothing; a mossy yard stands under trees; brush is the lot going back to the
 * woods. Authored; the contrast is meant to be sharp at a property line, as in life.
 */
export const YARD_MASK: Readonly<Record<YardKind, { tree: number; clutter: number; meadow: number }>> = {
  paved: { tree: 0, clutter: 0, meadow: 0 },
  mown: { tree: 0.15, clutter: 0.4, meadow: 0 },
  shaggy: { tree: 0.2, clutter: 1.1, meadow: 0.8 },
  tall: { tree: 0.25, clutter: 2.1, meadow: 1 },
  bare: { tree: 0.05, clutter: 0.1, meadow: 0 },
  mossy: { tree: 0.32, clutter: 0.7, meadow: 0.2 },
  brush: { tree: 0.32, clutter: 2.4, meadow: 1 },
};
/** The share of its lot's ground cover a street's verge keeps (the owner mows it, or does not), and of its meadow. */
export const VERGE_CLUTTER = 0.7;
export const VERGE_MEADOW = 0.5;
/** Ground cover keeps this far past a roadway's edge (the curb, the gutter and a margin for the blades' jitter) off: nothing grows in the trough. */
export const PAVEMENT_CLEAR = 1.0;
/** How much of the grass the back 45 cm of a sidewalk lets through (grass over the edge), and on a shoulder of gravel. */
export const WALK_EDGE_CLUTTER = 0.3;
export const SHOULDER_CLUTTER = 0.12;
/** An alley's wheel tracks keep the grass off between these distances from its middle (the grass grows between and beside them). */
export const TRACK_FROM = 0.4;
export const TRACK_TO = 1.3;
/** How many metres higher the shore's rules read a yard's ground (`shoreStrip`'s lift). */
export const YARD_LIFT = 12;
/** A block's own window falls over this many metres outside its edges. */
export const BLOCK_MARGIN = 4;
/** An apron's window (a lone business's paved lot, `pavedGround.ts`) falls over this many metres outside its edges: the lot's own grass comes in beyond it. */
export const APRON_MARGIN = 1.5;
/** The strip that reads as soil (not beach) runs this many metres past a street's right of way before it falls to nothing. */
export const STRIP_RAMP = 2;

/** While the site is read (before there is a plan) the cliff bands are kept off this rectangle: this far along the shore either way of the cove and this far inland of the highway, metres, the bands returning over `READ_KEEP_EDGE`. It holds everything the plan builds on and the roads out of it, which the world then keeps clear of the bands too (`ROAD_KEEP_*`). */
export const READ_KEEP_Z = 1000;
export const READ_KEEP_INLAND = 1000;
export const READ_KEEP_EDGE = 40;
/** The cliff bands are kept off a road out of town to this far from its centre line, and return over `ROAD_KEEP_RAMP` more, metres. */
export const ROAD_KEEP_HALF = 8;
export const ROAD_KEEP_RAMP = 14;

/** What the clearing declares of itself for the level id. */
export const CLEARING_TUNABLES: Readonly<Record<string, number>> = {
  YARD_MOWN_TREE: YARD_MASK.mown.tree,
  YARD_MOWN_CLUTTER: YARD_MASK.mown.clutter,
  YARD_MOWN_MEADOW: YARD_MASK.mown.meadow,
  YARD_SHAGGY_TREE: YARD_MASK.shaggy.tree,
  YARD_SHAGGY_CLUTTER: YARD_MASK.shaggy.clutter,
  YARD_SHAGGY_MEADOW: YARD_MASK.shaggy.meadow,
  YARD_TALL_TREE: YARD_MASK.tall.tree,
  YARD_TALL_CLUTTER: YARD_MASK.tall.clutter,
  YARD_TALL_MEADOW: YARD_MASK.tall.meadow,
  YARD_BARE_TREE: YARD_MASK.bare.tree,
  YARD_BARE_CLUTTER: YARD_MASK.bare.clutter,
  YARD_BARE_MEADOW: YARD_MASK.bare.meadow,
  YARD_MOSSY_TREE: YARD_MASK.mossy.tree,
  YARD_MOSSY_CLUTTER: YARD_MASK.mossy.clutter,
  YARD_MOSSY_MEADOW: YARD_MASK.mossy.meadow,
  YARD_BRUSH_TREE: YARD_MASK.brush.tree,
  YARD_BRUSH_CLUTTER: YARD_MASK.brush.clutter,
  YARD_BRUSH_MEADOW: YARD_MASK.brush.meadow,
  TREE_JITTER,
  TREE_STREET_CLEAR,
  TREE_BUILDING_CLEAR,
  TREE_RAMP,
  CLUTTER_BUILDING_CLEAR,
  CLUTTER_STREET_CLEAR,
  CLUTTER_RAMP,
  CLUTTER_JITTER,
  WALL_CLEAR,
  WALL_RAMP,
  SLAB_CLEAR,
  SLAB_RAMP,
  END_GRAVEL_LENGTH,
  END_LANDING_LENGTH,
  END_BULB_EXTRA,
  STAND_CLEAR_CARPET,
  STAND_CLEAR_CLUMP,
  STAND_CLEAR_FERN,
  STAND_CLEAR_BODY,
  STOOP_HALF,
  STOOP_SHIFT,
  STOOP_OUT,
  YARD_TREE,
  YARD_CLUTTER,
  YARD_MEADOW,
  YARD_LIFT,
  VERGE_CLUTTER,
  VERGE_MEADOW,
  PAVEMENT_CLEAR,
  WALK_EDGE_CLUTTER,
  SHOULDER_CLUTTER,
  TRACK_FROM,
  TRACK_TO,
  BLOCK_MARGIN,
  APRON_MARGIN,
  STRIP_RAMP,
  READ_KEEP_Z,
  READ_KEEP_INLAND,
  READ_KEEP_EDGE,
  ROAD_KEEP_HALF,
  ROAD_KEEP_RAMP,
};

/**
 * How much of the cliff bands the coast keeps at a place in the road's frame, 1 all of them and 0 none. It follows what the
 * town covers: the bands are gone where the plan's cover is whole (its blocks, the quay and the fill) and along the roads out
 * of town, and return as the cover falls away, so a hillside the town did not build on keeps its cliffs. While the site is read
 * there is no plan yet, and the bands are kept off the rectangle `READ_KEEP_*` instead, so the roads are routed over ground
 * with no bands and the world lays them over ground with none.
 */
export function townKeepD(u: number, uDz: number, z: number, seed: number): { v: number; dx: number; dz: number } {
  if (readingSite()) return townKeepDFull(u, uDz, z, seed);
  reachFor(seed);
  // Outside the town's reach the bands are all kept: the along-shore coordinate first, which needs no second coast frame.
  const zr = z - COVE_Z;
  const boxes = reachBoxes;
  let near = false;
  for (let i = 0; i < boxes.length && !near; i++) near = !(zr < (boxes[i] as TownReach).z0 || zr > (boxes[i] as TownReach).z1);
  if (!near) return UNIT_KEEP;
  const xf = roadCentreX(seed, z) + u - reachAx;
  let inside = false;
  for (let i = 0; i < boxes.length && !inside; i++) {
    const box = boxes[i] as TownReach;
    inside = !(zr < box.z0 || zr > box.z1 || xf < box.x0 || xf > box.x1);
  }
  if (!inside) return UNIT_KEEP;
  return townKeepDFull(u, uDz, z, seed);
}

/** `townKeepD` with no early answer: every stage asked at every point. */
export function townKeepDFull(u: number, uDz: number, z: number, seed: number): { v: number; dx: number; dz: number } {
  if (readingSite()) {
    smootherstepInto(READ_KEEP_INLAND, READ_KEEP_INLAND + READ_KEEP_EDGE, u);
    const wiV = STEP_R[0];
    const wiD = STEP_R[1];
    if (wiV === 1) return UNIT_KEEP;
    const az = z - COVE_Z < 0 ? COVE_Z - z : z - COVE_Z;
    smootherstepInto(READ_KEEP_Z, READ_KEEP_Z + READ_KEEP_EDGE, az);
    const wzV = STEP_R[0];
    const wzD = STEP_R[1];
    if (wzV === 1) return UNIT_KEEP;
    const iv = 1 - wiV;
    const zv = 1 - wzV;
    const sz = z - COVE_Z < 0 ? -1 : 1;
    return { v: 1 - iv * zv, dx: zv * wiD, dz: zv * wiD * uDz + iv * wzD * sz };
  }
  const plan = planFor(seed);
  const site = siteFor(seed);
  const xf = roadCentreX(seed, z) + u - site.anchor.x;
  const zr = z - COVE_Z;
  coverInto(plan, xf, zr);
  const covV = COVER_R[0];
  const covDx = COVER_R[1];
  const covDz = COVER_R[2];
  const box = fillBoxOf(plan);
  roadWeightInto(plan, xf, zr);
  const rdV = ROAD_R[0];
  const rdDx = ROAD_R[1];
  const rdDz = ROAD_R[2];
  const outside = xf < box.x0 || xf > box.x1 || zr < box.z0 || zr > box.z1;
  if (covV === 0 && rdV === 0 && outside) return UNIT_KEEP;
  let fV = 0;
  let fDx = 0;
  let fDz = 0;
  if (!outside) {
    fillWindowInto(plan.fill, xf, zr);
    fV = FILL_R[0];
    fDx = FILL_R[1];
    fDz = FILL_R[2];
  }
  // The cover united with the fill's window: the town covers a point if either does.
  const townV = 1 - (1 - covV) * (1 - fV);
  const townDx = (1 - fV) * covDx + (1 - covV) * fDx;
  const townDz = (1 - fV) * covDz + (1 - covV) * fDz;
  // And the corridors of the roads out: the bands are kept off a road's own width.
  const c = 1 - (1 - townV) * (1 - rdV);
  if (c === 0) return UNIT_KEEP;
  return { v: 1 - c, dx: -((1 - rdV) * townDx + (1 - townV) * rdDx), dz: -((1 - rdV) * townDz + (1 - townV) * rdDz) };
}

type RoadBox = { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number; readonly segs: readonly (readonly [number, number, number, number])[] };
const ROAD_BOXES = new WeakMap<TownPlan, readonly RoadBox[]>();

function roadBoxesOf(plan: TownPlan): readonly RoadBox[] {
  let boxes = ROAD_BOXES.get(plan);
  if (boxes === undefined) {
    const reach = ROAD_KEEP_HALF + ROAD_KEEP_RAMP;
    boxes = plan.roads.map((road) => {
      const segs: [number, number, number, number][] = [];
      let x0 = Infinity;
      let z0 = Infinity;
      let x1 = -Infinity;
      let z1 = -Infinity;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1] as { x: number; z: number };
        const b = road.points[i] as { x: number; z: number };
        segs.push([a.x, a.z, b.x, b.z]);
        x0 = Math.min(x0, a.x, b.x);
        z0 = Math.min(z0, a.z, b.z);
        x1 = Math.max(x1, a.x, b.x);
        z1 = Math.max(z1, a.z, b.z);
      }
      return { x0: x0 - reach, z0: z0 - reach, x1: x1 + reach, z1: z1 + reach, segs };
    });
    ROAD_BOXES.set(plan, boxes);
  }
  return boxes;
}

/** Where `roadWeightInto` leaves its answer. Read at once, before any other call. */
const ROAD_R = regs<R3>(3);

/** How much the roads out of town hold a place, 0 to 1 with its gradient, left in `ROAD`: 1 within `ROAD_KEEP_HALF` of a road's line, falling to 0 over `ROAD_KEEP_RAMP`. */
function roadWeightInto(plan: TownPlan, x: number, z: number): void {
  let rest = 1;
  let restDx = 0;
  let restDz = 0;
  const boxes = roadBoxesOf(plan);
  for (let bi = 0; bi < boxes.length; bi++) {
    const box = boxes[bi] as RoadBox;
    if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
    for (let si = 0; si < box.segs.length; si++) {
      const seg = box.segs[si] as readonly [number, number, number, number];
      const abx = seg[2] - seg[0];
      const abz = seg[3] - seg[1];
      const l2 = abx * abx + abz * abz;
      let t = l2 === 0 ? 0 : ((x - seg[0]) * abx + (z - seg[1]) * abz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - (seg[0] + abx * t);
      const ez = z - (seg[1] + abz * t);
      const d = Math.sqrt(ex * ex + ez * ez);
      if (d >= ROAD_KEEP_HALF + ROAD_KEEP_RAMP) continue;
      let w = 1;
      let wdx = 0;
      let wdz = 0;
      if (d > ROAD_KEEP_HALF) {
        smootherstepInto(ROAD_KEEP_HALF, ROAD_KEEP_HALF + ROAD_KEEP_RAMP, d);
        w = 1 - STEP_R[0];
        wdx = (-STEP_R[1] * ex) / d;
        wdz = (-STEP_R[1] * ez) / d;
      }
      if (w === 1) {
        ROAD_R[0] = 1;
        ROAD_R[1] = 0;
        ROAD_R[2] = 0;
        return;
      }
      restDx = (1 - w) * restDx - rest * wdx;
      restDz = (1 - w) * restDz - rest * wdz;
      rest *= 1 - w;
    }
  }
  ROAD_R[0] = 1 - rest;
  ROAD_R[1] = 0 - restDx;
  ROAD_R[2] = 0 - restDz;
}

const FILL_BOXES = new WeakMap<TownPlan, { x0: number; z0: number; x1: number; z1: number }>();

/** The box the plan's fill (its bank included) lies in, found once per plan. */
function fillBoxOf(plan: TownPlan): { x0: number; z0: number; x1: number; z1: number } {
  let box = FILL_BOXES.get(plan);
  if (box === undefined) {
    box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const area of plan.fill) {
      for (const p of area.polygon) {
        box = { x0: Math.min(box.x0, p.x - QUAY_BANK), z0: Math.min(box.z0, p.z - QUAY_BANK), x1: Math.max(box.x1, p.x + QUAY_BANK), z1: Math.max(box.z1, p.z + QUAY_BANK) };
      }
    }
    FILL_BOXES.set(plan, box);
  }
  return box;
}

/** A rectangle of the plan's frame (`xf` from the anchor, `zr` from the cove), bounds included. */
export type TownReach = { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number };

/** The town's reach is grown by this much on every side, metres: far more than any rounding in the stages' own tests. */
export const REACH_SLACK = 1;
/** The longest run of the spur one box of the reach is made about, metres. */
const SPUR_RUN = 60;

const REACHES = new WeakMap<TownPlan, TownReach>();
const REACH_BOXES = new WeakMap<TownPlan, readonly TownReach[]>();

/** A reach that holds every point: the early answer never given. */
const EVERYWHERE: TownReach = Object.freeze({ x0: -Infinity, z0: -Infinity, x1: Infinity, z1: Infinity });

/**
 * The farthest any stage of the overlay says anything from the plan's own things, metres: the cover's window (blocks, the quay and the spur hold `COVER_HOLD` and fade over `COVER_FADE`) and a cell of its grid.
 * Every other stage's margin (the fill's bank, the street field's trough, the clearing's `REACH` and the roads' keep) is less.
 */
export const REACH_MARGIN = COVER_HOLD + COVER_FADE + 24;

/**
 * The rectangle of the plan's frame outside which no stage of the town's overlay has anything to say, found once per plan from the
 * plan's own numbers: the union of the cover's grid (its blocks, outlying lots and spur, each with its fade), the quay's window (its
 * line grown by `COVER_HOLD + COVER_FADE`), the fill's box with its bank, the street field's grid, the clearing's grid (its blocks,
 * aprons, buildings, streets, roads out and their destinations, decks, street ends and junctions, with `REACH`) and the roads' boxes for the cliff bands, grown by
 * `REACH_SLACK`. Outside it every stage reaches its "nothing here" by the tests it makes today: no grid cell, the quay out of reach,
 * outside the fill's box, no road's box. A quay of no length (whose window is not a number anywhere) gives a reach of everywhere.
 *
 * This is the bounding box of `townReachBoxesOf`, which is what the hooks ask: a town on both banks of a river's estuary is two clusters a valley's width apart, and the
 * box round both would be most of a square kilometre of nothing.
 */
export function townReachOf(plan: TownPlan): TownReach {
  const hit = REACHES.get(plan);
  if (hit !== undefined) return hit;
  let reach: TownReach = EVERYWHERE;
  const { a, b } = plan.quay;
  const qx = b.x - a.x;
  const qz = b.z - a.z;
  if (qx * qx + qz * qz > 0) {
    const qr = COVER_HOLD + COVER_FADE;
    let x0 = Math.min(a.x, b.x) - qr;
    let z0 = Math.min(a.z, b.z) - qr;
    let x1 = Math.max(a.x, b.x) + qr;
    let z1 = Math.max(a.z, b.z) + qr;
    const add = (r: { x0: number; z0: number; x1: number; z1: number } | null): void => {
      if (r === null) return;
      x0 = Math.min(x0, r.x0);
      z0 = Math.min(z0, r.z0);
      x1 = Math.max(x1, r.x1);
      z1 = Math.max(z1, r.z1);
    };
    add(coverExtentOf(plan));
    // An empty fill's box is the empty rectangle (+Infinity to -Infinity), which adds nothing.
    add(fillBoxOf(plan));
    add(streetFieldExtentOf(plan));
    const index = indexOf(plan);
    if (index.nx > 0 && index.nz > 0) add({ x0: index.x0, z0: index.z0, x1: index.x0 + index.nx * CELL, z1: index.z0 + index.nz * CELL });
    const roads = roadBoxesOf(plan);
    for (let k = 0; k < roads.length; k++) add(roads[k] as RoadBox);
    reach = { x0: x0 - REACH_SLACK, z0: z0 - REACH_SLACK, x1: x1 + REACH_SLACK, z1: z1 + REACH_SLACK };
  }
  REACHES.set(plan, reach);
  return reach;
}

/**
 * The town's reach as a union of boxes: the plan's own things (blocks, fill, streets other than the highway, roads out, each quay, the spur) in boxes of their own, boxes less than `REACH_MARGIN` apart
 * joined into one, each cluster's box grown by `REACH_MARGIN` and `REACH_SLACK` (no stage says anything farther than `REACH_MARGIN` from what it is made of). Every box lies within `townReachOf`'s.
 * A town on a coast that is one piece is one box; a town on both banks of an estuary is the cove strip and each bank's, a valley's width apart.
 */
export function townReachBoxesOf(plan: TownPlan): readonly TownReach[] {
  const hit = REACH_BOXES.get(plan);
  if (hit !== undefined) return hit;
  const whole = townReachOf(plan);
  if (!(Number.isFinite(whole.x0) && Number.isFinite(whole.x1) && Number.isFinite(whole.z0) && Number.isFinite(whole.z1))) {
    const one: readonly TownReach[] = [whole];
    REACH_BOXES.set(plan, one);
    return one;
  }
  type Box = { x0: number; z0: number; x1: number; z1: number };
  const items: Box[] = [];
  const poly = (pts: readonly { x: number; z: number }[], pad: number): void => {
    if (pts.length === 0) return;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      z0 = Math.min(z0, p.z);
      x1 = Math.max(x1, p.x);
      z1 = Math.max(z1, p.z);
    }
    items.push({ x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad });
  };
  for (const bl of plan.blocks) poly(bl.polygon, 0);
  for (const f of plan.fill) poly(f.polygon, QUAY_BANK);
  for (const st of plan.streets) if (st.kind !== "highway") poly([st.a, st.b], st.width / 2);
  for (const q of plan.quays) poly([q.a, q.b], 0);
  poly(plan.quay.wet.flatMap((w) => [w.a, w.b]), 0);
  const roads = roadBoxesOf(plan);
  for (let k = 0; k < roads.length; k++) items.push(roads[k] as RoadBox);
  // Joined while two boxes are within `REACH_MARGIN` of each other.
  let boxes: Box[] = items;
  for (let again = true; again; ) {
    again = false;
    const out: Box[] = [];
    for (const b of boxes) {
      let merged = false;
      for (let i = 0; i < out.length && !merged; i++) {
        const o = out[i] as Box;
        if (b.x0 > o.x1 + REACH_MARGIN || o.x0 > b.x1 + REACH_MARGIN || b.z0 > o.z1 + REACH_MARGIN || o.z0 > b.z1 + REACH_MARGIN) continue;
        out[i] = { x0: Math.min(o.x0, b.x0), z0: Math.min(o.z0, b.z0), x1: Math.max(o.x1, b.x1), z1: Math.max(o.z1, b.z1) };
        merged = true;
        again = true;
      }
      if (!merged) out.push(b);
    }
    boxes = out;
  }
  const reach: TownReach[] = boxes.map((b) => ({
    x0: Math.max(whole.x0, b.x0 - REACH_MARGIN - REACH_SLACK),
    z0: Math.max(whole.z0, b.z0 - REACH_MARGIN - REACH_SLACK),
    x1: Math.min(whole.x1, b.x1 + REACH_MARGIN + REACH_SLACK),
    z1: Math.min(whole.z1, b.z1 + REACH_MARGIN + REACH_SLACK),
  }));
  // The spur is a long thin line, and a box about all of it (or a cluster joined from boxes about its segments) is its whole bounding box, an area of hectares of ground it does not touch: it is a chain of boxes of its own, each about a run of at most
  // `SPUR_RUN` metres of it, grown by the same margin and kept apart (a point is in the reach if it is in any box).
  for (const sp of plan.rail.spurs) {
    for (let i = 0; i < sp.points.length; ) {
      let j = i + 1;
      let run = 0;
      let x0 = (sp.points[i] as { x: number; z: number }).x;
      let z0 = (sp.points[i] as { x: number; z: number }).z;
      let x1 = x0;
      let z1 = z0;
      while (j < sp.points.length && run < SPUR_RUN) {
        const a = sp.points[j - 1] as { x: number; z: number };
        const b = sp.points[j] as { x: number; z: number };
        run += Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z));
        x0 = Math.min(x0, b.x);
        z0 = Math.min(z0, b.z);
        x1 = Math.max(x1, b.x);
        z1 = Math.max(z1, b.z);
        j++;
      }
      reach.push({
        x0: Math.max(whole.x0, x0 - REACH_MARGIN - REACH_SLACK),
        z0: Math.max(whole.z0, z0 - REACH_MARGIN - REACH_SLACK),
        x1: Math.min(whole.x1, x1 + REACH_MARGIN + REACH_SLACK),
        z1: Math.min(whole.z1, z1 + REACH_MARGIN + REACH_SLACK),
      });
      if (j >= sp.points.length) break;
      i = j - 1;
    }
  }
  REACH_BOXES.set(plan, reach);
  return reach;
}

/** The seed last asked about, with its plan's anchor and reach: one world is asked millions of times in a row. */
let reachSeed = Number.NaN;
let reachPlan: TownPlan | null = null;
let reachAx = 0;
let reachBoxes: readonly TownReach[] = [EVERYWHERE];

/** Sets `reachAx` and `reachBoxes` for a seed. */
function reachFor(seed: number): void {
  if (seed !== reachSeed || reachPlan === null) {
    const plan = planFor(seed);
    reachAx = siteFor(seed).anchor.x;
    reachBoxes = townReachBoxesOf(plan);
    reachPlan = plan;
    reachSeed = seed;
  }
}

/** Whether a world point lies outside the town's reach (`townReachBoxesOf`), where every stage of the overlay but the railroad's says nothing. */
export function beyondTown(seed: number, x: number, z: number): boolean {
  reachFor(seed);
  const xf = x - reachAx;
  const zr = z - COVE_Z;
  for (let i = 0; i < reachBoxes.length; i++) {
    const box = reachBoxes[i] as TownReach;
    if (!(xf < box.x0 || xf > box.x1 || zr < box.z0 || zr > box.z1)) return false;
  }
  return true;
}

/** How much the town covers a world point, 0 to 1: the plan's cover (its blocks and the quay) united with the plan's fill, its bank included. */
export function townCover(seed: number, x: number, z: number, fill: readonly FillArea[] = planFor(seed).fill): number {
  const site = siteFor(seed);
  coverInto(planFor(seed), x - site.anchor.x, z - COVE_Z);
  const cover = COVER_R[0];
  if (fill.length === 0) return cover;
  fillWindowInto(fill, x - site.anchor.x, z - COVE_Z);
  return 1 - (1 - cover) * (1 - FILL_R[0]);
}

export { isPaved } from "./pavedGround.js";

type Edge = { readonly nx: number; readonly nz: number; readonly c: number };
/** A building's footprint, whether its lot is a yard (the grass comes to its wall), and the ground before its front door. */
type Footprint = { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number; readonly vx: number; readonly vz: number; readonly hu: number; readonly hv: number; readonly yard: boolean; readonly stoop: YardRect | null };
/** A cleared place: a destination's, and whether its ground cover is cleared too. */
type Disc = { readonly x: number; readonly z: number; readonly r: number; readonly bare: boolean };
/** Something laid over the ground that nothing grows through: an oriented rectangle, grown by `r` (a disc is a rectangle of no size grown by its radius), or a polygon (not always convex) with its box. */
type Slab =
  | { readonly f: Footprint; readonly r: number }
  | { readonly f: null; readonly xs: readonly number[]; readonly zs: readonly number[]; readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number };
type Streetway = { readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number; readonly half: number; readonly kind: "grid" | "alley" | "other"; readonly id: number; readonly cw: number };

const CELL = 16;
/** The farthest any rule here reaches from an item: the tree's, over a building (shut distance plus ramp). */
const REACH = 24;

type Index = {
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;
  readonly blocks: readonly { edges: readonly Edge[]; paved: boolean; margin: number }[];
  readonly buildings: readonly Footprint[];
  readonly streets: readonly Streetway[];
  readonly discs: readonly Disc[];
  /** What is laid over the ground: the decks, the street ends' gravel and the junctions' pavement and corners. */
  readonly slabs: readonly Slab[];
  /** Per cell: the blocks, buildings and streets within reach. */
  readonly cellBlocks: readonly (readonly number[])[];
  readonly cellBuildings: readonly (readonly number[])[];
  readonly cellStreets: readonly (readonly number[])[];
  readonly cellDiscs: readonly (readonly number[])[];
  readonly cellSlabs: readonly (readonly number[])[];
};

const INDEX = new WeakMap<TownPlan, Index>();

/** The half width of a street that nothing grows on: its right of way. */
function wayHalf(st: { width: number }): number {
  return st.width / 2;
}

function indexOf(plan: TownPlan): Index {
  const hit = INDEX.get(plan);
  if (hit !== undefined) return hit;
  const blocks: { edges: Edge[]; paved: boolean; margin: number }[] = [];
  const blockBox: { x0: number; z0: number; x1: number; z1: number }[] = [];
  // Every block, and each apron of a lone business's lot (paved ground inside a yard's block, with a shorter margin: `pavedGround.ts`).
  const shapes: { poly: { x: number; z: number }[]; paved: boolean; margin: number }[] = plan.blocks.map((b) => ({ poly: orient(b.polygon), paved: isPavedDistrict(b.district), margin: BLOCK_MARGIN }));
  for (const g of pavedGround(plan)) if (g.kind === "apron") shapes.push({ poly: g.polygon, paved: true, margin: APRON_MARGIN });
  // The beach park's lawn is laid ground, mown: nothing of the engine's grass, scrub or trees stands in it (the drawing lays its own lawn, `parkGeometry.ts`).
  for (const park of plan.props.parks) shapes.push({ poly: orient([...park.lawn]), paved: true, margin: APRON_MARGIN });
  // The drives to the station and the depot are laid gravel: their yards, aprons and strips (a rectangle for each stretch) are shut as the lawn is.
  for (const dr of plan.rail.drives) {
    shapes.push({ poly: orient([...dr.yard]), paved: true, margin: APRON_MARGIN }, { poly: orient([...dr.apron]), paved: true, margin: APRON_MARGIN });
    for (const piece of drivePieces(dr)) shapes.push({ poly: orient(piece), paved: true, margin: APRON_MARGIN });
  }
  for (const s of shapes) {
    const poly = s.poly;
    const edges: Edge[] = [];
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i] as { x: number; z: number };
      const q = poly[(i + 1) % poly.length] as { x: number; z: number };
      const ex = q.x - p.x;
      const ez = q.z - p.z;
      const len = Math.sqrt(ex * ex + ez * ez);
      if (!(len > 1e-9)) continue;
      const nx = -ez / len;
      const nz = ex / len;
      edges.push({ nx, nz, c: nx * p.x + nz * p.z });
      x0 = Math.min(x0, p.x);
      z0 = Math.min(z0, p.z);
      x1 = Math.max(x1, p.x);
      z1 = Math.max(z1, p.z);
    }
    if (edges.length < 3) continue;
    blocks.push({ edges, paved: s.paved, margin: s.margin });
    blockBox.push({ x0, z0, x1, z1 });
  }
  const useOf: ((typeof plan.uses)[number] | undefined)[] = plan.buildings.map(() => undefined);
  for (const us of plan.uses) useOf[us.building] = us;
  const buildings: Footprint[] = [];
  const bldBox: { x0: number; z0: number; x1: number; z1: number }[] = [];
  for (const b of plan.buildings) {
    // A pier's deck stands over water, and its shed on piles is no yard's: only buildings of a lot.
    if (b.lot === -1) continue;
    const u = bearingU(b.bearing);
    const v = bearingV(b.bearing);
    const r = Math.abs(u.x) * b.halfAlong + Math.abs(v.x) * b.halfAcross;
    const s = Math.abs(u.z) * b.halfAlong + Math.abs(v.z) * b.halfAcross;
    const inYard = standsInYard(plan, b);
    let stoop: YardRect | null = null;
    const use = inYard ? useOf[b.id] : undefined;
    if (use !== undefined && use.frame !== null && use.door !== null) {
      const fr = use.frame;
      const end = Math.min(use.door.s, fr.width - use.door.s);
      const half = STOOP_HALF + Math.max(0, STOOP_SHIFT - end);
      stoop = { x: fr.origin.x + fr.t.x * use.door.s, z: fr.origin.z + fr.t.z * use.door.s, dx: fr.n.x, dz: fr.n.z, length: STOOP_OUT, half };
    }
    buildings.push({ cx: b.centre.x, cz: b.centre.z, ux: u.x, uz: u.z, vx: v.x, vz: v.z, hu: b.halfAlong, hv: b.halfAcross, yard: inYard, stoop });
    bldBox.push({ x0: b.centre.x - r, z0: b.centre.z - s, x1: b.centre.x + r, z1: b.centre.z + s });
  }
  const streets: Streetway[] = [];
  const stBox: { x0: number; z0: number; x1: number; z1: number }[] = [];
  for (const st of plan.streets) {
    // The wharf is a deck over water; the highway is the engine's own, cleared by its rules.
    if (st.kind === "highway" || st.kind === "wharf") continue;
    const half = wayHalf(st);
    const grid = st.kind === "street" || st.kind === "main" || st.kind === "avenue";
    streets.push({ ax: st.a.x, az: st.a.z, bx: st.b.x, bz: st.b.z, half, kind: grid ? "grid" : st.kind === "alley" ? "alley" : "other", id: st.id, cw: st.roadway / 2 });
    stBox.push({ x0: Math.min(st.a.x, st.b.x) - half, z0: Math.min(st.a.z, st.b.z) - half, x1: Math.max(st.a.x, st.b.x) + half, z1: Math.max(st.a.z, st.b.z) + half });
  }
  // The roads out of town clear the forest as streets do: to their own width, the trees closing over them beyond.
  for (const road of plan.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1] as { x: number; z: number; width: number };
      const b = road.points[i] as { x: number; z: number; width: number };
      const half = (a.width + b.width) / 4;
      streets.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, half, kind: "other", id: -1, cw: half });
      stBox.push({ x0: Math.min(a.x, b.x) - half, z0: Math.min(a.z, b.z) - half, x1: Math.max(a.x, b.x) + half, z1: Math.max(a.z, b.z) + half });
    }
  }
  // And the destinations: a cleared place about each, of ground cover too where it was worked (a landing, a pit, the tank's pad, the gate).
  const discs: Disc[] = plan.roads.map((r) => ({ x: r.destination.x, z: r.destination.z, r: r.destination.radius, bare: r.destination.kind !== "cemetery" }));
  const discBox = discs.map((d) => ({ x0: d.x - d.r, z0: d.z - d.r, x1: d.x + d.r, z1: d.z + d.r }));
  // What is laid over the ground, which nothing grows through: the decks (the quay's apron lies a hand over the made ground), the junctions' pavement and corners, and the gravel beyond each street's end.
  const slabs: Slab[] = [];
  const slabBox: { x0: number; z0: number; x1: number; z1: number }[] = [];
  const slab = (cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, grow: number): void => {
    const r = Math.abs(ux) * hu + Math.abs(uz) * hv + grow;
    const s = Math.abs(uz) * hu + Math.abs(ux) * hv + grow;
    slabs.push({ f: { cx, cz, ux, uz, vx: -uz, vz: ux, hu, hv, yard: false, stoop: null }, r: grow });
    slabBox.push({ x0: cx - r, z0: cz - s, x1: cx + r, z1: cz + s });
  };
  const polygon = (pts: readonly { x: number; z: number }[]): void => {
    if (pts.length < 3) return;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      z0 = Math.min(z0, p.z);
      x1 = Math.max(x1, p.x);
      z1 = Math.max(z1, p.z);
    }
    slabs.push({ f: null, xs: pts.map((p) => p.x), zs: pts.map((p) => p.z), x0, z0, x1, z1 });
    slabBox.push({ x0, z0, x1, z1 });
  };
  for (const d of plan.decks) slab(d.centre.x, d.centre.z, d.axis.x, d.axis.z, d.halfAlong, d.halfAcross, 0);
  // Each junction's pavement, and each corner's sidewalk (from the curb's line out to the lot's corner) where both legs have one.
  for (const j of plan.junctions) {
    if (!hasPavement(j) || j.legs.length < 2) continue;
    polygon(pavementPolygon(j.legs, j.corners));
    for (let i = 0; i < j.corners.length; i++) {
      const k = j.corners[i];
      const a = j.legs[i];
      const b = j.legs[(i + 1) % j.legs.length];
      if (k === undefined || a === undefined || b === undefined || !k.walk || k.lot === null) continue;
      polygon(cornerPolygon(a, b, k));
    }
  }
  for (const e of plan.ends) {
    const st = plan.streets[e.street];
    if (st === undefined || e.kind === "bridge") continue;
    const cw = st.roadway / 2;
    if (e.kind === "turnaround") {
      // The bulb, and the strip that joins it to the pavement's square end.
      const r = cw + END_BULB_EXTRA;
      slab(e.x + e.dx * r, e.z + e.dz * r, e.dx, e.dz, 0, 0, r);
      slab(e.x + e.dx * r * 0.5, e.z + e.dz * r * 0.5, e.dx, e.dz, r * 0.5, cw, 0);
    } else {
      const len = endStripLength(e.kind);
      slab(e.x + e.dx * len * 0.5, e.z + e.dz * len * 0.5, e.dx, e.dz, len * 0.5, cw, 0);
    }
  }
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  for (const bb of [...blockBox, ...bldBox, ...stBox, ...discBox, ...slabBox]) {
    bx0 = Math.min(bx0, bb.x0 - REACH);
    bz0 = Math.min(bz0, bb.z0 - REACH);
    bx1 = Math.max(bx1, bb.x1 + REACH);
    bz1 = Math.max(bz1, bb.z1 + REACH);
  }
  const nx = Math.floor((bx1 - bx0) / CELL) + 1;
  const nz = Math.floor((bz1 - bz0) / CELL) + 1;
  const cellBlocks: number[][] = [];
  const cellBuildings: number[][] = [];
  const cellStreets: number[][] = [];
  const cellDiscs: number[][] = [];
  const cellSlabs: number[][] = [];
  for (let i = 0; i < nx * nz; i++) {
    cellBlocks.push([]);
    cellBuildings.push([]);
    cellStreets.push([]);
    cellDiscs.push([]);
    cellSlabs.push([]);
  }
  const put = (cells: number[][], box: { x0: number; z0: number; x1: number; z1: number }, k: number, reach: number): void => {
    const i0 = Math.floor((box.x0 - reach - bx0) / CELL);
    const i1 = Math.floor((box.x1 + reach - bx0) / CELL);
    const j0 = Math.floor((box.z0 - reach - bz0) / CELL);
    const j1 = Math.floor((box.z1 + reach - bz0) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) (cells[i * nz + j] as number[]).push(k);
  };
  for (let k = 0; k < blocks.length; k++) put(cellBlocks, blockBox[k] as (typeof blockBox)[number], k, BLOCK_MARGIN + TREE_JITTER * 1.5);
  for (let k = 0; k < buildings.length; k++) put(cellBuildings, bldBox[k] as (typeof bldBox)[number], k, TREE_BUILDING_CLEAR + TREE_JITTER + TREE_RAMP);
  for (let k = 0; k < streets.length; k++) put(cellStreets, stBox[k] as (typeof stBox)[number], k, TREE_STREET_CLEAR + TREE_JITTER + TREE_RAMP);
  for (let k = 0; k < discs.length; k++) put(cellDiscs, discBox[k] as (typeof discBox)[number], k, TREE_STREET_CLEAR + TREE_JITTER + TREE_RAMP);
  for (let k = 0; k < slabs.length; k++) put(cellSlabs, slabBox[k] as (typeof slabBox)[number], k, TREE_STREET_CLEAR + TREE_JITTER + TREE_RAMP);
  const index: Index = { x0: bx0, z0: bz0, nx, nz, blocks, buildings, streets, discs, slabs, cellBlocks, cellBuildings, cellStreets, cellDiscs, cellSlabs };
  INDEX.set(plan, index);
  return index;
}

/** Whether a building stands in a yard: its lot's ground is grass (not paved, and not a paved district's block), so the grass comes to its wall. */
export function standsInYard(plan: TownPlan, b: { readonly lot: number }): boolean {
  if (b.lot < 0) return false;
  const lot = plan.lots[b.lot];
  const kind = plan.yards[b.lot]?.kind;
  if (lot === undefined || kind === undefined || kind === "paved") return false;
  const block = plan.blocks.find((bl) => bl.id === lot.block);
  return block !== undefined && !isPavedDistrict(block.district);
}

/** A block's window at a point: 1 inside it, falling to 0 `margin` metres outside its edges. */
function blockWindow(edges: readonly Edge[], x: number, z: number, margin: number): number {
  let v = 1;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i] as Edge;
    const d = e.nx * x + e.nz * z - e.c;
    if (d <= -margin) return 0;
    if (d < 0) {
      smootherstepInto(-margin, 0, d);
      v *= STEP_R[0];
    }
  }
  return v;
}

/** A block's window with its edges moved out by `off` metres (1 inside them and up to `off` beyond, falling to 0 over `ramp` more). */
function blockWindowOff(edges: readonly Edge[], x: number, z: number, off: number, ramp: number): number {
  let v = 1;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i] as Edge;
    const d = e.nx * x + e.nz * z - e.c;
    if (d <= -off - ramp) return 0;
    if (d < -off) {
      smootherstepInto(-off - ramp, -off, d);
      v *= STEP_R[0];
    }
  }
  return v;
}

/** The distance from a point to a building's footprint (0 inside it). */
function footprintDistance(f: Footprint, x: number, z: number): number {
  const dx = x - f.cx;
  const dz = z - f.cz;
  const lu = Math.abs(dx * f.ux + dz * f.uz) - f.hu;
  const lv = Math.abs(dx * f.vx + dz * f.vz) - f.hv;
  const a = lu > 0 ? lu : 0;
  const b = lv > 0 ? lv : 0;
  return Math.sqrt(a * a + b * b);
}

/** The distance from a point to a slab, 0 on it; for a polygon, any distance over `far` may be answered as `far`. */
function slabDistance(s: Slab, x: number, z: number, far = Infinity): number {
  if (s.f !== null) {
    const d = footprintDistance(s.f, x, z) - s.r;
    return d > 0 ? d : 0;
  }
  if (x < s.x0 - far || x > s.x1 + far || z < s.z0 - far || z > s.z1 + far) return far;
  const xs = s.xs;
  const zs = s.zs;
  const n = xs.length;
  let inside = false;
  let best = Infinity;
  for (let i = 0, k = n - 1; i < n; k = i++) {
    const ax = xs[k] as number;
    const az = zs[k] as number;
    const bx = xs[i] as number;
    const bz = zs[i] as number;
    if (bz > z !== az > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    let t = l2 === 0 ? 0 : ((x - ax) * ex + (z - az) * ez) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - (ax + ex * t);
    const dz = z - (az + ez * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < best) best = d2;
  }
  return inside ? 0 : Math.sqrt(best);
}

/** The distance from a point to a street's surface (its right of way), 0 on it. */
function streetDistance(s: Streetway, x: number, z: number): number {
  const abx = s.bx - s.ax;
  const abz = s.bz - s.az;
  const l2 = abx * abx + abz * abz;
  let t = l2 === 0 ? 0 : ((x - s.ax) * abx + (z - s.az) * abz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = x - (s.ax + abx * t);
  const dz = z - (s.az + abz * t);
  const d = Math.sqrt(dx * dx + dz * dz) - s.half;
  return d > 0 ? d : 0;
}

/** What the town leaves of the forest at a point of the plan's frame: a share of its trees, of its ground cover, and the yard weight. */
export type Clear = { tree: number; clutter: number; yard: number; meadow: number };

const OPEN: Clear = Object.freeze({ tree: 1, clutter: 1, yard: 0, meadow: 0 });

/** Where `streetCoordsInto` leaves its answer. Read at once, before any other call. */
const COORDS = { s: 0, t: 0, len: 0 };

/** The street's own frame at a point: how far along it, how far to its left (signed), and its length. Left in `COORDS`. */
function streetCoordsInto(s: Streetway, x: number, z: number): void {
  const abx = s.bx - s.ax;
  const abz = s.bz - s.az;
  const len = Math.sqrt(abx * abx + abz * abz);
  const tx = abx / len;
  const tz = abz / len;
  COORDS.s = (x - s.ax) * tx + (z - s.az) * tz;
  COORDS.t = -(x - s.ax) * tz + (z - s.az) * tx;
  COORDS.len = len;
}

/** Where `gridFactorInto` and `alleyFactorInto` leave their answer: the share of the ground cover and of the meadow a street's right of way lets grow. Read at once, before any other call. */
const FACTOR = { clutter: 0, meadow: 0 };

/**
 * What a street's right of way lets grow at a point inside it: nothing within `PAVEMENT_CLEAR` of the roadway's edge (the curb, the gutter
 * and the trough under them), nothing on a sidewalk's slabs but a little over the back 45 cm, a little on a gravel shoulder, and on a
 * verge the grass of the lot beside it (the owner's mowing), thinned.
 */
function gridFactorInto(plan: TownPlan, sw: Streetway, x: number, z: number): void {
  streetCoordsInto(sw, x, z);
  const cs = COORDS.s;
  const ct = COORDS.t;
  const clen = COORDS.len;
  if (cs < -0.5 || cs > clen + 0.5) {
    FACTOR.clutter = 1;
    FACTOR.meadow = 1;
    return;
  }
  const at = ct < 0 ? -ct : ct;
  if (at <= sw.cw + PAVEMENT_CLEAR) {
    FACTOR.clutter = 0;
    FACTOR.meadow = 0;
    return;
  }
  const edge = plan.edges[sw.id];
  if (edge === undefined) {
    FACTOR.clutter = 1;
    FACTOR.meadow = 1;
    return;
  }
  const side = edge.sides[ct > 0 ? 0 : 1];
  const run = side.walk > 0 ? walkAt(side, cs) : null;
  if (run !== null && at >= sw.half - side.walk) {
    FACTOR.clutter = at > sw.half - 0.45 ? WALK_EDGE_CLUTTER : 0;
    FACTOR.meadow = 0;
    return;
  }
  if (!side.curb && at < sw.cw + side.verge) {
    FACTOR.clutter = SHOULDER_CLUTTER;
    FACTOR.meadow = 0;
    return;
  }
  // The verge: the grass of the lot beside it, four metres past the right of way's edge.
  const abx = sw.bx - sw.ax;
  const abz = sw.bz - sw.az;
  const len = Math.sqrt(abx * abx + abz * abz);
  const sgn = ct > 0 ? 1 : -1;
  const px = sw.ax + (abx / len) * cs - (abz / len) * sgn * (sw.half + 4);
  const pz = sw.az + (abz / len) * cs + (abx / len) * sgn * (sw.half + 4);
  const id = lotIdAt(plan, px, pz);
  const y = id >= 0 ? plan.yards[id] : undefined;
  if (y === undefined || y.kind === "paved") {
    FACTOR.clutter = id >= 0 ? 0 : 1;
    FACTOR.meadow = 0;
    return;
  }
  const m = YARD_MASK[y.kind];
  // The grass comes up from the pavement's edge over the next 0.8 m, not as a wall.
  smootherstepInto(sw.cw + PAVEMENT_CLEAR, sw.cw + PAVEMENT_CLEAR + 0.8, at);
  const ramp = STEP_R[0];
  FACTOR.clutter = m.clutter * VERGE_CLUTTER * ramp;
  FACTOR.meadow = m.meadow * VERGE_MEADOW * ramp;
}

/** An alley: the wheel tracks keep the grass off; between them and beside them it grows. Left in `FACTOR`. */
function alleyFactorInto(sw: Streetway, x: number, z: number): void {
  streetCoordsInto(sw, x, z);
  const ct = COORDS.t;
  const at = ct < 0 ? -ct : ct;
  if (at > TRACK_FROM && at < TRACK_TO) {
    FACTOR.clutter = 0;
    FACTOR.meadow = 0;
  } else {
    FACTOR.clutter = 0.8;
    FACTOR.meadow = 0.5;
  }
}

/** Where `clearInto` leaves its answer. Read at once, before any other call. */
export const CLEAR: Clear = { tree: 1, clutter: 1, yard: 0, meadow: 0 };

/** How many times the full walk of `clearIntoFull` has run: a test reads it to see that a point asked more than once is worked out once. */
export const CLEAR_WALKS = { n: 0 };

/** The last answer: the plan, the point and the four numbers `CLEAR` was left with. */
type ClearKept = { plan: TownPlan | null; xf: number; zr: number; tree: number; clutter: number; yard: number; meadow: number };
const KEPT_CLEAR: ClearKept = { plan: null, xf: NaN, zr: NaN, tree: 1, clutter: 1, yard: 0, meadow: 0 };

/**
 * What the town leaves of the forest at a point of the plan's frame, left in `CLEAR`. The engine's ground cover asks the one point three to five
 * times (the feature mask, the shore strip's weight and the yard's), so the last answer is kept (used only for the very same point: a +0 is not a
 * -0), and `CLEAR` is left as `clearIntoFull` leaves it: that writes all four fields on every path, so the four kept are the whole record.
 */
export function clearInto(plan: TownPlan, xf: number, zr: number): void {
  const kept = KEPT_CLEAR;
  if (kept.plan === plan && kept.xf === xf && (xf !== 0 || 1 / xf === 1 / kept.xf) && kept.zr === zr && (zr !== 0 || 1 / zr === 1 / kept.zr)) {
    CLEAR.tree = kept.tree;
    CLEAR.clutter = kept.clutter;
    CLEAR.yard = kept.yard;
    CLEAR.meadow = kept.meadow;
    return;
  }
  clearIntoFull(plan, xf, zr);
  kept.plan = plan;
  kept.xf = xf;
  kept.zr = zr;
  kept.tree = CLEAR.tree;
  kept.clutter = CLEAR.clutter;
  kept.yard = CLEAR.yard;
  kept.meadow = CLEAR.meadow;
}

/** `clearInto` with nothing kept: the blocks, streets, discs and buildings of the point's cell walked at every call. */
export function clearIntoFull(plan: TownPlan, xf: number, zr: number): void {
  CLEAR_WALKS.n++;
  const index = indexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL);
  const j = Math.floor((zr - index.z0) / CELL);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) {
    CLEAR.tree = OPEN.tree;
    CLEAR.clutter = OPEN.clutter;
    CLEAR.yard = OPEN.yard;
    CLEAR.meadow = OPEN.meadow;
    return;
  }
  const cell = i * index.nz + j;
  let paved = 0;
  let yard = 0;
  // Beyond a paved block's edge nothing is let grow that could stand on it: an instance stands off its cell's middle by its jitter
  // (the ground here reads as soil, not sand, under the strip, so the beach no longer keeps those out: `townStripWeight`).
  let pavedTree = 0;
  let pavedClutter = 0;
  const blocks = index.cellBlocks[cell] as readonly number[];
  for (let k = 0; k < blocks.length; k++) {
    const b = index.blocks[blocks[k] as number] as (typeof index.blocks)[number];
    const w = blockWindow(b.edges, xf, zr, b.margin);
    if (b.paved) {
      const apron = b.margin < BLOCK_MARGIN;
      const wt = blockWindowOff(b.edges, xf, zr, apron ? TREE_JITTER : TREE_JITTER * 1.5, b.margin);
      if (wt > pavedTree) pavedTree = wt;
      const wc = blockWindowOff(b.edges, xf, zr, apron ? CLUTTER_JITTER : CLUTTER_JITTER * 1.5, b.margin);
      if (wc > pavedClutter) pavedClutter = wc;
    }
    if (w === 0) continue;
    if (b.paved) paved = 1 - (1 - paved) * (1 - w);
    else yard = 1 - (1 - yard) * (1 - w);
  }
  // The town's own ground: paved, or yard (where the two meet a block's margin, paved wins).
  const town = 1 - (1 - paved) * (1 - yard);
  const lawn = yard * (1 - paved);
  // A yard is its lot's: its kind (`port/yards.ts`) says how thick and tall the grass stands and how many trees, and a drive or a walk keeps the grass off.
  let treeY = YARD_TREE;
  let clutterY = YARD_CLUTTER;
  let meadowY = YARD_MEADOW;
  let driveShut = false;
  if (lawn > 0) {
    const id = lotIdAt(plan, xf, zr);
    const yard2 = id >= 0 ? plan.yards[id] : undefined;
    if (yard2 !== undefined && yard2.kind !== "paved") {
      const m = YARD_MASK[yard2.kind];
      treeY = m.tree;
      clutterY = m.clutter;
      meadowY = m.meadow;
      const shape = yardShape(plan, id);
      if ((shape.drive !== null && inYardRect(shape.drive, xf, zr, 0.3)) || (shape.walk !== null && inYardRect(shape.walk, xf, zr, 0.2))) driveShut = true;
    }
  }
  let tree = 1 - town + lawn * treeY;
  let clutter = 1 - town + lawn * clutterY;
  let meadow = lawn * meadowY;
  if (driveShut) {
    clutter = 0;
    tree = 0;
    meadow = 0;
  }
  const streets = index.cellStreets[cell] as readonly number[];
  for (let k = 0; k < streets.length; k++) {
    const sw = index.streets[streets[k] as number] as Streetway;
    const d = streetDistance(sw, xf, zr);
    const shut = TREE_STREET_CLEAR + TREE_JITTER;
    if (d < shut + TREE_RAMP) {
      smootherstepInto(shut, shut + TREE_RAMP, d);
      tree *= STEP_R[0];
    }
    if (sw.kind === "other") {
      const cshut = CLUTTER_STREET_CLEAR + CLUTTER_JITTER;
      if (d < cshut + CLUTTER_RAMP) {
        smootherstepInto(cshut, cshut + CLUTTER_RAMP, d);
        clutter *= STEP_R[0];
      }
    } else if (d <= 0) {
      if (sw.kind === "alley") alleyFactorInto(sw, xf, zr);
      else gridFactorInto(plan, sw, xf, zr);
      clutter *= FACTOR.clutter;
      meadow *= FACTOR.meadow;
    }
  }
  const discs = index.cellDiscs[cell] as readonly number[];
  for (let k = 0; k < discs.length; k++) {
    const dc = index.discs[discs[k] as number] as Disc;
    const ddx = xf - dc.x;
    const ddz = zr - dc.z;
    const d = Math.max(0, Math.sqrt(ddx * ddx + ddz * ddz) - dc.r);
    const shut = TREE_STREET_CLEAR + TREE_JITTER;
    if (d < shut + TREE_RAMP) {
      smootherstepInto(shut, shut + TREE_RAMP, d);
      tree *= STEP_R[0];
    }
    const cshut = CLUTTER_STREET_CLEAR + CLUTTER_JITTER;
    if (dc.bare && d < cshut + CLUTTER_RAMP) {
      smootherstepInto(cshut, cshut + CLUTTER_RAMP, d);
      clutter *= STEP_R[0];
    }
  }
  const buildings = index.cellBuildings[cell] as readonly number[];
  for (let k = 0; k < buildings.length; k++) {
    const f = index.buildings[buildings[k] as number] as Footprint;
    const d = footprintDistance(f, xf, zr);
    const shut = TREE_BUILDING_CLEAR + TREE_JITTER;
    if (d < shut + TREE_RAMP) {
      smootherstepInto(shut, shut + TREE_RAMP, d);
      tree *= STEP_R[0];
    }
    if (f.yard) {
      // The grass comes to the wall's foot (each larger piece is kept back by where it stands: `townClutterStands`), but for the step.
      if (d < WALL_CLEAR + WALL_RAMP) {
        smootherstepInto(WALL_CLEAR, WALL_CLEAR + WALL_RAMP, d);
        clutter *= STEP_R[0];
      }
      if (f.stoop !== null && inYardRect(f.stoop, xf, zr, 0)) clutter = 0;
    } else {
      const cshut = CLUTTER_BUILDING_CLEAR + CLUTTER_JITTER;
      if (d < cshut + CLUTTER_RAMP) {
        smootherstepInto(cshut, cshut + CLUTTER_RAMP, d);
        clutter *= STEP_R[0];
      }
    }
  }
  const slabs = index.cellSlabs[cell] as readonly number[];
  for (let k = 0; k < slabs.length; k++) {
    const d = slabDistance(index.slabs[slabs[k] as number] as Slab, xf, zr, TREE_STREET_CLEAR + TREE_JITTER + TREE_RAMP);
    const shut = TREE_STREET_CLEAR + TREE_JITTER;
    if (d < shut + TREE_RAMP) {
      smootherstepInto(shut, shut + TREE_RAMP, d);
      tree *= STEP_R[0];
    }
    if (d < SLAB_CLEAR + SLAB_RAMP) {
      smootherstepInto(SLAB_CLEAR, SLAB_CLEAR + SLAB_RAMP, d);
      clutter *= STEP_R[0];
      meadow *= STEP_R[0];
    }
  }
  if (pavedTree > 0) tree *= 1 - pavedTree;
  if (pavedClutter > 0) {
    clutter *= 1 - pavedClutter;
    meadow *= 1 - pavedClutter;
  }
  CLEAR.tree = tree;
  CLEAR.clutter = clutter;
  CLEAR.yard = lawn;
  CLEAR.meadow = meadow;
}

/** What the town leaves of the forest at a point of the plan's frame. */
export function clearAt(plan: TownPlan, xf: number, zr: number): Clear {
  const index = indexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL);
  const j = Math.floor((zr - index.z0) / CELL);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) return OPEN;
  clearInto(plan, xf, zr);
  return { tree: CLEAR.tree, clutter: CLEAR.clutter, yard: CLEAR.yard, meadow: CLEAR.meadow };
}

/**
 * The feature mask the engine reads at a point: trees and ground cover by the lot (see the header), the yard's grass
 * thickened by `meadow`, and nothing loose on the town.
 */
export function townFeatureMask(seed: number, x: number, z: number): FeatureMask {
  // Beyond the town's reach the mask is open: the engine's own identity mask, which no caller writes to.
  if (beyondTown(seed, x, z)) return NO_FEATURE_MASK;
  return townFeatureMaskFull(seed, x, z);
}

/** `townFeatureMask` with no early answer. */
export function townFeatureMaskFull(seed: number, x: number, z: number): FeatureMask {
  const plan = planFor(seed);
  const site = siteFor(seed);
  const xf = x - site.anchor.x;
  const zr = z - COVE_Z;
  clearInto(plan, xf, zr);
  const cTree = CLEAR.tree;
  const cClutter = CLEAR.clutter;
  const cMeadow = CLEAR.meadow;
  coverInto(plan, xf, zr);
  const cover = COVER_R[0];
  const loose = cover === 0 ? 1 : 1 - cover;
  if (cTree === 1 && cClutter === 1 && cMeadow === 0 && loose === 1) return { tree: 1, clutter: 1, meadow: 0, bare: 0 };
  return { tree: cTree, clutter: cClutter, meadow: cMeadow, bare: 0, loose };
}

/** How far from a yard building's wall a piece of ground cover of a class must stand. */
export function standClear(cls: number): number {
  if (cls === CLUTTER_MEADOW || cls === CLUTTER_LITTER) return STAND_CLEAR_CARPET;
  if (cls === CLUTTER_GRASS || cls === CLUTTER_FLOWER || cls === CLUTTER_FUNGUS) return STAND_CLEAR_CLUMP;
  if (cls === CLUTTER_FERN) return STAND_CLEAR_FERN;
  if (cls === CLUTTER_BUSH || cls === CLUTTER_SHRUB) return STAND_CLEAR_BODY;
  return CLUTTER_BUILDING_CLEAR;
}

/**
 * The place's `clutterStands` (`CoastOverlay.clutterStands`): whether a piece of ground cover of a class may stand where it does. The
 * mask is read at the middle of the piece's cell, which may be metres from the piece; round a yard's building the mask is open to the
 * wall, so here each piece is kept `standClear` of such a wall, off the step at the end of the front walk, and off the lot's drive and walk;
 * and every piece is kept `standClear` of what is laid over the ground (a deck, a street end's gravel, a junction's pavement or corner).
 */
export function townClutterStands(seed: number, cls: number, x: number, z: number): boolean {
  if (beyondTown(seed, x, z)) return true;
  return townClutterStandsFull(seed, cls, x, z);
}

/** `townClutterStands` with no early answer. */
export function townClutterStandsFull(seed: number, cls: number, x: number, z: number): boolean {
  const plan = planFor(seed);
  const site = siteFor(seed);
  const xf = x - site.anchor.x;
  const zr = z - COVE_Z;
  const index = indexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL);
  const j = Math.floor((zr - index.z0) / CELL);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) return true;
  const clear = standClear(cls);
  // Off what is laid over the ground: the mask shuts it, but only by the middle of the piece's cell.
  const slabs = index.cellSlabs[i * index.nz + j] as readonly number[];
  for (let k = 0; k < slabs.length; k++) if (slabDistance(index.slabs[slabs[k] as number] as Slab, xf, zr, clear) < clear) return false;
  const buildings = index.cellBuildings[i * index.nz + j] as readonly number[];
  if (buildings.length === 0) return true;
  let near = false;
  for (let k = 0; k < buildings.length; k++) {
    const f = index.buildings[buildings[k] as number] as Footprint;
    if (!f.yard) continue;
    if (footprintDistance(f, xf, zr) < clear) return false;
    if (f.stoop !== null && inYardRect(f.stoop, xf, zr, clear)) return false;
    near = true;
  }
  if (!near) return true;
  // By a house, the lot's own drive and walk too: the mask shuts them, but only by the middle of the piece's cell.
  const id = lotIdAt(plan, xf, zr);
  if (id >= 0 && plan.yards[id] !== undefined && plan.yards[id]?.kind !== "paved") {
    const shape = yardShape(plan, id);
    if (shape.drive !== null && inYardRect(shape.drive, xf, zr, clear)) return false;
    if (shape.walk !== null && inYardRect(shape.walk, xf, zr, clear)) return false;
  }
  return true;
}

/** The place's shore strip (`CoastOverlay.shoreStrip`): a yard's weight, which lifts the height the shore's rules read there by `YARD_LIFT`. */
export function townYardWeight(seed: number, x: number, z: number): number {
  const plan = planFor(seed);
  const site = siteFor(seed);
  clearInto(plan, x - site.anchor.x, z - COVE_Z);
  return CLEAR.yard;
}

/**
 * The place's shore strip (`CoastOverlay.shoreStrip`): how far a place is made ground that is not beach, 0 to 1. The engine
 * paints the terrain by its height, and the town's flats (2 to 3 m) would paint as pebble and sand, so where the town is the
 * shore's rules read the ground `YARD_LIFT` m higher, as ground that paints as soil. That is a yard (the lot's lawn), a paved
 * block (the core, the dock end, the working waterfront: its pavement is laid over soil, and the margin around it shows) and every
 * street's right of way (roadway, curbs, sidewalks, shoulders, verge, and the junctions' pavement, which lies within the streets'
 * ways) and `STRIP_RAMP` beyond it. Under a street the terrain is cut out of sight (`streetField.ts`), so what shows of it where
 * the drawn surface fails to hide it (an edge, a coarse ring) is dirt at the edge of the asphalt, never a stripe of sand.
 */
export function townStripWeight(seed: number, x: number, z: number): number {
  if (beyondTown(seed, x, z)) return 0;
  // One terrain evaluation asks the weight at the same point up to five times (the mask's verge, and the shore's rules at each of the paint, the trees and the ground cover), so the last answer is kept (used only for the very same point: a +0 is not a -0).
  if (seed === stripSeed && (seed !== 0 || 1 / seed === 1 / stripSeed) && x === stripX && (x !== 0 || 1 / x === 1 / stripX) && z === stripZ && (z !== 0 || 1 / z === 1 / stripZ)) return stripW;
  const w = townStripWeightFull(seed, x, z);
  stripSeed = seed;
  stripX = x;
  stripZ = z;
  stripW = w;
  return w;
}

/** The last point `townStripWeight` worked out, and its answer. */
let stripSeed = NaN;
let stripX = NaN;
let stripZ = NaN;
let stripW = 0;

/** `townStripWeight` with no early answer. */
export function townStripWeightFull(seed: number, x: number, z: number): number {
  const plan = planFor(seed);
  const site = siteFor(seed);
  const xf = x - site.anchor.x;
  const zr = z - COVE_Z;
  const index = indexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL);
  const j = Math.floor((zr - index.z0) / CELL);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) return 0;
  const cell = i * index.nz + j;
  let w = 0;
  const blocks = index.cellBlocks[cell] as readonly number[];
  for (let k = 0; k < blocks.length; k++) {
    const b = index.blocks[blocks[k] as number] as (typeof index.blocks)[number];
    const bw = blockWindow(b.edges, xf, zr, b.margin);
    if (bw > w) w = bw;
  }
  const streets = index.cellStreets[cell] as readonly number[];
  for (let k = 0; k < streets.length; k++) {
    const d = streetDistance(index.streets[streets[k] as number] as Streetway, xf, zr);
    if (d >= STRIP_RAMP) continue;
    smootherstepInto(0, STRIP_RAMP, d);
    const sw = 1 - STEP_R[0];
    if (sw > w) w = sw;
  }
  // The yard's own weight is its lawn's (a block's window with the paved blocks' taken out): never less than it was.
  clearInto(plan, xf, zr);
  const yard = CLEAR.yard;
  return yard > w ? yard : w;
}
