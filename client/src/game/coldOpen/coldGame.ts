/**
 * The cold-open game: the session a device's first Play starts (`coldOpen.ts` chooses it). It is the empty game in the title's look, at
 * 18:00 in rain with the clock held (its rain drawn plainer: `COLD_RAIN`), its town dark but for a third of the title's red windows and home,
 * washed whole in a soft white light (`coldLight.ts`), and no people, with the creature, its glow and the bar's door's leaf added (`creatureParts.ts`), its world with no car, its wire acting on no
 * press, its walker started in the bar's doorway facing out (`coldWorld.ts`), and its own half of a session (`coldSide.ts`), which has none
 * of the detective's things and runs the scene: the opening out of the bar (`openingFor`, `barExit.ts`), her lines (`herVoice.ts`), the
 * visits (`visits.ts`) on the town as it reads it (`coldTown.ts`), calm where the page's choice is (`flashChoice`), the beats heard by the motif's cues and
 * the scene's own sounds' (`coldCues.ts`, `coldSound.ts`, with the motif at the scene's mix, `coldMix.ts`), the gutter at the bar's
 * downpipe, the page's own audio for the title card's music (`coldPageAudio.ts`), and the catch, with the scare over the lull and the sting
 * where the page hands a way to make it (`coldScare.ts`'s `makeColdScare`, called as each session's side starts, so the clip is fetched
 * and decoded only then). Its sound is its own bus (`coldBus.ts`):
 * the game's own sounds with the scene's beside them, made only by this game, and built only when its side starts them.
 *
 * The stage (where the creature and its glow stand) is one record for the game's life, which each session's visits write and every
 * renderer made for it reads, so a renderer swapped in mid-scene draws the creature where it was.
 */
