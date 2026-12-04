/**
 * The list a player sitting in a bar, a cafe or a restaurant orders from: the room's menu (`sim/needs/spots.ts`) with each item's name, a key 1 to 4 for each, and the press that
 * orders it. A pick is one command's bits, `ORDER_BIT` with the item's index in bits 5 and 6, which the host reads (`needsPressed`). The list is shown while the local player sits
 * in a room that serves, with no order in progress; a room that serves nothing (the lodging's lobby) has none.
 */
import { ORDER_BIT } from "../../sim/car/tuning.js";
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { ALCOHOL, type ItemId } from "../../sim/needs/needs.js";
import { CUT_OFF } from "../../sim/needs/rules.js";
import { menuOf, servesOf } from "../../sim/needs/spots.js";
import { MENU_WORDS } from "../words.js";

/** An entry of the list: what is ordered, and what the button says. */
export type OrderEntry = { item: ItemId; label: string };

/** The keys that pick an entry, first to fourth. */
export const ORDER_KEYS: readonly string[] = ["Digit1", "Digit2", "Digit3", "Digit4"];

/** The entries of a room's list, empty where it serves nothing. */
export function orderItems(room: InsideRoom): readonly OrderEntry[] {
  return menuOf(servesOf(room)).map((item) => ({ item, label: MENU_WORDS[item] }));
}

/** The command bits for picking entry `index` (0 to 3). */
export function orderBits(index: number): number {
  return ORDER_BIT | ((index & 3) << 5);
}

/** The pick made and not yet sent: an index, or -1. A key or a button sets it; the next command takes it (once). */
export const ORDER_PICK = { index: -1 };

/** Takes the pending pick as bits (0 for none), clearing it. */
export function takeOrderBits(): number {
  const i = ORDER_PICK.index;
  ORDER_PICK.index = -1;
  return i < 0 ? 0 : orderBits(i);
}

/** What the digit keys listen on: a window, or anything that takes listeners (a test's). */
export type OrderKeyTarget = {
  addEventListener(type: string, listener: (event: { code?: string; repeat?: boolean; target?: unknown; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }) => void): void;
  removeEventListener(type: string, listener: (event: { code?: string }) => void): void;
};

/** Keys 1 to 4 pick an entry while the list is shown (`shown()` gives the number of entries, 0 for no list) and play has the controls. Returns the undo. */
export function listenOrderKeys(target: OrderKeyTarget | null, playing: () => boolean, shown: () => number): () => void {
  const down = (e: { code?: string; repeat?: boolean; target?: unknown; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): void => {
    if (e.repeat === true || e.ctrlKey === true || e.altKey === true || e.metaKey === true || !playing()) return;
    const tag = (e.target as { tagName?: unknown } | null | undefined)?.tagName;
    if (typeof tag === "string" && /^(INPUT|TEXTAREA|SELECT)$/i.test(tag)) return;
    const at = ORDER_KEYS.indexOf(e.code ?? "");
    if (at >= 0 && at < shown()) ORDER_PICK.index = at;
  };
  target?.addEventListener("keydown", down);
  return () => target?.removeEventListener("keydown", down);
}

/** Whether picking entry `index` is alcohol the bar refuses at `drinks` drinks (the host refuses it too, silently; the screen says the bartender's line). */
export function refusedPick(entries: readonly OrderEntry[], index: number, drinks: number): boolean {
  const entry = entries[index];
  return entry !== undefined && drinks >= CUT_OFF && ALCOHOL.includes(entry.item);
}
