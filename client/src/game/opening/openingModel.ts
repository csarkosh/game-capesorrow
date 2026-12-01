/**
 * The opening, as data: what plays between Play and the live game, and how each piece fades.
 *
 * The phases run `title → move → drift → arrival → gone`. At Play the title film (the frame the title loop hands over)
 * crossfades into the move's first frame (`TITLE_CROSSFADE_MS`); the move plays to its end and dissolves into the
 * drift (`DRIFT_DISSOLVE_MS`), which loops until the game is ready; then everything dissolves into the live game
 * (`ARRIVAL_MS`) from whatever is showing. Ready during the title's crossfade waits for the crossfade to finish. There is
 * no minimum time on screen. The readout fades in a second into the move and out with the arrival.
 *
 * With no move's file, which is the street film as it is recorded (one shot, no move into it), Play crossfades the title
 * straight into the drift over the same `TITLE_CROSSFADE_MS`, where the drift is in; and the drift loops until ready.
 *
 * What stands for the move where it cannot play: a visitor who asked for reduced motion, save-data or a slow
 * connection gets the street's still under the readout; with no still either, the title's frame stays. A move whose
 * file is not in at Play has the same stand in until its first frame is, and then starts, dissolving in over it; the
 * drift follows it as usual. The phase is `move` all the same: the wait before the drift, whatever shows it.
 *
 * Pure: the clock is handed in, and `opening.ts` paints what this says. Every fade is a start and a length, so the
 * painter can hand it to the compositor (a CSS transition with a delay) and a build that holds the page's thread
 * for a second never stops a dissolve.
 */

/** The title film into the move's first frame (ms). */
export const TITLE_CROSSFADE_MS = 600;
/** The move into the drift's start, at the move's end (ms). */
export const DRIFT_DISSOLVE_MS = 800;
/** Whatever is showing into the live game (ms). */
export const ARRIVAL_MS = 1500;
/** How long after Play (the move's start) the readout begins to fade in (ms). */
export const READOUT_IN_MS = 1000;
/** How long the readout's fade in takes (ms). */
export const READOUT_FADE_MS = 600;

export type OpeningPhase = "idle" | "title" | "move" | "drift" | "arrival" | "gone";

/** The pieces the painter fades: the footage's layers, the readout over them, and the whole overlay over the game. */
export type OpeningLayer = "title" | "move" | "still" | "drift" | "readout" | "overlay";

/** A layer's opacity going to `to` over `ms`, from `start` (the clock's ms); a fade of 0 ms is a cut at `start`. */
export type Fade = { readonly to: number; readonly start: number; readonly ms: number };

/**
 * Which of the footage can show: each file exists and, for the move and the drift, has its first frame in. `moveFile`
 * says the move's file exists, in or not: a move still coming in is waited for (absent, as `move`).
 */
export type OpeningFootage = { move: boolean; drift: boolean; still: boolean; moveFile?: boolean };

/**
 * What the opening hears: Play; the move's first frame in after Play, or its file failing; the move's end; the drift's file come in late;
 * the game ready; the mouse let go (Escape, a tab switch) and a click on the page; and a tick, the clock reaching a
 * time `openingNextTick` named.
 */
export type OpeningEvent = "play" | "moveLoaded" | "moveFailed" | "moveEnded" | "driftLoaded" | "ready" | "mouseLost" | "click" | "tick";

/** The footage in front: the title's frame, the move, the street's still or the drift. */
export type OpeningShown = "title" | "move" | "still" | "drift";

export type OpeningState = {
  readonly phase: OpeningPhase;
  readonly footage: OpeningFootage;
  /** The still in place of the moving footage (reduced motion, save-data, a slow connection). */
  readonly stillOnly: boolean;
  readonly shown: OpeningShown;
  /** The move has played to its end (its last frame holds where no drift could follow it yet). */
  readonly moveDone: boolean;
  /** When the title's crossfade ends; null before Play. */
  readonly crossfadeEnd: number | null;
  /** The game said it is ready. */
  readonly ready: boolean;
  /** When the arrival began; null before it. */
  readonly arriveAt: number | null;
  /** Whether the page holds the mouse: asked for at Play and on a click after it was let go. */
  readonly mouse: "held" | "free";
  readonly fades: Readonly<Record<OpeningLayer, Fade>>;
};

