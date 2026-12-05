/**
 * Where a session that resumes starts, for the far windows: the places the saved game stands (the player's, the car's), read from the save the host's side will put back (`game/save/saveSide.ts`) before the world is built, so that
 * `holdStops` (`worldStops.ts`) holds the windows round them during loading and the first sample after the save is put back finds them held. None where there is no save for this world, or the address is not a game's.
 */
import { parseRoute } from "@csarkosh/engine/game/router";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { SAVE_PREFIX, saveStore } from "./game/save/saveSide.js";
import { readSave } from "./game/save/saveData.js";

/** The z of the player and of the car in the save of the world `seed`, or none. */
export function savedStarts(seed: number): readonly number[] {
  if (typeof location === "undefined") return [];
  try {
    const route = parseRoute(location.pathname);
    if (route.kind !== "game" || seedFromToken(route.token) !== seed) return [];
    const save = readSave(saveStore(), SAVE_PREFIX);
    if (save === null || save.token !== route.token) return [];
    return [save.player.z, save.car.z];
  } catch {
    return [];
  }
}
