/**
 * H, held, sounds the car's horn. The key is read from the keyboard itself, as the view's keys are (`viewKeys.ts`), and only while play has the
 * controls (`playing`) and the key is not being typed into a field. What it holds is this screen's own: `HORN_HELD` says whether the key or the HUD's
 * horn button (`hud.ts`) is down, and `side.ts` makes the command's horn bit from it for a seated driver and for nobody else.
 */

/** What the horn is held by now: the key, and the HUD's button. */
export const HORN_HELD = { key: false, button: false };

export const HORN_KEY = "KeyH";

/** What the key is listened for on: a window, or anything that takes its listeners (a test's). */
export type HornKeyTarget = {
  addEventListener(type: string, listener: (event: HornKeyPress) => void): void;
  removeEventListener(type: string, listener: (event: HornKeyPress) => void): void;
};

/** What of a key's event is read (a blur has none of it). */
export type HornKeyPress = { code?: string; repeat?: boolean; target?: unknown; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean };

export type HornKey = {
  /** Whether the key is down while play has the controls. */
  held(): boolean;
  dispose(): void;
};

/** Whether the event is aimed at something that takes text, where a letter is a letter. */
function typing(target: unknown): boolean {
  const el = target as { isContentEditable?: boolean; tagName?: unknown } | null | undefined;
  if (el === null || el === undefined) return false;
  if (el.isContentEditable === true) return true;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** The horn's key on `target` (null where there is no keyboard to listen to: it is never held). */
export function createHornKey(target: HornKeyTarget | null, playing: () => boolean): HornKey {
  const down = (e: HornKeyPress): void => {
    if (e.code !== HORN_KEY || e.repeat === true || e.ctrlKey === true || e.altKey === true || e.metaKey === true || typing(e.target) || !playing()) return;
    HORN_HELD.key = true;
  };
  // A key let go is let go wherever it happens, so no horn is left sounding by a key that came up while a menu was open.
  const up = (e: HornKeyPress): void => {
    if (e.code === HORN_KEY) HORN_HELD.key = false;
  };
  const blur = (): void => {
    HORN_HELD.key = false;
  };
  target?.addEventListener("keydown", down);
  target?.addEventListener("keyup", up);
  target?.addEventListener("blur", blur);
  return {
    held: () => HORN_HELD.key && playing(),
    dispose() {
      target?.removeEventListener("keydown", down);
      target?.removeEventListener("keyup", up);
      target?.removeEventListener("blur", blur);
      HORN_HELD.key = false;
    },
  };
}
