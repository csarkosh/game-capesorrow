/**
 * Port Ashford's opening (`Opening`, `pageGame.ts`): what plays between Play and the live game.
 *
 * At Play the title film's frame (handed over by the title loop) crossfades into a recorded camera move into town,
 * which dissolves into a drift down a street that loops for as long as the load takes; when the game is ready all of
 * it dissolves into the live game (`openingModel.ts` has the phases and the fades). Over it, a readout of what this
 * visit really does (`readoutView.ts`, the engine's `loadReadout.ts`): the bytes it downloads, the shaders it prepares
 * and the world's parts it builds, each step left out where there is nothing to do.
 *
 * What the readout counts:
 * - **The download**: the load list's files for the tier (`loadPlan.ts`) less those the game's service worker already
 *   holds. The worker's link is heard before it is asked what it holds, so no count posted meanwhile is lost; its
 *   counts and its finished files fill the meter, and so does the page's own record of what it fetched (resource
 *   timing), which is the only source where there is no worker and catches a file the worker could not keep.
 * - **The graphics**: the pipelines the renderer makes, against the count an earlier visit on this engine version and
 *   graphics adapter remembered; a compile remembered as quick is left out. A first visit's bar is moved by the tier's
 *   estimate (`PIPELINE_ESTIMATE`), which is never shown.
 * - **The building**: the world's parts, with no count until the engine fixes its total.
 *
 * The mouse is captured inside the Play click (a browser gives the pointer's lock only to a gesture) and held into the
 * game: at the arrival the engine's controls take it (`engage`). Let go meanwhile (Escape, a tab switch), the next
 * click on the page takes it again; the arrival goes on without it all the same.
 */
import type { FilmFramesProbe } from "@csarkosh/engine/game/filmFrames";
import type { GameWorkerLink } from "@csarkosh/engine/game/gameWorkerLink";
import type { LoadManifest } from "@csarkosh/engine/game/loadManifest";
import { createDownloadMeter, loadPlan, type DownloadMeter } from "@csarkosh/engine/game/loadPlan";
import { createLoadProgress } from "@csarkosh/engine/game/loadProgress";
import {
  compileKey,
  compileMemory,
  createReadout,
  QUICK_COMPILE_MS,
  readoutView as engineReadoutView,
  type CompileMemory,
  type LoadFeed,
  type Readout,
  type ReadoutInput,
} from "@csarkosh/engine/game/loadReadout";
import type { ReadoutTold } from "@csarkosh/engine/game/loadTimes";
import type { Opening } from "@csarkosh/engine/game/pageGame";
import type { QualityTier } from "@csarkosh/engine/game/quality";
import { filmTurn, type FilmTurn, type Turnable } from "../filmTurn.js";
import { OPENING_STYLE } from "../landing.js";
import { notPlaying, type Footage } from "./footage.js";
import { openingNextTick, openingStart, openingStep, openingWantsMouse, type Fade, type OpeningEvent, type OpeningLayer, type OpeningState } from "./openingModel.js";
import { createReadoutView } from "./readoutView.js";

/**
 * PLACEHOLDER, to be measured on a rig: about how many pipelines a first visit's load makes at each tier. It moves the
 * graphics step's share of the bar while no visit has remembered a count of its own, and is never shown in words.
 */
export const PIPELINE_ESTIMATE: Readonly<Record<QualityTier, number>> = { low: 150, medium: 250, high: 300 };

/** How often the readout is painted again while the check runs, so its line shows once the check is slow enough to be worth one (ms). */
const CHECK_REPAINT_MS = 250;

/** What the title page starts as it loads: the load list, then the game's service worker, unless the list retires it. */
export type LoadCheck = {
  readonly manifest: Promise<LoadManifest | null>;
  readonly link: Promise<GameWorkerLink | null>;
};

/**
 * Reads the load list and then registers the worker (`registerGameWorker`), never when the list says the worker is
 * off. Neither promise rejects: a failure is no list, or no worker.
 */
