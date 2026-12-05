/**
 * The question (asked at places off the bed by more than the bucket's span of the road's z: a place near it asks the engine, which makes an object per ask) the car's surface asks of every valley's road inland (`onValleyRoad`, called from `car/surface.ts` each car step): with the valleys' starts held (`valleyRoad.ts`), asks at integer places over the highway, the coast between valleys and the roads inland of valleys
 * -3 to 3 grow the heap by under 0.5 MB and make no minor collection in 300,000 asks, with call folding off (as `farNoAlloc.test.ts` holds the far stops'); the same loop over a function that makes an object does not pass.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { inlandRoadAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { onValleyRoad, roadStartX } from "../../src/sim/town/valleyRoad.js";

v8.setFlagsFromString("--expose_gc");
// Call folding off, as `padNoAlloc.test.ts` does: set before any loop runs, for this process only.
v8.setFlagsFromString("--max-inlined-bytecode-size=0");
const gcNow = vm.runInNewContext("gc") as () => void;
async function cost(run: (n: number) => number, n: number): Promise<{ grew: number; minors: number }> {
  let minors = 0;
  const watch = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  });
  watch.observe({ entryTypes: ["gc"] });
  gcNow();
  await new Promise((r) => setImmediate(r));
  watch.takeRecords();
  minors = 0;
  const before = v8.getHeapStatistics().used_heap_size;
  const sink = run(n);
  const grew = v8.getHeapStatistics().used_heap_size - before;
  await new Promise((r) => setImmediate(r));
  for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

const SEED = 20261121;
const KEEP: unknown[] = new Array(64).fill(null);

describe("the valleys' road question's heap across the valleys' roads", () => {
  function setup(): { xs: Int32Array; zs: Int32Array; inland: number } {
    const xs: number[] = [];
    const zs: number[] = [];
    // The highway and the coast between the valleys: far along it, in and out of the valleys' bands.
    for (let z = -30000; z <= 30000; z += 53) for (const u of [-9, 0, 4, 12, 40]) {
      xs.push(Math.round(roadCenterX(SEED, z) + u));
      zs.push(z);
    }
    let inland = 0;
    // The roads inland of valleys -3 to 3: on the centre line and beside it, from before the start to far up the valley.
    for (const k of [-3, -2, -1, 0, 1, 2, 3]) {
      const s = roadStartX(SEED, k);
      if (s === Infinity) continue;
      for (let dx = -50; dx <= 20000; dx += dx < 400 ? 7 : 211) {
        const x = Math.round(s + dx);
        const r = inlandRoadAt(SEED, k, x);
        if (r === null) continue;
        for (const dz of [-250, -100, 100, 250]) {
          xs.push(x);
          zs.push(Math.round(r.centreZ + dz));
          inland++;
        }
      }
    }
    return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), inland };
  }

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks, and the same loop over a function that makes an object fails it", async () => {
    const { xs, zs, inland } = setup();
    const m = xs.length;
    expect(inland).toBeGreaterThan(1000);
    // Off the bed by 100 m and more the question is false (the highway's own samples may meet a road's bed at its junction).
    for (let j = m - inland; j < m; j++) expect(onValleyRoad(SEED, xs[j] as number, zs[j] as number)).toBe(false);
    const surface = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (onValleyRoad(SEED, xs[j] as number, zs[j] as number)) sink++;
      }
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const o = { a: (xs[j] as number) * 1.5, b: zs[j] as number };
        KEEP[i & 63] = o;
        if (onValleyRoad(SEED, xs[j] as number, zs[j] as number)) sink++;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(surface, 100_000);
      await cost(made, 100_000);
    }
    const a = await cost(surface, 300_000);
    const o = await cost(made, 300_000);
    expect(a.minors, `onValleyRoad: grew ${(a.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(a.grew, "onValleyRoad").toBeLessThan(0.5e6);
    expect(o.grew >= 0.5e6 || o.minors > 0, `the loop that makes an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);
});
