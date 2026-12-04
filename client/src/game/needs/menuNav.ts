/**
 * Moving through the held menu with the arrow keys (screen only). The card is two pages: the left holds the first half of the items, the right the rest and, last, "Not now".
 * Its rows are numbered in reading order, items 0 to n-1 and "Not now" n. Up and down move one row (from the foot of the left page down to the head of the right), left and
 * right jump to the same place on the other page, and Enter takes the row: an item is ordered, "Not now" puts the card away. Pure; `seated.ts` holds the row and `car/side.ts` the keys.
 */

export type NavKey = "up" | "down" | "left" | "right";

/** The keys that move through the menu, by the keyboard's names, and the one that takes a row. */
export const NAV_KEYS: Readonly<Record<string, NavKey>> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
export const TAKE_KEYS: readonly string[] = ["Enter", "NumpadEnter"];

/** How many items the left page holds of `n`. */
export function leftPage(n: number): number {
  return Math.ceil(n / 2);
}

/** The row after `key` from `row`, on a card of `n` items (rows 0 to n, "Not now" the last). */
export function moveRow(row: number, key: NavKey, n: number): number {
  const last = n;
  const l = leftPage(n);
  const r = Math.max(0, Math.min(last, row));
  switch (key) {
    case "up":
      return Math.max(0, r - 1);
    case "down":
      return Math.min(last, r + 1);
    case "left":
      return r >= l ? Math.max(0, Math.min(l - 1, r - l)) : r;
    case "right":
      return r < l ? Math.min(last, r + l) : r;
  }
}

/** What Enter on `row` does: order item `row`, or put the card away. */
export function takeRow(row: number, n: number): { order: number } | { close: true } {
  return row >= 0 && row < n ? { order: row } : { close: true };
}
