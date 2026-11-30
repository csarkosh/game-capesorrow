/** Shared by the estuary's tests: the synthetic estuary and its three stress variants, by name. */
import type { TownSite } from "../../src/sim/town/site.js";
import { ESTUARY_VARIANTS, syntheticSite, type EstuaryVariant } from "../../src/townMap/syntheticSite.js";

export const ESTUARY_SEEDS: readonly number[] = [7, 21, 99, 424242];
export const CASES: readonly (EstuaryVariant | "default")[] = ["default", ...(["roadShort", "bothShort", "roadNear"] as const)];

const cache: { key: string; site: TownSite }[] = [];

/** A synthetic estuary site, made once. */
export function estuaryFor(seed: number, which: EstuaryVariant | "default" = "default", own: object = {}): TownSite {
  const key = `${seed}/${which}/${JSON.stringify(own)}`;
  const hit = cache.find((c) => c.key === key);
  if (hit) return hit.site;
  const site = syntheticSite(seed, { estuary: which === "default" ? { ...own } : { variant: which, ...own } });
  cache.push({ key, site });
  return site;
}

export { ESTUARY_VARIANTS };
