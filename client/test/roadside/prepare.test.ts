/**
 * `prepareStops`, `installStops` and `stopsPrepared`: the hooks' shape. A table is typed arrays and numbers, so it crosses a worker's boundary as it is (a structured clone is what a message makes);
 * what is installed is the same table, a table that is not whole or not the world's is refused, and a world's table is taken once.
 */
import { describe, expect, it, vi } from "vitest";

async function thread(): Promise<{ prepare: typeof import("../../src/sim/roadside/prepare.js"); stops: typeof import("../../src/sim/roadside/stops.js"); lookup: typeof import("../../src/sim/roadside/lookup.js") }> {
  vi.resetModules();
  await import("../../src/terrain.js");
  return { prepare: await import("../../src/sim/roadside/prepare.js"), stops: await import("../../src/sim/roadside/stops.js"), lookup: await import("../../src/sim/roadside/lookup.js") };
}

describe("prepare and install", () => {
  it("makes a table that is typed arrays and numbers only, installs a clone of it as the world's, and answers as it does", async () => {
    const t = await thread();
    const seed = 7;
    expect(t.prepare.stopsPrepared(seed)).toBe(false);
    const made = t.prepare.prepareStops(seed);
    for (const [key, v] of Object.entries(made)) expect(typeof v === "number" || ArrayBuffer.isView(v), key).toBe(true);
    const clone = structuredClone(made);
    expect(clone).toEqual(made);
    expect(t.stops.stopsDigest(clone)).toBe(t.stops.stopsDigest(made));
    expect(t.prepare.installStops(seed, clone)).toBe(true);
    expect(t.prepare.stopsPrepared(seed)).toBe(true);
    expect(t.prepare.installStops(seed, structuredClone(made)), "a world's table is taken once").toBe(false);
    expect(t.stops.stopsDigest(t.lookup.stopsFor(seed))).toBe(t.stops.stopsDigest(made));
    // A stop's middle is that stop.
    const u = (made.near[0] as number) + (made.depth[0] as number) / 2;
    expect(t.lookup.roadsideAtU(seed, u, made.z[0] as number)).toBe(0);
  }, 60000);

  it("refuses what is not whole or not the world's, and installs nothing", async () => {
    const t = await thread();
    const made = t.prepare.prepareStops(1);
    expect(t.prepare.installStops(2, structuredClone(made)), "another world's").toBe(false);
    expect(t.prepare.installStops(1, null)).toBe(false);
    expect(t.prepare.installStops(1, 5)).toBe(false);
    expect(t.prepare.installStops(1, { ...made, z: new Float64Array(made.n + 1) }), "an array of the wrong length").toBe(false);
    expect(t.prepare.installStops(1, { ...made, index: new Int32Array(3) }), "an index of the wrong length").toBe(false);
    expect(t.prepare.installStops(1, { ...made, kind: Array.from(made.kind) }), "a plain array for a typed one").toBe(false);
    expect(t.prepare.stopsPrepared(1)).toBe(false);
    expect(t.prepare.installStops(1, made)).toBe(true);
  }, 60000);
});
