/** Shared by the zones' and the waterfront's tests: the 41 real estuaries, their histories (drawn as the plan draws them) and the zones made once. */
import "../../src/terrain.js";
import { makeNames } from "../../src/sim/town/names.js";
import { makeHistory } from "../../src/sim/town/port/history.js";
import { estuaryZones, type EstuaryZones, type TerminalOption, type ZoneHistory } from "../../src/sim/town/port/estuary/zones.js";
import { stageRng } from "../../src/sim/town/rng.js";
import { analyseShore } from "../../src/sim/town/shore.js";
import type { TownSite } from "../../src/sim/town/site.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import type { History } from "../../src/sim/town/types.js";
import { SEEDS } from "./sites.js";

/** The played seed and the forty test seeds, and the one more the map's sheet shows. */
export const ALL_SEEDS: readonly number[] = [...SEEDS, 2234311469];

/** The history the plan draws for a site (the same two streams, in the same order). */
export function historyOf(site: TownSite): History {
  return makeHistory(stageRng(site.seed, "history"), makeNames(stageRng(site.seed, "names")), analyseShore(site)).history;
}

/** A history that asks for nothing in particular: a working mill, grain, no fire. */
export const PLAIN: ZoneHistory = { port: { handles: "grain" }, mill: { fate: "working" }, fire: null };

const CACHE: { key: string; zones: EstuaryZones; history: History }[] = [];

/** A real world's zones, made once (`terminal` "cove" for the seaward variant). */
export function realZones(seed: number, terminal: TerminalOption = "estuary"): { site: TownSite; history: History; zones: EstuaryZones } {
  const site = siteFor(seed);
  const key = `${seed}/${terminal}`;
  const hit = CACHE.find((c) => c.key === key);
  if (hit) return { site, history: hit.history, zones: hit.zones };
  const history = historyOf(site);
  const zones = estuaryZones(site, history, { terminal });
  CACHE.push({ key, zones, history });
  return { site, history, zones };
}
