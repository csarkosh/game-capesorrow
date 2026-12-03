import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom, type StandInVideo } from "@csarkosh/engine/testing/standInDom";
import { createPortAshtonPage, PORTASHTON_PAGE } from "../src/page.js";
import { PORTASHTON_IDENTITY } from "../src/identity.js";
import { creditsEntries } from "../src/game/credits.js";
import { EMPTY_GAME, WALK_MODES } from "../src/game.js";
import { COLD_LOOK, COLD_LOOKS } from "../src/game/coldOpen/coldGame.js";
import { COLD_LOOK_NAMES, sayColdOpen } from "../src/game/coldOpen/coldOpenCommand.js";
import type { ColdOpenHooks } from "../src/game/coldOpen/coldOpen.js";
import { DRIVE_LOOK } from "../src/game/driveIn/driveInGame.js";
import { driveInStart } from "../src/game/driveIn/driveWorld.js";
import { HANDOVER_S } from "../src/game/driveIn/lines.js";
import { townStart } from "../src/sim/town/start.js";
import { worldWorkerName } from "../src/worldStart.js";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import "../src/terrain.js";

// The cold open's hooks on the page, as its session calls them; and whether the worlds have a run up the highway.
const cold = vi.hoisted(() => ({ hooks: null as ColdOpenHooks | null, run: true }));
vi.mock("../src/game/coldOpen/coldGame.js", async (original) => {
  const real = await original<typeof import("../src/game/coldOpen/coldGame.js")>();
  return { ...real, coldOpenGame: (...args: Parameters<typeof real.coldOpenGame>) => ((cold.hooks = args[0]), real.coldOpenGame(...args)) };
});
vi.mock("../src/sim/car/driveRun.js", async (original) => {
  const real = await original<typeof import("../src/sim/car/driveRun.js")>();
  return { ...real, driveRun: (seed: number, seconds: number) => (cold.run ? real.driveRun(seed, seconds) : null) };
});

/**
 * Port Ashford's page definition and its own of the page, as far as they can be held without a
 * DOM: what the shell reads of the definition, and what the page side does before a title page is
 * up. The title page's decisions are in `game/landingModel.test.ts`.
 */

/** The little of the shell's host the page side reads while no title page is up: the telemetry a saved mode is told to. */
function fakeHost() {
  const events: { name: string; data: unknown }[] = [];
  const host = { telemetry: { event: (name: string, data: unknown) => events.push({ name, data }) } };
  return { host: host as never, events };
}

describe("Port Ashford's identity", () => {
  it("is the game's name, the word for a session, a nameless player, its storage prefix and its desktop token", () => {
    // `storage` keeps the game's former name on purpose: saved settings are stored in the browser under it.
    expect(PORTASHTON_IDENTITY).toEqual({ title: "There’s something haunting Port Ashford", name: "Port Ashford", session: "case", player: "Detective", storage: "capesorrow", desktop: "PortAshford" });
    expect(PORTASHTON_PAGE.identity).toBe(PORTASHTON_IDENTITY);
  });
});

describe("the page definition", () => {
  it("stands the page for those turned away on no still, and credits the works the Credits screen does", () => {
    expect(PORTASHTON_PAGE.away.still()).toBeNull();
    expect(PORTASHTON_PAGE.away.credits()).toEqual(creditsEntries());
    expect(PORTASHTON_PAGE.away.credits().length).toBeGreaterThan(0);
  });

  it("names its own of the page as the side the shell makes", () => {
    expect(PORTASHTON_PAGE.side).toBe(createPortAshtonPage);
  });
});

