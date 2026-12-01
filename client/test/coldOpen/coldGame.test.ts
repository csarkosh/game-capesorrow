import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF, SPRINT_SPEED, TICK_DT, WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { EMPTY_GAME, WALK_SIDE } from "../../src/game.js";
import { COLD_TOWN, coldOpenGame } from "../../src/game/coldOpen/coldGame.js";
import { SPRINT_BUTTON, createColdOpenSide, pacedCommand } from "../../src/game/coldOpen/coldSide.js";
import { COLD_RULES, COLD_WALK, coldStart, createColdWorld } from "../../src/game/coldOpen/coldWorld.js";
import { CATCH_BLACK_MS, CATCH_STRIKE_MS } from "../../src/game/coldOpen/coldCatch.js";
import type { ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { COLD_PACES, COLD_PACE_DEFAULT, type Beat, type ColdPace, type Director, type DirectorInput } from "../../src/game/coldOpen/director.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { COLD_DEBUG_DEV_ONLY, COLD_OPEN_NOT_PLAYING, coldPaceLine } from "../../src/game/words.js";
import { COLD_PACE_NAMES, COLD_PACE_SPEC, answerColdOpen } from "../../src/game/coldOpen/coldOpenCommand.js";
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
    expect(code("game/coldOpen/coldGame.ts")).toContain("renderer: walkRenderer(creaturePartsWith(townPartsWith(COLD_TOWN), stage)),");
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

  it("faces along the way home: the route from the bar's door to the porch light", () => {
    const home = homeFor(SEED)!;
    expect(home).not.toBeNull();
    expect(coldStart(SEED)).toEqual(home.start);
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
    seed: SEED,
    canvas: { clientWidth: 1280, clientHeight: 720 },
    renderer: { setView: rec("setView"), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
    hud: { setPrompt: rec("setPrompt"), setMap: rec("setMap"), setLampKind: rec("setLampKind"), setSpeech: rec("setSpeech"), setHeard: rec("setHeard"), setDark: rec("setDark"), flash: rec("flash") },
    input: { engaged, setSuppressed: rec("setSuppressed") },
    ambient: { thud: rec("thud"), car: rec("car"), indoor: rec("indoor"), setHush: rec("setHush"), prepareMotif: rec("prepareMotif"), motif: rec("motif"), cutMotif: rec("cutMotif") },
  };
  return { host, calls, named: (name: string) => calls.filter((c) => c.name === name) };
}

/** A director that brings the beats it is given at the frames asked, and writes down what it was handed. */
function scripted(at: Record<number, Beat[]> = {}) {
  const inputs: DirectorInput[] = [];
  let frame = 0;
  const director: Director = {
    stage: { creature: null, card: null, eye: { x: 0, y: 0, z: 0 } },
    step: (input) => {
      inputs.push({ ...input });
      return at[frame++] ?? [];
    },
    state: () => ({ phase: "walk", played: 0, appearances: 0, rung: null, distance: null, seen: false, sighted: false, unseenFor: 0, moved: 0, trigger: null, lullFor: 0, creature: null, card: 0, ahead: "facing", lastSeen: null, due: null, lookout: null, cardBehind: null }),
    force: () => "The omen, now.",
  };
  const heard: ColdBeat[] = [];
  return { director, inputs, heard, scene: { director: () => director, listeners: [(b: ColdBeat) => void heard.push(b)] } };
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

  it("steps its director once a frame, after the sync, with the player and the eye; time counts only while the controls are engaged", () => {
    for (const engaged of [true, false]) {
      const { host } = fakeHost(engaged);
      const s = scripted();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
      const me = { ...walker(), pos: { x: 12, y: 1, z: -4 }, yaw: 0.7 };
      const players = new Map([[1, me]]);
      // Before the first frame with a player, nothing is stepped.
      side.beforeSync(undefined as never, state(0), 1, 1 / 60);
      side.afterSync(undefined as never, state(0), 1, undefined, null);
      expect(s.inputs).toEqual([]);
      side.beforeSync(undefined as never, state(1, players), 1, 1 / 60);
      side.afterSync(undefined as never, state(1, players), 1, me, null);
      expect(s.inputs).toHaveLength(1);
      expect(s.inputs[0]).toMatchObject({ dt: 1 / 60, playing: engaged, x: 12, z: -4, yaw: 0.7 });
      expect(s.inputs[0]!.view.eye).toEqual({ x: 0, y: 1.6, z: 0 });
      side.dispose();
    }
  });

  it("hands the director no more than a tenth of a second for a frame, however long the stall before it", () => {
    const { host } = fakeHost();
    const s = scripted();
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
    const players = new Map([[1, walker()]]);
    for (const dt of [1 / 60, 2.5, 0.1, 0.25]) {
      side.beforeSync(undefined as never, state(1, players), 1, dt);
      side.afterSync(undefined as never, state(1, players), 1, walker(), null);
    }
    expect(s.inputs.map((i) => i.dt)).toEqual([1 / 60, 0.1, 0.1, 0.1]);
    side.dispose();
  });

  it("tells the director where home is: the porch light the walk heads to", () => {
    expect(code("game/coldOpen/coldGame.ts")).toMatch(/createDirector\(directorTown\(host\.seed, walkGround\(host\.seed\)\), DIRECTOR, stage, homeFor\(host\.seed\)\?\.porch \?\? null\)/);
  });

  it("hands every beat to the scene's listeners, and on the director's catch: the flag first, the player held, then on the sting black and its sound, then the end", () => {
    vi.useFakeTimers();
    try {
      const h = hooks();
      const order: string[] = [];
      h.catchBegun.mockImplementation(() => order.push("seen"));
      h.end.mockImplementation(() => order.push("end"));
      const { host, named } = fakeHost();
      const s = scripted({ 1: [{ kind: "omen", x: 1, z: 2 }], 3: [{ kind: "lull" }], 5: [{ kind: "catch", why: "turned", x: 5, z: 6 }] });
      const side = createColdOpenSide(host as never, WALK_SIDE, h, s.scene);
      const players = new Map([[1, walker()]]);
      side.atRest();
      const frame = (i: number): void => {
        side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
        side.afterSync(undefined as never, state(i, players), 1, walker(), null);
      };
      for (let i = 0; i < 5; i++) frame(i);
      expect(s.heard.map((b) => b.kind)).toEqual(["omen", "lull"]);
      expect(h.catchBegun).not.toHaveBeenCalled();
      expect(side.holdsFrame()).toBe(false);
      frame(5);
      expect(s.heard.map((b) => b.kind)).toEqual(["omen", "lull", "catch"]);
      expect(order).toEqual(["seen"]);
      expect(named("setSuppressed").map((c) => c.args[0])).toEqual([true]);
      // A renderer is not swapped under it, and the director is stepped no more.
      expect(side.holdsFrame()).toBe(true);
      frame(6);
      expect(s.inputs).toHaveLength(6);
      expect(named("setDark").map((c) => c.args[0])).not.toContain(true);
      expect(named("thud")).toEqual([]);
      // The motif's strike, then the sting: black, its sound, and the sting's beat.
      vi.advanceTimersByTime(CATCH_STRIKE_MS);
      frame(7);
      expect(named("setDark").map((c) => c.args[0])).toContain(true);
      expect(named("thud").length).toBe(1);
      expect(s.heard.map((b) => b.kind)).toEqual(["omen", "lull", "catch", "sting"]);
      vi.advanceTimersByTime(CATCH_BLACK_MS - 1);
      expect(h.end).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(order).toEqual(["seen", "end"]);
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders the motif's variants while the scene loads, one a frame, before any frame is played", () => {
    const { host, named } = fakeHost(false);
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
    for (let i = 0; i < 7; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60);
    expect(named("prepareMotif").map((c) => c.args[0])).toEqual(["omen", "a0", "a1", "a2", "a3", "a4", "catch"]);
  });

  it("answers coldstate and coldnext in a development build or under ?cmd=debug, once it has had a frame", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const { host, named } = fakeHost();
      const s = scripted();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
      // From the address, before any frame: nothing.
      expect(side.applyOwnView("coldnext", [])).toBe(true);
      expect(named("flash")).toEqual([]);
      side.beforeSync(undefined as never, state(1, new Map([[1, walker()]])), 1, 1 / 60);
      side.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
      // Tests run as a development build.
      expect(import.meta.env.DEV).toBe(true);
      expect(side.applyOwnView("coldstate", [])).toBe(true);
      expect(String(named("flash").at(-1)!.args[0])).toMatch(/^walk at 0\.0 s, 0\/5 appearances/);
      expect(info).toHaveBeenCalledTimes(1);
      expect(side.applyOwnView("coldnext", [])).toBe(true);
      expect(named("flash").at(-1)!.args[0]).toBe("The omen, now.");
      // Any other word is the base side's.
      expect(side.applyOwnView("hand", [])).toBe(false);
    } finally {
      info.mockRestore();
    }
  });

  it("puts __portAshtonCold up while its session runs, in a development build or under ?cmd=debug, and draws nothing with it", () => {
    const g = globalThis as { __portAshtonCold?: { state(): Record<string, unknown> | null; next(): string } };
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const { host, named } = fakeHost();
      const s = scripted();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
      const hook = g.__portAshtonCold!;
      expect(hook).toBeDefined();
      expect(hook.state()).toBeNull();
      const me = { ...walker(), pos: { x: 12, y: 1, z: -4 }, yaw: 0.7 };
      side.beforeSync(undefined as never, state(1, new Map([[1, me]])), 1, 1 / 60);
      side.afterSync(undefined as never, state(1, new Map([[1, me]])), 1, me, null);
      expect(hook.state()).toMatchObject({ phase: "walk", played: 0, player: { x: 12, y: 1, z: -4, yaw: 0.7 }, eye: { x: 0, y: 1.6, z: 0 } });
      expect(hook.state()!.home).toEqual(homeFor(SEED)!.porch);
      expect(hook.next()).toBe("The omen, now.");
      // Nothing on the screen, nothing in the console.
      expect(named("flash")).toEqual([]);
      expect(info).not.toHaveBeenCalled();
      side.dispose();
      expect(g.__portAshtonCold).toBeUndefined();
    } finally {
      info.mockRestore();
    }
    // A public build without ?cmd=debug has none; with it, it has one.
    vi.stubEnv("DEV", false);
    try {
      for (const debugOn of [false, true]) {
        const { host } = fakeHost();
        host.debugOn = debugOn;
        const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
        expect(g.__portAshtonCold !== undefined, `debug ${debugOn}`).toBe(debugOn);
        side.dispose();
        expect(g.__portAshtonCold).toBeUndefined();
      }
    } finally {
      vi.unstubAllEnvs();
    }
    // Play's side puts none up.
    const { host } = fakeHost();
    const play = EMPTY_GAME.side(host as never);
    expect(g.__portAshtonCold).toBeUndefined();
    play.dispose();
  }, timeLimit(120_000));

  it("says outside the opening that it is not playing; in a public build without ?cmd=debug, that the words are not for it", () => {
    vi.stubEnv("DEV", false);
    try {
      const { host, named } = fakeHost();
      const cold = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
      cold.beforeSync(undefined as never, state(1), 1, 1 / 60);
      expect(cold.applyOwnView("coldstate", [])).toBe(true);
      expect(named("flash").at(-1)!.args[0]).toBe(COLD_DEBUG_DEV_ONLY);
    } finally {
      vi.unstubAllEnvs();
    }
    const { host, named } = fakeHost();
    const play = EMPTY_GAME.side(host as never);
    play.beforeSync(undefined as never, state(1), 1, 1 / 60);
    expect(play.applyOwnView("coldnext", [])).toBe(true);
    expect(named("flash").at(-1)!.args[0]).toBe(COLD_OPEN_NOT_PLAYING);
    play.dispose();
  });

  it("ends the scene, with no catch and no flag, on the first frame a party is there", () => {
    const h = hooks();
    const { host, named } = fakeHost();
    const s = scripted({ 200: [{ kind: "catch", why: "waited", x: 0, z: 0 }] });
    const side = createColdOpenSide(host as never, WALK_SIDE, h, s.scene);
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
    // Nor does the director run after it, or its catch begin.
    for (let i = 0; i < 300; i++) {
      side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      side.afterSync(undefined as never, state(i, players), 1, walker(), null);
    }
    expect(s.inputs).toEqual([]);
    expect(h.catchBegun).not.toHaveBeenCalled();
  });

  it("is a session no other game makes: play's side and play's renderer have none of it", () => {
    expect(code("game.ts")).not.toContain("coldOpen/coldGame");
    expect(code("game.ts")).not.toContain("coldOpen/coldSide");
  });
});

