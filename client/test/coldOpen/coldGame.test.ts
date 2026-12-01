import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { EMPTY_GAME, WALK_SIDE } from "../../src/game.js";
import { COLD_TOWN, coldOpenGame } from "../../src/game/coldOpen/coldGame.js";
import { createColdOpenSide } from "../../src/game/coldOpen/coldSide.js";
import { COLD_RULES, COLD_WALK, coldStart, createColdWorld } from "../../src/game/coldOpen/coldWorld.js";
import { PLACEHOLDER_CATCH_AFTER_S } from "../../src/game/coldOpen/coldCatch.js";
import { answerColdOpen } from "../../src/game/coldOpen/coldOpenCommand.js";
import { HAND_SWITCH } from "../../src/game/hand/handSwitch.js";
import { WATCH_SEEN } from "../../src/game/hand/watchSeen.js";
import { WALK } from "../../src/net.js";
import { INTERACT_BIT, LAMP_BIT } from "../../src/sim/car/tuning.js";
import { newRide } from "../../src/sim/car/rules.js";
import { arriveOut, newInside, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/titleLook.js";
import { townStart } from "../../src/sim/town/start.js";
import { worldFor } from "../townWorld/world.js";

/** The cold-open game's settings: its look, its start, its empty streets, its world with no car and no doors, and its side with the detective's keys off. */

const SEED = 20261121;
const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const code = (name: string): string => readFileSync(SRC + name, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const hooks = () => ({ catchBegun: vi.fn(), end: vi.fn(), party: vi.fn(() => false) });
const bar = (): InsideRoom => roomOf(SEED, 1) as InsideRoom;

describe("the cold-open game", () => {
  it("is the empty game in the title's look at 18:00 in rain, its town in the title's windows with no people", () => {
    const game = coldOpenGame(hooks());
    expect(game.look).toBe(TITLE_LOOK);
    expect(TITLE_LOOK.hour).toBe(18);
    expect(TITLE_LOOK.weather.rain).toBeGreaterThan(0);
    expect(COLD_TOWN).toEqual({ windowLight: TITLE_WINDOWS, look: TITLE_LOOK, people: false });
    expect(code("game/coldOpen/coldGame.ts")).toContain("renderer: walkRenderer(townPartsWith(COLD_TOWN)),");
    // The town's part makes no people, outside or in the rooms, and no walkers, when asked for none; play's asks for them as before.
    expect(code("game/town/townParts.ts")).toContain("if (opts.people !== false) {");
    expect(code("game.ts")).toContain("renderer: walkRenderer(townParts),");
    // The rest is the empty game's: the level, the modes, the actions, the HUD and the sound.
    for (const key of ["level", "modes", "actions", "hud", "audio", "weatherIsOwn"] as const) expect(game[key]).toBe(EMPTY_GAME[key]);
  });

  it("starts at the bar's door, with the renderer's first build there", () => {
    const game = coldOpenGame(hooks());
    const start = game.startOf(SEED)!;
    const door = arriveOut(bar());
    expect(Math.hypot(start.x - door.x, start.z - door.z)).toBeLessThan(0.01);
    expect(start).toEqual(coldStart(SEED));
    // Not the detective's start at the municipal building.
    const office = townStart(SEED);
    expect(Math.hypot(start.x - office.x, start.z - office.z)).toBeGreaterThan(1);
  }, timeLimit(60_000));

  it("faces along the bar's street, up it (the way the ground climbs)", () => {
    const start = coldStart(SEED);
    const fx = Math.sin(start.yaw);
    const fz = Math.cos(start.yaw);
    const r = bar();
    // Along the front wall, not into it or out across the street.
    expect(Math.abs(fx * r.nx + fz * r.nz)).toBeLessThan(1e-6);
    const world = worldFor(SEED);
    const ground = world.ground!;
    const ahead = ground.heightAt(start.x + fx * 40, start.z + fz * 40);
    const behind = ground.heightAt(start.x - fx * 40, start.z - fz * 40);
    expect(ahead).toBeGreaterThanOrEqual(behind);
  }, timeLimit(120_000));

  it("plays its own wire: the walk's, with its own spawn and no presses", () => {
    expect(COLD_WALK.protocolVersion).toBe(WALK.protocolVersion);
    expect(COLD_WALK.rules).toBe(COLD_RULES);
    for (const key of ["move", "constrain", "held", "newPlayer", "hostStep", "floatsInWater"] as const) expect(COLD_RULES[key]).toBe(WALK.rules[key]);
    expect(COLD_RULES.spawn).not.toBe(WALK.rules.spawn);
    expect(code("game/coldOpen/coldGame.ts")).toMatch(/createHostSession\(COLD_WALK, createColdWorld\(/);
    expect(code("game/coldOpen/coldGame.ts")).toMatch(/createClientSession\(COLD_WALK, createColdWorld\(/);
  });
});

describe("the cold-open world", () => {
  it("has no car, spawns the walker at the bar's door, and opens no door to a press", () => {
    const base = worldFor(SEED);
    const world = createColdWorld(base.forest, true);
    expect(world.state.cars).toEqual([]);
    // The play world made for the same seed still has its car.
    expect(base.state.cars.length).toBe(1);
    const at = COLD_RULES.spawn(world);
    const door = arriveOut(bar());
    expect(Math.hypot(at.pos.x - door.x, at.pos.z - door.z)).toBeLessThan(12);
    expect(at.yaw).toBeCloseTo(coldStart(SEED).yaw, 9);
    const p = addPlayer(world, COLD_RULES) as Walker;
    expect(Math.hypot(p.pos.x - at.pos.x, p.pos.z - at.pos.z)).toBeLessThan(1e-9);
    // A press at the bar's street door, which would take the detective in.
    p.pos = { x: door.x, y: bar().streetY + PLAYER_HALF.y, z: door.z };
    const before = JSON.stringify({ ride: p.ride, inside: p.inside });
    expect(COLD_WALK.pressed(world, p, INTERACT_BIT | LAMP_BIT)).toBeNull();
    expect(JSON.stringify({ ride: p.ride, inside: p.inside })).toBe(before);
  }, timeLimit(120_000));
});

/** A host of the session's half: what the cold side reads and calls, written down. */
function fakeHost(engaged = true) {
  const calls: { name: string; args: unknown[] }[] = [];
  const rec = (name: string) => (...args: unknown[]) => void calls.push({ name, args });
  const host = {
    base: { hour: 18, weather: TITLE_LOOK.weather },
    appliedHour: 18,
    appliedWeather: TITLE_LOOK.weather,
    debugOn: false,
    renderer: { setView: rec("setView") },
    hud: { setPrompt: rec("setPrompt"), setMap: rec("setMap"), setLampKind: rec("setLampKind"), setSpeech: rec("setSpeech"), setHeard: rec("setHeard"), setDark: rec("setDark"), flash: rec("flash") },
    input: { engaged, setSuppressed: rec("setSuppressed") },
    ambient: { thud: rec("thud"), car: rec("car"), indoor: rec("indoor"), setHush: rec("setHush") },
  };
  return { host, calls, named: (name: string) => calls.filter((c) => c.name === name) };
}

const state = (tick: number, players: Map<number, Walker> = new Map()): WalkState => ({ tick, players, nextEntityId: 1, rngSeed: 1, cars: [] });
const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), inside: newInside() });

describe("the console's coldopen in a session", () => {
  afterEach(() => answerColdOpen(null));

  it("is answered only once the session has had a frame: an address that carries it is not played again at every start", () => {
    const asked = vi.fn(() => null);
    answerColdOpen(asked);
    const { host } = fakeHost();
    for (const side of [EMPTY_GAME.side(host as never), coldOpenGame(hooks()).side(host as never)]) {
      asked.mockClear();
      // As the session starts, an address's view entries are applied before any frame.
      expect(side.applyOwnView("coldopen", [])).toBe(true);
      expect(asked).not.toHaveBeenCalled();
      side.beforeSync(undefined as never, state(0), 0, 0);
      expect(side.applyOwnView("coldopen", [])).toBe(true);
      expect(asked).toHaveBeenCalledTimes(1);
      side.dispose();
    }
  });
});

describe("the cold-open side", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("holds the hour: the day's clock never pushes a later one", () => {
    const { host, named } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    side.atRest();
    for (const tick of [0, 30, 7200, 72000]) side.beforeSync(undefined as never, state(tick), 0, 0);
    expect(named("setView")).toEqual([]);
  });

  it("listens for none of the detective's keys, and puts the hand and the watch down", () => {
    const listeners: string[] = [];
    vi.stubGlobal("window", { addEventListener: (type: string) => listeners.push(type), removeEventListener: () => undefined });
    HAND_SWITCH.on = true;
    HAND_SWITCH.forced = true;
    WATCH_SEEN.on = true;
    const { host } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    side.atRest();
    expect(listeners).toEqual([]);
    expect([HAND_SWITCH.on, HAND_SWITCH.forced, WATCH_SEEN.on]).toEqual([false, false, false]);
    expect(side.lampOn(walker())).toBe(false);
    side.dispose();
  });

  it("shows no map, no line, no lamp, no captions and no caption of a room", () => {
    const { host, named } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    side.atRest();
    side.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
    for (const name of ["setMap", "setPrompt", "setLampKind", "setHeard"]) {
      expect(named(name).length, name).toBeGreaterThan(0);
      for (const c of named(name)) expect(c.args[0], name).toBeNull();
    }
    for (const c of named("setSpeech")) expect(c.args[0]).toEqual([]);
    // Nothing of a room's murmur or of a car's voice is fed to the sound.
    expect(named("indoor")).toEqual([]);
    expect(named("car")).toEqual([]);
  });

  it("lets no press through: the interact and lamp bits are taken out of every command", () => {
    const { host } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    const sample: InputCommand = { seq: 4, moveX: 1, moveZ: -1, yaw: 0.2, pitch: 0.1, buttons: INTERACT_BIT | LAMP_BIT | 1024 };
    const out = side.command(sample, walker(), undefined as never);
    expect(out.buttons & (INTERACT_BIT | LAMP_BIT)).toBe(0);
    expect(out.buttons & 1024).toBe(1024);
    expect([out.moveX, out.moveZ, out.yaw, out.pitch, out.seq]).toEqual([1, -1, 0.2, 0.1, 4]);
  });

  it("answers none of the detective's console words", () => {
    const { host } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    for (const name of ["hand", "watch", "map", "goin", "carhome", "anything"]) expect(side.applyOwnView(name, []), name).toBe(false);
    expect(Object.keys(side).sort()).toEqual(Object.keys(WALK_SIDE).sort());
  });

  it("begins the catch after the placeholder's minute of play: the flag written first, the player held, the screen black, then the end", () => {
    vi.useFakeTimers();
    try {
      const h = hooks();
      const order: string[] = [];
      h.catchBegun.mockImplementation(() => order.push("seen"));
      h.end.mockImplementation(() => order.push("end"));
      const { host, named } = fakeHost();
      const side = createColdOpenSide(host as never, WALK_SIDE, h);
      const players = new Map([[1, walker()]]);
      side.atRest();
      const frames = Math.round((PLACEHOLDER_CATCH_AFTER_S - 1) * 60);
      for (let i = 0; i < frames; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      expect(h.catchBegun).not.toHaveBeenCalled();
      expect(side.holdsFrame()).toBe(false);
      for (let i = 0; i < 120; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      expect(order).toEqual(["seen"]);
      expect(named("setSuppressed").map((c) => c.args[0])).toEqual([true]);
      expect(named("thud").length).toBe(1);
      side.afterSync(undefined as never, state(1, players), 1, walker(), null);
      expect(named("setDark").map((c) => c.args[0])).toContain(true);
      // A renderer is not swapped under the black.
      expect(side.holdsFrame()).toBe(true);
      vi.advanceTimersByTime(999);
      expect(h.end).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(order).toEqual(["seen", "end"]);
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts no time while paused, and none before the first frame with a player", () => {
    const h = hooks();
    const { host } = fakeHost(false);
    const side = createColdOpenSide(host as never, WALK_SIDE, h);
    for (let i = 0; i < 120 * 60; i++) side.beforeSync(undefined as never, state(i, new Map([[1, walker()]])), 1, 1 / 60);
    expect(h.catchBegun).not.toHaveBeenCalled();
    const playing = fakeHost(true);
    const alone = createColdOpenSide(playing.host as never, WALK_SIDE, h);
    for (let i = 0; i < 120 * 60; i++) alone.beforeSync(undefined as never, state(i), 1, 1 / 60);
    expect(h.catchBegun).not.toHaveBeenCalled();
  });

  it("ends the scene, with no catch and no flag, on the first frame a party is there", () => {
    const h = hooks();
    const { host, named } = fakeHost();
    const side = createColdOpenSide(host as never, WALK_SIDE, h);
    const players = new Map([[1, walker()]]);
    side.atRest();
    for (let i = 0; i < 30; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
    expect(h.end).not.toHaveBeenCalled();
    h.party.mockImplementation(() => true);
    side.beforeSync(undefined as never, state(31, players), 1, 1 / 60);
    side.beforeSync(undefined as never, state(32, players), 1, 1 / 60);
    expect(h.end).toHaveBeenCalledTimes(1);
    expect(h.catchBegun).not.toHaveBeenCalled();
    expect(named("thud")).toEqual([]);
    // Nor does the placeholder's catch begin after it.
    for (let i = 0; i < 120 * 60; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
    expect(h.catchBegun).not.toHaveBeenCalled();
  });

  it("is a session no other game makes: play's side and play's renderer have none of it", () => {
    expect(code("game.ts")).not.toContain("coldOpen/coldGame");
    expect(code("game.ts")).not.toContain("coldOpen/coldSide");
  });
});
