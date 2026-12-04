/**
 * A player's daily needs, as simulation state: when they last drank, ate, slept and washed, and how many drinks of alcohol they carry. Every
 * time is a tick of the world's clock (`HOUR_TICKS` to a game hour), never a wall-clock time, so every peer reads the same level from the
 * same record. A tick of `-1` means "not started": the host sets it to the current tick on the player's first step (`startNeeds`), and a
 * need not started is never due.
 *
 * Integer arithmetic only: `+ - *`, `floor`, `max`, `min`, held to the simulation's rules (AGENTS.md).
 */

const { floor, max, min } = Math;

/** Game ticks in one game hour (`SIM_TICK_HZ` 60, `HOUR_S` 120). */
export const HOUR_TICKS = 7200;

/** Drinks a player can carry at most. */
const MAX_DRINKS = 15;

/** The console's hour the day counts from, the tick it was set at and the night's shift then (`DayClock`'s record, kept on the world by the game). */
export type ClockBase = { hour: number; tick: number; shift: number };

/** The hour at `tick` with the night's `shift`, not yet wrapped: the base's hour plus the ticks since the base was set, at `HOUR_TICKS` to an hour. The one formula the sim and the shown clock share. */
export function hoursAt(base: ClockBase, tick: number, shift: number): number {
  return base.hour + (tick + shift - base.tick - base.shift) / HOUR_TICKS;
}

/** The needs, each by the hours it takes to be due. */
export type NeedName = "thirst" | "hunger" | "sleep" | "smell";

/** Ticks since the last time a need was met at which it is due (level 1). */
export const DUE: Readonly<Record<NeedName, number>> = {
  thirst: 6 * HOUR_TICKS,
  hunger: 8 * HOUR_TICKS,
  sleep: 18 * HOUR_TICKS,
  smell: 48 * HOUR_TICKS,
};

/** Ticks since the last time a need was met at which it is strong (level 2). */
export const STRONG: Readonly<Record<NeedName, number>> = {
  thirst: 12 * HOUR_TICKS,
  hunger: 16 * HOUR_TICKS,
  sleep: 30 * HOUR_TICKS,
  smell: 72 * HOUR_TICKS,
};

/** One player's record. Every `...At` is a tick (`-1` for not started); `drinks` is 0 to 15, as of the tick `drinksAt`. */
export type Needs = {
  drankAt: number;
  ateAt: number;
  sleptAt: number;
  washedAt: number;
  drinks: number;
  drinksAt: number;
};

/** What a bar, a cafe or a restaurant sells. */
export type ItemId = "beer" | "whiskey" | "wine" | "water" | "coffee" | "pretzels" | "pastry" | "sandwich" | "meal";

/** The items that add a drink. */
export const ALCOHOL: readonly ItemId[] = ["beer", "whiskey", "wine"];
/** What is drunk rather than eaten: taken in one sip (`sim/needs/rules.ts` `DRINK_TICKS`). */
export const DRINKS: readonly ItemId[] = ["beer", "whiskey", "wine", "water", "coffee"];

/** A new record: nothing started, no drinks. */
export function newNeeds(): Needs {
  return { drankAt: -1, ateAt: -1, sleptAt: -1, washedAt: -1, drinks: 0, drinksAt: 0 };
}

/** Starts every need not yet started at `tick`. */
export function startNeeds(n: Needs, tick: number): void {
  if (n.drankAt === -1) n.drankAt = tick;
  if (n.ateAt === -1) n.ateAt = tick;
  if (n.sleptAt === -1) n.sleptAt = tick;
  if (n.washedAt === -1) n.washedAt = tick;
  if (n.drinksAt === -1) n.drinksAt = tick;
}

/** The drinks a player carries at `tick`: one wears off each hour. A `drinksAt` not started changes nothing. */
export function drinksNow(n: Needs, tick: number): number {
  if (n.drinksAt === -1) return n.drinks;
  return max(0, n.drinks - floor(max(0, tick - n.drinksAt) / HOUR_TICKS));
}

/** The tick a need is measured from. */
function sinceOf(n: Needs, need: NeedName): number {
  if (need === "thirst") return n.drankAt;
  if (need === "hunger") return n.ateAt;
  if (need === "sleep") return n.sleptAt;
  return n.washedAt;
}

/** How pressing a need is at `tick`: 0 fine, 1 due, 2 strong. A need not started is 0. */
export function levelOf(n: Needs, need: NeedName, tick: number): 0 | 1 | 2 {
  const from = sinceOf(n, need);
  if (from === -1) return 0;
  const since = tick - from;
  if (since >= STRONG[need]) return 2;
  if (since >= DUE[need]) return 1;
  return 0;
}

/** Takes one drink off, as of `tick`. */
function oneOff(n: Needs, tick: number): void {
  n.drinks = max(0, drinksNow(n, tick) - 1);
  n.drinksAt = tick;
}

/** A player has `item`: thirst, hunger and drinks move as the item says. */
export function consume(n: Needs, item: ItemId, tick: number): void {
  if (item === "beer" || item === "whiskey" || item === "wine") {
    n.drankAt = tick;
    n.drinks = min(MAX_DRINKS, drinksNow(n, tick) + 1);
    n.drinksAt = tick;
  } else if (item === "water" || item === "coffee") {
    n.drankAt = tick;
    oneOff(n, tick);
  } else if (item === "pretzels" || item === "pastry") {
    n.ateAt = max(n.ateAt, tick - 4 * HOUR_TICKS);
    oneOff(n, tick);
  } else {
    n.ateAt = tick;
    oneOff(n, tick);
  }
}

/** A player has washed. */
export function wash(n: Needs, tick: number): void {
  n.washedAt = tick;
}

/** A night's sleep with the clock jumped `skip` ticks on: slept, and every other need, the drinks' wearing off included, `skip` ticks older (a skip of 0 changes nothing but sleep). */
export function night(n: Needs, tick: number, skip: number): void {
  n.sleptAt = tick;
  if (n.drinksAt !== -1) n.drinksAt -= skip;
  if (n.drankAt !== -1) n.drankAt -= skip;
  if (n.ateAt !== -1) n.ateAt -= skip;
  if (n.washedAt !== -1) n.washedAt -= skip;
}

/** A rest without the jump: slept, and nothing else changes. */
export function rest(n: Needs, tick: number): void {
  n.sleptAt = tick;
}
