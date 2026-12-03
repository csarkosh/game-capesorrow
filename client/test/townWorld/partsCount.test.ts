import { describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { createForest } from "@csarkosh/engine/sim/forest";
import type { TownBatch } from "../../src/game/town/townGeometry.js";
import "../../src/assets.js";
import "../../src/terrain.js";

/**
 * The town's count for a loading screen (`RenderSide.parts`). The geometry is stood in for by three batches of a layer
 * the fake engine draws nothing of (panes that read the frame behind them, which this host keeps none of), so the build
 * runs through without a device and without making the whole town.
 */
const geometry = vi.hoisted(() => ({ batches: 3 }));
vi.mock("../../src/game/town/townGeometry.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/townGeometry.js")>();
  return {
    ...real,
    *townGeometry(): Slices<TownBatch[]> {
      // One slice of geometry before the batches are known, as the real builder takes many.
      yield;
      const arrays = { positions: new Float32Array(9), normals: new Float32Array(9), colors: new Float32Array(12), indices: new Uint32Array(3), surface: new Float32Array(0) };
      return Array.from({ length: geometry.batches }, (_, i) => ({ cx: i, cz: 0, layer: "through", arrays }) as unknown as TownBatch);
    },
  };
});

// The texture arrays: the real ones, which the fake engine cannot make, or a set whose images the test lands one by one.
const images = vi.hoisted(() => ({ fake: false, pending: 0 }));
vi.mock("../../src/game/town/townTextures.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/townTextures.js")>();
  return {
    ...real,
    createTownTextures: (...args: Parameters<typeof real.createTownTextures>) =>
      images.fake ? { color: {}, data: {}, done: new Promise<boolean>(() => undefined), pending: () => images.pending } : real.createTownTextures(...args),
  };
});

const { townParts } = await import("../../src/game/town/townParts.js");
const { TOWN_IMAGES } = await import("../../src/game/town/townTextures.js");
const viewKeysModule = await import("../../src/game/car/viewKeys.js");

function fakeHost(): { host: RenderHost; begun: Slices[] } {
  const begun: Slices[] = [];
  const host = {
    tier: "low",
    chained: true,
    forest: createForest(20261121),
    jobs: { begin: (_o: object, slices: Slices) => begun.push(slices), cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined },
  } as unknown as RenderHost;
  return { host, begun };
}

const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;

describe("the town's count of its parts", () => {
  it("is null before its batches are known, and the count after", () => {
    const { host, begun } = fakeHost();
    const { side } = townParts(host);
    expect(side.parts?.()).toBeNull();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    side.late(fakeMake);
    warn.mockRestore();
    const job = begun[0] as Slices;
    // Building, the batches not yet known: no count, though the town waits on something.
    expect(job.next().done).toBe(false);
    expect(side.parts?.()).toBeNull();
    expect(side.waiting()).toBe(1);
    // The batches known: the count is every batch (the fake engine made no texture arrays, so no images are waited on).
    for (let r = job.next(); r.done !== true; r = job.next()) expect(side.parts?.()).toBe(3);
    expect(side.parts?.()).toBe(3);
    expect(side.waiting()).toBe(0);
    side.releaseBodies();
    side.release();
  });

  it("counts the texture images the town waits on with its batches", () => {
    images.fake = true;
    images.pending = TOWN_IMAGES;
    try {
      const { host, begun } = fakeHost();
      const { side } = townParts(host);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      side.late(fakeMake);
      const job = begun[0] as Slices;
      expect(job.next().done).toBe(false);
      expect(side.parts?.()).toBeNull();
      // Two images in before the batches are known: the count is all of them all the same, and the two count as made.
      images.pending = TOWN_IMAGES - 2;
      for (let r = job.next(); r.done !== true; r = job.next());
      warn.mockRestore();
      expect(TOWN_IMAGES).toBeGreaterThan(0);
      expect(side.parts?.()).toBe(3 + TOWN_IMAGES);
      expect(side.waiting()).toBe(TOWN_IMAGES - 2);
      images.pending = 0;
      expect(side.waiting()).toBe(0);
      expect(side.parts?.()).toBe(3 + TOWN_IMAGES);
      side.releaseBodies();
      side.release();
    } finally {
      images.fake = false;
    }
  });

  it("clears a scene's script on release, so a scene that ends without its own cleanup leaves the keys and the gauges alone", () => {
    const { VIEW_SCRIPT, VIEW_SEEN } = viewKeysModule;
    const { host } = fakeHost();
    const { side } = townParts(host);
    VIEW_SCRIPT.set([{ at: 0, shot: 4 }], 22);
    expect(VIEW_SCRIPT.active()).toBe(true);
    side.releaseBodies();
    side.release();
    expect(VIEW_SCRIPT.active()).toBe(false);
    expect(VIEW_SEEN.cine).toBe(false);
  });
});