import { createClientSession } from "@csarkosh/engine/net/client";
import { createHostSession } from "@csarkosh/engine/net/host";
import { EMPTY_GAME, walkRenderer, walkSide } from "../../game.js";
import { walkGround } from "../../sim/car/start.js";
import type { GameLook, LookRain } from "@csarkosh/engine/game/gameLook";
import { TITLE_LOOK } from "../../titleLook.js";
import { townPartsWith } from "../town/townParts.js";
import { createAmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import { coldGameSound } from "./coldBus.js";
import { coldSoundCues, motifCues } from "./coldCues.js";
import { COLD_MIX, motifLevel } from "./coldMix.js";
import type { ColdScareMaker } from "./coldScare.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { coldSoundOf, gutterPlace } from "./coldSound.js";
import { insideRooms } from "../../sim/inside/rooms.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import type { ColdLookName } from "./coldOpenCommand.js";
import { createColdOpenSide } from "./coldSide.js";
import { directorTown } from "./coldTown.js";
import { COLD_WALK, coldSpawn, createColdWorld, openingFor } from "./coldWorld.js";
import { COLD_TOWN, coldTown, homeLightKnob } from "./coldLight.js";
import { creaturePartsWith } from "./creatureParts.js";
import { emptyStage } from "./director.js";
import { flashChoice } from "../flashing.js";
import { creatureVoiced, loadHerLines } from "./herVoice.js";
import { createVisits } from "./visits.js";

/**
 * The scene's rain: the title's (`TITLE_LOOK.rain`, drawn faint on purpose for the title film) with its streaks plainer, so the rain
 * the scene is heard in is seen. Heard against a recording of the scene, the rain's hiss was too loud for the
 * rain on the screen; the hiss is taken down in the mix (`COLD_MIX.worldShare`) and the rain drawn up here. Its fall, its length, the
 * 3 m kept clear of the lens, the lens's drops and the splashes (150 m of reach, the most the engine gives) are the title's. The title film and the street film keep the title's.
 */
export const COLD_RAIN: LookRain = {
  ...(TITLE_LOOK.rain as LookRain),
  /** More opaque (the title's 0.42), wider (0.4) and paler (0.25): a streak that reads against the teal at a glance. */
  alpha: 0.7,
  width: 0.6,
  light: 0.4,
};

/** The look the cold open is played in: the title's, with the scene's rain. */
export const COLD_LOOK: GameLook = { ...TITLE_LOOK, rain: COLD_RAIN };

/**
 * The named looks for looking only (the console's `coldopen plain`, `dry`, `plaindry`; development or `?cmd=debug`), each derived from
 * `COLD_LOOK`, since the engine reads a game's look once, when the game is made.
 *
 * - `plain`: the finishing treatments off, so the picture can be judged for sharpness. The finish's grain, edge and bands at 0 (the line is
 *   already 0); no `glow` (absent, the halation is the tier's own: high has the engine's, medium none: `GameLook.glow`), where the built
 *   look's own halo round the lit windows is `COLD_LOOK.glow`; and no drops on the lens (`lens` 0, which multiplies the lens's strength by
 *   nothing, and `lensFloor` 0, the engine's, which sets no least strength). The palette, the weather, the rain's streaks and splashes, the
 *   water and the hour are `COLD_LOOK`'s.
 * - `dry`: the weather's `rain` at 0 (the streets stay wet, the cloud stays), nothing else changed.
 * - `plaindry`: both.
 */
const PLAIN_LOOK: GameLook = {
  ...COLD_LOOK,
  finish: { ...COLD_LOOK.finish, grain: 0, edge: 0, bands: 0 },
  glow: undefined,
  rain: { ...COLD_RAIN, lens: 0, lensFloor: 0 },
};
const DRY_WEATHER = { ...COLD_LOOK.weather, rain: 0 };
export const COLD_LOOKS: Readonly<Record<ColdLookName, GameLook>> = {
  plain: PLAIN_LOOK,
  dry: { ...COLD_LOOK, weather: DRY_WEATHER },
  plaindry: { ...PLAIN_LOOK, weather: DRY_WEATHER },
};

/** The name of the look a cold-open game was made with, for the measuring hook: `built` is `COLD_LOOK`. */
export function coldLookNameOf(look: GameLook): ColdLookName | "built" {
  return (Object.keys(COLD_LOOKS) as ColdLookName[]).find((name) => COLD_LOOKS[name] === look) ?? "built";
}

/** The town's part as the cold open asks for it (`coldLight.ts`): its own light and the title's look, no people outside or in the rooms, and no arm loaded ahead. */
export { COLD_TOWN };

/** Where the gutter runs on world `seed`: the bar's downpipe (`gutterPlace`), or none in a town with no bar. */
export function gutterOf(seed: number): { x: number; z: number } | null {
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  return bar === undefined ? null : gutterPlace(bar);
}

/**
 * The cold open's game, in `look` (`COLD_LOOK` unless the console's `coldopen` asked for a named one of `COLD_LOOKS`), with the scare
 * `scare` makes as each session's side starts (none: the black alone, as where the clip does not ship).
 */
export function coldOpenGame(hooks: ColdOpenHooks, page: ColdPageAudio | null = null, look: GameLook = COLD_LOOK, scare: ColdScareMaker | null = null, filesIn?: () => void, spare?: () => boolean): typeof EMPTY_GAME {
  const stage = emptyStage();
  /** Home's wash's knob for the measuring hook, which the town's part draws it from: one for the game's life, as the stage is. */
  const light = homeLightKnob(TITLE_LOOK);
  return {
    ...EMPTY_GAME,
    look,
    startOf: (seed) => coldSpawn(seed, flashChoice.calm()),
    renderer: walkRenderer(creaturePartsWith(townPartsWith(coldTown(light)), stage)),
    audio: () => createAmbientAudio(coldGameSound),
    side: (host) =>
      createColdOpenSide(host, walkSide(host, true), hooks, {
        director: () => createVisits(directorTown(host.seed, walkGround(host.seed)), { calm: flashChoice.calm(), stage, lastWords: creatureVoiced()[6] ?? 0 }),
        opening: () => openingFor(host.seed, flashChoice.calm(), directorTown(host.seed, walkGround(host.seed))),
        voice: (signal) => loadHerLines(signal),
        listeners: [
          motifCues(
            host.ambient,
            (variant) => motifLevel(coldSoundOf(host.ambient)?.coldMix() ?? COLD_MIX, variant),
            () => (coldSoundOf(host.ambient)?.coldMix() ?? COLD_MIX).silenceEdge,
            () => coldSoundOf(host.ambient)?.coldMix() ?? COLD_MIX,
          ),
          coldSoundCues(host.ambient, page),
        ],
        light,
        look: coldLookNameOf(look),
        page,
        gutter: () => gutterOf(host.seed),
        scare,
        ...(filesIn === undefined ? {} : { filesIn }),
        ...(spare === undefined ? {} : { spare }),
      }),
    host: (_level, _seed, clock, o) => createHostSession(COLD_WALK, createColdWorld(o.forest, true), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
    join: (_level, _seed, transport, clock, o) => createClientSession(COLD_WALK, createColdWorld(o.forest, false), transport, clock, { expectedLevelId: o.expectedLevelId }),
  };
}
