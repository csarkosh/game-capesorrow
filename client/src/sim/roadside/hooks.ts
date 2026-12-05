/**
 * Hands the place the stops' hooks (`sim/town/roadsideHooks.ts`): the pull-off's ground stage, mask and paved ground and the table's prepare, install and isPrepared. Run by `coast.ts` on every thread that builds a world,
 * so that the main thread and each world worker lay the same ground.
 */
import { setRoadsideHooks } from "../town/roadsideHooks.js";
import { PAD_GROUND_R, padFeatureMask, padGroundInto, padPavedDistance, stopKeepD } from "./groundStop.js";
import { installStops, prepareHeld, stopsPrepared } from "./prepare.js";
import { stopStepsNear } from "./wayStops.js";

export function registerRoadsideHooks(): void {
  setRoadsideHooks({
    ground: padGroundInto,
    groundR: PAD_GROUND_R,
    keep: stopKeepD,
    mask: padFeatureMask,
    paved: padPavedDistance,
    prepare: prepareHeld,
    install: installStops,
    isPrepared: stopsPrepared,
    stepsNear: stopStepsNear,
  });
}
