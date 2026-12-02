/** What a building's walls are laid out as: the openings, and so the doors and the steps up to them, are planned by it. */
import type { BuildingKind } from "../types.js";

export type Profile = "shop" | "house" | "civic" | "industrial" | "church";

export const PROFILE: Record<BuildingKind, Profile> = {
  storefront: "shop",
  hotel: "civic",
  bank: "civic",
  "lodge hall": "civic",
  church: "church",
  house: "house",
  apartment: "house",
  warehouse: "industrial",
  "mill shed": "industrial",
  cannery: "industrial",
  "port terminal shed": "industrial",
  "gas station": "shop",
  motel: "house",
  "big-box store": "industrial",
  school: "civic",
  hospital: "civic",
  office: "civic",
  "municipal building": "civic",
  courthouse: "civic",
  "tsunami refuge": "civic",
  tavern: "shop",
  "boarding house": "house",
  depot: "industrial",
  "customs house": "civic",
  silo: "industrial",
  garage: "industrial",
  restaurant: "shop",
  "fire hall": "industrial",
  "shake mill": "industrial",
  junkyard: "industrial",
  pier: "industrial",
};
