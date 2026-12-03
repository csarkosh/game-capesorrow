/**
 * The beach park, where the plan keeps its site (`harbour.sites`, use "beach park": the south cove strip's, beside the depot): a lawn over the site, a gravel path from the highway side to the beach with a low sign at its
 * head, a small gravel lot off the highway where the site has room, three picnic tables on the lawn and two benches by the path's end looking out to sea. The park is a record (`Park`) the drawing reads, and its tables and
 * benches are boxes in the props' solids (`put`: clear of everything already placed, held out of as a bench is). Everything is arithmetic on the site's rectangle and a stream of its own; nothing here moves any other
 * category's draws.
 */
import { next } from "../../rng.js";
import type { Park, Vec } from "../../types.js";
import { boxAt } from "./boxes.js";
import { sub, type Context } from "./context.js";
import { put, type Out } from "./out.js";

const TAG = 0x7061726b;

/** Every authored number of the park, metres. */
export const PARK = {
  /** The lawn is the site's rectangle less this on every side. */
  INSET: 1.5,
  /** The path's width, and how far along the site's length (z) its landward end is from the middle, at most. */
  PATH_WIDTH: 1.6,
  PATH_BEND: 5,
  /** The lot: its size (along x and along z), the least site the lot is made on (x, z), and the lot's keep from the lawn's edge. */
  LOT_X: 11,
  LOT_Z: 17,
  LOT_LEAST_X: 36,
  LOT_LEAST_Z: 30,
  /** A picnic table's box: along its heading and across, and the keep from the path's line. */
  TABLE_LENGTH: 2.4,
  TABLE_WIDTH: 1.9,
  TABLE_KEEP: 4,
  /** A bench's length and width (the street bench's). */
  BENCH: [1.7, 0.6] as readonly [number, number],
} as const;

/** The park of a plan, put down into `out` (its tables and benches), or none where the plan has no beach park site. */
export function planPark(ctx: Context, out: Out): Park[] {
  const mark = ctx.plan.harbour.sites.find((s) => s.use === "beach park");
  if (mark === undefined) return [];
  const rng = sub(ctx.seed0, TAG, 0);
  const I = PARK.INSET;
  const x0 = mark.x0 + I;
  const x1 = mark.x1 - I;
  const z0 = mark.z0 + I;
  const z1 = mark.z1 - I;
  if (!(x1 - x0 > 6) || !(z1 - z0 > 6)) return [];
  const lawn: Vec[] = [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];
  // The path: from the landward edge (+x, toward the highway) to the seaward, a little bent, through the middle of the site's length.
  const zm = (z0 + z1) / 2 + (next(rng) - 0.5) * 2 * PARK.PATH_BEND;
  const bend = (next(rng) - 0.5) * 6;
  const path: Vec[] = [{ x: x1, z: zm }, { x: x1 - (x1 - x0) * 0.5, z: zm + bend }, { x: x0, z: zm }];
  // The lot off the highway: at the landward end, on the side of the path with the room, where the site is wide and long enough.
  let lot: Vec[] | null = null;
  if (x1 - x0 >= PARK.LOT_LEAST_X && z1 - z0 >= PARK.LOT_LEAST_Z) {
    const below = zm - z0 >= z1 - zm;
    const za = below ? z0 + 1 : z1 - 1 - PARK.LOT_Z;
    lot = [{ x: x1 - PARK.LOT_X, z: za }, { x: x1, z: za }, { x: x1, z: za + PARK.LOT_Z }, { x: x1 - PARK.LOT_X, z: za + PARK.LOT_Z }];
  }
  // The low sign at the path's head, beside it, facing the highway.
  const sign = { x: x1 - 2.5, z: zm + (next(rng) < 0.5 ? -2 : 2), hx: 1, hz: 0 };
  // The picnic tables: on the lawn off the path (and out of the lot), spread along the site, each heading along z or x.
  const tables: { x: number; z: number; hx: number; hz: number }[] = [];
  for (let k = 0; k < 3; k++) {
    for (let tries = 0; tries < 12; tries++) {
      const x = x0 + 4 + (x1 - x0 - 8) * (0.2 + 0.6 * ((k + next(rng) * 0.6) / 3));
      const z = z0 + 3 + (z1 - z0 - 6) * next(rng);
      if (Math.abs(z - zm) < PARK.TABLE_KEEP + PARK.TABLE_WIDTH / 2) continue;
      if (lot !== null && x > lot[0]!.x - 3 && z > lot[0]!.z - 3 && z < lot[2]!.z + 3) continue;
      const hx = next(rng) < 0.5 ? 1 : 0;
      const hz = 1 - hx;
      if (put(ctx, out, boxAt(x, z, hx, hz, PARK.TABLE_LENGTH, PARK.TABLE_WIDTH), "furniture", { margin: 0.6 })) {
        tables.push({ x, z, hx, hz });
        break;
      }
    }
  }
  // The benches: by the path's seaward end, one each side of it, looking out to sea (-x): a bench's heading is along its length, so across the line of sight. They are the park's own, not the street's furniture: no one of the town sits on them.
  const benches: { x: number; z: number; hx: number; hz: number }[] = [];
  for (const side of [-1, 1]) {
    const x = x0 + 3.5 + next(rng) * 2;
    const z = zm + side * 3.2;
    if (put(ctx, out, boxAt(x, z, 0, 1, PARK.BENCH[0], PARK.BENCH[1]), "furniture", { margin: 0.25 })) benches.push({ x, z, hx: 0, hz: 1 });
  }
  return [{ lawn, path, pathWidth: PARK.PATH_WIDTH, lot, sign, tables, benches }];
}
