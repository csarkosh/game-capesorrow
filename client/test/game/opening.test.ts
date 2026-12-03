import type { FilmTurn } from "../../src/game/filmTurn.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StandInElement, asHtml, installStandInDom, type StandInDocument, type StandInVideo } from "@csarkosh/engine/testing/standInDom";
import type { FilmFramesProbe } from "@csarkosh/engine/game/filmFrames";
import type { GameWorkerLink } from "@csarkosh/engine/game/gameWorkerLink";
import type { LoadManifest } from "@csarkosh/engine/game/loadManifest";
import { compileKey, type LoadFeed, type ReadoutInput } from "@csarkosh/engine/game/loadReadout";

// The readout the opening makes, watched: when it is made and what its first call is told (the totals it latches).
const made = vi.hoisted(() => ({ count: 0, first: [] as unknown[] }));
vi.mock("@csarkosh/engine/game/loadReadout", async (original) => {
  const real = await original<typeof import("@csarkosh/engine/game/loadReadout")>();
  return {
    ...real,
    createReadout: () => {
      made.count++;
      const inner = real.createReadout();
      let told = false;
      return (input: ReadoutInput) => {
        if (!told) made.first.push(structuredClone(input));
        told = true;
        return inner(input);
      };
    },
  };
});

import { createFootage, openingFootageUrls, type Footage } from "../../src/game/opening/footage.js";
import { createOpening, domPointer, pageResources, resourcePath, startLoadCheck, type PointerHold, type PortAshtonOpening, type ResourceEntry } from "../../src/game/opening/opening.js";
import { OPENING_WORDS } from "../../src/game/opening/openingWords.js";
import { ARRIVAL_MS } from "../../src/game/opening/openingModel.js";

const MB = 1_000_000;
/** A load list of four files a visit at the high tier fetches (100 MB), a film and a decoder file that are never counted. */
const MANIFEST: LoadManifest = {
  version: 1,
  files: {
    "assets/a-1.js": { bytes: 10 * MB, kind: "code" },
    "assets/b-2.glb": { bytes: 20 * MB, kind: "model" },
    "assets/c-3.ktx2": { bytes: 30 * MB, kind: "texture" },
    "assets/d-4.glb": { bytes: 40 * MB, kind: "model" },
    "assets/title-5.mp4": { bytes: 50 * MB, kind: "video" },
    "assets/zstddec-6.wasm": { bytes: 1 * MB, kind: "decoder" },
  },
  load: {
    low: ["assets/a-1.js"],
    medium: ["assets/a-1.js"],
    high: ["assets/a-1.js", "assets/b-2.glb", "assets/c-3.ktx2", "assets/d-4.glb", "assets/title-5.mp4", "assets/zstddec-6.wasm"],
  },
};
const PAGE = "https://games.csarko.sh/portashford/";
const URLS_FOR_PAGE = { move: "/opening.move-A1.mp4", drift: "/opening.drift-B2.mp4", still: "/opening.still-C3.webp" };
const at = (path: string): string => `${PAGE}${path}`;

/** A worker's link that holds `holding`, answering at once or when `answer` is called; it records the order it is used in. */
function fakeLink(holding: readonly string[], opts: { wait?: boolean } = {}) {
  const calls: string[] = [];
  const bytes: ((path: string, loaded: number) => void)[] = [];
  const done: ((path: string) => void)[] = [];
  let answer: () => void = () => undefined;
  const link: GameWorkerLink = {
    held: vi.fn((paths: readonly string[]) => {
      calls.push("held");
      const set = new Set(holding.filter((p) => paths.includes(p)));
      if (opts.wait !== true) return Promise.resolve(set);
      return new Promise<Set<string> | null>((resolve) => (answer = () => resolve(set)));
    }),
    onBytes: vi.fn((fn: (path: string, loaded: number) => void) => {
      calls.push("onBytes");
      bytes.push(fn);
      return () => undefined;
    }),
    onDone: vi.fn((fn: (path: string) => void) => {
      calls.push("onDone");
      done.push(fn);
      return () => undefined;
    }),
    prune: vi.fn(),
    off: vi.fn(),
  };
  return {
    link,
    calls,
    answer: () => answer(),
    post: (path: string, loaded: number) => bytes.forEach((fn) => fn(path, loaded)),
    finish: (path: string) => done.forEach((fn) => fn(path)),
  };
}

