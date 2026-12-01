import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { COLD_BARE_CLASS, COLD_BARE_STYLE, createColdChrome } from "../../src/game/coldOpen/coldChrome.js";

/** The scene's own style rule, scoped to a class on the body while the cold open or its card is up. */

describe("the cold open's style rule", () => {
  it("hides the engine's sound and pause buttons only where a mouse can hover, and only under the scene's class", () => {
    expect(COLD_BARE_STYLE).toContain("@media (hover: hover) and (pointer: fine)");
    expect(COLD_BARE_STYLE).toContain(`body.${COLD_BARE_CLASS} .mute`);
    expect(COLD_BARE_STYLE).toContain(`body.${COLD_BARE_CLASS} .walk-hud .pause`);
    expect(COLD_BARE_STYLE).toContain("display: none");
    // Nothing else is hidden: not the touch layer's own pause, the pause panel, the map or the lamp.
    expect(COLD_BARE_STYLE).not.toMatch(/\.touch|pausemenu|\.mapbtn|\.lamp/);
    // Every selector is under the class: a rule outside it would reach the detective's play.
    for (const rule of COLD_BARE_STYLE.match(/[^{}]+\{[^}]*\}/g) ?? []) {
      const selector = rule.replace(/@media[^{]*\{/, "").split("{")[0]!;
      for (const one of selector.split(",")) if (one.trim() !== "") expect(one.trim().startsWith(`body.${COLD_BARE_CLASS} `)).toBe(true);
    }
  });

  it("is the engine's own class names, which it is the scene's to read and never to edit", () => {
    expect(COLD_BARE_CLASS).toBe("cold-open-bare");
  });
});

describe("the class on the body", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is put on with its rule, and taken off with it, whatever the number of times either is called", () => {
    const doc = installStandInDom();
    const chrome = createColdChrome(doc as unknown as Document);
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(false);
    chrome.on();
    chrome.on();
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(true);
    expect(doc.body.children.filter((c) => c.tagName === "STYLE")).toHaveLength(1);
    expect(doc.body.children.find((c) => c.tagName === "STYLE")?.textContent).toBe(COLD_BARE_STYLE);
    chrome.off();
    chrome.off();
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(false);
    expect(doc.body.children.filter((c) => c.tagName === "STYLE")).toHaveLength(0);
    chrome.on();
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(true);
    asHtml(doc.body);
  });
});
