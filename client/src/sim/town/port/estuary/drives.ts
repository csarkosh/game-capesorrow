/**
 * The drives to the Coast Guard's station and the passenger depot: each stands on the cove strip seaward of the main line with the highway on the other side of it, so each has a short gravel drive of its own from the highway's edge to its yard, with a private
 * grade crossing of the main line (timber planks, a crossbuck each side, a stop line and a STOP sign on the drive). A drive is not a street: no name, no sidewalk, no junction; it joins the highway as a driveway does, by a paved apron on its edge.
 *
 * - **Where it runs.** From the highway's edge (`ROAD_BED_HALF` from its centre) straight seaward across the line (perpendicular to it) to the corridor's far side, then, where the yard stands lower than the bench the line is on (the station's does: the
 *   made ground steps down seaward of the bench), along the strip beside the corridor with a grade of at most `DRIVE_GRADE` until the yard's height, and in. The depot's yard is a lot beside the block's end, along the track; the station's is the apron before its front.
 * - **Where the land gives none.** Where the strip would stand on water or ground that is steep or not buildable, or the highway's grade line stands more than `HEADLAND` over the land at the yard (a highway on a headland: the drive would be steeper than `MAX_GRADE`), or a street is too near, the drive is not made; `notes` says why.
 * - **Heights.** The bed's height at each point (the sea 0): the highway's grade line to the end of the crossing's flat, then falling evenly over the leg to the yard's height, which the plan takes as the made ground's usual drop seaward of the bench (`STATION_DROP`, `DEPOT_DROP`: measured over the 41 worlds, 0.8 to 2.7 m for the station's yard and 0.5 to 1.1 m for the depot's); `offs` is how far each stands over the ground, for the width of its banks (the made ground grades into the bed, `driveGround.ts`).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { Frame, Poly, Vec } from "../../geom.js";
import { groundUnder, heightAt, type Land } from "../../land.js";
import { RAIL_OFFSET } from "../../rail.js";
import { roadAt } from "../../shore.js";
import type { TownSite } from "../../site.js";
import type { Drive, Street } from "../../types.js";

/** The highway's bed's half width: where the drive's apron begins. */
export const DRIVE_EDGE = 5.5;
export const DRIVE = {
  /** The gravel roadway's width, and the apron's: its depth from the highway's edge, and its half width at the edge (it narrows to the roadway's by its far end). */
  WIDTH: 4,
  APRON_DEEP: 3.6,
  APRON_FLARE: 4.2,
  /** The leg beside the corridor runs at this offset from the line's centre (the roadway's edge stays outside the corridor's `RAIL_CORRIDOR_HALF` of 5 m with a margin), and ends at most this far along the block's frame. */
  LEG_D: RAIL_OFFSET + 7.5,
  /** The corner's chamfer, metres, and the station's leg along the strip, from the corner. */
  CHAMFER: 3,
  STATION_END_IN: 4.5,
  /** How far under the bench the station's yard stands at the leg's end, and the depot's at the drive's end, metres; and the descent's length at the depot (7 percent over 0.9 m). */
  STATION_DROP: 1.7,
  DEPOT_DROP: 0.9,
  /** The apron keeps this far from the highway's bridge (its span's ends, where the pylons and parapets stand), metres. */
  BRIDGE_CLEAR: 4,
  /** A highway standing more than this over the land at the yard is on a headland: no drive (the grade would not hold). */
  HEADLAND: 12,
  /** The station's yard: its depth before the front (as `coastGuardTouch` drew it), and the depot's lot beside the block's end: its length along the track and its depth. */
  STATION_YARD_DEEP: 7.6,
  DEPOT_YARD_LONG: 10,
  DEPOT_YARD_DEEP: 8,
  DEPOT_YARD_V: 11.3,
  /** The depot's crossing is at the yard's middle, and the drive is flat to this far past the line's centre. */
  DEPOT_FLAT: 21.6 - RAIL_OFFSET,
  /** The yard and the drive keep this far from any street's edge, and the strip's ground must be buildable over this share. */
  STREET_CLEAR: 10,
  BUILDABLE: 0.6,
  SLOPE: 0.16,
} as const;

