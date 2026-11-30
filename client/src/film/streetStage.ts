/**
 * What the street film adds to the town, as data: the creature stood in its place, and the light that leads the eye to it. Pure; the
 * renderer's side is `streetParts.ts`, and none of it is play's.
 *
 * At dusk there is no glow of the sun's inland, so the backlight is the film's own, kept dim enough that the frame stays as dark as the
 * title film's: the brightest point of the frame sits behind the creature at the street's far end, so it reads as a shape and never as a thing
 * seen in detail, and the near street stays dark.
 *
 * - **The glow card** (`glowCard`): a large flat disc of light some way behind the creature down the street, facing the camera, its middle
 *   low over the street where the eye sees it behind the creature's body, its light a bell with a long faint tail brought to nothing at its
 *   rim (`cardFalloff`), so that it fades into the air at its top and sides rather than ending, and fogged by its distance as everything is.
 *   It is lit fog, not a lamp: its middle is under the look's glow threshold, so it does not halo, and only a small core of it is bright
 *   enough for the grade to hold level (`GRADE_KNEE`).
 * - **The pool** (`poolLamp`): the engine's one lamp (the torch, which the car's headlights reuse), set high over the street just behind the
 *   creature and aimed down onto the road behind its feet, so that its legs stand against a lit patch of wet road. Only the street film's
 *   part moves it there. Off by default: on the rig's stills it made no difference that showed (`?pool=1` lights it).
 *
 * The address tunes them (`lightOf`): `?glow=<0..2>` the card's strength (0 none), `?tint=cold|amber` a cold blue-white or a sodium amber for
 * both, `?pool=0|1` the lamp. The film's digest folds in every one of them and the shapes below (`streetFilm.ts`).
 */
import type { LampState } from "@csarkosh/engine/game/lampParams";
import type { RenderLamp } from "@csarkosh/engine/game/lite/renderGame";
import type { MeshArrays, Rgb, Vec3 } from "../game/town/meshBuilder.js";
import { creatureGeometry, placeCreature } from "./creature.js";
import { creatureAt, streetPath, type CreaturePlace } from "./streetPath.js";
import { TITLE_SEED } from "./titlePath.js";

export type Tint = "cold" | "amber";

/** The light's two colours, each 1 in its brightest channel: a cold blue-white, the title's lightning's kind; and a sodium street lamp's amber. */
export const TINTS: Readonly<Record<Tint, Rgb>> = {
  cold: [0.7, 0.84, 1],
  amber: [1, 0.6, 0.26],
};

/** The film's light: the card's strength (0 to 2; 0 is no card), the colour of the card and the pool, and whether the pool is lit. */
export type StreetLight = { glow: number; tint: Tint; pool: boolean };

/** The owner's picks from the rig's stills (2026-11-30): a glow of 0.7, cold, and no pool (on or off, it made no difference that showed). */
export const DEFAULT_LIGHT: StreetLight = Object.freeze({ glow: 0.7, tint: "cold", pool: false });

/**
 * The card's light (its alpha times its gain) past which the film's grade holds it level, read off the rig's stills of glow 1 and 0.5: the
 * teal pull and the contrast lift a fainter light steeply and then flatten it, so a card whose light stays over this across its middle shows
 * as a flat patch with a short edge. The falloff keeps only a small core over it and falls away slowly under it.
 */
export const GRADE_KNEE = 0.25;

/** The light from the page's address: each value its default where absent or not one the film takes. */
export function lightOf(params: URLSearchParams): StreetLight {
  const raw = params.get("glow");
  const g = raw === null || raw.trim() === "" ? NaN : Number(raw);
  const glow = Number.isFinite(g) && g >= 0 && g <= 2 ? g : DEFAULT_LIGHT.glow;
  const t = params.get("tint");
  const tint: Tint = t === "cold" || t === "amber" ? t : DEFAULT_LIGHT.tint;
  const p = params.get("pool");
  const pool = p === "0" ? false : p === "1" ? true : DEFAULT_LIGHT.pool;
  return { glow, tint, pool };
}

