/**
 * The hard rule across the edges of far windows: with the home window and far windows held, the routed lookups (`padAtU`, `padAt`, `wayNear`, the pads' surface, `stopStepsNear`, the car's knock and wall) at integer
 * places and cars about the edge between the home stretch and the first far window, the edges between far windows and the far windows' pads, and past every window, grow the heap by under 0.5 MB and make no minor
 * collection in 300,000 asks of each, with call folding off (as `windowNoAlloc.test.ts` holds it for the home window's edge); and the same loop over a function that makes an object does not pass.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import type { Car } from "../../src/sim/car/types.js";
import { FAR_LENGTH } from "../../src/sim/roadside/farLattice.js";
import { holdFarWindow } from "../../src/sim/roadside/farWalk.js";
import { padAt, padAtU, stopsFor, wayNear } from "../../src/sim/roadside/lookup.js";
import { constrainPad, padKnock, padSurfaceAtU, padsFor, stationSurfaceAtU } from "../../src/sim/roadside/pad.js";
import { stopStepsNear } from "../../src/sim/roadside/wayStops.js";
import { SLOT, SLOT_LAST } from "../../src/sim/roadside/tunables.js";
import { windowsOf } from "../../src/sim/roadside/windows.js";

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
const FX = 100.37;
const FZ = 0.41;
const FHX = 0.6;
const FHZ = 0.8;
const KEEP: unknown[] = new Array(64).fill(null);

describe("the routed lookups' heap across the edges of far windows", () => {
  function setup(): { us: Int32Array; xs: Int32Array; zs: Int32Array; cars: Car[]; hulls: { x: number; y: number; z: number }[]; zero: { x: number; y: number; z: number } } {
    stopsFor(SEED);
    for (const w of [3, 4, 5, -4, -5]) expect(holdFarWindow(SEED, w), `window ${w}`).not.toBeNull();
    const us: number[] = [];
    const xs: number[] = [];
    const zs: number[] = [];
    const cars: Car[] = [];
    const hulls: { x: number; y: number; z: number }[] = [];
    const add = (z: number, u: number): void => {
      us.push(u);
      zs.push(z);
      xs.push(Math.round(100 + u));
      cars.push({ id: 1, x: 100 + u + 0.37, y: 0, z: z + 0.41, hx: 0.6, hz: 0.8, speed: 8, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0] });
      hulls.push({ x: 100 + u + 0.37, y: 0, z: z + 0.41 });
    };
    // The home stretch's far margin, the first far window's start, and the edges between far windows (north and south).
    for (const edge of [(SLOT_LAST + 2) * SLOT, 3 * FAR_LENGTH, 4 * FAR_LENGTH, 5 * FAR_LENGTH, 6 * FAR_LENGTH, -3 * FAR_LENGTH, -4 * FAR_LENGTH, -5 * FAR_LENGTH]) {
      for (let dz = -700; dz <= 700; dz += 7) for (const u of [-12, 8, 14, 22, 40]) add(edge + dz, u);
    }
    for (const win of windowsOf(SEED)) {
      const t = win.table;
      for (let i = 0; i < t.n; i++) for (let dz = -30; dz <= 30; dz += 10) for (const u of [0, 8, 14, 22]) add(Math.round(t.z[i] as number) + dz, u);
    }
    for (let z = -50000; z <= 50000; z += 997) add(z, 12);
    return { us: Int32Array.from(us), xs: Int32Array.from(xs), zs: Int32Array.from(zs), cars, hulls, zero: { x: 0, y: 0, z: 0 } };
  }

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of each lookup, and the same loop over a function that makes an object fails it", async () => {
    const { us, xs, zs, cars, hulls, zero } = setup();
    const m = us.length;
    expect(m).toBeGreaterThan(1500);
    const lookups = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += padAtU(SEED, us[j] as number, zs[j] as number) + padAt(SEED, xs[j] as number, zs[j] as number);
        if (wayNear(SEED, xs[j] as number, zs[j] as number)) sink++;
      }
      return sink;
    };
    const surface = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (padSurfaceAtU(SEED, us[j] as number, zs[j] as number) || stationSurfaceAtU(SEED, us[j] as number, zs[j] as number)) sink++;
      }
      return sink;
    };
    const steps = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (stopStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink++;
      }
      return sink;
    };
    const knock = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const car = cars[j] as Car;
        sink += padKnock(SEED, car, FX, FZ, FHX, FHZ);
        if (constrainPad(SEED, hulls[j] as { x: number; y: number; z: number }, zero, CAR_RADIUS)) sink++;
        if (padsFor(SEED).n < 0) sink++;
      }
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const o = { a: (us[j] as number) * 1.5, b: zs[j] as number };
        KEEP[i & 63] = o;
        sink += padAtU(SEED, us[j] as number, zs[j] as number);
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(lookups, 100_000);
      await cost(surface, 100_000);
      await cost(steps, 100_000);
      await cost(knock, 100_000);
      await cost(made, 100_000);
    }
    const a = await cost(lookups, 300_000);
    const b = await cost(surface, 300_000);
    const c = await cost(steps, 300_000);
    const d = await cost(knock, 300_000);
    const o = await cost(made, 300_000);
    expect(a.minors, `padAt, padAtU, wayNear: grew ${(a.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(a.grew, "padAt, padAtU, wayNear").toBeLessThan(0.5e6);
    expect(b.minors, `the surface: grew ${(b.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(b.grew, "the surface").toBeLessThan(0.5e6);
    expect(c.minors, `stopStepsNear: grew ${(c.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(c.grew, "stopStepsNear").toBeLessThan(0.5e6);
    expect(d.minors, `the knock and the wall: grew ${(d.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(d.grew, "the knock and the wall").toBeLessThan(0.5e6);
    expect(o.grew >= 0.5e6 || o.minors > 0, `the loop that makes an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);
});
