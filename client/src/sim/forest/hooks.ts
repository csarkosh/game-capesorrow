/**
 * Hands the place the forest's hooks (`sim/town/forestHooks.ts`): the glade's feature mask. Run by `coast.ts` on every thread that builds a world,
 * so that the main thread and each world worker lay the same ground.
 */
import { setForestHooks } from "../town/forestHooks.js";
import { forestStepsNear } from "./cabinSteps.js";
import { gladeFeatureMask } from "./gladeMask.js";

export function registerForestHooks(): void {
  setForestHooks({ mask: gladeFeatureMask, stepsNear: forestStepsNear });
}
