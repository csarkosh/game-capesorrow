/**
 * Whether a scene holds the car the local player drives: its record stands as it is, its speed included, while nothing of it may go on
 * (`../driveIn/driveWorld.ts`, `holdCar`). What is drawn and heard from a car's speed reads this: the wheels, the body's springs and the
 * cameras that follow the car are stepped by no time once the drawn car stands, and the car is silent (`side.ts`). It is the page's own, set
 * by the scene each frame it holds, as `SWAY_INPUT.paused` is for the arms.
 */
export const CAR_HELD = { on: false };

/** The seconds to step what follows a drawn car by: none while the car is held and stood still since the last frame, else the frame's own. */
export function heldStep(dt: number, stood: boolean): number {
  return CAR_HELD.on && stood ? 0 : dt;
}