export function startLoadCheck(deps: {
  manifestUrl(): string | null;
  read(url: string): Promise<LoadManifest | null>;
  register(): Promise<GameWorkerLink | null>;
}): LoadCheck {
  const manifest = Promise.resolve()
    .then(() => {
      const url = deps.manifestUrl();
      return url === null ? null : deps.read(url);
    })
    .catch(() => null);
  const link = manifest.then((m) => (m?.workerOff === true ? null : deps.register())).catch(() => null);
  return { manifest, link };
}

/** One record of the page's resource timing: the address and how much came over the network for it. */
export type ResourceEntry = { readonly name: string; readonly transferSize: number };

/** Calls `fn` with the page's resource records, those already made and then each batch as it comes; returns what stops it. */
export type ResourceFeed = (fn: (entries: readonly ResourceEntry[]) => void) => () => void;

/**
 * The page's own resource timing, recorded from the moment this is made (the title page's load): what the page had
 * fetched by then (`performance.getEntriesByType("resource")`) and each record after (a `PerformanceObserver`). Kept
 * here because the browser's own buffer of records holds only the first few hundred, which a title page that fetches
 * the game's code ahead can fill before Play. A feed told nothing where either is missing.
 */
export function pageResources(
  perf: Pick<Performance, "getEntriesByType"> | undefined = globalThis.performance,
  Observer: typeof PerformanceObserver | undefined = globalThis.PerformanceObserver,
): ResourceFeed {
  const seen: ResourceEntry[] = [];
  const heard = new Set<(entries: readonly ResourceEntry[]) => void>();
  const keep = (entries: readonly ResourceEntry[]): void => {
    const plain = entries.map((e) => ({ name: e.name, transferSize: e.transferSize }));
    seen.push(...plain);
    for (const fn of [...heard]) fn(plain);
  };
  try {
    if (Observer !== undefined) new Observer((list) => keep(list.getEntries() as unknown as ResourceEntry[])).observe({ type: "resource" });
  } catch {
    // No observer: only what the page had fetched by now is known.
  }
  try {
    keep((perf?.getEntriesByType("resource") ?? []) as unknown as ResourceEntry[]);
  } catch {
    // No record of what the page fetched: the download is counted from the worker alone.
  }
  return (fn) => {
    fn([...seen]);
    heard.add(fn);
    return () => void heard.delete(fn);
  };
}

/** The load list's name for the address `name` (`assets/oak-3f2a.glb`): its path under the build's `base`, or null for anything else. */
export function resourcePath(name: string, base: string, page: string): string | null {
  try {
    const url = new URL(name, page);
    const root = new URL(base, page);
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return null;
    return decodeURIComponent(url.pathname.slice(root.pathname.length));
  } catch {
    return null;
  }
}

/** The pointer's lock, as the opening asks for it and hears of it. */
export type PointerHold = {
  request(el: HTMLElement): void;
  held(el: HTMLElement): boolean;
  /** Lets go of the lock where `el` holds it. */
  release(el: HTMLElement): void;
  /** Calls `fn` whenever the lock changes hands or a request for it fails; returns what stops it. */
  onChange(fn: () => void): () => void;
};

/** The document's pointer lock. A request that the browser refuses is heard as a change, and never throws. */
export function domPointer(doc: Document = document): PointerHold {
  return {
    request(el) {
      try {
        const asked = (el as HTMLElement & { requestPointerLock?: () => unknown }).requestPointerLock?.();
        if (asked !== undefined && asked !== null && typeof (asked as Promise<void>).catch === "function") (asked as Promise<void>).catch(() => undefined);
      } catch {
        // No lock to be had here (no pointer, or a browser that has none): the opening goes on without it.
      }
    },
    held: (el) => doc.pointerLockElement === el,
    release(el) {
      try {
        if (doc.pointerLockElement === el) doc.exitPointerLock();
      } catch {
        // Nothing held to let go of.
      }
    },
    onChange(fn) {
      doc.addEventListener("pointerlockchange", fn);
      doc.addEventListener("pointerlockerror", fn);
      return () => {
        doc.removeEventListener("pointerlockchange", fn);
        doc.removeEventListener("pointerlockerror", fn);
      };
    },
  };
}

