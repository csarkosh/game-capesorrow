/**
 * The game's own sound, as the engine's audio bus takes it (`SoundGame`): the car's voice (`car/carSound.ts`), the murmur of a room heard
 * through its wall (`indoorSound.ts`), the creature's motif (`coldOpen/motifSound.ts`) and the cold open's own sounds
 * (`coldOpen/coldSound.ts`), each made when the browser unlocks audio and let go with the bus, and the bus wearing the methods of all four.
 * The cold open's sounds make nothing, not a node, until the cold open's side starts them: a play session's sound is the other three's.
 */
import type { SoundGame } from "@csarkosh/engine/game/ambientAudio";
import { carSound, type CarSoundApi } from "./car/carSound.js";
import { coldSound, type ColdSoundApi } from "./coldOpen/coldSound.js";
import { motifSound, type MotifSoundApi } from "./coldOpen/motifSound.js";
import { indoorSound, type IndoorSoundApi } from "./indoorSound.js";

export type GameSoundApi = CarSoundApi & IndoorSoundApi & MotifSoundApi & ColdSoundApi;

export const gameSound: SoundGame<GameSoundApi> = () => {
  const car = carSound();
  const indoor = indoorSound();
  const motif = motifSound();
  const cold = coldSound();
  return {
    side: {
      unlocked(host) {
        car.side.unlocked(host);
        indoor.side.unlocked(host);
        motif.side.unlocked(host);
        cold.side.unlocked(host);
      },
      disposed() {
        car.side.disposed();
        indoor.side.disposed();
        motif.side.disposed();
        cold.side.disposed();
      },
    },
    api: { ...car.api, ...indoor.api, ...motif.api, ...cold.api },
  };
};