describe("the page side before a title page is up", () => {
  it("has no title page, and a panel's address or a repaint with none is nothing to do", () => {
    const side = createPortAshtonPage(fakeHost().host);
    expect(side.landingUp()).toBe(false);
    expect(() => side.showPanel({ kind: "settings" })).not.toThrow();
    expect(() => side.showPanel({ kind: "credits" })).not.toThrow();
    expect(() => side.repaint()).not.toThrow();
    expect(() => side.left()).not.toThrow();
    expect(() => side.turnedAway()).not.toThrow();
  });

  it("starts in the game's initial mode, keeps a mode of its list and tells telemetry, and ignores a value that is not one", () => {
    const { host, events } = fakeHost();
    const side = createPortAshtonPage(host);
    expect(side.mode()).toBe(WALK_MODES.initial);
    side.saveMode("not-a-mode");
    expect(events).toEqual([]);
    side.saveMode("walk");
    expect(events).toEqual([{ name: "settings", data: { mode: "walk" } }]);
    expect(side.mode()).toBe("walk");
  });

  it("carries nothing into a session before Play, and opens every session with the opening", () => {
    const doc = installStandInDom();
    vi.stubGlobal("location", { href: "http://localhost:5174/case/abc", search: "" });
    const side = createPortAshtonPage(fakeHost().host);
    expect(side.carriesToGame()).toBe(false);
    // A session no Play on this page started (a follower, a game's own address) is opened all the same, over the page.
    const container = asHtml(doc.createElement("div"));
    const opening = side.openingFor(container, true);
    expect(opening).not.toBeNull();
    expect(typeof opening?.launched).toBe("function");
    expect(typeof opening?.readout).toBe("function");
    expect(typeof opening?.tierDecided).toBe("function");
    expect(typeof opening?.told).toBe("function");
    expect(doc.body.querySelector("div.opening")).not.toBeNull();
    // Its start failed: it is gone, and nothing is carried.
    opening?.failed();
    expect(doc.body.querySelector("div.opening")).toBeNull();
    expect(side.carriesToGame()).toBe(false);
    vi.unstubAllGlobals();
  });

  it("plays the street's drift in the opening of a session joined by its own address, with no title page up before it", () => {
    const doc = installStandInDom();
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("location", { href: "http://localhost:5174/game/abc", search: "" });
    const side = createPortAshtonPage(fakeHost().host);
    // Straight to a game's address: the shell asks for the session's opening, and no title page was ever shown.
    const opening = side.openingFor(asHtml(doc.createElement("div")), true);
    const overlay = doc.body.querySelector("div.opening");
    const drift = overlay?.descendants().filter((c) => c.tagName === "VIDEO" && c.getAttribute("src") !== null) ?? [];
    // The drift is fetched for it (the same file Play's opening plays), so the load is not watched over black.
    expect(drift.length).toBeGreaterThan(0);
    expect(drift[0]!.getAttribute("src")).toMatch(/opening\.drift.*\.mp4/);
    opening?.failed();
    vi.unstubAllGlobals();
  });

  it("carries the title page into the session Play starts, and never back out of it", () => {
    installStandInDom();
    vi.stubGlobal("location", { href: "http://localhost:5174/", search: "" });
    const side = createPortAshtonPage(fakeHost().host);
    side.played();
    // From Play to the session's start the page changes with no veil: the opening carries it.
    expect(side.carriesToGame()).toBe(true);
    type Live = { live(): boolean; end(): void };
    const first = side.openingFor(undefined as never, false) as unknown as Live | null;
    expect(first?.live()).toBe(true);
    // Handed to its session, it carries nothing more: Back to the title page goes behind the veil.
    expect(side.carriesToGame()).toBe(false);
    // Each session gets its own opening, with its own plan and counts: the one handed before is ended.
    const second = side.openingFor(undefined as never, false) as unknown as Live | null;
    expect(second).not.toBe(first);
    expect(first?.live()).toBe(false);
    expect(second?.live()).toBe(true);
    second?.end();
    vi.unstubAllGlobals();
  });
});

