/**
 * The hand-off from the cold open to the detective: the opening (`Opening`, `pageGame.ts`) of the session the page starts after the scene's
 * end, which plays nothing but the title card over black (`titleCard.ts`) and its music.
 *
 * - **`begin`**, at the scene's end, puts the card up at once, starts its music on that first frame (`music.play`: it is scaled to silence
 *   from the card's cut on its own clock, `coldPageAudio.ts`), and asks for the pointer's lock on it: a lock the old session's canvas holds
 *   moves to the card (a page that holds the lock may move it without a click), so the canvas going with its session does not lose it.
 * - **The card's length is fixed**: its title is cut `CARD_MS` after its first frame, and the screen held black and silent from there for
 *   `CARD_BLACK_MS` at the least.
 * - **`launched`** covers the new session under the card until it is ready.
 * - **The cut to the game** comes once the black's time is up and the session is ready (the black held, silent, until it is): the
 *   session's controls take the mouse (`engage`, which moves the lock from the card to the new canvas), and then, at once, the cover lifts
 *   and the card leaves the page (`cutTo`: the one call a scene put between them would take the place of). No fade of the picture. The session's own sound, silent
 *   until then (`sound.hold`), comes on there with no press in the session (`sound.on`, one call). Last, in the same call, the cut is told (`cut`), to a scene that
 *   begins on it: the first frame the player sees is the scene's first.
 * - **A lost lock** (Escape, a refused move, a tab switch) puts "Click to begin" on the card, or on the black after its title is cut. A click
 *   asks for the lock again, inside its gesture, for the card before the cut is due, or straight for the session's controls after it, and
 *   the cut waits for it.
 * - **The wait.** A session not ready when the black's time is up is waited for on it. It is bare for `WAIT_LINE_MS` more, then has one quiet
 *   line (`TitleCard.wait`) until the cut, or until only the click is waited for. A session that starts on the highway (`away`,
 *   `../town/away.ts`) is waited for by what its standing renderer says, since the engine's word is its first renderer's alone and comes by a
 *   clock: `READY_BOUND_S` after the title's cut the road and the car are enough, and without them the wait goes on to the engine's own
 *   bound. Time the page is hidden is not counted: nothing is made in it. A town whose making threw starts the session again as the
 *   detective's own (`townFailed`), under the same black.
 * - **Every way out** (the start failed, the page left, the panel) takes it all off the page at once, the music with it (`music.stop`).
 */
import type { FilmFramesProbe } from "@csarkosh/engine/game/filmFrames";
import { createLoadProgress } from "@csarkosh/engine/game/loadProgress";
import { READY_MAX_MS } from "@csarkosh/engine/game/startReady";
import type { Opening } from "@csarkosh/engine/game/pageGame";
import { notPlaying } from "../opening/footage.js";
import type { PointerHold } from "../opening/opening.js";
import type { Away } from "../town/away.js";
import { CARD_BLACK_MS, CARD_MS, type TitleCard } from "./titleCard.js";

/** How long the black is bare past its own time before it has its line (ms). */
export const WAIT_LINE_MS = 3000;
/** How long after the title's cut a session on the highway is waited for whole (s): from then its road and its car are enough. */
export const READY_BOUND_S = 25;
/** How often the wait is looked at (ms), and the most of one look that is counted (s): a page that stood still has not been waiting. */
const WATCH_MS = 100;
const WATCH_MOST_S = 5;

export type HandOffOpening = Opening & {
  /** The new session's world is built at once, as under the game's opening: in slices it waits behind every other task of the load. */
  readonly deferClipmap: false;
  /** The scene's end: the card is up, at full, its music on, and it takes the lock. */
  begin(): void;
  /** Ends it at once, leaving nothing of it on the page. */
  end(): void;
  /** Whether it is still on the page. */
  live(): boolean;
};

/** The card's music, as the hand-off tells it. */
export type CardMusic = {
  /** On the card's first frame. */
  play(): void;
  /** On every way out: at once. */
  stop(): void;
};

/** The session's own sound, as the hand-off tells it (`../playSound.ts`). */
export type SessionSound = {
  /** The card is up: nothing of the session is heard. */
  hold(): void;
  /** The cut: the session is seen, and its sound comes on. The one call a cut makes for it. */
  on(): void;
  /** The card is gone, by any road. */
  free(): void;
};

export type HandOffDeps = {
  card: TitleCard;
  pointer: PointerHold;
  /** Told once, as it ends by any road. */
  ended?: () => void;
  /** Told once, at the cut to the game and by no other road: the card gone, the session's sound on, its controls the player's. */
  cut?: () => void;
  /** The card's music. */
  music?: CardMusic;
  /** The session's own sound: silent under the card, on at the cut. */
  sound?: SessionSound;
  /** The film the cover reads; with none, one that does not play, so the covered load runs at full pace. */
  probe?: FilmFramesProbe;
  /** Calls `fn` after `ms`; returns what cancels it. */
  later?: (ms: number, fn: () => void) => () => void;
  /** The session just launched, where it starts on the highway: what its town says of itself; null for any other. */
  away?: () => Away | null;
  /** Told, with such a session under the card, while the card's own time is up: what is waited for is waited for on the black. */
  timeUp?: () => void;
  /** The town's making threw before the cut: the session is started again as the detective's. Whether it is. */
  townFailed?: () => boolean;
  /** The time (ms), and whether the page is hidden. */
  now?: () => number;
  hidden?: () => boolean;
};