export type OpeningDeps = {
  /** The game's words: the download step's label, the short name for the building step, the word for a step yet to start. */
  words: { downloadLabel: string; name: string; waiting: string };
  /** The load list and the worker, as the title page started them. */
  check: LoadCheck;
  footage: Footage | null;
  /** The still in place of moving footage: reduced motion, save-data or a slow connection (`titleLoopEnv`). */
  stillOnly: boolean;
  /** The build's base (`/portashford/`), which the load list's names are under, and the page's address it is resolved against. */
  base: string;
  page: string;
  /** Where an earlier visit's compile is remembered; null where there is none. */
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  resources: ResourceFeed;
  pointer: PointerHold;
  /** The clock every fade is on (ms). */
  now: () => number;
  doc?: Document;
  /** The turn the title page began, which the footage's layers go on with (`filmTurn.ts`). */
  turn?: FilmTurn;
  /** Told once, as the opening ends (by any road), so its holder can let go of it. */
  ended?: () => void;
};

/** The handle the shell launches the session with, as the opening holds it. */
type Launched = Parameters<Opening["launched"]>[0];

export type PortAshtonOpening = Opening & {
  /**
   * The world's first clipmap is built at once, not in slices under the opening (`Opening.deferClipmap`): sliced, it held
   * a start back by many seconds.
   */
  readonly deferClipmap: false;
  /**
   * Play: the opening starts over `from`, the frame the title loop handed over (null where there was none). `gesture`
   * says Play's click is running, so the pointer's lock may be asked for; a session no click started asks for it at
   * the next click instead.
   */
  play(from: HTMLVideoElement | HTMLImageElement | null, gesture?: boolean): void;
  /** Ends the opening at once, leaving nothing of it on the page. */
  end(): void;
  /** Whether it is still on the page. */
  live(): boolean;
};

const LAYERS: readonly OpeningLayer[] = ["title", "move", "still", "drift", "readout", "overlay"];
const NO_FOOTAGE = { move: false, drift: false, still: false };