describe("the session's game, as the shell reads it at each launch", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A page side with a title page's shell around it: a party or none, and the page's storage. */
  function sideWith(lobby: unknown, stored: Record<string, string> = {}) {
    installStandInDom();
    vi.stubGlobal("location", { href: "http://localhost:5174/", search: "" });
    const map = new Map(Object.entries(stored));
    vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) });
    return createPortAshtonPage({ telemetry: { event: () => undefined }, lobby } as never);
  }

  it("is the detective's before Play", () => {
    sideWith(null);
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
  });

  it("is the cold open, in the title's look, at a device's first Play alone", () => {
    const side = sideWith(null);
    side.played();
    const game = PORTASHTON_PAGE.game;
    expect(game).not.toBe(EMPTY_GAME);
    expect(game.look).toBe(COLD_LOOK);
    // The shell reads it again at the launch: the same game.
    expect(PORTASHTON_PAGE.game).toBe(game);
  });

  it("is the cold open in the look the console's coldopen asked for, and the built one when it asked for none", () => {
    sideWith(null);
    // The restart a replay asks for waits for a paint, which this page never has.
    vi.stubGlobal("requestAnimationFrame", () => 0);
    for (const name of COLD_LOOK_NAMES) {
      expect(sayColdOpen(true, [name])).toBeNull();
      expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOKS[name]);
    }
    expect(sayColdOpen(true)).toBeNull();
    expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
  });

  it("is the detective's in a party", () => {
    const side = sideWith({ state: { role: "host", members: [1, 2] } });
    side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
  });

  it("is the detective's at a Play once the cold open has been seen on this device", () => {
    const side = sideWith(null, { "capesorrow.coldOpen.seen": "1" });
    side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
  });
});

