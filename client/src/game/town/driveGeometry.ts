/**
 * The drives to the Coast Guard's station and the passenger depot drawn (`sim/town/port/estuary/drives.ts` plans them): a yard of gravel, the drive's strip of gravel from the highway's apron across the main line's bench (the crossing itself, with its timber
 * planks, crossbucks and stop lines, is the railroad's, `railGeometry.ts`, laid from the plan's crossing) to the yard, and on the highway's edge the paved apron the drive joins the road by, as a driveway does. All flat grounds in the town's flat layer, laid on the made
 * ground the drive's bed has been graded into (`driveGround.ts`), each over the one before by more than the depth buffer's rule: the yard 3 cm, the strip 4.5 cm, the apron 3.5 cm (the apron and the strip share no ground: the strip begins where the apron ends).
 */
import type { Drive, Vec } from "../../sim/town/types.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { GRAVEL, YARD_ASPHALT } from "./palette.js";
import { Surface, type P2 } from "./surface.js";
import type { Sink, TownGround } from "./townTypes.js";

export const YARD_LIFT = 0.03;
export const DRIVE_LIFT = 0.045;
export const APRON_LIFT = 0.035;

/** A rectangle of the roadway's width from `a` to `b` (world points). */
function strip(a: P2, b: P2, half: number): P2[] {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const l = Math.sqrt(ex * ex + ez * ez) || 1;
  const nx = (-ez / l) * half;
  const nz = (ex / l) * half;
  return [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
}

/** The cells a quad (corners in order round it) is laid in, about `STEP` m on a side, by bilinear steps between its edges: the surface lies over the ground at each corner of a cell, so a long cell would stand over a bump in the ground it spans. */
export const STEP = 2.5;
export function cells(q: readonly P2[], step: number = STEP): P2[][] {
  const [a, b, c, d] = q as [P2, P2, P2, P2];
  const nu = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  const nv = Math.max(1, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1]) / step));
  const at = (u: number, v: number): P2 => {
    const lo: P2 = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    const hi: P2 = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
    return [lo[0] + (hi[0] - lo[0]) * v, lo[1] + (hi[1] - lo[1]) * v];
  };
  const out: P2[][] = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) out.push([at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)]);
  return out;
}

export function driveGeometry(g: TownGround, flat: Sink): void {
  const drives = g.plan.rail.drives;
  if (drives.length === 0) return;
  const surf = new Surface(g, flat);
  const A = g.anchor;
  const W = (p: Vec): P2 => [A.x + p.x, A.z + p.z];
  drives.forEach((d: Drive) => {
    const yardOver: Over = { layer: "gravel", tint: [1.0, 0.96, 0.88], wear: 0.25, rank: RANK.base };
    for (const c of cells(d.yard.map(W))) surf.flat(c, YARD_LIFT, GRAVEL, yardOver);
    const driveOver: Over = { layer: "gravel", tint: [1.05, 1.0, 0.92], wear: 0.3, rank: RANK.mark };
    // The strip begins where the apron ends (the middle of the apron's far edge).
    const e0 = d.apron[2] as Vec;
    const e1 = d.apron[3] as Vec;
    const start: Vec = { x: (e0.x + e1.x) / 2, z: (e0.z + e1.z) / 2 };
    const pts: Vec[] = [start, ...d.points.slice(1)];
    for (let i = 0; i + 1 < pts.length; i++) for (const c of cells(strip(W(pts[i] as Vec), W(pts[i + 1] as Vec), d.width / 2))) surf.flat(c, DRIVE_LIFT, GRAVEL, driveOver);
    for (const c of cells(d.apron.map(W), 1.8)) surf.flat(c, APRON_LIFT, YARD_ASPHALT, { layer: "asphalt", tint: [1.1, 1.08, 1.05], wear: 0.35, wearKind: "grime", rank: RANK.mark });
  });
}