/** The opening, mounted in `container` at Play. */
export function createOpening(container: HTMLElement, deps: OpeningDeps): PortAshtonOpening {
  const doc = deps.doc ?? document;
  const { footage } = deps;
  const progress = createLoadProgress();

  // ---- the overlay: the footage's layers, the readout over them, over the live game
  const root = doc.createElement("div");
  root.className = "opening";
  const style = doc.createElement("style");
  style.textContent = OPENING_STYLE;
  const layer = (name: string): HTMLElement => {
    const el = doc.createElement("div");
    el.className = `opening-layer ${name}`;
    return el;
  };
  const layers = { title: layer("title"), move: layer("move"), still: layer("still"), drift: layer("drift") };
  if (footage?.move) layers.move.append(footage.move);
  if (footage?.still) layers.still.append(footage.still);
  if (footage?.drift) layers.drift.append(...footage.drift);
  const painter = createReadoutView(deps.words, doc);
  root.append(style, layers.title, layers.move, layers.still, layers.drift, painter.root);
  // The footage turns on from where the title page's film stood; the readout over it does not.
  const turn = deps.turn ?? filmTurn;
  const letTurn = Object.values(layers).map((el) => turn.add(el as unknown as Turnable));
  const faded: Record<OpeningLayer, HTMLElement> = { ...layers, readout: painter.root, overlay: root };

  let state: OpeningState = openingStart(NO_FOOTAGE, deps.stillOnly);
  let ended = false;
  let handle: Launched | null = null;
  let release: (() => void) | null = null;
  let titleVideo: HTMLVideoElement | null = null;
  let tickTimer: ReturnType<typeof setTimeout> | null = null;
  let checkTimer: ReturnType<typeof setInterval> | null = null;
  let titlePause: ReturnType<typeof setTimeout> | null = null;
  const unsubs: (() => void)[] = [];

  /** Each fade handed to the compositor as a transition with its delay, once: a build holding the page's thread stops none of them. */
  const applied = new Map<OpeningLayer, Fade>();
  const paintFades = (): void => {
    const now = deps.now();
    for (const name of LAYERS) {
      const fade = state.fades[name];
      if (applied.get(name) === fade) continue;
      applied.set(name, fade);
      const el = faded[name];
      const delay = Math.max(0, Math.round(fade.start - now));
      el.style.transition = fade.ms === 0 && delay === 0 ? "none" : `opacity ${fade.ms}ms linear ${delay}ms`;
      el.style.opacity = String(fade.to);
    }
  };
  paintFades();

  const releaseCover = (): void => {
    const lift = release;
    release = null;
    try {
      lift?.();
    } catch {
      // The engine's own failure at the cut; the opening is done either way.
    }
  };

  const finish = (): void => {
    if (ended) return;
    ended = true;
    if (tickTimer !== null) clearTimeout(tickTimer);
    if (checkTimer !== null) clearInterval(checkTimer);
    if (titlePause !== null) clearTimeout(titlePause);
    for (const off of unsubs.splice(0)) off();
    root.removeEventListener("click", onClick);
    if (deps.pointer.held(root)) deps.pointer.release(root);
    footage?.stop();
    // The title's film handed over at Play lets its media go, as the footage's do.
    if (titleVideo !== null) {
      titleVideo.pause();
      if (titleVideo.getAttribute("src") !== null) {
        titleVideo.removeAttribute("src");
        titleVideo.load();
      }
      titleVideo = null;
    }
    root.remove();
    for (const off of letTurn) off();
    releaseCover();
    deps.ended?.();
  };

  const schedule = (): void => {
    if (tickTimer !== null) clearTimeout(tickTimer);
    tickTimer = null;
    const at = openingNextTick(state);
    if (at === null || ended) return;
    tickTimer = setTimeout(() => {
      tickTimer = null;
      send("tick");
    }, Math.max(0, at - deps.now()));
  };

  const send = (event: OpeningEvent): void => {
    if (ended) return;
    const before = state;
    state = openingStep(state, event, deps.now());
    if (state !== before) {
      paintFades();
      if (before.shown !== state.shown) {
        if (state.shown === "move") footage?.playMove(() => send("moveEnded"));
        else if (state.shown === "drift") footage?.playDrift();
      }
      // The title's frame is covered and cut away: a handed-over video stops decoding under the footage then.
      if (state.fades.title !== before.fades.title && state.fades.title.to === 0 && titleVideo !== null) {
        const video = titleVideo;
        if (titlePause !== null) clearTimeout(titlePause);
        titlePause = setTimeout(() => {
          titlePause = null;
          video.pause();
        }, Math.max(0, state.fades.title.start - deps.now()));
      }
      if (before.phase !== "arrival" && state.phase === "arrival") {
        // The page is the game's again: clicks go through to it, and its controls take the mouse.
        root.style.pointerEvents = "none";
        const h = handle;
        if (h !== null) void h.engage().then(releaseCover, releaseCover);
        else releaseCover();
      }
      if (state.phase === "gone") finish();
    }
    schedule();
  };

  /** A click on the page takes the mouse again, where it was let go before the game arrived. */
  const onClick = (): void => {
    if (!openingWantsMouse(state)) return;
    deps.pointer.request(root);
    send("click");
  };

  // ---- what this visit loads
  const checkStart = deps.now();
  let checkEnd: number | null = null;
  let manifest: LoadManifest | null = null;
  let link: GameWorkerLink | null = null;
  let held: ReadonlySet<string> = new Set();
  let tier: QualityTier | null = null;
  let planned = false;
  let meter: DownloadMeter | null = null;
  let heldBytes = 0;
  let loaded = false;
  let pruned = false;
  /** What was heard of the files before the plan was made, for the meter it fills once it is. */
  const heardBytes = new Map<string, number>();
  const heardDone = new Set<string>();

  // ---- what the readout is told
  let feed: LoadFeed | null = null;
  let memory: CompileMemory | null = null;
  let remembered: { count: number; ms: number } | null = null;
  let skip = false;
  let made = 0;
  let settled = false;
  let built: { done: number; total: number } | null = null;
  let readout: ((input: ReadoutInput) => Readout) | null = null;

  const input = (): ReadoutInput => ({
    name: deps.words.name,
    downloadLabel: deps.words.downloadLabel,
    checking: checkEnd === null,
    checkMs: (checkEnd ?? deps.now()) - checkStart,
    download: meter?.view() ?? null,
    graphics: { made, total: remembered?.count ?? null, done: settled, estimate: tier === null ? null : PIPELINE_ESTIMATE[tier], skip },
    build: built,
  });

  const paintReadout = (): void => {
    if (ended) return;
    if (readout !== null) {
      painter.paint(readout(input()));
      return;
    }
    // Before the totals are known only the check can be shown, and only once it has run long enough to be worth a
    // line (the engine's rule): the readout itself is not made until then.
    if (checkEnd !== null) return;
    const check = engineReadoutView({ ...input(), download: null, graphics: { made: 0, total: null, done: false, estimate: null, skip: true }, build: null });
    painter.paint({ lines: check.lines.filter((l) => l.step === "check"), bar: 0 });
  };

  /** The readout, made once every total it latches is known: the download's from the plan, the graphics' from the memory. */
  const startReadout = (): void => {
    if (readout !== null || !planned || feed === null || ended) return;
    readout = createReadout();
    paintReadout();
  };

  const received = (path: string, bytes: number): void => {
    if (meter !== null) meter.received(path, bytes);
    else heardBytes.set(path, Math.max(heardBytes.get(path) ?? 0, bytes));
    paintReadout();
  };
  const completed = (path: string): void => {
    if (meter !== null) meter.complete(path);
    else heardDone.add(path);
    paintReadout();
  };

  /** Once the load is in: the worker keeps every file of the current list and drops the rest. */
  const prune = (): void => {
    if (pruned || !loaded || manifest === null || link === null) return;
    pruned = true;
    link.prune(Object.keys(manifest.files));
  };

  /** The plan, once the check is done and the tier known; the meter is filled with what was heard before it. */
  const plan = (): void => {
    if (planned || checkEnd === null || tier === null || ended) return;
    planned = true;
    if (manifest !== null) {
      const visit = loadPlan(manifest, tier, held);
      heldBytes = loadPlan(manifest, tier, new Set()).total - visit.total;
      meter = createDownloadMeter(visit);
      for (const [path, bytes] of heardBytes) meter.received(path, bytes);
      for (const path of heardDone) meter.complete(path);
      heardBytes.clear();
      heardDone.clear();
    }
    startReadout();
  };

  // The page's own record of what it fetched, from the first moment: every response that ended counts its file whole.
  unsubs.push(
    deps.resources((entries) => {
      for (const entry of entries) {
        const path = resourcePath(entry.name, deps.base, deps.page);
        if (path !== null) completed(path);
      }
    }),
  );

  checkTimer = setInterval(paintReadout, CHECK_REPAINT_MS);
  void (async () => {
    let m: LoadManifest | null = null;
    let l: GameWorkerLink | null = null;
    let h: Set<string> | null = null;
    try {
      m = await deps.check.manifest;
      l = await deps.check.link;
      if (ended) return;
      // A list that retires the worker: a link there is turned off, and the visit counts as one with no worker.
      if (l !== null && m?.workerOff === true) {
        l.off();
        l = null;
      }
      if (l !== null && m !== null) {
        // Heard before it is asked: a count the worker posts while it answers is not lost.
        unsubs.push(l.onBytes(received), l.onDone(completed));
        h = await l.held(Object.keys(m.files));
      }
    } catch {
      // A check that fails is a visit with nothing known held.
    }
    if (ended) return;
    manifest = m;
    link = l;
    held = h ?? new Set();
    checkEnd = deps.now();
    if (checkTimer !== null) clearInterval(checkTimer);
    checkTimer = null;
    plan();
    prune();
    paintReadout();
  })();

  const opening: PortAshtonOpening = {
    progress,
    deferClipmap: false,
    tierDecided(next) {
      tier ??= next;
      plan();
    },
    readout(f) {
      if (feed !== null || ended) return;
      feed = f;
      memory = deps.storage === null ? null : compileMemory(deps.storage, compileKey(f.engineVersion, f.adapter));
      remembered = memory?.read() ?? null;
      // A compile remembered as quick came from the browser's own shader cache: there is nothing to wait for.
      skip = remembered !== null && remembered.ms < QUICK_COMPILE_MS;
      unsubs.push(
        f.compiled((n) => {
          made = Math.max(made, n);
          paintReadout();
        }),
        f.compileSettled((ms) => {
          settled = true;
          memory?.write(made, ms);
          paintReadout();
        }),
        f.built((done, total) => {
          built = { done, total };
          paintReadout();
        }),
      );
      startReadout();
    },
    told: (): ReadoutTold => ({ dlBytes: meter?.view().loaded ?? 0, heldBytes, compiles: made, compileSkipped: skip }),
    beforeEngine: () => Promise.resolve(),
    beforeBuild: () => Promise.resolve(),
    failed: finish,
    connectPanel: finish,
    launched(h) {
      if (ended) return;
      handle = h;
      // Always a film to read: with no footage, one that does not play, so the hidden load runs at full pace.
      const probe: FilmFramesProbe = footage?.probe ?? (() => notPlaying());
      release = h.cover(probe);
      h.ready.then(
        () => {
          loaded = true;
          prune();
          send("ready");
        },
        () => undefined,
      );
    },
    play(from, gesture = true) {
      if (ended || state.phase !== "idle") return;
      state = openingStart(footage?.ready() ?? NO_FOOTAGE, deps.stillOnly);
      if (from !== null) {
        layers.title.append(from);
        if (from.tagName === "VIDEO") {
          titleVideo = from as HTMLVideoElement;
          footage?.watchTitle(titleVideo);
          // Paused where the tab was hidden at Play: it plays on under the crossfade.
          void titleVideo.play().catch(() => undefined);
        }
      }
      container.append(root);
      // A style read of the overlay as it now stands in the page, so the fades Play sets start from it: an element's
      // first style in the page takes its values at once, and a transition set with them would be a cut.
      try {
        const view = doc.defaultView;
        if (view !== null && view !== undefined && typeof view.getComputedStyle === "function") {
          for (const name of LAYERS) void view.getComputedStyle(faded[name]).opacity;
        }
      } catch {
        // No style to read (no window): there is nothing to fade either.
      }
      if (gesture) deps.pointer.request(root);
      unsubs.push(
        deps.pointer.onChange(() => {
          if (!deps.pointer.held(root)) send("mouseLost");
        }),
      );
      root.addEventListener("click", onClick);
      send("play");
      if (!gesture) send("mouseLost");
      // A move not in at Play has the still (or the title's frame) stand in until its first frame is, or until its file
      // fails, when the drift takes over as if there were no move; a drift that comes late takes over from what waits for it.
      if (footage !== null) {
        unsubs.push(
          footage.onMoveLoaded(() => send("moveLoaded")),
          footage.onMoveFailed(() => send("moveFailed")),
          footage.onDriftLoaded(() => send("driftLoaded")),
        );
      }
    },
    end: finish,
    live: () => !ended,
  };
  return opening;
}
