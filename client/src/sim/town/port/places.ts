/**
 * The places every town has: the municipal building (and with it the player's office), a lodging, a bar, a cafe and a restaurant, each open for business in the downtown.
 *
 * The municipal building is reserved like any landmark (`landmarks.ts`); `ensureMunicipal` is the fallback that cannot fail, for the case that its lot gave no building: a building of the
 * downtown is made the municipal building. The lodging, the bar and the cafe are guaranteed by the buildings (`buildings.ts`: a lodging and a tavern stand open) and the business stage
 * (`business/index.ts`: their bays are open), and `placesOf` only finds them in the finished plan.
 */

import type { Building, BuildingUse, Landmark, Lot, Place, Places, Trade, Unit } from "../types.js";

/** The municipal building's pair of doors: a pair 2.3 m wide, centred on its front under the portico (`game/town/openingsGeometry.ts` draws them there). */
export const MUNICIPAL_DOOR_WIDTH = 2.3;

/** If no building stands on a lot reserved for the municipal building, makes one of a building of the downtown (a shop or office, the broadest first): its lot's role, its kind and its stock. */
export function ensureMunicipal(downtown: readonly number[], lots: Lot[], buildings: Building[]): void {
  if (buildings.some((b) => b.lot >= 0 && lots[b.lot]!.role === "municipal")) return;
  const inDown = (b: Building): boolean => b.lot >= 0 && downtown.includes(lots[b.lot]!.block) && lots[b.lot]!.role === null;
  const rank = (b: Building): number => (b.kind === "storefront" || b.kind === "office" ? 2 : b.kind === "house" || b.kind === "apartment" ? 0 : 1);
  const pool = buildings.filter(inDown).sort((p, q) => rank(q) - rank(p) || q.halfAlong * q.halfAcross - p.halfAlong * p.halfAcross || p.id - q.id);
  const b = pool[0] ?? buildings.filter((x) => x.lot >= 0 && lots[x.lot]!.role === null)[0]!;
  lots[b.lot] = { ...lots[b.lot]!, role: "municipal" };
  buildings[b.id] = { ...b, kind: "municipal building", state: "open", era: 1930, material: "brick", storeys: 3, roof: "flat", height: 12.4 };
}

/** Where a visitor takes a room for the night. A rooming house (by the week and the month) is not one: the business stage makes one the town's inn where there is no hotel or motel. */
const LODGING: readonly Trade[] = ["hotel", "motel", "inn"];

/** How much a building is wanted as seaward: on a river's estuary a unit whose front looks toward the water is preferred (the front street's own). */
const waterFacing = (b: Building, seaward?: { readonly x: number; readonly z: number }): number =>
  seaward !== undefined && b.front !== null && b.front.x * seaward.x + b.front.z * seaward.z > 0.5 ? 2 : 0;

/** How much a unit is wanted as the town's restaurant: one at least 7 m wide is preferred (the room's booths and its tables of four want the width), and on a river's estuary one whose front looks toward the water. */
export function restaurantScore(b: Building, u: Unit, seaward?: { readonly x: number; readonly z: number }): number {
  return (u.s1 - u.s0 >= 7 ? 1 : 0) + waterFacing(b, seaward);
}

/** Finds the five places in the finished plan: the first open unit of the trade in the downtown (the landmark hotel first, then a hotel, then a motel or the inn; a tavern building for the bar), the municipal building as the office, and the restaurant (a diner where the downtown has no restaurant). On a river's estuary `seaward` is the direction of the water: the bar and the restaurant prefer a front that looks at it. */
export function placesOf(downtown: readonly number[], lots: readonly Lot[], buildings: readonly Building[], uses: readonly BuildingUse[], landmarks: readonly Landmark[], seaward?: { readonly x: number; readonly z: number }): Places {
  const find = (trades: readonly Trade[], prefer: (b: Building, u: Unit) => number): Place | null => {
    let best: { place: Place; score: number } | null = null;
    for (const use of uses) {
      const b = buildings[use.building]!;
      if (b.lot < 0 || !downtown.includes(lots[b.lot]!.block)) continue;
      for (const u of use.units) {
        if (u.state !== "open" || u.tenant === null || !trades.includes(u.tenant.trade)) continue;
        const score = prefer(b, u);
        if (best === null || score > best.score) best = { place: { building: b.id, unit: u.id, door: null }, score };
      }
    }
    return best === null ? null : best.place;
  };
  const must = (place: Place | null, what: string): Place => {
    if (place === null) throw new Error(`the plan has no open ${what} in its downtown`);
    return place;
  };
  const hall = landmarks.find((l) => l.role === "municipal building");
  if (!hall) throw new Error("the plan has no municipal building");
  const hotel = landmarks.filter((l) => l.role === "hotel").map((l) => l.building);
  return {
    office: { building: hall.building, unit: null, door: { s: Math.round(((uses[hall.building]!.frame?.width ?? 0) / 2) * 100) / 100, width: MUNICIPAL_DOOR_WIDTH } },
    lodging: must(find(LODGING, (b) => (hotel.includes(b.id) ? 2 : b.kind === "hotel" ? 1 : 0)), "hotel"),
    // On an estuary the bar is one of the front street's: a tavern whose front looks toward the water is preferred.
    bar: must(find(["tavern"], (b) => (b.kind === "tavern" ? 1 : 0) + waterFacing(b, seaward)), "tavern"),
    cafe: must(find(["cafe"], () => 0), "cafe"),
    restaurant: must(find(["restaurant"], (b, u) => restaurantScore(b, u, seaward)) ?? find(["diner"], (b, u) => restaurantScore(b, u, seaward)), "restaurant or diner"),
  };
}
