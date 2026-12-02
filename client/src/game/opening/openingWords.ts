/**
 * The opening's words that are the game's own. The readout's other steps are named by the engine
 * (`loadReadout.ts`: "Checking what's new", "Preparing the graphics", and "Building <name>" with the name here).
 */
import { PORTASHTON_IDENTITY } from "../../identity.js";

export const OPENING_WORDS = {
  /** The download step's label: the engine has none of its own. */
  downloadLabel: "Downloading the town",
  /** The game's short name, for the building step ("Building Port Ashford"). */
  name: PORTASHTON_IDENTITY.name ?? PORTASHTON_IDENTITY.title,
  /** A step yet to start that has no count to show ("Building Port Ashford    waiting"). */
  waiting: "waiting",
} as const;
