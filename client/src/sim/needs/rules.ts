/**
 * Sitting, ordering and being served, lying down and washing in the game's rules: a press on a seat, the bed or the shower of the room a player is in, and the
 * host's countdown of an order or a wash. The pattern is `inside/rules.ts`'s: a press on the host, a phase that counts ticks, and then the move.
 *
 * A player in `SITTING`, `ASLEEP` or `WASHING` is not held by the engine (`Rules.held`): a held player presses nothing (`net/game.ts`: "a player the rules hold
 * still presses nothing"), and a seated player must press to get up and to order. So `needsMove` keeps the body in place instead, on every machine.
 *
 * Simulation code: `+ - * /`, `abs`, `min`, `max`, `sqrt` only; no collection is walked (the callers pass the players as a sorted array).
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { facingYaw } from "@csarkosh/engine/sim/facing";
import { FOOT } from "../car/types.js";
import { INTERACT_BIT, ORDER_BIT } from "../car/tuning.js";
import { groundAt } from "../inside/designWalk.js";
import { fitsInRoom, fromRoom, INSIDE, roomOf, SITTING, ASLEEP, WASHING, type Inside, type InsideRoom } from "../inside/rooms.js";
import { ALCOHOL, DRINKS, HOUR_TICKS, type ItemId, hoursAt, type ClockBase, consume, drinksNow, night, rest, startNeeds, wash, type Needs } from "./needs.js";
import { menuOf, servesOf, spotAt, spotsOf, type Spot } from "./spots.js";

/**
 * Ticks from an order to the plate on the table, and from the plate to the last bite or swallow (at 60 a second): about 20 s to drink or eat it, in sips and bites
 * (`game/needs/sips.ts`). What it does to the needs counts when it lands on the table, so getting up halfway through still counts it.
 */
export const SERVE_TICKS = 240, EAT_TICKS = 1200;
/** A drink is taken in one sip: its order ends `DRINK_TICKS` (4 s) after it lands, `EAT_TICKS - DRINK_TICKS` before the end a plate's takes. */
export const DRINK_TICKS = 240;

/** The ticks left of an order when it is done: 0 for food, eaten in bites over `EAT_TICKS`; a drink's sip is over sooner. */
export function doneAt(item: ItemId | undefined): number {
  return item !== undefined && DRINKS.includes(item) ? EAT_TICKS - DRINK_TICKS : 0;
}
/** Ticks a shower takes: 12 s, the water running and the player humming (`game/needs/showerSound.ts`). */
export const WASH_TICKS = 720;
/** The drinks at which the bar refuses alcohol. */
export const CUT_OFF = 6;
/** How far beside a spot (metres) a player is put when they get up, tried at these distances. */
const BESIDE = [0.6, 0.9, 1.2, 1.6, 2.0] as const;

/** What the rules read of a player. */
export type NeedsPlayer = {
  id: number;
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  yaw: number;
  grounded: boolean;
  ride: { phase: number };
  inside: Inside;
  needs: Needs;
  order: { item: number; ticks: number };
};
/** What the rules read of the world: its seed, its tick, the night's jump of the shared clock, and the console's hour that clock counts from. */
export type NeedsWorld = { forest: { seed: number }; state: { tick: number; clockShift: number }; clockBase: ClockBase };

/** Whether a phase is one the player is kept in place in. */
function placed(phase: number): boolean {
  return phase === SITTING || phase === ASLEEP || phase === WASHING;
}

function spotById(room: InsideRoom, id: number): Spot | undefined {
  const spots = spotsOf(room);
  for (let i = 0; i < spots.length; i++) if ((spots[i] as Spot).id === id) return spots[i];
  return undefined;
}

/** Whether another player of the room holds a spot. */
function taken(room: InsideRoom, id: number, self: NeedsPlayer, players: readonly NeedsPlayer[]): boolean {
  for (let i = 0; i < players.length; i++) {
    const q = players[i] as NeedsPlayer;
    if (q === self || q.id === self.id) continue;
    if (q.inside.place === room.id && q.inside.spot === id && placed(q.inside.phase)) return true;
  }
  return false;
}

