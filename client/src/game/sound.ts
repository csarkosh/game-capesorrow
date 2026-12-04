/**
 * The game's own sound, as the engine's audio bus takes it (`SoundGame`): the car's voice (`car/carSound.ts`), the murmur of a room heard
 * through its wall (`indoorSound.ts`), the creature's motif (`coldOpen/motifSound.ts`) and the drive in's guitar (`driveIn/driveMusic.ts`), each
 * made when the browser unlocks audio or later, and let go with the bus, the body's growl and swallow (`needs/needsSound.ts`), the shower's water
 * and the hum over it (`needs/showerSound.ts`), and the bus wearing the methods of all six.
 */
import type { SoundGame } from "@csarkosh/engine/game/ambientAudio";
import { carSound, type CarSoundApi } from "./car/carSound.js";
import { motifSound, type MotifSoundApi } from "./coldOpen/motifSound.js";
import { driveMusicSound, type DriveMusicApi } from "./driveIn/driveMusic.js";
import { indoorSound, type IndoorSoundApi } from "./indoorSound.js";
import { needsSound, type NeedsSoundApi } from "./needs/needsSound.js";
import { showerSound, type ShowerSoundApi } from "./needs/showerSound.js";

export type GameSoundApi = CarSoundApi & IndoorSoundApi & MotifSoundApi & DriveMusicApi & NeedsSoundApi & ShowerSoundApi;

export const gameSound: SoundGame<GameSoundApi> = () => {
  const car = carSound();
  const indoor = indoorSound();
  const motif = motifSound();
  const music = driveMusicSound();
  const body = needsSound();
  const shower = showerSound();
  return {
    side: {
      unlocked(host) {
        car.side.unlocked(host);
        indoor.side.unlocked(host);
        motif.side.unlocked(host);
        music.side.unlocked(host);
        body.side.unlocked(host);
        shower.side.unlocked(host);
      },
      disposed() {
        car.side.disposed();
        indoor.side.disposed();
        motif.side.disposed();
        music.side.disposed();
        body.side.disposed();
        shower.side.disposed();
      },
    },
    api: { ...car.api, ...indoor.api, ...motif.api, ...music.api, ...body.api, ...shower.api },
  };
};
