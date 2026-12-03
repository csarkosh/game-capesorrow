/**
 * The game's own sound, as the engine's audio bus takes it (`SoundGame`): the car's voice (`car/carSound.ts`) and the murmur of a room heard
 * through its wall (`indoorSound.ts`), each made when the browser unlocks audio and let go with the bus, the body's growl and swallow (`needs/needsSound.ts`), and the bus wearing the methods of all.
 */
import type { SoundGame } from "@csarkosh/engine/game/ambientAudio";
import { carSound, type CarSoundApi } from "./car/carSound.js";
import { indoorSound, type IndoorSoundApi } from "./indoorSound.js";
import { needsSound, type NeedsSoundApi } from "./needs/needsSound.js";

export type GameSoundApi = CarSoundApi & IndoorSoundApi & NeedsSoundApi;

export const gameSound: SoundGame<GameSoundApi> = () => {
  const car = carSound();
  const indoor = indoorSound();
  const body = needsSound();
  return {
    side: {
      unlocked(host) {
        car.side.unlocked(host);
        indoor.side.unlocked(host);
        body.side.unlocked(host);
      },
      disposed() {
        car.side.disposed();
        indoor.side.disposed();
        body.side.disposed();
      },
    },
    api: { ...car.api, ...indoor.api, ...body.api },
  };
};
