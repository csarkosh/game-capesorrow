/**
 * The hard rule for a beach access's way down: nothing is allocated per walker step, per terrain sample or per frame by what the walked ground and the feature mask ask of the way (`stopStepsNear`, `waysOf` of
 * `wayStops.ts`, `wayDistanceAt` of `lookup.ts`), and no walker's step or sample ever makes the ways or the table. Held three ways, as `groundNoAlloc.test.ts` holds the stage:
 *
 * (a) a source test over the hot functions: no object or array literal, no `new`, arrow function, spread, template, `Map`, `Set` or collection method, and no call but the ones listed;
 * (b) a heap test: 300,000 asks at integer places on the stairs, beside them, on the lots and far from any stop grow the heap by under 0.5 MB and make no minor collection; it is proven able to fail (a mutant that
 *     makes an object or an array at each ask fails it);
 * (c) a thread that was not given the world's table answers null and makes nothing.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it, vi } from "vitest";
import { WAY_R, stopsFor, wayDistanceAt, wayNear } from "../../src/sim/roadside/lookup.js";
import { WAY_STRIDE, W_FX, W_FZ, W_HX, W_HZ } from "../../src/sim/roadside/stair.js";
import { waysOf, stopStepsNear } from "../../src/sim/roadside/wayStops.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { BEACH } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

const WAYS = readFileSync(new URL("../../src/sim/roadside/wayStops.ts", import.meta.url), "utf8");
const LOOKUP = readFileSync(new URL("../../src/sim/roadside/lookup.ts", import.meta.url), "utf8");

/** The hot functions: every function a walker's step, a feature mask's ask or a frame may call, by file. */
const HOT: readonly [string, string][] = [
  ["wayStops.ts", "stopStepsNear"],
  ["wayStops.ts", "waysOf"],
  ["lookup.ts", "wayNear"],
];
const CALLABLE = new Set(["adopt", "floor", "Math.floor", "sqrt", "Math.sqrt", "waysSwitch"]);

/** The body of `export function name(...)`, with its comments taken out: from its first brace to the closing brace in column 0. */
function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/];

describe("the hot functions' source", () => {
  for (const [file, name] of HOT) {
    it(`${name} (${file}) makes no object, array, closure, spread or collection and calls only what is listed`, () => {
      const body = bodyOf(file === "lookup.ts" ? LOOKUP : WAYS, name);
      expect(body.length).toBeGreaterThan(10);
      for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
        const callee = m[1] as string;
        if (callee === "if" || callee === "for" || callee === "while") continue;
        expect(CALLABLE.has(callee), `${name} calls ${callee}`).toBe(true);
      }
    });
  }

  it("is sound about what it rejects: each of the offenders is found in a sample of source", () => {
    const samples = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.get(seed);", "const h = function () {};", "const s = `${u}`;"];
    const hits = samples.filter((src) => OFFENDERS.some((re) => re.test(`{\n  ${src}\n}\n`)));
    expect(hits).toEqual(samples);
  });
});

v8.setFlagsFromString("--expose_gc");
// The hot lookups are held to allocate nothing wherever V8 does not fold a call into its caller (it does not always, and it varies from run to run), so the loops below are compiled with that folding off:
// a function that hands back a fraction then allocates in every run, not in some. Set here, before any loop runs; the flag is this process's only (vitest runs each file in its own forked process).
v8.setFlagsFromString("--max-inlined-bytecode-size=0");
const gcNow = vm.runInNewContext("gc") as () => void;

/** What `n` calls of `run` cost the heap: the bytes it grew by from a collected heap and the minor collections it made. */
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
const KEEP: unknown[] = new Array(64).fill(null);

/** Integer places: along each beach access's way (the head to the foot, on the line and a metre either side), at the crossing and in the lot, and far from any stop. */
function places(): { xs: Int32Array; zs: Int32Array } {
  const t = stopsFor(SEED);
  installStops(SEED, walked(SEED).table);
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < t.n; i++) {
    if (t.kind[i] !== BEACH) continue;
    const o = i * WAY_STRIDE;
    const hx = t.wayAt[o + W_HX] as number;
    const hz = t.wayAt[o + W_HZ] as number;
    const fx = t.wayAt[o + W_FX] as number;
    const fz = t.wayAt[o + W_FZ] as number;
    for (let k = 0; k <= 24; k++) for (const d of [-9, -1, 0, 1, 9]) {
      xs.push(Math.round(hx + ((fx - hx) * k) / 24 + d));
      zs.push(Math.round(hz + ((fz - hz) * k) / 24));
    }
  }
  for (let z = -19000; z < 19000; z += 331) {
    xs.push(-100);
    zs.push(z);
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs) };
}

describe("the ways' heap", () => {
  it("answers, in the places measured: some are on a way's steps and some are in a feature mask's reach", () => {
    const { xs, zs } = places();
    waysOf(SEED);
    let steps = 0;
    let near = 0;
    for (let i = 0; i < xs.length; i++) {
      if (stopStepsNear(SEED, xs[i] as number, zs[i] as number) !== null) steps++;
      if (wayDistanceAt(SEED, xs[i] as number, zs[i] as number) < 12) near++;
    }
    expect(xs.length).toBeGreaterThan(400);
    expect(steps).toBeGreaterThan(xs.length / 4);
    expect(near).toBeGreaterThan(xs.length / 4);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of the steps and of the distance, as the same loop over nothing", async () => {
    const { xs, zs } = places();
    waysOf(SEED);
    const m = xs.length;
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (stopStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
        if (wayNear(SEED, xs[j] as number, zs[j] as number) && (WAY_R[0] as number) < 12) sink += 1;
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += (xs[j] as number) > (zs[j] as number) ? -1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(ask, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const asked = await cost(ask, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, `the asks (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object or an array fails it", async () => {
    const { xs, zs } = places();
    waysOf(SEED);
    const m = xs.length;
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const d = wayDistanceAt(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { d: d * 1.5, at: j };
        sink += d < 12 ? 1 : 0;
      }
      return sink;
    };
    const arr = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = stopStepsNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = [s, j * 1.5];
        sink += s !== null ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) {
      await cost(made, 100_000);
      await cost(arr, 100_000);
    }
    const o = await cost(made, 300_000);
    const a = await cost(arr, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
    expect(a.grew >= 0.5e6 || a.minors > 0, `an array: grew ${(a.grew / 1e6).toFixed(3)} MB, ${a.minors} minors`).toBe(true);
  }, 120_000);
});

describe("a walker's step never builds the ways or the table", () => {
  it("answers null where the thread was not given the table, and makes nothing", async () => {
    vi.resetModules();
    const walks = { n: 0 };
    vi.doMock("../../src/sim/roadside/walk.js", async (original) => {
      const real = (await original()) as typeof import("../../src/sim/roadside/walk.js");
      return { ...real, walkWorld: (seed: number) => (walks.n++, real.walkWorld(seed)) };
    });
    await import("../../src/terrain.js");
    const lookup = await import("../../src/sim/roadside/lookup.js");
    const ways = await import("../../src/sim/roadside/wayStops.js");
    expect(lookup.held(SEED)).toBe(false);
    for (let z = -2000; z <= 2000; z += 13) {
      expect(ways.stopStepsNear(SEED, -300, z)).toBeNull();
      expect(lookup.wayDistanceAt(SEED, -300, z)).toBe(Infinity);
    }
    expect(walks.n, "the walk was not run").toBe(0);
    expect(lookup.held(SEED), "no table is made by asking").toBe(false);
  });
});
