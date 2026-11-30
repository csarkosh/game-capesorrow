import { describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { createForest } from "@csarkosh/engine/sim/forest";
import type { TownBatch } from "../../src/game/town/townGeometry.js";
import "../../src/assets.js";
import "../../src/terrain.js";

/**
 * The town's count for a loading screen (`RenderSide.parts`). The geometry is stood in for by three batches of a layer
 * the fake engine draws nothing of (glass, with no texture arrays to wear), so the build runs through without a device
 * and without making the whole town.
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
      return Array.from({ length: geometry.batches }, (_, i) => ({ cx: i, cz: 0, layer: "glass", arrays }) as unknown as TownBatch);
    },
  };
});

const { townParts } = await import("../../src/game/town/townParts.js");

function fakeHost(): { host: RenderHost; begun: Slices[] } {
  const begun: Slices[] = [];
  const host = {
    tier: "low",
    chained: true,
    forest: createForest(20261121),
    jobs: { begin: (_o: object, slices: Slices) => begun.push(slices), cancel: () => undefined },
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
});