export type DriveNote = { readonly serves: "coast guard" | "depot"; readonly why: string };

function sampleGrade(site: TownSite, z: number): number {
  const g = site.grade;
  if (g === undefined) return 0;
  const f = (z - site.z0) / site.step;
  const last = g.length - 1;
  if (f <= 0) return g[0] as number;
  if (f >= last) return g[last] as number;
  const i = Math.floor(f);
  return (g[i] as number) + ((g[i + 1] as number) - (g[i] as number)) * (f - i);
}

/** Where a segment's closest approach to a point is (the distance), for the street test. */
function segDist(p: Vec, a: Vec, b: Vec): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const l2 = ex * ex + ez * ez;
  let t = l2 > 0 ? ((p.x - a.x) * ex + (p.z - a.z) * ez) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = p.x - (a.x + ex * t);
  const dz = p.z - (a.z + ez * t);
  return Math.sqrt(dx * dx + dz * dz);
}

type Geo = {
  /** The highway's centre x at z, its slope (a step in x for a step in z), and the seaward unit normal and the unit tangent along +z there. */
  hw(z: number): number;
  slope(z: number): number;
};

function geo(site: TownSite): Geo {
  return { hw: (z) => roadAt(site, z), slope: (z) => (roadAt(site, z + 4) - roadAt(site, z - 4)) / 8 };
}

/** A point `d` seaward of the highway's centre line at the z of `p0` and `t` along the line from it: used to walk a leg beside the corridor. */
function along(g: Geo, p: Vec, t: number): Vec {
  const m = g.slope(p.z);
  const s = Math.sqrt(1 + m * m);
  return { x: p.x + (m / s) * t, z: p.z + (1 / s) * t };
}

function seaward(g: Geo, p: Vec, t: number): Vec {
  const m = g.slope(p.z);
  const s = Math.sqrt(1 + m * m);
  return { x: p.x - (1 / s) * t, z: p.z + (m / s) * t };
}

/** The apron's polygon on the highway's edge at `p0` (a point on the edge): a trapezoid from the edge, wide, to the roadway's width. */
function apronAt(g: Geo, p0: Vec): Poly {
  const a = DRIVE_EDGE + 0.2;
  const mid = (d: number): Vec => seaward(g, p0, d - DRIVE_EDGE);
  const e0 = mid(a);
  const e1 = mid(a + DRIVE.APRON_DEEP);
  return [along(g, e0, -DRIVE.APRON_FLARE), along(g, e0, DRIVE.APRON_FLARE), along(g, e1, DRIVE.WIDTH / 2), along(g, e1, -DRIVE.WIDTH / 2)];
}

/** A rectangle of a strip from `a` to `b` of the roadway's width. */
export function stripRect(a: Vec, b: Vec, half: number): Poly {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const l = Math.sqrt(ex * ex + ez * ez);
  const nx = -ez / l;
  const nz = ex / l;
  return [{ x: a.x + nx * half, z: a.z + nz * half }, { x: b.x + nx * half, z: b.z + nz * half }, { x: b.x - nx * half, z: b.z - nz * half }, { x: a.x - nx * half, z: a.z - nz * half }];
}

type Plan = { readonly drive: Drive | null; readonly note: DriveNote | null };

/** Whether the apron at `z` would stand on or against the highway's bridge. */
function onBridge(site: TownSite, z: number): boolean {
  const b = site.estuary?.bridge;
  if (b === undefined) return false;
  const half = DRIVE.APRON_FLARE + DRIVE.BRIDGE_CLEAR;
  return z + half > b.zA && z - half < b.zB;
}

function tooNearStreet(streets: readonly Street[], pts: readonly Vec[]): boolean {
  for (const st of streets) {
    if (st.kind !== "street" && st.kind !== "main" && st.kind !== "avenue" && st.kind !== "route") continue;
    for (const p of pts) if (segDist(p, st.a, st.b) - st.width / 2 < DRIVE.STREET_CLEAR) return true;
  }
  return false;
}

