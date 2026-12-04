/**
 * The drive in's view, as a script for the cinematic view (`../car/viewKeys.ts`): the cuts fall at the first words of chosen sentences, so
 * the picture changes as the voice does. A high shot at the roll; a camera by the road for the second sentence, which the car comes toward,
 * passes and leaves; a shot from ahead of the car for the third; the wheel for the fourth; the high shot again for the sixth; and the ordinary
 * view behind the car from the eighth ("Almost at Port Ashford now."), eased in. Where there are fewer lines (none, where the files are not
 * in the build) the entries of the lines that are not there are left out: the high shot alone, at the roll.
 */
import { HIGH, NOSE, ROADSIDE, WHEEL } from "../car/cineCamera.js";
import type { ScriptShot } from "../car/viewKeys.js";
import type { Line } from "./lines.js";

/** The script where reduced motion is preferred: the ordinary view throughout, with no cut. It is set for its speed alone, at which the camera starts. */
export const ORDINARY_VIEW: readonly ScriptShot[] = [{ at: 0, shot: "chase" }];

export function driveShots(lines: readonly Line[]): readonly ScriptShot[] {
  const shots: ScriptShot[] = [{ at: 0, shot: HIGH }];
  const add = (i: number, shot: ScriptShot["shot"]): void => {
    const line = lines[i];
    if (line !== undefined) shots.push({ at: line.at + line.lead, shot });
  };
  add(1, ROADSIDE);
  add(2, NOSE);
  add(3, WHEEL);
  add(5, HIGH);
  add(7, "chase");
  return shots;
}
