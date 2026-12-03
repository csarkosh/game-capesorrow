/**
 * The cold open as the page holds it: which game the shell's next launch is of, and the scene's end.
 *
 * - **Which game.** The shell reads the page definition's game at each launch (`PORTASHTON_PAGE.game`, a getter over `game()`). It is the
 *   cold open's from a Play on a device that has not seen it, played alone (no party), until the scene ends or the page goes back to the
 *   title; the drive in's at the one launch the card is the opening of; at every other launch it is the detective's.
 * - **The end.** The catch writes the flag (`catchBegun`), then the scene ends (`end`): the title card goes up over black and takes the
 *   pointer's lock (`handOff.ts`), the next launch is the drive in's (`driveIn`), and the page starts it on the same town through the router's own
 *   path (`restart`: the game's address rendered again), once the card has been painted. The shell asks the page for that session's
 *   opening, and is handed the card (`opening`).
 * - **The one launch after the card.** The shell asks for a launch's opening before it reads that launch's game, and reads the game more than
 *   once in it. So a launch is told by its opening: the one handed the card is the drive in's however often it is read, and any other (the same
 *   address rendered again, a reload, the next Play) is the detective's. So is the one after an end with no card (`endBare`) or for a party.
 * - **Again.** The console's `coldopen` plays it once more, alone, whether or not it was seen (`replay`).
 * - **The card is let go by every road away.** Once handed to the detective's session it is kept until it ends by its own road (its
 *   `ended`), and ended by the title page (`left`), by `coldopen` (`replay`) and by any other session's start (`opening`), so it never
 *   stays over a page it does not belong to.
 * - **Settings.** The row "Play the opening again" (`again`) clears the seen flag, through `seenFlag.ts`, so the next Play on this device is the
 *   cold open, once; it is offered only where the opening has been seen (`offer`), and never in a party.
 * - **Skipping.** For scripted pages, `coldskip` in the title page's address at Play (`deps.skip`) makes that Play the detective's, with no flag.
 * - **A party** never plays it. One rule: the getter answers a party with the detective's game and clears the cold open's due, so a party
 *   never consumes the scene (no flag is written) nor leaves it due behind it, and the next Play alone, once the party is left, is the one that
 *   decides. The scene's side ends a scene a lobby appears in (`party`) with no catch and no flag, once the host plays again.
 */
import { COLD_OPEN_NOT_IN_PARTY } from "../words.js";
import type { ColdLookName } from "./coldOpenCommand.js";
import type { ColdChrome } from "./coldChrome.js";
import type { HandOffOpening } from "./handOff.js";
import type { SeenFlag } from "./seenFlag.js";

/** What the cold-open game's session calls on the page: the catch has begun, and the scene is over; whether the page is in a party now; and where the session is. */
export type ColdOpenHooks = {
  catchBegun(): void;
  end(): void;
  /** The scene ends for a party the host is still looking at (the invite shown): straight to the detective's session, with no title card. */
  endBare(): void;
  party(): boolean;
  /** The cold open's session has started (its side is made), and has gone (disposed, whatever the road). */
  started(): void;
  stopped(): void;
};

export type ColdOpenDeps<G> = {
  flag: SeenFlag;
  /** The cold open's game with the page's hooks: made once with no look (the scene as it is), and once for each named look a replay asks for. */
  cold(hooks: ColdOpenHooks, look?: ColdLookName): G;
  /** The detective's game: play's. */
  detective: G;
  /** The game of the one launch that follows the scene's end with its card: the detective's, starting on the highway (read at that launch; the page gives `detective` where the world has no road for it). */
  readonly driveIn: G;
  /** Whether this page is in a party (a host with followers, or a follower). */
  party(): boolean;
  /**
   * Whether the title page's address asks, at this Play, to skip the scene (`coldskip`, `coldSkipAsked`). It is read at Play and nowhere
   * else: Play drops `cmd=` from the session's address. It writes nothing, so the next Play without it is as if it had never been there.
   */
  skip?(): boolean;
  /** The card and its opening, made at the scene's end; it calls `ended` once, as it ends by any road. */
  handOff(ended: () => void): HandOffOpening;
  /** The scene ends with no card (`endBare`): the session to come is to be heard with no press in it. */
  bare?(): void;
  /** The scene's bare screen (`coldChrome.ts`): the sound and pause buttons hidden on a mouse, for the session and its card. */
  chrome: ColdChrome;
  /** The session there was is over: back at the title page (or a visitor turned away), or another is being launched. */
  over?: () => void;
  /** The game's address rendered again, as the router does it: the shell lets the session go and launches the next. */
  restart(): void;
  /** Calls `fn` once what has just been put on the page has been painted. */
  later(fn: () => void): void;
};

export type ColdOpen<G> = {
  /** The game the shell's next launch is of. */
  game(): G;
  /** Play was pressed: whether it starts the cold open, known inside the click (the page makes Play's sound for every other Play). */
  played(): boolean;
  /** The page went back to the title page (or turned the visitor away): a scene not ended plays again at the next Play. */
  left(): void;
  /** The opening of the session the scene's end started, once; null at any other launch. */
  opening(): HandOffOpening | null;
  /**
   * The session under the card cannot have its town, and the card is still up: it is started again as the detective's, whose own opening is the
   * same card. Whether it is (false in any other session, and a second time).
   */
  ordinary(): boolean;
  /** The console's `coldopen`, with the named look it was given (none: the scene as it is): null where it plays, else the line that says why not. */
  replay(look?: ColdLookName): string | null;
  /**
   * What the Settings row "Play the opening again" shows: "seen" where the opening has been seen on this device, "queued" once the row has been
   * pressed (the next Play plays it), and null for a first-timer (nothing to replay, no skipping it) and in a party (which never plays it).
   */
  offer(): "seen" | "queued" | null;
  /** The Settings row was pressed: the seen flag is cleared, so the next Play alone is the cold open, once. A second press changes nothing. */
  again(): void;
};

