/**
 * What the town's buildings hide from an eye, as the cold open's director asks it: a line of sight from the eye to a point is blocked where
 * it passes through a building, a box from the ground to the building's eave over its plan footprint. 2.5D, since the creature is ten metres
 * tall and its head shows over one- and two-storey roofs, where the town's collision (columns with no height, `sim/town/solid.ts`) would hide
 * it whole.
 *
 * - **The boxes** are the town's solid buildings (`townSolids`: the plan's oriented rectangles in the world), each raised to its eave: the
 *   highest ground under its footprint plus the plan's height, less a pitched roof's rise (`eaveOf`). The roof above the eave is left out,
 *   so a line that grazes a gable is taken as clear: the error is on the side of "seen", which is the safe side for a creature that must
 *   never be placed where it is seen.
 * - **The test** walks the grid's cells from the eye to the point (`SOLID_CELL` metres, cell by cell), and for each building listed there
 *   clips the line's ground track to the rectangle in the building's own axes; the line is blocked where it is under the eave at the entry
 *   or the exit (a line's height is linear along it, so its lowest over the crossing is at one of the two).
 *
 * Props, people, trees and the ground itself hide nothing here. Pure: no engine, no DOM.
 */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { bearingU, bearingV } from "../../sim/town/bearings.js";
import { planFor } from "../../sim/town/planFor.js";
import { SOLID_CELL, STRIDE, gridOf, townSolids, type TownSolids } from "../../sim/town/solid.js";
import type { Building } from "../../sim/town/types.js";

/** The buildings as boxes for the line of sight: the solids' rectangles and grid, and each one's top (world y). */
export type Skyline = Omit<TownSolids, "ids"> & { readonly tops: Float64Array; readonly count: number };

/** One building as a fixture gives it: its centre, its along axis (a unit vector), its half extents, and its top. */
export type SkyBox = { readonly x: number; readonly z: number; readonly ux: number; readonly uz: number; readonly hu: number; readonly hv: number; readonly top: number };

/** A skyline of boxes given outright (for a test, or a town's own). */
export function skylineOf(boxes: readonly SkyBox[]): Skyline {
  const n = boxes.length;
  const rects = new Float64Array(n * STRIDE);
  const tops = new Float64Array(n);
  const lowX = new Float64Array(n);
  const highX = new Float64Array(n);
  const lowZ = new Float64Array(n);
  const highZ = new Float64Array(n);
  boxes.forEach((b, i) => {
    const o = i * STRIDE;
    rects[o] = b.x;
    rects[o + 1] = b.z;
    rects[o + 2] = b.ux;
    rects[o + 3] = b.uz;
    rects[o + 4] = b.hu;
    rects[o + 5] = b.hv;
    tops[i] = b.top;
    const ex = Math.abs(b.ux) * b.hu + Math.abs(b.uz) * b.hv;
    const ez = Math.abs(b.uz) * b.hu + Math.abs(b.ux) * b.hv;
    lowX[i] = b.x - ex;
    highX[i] = b.x + ex;
    lowZ[i] = b.z - ez;
    highZ[i] = b.z + ez;
  });
  return { ...gridOf(rects, n, lowX, highX, lowZ, highZ), tops, count: n };
}

/**
 * A pitched roof's rise over its eave, as the town draws it (`roofOver` in `buildingGeometry.ts`, whose `H` is the roof's top in the world:
 * `floorY` plus the height): none for a flat roof, a shed's or a ruin.
 */
export function roofRise(b: Pick<Building, "roof" | "halfAlong" | "halfAcross" | "height" | "state">, floorY: number): number {
  if (b.state === "ruin" || (b.roof !== "gable" && b.roof !== "hip")) return 0;
  const S = Math.min(b.halfAlong, b.halfAcross);
  const H = floorY + b.height;
  return Math.min(Math.max(S * 0.55, 1.2), 4, Math.max(0.8, H - 2.5));
}

/** A building's eave in the world: its floor (the highest ground under its footprint, as it is drawn) plus its height, less its roof's rise. */
export function eaveOf(b: Building, anchor: { x: number; z: number }, ground: Pick<GroundField, "heightAt">): number {
  const u = bearingU(b.bearing);
  const v = bearingV(b.bearing);
  const cx = anchor.x + b.centre.x;
  const cz = anchor.z + b.centre.z;
  let high = -Infinity;
  for (const su of [-1, 0, 1]) {
    for (const sv of [-1, 0, 1]) high = Math.max(high, ground.heightAt(cx + u.x * b.halfAlong * su + v.x * b.halfAcross * sv, cz + u.z * b.halfAlong * su + v.z * b.halfAcross * sv));
  }
  const floor = high + 0.1;
  const tall = b.state === "ruin" ? Math.max(2.6, b.height * 0.6) : b.height;
  return floor + tall - roofRise(b, floor);
}

const SKYLINES = new Map<number, Skyline>();

