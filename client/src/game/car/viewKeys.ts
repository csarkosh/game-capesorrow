/**
 * The keys that change the view from the car and nothing else: C, held, looks behind; V switches the cinematic view on and off. They are
 * the player's own screen's, so they are no part of the command the simulation is sent: this listens to the keyboard itself, and only
 * while play has the controls (`playing`: the pointer is locked to the game) and the key is not being typed into a field.
 */

import type { CineShot } from "./cineCamera.js";

export type ViewKeys = {
  /** Whether the look-behind key is down. */
  behind(): boolean;
  /** Whether the cinematic view is on. */
  cine(): boolean;
  /** Switches the cinematic view off: the player is out of the car. */
  cineOff(): void;
  dispose(): void;
};

/** What the keys are listened for on: a window, or anything that takes its listeners (a test's). */
export type KeyTarget = {
  addEventListener(type: string, listener: (event: KeyPress) => void): void;
  removeEventListener(type: string, listener: (event: KeyPress) => void): void;
};

/** What of a key's event is read (a blur has none of it). */
export type KeyPress = { code?: string; repeat?: boolean; target?: unknown };

export const BEHIND_KEY = "KeyC", CINE_KEY = "KeyV";

/** One entry of a script: from `at` seconds into it, the view is this shot (or the ordinary view behind the car). */
export type ScriptShot = { readonly at: number; readonly shot: CineShot | "chase" };

/** What the view is told to show now: the shot to step, and how far the ordinary view has come in over it (see `ViewScript.read`). */
export type ScriptRead = { shot: CineShot | "chase"; from: number; ease: number; span: number };

/**
 * A scene's hand on the view. While a script is set the V and C keys do nothing and the cinematic view shows the script's shot from the script's
 * time, cutting only at the script's times; `"chase"` is the ordinary view behind the car, eased in over `CHASE_EASE_S` from the shot before it.
 * `set(null)` gives the keys and the ordinary view back at once. The page has one, as it has `VIEW_SEEN`.
 */
export type ViewScript = {
  /** Sets the script (the entries by their `at`, in order) and its clock at 0, or ends it with null. `settledAt` is the speed (m/s) the car is taken to have been going all along, so the cameras that trail it start settled. */
  set(shots: readonly ScriptShot[] | null, settledAt?: number): void;
  /** Moves the script's clock on by `dt` seconds, unless it is paused. */
  step(dt: number): void;
  /** Puts the clock at `t` seconds (absolute), earlier ones too: the frame's own `step` is then not added. For a scene whose voice's clock steps back. */
  seek(t: number): void;
  /** Whether a seek landed in an earlier entry of the script since this was last asked (true once): the shot then begins again, settled. */
  takeRewind(): boolean;
  /** Holds the clock (on) or lets it run. */
  pause(on: boolean): void;
  active(): boolean;
  /** Makes the V and C keys do nothing (on), script or none, until they are given back: the ordinary view is then kept. Clearing a script does not touch it. */
  lockKeys(on: boolean): void;
  /** The view to show at the clock, or null where no script is set. The same record every time. */
  read(): ScriptRead | null;
  /** The speed the cameras are to be settled at, once, on the first frame after `set` (0 after, and where none was given). */
  takeSettle(): number;
};

/** The seconds the ordinary view takes to come in over the shot before it. */
export const CHASE_EASE_S = 1;

/** Whether the cinematic view's key has it on, for the HUD to read: the driver's gauges are put away while it is, as a film has no dash. */
export const VIEW_SEEN = { cine: false };

const NO_FROM = 0;
const READ: ScriptRead = { shot: "chase", from: NO_FROM, ease: 1, span: 0 };
let scriptSeeked = false;
let scriptRewound = false;
let script: readonly ScriptShot[] | null = null;
let scriptTime = 0;
let scriptHeld = false;
let scriptSettle = 0;
let keysLocked = false;

/** The index of the entry the clock is in. */
function entryAt(t: number): number {
  let i = 0;
  while (script !== null && i + 1 < script.length && (script[i + 1] as ScriptShot).at <= t) i++;
  return i;
}