/** The engine's feed, driven by the test. */
function fakeFeed() {
  const compiled: ((n: number) => void)[] = [];
  const settled: ((ms: number) => void)[] = [];
  const built: ((done: number, total: number) => void)[] = [];
  const feed: LoadFeed = {
    compiled: (fn) => (compiled.push(fn), () => undefined),
    compileSettled: (fn) => (settled.push(fn), () => undefined),
    built: (fn) => (built.push(fn), () => undefined),
    adapter: "Test GPU",
    engineVersion: "0.2.51",
  };
  return {
    feed,
    compile: (n: number) => compiled.forEach((fn) => fn(n)),
    settle: (ms: number) => settled.forEach((fn) => fn(ms)),
    build: (done: number, total: number) => built.forEach((fn) => fn(done, total)),
  };
}

/** The session's handle as the shell launches it: ready when the test says, the cover's release and the controls' engage watched. */
function fakeHandle(engaged = true) {
  let ready: () => void = () => undefined;
  const release = vi.fn();
  const handle = {
    ready: new Promise<void>((resolve) => (ready = resolve)),
    cover: vi.fn(() => release),
    engage: vi.fn(() => Promise.resolve(engaged)),
  };
  return { handle, release, ready: () => ready() };
}

/** A pointer whose lock the test hands out and takes back. */
function fakePointer() {
  let holder: HTMLElement | null = null;
  const changes: (() => void)[] = [];
  const unheard = vi.fn();
  const pointer: PointerHold = {
    request: vi.fn((el: HTMLElement) => {
      holder = el;
    }),
    held: (el) => holder === el,
    release: vi.fn((el: HTMLElement) => {
      if (holder === el) holder = null;
    }),
    onChange: (fn) => (changes.push(fn), unheard),
  };
  return {
    pointer,
    unheard,
    holder: () => holder,
    /** Escape: the lock is let go. */
    lose: () => {
      holder = null;
      changes.forEach((fn) => fn());
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

type Setup = {
  doc: StandInDocument;
  opening: PortAshtonOpening;
  resources: (entries: ResourceEntry[]) => void;
  /** Whether the opening still listens to the page's record. */
  listening: () => boolean;
  ended: ReturnType<typeof vi.fn>;
  storage: Map<string, string>;
};

function setup(o: {
  manifest?: LoadManifest | null;
  link?: GameWorkerLink | null;
  footage?: (doc: StandInDocument) => Footage | null;
  stillOnly?: boolean;
  pointer?: (doc: StandInDocument) => PointerHold;
  stored?: Record<string, string>;
  prepare?: (doc: StandInDocument) => void;
  turn?: FilmTurn;
} = {}): Setup {
  const doc = installStandInDom();
  o.prepare?.(doc);
  const storage = new Map<string, string>(Object.entries(o.stored ?? {}));
  let heard: ((entries: readonly ResourceEntry[]) => void) | null = null;
  const ended = vi.fn();
  const opening = createOpening(asHtml(doc.body), {
    words: OPENING_WORDS,
    check: { manifest: Promise.resolve(o.manifest === undefined ? MANIFEST : o.manifest), link: Promise.resolve(o.link ?? null) },
    footage: o.footage?.(doc) ?? null,
    stillOnly: o.stillOnly ?? false,
    base: "/portashford/",
    page: PAGE,
    storage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => void storage.set(k, v) },
    resources: (fn) => {
      heard = fn;
      return () => (heard = null);
    },
    pointer: o.pointer?.(doc) ?? fakePointer().pointer,
    now: () => Date.now(),
    doc: doc as unknown as Document,
    ...(o.turn === undefined ? {} : { turn: o.turn }),
    ended,
  });
  return { doc, opening, storage, ended, listening: () => heard !== null, resources: (entries) => heard?.(entries) };
}

/** The readout's lines as painted: each label and its detail. */
const lines = (doc: StandInDocument): [string, string][] =>
  doc.body.querySelectorAll("div.opening-line").map((row) => [row.children[1]?.textContent ?? "", row.children[2]?.textContent ?? ""]);
const overlay = (doc: StandInDocument): StandInElement | null => doc.body.querySelector("div.opening");
const layerOf = (doc: StandInDocument, name: string): StandInElement => doc.body.querySelector(`div.opening-layer.${name}`) as StandInElement;

/** Play, the tier, the feed and the launch, in the shell's order. */
async function start(s: Setup, feed = fakeFeed(), launch = fakeHandle()) {
  s.opening.play(null);
  s.opening.readout?.(feed.feed);
  s.opening.tierDecided?.("high");
  await flush();
  s.opening.launched(launch.handle);
  return { feed, ...launch };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  made.count = 0;
  made.first = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (StandInElement.prototype as { requestPointerLock?: unknown }).requestPointerLock;
});

describe("the opening's mouse", () => {
  it("captures the mouse at Play and holds it into the game", async () => {
    const asked: StandInElement[] = [];
    (StandInElement.prototype as { requestPointerLock?: unknown }).requestPointerLock = function (this: StandInElement) {
      asked.push(this);
      return Promise.resolve();
    };
    const s = setup({ pointer: (doc) => domPointer(doc as unknown as Document) });
    const { handle, release, ready } = await start(s);
    // Asked inside Play, on the overlay that stands over the page.
    expect(asked).toEqual([overlay(s.doc)]);
    expect(handle.cover).toHaveBeenCalledTimes(1);
    expect(handle.engage).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    ready();
    await flush();
    // At the arrival the engine's controls take the mouse, and the session is uncovered once they have it.
    expect(handle.engage).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    expect(overlay(s.doc)?.style.pointerEvents).toBe("none");
    vi.advanceTimersByTime(ARRIVAL_MS);
    expect(overlay(s.doc)).toBeNull();
  });

  it("takes the mouse again on the next click after Escape, and arrives without it if not held", async () => {
    const p = fakePointer();
    const s = setup({ pointer: () => p.pointer });
    const { handle, release, ready } = await start(s, fakeFeed(), fakeHandle(false));
    expect(p.pointer.request).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(700);
    p.lose();
    // A click on the page takes it again: once, not for every click after.
    (overlay(s.doc) as StandInElement).click();
    expect(p.pointer.request).toHaveBeenCalledTimes(2);
    (overlay(s.doc) as StandInElement).click();
    expect(p.pointer.request).toHaveBeenCalledTimes(2);
    // Let go again and never taken back: the arrival goes on, and nothing throws.
    p.lose();
    ready();
    await flush();
    expect(handle.engage).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(ARRIVAL_MS);
    expect(overlay(s.doc)).toBeNull();
  });
});

describe("the opening's readout", () => {
  it("counts only what this visit downloads", async () => {
    const w = fakeLink(["assets/b-2.glb", "assets/d-4.glb"]);
    const s = setup({ link: w.link });
    const { feed, ready } = await start(s);
    // The two files held are not counted: the other half is the total, and the film and the decoder never are.
    expect(lines(s.doc)).toEqual([
      ["Downloading the town", "0.0 of 40 MB"],
      ["Preparing the graphics", "0 prepared"],
      ["Building Port Ashford", "waiting"],
    ]);
    w.post("assets/a-1.js", 5 * MB);
    w.post("assets/b-2.glb", 20 * MB);
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "5.0 of 40 MB"]);
    w.finish("assets/a-1.js");
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "10 of 40 MB"]);
    // A first visit counts its pipelines with no total, and remembers them for the next.
    feed.compile(140);
    expect(lines(s.doc)[1]).toEqual(["Preparing the graphics", "140 prepared"]);
    feed.settle(4200);
    expect(JSON.parse(s.storage.get(compileKey("0.2.51", "Test GPU")) ?? "null")).toEqual({ count: 140, ms: 4200 });
    expect(s.opening.told?.()).toEqual({ dlBytes: 10 * MB, heldBytes: 60 * MB, compiles: 140, compileSkipped: false });
    // Once the load is in, the worker keeps every file of the list and drops the rest.
    expect(w.link.prune).not.toHaveBeenCalled();
    ready();
    await flush();
    expect(w.link.prune).toHaveBeenCalledWith(Object.keys(MANIFEST.files));
  });

  it("hears the worker before asking what it holds, so a count posted meanwhile is not lost", async () => {
    const w = fakeLink(["assets/b-2.glb", "assets/d-4.glb"], { wait: true });
    const s = setup({ link: w.link });
    await start(s);
    expect(w.calls).toEqual(["onBytes", "onDone", "held"]);
    // While the worker answers, a file's bytes and another's end arrive.
    w.post("assets/a-1.js", 3 * MB);
    w.finish("assets/c-3.ktx2");
    w.answer();
    await flush();
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "33 of 40 MB"]);
  });

  it("completes a file from the page's own record when the worker posts no end for it", async () => {
    const w = fakeLink(["assets/b-2.glb", "assets/d-4.glb"]);
    const s = setup({ link: w.link });
    await start(s);
    // A response the worker could not keep posts no end; the page saw it arrive.
    s.resources([{ name: at("assets/c-3.ktx2"), transferSize: 30 * MB }]);
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "30 of 40 MB"]);
  });

  it("goes on without a worker, counting from resource timings", async () => {
    const s = setup({ link: null });
    s.opening.play(null);
    // What the page fetched before the plan was made is heard, and counted once it is.
    s.resources([{ name: at("assets/a-1.js"), transferSize: 0 }]);
    s.opening.readout?.(fakeFeed().feed);
    s.opening.tierDecided?.("high");
    await flush();
    // The tier's whole load: nothing is known held.
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "10 of 100 MB"]);
    // A file the browser's cache answered (nothing transferred) is done at once; one of another game's path, or another site's, is not this load's.
    s.resources([
      { name: at("assets/c-3.ktx2"), transferSize: 0 },
      { name: "https://games.csarko.sh/dayhike/assets/b-2.glb", transferSize: 0 },
      { name: "https://elsewhere.example/portashford/assets/d-4.glb", transferSize: 0 },
    ]);
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "40 of 100 MB"]);
    expect(s.opening.told?.()).toMatchObject({ dlBytes: 40 * MB, heldBytes: 0 });
  });

  it("shows nothing but building on a visit with everything held and the compile remembered quick", async () => {
    const w = fakeLink(Object.keys(MANIFEST.files));
    const s = setup({ link: w.link, stored: { [compileKey("0.2.51", "Test GPU")]: JSON.stringify({ count: 300, ms: 400 }) } });
    const { feed } = await start(s);
    // The building is the step running now; it shows no count until the engine fixes its total.
    expect(lines(s.doc)).toEqual([["Building Port Ashford", ""]]);
    feed.compile(12);
    feed.build(3, 14);
    expect(lines(s.doc)).toEqual([["Building Port Ashford", "3 of 14"]]);
    expect(s.opening.told?.()).toEqual({ dlBytes: 0, heldBytes: 100 * MB, compiles: 12, compileSkipped: true });
  });

  it("shows the remembered count as the graphics' total on a visit whose last compile was slow", async () => {
    const w = fakeLink(Object.keys(MANIFEST.files));
    const s = setup({ link: w.link, stored: { [compileKey("0.2.51", "Test GPU")]: JSON.stringify({ count: 310, ms: 5000 }) } });
    const { feed } = await start(s);
    feed.compile(140);
    expect(lines(s.doc)[0]).toEqual(["Preparing the graphics", "140 of 310"]);
  });

  it("makes the readout only once the totals it fixes are known", async () => {
    const w = fakeLink(["assets/b-2.glb", "assets/d-4.glb"], { wait: true });
    const s = setup({ link: w.link });
    s.opening.play(null);
    s.opening.readout?.(fakeFeed().feed);
    await flush();
    // The tier is not yet decided, and the worker has not said what it holds: no readout yet.
    expect(made.count).toBe(0);
    s.opening.tierDecided?.("high");
    await flush();
    expect(made.count).toBe(0);
    expect(lines(s.doc)).toEqual([]);
    w.answer();
    await flush();
    expect(made.count).toBe(1);
    // Its first call already has the visit's real download total; the building's is still unknown, and so null.
    const first = made.first[0] as ReadoutInput;
    expect(first.download).toEqual({ loaded: 0, total: 40 * MB });
    expect(first.build).toBeNull();
    expect(first.downloadLabel).toBe("Downloading the town");
  });

  it("shows the check while it is slow enough to be worth a line", async () => {
    const w = fakeLink([], { wait: true });
    const s = setup({ link: w.link });
    s.opening.play(null);
    s.opening.readout?.(fakeFeed().feed);
    s.opening.tierDecided?.("high");
    await flush();
    vi.advanceTimersByTime(300);
    expect(lines(s.doc)).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(lines(s.doc)).toEqual([["Checking what's new", ""]]);
    w.answer();
    await flush();
    expect(lines(s.doc).map(([label]) => label)).toEqual(["Checking what's new", "Downloading the town", "Preparing the graphics", "Building Port Ashford"]);
  });
});

