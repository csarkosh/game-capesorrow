/**
 * The hard rule for the keeper's per-tick and per-frame checks (`farKeep.ts`): with every far window a body needs held, nothing is asked or let go, so 300,000 ticks' ensure (`ensureOne`), the frames' list of bodies and step, and the
 * samples a tick makes beside them grow the heap by under 0.5 MB and make no minor collection, with call folding off (as `farNoAlloc.test.ts` holds it for the lookups); and the same loop over a function that makes an object does not pass.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { AT, createFarKeeper, type FarKeeper } from "../../src/farKeep.js";
import { ensureFarFor } from "../../src/sim/roadside/farHold.js";
import { farHeld } from "../../src/sim/roadside/farWalk.js";
import { padAtU, stopsFor } from "../../src/sim/roadside/lookup.js";

v8.setFlagsFromString("--expose_gc");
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

describe("the keeper's checks' heap, once every window a body needs is held", () => {
  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 ticks' ensure, frames' step and samples, and the same loop over a function that makes an object fails it", async () => {
    stopsFor(SEED);
    // The bodies sweep z 44,000 to 48,000 (whole metres: a whole number is not a heap number): every window within the drop reach of all of them is held, so nothing is asked and nothing let go.
    ensureFarFor(SEED, 44000 - 16000, 48000 + 16000);
    for (let w = 3; w <= 7; w++) expect(farHeld(SEED, w), `window ${w}`).toBe(true);
    const asks = { n: 0 };
    const keeper: FarKeeper = createFarKeeper({ ask: () => (asks.n++, true), relay: () => undefined, drop: () => undefined }, () => 0);
    const zs = new Int32Array(4001);
    for (let i = 0; i < zs.length; i++) zs[i] = 44000 + i;
    const m = zs.length;
    const ticks = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const z = zs[i % m] as number;
        AT[0] = z;
        if (keeper.ensureOne(SEED)) sink++;
        sink += padAtU(SEED, 14, z) + padAtU(SEED, 8, z + 3);
        if ((i & 1) === 0) {
          keeper.begin();
          AT[0] = z;
          keeper.add();
          AT[0] = z + 7;
          keeper.add();
          keeper.step(SEED);
        }
      }
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const z = zs[i % m] as number;
        KEEP[i & 63] = { a: z * 1.5, b: z };
        AT[0] = z;
        if (keeper.ensureOne(SEED)) sink++;
        sink += padAtU(SEED, 14, z);
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(ticks, 100_000);
      await cost(made, 100_000);
    }
    const a = await cost(ticks, 300_000);
    const o = await cost(made, 300_000);
    expect(asks.n, "nothing was asked").toBe(0);
    expect(a.minors, `ensure, step, samples: grew ${(a.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(a.grew, "ensure, step, samples").toBeLessThan(0.5e6);
    expect(o.grew >= 0.5e6 || o.minors > 0, `the loop that makes an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
    keeper.release(SEED);
  }, 240_000);
});
