/**
 * Playing without the flashing: the title page warns of the opening's flashing images and offers its calm version, and this holds the
 * player's answer. `calm` is what anything that flashes asks before it does: the choice made on the title page, or the device's own
 * reduced motion.
 */
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import { PORTASHTON_IDENTITY } from "../identity.js";
import { prefersReducedMotion } from "./coldOpen/coldCatch.js";

/** Where the choice is kept; `identity.storage` keeps the game's former name on purpose. */
export const FLASH_KEY = `${PORTASHTON_IDENTITY.storage}.calmFlashing`;

export type FlashChoice = {
  /** The player chose to play without the flashing. */
  chosen(): boolean;
  choose(on: boolean): void;
  /** The device asks for reduced motion. */
  device(): boolean;
  /** Nothing is to flash. */
  calm(): boolean;
};

export type FlashDeps = {
  storage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  reducedMotion(): boolean;
};

const pageDeps: FlashDeps = {
  storage: () => pageStorage(),
  reducedMotion: prefersReducedMotion,
};

export function createFlashChoice(deps: FlashDeps = pageDeps): FlashChoice {
  /** The choice as made on this page, which holds where the browser keeps nothing. */
  let made: boolean | null = null;
  const chosen = (): boolean => {
    if (made !== null) return made;
    try {
      return deps.storage()?.getItem(FLASH_KEY) === "1";
    } catch {
      return false;
    }
  };
  const device = (): boolean => {
    try {
      return deps.reducedMotion();
    } catch {
      return false;
    }
  };
  return {
    chosen,
    choose(on) {
      made = on;
      try {
        if (on) deps.storage()?.setItem(FLASH_KEY, "1");
        else deps.storage()?.removeItem(FLASH_KEY);
      } catch {
        // Not kept: it holds for this visit.
      }
    },
    device,
    calm: () => device() || chosen(),
  };
}

/** The page's one. */
export const flashChoice = createFlashChoice();
