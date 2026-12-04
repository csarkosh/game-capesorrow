/**
 * The beach park drawn (`sim/town/port/props/park.ts` makes the record): a mown lawn over the site (the moss layer tinted green, lying a few centimetres over the engine's grass and sand, which the lawn hides), a gravel path from the
 * highway side to the beach, a small gravel lot where the record has one, a low sign by the path's head and the picnic tables (a slab of boards on trestle legs with a bench of boards each side). The benches by the path's end are the
 * props' (`furniture`). The lawn, path and lot are flat grounds in the town's flat layer, the sign and the tables are standing boxes. Pure; no random call (what varies comes from `hash01`).
 */
import type { Park, Vec } from "../../sim/town/types.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { withMat } from "./materials.js";
import { hash01, scaled, type Rgb } from "./meshBuilder.js";
import { GRAVEL } from "./palette.js";
import { Surface, type P2 } from "./surface.js";
import type { Sink, TownGround } from "./townTypes.js";

/** The lifts over the ground of the lawn, the path and the lot, metres (the path and the lot over the lawn by more than the depth buffer's rule). */
export const LAWN_LIFT = 0.03;
export const PATH_LIFT = 0.055;
const LAWN: Rgb = [0.16, 0.3, 0.09];
const BOARDS: Rgb = [0.3, 0.22, 0.14];
const POST: Rgb = [0.2, 0.15, 0.1];
const SIGN_GREEN: Rgb = [0.05, 0.28, 0.17];

export function parkGeometry(g: TownGround, flat: Sink, solid: Sink): void {
  const parks = g.plan.props.parks;
  if (parks.length === 0) return;
  const surf = new Surface(g, flat);
  const A = g.anchor;
  const W = (p: Vec): P2 => [A.x + p.x, A.z + p.z];
  parks.forEach((park: Park, pi) => {
    const lawnOver: Over = { layer: "moss", tint: [0.55, 0.78, 0.4], wear: 0.04, rank: RANK.base };
    surf.flat(park.lawn.map(W), LAWN_LIFT, LAWN, lawnOver);
    // The path: strips of its polyline, each a quad of the path's width.
    const pathOver: Over = { layer: "gravel", tint: [1.05, 1, 0.9], wear: 0.2, rank: RANK.mark };
    for (let i = 0; i + 1 < park.path.length; i++) {
      const a = W(park.path[i] as Vec);
      const b = W(park.path[i + 1] as Vec);
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.sqrt(dx * dx + dz * dz) || 1;
      const nx = (-dz / len) * (park.pathWidth / 2);
      const nz = (dx / len) * (park.pathWidth / 2);
      surf.flat([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], PATH_LIFT, GRAVEL, pathOver);
    }
    if (park.lot !== null) surf.flat(park.lot.map(W), PATH_LIFT, GRAVEL, { layer: "gravel", tint: [0.95, 0.92, 0.85], wear: 0.3, rank: RANK.mark });
    // The sign: two posts and a board over a low sill, facing the highway (+x).
    const s = park.sign;
    const m = solid(A.x + s.x, A.z + s.z);
    const sx = A.x + s.x;
    const sz = A.z + s.z;
    const y0 = g.heightAt(sx, sz);
    withMat("wood", () => {
      for (const k of [-0.7, 0.7]) m.box(sx, sz + k, y0 - 0.1, s.hx, s.hz, 0.08, 0.08, 1.1, POST, POST);
    });
    withMat("painted", () => m.box(sx, sz, y0 + 0.55, s.hx, s.hz, 0.04, 0.8, 0.5, SIGN_GREEN, SIGN_GREEN));
    // A pale cap along the board's top (its own height, over the posts' tops, proud of the board by 1.5 cm).
    withMat("painted", () => m.box(sx, sz, y0 + 1.05, s.hx, s.hz, 0.12, 0.86, 0.05, [0.8, 0.8, 0.76], [0.8, 0.8, 0.76]));
    // The benches by the path's end: a seat of boards on two legs and a back, looking out to sea (the box's own axis is along its length).
    park.benches.forEach((bn, bi) => {
      const x = A.x + bn.x;
      const z = A.z + bn.z;
      const mb = solid(x, z);
      const gy = g.heightAt(x, z);
      const c = scaled(BOARDS, 0.9 + 0.2 * hash01(pi * 17 + bi, 11));
      withMat("wood", () => {
        mb.box(x, z, gy + 0.43, bn.hx, bn.hz, 0.2, 0.85, 0.05, c, scaled(c, 1.1));
        mb.box(x - 0.22, z, gy + 0.62, bn.hx, bn.hz, 0.03, 0.85, 0.4, c, scaled(c, 1.05));
        for (const end of [-1, 1]) mb.box(x, z + end * 0.65, gy, 1, 0, 0.2, 0.04, 0.43, scaled(c, 0.8), scaled(c, 0.8));
      });
    });
    // The picnic tables.
    park.tables.forEach((t, ti) => {
      const x = A.x + t.x;
      const z = A.z + t.z;
      const mt = solid(x, z);
      const gy = g.heightAt(x, z);
      const tone = 0.85 + 0.3 * hash01(pi * 31 + ti, 7);
      const c = scaled(BOARDS, tone);
      // t.hx, t.hz is the table's long axis; across it (-hz, hx).
      const ax = -t.hz;
      const az = t.hx;
      withMat("wood", () => {
        mt.box(x, z, gy + 0.72, t.hx, t.hz, 1.2, 0.4, 0.05, c, scaled(c, 1.1));
        for (const side of [-1, 1]) {
          const bx = x + ax * side * 0.72;
          const bz = z + az * side * 0.72;
          mt.box(bx, bz, gy + 0.43, t.hx, t.hz, 1.2, 0.14, 0.05, c, scaled(c, 1.1));
        }
        for (const end of [-1, 1]) {
          const lx = x + t.hx * end * 0.85;
          const lz = z + t.hz * end * 0.85;
          mt.box(lx, lz, gy, ax, az, 0.78, 0.04, 0.72, scaled(c, 0.8), scaled(c, 0.8));
        }
      });
    });
  });
}
