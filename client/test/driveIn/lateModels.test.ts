/**
 * The models that join the scene late, in a session that starts in the car on the highway: the people's and the parked vehicles', and the arms.
 * Each joins as in play, with the scene's passes waiting for its pipelines (`lateJoin.ts`); from the cut until the scene lets them none is asked for, read,
 * made or shown, and what is in the scene whole by then stays, hidden. The real parts, on a host whose jobs run when the test says; the files, the device and the wait for a join are stood in for.
 */
import "../../src/assets.js";
import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { TownBatch } from "../../src/game/town/townGeometry.js";
import { HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { driveInStart } from "../../src/game/driveIn/driveWorld.js";

type Join = { meshes: readonly object[]; own: boolean; gone: () => boolean; land(): void };
const seen = vi.hoisted(() => ({ joins: [] as Join[], done: 0, arms: [] as string[], ready: null as null | (() => boolean), people: { asked: 0, disposed: 0, slow: false }, vehicles: 0, car: false, shown: new Map<object, boolean>(), inScene: new Set<object>() }));
vi.mock("../../src/game/town/lateJoin.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/lateJoin.js")>()),
  createLateJoin: () => ({
    joined: (meshes: readonly object[], gone = () => false) => new Promise<void>((land) => void seen.joins.push({ meshes, own: false, gone, land })),
    own: (meshes: readonly object[], gone = () => false) => new Promise<void>((land) => void seen.joins.push({ meshes, own: true, gone, land })),
    done: () => void seen.done++,
  }),
  // No time passes but what the test gives.
  after: () => new Promise<void>(() => undefined),
}));
vi.mock("../../src/game/hand/handParts.js", async (original) => ({ ...(await original<typeof import("../../src/game/hand/handParts.js")>()), loadHandParts: () => (seen.arms.push("torch"), Promise.reject(new Error("no file"))) }));
vi.mock("../../src/game/hand/watchParts.js", async (original) => ({ ...(await original<typeof import("../../src/game/hand/watchParts.js")>()), loadWatchParts: () => (seen.arms.push("watch"), Promise.reject(new Error("no file"))) }));
vi.mock("../../src/game/town/townGeometry.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/townGeometry.js")>()),
  *townGeometry(): Slices<TownBatch[]> {
    return [];
  },
}));
vi.mock("../../src/game/town/props/vehicleStandIn.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/props/vehicleStandIn.js")>()),
  *standInGeometry(): Slices<TownBatch[]> {
    return [];
  },
}));
vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<typeof import("@babylonjs/lite")>()),
  addToScene: (_s: unknown, mesh: object) => void seen.inScene.add(mesh), removeFromScene: (_s: unknown, mesh: object) => void seen.inScene.delete(mesh),
  disposeMeshGpu: () => undefined, setMeshVisible: (mesh: object, on: boolean) => void seen.shown.set(mesh, on), setThinInstanceCount: () => undefined, flushThinInstances: () => undefined, markThinInstancePluginData: () => undefined,
  setThinInstances: (mesh: { thinInstances?: object }) => void (mesh.thinInstances = {}),
  createMeshFromData: (_engine: unknown, name: string) => ({ name }),
}));
vi.mock("@csarkosh/engine/game/lite/forestModels", async (original) => {
  const part = { positions: new Float32Array([0, 1, 0, 1, 1, 0, 0, 1, 1]), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), uvs: new Float32Array(6), tangents: null, material: {}, facts: { material: "body" } };
  return {
    ...(await original<typeof import("@csarkosh/engine/game/lite/forestModels")>()),
    // The first asked for is the driven car's: it has no file, so it is no car to come, but where a test has one.
    loadModel: () => (seen.vehicles++ === 0 && !seen.car ? Promise.reject(new Error("no car")) : Promise.resolve(new Map([["LOD0", [part]]]))),
  };
});
vi.mock("@csarkosh/engine/game/lite/skinnedModels", async (original) => ({
  ...(await original<typeof import("@csarkosh/engine/game/lite/skinnedModels")>()),
  loadSkinnedModel: () => {
    // A test's first person is still being read at the cut.
    if (seen.people.asked++ === 0 && seen.people.slow) return new Promise(() => undefined);
    const mesh = { person: true };
    seen.inScene.add(mesh);
    return Promise.resolve({ clips: new Map([["idle", {}]]), capacity: 1, parts: [{ name: "body", mesh, own: null }], dispose: () => void (seen.inScene.delete(mesh) && seen.people.disposed++) });
  },
}));
const { modelsAhead } = await import("../../src/game/town/modelsAhead.js");
const { AWAY, CARD, MODELS_WAIT_S, resetAway } = await import("../../src/game/town/away.js");
const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");
const { AHEAD_AFTER } = await import("../../src/game/hand/armLoad.js");
const { HAND_SWITCH, resetHand } = await import("../../src/game/hand/handSwitch.js");

