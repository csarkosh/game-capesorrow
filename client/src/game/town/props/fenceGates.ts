/**
 * Which gates the town draws, as the screen's own list: a gate hangs in the gap a fence's plan leaves, but two lots' fences along one lot line each hang one in the same gap and
 * one is drawn, and a gate at a building's wall is not drawn at all (`fenceDrawn`). The simulation knows none of this (a gate is no knockable and stops no car), so the
 * leaves are found here by the same tests in the same order, over the plan's fences, and `fenceGeometry` can report the ones it draws for a test to hold the two lists together.
 */
import { bearingU, bearingV } from "../../../sim/town/bearings.js";
import type { TownPlan } from "../../../sim/town/types.js";
import { gateLeafOf, postTaken, type AtWall, type GateLeaf, type PostBook } from "./fenceGeometry.js";

/** Where a building's walls and floor are (its oriented rectangle, a hand wider): a fence along a wall lies in the wall's plane. */
export function wallTest(plan: TownPlan, anchor: { readonly x: number; readonly z: number }): AtWall {
  const rects = plan.buildings.filter((b) => b.kind !== "pier").map((b) => {
    const u = bearingU(b.bearing);
    const v = bearingV(b.bearing);
    return { x: anchor.x + b.centre.x, z: anchor.z + b.centre.z, ux: u.x, uz: u.z, vx: v.x, vz: v.z, hu: b.halfAlong + 0.15, hv: b.halfAcross + 0.15, r: Math.max(b.halfAlong, b.halfAcross) * 1.5 + 1 };
  });
  return (x, z) => rects.some((r) => {
    const dx = x - r.x;
    const dz = z - r.z;
    if (dx * dx + dz * dz > r.r * r.r) return false;
    return Math.abs(dx * r.ux + dz * r.uz) <= r.hu && Math.abs(dx * r.vx + dz * r.vz) <= r.hv;
  });
}

/** The gate leaves the town draws, in the plan's order of fences: the conditions of `fenceGeometry` and `fenceDrawn`, in their order, over a book of gates alone. */
export function drawnGates(plan: TownPlan, anchor: { readonly x: number; readonly z: number }): GateLeaf[] {
  const atWall = wallTest(plan, anchor);
  const book: PostBook = new Map();
  const out: GateLeaf[] = [];
  for (const f of plan.props.fences) {
    const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
    if (len < 0.5 || f.gate === null) continue;
    const ax = anchor.x + f.ax;
    const az = anchor.z + f.az;
    const dx = (f.bx - f.ax) / len;
    const dz = (f.bz - f.az) / len;
    if (atWall(ax + dx * f.gate.at, az + dz * f.gate.at) || postTaken(book, ax + dx * f.gate.at, az + dz * f.gate.at, "gate")) continue;
    out.push(gateLeafOf(f, anchor.x, anchor.z));
  }
  return out;
}