describe("the page's record of what it fetched", () => {
  it("is kept from the title page's load, for an opening made later, and names files as the load list does", () => {
    const observer: { fn: ((list: { getEntries(): unknown[] }) => void) | null } = { fn: null };
    const observed = (list: { getEntries(): unknown[] }): void => observer.fn?.(list);
    class Observer {
      constructor(fn: (list: { getEntries(): unknown[] }) => void) {
        observer.fn = fn;
      }
      observe(): void {}
    }
    const feed = pageResources({ getEntriesByType: () => [{ name: at("assets/a-1.js"), transferSize: 0 }] as never }, Observer as never);
    // Fetched after the record began and before anyone listened: kept all the same.
    observed({ getEntries: () => [{ name: at("assets/b-2.glb"), transferSize: 20 * MB }] });
    const heard: string[] = [];
    feed((entries) => heard.push(...entries.map((e) => e.name)));
    expect(heard).toEqual([at("assets/a-1.js"), at("assets/b-2.glb")]);
    observed({ getEntries: () => [{ name: at("assets/c-3.ktx2"), transferSize: 1 }] });
    expect(heard.at(-1)).toBe(at("assets/c-3.ktx2"));
    expect(resourcePath(at("assets/c-3.ktx2"), "/portashford/", PAGE)).toBe("assets/c-3.ktx2");
    expect(resourcePath("https://games.csarko.sh/portashford-old/assets/c-3.ktx2", "/portashford/", PAGE)).toBeNull();
    // With neither record nor observer, nothing is told and nothing throws.
    expect(() => pageResources(undefined, undefined)(() => undefined)).not.toThrow();
  });
});

