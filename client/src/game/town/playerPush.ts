/**
 * What the town's people do to the local player's own body, as the commands the game sends: the people are the screen's own and no part of the
 * simulation (`peopleReact.ts`), so a person cannot be a wall in the rules every peer runs. What stands in for it is the player's own input: the
 * command of each tick is shaped before it is sent (`SessionSide.command`), so the host and every replay move the player by the shaped command
 * and all agree.
 *
 * - **Held out.** For each person in the way (`PlayerPush.holds`), the part of the wish that goes toward them is taken out, and where the player
 *   is deeper than they should be a wish straight out of the person is put in, by how deep (`HOLD_OUT` at the most).
 * - **Thrown.** While a throw is in hand (a shove; the knock of walking or running into someone) the wish is the throw's way, whole, and the
 *   player neither sprints nor jumps.
 *
 * `shapeCommand` is pure. The push itself is left here by whoever steps the people (`townParts.ts`) and read by the game's side of a session.
 */
import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";
import type { PlayerPush } from "./peopleTemper.js";

/** How much of a full wish presses the player out of a person they are deep in. */
export const HOLD_OUT = 0.7;

/** A command's axes come over the wire as one signed byte each: a shaped axis is kept to what that holds. */
const kept = (v: number): number => Math.round(Math.min(1, Math.max(-1, v)) * 127) / 127;

/** The command as the people let it through: `cmd` itself where nothing holds or throws the player. */
export function shapeCommand(cmd: InputCommand, push: PlayerPush | null): InputCommand {
  if (push === null || (push.holds.length === 0 && !(push.left > 0))) return cmd;
  const cos = Math.cos(cmd.yaw);
  const sin = Math.sin(cmd.yaw);
  // The wish over the ground, as the movement reads it (`wishDirection`).
  let x = cmd.moveX * cos + cmd.moveZ * sin;
  let z = -cmd.moveX * sin + cmd.moveZ * cos;
  let buttons = cmd.buttons;
  if (push.left > 0) {
    x = push.tx;
    z = push.tz;
    buttons &= ~(MoveButton.Sprint | MoveButton.Jump);
  } else {
    for (const h of push.holds) {
      const into = -(x * h.x + z * h.z);
      if (into > 0) {
        x += h.x * into;
        z += h.z * into;
      }
    }
    for (const h of push.holds) {
      x += h.x * h.press * HOLD_OUT;
      z += h.z * h.press * HOLD_OUT;
    }
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
  }
  const moveX = kept(x * cos - z * sin);
  const moveZ = kept(x * sin + z * cos);
  if (moveX === cmd.moveX && moveZ === cmd.moveZ && buttons === cmd.buttons) return cmd;
  return { ...cmd, moveX, moveZ, buttons };
}

let now: PlayerPush | null = null;

/** Leaves the push for the game's side to read (null: nobody is drawn, or the player is not on foot among them). */
export function setPlayerPush(push: PlayerPush | null): void {
  now = push;
}

/** The push as it was last left. */
export function playerPush(): PlayerPush | null {
  return now;
}