describe("the opening's pace", () => {
  afterEach(() => vi.unstubAllEnvs());

  /** A walker of the cold open's own world at its spawn, stepped by the scene's own rules with what the cold side makes of `sample`. */
  function speedOf(side: ReturnType<typeof createColdOpenSide>, sample: Omit<InputCommand, "seq" | "yaw" | "pitch">): number {
    const world = createColdWorld(worldFor(SEED).forest, true);
    const p = addPlayer(world, COLD_RULES) as Walker;
    const yaw = p.yaw;
    // Down onto the ground, then three seconds of the command, its speed the last tick's.
    for (let i = 0; i < Math.round(1 / TICK_DT); i++) tickPlayers(world, new Map(), COLD_RULES);
    for (let i = 0; i < Math.round(3 / TICK_DT); i++) {
      const cmd = side.command({ ...sample, seq: i + 1, yaw, pitch: 0 }, p, world);
      tickPlayers(world, new Map([[p.id, cmd]]), COLD_RULES);
    }
    return Math.hypot(p.vel.x, p.vel.z);
  }

  it("has two paces in one record: play's own (the engine's walk and sprint) and a slow one (a walk of 1.8 m/s, Shift a run at play's walk)", () => {
    expect(Object.keys(COLD_PACES)).toEqual([...COLD_PACE_NAMES]);
    expect(COLD_PACES.play).toEqual({ walk: WALK_SPEED, run: SPRINT_SPEED });
    expect(COLD_PACES.slow).toEqual({ walk: 1.8, run: WALK_SPEED });
    expect(COLD_PACE_DEFAULT).toBe("play");
  });

  it("moves the scene's own walker at each pace's speeds, walking and running, straight and on the diagonal", () => {
    for (const pace of COLD_PACE_NAMES) {
      const { host } = fakeHost();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
      expect(side.applyOwnView("coldpace", [pace])).toBe(true);
      const want = COLD_PACES[pace];
      expect(speedOf(side, { moveX: 0, moveZ: 1, buttons: 0 }), `${pace} walk`).toBeCloseTo(want.walk, 1);
      expect(speedOf(side, { moveX: 0, moveZ: 1, buttons: SPRINT_BUTTON }), `${pace} run`).toBeCloseTo(want.run, 1);
      // On the diagonal (W and D) the axes' length is held to one before they are scaled, so the wish is the pace's walk there too.
      const diagonal = side.command({ seq: 1, moveX: 1, moveZ: 1, yaw: 0, pitch: 0, buttons: 0 }, walker(), undefined as never);
      expect(Math.min(1, Math.hypot(diagonal.moveX, diagonal.moveZ)) * WALK_SPEED, `${pace} walk, diagonal`).toBeCloseTo(want.walk, 9);
      side.dispose();
    }
  }, timeLimit(120_000));

  it("is play's by default, which leaves every command as it was", () => {
    const { host } = fakeHost();
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
    const sample: InputCommand = { seq: 3, moveX: 0.4, moveZ: 1, yaw: 0.3, pitch: 0, buttons: SPRINT_BUTTON };
    expect(side.command(sample, walker(), undefined as never)).toEqual(sample);
    expect(pacedCommand(sample, "play")).toBe(sample);
    expect((globalThis as { __portAshtonCold?: { pace(): ColdPace } }).__portAshtonCold!.pace()).toBe("play");
    side.dispose();
  });

  it("is set by coldpace in a development build or under ?cmd=debug, from the address before any frame too; outside that rule it stays play's", () => {
    const run = (sideOf: () => ReturnType<typeof createColdOpenSide>): number => sideOf().command({ seq: 1, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0 }, walker(), undefined as never).moveZ;
    // A development build: from the address (no frame yet), and typed once framed, with its line.
    const { host, named } = fakeHost();
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
    expect(side.applyOwnView("coldpace", ["slow"])).toBe(true);
    expect(run(() => side)).toBeCloseTo(1.8 / WALK_SPEED, 9);
    expect(named("flash")).toEqual([]);
    side.beforeSync(undefined as never, state(1), 1, 1 / 60);
    side.applyOwnView("coldpace", ["play"]);
    expect(run(() => side)).toBe(1);
    expect(named("flash").at(-1)!.args[0]).toBe(coldPaceLine("play"));
    side.dispose();
    // A public build: only with ?cmd=debug.
    vi.stubEnv("DEV", false);
    for (const debugOn of [false, true]) {
      const { host: h, named: n } = fakeHost();
      h.debugOn = debugOn;
      const s = createColdOpenSide(h as never, WALK_SIDE, hooks(), scripted().scene);
      s.applyOwnView("coldpace", ["slow"]);
      expect(run(() => s), `debug ${debugOn}`).toBeCloseTo(debugOn ? 1.8 / WALK_SPEED : 1, 9);
      s.beforeSync(undefined as never, state(1), 1, 1 / 60);
      s.applyOwnView("coldpace", ["slow"]);
      expect(n("flash").at(-1)!.args[0]).toBe(debugOn ? coldPaceLine("slow") : COLD_DEBUG_DEV_ONLY);
      s.dispose();
    }
  });

  it("is a view word with one argument, slow or play, left out of the address at play's", () => {
    expect(COLD_PACE_SPEC).toMatchObject({ name: "coldpace", kind: "view", defaultValue: "play" });
    expect(COLD_PACE_SPEC.validate(["slow"])).toBeNull();
    expect(COLD_PACE_SPEC.validate(["play"])).toBeNull();
    for (const bad of [[], ["fast"], ["slow", "play"]]) expect(COLD_PACE_SPEC.validate(bad)).not.toBeNull();
    expect(COLD_PACE_SPEC.scriptValue?.(["slow"])).toBe("slow");
    expect(code("game.ts")).toContain("COLD_PACE_SPEC");
  });

  it("is read and set by the measuring hook, and told in its state", () => {
    const g = globalThis as { __portAshtonCold?: { pace(next?: string): string; state(): Record<string, unknown> | null } };
    const { host } = fakeHost();
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
    expect(g.__portAshtonCold!.pace()).toBe("play");
    expect(g.__portAshtonCold!.pace("slow")).toBe("slow");
    expect(g.__portAshtonCold!.pace("fast")).toBe("slow");
    expect(side.command({ seq: 1, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0 }, walker(), undefined as never).moveZ).toBeCloseTo(1.8 / WALK_SPEED, 9);
    side.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
    expect(g.__portAshtonCold!.state()).toMatchObject({ pace: "slow" });
    side.dispose();
  }, timeLimit(120_000));

  it("leaves the detective's play as it was: play's side takes coldpace as a word that is not its own, and moves as before", () => {
    const { host, named } = fakeHost();
    const play = EMPTY_GAME.side(host as never);
    const sample: InputCommand = { seq: 1, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: SPRINT_BUTTON };
    const before = play.command(sample, walker(), undefined as never);
    expect(play.applyOwnView("coldpace", ["slow"])).toBe(true);
    expect(play.command(sample, walker(), undefined as never)).toEqual(before);
    play.beforeSync(undefined as never, state(1), 1, 1 / 60);
    play.applyOwnView("coldpace", ["slow"]);
    expect(named("flash").at(-1)!.args[0]).toBe(COLD_OPEN_NOT_PLAYING);
    play.dispose();
    // And a walker stepped by play's rules (on the bar's street, clear ahead) with play's side's command sprints at the engine's sprint.
    const world = createColdWorld(worldFor(SEED).forest, true);
    const p = addPlayer(world, COLD_RULES) as Walker;
    for (let i = 0; i < Math.round(1 / TICK_DT); i++) tickPlayers(world, new Map(), WALK.rules);
    for (let i = 0; i < Math.round(3 / TICK_DT); i++) tickPlayers(world, new Map([[p.id, play.command({ ...sample, seq: i + 2, yaw: p.yaw }, p, world)]]), WALK.rules);
    expect(Math.hypot(p.vel.x, p.vel.z)).toBeCloseTo(SPRINT_SPEED, 1);
  }, timeLimit(120_000));
});
