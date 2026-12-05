/**
 * The hard rule for what the car asks of the pull-offs (`sim/roadside/pad.ts`): nothing is allocated per car step. A source test over the hot functions (no object, array, closure, spread or collection, and only the
 * calls listed), and a heap test: 300,000 asks of each (the surface under a wheel, the knock, the wall) at integer places in the pads and round them, with cars and hulls made beforehand, grow the heap by under 0.5 MB and
 * make no minor collection; it is proven able to fail by the same loops over a function that makes an object.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import type { Car } from "../../src/sim/car/types.js";
import { constrainPad, padKnock, padSurfaceAtU, padsOf, stationSurfaceAtU } from "../../src/sim/roadside/pad.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";
import { LOT_KIND_MASK } from "../../src/sim/roadside/tunables.js";

const SOURCE = readFileSync(new URL("../../src/sim/roadside/pad.ts", import.meta.url), "utf8");
const HOT = ["padSurfaceAtU", "stationSurfaceAtU", "padKnock", "padTouching", "constrainPad", "padsOf", "padsFor", "lowerBound", "touchesThing"];
const CALLABLE = new Set(["padAtU", "loadPad", "padsOf", "padsFor", "padsSwitch", "padsOfWindow", "windowFor", "lowerBound", "touchesThing", "pushOut", "each", "floor", "abs", "max", "sqrt"]);
const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/];

function bodyOf(name: string): string {
  const start = SOURCE.search(new RegExp(`(export )?function ${name}\\(`));
  expect(start, `${name} is in pad.ts`).toBeGreaterThanOrEqual(0);
  const open = SOURCE.indexOf("{\n", start);
  const close = SOURCE.indexOf("\n}\n", open);
  return SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("the car's lookups' source", () => {
  for (const name of HOT) {
    it(`${name} makes no object, array, closure, spread or collection and calls only what is listed`, () => {
      const body = bodyOf(name);
      expect(body.length).toBeGreaterThan(10);
      for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
        const callee = m[1] as string;
        if (callee === "if" || callee === "for" || callee === "while") continue;
        expect(CALLABLE.has(callee), `${name} calls ${callee}`).toBe(true);
      }
    });
  }
});

v8.setFlagsFromString("--expose_gc");
// The hot lookups are held to allocate nothing wherever V8 does not fold a call into its caller (it does not always, and it varies from run to run), so the loops below are compiled with that folding off:
// a function that hands back a fraction then allocates in every run, not in some. Set here, before any loop runs; the flag is this process's only (vitest runs each file in its own forked process).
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
  // The collection just asked for is not this run's: its records are taken out before the count starts.
  watch.takeRecords();
  minors = 0;
  const before = v8.getHeapStatistics().used_heap_size;
  const sink = run(n);
  const grew = v8.getHeapStatistics().used_heap_size - before;
  await new Promise((r) => setImmediate(r));
  // An observer is told of its records a turn of the loop after they are queued, which is after this: the ones still queued are counted here, or a collection made by the run would never be.
  for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

const SEED = 20261121;
// Where the tick began, held as numbers made once: a fraction read from a record and handed to a call is a number the caller makes anew (the harness's own cost, not the lookup's).
const FX = 100.37;
const FZ = 0.41;
const FHX = 0.6;
const FHZ = 0.8;
const KEEP: unknown[] = new Array(64).fill(null);

describe("the car's lookups' heap", () => {
  function setup(): { us: Int32Array; zs: Int32Array; cars: Car[]; hulls: { x: number; y: number; z: number }[]; zero: { x: number; y: number; z: number } } {
    const t = stopsFor(SEED);
    padsOf(SEED);
    const us: number[] = [];
    const zs: number[] = [];
    const cars: Car[] = [];
    const hulls: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < t.n; i++) {
      if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 0) continue;
      const zc = Math.round(t.z[i] as number);
      for (let dz = -30; dz <= 30; dz += 6) {
        for (const u of [0, 4, 8, 11, 14, 18, 22, 40]) {
          us.push(u);
          zs.push(zc + dz);
          // A car standing there at 8 m/s, at a fraction of a metre and heading at a slant (a fraction handed to a call that is not folded in is a new number on the heap): a pad's things are asked for by its z; it hits nothing it is clear of.
          cars.push({ id: 1, x: 100 + u + 0.37, y: 0, z: zc + dz + 0.41, hx: 0.6, hz: 0.8, speed: 8, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0] });
          hulls.push({ x: 100 + u + 0.37, y: 0, z: zc + dz + 0.41 });
        }
      }
    }
    return { us: Int32Array.from(us), zs: Int32Array.from(zs), cars, hulls, zero: { x: 0, y: 0, z: 0 } };
  }

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of the surface, the knock and the wall, and a loop over a function that makes an object fails it", async () => {
    const { us, zs, cars, hulls, zero } = setup();
    const m = us.length;
    expect(m).toBeGreaterThan(600);
    const surface = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (padSurfaceAtU(SEED, us[j] as number, zs[j] as number) || stationSurfaceAtU(SEED, us[j] as number, zs[j] as number)) sink++;
      }
      return sink;
    };
    const knock = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const car = cars[j] as Car;
        sink += padKnock(SEED, car, FX, FZ, FHX, FHZ);
      }
      return sink;
    };
    const wall = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (constrainPad(SEED, hulls[j] as { x: number; y: number; z: number }, zero, CAR_RADIUS)) sink++;
      }
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const o = { a: (us[j] as number) * 1.5, b: zs[j] as number };
        KEEP[i & 63] = o;
        sink += padSurfaceAtU(SEED, us[j] as number, zs[j] as number) || stationSurfaceAtU(SEED, us[j] as number, zs[j] as number) ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(surface, 100_000);
      await cost(knock, 100_000);
      await cost(wall, 100_000);
      await cost(made, 100_000);
    }
    const s = await cost(surface, 300_000);
    const k = await cost(knock, 300_000);
    const w = await cost(wall, 300_000);
    const o = await cost(made, 300_000);
    expect(s.minors, `padSurfaceAtU: grew ${(s.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(s.grew, "padSurfaceAtU").toBeLessThan(0.5e6);
    expect(k.minors, `padKnock: grew ${(k.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(k.grew, "padKnock").toBeLessThan(0.5e6);
    expect(w.minors, `constrainPad: grew ${(w.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(w.grew, "constrainPad").toBeLessThan(0.5e6);
    expect(o.grew >= 0.5e6 || o.minors > 0, `the loop that makes an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);
});
