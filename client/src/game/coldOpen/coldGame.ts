/**
 * The cold-open game: the session a device's first Play starts (`coldOpen.ts` chooses it). It is the empty game in the title's look, at
 * 18:00 in rain with the clock held, its town drawing the title's red windows and no people, with the creature, its glow and home's light
 * added (`creatureParts.ts`), its world with no car, its wire acting on no press, its walker started at the bar's door facing along the way
 * home (`coldWorld.ts`), and its own half of a session (`coldSide.ts`), which has none of the detective's things and runs the scene: the
 * director (`director.ts`) on the town as it reads it (`coldTown.ts`) and told where home is (`home.ts`), the beats heard by the motif's cues (`coldCues.ts`), and the catch.
 *
 * The stage (where the creature and its glow stand) is one record for the game's life, which each session's director writes and every
 * renderer made for it reads, so a renderer swapped in mid-scene draws the creature where it was. The figure's watch is one too: the
 * renderer part drawing the figure puts its reading there, and the measuring hook reads it.
 */
import { createClientSession } from "@csarkosh/engine/net/client";
import { createHostSession } from "@csarkosh/engine/net/host";
import { EMPTY_GAME, walkRenderer, walkSide } from "../../game.js";
import { walkGround } from "../../sim/car/start.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../titleLook.js";
import { townPartsWith } from "../town/townParts.js";
import { motifCues } from "./coldCues.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import { createColdOpenSide } from "./coldSide.js";
import { directorTown } from "./coldTown.js";
import { COLD_WALK, coldStart, createColdWorld } from "./coldWorld.js";
import { creaturePartsWith, figureWatch } from "./creatureParts.js";
import { DIRECTOR, createDirector, emptyStage } from "./director.js";
import { homeFor } from "./home.js";

/** The town's part as the cold open asks for it: the title's windows and look, and no people outside or in the rooms. */
export const COLD_TOWN: Parameters<typeof townPartsWith>[0] = { windowLight: TITLE_WINDOWS, look: TITLE_LOOK, people: false };

export function coldOpenGame(hooks: ColdOpenHooks): typeof EMPTY_GAME {
  const stage = emptyStage();
  const watch = figureWatch();
  return {
    ...EMPTY_GAME,
    look: TITLE_LOOK,
    startOf: (seed) => coldStart(seed),
    renderer: walkRenderer(creaturePartsWith(townPartsWith(COLD_TOWN), stage, watch)),
    side: (host) =>
      createColdOpenSide(host, walkSide(host, true), hooks, {
        director: () => createDirector(directorTown(host.seed, walkGround(host.seed)), DIRECTOR, stage, homeFor(host.seed)?.porch ?? null),
        listeners: [motifCues(host.ambient)],
        figure: () => watch.read?.() ?? null,
      }),
    host: (_level, _seed, clock, o) => createHostSession(COLD_WALK, createColdWorld(o.forest, true), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
    join: (_level, _seed, transport, clock, o) => createClientSession(COLD_WALK, createColdWorld(o.forest, false), transport, clock, { expectedLevelId: o.expectedLevelId }),
  };
}