const SHOWN: Fade = { to: 1, start: 0, ms: 0 };
const HIDDEN: Fade = { to: 0, start: 0, ms: 0 };

/** The opening before Play: the title's frame showing, nothing over it, the readout not yet in. */
export function openingStart(footage: OpeningFootage, stillOnly: boolean): OpeningState {
  return {
    phase: "idle",
    footage,
    stillOnly,
    shown: "title",
    moveDone: false,
    crossfadeEnd: null,
    ready: false,
    arriveAt: null,
    mouse: "free",
    fades: { title: SHOWN, move: HIDDEN, still: HIDDEN, drift: HIDDEN, readout: HIDDEN, overlay: SHOWN },
  };
}

/**
 * What Play crossfades into: the move where it can play; with no move to wait for (no move's file: the street film is one shot), the drift
 * where it is in; else the still, else nothing (the title's frame stays).
 */
function firstShown(s: OpeningState): OpeningShown {
  if (!s.stillOnly && s.footage.move) return "move";
  if (!s.stillOnly && s.footage.drift && !moveComing(s)) return "drift";
  return s.footage.still ? "still" : "title";
}

const withFades = (s: OpeningState, fades: Partial<Record<OpeningLayer, Fade>>): OpeningState => ({ ...s, fades: { ...s.fades, ...fades } });

/**
 * `next` dissolved in over what shows, from `at` over `ms`; what it covers is cut away once it is in. Inside the
 * title's crossfade the phase stays `title` (the tick moves it on), so ready still waits for the crossfade's end.
 */
function into(s: OpeningState, next: "move" | "drift", at: number, ms: number): OpeningState {
  const under = s.shown;
  return {
    ...withFades(s, {
      [next]: { to: 1, start: at, ms },
      ...(under === next ? {} : { [under]: { to: 0, start: at + ms, ms: 0 } }),
    }),
    phase: s.phase === "title" ? "title" : next,
    shown: next,
  };
}

const intoDrift = (s: OpeningState, at: number): OpeningState => into(s, "drift", at, DRIFT_DISSOLVE_MS);

/** A move whose file exists but whose first frame was not in at Play, and has not come since. */
const moveComing = (s: OpeningState): boolean => !s.stillOnly && !s.footage.move && (s.footage.moveFile ?? false);

/** The arrival from `at`: the whole overlay, and the readout in it, dissolve into the game. */
function arrive(s: OpeningState, at: number): OpeningState {
  return {
    ...withFades(s, { overlay: { to: 0, start: at, ms: ARRIVAL_MS }, readout: { to: 0, start: at, ms: ARRIVAL_MS } }),
    phase: "arrival",
    arriveAt: at,
  };
}

