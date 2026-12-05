import { afterEach, describe, expect, it, vi } from "vitest";
import { StandInElement, asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { createWalkHud } from "../../src/hud.js";
import { HORN_LABEL, SPORT_LABEL, MAP_BUTTON_LABEL, PAUSE_LABEL } from "../../src/game/words.js";
import { HORN_HELD } from "../../src/game/car/hornKey.js";
import { SPORT, setDriving } from "../../src/game/car/sportMode.js";
import { WATCH_SEEN, resetWatch } from "../../src/game/hand/watchSeen.js";
import type { MapFrame } from "../../src/game/map/mapFeed.js";
import { CSS as MAP_CSS } from "../../src/game/map/mapCss.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetWatch();
  HORN_HELD.button = false;
});

const made = (hooks: { onPause(): void } | null = null): { container: StandInElement; hud: ReturnType<typeof createWalkHud> } => {
  const doc = installStandInDom();
  const container = doc.createElement("div");
  doc.body.append(container);
  return { container, hud: createWalkHud(asHtml(container), hooks) };
};

describe("the HUD's Pause button, as Day Hike's is", () => {
  it("shows the bars and the key that pauses, pauses when pressed, and goes on null", () => {
    let paused = 0;
    const { container, hud } = made({ onPause: () => paused++ });
    const pause = container.querySelector("button.pause") as StandInElement;
    expect(pause.getAttribute("aria-label")).toBe(PAUSE_LABEL);
    expect(pause.classList.contains("shown")).toBe(false);
    expect(hud.pause()).toBeNull();
    hud.setPause({ key: "Esc" });
    expect(pause.classList.contains("shown")).toBe(true);
    expect(pause.querySelector("span.key")?.textContent).toBe("Esc");
    expect(pause.querySelector("svg")).not.toBeNull();
    expect(hud.pause()).toEqual({ key: "Esc" });
    pause.click();
    expect(paused).toBe(1);
    hud.setPause(null);
    expect(pause.classList.contains("shown")).toBe(false);
    expect(hud.pause()).toBeNull();
    hud.dispose();
  });

  it("has no old text button at the top right, and the rules Day Hike's carry: top left under the mute button, round, faint, up under the pointer", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent;
    expect(css).toContain("top: calc(68px + env(safe-area-inset-top, 0px))");
    expect(css).toContain("left: calc(14px + env(safe-area-inset-left, 0px))");
    expect(css).toMatch(/\.walk-hud \.pause \{[^}]*height: 44px[^}]*border-radius: 22px[^}]*opacity: 0\.35/);
    expect(css).toContain(".walk-hud .pause:hover, .walk-hud .pause:focus-visible { opacity: 1; }");
    expect(css).not.toMatch(/\.walk-hud button \{/);
    expect(css).not.toContain("right: 12px");
    expect(container.querySelector("button.pause")?.textContent).toBe("");
    hud.dispose();
  });

  it("is pressed without a hook to no effect, and a status line alone has neither control", () => {
    const { container, hud } = made(null);
    expect(container.querySelector("button.pause")).toBeNull();
    expect(container.querySelector("div.lamp")).toBeNull();
    hud.setPause({ key: "Esc" });
    expect(hud.pause()).toBeNull();
    hud.dispose();
  });
});

