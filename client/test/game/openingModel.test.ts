import { describe, expect, it } from "vitest";
import {
  ARRIVAL_MS,
  DRIFT_DISSOLVE_MS,
  READOUT_FADE_MS,
  READOUT_IN_MS,
  TITLE_CROSSFADE_MS,
  openingNextTick,
  openingStart,
  openingStep,
  openingWantsMouse,
  type OpeningEvent,
  type OpeningState,
} from "../../src/game/opening/openingModel.js";

const ALL = { move: true, drift: true, still: true };
const NONE = { move: false, drift: false, still: false };

/** The opening after each `[event, at]` in turn. */
const run = (s: OpeningState, ...steps: [OpeningEvent, number][]): OpeningState => steps.reduce((st, [e, at]) => openingStep(st, e, at), s);

describe("the opening's phases and fades", () => {
  it("crossfades the title into the move over 0.6 s", () => {
    expect(TITLE_CROSSFADE_MS).toBe(600);
    const s = run(openingStart(ALL, false), ["play", 1000]);
    expect(s.phase).toBe("title");
    expect(s.shown).toBe("move");
    expect(s.fades.move).toEqual({ to: 1, start: 1000, ms: 600 });
    // The title's frame is let go once the move covers it, not before.
    expect(s.fades.title).toEqual({ to: 0, start: 1600, ms: 0 });
    expect(s.fades.drift.to).toBe(0);
    expect(s.fades.still.to).toBe(0);
    expect(openingNextTick(s)).toBe(1600);
    expect(run(s, ["tick", 1599]).phase).toBe("title");
    expect(run(s, ["tick", 1600]).phase).toBe("move");
  });

  it("dissolves the move into the drift at the move's end, and the drift loops until ready", () => {
    const moving = run(openingStart(ALL, false), ["play", 0], ["tick", 600]);
    const s = run(moving, ["moveEnded", 9000]);
    expect(s.phase).toBe("drift");
    expect(s.shown).toBe("drift");
    expect(s.fades.drift).toEqual({ to: 1, start: 9000, ms: DRIFT_DISSOLVE_MS });
    expect(s.fades.move).toEqual({ to: 0, start: 9000 + DRIFT_DISSOLVE_MS, ms: 0 });
    // The drift has no end of its own: nothing but ready moves it on, however long the load.
    expect(openingNextTick(s)).toBeNull();
    const later = run(s, ["tick", 60_000], ["moveEnded", 70_000], ["tick", 600_000]);
    expect(later.phase).toBe("drift");
    expect(later.fades).toEqual(s.fades);
    // A move with no drift recorded holds its last frame.
    const noDrift = run(openingStart({ move: true, drift: false, still: true }, false), ["play", 0], ["tick", 600], ["moveEnded", 9000]);
    expect(noDrift.phase).toBe("move");
    expect(noDrift.fades.move.to).toBe(1);
    // Its drift's file coming in late takes over from that last frame.
    const late = run(noDrift, ["driftLoaded", 12_000]);
    expect(late.phase).toBe("drift");
    expect(late.fades.drift).toEqual({ to: 1, start: 12_000, ms: DRIFT_DISSOLVE_MS });
  });

  it("with no move, crossfades the title straight into the drift over 0.6 s, and the drift loops until ready", () => {
    // The street film is one shot with no move into it: there is no move's file, and the drift is in at Play.
    const noMove = { move: false, moveFile: false, drift: true, still: true };
    const s = run(openingStart(noMove, false), ["play", 1000]);
    expect(s.phase).toBe("title");
    expect(s.shown).toBe("drift");
    expect(s.fades.drift).toEqual({ to: 1, start: 1000, ms: TITLE_CROSSFADE_MS });
    expect(s.fades.title).toEqual({ to: 0, start: 1000 + TITLE_CROSSFADE_MS, ms: 0 });
    expect(s.fades.still.to).toBe(0);
    expect(s.fades.move.to).toBe(0);
    expect(openingNextTick(s)).toBe(1000 + TITLE_CROSSFADE_MS);
    const drifting = run(s, ["tick", 1000 + TITLE_CROSSFADE_MS]);
    expect(drifting.phase).toBe("drift");
    // Nothing but ready moves it on, however long the load.
    expect(openingNextTick(drifting)).toBeNull();
    const later = run(drifting, ["driftLoaded", 2000], ["moveEnded", 9000], ["moveFailed", 9500], ["moveLoaded", 9800], ["tick", 600_000]);
    expect(later.phase).toBe("drift");
    expect(later.shown).toBe("drift");
    expect(later.fades).toEqual(drifting.fades);
    const arrived = run(later, ["ready", 700_000]);
    expect(arrived.phase).toBe("arrival");
    expect(arrived.fades.overlay).toEqual({ to: 0, start: 700_000, ms: ARRIVAL_MS });
    // Ready inside the crossfade waits for its end.
    expect(run(s, ["ready", 1200]).phase).toBe("title");
    expect(run(s, ["ready", 1200], ["tick", 1000 + TITLE_CROSSFADE_MS]).phase).toBe("arrival");
    // A state from before `moveFile` was told reads as no move file too.
    expect(run(openingStart({ move: false, drift: true, still: true }, false), ["play", 0]).shown).toBe("drift");
    // A visitor who gets the still still gets the still.
    expect(run(openingStart(noMove, true), ["play", 0]).shown).toBe("still");
    // A move whose file exists but is not in yet is still waited for.
    expect(run(openingStart({ ...noMove, moveFile: true }, false), ["play", 0]).shown).toBe("still");
  });

  it("arrives as soon as the game is ready, dissolving 1.5 s from whatever is showing", () => {
    expect(ARRIVAL_MS).toBe(1500);
    // Ready during the move: no minimum time on screen.
    const inMove = run(openingStart(ALL, false), ["play", 0], ["tick", 600], ["ready", 2500]);
    expect(inMove.phase).toBe("arrival");
    expect(inMove.fades.overlay).toEqual({ to: 0, start: 2500, ms: 1500 });
    // What was showing stays as it was under the dissolve.
    expect(inMove.fades.move).toEqual({ to: 1, start: 0, ms: 600 });
    expect(openingNextTick(inMove)).toBe(4000);
    expect(run(inMove, ["tick", 3999]).phase).toBe("arrival");
    expect(run(inMove, ["tick", 4000]).phase).toBe("gone");
    // Ready anywhere in the drift, and during the drift's own dissolve.
    const inDrift = run(openingStart(ALL, false), ["play", 0], ["tick", 600], ["moveEnded", 9000], ["ready", 9300]);
    expect(inDrift.phase).toBe("arrival");
    expect(inDrift.fades.overlay).toEqual({ to: 0, start: 9300, ms: 1500 });
    expect(inDrift.fades.drift).toEqual({ to: 1, start: 9000, ms: DRIFT_DISSOLVE_MS });
    // A second ready changes nothing.
    expect(run(inDrift, ["ready", 9500])).toEqual(inDrift);
  });

  it("finishes the title crossfade before arriving when ready comes during it", () => {
    const s = run(openingStart(ALL, false), ["play", 0], ["ready", 200]);
    expect(s.phase).toBe("title");
    expect(s.ready).toBe(true);
    expect(s.fades.overlay.to).toBe(1);
    expect(openingNextTick(s)).toBe(600);
    const arriving = run(s, ["tick", 600]);
    expect(arriving.phase).toBe("arrival");
    expect(arriving.fades.overlay).toEqual({ to: 0, start: 600, ms: 1500 });
    expect(arriving.fades.move).toEqual({ to: 1, start: 0, ms: 600 });
  });

  it("shows a still under the readout when motion is reduced", () => {
    const s = run(openingStart(ALL, true), ["play", 0]);
    expect(s.shown).toBe("still");
    expect(s.fades.still).toEqual({ to: 1, start: 0, ms: TITLE_CROSSFADE_MS });
    expect(s.fades.move.to).toBe(0);
    expect(s.fades.readout).toEqual({ to: 1, start: READOUT_IN_MS, ms: READOUT_FADE_MS });
    // Nothing moves it on but ready; the drift's file coming in does not, and the arrival still dissolves.
    const waited = run(s, ["tick", 600], ["moveEnded", 9000], ["driftLoaded", 9500]);
    expect(waited.phase).toBe("move");
    expect(waited.fades.drift.to).toBe(0);
    const arriving = run(waited, ["ready", 12_000]);
    expect(arriving.fades.overlay).toEqual({ to: 0, start: 12_000, ms: ARRIVAL_MS });
    // With no still recorded, the title's frame stays.
    const bare = run(openingStart(NONE, true), ["play", 0]);
    expect(bare.shown).toBe("title");
    expect(bare.fades.title.to).toBe(1);
  });

  it("stands the still in for a move not loaded at Play, and the drift takes over once it can play", () => {
    const s = run(openingStart({ move: false, drift: false, still: true }, false), ["play", 0]);
    expect(s.shown).toBe("still");
    expect(s.fades.still).toEqual({ to: 1, start: 0, ms: TITLE_CROSSFADE_MS });
    const drifting = run(s, ["tick", 600], ["driftLoaded", 5000]);
    expect(drifting.phase).toBe("drift");
    expect(drifting.fades.drift).toEqual({ to: 1, start: 5000, ms: DRIFT_DISSOLVE_MS });
    expect(drifting.fades.still).toEqual({ to: 0, start: 5000 + DRIFT_DISSOLVE_MS, ms: 0 });
    // No footage at all: the title's frame stays, with no crossfade to wait for.
    const bare = run(openingStart(NONE, false), ["play", 0]);
    expect(bare.shown).toBe("title");
    expect(bare.fades.title).toEqual({ to: 1, start: 0, ms: 0 });
    expect(run(bare, ["tick", 0], ["ready", 10]).phase).toBe("arrival");
  });

  it("starts a move whose file comes in after Play, from whatever stands in, and the drift waits for it", () => {
    // The move's file exists but has no frame in at Play: the still stands in.
    const late = { move: false, moveFile: true, drift: true, still: true };
    const s = run(openingStart(late, false), ["play", 0]);
    expect(s.shown).toBe("still");
    // The drift is in, but the move is coming: the still waits for the move, not the drift.
    const waiting = run(s, ["tick", 600], ["driftLoaded", 1000]);
    expect(waiting.shown).toBe("still");
    expect(waiting.fades.drift.to).toBe(0);
    const moving = run(waiting, ["moveLoaded", 2000]);
    expect(moving.phase).toBe("move");
    expect(moving.shown).toBe("move");
    expect(moving.fades.move).toEqual({ to: 1, start: 2000, ms: TITLE_CROSSFADE_MS });
    expect(moving.fades.still).toEqual({ to: 0, start: 2000 + TITLE_CROSSFADE_MS, ms: 0 });
    // And the drift follows the move as usual.
    const drifting = run(moving, ["moveEnded", 11_000]);
    expect(drifting.phase).toBe("drift");
    expect(drifting.fades.drift).toEqual({ to: 1, start: 11_000, ms: DRIFT_DISSOLVE_MS });
    // A move in during the title's crossfade starts once the crossfade is done; with no still, from the title's frame.
    const early = run(openingStart(late, false), ["play", 0], ["moveLoaded", 300]);
    expect(early.phase).toBe("title");
    expect(early.fades.move).toEqual({ to: 1, start: TITLE_CROSSFADE_MS, ms: TITLE_CROSSFADE_MS });
    expect(early.fades.still).toEqual({ to: 0, start: 2 * TITLE_CROSSFADE_MS, ms: 0 });
    const bare = run(openingStart({ ...late, still: false }, false), ["play", 0], ["tick", 0], ["moveLoaded", 300]);
    expect(bare.fades.move).toEqual({ to: 1, start: 300, ms: TITLE_CROSSFADE_MS });
    expect(bare.fades.title).toEqual({ to: 0, start: 300 + TITLE_CROSSFADE_MS, ms: 0 });
    // Never once the arrival has begun, and never for a visitor who gets the still.
    expect(run(s, ["tick", 600], ["ready", 900], ["moveLoaded", 1000]).shown).toBe("still");
    expect(run(openingStart(late, true), ["play", 0], ["moveLoaded", 1000]).shown).toBe("still");
  });

  it("gives the drift the screen when a coming move fails to load, as if there were no move", () => {
    const late = { move: false, moveFile: true, drift: false, still: true };
    // The drift in first: it waits for the move, and takes over once the move has failed.
    const waiting = run(openingStart(late, false), ["play", 0], ["tick", 600], ["driftLoaded", 1000]);
    expect(waiting.shown).toBe("still");
    const failed = run(waiting, ["moveFailed", 3000]);
    expect(failed.phase).toBe("drift");
    expect(failed.fades.drift).toEqual({ to: 1, start: 3000, ms: DRIFT_DISSOLVE_MS });
    expect(failed.fades.still).toEqual({ to: 0, start: 3000 + DRIFT_DISSOLVE_MS, ms: 0 });
    // The move failed first: the drift takes over as soon as it is in.
    const first = run(openingStart(late, false), ["play", 0], ["tick", 600], ["moveFailed", 1000]);
    expect(first.shown).toBe("still");
    expect(run(first, ["driftLoaded", 2000]).fades.drift).toEqual({ to: 1, start: 2000, ms: DRIFT_DISSOLVE_MS });
    // A move that comes in after it failed is not started.
    expect(run(first, ["moveLoaded", 1500]).shown).toBe("still");
  });

  it("keeps the title's crossfade whole when the drift comes in during it, so ready waits for its end", () => {
    const s = run(openingStart({ move: false, drift: false, still: true }, false), ["play", 0], ["driftLoaded", 200], ["ready", 300]);
    expect(s.phase).toBe("title");
    expect(s.fades.overlay.to).toBe(1);
    expect(run(s, ["tick", 600]).fades.overlay).toEqual({ to: 0, start: 600, ms: ARRIVAL_MS });
  });

  it("fades the readout in a second into the move and out with the arrival", () => {
    const s = run(openingStart(ALL, false), ["play", 500]);
    expect(s.fades.readout).toEqual({ to: 1, start: 500 + READOUT_IN_MS, ms: READOUT_FADE_MS });
    expect(READOUT_IN_MS).toBe(1000);
    const out = run(s, ["tick", 1100], ["ready", 7000]);
    expect(out.fades.readout).toEqual({ to: 0, start: 7000, ms: ARRIVAL_MS });
    expect(out.fades.overlay).toEqual({ to: 0, start: 7000, ms: ARRIVAL_MS });
  });

  it("holds the mouse from Play, frees it on Escape, and takes it again on a click until the arrival", () => {
    const start = openingStart(ALL, false);
    expect(start.mouse).toBe("free");
    const s = run(start, ["play", 0]);
    expect(s.mouse).toBe("held");
    expect(openingWantsMouse(s)).toBe(false);
    const lost = run(s, ["tick", 600], ["mouseLost", 2000]);
    expect(lost.mouse).toBe("free");
    expect(openingWantsMouse(lost)).toBe(true);
    expect(run(lost, ["click", 2500]).mouse).toBe("held");
    // Once the game arrives, the game's own controls take the mouse: a click is not the opening's.
    const arrived = run(lost, ["ready", 3000]);
    expect(openingWantsMouse(arrived)).toBe(false);
    expect(run(arrived, ["click", 3100]).mouse).toBe("free");
  });
});
