import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom, type StandInElement } from "@csarkosh/engine/testing/standInDom";
import { renderLanding } from "../../src/game/landing.js";
import { landingModel } from "../../src/game/landingModel.js";
import { LOADING, NEW_GAME, NEW_GAME_ASK, RESUME, REPLAY_OPENING, REPLAY_OPENING_QUEUED, SAVE_STALE } from "../../src/game/words.js";

/**
 * The title page's buttons across a repaint. The shell repaints the page while it stands (the GPU's signals coming in, about 2 s into a
 * first visit, and Play itself): a press begun on a button that a repaint then takes out of the page is never a click, so an early Play did
 * nothing. The buttons are the same elements from one repaint to the next.
 */

function landing() {
  const doc = installStandInDom();
  const container = doc.createElement("div");
  doc.body.append(container);
  const handlers = { onCreate: vi.fn(), onResume: vi.fn(), onConfirmNew: vi.fn(), onCancelNew: vi.fn(), onReplay: vi.fn(), onSettings: vi.fn(), onChooseTier: vi.fn(), onChooseMode: vi.fn(), onCredits: vi.fn(), onBack: vi.fn(), onCalmFlashing: vi.fn() };
  const handle = renderLanding(asHtml(container), landingModel({}), handlers, "home");
  const play = (): StandInElement | undefined => container.descendants().find((el) => el.tagName === "BUTTON" && el.id === "create");
  const button = (id: string): StandInElement | undefined => container.descendants().find((el) => el.tagName === "BUTTON" && el.id === id);
  const secondary = (name: string): StandInElement | undefined => container.descendants().find((el) => el.tagName === "BUTTON" && el.classList.contains(name));
  return { container, handlers, handle, play, button, secondary };
}

describe("the title page's buttons across a repaint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps Play the same element, in the page, so a press begun before the repaint is a click after it", () => {
    const { handle, handlers, play } = landing();
    const before = play();
    expect(before?.textContent).toBe(NEW_GAME);
    // The GPU's signals come in: the page is repainted with what the shell holds now.
    handle.setView(landingModel({ quality: { choice: "auto", auto: null, override: null, stored: false, mode: "walk", modes: { modes: [], initial: "walk", key: "k", restarts: "" } } }));
    expect(play()).toBe(before);
    expect(before?.isConnected).toBe(true);
    before?.click();
    expect(handlers.onCreate).toHaveBeenCalledTimes(1);
  });

  it("says Loading and takes no second press while the world builds, and is Play again after, still the same element", () => {
    const { handle, handlers, play } = landing();
    const button = play();
    handle.setView(landingModel({ launching: true }));
    expect(play()).toBe(button);
    expect([button?.textContent, button?.disabled]).toEqual([LOADING, true]);
    handle.setView(landingModel({}));
    expect([play()?.textContent, play()?.disabled]).toEqual([NEW_GAME, false]);
    play()?.click();
    expect(handlers.onCreate).toHaveBeenCalledTimes(1);
  });

  it("gives a follower no Play, and gives it back as the same element when the follower plays alone again", () => {
    const { handle, play } = landing();
    const button = play();
    handle.setView(landingModel({ follower: true }));
    expect(play()).toBeUndefined();
    handle.setView(landingModel({}));
    expect(play()).toBe(button);
  });

  it("keeps Settings and Credits the same elements too, each answering once a press", () => {
    const { handle, handlers, secondary } = landing();
    const settings = secondary("settings");
    const credits = secondary("credits");
    handle.setView(landingModel({}));
    expect(secondary("settings")).toBe(settings);
    expect(secondary("credits")).toBe(credits);
    credits?.click();
    expect(handlers.onCredits).toHaveBeenCalledTimes(1);
  });
});