/** The point of the main line's centre where the drive crosses (on the first leg, perpendicular to the line), and the leg's unit direction there, seaward. */
function crossingOf(g: Geo, zc: number, p0: Vec): Drive["crossing"] {
  const q = seaward(g, p0, RAIL_OFFSET - DRIVE_EDGE);
  const m = g.slope(zc);
  const s = Math.sqrt(1 + m * m);
  return { x: g.hw(q.z) - RAIL_OFFSET, z: q.z, dx: -1 / s, dz: m / s };
}

/** The station's drive: across the line 5 m before the block's start, then along the yard's outer strip. `f` is the block's frame (U along the track, V seaward), `long` its length. */
function stationDrive(site: TownSite, land: Land, streets: readonly Street[], f: Frame, long: number, block: number, id: number): Plan {
  const g = geo(site);
  const note = (why: string): Plan => ({ drive: null, note: { serves: "coast guard", why } });
  const at = (u: number, v: number): Vec => ({ x: f.o.x + f.U.x * u + f.V.x * v, z: f.o.z + f.U.z * u + f.V.z * v });
  // Across the line 5 m before the block's start and along the strip to the yard's far end, or, where the bridge stands there, 5 m past the block's end and back along it.
  const tries: readonly { readonly from: number; readonly to: number }[] = [{ from: -5, to: long - 2 }, { from: long + 5, to: 2 }];
  let why = "";
  for (const t of tries) {
    const zc = at(t.from, 0).z;
    if (onBridge(site, zc)) {
      why = "the highway's bridge stands there";
      continue;
    }
    const g0 = sampleGrade(site, zc);
    const p0: Vec = { x: g.hw(zc) - DRIVE_EDGE, z: zc };
    const pa = seaward(g, p0, DRIVE.LEG_D - DRIVE_EDGE - DRIVE.CHAMFER);
    const pc = seaward(g, p0, DRIVE.LEG_D - DRIVE_EDGE);
    // The leg ends in the yard, near its far end and `STATION_END_IN` m in from its outer edge, in the block's own frame (a block's frame is a grid bearing, a little off the highway's line).
    const end = at(t.to, -DRIVE.STATION_END_IN);
    const lx = end.x - pc.x;
    const lz = end.z - pc.z;
    const ll = Math.sqrt(lx * lx + lz * lz);
    const pb: Vec = { x: pc.x + (lx / ll) * DRIVE.CHAMFER, z: pc.z + (lz / ll) * DRIVE.CHAMFER };
    if (g0 - Math.max(0, landHeight(land, end)) > DRIVE.HEADLAND) return note("the highway stands on a headland over the yard: the drive would be too steep");
    if (tooNearStreet(streets, [p0, pa, pb, end])) {
      why = "a street of the town is too near the highway's edge there";
      continue;
    }
    // The yard: the apron before the front, as `coastGuardTouch` has drawn it, a little wider than the house.
    const yard: Poly = [at(0.5, -DRIVE.STATION_YARD_DEEP), at(long - 0.5, -DRIVE.STATION_YARD_DEEP), at(long - 0.5, 0), at(0.5, 0)];
    const pts: Vec[] = [p0, pa, pb, end];
    const heights = [g0, g0, g0, g0 - DRIVE.STATION_DROP];
    return { drive: { id, serves: "coast guard", block, points: pts.map((p, i) => ({ x: p.x, z: p.z, h: heights[i] as number })), offs: [0, 0, 0, DRIVE.STATION_DROP * 0.7], width: DRIVE.WIDTH, apron: apronAt(g, p0), yard, crossing: crossingOf(g, zc, p0) }, note: null };
  }
  return note(why);
}

/** The coast's own height at a point (the sea where off the land): for the headland test. */
function landHeight(land: Land, p: Vec): number {
  return heightAt(land, p.x, p.z);
}

