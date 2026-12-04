/**
 * The title film's look and windows, which are the title's (`../titleLook.ts`, shared with the cold open), and the film's own flash of
 * lightning.
 */
import type { FilmLightning } from "@csarkosh/engine/game/lightning";

export { TITLE_LOOK, TITLE_WINDOWS } from "../titleLook.js";

/**
 * The film's one flash of sheet lightning, at 14 s: the middle of the loop, clear of the still (frame 0) and of the seam's blend, so
 * neither shows it. At 0.75 the sky flares cold white-blue and the red windows stay red (at 1 they go a little pink). Chosen by eye on
 * clips of the film (2026-11-29).
 */
export const TITLE_LIGHTNING: FilmLightning = { at: [14], strength: 0.75 };
