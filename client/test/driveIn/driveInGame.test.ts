/**
 * The game of the opening's second scene: the detective's own, with its own start, world, rules, day and side, whole or not at all; and the
 * world's worker, which is told the start the session has.
 */
import "../../src/terrain.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { createForest } from "@csarkosh/engine/sim/forest";
import { CHUNK_SIZE } from "@csarkosh/engine/sim/forestConstants";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { WEATHER_PRESETS } from "@csarkosh/engine/game/weather";
import { gameLook, lookGradeAt } from "@csarkosh/engine/game/gameLook";
import type { WorldWorkGame } from "@csarkosh/engine/game/worldWork";
import { HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { driveInStart, driveRules } from "../../src/game/driveIn/driveWorld.js";
import { LIT_GAIN, PORTASHTON_LOOK, litGainAt } from "../../src/look.js";
import { driveRun, runCar } from "../../src/sim/car/driveRun.js";
import { SEATED, FOOT, type Car } from "../../src/sim/car/types.js";
import { roadCentreX } from "../../src/sim/town/roadCentre.js";
import { townSpawnCells } from "../../src/sim/town/spawnCells.js";
import { townStart } from "../../src/sim/town/start.js";
import { startOfWorkerName, worldWorkerName } from "../../src/worldStart.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const town = vi.hoisted(() => ({ asked: [] as Record<string, unknown>[] }));
vi.mock("../../src/game/town/townParts.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/townParts.js")>();
  return { ...real, townPartsWith: (opts: Record<string, unknown>) => (town.asked.push(opts), real.townPartsWith(opts)) };
});

const { EMPTY_GAME } = await import("../../src/game.js");
// What the detective's game is made of before the drive's module is there.
const before = new Map(Object.entries(EMPTY_GAME));
const { BRIGHT_FIRST_SESSION, DRIVE_LOOK, driveInFor, driveInGame } = await import("../../src/game/driveIn/driveInGame.js");

const SEED = 20261121;
const hooks = () => ({ onCut: vi.fn(), reducedMotion: () => false, party: () => false });

describe("the drive in's day", () => {
  it("is eleven in the morning under a clear sky, on dry ground, in the game's own look", () => {
    expect(BRIGHT_FIRST_SESSION).toBe(true);
    expect(DRIVE_LOOK.hour).toBe(11);
    const { cloudCover, mist, rain, wetness } = DRIVE_LOOK.weather;
    expect([cloudCover, mist, rain, wetness]).toEqual([0, 0, 0, 0]);
    expect(DRIVE_LOOK.weather).toEqual(WEATHER_PRESETS.clear);
    expect(DRIVE_LOOK.weatherName).toBe("clear");
    for (const key of Object.keys(PORTASHTON_LOOK) as (keyof typeof PORTASHTON_LOOK)[]) {
      if (!["hour", "weather", "weatherName"].includes(key)) expect(DRIVE_LOOK[key], key).toBe(PORTASHTON_LOOK[key]);
    }
    expect(driveInGame(hooks()).look).toBe(DRIVE_LOOK);
  });

  it("is the game's own with the switch off, hour and all", () => {
    expect(driveInGame(hooks(), false).look).toBe(PORTASHTON_LOOK);
  });

  it("has the windows lit for a clear sky, and the town drawn by the same look", () => {
    for (const hour of [11, 18.5, 20, 23]) {
      const clear = lookGradeAt(gameLook(PORTASHTON_LOOK), hour, 0)!;
      expect(litGainAt(hour, DRIVE_LOOK)).toBe(Math.max(1, LIT_GAIN / clear.exposure));
    }
    // The session's clock runs on into the night, where the cloud tells.
    expect(litGainAt(23, DRIVE_LOOK)).not.toBe(litGainAt(23, PORTASHTON_LOOK));
    for (const bright of [true, false]) {
      town.asked.length = 0;
      const game = driveInGame(hooks(), bright);
      expect(town.asked.map((o) => o.look)).toEqual([game.look]);
    }
  });
});