/** A world seed's town as a skyline, made once: its solid buildings (`townSolids`) with their eaves over `ground`. */
export function townSkyline(seed: number, ground: Pick<GroundField, "heightAt">): Skyline {
  let made = SKYLINES.get(seed);
  if (made === undefined) {
    const solids = townSolids(seed);
    const plan = planFor(seed);
    // The solids' rectangles are the plan's in the world: the anchor is their centre less the plan's.
    const first = solids.ids[0];
    const anchor = first === undefined ? { x: 0, z: 0 } : { x: (solids.rects[0] as number) - (plan.buildings[first] as Building).centre.x, z: (solids.rects[1] as number) - (plan.buildings[first] as Building).centre.z };
    const tops = new Float64Array(solids.ids.length);
    solids.ids.forEach((id, i) => {
      tops[i] = eaveOf(plan.buildings[id] as Building, anchor, ground);
    });
    made = { rects: solids.rects, x0: solids.x0, z0: solids.z0, cols: solids.cols, rows: solids.rows, start: solids.start, list: solids.list, tops, count: solids.ids.length };
    SKYLINES.set(seed, made);
  }
  return made;
}

/** The buildings a call has tested already, by a stamp a call: no building is clipped twice for one line. */
const STAMPS = new WeakMap<Skyline, { marks: Int32Array; stamp: number }>();

/** Whether the line from the eye (`ex`, `ey`, `ez`) to the point (`px`, `py`, `pz`) passes through a building below its top. */
export function sightBlocked(s: Skyline, ex: number, ey: number, ez: number, px: number, py: number, pz: number): boolean {
  if (s.count === 0 || s.cols === 0) return false;
  let mark = STAMPS.get(s);
  if (mark === undefined) {
    mark = { marks: new Int32Array(s.count), stamp: 0 };
    STAMPS.set(s, mark);
  }
  mark.stamp++;
  if (mark.stamp > 2_000_000_000) {
    mark.marks.fill(0);
    mark.stamp = 1;
  }
  const dx = px - ex;
  const dz = pz - ez;
  // The cells from the eye's to the point's, in the order the line crosses them (a grid walk).
  const fx = (ex - s.x0) / SOLID_CELL;
  const fz = (ez - s.z0) / SOLID_CELL;
  let cx = Math.floor(fx);
  let cz = Math.floor(fz);
  const endX = Math.floor((px - s.x0) / SOLID_CELL);
  const endZ = Math.floor((pz - s.z0) / SOLID_CELL);
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  const cellsX = Math.abs(dx) / SOLID_CELL;
  const cellsZ = Math.abs(dz) / SOLID_CELL;
  // The fraction of the line to the next cell's edge, and the fraction a whole cell takes, on each axis.
  let tMaxX = stepX === 0 ? Infinity : ((stepX > 0 ? cx + 1 - fx : fx - cx) / cellsX);
  let tMaxZ = stepZ === 0 ? Infinity : ((stepZ > 0 ? cz + 1 - fz : fz - cz) / cellsZ);
  const tDeltaX = stepX === 0 ? Infinity : 1 / cellsX;
  const tDeltaZ = stepZ === 0 ? Infinity : 1 / cellsZ;
  const steps = Math.abs(endX - cx) + Math.abs(endZ - cz) + 1;
  for (let k = 0; k < steps; k++) {
    if (cx >= 0 && cz >= 0 && cx < s.cols && cz < s.rows) {
      const cell = cz * s.cols + cx;
      for (let j = s.start[cell] as number; j < (s.start[cell + 1] as number); j++) {
        const i = s.list[j] as number;
        if (mark.marks[i] === mark.stamp) continue;
        mark.marks[i] = mark.stamp;
        if (throughBox(s, i, ex, ey, ez, dx, py - ey, dz)) return true;
      }
    }
    if (tMaxX < tMaxZ) {
      cx += stepX;
      tMaxX += tDeltaX;
    } else {
      cz += stepZ;
      tMaxZ += tDeltaZ;
    }
  }
  return false;
}

/** Whether the line from the eye along (`dx`, `dy`, `dz`), from 0 to 1, crosses building `i`'s footprint under its top. */
function throughBox(s: Skyline, i: number, ex: number, ey: number, ez: number, dx: number, dy: number, dz: number): boolean {
  const r = s.rects;
  const o = i * STRIDE;
  const ux = r[o + 2] as number;
  const uz = r[o + 3] as number;
  const hu = r[o + 4] as number;
  const hv = r[o + 5] as number;
  // The line in the building's own axes: along (u) and across ((uz, -ux)).
  const ox = ex - (r[o] as number);
  const oz = ez - (r[o + 1] as number);
  const lu0 = ox * ux + oz * uz;
  const lv0 = ox * uz - oz * ux;
  const du = dx * ux + dz * uz;
  const dv = dx * uz - dz * ux;
  let t0 = 0;
  let t1 = 1;
  // Clipped to |u| <= hu, then |v| <= hv (Liang and Barsky's way).
  for (const [p0, d, h] of [[lu0, du, hu], [lv0, dv, hv]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p0) > h) return false;
      continue;
    }
    let a = (-h - p0) / d;
    let b = (h - p0) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  const top = s.tops[i] as number;
  return Math.min(ey + dy * t0, ey + dy * t1) < top;
}