describe("the HUD's lamp hint, as Day Hike's is", () => {
  it("sits at the bottom left, lit with the lamp, in Day Hike's rules", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent;
    expect(css).toContain("bottom: calc(60px + env(safe-area-inset-bottom, 0px))");
    expect(css).toMatch(/\.walk-hud \.lamp \{[^}]*padding: 6px 10px 6px 8px[^}]*border-radius: 22px[^}]*opacity: 0\.35/);
    expect(css).toContain(".walk-hud .lamp.lit { opacity: 1; box-shadow: 0 0 0 1px #ffd24d; }");
    hud.dispose();
  });

  it("shows only when the shell wants it and the game says which lamp it is, with the key, lit while the lamp is on, and goes on null", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const lamp = container.querySelector("div.lamp") as StandInElement;
    expect(hud.lamp()).toBeNull();
    // The shell asks for the hint; the game has not said which lamp F switches, so none shows.
    hud.setLamp({ key: "F", on: false });
    expect(lamp.classList.contains("shown")).toBe(false);
    hud.setLampKind("headlights");
    expect(lamp.classList.contains("shown")).toBe(true);
    expect(lamp.classList.contains("lit")).toBe(false);
    expect(lamp.querySelector("span.key")?.textContent).toBe("F");
    expect(hud.lamp()).toEqual({ kind: "headlights", key: "F", on: false });
    hud.setLamp({ key: "F", on: true });
    expect(lamp.classList.contains("lit")).toBe(true);
    expect(hud.lamp()).toEqual({ kind: "headlights", key: "F", on: true });
    hud.setLamp(null);
    expect(hud.lamp()).toBeNull();
    hud.setLamp({ key: "F", on: true });
    hud.setLampKind(null);
    expect(lamp.classList.contains("shown")).toBe(false);
    expect(lamp.classList.contains("lit")).toBe(false);
    hud.dispose();
  });

  it("swaps the torch for the car's headlights when the kind changes, and back, drawing each once", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const lamp = container.querySelector("div.lamp") as StandInElement;
    hud.setLamp({ key: "F", on: false });
    hud.setLampKind("lamp");
    const torch = lamp.querySelector("svg") as StandInElement;
    expect(torch.querySelector("path")?.getAttribute("d")).toContain("M8.5 3h7");
    hud.setLampKind("headlights");
    const beams = lamp.querySelector("svg") as StandInElement;
    expect(beams).not.toBe(torch);
    // The same strokes as the engine's icons, and three beams leaving a housing.
    for (const [k, v] of [["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "1.6"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"]] as const) {
      expect(beams.getAttribute(k), k).toBe(v);
      expect(torch.getAttribute(k), k).toBe(v);
    }
    expect(beams.descendants().filter((e) => e.tagName === "PATH")).toHaveLength(4);
    expect(lamp.querySelectorAll("svg")).toHaveLength(1);
    expect(lamp.querySelector("span.key")?.textContent).toBe("F");
    hud.setLampKind("lamp");
    expect(lamp.querySelector("svg")).toBe(torch);
    hud.dispose();
  });
});

