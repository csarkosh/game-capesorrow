/**
 * The cold-open game: the session a device's first Play starts (`coldOpen.ts` chooses it). It is the empty game in the title's look, at
 * 18:00 in rain with the clock held, its town drawing the title's red windows and no people, its world with no car, its wire acting on no
 * press, its walker started at the bar's door facing up the street (`coldWorld.ts`), and its own half of a session (`coldSide.ts`), which
 * has none of the detective's things and ends the scene.
 */
import { createClientSession } from "@csarkosh/engine/net/client";
import { createHostSession } from "@csarkosh/engine/net/host";
import { EMPTY_GAME, walkRenderer, walkSide } from "../../game.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../titleLook.js";
import { townPartsWith } from "../town/townParts.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import { createColdOpenSide } from "./coldSide.js";
import { COLD_WALK, coldStart, createColdWorld } from "./coldWorld.js";

/** The town's part as the cold open asks for it: the title's windows and look, and no people outside or in the rooms. */
export const COLD_TOWN: Parameters<typeof townPartsWith>[0] = { windowLight: TITLE_WINDOWS, look: TITLE_LOOK, people: false };

export function coldOpenGame(hooks: ColdOpenHooks): typeof EMPTY_GAME {
  return {
    ...EMPTY_GAME,
    look: TITLE_LOOK,
    startOf: (seed) => coldStart(seed),
    renderer: walkRenderer(townPartsWith(COLD_TOWN)),
    side: (host) => createColdOpenSide(host, walkSide(host, true), hooks),
    host: (_level, _seed, clock, o) => createHostSession(COLD_WALK, createColdWorld(o.forest, true), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
    join: (_level, _seed, transport, clock, o) => createClientSession(COLD_WALK, createColdWorld(o.forest, false), transport, clock, { expectedLevelId: o.expectedLevelId }),
  };
}
