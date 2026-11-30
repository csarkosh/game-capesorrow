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

/** A candidate shot: where the camera starts and ends (x, z), and the point it looks at (x, y, z), in world metres. */
export type StreetShot = { start: readonly [number, number]; end: readonly [number, number]; look: readonly [number, number, number] };

/** The candidates, keyed by id. `twelfth` and `thirteenth` run due inland (0 degrees); `frances` and `underhill` run at -12.7 degrees, along the dawn's glow. */
export const STREET_SHOTS: Readonly<Record<string, StreetShot>> = {
  twelfth: { start: [-232.0, -105.7], end: [-224.0, -105.7], look: [-42.0, 12.0, -105.7] },
  frances: { start: [-404.0, 0.8], end: [-396.2, -1.0], look: [-218.7, 5.5, -40.9] },
  thirteenth: { start: [-217.4, -14.3], end: [-209.4, -14.3], look: [-27.4, 11.5, -14.3] },
  underhill: { start: [-379.3, 110.8], end: [-371.5, 109.1], look: [-194.0, 5.5, 69.2] },
};

export const DEFAULT_SHOT = "twelfth";

/** The id `raw` names, or the default when it is absent or names none. */
export function shotOf(raw: string | null): string {
  return raw !== null && Object.hasOwn(STREET_SHOTS, raw) ? raw : DEFAULT_SHOT;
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