describe("Resume and New Game's question across a repaint", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The home panel's controls, in order, by id or class. */
  const controls = (container: StandInElement): string[] =>
    container
      .descendants()
      .find((el) => el.className === "controls")!
      .children.map((el) => el.id || el.className);

  it("puts Resume first and New Game under it as the second slab, each the same element across a repaint", () => {
    const { container, handle, handlers, play, button } = landing();
    handle.setView(landingModel({ save: "resume" }));
    expect(controls(container).slice(0, 2)).toEqual(["resume", "create"]);
    const resume = button("resume");
    expect([resume?.textContent, play()?.textContent, play()?.className]).toEqual([RESUME, NEW_GAME, "second"]);
    handle.setView(landingModel({ save: "resume" }));
    expect(button("resume")).toBe(resume);
    resume?.click();
    expect(handlers.onResume).toHaveBeenCalledTimes(1);
    expect(handlers.onCreate).not.toHaveBeenCalled();
  });

  it("asks in the buttons' place, and gives the same Resume and New Game back when the question goes", () => {
    const { container, handle, handlers, play, button } = landing();
    handle.setView(landingModel({ save: "resume" }));
    const [resume, create] = [button("resume"), play()];
    handle.setView(landingModel({ save: "resume", confirming: true }));
    expect(controls(container).slice(0, 3)).toEqual(["new-game-ask", "confirm-new", "cancel-new"]);
    expect(container.descendants().find((el) => el.id === "new-game-ask")?.textContent).toBe(NEW_GAME_ASK);
    button("cancel-new")?.click();
    button("confirm-new")?.click();
    expect([handlers.onCancelNew.mock.calls.length, handlers.onConfirmNew.mock.calls.length]).toEqual([1, 1]);
    handle.setView(landingModel({ save: "resume" }));
    expect([button("resume"), play()]).toEqual([resume, create]);
  });

  it("offers New Game alone over a game from another build, with the line under it", () => {
    const { container, handle, play, button } = landing();
    handle.setView(landingModel({ save: "stale" }));
    expect(button("resume")).toBeUndefined();
    expect(play()?.className).toBe("");
    expect(controls(container).slice(0, 2)).toEqual(["create", "stale"]);
    expect(container.descendants().find((el) => el.className === "stale")?.textContent).toBe(SAVE_STALE);
  });

  it("says Loading on Resume while its world builds, and takes no second press", () => {
    const { handle, play, button } = landing();
    handle.setView(landingModel({ save: "resume" }));
    const resume = button("resume");
    handle.setView(landingModel({ save: "resume", resuming: true }));
    expect(button("resume")).toBe(resume);
    expect([resume?.textContent, resume?.disabled]).toEqual([LOADING, true]);
    expect(play()).toBeUndefined();
  });
});

describe("the warning of flashing images across a repaint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps its nodes and the checkbox's state, so a press begun before a repaint is answered after it", () => {
    const { container, handlers, handle } = landing();
    const find = (): StandInElement[] => container.descendants().filter((el) => el.className === "flashing").flatMap((el) => [el, ...el.descendants()]);
    const nodes = find();
    const box = nodes.find((el) => el.tagName === "INPUT") as StandInElement & { checked: boolean };
    expect(nodes[0]!.tagName).toBe("SECTION");
    expect(box.checked).toBe(false);
    handle.setView(landingModel({ launching: true }));
    handle.setView(landingModel({ opening: "seen" }));
    const after = find();
    expect(after.length).toBe(nodes.length);
    expect(after.every((el, i) => el === nodes[i])).toBe(true);
    box.checked = true;
    box.dispatch("change");
    expect(handlers.onCalmFlashing.mock.calls).toEqual([[true]]);
    // The page's answer, and any repaint after it, has it checked still.
    for (const launching of [false, true]) handle.setView(landingModel({ launching, calmFlashing: { chosen: true, device: false } }));
    expect(box.checked).toBe(true);
    // Between the title and the controls, before the Settings panel's row and Play in keyboard order.
    const home = container.descendants().find((el) => el.className === "panel home")!;
    expect(home.children.map((el) => el.className || el.tagName)).toEqual(["H1", "flashing", "controls"]);
  });

  it("is the sign beside the words: the heading, the sentence and the choice, as they are said", () => {
    const { container, handle } = landing();
    const warning = container.descendants().find((el) => el.className === "flashing")!;
    const [sign, said] = warning.children;
    expect(warning.children).toHaveLength(2);
    expect([sign!.className, sign!.textContent, sign!.getAttribute("aria-hidden")]).toEqual(["sign", "\u26a0\ufe0e", "true"]);
    const shown = (): string[] => said!.children.filter((el) => !el.hidden && el.style.display !== "none").map((el) => `${el.tagName} ${el.textContent}`);
    expect(shown()).toEqual(["H2 Warning", "P This game contains flashing images and sudden sounds.", "LABEL Play without flashing"]);
    handle.setView(landingModel({ calmFlashing: { chosen: false, device: true } }));
    expect(shown()).toEqual(["H2 Warning", "P This game contains flashing images and sudden sounds.", "P Reduced motion is on, so it plays without flashing."]);
    // What the section and the checkbox are named and described by is in it.
    expect(warning.descendants().filter((el) => el.id !== "").map((el) => el.id)).toEqual(["flashing-head", "flashing-line"]);
  });

  it("has a line in the choice's place where the device asks for reduced motion", () => {
    const { container, handle } = landing();
    const box = container.descendants().find((el) => el.tagName === "INPUT")!;
    handle.setView(landingModel({ calmFlashing: { chosen: false, device: true } }));
    expect(box.ancestry().some((el) => el.hidden)).toBe(true);
    handle.setView(landingModel({}));
    expect(box.ancestry().some((el) => el.hidden)).toBe(false);
  });
});

