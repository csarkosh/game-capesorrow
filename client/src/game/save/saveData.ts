/**
 * The saved game: what the local player's own game is, kept in the browser so a refresh (or Resume on the title page) puts them back
 * where they were. Pure: no DOM, no engine page; the storage is handed in.
 *
 * What is kept is the host's own player and what the screen holds of them: where they stand and face, the room they are in, whether
 * they drive, where the car is and whether its lights are on, the hour of the day, the needs (as how long ago each was met, since a new
 * world counts its ticks from 0), the key to their room at the lodging, the torch, the watch and the map's flags and destination. A joined player keeps nothing: the world is
 * the host's (`saveSide.ts`).
 *
 * A save names its world three ways: the session's token (the address's `/game/<token>`, which is all the seed is made from), the
 * world's stamp (the engine's generator and the town's tunables, `TOWN_GEN` among them, which the title page can work out without
 * building anything) and the level id (which only a built world has). A save whose stamp is not this build's is from another town and
 * cannot be resumed (`saveVerdict`); one whose level id is not the built world's is not put back (`saveSide.ts`).
 */
import { FOOT, SEATED } from "../../sim/car/types.js";
import type { Car } from "../../sim/car/types.js";
import type { Needs } from "../../sim/needs/needs.js";
import { INSIDE, OUTSIDE, isInRoom, type Inside } from "../../sim/inside/rooms.js";
import type { Destination } from "../map/mapNav.js";
import type { Waypoint } from "../map/mapDraw.js";

/** The save's own format: raised when its shape changes, and a save of another format is not read. */
export const SAVE_FORMAT = 1;
/** The key under the game's storage prefix (`identity.ts`). */
export const SAVE_NAME = "save";
/** How often a playing host writes its save, in milliseconds of the page's clock: a refresh loses at most this much. */
export const SAVE_EVERY_MS = 3000;

/** How long ago each need was met, in ticks (`null`: not started), and the drinks carried with how long ago they were counted. */
export type NeedAges = { drank: number | null; ate: number | null; slept: number | null; washed: number | null; drinks: number; drinksAge: number | null };

export type SavedGame = {
  format: typeof SAVE_FORMAT;
  /** The world's stamp (`worldStamp`): the engine's generator and the town's tunables. */
  stamp: string;
  /** The built world's level id. */
  levelId: string;
  /** The session's token, which the address carries and the seed is made from. */
  token: string;
  seed: number;
  /** When it was written (the page's wall clock, ms): shown nowhere yet, kept for the reader. */
  at: number;
  player: { x: number; y: number; z: number; yaw: number; pitch: number };
  /** The room the player is in (0 for the street), and whether they stood in it (false: on a seat, the bed or the shower, put back at its door). */
  room: { place: number; standing: boolean };
  /** Whether the player was driving the car. */
  driving: boolean;
  car: { x: number; z: number; hx: number; hz: number; lights: boolean };
  /** The hour of the day, 0 to 24. */
  hour: number;
  needs: NeedAges;
  torch: boolean;
  watch: boolean;
  sport: boolean;
  map: { waypoints: Waypoint[]; dest: Destination | null; next: number };
  /** Whether the player holds the key to their room at the lodging. A save written before the key was kept has none, and is read as without it. */
  key?: boolean;
};

/** What the title page does with a save: none, one to resume, or one from another town (New Game only, with the line that says why). */
export type SaveVerdict = "none" | "resume" | "stale";

/** The world's stamp: the engine's generator version and a hash of the town's tunables (`PORTASHTON_PLACE.tunables`, `TOWN_GEN` in them). */
export function worldStamp(genVersion: number, tunables: unknown): string {
  return `${genVersion}/${hashText(JSON.stringify(tunables))}`;
}