export const VIEW_SCRIPT: ViewScript = {
  set(shots, settledAt = 0) {
    script = shots !== null && shots.length > 0 ? shots : null;
    scriptTime = 0;
    scriptHeld = false;
    scriptSeeked = false;
    scriptRewound = false;
    // The gauges are away for as long as a script is set, whatever shot it shows, and back when it is cleared.
    VIEW_SEEN.cine = script !== null;
    scriptSettle = script !== null && Number.isFinite(settledAt) && settledAt > 0 ? settledAt : 0;
  },
  step(dt) {
    // A frame that was sought has its time already.
    if (scriptSeeked) scriptSeeked = false;
    else if (script !== null && !scriptHeld && dt > 0 && Number.isFinite(dt)) scriptTime += dt;
  },
  seek(t) {
    if (script === null || !Number.isFinite(t)) return;
    const was = entryAt(scriptTime);
    scriptTime = t > 0 ? t : 0;
    scriptSeeked = true;
    // Only a way back shows a shot again: a forward cut is the script's own, and the shot it eases out of is left as it is.
    if (entryAt(scriptTime) < was) scriptRewound = true;
  },
  takeRewind() {
    const r = scriptRewound;
    scriptRewound = false;
    return r;
  },
  pause(on) {
    scriptHeld = on;
  },
  active: () => script !== null,
  lockKeys(on) {
    keysLocked = on;
  },
  read() {
    if (script === null) return null;
    const i = entryAt(scriptTime);
    const now = script[i] as ScriptShot;
    const before = i > 0 ? (script[i - 1] as ScriptShot).shot : "chase";
    READ.shot = now.shot;
    READ.span = i + 1 < script.length ? (script[i + 1] as ScriptShot).at - now.at : 0;
    if (now.shot === "chase") {
      READ.from = before === "chase" ? NO_FROM : before;
      READ.ease = READ.from === NO_FROM ? 1 : Math.min(1, Math.max(0, (scriptTime - now.at) / CHASE_EASE_S));
    } else {
      READ.from = NO_FROM;
      READ.ease = 0;
    }
    return READ;
  },
  takeSettle() {
    const s = scriptSettle;
    scriptSettle = 0;
    return s;
  },
};

/** Whether a script has the cinematic view showing now (a shot, or the shot the ordinary view is still coming in over). */
function scriptShowsCine(): boolean {
  const r = VIEW_SCRIPT.read();
  return r !== null && (r.shot !== "chase" || r.ease < 1);
}

/** Whether the event is aimed at something that takes text, where a letter is a letter. */
function typing(target: unknown): boolean {
  const el = target as { isContentEditable?: boolean; tagName?: unknown } | null | undefined;
  if (el === null || el === undefined) return false;
  if (el.isContentEditable === true) return true;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** The view's keys on `target` (null where there is no keyboard to listen to: both answers stay false). */
export function createViewKeys(target: KeyTarget | null, playing: () => boolean): ViewKeys {
  let behind = false;
  let cine = false;
  let wasScripted = false;
  const down = (e: KeyPress): void => {
    if (e.repeat === true || typing(e.target) || !playing() || keysLocked || VIEW_SCRIPT.active()) return;
    if (e.code === BEHIND_KEY) behind = true;
    else if (e.code === CINE_KEY) {
      cine = !cine;
      VIEW_SEEN.cine = cine;
    }
  };
  // A key let go is let go wherever it happens, so no view is left turned by a key that came up while a menu was open.
  const up = (e: KeyPress): void => {
    if (e.code === BEHIND_KEY) behind = false;
  };
  const blur = (): void => {
    behind = false;
  };
  target?.addEventListener("keydown", down);
  target?.addEventListener("keyup", up);
  target?.addEventListener("blur", blur);
  return {
    behind: () => behind && playing() && !keysLocked && !VIEW_SCRIPT.active(),
    cine() {
      if (VIEW_SCRIPT.active()) {
        wasScripted = true;
        return scriptShowsCine();
      }
      // The script is over: the ordinary view is back, not what a key had before it.
      if (wasScripted) {
        wasScripted = false;
        cine = false;
        VIEW_SEEN.cine = false;
      }
      return cine;
    },
    cineOff() {
      cine = false;
      VIEW_SEEN.cine = false;
    },
    dispose() {
      target?.removeEventListener("keydown", down);
      target?.removeEventListener("keyup", up);
      target?.removeEventListener("blur", blur);
      behind = false;
      cine = false;
      VIEW_SEEN.cine = false;
    },
  };
}