const SEED = 20261121;
const forest = createForest(SEED);
const start = driveInStart(SEED, HANDOVER_S)!;
const settle = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function made(part: typeof townParts) {
  const jobs: { owner: object; name: string; slices: Slices }[] = [];
  const host = {
    tier: "medium", chained: true, forest, lens: { fov: 1 }, pose: { x: start.x, y: 10, z: start.z, yaw: 0, pitch: 0, roll: 0 },
    jobs: {
      begin: (owner: object, slices: Slices, _patient?: boolean, name = "") => void jobs.push({ owner, name, slices }), idle: () => undefined,
      cancel: (owner: object) => void jobs.splice(0, jobs.length, ...jobs.filter((j) => j.owner !== owner)),
    },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined, stream: () => undefined, hold: function* () { /* room at once */ } },
    redrawCover: () => undefined,
  } as unknown as RenderHost;
  const { side } = part(host);
  side.late({ engine: {}, scene: {}, shared: {}, skinClock: { folds: 0, seconds: 0 }, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate);
  const run = (which: (name: string) => boolean): void => {
    for (const job of jobs.splice(0)) {
      if (!which(job.name)) jobs.push(job);
      else while (job.slices.next().done !== true);
    }
  };
  const players = new Map([[1, { id: 1, pos: { x: start.x, y: 1, z: start.z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }]]);
  const lamp = { at: { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, angle: 1, range: 1 }, lit: { on: false, state: { intensity: 0, colour: { r: 0, g: 0, b: 0 } } } };
  /** `seconds` of frames, half a second each, as far as the arms and the models' loads are asked of them. */
  const go = async (seconds: number): Promise<void> => {
    for (let t = 0; t < seconds; t += 0.5) {
      side.begin({ tick: 1, players, cars: [] } as never, 1, 0, 0.5);
      side.lamp(lamp as never);
      side.seen([], null);
      await settle();
    }
  };
  return { side, run, go, end: () => { side.releaseBodies(); side.release(); } };
}
/** Parked vehicles' and people's meshes in the scene. */
const models = (): number => [...seen.inScene].filter((m) => "person" in m || (m as { name?: string }).name?.startsWith("vehicle.") === true).length;
const vehicleJobs = (name: string): boolean => name.startsWith("vehicles:");

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  resetAway("load");
  vi.spyOn(modelsAhead, "whole").mockReturnValue(null);
  seen.joins.length = seen.arms.length = seen.done = seen.vehicles = seen.people.asked = seen.people.disposed = 0;
  seen.inScene.clear();
  seen.shown.clear();
  seen.car = seen.people.slow = false;
});
afterEach(() => {
  resetAway("free");
  resetHand();
  vi.restoreAllMocks();
});

