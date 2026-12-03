/**
 * The town's part in a session that starts in the car on the highway: what is made first, and when the world is ready to be seen. The
 * highway's and the railroad's streams are the real ones; the town's geometry is stood in for by three batches nothing is drawn of, and the
 * graphics device by meshes that are only named.
 */
import "../../src/assets.js";
import "../../src/terrain.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { createForest } from "@csarkosh/engine/sim/forest";
import type { TownBatch } from "../../src/game/town/townGeometry.js";
import { HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { driveInStart } from "../../src/game/driveIn/driveWorld.js";
import { HIGHWAY_CELL } from "../../src/game/town/highwayCells.js";
import { RAIL_CELL } from "../../src/game/town/railGeometry.js";
import { townStart } from "../../src/sim/town/start.js";

const seen = vi.hoisted(() => ({ from: [] as { x: number; z: number }[], meshes: [] as string[], models: [] as { reject(e: Error): void }[] }));
vi.mock("../../src/game/town/townGeometry.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/townGeometry.js")>();
  return {
    ...real,
    *townGeometry(_g: unknown, _detail: unknown, from: { x: number; z: number }): Slices<TownBatch[]> {
      seen.from.push({ x: from.x, z: from.z });
      yield;
      const arrays = { positions: new Float32Array(9), normals: new Float32Array(9), colors: new Float32Array(12), indices: new Uint32Array(3), surface: new Float32Array(0) };
      return [0, 1, 2].map((i) => ({ cx: i, cz: 0, layer: "through", arrays }) as unknown as TownBatch);
    },
  };
});
vi.mock("../../src/game/town/vertexPack.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/vertexPack.js")>()),
  createPackedMesh: (_engine: unknown, name: string) => (seen.meshes.push(name), { name }),
}));
vi.mock("../../src/game/town/leanMesh.js", async (original) => ({ ...(await original<typeof import("../../src/game/town/leanMesh.js")>()), leanMesh: () => true }));
vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<typeof import("@babylonjs/lite")>()),
  addToScene: () => undefined, removeFromScene: () => undefined, disposeMeshGpu: () => undefined, setMeshVisible: () => undefined,
}));
vi.mock("@csarkosh/engine/game/lite/forestModels", async (original) => ({
  ...(await original<typeof import("@csarkosh/engine/game/lite/forestModels")>()),
  loadModel: () => new Promise((_resolve, reject) => void seen.models.push({ reject })),
}));
const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");

const SEED = 20261121;
const forest = createForest(SEED);
const start = driveInStart(SEED, HANDOVER_S)!;

afterEach(() => {
  seen.from.length = seen.meshes.length = seen.models.length = 0;
  vi.restoreAllMocks();
});

/** The part on a host whose scheduler runs when the test says, with the camera at the run's start. */
function made(part: typeof townParts) {
  const jobs: { name: string; slices: Slices }[] = [];
  const host = {
    tier: "low", chained: true, forest, pose: { x: start.x, y: 10, z: start.z, yaw: 0, pitch: 0, roll: 0 },
    jobs: { begin: (_o: object, slices: Slices, _patient?: boolean, name = "") => void jobs.push({ name, slices }), cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined, stream: () => undefined, hold: function* () { /* room at once */ } },
  } as unknown as RenderHost;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { side } = part(host);
  side.late({ engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate);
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
