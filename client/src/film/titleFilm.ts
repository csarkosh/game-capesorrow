/**
 * The title film: Port Ashton's town from the sea at dusk, recorded by the engine's film mode (`tools/recording/record.mjs`) on a
 * rented GPU machine. This page is development only: `title.html` is an input of the film build (`vite build --mode film`) and never of
 * production's. The recording is what the title page shows (`client/assets/video/title.mp4`).
 */
import "../assets.js";
import "../terrain.js";
import engine from "@csarkosh/engine/package.json" with { type: "json" };
import { startFilm, type FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { EMPTY_GAME, walkRenderer, walkSide } from "../game.js";
import { PORTASHTON_IDENTITY } from "../identity.js";
import { createCapeSide } from "../game/car/side.js";
import { townPartsWith } from "../game/town/townParts.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { TOWN_GEN } from "../sim/town/version.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "./titleLook.js";
import { TITLE_SEED, TITLE_TOKEN, titlePath } from "./titlePath.js";

/** A short stable hash (FNV-1a, 8 hex digits) of `text`. */
function hashOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The engine the film is recorded with (its package's version). */
export const ENGINE_VERSION: string = engine.version;

/** What the film's frames are lit and graded by, as a stable string: a retuned look or window colour, a new town (`TOWN_GEN`) or a new engine refuses frames recorded under the old one. */
export function titleLookDigest(look: unknown, windows: unknown, town: number = TOWN_GEN, engineVersion: string = ENGINE_VERSION): string {
  return hashOf(JSON.stringify({ look, windows, town, engine: engineVersion }));
}

export const TITLE_FILM: FilmDefinition = {
  name: "title",
  token: TITLE_TOKEN,
  fps: 24,
  width: 1280,
  height: 640,
  seconds: 30,
  loop: { blend: 2 },
  hour: TITLE_LOOK.hour,
  weather: TITLE_LOOK.weather,
  path: titlePath(TITLE_SEED),
  lookDigest: titleLookDigest(TITLE_LOOK, TITLE_WINDOWS),
};

/** The empty game with the film's look, its renderer's town drawing its windows in the film's colour, and a side that holds the hour (the day's clock would flash later hours into a sequential take). */
export const TITLE_GAME: typeof EMPTY_GAME = {
  ...EMPTY_GAME,
  look: TITLE_LOOK,
  side: (host) => createCapeSide(host, walkSide(host, true)),
  renderer: walkRenderer(townPartsWith({ windowLight: TITLE_WINDOWS, look: TITLE_LOOK })),
};

/** Starts the film on the page's canvas; the engine sets `window.engineFilm`. The game's identity is set first, as the shell sets it
 * when it starts: the film does not go through the shell, and the session's parts read the identity as they draw. */
export async function main(): Promise<void> {
  setGameIdentity(PORTASHTON_IDENTITY);
  const canvas = document.getElementById("film") as HTMLCanvasElement;
  await startFilm(canvas, TITLE_FILM, TITLE_GAME, WORLD_WORKERS);
}
