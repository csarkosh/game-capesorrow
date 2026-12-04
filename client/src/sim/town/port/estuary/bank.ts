/**
 * A bank of the estuary read as distances from its axis, the form the waterfront and the zones are written in. On a bank (+1 north, -1 south) the distance `d` of a point is its z from the axis
 * times the bank's sign, so it grows away from the water on either side. A line of a bank is one of the record's own (the waterline, the bank's top, the floor's foot, the road inland's
 * centre) or a constant distance from the axis; an `Edge` is a line and an offset from it, positive away from the axis. Pure arithmetic over the site's record, shared by `waterfront.ts` and `zones.ts`.
 */
import { estuaryEnd, estuaryLineAt } from "../../shore.js";
import type { TownSite } from "../../site.js";

/** What a zone's edge follows: a constant distance from the axis, or one of the bank's lines at each x. */
export type Line = "axis" | "waterline" | "top" | "foot" | "road";

/** An edge: a line and an offset from it, metres, positive away from the axis. For `axis` the offset is the distance itself. */
export type Edge = { readonly line: Line; readonly offset: number };

/** The half width of the highway's bed, which no town building stands on; the road inland's corridor is held clear by as much (`LAND_HIGHWAY_HALF`). */
export const ROAD_CLEAR = 14;

/** The straight run of a bank's waterline: its x range and its z. */
export function runOf(site: TownSite, bank: 1 | -1): { readonly x0: number; readonly x1: number; readonly z: number } {
  const est = site.estuary;
  if (est === undefined) throw new Error("the site has no estuary");
  return bank === 1 ? est.straight.N : est.straight.S;
}

/** The distance of a bank's waterline from the axis at x (linear between stations; the first or last station's beyond the ends). */
export function waterD(site: TownSite, bank: 1 | -1, x: number): number {
  return lineD(site, bank, "waterline", x);
}

/** The distance of a bank's line from the axis at x, clamped to the stations. `road` is the road inland's centre and exists on its own bank only. */
export function lineD(site: TownSite, bank: 1 | -1, line: Exclude<Line, "axis">, x: number): number {
  const est = site.estuary;
  if (est === undefined) throw new Error("the site has no estuary");
  const xs = Math.max(est.x0, Math.min(estuaryEnd(est), x));
  if (line === "road") {
    if (bank !== est.road.side) throw new Error("the road inland is on the other bank");
    return (estuaryLineAt(est, est.road.z, xs) as number) * bank - est.axisZ * bank;
  }
  const arr = line === "waterline" ? (bank === 1 ? est.waterN : est.waterS) : line === "top" ? (bank === 1 ? est.topN : est.topS) : bank === 1 ? est.footN : est.footS;
  return ((estuaryLineAt(est, arr, xs) as number) - est.axisZ) * bank;
}

/** The distance from the axis that an edge stands at, at x. */
export function edgeD(site: TownSite, bank: 1 | -1, edge: Edge, x: number): number {
  return edge.line === "axis" ? edge.offset : lineD(site, bank, edge.line, x) + edge.offset;
}

/** The z of a distance on a bank. */
export function zOf(site: TownSite, bank: 1 | -1, d: number): number {
  const est = site.estuary;
  return (est === undefined ? 0 : est.axisZ) + bank * d;
}