describe("the opening's worker", () => {
  it("turns the worker off when the load list says so", async () => {
    // The title page never registers a worker the list retires.
    const register = vi.fn(() => Promise.resolve(fakeLink([]).link));
    const off = startLoadCheck({ manifestUrl: () => "/l.json", read: () => Promise.resolve({ ...MANIFEST, workerOff: true }), register });
    expect(await off.link).toBeNull();
    expect(register).not.toHaveBeenCalled();
    const on = startLoadCheck({ manifestUrl: () => "/l.json", read: () => Promise.resolve(MANIFEST), register });
    expect(await on.link).not.toBeNull();
    expect(register).toHaveBeenCalledTimes(1);
    // A link that exists all the same is turned off, and the visit counts as one with no worker.
    const w = fakeLink(["assets/b-2.glb", "assets/d-4.glb"]);
    const s = setup({ manifest: { ...MANIFEST, workerOff: true }, link: w.link });
    const { ready } = await start(s);
    expect(w.link.off).toHaveBeenCalledTimes(1);
    expect(w.link.held).not.toHaveBeenCalled();
    expect(w.link.onBytes).not.toHaveBeenCalled();
    expect(lines(s.doc)[0]).toEqual(["Downloading the town", "0.0 of 100 MB"]);
    ready();
    await flush();
    expect(w.link.prune).not.toHaveBeenCalled();
  });

  it("goes on with no list at all: no download line, and nothing throws", async () => {
    const throwing = startLoadCheck({ manifestUrl: () => { throw new Error("no document"); }, read: () => Promise.resolve(MANIFEST), register: () => Promise.resolve(null) });
    expect(await throwing.manifest).toBeNull();
    const s = setup({ manifest: null });
    await start(s);
    expect(lines(s.doc).map(([label]) => label)).toEqual(["Preparing the graphics", "Building Port Ashford"]);
  });
});

