/**
 * The cold open's catch, as a placeholder: a second of black and a short sound, then the scene's end (the hand-off to the detective,
 * `coldOpen.ts`). The catch clip takes the black's place when it exists; the director (the creature's rules) takes the placeholder trigger's.
 *
 * The flag that the scene has been seen is written first, as the catch begins, so a player who quits after it does not see the scene again
 * and one who quits before it does.
 */

/**
 * PLACEHOLDER until the director exists: the catch begins after this many seconds of play in the cold open (time with the controls engaged,
 * so neither the opening's cover nor a pause counts). The director's own trigger (the fifth appearance, or 1:50) replaces it.
 */
export const PLACEHOLDER_CATCH_AFTER_S = 60;

/** How long the screen is held black after the catch begins, before the scene ends (ms). */
export const CATCH_BLACK_MS = 1000;

export type PlaceholderTrigger = {
  /** One frame of `dt` seconds, counted when `playing`; true once, on the frame that reaches the time. */
  step(dt: number, playing: boolean): boolean;
};

export function placeholderTrigger(after: number = PLACEHOLDER_CATCH_AFTER_S): PlaceholderTrigger {
  let played = 0;
  let fired = false;
  return {
    step(dt, playing) {
      if (fired || !playing || !(dt > 0)) return false;
      played += dt;
      if (played < after) return false;
      fired = true;
      return true;
    },
  };
}

export type CatchDeps = {
  /** Writes the flag that the cold open has been seen. */
  markSeen(): void;
  /** Holds the player still (the input suppressed). */
  hold(): void;
  /** The screen goes black. */
  dark(): void;
  /** The short sound on the cut. */
  sting(): void;
  /** Calls `fn` after `ms`; returns what cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** The scene's end: the hand-off. */
  end(): void;
};

export type Catch = {
  /** The catch begins: once. */
  begin(): void;
  readonly begun: boolean;
  /** The session goes: an end not yet called is never called. */
  dispose(): void;
};

export function createCatch(deps: CatchDeps): Catch {
  let begun = false;
  let cancel: (() => void) | null = null;
  return {
    begin() {
      if (begun) return;
      begun = true;
      deps.markSeen();
      deps.hold();
      deps.dark();
      deps.sting();
      cancel = deps.later(CATCH_BLACK_MS, () => {
        cancel = null;
        deps.end();
      });
    },
    get begun() {
      return begun;
    },
    dispose() {
      cancel?.();
      cancel = null;
    },
  };
}
