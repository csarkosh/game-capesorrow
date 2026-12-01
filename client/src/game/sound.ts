/**
 * The game's own sound, as the engine's audio bus takes it (`SoundGame`): the car's voice (`car/carSound.ts`), the murmur of a room heard
 * through its wall (`indoorSound.ts`) and the creature's motif (`coldOpen/motifSound.ts`), each made when the browser unlocks audio and let
 * go with the bus, and the bus wearing the methods of all three.
 */
import type { SoundGame } from "@csarkosh/engine/game/ambientAudio";
import { carSound, type CarSoundApi } from "./car/carSound.js";
import { motifSound, type MotifSoundApi } from "./coldOpen/motifSound.js";
import { indoorSound, type IndoorSoundApi } from "./indoorSound.js";

export type GameSoundApi = CarSoundApi & IndoorSoundApi & MotifSoundApi;

export const gameSound: SoundGame<GameSoundApi> = () => {
  const car = carSound();
  const indoor = indoorSound();
  const motif = motifSound();
  return {
    side: {
      unlocked(host) {
        car.side.unlocked(host);
        indoor.side.unlocked(host);
        motif.side.unlocked(host);
      },
      disposed() {
        car.side.disposed();
        indoor.side.disposed();
        motif.side.disposed();
      },
    },
    api: { ...car.api, ...indoor.api, ...motif.api },
  };
};
