import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import "../../src/terrain.js";
import { COMFORT, checkPath } from "@csarkosh/engine/game/film/cameraPath";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { ENGINE_VERSION, TITLE_FILM, TITLE_GAME, filmOf, titleLookDigest, tunedOf } from "../../src/film/titleFilm.js";
import { TITLE_LIGHTNING, TITLE_LOOK, TITLE_WINDOWS } from "../../src/film/titleLook.js";
import { FLASH_SECONDS } from "@csarkosh/engine/game/lightning";
import { TITLE_SEED, TITLE_SHAPE, TITLE_TOKEN } from "../../src/film/titlePath.js";
import { TOWN_GEN } from "../../src/sim/town/version.js";
import engine from "@csarkosh/engine/package.json" with { type: "json" };
import { EMPTY_GAME } from "../../src/game.js";
import { buildInputs } from "../../vite.config.js";

describe("TITLE_FILM", () => {
  it("has the film's values and a path that passes checkPath", () => {
    expect(TITLE_FILM).toMatchObject({
      name: "title",
      token: TITLE_TOKEN,
      fps: 24,
      width: 1280,
      height: 640,
      seconds: 30,
      loop: { blend: 2 },
      hour: TITLE_LOOK.hour,
      weather: TITLE_LOOK.weather,
    });
    expect(checkPath(TITLE_FILM.path, 24, COMFORT, filmGroundAt(TITLE_SEED))).toEqual([]);
  });

  it("lays an address's tune over the film's look and windows, and is the film's own without one", () => {
    expect(tunedOf("")).toEqual({ look: TITLE_LOOK, windows: TITLE_WINDOWS, shape: TITLE_SHAPE, token: TITLE_TOKEN, wind: 1, lightning: TITLE_LIGHTNING });
    expect(TITLE_FILM.wind).toBe(1);
    const tune = { look: { exposure: 0.6, weather: { mist: 0.1 }, finish: { line: 0 } }, windows: { gain: 5 } };
    const { look, windows } = tunedOf(`?tune=${encodeURIComponent(JSON.stringify(tune))}`);
    expect([look.exposure, look.weather.mist, look.finish.line, windows.gain]).toEqual([0.6, 0.1, 0, 5]);
    // What the tune does not say stays the film's own, nested objects included.
    expect([look.weather.cloudCover, look.finish.grain, look.palette, windows.colour]).toEqual([
      TITLE_LOOK.weather.cloudCover,
      TITLE_LOOK.finish.grain,
      TITLE_LOOK.palette,
      TITLE_WINDOWS.colour,
    ]);
    expect(filmOf(look, windows).lookDigest).not.toBe(TITLE_FILM.lookDigest);
  });

  it("sets the game's identity before it starts the film, as the shell does", () => {
    const source = readFileSync(fileURLToPath(new URL("../../src/film/titleFilm.ts", import.meta.url)), "utf8");
    const main = source.slice(source.indexOf("export async function main"));
    expect(main.indexOf("setGameIdentity(PORTASHTON_IDENTITY)")).toBeGreaterThan(0);
    expect(main.indexOf("setGameIdentity(PORTASHTON_IDENTITY)")).toBeLessThan(main.indexOf("startFilm("));
  });

  it("has a look digest that a retuned look or window colour changes", () => {
    expect(TITLE_FILM.lookDigest).toBe(titleLookDigest(TITLE_LOOK, TITLE_WINDOWS));
    const base = titleLookDigest(TITLE_LOOK, TITLE_WINDOWS);
    expect(titleLookDigest({ ...TITLE_LOOK, hour: TITLE_LOOK.hour + 0.1 }, TITLE_WINDOWS)).not.toBe(base);
    expect(titleLookDigest(TITLE_LOOK, { ...TITLE_WINDOWS, gain: TITLE_WINDOWS.gain + 1 })).not.toBe(base);
  });

  it("has a look digest that a new town or a new engine changes too", () => {
    expect(ENGINE_VERSION).toBe(engine.version);
    const base = titleLookDigest(TITLE_LOOK, TITLE_WINDOWS);
    expect(TITLE_FILM.lookDigest).toBe(titleLookDigest(TITLE_LOOK, TITLE_WINDOWS, TOWN_GEN, engine.version));
    expect(titleLookDigest(TITLE_LOOK, TITLE_WINDOWS, TOWN_GEN + 1, engine.version)).not.toBe(base);
    expect(titleLookDigest(TITLE_LOOK, TITLE_WINDOWS, TOWN_GEN, `${engine.version}.1`)).not.toBe(base);
  });

  it("is the empty game with the film's look and its own renderer, and play's game is untouched", () => {
    expect(TITLE_GAME.look).toBe(TITLE_LOOK);
    expect(TITLE_GAME.renderer).not.toBe(EMPTY_GAME.renderer);
    expect(EMPTY_GAME.look).not.toBe(TITLE_LOOK);
    expect(TITLE_GAME.level).toBe(EMPTY_GAME.level);
  });
});

