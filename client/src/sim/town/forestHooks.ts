/**
 * What the place asks of the forest's glades (`sim/forest/`), through a door they open, as the stops'
 * (`roadsideHooks.ts`): the town's folder reads nothing of the forest's code, so `place.ts` asks a registry, and the forest registers itself
 * with it (`sim/forest/hooks.ts`, which `coast.ts` runs on every thread that builds a world). A thread that did not register it has no glade in its mask.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";

export type ForestHooks = {
  /** The feature mask with a glade's clearing laid over it (returns the input itself where none is near). */
  readonly mask: (seed: number, x: number, z: number, mask: FeatureMask) => FeatureMask;
};

let hooks: ForestHooks | null = null;

/** The forest's hooks, or null where this thread did not register them. */
export function forestHooks(): ForestHooks | null {
  return hooks;
}

/** Registers the forest's hooks (once a thread, before the coast is registered). */
export function setForestHooks(h: ForestHooks | null): void {
  hooks = h;
}
