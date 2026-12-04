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

const MUG: Rgb = [0.92, 0.9, 0.84], COFFEE: Rgb = [0.2, 0.12, 0.07], PLATE: Rgb = [0.93, 0.92, 0.88];
const BREAD: Rgb = [0.76, 0.55, 0.28], PASTRY: Rgb = [0.82, 0.6, 0.32], MEAL: Rgb = [0.6, 0.38, 0.2], GREEN: Rgb = [0.3, 0.5, 0.2];


/*
 * Glassware. The rooms have no blended pass, so clear glass is drawn the way their panes are (`furniture/glass.ts`): what shows is the drink inside, the glass's solid
 * foot or base, a pale rim and a few faint lines down its wall. Each glass is a turned profile, (height, radius) pairs from its foot up, laid as stacked frustums.
 */
const SIDES = 20;
const RIM_LINE: Rgb = [0.95, 0.98, 1.0], WALL_LINE: Rgb = [0.92, 0.96, 1.0], SOLID_GLASS: Rgb = [0.72, 0.82, 0.84], GLASS_WALL: Rgb = [0.76, 0.84, 0.87];
const WATER_DEEP: Rgb = [0.48, 0.68, 0.78], WATER_TOP: Rgb = [0.66, 0.82, 0.9];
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

/**
 * A turned surface's side from `from` to `to` (no top, no bottom), facing out, or in for `inward` (a bowl's inside). Seen from above, the far side of an open glass faces away and
 * is not drawn, so what is in it shows; from the side, its near side is the glass.
 */
function turnedSide(b: MeshBuilder, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], from: number, to: number, inset: number, colour: Rgb, inward = false): void {
  if (to - from < 0.0008) return;
  const cuts = [from];
  for (const [h] of profile) if (h > from && h < to) cuts.push(h);
  cuts.push(to);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const h0 = cuts[i] as number, h1 = cuts[i + 1] as number;
    const r0 = radiusAt(profile, h0) - inset, r1 = radiusAt(profile, h1) - inset;
    for (let k = 0; k < SIDES; k++) {
      const a0 = (k / SIDES) * Math.PI * 2, a1 = ((k + 1) / SIDES) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const out = inward ? -1 : 1;
      b.poly(
        [[x + c0 * r0, y + h0, z + s0 * r0], [x + c1 * r0, y + h0, z + s1 * r0], [x + c1 * r1, y + h1, z + s1 * r1], [x + c0 * r1, y + h1, z + s0 * r1]],
        [(c0 + c1) * out, 0, (s0 + s1) * out],
        colour,
      );
    }
  }
}

/**
 * The clear glass from `from` (the drink's top, or the base) to the rim: a pale wall of glass, so an empty glass reads as one, a brighter ring at the rim and faint lines down the
 * wall at a few turns, just outside it.
 */
function glassOutline(b: MeshBuilder, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], from: number): void {
  const rim = (profile[profile.length - 1] as readonly [number, number])[0];
  turnedSide(b, x, y, z, profile, from, rim, 0, GLASS_WALL);
  const rr = radiusAt(profile, rim) + 0.0008;
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    b.prism([x + Math.cos(a0) * rr, y + rim, z + Math.sin(a0) * rr], [x + Math.cos(a1) * rr, y + rim, z + Math.sin(a1) * rr], 0.0011, 3, RIM_LINE, null);
  }
  if (rim - from < 0.004) return;
  for (const a of [0.5, 2.2, 3.9, 5.3]) {
    let prev: Vec3 | null = null;
    for (const [h] of [[from, 0], ...profile.filter(([h]) => h > from)] as readonly (readonly [number, number])[]) {
      const r = radiusAt(profile, h) + 0.0008;
      const p: Vec3 = [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r];
      if (prev !== null) b.prism(prev, p, 0.0006, 3, WALL_LINE, null);
      prev = p;
    }
  }
}

