import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COMFORT, checkPath } from "@csarkosh/engine/game/film/cameraPath";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { EMPTY_GAME } from "../../src/game.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/film/titleLook.js";
import { TITLE_FILM, titleLookDigest } from "../../src/film/titleFilm.js";
import { TITLE_SEED, TITLE_TOKEN } from "../../src/film/titlePath.js";
import { STREET_HOUR, STREET_FILM, STREET_GAME, filmOf, gameOf, streetLookDigest, tunedOf } from "../../src/film/streetFilm.js";

describe("STREET_FILM", () => {
  it("is the title's world, frame and weather, held at 06:00 with its own name and path", () => {
    expect(STREET_HOUR).toBe(6);
    expect(STREET_FILM).toMatchObject({ name: "street", token: TITLE_TOKEN, fps: 24, width: 1280, height: 640, seconds: 30, loop: { blend: 2 }, hour: 6, weather: TITLE_LOOK.weather });
    expect(STREET_FILM.path).not.toEqual(TITLE_FILM.path);
    expect(checkPath(STREET_FILM.path, 24, COMFORT, filmGroundAt(TITLE_SEED))).toEqual([]);
  });
  it("takes its shot and hour from the address, with twelfth and 6 by default", () => {
    expect(tunedOf("")).toMatchObject({ shot: "twelfth", hour: 6, token: TITLE_TOKEN });
    expect(tunedOf("?shot=frances&hour=18")).toMatchObject({ shot: "frances", hour: 18 });
    expect(tunedOf("?shot=nowhere&hour=abc")).toMatchObject({ shot: "twelfth", hour: 6 });
    expect(tunedOf("?hour=5.5").look.hour).toBe(5.5);
    expect(tunedOf("?hour=18").look.weather).toEqual(TITLE_LOOK.weather);
    expect(tunedOf("").windows).toEqual(TITLE_WINDOWS);
  });
  it("has a look digest that the shot and the hour change, and that is not the title's", () => {
    const base = STREET_FILM.lookDigest;
    const { look } = tunedOf("");
    expect(base).toBe(streetLookDigest(STREET_FILM.hour, "twelfth", look, TITLE_WINDOWS));
    expect(streetLookDigest(6, "frances", look, TITLE_WINDOWS)).not.toBe(base);
    expect(streetLookDigest(18, "twelfth", look, TITLE_WINDOWS)).not.toBe(base);
    expect(base).not.toBe(titleLookDigest(TITLE_LOOK, TITLE_WINDOWS));
    const a = tunedOf("?shot=underhill&hour=18");
    const b = tunedOf("?shot=underhill&hour=6");
    expect(filmOf(a).lookDigest).not.toBe(filmOf(b).lookDigest);
    expect(filmOf(a).hour).toBe(18);
  });
  it("is the empty game with the film's look and its own renderer", () => {
    expect(STREET_GAME.look?.hour).toBe(6);
    expect(STREET_GAME.renderer).not.toBe(EMPTY_GAME.renderer);
    expect(gameOf(tunedOf("")).level).toBe(EMPTY_GAME.level);
  });
  it("sets the game's identity before it starts the film", () => {
    const source = readFileSync(fileURLToPath(new URL("../../src/film/streetFilm.ts", import.meta.url)), "utf8");
    const main = source.slice(source.indexOf("export async function main"));
    expect(main.indexOf("setGameIdentity(PORTASHTON_IDENTITY)")).toBeGreaterThan(0);
    expect(main.indexOf("setGameIdentity(PORTASHTON_IDENTITY)")).toBeLessThan(main.indexOf("startFilm("));
  });
});

describe("the game's own pages and the film", () => {
  const src = resolve(dirname(fileURLToPath(import.meta.url)), "../../src");
  /** Every file `entry` reaches by relative imports, as paths. */
  function reach(entry: string): string[] {
    const seen = new Set<string>();
    const todo = [entry];
    while (todo.length > 0) {
      const file = todo.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
        const base = resolve(dirname(file), m[1]!.replace(/\.js$/, ""));
        for (const cand of [`${base}.ts`, join(base, "index.ts")]) {
          try {
            if (statSync(cand).isFile()) todo.push(cand);
          } catch { /* not this one */ }
        }
      }
    }
    return [...seen];
  }
  it("is not reached from main.ts: nothing under src/film/ is imported by what the game starts with", () => {
    const reached = reach(join(src, "main.ts"));
    expect(reached.length).toBeGreaterThan(20);
    expect(reached.filter((f) => f.includes("/src/film/"))).toEqual([]);
  });
  it("sees the film's own files from the film's entries, so the walk above can find them", () => {
    expect(reach(join(src, "film/streetFilmMain.ts")).some((f) => f.endsWith("film/streetPath.ts"))).toBe(true);
    expect(readdirSync(join(src, "film"))).toContain("streetFilm.ts");
  });
});
