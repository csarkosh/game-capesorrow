/**
 * The drive in's view, as a script for the cinematic view (`../car/viewKeys.ts`): the cuts fall at the first words of chosen sentences, so
 * the picture changes as the voice does. A high shot at the roll, a shot from ahead of the car as the first sentence begins, the wheel at the
 * fourth, the high shot again at the sixth, and the ordinary view behind the car from the eighth ("Almost at Port Ashford now."), eased in.
 * The shot from ahead is fixed to the car, not a camera left by the road: a roadside camera held for the first ten seconds is left 200 m behind
 * the car, and loses it over the crest of the ground on one of the named seeds. With fewer
 * lines (none, where the files are not in the build) the entries of the lines that are not there are left out: the high shot alone, at the roll.
 */
import { HIGH, NOSE, WHEEL } from "../car/cineCamera.js";
import type { ScriptShot } from "../car/viewKeys.js";
import type { Line } from "./lines.js";

export function driveShots(lines: readonly Line[]): readonly ScriptShot[] {
  const shots: ScriptShot[] = [{ at: 0, shot: HIGH }];
  const add = (i: number, shot: ScriptShot["shot"]): void => {
    const line = lines[i];
    if (line !== undefined) shots.push({ at: line.at + line.lead, shot });
  };
  add(0, NOSE);
  add(3, WHEEL);
  add(5, HIGH);
  add(7, "chase");
  return shots;
}
