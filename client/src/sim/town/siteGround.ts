/**
 * The ground a site is read from: the engine's natural ground of the coast with its valleys (`valleyGroundAt`: the coast, the
 * valley's banks, floor and estuary, and the junction pad), without the town's own made ground and without the highway's or the
 * road inland's corridors. Where the registered place has no valleys it is the coast's own ground, so the site reads the same either way.
 */
import { valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import type { TerrainSample } from "@csarkosh/engine/sim/terrain";

/** The site's ground at a world point: height and exact slopes. A fresh record each time. */
export function siteGround(worldSeed: number, x: number, z: number): TerrainSample {
  return valleyGroundAt(worldSeed, x, z);
}