/**
 * The card's shape. `behind`: how far past the creature it stands down the street, m: far enough that it is the air beyond the figure, and
 * near enough that the street's far end does not close in front of it on any of the candidate streets (Frances St's ends at a storefront's
 * flank 42 m past its creature). `width` and `height`: its extent, m, much larger than the light that shows, which is its bell's middle
 * (`spread`): its faint tail runs on toward the houses and up into the sky, and is about a tenth of the grade's knee where it meets the
 * houses' fronts, 17 m and more off the street's line. `aim`: the share of the creature's height that its middle stands behind, as the
 * camera's first frame sees it, between the street's vanishing point and the creature's chest. `brightness`: the light of its middle at a
 * glow of 1 (linear, before the fog), under the look's glow threshold (0.5). `rings` and `sides`: its mesh.
 */
export const CARD = Object.freeze({ behind: 35, width: 48, height: 48, aim: 0.45, brightness: 0.45, spread: 3.5, rings: 14, sides: 32 });

/**
 * The pool's lamp: `behind` the creature down the street and `height` over its soles, m, aimed at the road `target` m behind its feet; its
 * cone (`angle`, the full cone, rad: the engine's spot reaches 1 % at its nominal edge, so the pool seen is about half of it), its `range`, m,
 * and its `intensity` (the engine's units: its walker's lamp is 400 at a few metres; this at about 14 m lights the road a little).
 */
export const POOL = Object.freeze({ behind: 6, height: 14, target: 3, angle: 1.0, range: 40, intensity: 600 });

/** The glow card as arrays, the light its middle gives off (`gain`, which the material multiplies the tint by), and its middle. */
export type Card = {
  positions: Float32Array;
  normals: Float32Array;
  /** The tint, and as its alpha how much of the glow a corner carries: the falloff times the glow up to 1. */
  colors: Float32Array;
  indices: Uint32Array;
  gain: number;
  centre: Vec3;
};

/**
 * How much of the card's light is left at `r`, its distance from the middle as a fraction of the way to its rim: a bell (`CARD.spread`) with
 * a long, faint tail, brought to nothing at the rim. Peaked, not flat-topped: the grade holds a light over `GRADE_KNEE` level, and the old
 * falloff, (1 - r²)², stayed over it across a third of the card and fell from there to nothing in a few per cent of the frame, which the rig's
 * stills showed as a lit patch with a hard top; this keeps a small core over it and takes three times as far to fall away.
 */
export function cardFalloff(r: number): number {
  const q = Math.min(1, Math.max(0, r));
  return Math.exp(-CARD.spread * q * q) * (1 - q * q);
}

/**
 * The glow card behind the creature at `place` (`height` tall), as the eye at `eye` sees it: `CARD.behind` further down the street, its
 * middle on the line from the eye through `CARD.aim` of the creature's height, facing the eye; null at a glow of 0. Below a glow of 1 it is
 * fainter (its alpha), above it brighter (its gain).
 */