describe("the session after the cold open's card, as the shell launches it", () => {
  const TOKEN = "wall-shade";
  const seed = seedFromToken(TOKEN);
  const workers: { name: string | undefined; type: string | undefined }[] = [];
  afterEach(() => {
    vi.unstubAllGlobals();
    cold.run = true;
    workers.length = 0;
  });

  /** The page on a case's address with the cold open played to its end: `end` with its card, `endBare` with none. */
  function ended(how: "end" | "endBare", search = "", pathname = `/game/${TOKEN}`) {
    const doc = installStandInDom();
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    vi.stubGlobal("Worker", class { constructor(_url: unknown, o?: WorkerOptions) { workers.push({ name: o?.name, type: o?.type }); } });
    vi.stubGlobal("location", { href: `http://localhost:5174${pathname}${search}`, search, pathname });
    const host = { telemetry: { event: () => undefined }, lobby: null as unknown, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null };
    const side = createPortAshtonPage(host as never);
    side.played();
    expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
    cold.hooks!.catchBegun();
    cold.hooks![how]();
    /** What the shell does at a launch, in its order: the opening, the game, the world's worker, the game again. */
    const launch = () => {
      const opening = side.openingFor(undefined as never, false) as unknown as { end(): void } | null;
      const first = PORTASHTON_PAGE.game;
      PORTASHTON_PAGE.worldWorker();
      const game = PORTASHTON_PAGE.game;
      expect(game).toBe(first);
      return { opening, game, worker: workers.at(-1)! };
    };
    return { doc, host, side, launch };
  }

  it("is the drive in, its world made round the run's start, and the launch after it the detective's", () => {
    const p = ended("end");
    const start = driveInStart(seed, HANDOVER_S)!;
    const drive = p.launch();
    expect(drive.game.look).toBe(DRIVE_LOOK);
    expect(drive.game.startOf(seed)).toEqual(start);
    expect(drive.worker).toEqual({ name: worldWorkerName(start), type: "module" });
    expect(p.doc.body.querySelector("div.cold-card")).not.toBeNull();
    const next = p.launch();
    expect(next.game).toBe(EMPTY_GAME);
    expect(next.worker).toEqual({ name: "", type: "module" });
    expect(p.doc.body.querySelector("div.cold-card")).toBeNull();
    next.opening?.end();
  });

  it("goes by the seed the address names, as the session does", () => {
    const p = ended("end", "?cmd=seed%207");
    const start = driveInStart(seedFromToken("7"), HANDOVER_S)!;
    expect(p.launch().worker.name).toBe(worldWorkerName(start));
    expect(start).not.toEqual(driveInStart(seed, HANDOVER_S));
  });

  it("is the detective's, every part of it, in a world with no run, with no card, in a party, and at an address that is no session's", () => {
    const roads: [string, () => ReturnType<typeof ended>][] = [
      ["no run", () => ((cold.run = false), ended("end"))],
      ["no card", () => ended("endBare")],
      ["a party", () => { const p = ended("end"); p.host.lobby = { state: { role: "host", members: [1] } }; return p; }],
      ["no session's address", () => ended("end", "", "/")],
    ];
    for (const [road, go] of roads) {
      const { opening, game, worker } = go().launch();
      expect(game, road).toBe(EMPTY_GAME);
      expect(game.startOf(seed), road).toEqual(townStart(seed));
      expect(worker, road).toEqual({ name: "", type: "module" });
      opening?.end();
      cold.run = true;
    }
  });

  it("is the detective's after Back, at the address loaded again and at the next Play", () => {
    const p = ended("end");
    expect(p.launch().game.look).toBe(DRIVE_LOOK);
    p.side.showLanding(asHtml(p.doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never);
    PORTASHTON_PAGE.worldWorker();
    expect([PORTASHTON_PAGE.game, workers.at(-1)!.name]).toEqual([EMPTY_GAME, ""]);
    // Forward again, to the game's address with no Play.
    const forward = p.launch();
    expect(forward.game).toBe(EMPTY_GAME);
    forward.opening?.end();
    // Loaded again: a page that has had no Play.
    const again = createPortAshtonPage(p.host as never);
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    again.turnedAway();
  });
});

describe("coldskip on the title page's address, as Play reads it", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const sideAt = (search: string, stored: Record<string, string> = {}, lobby: unknown = null) => {
    installStandInDom();
    vi.stubGlobal("location", { href: "http://localhost:5174/", search });
    const map = new Map(Object.entries(stored));
    vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) });
    return { side: createPortAshtonPage({ telemetry: { event: () => undefined }, lobby } as never), map };
  };

  it("gives a first Play the detective's game under ?cmd=debug;coldskip, writes no flag, and the next Play without it is the scene", () => {
    vi.stubEnv("DEV", false);
    const { side, map } = sideAt("?cmd=debug;coldskip");
    side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    expect(map.size).toBe(0);
    vi.stubGlobal("location", { href: "http://localhost:5174/", search: "" });
    side.played();
    expect(PORTASHTON_PAGE.game).not.toBe(EMPTY_GAME);
  });

  it("is ignored in a production build without debug: the scene plays", () => {
    vi.stubEnv("DEV", false);
    const { side } = sideAt("?cmd=coldskip");
    side.played();
    expect(PORTASHTON_PAGE.game).not.toBe(EMPTY_GAME);
  });

  it("is honoured in a development build without debug", () => {
    vi.stubEnv("DEV", true);
    const { side } = sideAt("?cmd=coldskip");
    side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
  });

  it("is honoured with other entries around it", () => {
    vi.stubEnv("DEV", false);
    const { side } = sideAt("?cmd=debug;seed%20x;coldskip&tier=low");
    side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
  });

  it("leaves a party the detective's, and a seen flag as it was", () => {
    vi.stubEnv("DEV", false);
    const party = sideAt("?cmd=debug;coldskip", {}, { state: { role: "host", members: [1, 2] } });
    party.side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    const seen = sideAt("?cmd=debug;coldskip", { "capesorrow.coldOpen.seen": "1" });
    seen.side.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    expect(seen.map.get("capesorrow.coldOpen.seen")).toBe("1");
  });
});