export function createColdOpen<G>(deps: ColdOpenDeps<G>): ColdOpen<G> {
  /** The next launch is the cold open's. */
  let due = false;
  /** The next launch, or the one now running, is the one the card is the opening of. */
  let driving = false;
  /** The scene's end has been called for the cold open now running. */
  let ending = false;
  /** The card made at the end, until the next launch asks for it; and the card handed to that launch, until it ends. */
  let pending: HandOffOpening | null = null;
  let shown: HandOffOpening | null = null;
  /** The Settings row has been pressed and the opening not yet played since. */
  let asked = false;
  /** A restart asked for and not yet run: one render a paint, however many ask. */
  let queued = false;

  const restart = (): void => {
    if (queued) return;
    queued = true;
    deps.later(() => {
      queued = false;
      deps.restart();
    });
  };

  /** Both cards off the page, and the bare screen with them: whoever goes on to show the cold open puts it on again. */
  const letGo = (): void => {
    const cards = [pending, shown];
    pending = null;
    shown = null;
    for (const card of cards) card?.end();
    deps.chrome.off();
  };

  const end = (): void => {
    // Only the cold open the page launched ends it, and only once.
    if (ending || !due) return;
    ending = true;
    due = false;
    driving = !deps.party();
    letGo();
    const handOff = deps.handOff(() => {
      // The card leaving the page, as the one the page holds, is the end of the bare screen.
      if (pending === handOff || shown === handOff) deps.chrome.off();
      if (pending === handOff) pending = null;
      if (shown === handOff) shown = null;
    });
    handOff.begin();
    pending = handOff;
    // The card is up over the cold open's screen: the bare screen stays until the card lets go.
    deps.chrome.on();
    restart();
  };

  /** The scene's end with no card: the next launch is the detective's, and nothing of the scene is left on the page. */
  const endBare = (): void => {
    if (ending || !due) return;
    ending = true;
    due = false;
    letGo();
    deps.bare?.();
    restart();
  };

  const hooks: ColdOpenHooks = {
    catchBegun: () => {
      asked = false;
      deps.flag.mark();
    },
    started() {
      if (due) deps.chrome.on();
    },
    stopped() {
      // A session that goes with the scene not ended (Back, coldopen, a failed start) leaves nothing bare; one that ends it leaves the card, which does.
      if (!ending) deps.chrome.off();
    },     end,
    endBare,
    party: () => deps.party(),
  };
  const cold = deps.cold(hooks);
  /** The games made for the named looks, each once, as asked. */
  const looked = new Map<ColdLookName, G>();
  /** The look the next launch of the cold open is made with: only a replay sets one, and any other start of the scene clears it. */
  let look: ColdLookName | null = null;
  const coldGame = (): G => {
    if (look === null) return cold;
    let made = looked.get(look);
    if (made === undefined) {
      made = deps.cold(hooks, look);
      looked.set(look, made);
    }
    return made;
  };

  return {
    game() {
      // The rule: a party is answered with the detective's game and leaves the cold open owed to no one, so it never consumes the scene nor
      // triggers it later, and the next Play alone, once the party is left, is the one that decides whether it plays.
      if ((due || driving) && deps.party()) due = driving = false;
      if (due) return coldGame();
      return driving ? deps.driveIn : deps.detective;
    },
    played() {
      ending = false;
      look = null;
      // `coldskip` wins over the Settings row's queued replay (the row's clear of the flag, and `asked`, stand: the next Play without the
      // switch plays the opening), and does not touch `coldopen` typed in a session, which is `replay`.
      due = !deps.party() && !deps.flag.seen() && deps.skip?.() !== true;
      return due;
    },
    left() {
      deps.over?.();
      due = false;
      driving = false;
      letGo();
    },
    opening() {
      deps.over?.();
      const handOff = pending;
      pending = null;
      // A card already handed to a session belongs to no other: a launch it was not made for lets it go.
      const before = shown;
      shown = null;
      before?.end();
      if (handOff === null || !handOff.live()) {
        driving = false;
        // A launch the card was not made for: the detective's play shows its buttons.
        if (before !== null) deps.chrome.off();
        return null;
      }
      shown = handOff;
      return handOff;
    },
    ordinary() {
      if (!driving || shown === null || !shown.live()) return false;
      driving = false;
      pending = shown;
      shown = null;
      restart();
      return true;
    },
    offer() {
      if (deps.party()) return null;
      if (deps.flag.seen()) return "seen";
      return asked ? "queued" : null;
    },
    again() {
      deps.flag.clear();
      asked = true;
    },
    replay(named) {
      if (deps.party()) return COLD_OPEN_NOT_IN_PARTY;
      letGo();
      ending = false;
      look = named ?? null;
      due = true;
      restart();
      return null;
    },
  };
}