/** A pint: the glass's thick foot, and ale (darker low, lighter up) with a head of foam that rides down with it, or water with two cubes of ice floating in it; the glass above. */
function pint(b: MeshBuilder, x: number, y: number, z: number, left: number, water = false): void {
  body(b, x, y, z, PINT, 0, 0.012, 0, () => SOLID_GLASS, SOLID_GLASS);
  const full = water ? 0.13 : 0.136;
  const level = 0.012 + (full - 0.012) * left;
  let top = 0.012;
  if (left > 0) {
    if (water) {
      body(b, x, y, z, PINT, 0.012, level, 0.0025, (t) => lerpRgb(WATER_DEEP, WATER_TOP, t), WATER_TOP);
      top = level;
    } else {
      body(b, x, y, z, PINT, 0.012, level, 0.0025, (t) => lerpRgb(ALE_DEEP, ALE_LIGHT, t), ALE_LIGHT);
      const head = 0.004 + 0.01 * Math.min(1, left * 2);
      top = Math.min(PINT_RIM - 0.001, level + head);
      body(b, x, y, z, PINT, level, top, 0.0022, () => FOAM, FOAM);
    }
  }
  if (water) {
    // Two cubes floating at the top (or lying on the foot when it is drunk), turned a little.
    const c = 0.011;
    const at = Math.max(0.012, level - c * 1.4);
    b.box(x - 0.012, z + 0.006, y + at, 0.94, 0.34, c, c, c * 2, ICE, ICE);
    b.box(x + 0.012, z - 0.008, y + at + 0.003, 0.5, 0.866, c * 0.9, c * 0.9, c * 1.8, ICE, ICE);
  }
  glassOutline(b, x, y, z, PINT, top);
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

/*
 * Mini pretzels in a small stoneware bowl. A pretzel is a twisted rope of dough: its line is a trefoil knot's, three lobes round a crossing, laid flat and squashed a little,
 * the rope rising where it crosses over itself, drawn as a tube of short prisms and flecked with salt.
 */
const PRETZEL: Rgb = [0.52, 0.27, 0.09], PRETZEL_LIGHT: Rgb = [0.66, 0.38, 0.14], SALT: Rgb = [0.97, 0.96, 0.92];
const BOWL_OUT: Rgb = [0.3, 0.24, 0.2], BOWL_IN: Rgb = [0.78, 0.72, 0.62];
/** The bowl: a low turned shape, 6 cm across at the rim. */
const PRETZEL_BOWL: readonly (readonly [number, number])[] = [[0, 0.03], [0.006, 0.042], [0.02, 0.054], [0.034, 0.06], [0.038, 0.06]];
/** How many pretzels a full bowl holds, and where each lies: across the bowl (x, z), how high, its turn and its tilt. */
const PILE: readonly (readonly [number, number, number, number, number])[] = [
  [-0.018, -0.012, 0.012, 0.3, 0.12], [0.016, -0.016, 0.012, 1.9, -0.1], [0.0, 0.02, 0.012, 4.1, 0.08], [-0.022, 0.016, 0.016, 5.2, 0.25],
  [0.024, 0.014, 0.016, 2.8, -0.22], [0.002, -0.002, 0.02, 0.9, 0.15], [-0.008, -0.026, 0.018, 3.5, -0.2], [0.01, 0.008, 0.027, 2.2, 0.1], [-0.01, 0.004, 0.03, 5.9, -0.12],
];

/** One mini pretzel, about 3.4 cm across, its middle at (x, y, z), turned `turn` about the vertical and tipped `tilt` about its own x. */
function pretzelAt(b: MeshBuilder, x: number, y: number, z: number, turn: number, tilt: number): void {
  const n = 54, scale = 0.0057, rise = 0.0035, rope = 0.0029;
  const ct = Math.cos(turn), st = Math.sin(turn), cl = Math.cos(tilt), sl = Math.sin(tilt);
  const point = (t: number): Vec3 => {
    // The trefoil's line: x = sin t + 2 sin 2t, z = cos t - 2 cos 2t, and the height of its crossings -sin 3t.
    const px = (Math.sin(t) + 2 * Math.sin(2 * t)) * scale;
    const pz = (Math.cos(t) - 2 * Math.cos(2 * t)) * scale * 0.86;
    const py = -Math.sin(3 * t) * rise;
    const ty = py * cl - pz * sl, tz = py * sl + pz * cl;
    return [x + px * ct - tz * st, y + ty, z + px * st + tz * ct];
  };
  let prev = point(0);
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const p = point(t);
    // The crust is lighter where the rope rides over a crossing, darker where it dips under.
    b.prism(prev, p, rope, 5, lerpRgb(PRETZEL, PRETZEL_LIGHT, 0.5 - 0.5 * Math.sin(3 * t)), null);
    // A fleck of salt now and then, on the top of the rope.
    if (i % 7 === 0) b.box(p[0], p[2], p[1] + rope * 0.75, 0.6, 0.8, 0.0009, 0.0007, 0.0008, SALT, SALT);
    prev = p;
  }
}

/** The bowl of pretzels, with `left` of the pile in it. */
function pretzelBowl(b: MeshBuilder, x: number, y: number, z: number, left: number): void {
  turnedSide(b, x, y, z, PRETZEL_BOWL, 0, 0.038, 0, BOWL_OUT);
  turnedSide(b, x, y, z, PRETZEL_BOWL, 0.004, 0.038, 0.004, BOWL_IN, true);
  b.cylinder(x, z, y, 0.026, 0.006, SIDES, BOWL_IN, BOWL_IN, 0.038);
  const count = Math.round(PILE.length * left);
  for (let i = 0; i < count; i++) {
    const [px, pz, py, turn, tilt] = PILE[i] as readonly [number, number, number, number, number];
    pretzelAt(b, x + px, y + py, z + pz, turn, tilt);
  }
}

/**
 * Writes the item's shape into a builder, standing on (x, y, z), with `left` of it still there (1 full, 0 drunk or eaten: an empty glass, a bare plate). Glasses are a few
 * centimetres wide and 8 to 16 tall; a glass's liquid is its lower part, the level where its colour meets the glass's.
 */
export function layServed(b: MeshBuilder, item: ItemId, x: number, y: number, z: number, left = 1): void {
  const drum = (r: number, h: number, side: Rgb, top: Rgb, at = 0, rTop = r): void => {
    if (h > 0.0005) b.cylinder(x, z, y + at, r, h, 10, side, top, rTop);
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
      pint(b, x, y, z, left, true);
      break;
    case "wine":
      wineGlass(b, x, y, z, left);
      break;
    case "coffee":
      drum(0.04, 0.09, MUG, left > 0 ? COFFEE : MUG, 0, 0.044);
      break;
    case "pretzels":
      pretzelBowl(b, x, y, z, left);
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
    case "water": return PINT_RIM;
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
  if (item === "pretzels") {
    // One pretzel, held up on its edge a little.
    pretzelAt(b, 0, 0.012, 0, 0.4, 0.5);
    return b.take();
  }
  const c = biteColour(item);
  b.cylinder(0, 0, 0, 0.022, 0.022, 8, c, c, 0.018);
  return b.take();
}
