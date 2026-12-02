/** The ground a person on foot walks on: the world's, which the car drives on (`walkGround`), with the town's steps laid over it (`town/steps/field.ts`). */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { walkGround } from "./car/start.js";
import { withSteps } from "./town/steps/field.js";

export function footGround(seed: number): GroundField {
  return withSteps(walkGround(seed), seed);
}
