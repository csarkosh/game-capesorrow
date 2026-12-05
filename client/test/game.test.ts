import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import "../src/terrain.js";
import { isMode } from "@csarkosh/engine/game/modeList";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { turnedAwayModel } from "@csarkosh/engine/game/turnedAwayModel";
import { engineCatalog } from "@csarkosh/engine/testing/engineFiles";
import { createForest } from "@csarkosh/engine/sim/forest";
import { parseLevel } from "@csarkosh/engine/sim/level";
import { EMPTY_GAME, WALK_MODES, WALK_SIDE } from "../src/game.js";
import { carSound } from "../src/game/car/carSound.js";
import { creditsEntries } from "../src/game/credits.js";
import { WALK } from "../src/net.js";
import { PORTASHTON_PAGE, createPortAshtonPage } from "../src/page.js";
import type { WalkState, Walker } from "../src/sim.js";
import { newRide } from "../src/sim/car/rules.js";
import { newNeeds } from "../src/sim/needs/needs.js";
import { INTERACT_BIT, LAMP_BIT } from "../src/sim/car/tuning.js";
import { newInside } from "../src/sim/inside/rooms.js";
import { townStart } from "../src/sim/town/start.js";

/**
 * The empty game as the engine's page and its shell are handed it: two definitions of a game of
 * nothing, and a folder that reaches the engine only by the package's name, as a game's does.
 */

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const text = (name: string): string => readFileSync(SRC + name, "utf8");
const code = (name: string): string => text(name).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the empty game as the page that runs a session is handed it", () => {
  it("has a level the parser takes, one mode, the car's two actions, the town's start and no weather of its own", () => {
    const level = parseLevel(EMPTY_GAME.level);
    expect([level.id, level.brushes.length, level.playerSpawns.length]).toEqual(["empty-yard", 1, 1]);
    expect(EMPTY_GAME.modes).toBe(WALK_MODES);
    expect(isMode(WALK_MODES, WALK_MODES.initial)).toBe(true);
    // "capesorrow" is the game's former name, kept on purpose: players' saved settings are stored in the browser under it.
    expect(WALK_MODES.key.startsWith("capesorrow.")).toBe(true);
    expect(EMPTY_GAME.actions).toEqual({ interact: INTERACT_BIT, lamp: LAMP_BIT });
    expect(EMPTY_GAME.startOf(7)).toEqual(townStart(7));
    expect(EMPTY_GAME.weatherIsOwn("walk")).toBe(false);
  });

  it("is drawn with the engine's own and the town's parts, and heard with the car's voice and a room's murmur on the bus", () => {
    const game = code("game.ts");
    // The renderer is told, from the rules' own constant, that the walkers float (the camera rides the waves).
    expect(game).toContain("return (canvas, level, forest, options) => (holdStops(forest), createLiteRenderer<WalkState, Walker, NoPartsApi>(canvas, level, forest, { ...options, floatsInWater: WALK_RULES.floatsInWater }, town));");
    expect(game).toContain("renderer: walkRenderer(townParts),");
    // The game's own sound is the car's voice and the murmur of a room heard through its wall, as one (`game/sound.ts`).
    expect(game).toContain("audio: () => playSound.session(),");
    expect(code("game/playSound.ts")).toContain("const bus = createAmbientAudio(side, deps.createCtx);");
    expect(code("game/playSound.ts")).toContain("const game = gameSound();");
    expect(typeof carSound).toBe("function");
    expect(code("game/sound.ts")).toContain("const car = carSound();");
    expect(code("game/sound.ts")).toContain("const indoor = indoorSound();");
  });

  it("does nothing at every point of a session, and lets every command through as it came", () => {
    const side = EMPTY_GAME.side({ base: { hour: 12 } } as never);
    expect(Object.keys(side).sort()).toEqual(Object.keys(WALK_SIDE).sort());
    const sample: InputCommand = { seq: 4, moveX: 1, moveZ: -1, yaw: 0.2, pitch: 0.1, buttons: 3 };
    expect(side.command(sample, undefined, undefined as never)).toBe(sample);
    expect([side.decided(), side.over(), side.holdsFrame(), side.extrasStand(), side.lampOn(undefined), side.applyOwnView("anything", [])]).toEqual([false, false, false, false, false, false]);
    expect([side.progress(), side.matchEnd()]).toEqual([0, {}]);
    const walker = (id: number): Walker => ({ id, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });
    const state: WalkState = { tick: 0, players: new Map([[1, walker(1)], [2, walker(2)]]), nextEntityId: 3, clockShift: 0, rngSeed: 1, cars: [] };
    expect(side.entities(state)).toBe(2);
  });
});

