/**
 * The game's own sound, as the engine's audio bus takes it (`SoundGame`): the car's voice (`car/carSound.ts`) and the murmur of a room heard
 * through its wall (`indoorSound.ts`), each made when the browser unlocks audio and let go with the bus, and the bus wearing the methods of both.
 */
import type { SoundGame } from "@csarkosh/engine/game/ambientAudio";
import { carSound, type CarSoundApi } from "./car/carSound.js";
import { indoorSound, type IndoorSoundApi } from "./indoorSound.js";

export type GameSoundApi = CarSoundApi & IndoorSoundApi;

export const gameSound: SoundGame<GameSoundApi> = () => {
  const car = carSound();
  const indoor = indoorSound();
  return {
    side: {
      unlocked(host) {
        car.side.unlocked(host);
        indoor.side.unlocked(host);
      },
      disposed() {
        car.side.disposed();
        indoor.side.disposed();
      },
    },
    api: { ...car.api, ...indoor.api },
  };
};
