import { describe, expect, it } from "vitest";
import { cacheName } from "@csarkosh/engine/game/gameWorkerLink";
import { FORMER_PATHS, forgetFormerPaths } from "../src/formerPath.js";

const ORIGIN = "https://games.csarko.sh";

/** The browser's caches and registrations as fakes; `gone` is what was deleted and unregistered, in order. */
function browser(scopes: readonly string[], opts: { deleteFails?: boolean } = {}) {
  const gone: string[] = [];
  const registrations = scopes.map((scope) => ({ scope, unregister: async () => (gone.push(`worker ${scope}`), true) }));
  return {
    gone,
    deps: {
      origin: ORIGIN,
      caches: {
        delete: async (name: string) => {
          if (opts.deleteFails) throw new Error("blocked");
          gone.push(`cache ${name}`);
          return true;
        },
      },
      workers: { getRegistrations: async () => registrations },
    },
  };
}

describe("what a device kept under the game's former path", () => {
  it("is the cache and the worker of /portashton/, under the name the engine's worker gave its cache", async () => {
    expect(FORMER_PATHS).toEqual(["/portashton/"]);
    const b = browser([`${ORIGIN}/portashton/`]);
    await forgetFormerPaths(b.deps);
    expect(b.gone).toEqual([`worker ${ORIGIN}/portashton/`, `cache ${cacheName(`${ORIGIN}/portashton/`)}`]);
  });

  it("is all that goes: the game's own worker, Day Hike's and a path that only begins alike are kept", async () => {
    const b = browser([`${ORIGIN}/portashford/`, `${ORIGIN}/dayhike/`, `${ORIGIN}/`, `${ORIGIN}/portashton-old/`]);
    await forgetFormerPaths(b.deps);
    expect(b.gone).toEqual([`cache files:${ORIGIN}/portashton/`]);
  });

  it("never throws: without workers or caches, and where the browser refuses", async () => {
    await expect(forgetFormerPaths({ origin: ORIGIN, caches: undefined, workers: undefined })).resolves.toBeUndefined();
    const b = browser([`${ORIGIN}/portashton/`], { deleteFails: true });
    await expect(forgetFormerPaths(b.deps)).resolves.toBeUndefined();
    expect(b.gone).toEqual([`worker ${ORIGIN}/portashton/`]);
    const refused = { getRegistrations: async () => Promise.reject(new Error("blocked")) };
    const c = browser([]);
    await expect(forgetFormerPaths({ ...c.deps, workers: refused })).resolves.toBeUndefined();
    expect(c.gone).toEqual([`cache files:${ORIGIN}/portashton/`]);
  });
});