describe("the opening's footage", () => {
  const URLS = { move: "/opening.move-A1.mp4", drift: "/opening.drift-B2.mp4", still: "/opening.still-C3.webp" };

  it("stands the street still in when the move's file is not loaded at Play", async () => {
    // The move's file exists but has no frame in yet.
    const s = setup({ footage: (doc) => createFootage(URLS, false, doc as unknown as Document, doc.window as unknown as Window) });
    s.opening.play(null);
    expect(layerOf(s.doc, "still").style.opacity).toBe("1");
    expect(layerOf(s.doc, "still").children[0]?.getAttribute("src")).toBe(URLS.still);
    expect(layerOf(s.doc, "move").style.opacity).toBe("0");
    const move = layerOf(s.doc, "move").children[0] as StandInVideo;
    expect(move.paused).toBe(true);
  });

  it("keeps the title's handed-over frame under the readout when there is no footage at all", async () => {
    const s = setup({ footage: (doc) => createFootage({ move: null, drift: null, still: null }, false, doc as unknown as Document, doc.window as unknown as Window) });
    const still = s.doc.createElement("img");
    still.setAttribute("src", "/title.still.webp");
    s.opening.play(asHtml(still) as HTMLImageElement);
    expect(layerOf(s.doc, "title").children.length).toBe(1);
    expect(layerOf(s.doc, "title").children[0]).toBe(still);
    expect(layerOf(s.doc, "title").style.opacity).toBe("1");
    vi.advanceTimersByTime(5000);
    expect(layerOf(s.doc, "title").style.opacity).toBe("1");
    expect(s.doc.body.querySelectorAll("video").length).toBe(0);
  });

  it("ships no move: the street film is one shot, so the title goes straight to the drift", () => {
    expect(openingFootageUrls().move).toBeNull();
  });

  it("crossfades the title straight into the drift over 0.6 s when there is no move's file, and loops it", async () => {
    const s = setup({
      footage: (doc) => {
        const f = createFootage({ ...URLS, move: null }, false, doc as unknown as Document, doc.window as unknown as Window);
        for (const v of f.drift ?? []) Object.assign(v as object, { readyState: 4 });
        return f;
      },
    });
    s.opening.play(null);
    expect(layerOf(s.doc, "move").children.length).toBe(0);
    expect(layerOf(s.doc, "drift").style.opacity).toBe("1");
    expect(layerOf(s.doc, "drift").style.transition).toBe("opacity 600ms linear 0ms");
    expect(layerOf(s.doc, "still").style.opacity).toBe("0");
    const [a, b] = layerOf(s.doc, "drift").children as StandInVideo[];
    expect(a?.paused).toBe(false);
    expect(b?.paused).toBe(true);
    // Long after, with the game not yet ready, the drift still shows.
    vi.advanceTimersByTime(60_000);
    expect(layerOf(s.doc, "drift").style.opacity).toBe("1");
  });

  it("plays the move it has at Play, and dissolves into the drift at its end", async () => {
    const s = setup({
      footage: (doc) => {
        const f = createFootage(URLS, false, doc as unknown as Document, doc.window as unknown as Window);
        for (const v of [f.move, ...(f.drift ?? [])]) Object.assign(v as object, { readyState: 4 });
        return f;
      },
    });
    s.opening.play(null);
    const move = layerOf(s.doc, "move").children[0] as StandInVideo;
    expect(move.paused).toBe(false);
    expect(layerOf(s.doc, "move").style.opacity).toBe("1");
    expect(layerOf(s.doc, "move").style.transition).toBe("opacity 600ms linear 0ms");
    move.dispatch("ended");
    const [a] = layerOf(s.doc, "drift").children as StandInVideo[];
    expect(a?.paused).toBe(false);
    expect(layerOf(s.doc, "drift").style.opacity).toBe("1");
  });

  it("loops the drift on two videos, the next started a moment before the current's end", () => {
    const doc = installStandInDom();
    const f = createFootage(URLS, false, doc as unknown as Document, doc.window as unknown as Window);
    const [a, b] = f.drift as unknown as [StandInVideo & { currentTime: number; duration: number }, StandInVideo & { currentTime: number; duration: number }];
    expect(a.getAttribute("src")).toBe(URLS.drift);
    f.playDrift();
    expect(b.getAttribute("src")).toBe(URLS.drift);
    expect([a.paused, b.paused]).toEqual([false, true]);
    Object.assign(a, { duration: 24, currentTime: 20 });
    a.dispatch("timeupdate");
    expect(b.paused).toBe(true);
    Object.assign(a, { currentTime: 23.7 });
    a.dispatch("timeupdate");
    // The next is started from its start and faded in over what is left of the current.
    expect(b.paused).toBe(false);
    expect(b.currentTime).toBe(0);
    expect(b.style.opacity).toBe("1");
    expect(b.style.transition).toBe("opacity 300ms linear");
    a.dispatch("ended");
    expect(a.paused).toBe(true);
    expect(a.style.opacity).toBe("0");
    // And round again: the first takes over from the second.
    Object.assign(b, { duration: 24, currentTime: 23.6 });
    b.dispatch("timeupdate");
    expect(a.paused).toBe(false);
    expect(a.currentTime).toBe(0);
    f.stop();
    expect([a.getAttribute("src"), b.getAttribute("src")]).toEqual([null, null]);
  });

  it("fetches nothing moving for a visitor who gets the still, and nothing before the page has loaded", () => {
    const doc = installStandInDom();
    const still = createFootage(URLS, true, doc as unknown as Document, doc.window as unknown as Window);
    expect([still.move, still.drift]).toEqual([null, null]);
    expect(still.still?.getAttribute("src")).toBe(URLS.still);
    doc.readyState = "loading";
    const early = createFootage(URLS, false, doc as unknown as Document, doc.window as unknown as Window);
    expect(early.move?.getAttribute("src")).toBeNull();
    doc.finishLoading();
    expect(early.move?.getAttribute("src")).toBe(URLS.move);
  });
});