/** Puts a player on a spot at rest: the hull's centre where the spot is, its feet at the spot's height. */
function putOn(room: InsideRoom, p: NeedsPlayer, sp: Spot): void {
  const at = fromRoom(room, room.s0 + sp.s, sp.d);
  p.pos = { x: at.x, y: sp.y + PLAYER_HALF.y, z: at.z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  p.yaw = facingYaw(sp.fx, sp.fz);
}

/** Gets a player up beside the spot they hold: the nearest place round it where a hull stands free, behind it first, else on the spot itself. Their order is dropped. */
function getUp(room: InsideRoom, p: NeedsPlayer): void {
  const sp = spotById(room, p.inside.spot);
  if (sp !== undefined) {
    // The spot's facing in the room's frame, and the directions beside it.
    const fs = sp.fx * room.tx + sp.fz * room.tz;
    const fd = -(sp.fx * room.nx + sp.fz * room.nz);
    const dirs = [[-fs, -fd], [-fd, fs], [fd, -fs], [fs, fd], [-fs - fd, -fd + fs], [-fs + fd, -fd - fs], [fs - fd, fd + fs], [fs + fd, fd - fs]] as const;
    const feet = sp.y - room.floorY;
    for (let k = 0; k < BESIDE.length; k++) {
      for (let j = 0; j < dirs.length; j++) {
        const dir = dirs[j] as readonly [number, number];
        const s = sp.s + dir[0] * (BESIDE[k] as number);
        const d = sp.d + dir[1] * (BESIDE[k] as number);
        const ground = groundAt(room.design, s, d, feet);
        if (ground === null) continue;
        const at = fromRoom(room, room.s0 + s, d);
        if (!fitsInRoom(room, at, feet)) continue;
        p.pos = { x: at.x, y: room.floorY + ground + PLAYER_HALF.y, z: at.z };
        stand(p);
        return;
      }
    }
    putOn(room, p, sp);
  }
  stand(p);
}

function stand(p: NeedsPlayer): void {
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  p.inside = { place: p.inside.place, phase: INSIDE, ticks: 0, spot: 0 };
  p.order = { item: -1, ticks: 0 };
}

/**
 * The engine's move for a player on a spot: the body stays where it is. A player sitting who asks for any move gets up beside the seat, and the move is dropped for that tick. Answers
 * whether the player was on a spot (so the room's own move is not made).
 */
export function needsMove(world: NeedsWorld, p: NeedsPlayer, cmd: InputCommand): boolean {
  if (!placed(p.inside.phase)) return false;
  const room = roomOf(world.forest.seed, p.inside.place);
  if (room === undefined) {
    p.inside = { place: 0, phase: 0, ticks: 0, spot: 0 };
    p.order = { item: -1, ticks: 0 };
    return false;
  }
  const moving = cmd.moveX !== 0 || cmd.moveZ !== 0;
  if (p.inside.phase === SITTING && moving) getUp(room, p);
  else if (p.inside.phase === ASLEEP && moving) wakeEarly(room, p, world.state.tick);
  else p.vel = { x: 0, y: 0, z: 0 };
  return true;
}

/**
 * A press, on the host, from a player in a room: the interact bit at a free seat sits them, at the bed lays them down, at the shower starts a wash; sitting, the interact bit gets them up (when
 * no order is in progress), and `ORDER_BIT` with an item index in bits 5 and 6 orders from the room's list. Answers whether the press was taken, so a press on a spot never goes on to the
 * door; one made while sitting, asleep or washing is always taken.
 */
export function needsPressed(world: NeedsWorld, p: NeedsPlayer, bits: number, players: readonly NeedsPlayer[]): boolean {
  if (p.ride.phase !== FOOT) return false;
  const phase = p.inside.phase;
  if (phase !== INSIDE && !placed(phase)) return false;
  const room = roomOf(world.forest.seed, p.inside.place);
  if (room === undefined) return false;
  if (phase === SITTING) {
    if ((bits & ORDER_BIT) !== 0) {
      order(room, p, (bits >> 5) & 3, world.state.tick);
    } else if ((bits & INTERACT_BIT) !== 0 && p.order.item === -1) getUp(room, p);
    return true;
  }
  if (phase === ASLEEP) {
    if ((bits & INTERACT_BIT) !== 0) wakeEarly(room, p, world.state.tick);
    return true;
  }
  if (phase !== INSIDE) return true;
  if ((bits & INTERACT_BIT) === 0) return false;
  const sp = spotAt(room, p.pos.x, p.pos.z, p.pos.y - PLAYER_HALF.y);
  // Only a seat is held by one; a bed takes any number of sleepers, so a night can come with every player in the one room.
  if (sp === undefined || (sp.kind === "seat" && taken(room, sp.id, p, players))) return false;
  putOn(room, p, sp);
  p.order = { item: -1, ticks: 0 };
  p.inside = { place: room.id, phase: sp.kind === "seat" ? SITTING : sp.kind === "bed" ? ASLEEP : WASHING, ticks: sp.kind === "shower" ? WASH_TICKS : 0, spot: sp.id };
  return true;
}

/** Getting up from the bed before the night's jump: sleep is met, drinks and the other needs unchanged. */
function wakeEarly(room: InsideRoom, p: NeedsPlayer, tick: number): void {
  rest(p.needs, tick);
  getUp(room, p);
}

/** The ticks from `hour` (0 up to 24) to the next 07:00; 0 at 07:00 itself. */
export function skipToMorning(hour: number): number {
  const ahead = hour < 7 ? 7 - hour : hour === 7 ? 0 : 31 - hour;
  return Math.round(ahead * HOUR_TICKS);
}

/**
 * The host's step for the night: when there is a player and every one of them is asleep, the shared clock jumps to 07:00, each player's needs take the night (`night`), and each
 * is up beside the bed. `players` is sorted by id. A player who left is no longer in it.
 */
export function nightStep(world: NeedsWorld, players: readonly NeedsPlayer[]): void {
  if (players.length === 0) return;
  for (let i = 0; i < players.length; i++) if ((players[i] as NeedsPlayer).inside.phase !== ASLEEP) return;
  const tick = world.state.tick;
  const hour = hoursAt(world.clockBase, tick, world.state.clockShift);
  const skip = skipToMorning(hour - 24 * Math.floor(hour / 24));
  world.state.clockShift += skip;
  for (let i = 0; i < players.length; i++) {
    const p = players[i] as NeedsPlayer;
    night(p.needs, tick, skip);
    const room = roomOf(world.forest.seed, p.inside.place);
    if (room === undefined) stand(p);
    else getUp(room, p);
  }
}

/** An order from the seat: refused with no counter, an index off the list, one already in progress, or alcohol past the cut-off. */
function order(room: InsideRoom, p: NeedsPlayer, index: number, tick: number): void {
  if (p.order.item !== -1) return;
  const menu = menuOf(servesOf(room));
  const item = menu[index];
  if (item === undefined) return;
  if (ALCOHOL.includes(item) && drinksNow(p.needs, tick) >= CUT_OFF) return;
  p.order = { item: index, ticks: SERVE_TICKS + EAT_TICKS };
}

/** The host's step for one player, every tick: the needs started, an order counted down and consumed as it lands on the table, a wash counted down. */
export function needsStep(world: NeedsWorld, p: NeedsPlayer): void {
  const tick = world.state.tick;
  startNeeds(p.needs, tick);
  if (p.order.item !== -1) {
    const room = p.inside.phase === SITTING ? roomOf(world.forest.seed, p.inside.place) : undefined;
    if (room === undefined) {
      p.order = { item: -1, ticks: 0 };
    } else {
      p.order.ticks--;
      if (p.order.ticks === EAT_TICKS) {
        const item = menuOf(servesOf(room))[p.order.item];
        if (item !== undefined) consume(p.needs, item, tick);
      }
      if (p.order.ticks <= doneAt(menuOf(servesOf(room))[p.order.item])) p.order = { item: -1, ticks: 0 };
    }
  }
  if (p.inside.phase === WASHING) {
    p.inside.ticks--;
    if (p.inside.ticks <= 0) {
      wash(p.needs, tick);
      const room = roomOf(world.forest.seed, p.inside.place);
      if (room === undefined) stand(p);
      else getUp(room, p);
    }
  }
}
