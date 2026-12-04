/**
 * The paper menu a seated player is handed: what it says for each place that serves (the bar's taproom board, the cafe's chalkboard, the restaurant's printed card) as data the HUD
 * paints (`hud.ts` `setMenu`). The title is the place's own name, the one on its sign (the plan's tenant), item names are the order list's (the restaurant's meal is its salmon),
 * each item has one line under it, and a key 1 to 4 picks it. No prices: there is no money in the game. Built once per room and kept.
 */
import { planFor } from "../../sim/town/planFor.js";
import type { InsideRoom } from "../../sim/inside/rooms.js";
import type { ItemId } from "../../sim/needs/needs.js";
import { menuOf, servesOf } from "../../sim/needs/spots.js";
import * as W from "../words.js";

export type MenuLook = "bar" | "cafe" | "restaurant";
/** One line of the card: the item, the key that picks it, its name and the line under it. */
export type MenuLine = { readonly item: ItemId; readonly key: string; readonly name: string; readonly blurb: string };
/** The card of a place: its look, its title and its lines, in the order of the order list (so line `i` is the pick `i`). */
export type MenuModel = { readonly look: MenuLook; readonly title: string; readonly lines: readonly MenuLine[] };

const BLURBS: Readonly<Record<MenuLook, Readonly<Partial<Record<ItemId, string>>>>> = {
  bar: { beer: W.MENU_LINE_BAR_BEER, whiskey: W.MENU_LINE_BAR_WHISKEY, water: W.MENU_LINE_BAR_WATER, pretzels: W.MENU_LINE_BAR_PRETZELS },
  cafe: { coffee: W.MENU_LINE_CAFE_COFFEE, pastry: W.MENU_LINE_CAFE_PASTRY, sandwich: W.MENU_LINE_CAFE_SANDWICH, water: W.MENU_LINE_CAFE_WATER },
  restaurant: { meal: W.MENU_LINE_RESTAURANT_SALMON, wine: W.MENU_LINE_RESTAURANT_WINE, water: W.MENU_LINE_RESTAURANT_WATER },
};

const FALLBACK_NAME: Readonly<Record<MenuLook, string>> = { bar: W.MAP_BAR_NAME, cafe: W.MAP_CAFE_NAME, restaurant: W.MAP_RESTAURANT_NAME };

/** What an item is called on a place's card: the order list's name, but for the restaurant's meal. */
export function itemName(look: MenuLook, item: ItemId): string {
  return look === "restaurant" && item === "meal" ? W.ITEM_SALMON : W.MENU_WORDS[item];
}

/** The place's own name, the one on its sign (the plan's tenant for its unit), or a plain name for the kind of place where the unit has none. */
export function placeName(seed: number, room: InsideRoom, look: MenuLook): string {
  const unit = planFor(seed).uses[room.building]?.units.find((u) => u.id === room.unit);
  const name = unit?.tenant?.name;
  return name !== undefined && name.length > 0 ? name : FALLBACK_NAME[look];
}

const CARDS = new Map<string, MenuModel | null>();

/** The card of a room, or null for a room that serves nothing. */
export function menuModel(seed: number, room: InsideRoom): MenuModel | null {
  const key = `${seed}:${room.id}`;
  const kept = CARDS.get(key);
  if (kept !== undefined) return kept;
  const look = servesOf(room);
  const card: MenuModel | null =
    look === null
      ? null
      : {
          look,
          title: placeName(seed, room, look),
          lines: menuOf(look).map((item, i) => ({ item, key: String(i + 1), name: itemName(look, item), blurb: BLURBS[look][item] ?? "" })),
        };
  CARDS.set(key, card);
  return card;
}
