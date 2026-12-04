/**
 * The front street of a downtown on a river's estuary: the town's street of kind `street` that runs along the quay, landward of it, a street's width or two from the quay's line. The shops that look
 * at the water stand on its land side; its other side is the quay's (the apron, the bull rail, the water). Pure: the plan's streets and its quay, nothing else, so the props stage (which runs before the
 * rest of the plan is made), the drawing and the tests all find the same street.
 */
import { segDist } from "../geom.js";
import type { Street, TownPlan, Vec } from "../types.js";

/** How far the street's middle may stand from the quay's line, metres (a roadway, a walk, the apron and a margin). */
export const FRONT_STREET_REACH = 16;

type Streets = Pick<TownPlan, "streets" | "quay">;

/** The front street, or null where the town has none (a quay with no street along it). */
export function frontStreetOf(plan: Streets): Street | null {
  const q = plan.quay;
  const qx = q.b.x - q.a.x;
  const qz = q.b.z - q.a.z;
  const ql = Math.sqrt(qx * qx + qz * qz);
  if (!(ql > 1)) return null;
  let best: Street | null = null;
  let bestD = Infinity;
  for (const s of plan.streets) {
    if (s.kind !== "street") continue;
    const sx = s.b.x - s.a.x;
    const sz = s.b.z - s.a.z;
    const sl = Math.sqrt(sx * sx + sz * sz);
    if (!(sl > 20) || Math.abs((sx * qx + sz * qz) / (sl * ql)) < 0.98) continue;
    const mid: Vec = { x: (s.a.x + s.b.x) / 2, z: (s.a.z + s.b.z) / 2 };
    // Landward of the quay's line: the street's middle is on the side the water is not.
    if ((mid.x - q.a.x) * q.seaward.x + (mid.z - q.a.z) * q.seaward.z >= 0) continue;
    const d = segDist(mid, q.a, q.b);
    if (d <= FRONT_STREET_REACH && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Which side of a street (0 left, 1 right of its direction a to b) lies toward the water; the other is the land's. */
export function quaySideOf(street: Street, seaward: Vec): 0 | 1 {
  const nx = -(street.b.z - street.a.z);
  const nz = street.b.x - street.a.x;
  return nx * seaward.x + nz * seaward.z > 0 ? 0 : 1;
}
