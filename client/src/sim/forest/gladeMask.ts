/**
 * A glade's feature mask: the trees shut inside `GLADE_RADIUS` and open again over `GLADE_RAMP`, ground cover thinned out to `GLADE_COVER_RADIUS`, loose rock thinned beside it. Pure; asked by the
 * place's mask through a door. Where the point is in no glade's reach, or in the town's, the input mask itself is returned (nothing is allocated); the glade only ever multiplies, never raises.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { beyondTown } from "../town/clearing.js";
import { GLADE_R, gladeNear } from "./cells.js";
import { GLADE_COVER, GLADE_COVER_RADIUS, GLADE_LOOSE, GLADE_RADIUS, GLADE_RAMP } from "./tunables.js";

/** `mask` with the glade at `(x, z)`, if there is one, laid over it. */
export function gladeFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  if (!gladeNear(seed, x, z) || !beyondTown(seed, x, z)) return mask;
  const d = Math.sqrt(GLADE_R[2] as number);
  let t = d <= GLADE_RADIUS ? 0 : (d - GLADE_RADIUS) / GLADE_RAMP;
  if (t > 1) t = 1;
  t = t * t * t * (t * (t * 6 - 15) + 10);
  let c = d <= GLADE_COVER_RADIUS ? 0 : (d - GLADE_COVER_RADIUS) / (GLADE_RADIUS - GLADE_COVER_RADIUS);
  if (c > 1) c = 1;
  c = c * c * c * (c * (c * 6 - 15) + 10);
  const cover = GLADE_COVER + (1 - GLADE_COVER) * c;
  return { tree: mask.tree * t, clutter: mask.clutter * cover, meadow: mask.meadow * cover, bare: mask.bare, loose: (mask.loose ?? 1) * (GLADE_LOOSE + (1 - GLADE_LOOSE) * t) };
}
