import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { registerGameWorker } from "@csarkosh/engine/game/gameWorkerLink";
import type { LoadManifest } from "@csarkosh/engine/game/loadManifest";
import type { LoadFeed } from "@csarkosh/engine/game/loadReadout";
import { createOpening, pageResources } from "../../src/game/opening/opening.js";
import { OPENING_WORDS } from "../../src/game/opening/openingWords.js";

/**
 * The download line on a first visit, with the shapes a browser and the game's worker really give: the engine's own
 * link (`registerGameWorker`) over a stand-in `navigator.serviceWorker` that the worker's posts are dispatched on as
 * the worker posts them (`v`, its registration's scope as an address, the path under the base as the load list names
 * it), the page's resource records as whole addresses, and the load list's names as the build writes them.
 */
const ORIGIN = "https://fps-csarko--loading-rnwh186y.web.app";
const SCOPE = `${ORIGIN}/portashford/`;
const FIR = "assets/tree.giant_fir-Csq2UXmx.glb";
const BARK = "assets/bark.pine.2k-B4xZAe4n.ktx2";
const GRASS = "assets/ground.grass-CJtIW2PD.webp";
const MAIN = "assets/main-rzrSK-MD.js";
const BIRDS = "assets/ambience.forest_birds-CUNCIEb9.mp3";
const LIST: LoadManifest = {
  version: 1,
  files: {
    [MAIN]: { bytes: 2_669_933, kind: "code", src: "index.html" },
    [FIR]: { bytes: 3_850_344, kind: "model" },
    [BARK]: { bytes: 4_576_877, kind: "texture" },
    [GRASS]: { bytes: 114_298, kind: "texture" },
    [BIRDS]: { bytes: 552_646, kind: "sound" },
  },
  load: { low: [MAIN], medium: [MAIN], high: [MAIN, FIR, BARK, GRASS, BIRDS] },
};

/** A stand-in for the browser's service worker container, with an active worker that answers `held` with nothing held. */
function container() {
  const target = new EventTarget();
  const active = {
    postMessage(message: { type?: string }, ports?: MessagePort[]) {
      if (message.type === "held") ports?.[0]?.postMessage({ v: 1, type: "held", paths: [] });
    },
  };
  const registration = { active, scope: SCOPE, unregister: () => Promise.resolve(true) };
  const c = Object.assign(target, {
    register: vi.fn(() => Promise.resolve(registration)),
    ready: Promise.resolve(registration),
    startMessages: () => undefined,
  });
  /** What the worker posts, as it posts it (`gameWorker.ts`: `tell`). */
  const post = (data: unknown) => c.dispatchEvent(Object.assign(new Event("message"), { data }));
  return { c, post };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a first visit's download line, with the browser's and the worker's real shapes", () => {
  it("counts the worker's bytes and the page's records under the load list's names", async () => {
    vi.stubEnv("PROD", true);
    const doc = installStandInDom();
    const sw = container();
    const link = await registerGameWorker("/portashford/", { serviceWorker: sw.c as unknown as ServiceWorkerContainer });
    expect(link).not.toBeNull();
    // The page's records from the title page's load: the code fetched ahead.
    let observed: ((list: { getEntries(): unknown[] }) => void) | null = null;
    const resources = pageResources(
      { getEntriesByType: () => [{ name: `${SCOPE}${MAIN}`, transferSize: 2_670_300 }] as never },
      class {
        constructor(fn: (list: { getEntries(): unknown[] }) => void) {
          observed = fn;
        }
        observe(): void {}
      } as never,
    );
    // Before Play: the worker has begun on the fir.
    sw.post({ v: 1, scope: SCOPE, type: "bytes", path: FIR, loaded: 1_000_000 });
    const opening = createOpening(asHtml(doc.body), {
      words: OPENING_WORDS,
      check: { manifest: Promise.resolve(LIST), link: Promise.resolve(link) },
      footage: null,
      stillOnly: false,
      base: "/portashford/",
      page: `${SCOPE}?tier=high`,
      storage: null,
      resources,
      pointer: { request: () => undefined, held: () => false, release: () => undefined, onChange: () => () => undefined },
      now: () => Date.now(),
      doc: doc as unknown as Document,
    });
    opening.play(null);
    const feed: LoadFeed = { compiled: () => () => undefined, compileSettled: () => () => undefined, built: () => () => undefined, adapter: "a", engineVersion: "v" };
    opening.readout?.(feed);
    // While the worker is asked what it holds, the bark streams in and the grass is whole.
    sw.post({ v: 1, scope: SCOPE, type: "bytes", path: BARK, loaded: 2_000_000 });
    sw.post({ v: 1, scope: SCOPE, type: "bytes", path: GRASS, loaded: 114_298 });
    sw.post({ v: 1, scope: SCOPE, type: "done", path: GRASS });
    opening.tierDecided?.("high");
    await flush();
    const line = () => doc.body.querySelectorAll("div.opening-line")[0]?.textContent ?? "";
    // main 2.67 + fir 1.0 + bark 2.0 + grass 0.11 of 11.76 MB.
    expect(line()).toBe("Downloading the town5.8 of 12 MB");
    // After the plan: more of the fir, and the birds whole by the page's own record alone.
    sw.post({ v: 1, scope: SCOPE, type: "bytes", path: FIR, loaded: 3_850_344 });
    (observed as unknown as (list: { getEntries(): unknown[] }) => void)({ getEntries: () => [{ name: `${SCOPE}${BIRDS}`, transferSize: 552_900 }] });
    expect(line()).toBe("Downloading the town9.2 of 12 MB");
    sw.post({ v: 1, scope: SCOPE, type: "done", path: BARK });
    expect(line()).toBe("Downloading the town12 of 12 MB");
    opening.end();
  });
});