/** The depot's drive: across the line square and on to the middle of its yard, a lot beside the block's start end along the track (the yard's near edge a few decimetres from the block's), `DEPOT_YARD_V` m seaward of the block's front. */
function depotDrive(site: TownSite, land: Land, streets: readonly Street[], blocks: readonly { polygon: Poly }[], f: Frame, block: number, id: number): Plan {
  const g = geo(site);
  const note = (why: string): Plan => ({ drive: null, note: { serves: "depot", why } });
  const longY = DRIVE.DEPOT_YARD_LONG;
  const hy = DRIVE.DEPOT_YARD_DEEP / 2;
  const at = (u: number, v: number): Vec => ({ x: f.o.x + f.U.x * u + f.V.x * v, z: f.o.z + f.U.z * u + f.V.z * v });
  const end = at(-longY / 2 - 0.3, DRIVE.DEPOT_YARD_V);
  // The drive runs square to the line, which is skewed to the north by the highway's slope there: it starts `drift` m south of the yard's middle so that it arrives at it.
  const slopeEnd = g.slope(end.z);
  const drift = (slopeEnd / Math.sqrt(1 + slopeEnd * slopeEnd)) * (g.hw(end.z) - end.x - DRIVE_EDGE);
  const zc = end.z - drift;
  const g0 = sampleGrade(site, zc);
  const p0: Vec = { x: g.hw(zc) - DRIVE_EDGE, z: zc };
  const flatEnd = seaward(g, p0, RAIL_OFFSET - DRIVE_EDGE + DRIVE.DEPOT_FLAT);
  if (onBridge(site, zc)) return note("the highway's bridge stands there");
  if (g0 - Math.max(0, landHeight(land, end)) > DRIVE.HEADLAND) return note("the highway stands on a headland over the yard: the drive would be too steep");
  const yard: Poly = [at(-longY - 0.3, DRIVE.DEPOT_YARD_V - hy), at(-0.3, DRIVE.DEPOT_YARD_V - hy), at(-0.3, DRIVE.DEPOT_YARD_V + hy), at(-longY - 0.3, DRIVE.DEPOT_YARD_V + hy)];
  const gu = groundUnder(land, yard);
  if (gu.share < DRIVE.BUILDABLE || gu.slope > DRIVE.SLOPE) return note("the yard's ground is steep or not buildable");
  for (let k = 0; k < blocks.length; k++) {
    if (k === block) continue;
    const poly = (blocks[k] as { polygon: Poly }).polygon;
    for (let i = 0; i < poly.length; i++) for (const p of yard) if (segDist(p, poly[i] as Vec, poly[(i + 1) % poly.length] as Vec) < 1) return note("the yard would stand in another block");
  }
  if (tooNearStreet(streets, [p0, end, ...yard])) return note("a street of the town is too near");
  const pts: Vec[] = [p0, flatEnd, end];
  const heights = [g0, g0, g0 - DRIVE.DEPOT_DROP];
  return { drive: { id, serves: "depot", block, points: pts.map((p, i) => ({ x: p.x, z: p.z, h: heights[i] as number })), offs: [0, 0, DRIVE.DEPOT_DROP * 0.7], width: DRIVE.WIDTH, apron: apronAt(g, p0), yard, crossing: crossingOf(g, zc, p0) }, note: null };
}

/** The drives of the town's station and depot, and why a block has none. */
export function planDrives(site: TownSite, land: Land, streets: readonly Street[], blocks: readonly { polygon: Poly }[], guard: { block: number; frame: Frame; long: number } | null, depot: { block: number; frame: Frame } | null): { drives: Drive[]; notes: DriveNote[] } {
  const drives: Drive[] = [];
  const notes: DriveNote[] = [];
  const take = (p: Plan): void => {
    if (p.drive !== null) drives.push(p.drive);
    if (p.note !== null) notes.push(p.note);
  };
  if (guard !== null) take(stationDrive(site, land, streets, guard.frame, guard.long, guard.block, drives.length));
  if (depot !== null) take(depotDrive(site, land, streets, blocks, depot.frame, depot.block, drives.length));
  return { drives, notes };
}

/** The strip of a drive as one rectangle for each stretch of its centre line (convex pieces, from the highway's edge to the yard). */
export function drivePieces(d: Drive): Poly[] {
  const out: Poly[] = [];
  for (let i = 0; i + 1 < d.points.length; i++) out.push(stripRect(d.points[i] as Vec, d.points[i + 1] as Vec, d.width / 2));
  return out;
}
