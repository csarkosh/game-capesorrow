/**
 * The cold open as the page holds it: which game the shell's next launch is of, and the scene's end.
 *
 * - **Which game.** The shell reads the page definition's game at each launch (`PORTASHTON_PAGE.game`, a getter over `game()`). It is the
 *   cold open's from a Play on a device that has not seen it, played alone (no party), until the scene ends or the page goes back to the
 *   title; at every other launch it is the detective's.
 * - **The end.** The catch writes the flag (`catchBegun`), then the scene ends (`end`): the title card goes up over black and takes the
 *   pointer's lock (`handOff.ts`), the next launch is the detective's, and the page starts it on the same town through the router's own
 *   path (`restart`: the game's address rendered again), once the card has been painted. The shell asks the page for that session's
 *   opening, and is handed the card (`opening`).
 * - **Again.** The console's `coldopen` plays it once more, alone, whether or not it was seen (`replay`).
 */
import { COLD_OPEN_NOT_IN_PARTY } from "../words.js";
import type { HandOffOpening } from "./handOff.js";
import type { SeenFlag } from "./seenFlag.js";

/** What the cold-open game's session calls on the page: the catch has begun, and the scene is over. */
export type ColdOpenHooks = { catchBegun(): void; end(): void };

export type ColdOpenDeps<G> = {
  flag: SeenFlag;
  /** The cold open's game, made once with the page's hooks. */
  cold(hooks: ColdOpenHooks): G;
  /** The detective's game: play's. */
  detective: G;
  /** Whether this page is in a party (a host with followers, or a follower). */
  party(): boolean;
  /** The card and its opening, made at the scene's end. */
  handOff(): HandOffOpening;
  /** The game's address rendered again, as the router does it: the shell lets the session go and launches the next. */
  restart(): void;
  /** Calls `fn` once what has just been put on the page has been painted. */
  later(fn: () => void): void;
};

export type ColdOpen<G> = {
  /** The game the shell's next launch is of. */
  game(): G;
  /** Play was pressed. */
  played(): void;
  /** The page went back to the title page (or turned the visitor away): a scene not ended plays again at the next Play. */
  left(): void;
  /** The opening of the session the scene's end started, once; null at any other launch. */
  opening(): HandOffOpening | null;
  /** The console's `coldopen`: null where it plays, else the line that says why not. */
  replay(): string | null;
};

export function createColdOpen<G>(deps: ColdOpenDeps<G>): ColdOpen<G> {
  /** The next launch is the cold open's. */
  let due = false;
  /** The scene's end has been called for the cold open now running. */
  let ending = false;
  let pending: HandOffOpening | null = null;

  const end = (): void => {
    // Only the cold open the page launched ends it, and only once.
    if (ending || !due) return;
    ending = true;
    due = false;
    pending?.end();
    const handOff = deps.handOff();
    handOff.begin();
    pending = handOff;
    deps.later(() => deps.restart());
  };

  const cold = deps.cold({ catchBegun: () => deps.flag.mark(), end });

  return {
    game: () => (due ? cold : deps.detective),
    played() {
      ending = false;
      due = !deps.party() && !deps.flag.seen();
    },
    left() {
      due = false;
      pending?.end();
      pending = null;
    },
    opening() {
      const handOff = pending;
      pending = null;
      return handOff !== null && handOff.live() ? handOff : null;
    },
    replay() {
      if (deps.party()) return COLD_OPEN_NOT_IN_PARTY;
      ending = false;
      due = true;
      deps.later(() => deps.restart());
      return null;
    },
  };
}
