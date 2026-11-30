/**
 * The highway's corridor laid over the ground at the railroad's line: the engine's own (`roadCorridorOverD`, which takes away the corridor's fill under a river's bridge), kept
 * behind one name so that a test can lay the sea at the line by hand (`test/townRail/noRailArray.test.ts`).
 */
import { roadCorridorOverD } from "@csarkosh/engine/sim/olympic";

/** `ground` at `z` (in the road's frame `u`, `uDz`) with the highway's corridor cut through it. */
export function corridorOverGround(seed: number, z: number, u: number, uDz: number, ground: { h: number; dx: number; dz: number }): { h: number; dx: number; dz: number } {
  return roadCorridorOverD(seed, z, u, uDz, ground);
}
