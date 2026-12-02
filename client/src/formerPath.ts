/**
 * What a device kept of the game at its former address, forgotten. The game lived at `/portashton/` until it was renamed, and the engine's
 * service worker kept its files there (129 to 186 MB) in a cache named by that path. The address redirects now, so nothing would ever read or
 * clean them up. The saved settings are not touched: they are stored for the whole origin (`identity.ts`, `storage`).
 */
import { cacheName } from "@csarkosh/engine/game/gameWorkerLink";

/** The paths the game has had whose worker kept files, with their slashes. */
export const FORMER_PATHS = ["/portashton/"] as const;

/** The parts of the browser this needs; either is missing outside a secure context. */
export interface FormerPathDeps {
  origin: string;
  caches: { delete(name: string): Promise<boolean> } | undefined;
  workers: { getRegistrations(): Promise<readonly { readonly scope: string; unregister(): Promise<boolean> }[]> } | undefined;
}

/** Unregisters the workers scoped to exactly a former path and deletes their caches. Never throws: what cannot go now goes on the next visit. */
export async function forgetFormerPaths(deps: FormerPathDeps): Promise<void> {
  const scopes: readonly string[] = FORMER_PATHS.map((path) => deps.origin + path);
  try {
    for (const r of (await deps.workers?.getRegistrations()) ?? []) if (scopes.includes(r.scope)) await r.unregister();
  } catch {
    // The worker is left; with its cache gone it keeps nothing.
  }
  for (const scope of scopes) {
    try {
      await deps.caches?.delete(cacheName(scope));
    } catch {
      // Tried again on the next visit.
    }
  }
}
