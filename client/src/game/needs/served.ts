/**
 * The thing a player has been served, drawn on the table at their seat while the last `EAT_TICKS` of an order run, drunk or eaten in sips and bites (`sips.ts`). Pure: where it stands
 * (`servedAt`: the table nearest the seat, the glass or plate a little toward the seat) and what it is made of (`servedArrays`: a glass, a mug, a stemmed glass or a plate, each a few
 * cylinders); `insideParts.ts` makes and drops the mesh. A spot with no table near it has the thing in front of the seat.
 */
import { EAT_TICKS } from "../../sim/needs/rules.js";
import { fromRoom, roomOf, SITTING, type InsideRoom } from "../../sim/inside/rooms.js";
import type { ItemId } from "../../sim/needs/needs.js";
import { menuOf, servesOf, spotsOf, type Spot } from "../../sim/needs/spots.js";
import { MeshBuilder, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";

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

/*
 * Glassware. The rooms have no blended pass, so clear glass is drawn the way their panes are (`furniture/glass.ts`): what shows is the drink inside, the glass's solid
 * foot or base, a pale rim and a few faint lines down its wall. Each glass is a turned profile, (height, radius) pairs from its foot up, laid as stacked frustums.
 */
const SIDES = 20;
const RIM_LINE: Rgb = [0.93, 0.97, 1.0], WALL_LINE: Rgb = [0.8, 0.88, 0.92], SOLID_GLASS: Rgb = [0.72, 0.82, 0.84];
const FOAM: Rgb = [0.96, 0.93, 0.84], ALE_DEEP: Rgb = [0.55, 0.3, 0.06], ALE_LIGHT: Rgb = [0.86, 0.56, 0.16];
const RYE: Rgb = [0.66, 0.36, 0.1], RYE_TOP: Rgb = [0.78, 0.48, 0.16], ICE: Rgb = [0.88, 0.94, 0.98];
const RED: Rgb = [0.36, 0.03, 0.08], RED_TOP: Rgb = [0.5, 0.06, 0.12];
export const PINT_RIM = 0.152, WINE_RIM = 0.2, ROCKS_RIM = 0.088;
/** A nonic pint: a narrow foot, a slow flare and the bulge a little under the rim. */
const PINT: readonly (readonly [number, number])[] = [[0, 0.03], [0.012, 0.031], [0.06, 0.035], [0.11, 0.0395], [0.128, 0.0425], [0.136, 0.0425], [0.145, 0.0405], [PINT_RIM, 0.0408]];
/** A wine glass's bowl, from where the stem meets it to its rim: round, widest a third of the way up, closing in to the rim. */
const BOWL: readonly (readonly [number, number])[] = [[0.095, 0.005], [0.1, 0.02], [0.11, 0.033], [0.125, 0.041], [0.14, 0.043], [0.16, 0.041], [0.18, 0.037], [WINE_RIM, 0.034]];
/** A rocks glass: straight, its heavy base 1.8 cm of solid glass. */
const ROCKS_R = 0.041, ROCKS_BASE = 0.018;

const lerpRgb = (a: Rgb, c: Rgb, t: number): Rgb => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];

/** The profile's radius at height `h` (linear between its points). */
function radiusAt(profile: readonly (readonly [number, number])[], h: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [h0, r0] = profile[i - 1] as readonly [number, number];
    const [h1, r1] = profile[i] as readonly [number, number];
    if (h <= h1) return h1 > h0 ? r0 + ((r1 - r0) * (Math.max(h, h0) - h0)) / (h1 - h0) : r1;
  }
  return (profile[profile.length - 1] as readonly [number, number])[1];
}

/** A turned body from `from` to `to` (heights) inside `profile` less `inset`, coloured `colour(t)` up it (t 0 at its foot to 1 at its top), its top face `top`. */
function body(b: MeshBuilder, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], from: number, to: number, inset: number, colour: (t: number) => Rgb, top: Rgb): void {
  if (to - from < 0.0008) return;
  const cuts = [from];
  for (const [h] of profile) if (h > from && h < to) cuts.push(h);
  cuts.push(to);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const h0 = cuts[i] as number, h1 = cuts[i + 1] as number;
    const last = i + 2 === cuts.length;
    b.cylinder(x, z, y + h0, Math.max(0.001, radiusAt(profile, h0) - inset), h1 - h0, SIDES, colour((h0 + h1) / 2 / Math.max(to, 1e-6)), last ? top : colour(1), Math.max(0.001, radiusAt(profile, h1) - inset));
  }
}