describe("the HUD's map button", () => {
  const frame = (over: Partial<MapFrame> = {}): MapFrame => ({ seed: 1, x: 0, z: 0, heading: 0, driving: false, place: 0, hour: 12, engaged: true, touch: false, rtt: null, ...over });

  it("stands under the lamp's hint with the same gap as the Pause button is under the mute, with a map icon and a G key cap", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent;
    // The button at 14 px from the bottom, 36 px tall; the lamp's hint 10 px above it.
    expect(css).toMatch(/\.walk-hud \.mapbtn \{[^}]*bottom: calc\(14px \+ env\(safe-area-inset-bottom, 0px\)\)[^}]*padding: 6px 10px 6px 8px[^}]*border-radius: 22px[^}]*opacity: 0\.35/);
    expect(14 + 36 + 10).toBe(60);
    const btn = container.querySelector("button.mapbtn") as StandInElement;
    expect(btn.getAttribute("aria-label")).toBe(MAP_BUTTON_LABEL);
    expect(btn.querySelector("span.key")?.textContent).toBe("G");
    expect(btn.getAttribute("aria-keyshortcuts")).toBe("G");
    expect(btn.querySelector("svg")?.querySelectorAll("path")).toHaveLength(3);
    // The lamp's hint comes before it, so that it is above it in the column.
    const root = container.children[1] as StandInElement;
    const order = root.children.map((c) => c.className);
    expect(order.indexOf("lamp")).toBeLessThan(order.indexOf("mapbtn"));
    hud.dispose();
  });

  it("shows with a player, is lit with the yellow ring while the watch is on, and goes when there is none", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { container, hud } = made({ onPause: () => undefined });
    const btn = container.querySelector("button.mapbtn") as StandInElement;
    expect(btn.classList.contains("shown")).toBe(false);
    hud.setMap(frame());
    expect(btn.classList.contains("shown")).toBe(true);
    expect(btn.classList.contains("lit")).toBe(false);
    WATCH_SEEN.on = true;
    hud.setMap(frame());
    expect(btn.classList.contains("lit")).toBe(true);
    expect((container.children[0] as StandInElement).textContent).toContain(".walk-hud .mapbtn.lit { opacity: 1; box-shadow: 0 0 0 1px #ffd24d; }");
    hud.setMap(null);
    expect(btn.classList.contains("shown")).toBe(false);
    hud.dispose();
  });

  it("flips the watch's switch when pressed, and on a touch screen stands over the touch layer's lamp button", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { container, hud } = made({ onPause: () => undefined });
    const btn = container.querySelector("button.mapbtn") as StandInElement;
    hud.setMap(frame());
    btn.click();
    expect(WATCH_SEEN.on).toBe(true);
    btn.click();
    expect(WATCH_SEEN.on).toBe(false);
    expect(btn.classList.contains("tap")).toBe(false);
    hud.setMap(frame({ touch: true }));
    expect(btn.classList.contains("tap")).toBe(true);
    const css = (container.children[0] as StandInElement).textContent ?? "";
    // As the touch layer's lamp button is drawn: 44 px round, no key, 10 px over it.
    expect(css).toMatch(/\.walk-hud \.mapbtn\.tap \{[^}]*bottom: calc\(208px \+ env\(safe-area-inset-bottom, 0px\)\)[^}]*width: 44px; height: 44px;[^}]*border-radius: 50%/);
    expect(css).toContain(".walk-hud .mapbtn.tap .key { display: none; }");
    hud.dispose();
  });

  it("never wears the touch layer's root class, whose full-screen rules would stretch it over the screen", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const btn = container.querySelector("button.mapbtn") as StandInElement;
    hud.setMap(frame({ touch: true }));
    expect(btn.classList.contains("touch")).toBe(false);
    expect((container.children[0] as StandInElement).textContent).not.toMatch(/\.mapbtn\.touch\b/);
    hud.dispose();
  });

  it("is no part of a status line alone", () => {
    const { container, hud } = made(null);
    expect(container.querySelector("button.mapbtn")).toBeNull();
    hud.dispose();
  });
});

