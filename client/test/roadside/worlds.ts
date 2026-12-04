/**
 * Shared by the roadside tests: the 41 worlds the project's determinism tests use (`estuaryZones.ts`'s `ALL_SEEDS`: the played seed, the 40 test seeds and the map sheet's one more) and
 * each one's walk made once for the file that asks, with its table at the default cut and the town's reach the walk kept clear of.
 */
import "../../src/terrain.js";
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { buildStops, type Candidates, type StopStats, type StopTable } from "../../src/sim/roadside/stops.js";
import { walkWorld, type Drafts } from "../../src/sim/roadside/walk.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

export const WORLDS: readonly number[] = ALL_SEEDS;

export type Walked = { seed: number; drafts: Drafts; table: StopTable; stats: StopStats; candidates: Candidates; reachZ: readonly [number, number] };

const CACHE = new Map<number, Walked>();

/** A world's walk, its table at the default cut, made once. */
export function walked(seed: number): Walked {
  let w = CACHE.get(seed);
  if (w === undefined) {
    const drafts = walkWorld(seed);
    const { table, stats, candidates } = buildStops(drafts);
    const reach = townReachOf(planFor(seed));
    w = { seed, drafts, table, stats, candidates, reachZ: [COVE_Z + reach.z0, COVE_Z + reach.z1] };
    CACHE.set(seed, w);
  }
  return w;
}
