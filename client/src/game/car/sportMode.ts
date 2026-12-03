/**
 * Drive and Sport: a driver's choice between the two, kept until it is changed. In Sport the command carries the sprint button's bit for as long as the
 * mode is on, which the simulation reads as `boost` (the whole of the throttle, each gear held to the red line); in Drive it never does. The choice is this
 * screen's own and is made by Shift, pressed and let go, or by the HUD's button under the headlights' (`hud.ts`). `side.ts` makes the command's bit from it
 * for a seated driver and says when the local player drives; a drive begins in Drive, so the mode goes when the driver leaves the seat.
 *
 * Shift is read from the keyboard itself, as the horn's key is (`hornKey.ts`), and only while play has the controls. A press is one change however long it
 * is held, and a Shift already down when the driver sits down (a sprint to the car) changes nothing.
 */

/** Whether Sport is on, and whether the local player drives now: a press changes nothing while they do not. */
export const SPORT = { on: false, driving: false };

export const SPORT_KEYS: readonly string[] = ["ShiftLeft", "ShiftRight"];

/** Changes between Drive and Sport, for a driver. */
export function toggleSport(): void {
  if (SPORT.driving) SPORT.on = !SPORT.on;
}

/** Says whether the local player drives: a drive that ends puts the car back in Drive. */
export function setDriving(driving: boolean): void {
  SPORT.driving = driving;
  if (!driving) SPORT.on = false;
}

/** What of a key's event is read. */
export type SportKeyPress = { code?: string; repeat?: boolean; target?: unknown; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean };

/** What the key is listened for on: a window, or anything that takes its listeners (a test's). */
export type SportKeyTarget = {
  addEventListener(type: string, listener: (event: SportKeyPress) => void): void;
  removeEventListener(type: string, listener: (event: SportKeyPress) => void): void;
};

/** Whether the event is aimed at something that takes text, where Shift makes a capital. */
function typing(target: unknown): boolean {
  const el = target as { isContentEditable?: boolean; tagName?: unknown } | null | undefined;
  if (el === null || el === undefined) return false;
  if (el.isContentEditable === true) return true;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** Listens for Shift on `target` (null where there is no keyboard to listen to). Returns what stops it, which also puts the mode back to Drive. */
export function listenSportKey(target: SportKeyTarget | null, playing: () => boolean): () => void {
  const down = (e: SportKeyPress): void => {
    if (e.code === undefined || !SPORT_KEYS.includes(e.code) || e.repeat === true || e.ctrlKey === true || e.altKey === true || e.metaKey === true || typing(e.target) || !playing()) return;
    toggleSport();
  };
  target?.addEventListener("keydown", down);
  return () => {
    target?.removeEventListener("keydown", down);
    setDriving(false);
  };
}