describe("the Settings panel's row that plays the opening again", () => {
  afterEach(() => vi.unstubAllGlobals());

  const replay = (container: StandInElement): StandInElement | undefined => container.descendants().find((el) => el.tagName === "BUTTON" && el.classList.contains("replay"));
  const settingsPanel = (container: StandInElement): StandInElement => container.descendants().find((el) => el.classList.contains("panel") && el.classList.contains("settings"))!;
  /** The panel's controls in keyboard order. */
  const order = (container: StandInElement): string[] =>
    settingsPanel(container)
      .descendants()
      .filter((el) => el.tagName === "SELECT" || el.tagName === "BUTTON")
      .map((el) => (el.tagName === "SELECT" ? `select.${el.name}` : el.classList.contains("replay") ? "replay" : el.className.split(" ")[0]!));
  const shown = (el: StandInElement | undefined): boolean => el !== undefined && el.ancestry().every((n) => !n.hidden && n.style.display !== "none");

  it("is not shown for a first-timer", () => {
    const { container } = landing();
    expect(shown(replay(container))).toBe(false);
  });

  it("is a button with the row's words, shown where the opening has been seen, and a press is the page's to answer", () => {
    const { container, handle, handlers } = landing();
    handle.setPanel("settings");
    handle.setView(landingModel({ opening: "seen" }));
    const button = replay(container);
    expect(shown(button)).toBe(true);
    expect(button?.textContent).toBe(REPLAY_OPENING);
    button?.click();
    expect(handlers.onReplay).toHaveBeenCalledTimes(1);
  });

  it("says under the button that the opening plays at the next Play, once pressed, and stays the same element", () => {
    const { container, handle } = landing();
    handle.setPanel("settings");
    handle.setView(landingModel({ opening: "seen" }));
    const button = replay(container);
    const line = (): string => settingsPanel(container).descendants().find((el) => el.classList.contains("replay-line"))?.textContent ?? "none";
    expect(line()).toBe("");
    handle.setView(landingModel({ opening: "queued" }));
    expect(replay(container)).toBe(button);
    expect(line()).toBe(REPLAY_OPENING_QUEUED);
    // The line stands under the button.
    const kids = settingsPanel(container).descendants();
    expect(kids.indexOf(kids.find((el) => el.classList.contains("replay-line"))!)).toBe(kids.indexOf(button!) + 1);
    // Pressed again, nothing more is asked of the page than a press: the row stays as it was.
    button?.click();
    expect(line()).toBe(REPLAY_OPENING_QUEUED);
  });

  it("goes again where a party forms, and comes back as the same element", () => {
    const { container, handle } = landing();
    handle.setView(landingModel({ opening: "seen" }));
    const button = replay(container);
    handle.setView(landingModel({ opening: "seen", follower: true }));
    expect(shown(replay(container))).toBe(false);
    handle.setView(landingModel({ opening: "seen" }));
    expect(replay(container)).toBe(button);
    expect(shown(button)).toBe(true);
  });

  it("stands in the panel's keyboard order after the mode and before Apply and Back", () => {
    const { container, handle } = landing();
    handle.setView(landingModel({ opening: "seen" }));
    const keys = order(container);
    expect(keys.indexOf("replay")).toBeGreaterThan(keys.indexOf("select.mode"));
    expect(keys.indexOf("replay")).toBeLessThan(keys.indexOf("back"));
    expect(keys.indexOf("replay")).toBeLessThan(keys.indexOf("apply"));
  });
});
