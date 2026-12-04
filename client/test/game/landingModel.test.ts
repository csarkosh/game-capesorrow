import { describe, expect, it } from "vitest";
import { WALK_MODES } from "../../src/game.js";
import { landingModel, landingPanelFocus } from "../../src/game/landingModel.js";
import { CREDITS, LOADING, NEW_GAME, NEW_GAME_ASK, NEW_GAME_NO, NEW_GAME_YES, REPLAY_OPENING, REPLAY_OPENING_QUEUED, RESUME, SAVE_STALE, SETTINGS, WAITING_FOR_HOST } from "../../src/game/words.js";

describe("landingModel", () => {
  it("offers New Game, then Settings and Credits, and says nothing of the game being in development", () => {
    const view = landingModel({});
    expect("developing" in view).toBe(false);
    expect(view.play).toEqual({ label: NEW_GAME });
    expect(view.play?.label).toBe("New Game");
    expect(view.resume).toBeUndefined();
    expect(view.waiting).toBeUndefined();
    expect(view.settings).toEqual({ label: "Settings" });
    expect(view.credits).toEqual({ label: "Credits" });
    expect([SETTINGS, CREDITS]).toEqual(["Settings", "Credits"]);
  });

  it("offers Resume first, with New Game as the second slab, where the browser keeps a game that can be resumed", () => {
    const view = landingModel({ save: "resume" });
    expect(view.resume).toEqual({ label: RESUME });
    expect(view.play).toEqual({ label: NEW_GAME, second: true });
    expect(view.stale).toBeUndefined();
    expect(view.confirm).toBeUndefined();
  });

  it("offers New Game alone over a game from another build of the town, with the one line that says why", () => {
    const view = landingModel({ save: "stale" });
    expect(view.resume).toBeUndefined();
    expect(view.play).toEqual({ label: NEW_GAME });
    expect(view.stale).toBe(SAVE_STALE);
  });

  it("asks before New Game replaces a game that can be resumed, in the buttons' place", () => {
    const view = landingModel({ save: "resume", confirming: true });
    expect(view.confirm).toEqual({ question: NEW_GAME_ASK, yes: NEW_GAME_YES, no: NEW_GAME_NO });
    expect(view.resume).toBeUndefined();
    expect(view.play).toBeUndefined();
    // Nothing to replace, nothing asked.
    expect(landingModel({ save: "none", confirming: true }).confirm).toBeUndefined();
  });

  it("turns Resume into a disabled Loading… and puts New Game away while its world loads", () => {
    const view = landingModel({ save: "resume", resuming: true });
    expect(view.resume).toEqual({ label: LOADING, busy: true });
    expect(view.play).toBeUndefined();
  });

  it("never offers a follower Resume: the world is the host's", () => {
    const view = landingModel({ follower: true, save: "resume" });
    expect(view.resume).toBeUndefined();
    expect(view.waiting).toBe(WAITING_FOR_HOST);
  });

  it("turns Play into a disabled Loading… the moment it is pressed", () => {
    const view = landingModel({ launching: true });
    expect(view.play).toEqual({ label: LOADING, busy: true });
    expect(LOADING).toBe("Loading…");
  });

  it("replaces Play with a waiting line for a follower, who is still waiting while the world loads", () => {
    for (const launching of [false, true]) {
      const view = landingModel({ follower: true, launching });
      expect(view.play).toBeUndefined();
      expect(view.waiting).toBe(WAITING_FOR_HOST);
    }
    expect(WAITING_FOR_HOST).toBe("Waiting for the host…");
  });

  it("offers Play whatever the build was given: a game with no server yet is played alone", () => {
    // The build's variables are no input of the model's at all; the engine's shell hides the party where there is no server.
    expect(Object.keys(landingModel({})).sort()).toEqual(["credits", "flashing", "play", "settings", "settingsPage"]);
  });
});

describe("the Settings entry", () => {
  it("is on every build, for a follower too, and carries the title screen's Settings page", () => {
    for (const input of [{}, { launching: true }, { follower: true }]) {
      const view = landingModel(input);
      expect(view.settings).toEqual({ label: "Settings" });
      expect(view.settingsPage.heading).toBe("Settings");
      expect(view.settingsPage.choices.map((c) => c.selected)).toEqual([true, false, false, false]);
      expect(view.settingsPage.mode.choices).toEqual([{ mode: "walk", label: "Walk", selected: true, disabled: false }]);
    }
  });

  it("paints the player's choice and Auto's pick on the Settings page, in the game's words for a session", () => {
    const view = landingModel({
      quality: { choice: "low", auto: { tier: "medium", probePending: false }, override: null, stored: true, modes: WALK_MODES },
    });
    expect(view.settingsPage.choices.map((c) => c.selected)).toEqual([false, false, false, true]);
    expect(view.settingsPage.lines).toEqual(["Auto picks Medium on this computer."]);
    expect(view.settingsPage.apply).toBe(undefined);
    const pending = landingModel({
      quality: { choice: "auto", auto: { tier: "medium", probePending: true }, override: null, stored: true, modes: WALK_MODES },
    });
    expect(pending.settingsPage.lines).toEqual(["Auto tests this computer when your next case starts."]);
  });
});

describe("the Settings row that plays the opening again", () => {
  it("says what it is in the game's words, and what pressing it does", () => {
    expect(REPLAY_OPENING).toBe("Play the opening again");
    expect(REPLAY_OPENING_QUEUED).toBe("The opening plays on your next Play.");
  });

  it("is not there for a first-timer, who has nothing to replay and cannot skip", () => {
    expect(landingModel({}).replay).toBeUndefined();
    expect("replay" in landingModel({})).toBe(false);
  });

  it("is offered where the opening has been seen, and says it is set once pressed", () => {
    expect(landingModel({ opening: "seen" }).replay).toEqual({ label: REPLAY_OPENING });
    expect(landingModel({ opening: "queued" }).replay).toEqual({ label: REPLAY_OPENING, line: REPLAY_OPENING_QUEUED });
  });

  it("is not offered to a follower, whose party never plays it", () => {
    expect(landingModel({ opening: "seen", follower: true }).replay).toBeUndefined();
    expect(landingModel({ opening: "queued", follower: true }).replay).toBeUndefined();
  });
});

describe("landingPanelFocus", () => {
  it("leaves only the panel showing reachable, so no hidden control can be tabbed to or pressed", () => {
    expect(landingPanelFocus(null, "home").inert).toEqual(["settings", "credits"]);
    expect(landingPanelFocus("home", "settings").inert).toEqual(["home", "credits"]);
    expect(landingPanelFocus("home", "credits").inert).toEqual(["home", "settings"]);
  });

  it("takes focus into a panel as it opens and back to its entry as it closes, and not on a page load", () => {
    expect(landingPanelFocus("home", "settings").focus).toEqual({ into: "settings" });
    expect(landingPanelFocus("settings", "home").focus).toEqual({ entry: "settings" });
    expect(landingPanelFocus("credits", "home").focus).toEqual({ entry: "credits" });
    expect(landingPanelFocus(null, "settings").focus).toBe(null);
    expect(landingPanelFocus("home", "home").focus).toBe(null);
  });
});
