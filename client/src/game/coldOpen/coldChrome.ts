/**
 * No interface in the cold open: the design says "No HUD, no captions, no objective text", and Escape pauses as in play. Two corner buttons
 * show over every session: the sound button, which is the engine's (class `mute`, with its "M" key cap, on the body), and, for a keyboard, the
 * Pause button, which is the game's own (`pause` in its HUD, `walk-hud`, `hud.ts`, with "Esc"). On a real GPU they show throughout the scene,
 * and the sound button stays on the title card after the catch.
 *
 * So, in the cold open's session and under its card only, the body carries `COLD_BARE_CLASS`, and this rule, scoped to it, hides both on a device
 * with a fine pointer that can hover (a mouse and, by the same token, a keyboard). The keys still work (M mutes, Escape pauses: the engine reads
 * them from the window, not from the buttons) and the pause panel is the engine's, untouched. Tests read the engine's own source for the class `mute` and
 * the game's `hud.ts` for `pause`, so a rename of either fails there. On a touch device the buttons stay: there the
 * Pause button is the only way to pause. The engine is never edited: this reads its class name.
 *
 * The page puts it on when the cold open's session starts (`coldOpen.ts`) and takes it off when the card has let go, on Back and on every other
 * road the hand-off already handles, so the detective's session shows the buttons as it always has.
 */

/** The class the body carries while the cold open or its card is up. */
export const COLD_BARE_CLASS = "cold-open-bare";

/** The rule, exported so a test can read it without a DOM. A class and a media query: no selector here reaches the detective's play. */
export const COLD_BARE_STYLE = `
  @media (hover: hover) and (pointer: fine) {
    body.${COLD_BARE_CLASS} .mute,
    body.${COLD_BARE_CLASS} .walk-hud .pause { display: none; }
  }
`;

export type ColdChrome = {
  /** The class and its rule are on the page. Idempotent. */
  on(): void;
  /** Off the page. Idempotent. */
  off(): void;
};

/** The page's own, or `doc`: the document is read when the class is changed, not when this is made. */
export function createColdChrome(doc?: Pick<Document, "body" | "createElement">): ColdChrome {
  let style: HTMLStyleElement | null = null;
  let bare = false;
  const page = (): Pick<Document, "body" | "createElement"> => doc ?? document;
  return {
    on() {
      bare = true;
      const doc = page();
      doc.body.classList.add(COLD_BARE_CLASS);
      if (style !== null) return;
      style = doc.createElement("style");
      style.textContent = COLD_BARE_STYLE;
      doc.body.append(style);
    },
    off() {
      // Nothing was put on: the page's document is not touched (a page with no DOM goes back to its title as readily).
      if (!bare) return;
      bare = false;
      const doc = page();
      doc.body.classList.remove(COLD_BARE_CLASS);
      style?.remove();
      style = null;
    },
  };
}
