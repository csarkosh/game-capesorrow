/**
 * The places a player presses to sit, lie down or wash in the walk-in rooms: a seat, the bed, the shower, found by the kind of the room's items, and what a room serves.
 * A spot's `s` and `d` are the design's own (`s` from the room's `s0`, like an item's); its place in the world is `o + t * s - n * d` of the room's frame (`fromRoom`).
 * Ids are `item.id * 2 + 1`, and a booth's second side `item.id * 2 + 2`, so 0 never names a spot.
 */
import { fromRoom, type InsideRoom } from "../inside/rooms.js";
import { footOf } from "../inside/kinds.js";
import type { ItemId } from "./needs.js";

/** The item kinds a player can sit on. */
export const SEAT_KINDS: readonly string[] = ["stool", "chair", "bistro_stool", "booth", "banquette", "sofa", "shell_chair", "round_chair", "pouffe"];
/** How near (metres on the floor) and how far in height (metres) a player must be to press a spot. */
export const SPOT_REACH = 1.2;
/** How near (metres on the floor) a player must be to the edge of a bed or a shower to press it: a hull's half width and an arm. */
export const EDGE_REACH = 0.75;
const SPOT_HEIGHT = 1.2;
/** How far from a booth's middle each of its seats is (along the item's right), in its bench. */
const BOOTH_SIDE = 0.67;

/**
 * A place to press: the item's id (see above), where in the room (`s`, `d`, and `y` in the world over the room's floor), the way a player on it faces in the world, and,
 * for a bed or a shower, the half length along that way and half width across it of what it stands on (0 for a seat): a bed is pressed from beside it, never its middle.
 */
export type Spot = { kind: "seat" | "bed" | "shower"; id: number; s: number; d: number; y: number; fx: number; fz: number; ha: number; hb: number };

const SPOTS = new Map<InsideRoom, readonly Spot[]>();

/** The spots of a room, in the order of its items. */
export function spotsOf(room: InsideRoom): readonly Spot[] {
  let spots = SPOTS.get(room);
  if (spots === undefined) {
    spots = make(room);
    SPOTS.set(room, spots);
  }
  return spots;
}

function make(room: InsideRoom): readonly Spot[] {
  const out: Spot[] = [];
  const items = room.design.items;
  for (let i = 0; i < items.length; i++) {
    const it = items[i] as (typeof items)[number];
    const y = room.floorY + (it.y ?? 0);
    const world = (fs: number, fd: number): { fx: number; fz: number } => ({ fx: room.tx * fs - room.nx * fd, fz: room.tz * fs - room.nz * fd });
    if (it.kind === "booth") {
      // Two benches either side of the table, across the item's facing: the one on its right faces left, the other right.
      const rs = -it.face.d;
      const rd = it.face.s;
      const a = world(-rs, -rd);
      const b = world(rs, rd);
      out.push({ kind: "seat", id: it.id * 2 + 1, s: it.s + rs * BOOTH_SIDE, d: it.d + rd * BOOTH_SIDE, y, ...a, ha: 0, hb: 0 });
      out.push({ kind: "seat", id: it.id * 2 + 2, s: it.s - rs * BOOTH_SIDE, d: it.d - rd * BOOTH_SIDE, y, ...b, ha: 0, hb: 0 });
    } else if (SEAT_KINDS.includes(it.kind)) {
      out.push({ kind: "seat", id: it.id * 2 + 1, s: it.s, d: it.d, y, ...world(it.face.s, it.face.d), ha: 0, hb: 0 });
    } else if (it.kind === "bed" || it.kind === "shower") {
      const foot = footOf(it.kind, it.p);
      // In the shower a player faces the head on its back wall, the way the stall's front looks reversed.
      const way = it.kind === "shower" ? world(-it.face.s, -it.face.d) : world(it.face.s, it.face.d);
      out.push({ kind: it.kind, id: it.id * 2 + 1, s: it.s, d: it.d, y, ...way, ha: foot?.ha ?? 0, hb: foot?.hb ?? 0 });
    }
  }
  return out;
}

/**
 * The nearest spot of a room to a place on the floor, with the feet within 1.2 m of its floor, or undefined: a seat within `SPOT_REACH` of its middle, a bed or a shower
 * within `EDGE_REACH` of its edge. Nearest is by that distance (to a seat's middle, to a bed's edge).
 */
export function spotAt(room: InsideRoom, x: number, z: number, y: number): Spot | undefined {
  const spots = spotsOf(room);
  let best: Spot | undefined;
  let bestSq = Infinity;
  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i] as Spot;
    const dy = y - sp.y;
    if (dy > SPOT_HEIGHT || dy < -SPOT_HEIGHT) continue;
    const p = fromRoom(room, room.s0 + sp.s, sp.d);
    const dx = p.x - x;
    const dz = p.z - z;
    // Outside its footprint: along the way it faces and across it (a seat's footprint is its middle).
    const ea = Math.max(0, Math.abs(dx * sp.fx + dz * sp.fz) - sp.ha);
    const eb = Math.max(0, Math.abs(dz * sp.fx - dx * sp.fz) - sp.hb);
    const sq = ea * ea + eb * eb;
    const reach = sp.kind === "seat" ? SPOT_REACH : EDGE_REACH;
    if (sq <= reach * reach && sq <= bestSq) {
      bestSq = sq;
      best = sp;
    }
  }
  return best;
}

/** What a room serves from its counter. */
export type Serves = "bar" | "cafe" | "restaurant" | null;

export function servesOf(room: InsideRoom): Serves {
  const name: string = room.name;
  return name === "bar" ? "bar" : name === "cafe" ? "cafe" : name === "restaurant" ? "restaurant" : null;
}

/** What each kind of room serves, in the order it is listed to a player. */
export function menuOf(serves: Serves): readonly ItemId[] {
  switch (serves) {
    case "bar": return ["beer", "whiskey", "water", "pretzels"];
    case "cafe": return ["coffee", "pastry", "sandwich", "water"];
    case "restaurant": return ["meal", "wine", "water"];
    default: return [];
  }
}