describe("the people and the parked vehicles of a session that starts on the road", () => {
  it("stay in the scene at the cut, hidden, once they are in it whole, and are shown as the scene lets them with no second read; what is not yet whole is let go of and read again", async () => {
    const t = made(townPartsWith({ from: () => start }));
    await settle();
    // All the people are read and in the scene, and the vehicles but two, which are still to be made.
    const names: string[] = [];
    t.run((name) => !name.startsWith("car:") && (!vehicleJobs(name) || names.push(name) > 2));
    await t.go(1);
    const first = [...seen.joins];
    expect(first.length).toBeGreaterThan(8);
    // One person and one vehicle have their pipelines.
    const person = first.find((j) => "person" in j.meshes[0]!)!;
    const vehicle = first.find((j) => !("person" in j.meshes[0]!))!;
    person.land();
    vehicle.land();
    await t.go(1);
    const kept = models();
    const asked = [seen.people.asked, seen.vehicles, seen.joins.length];
    expect([kept >= first.length, AWAY.stands]).toEqual([true, false]);
    // The cut.
    AWAY.models = "held";
    await t.go(1);
    expect([models(), seen.people.disposed, first.some((j) => j.gone())]).toEqual([kept, 0, false]);
    // Their pipelines come in the ride: they land hidden, and nothing more is asked for.
    for (const j of first.slice(0, -1)) j.land();
    await t.go(40);
    expect([models(), [...seen.shown.values()].includes(true), seen.done]).toEqual([kept, false, 0]);
    expect([seen.people.asked, seen.vehicles, seen.joins.length]).toEqual(asked);
    AWAY.models = "free";
    await t.go(0.5);
    // The two that were not whole, and no other.
    expect([seen.people.asked, seen.vehicles]).toEqual([asked[0], asked[1]! + 2]);
    t.run(vehicleJobs);
    await t.go(0.5);
    const again = seen.joins.slice(first.length);
    expect(again).toHaveLength(2);
    for (const j of again) j.land();
    await t.go(1);
    // The last of the first is still to come: the passes wait for it.
    expect(seen.done).toBe(0);
    first.at(-1)!.land();
    await t.go(1);
    expect([seen.done, t.side.waiting(), seen.people.disposed]).toEqual([1, 0, 0]);
    t.end();
  }, timeLimit(120_000));

  it.each(["a person", "a vehicle"])("are not settled by the last of those kept, while others are let go of: %s is still to come", async (last) => {
    seen.people.slow = true;
    const t = made(townPartsWith({ from: () => start }));
    await settle();
    let vehicles = 0;
    t.run((name) => !name.startsWith("car:") && (!vehicleJobs(name) || vehicles++ === 0));
    await t.go(1);
    const kept = seen.joins.length;
    AWAY.models = "held";
    await t.go(1);
    // Every one kept lands in the hold; the first person, and the vehicles but one, are still owed.
    for (const j of seen.joins) j.land();
    await t.go(1);
    AWAY.models = "free";
    await t.go(1);
    expect(seen.done).toBe(0);
    t.run(vehicleJobs);
    await t.go(1);
    const isPerson = (j: Join): boolean => "person" in j.meshes[0]!;
    const again = seen.joins.slice(kept);
    expect([again.filter(isPerson).length, again.length > 3]).toEqual([1, true]);
    if (last === "a vehicle") for (const j of again.filter(isPerson)) j.land();
    else for (const j of again.filter((q) => !isPerson(q))) j.land();
    await t.go(1);
    expect(seen.done).toBe(0);
    for (const j of again) j.land();
    await t.go(1);
    expect(seen.done).toBe(1);
    t.end();
  }, timeLimit(120_000));

  it("end the passes' wait where all had joined before the cut, as the scene lets the models go on", async () => {
    const t = made(townPartsWith({ from: () => start }));
    await settle();
    t.run((name) => !name.startsWith("car:"));
    await t.go(1);
    for (const j of seen.joins) j.land();
    await t.go(1);
    const asked = seen.joins.length;
    AWAY.models = "held";
    await t.go(1);
    expect(seen.done).toBe(0);
    AWAY.models = "free";
    await t.go(1);
    expect([seen.done, seen.joins.length]).toEqual([1, asked]);
    t.end();
  }, timeLimit(120_000));
});

