/**
 * The cold open's catch, as a placeholder until the clip exists: the director's catch (`director.ts`) begins it; the motif's top chord is
 * struck (`coldCues.ts`) and the player is held; a moment on, on the sting, a second of black and a short sound; then the scene's end (the
 * hand-off to the detective, `coldOpen.ts`). The catch clip takes the black's place when it exists.
 *
 * The flag that the scene has been seen is written first, as the catch begins, so a player who quits after it does not see the scene again
 * and one who quits before it does.
 */

/** How long from the catch's beginning (the player's turn) to the sting, ms: the motif's top chord is struck over 0.3 s and cut by it. */
export const CATCH_STRIKE_MS = 350;

/** How long the screen is held black after the sting, before the scene ends (ms). */
export const CATCH_BLACK_MS = 1000;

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
  /** Whether the screen has gone black (from the sting on). */
  readonly dark: boolean;
  /** The session goes: an end not yet called is never called. */
  dispose(): void;
};

export function createCatch(deps: CatchDeps): Catch {
  let begun = false;
  let dark = false;
  let cancel: (() => void) | null = null;
  return {
    begin() {
      if (begun) return;
      begun = true;
      deps.markSeen();
      deps.hold();
      cancel = deps.later(CATCH_STRIKE_MS, () => {
        dark = true;
        deps.dark();
        deps.sting();
        cancel = deps.later(CATCH_BLACK_MS, () => {
          cancel = null;
          deps.end();
        });
      });
    },
    get begun() {
      return begun;
    },
    get dark() {
      return dark;
    },
    dispose() {
      cancel?.();
      cancel = null;
    },
  };
}
