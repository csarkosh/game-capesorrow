/**
 * The town's part in a session that starts in the car on the highway: what is made first, and when the world is ready to be seen. The
 * highway's and the railroad's streams are the real ones; the town's geometry is stood in for by three batches nothing is drawn of, and the
 * graphics device by meshes that are only named.
 */
import "../../src/assets.js";
import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SLICE_WAITS, type Slices } from "@csarkosh/engine/game/syncJobs";
import { createHostSession } from "@csarkosh/engine/net/host";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { createForest } from "@csarkosh/engine/sim/forest";
import type { TownBatch } from "../../src/game/town/townGeometry.js";
import { CAR_HELD } from "../../src/game/car/carHeld.js";
import { VIEW_SCRIPT, type ScriptShot } from "../../src/game/car/viewKeys.js";
import { ORDINARY_VIEW } from "../../src/game/driveIn/driveShots.js";
import { HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { createDriveWorld, driveInStart, driveWalk } from "../../src/game/driveIn/driveWorld.js";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { PERSON_MODELS } from "../../src/game/town/people.js";
import { MANIFEST } from "../../src/game/town/props/vehicleManifest.js";
import { steerFor } from "../../src/game/driveIn/selfDrive.js";
import { HIGHWAY_CELL } from "../../src/game/town/highwayCells.js";
import { RAIL_CELL } from "../../src/game/town/railGeometry.js";
import { driveRun } from "../../src/sim/car/driveRun.js";
import { townStart } from "../../src/sim/town/start.js";

const files = vi.hoisted(() => ({ asked: [] as { url: string; signal: AbortSignal; land(): void }[], fresh: () => undefined as void }));
vi.mock("../../src/game/town/modelsAhead.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/modelsAhead.js")>();
  const make = () => real.createModelsAhead((url, signal) => new Promise((land) => void files.asked.push({ url, signal, land })));
  let now = make();
  files.fresh = () => void (now = make());
  return { ...real, modelsAhead: new Proxy({} as typeof now, { get: (_t, key) => now[key as keyof typeof now] }) };
});
const seen = vi.hoisted(() => ({
  from: [] as { x: number; z: number }[], meshes: [] as string[], order: [] as string[], throws: false,
  models: [] as { reject(e: Error): void }[], all: [] as { url: string; signal: AbortSignal; kind: "vehicle" | "person"; land(): void; refuse(e: Error): void }[],
  people: "fail" as "fail" | "wait", stepped: 0,
}));
vi.mock("../../src/game/town/townGeometry.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/townGeometry.js")>();
  return {
    ...real,
    *townGeometry(_g: unknown, _detail: unknown, from: { x: number; z: number }): Slices<TownBatch[]> {
      seen.from.push({ x: from.x, z: from.z });
      seen.order.push("town");
      if (seen.throws) throw new Error("no town");
      yield;
      const arrays = { positions: new Float32Array(9), normals: new Float32Array(9), colors: new Float32Array(12), indices: new Uint32Array(3), surface: new Float32Array(0) };
      return [0, 1, 2].map((i) => ({ cx: i, cz: 0, layer: "through", arrays }) as unknown as TownBatch);
    },
  };
});
vi.mock("../../src/game/town/vertexPack.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/vertexPack.js")>()),
  createPackedMesh: (_engine: unknown, name: string) => (seen.meshes.push(name), seen.order.push(name), { name }),
}));
vi.mock("../../src/game/town/leanMesh.js", async (original) => ({ ...(await original<typeof import("../../src/game/town/leanMesh.js")>()), leanMesh: () => true }));
vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<typeof import("@babylonjs/lite")>()),
  addToScene: () => undefined, removeFromScene: () => undefined, disposeMeshGpu: () => undefined, setMeshVisible: () => undefined,
}));
vi.mock("@csarkosh/engine/game/lite/forestModels", async (original) => ({
  ...(await original<typeof import("@csarkosh/engine/game/lite/forestModels")>()),
  loadModel: (_engine: unknown, url: string, _lods: unknown, signal: AbortSignal) => new Promise((resolve, reject) => {
    seen.models.push({ reject });
    seen.all.push({ url, signal, kind: "vehicle", land: () => resolve(new Map()), refuse: reject });
  }),
}));
// How often the people are stepped and the vehicles shown.
const peopleSteps = vi.hoisted(() => ({ spy: { people: [] as number[], vehicles: [] as number[] } }));
vi.mock("../../src/game/town/peopleParts.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/peopleParts.js")>();
  return { ...real, createPeopleParts: (...a: Parameters<typeof real.createPeopleParts>) => { const p = real.createPeopleParts(...a); return { ...p, step: (dt: number) => void peopleSteps.spy.people.push(dt) }; } };
});
vi.mock("../../src/game/town/props/vehicleParts.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/props/vehicleParts.js")>();
  return { ...real, createVehicleParts: (...a: Parameters<typeof real.createVehicleParts>) => { const p = real.createVehicleParts(...a); return { ...p, seen: (planes: never) => (peopleSteps.spy.vehicles.push(1), p.seen(planes)) }; } };
});
vi.mock("@csarkosh/engine/game/lite/skinnedModels", async (original) => ({
  ...(await original<typeof import("@csarkosh/engine/game/lite/skinnedModels")>()),
  loadSkinnedModel: (_engine: unknown, _scene: unknown, url: string, o: { signal: AbortSignal }) =>
    seen.people === "fail" ? Promise.reject(new Error("no file")) : new Promise((resolve, reject) => {
      seen.all.push({ url, signal: o.signal, kind: "person", land: () => resolve({ clips: new Map(), dispose: () => undefined }), refuse: reject });
    }),
}));
const { modelsAhead } = await import("../../src/game/town/modelsAhead.js");
const { AWAY, CARD, MODELS_WAIT_S, resetAway } = await import("../../src/game/town/away.js");
const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");

