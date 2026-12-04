/**
 * The large port's buildings: one per built lot, with a kind, an era, a material and a state that
 * follow from the district and from the history. Core buildings fill their lot's width wall to wall at
 * the street line; houses sit back from the street with side yards; the working waterfront's piers
 * and sheds on piles run out over the water.
 *
 * THE ORDER OF USES ALONG THE WORKING WATERFRONT IS AUTHORED, NOT SOURCED: the research found no
 * Sanborn-map ordering for any town. From the mill's end to the dock end it runs: lumber docks and
 * warehouses, the public port's terminal, the wharf street (with the depot), warehouses and, at the
 * dock end, the canneries and the rough waterfront. The building mixes and their shares are authored
 * too: the research has no building inventories for large ports.
 */
import { area, centroid, dist, orientedRect, type Vec } from "../geom.js";
import { roadAt } from "../shore.js";
import { buildingClear, footprint, type Line } from "../railKeepOut.js";
import { mainLineOf } from "../railLine.js";
import { COMPASS, bearingU, bearingV } from "../bearings.js";
import { fitRect, lotExtents, type LotDraft, type Want } from "../lots.js";
import { chance, int, next, pick, range, shuffled, stageRng, weighted, type Rng } from "../rng.js";
import type { TownSite } from "../site.js";
import type { Block, Building, BuildingKind, BuildingState, Gap, History, Lot, Material, Roof } from "../types.js";
import { onMadeGround, type BlockMeta, type Layout } from "./layout.js";
import { SIZING } from "./sizing.js";

const dec = (y: number): number => Math.floor(y / 10) * 10;

/** Buildings kept apart by the lot that was cut for them, before the final numbering. */
type Draft = {
  lot: number;
  centre: Vec;
  halfAlong: number;
  halfAcross: number;
  bearing: Building["bearing"];
  storeys: number;
  height: number;
  roof: Roof;
  kind: BuildingKind;
  era: number;
  material: Material;
  state: BuildingState;
  front: Vec | null;
  /** Never thinned out. */
  keep: boolean;
  /** The lot's draw and its district's chance of being built on: built when the draw is under the chance (plus the town's fill). */
  u: number;
  occ: number;
  /** The lot is the public port's terminal yard: the town's fill does not raise its chance (the cargo needs the open ground). */
  yard: boolean;
  /** The lot is on a hill block of the company's plat (where the school and the hospital stood): its houses are the first taken down where the town grows past `TOWN_CAP`. */
  soft: boolean;
};

const ROLE_KIND: Record<string, BuildingKind> = {
  municipal: "municipal building",
  hotel: "hotel",
  bank: "bank",
  lodge: "lodge hall",
  customs: "customs house",
  depot: "depot",
  guard: "coast guard station",
  terminal: "port terminal shed",
  church: "church",
  school: "school",
  hospital: "hospital",
  courthouse: "courthouse",
  refuge: "tsunami refuge",
};

/**
 * HOW MANY BUILDINGS THE TOWN HOLDS. AUTHORED, NOT RESEARCHED. The plan's blocks are taken until their lots come to about the buildings the town holds
 * (`growth.ts`), and the town's fill raises every district's chance of being built on until `MIN_BUILDINGS` stand on the grid's lots (a town of few
 * blocks is built fuller). Past a cap the houses thin out, one a lot, to keep the map small: the owner's rule is a condensed map, but the cap is
 * set above what the blocks hold (it was 330 to 430 over a town that held 300 and fewer shops) so that it is a safety, not what shapes the town.
 */
export const MIN_BUILDINGS = SIZING.MIN_BUILDINGS;
/** ... and, where the blocks hold more lots than that, this share of the lots (a town whose history gave it room is built as full as the rest, not emptier). */
export const FILL = SIZING.FILL;
export const HOUSE_CAP: readonly [number, number] = SIZING.HOUSE_CAP;

const SHOP_KINDS: readonly BuildingKind[] = ["storefront", "tavern", "office"];
const HOUSE_KINDS: readonly BuildingKind[] = ["house", "apartment"];

export type BuildInput = {
  site: TownSite;
  history: History;
  layout: Layout;
  blocks: readonly Block[];
  lots: readonly Lot[];
  drafts: readonly LotDraft[];
};

