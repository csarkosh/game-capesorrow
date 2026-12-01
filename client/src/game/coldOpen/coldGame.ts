/**
 * The cold-open game: the session a device's first Play starts (`coldOpen.ts` chooses it). It is the empty game in the title's look, at
 * 18:00 in rain with the clock held, its town drawing the title's red windows and no people, with the creature, its glow and home's light
 * added (`creatureParts.ts`), its world with no car, its wire acting on no press, its walker started at the bar's door facing along the way
 * home (`coldWorld.ts`), and its own half of a session (`coldSide.ts`), which has none of the detective's things and runs the scene: the
 * director (`director.ts`) on the town as it reads it (`coldTown.ts`) and told where home is (`home.ts`), the beats heard by the motif's cues and
 * the scene's own sounds' (`coldCues.ts`, `coldSound.ts`, with the motif at the scene's mix, `coldMix.ts`), the gutter at the bar's
 * downpipe, the page's own audio for the title card's fall (`coldPageAudio.ts`), and the catch. Its sound is its own bus (`coldBus.ts`):
 * the game's own sounds with the scene's beside them, made only by this game, and built only when its side starts them.
 *
 * The stage (where the creature and its glow stand) is one record for the game's life, which each session's director writes and every
 * renderer made for it reads, so a renderer swapped in mid-scene draws the creature where it was.
 */
import { createClientSession } from "@csarkosh/engine/net/client";
import { createHostSession } from "@csarkosh/engine/net/host";
import { EMPTY_GAME, walkRenderer, walkSide } from "../../game.js";
import { walkGround } from "../../sim/car/start.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../titleLook.js";
import { townPartsWith } from "../town/townParts.js";
import { createAmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import { coldGameSound } from "./coldBus.js";
import { coldSoundCues, motifCues } from "./coldCues.js";
import { COLD_MIX, motifLevel } from "./coldMix.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { coldSoundOf, gutterPlace } from "./coldSound.js";
import { insideRooms } from "../../sim/inside/rooms.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import { createColdOpenSide } from "./coldSide.js";
import { directorTown } from "./coldTown.js";
import { COLD_WALK, coldStart, createColdWorld } from "./coldWorld.js";
import { creaturePartsWith, homeLightKnob } from "./creatureParts.js";
import { DIRECTOR, createDirector, emptyStage } from "./director.js";
import { homeFor } from "./home.js";

/** The town's part as the cold open asks for it: the title's windows and look, and no people outside or in the rooms. */
export const COLD_TOWN: Parameters<typeof townPartsWith>[0] = { windowLight: TITLE_WINDOWS, look: TITLE_LOOK, people: false };

/** Where the gutter runs on world `seed`: the bar's downpipe (`gutterPlace`), or none in a town with no bar. */
export function gutterOf(seed: number): { x: number; z: number } | null {
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  return bar === undefined ? null : gutterPlace(bar);
}

export function coldOpenGame(hooks: ColdOpenHooks, page: ColdPageAudio | null = null): typeof EMPTY_GAME {
  const stage = emptyStage();
  /** Home's light's knob for the measuring hook, which the renderer part draws from: one for the game's life, as the stage is. */
  const light = homeLightKnob(TITLE_LOOK);
  return {
    ...EMPTY_GAME,
    look: TITLE_LOOK,
    startOf: (seed) => coldStart(seed),
    renderer: walkRenderer(creaturePartsWith(townPartsWith(COLD_TOWN), stage, light)),
    audio: () => createAmbientAudio(coldGameSound),
    side: (host) =>
      createColdOpenSide(host, walkSide(host, true), hooks, {
        director: () => createDirector(directorTown(host.seed, walkGround(host.seed)), DIRECTOR, stage, homeFor(host.seed)?.porch ?? null),
        listeners: [
          motifCues(host.ambient, (variant) => motifLevel(coldSoundOf(host.ambient)?.coldMix() ?? COLD_MIX, variant)),
          coldSoundCues(host.ambient, page),
        ],
        light,
        page,
        gutter: () => gutterOf(host.seed),
      }),
    host: (_level, _seed, clock, o) => createHostSession(COLD_WALK, createColdWorld(o.forest, true), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
    join: (_level, _seed, transport, clock, o) => createClientSession(COLD_WALK, createColdWorld(o.forest, false), transport, clock, { expectedLevelId: o.expectedLevelId }),
  };
}