describe("the game's half of a session pushes the day's hour", () => {
  it("pushes once the hour has moved past the gate, and not on a frame that has not", () => {
    const pushed: number[] = [];
    const host = { base: { hour: 12 }, appliedHour: 12, appliedWeather: {}, renderer: { setView: (h: number) => pushed.push(h) } };
    const side = EMPTY_GAME.side(host as never);
    const state = (tick: number): WalkState => ({ tick, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: 1, cars: [] });
    const world = { clockBase: { hour: 0, tick: 0, shift: 0 } };
    side.beforeSync(world as never, state(0), 0, 0);
    expect(world.clockBase).toEqual({ hour: 12, tick: 0, shift: 0 });
    side.beforeSync(world as never, state(30), 0, 0);
    expect(pushed).toEqual([]);
    side.beforeSync(world as never, state(7200), 0, 0);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toBeCloseTo(13, 6);
    expect(host.appliedHour).toBe(pushed[0]);
  });
});

describe("the empty game as the page's shell is handed it", () => {
  it("holds the game, its own of the page, and the version its two ends must share", () => {
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    expect(PORTASHTON_PAGE.side).toBe(createPortAshtonPage);
    expect(PORTASHTON_PAGE.protocol).toBe(WALK.protocolVersion);
    // The name is the shell's to keep; the game says only where, and what a made one starts with.
    // (the storage prefix keeps the former name "capesorrow" on purpose: saved settings are stored under it)
    expect({ key: `${PORTASHTON_PAGE.identity.storage}.playerName`, prefix: PORTASHTON_PAGE.identity.player }).toEqual({ key: "capesorrow.playerName", prefix: "Detective" });
    expect(code("page.ts")).not.toMatch(/sanitiseName|loadName|rename/);
    // The tier check measures the engine's renderer on the yard with nobody in it.
    const forest = createForest(20261121);
    const empty = PORTASHTON_PAGE.probeState(parseLevel(EMPTY_GAME.level), 20261121, forest);
    expect([empty.tick, empty.players.size, empty.rngSeed]).toEqual([0, 0, 20261121]);
    expect(code("page.ts")).not.toMatch(/pageProbe|Promise\.resolve\(null\)/);
    // No scene is staged: a scene's address is answered with nothing to let go.
    expect(typeof PORTASHTON_PAGE.scene({ canvas: undefined as never, container: undefined as never, tier: "low" }, { t: null, step: null }, "intro").dispose).toBe("function");
  });

  it("plays the opening from Play, carrying the title film's frame into the session", () => {
    const page = code("page.ts");
    for (const line of [
      "    played() {\n\n      startOpening(!cold.played());\n    },",
      // Play's start and Resume's are one: the sound inside the press (none for the cold open, whose session has its own bus), and the title film's frame handed to the opening.
      "  function startOpening(sound: boolean): void {\n\n\n    if (sound) playSound.pressed(readMuted(pageStorage()), PORTASHTON_LOOK.weather!);\n    else playSound.drop();\n    const from = titleLoop?.handOver() ?? null;\n    opening?.end();\n    opening = makeOpening();\n    handed = false;\n    opening.play(from);\n  }",
      "carriesToGame: () => opening !== null && opening.live() && !handed,",
      "keepOpening: () => undefined,",
      "    openingFor() {\n      const handOff = cold.opening();\n      if (handOff !== null) opening?.end();\n      if (handOff !== null) return handOff;\n      if (opening !== null && opening.live() && !handed) {\n        handed = true;\n        return opening;\n      }\n      opening?.end();\n      const fresh = makeOpening();\n      opening = fresh;\n      handed = true;\n      fresh.play(null, false);\n      return fresh;\n    },",
      "muteChanged: () => playSound.muted(readMuted(pageStorage())),",
    ]) {
      expect(page, line).toContain(line);
    }
  });

  it("turns the load's footage alone: the turn begins with each opening and ends with it, and the title page's film is never given to it", () => {
    const page = code("page.ts");
    expect(page).toContain("    filmTurn.begin();\n    const made = createOpening(document.body, {");
    expect(page).toContain("        opening = null;\n        filmTurn.end();");
    expect(page.match(/filmTurn\.(begin|end|add)/g)?.length).toBe(2);
  });

  it("leaves a visitor turned away to the engine's page, under its own name, over no still and with the credits the Credits screen shows", () => {
    expect(PORTASHTON_PAGE.identity.title).toBe("There’s something haunting Port Ashford");
    expect(PORTASHTON_PAGE.away.still()).toBeNull();
    expect(PORTASHTON_PAGE.away.credits()).toEqual(creditsEntries());
    const page = code("page.ts");
    expect(page).toContain("    turnedAway() {\n      cold.left();\n      landing = null;\n      playSound.drop();\n      titleLoop?.stop();\n      opening?.end();\n      opening = null;\n      footage?.stop();\n      footage = null;\n      resuming = false;\n    },");
    expect(page).not.toMatch(/\bh\.(renderToken|running|game|paused|roster|shownPage|mute|veil|signals)\b/);
    expect(page).not.toContain("replaceChildren");
    expect(page).not.toMatch(/empty-away|cannot draw the world/);
    // The page it is shown reads as that game's, and nothing of another's.
    const view = turnedAwayModel({ title: PORTASHTON_PAGE.identity.title, name: PORTASHTON_PAGE.identity.name, reason: "no-webgpu", short: null, desktop: false, device: "mac", host: "other", userAgent: "", renderer: null, latest: null });
    expect([view.title, view.headline, view.browsers?.intro]).toEqual(["There’s something haunting Port Ashford", "This browser cannot run Port Ashford.", "Port Ashford runs in:"]);
    expect(JSON.stringify(view)).not.toMatch(/Day Hike|hike/i);
  });

  it("is started by an entry that registers the shipped files and the terrain first", () => {
    expect(code("main.ts").trim()).toBe(
      ['import "./assets.js";', 'import "./terrain.js";', 'import { startShell } from "@csarkosh/engine/shell";', 'import { forgetFormerPaths } from "./formerPath.js";', 'import { PORTASHTON_PAGE } from "./page.js";', 'import { startLanguage, useLanguage } from "./i18n/load.js";', 'import { renderLanguageChoice } from "./i18n/settingsWords.js";', 'import { tr } from "./i18n/tr.js";', 'import { setSettingsExtra, setWords } from "@csarkosh/engine/game/words";', "", "await useLanguage(startLanguage());", "", "setWords(tr);", "setSettingsExtra(renderLanguageChoice);", "", "startShell(PORTASHTON_PAGE);", "void forgetFormerPaths({ origin: location.origin, caches: globalThis.caches, workers: navigator.serviceWorker });"].join("\n"),
    );
    // The worker registers the terrain for itself, before it serves the world's work.
    expect(code("world.worker.ts").trim().startsWith('import "./terrain.js";')).toBe(true);
  });
});