describe("the opening on the page", () => {
  it("puts its overlay in the page before Play's fades, so they run as fades and not as cuts", async () => {
    for (const gesture of [true, false]) {
      // The browser's style read: what each layer stood at when the page's style was brought up to date.
      const reads: { el: StandInElement; opacity: string | undefined; connected: boolean }[] = [];
      const s = setup({
        prepare: (doc) =>
          Object.assign(doc, {
            defaultView: {
              getComputedStyle: (el: StandInElement) => {
                reads.push({ el, opacity: el.style.opacity, connected: el.isConnected });
                return { opacity: el.style.opacity ?? "" };
              },
            },
          }),
        footage: (d) => {
          const f = createFootage(URLS_FOR_PAGE, false, d as unknown as Document, d.window as unknown as Window);
          Object.assign(f.move as object, { readyState: 4 });
          return f;
        },
      });
      s.opening.play(null, gesture);
      const move = layerOf(s.doc, "move");
      const readout = s.doc.body.querySelector("div.opening-readout") as StandInElement;
      const title = layerOf(s.doc, "title");
      // Each layer was read in the page, at its state before Play.
      const before = (el: StandInElement) => reads.find((r) => r.el === el);
      expect(before(move)).toMatchObject({ opacity: "0", connected: true });
      expect(before(readout)).toMatchObject({ opacity: "0", connected: true });
      expect(before(title)).toMatchObject({ opacity: "1", connected: true });
      // Then Play's fades: the crossfade over 0.6 s, the readout a second into the move.
      expect([move.style.opacity, move.style.transition]).toEqual(["1", "opacity 600ms linear 0ms"]);
      expect([title.style.opacity, title.style.transition]).toEqual(["0", "opacity 0ms linear 600ms"]);
      expect([readout.style.opacity, readout.style.transition]).toEqual(["1", "opacity 600ms linear 1000ms"]);
      s.opening.end();
    }
  });

  it("leaves nothing when it ends: no overlay, timer, listener, video or hold on the mouse", async () => {
    const p = fakePointer();
    const w = fakeLink(["assets/b-2.glb"]);
    const unbytes = vi.fn();
    const undone = vi.fn();
    w.link.onBytes = vi.fn(() => unbytes);
    w.link.onDone = vi.fn(() => undone);
    const s = setup({
      link: w.link,
      pointer: () => p.pointer,
      footage: (doc) => {
        const f = createFootage(URLS_FOR_PAGE, false, doc as unknown as Document, doc.window as unknown as Window);
        for (const v of [f.move, ...(f.drift ?? [])]) Object.assign(v as object, { readyState: 4 });
        return f;
      },
    });
    const title = s.doc.createElement("video") as StandInVideo;
    title.setAttribute("src", "/title-Ab12.mp4");
    const feed = fakeFeed();
    s.opening.play(asHtml(title) as HTMLVideoElement);
    s.opening.readout?.(feed.feed);
    s.opening.tierDecided?.("high");
    await flush();
    const launch = fakeHandle();
    s.opening.launched(launch.handle);
    expect(p.holder()).toBe(overlay(s.doc));
    const videos = s.doc.body.querySelectorAll("video") as StandInVideo[];
    expect(videos.length).toBe(4);
    // The title's, the move's and the drift's first (its second takes the file at its first turn).
    const fed = videos.filter((v) => v.getAttribute("src") !== null);
    expect(fed.length).toBe(3);
    s.opening.end();
    expect(overlay(s.doc)).toBeNull();
    expect(s.opening.live()).toBe(false);
    expect(s.ended).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(p.unheard).toHaveBeenCalled();
    expect(unbytes).toHaveBeenCalled();
    expect(undone).toHaveBeenCalled();
    expect(s.listening()).toBe(false);
    // The mouse is let go, and the session uncovered.
    expect(p.holder()).toBeNull();
    expect(launch.release).toHaveBeenCalledTimes(1);
    // Every video, the title's handed over among them, is stopped and lets its media go.
    for (const v of videos) {
      expect(v.paused).toBe(true);
      expect(v.getAttribute("src")).toBeNull();
    }
    for (const v of fed) expect(v.loads).toBeGreaterThan(0);
    // Nothing it heard before reaches it after.
    feed.compile(10);
    launch.ready();
    await flush();
    expect(launch.handle.engage).not.toHaveBeenCalled();
  });

  it("gives way to the drift when the move's file fails to load", async () => {
    const s = setup({
      footage: (doc) => {
        const f = createFootage(URLS_FOR_PAGE, false, doc as unknown as Document, doc.window as unknown as Window);
        for (const v of f.drift ?? []) Object.assign(v, { readyState: 4 });
        return f;
      },
    });
    s.opening.play(null);
    vi.advanceTimersByTime(1000);
    expect(layerOf(s.doc, "drift").style.opacity).toBe("0");
    // The move's file is missing, or will not decode: the drift, already in, takes over.
    (layerOf(s.doc, "move").children[0] as StandInVideo).dispatch("error");
    expect(layerOf(s.doc, "drift").style.opacity).toBe("1");
    const [a] = layerOf(s.doc, "drift").children as StandInVideo[];
    expect(a?.paused).toBe(false);
  });

  it("starts the move as soon as its first frame is in, when it was not at Play", async () => {
    const s = setup({
      footage: (doc) => {
        const f = createFootage(URLS_FOR_PAGE, false, doc as unknown as Document, doc.window as unknown as Window);
        for (const v of f.drift ?? []) Object.assign(v, { readyState: 4 });
        return f;
      },
    });
    s.opening.play(null);
    const move = layerOf(s.doc, "move").children[0] as StandInVideo;
    expect(layerOf(s.doc, "still").style.opacity).toBe("1");
    expect(move.paused).toBe(true);
    vi.advanceTimersByTime(2000);
    // The drift is in already, but the move comes first.
    expect(layerOf(s.doc, "drift").style.opacity).toBe("0");
    Object.assign(move, { readyState: 4 });
    move.dispatch("loadeddata");
    expect(move.paused).toBe(false);
    expect([layerOf(s.doc, "move").style.opacity, layerOf(s.doc, "move").style.transition]).toEqual(["1", "opacity 600ms linear 0ms"]);
    move.dispatch("ended");
    expect(layerOf(s.doc, "drift").style.opacity).toBe("1");
  });
});

