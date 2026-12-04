/**
 * The cold open's sound bus: the game's own sounds (`../sound.ts`: the car, a room's murmur, the motif, the drive-in's guitar, the growl and swallow, and the shower, as play has them) with
 * the scene's own beside them (`coldSound.ts`), made only by the cold open's game (`coldGame.ts`). Play's game never loads it: its bus is
 * the game's own alone.
 */
import type { SoundGame } from "@csarkosh/engine/game/ambientAudio";
import { gameSound, type GameSoundApi } from "../sound.js";
import { coldSound, type ColdSoundApi } from "./coldSound.js";

export const coldGameSound: SoundGame<GameSoundApi & ColdSoundApi> = () => {
  const game = gameSound();
  const cold = coldSound();
  return {
    side: {
      unlocked(host) {
        game.side.unlocked(host);
        cold.side.unlocked(host);
      },
      disposed() {
        game.side.disposed();
        cold.side.disposed();
      },
    },
    api: { ...game.api, ...cold.api },
  };
};
