/**
 * A glade's feature mask: the trees shut inside `GLADE_RADIUS` and open again over `GLADE_RAMP`, ground cover thinned out to `GLADE_COVER_RADIUS`, loose rock thinned beside it. Pure; asked by the
 * place's mask through a door. Where the point is in no glade's reach, or in the town's, the input mask itself is returned (nothing is allocated); the glade only ever multiplies, never raises.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { beyondTown } from "../town/clearing.js";
import { GLADE_R, gladeNear } from "./cells.js";
import { GLADE_COVER, GLADE_COVER_RADIUS, GLADE_LOOSE, GLADE_RADIUS, GLADE_RAMP } from "./tunables.js";

/** The hit's answer, one object written anew at every hit (see the note on `gladeFeatureMask`). */
const OUT: { tree: number; clutter: number; meadow: number; bare: number; loose: number } = { tree: 1, clutter: 1, meadow: 0, bare: 0, loose: 1 };

/**
 * `mask` with the glade at `(x, z)`, if there is one, laid over it. A hit returns `OUT`, one object for every hit, so a hit allocates nothing (measured: 300,000 hits grew the heap 0.001 MB with no minor
 * collection; a fresh object each hit grew it 5.5 MB with 2). That is safe because the engine reads a mask's fields at once and keeps none (`vegetation.ts` `forestDensity`, `clutter.ts` `clutterDensity` and
 * `groundCoverInto`, `beach.ts`), and where `clutterDensity` holds one across a nested `forestDensity` the nested ask is at the same point and writes the same values. A caller that keeps a mask past
 * its next ask must copy it. The input is never `OUT`: nothing hands this stage its own answer.
 */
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
  const loose = (mask.loose ?? 1) * (GLADE_LOOSE + (1 - GLADE_LOOSE) * t);
  OUT.tree = mask.tree * t;
  OUT.clutter = mask.clutter * cover;
  OUT.meadow = mask.meadow * cover;
  OUT.bare = mask.bare;
  OUT.loose = loose;
  return OUT;
}
