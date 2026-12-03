/**
 * The models' files fetched ahead of whoever reads them: one at a time, kept by the browser alone, and found there by the engine's own loader.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRetried } from "@csarkosh/engine/game/fetchRetry";
import { prepare, respond, type CacheLike } from "@csarkosh/engine/sw/gameWorker";
import * as models from "../../src/game/town/modelsAhead.js";
import { createModelsAhead } from "../../src/game/town/modelsAhead.js";

const settle = async (): Promise<void> => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

/** A network answered by hand. */
function network() {
  const asked: { url: string; signal: AbortSignal; land(): Promise<void>; fail(): Promise<void> }[] = [];
  const ahead = createModelsAhead((url, signal) => new Promise((resolve, reject) => {
    asked.push({ url, signal, land: () => (resolve(), settle()), fail: () => (reject(new Error("no")), settle()) });
  }));
  return { asked, ahead, urls: () => asked.map((a) => a.url) };
}

describe("the files fetched ahead", () => {
  it("are fetched one at a time, in their order, each once", async () => {
    const { asked, ahead, urls } = network();
    ahead.queue(["a", "b", "a"]);
    ahead.queue(["b", "c"]);
    expect(urls()).toEqual(["a"]);
    await asked[0]!.land();
    expect(urls()).toEqual(["a", "b"]);
    await asked[1]!.land();
    await asked[2]!.land();
    ahead.queue(["a", "b", "c"]);
    expect(urls()).toEqual(["a", "b", "c"]);
  });

  it("are told whole to whoever waits: at once where they are in, at the end of the fetch under way, and after a failure too", async () => {
    const { asked, ahead, urls } = network();
    ahead.queue(["a"]);
    const told: string[] = [];
    for (const url of ["a", "b"]) void ahead.whole(url)?.then(() => told.push(url));
    expect(urls()).toEqual(["a"]);
    await asked[0]!.land();
    expect([told, ahead.whole("a")]).toEqual([["a"], null]);
    await asked[1]!.fail();
    expect(told).toEqual(["a", "b"]);
    // Not in: it is asked for again by the next who wants it.
    expect(ahead.whole("b")).not.toBeNull();
    expect(urls()).toEqual(["a", "b", "b"]);
  });

  it("begin none while held, and never throw away the one under way", async () => {
    const { asked, ahead, urls } = network();
    ahead.queue(["a", "b"]);
    ahead.hold(true);
    expect(asked[0]!.signal.aborted).toBe(false);
    await asked[0]!.land();
    expect([urls(), ahead.whole("a")]).toEqual([["a"], null]);
    ahead.hold(false);
    expect(urls()).toEqual(["a", "b"]);
  });

  it("go no further as the session goes, the one under way kept for the session after it or, with none, stopped", async () => {
    const { asked, ahead, urls } = network();
    ahead.queue(["a", "b"]);
    ahead.rest();
    expect(asked[0]!.signal.aborted).toBe(false);
    const told = vi.fn();
    void ahead.whole("a")?.then(told);
    await asked[0]!.land();
    expect([urls(), told.mock.calls.length]).toEqual([["a"], 1]);
    ahead.queue(["b", "c"]);
    ahead.stop();
    expect(asked[1]!.signal.aborted).toBe(true);
    await asked[1]!.fail();
    expect(urls()).toEqual(["a", "b"]);
    ahead.queue(["c"]);
    expect(urls()).toEqual(["a", "b", "c"]);
  });

  it("are not asked for where a session on the page has read them, and know what it could not", () => {
    const { ahead, urls } = network();
    ahead.began();
    ahead.began();
    expect(ahead.loading()).toBe(2);
    ahead.ended("a", true);
    ahead.ended("b", false);
    expect([ahead.loading(), ahead.missed()]).toEqual([0, ["b"]]);
    ahead.queue(["a", "b"]);
    expect(urls()).toEqual(["b"]);
  });
});