describe("the drive in's game", () => {
  it("starts where the run does on every named seed, for the look, the first scene and the town's drawing alike", () => {
    town.asked.length = 0;
    const game = driveInGame(hooks());
    const from = town.asked[0]?.from as ((seed: number) => { x: number; z: number }) | undefined;
    for (const seed of HEAVY_SEEDS) {
      const start = driveInStart(seed, HANDOVER_S)!;
      expect(start).not.toBeNull();
      expect(game.startOf(seed)).toEqual(start);
      expect(from?.(seed)).toEqual(start);
      // The town's making is nearest the first 400 m of the run: the far end of them, in the car's own lane.
      const near = (town.asked[0]?.near as typeof from)?.(seed);
      expect(near!.z - start.z).toBe(400);
      expect(near!.x - roadCentreX(seed, near!.z)).toBeCloseTo(start.x - roadCentreX(seed, start.z), 9);
      const office = townStart(seed);
      expect(Math.hypot(start.x - office.x, start.z - office.z), `${seed}`).toBeGreaterThan(1000);
    }
  }, timeLimit(240_000));

  it("seats the first player at the run's start by its own host, and stands a second one in the town", () => {
    const game = driveInGame(hooks());
    const forest = createForest(SEED);
    const run = driveRun(SEED, HANDOVER_S)!;
    const session = game.host(undefined as never, SEED, () => 0, { levelId: forest.levelId, forest, mode: "walk" } as never);
    const { world } = session;
    const p = world.state.players.get(session.localEntityId)!;
    const car = world.state.cars[0] as Car;
    expect({ ...car, seats: [0, 0, 0, 0] }).toEqual(runCar(SEED, HANDOVER_S));
    expect(p.ride).toEqual({ car: 1, seat: 0, phase: SEATED, ticks: 0 });
    expect([car.seats[0], car.x, car.z, car.speed]).toEqual([p.id, run.x, run.z, 0]);
    const cmd = (seq: number, moveZ: number) => ({ seq, yaw: p.yaw, pitch: 0, moveX: 0, moveZ, buttons: 0 });
    session.tick(cmd(1, 0));
    expect(car.speed).toBe(0);
    session.tick(cmd(2, 1));
    expect(Math.abs(car.speed - run.speed)).toBeLessThan(0.05);
    const second = addPlayer(world, driveRules(HANDOVER_S));
    const office = townStart(SEED);
    expect(second.ride.phase).toBe(FOOT);
    expect(Math.hypot(second.pos.x - office.x, second.pos.z - office.z)).toBeLessThan(8);
    session.dispose();
  }, timeLimit(120_000));

  it("is the detective's for all the rest, his sound with it, and leaves his as it was", () => {
    const game = driveInGame(hooks());
    expect(Object.keys(game).sort()).toEqual(Object.keys(EMPTY_GAME).sort());
    for (const key of ["level", "modes", "actions", "weatherIsOwn", "audio", "hud"] as const) expect(game[key], key).toBe(EMPTY_GAME[key]);
    for (const key of ["look", "startOf", "renderer", "side", "host", "join"] as const) expect(game[key], key).not.toBe(EMPTY_GAME[key]);
    expect([...Object.keys(EMPTY_GAME)]).toEqual([...before.keys()]);
    for (const [key, was] of before) expect(EMPTY_GAME[key as keyof typeof EMPTY_GAME], key).toBe(was);
  });
});

describe("a world with no road for it", () => {
  it("has the detective's game whole, and every named world has the drive in's", () => {
    const drive = driveInGame(hooks());
    for (const seed of HEAVY_SEEDS) {
      expect(driveInFor(seed, drive, EMPTY_GAME), `${seed}`).toBe(drive);
      // Forced: a scene of no length has no run on any world.
      expect(driveRun(seed, 0)).toBeNull();
      expect(driveInFor(seed, drive, EMPTY_GAME, 0), `${seed}`).toBe(EMPTY_GAME);
    }
    // An address that is no session's has no world to ask of.
    expect(driveInFor(null, drive, EMPTY_GAME)).toBe(EMPTY_GAME);
  }, timeLimit(240_000));
});

describe("the world's worker, told where the session starts", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("@csarkosh/engine/game/worldWork");
    vi.resetModules();
  });

  /** What the worker's entry serves the engine's work with, under a worker's name. */
  async function served(name: string): Promise<WorldWorkGame> {
    vi.resetModules();
    const got: WorldWorkGame[] = [];
    vi.stubGlobal("self", { name });
    vi.doMock("@csarkosh/engine/game/worldWork", () => ({ serveWorldWork: (game: WorldWorkGame) => void got.push(game) }));
    await import("../../src/world.worker.js");
    expect(got).toHaveLength(1);
    return got[0]!;
  }

  it("carries a start in the worker's name to the bit, and none in an ordinary one's", () => {
    for (const seed of HEAVY_SEEDS) {
      const { x, z } = driveInStart(seed, HANDOVER_S)!;
      expect(startOfWorkerName(worldWorkerName({ x, z }))).toEqual({ x, z });
    }
    expect(worldWorkerName(null)).toBe("");
    for (const name of ["", "start", "start [1]", "start [1,null]", "start {", "start [1,2,3]", "anything else"]) expect(startOfWorkerName(name), name).toBeNull();
  }, timeLimit(240_000));

  it("centres the first scene and the first cells there, and on the town where none is told", async () => {
    const start = driveInStart(SEED, HANDOVER_S)!;
    const told = await served(worldWorkerName(start));
    expect(told.startOf(SEED)).toEqual({ x: start.x, z: start.z });
    const cells = told.spawnCells(SEED, PLAYER_HALF);
    expect(cells).toContainEqual({ cx: Math.floor(start.x / CHUNK_SIZE), cz: Math.floor(start.z / CHUNK_SIZE) });
    const plain = await served("");
    expect(plain.startOf(SEED)).toEqual(townStart(SEED));
    expect(plain.spawnCells(SEED, PLAYER_HALF)).toEqual(townSpawnCells(SEED, PLAYER_HALF));
    expect(cells).not.toEqual(townSpawnCells(SEED, PLAYER_HALF));
  }, timeLimit(120_000));
});
