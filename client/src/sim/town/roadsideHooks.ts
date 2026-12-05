/**
 * What the place asks of the highway's stops (`sim/roadside/`), through a door the stops open: the town's folder reads nothing of the stops' code (the stops read the town: the layering is
 * `test/town/banned.test.ts`'s), so `place.ts` asks a registry, and the stops register themselves with it (`sim/roadside/hooks.ts`, which `coast.ts` runs on every thread that builds a world, before the coast is registered).
 * A thread that did not register them has no stop in its ground, mask or paving: the town's own tests, which import the place and not the coast, are as they were.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import type { Steps } from "./steps/field.js";

export type RoadsideHooks = {
  /** A pull-off's pad laid over the staged ground (`groundStop.ts`, `padGroundInto`): answers whether it changed it, and leaves the answer in `groundR` (height, then the partials in x and z). */
  readonly ground: (seed: number, z: number, u: number, uDz: number, sh: number, sdx: number, sdz: number) => boolean;
  readonly groundR: Float64Array;
  /** The engine's cliff bands' keep over a gas station's far side (`groundStop.ts`, `stopKeepD`): a record read at once, or null where the town's keep stands. */
  readonly keep: (seed: number, u: number, uDz: number, z: number) => { readonly v: number; readonly dx: number; readonly dz: number } | null;
  /** The feature mask with the pad and drive shut in it. */
  readonly mask: (seed: number, x: number, z: number, mask: FeatureMask) => FeatureMask;
  /** Metres to a pull-off's flat, nothing or less on it, `Infinity` where none is near. */
  readonly paved: (seed: number, x: number, z: number) => number;
  /** The engine's `prepare`, `install` and `isPrepared` for the world's table. */
  readonly prepare: (seed: number) => unknown;
  readonly install: (seed: number, prepared: unknown) => boolean;
  readonly isPrepared: (seed: number) => boolean;
  /** The steps of a beach access's way down and its shed near a point of the world (`wayStops.ts`), or null where this thread holds no table or none is near: the walked ground's (`steps/field.ts`), the stand and its handrails. */
  readonly stepsNear: (seed: number, x: number, z: number) => Steps | null;
};

let hooks: RoadsideHooks | null = null;

/** The stops' hooks, or null where this thread did not register them. */
export function roadsideHooks(): RoadsideHooks | null {
  return hooks;
}

/** Registers the stops' hooks (once a thread, before the coast is registered). */
export function setRoadsideHooks(h: RoadsideHooks | null): void {
  hooks = h;
}
