/**
 * The props as walls the player cannot pass, as the buildings are (`solid.ts`): the plan's `props.solids` (oriented boxes of the plan's
 * frame: vehicles, trailers, fence runs, poles, bins, mailboxes, the heavy gear) in the world, on the same grid and pushed out of by
 * the same rule, with the same hull. A parked vehicle the ground cannot hold (`parked.ts`) has no box. Called from `townConstrain`, in its passes. A box is a column from the ground to the sky, like a building.
 *
 * A car is held out of the same boxes but those of the things it knocks down (`knockables.ts`: a cart, a drum, a mailbox on a post), which
 * a walker is still held out of: `carPropSolids` is the grid without them.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only; the cache is only a lookup.
 */
import { gridOf, pushOut, SOLID_CELL, STRIDE, type TownSolids } from "./solid.js";
import { HULL_RADIUS } from "./hull.js";
import { planFor } from "./planFor.js";
import { siteFor } from "./siteFor.js";
import { absentVehicles, isVehicleBox } from "./parked.js";
import { isFenceBox, isKnockableBox, knockablesFor } from "./knockables.js";
import type { Box } from "./types.js";

type PropGrid = Omit<TownSolids, "ids"> & { readonly full: TownSolids };

const SOLIDS = new Map<number, PropGrid>();
const CAR_SOLIDS = new Map<number, PropGrid>();
const FENCE_SOLIDS = new Map<number, PropGrid>();

/** The props' solids of a world seed's town, made once. */
export function propSolids(worldSeed: number): PropGrid {
  let made = SOLIDS.get(worldSeed);
  if (made === undefined) {
    made = gridFor(worldSeed, standingBoxes(worldSeed));
    SOLIDS.set(worldSeed, made);
  }
  return made;
}

/** The props' solids a car is held out of, made once: all of them but the boxes of what it knocks down. */
export function carPropSolids(worldSeed: number): PropGrid {
  let made = CAR_SOLIDS.get(worldSeed);
  if (made === undefined) {
    const knocked = knockablesFor(worldSeed).list;
    const fences = planFor(worldSeed).props.fences;
    made = gridFor(worldSeed, standingBoxes(worldSeed).filter((b) => !isKnockableBox(b, knocked) && !isFenceBox(b, fences)));
    CAR_SOLIDS.set(worldSeed, made);
  }
  return made;
}

/**
 * A little thicker than the panel is for the car's body (`touches`, 7 cm), because a car's body reaches 0.5 mm past its front circle: a centimetre keeps the body of
 * a car held by a fence clear of it, so that it is not slowed as one that hit it (`knockCar`).
 */
const FENCE_WALL_EXTRA = 0.01;

/** The fences' panels (`knockables.ts`) as walls, made once: what a car too slow to break a fence is held out of. */
export function fenceSolids(worldSeed: number): PropGrid {
  let made = FENCE_SOLIDS.get(worldSeed);
  if (made === undefined) {
    const boxes: Box[] = [];
    for (const k of knockablesFor(worldSeed).list) if (k.kind === "fence") boxes.push({ cx: k.px, cz: k.pz, ux: k.ux, uz: k.uz, hu: k.hu, hv: k.hv + FENCE_WALL_EXTRA });
    made = gridFor(worldSeed, boxes);
    FENCE_SOLIDS.set(worldSeed, made);
  }
  return made;
}

/** The plan's solid boxes that are in the world: a parked vehicle the ground cannot hold is not (`parked.ts`), and neither is its box. */
function standingBoxes(worldSeed: number): Box[] {
  const absent = absentVehicles(worldSeed);
  return planFor(worldSeed).props.solids.filter((b) => !absent.some((v) => isVehicleBox(b, v)));
}

/** The grid over boxes of the plan's frame, in the world. */
function gridFor(worldSeed: number, boxes: readonly Box[]): PropGrid {
  {
    const { anchor } = siteFor(worldSeed);
    const n = boxes.length;
    const rects = new Float64Array(n * STRIDE);
    const lowX = new Float64Array(n);
    const highX = new Float64Array(n);
    const lowZ = new Float64Array(n);
    const highZ = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const b = boxes[i]!;
      const cx = anchor.x + b.cx;
      const cz = anchor.z + b.cz;
      const o = i * STRIDE;
      rects[o] = cx;
      rects[o + 1] = cz;
      rects[o + 2] = b.ux;
      rects[o + 3] = b.uz;
      rects[o + 4] = b.hu;
      rects[o + 5] = b.hv;
      const ex = Math.abs(b.ux) * b.hu + Math.abs(b.uz) * b.hv + 1;
      const ez = Math.abs(b.uz) * b.hu + Math.abs(b.ux) * b.hv + 1;
      lowX[i] = cx - ex;
      highX[i] = cx + ex;
      lowZ[i] = cz - ez;
      highZ[i] = cz + ez;
    }
    const grid = gridOf(rects, n, lowX, highX, lowZ, highZ);
    return { ...grid, full: { ids: [], ...grid } };
  }
}

/** Moves a hull of `radius` (the player's by default) out of every prop box of its cell it overlaps. Returns whether it moved. */
export function constrainProps(worldSeed: number, pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }, radius: number = HULL_RADIUS): boolean {
  return constrainGrid(propSolids(worldSeed), pos, vel, radius);
}

/** The same for the fences' panels: a circle held out of those a car has not broken. */
export function constrainFences(worldSeed: number, pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }, radius: number = HULL_RADIUS): boolean {
  return constrainGrid(fenceSolids(worldSeed), pos, vel, radius);
}

const INSIDE = { x: 0, y: 0, z: 0 };
const NO_VEL = { x: 0, y: 0, z: 0 };

/** Whether a circle of `radius` at (x, z) stands in one of the fences' panels, as `constrainFences` would find it: moved by nothing, it only says. */
export function insideFences(worldSeed: number, x: number, z: number, radius: number): boolean {
  INSIDE.x = x;
  INSIDE.y = 0;
  INSIDE.z = z;
  NO_VEL.x = 0;
  NO_VEL.y = 0;
  NO_VEL.z = 0;
  return constrainGrid(fenceSolids(worldSeed), INSIDE, NO_VEL, radius);
}

function constrainGrid(solids: PropGrid, pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }, radius: number): boolean {
  const c = Math.floor((pos.x - solids.x0) / SOLID_CELL);
  const r = Math.floor((pos.z - solids.z0) / SOLID_CELL);
  if (c < 0 || r < 0 || c >= solids.cols || r >= solids.rows) return false;
  const cell = r * solids.cols + c;
  let moved = false;
  const full = solids.full;
  for (let k = solids.start[cell] as number; k < (solids.start[cell + 1] as number); k++) {
    if (pushOut(full, solids.list[k] as number, pos, vel, radius)) moved = true;
  }
  return moved;
}