/** FNV-1a over a string's UTF-16 units, as 8 hex digits. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export type SaveStore = Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;

/** The full key: the game's storage prefix and the save's name. */
export function saveKey(prefix: string): string {
  return `${prefix}.${SAVE_NAME}`;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isAge = (v: unknown): v is number | null => v === null || (isNum(v) && v >= 0);

/** A save as read back, or null where there is none or it is not one this build reads (another format, a damaged value). */
export function parseSave(raw: string | null): SavedGame | null {
  if (raw === null) return null;
  let s: unknown;
  try {
    s = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof s !== "object" || s === null) return null;
  const g = s as Partial<SavedGame>;
  if (g.format !== SAVE_FORMAT || typeof g.stamp !== "string" || typeof g.levelId !== "string" || typeof g.token !== "string" || !isNum(g.seed)) return null;
  const p = g.player, r = g.room, c = g.car, n = g.needs, m = g.map;
  if (p === undefined || !isNum(p.x) || !isNum(p.y) || !isNum(p.z) || !isNum(p.yaw) || !isNum(p.pitch)) return null;
  if (r === undefined || !isNum(r.place) || typeof r.standing !== "boolean") return null;
  if (c === undefined || !isNum(c.x) || !isNum(c.z) || !isNum(c.hx) || !isNum(c.hz) || typeof c.lights !== "boolean") return null;
  if (n === undefined || !isAge(n.drank) || !isAge(n.ate) || !isAge(n.slept) || !isAge(n.washed) || !isNum(n.drinks) || !isAge(n.drinksAge)) return null;
  if (m === undefined || !Array.isArray(m.waypoints) || !isNum(m.next)) return null;
  if (!isNum(g.hour) || typeof g.driving !== "boolean" || typeof g.torch !== "boolean" || typeof g.watch !== "boolean" || typeof g.sport !== "boolean") return null;
  if (g.key !== undefined && typeof g.key !== "boolean") return null;
  return g as SavedGame;
}

/** The save in `store`, if any (a browser that keeps nothing has none). */
export function readSave(store: SaveStore, prefix: string): SavedGame | null {
  try {
    return parseSave(store?.getItem(saveKey(prefix)) ?? null);
  } catch {
    return null;
  }
}

export function writeSave(store: SaveStore, prefix: string, save: SavedGame): void {
  try {
    store?.setItem(saveKey(prefix), JSON.stringify(save));
  } catch {
    // A full or refused storage keeps the last save there was.
  }
}

export function clearSave(store: SaveStore, prefix: string): void {
  try {
    store?.removeItem(saveKey(prefix));
  } catch {
    // Nothing to do: a storage that refuses keeps nothing of ours either.
  }
}

/** What the title page offers for a save, against this build's stamp. */
export function saveVerdict(save: SavedGame | null, stamp: string): SaveVerdict {
  if (save === null) return "none";
  return save.stamp === stamp ? "resume" : "stale";
}

/** The needs as ages at `tick`. */
export function needAges(n: Needs, tick: number): NeedAges {
  const age = (at: number): number | null => (at === -1 ? null : Math.max(0, tick - at));
  return { drank: age(n.drankAt), ate: age(n.ateAt), slept: age(n.sleptAt), washed: age(n.washedAt), drinks: n.drinks, drinksAge: age(n.drinksAt) };
}

/** The needs from ages, at `tick` of a new world. A tick that comes out as -1 (the "not started" mark) is moved one further back. */
export function needsFrom(a: NeedAges, tick: number): Needs {
  const at = (age: number | null): number => {
    if (age === null) return -1;
    const t = tick - age;
    return t === -1 ? -2 : t;
  };
  return { drankAt: at(a.drank), ateAt: at(a.ate), sleptAt: at(a.slept), washedAt: at(a.washed), drinks: Math.max(0, Math.min(15, Math.floor(a.drinks))), drinksAt: at(a.drinksAge) };
}

/** What a frame of the host's own player and world holds, as the save reads it. */
export type SaveFrame = {
  tick: number;
  hour: number;
  player: { pos: { x: number; y: number; z: number }; yaw: number; pitch: number; inside: Inside; ride: { phase: number; seat: number; car: number }; needs: Needs; key: boolean };
  car: Car | undefined;
  torch: boolean;
  watch: boolean;
  sport: boolean;
  map: { waypoints: Waypoint[]; dest: Destination | null; next: number };
};

/**
 * Whether a frame is one to keep: never one where the player is on their way through a door or into or out of the car (the save before
 * it stands), and never a passenger's (the car is the driver's to put back).
 */
export function steady(f: SaveFrame): boolean {
  const { inside, ride } = f.player;
  if (inside.phase !== OUTSIDE && !isInRoom(inside)) return false;
  if (ride.phase === FOOT) return true;
  return ride.phase === SEATED && ride.seat === 0;
}

/** The save of a steady frame. */
export function saveOf(f: SaveFrame, world: { stamp: string; levelId: string; token: string; seed: number }, now: number): SavedGame {
  const p = f.player;
  const c = f.car;
  return {
    format: SAVE_FORMAT,
    ...world,
    at: now,
    player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch },
    room: { place: p.inside.phase === OUTSIDE ? 0 : p.inside.place, standing: p.inside.phase === INSIDE },
    driving: p.ride.phase === SEATED,
    car: c === undefined ? { x: 0, z: 0, hx: 0, hz: 1, lights: false } : { x: c.x, z: c.z, hx: c.hx, hz: c.hz, lights: c.lights },
    hour: f.hour,
    needs: needAges(p.needs, f.tick),
    torch: f.torch,
    watch: f.watch,
    sport: f.sport,
    map: { waypoints: f.map.waypoints.map((w) => ({ ...w })), dest: f.map.dest, next: f.map.next },
    key: p.key,
  };
}