const SEED = 20261121;
const forest = createForest(SEED);
const start = driveInStart(SEED, HANDOVER_S)!;

/** The files are in the browser already, as after a cold open that had the time, where a test does not begin with none. */
beforeEach(() => {
  resetAway("load");
  files.asked.length = 0;
  files.fresh();
  for (const id of [...PERSON_MODELS, ...MANIFEST.vehicles.map((v) => v.id)]) {
    modelsAhead.began();
    modelsAhead.ended(modelUrl(`models/${id}.glb`), true);
  }
});
afterEach(() => {
  resetAway("free");
  seen.throws = false;
  seen.people = "fail";
  seen.from.length = seen.meshes.length = seen.models.length = seen.all.length = seen.order.length = 0;
  vi.restoreAllMocks();
});

/** The part on a host whose scheduler runs when the test says, with the camera at the run's start. */
function made(part: typeof townParts, tier = "low") {
  const jobs: { name: string; slices: Slices }[] = [];
  const host = {
    tier, chained: true, forest, lens: { fov: 1 }, pose: { x: start.x, y: 10, z: start.z, yaw: 0, pitch: 0, roll: 0 },
    jobs: { begin: (_o: object, slices: Slices, _patient?: boolean, name = "") => void jobs.push({ name, slices }), cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined, stream: () => undefined, hold: function* () { /* room at once */ } },
  } as unknown as RenderHost;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { side } = part(host);
  side.late({ engine: {}, scene: {}, shared: {}, skinClock: { folds: 0, seconds: 0 }, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate);
  /** Runs what is queued of the names given, to the end. */
  const run = (...names: string[]): void => {
    for (const job of jobs.splice(0)) {
      if (!names.includes(job.name)) jobs.push(job);
      else while (job.slices.next().done !== true);
    }
  };
  return { side, jobs, run, frame: () => side.seen([], null) };
}

const told = async (p: Promise<unknown> | undefined): Promise<boolean> => {
  let in_ = false;
  void p?.then(() => (in_ = true));
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return in_;
};

describe("the town's part where the session starts on the highway", () => {
  for (const late of ["town", "highway", "rail", "car"] as const) {
    it(`is ready to be seen when the town, the road, the railroad beside it and the car all stand, and not while the ${late} is to come`, async () => {
      const t = made(townPartsWith({ from: () => start }));
      const ready = t.side.ready();
      expect(ready).toBeInstanceOf(Promise);
      // The car's model is asked for with the town's making.
      expect(seen.models).toHaveLength(1);
      /** Frames enough for every cell the streams want, a few at a time, with the jobs of these names run; a model that failed is no car to come. */
      const go = async (...of: string[]): Promise<void> => {
        if (of.includes("car")) seen.models[0]!.reject(new Error("no file"));
        await told(ready);
        for (let i = 0; i < 60; i++) { t.run(...of); t.frame(); }
      };
      const parts = ["town", "highway", "rail", "car"];
      await go(...parts.filter((p) => p !== late));
      expect(await told(ready)).toBe(false);
      await go(late);
      expect(await told(ready)).toBe(true);
      // The road under the car, at its finest.
      expect(seen.meshes).toContain(`highway_${Math.floor(start.z / HIGHWAY_CELL)}_0`);
      expect(seen.meshes.some((m) => m.startsWith(`rail_flat_${Math.floor(start.z / RAIL_CELL)}_`))).toBe(true);
      t.side.releaseBodies();
      t.side.release();
    }, timeLimit(120_000));
  }

  it("is not ready before a frame has said where the camera is", async () => {
    const t = made(townPartsWith({ from: () => start }));
    const ready = t.side.ready();
    t.run("town");
    seen.models[0]!.reject(new Error("no file"));
    await told(ready);
    expect([t.side.waiting(), await told(ready)]).toEqual([0, false]);
    t.frame();
    expect(await told(ready)).toBe(false);
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));

  it("makes the town's cells nearest that start first, and play's are nearest the town's own, with nothing waited for and no model asked for early", () => {
    const drive = made(townPartsWith({ from: () => start }));
    drive.run("town");
    const play = made(townParts);
    expect(play.side.ready()).toBeUndefined();
    const asked = seen.models.length;
    expect(asked).toBe(1);
    play.run("town");
    expect(seen.models.length).toBeGreaterThan(asked);
    const office = townStart(SEED);
    expect(seen.from).toEqual([{ x: start.x, z: start.z }, { x: office.x, z: office.z }]);
    for (const t of [drive, play]) { t.side.releaseBodies(); t.side.release(); }
  }, timeLimit(120_000));
});

describe("what is made first", () => {
  it("is the road and the railroad near the start, and then the town, nearest the place it is given", () => {
    const near = { x: start.x + 1, z: start.z + 400 };
    const t = made(townPartsWith({ from: () => start, near: () => near }));
    const town = t.jobs.find((j) => j.name === "town")!;
    t.jobs.splice(t.jobs.indexOf(town), 1);
    // As the scheduler: the town's job, the oldest, resumed once a frame, and the rest after it.
    for (let i = 0; i < 40 && seen.from.length === 0; i++) {
      t.frame();
      expect(town.slices.next().value).toBe(seen.from.length === 0 ? SLICE_WAITS : undefined);
      if (seen.from.length === 0) t.run("highway", "rail");
    }
    expect(seen.from).toEqual([near]);
    expect(seen.order.indexOf("town")).toBeGreaterThan(seen.order.indexOf(`highway_${Math.floor(start.z / HIGHWAY_CELL)}_0`));
    expect(seen.order.indexOf(`highway_${Math.floor(start.z / HIGHWAY_CELL)}_0`)).toBeGreaterThanOrEqual(0);
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));

  it("is the town after a while where the road never stands", () => {
    const t = made(townPartsWith({ from: () => start }));
    t.run("town");
    expect(seen.from).toHaveLength(1);
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));

  it("says that the town's making threw, for a session on the highway alone", () => {
    seen.throws = true;
    for (const part of [townParts, townPartsWith({ from: () => start })]) {
      const t = made(part);
      expect(() => t.run("town")).toThrow("no town");
      expect(AWAY.failed).toBe(part !== townParts);
      t.side.releaseBodies();
      t.side.release();
    }
  }, timeLimit(120_000));
});

describe("the people's and the parked vehicles' models", () => {
  beforeEach(() => void (seen.people = "wait"));
  const others = () => seen.all.filter((m) => seen.all.indexOf(m) > 0);
  /** All but the models: the road, the railroad, the town and the car. */
  const rest = async (t: ReturnType<typeof made>) => {
    seen.models[0]!.reject(new Error("no car"));
    for (let i = 0; i < 60; i++) { t.run("town", "highway", "rail"); t.frame(); await Promise.resolve(); }
  };

  it("are asked for at the session's start and waited for, and as the town stands in play", async () => {
    const t = made(townPartsWith({ from: () => start }), "medium");
    const ready = t.side.ready();
    expect([others().some((m) => m.kind === "vehicle"), others().filter((m) => m.kind === "person").length]).toEqual([true, 6]);
    await rest(t);
    expect([AWAY.stands, await told(ready)]).toEqual([false, false]);
    for (const m of others().slice(1)) m.refuse(new Error("no file"));
    await told(ready);
    for (let i = 0; i < 5; i++) t.frame();
    expect(AWAY.stands).toBe(false);
    others()[0]!.refuse(new Error("no file"));
    await told(ready);
    t.frame();
    expect(await told(ready)).toBe(true);
    t.frame();
    expect(AWAY.stands).toBe(false);
    t.frame();
    expect(AWAY.stands).toBe(true);
    t.side.releaseBodies();
    t.side.release();
    const asked = seen.all.length;
    const play = made(townParts, "medium");
    expect(seen.all.length).toBe(asked);
    play.run("town");
    expect(seen.all.length).toBeGreaterThan(asked + 6);
    play.side.releaseBodies();
    play.side.release();
  }, timeLimit(120_000));

  it("are let go at the bound, which waits for what is half read and for the road and the car, and are asked for again only when the scene says", async () => {
    const t = made(townPartsWith({ from: () => start }), "medium");
    const ready = t.side.ready();
    const first = others();
    const landed = first.at(-1)!;
    landed.refuse(new Error("gone for good"));
    await told(ready);
    AWAY.bound = true;
    for (let i = 0; i < 60; i++) { t.frame(); t.run("highway", "rail"); }
    expect(AWAY.models).toBe("held");
    expect(first.every((m) => m === landed || m.signal.aborted)).toBe(true);
    // No car yet, and the files let go of have not all answered.
    expect(AWAY.stands).toBe(false);
    seen.models[0]!.reject(new Error("no car"));
    for (const m of first.slice(1)) m.refuse(new Error("aborted"));
    await told(ready);
    for (let i = 0; i < 5; i++) t.frame();
    expect(AWAY.stands).toBe(false);
    // The last was past stopping: it is read to its end, and dropped.
    first[0]!.land();
    await told(ready);
    for (let i = 0; i < 5; i++) t.frame();
    expect([AWAY.stands, await told(ready), t.side.waiting() > 0]).toEqual([true, true, true]);
    const asked = seen.all.length;
    for (let i = 0; i < 20; i++) t.frame();
    expect(seen.all.length).toBe(asked);
    AWAY.models = "free";
    t.frame();
    // Each once more, but the one that will never be.
    const again = seen.all.slice(asked).map((m) => m.url).sort();
    expect(again).toEqual(first.filter((m) => m !== landed).map((m) => m.url).sort());
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));

  it("are not begun by a renderer made while they are held, nor waited for by it", async () => {
    AWAY.models = "held";
    const t = made(townPartsWith({ from: () => start }), "medium");
    const ready = t.side.ready();
    expect(others()).toHaveLength(0);
    await rest(t);
    expect([others().length, AWAY.stands, AWAY.renderers, await told(ready)]).toEqual([0, true, 1, true]);
    AWAY.models = "free";
    t.frame();
    expect(others().length).toBeGreaterThan(6);
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));

  it("are drawn, and the people stepped, only once they are free, and always in play", () => {
    const step = peopleSteps.spy;
    for (const [part, models, want] of [[townPartsWith({ from: () => start }), "load", 0], [townPartsWith({ from: () => start }), "held", 0], [townPartsWith({ from: () => start }), "free", 1], [townParts, "held", 1]] as const) {
      AWAY.models = models;
      const t = made(part, "medium");
      step.people.length = step.vehicles.length = 0;
      t.frame();
      t.side.bodies(1 / 60, undefined as never);
      expect([step.people.length, step.vehicles.length], models).toEqual([want, want]);
      t.side.releaseBodies();
      t.side.release();
    }
  }, timeLimit(120_000));
});

describe("the wait for the models, and their fetch", () => {
  beforeEach(() => {
    seen.people = "wait";
    files.fresh();
    vi.useFakeTimers({ toFake: ["performance"] });
  });
  afterEach(() => void vi.useRealTimers());
  /** Everything but the models stands; frames a sixtieth of a second apart, as many as `seconds` have. */
  const stood = async (t: ReturnType<typeof made>) => {
    seen.models[0]!.reject(new Error("no car"));
    for (let i = 0; i < 60; i++) { t.run("town", "highway", "rail"); t.frame(); await Promise.resolve(); }
  };
  const go = (t: ReturnType<typeof made>, seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) { vi.advanceTimersByTime(1000 / 60); t.frame(); } };

  it("is four seconds at the most, counted from everything else being ready and not over before the card's own time: what is under way finishes, nothing more is begun, and it is read when the scene says", async () => {
    expect(MODELS_WAIT_S).toBe(4);
    const t = made(townPartsWith({ from: () => start }), "medium");
    const ready = t.side.ready();
    // The network first, one at a time: nothing is read yet but the car.
    expect([files.asked.length, seen.all.length]).toEqual([1, 1]);
    vi.advanceTimersByTime(30_000);
    t.frame();
    await stood(t);
    go(t, 3.5);
    CARD.up = true;
    expect([AWAY.models, await told(ready)]).toEqual(["load", false]);
    go(t, 0.7);
    expect(AWAY.models).toBe("held");
    expect(files.asked[0]!.signal.aborted).toBe(false);
    go(t, 0.1);
    expect([AWAY.stands, await told(ready)]).toEqual([true, true]);
    files.asked[0]!.land();
    await told(ready);
    go(t, 1);
    expect([files.asked.length, seen.all.length]).toEqual([1, 1]);
    AWAY.models = "free";
    t.frame();
    // The one that finished is read at once, with no second fetch; the rest are asked for, one at a time.
    expect(seen.all.slice(1).map((m) => m.url)).toEqual([files.asked[0]!.url]);
    expect(files.asked.length).toBe(2);
    files.asked[1]!.land();
    await told(ready);
    expect(seen.all.slice(1).map((m) => m.url)).toEqual(files.asked.slice(0, 2).map((f) => f.url));
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));

  it("goes on under the card for as long as the card stands, and no longer is counted while the page stood still", async () => {
    const t = made(townPartsWith({ from: () => start }), "medium");
    await stood(t);
    go(t, 20);
    expect(AWAY.models).toBe("load");
    CARD.up = true;
    go(t, 0.1);
    expect(AWAY.models).toBe("held");
    t.side.releaseBodies();
    t.side.release();
    resetAway("load");
    files.fresh();
    seen.models.length = seen.all.length = 0;
    const still = made(townPartsWith({ from: () => start }), "medium");
    await stood(still);
    CARD.up = true;
    vi.advanceTimersByTime(60_000);
    still.frame();
    expect(AWAY.models).toBe("load");
    still.side.releaseBodies();
    still.side.release();
  }, timeLimit(120_000));

  it("is none of play's: its models are asked for and read at once, and nothing is fetched ahead", () => {
    const t = made(townParts, "medium");
    t.run("town");
    expect(seen.all.length).toBeGreaterThan(7);
    expect(files.asked).toEqual([]);
    t.side.releaseBodies();
    t.side.release();
  }, timeLimit(120_000));
});