describe("the build's inputs", () => {
  it("include the title page and the street page only in film mode", () => {
    expect(Object.keys(buildInputs("production"))).toEqual(["main"]);
    expect(Object.keys(buildInputs("film"))).toEqual(["main", "title", "street"]);
    expect(buildInputs("film").title).toMatch(/title\.html$/);
    expect(buildInputs("film").street).toMatch(/street\.html$/);
  });
});

describe("the film's hour", () => {
  /** A host that records every hour pushed to the renderer, standing at `hour` with the world's ticks counted by the test. */
  function hostAt(hour: number) {
    const pushed: number[] = [];
    const host = {
      base: { hour },
      appliedHour: hour,
      appliedWeather: TITLE_LOOK.weather,
      renderer: { setView: vi.fn((h: number) => void pushed.push(h)) },
      ambient: { setHush: vi.fn(), car: vi.fn() },
      hud: {},
    };
    return { host, pushed };
  }
  /** Steps `side.beforeSync` over `ticks` ticks of a world with one outdoor walker. */
  function run(game: typeof TITLE_GAME, ticks: number): number[] {
    const { host, pushed } = hostAt(TITLE_LOOK.hour);
    const side = game.side(host as never);
    const state = { tick: 0, players: new Map([[1, { inside: undefined }]]) };
    for (let t = 0; t < ticks; t++) {
      state.tick = t;
      side.beforeSync(undefined as never, state as never, 1, 1 / 60);
    }
    return pushed;
  }

  it("is never moved by a day clock in the film's side", () => {
    expect(run(TITLE_GAME, 40 * 60).filter((h) => h !== TITLE_LOOK.hour)).toEqual([]);
  });

  it("is still moved by play's side (the clock is play's)", () => {
    expect(run(EMPTY_GAME, 40 * 60).length).toBeGreaterThan(0);
  });
});

describe("the title film's lightning", () => {
  it("carries TITLE_LIGHTNING, one flash at 14 s", () => {
    expect(TITLE_FILM.lightning).toEqual(TITLE_LIGHTNING);
    expect(TITLE_LIGHTNING.at).toEqual([14]);
    expect(TITLE_LIGHTNING.strength).toBe(0.75);
  });

  it("keeps every flash off the still (frame 0) and off the seam's blend, and flashes at least 1 s apart", () => {
    const { seconds, loop } = TITLE_FILM;
    for (const at of TITLE_LIGHTNING.at) {
      expect(at).toBeGreaterThan(FLASH_SECONDS);
      expect(at).toBeLessThan(seconds - (loop?.blend ?? 0) - FLASH_SECONDS);
    }
    // Photosensitivity: at most a few flashes a second, so starts are a second or more apart.
    const starts = [...TITLE_LIGHTNING.at].sort((a, b) => a - b);
    for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(1);
  });

  it("is tuned by the address's lightning key, merged over the film's own", () => {
    const { lightning } = tunedOf(`?tune=${encodeURIComponent(JSON.stringify({ lightning: { strength: 2 } }))}`);
    expect(lightning).toEqual({ at: [14], strength: 2 });
  });

  it("is told apart by the look digest", () => {
    const other = filmOf(TITLE_LOOK, TITLE_WINDOWS, undefined, undefined, undefined, { ...TITLE_LIGHTNING, strength: TITLE_LIGHTNING.strength + 1 });
    expect(other.lookDigest).not.toBe(TITLE_FILM.lookDigest);
    expect(other.lightning?.strength).toBe(TITLE_LIGHTNING.strength + 1);
  });
});
