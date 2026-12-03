/**
 * The models' files fetched ahead of whoever reads them: one at a time, kept by the browser alone, and found there by the engine's own loader.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRetried } from "@csarkosh/engine/game/fetchRetry";
import { prepare, respond, type CacheLike } from "@csarkosh/engine/sw/gameWorker";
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