describe("the Settings row that plays the opening again, as the page paints it", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("../src/game/landing.js");
  });

  /** A title page whose painter writes down what it is handed. */
  async function paintedWith(stored: Record<string, string>, lobby: unknown = null) {
    vi.resetModules();
    const doc = installStandInDom();
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("location", { href: "http://localhost:5174/", search: "" });
    const map = new Map(Object.entries(stored));
    vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) });
    const seen: { replay?: { label: string; line?: string } }[] = [];
    let handlers!: { onReplay(): void };
    vi.doMock("../src/game/landing.js", () => ({
      OPENING_STYLE: "",
      renderLanding: (_c: unknown, view: (typeof seen)[number], h: typeof handlers) => {
        seen.push(view);
        handlers = h;
        return { dispose: () => undefined, setView: (v: (typeof seen)[number]) => void seen.push(v), setPanel: () => undefined };
      },
    }));
    // A fresh module graph has no identity yet, which the flag's key reads: set as the shell does.
    (await import("@csarkosh/engine/identity")).setGameIdentity((await import("../src/identity.js")).PORTASHTON_IDENTITY);
    const { createPortAshtonPage: make } = await import("../src/page.js");
    const host = { telemetry: { event: () => undefined }, lobby, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null };
    const side = make(host as never);
    side.showLanding(asHtml(doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never);
    return { side, seen, press: () => handlers.onReplay(), map };
  }

  it("is not on the page of a first-timer", async () => {
    const { seen } = await paintedWith({});
    expect(seen.at(-1)?.replay).toBeUndefined();
  });

  it("is on it once the opening has been seen, and a press clears the flag and repaints the page with the line under the row", async () => {
    const { seen, press, map } = await paintedWith({ "capesorrow.coldOpen.seen": "1" });
    expect(seen.at(-1)?.replay).toEqual({ label: "Play the opening again" });
    press();
    expect(map.has("capesorrow.coldOpen.seen")).toBe(false);
    expect(seen.at(-1)?.replay).toEqual({ label: "Play the opening again", line: "The opening plays on your next Play." });
    // Pressed again: the same.
    press();
    expect(seen.at(-1)?.replay?.line).toBe("The opening plays on your next Play.");
  });

  it("is not on the page of a party's host or follower", async () => {
    for (const role of ["host", "client"]) {
      const { seen } = await paintedWith({ "capesorrow.coldOpen.seen": "1" }, { state: { role, members: [1, 2] } });
      expect(seen.at(-1)?.replay).toBeUndefined();
    }
  });
});