describe("the HUD's horn control", () => {
  /** A pointer's event as the stand-in DOM fires it: the parts the control reads. */
  const pointer = (): { pointerId: number; stopPropagation(): void } => ({ pointerId: 3, stopPropagation: () => undefined });

  it("stands over the lamp's hint with the same gap, as a pill like it with a horn icon and an H key cap, and is a button", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent ?? "";
    // The lamp's hint is at 60 px and 36 px tall: 10 px above its top.
    expect(60 + 36 + 10).toBe(106);
    expect(css).toMatch(/\.walk-hud \.horn \{[^}]*bottom: calc\(106px \+ env\(safe-area-inset-bottom, 0px\)\)[^}]*padding: 6px 10px 6px 8px[^}]*pointer-events: auto; cursor: pointer[^}]*border-radius: 22px[^}]*opacity: 0\.35/);
    expect(css).toContain(".walk-hud .horn.lit, .walk-hud .horn.held { opacity: 1; box-shadow: 0 0 0 1px #ffd24d; }");
    const btn = container.querySelector("button.horn") as StandInElement;
    expect(btn.getAttribute("aria-label")).toBe(HORN_LABEL);
    expect(btn.getAttribute("aria-keyshortcuts")).toBe("H");
    expect(btn.querySelector("span.key")?.textContent).toBe("H");
    expect(btn.querySelector("svg")?.querySelectorAll("path")).toHaveLength(5);
    const root = container.children[1] as StandInElement;
    const order = root.children.map((c) => c.className);
    expect(order.indexOf("lamp")).toBeLessThan(order.indexOf("horn"));
    hud.dispose();
  });

  it("is shown only when asked, in the keyboard's style or the touch layer's, and lit while the horn sounds", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const btn = container.querySelector("button.horn") as StandInElement;
    expect(btn.classList.contains("shown")).toBe(false);
    hud.setHorn(true, false, false);
    expect(btn.classList.contains("shown")).toBe(true);
    expect(btn.classList.contains("tap")).toBe(false);
    expect(btn.classList.contains("lit")).toBe(false);
    hud.setHorn(true, false, true);
    expect(btn.classList.contains("lit")).toBe(true);
    hud.setHorn(true, true, false);
    expect(btn.classList.contains("tap")).toBe(true);
    expect(btn.classList.contains("lit")).toBe(false);
    hud.setHorn(false, true, true);
    expect(btn.classList.contains("shown")).toBe(false);
    expect(btn.classList.contains("tap")).toBe(false);
    expect(btn.classList.contains("lit")).toBe(false);
    hud.dispose();
  });

  it("is drawn as the touch layer's buttons are, over its lamp button, and moves the map button's touch form up while it shows", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent ?? "";
    // Over the stick, 44 px each with 10 px between: the Drive and Sport switch at 154 px, the touch layer's lamp button, the horn, the map button.
    expect(154 + 44 + 10).toBe(208);
    expect(208 + 44 + 10).toBe(262);
    expect(262 + 44 + 10).toBe(316);
    expect(css).toMatch(/\.walk-hud \.horn\.tap \{[^}]*bottom: calc\(262px \+ env\(safe-area-inset-bottom, 0px\)\)[^}]*z-index: 16[^}]*width: 44px; height: 44px;[^}]*border-radius: 50%/);
    expect(css).toContain(".walk-hud .horn.tap .key { display: none; }");
    expect(css).toContain(".walk-hud.horned .mapbtn.tap { bottom: calc(316px + env(safe-area-inset-bottom, 0px)); }");
    const root = container.children[1] as StandInElement;
    expect(root.classList.contains("horned")).toBe(false);
    hud.setHorn(true, true, false);
    expect(root.classList.contains("horned")).toBe(true);
    hud.setHorn(true, false, false);
    expect(root.classList.contains("horned")).toBe(false);
    hud.setHorn(true, true, false);
    hud.setHorn(false, true, false);
    expect(root.classList.contains("horned")).toBe(false);
    // Never the touch layer's own root class.
    expect((container.querySelector("button.horn") as StandInElement).classList.contains("touch")).toBe(false);
    hud.dispose();
  });

  it("holds the page's horn while pressed, and lets go on release, a cancel, a lost capture, or when it goes", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const btn = container.querySelector("button.horn") as StandInElement;
    hud.setHorn(true, false, false);
    for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) {
      const down = btn.dispatch("pointerdown", pointer() as never);
      expect(down.defaultPrevented).toBe(true);
      expect(HORN_HELD.button).toBe(true);
      expect(btn.classList.contains("held")).toBe(true);
      btn.dispatch(end);
      expect(HORN_HELD.button).toBe(false);
      expect(btn.classList.contains("held")).toBe(false);
    }
    btn.dispatch("pointerdown", pointer() as never);
    hud.setHorn(false, false, false);
    expect(HORN_HELD.button).toBe(false);
    expect(btn.classList.contains("held")).toBe(false);
    hud.dispose();
  });

  it("has no horn in a status line alone", () => {
    const { container, hud } = made(null);
    expect(container.querySelector("button.horn")).toBeNull();
    expect(() => hud.setHorn(true, true, true)).not.toThrow();
    hud.dispose();
  });
});

