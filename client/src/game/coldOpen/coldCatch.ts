/**
 * The cold open's catch: the director's catch (`director.ts`) begins it; the motif's top chord is struck (`coldCues.ts`) and the player is
 * held, and the scare is told the sting comes in `CATCH_STRIKE_MS` (its warnings are frames before it); on the sting, in one callback, the
 * screen goes black, the scare's finish draws its first frame (`finish`, `coldScare.ts`), and the scene's hit sounds on the sting's beat
 * (`coldSound.ts`); then 1.6 s of held black and the scene's end (the hand-off to the detective, `coldOpen.ts`).
 *
 * **The held black and the end are timed from the finish's end** where it plays (its last frame, its bound, or its being let go): the
 * sting's beat says it plays (`sting(true)`), and its end is the `black` beat; the black's 1.6 s then runs on the finish's own clock
 * (`hold`: it stands still in a pause and runs through a stall, as the blast's fade under it does on the audio clock), so the scene's
 * end, the title card's beat, comes as the fade ends. Where there is no scare (the clip does not ship), the catch
 * is exactly what it was without one: the held black runs from the sting, and there is no `black`.
 *
 * **Reduced motion.** The catch reads, as it begins, whether the scene is to be calm (`reducedMotion`, kept on its field: the page
 * hands it `flashChoice.calm`, the device's setting or the player's choice on the title page); the scare reads the same as its first
 * section starts, and plays its calm variant, picture and sound by that one reading.
 *
 * The flag that the scene has been seen is written first, as the catch begins, so a player who quits after it does not see the scene again
 * and one who quits before it does.
 */

/**
 * The catch's swell (ms): from the catch's beginning (the player's turn), the bright swell rises with the motif's top chord (low in it)
 * over the low swell's last rise, and all of it is cut off at its end, where the silence begins.
 */
export const CATCH_SWELL_MS = 320;
/** The silence before the sting (ms): the scene's whole bus held far down, so the sting comes out of nothing. */
export const CATCH_SILENCE_MS = 450;
/**
 * How long from the catch's beginning to the sting (ms): the swell, then the silence. The player is held through it, and the scare's
 * finish is told it ahead (its black warnings fall in the silence).
 */
export const CATCH_STRIKE_MS = CATCH_SWELL_MS + CATCH_SILENCE_MS;

/**
 * How long the screen is held black after the sting (after the scare's finish, where it plays), before the scene ends (ms): the blast's
 * fade over it (`coldSound.ts`) ends on the title card's beat.
 */
export const CATCH_BLACK_MS = 1600;

/** Whether the browser says the player prefers reduced motion, read when asked; false where there is no `matchMedia` or it throws. */
export function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  } catch {
    return false;
  }
}

/** The scare's finish as the catch sees it. */
export type CatchFinish = {
  /** As the catch begins: the sting comes in `ms`. */
  expect(ms: number): void;
  /**
   * On the sting: its first frame drawn now. True where it plays, and then `done` is called once, later, at its end (its last frame, its
   * bound, or its being let go); false where it will not, and `done` never.
   */
  sting(done: () => void): boolean;
  /**
   * After its end: `fn` once its own clock has played `ms` more (it stands still in a pause and runs through a stall, as the finish's
   * sound timed from the sting does), so the held black and the sound under it end together; returns what cancels it, or null where it
   * cannot (the page's timer is used then).
   */
  hold?(ms: number, fn: () => void): (() => void) | null;
};

export type CatchDeps = {
  /** Whether the scene is to be calm (the device's reduced motion, or the player's choice), read as the catch begins; none: not. */
  reducedMotion?(): boolean;
  /** The scare's finish; none: the black alone. */
  finish?: CatchFinish | null;
  /** Writes the flag that the cold open has been seen. */
  markSeen(): void;
  /** Holds the player still (the input suppressed). */
  hold(): void;
  /** The screen goes black. */
  dark(): void;
  /** The sting's beat, which the scene's sound hears (the hit), and whether the finish plays. */
  sting(finish: boolean): void;
  /** The held black begins at the finish's end (only where it played). */
  black?(): void;
  /** Calls `fn` after `ms`; returns what cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** The scene's end: the hand-off. */
  end(): void;
};

export type Catch = {
  /** The catch begins: once. */
  begin(): void;
  readonly begun: boolean;
  /** Whether the player preferred reduced motion as the catch began. False before the catch. */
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
  let gone = false;
  /** The held black, then the end: on the finish's own clock where it played and can say so, else on the page's timer. */
  const hold = (onFinish = false): void => {
    const end = (): void => {
      cancel = null;
      deps.end();
    };
    cancel = (onFinish ? deps.finish?.hold?.(CATCH_BLACK_MS, end) : null) ?? deps.later(CATCH_BLACK_MS, end);
  };
  return {
    begin() {
      if (begun) return;
      begun = true;
      reduced = deps.reducedMotion?.() === true;
      deps.markSeen();
      deps.hold();
      deps.finish?.expect(CATCH_STRIKE_MS);
      cancel = deps.later(CATCH_STRIKE_MS, () => {
        cancel = null;
        dark = true;
        deps.dark();
        // The finish's end, heard once, and never before the sting's beat (one that ends inside the callback is heard just after it).
        let stung = false;
        let heard = false;
        let owed = false;
        const after = (): void => {
          deps.black?.();
          hold(true);
        };
        const ended = (): void => {
          if (gone || heard) return;
          heard = true;
          if (stung) after();
          else owed = true;
        };
        const plays = deps.finish?.sting(ended) === true;
        deps.sting(plays);
        stung = true;
        if (!plays) hold();
        else if (owed) after();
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
      gone = true;
      cancel?.();
      cancel = null;
    },
  };
}
