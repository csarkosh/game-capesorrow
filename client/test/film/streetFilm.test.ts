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
import { STREET_HOUR, STREET_FILM, STREET_GAME, filmOf, gameOf, streetLookDigest, streetStageOf, tunedOf } from "../../src/film/streetFilm.js";
import { STREET_SHOTS } from "../../src/film/streetPath.js";
import { DEFAULT_LIGHT, stagingOf } from "../../src/film/streetStage.js";
import { creatureDigest } from "../../src/game/coldOpen/creature.js";
import { CREATURE_MESH, GLOW_MESH, streetPartsWith, type TownPart } from "../../src/film/streetParts.js";
import { COLD_CREATURE_MESH, COLD_DOOR_MESH, COLD_GLOW_MESH, COLD_HOME_MESH, COLD_SMEAR_MESH, COLD_SMOKE_MESH } from "../../src/game/coldOpen/creatureParts.js";

/** The creature's own files, which only the street film and the cold open reach. */
const CREATURE_FILES = ["game/coldOpen/creature.ts", "game/coldOpen/glow.ts"];
import { LAMP_DEFAULT } from "@csarkosh/engine/game/lampParams";
import type { RenderHost, RenderLamp } from "@csarkosh/engine/game/lite/renderGame";

describe("STREET_FILM", () => {
  it("is the title's world, frame and weather, held at the owner's dusk, 18:00, with its own name and path", () => {
    expect(STREET_HOUR).toBe(18);
    expect(STREET_FILM).toMatchObject({ name: "street", token: TITLE_TOKEN, fps: 24, width: 1280, height: 640, seconds: 30, loop: { blend: 2 }, hour: 18, weather: TITLE_LOOK.weather });
    expect(STREET_FILM.path).not.toEqual(TITLE_FILM.path);
    expect(checkPath(STREET_FILM.path, 24, COMFORT, filmGroundAt(TITLE_SEED))).toEqual([]);
  });
  it("takes its shot and hour from the address, with twelfth and 18 by default", () => {
    expect(tunedOf("")).toMatchObject({ shot: "twelfth", hour: 18, token: TITLE_TOKEN });
    expect(tunedOf("?shot=frances&hour=6")).toMatchObject({ shot: "frances", hour: 6 });
    expect(tunedOf("?shot=nowhere&hour=abc")).toMatchObject({ shot: "twelfth", hour: 18 });
    expect(tunedOf("?hour=5.5").look.hour).toBe(5.5);
    expect(tunedOf("?hour=18").look.weather).toEqual(TITLE_LOOK.weather);
    expect(tunedOf("").windows).toEqual(TITLE_WINDOWS);
    expect(tunedOf("").look).toEqual(TITLE_LOOK);
  });
  it("takes the creature's place and the light from the address, each its default where absent or not valid", () => {
    expect(tunedOf("")).toMatchObject({ at: STREET_SHOTS.twelfth!.creature, light: DEFAULT_LIGHT });
    expect(tunedOf("?at=-100&glow=1.5&tint=amber&pool=0")).toMatchObject({ at: -100, light: { glow: 1.5, tint: "amber", pool: false } });
    expect(tunedOf("?shot=frances").at).toBe(STREET_SHOTS.frances!.creature);
    // Past the point Frances St's camera looks at: its own place.
    expect(tunedOf("?shot=frances&at=-100").at).toBe(STREET_SHOTS.frances!.creature);
    expect(tunedOf("?at=nowhere&glow=9&tint=red&pool=2")).toMatchObject({ at: STREET_SHOTS.twelfth!.creature, light: DEFAULT_LIGHT });
  });
  it("records the owner's picks by default: the creature in the crossing, a glow of 0.7, cold, and no pool, which ?pool=1 still lights", () => {
    expect(tunedOf("")).toMatchObject({ shot: "twelfth", hour: 18, at: -127, light: { glow: 0.7, tint: "cold", pool: false } });
    expect(tunedOf("?pool=1").light.pool).toBe(true);
    expect(gameOf(tunedOf("?pool=1")).renderer).not.toBe(STREET_GAME.renderer);
  });
  it("has a look digest that the shot and the hour change, and that is not the title's", () => {
    const base = STREET_FILM.lookDigest;
    const { look } = tunedOf("");
    expect(base).toBe(streetLookDigest(STREET_FILM.hour, "twelfth", look, TITLE_WINDOWS));
    expect(streetLookDigest(6, "frances", look, TITLE_WINDOWS)).not.toBe(base);
    expect(streetLookDigest(6, "twelfth", look, TITLE_WINDOWS)).not.toBe(base);
    expect(base).not.toBe(titleLookDigest(TITLE_LOOK, TITLE_WINDOWS));
    const a = tunedOf("?shot=underhill&hour=18");
    const b = tunedOf("?shot=underhill&hour=6");
    expect(filmOf(a).lookDigest).not.toBe(filmOf(b).lookDigest);
    expect(filmOf(a).hour).toBe(18);
  });
  it("has a look digest that folds in the creature's geometry, its place and every light setting", () => {
    const { look } = tunedOf("");
    const base = STREET_FILM.lookDigest;
    const stage = streetStageOf(tunedOf(""));
    expect(stage).toMatchObject({ at: STREET_SHOTS.twelfth!.creature, light: DEFAULT_LIGHT, creature: creatureDigest() });
    expect(streetLookDigest(18, "twelfth", look, TITLE_WINDOWS, stage)).toBe(base);
    const changed = [
      { ...stage, at: -100 },
      { ...stage, light: { ...stage.light, glow: 0.5 } },
      { ...stage, light: { ...stage.light, tint: "amber" as const } },
      { ...stage, light: { ...stage.light, pool: !stage.light.pool } },
      { ...stage, creature: "00000000" },
    ];
    const seen = new Set([base]);
    for (const c of changed) {
      const d = streetLookDigest(18, "twelfth", look, TITLE_WINDOWS, c);
      expect(seen.has(d)).toBe(false);
      seen.add(d);
    }
    for (const q of ["?at=-100", "?glow=0.5", "?glow=1.5", "?tint=amber", "?pool=1"]) expect(filmOf(tunedOf(q)).lookDigest).not.toBe(base);
  });
  it("is the empty game with the film's look and its own renderer", () => {
    expect(STREET_GAME.look?.hour).toBe(18);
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

describe("the street film's part of the renderer", () => {
  const staging = stagingOf("twelfth", STREET_SHOTS.twelfth!.creature, { ...DEFAULT_LIGHT, pool: true });
  /** A town's part that only notes what it is handed. */
  function stub(): { part: TownPart; begun: unknown[]; lamps: RenderLamp[] } {
    const begun: unknown[] = [];
    const lamps: RenderLamp[] = [];
    const part = (() => ({
      side: {
        begin: (state: unknown) => {
          begun.push(state);
        },
        lamp: (lamp: RenderLamp) => {
          lamps.push(lamp);
        },
        releaseBodies: () => {},
      },
      api: {},
    })) as unknown as TownPart;
    return { part, begun, lamps };
  }
  const freshLamp = (): RenderLamp => ({ at: { x: 1, y: 2, z: 3, dx: 0, dy: 0, dz: 1, angle: 1.5, range: 25 }, lit: { on: false, state: LAMP_DEFAULT } });

  it("hands the town every frame's state without its cars, so the player's car parked at the camera is not drawn", () => {
    const { part, begun } = stub();
    const made = streetPartsWith(part, staging)({ forest: null } as unknown as RenderHost);
    const players = new Map([[1, { id: 1 }]]);
    made.side.begin({ tick: 4, players, cars: [{ id: 1 }] } as never, 1, 0.5, 1 / 24);
    expect(begun).toHaveLength(1);
    expect(begun[0]).toMatchObject({ tick: 4, cars: [] });
    expect((begun[0] as { players: unknown }).players).toBe(players);
  });

  it("lights the pool with the engine's lamp after the town has placed it, every frame, and leaves the lamp to the town when the pool is off", () => {
    const { part, lamps } = stub();
    const made = streetPartsWith(part, staging)({ forest: null } as unknown as RenderHost);
    for (let f = 0; f < 2; f++) {
      const lamp = freshLamp();
      made.side.lamp(lamp);
      expect(lamps[lamps.length - 1]).toBe(lamp);
      expect(lamp.lit.on).toBe(true);
      expect(lamp.at).toEqual(staging.pool!.at);
      expect(lamp.lit.state).toBe(staging.pool!.state);
    }
    const dark = streetPartsWith(stub().part, stagingOf("twelfth", STREET_SHOTS.twelfth!.creature, { ...DEFAULT_LIGHT, pool: false }))({ forest: null } as unknown as RenderHost);
    const lamp = freshLamp();
    dark.side.lamp(lamp);
    expect(lamp).toEqual(freshLamp());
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
    const street = reach(join(src, "film/streetFilmMain.ts"));
    for (const own of ["streetStage.ts", "streetParts.ts"]) {
      expect(readdirSync(join(src, "film"))).toContain(own);
      expect(street.some((f) => f.endsWith(`film/${own}`))).toBe(true);
    }
    // The creature and its glow, which the film shares with the cold open.
    for (const shared of CREATURE_FILES) expect(street.some((f) => f.endsWith(shared)), shared).toBe(true);
    // The cold open's smoke is its own: the film's creature has none.
    expect(street.some((f) => f.endsWith("game/coldOpen/smoke.ts"))).toBe(false);
  });
  it("keeps the creature and its light out of the detective's play: only the street film and the cold open have them", () => {
    // Play's game and play's town part reach none of the creature's files.
    for (const play of ["game.ts", "game/town/townParts.ts"]) {
      const reached = reach(join(src, play));
      expect(reached.length).toBeGreaterThan(10);
      expect(reached.filter((f) => f.includes("/src/film/"))).toEqual([]);
      for (const own of [...CREATURE_FILES, "game/coldOpen/creatureParts.ts", "game/coldOpen/director.ts", "game/coldOpen/coldDebug.ts", "game/coldOpen/smoke.ts"]) expect(reached.some((f) => f.endsWith(own)), `${play} reaches ${own}`).toBe(false);
      // Nor the scene's sound: its game, mix, steps, queue, page audio and bus, and its instruments (but `dsp.ts`, which the motif's own
      // instrument shares with them and play's motif player has always reached).
      for (const own of ["coldSound.ts", "coldMix.ts", "coldStride.ts", "coldQueue.ts", "coldPageAudio.ts", "coldBus.ts", "coldCues.ts", "coldCatch.ts"]) {
        expect(reached.some((f) => f.endsWith(`game/coldOpen/${own}`)), `${play} reaches ${own}`).toBe(false);
      }
      expect(reached.filter((f) => f.includes("/game/coldOpen/sound/") && !f.endsWith("/sound/dsp.ts")), `${play} reaches the scene's instruments`).toEqual([]);
      // Nor the scare: its system, the cold open's use of it, its score, and the catch clip's file.
      expect(reached.filter((f) => f.includes("/game/scare/")), `${play} reaches the scare`).toEqual([]);
      for (const own of ["coldScare.ts", "coldScore.ts", "catchClipFile.ts"]) expect(reached.some((f) => f.endsWith(`game/coldOpen/${own}`)), `${play} reaches ${own}`).toBe(false);
    }
    // The title page's modules reach none of it either.
    for (const title of ["game/landing.ts", "game/landingModel.ts", "game/titleAssets.ts"]) {
      const reached = reach(join(src, title));
      expect(reached.filter((f) => f.includes("/game/scare/") || f.endsWith("coldScare.ts") || f.endsWith("catchClipFile.ts")), title).toEqual([]);
    }
    // What play's game reaches of the cold open is what it reached before the scene had a sound: the console's words, and the motif's player.
    const ofCold = reach(join(src, "game.ts")).filter((f) => f.includes("/game/coldOpen/")).map((f) => f.slice(f.indexOf("/game/coldOpen/") + "/game/coldOpen/".length)).sort();
    expect(ofCold).toEqual(["coldOpenCommand.ts", "motif.ts", "motifSound.ts", "motifVoice.ts", "renderSlices.ts", "sound/dsp.ts"]);
    // What the page starts with reaches them only through the cold open's game: every file that imports one is the film's or the cold open's.
    const fromMain = reach(join(src, "main.ts"));
    expect(fromMain.some((f) => f.endsWith("game/coldOpen/creatureParts.ts"))).toBe(true);
    for (const file of fromMain) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
        const to = resolve(dirname(file), m[1]!.replace(/\.js$/, ".ts"));
        if (![...CREATURE_FILES, "game/coldOpen/creatureParts.ts"].some((own) => to.endsWith(own))) continue;
        expect(file.includes("/src/game/coldOpen/"), `${file} imports ${m[1]}`).toBe(true);
      }
    }
  });
  it("keeps the catch clip's file to the cold open's scare: one module names it, one imports that, and the page reaches it only through the cold open", () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (path.endsWith(".ts")) files.push(path);
      }
    };
    walk(src);
    const naming = files.filter((f) => readFileSync(f, "utf8").includes("coldopen.catch.mp4"));
    expect(naming.map((f) => f.slice(src.length + 1))).toEqual(["game/coldOpen/catchClipFile.ts"]);
    const importing = files.filter((f) => /from\s+["']\.\/catchClipFile\.js["']/.test(readFileSync(f, "utf8")));
    expect(importing.map((f) => f.slice(src.length + 1))).toEqual(["game/coldOpen/coldScare.ts"]);
    // The scare system names no scene: nothing under game/scare/ imports the cold open.
    for (const f of files.filter((x) => x.includes("/game/scare/"))) expect(readFileSync(f, "utf8").includes("coldOpen"), f).toBe(false);
    expect(reach(join(src, "main.ts")).some((f) => f.endsWith("game/scare/scare.ts"))).toBe(true);
  });
  it("is imported by no file outside src/film/, and its meshes' names are named nowhere else", () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (path.endsWith(".ts")) files.push(path);
      }
    };
    walk(src);
    const outside = files.filter((f) => !f.includes("/src/film/"));
    expect(outside.length).toBeGreaterThan(100);
    for (const file of outside) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
        expect(resolve(dirname(file), m[1]!).includes("/src/film/"), `${file} imports ${m[1]}`).toBe(false);
      }
      expect(text.includes(CREATURE_MESH), file).toBe(false);
      expect(text.includes(GLOW_MESH), file).toBe(false);
      // The cold open's meshes are named only by its own part, and its measuring hook only by its own file.
      if (!file.endsWith("game/coldOpen/creatureParts.ts")) for (const name of [COLD_CREATURE_MESH, COLD_GLOW_MESH, COLD_HOME_MESH, COLD_DOOR_MESH, COLD_SMOKE_MESH, COLD_SMEAR_MESH]) expect(text.includes(name), file).toBe(false);
      if (!file.endsWith("game/coldOpen/coldDebug.ts")) expect(text.includes("__portAshtonCold"), file).toBe(false);
    }
  });
});