describe("the HUD's switch between Drive and Sport", () => {
  afterEach(() => setDriving(false));

  it("stands just under the headlights' control with the same gap, a pill like it with the selector's two letters and a Shift key cap, and is a button", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent ?? "";
    // The lamp's hint is at 60 px: 36 px of switch and a 10 px gap under it.
    expect(60 - 10 - 36).toBe(14);
    expect(css).toMatch(/\.walk-hud \.sport \{[^}]*bottom: calc\(14px \+ env\(safe-area-inset-bottom, 0px\)\)[^}]*height: 36px[^}]*border-radius: 22px[^}]*opacity: 0\.35/);
    // The map button, which is there on foot, goes over the horn (106 px, 36 px tall) meanwhile.
    expect(106 + 36 + 10).toBe(152);
    expect(css).toContain(".walk-hud.seated .mapbtn:not(.tap) { bottom: calc(152px + env(safe-area-inset-bottom, 0px)); }");
    const btn = container.querySelector("button.sport") as StandInElement;
    expect(btn.getAttribute("aria-label")).toBe(SPORT_LABEL);
    expect(btn.getAttribute("aria-keyshortcuts")).toBe("Shift");
    expect(btn.querySelector("span.key")?.textContent).toBe("Shift");
    expect(btn.querySelectorAll("span.mode").map((m) => m.textContent)).toEqual(["D", "S"]);
    hud.dispose();
  });

  it("is shown only while driving, with the letter in force lit, and is round on a touch screen just under the headlights' button, which goes up for it", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent ?? "";
    const btn = container.querySelector("button.sport") as StandInElement;
    const root = container.children[1] as StandInElement;
    const now = (): string[] => btn.querySelectorAll("span.mode").filter((m) => m.classList.contains("now")).map((m) => m.textContent ?? "");
    expect(btn.classList.contains("shown")).toBe(false);
    hud.setSport(true, false, false);
    expect([btn.classList.contains("shown"), btn.classList.contains("tap"), btn.classList.contains("lit")]).toEqual([true, false, false]);
    expect(root.classList.contains("seated")).toBe(true);
    expect(now()).toEqual(["D"]);
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    hud.setSport(true, true, true);
    expect([btn.classList.contains("tap"), btn.classList.contains("lit")]).toEqual([true, true]);
    expect(now()).toEqual(["S"]);
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    hud.setSport(false, true, false);
    expect([btn.classList.contains("shown"), btn.classList.contains("tap"), btn.classList.contains("lit"), root.classList.contains("seated")]).toEqual([false, false, false, false]);
    expect(css).toMatch(/\.walk-hud \.sport\.tap \{[^}]*bottom: calc\(154px \+ env\(safe-area-inset-bottom, 0px\)\)[^}]*width: 44px; height: 44px;[^}]*border-radius: 50%/);
    expect(css).toContain("html.cape-driving .touch .lamp { bottom: calc(208px + env(safe-area-inset-bottom, 0px)); }");
    hud.dispose();
  });

  it("changes the mode with a press, for a driver, and a status line alone has none", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const btn = container.querySelector("button.sport") as StandInElement;
    btn.click();
    expect(SPORT.on).toBe(false);
    setDriving(true);
    btn.click();
    expect(SPORT.on).toBe(true);
    btn.click();
    expect(SPORT.on).toBe(false);
    hud.dispose();
    const alone = made(null);
    expect(alone.container.querySelector("button.sport")).toBeNull();
    alone.hud.dispose();
  });
});

describe("the HUD's captions of what is heard", () => {
  it("has a second caption line for another voice, above hers, with a look of its own, both shown at once; neither sized to its words", () => {
    const { container, hud } = made();
    const column = container.querySelector("div.heards") as StandInElement;
    expect(column).not.toBeNull();
    // One column at the foot of the view: theirs first (above), hers under it.
    const inIt = column.querySelectorAll("div.heard");
    expect(inIt).toHaveLength(2);
    const [theirs, hers] = inIt as [StandInElement, StandInElement];
    expect(theirs.classList.contains("they")).toBe(true);
    expect(hers.classList.contains("they")).toBe(false);
    hud.setHeardThey("I always see you, little one.");
    hud.setHeard("No, no, no, no...");
    expect([theirs.textContent, theirs.style.opacity, hers.textContent, hers.style.opacity]).toEqual(["I always see you, little one.", "1", "No, no, no, no...", "1"]);
    hud.setHeardThey(null);
    expect([theirs.style.opacity, hers.style.opacity]).toEqual(["0", "1"]);
    // Empty, it takes no space in the column and keeps no old words: hers stands where it always did.
    expect(theirs.style.display).toBe("none");
    expect(theirs.textContent).toBe("");
    hud.setHeardThey("Found you.");
    expect([theirs.style.display, theirs.textContent, theirs.style.opacity]).toEqual(["", "Found you.", "1"]);
    // Its own look: not her colour; and no width or height fixed to the words (a translation may be longer).
    const css = (container.querySelector("style") as StandInElement).textContent ?? "";
    const rule = (sel: string): string => {
      const at = css.indexOf(`${sel} {`);
      return at < 0 ? "" : css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
    };
    const colour = (r: string): string | undefined => r.split(";").map((d) => d.trim()).find((d) => d.startsWith("color:"))?.slice(6).trim();
    expect(colour(rule(".walk-hud .heard.they"))).toBeDefined();
    expect(colour(rule(".walk-hud .heard.they"))).not.toBe(colour(rule(".walk-hud .heard")));
    for (const sel of [".walk-hud .heards", ".walk-hud .heard", ".walk-hud .heard.they"]) {
      expect(rule(sel), sel).not.toBe("");
      for (const d of rule(sel).split(";").map((x) => x.trim())) expect(d, sel).not.toMatch(/^(width|height):/);
    }
  });
});

