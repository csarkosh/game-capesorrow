/**
 * The cold open's catch, as a placeholder until the clip exists: the director's catch (`director.ts`) begins it; the motif's top chord is
 * struck (`coldCues.ts`) and the player is held; a moment on, on the sting, a second of black (the scene's hit sounds on the sting's beat,
 * `coldSound.ts`); then the scene's end (the
 * hand-off to the detective, `coldOpen.ts`). The catch clip takes the black's place when it exists.
 *
 * **Reduced motion.** The design: "the scene plays the same, but without the flash at the cut". The catch is told, as it begins, whether the
 * player prefers it (`reducedMotion`, read then and kept), and says so on its `reducedMotion` field, which whatever draws the cut reads (the
 * catch clip's overlay, a later part): on the catch, not on the `sting` beat, because the beat is what the scene's sound hears and the cut is
 * drawn from the catch's own state (`dark` is read there too). Nothing else of the scene differs.
 *
 * The flag that the scene has been seen is written first, as the catch begins, so a player who quits after it does not see the scene again
 * and one who quits before it does.
 */

/** How long from the catch's beginning (the player's turn) to the sting, ms: the motif's top chord is struck over 0.3 s and cut by it. */
export const CATCH_STRIKE_MS = 350;

/** How long the screen is held black after the sting, before the scene ends (ms). */
export const CATCH_BLACK_MS = 1000;

/** Whether the browser says the player prefers reduced motion, read when asked; false where there is no `matchMedia` or it throws. */
export function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  } catch {
    return false;
  }
}

export type CatchDeps = {
  /** Whether the player prefers reduced motion, read as the catch begins; none: not. */
  reducedMotion?(): boolean;
  /** Writes the flag that the cold open has been seen. */
  markSeen(): void;
  /** Holds the player still (the input suppressed). */
  hold(): void;
  /** The screen goes black. */
  dark(): void;
  /** The cut: the sting's beat, which the scene's sound hears (the hit). */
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
  /** Whether the player preferred reduced motion as the catch began, for what draws the cut: no flash then. False before the catch. */
  readonly reducedMotion: boolean;
  /** Whether the screen has gone black (from the sting on). */
  readonly dark: boolean;
  /** The session goes: an end not yet called is never called. */
  dispose(): void;
};

export function createCatch(deps: CatchDeps): Catch {
  let begun = false;
  let dark = false;
  let reduced = false;
  let cancel: (() => void) | null = null;
  return {
    begin() {
      if (begun) return;
      begun = true;
      reduced = deps.reducedMotion?.() === true;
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
    get reducedMotion() {
      return reduced;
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
