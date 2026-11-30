/**
 * The street film: a push along a town street, away from the coast, in the title film's world, look, windows and weather, held at an
 * hour (06:00 by default). Recorded by the engine's film mode on a rented GPU machine; this page is development only: `street.html` is
 * an input of the film build (`vite build --mode film`) and never of production's. The address picks the shot and the hour:
 * `street.html?shot=<id>&hour=<h>` (ids in `streetPath.ts`). Its recording is the opening's drift and still.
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
import { DEFAULT_SHOT, shotOf, streetPath } from "./streetPath.js";

/** The hour the street film is held at by default: dawn, when the fog's glow lies over the inland horizon. */
export const STREET_HOUR = 6;

/** What the film is: the look and windows it is drawn with, the shot it is, the hour it is held at, and the world it plays. */
export type StreetTune = { look: GameLook; windows: WindowLight; shot: string; hour: number; token: string };

/**
 * What the film's frames are lit and graded by, as a stable string. It folds in the shot and the hour as well as the look, the windows,
 * the town and the engine, so changing any of them never resumes frames recorded under another.
 */
export function streetLookDigest(hour: number, shot: string, look: unknown, windows: unknown, town: number = TOWN_GEN, engineVersion: string = ENGINE_VERSION): string {
  return hashOf(JSON.stringify({ film: "street", look, windows, shot, hour, town, engine: engineVersion }));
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
    lookDigest: streetLookDigest(hour, shot, look, windows),
    wind: TITLE_WIND,
  };
}

/** The empty game with the tune's look, its renderer's town drawing its windows red, and a side that holds the hour. */
export function gameOf(tune: Pick<StreetTune, "look" | "windows">): typeof EMPTY_GAME {
  const { look, windows } = tune;
  return {
    ...EMPTY_GAME,
    look,
    side: (host) => createCapeSide(host, walkSide(host, true)),
    renderer: walkRenderer(townPartsWith({ windowLight: windows, look })),
  };
}

/**
 * The film's tune from the page's address: `?shot=<id>&hour=<h>` (the default shot and hour where absent or not valid), and optionally
 * `?tune={look?,windows?,token?}` merged over the title's, for tuning by eye. The look's hour is the film's hour.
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
  return { look: { ...look, hour }, windows: merged(TITLE_WINDOWS, tune.windows ?? {}), shot, hour, token: tune.token ?? TITLE_TOKEN };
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
