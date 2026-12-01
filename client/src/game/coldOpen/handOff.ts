/**
 * The hand-off from the cold open to the detective: the opening (`Opening`, `pageGame.ts`) of the session the page starts after the scene's
 * end, which plays nothing but the title card over black (`titleCard.ts`).
 *
 * - **`begin`**, at the scene's end, puts the card up and asks for the pointer's lock on it: a lock the old session's canvas holds moves to
 *   the card (a page that holds the lock may move it without a click), so the canvas going with its session does not lose it.
 * - **`launched`** covers the new session under the card until it is ready.
 * - **At ready** the session's controls take the mouse (`engage`, which moves the lock from the card to the new canvas); the cover lifts and
 *   the card fades off the live game, and what plays under it is told it is going (`going`: the motif's fall, which fades with it).
 * - **A lost lock** (Escape, a refused move, a tab switch) puts "Click to begin" on the card. A click asks for the lock again, inside its
 *   gesture, for the card before ready, or straight for the session's controls after it.
 */
import type { FilmFramesProbe } from "@csarkosh/engine/game/filmFrames";
import { createLoadProgress } from "@csarkosh/engine/game/loadProgress";
import type { Opening } from "@csarkosh/engine/game/pageGame";
import { notPlaying } from "../opening/footage.js";
import type { PointerHold } from "../opening/opening.js";
import { CARD_FADE_MS, type TitleCard } from "./titleCard.js";

export type HandOffOpening = Opening & {
  /** The new session's world is built at once, as under the game's opening: in slices it waits behind every other task of the load. */
  readonly deferClipmap: false;
  /** The scene's end: the card is up, black, and takes the lock. */
  begin(): void;
  /** Ends it at once, leaving nothing of it on the page. */
  end(): void;
  /** Whether it is still on the page. */
  live(): boolean;
};

export type HandOffDeps = {
  card: TitleCard;
  pointer: PointerHold;
  /** Told once, as it ends by any road. */
  ended?: () => void;
  /** Told as the card begins to go off the live game, and again as it leaves by any road: what plays under it goes with it (the fall). */
  going?: () => void;
  /** The film the cover reads; with none, one that does not play, so the covered load runs at full pace. */
  probe?: FilmFramesProbe;
  /** Calls `fn` after `ms` (the card leaves the page once its fade is done). */
  later?: (ms: number, fn: () => void) => void;
};

type Launched = Parameters<Opening["launched"]>[0];

export function createHandOff(deps: HandOffDeps): HandOffOpening {
  const { card, pointer } = deps;
  const progress = createLoadProgress();
  let begun = false;
  let ended = false;
  let handle: Launched | null = null;
  let ready = false;
  let release: (() => void) | null = null;
  const unsubs: (() => void)[] = [];

  const lift = (): void => {
    const go = release;
    release = null;
    try {
      go?.();
    } catch {
      // The engine's own failure at the cut; the card goes either way.
    }
  };

  /** Out of the page, by any road. */
  const finish = (): void => {
    if (ended) return;
    ended = true;
    deps.going?.();
    for (const off of unsubs.splice(0)) off();
    if (pointer.held(card.root)) pointer.release(card.root);
    lift();
    card.remove();
    deps.ended?.();
  };

  /** The session has the mouse: the cover lifts and the card fades off it, then leaves the page. */
  let fading = false;
  const letGo = (): void => {
    if (ended || fading) return;
    fading = true;
    for (const off of unsubs.splice(0)) off();
    lift();
    deps.going?.();
    card.fadeOut();
    (deps.later ?? ((ms, fn) => void setTimeout(fn, ms)))(CARD_FADE_MS, finish);
  };

  /** The session's controls asked for the mouse: begun if they took it, else the card asks for a click. */
  const engage = (h: Launched): void => {
    void h.engage().then(
      (took) => {
        if (ended || fading) return;
        if (took) letGo();
        else card.askClick(true);
      },
      () => {
        if (!ended && !fading) card.askClick(true);
      },
    );
  };

  const onClick = (): void => {
    if (ended || fading) return;
    // Inside the click's gesture: the lock for the card while the session builds, or the session's controls once it is ready.
    if (ready && handle !== null) engage(handle);
    else pointer.request(card.root);
  };

  return {
    progress,
    deferClipmap: false,
    begin() {
      if (begun || ended) return;
      begun = true;
      card.show();
      unsubs.push(
        pointer.onChange(() => {
          // After ready the session's controls are taking the lock from the card: their answer decides (a refusal asks for the click).
          if (ended || fading || ready) return;
          card.askClick(!pointer.held(card.root));
        }),
        card.onClick(onClick),
      );
      pointer.request(card.root);
    },
    beforeEngine: () => Promise.resolve(),
    beforeBuild: () => Promise.resolve(),
    failed: finish,
    connectPanel: finish,
    launched(h) {
      if (ended) return;
      handle = h;
      release = h.cover(deps.probe ?? (() => notPlaying()));
      h.ready.then(
        () => {
          if (ended) return;
          ready = true;
          engage(h);
        },
        () => undefined,
      );
    },
    end: finish,
    live: () => !ended,
  };
}
