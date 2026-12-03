import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createFlashChoice, FLASH_KEY } from "../../src/game/flashing.js";
import { LANDING_STYLE, WARNING_LINE } from "../../src/game/landing.js";
import { landingModel } from "../../src/game/landingModel.js";
import { FLASHING_CALM, FLASHING_DEVICE, FLASHING_HEAD, FLASHING_LINE } from "../../src/game/words.js";

const SOURCE = readFileSync(fileURLToPath(new URL("../../src/game/landing.ts", import.meta.url)), "utf8");

function store(start: Record<string, string> = {}) {
  const kept = new Map(Object.entries(start));
  return { kept, storage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } };
}

describe("the choice to play without the flashing", () => {
  it("is off until chosen, kept under the game's key, and taken back", () => {
    const s = store();
    const choice = createFlashChoice({ storage: () => s.storage, reducedMotion: () => false });
    expect(FLASH_KEY).toBe("capesorrow.calmFlashing");
    expect([choice.chosen(), choice.calm()]).toEqual([false, false]);
    choice.choose(true);
    expect(s.kept.get(FLASH_KEY)).toBe("1");
    expect(createFlashChoice({ storage: () => s.storage, reducedMotion: () => false }).calm()).toBe(true);
    choice.choose(false);
    expect(s.kept.has(FLASH_KEY)).toBe(false);
    expect(choice.calm()).toBe(false);
  });

  it("is calm wherever the device asks for reduced motion, whatever was chosen", () => {
    const choice = createFlashChoice({ storage: () => store().storage, reducedMotion: () => true });
    expect([choice.chosen(), choice.device(), choice.calm()]).toEqual([false, true, true]);
  });

  it("holds for the visit where the browser keeps nothing, and a page that cannot be asked counts as not asking", () => {
    const choice = createFlashChoice({
      storage: () => {
        throw new Error("blocked");
      },
      reducedMotion: () => {
        throw new Error("no window");
      },
    });
    expect(choice.calm()).toBe(false);
    choice.choose(true);
    expect([choice.chosen(), choice.calm()]).toEqual([true, true]);
  });
});

describe("the warning on the title page", () => {
  it("says in plain words what is coming and offers the calm version", () => {
    expect(FLASHING_HEAD).toBe("Warning");
    expect(FLASHING_LINE).toBe("This game contains flashing images and sudden sounds.");
    expect(FLASHING_CALM).toBe("Play without flashing");
    expect(FLASHING_DEVICE).toBe("Reduced motion is on, so it plays without flashing.");
    expect(landingModel({}).flashing).toEqual({ head: FLASHING_HEAD, line: FLASHING_LINE, choice: { label: FLASHING_CALM, on: false } });
    expect(landingModel({ calmFlashing: { chosen: true, device: false } }).flashing.choice).toEqual({ label: FLASHING_CALM, on: true });
    // The device's own setting leaves nothing to choose.
    const device = landingModel({ calmFlashing: { chosen: false, device: true } }).flashing;
    expect([device.choice, device.device]).toEqual([undefined, FLASHING_DEVICE]);
  });

  it("is there on every build and visit, a follower's and a loading one too", () => {
    for (const input of [{}, { launching: true }, { follower: true }]) expect(landingModel(input).flashing.line).toBe(FLASHING_LINE);
  });

  it("stands in the corner and before Play in the page, and is read out with its choice", () => {
    expect(SOURCE).toContain("home.append(title, warning, dynamic);");
    expect(SOURCE).toContain('box.setAttribute("aria-describedby", "flashing-line");');
    expect(SOURCE).toContain('warning.setAttribute("aria-labelledby", "flashing-head");');
    // A shape beside the words, so it is not colour alone that says it is a warning.
    expect(SOURCE).toContain('sign.textContent = "\\u26a0\\ufe0e";');
    const css = LANDING_STYLE.slice(LANDING_STYLE.indexOf(".landing .flashing {"));
    // A see-through panel with an amber line down its left, and the letters' own shadow.
    const box = css.slice(0, css.indexOf("}"));
    expect(box).toContain("background: linear-gradient(90deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0))");
    expect(box).toContain(`border-left: 2px solid ${WARNING_LINE}`);
    expect(box).toContain("text-align: left");
    // In the corner, out of the flow: the title and the controls stand where they stand without it.
    expect(box).toContain("position: absolute; left: 0.75rem; bottom: 0.75rem;");
    expect(box).toContain("text-shadow:");
  });
});

describe("the party box on the title page", () => {
  it("is small and soft in the opposite corner, and the warning stands above it on a narrow window", () => {
    const css = LANDING_STYLE.slice(LANDING_STYLE.indexOf("body .roster {"));
    const box = css.slice(0, css.indexOf("}"));
    expect(box).toContain("left: auto");
    expect(box).toContain("border: none;");
    expect(box).toContain("backdrop-filter: none");
    const narrow = LANDING_STYLE.slice(LANDING_STYLE.indexOf("@media (max-width: 599px) {"));
    expect(narrow.slice(0, narrow.indexOf("\n  }\n"))).toContain(".landing .flashing { bottom: calc(var(--roster-height, 0px) + 1rem); }");
    // Stacked, both begin at the same left edge.
    expect(narrow.slice(0, narrow.indexOf("\n  }\n"))).toContain("left: 0.75rem; right: auto;");
  });

  it("has Invite as words alone, underlined, over the engine's own button", () => {
    const at = LANDING_STYLE.indexOf("body .roster button.create,");
    const invite = LANDING_STYLE.slice(at, LANDING_STYLE.indexOf("}", at));
    expect(invite).toContain("background: none; border-color: transparent;");
    expect(invite).toContain("text-decoration: underline;");
    // The engine's class for it, which these rules lean on.
    expect(readFileSync(fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/roster.ts", import.meta.url)), "utf8")).toContain('invite.className = "create";');
  });
});
