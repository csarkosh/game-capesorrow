/**
 * The cold open's scare: the scare system (`../scare/`) on the catch clip (`catchClipFile.ts`) with the scene's score (`coldScore.ts`).
 *
 * - **Made as a cold open's session starts** (`makeColdScare`, handed uncalled by the page to the cold open's game, which hands it to each
 *   session's side, `coldSide.ts`, which calls it as it is made): its frames are fetched and decoded only then. Where the file does not
 *   ship nothing is made, and the catch is exactly the black it was without one.
 * - **What the side hands it**: the scene's table of sounds (the tear and the crackle: `coldSound.ts`'s `coldTear` and `coldCrackle`),
 *   its table of held gains (the roar's level: `coldRoar`), its duck (`coldDuck`) and the game's canvas, whose picture is read through
 *   its own stream from the lull until the build's last torn frame (the build's end, or the sting where that comes first), and while
 *   the measuring hook's picture is asked for. It reads the score in use and whether to play calm (`flashChoice.calm`: the device's
 *   reduced motion or the title page's choice, `../flashing.ts`) as its first
 *   section starts (the lull, or the catch where there is no lull). Where the page cannot draw it (no 2D canvas) nothing is made either.
 * - **The catch's finish** (`catchFinish`): the sting expected as the catch begins (its warnings are frames before it), its anchor in the
 *   sting's callback, and the catch's held black and end timed from the finish's end, on the scare's clock (`hold`: paused with it).
 */
import { createScare, splitsHere, type Scare, type ScareDeps } from "../scare/scare.js";

export { splitsHere };
import { catchClipUrl } from "./catchClipFile.js";
import { flashChoice } from "../flashing.js";
import type { CatchFinish } from "./coldCatch.js";
import { COLD_FINISH, coldScore } from "./coldScore.js";

/** The section the catch waits on. */
export const FINISH = COLD_FINISH;

/** What the scene hands its scare as its session starts. */
export type ColdScareDeps = {
  sounds: Readonly<Record<string, (level: number) => void>>;
  gains: Readonly<Record<string, (level: number, cut?: boolean) => void>>;
  gainPlans?: Readonly<Record<string, (steps: readonly { readonly at: number; readonly level: number }[]) => void>>;
  duck(share: number, holdFor?: number): void;
  game: ScareDeps["game"];
  /** Whether the scene is calm, as it read it once as it started (none: the page's choice, read as the first section starts). */
  calm?: () => boolean;
  /** Whether the picture may be split (none on the low tier). */
  split?: boolean;
};

/** Makes the session's scare, or null where the clip does not ship. */
export type ColdScareMaker = (deps: ColdScareDeps) => Scare | null;

/** The page's: on its document and window; null where the file does not ship, or where the page cannot draw it (no 2D canvas). */
export const makeColdScare: ColdScareMaker = (deps) => {
  const url = catchClipUrl();
  if (url === null) return null;
  try {
    return createScare({
      url, doc: document, win: window, score: coldScore, calm: deps.calm ?? flashChoice.calm, sounds: deps.sounds, gains: deps.gains,
      ...(deps.gainPlans === undefined ? {} : { gainPlans: deps.gainPlans }), duck: deps.duck, game: deps.game, ...(deps.split === undefined ? {} : { split: deps.split }),
    });
  } catch {
    return null;
  }
};

/** The catch's finish on a scare: the sting expected, then come; the catch waits on the finish's end. */
export function catchFinish(scare: Scare): CatchFinish {
  return {
    expect: (ms) => scare.expect("sting", ms),
    sting(done) {
      scare.anchor("sting");
      return scare.whenOver(FINISH, done);
    },
    hold: (ms, fn) => scare.afterEnd(FINISH, ms, fn),
  };
}