describe("the empty game's folder", () => {
  it("reaches the engine by the package's name alone, and nothing of another game", () => {
    const files = readdirSync(SRC).filter((name) => name.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(8);
    const outside = new Set<string>();
    let seen = 0;
    for (const name of files) {
      // Every module a file names: a bare import, an import or export from, and a worker's entry.
      const specs = [
        ...[...code(name).matchAll(/^import\s+["']([^"']+)["'];/gm)].map((m) => m[1] as string),
        ...[...code(name).matchAll(/\bfrom\s+["']([^"']+)["']/g)].map((m) => m[1] as string),
        ...[...code(name).matchAll(/new URL\(\s*["']([^"']+)["']/g)].map((m) => m[1] as string),
      ];
      seen += specs.length;
      for (const spec of specs) {
        const own = spec.startsWith("./") || spec.startsWith("../levels/");
        if (!own && !spec.startsWith("@csarkosh/engine/")) outside.add(`${name}: ${spec}`);
      }
    }
    expect(seen).toBeGreaterThan(40);
    // No reach outside: the engine's shipped files stand in the engine, which the package's name reaches.
    expect([...outside]).toEqual([]);
    expect(code("assets.ts")).toContain('import { ENGINE_ASSETS } from "@csarkosh/engine/game/engineAssets";');
    // The game's own textures stand in its own `assets/` folder, which `assets.ts` globs; nothing else is reached by a path.
    expect(code("assets.ts")).not.toMatch(/["']\.\.\/(?!assets\/)/);
    // Nothing of Day Hike's own is asked for: no ranger, no car, no sign, no voice, no film. The engine's catalog is
    // what is registered, so its ids are what is held to that.
    const catalog = engineCatalog as Record<string, { id: string }[]>;
    const ids = Object.values(catalog).flatMap((entries) => entries.map((entry) => entry.id));
    expect(ids.length).toBeGreaterThan(80);
    expect(ids.filter((id) => /ranger|hollow|intro|summit|trailhead|sign\.|voice|video|board/.test(id))).toEqual([]);
    expect(code("assets.ts")).not.toMatch(/ranger|hollow|intro|summit|trailhead|sign\.|voice|video|board/);
  });
});
