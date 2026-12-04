/**
 * The thing a player has been served, drawn on the table at their seat while the last `EAT_TICKS` of an order run, drunk or eaten in sips and bites (`sips.ts`). Pure: where it stands
 * (`servedAt`: the table nearest the seat, the glass or plate a little toward the seat) and what it is made of (`servedArrays`: a glass, a mug, a stemmed glass or a plate, each a few
 * cylinders); `insideParts.ts` makes and drops the mesh. A spot with no table near it has the thing in front of the seat.
 */
import { EAT_TICKS } from "../../sim/needs/rules.js";
import { fromRoom, roomOf, SITTING, type InsideRoom } from "../../sim/inside/rooms.js";
import type { ItemId } from "../../sim/needs/needs.js";
import { menuOf, servesOf, spotsOf, type Spot } from "../../sim/needs/spots.js";
import { MeshBuilder, type MeshArrays, type Rgb } from "../town/meshBuilder.js";

/** What is on the table, where, and the key that tells one from the next (the room, the spot and the item). */
export type Served = { item: ItemId; x: number; y: number; z: number; key: string };

/** How high a table's top is over its floor, metres, by item kind; the rest are table height. */
const TOP: Readonly<Record<string, number>> = { high_table: 1.05, low_table: 0.45, side_table: 0.55 };
const TABLE_HEIGHT = 0.75;
/** How far from a table's middle toward the seat the thing is put, metres, and how far in front of a seat with no table. */
const TOWARD = 0.25, NO_TABLE = 0.55;
/** How far a table may be from a seat to be its table, metres. */
const REACH = 1.6;

function tableKind(kind: string): boolean {
  return kind === "booth" || (kind.endsWith("table") && kind !== "pool_table");
}

/** The spot of `room` with `id`, or undefined. */
function spotById(room: InsideRoom, id: number): Spot | undefined {
  const spots = spotsOf(room);
  for (let i = 0; i < spots.length; i++) if ((spots[i] as Spot).id === id) return spots[i];
  return undefined;
}

/**
 * What is on the table of the local player's seat: while they sit with an order whose ticks left are `EAT_TICKS` or fewer, the item they ordered, else null.
 * `inside` and `order` are the player's own; `seed` is the world's.
 */
export function servedAt(seed: number, inside: { phase: number; place: number; spot: number }, order: { item: number; ticks: number }): Served | null {
  if (inside.phase !== SITTING || order.item < 0 || order.ticks <= 0 || order.ticks > EAT_TICKS) return null;
  // Worked out once per order: the same seed, room, seat and item give the same answer.
  const m = memo;
  if (m !== null && m.seed === seed && m.place === inside.place && m.spot === inside.spot && m.index === order.item) return m.served;
  const served = work(seed, inside, order);
  memo = { seed, place: inside.place, spot: inside.spot, index: order.item, served };
  return served;
}

let memo: { seed: number; place: number; spot: number; index: number; served: Served | null } | null = null;

function work(seed: number, inside: { place: number; spot: number }, order: { item: number }): Served | null {
  const room = roomOf(seed, inside.place);
  if (room === undefined) return null;
  const item = menuOf(servesOf(room))[order.item];
  const spot = spotById(room, inside.spot);
  if (item === undefined || spot === undefined) return null;
  // The nearest table (a booth is its own) within reach, in the design's own frame.
  let best: { s: number; d: number; top: number } | null = null;
  let bestSq = REACH * REACH;
  const items = room.design.items;
  for (let i = 0; i < items.length; i++) {
    const it = items[i] as (typeof items)[number];
    // Only a table on the seat's own floor.
    if (!tableKind(it.kind) || Math.abs(room.floorY + (it.y ?? 0) - spot.y) > 0.5) continue;
    const sq = (it.s - spot.s) ** 2 + (it.d - spot.d) ** 2;
    if (sq <= bestSq) {
      bestSq = sq;
      best = { s: it.s, d: it.d, top: it.kind === "booth" ? TABLE_HEIGHT : TOP[it.kind] ?? TABLE_HEIGHT };
    }
  }
  let s: number, d: number, top: number;
  if (best === null) {
    // In front of the seat, the way it faces, at table height.
    s = spot.s + (room.tx * spot.fx + room.tz * spot.fz) * NO_TABLE;
    d = spot.d - (room.nx * spot.fx + room.nz * spot.fz) * NO_TABLE;
    top = TABLE_HEIGHT;
  } else {
    const dx = spot.s - best.s;
    const dd = spot.d - best.d;
    const len = Math.hypot(dx, dd) || 1;
    const k = Math.min(TOWARD, len) / len;
    s = best.s + dx * k;
    d = best.d + dd * k;
    top = best.top;
  }
  const at = fromRoom(room, room.s0 + s, d);
  return { item, x: at.x, y: spot.y + top, z: at.z, key: `${room.id}:${spot.id}:${item}` };
}