/** The clear glass's outline from `from` to the rim: a pale ring at the rim and faint lines down the wall at a few turns. */
function glassOutline(b: MeshBuilder, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], from: number): void {
  const rim = (profile[profile.length - 1] as readonly [number, number])[0];
  const rr = radiusAt(profile, rim);
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    b.prism([x + Math.cos(a0) * rr, y + rim, z + Math.sin(a0) * rr], [x + Math.cos(a1) * rr, y + rim, z + Math.sin(a1) * rr], 0.0011, 3, RIM_LINE, null);
  }
  if (rim - from < 0.004) return;
  for (const a of [0.5, 2.2, 3.9, 5.3]) {
    let prev: Vec3 | null = null;
    for (const [h] of [[from, 0], ...profile.filter(([h]) => h > from)] as readonly (readonly [number, number])[]) {
      const r = radiusAt(profile, h);
      const p: Vec3 = [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r];
      if (prev !== null) b.prism(prev, p, 0.0006, 3, WALL_LINE, null);
      prev = p;
    }
  }
}

/** A pint of local amber: the glass's thick foot, the ale (darker low, lighter up), a head of foam that rides down with it, the glass above. */
function pint(b: MeshBuilder, x: number, y: number, z: number, left: number): void {
  body(b, x, y, z, PINT, 0, 0.012, 0, () => SOLID_GLASS, SOLID_GLASS);
  const full = 0.136;
  const ale = 0.012 + (full - 0.012) * left;
  if (left > 0) {
    body(b, x, y, z, PINT, 0.012, ale, 0.0025, (t) => lerpRgb(ALE_DEEP, ALE_LIGHT, t), ALE_LIGHT);
    const head = 0.004 + 0.01 * Math.min(1, left * 2);
    body(b, x, y, z, PINT, ale, Math.min(PINT_RIM - 0.001, ale + head), 0.0022, () => FOAM, FOAM);
  }
  glassOutline(b, x, y, z, PINT, left > 0 ? ale + 0.01 : 0.012);
}

/** A glass of the house red: a round foot, a thin stem, and the bowl with the wine in its lower half. */
function wineGlass(b: MeshBuilder, x: number, y: number, z: number, left: number): void {
  b.cylinder(x, z, y, 0.036, 0.003, SIDES, SOLID_GLASS, SOLID_GLASS, 0.033);
  b.cylinder(x, z, y + 0.003, 0.006, 0.008, 10, SOLID_GLASS, SOLID_GLASS, 0.0032);
  b.cylinder(x, z, y + 0.011, 0.0032, 0.084, 10, SOLID_GLASS, SOLID_GLASS, 0.0036);
  const floor = 0.098, full = 0.14;
  const wine = floor + (full - floor) * left;
  body(b, x, y, z, BOWL, 0.095, floor, 0, () => SOLID_GLASS, SOLID_GLASS);
  if (left > 0) body(b, x, y, z, BOWL, floor, wine, 0.0015, (t) => lerpRgb(RED, RED_TOP, t * 0.5), RED_TOP);
  glassOutline(b, x, y, z, BOWL, left > 0 ? wine : floor);
}

/** Rye on the rocks: a heavy-based tumbler, two fingers of rye and one cube of ice standing up out of it. */
function rocks(b: MeshBuilder, x: number, y: number, z: number, left: number): void {
  const profile: readonly (readonly [number, number])[] = [[0, ROCKS_R], [ROCKS_RIM, ROCKS_R + 0.002]];
  body(b, x, y, z, profile, 0, ROCKS_BASE, 0, () => SOLID_GLASS, SOLID_GLASS);
  const full = 0.05;
  const rye = ROCKS_BASE + (full - ROCKS_BASE) * left;
  if (left > 0) body(b, x, y, z, profile, ROCKS_BASE, rye, 0.003, () => RYE, RYE_TOP);
  // The cube, turned a little, floating with a third of it out of the rye (or on the base when it is low); it melts a little as the glass goes down.
  const c = 0.013 + 0.004 * left;
  b.box(x + 0.006, z - 0.004, y + Math.max(ROCKS_BASE, rye - c * 1.35), 0.94, 0.34, c, c, c * 2, ICE, ICE);
  glassOutline(b, x, y, z, profile, left > 0 ? rye : ROCKS_BASE);
}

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
      pint(b, x, y, z, left);
      break;
    case "whiskey":
      rocks(b, x, y, z, left);
      break;
    case "water":
      glass(0.033, 0.036, 0.12, WATER, 0.85);
      break;
    case "wine":
      wineGlass(b, x, y, z, left);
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
    case "beer": return PINT_RIM;
    case "whiskey": return ROCKS_RIM;
    case "water": return 0.12;
    case "wine": return WINE_RIM;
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