describe("the paper menu card", () => {
  const card = (open: boolean): { look: string; title: string; open: boolean; lines: { key: string; name: string; blurb: string }[]; reopenKey: string } => ({
    look: "bar", title: "The Anchor", open, reopenKey: "E",
    lines: [{ key: "1", name: "Beer", blurb: "Local amber, on tap." }, { key: "2", name: "Water", blurb: "A tall glass, with ice." }],
  });
  it("shows the title, a line each with its key and its blurb, picks by index, closes, and brings the card back by its button", () => {
    const { container, hud } = made();
    const log: string[] = [];
    const on = { pick: (i: number) => log.push(`pick ${i}`), close: () => log.push("close"), reopen: () => log.push("reopen"), hover: (r: number) => log.push(`hover ${r}`) };
    hud.setMenu(card(true), on);
    const menu = container.querySelector("div.menu") as StandInElement;
    expect(menu.classList.contains("shown")).toBe(true);
    expect(menu.querySelector("h2")?.textContent).toBe("The Anchor");
    const lines = menu.querySelectorAll("li").map((li) => li.querySelector("button") as StandInElement);
    expect(lines.length).toBe(2);
    expect(lines[0]?.querySelector("span.key")?.textContent).toBe("1");
    expect(lines[0]?.querySelector("span.name")?.textContent).toBe("Beer");
    expect(lines[0]?.querySelector("span.blurb")?.textContent).toBe("Local amber, on tap.");
    // Held open as two pages, the first item on the left with the title, the second on the right with Not now and the keys' hint.
    expect(menu.querySelector("div.page.left")?.querySelector("h2")).not.toBeNull();
    expect(menu.querySelector("div.page.right")?.querySelector("button.close")).not.toBeNull();
    expect(menu.querySelector("p.hint.keys")?.querySelectorAll("kbd").length).toBe(6);
    hud.setMenuRow(1);
    expect(lines[1]?.classList.contains("marked")).toBe(true);
    expect(lines[0]?.classList.contains("marked")).toBe(false);
    lines[1]?.click();
    (menu.querySelector("button.close") as StandInElement).click();
    expect(log).toEqual(["pick 1", "close"]);
    const btn = container.querySelector("button.menubtn") as StandInElement;
    expect(btn.classList.contains("shown")).toBe(false);
    hud.setMenu(card(false), on);
    expect(btn.classList.contains("shown")).toBe(true);
    expect(container.querySelector("div.menu")?.classList.contains("shown")).toBe(false);
    btn.click();
    expect(log).toEqual(["pick 1", "close", "reopen"]);
    hud.setMenu(null);
    expect(btn.classList.contains("shown")).toBe(false);
    expect(container.querySelector("div.menu")?.classList.contains("shown")).toBe(false);
    hud.dispose();
  });
});

