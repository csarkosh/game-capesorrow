import "../../src/assets.js";
import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { TownBatch } from "../../src/game/town/townGeometry.js";

/**
 * The arms, which play loads ahead once the town has stood a while (`hand/armLoad.ts`), are not loaded ahead in the cold open, which never shows
 * them. Run on a host with no device, the town's geometry and the models' files stood in for.
 */
const asked = vi.hoisted(() => [] as string[]);
vi.mock("../../src/game/hand/handParts.js", async (original) => ({ ...(await original<typeof import("../../src/game/hand/handParts.js")>()), loadHandParts: () => (asked.push("torch"), Promise.reject(new Error("no file"))) }));
vi.mock("../../src/game/hand/watchParts.js", async (original) => ({ ...(await original<typeof import("../../src/game/hand/watchParts.js")>()), loadWatchParts: () => (asked.push("watch"), Promise.reject(new Error("no file"))) }));
vi.mock("../../src/game/town/townGeometry.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/townGeometry.js")>()),
  *townGeometry(): Slices<TownBatch[]> {
    return [];
  },
}));
vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<typeof import("@babylonjs/lite")>()),
  addToScene: () => undefined, removeFromScene: () => undefined, disposeMeshGpu: () => undefined, setMeshVisible: () => undefined,
}));
vi.mock("@csarkosh/engine/game/lite/forestModels", async (original) => ({ ...(await original<typeof import("@csarkosh/engine/game/lite/forestModels")>()), loadModel: () => Promise.reject(new Error("no file")) }));
vi.mock("@csarkosh/engine/game/lite/skinnedModels", async (original) => ({ ...(await original<typeof import("@csarkosh/engine/game/lite/skinnedModels")>()), loadSkinnedModel: () => Promise.reject(new Error("no file")) }));

const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");
const { COLD_TOWN } = await import("../../src/game/coldOpen/coldGame.js");
const { AHEAD_AFTER } = await import("../../src/game/hand/armLoad.js");
const { HAND_SWITCH, resetHand } = await import("../../src/game/hand/handSwitch.js");

const SEED = 20261121;

/** `part` with its town made, and frames of half a second played on it for `seconds`. */
async function stood(part: typeof townParts, seconds: number): Promise<void> {
  const jobs: Slices[] = [];
  const host = {
    tier: "low", chained: true, forest: createForest(SEED), lens: { fov: 1 }, pose: { x: 0, y: 10, z: 0, yaw: 0, pitch: 0, roll: 0 },
    jobs: { begin: (_o: object, slices: Slices, _patient?: boolean, name = "") => void (name === "town" && jobs.push(slices)), cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined, stream: () => undefined, hold: function* () { /* room at once */ } },
  } as unknown as RenderHost;
  const { side } = part(host);
  side.late({ engine: {}, scene: {}, shared: {}, skinClock: { folds: 0, seconds: 0 }, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate);
  for (const job of jobs) while (job.next().done !== true);
  expect(side.waiting()).toBe(0);
  const players = new Map([[1, { id: 1, pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }]]);
  const lamp = { at: { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, angle: 1, range: 1 }, lit: { on: false, state: { intensity: 0, colour: { r: 0, g: 0, b: 0 } } } };
  for (let t = 0; t < seconds; t += 0.5) {
    side.begin({ tick: 1, players, cars: [] } as never, 1, 0, 0.5);
    side.lamp(lamp as never);
    for (let i = 0; i < 4; i++) await Promise.resolve();
  }
  side.releaseBodies();
  side.release();
}

describe("the arms loaded ahead", () => {
  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined));
  afterEach(() => {
    asked.length = 0;
    resetHand();
    vi.restoreAllMocks();
  });

  it("are in play, the torch's and then the watch's, once the town has stood", async () => {
    await stood(townParts, AHEAD_AFTER - 1);
    expect(asked).toEqual([]);
    await stood(townParts, AHEAD_AFTER + 10);
    expect(asked).toEqual(["torch", "watch"]);
  }, timeLimit(120_000));

  it("are not in the cold open's town, however long it stands", async () => {
    await stood(townPartsWith(COLD_TOWN), AHEAD_AFTER * 5);
    expect(asked).toEqual([]);
  }, timeLimit(120_000));

  it("are still loaded when one is wanted, in a town that loads none ahead", async () => {
    HAND_SWITCH.on = true;
    await stood(townPartsWith({ armsAhead: false }), AHEAD_AFTER * 2);
    expect(asked).toEqual(["torch"]);
  }, timeLimit(120_000));
});