type Launched = Parameters<Opening["launched"]>[0];

export function createHandOff(deps: HandOffDeps): HandOffOpening {
  const { card, pointer } = deps;
  const later =
    deps.later ??
    ((ms: number, fn: () => void) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    });
  const progress = createLoadProgress();
  let begun = false;
  let ended = false;
  let handle: Launched | null = null;
  let ready = false;
  /** The black's time is up: the cut to the game is due. */
  let due = false;
  /** The session's controls are asking for the mouse: their answer decides. */
  let engaging = false;
  let release: (() => void) | null = null;
  const unsubs: (() => void)[] = [];
  const now = deps.now ?? (() => performance.now());
  const hidden = deps.hidden ?? (() => typeof document !== "undefined" && document.hidden === true);
  let away: Away | null = null;
  /** The seconds waited since the title's cut with the page shown, and when that was last counted. */
  let waited = 0;
  let counted = 0;
  let stopWatch: () => void = () => undefined;
  /** The session's controls asked for the mouse and were refused it: only a click asks again. */
  let refused = false;
  /** The black may have its line now, and has it. */
  let lineDue = false;
  let lined = false;

  /** Whether what is under the black may be cut to. */
  const standing = (): boolean => {
    if (away === null) return ready;
    return (away.stands && (ready || away.bound || away.renderers > 1)) || waited * 1000 >= READY_MAX_MS;
  };

  const lift = (): void => {
    const go = release;
    release = null;
    try {
      go?.();
    } catch {
      // The engine's own failure at the cut; the card goes either way.
    }
  };

  /** Out of the page at once, by any road, the music with it. */
  const finish = (): void => {
    if (ended) return;
    ended = true;
    deps.music?.stop();
    for (const off of unsubs.splice(0)) off();
    stopWatch();
    if (pointer.held(card.root)) pointer.release(card.root);
    lift();
    card.remove();
    deps.sound?.free();
    deps.ended?.();
  };

  /** The cut to the game: the cover lifted and the card gone, at once, and the session's sound on. */
  const cutTo = (): void => {
    if (ended) return;
    finish();
    deps.sound?.on();
    deps.cut?.();
  };

  /** The session's controls asked for the mouse: the cut if they took it, else the click is asked for. */
  const engage = (h: Launched): void => {
    engaging = true;
    void h.engage().then(
      (took) => {
        engaging = false;
        if (ended) return;
        if (took) return cutTo();
        refused = true;
        card.askClick(true);
      },
      () => {
        engaging = false;
        refused = true;
        if (!ended) card.askClick(true);
      },
    );
  };

  /** The cut, where both its time is up and the session is ready. */
  const go = (): void => {
    if (ended || engaging || refused || !due || handle === null || !standing()) return;
    engage(handle);
  };

  /** From the title's cut: the wait's time, its bound, its line, and the cut as soon as it may come. */
  const watch = (): void => {
    stopWatch = later(WATCH_MS, () => {
      if (ended) return;
      const at = now();
      if (!hidden()) waited += Math.min(WATCH_MOST_S, (at - counted) / 1000);
      counted = at;
      if (away !== null) {
        if (away.failed && deps.townFailed?.() === true) {
          // That session is going: nothing of it is waited for or lifted. Its place is taken at the next launch.
          away = handle = release = null;
          ready = false;
        } else {
          if (due) deps.timeUp?.();
          if (waited >= READY_BOUND_S) away.bound = true;
        }
      }
      go();
      const line = lineDue && !standing();
      if (line !== lined) card.wait(line);
      lined = line;
      if (!ended) watch();
    });
  };

  const onClick = (): void => {
    if (ended || engaging) return;
    // Inside the click's gesture: the lock for the card while the cut is not due, or the session's controls once it is.
    refused = false;
    if (due && handle !== null && standing()) engage(handle);
    else pointer.request(card.root);
  };

  return {
    progress,
    deferClipmap: false,
    begin() {
      if (begun || ended) return;
      begun = true;
      card.show();
      deps.sound?.hold();
      deps.music?.play();
      unsubs.push(
        pointer.onChange(() => {
          // While the session's controls take the lock from the card, their answer decides (a refusal asks for the click).
          if (ended || engaging) return;
          card.askClick(!pointer.held(card.root));
        }),
        card.onClick(onClick),
        later(CARD_MS, () => {
          card.cut();
          counted = now();
          watch();
        }),
        later(CARD_MS + CARD_BLACK_MS + WAIT_LINE_MS, () => {
          lineDue = true;
        }),
        later(CARD_MS + CARD_BLACK_MS, () => {
          due = true;
          go();
        }),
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
      away = deps.away?.() ?? null;
      release = h.cover(deps.probe ?? (() => notPlaying()));
      h.ready.then(
        () => {
          if (ended || handle !== h) return;
          ready = true;
          go();
        },
        () => undefined,
      );
    },
    end: finish,
    live: () => !ended,
  };
}