describe("the opening and the load's pace", () => {
  /** The probe the opening handed the session's cover. */
  const probeOf = (launch: ReturnType<typeof fakeHandle>): FilmFramesProbe | undefined =>
    (launch.handle.cover.mock.calls[0] as unknown[] | undefined)?.[0] as FilmFramesProbe | undefined;
  /** A stand-in video whose frames can be read (`getVideoPlaybackQuality`), at `time` with `dropped` frames dropped. */
  const readable = (v: StandInVideo, at: { time: number; dropped: number }) =>
    Object.assign(v, { currentTime: at.time, getVideoPlaybackQuality: () => ({ droppedVideoFrames: at.dropped }) });

  it("asks the engine to build the first clipmap at once, not in slices under the opening", () => {
    const s = setup();
    expect(s.opening.deferClipmap).toBe(false);
  });

  it("hands the cover a film that does not play where there is no footage to follow", async () => {
    for (const footage of [null, (doc: StandInDocument) => createFootage(URLS_FOR_PAGE, true, doc as unknown as Document, doc.window as unknown as Window)]) {
      const s = setup({ stillOnly: footage !== null, ...(footage === null ? {} : { footage }) });
      const launch = fakeHandle();
      await start(s, fakeFeed(), launch);
      const probe = probeOf(launch);
      expect(typeof probe).toBe("function");
      // Nothing plays: the engine's pace climbs to the top instead of holding the load at its floor.
      expect(probe?.()).toEqual({ playing: false, missed: 0, clock: 0, fed: true });
      s.opening.end();
    }
  });

  it("reads no film while the still stands in for the move, then the move's frames, its time and misses never going back", async () => {
    const at = { time: 0, dropped: 0 };
    const s = setup({
      footage: (doc) => {
        const f = createFootage(URLS_FOR_PAGE, false, doc as unknown as Document, doc.window as unknown as Window);
        for (const v of f.drift ?? []) Object.assign(v, { readyState: 4 });
        return f;
      },
    });
    const launch = fakeHandle();
    await start(s, fakeFeed(), launch);
    const probe = probeOf(launch) as FilmFramesProbe;
    // The still stands in: no film plays.
    expect(probe()).toEqual({ playing: false, missed: 0, clock: 0, fed: true });
    // The move's first frame comes in: it plays, and is read.
    const move = readable(layerOf(s.doc, "move").children[0] as StandInVideo, at);
    Object.assign(move, { readyState: 4 });
    move.dispatch("loadeddata");
    expect(probe()).toMatchObject({ playing: true, clock: 0, missed: 0 });
    Object.assign(move, { currentTime: 3, getVideoPlaybackQuality: () => ({ droppedVideoFrames: 2 }) });
    const moving = probe();
    expect(moving).toMatchObject({ playing: true, clock: 3, missed: 2 });
    // The drift takes over from the move's end: one film, whose time and misses carry on from the move's.
    const [a] = layerOf(s.doc, "drift").children as StandInVideo[];
    readable(a as StandInVideo, { time: 0, dropped: 0 });
    move.dispatch("ended");
    const drifting = probe();
    expect(drifting?.playing).toBe(true);
    expect(drifting?.clock).toBeGreaterThanOrEqual(3);
    expect(drifting?.missed).toBeGreaterThanOrEqual(2);
    Object.assign(a as object, { currentTime: 1.5 });
    expect(probe()?.clock).toBeGreaterThanOrEqual(drifting?.clock ?? 0);
    expect(probe()?.missed).toBeGreaterThanOrEqual(drifting?.missed ?? 0);
  });
});

describe("the turn over the load", () => {
  it("turns the footage's four layers, never the readout or the overlay, and lets them go as the opening ends", () => {
    const turning = new Set<string>();
    const turn: FilmTurn = {
      begin: () => undefined,
      end: () => undefined,
      add: (el) => {
        const name = (el as unknown as { className: string }).className;
        turning.add(name);
        return () => void turning.delete(name);
      },
    };
    const s = setup({ turn });
    expect([...turning].sort()).toEqual(["opening-layer drift", "opening-layer move", "opening-layer still", "opening-layer title"]);
    s.opening.end();
    expect(turning.size).toBe(0);
  });
});
