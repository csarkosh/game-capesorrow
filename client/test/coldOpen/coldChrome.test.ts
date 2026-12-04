import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { engineFile } from "@csarkosh/engine/testing/engineFiles";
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

  it("names the body's class, which is the scene's own", () => {
    expect(COLD_BARE_CLASS).toBe("cold-open-bare");
  });

});

/** The source of one of the engine's files, from the installed package. */
const engineSource = (path: string): string => readFileSync(engineFile(path), "utf8");
const gameSource = (path: string): string => readFileSync(fileURLToPath(new URL(`../../src/${path}`, import.meta.url)), "utf8");

describe("the buttons the rule names, each by whose it is", () => {
  it("the sound button is the engine's: it still has the class `mute`, and the rule names it", () => {
    const engine = engineSource("src/game/muteButton.ts");
    expect(engine).toContain('button.className = "mute"');
    expect(engine).toMatch(/\n  \.mute \{/);
    expect(COLD_BARE_STYLE).toContain(`body.${COLD_BARE_CLASS} .mute`);
    // The key still presses it from the window, so hiding it leaves M working.
    expect(engine).toContain('window.addEventListener("keydown", onKeyDown)');
  });

  it("the pause button is the game's own (`hud.ts`): it still has the class `pause` under `walk-hud`, and the rule names it", () => {
    const hud = gameSource("hud.ts");
    expect(hud).toContain('pause.className = "pause"');
    expect(hud).toContain('root.className = "walk-hud"');
    expect(hud).toContain(".walk-hud .pause {");
    expect(COLD_BARE_STYLE).toContain(`body.${COLD_BARE_CLASS} .walk-hud .pause`);
  });

  it("the touch layer's own pause is the engine's, and the rule leaves it: it is the only way to pause on a touch screen", () => {
    expect(engineSource("src/game/touchControls.ts")).toContain('pause.className = "pause"');
    expect(COLD_BARE_STYLE).not.toContain(".touch");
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