const GLASS: Rgb = [0.75, 0.85, 0.9], BEER: Rgb = [0.78, 0.52, 0.12], WHISKEY: Rgb = [0.62, 0.34, 0.1], WINE: Rgb = [0.45, 0.07, 0.14], WATER: Rgb = [0.7, 0.85, 0.95];
const MUG: Rgb = [0.92, 0.9, 0.84], COFFEE: Rgb = [0.2, 0.12, 0.07], PLATE: Rgb = [0.93, 0.92, 0.88];
const BREAD: Rgb = [0.76, 0.55, 0.28], PASTRY: Rgb = [0.82, 0.6, 0.32], MEAL: Rgb = [0.6, 0.38, 0.2], GREEN: Rgb = [0.3, 0.5, 0.2];

const EMPTY: Rgb = [0.86, 0.9, 0.92];

/**
 * Writes the item's shape into a builder, standing on (x, y, z), with `left` of it still there (1 full, 0 drunk or eaten: an empty glass, a bare plate). Glasses are a few
 * centimetres wide and 8 to 16 tall; a glass's liquid is its lower part, the level where its colour meets the glass's.
 */
export function layServed(b: MeshBuilder, item: ItemId, x: number, y: number, z: number, left = 1): void {
  const drum = (r: number, h: number, side: Rgb, top: Rgb, at = 0, rTop = r): void => {
    if (h > 0.0005) b.cylinder(x, z, y + at, r, h, 10, side, top, rTop);
  };
  /** A glass of radius r at its foot widening to rTop, h tall, from `at`, filled to `fill` of its height with `liquid`. */
  const glass = (r: number, rTop: number, h: number, liquid: Rgb, fill: number, at = 0): void => {
    const lh = h * fill * left;
    const rMid = r + (rTop - r) * (lh / h);
    drum(r, lh, liquid, liquid, at, rMid);
    drum(rMid, h - lh, GLASS, lh > 0.001 ? liquid : EMPTY, at + lh, rTop);
  };
  const food = (r: number, h: number, colour: Rgb, at: number, rTop: number): void => {
    // Eaten from the plate: lower and narrower as it goes, gone at the last bite.
    const k = left <= 0 ? 0 : 0.35 + 0.65 * left;
    drum(r * k, h * k, colour, colour, at, rTop * k);
  };
  switch (item) {
    case "beer":
      glass(0.034, 0.038, 0.15, BEER, 0.9);
      break;
    case "whiskey":
      glass(0.03, 0.034, 0.08, WHISKEY, 0.45);
      break;
    case "water":
      glass(0.033, 0.036, 0.12, WATER, 0.85);
      break;
    case "wine":
      drum(0.035, 0.006, GLASS, GLASS);
      drum(0.004, 0.09, GLASS, GLASS, 0.006);
      glass(0.03, 0.036, 0.08, WINE, 0.55, 0.096);
      break;
    case "coffee":
      drum(0.04, 0.09, MUG, left > 0 ? COFFEE : MUG, 0, 0.044);
      break;
    case "pretzels":
      drum(0.11, 0.015, PLATE, PLATE);
      food(0.06, 0.03, BREAD, 0.015, 0.05);
      break;
    case "pastry":
      drum(0.11, 0.015, PLATE, PLATE);
      food(0.05, 0.035, PASTRY, 0.015, 0.04);
      break;
    case "sandwich":
      drum(0.12, 0.015, PLATE, PLATE);
      food(0.07, 0.05, BREAD, 0.015, 0.06);
      break;
    default:
      drum(0.14, 0.018, PLATE, PLATE);
      food(0.07, 0.035, MEAL, 0.018, 0.06);
      food(0.03, 0.03, GREEN, 0.018, 0.025);
  }
}

/** How high a drink's rim is over its base (m): what is put to the mouth. 0 for food. */
export function rimOf(item: ItemId): number {
  switch (item) {
    case "beer": return 0.15;
    case "whiskey": return 0.08;
    case "water": return 0.12;
    case "wine": return 0.176;
    case "coffee": return 0.09;
    default: return 0;
  }
}

/** The colour of a bite of a food item. */
function biteColour(item: ItemId): Rgb {
  return item === "pastry" ? PASTRY : item === "pretzels" || item === "sandwich" ? BREAD : MEAL;
}

/** The item's arrays standing on the origin, with `left` of it there, for a mesh that is placed (`insideParts.ts`). */
export function servedArrays(item: ItemId, left: number): MeshArrays {
  const b = new MeshBuilder();
  layServed(b, item, 0, 0, 0, left);
  return b.take();
}

/** A bite of a food item, a few centimetres across, standing on the origin. */
export function biteArrays(item: ItemId): MeshArrays {
  const b = new MeshBuilder();
  const c = biteColour(item);
  b.cylinder(0, 0, 0, 0.022, 0.022, 8, c, c, 0.018);
  return b.take();
}
