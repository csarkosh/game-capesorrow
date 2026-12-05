/**
 * A glade's feature mask, and the band along the foot paths: the trees shut inside `GLADE_RADIUS` and open again over `GLADE_RAMP`, ground cover shut within `GLADE_CORE` and thinned out to `GLADE_COVER_RADIUS`, loose rock thinned beside it. Pure; asked by the
 * place's mask through a door. Where the point is in no glade's reach, or in the town's, the input mask itself is returned (nothing is allocated); the glade only ever multiplies, never raises.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { beyondTown } from "../town/clearing.js";
import { GLADE_R, gladeNear } from "./cells.js";
import { PATH_D, pathNear } from "./pathMask.js";
import { GLADE_CORE, GLADE_CORE_RAMP, GLADE_COVER, GLADE_COVER_RADIUS, GLADE_LOOSE, GLADE_RADIUS, GLADE_RAMP, PATH_BAND_COVER, PATH_BAND_COVER_RAMP, PATH_BAND_TREE, PATH_BAND_TREE_RAMP } from "./tunables.js";

/** The hit's answer, one object written anew at every hit (see the note on `gladeFeatureMask`). */
const OUT: { tree: number; clutter: number; meadow: number; bare: number; loose: number } = { tree: 1, clutter: 1, meadow: 0, bare: 0, loose: 1 };

/**
 * `mask` with the glade at `(x, z)`, if there is one, laid over it, and then the band along a foot path's curve, if the point is within `PATH_REACH` of one. A hit of either returns `OUT`, one object for every hit, so a hit
 * allocates nothing (measured: 300,000 hits grew the heap 0.001 MB with no minor collection; a fresh object each hit grew it 5.5 MB with 2). That is safe because the engine reads a mask's fields at once and keeps none
 * (`vegetation.ts` `forestDensity`, `clutter.ts` `clutterDensity` and `groundCoverInto`, `beach.ts`), and where `clutterDensity` holds one across a nested `forestDensity` the nested ask is at the same point and writes the
 * same values. A caller that keeps a mask past its next ask must copy it. The input is never `OUT`: nothing hands this stage its own answer; and the fields of the input are all read into locals before `OUT` is written.
 * Both stages only multiply, so the result never exceeds the input, and a point in a glade's disc on a path has each factor applied once. A miss of both, or either beyond the town's reach, returns the input itself.
 */
export function gladeFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  let tree = mask.tree;
  let clutter = mask.clutter;
  let meadow = mask.meadow;
  const bare = mask.bare;
  let loose = mask.loose ?? 1;
  let beyond = false;
  let hit = false;
  if (gladeNear(seed, x, z) && beyondTown(seed, x, z)) {
    beyond = true;
    hit = true;
    const d = Math.sqrt(GLADE_R[2] as number);
    let t = d <= GLADE_RADIUS ? 0 : (d - GLADE_RADIUS) / GLADE_RAMP;
    if (t > 1) t = 1;
    t = t * t * t * (t * (t * 6 - 15) + 10);
    let c = d <= GLADE_COVER_RADIUS ? 0 : (d - GLADE_COVER_RADIUS) / (GLADE_RADIUS - GLADE_COVER_RADIUS);
    if (c > 1) c = 1;
    c = c * c * c * (c * (c * 6 - 15) + 10);
    let k = d <= GLADE_CORE ? 0 : (d - GLADE_CORE) / GLADE_CORE_RAMP;
    if (k > 1) k = 1;
    k = k * k * k * (k * (k * 6 - 15) + 10);
    const cover = (GLADE_COVER + (1 - GLADE_COVER) * c) * k;
    loose = loose * (GLADE_LOOSE + (1 - GLADE_LOOSE) * t);
    tree = tree * t;
    clutter = clutter * cover;
    meadow = meadow * cover;
  }
  if (pathNear(seed, x, z) && (beyond || beyondTown(seed, x, z))) {
    hit = true;
    const pd = PATH_D[0] as number;
    let u = pd <= PATH_BAND_TREE ? 0 : (pd - PATH_BAND_TREE) / PATH_BAND_TREE_RAMP;
    if (u > 1) u = 1;
    u = u * u * u * (u * (u * 6 - 15) + 10);
    let v = pd <= PATH_BAND_COVER ? 0 : (pd - PATH_BAND_COVER) / PATH_BAND_COVER_RAMP;
    if (v > 1) v = 1;
    v = v * v * v * (v * (v * 6 - 15) + 10);
    tree = tree * u;
    clutter = clutter * v;
    meadow = meadow * v;
  }
  if (!hit) return mask;
  OUT.tree = tree;
  OUT.clutter = clutter;
  OUT.meadow = meadow;
  OUT.bare = bare;
  OUT.loose = loose;
  return OUT;
}