describe("how long the black waits for pipelines", () => {
  beforeEach(() => {
    seen.car = true;
    vi.useFakeTimers({ toFake: ["performance"] });
  });
  afterEach(() => void vi.useRealTimers());
  const carOf = (): Join => seen.joins.find((j) => (j.meshes[0] as { name?: string }).name?.startsWith("car.") === true)!;
  /** The town, the road and the railroad made, and every model and the car read, made and in the scene, none with its pipelines. */
  const stood = async (t: ReturnType<typeof made>): Promise<void> => {
    await settle();
    for (let i = 0; i < 60; i++) {
      t.run(() => true);
      await t.go(0.5);
    }
  };

  it("is for the driven car's own alone before the bound, and for none past it: the car then stands on its meshes", async () => {
    const t = made(townPartsWith({ from: () => start }));
    await stood(t);
    expect([carOf().own, seen.joins.filter((j) => j.own).length]).toEqual([true, 1]);
    for (const j of seen.joins) if (!j.own) j.land();
    await t.go(5);
    expect(AWAY.stands).toBe(false);
    carOf().land();
    await t.go(2);
    expect(AWAY.stands).toBe(true);
    t.end();
    resetAway("load");
    seen.joins.length = seen.vehicles = 0;
    const late = made(townPartsWith({ from: () => start }));
    await stood(late);
    expect(AWAY.stands).toBe(false);
    AWAY.bound = true;
    await late.go(2);
    expect([AWAY.stands, AWAY.models]).toEqual([true, "held"]);
    late.end();
  }, timeLimit(120_000));

  it("is not past the bound while the car has no meshes", async () => {
    const t = made(townPartsWith({ from: () => start }));
    await settle();
    for (let i = 0; i < 60; i++) {
      t.run((name) => !name.startsWith("car:"));
      await t.go(0.5);
    }
    AWAY.bound = true;
    await t.go(2);
    expect(AWAY.stands).toBe(false);
    t.run(() => true);
    await t.go(2);
    expect(AWAY.stands).toBe(true);
    t.end();
  }, timeLimit(120_000));

  it("is four seconds for the models from the rest's meshes, whatever still compiles", async () => {
    const t = made(townPartsWith({ from: () => start }));
    await stood(t);
    CARD.up = true;
    for (let s = 0; s < MODELS_WAIT_S - 0.5; s += 0.5) {
      vi.advanceTimersByTime(500);
      await t.go(0.5);
    }
    expect(AWAY.models).toBe("load");
    for (let i = 0; i < 2; i++) {
      vi.advanceTimersByTime(500);
      await t.go(0.5);
    }
    expect(AWAY.models).toBe("held");
    // And the cut waits for the car's own alone from there.
    expect(AWAY.stands).toBe(false);
    carOf().land();
    await t.go(2);
    expect(AWAY.stands).toBe(true);
    t.end();
  }, timeLimit(120_000));

  it("is play's own in play: the car joins as the rest do", async () => {
    const t = made(townParts);
    await stood(t);
    expect([carOf() !== undefined, seen.joins.some((j) => j.own)]).toEqual([true, false]);
    t.end();
  }, timeLimit(120_000));
});

describe("the arms of a session that starts on the road", () => {
  it("are not asked for while the models are not free, ahead or wanted, and as in play from then on", async () => {
    const t = made(townPartsWith({ from: () => start }));
    await settle();
    t.run((name) => !name.startsWith("car:"));
    await t.go(AHEAD_AFTER * 2);
    AWAY.models = "held";
    await t.go(AHEAD_AFTER * 2);
    HAND_SWITCH.on = true;
    await t.go(1);
    HAND_SWITCH.on = false;
    expect(seen.arms).toEqual([]);
    AWAY.models = "free";
    await t.go(AHEAD_AFTER - 1);
    expect(seen.arms).toEqual([]);
    await t.go(5);
    expect(seen.arms).toEqual(["torch", "watch"]);
    t.end();
  }, timeLimit(120_000));

  it("are play's own at any time: no scene holds them there", async () => {
    AWAY.models = "held";
    const t = made(townParts);
    t.run((name) => name === "town");
    await t.go(AHEAD_AFTER + 5);
    expect(seen.arms).toEqual(["torch", "watch"]);
    t.end();
  }, timeLimit(120_000));
});
