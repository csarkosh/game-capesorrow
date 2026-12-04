/**
 * The road inland, as the town and the streamed cells share it (`game/town/inlandRoadCells.ts`).
 *
 * The plan lays the engine's road as a chain of short `route` segments from the coast highway's bridge end to past the last block. The town draws the segments where it must: where shops
 * front it (they have a sidewalk, `walk` > 0) and where a street meets it (a junction's pavement, its marks and signs are the town's). Every other segment is the road as the highway is, a
 * long run of paving with its wear and nothing beside it, and is drawn by the streamed cells instead (the town's batches hold none of it); the cells go on past the plan's last segment as far
 * as the engine's road goes. A segment is the cells' where it has no sidewalk and no junction stands within `INLAND_KEEP` m of it.
 *
 * Simulation code: `+ - * /`, `min`, `max`, `sqrt`, `abs` only.
 */
import type { TownPlan } from "./types.js";

/** A junction keeps a segment the town's where the segment lies within the junction's reach along the road (the longest mouth of its legs on the road inland) and this much more, metres. */
export const INLAND_KEEP = 3;

const STREAMED = new WeakMap<TownPlan, readonly boolean[]>();

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - (ax + t * dx);
  const ez = pz - (az + t * dz);
  return Math.sqrt(ex * ex + ez * ez);
}

/** For each street id of the plan, whether it is a segment of the road inland that the streamed cells draw (and the town's batches do not). */
export function streamedRouteOf(plan: TownPlan): readonly boolean[] {
  const hit = STREAMED.get(plan);
  if (hit !== undefined) return hit;
  const out: boolean[] = [];
  for (const st of plan.streets) {
    while (out.length <= st.id) out.push(false);
    if (st.kind !== "route" || st.walk > 0) continue;
    let kept = false;
    for (const j of plan.junctions) {
      let reach = 0;
      for (const l of j.legs) if (l.kind === "route" && l.mouth > reach) reach = l.mouth;
      for (const l of j.closed) if (l.kind === "route" && l.mouth > reach) reach = l.mouth;
      if (j.streets.includes(st.id) || (reach > 0 && segDist(j.x, j.z, st.a.x, st.a.z, st.b.x, st.b.z) <= reach + INLAND_KEEP)) {
        kept = true;
        break;
      }
    }
    out[st.id] = !kept;
  }
  STREAMED.set(plan, out);
  return out;
}