describe("the fetch itself, as the engine's loader finds it", () => {
  afterEach(() => void vi.unstubAllGlobals());
  const BASE = "https://games.csarko.sh/portashford/";
  const URL_ = `${BASE}assets/person.m-hoodie-Ab12.glb`;

  it("is the loader's own request in all but its priority: the same address, no header, mode, credentials or cache of its own", async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => (calls.push([url, init]), Promise.resolve(new Response("glb"))));
    const ahead = createModelsAhead();
    await ahead.whole(URL_);
    await fetchRetried(URL_, new AbortController().signal, (r) => r.arrayBuffer());
    expect(calls.map(([url]) => url)).toEqual([URL_, URL_]);
    expect(Object.keys(calls[0]![1]).sort()).toEqual(["priority", "signal"]);
    expect((calls[0]![1] as { priority?: string }).priority).toBe("low");
    expect(Object.keys(calls[1]![1])).toEqual(["signal"]);
  });

  it("is the only one the network sees, through the game's service worker", async () => {
    const stored = new Map<string, Response>();
    const cache: CacheLike = {
      match: (url) => Promise.resolve(stored.get(url)?.clone()),
      put: async (url, response) => void stored.set(url, new Response(await response.arrayBuffer(), { headers: response.headers })),
      keys: () => Promise.resolve([]), delete: () => Promise.resolve(true),
    };
    const names = new Set<string>();
    const caches = { open: (n: string) => (names.add(n), Promise.resolve(cache)), has: (n: string) => Promise.resolve(names.has(n)), delete: () => Promise.resolve(true) };
    await prepare(BASE, { caches });
    let network = 0;
    const kept: Promise<unknown>[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => respond(new Request(url, init), BASE, {
      caches, clients: { matchAll: () => Promise.resolve([]) }, waitUntil: (p) => void kept.push(p),
      fetch: () => (network++, Promise.resolve(new Response("the model", { headers: { "content-type": "model/gltf-binary" } }))),
    }));
    await createModelsAhead().whole(URL_);
    await Promise.all(kept);
    expect([network, [...stored.keys()]]).toEqual([1, [URL_]]);
    const read = await fetchRetried(URL_, undefined, (r) => r.text());
    expect([network, read]).toEqual([1, "the model"]);
  });

  it("is kept by the browser's own cache where there is no worker: the site serves the game's files as never changing", () => {
    const rules = JSON.parse(readFileSync(new URL("../../../tools/deploy/site.rules.json", import.meta.url), "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
    const assets = rules.headers.find((h) => h.source === "/portashford/assets/**")!;
    expect(assets.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]);
  });

  it("is a failure for an answer that is not the file", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("", { status: 404 })));
    const ahead = createModelsAhead();
    await ahead.whole("x");
    expect(ahead.whole("x")).not.toBeNull();
  });
});

describe("a fetch that brings nothing", () => {
  const STALL = 10_000;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A network of bodies fed by hand, whose requests and bodies fail when they are stopped, as a browser's do. `answer`: the file's headers have come. */
  function fed() {
    const asked: { url: string; signal: AbortSignal; answer(status?: number): void; bytes(): void; end(): void }[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
      const signal = init.signal!;
      let into!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (into = c) });
      signal.addEventListener("abort", () => { reject(signal.reason); try { into.error(signal.reason); } catch { /* closed already */ } });
      asked.push({ url, signal, answer: (status = 200) => resolve(new Response(body, { status })), bytes: () => into.enqueue(new Uint8Array(1024)), end: () => into.close() });
    }));
    return { asked, ahead: createModelsAhead() };
  }
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  for (const [when, before] of [["before it answers", 0], ["in the middle of its body", 1]] as const) {
    it(`is given up ten seconds after the last of it, ${when}: the next file begins, who waits is told, and it is not in`, async () => {
      const { asked, ahead } = fed();
      const told = vi.fn();
      void ahead.whole("a")?.then(told);
      ahead.queue(["b"]);
      await pass(6000);
      if (before === 1) {
        asked[0]!.answer();
        asked[0]!.bytes();
        await pass(0);
      }
      const from = before === 1 ? 0 : 6000;
      await pass(STALL - from - 1);
      expect([asked.map((a) => a.url), asked[0]!.signal.aborted, told.mock.calls.length]).toEqual([["a"], false, 0]);
      await pass(1);
      expect([asked.map((a) => a.url), asked[0]!.signal.aborted, told.mock.calls.length]).toEqual([["a", "b"], true, 1]);
      expect(ahead.whole("a")).not.toBeNull();
      expect(models.STALL_MS).toBe(STALL);
      ahead.stop();
    });
  }

  it("is not one that is slow and goes on: bytes every nine seconds for two minutes, and the file is in", async () => {
    const { asked, ahead } = fed();
    ahead.queue(["a"]);
    await pass(9000);
    asked[0]!.answer();
    for (let i = 0; i < 13; i++) {
      await pass(9000);
      expect(asked[0]!.signal.aborted, `${i}`).toBe(false);
      asked[0]!.bytes();
      await pass(0);
    }
    await pass(9000);
    expect(asked[0]!.signal.aborted).toBe(false);
    asked[0]!.end();
    await pass(0);
    expect([ahead.whole("a"), vi.getTimerCount()]).toEqual([null, 0]);
  });

  it("leaves no timer once it is stopped, over or refused, and has one while it goes", async () => {
    const { asked, ahead } = fed();
    ahead.queue(["a"]);
    expect(vi.getTimerCount()).toBe(1);
    ahead.stop();
    expect([asked[0]!.signal.aborted, vi.getTimerCount()]).toEqual([true, 0]);
    ahead.queue(["b"]);
    asked[1]!.answer();
    asked[1]!.bytes();
    await pass(0);
    expect(vi.getTimerCount()).toBe(1);
    ahead.stop();
    expect([asked[1]!.signal.aborted, vi.getTimerCount()]).toEqual([true, 0]);
    await pass(0);
    ahead.queue(["c"]);
    asked[2]!.answer(404);
    await pass(0);
    expect(vi.getTimerCount()).toBe(0);
    await pass(60_000);
    expect(asked.map((a) => a.url)).toEqual(["a", "b", "c"]);
  });
});
