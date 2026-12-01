import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom, type StandInElement } from "@csarkosh/engine/testing/standInDom";
import { renderLanding } from "../../src/game/landing.js";
import { landingModel } from "../../src/game/landingModel.js";
import { LOADING, PLAY } from "../../src/game/words.js";

/**
 * The title page's buttons across a repaint. The shell repaints the page while it stands (the GPU's signals coming in, about 2 s into a
 * first visit, and Play itself): a press begun on a button that a repaint then takes out of the page is never a click, so an early Play did
 * nothing. The buttons are the same elements from one repaint to the next.
 */

function landing() {
  const doc = installStandInDom();
  const container = doc.createElement("div");
  doc.body.append(container);
  const handlers = { onCreate: vi.fn(), onSettings: vi.fn(), onChooseTier: vi.fn(), onChooseMode: vi.fn(), onCredits: vi.fn(), onBack: vi.fn() };
  const handle = renderLanding(asHtml(container), landingModel({}), handlers, "home");
  const play = (): StandInElement | undefined => container.descendants().find((el) => el.tagName === "BUTTON" && el.id === "create");
  const secondary = (name: string): StandInElement | undefined => container.descendants().find((el) => el.tagName === "BUTTON" && el.classList.contains(name));
  return { container, handlers, handle, play, secondary };
}

describe("the title page's buttons across a repaint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps Play the same element, in the page, so a press begun before the repaint is a click after it", () => {
    const { handle, handlers, play } = landing();
    const before = play();
    expect(before?.textContent).toBe(PLAY);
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
    expect([play()?.textContent, play()?.disabled]).toEqual([PLAY, false]);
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