describe("the HUD's fade at the drive-in's hand-over", () => {
  /** The page's root as the HUD writes to it: its class and its style's custom properties. */
  const page = (doc: ReturnType<typeof installStandInDom>) => {
    const vars: Record<string, string> = {};
    const html = doc.createElement("html");
    Object.assign(doc, { documentElement: { classList: html.classList, style: { setProperty: (k: string, v: string) => void (vars[k] = v), removeProperty: (k: string) => void delete vars[k] } } });
    return { vars, html };
  };

  it("sets each part's level on the page with the reveal class while a reveal is set, and null clears both", () => {
    const doc = installStandInDom();
    const { vars, html } = page(doc);
    const container = doc.createElement("div");
    doc.body.append(container);
    const hud = createWalkHud(asHtml(container), { onPause: () => undefined });
    expect([hud.reveal(), html.classList.contains("cape-reveal"), vars]).toEqual([null, false, {}]);
    const r = { map: 1, gauges: 0.5, buttons: 0.125, hint: 0 };
    hud.setReveal(r);
    expect(hud.reveal()).toEqual(r);
    expect(html.classList.contains("cape-reveal")).toBe(true);
    expect(vars).toEqual({ "--cape-reveal-map": "1.000", "--cape-reveal-gauges": "0.500", "--cape-reveal-buttons": "0.125", "--cape-reveal-hint": "0.000" });
    hud.setReveal({ map: 1, gauges: 1, buttons: 0.75, hint: 0.25 });
    expect([vars["--cape-reveal-buttons"], vars["--cape-reveal-hint"]]).toEqual(["0.750", "0.250"]);
    hud.setReveal(null);
    expect([hud.reveal(), html.classList.contains("cape-reveal"), vars]).toEqual([null, false, {}]);
    // The HUD's going clears a fade still under way.
    hud.setReveal(r);
    hud.dispose();
    expect([html.classList.contains("cape-reveal"), vars]).toEqual([false, {}]);
  });

  it("fades the gauges, the buttons, the door's line and the hint by their levels, only under the reveal class", () => {
    const { container, hud } = made({ onPause: () => undefined });
    const css = (container.children[0] as StandInElement).textContent ?? "";
    const rules = (text: string): string[] => text.split("\n").filter((l) => l.includes("--cape-reveal-"));
    const all = [...rules(css), ...rules(MAP_CSS)];
    // Every fade is a filter under the page's reveal class alone: no element is a containing block outside a reveal.
    for (const rule of all) {
      expect(rule.split("{")[0]!.split(",").every((sel) => sel.trim().startsWith("html.cape-reveal ")), rule).toBe(true);
      expect(rule, rule).toMatch(/filter: opacity\(var\(--cape-reveal-(map|gauges|buttons|hint), 1\)\)/);
      expect(rule).not.toContain("transition");
    }
    const partOf = (selector: string): string | null => {
      const rule = all.find((r) => r.split("{")[0]!.split(",").some((s) => s.trim() === `html.cape-reveal ${selector}`));
      return rule === undefined ? null : (/--cape-reveal-(\w+)/.exec(rule)?.[1] ?? null);
    };
    expect([".capedash", ".capemap"].map(partOf)).toEqual(["map", "map"]);
    expect([".walk-hud .gauges", ".walk-hud .gauge-plate"].map(partOf)).toEqual(["gauges", "gauges"]);
    expect([".walk-hud .horn", ".walk-hud .sport", ".walk-hud .lamp", ".walk-hud .prompt", ".touch .lamp"].map(partOf)).toEqual(["buttons", "buttons", "buttons", "buttons", "buttons"]);
    expect(partOf(".walk-hud .flash")).toBe("hint");
    // The map button and the Pause button stand through the drive: no part of it.
    expect([".walk-hud .mapbtn", ".walk-hud .pause"].map(partOf)).toEqual([null, null]);
    // The car's map comes in by its fade alone, with no swing up from below: its swing is made instant, and is not begun again when the class goes, as a new animation's name would be.
    expect(MAP_CSS).toContain("html.cape-reveal .capemap.corner:not(.leaving), html.cape-reveal .capedash:not(.leaving) { animation-duration: 0s; }");
    hud.dispose();
  });
});