export function buildPort(input: BuildInput, rng: Rng): { buildings: Building[]; gaps: Gap[] } {
  const { site, history, layout, blocks, lots, drafts } = input;
  const out: Draft[] = [];
  const gaps: Gap[] = [];
  const fire = history.fire;
  const bust = history.boom.bust1893;
  const millClosed = history.mill.fate === "closed";
  const decline = (bust ? 0.08 : 0) + (millClosed ? 0.06 : 0);

  /** Era and material of the core's commercial stock: the rebuilt one after a fire, the old one if there was none. */
  const coreStock = (): { era: number; material: Material } => {
    if (chance(rng, 0.12)) return { era: dec(1950 + int(rng, 0, 30)), material: "concrete" };
    if (fire) {
      const span = bust && fire.year <= 1893 ? 1893 - fire.year : 14;
      const y = fire.year + int(rng, 0, span);
      return { era: dec(y), material: y >= 1922 ? pick(rng, ["concrete", "brick"] as const) : "brick" };
    }
    const y = 1883 + int(rng, 0, bust ? 10 : 32);
    return { era: dec(y), material: y < 1895 && chance(rng, 0.5) ? "wood" : "brick" };
  };
  /** The old stock of a district the fire did not reach: wood, from before. */
  const oldStock = (): { era: number; material: Material } => ({ era: dec(1880 + int(rng, 0, 25)), material: chance(rng, 0.65) ? "wood" : "brick" });
  const rebuilt = fire !== null && fire.burned === "both";

  const stockFor = (kind: BuildingKind, district: string, m: BlockMeta, lotRole: string | null): { era: number; material: Material } => {
    if (lotRole) {
      switch (lotRole) {
        case "municipal":
          return { era: 1930, material: pick(rng, ["brick", "stone"] as const) };
        case "hotel":
          if (!fire && bust) return { era: dec(history.boom.peakYear), material: "brick" };
          return coreStockNoInfill();
        case "bank":
          return { ...coreStockNoInfill(), material: pick(rng, ["stone", "brick"] as const) };
        case "lodge":
          return coreStockNoInfill();
        case "customs":
          return { ...coreStockNoInfill(), material: "stone" };
        case "guard":
          // The Coast Guard's station: a frame house of the coast guard's era, never in the burned core.
          return { era: dec(1915 + int(rng, 0, 30)), material: "wood" };
        case "depot":
          // A depot in the burned core was rebuilt with it.
          if (fire && district === "core") return coreStockNoInfill();
          return { era: dec(history.railroad?.year ?? 1900), material: chance(rng, 0.7) ? "wood" : "brick" };
        case "terminal":
          return { era: dec(history.port.year + int(rng, 0, 50)), material: pick(rng, ["metal", "concrete"] as const) };
        case "church":
          return { era: dec(1890 + int(rng, 0, 60)), material: chance(rng, 0.7) ? "wood" : "brick" };
        case "school":
          return { era: dec(1925 + int(rng, 0, 40)), material: chance(rng, 0.7) ? "brick" : "concrete" };
        case "hospital":
          return { era: dec(1950 + int(rng, 0, 25)), material: "concrete" };
        case "courthouse":
          // A courthouse in the burned core was rebuilt with it (the estuary's downtown puts it in the core).
          if (fire && district === "core") return { era: coreStockNoInfill().era, material: pick(rng, ["stone", "brick"] as const) };
          return { era: dec(1905 + int(rng, 0, 25)), material: pick(rng, ["stone", "brick"] as const) };
        case "refuge":
          return { era: pick(rng, [2010, 2020] as const), material: "concrete" };
        default:
          break;
      }
    }
    switch (district) {
      case "core":
        return coreStock();
      case "dock":
        return rebuilt ? coreStockNoInfill() : oldStock();
      case "waterfront": {
        if (kind === "port terminal shed" || kind === "silo") return { era: dec(history.port.year + int(rng, 0, 60)), material: pick(rng, ["metal", "concrete"] as const) };
        if (rebuilt) return coreStockNoInfill();
        if (chance(rng, 0.35)) return { era: dec(1950 + int(rng, 0, 40)), material: "metal" };
        return oldStock();
      }
      case "mill":
        return { era: dec(history.mill.startYear + int(rng, 0, 50)), material: chance(rng, 0.6) ? "wood" : "metal" };
      case "mill housing":
        return { era: dec(history.mill.startYear + int(rng, 0, 40)), material: "wood" };
      case "residential": {
        const claim = m.frame === layout.old.frame;
        const era = claim ? dec(1885 + int(rng, 0, 45)) : dec(1905 + int(rng, 0, 65));
        return { era, material: era >= 1950 && chance(rng, 0.35) ? "stucco" : "wood" };
      }
      case "highway strip":
        if (kind === "big-box store") return { era: dec(1980 + int(rng, 0, 25)), material: "concrete" };
        if (kind === "restaurant") return { era: dec(1960 + int(rng, 0, 30)), material: "stucco" };
        return { era: dec(1950 + int(rng, 0, 19)), material: pick(rng, ["stucco", "concrete", "metal"] as const) };
      case "industrial":
        return { era: dec(1940 + int(rng, 0, 50)), material: "metal" };
      default:
        return { era: 1950, material: "concrete" };
    }
  };
  const coreStockNoInfill = (): { era: number; material: Material } => {
    if (fire) {
      const span = bust && fire.year <= 1893 ? 1893 - fire.year : 14;
      const y = fire.year + int(rng, 0, span);
      return { era: dec(y), material: y >= 1922 ? pick(rng, ["concrete", "brick"] as const) : "brick" };
    }
    const y = 1883 + int(rng, 0, bust ? 10 : 32);
    return { era: dec(y), material: y < 1895 && chance(rng, 0.5) ? "wood" : "brick" };
  };

  const kindFor = (district: string, m: BlockMeta, lotW: number, faceFront: boolean, faceRear: boolean): BuildingKind => {
    const cannery = history.founding.purpose === "cannery";
    switch (district) {
      case "core": {
        // The downtown's blocks: shops, offices and taverns, and a few apartments; in an outer block (`m.edge`) more apartments and boarding houses, and no house, garage or gas station anywhere in it.
        const room = lotW >= 12;
        // The row across the road is nearly all flats (it is beyond the 120 m the downtown's doors keep within); the rear of a double row, mostly.
        if (faceRear) return weighted<BuildingKind>(rng, [["apartment", lotW >= 6 ? SIZING.REAR_APARTMENT : 0], ["boarding house", SIZING.REAR_BOARDING], ["storefront", m.row === 2 ? SIZING.ACROSS_SHOP : SIZING.REAR_SHOP], ["office", m.row === 2 ? 0 : SIZING.REAR_OFFICE]]);
        return m.edge
          ? weighted<BuildingKind>(rng, [["storefront", SIZING.DT_EDGE_SHOP], ["tavern", m.front === undefined ? SIZING.TAVERN_CORE : 0], ["office", 3], ["boarding house", SIZING.DT_EDGE_BOARDING], ["apartment", room ? SIZING.DT_EDGE_APARTMENT : 0]])
          : weighted<BuildingKind>(rng, [["storefront", 78], ["tavern", m.front !== undefined && lotW < 7 ? 0 : m.front === undefined ? SIZING.TAVERN_CORE : faceFront ? SIZING.TAVERN_FRONT : SIZING.TAVERN_BACK], ["office", 4], ["storefront", 8], ["boarding house", SIZING.DT_BOARDING], ["apartment", room ? SIZING.DT_CORE_APARTMENT : 0]]);
      }
      case "dock":
        // On an estuary a lot of the quay's row is a narrow front (25 or 30 ft): a cannery or a warehouse of the dock's kinds needs a lot wide enough to stand a shed on, or the wall of the front street has a gap in it.
        return weighted<BuildingKind>(rng, [["tavern", m.front !== undefined && lotW < 7 ? 0 : m.front === undefined || faceFront ? SIZING.TAVERN_DOCK : SIZING.TAVERN_BACK], ["boarding house", 9], ["storefront", 25], ["warehouse", site.estuary !== undefined ? 0 : m.front === undefined || lotW >= 12 ? 2 : 0], ["cannery", site.estuary !== undefined ? 0 : m.front === undefined || lotW >= 12 ? (cannery ? 14 : 1) : 0]]);
      case "waterfront":
        // On an estuary the terminal's row along the berth is the transit sheds, with a warehouse now and then (and the grain port's silos); the mill's row is its sheds and, now and then, a junkyard (a warehouse stands only in the industrial blocks, near the yard).
        return site.estuary !== undefined
          ? weighted<BuildingKind>(rng, [["port terminal shed", 70], ["warehouse", 16], ["silo", history.port.handles === "grain" ? 20 : 0]])
          : weighted<BuildingKind>(rng, [["port terminal shed", 55], ["warehouse", 30], ["silo", history.port.handles === "grain" ? 25 : 0]]);
      case "mill":
        if (site.estuary !== undefined) return weighted<BuildingKind>(rng, [["mill shed", 92], ["junkyard", 8]]);
        return chance(rng, 0.9) ? "mill shed" : "warehouse";
      case "mill housing":
        return "house";
      case "residential":
        return "house";
      case "highway strip":
        // Every lot of the strip holds what the highway brings: a motel, a gas station, a restaurant, a garage, a big-box store (on a lot 40 m wide or more); no shop, office or house.
        return weighted<BuildingKind>(rng, [["motel", SIZING.STRIP_MOTEL], ["gas station", SIZING.STRIP_GAS], ["restaurant", 12], ["big-box store", lotW >= 40 ? 10 : 0], ["garage", 8]]);
      case "industrial":
        // Behind the terminal along the port road: warehouses, and the freight depot, machine shop, marine supply and substation of a working port.
        return site.estuary !== undefined ? weighted<BuildingKind>(rng, [["warehouse", 48], ["freight depot", 14], ["machine shop", 14], ["marine supply", 12], ["substation", 5]]) : "warehouse";
      default:
        return "warehouse";
    }
  };

  /** The company plat's house blocks inland of the highway, on the hill (where the school and the hospital stood before the downtown took them): built thinner, and not raised by the town's fill, to keep the town the size it was. */
  const hill = (block: Block): boolean => {
    if (layout.meta[block.id]!.tag !== "compass") return false;
    const c = centroid(block.polygon);
    // The big blocks (6500 m2 and more) near the town, where the school and the hospital stood.
    return c.x > roadAt(site, c.z) + 25 && Math.abs(area(block.polygon)) >= 6500 && dist(c, layout.coreCentre) < 420;
  };

  const wantFor = (kind: BuildingKind, W: number, D: number, alley: boolean): Want => {
    const r = (lo: number, hi: number): number => range(rng, lo, hi);
    switch (kind) {
      case "storefront":
      case "tavern":
      case "office":
      case "bank":
      case "hotel":
      case "lodge hall":
        return { width: W - 0.2, depth: Math.min(D - (alley ? 2 : 0.6), D * r(0.8, 1)), setback: 0 };
      case "boarding house":
        return { width: W - 0.2, depth: D * r(0.75, 0.95), setback: 0 };
      case "house":
        return { width: Math.min(W - 3.5, r(8, 11)), depth: r(8, 11.5), setback: r(4.5, 7), slide: r(0.3, 0.7) };
      case "apartment":
        return { width: Math.min(W - 3, r(11, 14)), depth: r(13, 17), setback: r(3, 4) };
      case "warehouse":
        // (On an estuary a warehouse is no deeper than 46 m: the terminal's siding runs behind its row.)
        return { width: W - 3, depth: Math.min(D * r(0.55, 0.9), site.estuary !== undefined ? 46 : Infinity), setback: r(2, 4) };
      case "mill shed":
        // (On an estuary the mill's sheds stand at the water: the pond's boom is before them.)
        return { width: Math.min(W - 6, 70), depth: Math.min(D * r(0.6, 0.85), 45), setback: site.estuary !== undefined ? r(2, 6) : r(6, 12) };
      case "cannery":
      case "port terminal shed":
        return { width: Math.min(W - 4, 70), depth: Math.min(D * 0.8, 40), setback: r(2, 5) };
      case "silo":
        return { width: 14, depth: 14, setback: 4 };
      case "freight depot":
        return { width: W - 3, depth: Math.min(D * 0.5, 26), setback: 3 };
      case "machine shop":
        return { width: Math.min(W - 4, 34), depth: Math.min(D * 0.6, 24), setback: 4 };
      case "marine supply":
        return { width: Math.min(W - 4, 24), depth: Math.min(D * 0.5, 16), setback: 5 };
      case "substation":
        return { width: Math.min(W - 6, 14), depth: 10, setback: 6 };
      case "motel":
        return { width: Math.min(W - 4, 36), depth: r(11, 12.5), setback: r(9, 14) };
      case "gas station":
        return { width: 12, depth: 9, setback: r(12, 18) };
      case "restaurant":
        return { width: 16, depth: 11, setback: 12 };
      case "big-box store":
        return { width: W - 8, depth: Math.min(D * 0.7, 55), setback: D * 0.2 };
      case "garage":
        return { width: 12, depth: 14, setback: 3 };
      case "church":
        return { width: r(12, 15), depth: r(24, 30), setback: 5 };
      case "school":
        return { width: Math.min(W - 4, 60), depth: Math.min(D * 0.75, 30), setback: Math.min(D * 0.1, 4) };
      case "hospital":
        return { width: Math.min(W - 4, 54), depth: Math.min(D * 0.75, 40), setback: 3 };
      case "courthouse":
        return { width: Math.min(W - 4, 46), depth: Math.min(D * 0.7, 30), setback: Math.min(D * 0.15, 5) };
      case "tsunami refuge":
        return { width: 12, depth: 12, setback: 5 };
      case "coast guard station":
        // The station's front wall to the yard, its back (a boat bay) to the sea: the lot's width, 11 m deep.
        return { width: W - 3, depth: Math.min(D - 2, 12), setback: 0.5 };
      case "depot":
        // (On a river's estuary the depot stands on the cove strip beside the main line: its front wall near the platform, which lies between it and the track.)
        return site.estuary !== undefined ? { width: W - 3, depth: 8, setback: 0.5 } : { width: W - 3, depth: 10, setback: 3 };
      case "customs house":
        return { width: W - 1, depth: D * 0.7, setback: 1 };
      case "municipal building":
        return { width: W - 1, depth: D * 0.75, setback: 0 };
      default:
        return { width: W - 2, depth: D * 0.7, setback: 0 };
    }
  };

  const storeysFor = (kind: BuildingKind, era: number, material: Material, district: string, downtown: boolean): number => {
    switch (kind) {
      case "storefront":
      case "tavern":
        // The core is built up (1:1, 2:4, 3:4, 4:2); the old wood rule stays for the dock.
        if (district === "core") return weighted(rng, SIZING.DT_SHOP_STOREYS);
        return era < 1890 && material === "wood" ? weighted(rng, [[1, 4], [2, 6]]) : weighted(rng, [[1, 2], [2, 5], [3, 3], [4, 1]]);
      case "office":
        return weighted(rng, [[2, 4], [3, 4], [4, 2]]);
      case "hotel":
        return int(rng, SIZING.DT_HOTEL_STOREYS[0], SIZING.DT_HOTEL_STOREYS[1]);
      case "bank":
        return 2;
      case "lodge hall":
        return int(rng, 2, 3);
      case "boarding house":
        return downtown ? int(rng, SIZING.DT_HOUSING_STOREYS[0], SIZING.DT_HOUSING_STOREYS[1]) : int(rng, 2, 3);
      case "house":
        return weighted(rng, [[1, 6], [2, 4]]);
      case "apartment":
        return downtown ? int(rng, SIZING.DT_HOUSING_STOREYS[0], SIZING.DT_HOUSING_STOREYS[1]) : int(rng, 2, 3);
      case "warehouse":
        return weighted(rng, [[1, 6], [2, 4]]);
      case "motel":
        return weighted(rng, [[1, 5], [2, 5]]);
      case "municipal building":
        return 3;
      case "courthouse":
        return int(rng, 2, 3);
      case "school":
        return 2;
      case "hospital":
        return int(rng, 3, 4);
      case "customs house":
        return int(rng, 2, 3);
      case "tsunami refuge":
        return 4;
      default:
        return 1;
    }
  };

  const roofFor = (kind: BuildingKind, era: number, downtown = false): Roof => {
    switch (kind) {
      case "storefront":
      case "tavern":
      case "office":
      case "bank":
      case "hotel":
      case "lodge hall":
      case "municipal building":
      case "school":
      case "hospital":
      case "big-box store":
      case "tsunami refuge":
      case "silo":
        return "flat";
      case "house":
        return weighted<Roof>(rng, [["gable", 65], ["hip", 30], ["shed", era >= 1950 ? 15 : 3]]);
      case "apartment":
      case "boarding house":
        // Three or four storeys wall to wall in the downtown: a flat roof, as its shops have, not a hip whose eaves would reach over the next building's wall.
        return downtown || era >= 1950 ? "flat" : "hip";
      case "warehouse":
      case "garage":
        return weighted<Roof>(rng, [["gable", 60], ["flat", 25], ["shed", 15]]);
      case "mill shed":
      case "cannery":
      case "port terminal shed":
        return weighted<Roof>(rng, [["gable", 70], ["shed", 30]]);
      case "freight depot":
      case "machine shop":
        return weighted<Roof>(rng, [["gable", 70], ["shed", 30]]);
      case "marine supply":
      case "substation":
        return "flat";
      case "motel":
        return weighted<Roof>(rng, [["hip", 45], ["flat", 35], ["gable", 20]]);
      case "church":
      case "gas station":
      case "restaurant":
        return kind === "church" ? "gable" : "flat";
      case "courthouse":
      case "customs house":
      case "depot":
        return "hip";
      case "coast guard station":
        return "gable";
      default:
        return "gable";
    }
  };

  const heightFor = (kind: BuildingKind, storeys: number, roof: Roof): number => {
    const rise = roof === "gable" ? 2.2 : roof === "hip" ? 1.9 : roof === "shed" ? 1.2 : 0.7;
    let h: number;
    switch (kind) {
      case "storefront":
      case "tavern":
      case "office":
      case "bank":
      case "hotel":
      case "lodge hall":
      case "municipal building":
        h = 4.5 + (storeys - 1) * 3.6;
        break;
      case "house":
      case "boarding house":
        h = 2.8 * storeys + 0.3;
        break;
      case "apartment":
        h = 3 * storeys;
        break;
      case "warehouse":
        h = 5.5 * storeys;
        break;
      case "mill shed":
        h = range(rng, 9, 14);
        break;
      case "cannery":
      case "port terminal shed":
        h = range(rng, 8, 10.5);
        break;
      case "silo":
        h = range(rng, 28, 36);
        break;
      case "big-box store":
        h = 8.5;
        break;
      case "motel":
        h = 3.2 * storeys;
        break;
      case "school":
      case "hospital":
        h = 4 * storeys;
        break;
      case "courthouse":
      case "customs house":
        h = 4.5 * storeys + 2;
        break;
      case "church":
        h = range(rng, 8, 10) + 4;
        break;
      case "tsunami refuge":
        h = range(rng, 15, 17);
        break;
      case "depot":
        h = 5.5;
        break;
      case "coast guard station":
        h = 6.4;
        break;
      case "freight depot":
        h = 6;
        break;
      case "machine shop":
        h = range(rng, 7, 9);
        break;
      case "marine supply":
        h = 4.8;
        break;
      case "substation":
        h = 3.6;
        break;
      default:
        h = 4.5;
        break;
    }
    return Math.round((h + (kind === "church" || kind === "silo" || kind === "tsunami refuge" ? 0 : rise)) * 10) / 10;
  };

  // Lots by block, to find each mill block's largest lot.
  let largestMillLot = -1;
  {
    let best = -1;
    let bestA = -1;
    for (const lot of lots) {
      if (lot.district !== "mill") continue;
      const e = lotExtents(drafts[lot.id]!);
      const a = (e.sb - e.sa) * (e.tb - e.ta);
      if (a > bestA) {
        bestA = a;
        best = lot.id;
      }
    }
    largestMillLot = best;
  }

  const occupancy = (district: string, kind: string, m: BlockMeta, faceFront: boolean): number => {
    // The quay's face on an estuary is a wall of fronts: every lot that faces the front street is built.
    if (faceFront && (district === "core" || district === "dock")) return 1.5;
    // The public port's terminal is mostly yard: about half its lots are open ground for the cargo (`harbour.ts` fills them).
    if (m.site === "terminal" && district !== "civic") return 0.42;
    switch (district) {
      case "core":
        return fire ? 0.92 : 0.95;
      case "dock":
        return 0.86 - decline;
      case "waterfront":
        return 0.88 - decline;
      case "mill":
        return history.mill.fate === "working" ? 0.95 : history.mill.cleanup ? 0.2 : 0.85;
      case "mill housing":
        return 0.76 - decline;
      case "residential": {
        const claim = m.frame === layout.old.frame;
        return (claim ? 0.8 : 0.62) - decline;
      }
      case "highway strip":
        return SIZING.DT_STRIP_OCC;
      case "industrial":
        return 0.5;
      default:
        return 0.7;
    }
  };

  // The railroad's two lines: nothing stands within the clearance of either (`railKeepOut.ts`).
  const tracks: Line[] = [mainLineOf(site), ...layout.spurs.map((sp) => sp.points)];
  // ---- Walk the lots.
  for (const lot of lots) {
    const draft = drafts[lot.id]!;
    const block = blocks[lot.block]!;
    const m = layout.meta[lot.block]!;
    const ext = lotExtents(draft);
    const W = ext.sb - ext.sa;
    const D = ext.tb - ext.ta;
    const role = lot.role;
    const district = block.district;
    // A lot of the downtown on an estuary faces the front street where its front looks toward the water.
    const front0 = { x: draft.T.x * draft.frontSign, z: draft.T.z * draft.frontSign };
    const faceFront = m.front === true && front0.x * layout.quay.seaward.x + front0.z * layout.quay.seaward.z > 0.5;
    // ... and faces the road inland (the rear row of a double-loaded row 1, or the row across the road) where its front looks away from the water, or it is the row across.
    const faceRear = m.front !== undefined && ((m.row === 1 && m.single !== true && draft.frontSign === 1) || m.row === 2);
    const kind: BuildingKind = role ? ROLE_KIND[role]! : lot.id === largestMillLot ? "mill shed" : kindFor(district, m, W, faceFront, faceRear);
    const forced = role !== null || lot.id === largestMillLot;
    const occ = occupancy(district, kind, m, faceFront);
    const u = next(rng);
    const alleyPlat = layout.plats.find((p) => p.id === block.plat)?.alley ?? null;
    const want0 = wantFor(kind, W, D, alleyPlat !== null);
    // The quay's face on an estuary is built to the street: whatever stands on the front street's land side (a courthouse, an apartment house, a shed) stands at its sidewalk and takes its lot's whole width, so that the street has a wall.
    // ... and the rear row, which faces the road inland, is flats: a narrow lot takes a narrow flat that fills most of its width, so that the doors of the downtown's shops stand near the water.
    const want =
      faceFront && (district === "core" || district === "dock") && kind !== "house"
        ? { ...want0, width: Math.max(want0.width, W - 0.2), setback: Math.min(want0.setback, 0.4) }
        : faceRear && kind === "apartment"
          ? { ...want0, width: Math.max(want0.width, W - 1.2) }
          : want0;
    // A rectangle is refused where the building, with the porch and the addition a house grows, comes within the clearance of a track.
    const clear = (f: { centre: Vec; halfS: number; halfT: number }): boolean =>
      buildingClear(tracks, footprint(f.centre, draft.swap ? f.halfT : f.halfS, draft.swap ? f.halfS : f.halfT, m.bearing, front0, kind));
    let fit = fitRect(draft, want, clear);
    // A landmark's place is held for it: if the building wanted will not fit, a smaller one will.
    // (A lot of the downtown that the building wanted will not fit gets a smaller one too: its blocks are not left mostly empty.)
    if (!fit && (forced || layout.downtown.includes(lot.block))) fit = fitRect(draft, { width: W * 0.6, depth: D * 0.5, setback: 0 }, clear) ?? fitRect(draft, { width: W * 0.35, depth: D * 0.3, setback: 0 }, clear);
    if (!fit) {
      // Where it would have fitted but for the track, the lot is the railroad's (a yard of gravel and weeds), and a landmark keeps its place whatever the track says.
      const free = fitRect(draft, want) ?? (forced ? fitRect(draft, { width: W * 0.6, depth: D * 0.5, setback: 0 }) ?? fitRect(draft, { width: W * 0.35, depth: D * 0.3, setback: 0 }) : null);
      if (free && forced) fit = free;
      else {
        gaps.push({ lot: lot.id, why: free ? "rail" : "poor corner" });
        continue;
      }
    }
    const st = stockFor(kind, district, m, role);
    const storeys = storeysFor(kind, st.era, st.material, district, layout.downtown.includes(lot.block));
    const roof = roofFor(kind, st.era, layout.downtown.includes(lot.block));
    const height = heightFor(kind, storeys, roof);
    const bearing = m.bearing;
    const halfAlong = draft.swap ? fit.halfT : fit.halfS;
    const halfAcross = draft.swap ? fit.halfS : fit.halfT;
    // State: the mill follows its fate, the rest the district's decline.
    let state: BuildingState = "open";
    if (district === "mill") {
      if (history.mill.fate === "closed") state = history.mill.cleanup ? "ruin" : chance(rng, 0.5) ? "vacant" : "ruin";
    } else if (role === null) {
      const vac =
        district === "dock" ? 0.22 : district === "waterfront" ? 0.12 + (millClosed ? 0.1 : 0) : HOUSE_KINDS.includes(kind) ? 0.06 + (bust ? 0.05 : 0) : district === "highway strip" ? (kind === "big-box store" ? 0.35 : 0.22) : 0.05;
      const ruin = district === "dock" ? 0.1 : district === "waterfront" ? 0.08 : district === "core" ? 0 : 0.02;
      const x = next(rng);
      state = x < ruin ? "ruin" : x < ruin + vac ? "vacant" : "open";
      if (district === "core") state = "open"; // set exactly below
    } else if (role === "hotel" && bust && chance(rng, 0.4)) state = "vacant";
    else if (role === "church" && chance(rng, 0.12)) state = "vacant";
    else if (role === "depot" && chance(rng, 0.5)) state = "vacant";
    // (The Coast Guard's station is a public building: it is open.)
    out.push({
      lot: lot.id,
      centre: fit.centre,
      halfAlong,
      halfAcross,
      bearing,
      storeys,
      height,
      roof,
      kind,
      era: st.era,
      material: st.material,
      state,
      front: { x: draft.T.x * draft.frontSign, z: draft.T.z * draft.frontSign },
      keep: forced,
      u,
      occ,
      yard: m.site === "terminal" && district !== "civic",
      soft: district === "residential" && hill(block),
    });
  }

  // Nothing stands in the sea but what belongs there: drop any building that is not landward of the shoreline.
  const polyOf = (d: Draft): Vec[] => orientedRect(d.centre, d.halfAlong, d.halfAcross, bearingU(d.bearing), bearingV(d.bearing));
  const onLand = out.filter((d) => onMadeGround(site, layout.fill, polyOf(d)) || d.keep);
  for (const d of out) if (!onLand.includes(d)) gaps.push({ lot: d.lot, why: "shore" });

  // The town's fill: the chance of each district is raised, together, until enough of the plan is built (a plan of few blocks is built fuller).
  const MIN_BUILT = MIN_BUILDINGS;
  let boost = 0;
  const wanted = Math.max(MIN_BUILT, Math.floor(FILL * lots.length));
  while (boost < 0.6 && onLand.filter((d) => d.keep || d.u < d.occ + (d.yard ? 0 : boost)).length < wanted) boost += 0.03;
  let kept = onLand.filter((d) => d.keep || d.u < d.occ + (d.yard ? 0 : boost));
  // No block of the downtown is left mostly empty: where under `DT_BUILT` of a block's lots stand built (a vacant or boarded building counts), the lots the draw left out are built, in the order of their draws.
  for (const id of layout.downtown) {
    const total = lots.filter((l) => l.block === id).length;
    const need = Math.floor(SIZING.DT_BUILT * total + 0.999);
    let have = kept.filter((d) => d.lot >= 0 && lots[d.lot]!.block === id).length;
    if (have >= need) continue;
    const spare = onLand.filter((d) => !kept.includes(d) && !d.yard && lots[d.lot]!.block === id).sort((p, q) => p.u - q.u || p.lot - q.lot);
    for (const d of spare) {
      if (have >= need) break;
      kept = [...kept, d];
      have++;
    }
  }
  // A lot the town did not build is a house taken down (or a plot never built) and left to brush; the terminal's open yard is the harbour's, not a gap.
  for (const d of onLand) if (!kept.includes(d) && !d.yard) gaps.push({ lot: d.lot, why: "demolished" });

  // The caps below count the buildings OUTSIDE the downtown: the waterfront plat is dense and built up whatever the town's size (the owner's ask), and its buildings take nothing from the houses the history's budgets give the company's plat.
  const inDowntown = (d: Draft): boolean => d.lot >= 0 && layout.downtown.includes(lots[d.lot]!.block);
  const outsideCount = (): number => kept.filter((d) => !inDowntown(d)).length;
  // The town is kept the size it was (the downtown is built up, and a world's memory is the game's tight limit): past `TOWN_CAP` buildings the houses of the hill blocks, where the school and the hospital stood, are the first taken down.
  {
    let excess = Math.min(outsideCount() - SIZING.TOWN_CAP, SIZING.TOWN_CAP_MOST);
    if (excess > 0) {
      const dropped: Draft[] = [];
      for (const h of shuffled(rng, kept.filter((d) => !d.keep && d.soft && d.kind === "house"))) {
        if (excess <= 0) break;
        dropped.push(h);
        excess--;
      }
      kept = kept.filter((d) => !dropped.includes(d));
      for (const d of dropped) gaps.push({ lot: d.lot, why: "demolished" });
    }
  }

  // And no town holds more than `TOWN_MAX` buildings: past it the houses of the company's far blocks, the farthest from the core first, are taken down (the same cap, drawn out: the downtown's shops and flats are never taken).
  if (outsideCount() > SIZING.TOWN_MAX) {
    const far = kept
      .filter((d) => !d.keep && d.kind === "house" && !layout.downtown.includes(lots[d.lot]!.block))
      .sort((p, q) => dist(q.centre, layout.coreCentre) - dist(p.centre, layout.coreCentre) || q.lot - p.lot);
    const dropped: Draft[] = far.slice(0, outsideCount() - SIZING.TOWN_MAX);
    kept = kept.filter((d) => !dropped.includes(d));
    for (const d of dropped) gaps.push({ lot: d.lot, why: "demolished" });
  }

  // The town is condensed: past a cap, the houses thin out (they are what a map can lose without losing the story).
  const cap = int(rng, HOUSE_CAP[0], HOUSE_CAP[1]);
  if (outsideCount() > cap) {
    const houses = shuffled(rng, kept.filter((d) => !d.keep && d.kind === "house" && !layout.downtown.includes(lots[d.lot]!.block)));
    let excess = outsideCount() - cap;
    const dropped: Draft[] = [];
    for (const h of houses) {
      if (excess <= 0) break;
      dropped.push(h);
      excess--;
    }
    kept = kept.filter((d) => !dropped.includes(d));
    for (const d of dropped) gaps.push({ lot: d.lot, why: "demolished" });
  }

  // ---- What the downtown always has, whatever the draws gave: an open lodging (a hotel, motel or boarding house) and an open tavern. Where one stands but is shut or vacant it is opened; where
  // none stands, a shop of the downtown becomes one. (The cafe and the places' units are the business stage's: `business/index.ts`.)
  /** The tavern the downtown is guaranteed: the core's vacancy leaves it open. */
  const guarded: Draft[] = [];
  {
    const downSet = layout.downtown;
    const inDown = (d: Draft): boolean => d.lot >= 0 && downSet.includes(lots[d.lot]!.block);
    const area = (d: Draft): number => d.halfAlong * d.halfAcross;
    /** The shop of the downtown that becomes the missing building: an open one that is no landmark, the broadest first. */
    const shopToConvert = (prefer: (d: Draft) => number): Draft | null => {
      const open = kept.filter((d) => inDown(d) && !d.keep && d.state === "open" && (d.kind === "storefront" || d.kind === "office"));
      const pool = open.length > 0 ? open : kept.filter((d) => inDown(d) && !d.keep && d.state !== "ruin" && !HOUSE_KINDS.includes(d.kind) && d.kind !== "tavern" && !["hotel", "motel", "boarding house"].includes(d.kind));
      pool.sort((p, q) => prefer(q) - prefer(p) || area(q) - area(p) || p.lot - q.lot);
      return pool[0] ?? null;
    };
    const convert = (d: Draft, kind: BuildingKind, storeys: number): void => {
      d.kind = kind;
      d.storeys = Math.max(d.storeys, storeys);
      d.roof = roofFor(kind, d.era, true);
      d.height = heightFor(kind, d.storeys, d.roof);
      d.state = "open";
    };
    const LODGING: readonly BuildingKind[] = ["hotel", "motel", "boarding house"];
    if (!kept.some((d) => inDown(d) && LODGING.includes(d.kind) && d.state === "open")) {
      const had = kept.filter((d) => inDown(d) && LODGING.includes(d.kind) && d.state !== "ruin").sort((p, q) => Number(q.keep) - Number(p.keep) || area(q) - area(p) || p.lot - q.lot);
      if (had.length > 0) had[0]!.state = "open";
      else {
        const shop = shopToConvert((d) => (d.kind === "storefront" ? 1 : 0));
        if (shop) convert(shop, "boarding house", int(rng, SIZING.DT_HOUSING_STOREYS[0], SIZING.DT_HOUSING_STOREYS[1]));
      }
    }
    // The downtown holds at least `DT_LODGING_MIN` lodging buildings (the hotel and boarding houses) and `DT_APARTMENT_MIN` buildings with flats (apartment buildings and the shops with flats over them): a shop is made one only where it holds fewer, vacant shops of its outer blocks first.
    const edgeOf = (d: Draft): number => (layout.meta[lots[d.lot]!.block]!.edge ? 2 : 0);
    const have = (ks: readonly BuildingKind[]): number => kept.filter((d) => inDown(d) && ks.includes(d.kind) && d.state !== "ruin").length;
    const flats = (): number => kept.filter((d) => inDown(d) && d.state !== "ruin" && (d.kind === "apartment" || (SHOP_KINDS.includes(d.kind) && d.storeys >= 2))).length;
    while (have(LODGING) < SIZING.DT_LODGING_MIN) {
      const shop = shopToConvert((d) => edgeOf(d) + (d.kind === "storefront" ? 1 : 0));
      if (!shop) break;
      convert(shop, "boarding house", int(rng, SIZING.DT_HOUSING_STOREYS[0], SIZING.DT_HOUSING_STOREYS[1]));
    }
    while (flats() < SIZING.DT_APARTMENT_MIN) {
      const shop = shopToConvert((d) => edgeOf(d) + (d.kind === "storefront" ? 1 : 0));
      if (!shop) break;
      convert(shop, "apartment", int(rng, SIZING.DT_HOUSING_STOREYS[0], SIZING.DT_HOUSING_STOREYS[1]));
    }
    if (!kept.some((d) => inDown(d) && d.kind === "tavern" && d.state === "open")) {
      const had = kept.filter((d) => inDown(d) && d.kind === "tavern" && d.state !== "ruin").sort((p, q) => area(q) - area(p) || p.lot - q.lot);
      if (had.length > 0) had[0]!.state = "open";
      else {
        // The dock's shops first (the rough waterfront is where a tavern stands), then the core's.
        const onFront = (d: Draft): boolean => layout.meta[lots[d.lot]!.block]!.front === true && d.front !== null && d.front.x * layout.quay.seaward.x + d.front.z * layout.quay.seaward.z > 0.5;
        const shop = shopToConvert((d) => (onFront(d) ? 3 : 0) + (blocks[lots[d.lot]!.block]!.district === "dock" ? 2 : 0) + (d.kind === "storefront" ? 1 : 0));
        if (shop) convert(shop, "tavern", 1);
      }
    }
    const bar = kept.find((d) => inDown(d) && d.kind === "tavern" && d.state === "open");
    if (bar) guarded.push(bar);
  }

  // The core's shops are built up: at least `DT_SHOPS_TALL` of them stand 3 storeys or more (the weights alone leave the median at 2 in a third of towns), so the lowest are raised to 3.
  {
    const coreShops = kept.filter((d) => d.lot >= 0 && SHOP_KINDS.includes(d.kind) && blocks[lots[d.lot]!.block]!.district === "core");
    // The core proper (its inner blocks) first, then every core block's shops together: both stand tall by the share.
    for (const list of [coreShops.filter((d) => !layout.meta[lots[d.lot]!.block]!.edge), coreShops]) {
      const low = list.filter((d) => d.storeys < 3).sort((p, q) => p.storeys - q.storeys || p.lot - q.lot);
      let tall = list.length - low.length;
      for (const d of low) {
        if (tall >= SIZING.DT_SHOPS_TALL * list.length) break;
        d.storeys = 3;
        d.height = heightFor(d.kind, d.storeys, d.roof);
        tall++;
      }
    }
  }

  // The main city is busy: nothing of the downtown is a ruin, and its shops stand vacant at the history's share capped at `DT_VACANT_CAP` in the core and at `DT_VACANT_ALL` in an outer block and on the dock (so the whole
  // downtown is at most `DT_VACANT_ALL`). What the history's share would add beyond that is not built vacant, and is not given to another block.
  {
    const dtOf = (d: Draft): boolean => d.lot >= 0 && layout.downtown.includes(lots[d.lot]!.block);
    for (const d of kept) if (dtOf(d) && !d.keep && !guarded.includes(d)) d.state = "open";
    const shopsOf = (f: (d: Draft) => boolean): Draft[] => kept.filter((d) => d.lot >= 0 && !d.keep && !guarded.includes(d) && SHOP_KINDS.includes(d.kind) && f(d));
    const groups: [Draft[], number][] = [
      [shopsOf((d) => blocks[lots[d.lot]!.block]!.district === "core" && !layout.meta[lots[d.lot]!.block]!.edge), SIZING.DT_VACANT_CAP],
      [shopsOf((d) => blocks[lots[d.lot]!.block]!.district === "core" && layout.meta[lots[d.lot]!.block]!.edge), SIZING.DT_VACANT_ALL],
      [shopsOf((d) => blocks[lots[d.lot]!.block]!.district === "dock"), SIZING.DT_VACANT_ALL],
    ];
    for (const [list, cap] of groups) {
      const n = Math.min(Math.round(list.length * history.present.vacantShare), Math.floor(list.length * cap));
      const order = shuffled(rng, list);
      for (let i = 0; i < order.length; i++) order[i]!.state = i < n ? "vacant" : "open";
    }
  }

  // ---- Piers, and the sheds on piles at their ends, where the layout found water for them: from the quay and from the flats' shore.
  // (The piers' draws are a stream of their own, so that what the downtown's lots drew before them moves no pier's shed.)
  const prng = stageRng(site.seed, "piers");
  const piers: Draft[] = [];
  for (const spot of layout.pierSpots) {
    const block = blocks[spot.block];
    const m = block ? layout.meta[spot.block]! : null;
    const shoreSite = m?.site ?? null;
    const dockSide = spot.kind === "quay" && m !== null && m.d > 0;
    const cannery = history.founding.purpose === "cannery" && dockSide && chance(prng, 0.6);
    const terminalShed = shoreSite === "terminal" && chance(prng, 0.7);
    const bearing = spot.kind === "quay" ? layout.old.bearing : COMPASS;
    let shedLen = (cannery || terminalShed) && spot.length >= 54 ? 24 : 0;
    // A shed on piles that would stand within the clearance of a track is not built: the pier runs out bare.
    if (shedLen > 0) {
      const mid = spot.length - shedLen / 2;
      const shed = footprint({ x: spot.origin.x + spot.dir.x * mid, z: spot.origin.z + spot.dir.z * mid }, Math.max(spot.width + 4, 16) / 2, shedLen / 2, bearing, null, "port terminal shed");
      if (!buildingClear(tracks, shed)) shedLen = 0;
    }
    const pierLen = spot.length - shedLen;
    const mk = (s0: number, s1: number, w: number, kind: BuildingKind, state: BuildingState, material: Material, h: number): Draft => {
      // The rectangle from s0 to s1 metres along the pier's own line, `w` wide.
      const mid = (s0 + s1) / 2;
      const c: Vec = { x: spot.origin.x + spot.dir.x * mid, z: spot.origin.z + spot.dir.z * mid };
      return {
        lot: -1,
        centre: c,
        halfAlong: w / 2,
        halfAcross: (s1 - s0) / 2,
        bearing,
        storeys: 1,
        height: h,
        roof: kind === "pier" ? "flat" : "gable",
        kind,
        era: kind === "pier" ? dec(1880 + int(prng, 0, 90)) : dec(1900 + int(prng, 0, 80)),
        material,
        state,
        front: null,
        keep: false,
        u: 0,
        occ: 1,
        yard: false,
        soft: false,
      };
    };
    const pierState: BuildingState = millClosed && shoreSite === "mill" && chance(prng, 0.5) ? "ruin" : "open";
    piers.push(mk(0, pierLen, spot.width, "pier", pierState, "wood", 2.5));
    if (shedLen > 0) {
      const kind: BuildingKind = cannery ? "cannery" : "port terminal shed";
      piers.push(mk(pierLen, pierLen + shedLen, Math.max(spot.width + 4, 16), kind, "open", cannery ? "wood" : "metal", 9));
    }
  }

  // ---- The docks of the working waterfront (a river's estuary): a pier from the bank, the sheds of its trade in line along it on piles.
  for (const dk of layout.working?.docks ?? []) {
    const pw = dk.width;
    const along = Math.abs(dk.dir.z) > 0.5;
    const mkDock = (s0: number, s1: number, w: number, kind: BuildingKind, state: BuildingState, material: Material, h: number, roof: Roof, era: number): Draft => {
      const mid = (s0 + s1) / 2;
      return {
        lot: -1,
        centre: { x: dk.landing.x + dk.dir.x * mid, z: dk.landing.z + dk.dir.z * mid },
        halfAlong: along ? (s1 - s0) / 2 : w / 2,
        halfAcross: along ? w / 2 : (s1 - s0) / 2,
        bearing: COMPASS,
        storeys: 1,
        height: h,
        roof,
        kind,
        era,
        material,
        state,
        front: null,
        keep: false,
        u: 0,
        occ: 1,
        yard: false,
        soft: false,
      };
    };
    // The pier runs to the first shed in line with it (the whole way where none is), the sheds follow it; a shed beside the pier stands on its side.
    const inLine = dk.sheds.filter((sh) => sh.side === 0);
    const pierEnd = inLine.length > 0 ? Math.min(...inLine.map((sh) => sh.s0)) : dk.length;
    piers.push(mkDock(0, pierEnd, pw, "pier", "open", "wood", 2.5, "flat", dec(1890 + int(prng, 0, 80))));
    for (const sh of dk.sheds) {
      const d = mkDock(sh.s0, sh.s1, sh.width, sh.kind, sh.state, sh.material, sh.height, sh.roof, dec(1920 + int(prng, 0, 70)));
      // (The shed's deck lies against the pier's edge: across is x for a pier along z, z for one along x.)
      const off = sh.side * (pw / 2 + sh.width / 2);
      piers.push(sh.side === 0 ? d : { ...d, centre: along ? { x: d.centre.x + off, z: d.centre.z } : { x: d.centre.x, z: d.centre.z + off } });
    }
  }

  const all = [...kept, ...piers];
  const buildings: Building[] = all.map((d, id) => ({
    id,
    lot: d.lot,
    centre: d.centre,
    halfAlong: d.halfAlong,
    halfAcross: d.halfAcross,
    bearing: d.bearing,
    storeys: d.storeys,
    height: d.height,
    roof: d.roof,
    kind: d.kind,
    era: d.era,
    material: d.material,
    state: d.state,
    front: d.front,
  }));
  return { buildings, gaps: gaps.sort((p, q) => p.lot - q.lot) };
}
