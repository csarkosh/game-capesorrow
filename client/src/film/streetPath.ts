/**
 * The street film's camera: a slow push along a town street, away from the coast, about 8 m over the film's length, looking at one
 * point far down the street. The candidates are the streets the research found (`street-shot-research.md`), in the title film's
 * world (Thorne's Landing); each is a start, an end and a look-at point in world metres, and every key's height is the ground's under it
 * plus the eye height, so the engine's clearance limit holds on streets that climb.
 */
import "../terrain.js";
import { COMFORT, type CameraPath } from "@csarkosh/engine/game/film/cameraPath";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { TITLE_SEED } from "./titlePath.js";

/** Film length, s: the title's 30 s and its 2 s loop blend. */
export const STREET_SECONDS = 32;

/** The eye over the ground, m: over the engine's clearance (`COMFORT.clearance`, 2 m) with a margin for the ground between two keys. */
export const EYE_HEIGHT = 2.4;
if (EYE_HEIGHT < COMFORT.clearance + 0.3) throw new Error("the street film's eye is too low for the engine's comfort clearance");

const KEYS = 9;
export const FOV = 0.9;

/**
 * A candidate shot: where the camera starts and ends (x, z), the point it looks at (x, y, z), in world metres, and the world x the creature
 * stands at by default, on the line from the start to the point looked at (`creatureAt`).
 */
export type StreetShot = { start: readonly [number, number]; end: readonly [number, number]; look: readonly [number, number, number]; creature: number };

/**
 * The candidates, keyed by id. `twelfth` and `thirteenth` run due inland (0 degrees); `frances` and `underhill` run at -12.7 degrees, along the
 * dawn's glow. The creature on 12th stands in the Corbin St crossing, about 100 m off, where the cross street gives it air on both sides; on
 * 13th past that crossing, at the same distance; on Frances short of the highway's crossing, about 130 m off, and on Underhill short of the railroad's bank, which stands 4 to 5 m over the flats from x -250 to the highway (on the estuary town's ground), about 113 m off, where the ground lies level under its feet.
 */
export const STREET_SHOTS: Readonly<Record<string, StreetShot>> = {
  twelfth: { start: [-232.0, -105.7], end: [-224.0, -105.7], look: [-42.0, 12.0, -105.7], creature: -127 },
  frances: { start: [-404.0, 0.8], end: [-396.2, -1.0], look: [-218.7, 5.5, -40.9], creature: -267.5 },
  thirteenth: { start: [-217.4, -14.3], end: [-209.4, -14.3], look: [-27.4, 11.5, -14.3], creature: -112 },
  underhill: { start: [-379.3, 110.8], end: [-371.5, 109.1], look: [-194.0, 5.5, 69.2], creature: -260 },
};

/** The nearest the creature may stand to the camera's end, metres along the street: nearer, and it is a man in a costume. */
export const CREATURE_NEAREST = 30;

export const DEFAULT_SHOT = "twelfth";

/** The id `raw` names, or the default when it is absent or names none. */
export function shotOf(raw: string | null): string {
  return raw !== null && Object.hasOwn(STREET_SHOTS, raw) ? raw : DEFAULT_SHOT;
}

/** How far along the street a world x is from the camera's start, metres, measured on the line from the start to the point looked at. */
function alongOf(shot: StreetShot, x: number): number {
  const lx = shot.look[0] - shot.start[0];
  const lz = shot.look[2] - shot.start[1];
  return ((x - shot.start[0]) / lx) * Math.hypot(lx, lz);
}

/**
 * The world x the creature stands at in shot `id`, from the address's `?at=` (`raw`): a number whose place on the street is at least
 * `CREATURE_NEAREST` past the camera's end and short of the point it looks at; the shot's own where it is absent or is not one.
 */
export function atOf(id: string, raw: string | null): number {
  const shot = STREET_SHOTS[shotOf(id)]!;
  const x = raw === null || raw.trim() === "" ? NaN : Number(raw);
  if (!Number.isFinite(x)) return shot.creature;
  const s = alongOf(shot, x);
  const end = alongOf(shot, shot.end[0]);
  const far = alongOf(shot, shot.look[0]);
  return s >= end + CREATURE_NEAREST && s < far ? x : shot.creature;
}

/** Where the creature stands: on the street's line at world x, its soles at the ground, facing the camera's start. */
export type CreaturePlace = { x: number; y: number; z: number; facing: { x: number; z: number } };

/** The creature's half breadth and its reach before and behind its centre, metres: where the ground under its feet is read. */
const FOOTPRINT = 0.7;

/**
 * The creature's place in shot `id` at world x `x` (the shot's own by default), in world `worldSeed`: on the line from the camera's start to
 * the point it looks at, facing the start, and its soles at the lowest ground under its feet, so that none of it stands over the street.
 */
export function creatureAt(id: string, x: number = STREET_SHOTS[shotOf(id)]!.creature, worldSeed: number = TITLE_SEED): CreaturePlace {
  const shot = STREET_SHOTS[shotOf(id)]!;
  const z = shot.start[1] + ((shot.look[2] - shot.start[1]) * (x - shot.start[0])) / (shot.look[0] - shot.start[0]);
  const tx = shot.start[0] - x;
  const tz = shot.start[1] - z;
  const l = Math.hypot(tx, tz);
  const ground = filmGroundAt(worldSeed);
  let y = Infinity;
  for (const [dx, dz] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) y = Math.min(y, ground(x + dx * FOOTPRINT, z + dz * FOOTPRINT));
  return { x, y, z, facing: { x: tx / l, z: tz / l } };
}

/** The path of shot `id` in world `worldSeed`: `KEYS` keys on the line from start to end, each at the ground's height there plus the eye. */
export function streetPath(id: string, worldSeed: number = TITLE_SEED): CameraPath {
  if (!Object.hasOwn(STREET_SHOTS, id)) throw new Error(`no street shot named ${JSON.stringify(id)}`);
  const shot = STREET_SHOTS[id]!;
  const ground = filmGroundAt(worldSeed);
  const keys = [];
  for (let i = 0; i < KEYS; i++) {
    const u = i / (KEYS - 1);
    const x = shot.start[0] + (shot.end[0] - shot.start[0]) * u;
    const z = shot.start[1] + (shot.end[1] - shot.start[1]) * u;
    keys.push({ t: STREET_SECONDS * u, at: [x, ground(x, z) + EYE_HEIGHT, z] as const, look: shot.look, fov: FOV });
  }
  return { keys };
}