describe("the film behind the title page", () => {
  const FILM = { url: null as string | null, still: null as string | null };
  const fast = { effectiveType: "4g", saveData: false };

  /** A page side with a title page up on a stand-in container, the title assets and the title page's own drawing stubbed. */
  async function landingWith(video: string | null, still: string | null, connection = fast, reducedMotion = false) {
    vi.resetModules();
    const doc = installStandInDom();
    vi.stubGlobal("navigator", { connection });
    vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
    vi.stubGlobal("location", { search: "" });
    FILM.url = video;
    FILM.still = still;
    vi.doMock("../src/game/titleAssets.js", () => ({ titleVideoUrl: () => FILM.url, titleStillUrl: () => FILM.still }));
    vi.doMock("../src/game/landing.js", () => ({ OPENING_STYLE: "", renderLanding: () => ({ dispose: () => undefined, setView: () => undefined, setPanel: () => undefined }) }));
    const { createPortAshtonPage: make } = await import("../src/page.js");
    const host = {
      telemetry: { event: () => undefined }, lobby: null, launching: false,
      currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null,
    };
    const side = make(host as never);
    const container = doc.createElement("div");
    const shell = { play: () => undefined, join: () => false, toPanel: () => undefined, chooseTier: () => undefined, back: () => undefined };
    return { doc, side, container, handle: side.showLanding(asHtml(container) as HTMLDivElement, { kind: "home" } as never, shell as never) };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("../src/game/titleAssets.js");
    vi.doUnmock("../src/game/landing.js");
  });

  it("adds no video and no image while neither file exists", async () => {
    const { container } = await landingWith(null, null);
    expect(container.children.length).toBe(0);
  });

  it("lays an image with the still and a video, both from the assets", async () => {
    const { container } = await landingWith("/title-Ab12.mp4", "/title.still-Cd34.webp");
    expect(container.children.map((c) => c.tagName).sort()).toEqual(["IMG", "VIDEO"]);
    expect(container.children.find((c) => c.tagName === "IMG")!.getAttribute("src")).toBe("/title.still-Cd34.webp");
  });

  it("holds the film back before load, and fetches it after", async () => {
    vi.resetModules();
    const doc = installStandInDom();
    doc.readyState = "loading";
    vi.stubGlobal("navigator", { connection: fast });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("location", { search: "" });
    vi.doMock("../src/game/titleAssets.js", () => ({ titleVideoUrl: () => "/title-Ab12.mp4", titleStillUrl: () => "/s.webp" }));
    vi.doMock("../src/game/landing.js", () => ({ OPENING_STYLE: "", renderLanding: () => ({ dispose: () => undefined, setView: () => undefined, setPanel: () => undefined }) }));
    const { createPortAshtonPage: make } = await import("../src/page.js");
    const side = make({ telemetry: { event: () => undefined }, lobby: null, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false } as never);
    const container = doc.createElement("div");
    side.showLanding(asHtml(container) as HTMLDivElement, { kind: "home" } as never, {} as never);
    const video = container.children.find((c) => c.tagName === "VIDEO") as StandInVideo;
    expect(video.getAttribute("src")).toBeNull();
    doc.finishLoading();
    expect(video.getAttribute("src")).toBe("/title-Ab12.mp4");
  });

  it("never fetches the film on save-data or a slow connection", async () => {
    for (const connection of [{ effectiveType: "4g", saveData: true }, { effectiveType: "2g", saveData: false }]) {
      const { container } = await landingWith("/title-Ab12.mp4", "/s.webp", connection);
      const video = container.children.find((c) => c.tagName === "VIDEO") as StandInVideo;
      expect(video.getAttribute("src")).toBeNull();
    }
  });

  it("never fetches the film with reduced motion", async () => {
    const { container } = await landingWith("/title-Ab12.mp4", "/s.webp", fast, true);
    const video = container.children.find((c) => c.tagName === "VIDEO") as StandInVideo | undefined;
    expect(video?.getAttribute("src") ?? null).toBeNull();
  });

  it("stops the film for a visitor who is turned away", async () => {
    const { side, container } = await landingWith("/title-Ab12.mp4", "/s.webp");
    const video = container.children.find((c) => c.tagName === "VIDEO") as StandInVideo;
    expect(video.getAttribute("src")).toBe("/title-Ab12.mp4");
    side.turnedAway();
    expect(video.getAttribute("src")).toBeNull();
  });

  it("hands a playing film to the opening at Play, which lets its media go when it ends", async () => {
    const { side, container, doc } = await landingWith("/title-Ab12.mp4", "/s.webp");
    const video = container.children.find((c) => c.tagName === "VIDEO") as StandInVideo;
    // The film can play through: the loop shows it, playing.
    video.dispatch("canplaythrough");
    expect(video.paused).toBe(false);
    side.played();
    // Carried into the opening's overlay, still playing, and out of the title page.
    expect(container.children.includes(video)).toBe(false);
    expect(doc.body.querySelector("div.opening")?.descendants().includes(video)).toBe(true);
    expect(video.getAttribute("src")).toBe("/title-Ab12.mp4");
    expect(video.paused).toBe(false);
    // The opening ends (here, the visitor is turned away): the film is stopped and its media let go.
    side.turnedAway();
    expect(video.paused).toBe(true);
    expect(video.getAttribute("src")).toBeNull();
    expect(video.loads).toBeGreaterThan(0);
  });

  it("drops the film's download at Play when it was not yet playing, and removes both when the page is left", async () => {
    const { side, container, handle } = await landingWith("/title-Ab12.mp4", "/s.webp");
    const video = container.children.find((c) => c.tagName === "VIDEO") as StandInVideo;
    expect(video.getAttribute("src")).toBe("/title-Ab12.mp4");
    side.played();
    expect(video.getAttribute("src")).toBeNull();
    handle.dispose();
    expect(container.children.length).toBe(0);
  });
});
