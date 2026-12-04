/**
 * What the ground tests share on a coast with a river at its cove: the ground the engine hands the place (the coast with the valley laid over it), whether the estuary's windows leave the
 * plane whole at a point, and whether the engine's road inland (its own last stage) is near one.
 */
import { coastGround, inlandRoadAt, roadFrameAt, valleyGroundOver } from "@csarkosh/engine/sim/olympic";
import type { TerrainSample } from "@csarkosh/engine/sim/terrain";
import { ESTUARY_WINDOW, estuaryGroundOf, estuaryWindowInto } from "../../src/sim/town/estuaryGround.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** The ground the engine hands the place at a world point (the coast's with the valley's laid over it, the base of the place's `shapeD`), with the road's frame it was made in. */
export function coast(seed: number, x: number, z: number): { u: number; uDz: number; ground: TerrainSample } {
  const c = coastGround(seed, x, z);
  return { u: c.u, uDz: c.uDz, ground: valleyGroundOver(seed, x, z, c.u, c.uDz, c.ground) };
}

/** Whether the estuary's windows leave the plane whole at a world point (the floor window 0 and the dry window 1): where the plane is the made ground's own and not the valley's. */
export function planeWhole(seed: number, x: number, z: number): boolean {
  const site = siteFor(seed);
  const g = estuaryGroundOf(site);
  if (g === null) return true;
  const f = roadFrameAt(seed, x, z);
  estuaryWindowInto(g, x - site.anchor.x, z - site.anchor.z, f.u, f.uDz);
  return ESTUARY_WINDOW.v === 1;
}

/** Whether the engine's road inland, laid over the made ground as the last stage, is near a world point. */
export function nearInlandRoad(seed: number, x: number, z: number): boolean {
  const r = inlandRoadAt(seed, 0, x);
  return r !== null && Math.abs(z - r.centreZ) < 70;
}