export function glowCard(eye: Vec3, place: CreaturePlace, height: number, light: StreetLight): Card | null {
  if (!(light.glow > 0)) return null;
  const back = { x: -place.facing.x, z: -place.facing.z };
  const cx = place.x + back.x * CARD.behind;
  const cz = place.z + back.z * CARD.behind;
  const toCreature = Math.hypot(place.x - eye[0], place.z - eye[2]);
  const toCard = Math.hypot(cx - eye[0], cz - eye[2]);
  const aimY = place.y + CARD.aim * height;
  const cy = eye[1] + ((aimY - eye[1]) * toCard) / toCreature;
  // The card's plane faces the eye: its normal toward the eye on the ground's plane, its across the normal turned a quarter.
  const nl = Math.hypot(eye[0] - cx, eye[2] - cz);
  const n = { x: (eye[0] - cx) / nl, z: (eye[2] - cz) / nl };
  const across = { x: n.z, z: -n.x };
  const tint = TINTS[light.tint];
  const most = Math.min(1, light.glow);
  const count = 1 + CARD.rings * CARD.sides;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 4);
  const put = (v: number, u: number, w: number, r: number): void => {
    positions[v * 3] = cx + across.x * u;
    positions[v * 3 + 1] = cy + w;
    positions[v * 3 + 2] = cz + across.z * u;
    normals[v * 3] = n.x;
    normals[v * 3 + 2] = n.z;
    colors[v * 4] = tint[0];
    colors[v * 4 + 1] = tint[1];
    colors[v * 4 + 2] = tint[2];
    colors[v * 4 + 3] = r >= 1 ? 0 : cardFalloff(r) * most;
  };
  put(0, 0, 0, 0);
  for (let k = 1; k <= CARD.rings; k++) {
    const r = k / CARD.rings;
    for (let j = 0; j < CARD.sides; j++) {
      const a = (j / CARD.sides) * Math.PI * 2;
      put(1 + (k - 1) * CARD.sides + j, Math.cos(a) * r * (CARD.width / 2), Math.sin(a) * r * (CARD.height / 2), r);
    }
  }
  const indices: number[] = [];
  const at = (k: number, j: number): number => (k === 0 ? 0 : 1 + (k - 1) * CARD.sides + (j % CARD.sides));
  // Wound as the town winds a face that looks at `n` (the turn of its first edge to its second against its normal): `across` runs to the
  // eye's left, so the corners in the angle's order run clockwise round the middle as the eye sees them. (Its material is two-sided besides.)
  for (let j = 0; j < CARD.sides; j++) indices.push(at(0, 0), at(1, j), at(1, j + 1));
  for (let k = 1; k < CARD.rings; k++) {
    for (let j = 0; j < CARD.sides; j++) indices.push(at(k, j), at(k + 1, j), at(k + 1, j + 1), at(k, j), at(k + 1, j + 1), at(k, j + 1));
  }
  return { positions, normals, colors, indices: Uint32Array.from(indices), gain: CARD.brightness * Math.max(1, light.glow), centre: [cx, cy, cz] };
}

/** The pool's lamp as a frame places it: where it stands and points, and how it is lit. */
export type Pool = { at: RenderLamp["at"]; state: LampState };

/** The pool of light behind the creature at `place`: the engine's lamp `POOL.behind` past it and `POOL.height` up, aimed at the road `POOL.target` behind its feet; null when the pool is off. */
export function poolLamp(place: CreaturePlace, light: StreetLight): Pool | null {
  if (!light.pool) return null;
  const back = { x: -place.facing.x, z: -place.facing.z };
  const x = place.x + back.x * POOL.behind;
  const y = place.y + POOL.height;
  const z = place.z + back.z * POOL.behind;
  const tx = place.x + back.x * POOL.target - x;
  const ty = place.y - y;
  const tz = place.z + back.z * POOL.target - z;
  const l = Math.hypot(tx, ty, tz);
  const [r, g, b] = TINTS[light.tint];
  return {
    at: { x, y, z, dx: tx / l, dy: ty / l, dz: tz / l, angle: POOL.angle, range: POOL.range },
    state: Object.freeze({ intensity: POOL.intensity, colour: Object.freeze({ r, g, b }) }),
  };
}

/** Everything the street film adds to the town: the creature in the world, the glow card and the pool (either null when off). */
export type StreetStaging = { creature: MeshArrays; card: Card | null; pool: Pool | null };

/** The staging of shot `shot` with the creature at world x `at` and the light `light`, in world `worldSeed`: the card placed as the camera's first frame sees the creature. */
export function stagingOf(shot: string, at: number, light: StreetLight, worldSeed: number = TITLE_SEED): StreetStaging {
  const place = creatureAt(shot, at, worldSeed);
  const own = creatureGeometry();
  let top = 0;
  for (let i = 1; i < own.positions.length; i += 3) top = Math.max(top, own.positions[i] as number);
  const eye = streetPath(shot, worldSeed).keys[0]!.at;
  return {
    creature: placeCreature(own, place, place.facing),
    card: glowCard(eye, place, top, light),
    pool: poolLamp(place, light),
  };
}
