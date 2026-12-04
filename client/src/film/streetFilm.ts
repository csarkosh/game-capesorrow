/**
 * The street film: a push along a town street, away from the coast, in the title film's world, look, windows and weather, held at an
 * hour (the title's dusk, 18:00, by default), with the creature standing far down the street against a glow of its own (`streetStage.ts`,
 * `streetParts.ts`). Recorded by the engine's film mode on a rented GPU machine; this page is development only: `street.html` is an input of
 * the film build (`vite build --mode film`) and never of production's. The address picks the shot, the hour, the creature's place and the
 * light: `street.html?shot=<id>&hour=<h>&at=<x>&glow=<0..2>&tint=cold|amber&pool=0|1` (ids in `streetPath.ts`). Its recording is the
 * opening's drift and still.
 */
import "../assets.js";
import "../terrain.js";
import { startFilm, type FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import type { GameLook } from "@csarkosh/engine/game/gameLook";
import { EMPTY_GAME, walkRenderer, walkSide } from "../game.js";
import { PORTASHTON_IDENTITY } from "../identity.js";
import { createCapeSide } from "../game/car/side.js";
import { townPartsWith } from "../game/town/townParts.js";
import type { WindowLight } from "../game/town/townMaterial.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { TOWN_GEN } from "../sim/town/version.js";
import { ENGINE_VERSION, hashOf, merged, TITLE_WIND } from "./titleFilm.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "./titleLook.js";
import { TITLE_SEED, TITLE_TOKEN } from "./titlePath.js";
import { DEFAULT_SHOT, atOf, shotOf, streetPath } from "./streetPath.js";
import { creatureDigest } from "../game/coldOpen/creature.js";
import { CARD, DEFAULT_LIGHT, POOL, lightOf, stagingOf, type StreetLight } from "./streetStage.js";
import { streetPartsWith } from "./streetParts.js";

/** The hour the street film is held at by default: the owner's dusk, the title's 18:00, when there is no glow of the sun's inland and the backlight is the film's own. */
export const STREET_HOUR = 18;

/**
 * What the film is: the look and windows it is drawn with, the shot it is, the hour it is held at, the world it plays, the world x the
 * creature stands at, and the light that leads the eye to it.
 */
export type StreetTune = { look: GameLook; windows: WindowLight; shot: string; hour: number; token: string; at: number; light: StreetLight };

/** What the film adds to the town, as the digest reads it: the creature's place, the light, the creature's geometry (its digest), the card's and the pool's shapes, and that the car is left out. */
export type StreetStageKey = { at: number; light: StreetLight; creature: string; card?: unknown; pool?: unknown; cars?: string };

/** The key of `tune`'s staging. */
export function streetStageOf(tune: Pick<StreetTune, "at" | "light">): StreetStageKey {
  return { at: tune.at, light: { ...tune.light }, creature: creatureDigest(), card: CARD, pool: POOL, cars: "out" };
}

/**
 * What the film's frames are lit and graded by, as a stable string. It folds in the shot and the hour as well as the look, the windows,
 * the town, the engine and what the film adds to the town (`stage`: the shot's own creature place and the default light where not given),
 * so changing any of them never resumes frames recorded under another.
 */
export function streetLookDigest(
  hour: number, shot: string, look: unknown, windows: unknown,
  stage: StreetStageKey = streetStageOf({ at: atOf(shot, null), light: DEFAULT_LIGHT }), town: number = TOWN_GEN, engineVersion: string = ENGINE_VERSION,
): string {
  const { at, light, creature, card = CARD, pool = POOL, cars = "out" } = stage;
  return hashOf(JSON.stringify({ film: "street", look, windows, shot, hour, town, engine: engineVersion, stage: { at, light: { glow: light.glow, tint: light.tint, pool: light.pool }, creature, card, pool, cars } }));
}

/** The film of `tune`: the title's frame, length, loop, world and weather, at the tune's hour, down the tune's street. */
export function filmOf(tune: StreetTune): FilmDefinition {
  const { look, windows, shot, hour, token } = tune;
  return {
    name: "street",
    token,
    fps: 24,
    width: 1280,
    height: 640,
    seconds: 30,
    loop: { blend: 2 },
    hour,
    weather: look.weather,
    path: streetPath(shot, token === TITLE_TOKEN ? TITLE_SEED : seedFromToken(token)),
    lookDigest: streetLookDigest(hour, shot, look, windows, streetStageOf(tune)),
    wind: TITLE_WIND,
  };
}

/**
 * The empty game with the tune's look, its renderer's town drawing its windows red with the creature and its light added and the car left
 * out (`streetParts.ts`), and a side that holds the hour.
 */
export function gameOf(tune: StreetTune): typeof EMPTY_GAME {
  const { look, windows, shot, at, light, token } = tune;
  const staging = stagingOf(shot, at, light, token === TITLE_TOKEN ? TITLE_SEED : seedFromToken(token));
  return {
    ...EMPTY_GAME,
    look,
    side: (host) => createCapeSide(host, walkSide(host, true)),
    renderer: walkRenderer(streetPartsWith(townPartsWith({ windowLight: windows, look }), staging)),
  };
}

/**
 * The film's tune from the page's address: `?shot=<id>&hour=<h>&at=<x>&glow=<g>&tint=<t>&pool=<p>` (each its default where absent or not
 * valid: `streetPath.ts`'s `atOf`, `streetStage.ts`'s `lightOf`), and optionally `?tune={look?,windows?,token?}` merged over the title's, for
 * tuning by eye. The look's hour is the film's hour.
 */
export function tunedOf(search: string): StreetTune {
  const params = new URLSearchParams(search);
  const shot = shotOf(params.get("shot") ?? DEFAULT_SHOT);
  const rawHour = params.get("hour");
  const parsed = rawHour === null || rawHour.trim() === "" ? NaN : Number(rawHour);
  const hour = Number.isFinite(parsed) && parsed >= 0 && parsed <= 24 ? parsed : STREET_HOUR;
  const raw = params.get("tune");
  const tune = (raw === null ? {} : JSON.parse(raw)) as { look?: unknown; windows?: unknown; token?: string };
  const look = merged({ ...TITLE_LOOK, hour }, tune.look ?? {});
  return {
    look: { ...look, hour }, windows: merged(TITLE_WINDOWS, tune.windows ?? {}), shot, hour, token: tune.token ?? TITLE_TOKEN,
    at: atOf(shot, params.get("at")), light: lightOf(params),
  };
}

export const STREET_FILM: FilmDefinition = filmOf(tunedOf(""));
export const STREET_GAME: typeof EMPTY_GAME = gameOf(tunedOf(""));

/** Starts the film on the page's canvas; the engine sets `window.engineFilm`. The game's identity is set first, as the shell sets it. */
export async function main(): Promise<void> {
  setGameIdentity(PORTASHTON_IDENTITY);
  const canvas = document.getElementById("film") as HTMLCanvasElement;
  const tune = tunedOf(location.search);
  await startFilm(canvas, filmOf(tune), gameOf(tune), WORLD_WORKERS);
}
