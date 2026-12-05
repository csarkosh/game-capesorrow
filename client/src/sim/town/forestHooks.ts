/**
 * What the place asks of the forest's glades (`sim/forest/`), through a door they open, as the stops'
 * (`roadsideHooks.ts`): the town's folder reads nothing of the forest's code, so `place.ts` asks a registry, and the forest registers itself
 * with it (`sim/forest/hooks.ts`, which `coast.ts` runs on every thread that builds a world). A thread that did not register it has no glade in its mask.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import type { Steps } from "./steps/field.js";

export type ForestHooks = {
  /** The feature mask with a glade's clearing laid over it (returns the input itself where none is near). */
  readonly mask: (seed: number, x: number, z: number, mask: FeatureMask) => FeatureMask;
  /** The steps of the cabin near a point of the world (`sim/forest/cabinSteps.ts`): its floor, porch and plank steps as stands and its walls and posts as bars; null where no cabin is near. The walked ground's (`steps/field.ts`). */
  readonly stepsNear: (seed: number, x: number, z: number) => Steps | null;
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