/** The state after `event` at `now` (ms). */
export function openingStep(s: OpeningState, event: OpeningEvent, now: number): OpeningState {
  switch (event) {
    case "play": {
      if (s.phase !== "idle") return s;
      const shown = firstShown(s);
      const end = shown === "title" ? now : now + TITLE_CROSSFADE_MS;
      const fades: Partial<Record<OpeningLayer, Fade>> = { readout: { to: 1, start: now + READOUT_IN_MS, ms: READOUT_FADE_MS } };
      if (shown !== "title") {
        fades[shown] = { to: 1, start: now, ms: TITLE_CROSSFADE_MS };
        // The title's frame is let go once the crossfade has covered it.
        fades.title = { to: 0, start: end, ms: 0 };
      }
      return { ...withFades(s, fades), phase: "title", shown, crossfadeEnd: end, mouse: "held" };
    }
    case "moveEnded": {
      if ((s.phase !== "title" && s.phase !== "move") || s.shown !== "move" || s.moveDone) return s;
      const ended = { ...s, moveDone: true };
      // With no drift to follow yet, the move's last frame holds until the drift's file comes in.
      if (!s.footage.drift) return ended;
      // A move that ends inside the crossfade (a very short one) dissolves once the crossfade is done.
      return intoDrift(ended, Math.max(now, s.crossfadeEnd ?? now));
    }
    case "moveLoaded": {
      if ((s.phase !== "title" && s.phase !== "move") || !moveComing(s) || (s.shown !== "still" && s.shown !== "title")) return s;
      // The move starts over what stood in for it, once the title's crossfade is done.
      return into({ ...s, footage: { ...s.footage, move: true } }, "move", Math.max(now, s.crossfadeEnd ?? now), TITLE_CROSSFADE_MS);
    }
    case "moveFailed": {
      // A move that will never come (its file missing, or one that will not decode): what stands in for it waits for the
      // drift alone, as with no move at all; a drift already in takes over now.
      if (s.shown === "move" || !moveComing(s)) return s;
      const gone = { ...s, footage: { ...s.footage, moveFile: false } };
      const standIn = (s.phase === "title" || s.phase === "move") && (s.shown === "still" || s.shown === "title");
      return standIn && s.footage.drift ? intoDrift(gone, Math.max(now, s.crossfadeEnd ?? now)) : gone;
    }
    case "driftLoaded": {
      const footage = { ...s.footage, drift: true };
      // The drift takes over as soon as it can play from what waits for it: the stand-in for a move that will not come
      // (the still, or the title's frame), or the move's last frame. A move still coming is waited for.
      const standIn = (s.shown === "still" || s.shown === "title") && !s.stillOnly && !moveComing(s);
      const waiting = standIn || (s.shown === "move" && s.moveDone);
      if ((s.phase === "title" || s.phase === "move") && waiting && !s.footage.drift) {
        return intoDrift({ ...s, footage }, Math.max(now, s.crossfadeEnd ?? now));
      }
      return s.footage.drift ? s : { ...s, footage };
    }
    case "ready": {
      if (s.ready || s.phase === "arrival" || s.phase === "gone") return s;
      const heard = { ...s, ready: true };
      // Before Play, or during the title's crossfade, the arrival waits for the crossfade to finish (a tick).
      if (s.phase === "idle" || (s.phase === "title" && s.crossfadeEnd !== null && now < s.crossfadeEnd)) return heard;
      return arrive({ ...heard, phase: s.phase === "title" ? "move" : s.phase }, now);
    }
    case "mouseLost":
      return s.phase === "arrival" || s.phase === "gone" ? s : { ...s, mouse: "free" };
    case "click":
      return openingWantsMouse(s) ? { ...s, mouse: "held" } : s;
    case "tick": {
      let next = s;
      if (next.phase === "title" && next.crossfadeEnd !== null && now >= next.crossfadeEnd) {
        next = { ...next, phase: next.shown === "drift" ? "drift" : "move" };
        if (next.ready) next = arrive(next, now);
      }
      if (next.phase === "arrival" && next.arriveAt !== null && now >= next.arriveAt + ARRIVAL_MS) next = { ...next, phase: "gone" };
      return next;
    }
  }
}

/** When the next tick matters (the clock's ms), or null: the crossfade's end, then the arrival's. */
export function openingNextTick(s: OpeningState): number | null {
  if (s.phase === "title") return s.crossfadeEnd;
  if (s.phase === "arrival" && s.arriveAt !== null) return s.arriveAt + ARRIVAL_MS;
  return null;
}

/** Whether a click on the page should take the mouse again: it was let go, and the game has not yet arrived. */
export function openingWantsMouse(s: OpeningState): boolean {
  return s.mouse === "free" && (s.phase === "title" || s.phase === "move" || s.phase === "drift");
}