describe("the view from the cut with reduced motion", () => {
  const run = driveRun(SEED, HANDOVER_S)!;
  /** How long after the car goes the script is let go of, seconds. */
  const GO = 5;
  type Seen = { t: number; back: number; fov: number; pitch: number; roll: number; off: number };

  /**
   * What the real view shows from the cut on, the car at rest for three seconds before it and `stands` more after it: how far the eye is from
   * the car over the ground, the lens, the pitch, the roll and the angle off the car's heading. The script is let go of `GO` seconds on.
   */
  function view(shots: readonly ScriptShot[] | null, fps: number, phase: number, stands = 0): Seen[] {
    const t = made(townPartsWith({ from: () => start }));
    const world = createDriveWorld(forest, true, HANDOVER_S);
    const session = createHostSession(driveWalk(HANDOVER_S), world, () => 0, { levelId: forest.levelId });
    const id = session.localEntityId;
    const out: Seen[] = [];
    let n = 0;
    let cut = -1;
    try {
      for (let k = 1; cut < 0 || k < cut + (stands + GO + 1) * fps; k++) {
        const now = (k + phase) / fps;
        if (cut < 0 && now >= 3) {
          cut = k;
          VIEW_SCRIPT.set(shots, run.speed);
        }
        const goes = cut >= 0 && k - cut >= stands * fps;
        CAR_HELD.on = cut >= 0 && !goes;
        if (cut >= 0 && k - cut === Math.round((stands + GO) * fps)) VIEW_SCRIPT.set(null);
        // The cut falls between two ticks: where the frames are shorter than a tick, the first may still draw the car at rest.
        while (n < Math.floor((now + TICK_DT / 4) / TICK_DT)) session.tick({ seq: ++n, yaw: start.yaw, pitch: 0, buttons: 0, ...(goes ? steerFor(world.state.cars[0]!, SEED, run) : { moveX: 0, moveZ: 0 }) });
        const me = world.state.players.get(id)!;
        const alpha = (now + TICK_DT / 4) / TICK_DT - n;
        const pose = { x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, pitch: me.pitch, roll: 0 };
        t.side.begin(world.state as never, id, alpha, 1 / fps);
        const shot = t.side.shot(now, pose, me as never, world.state as never, id, alpha) as { fov: number; centre: { x: number; z: number } };
        const car = world.state.cars[0]!;
        if (cut >= 0) out.push({ t: (k - cut) / fps, back: Math.hypot(pose.x - shot.centre.x, pose.z - shot.centre.z), fov: shot.fov, pitch: pose.pitch, roll: pose.roll, off: pose.yaw - Math.atan2(car.hx, car.hz) });
      }
      expect(world.state.cars[0]!.speed).toBeGreaterThan(20);
    } finally {
      VIEW_SCRIPT.set(null);
      CAR_HELD.on = false;
      t.side.releaseBodies();
      t.side.release();
    }
    return out;
  }
  const span = (seen: Seen[], of: (s: Seen) => number): number => Math.max(...seen.map(of)) - Math.min(...seen.map(of));
  const RATES = [[30, 0.4, 0], [60, 0.03, 0], [60, 0.97, 0], [120, 0, 0], [120, 0.6, 0], [144, 0.1, 0], [240, 0.2, 0], [60, 0.5, 1], [144, 0.5, 1]] as const;

  for (const [fps, phase, stands] of RATES) {
    it(`is the ordinary one behind a car that has been going all along, at ${fps} frames a second, ${phase} of a frame off${stands > 0 ? ", the car held at the cut" : ""}`, () => {
      const seen = view(ORDINARY_VIEW, fps, phase, stands);
      const first = seen.filter((s) => s.t < stands + 1);
      // It neither draws back from the car nor widens.
      expect(span(first, (s) => s.back) / first[0]!.back).toBeLessThan(0.05);
      expect(span(first, (s) => s.fov)).toBeLessThan(0.005);
      // Nor does it rise behind the car, turn to it or shake, then or later.
      expect(span(seen, (s) => s.pitch)).toBeLessThan(0.01);
      // (It comes round after the car in the highway's bends, as it does in play: at most this far behind it.)
      expect(Math.max(...seen.map((s) => Math.abs(s.off)))).toBeLessThan(0.035);
      expect(Math.max(...seen.map((s) => Math.abs(s.roll)))).toBe(0);
      // No cut in it, and none where the script is let go of.
      for (let i = 1; i < seen.length; i++) {
        expect(Math.abs(seen[i]!.back - seen[i - 1]!.back), `${seen[i]!.t}`).toBeLessThan(0.3);
        if (seen[i]!.t > stands + 1) expect(Math.abs(seen[i]!.back - seen[i - 1]!.back), `${seen[i]!.t}`).toBeLessThan(0.02);
      }
      expect(seen.at(-1)!.t).toBeGreaterThan(stands + GO + 0.9);
    }, timeLimit(60_000));
  }

  it("would lurch with no script (so the rule is measured on something)", () => {
    const first = view(null, 60, 0.03).filter((s) => s.t < 1);
    expect(span(first, (s) => s.back)).toBeGreaterThan(2);
    expect(span(first, (s) => s.fov)).toBeGreaterThan(0.05);
  }, timeLimit(60_000));
});
