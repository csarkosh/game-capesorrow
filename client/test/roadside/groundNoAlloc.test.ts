/**
 * The hard rule for a pull-off's ground: nothing is allocated per terrain sample by the stage (`groundStop.ts`) or the lookup it reads (`padAt`, `padAtU`, `loadPad`, `offsetAt`), and no sample ever
 * builds the stops' table. Held three ways:
 *
 * (a) a source test over the hot functions: no object or array literal, no `new`, arrow function, spread, template, `Map`, `Set` or collection method, and no call but the ones listed (the engine's
 *     the stage reads the grade line from the nodes read when the table was held (`loadGrade`) and lays the engine's corridor and the railroad's bank width in numbers, because the engine's `roadGradeAt` and
 *     `corridorInto` answer a record of doubles that is made anew at every store: measured, they cost the stage 21 bytes a sample;
 * (b) a heap test: 300,000 samples of `padGroundInto`, at integer places (an integer is passed with no box: the engine's own ground makes about 30 bytes a sample on its own, so it is this layer that is
 *     measured) in each pad, round it, on its bank and far from any, grow the heap by under 0.5 MB and make no minor collection; it is proven able to fail (a mutant that makes an object or an array, and a
 *     mutation of the stage's own source, said in the report: `padGroundInto` made to keep a record per sample, which the test fails with the figure given there);
 * (c) a thread that was not given the world's table makes none in a sample: `padAtU` answers -1 and counts the miss.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it, vi } from "vitest";
import { padGroundInto, PAD_GROUND_R } from "../../src/sim/roadside/groundStop.js";
import { missed, padAt, padAtU, stopsFor } from "../../src/sim/roadside/lookup.js";
import { LOT_KIND_MASK } from "../../src/sim/roadside/tunables.js";

const GROUND = readFileSync(new URL("../../src/sim/roadside/groundStop.ts", import.meta.url), "utf8");
const LOOKUP = readFileSync(new URL("../../src/sim/roadside/lookup.ts", import.meta.url), "utf8");

/** The hot functions: every function a terrain sample, a car's step or a frame may call, by file. */
const HOT: readonly [string, string][] = [
  ["groundStop.ts", "padGroundInto"],
  ["lookup.ts", "padAt"],
  ["lookup.ts", "padAtU"],
  ["lookup.ts", "loadPad"],
  ["lookup.ts", "loadGrade"],
  ["lookup.ts", "offsetAt"],
];
const CALLABLE = new Set([
  "adopt",
  "floor",
  "Math.floor",
  "sqrt",
  "readingWithoutStops",
  "readingSite",
  "padAtU",
  "loadPad",
  "loadGrade",
  "smootherstepInto",
]);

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
      const body = bodyOf(file === "lookup.ts" ? LOOKUP : GROUND, name);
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

/** Integer places: in each pull-off's pad, on its bank, between the pad and the bed, and far from any stop; each with the road's offset and z. */
function places(): { us: Int32Array; zs: Int32Array } {
  const t = stopsFor(SEED);
  const us: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < t.n; i++) {
    if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 0) continue;
    const zc = Math.round(t.z[i] as number);
    for (let dz = -60; dz <= 60; dz += 6) for (const u of [-20, 0, 3, 6, 8, 10, 15, 19, 21, 25, 30, 40, 55]) {
      us.push(u);
      zs.push(zc + dz);
    }
  }
  for (let z = -19000; z < 19000; z += 331) {
    us.push(12);
    zs.push(z);
  }
  return { us: Int32Array.from(us), zs: Int32Array.from(zs) };
}

describe("the stage's heap", () => {
  it("answers, in the places measured: some are in a pad's reach and some change the ground", () => {
    stopsFor(SEED);
    const { us, zs } = places();
    let hits = 0;
    for (let i = 0; i < us.length; i++) if (padAtU(SEED, us[i] as number, zs[i] as number) >= 0) hits++;
    let laid = 0;
    for (let i = 0; i < us.length; i++) if (padGroundInto(SEED, zs[i] as number, us[i] as number, 0, 60, 0, 0)) laid++;
    expect(us.length).toBeGreaterThan(1500);
    expect(hits).toBeGreaterThan(us.length / 4);
    expect(laid, "places the stage lays ground at").toBeGreaterThan(us.length / 8);
    expect(typeof PAD_GROUND_R[0]).toBe("number");
    void padAt;
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 samples of padGroundInto, as the same loop over a stage that makes nothing", async () => {
    const { us, zs } = places();
    const m = us.length;
    const stage = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (padGroundInto(SEED, zs[j] as number, us[j] as number, 0, 60, 0, 0)) sink += 1;
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += (us[j] as number) > (zs[j] as number) ? -1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(stage, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const laid = await cost(stage, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(laid.minors, `padGroundInto: grew ${(laid.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(laid.grew, `padGroundInto (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over a stage that makes an object or an array fails it", async () => {
    const { us, zs } = places();
    const m = us.length;
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (padGroundInto(SEED, zs[j] as number, us[j] as number, 0, 60, 0, 0)) {
          const o = { h: (PAD_GROUND_R[0] as number) * 1.5, dz: PAD_GROUND_R[2] as number };
          KEEP[i & 63] = o;
          sink += 1;
        }
      }
      return sink;
    };
    const arr = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (padGroundInto(SEED, zs[j] as number, us[j] as number, 0, 60, 0, 0)) {
          KEEP[i & 63] = [(PAD_GROUND_R[0] as number) * 1.5, PAD_GROUND_R[2] as number];
          sink += 1;
        }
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

describe("a sample never builds the table", () => {
  it("answers no stop and counts the ask where the thread was not given the table, and makes none", async () => {
    vi.resetModules();
    const walks = { n: 0 };
    vi.doMock("../../src/sim/roadside/walk.js", async (original) => {
      const real = (await original()) as typeof import("../../src/sim/roadside/walk.js");
      return { ...real, walkWorld: (seed: number) => (walks.n++, real.walkWorld(seed)) };
    });
    await import("../../src/terrain.js");
    const lookup = await import("../../src/sim/roadside/lookup.js");
    const ground = await import("../../src/sim/roadside/groundStop.js");
    const before = lookup.missed();
    expect(lookup.held(SEED)).toBe(false);
    for (let z = -2000; z <= 2000; z += 13) {
      expect(lookup.padAtU(SEED, 12, z)).toBe(-1);
      expect(lookup.padAt(SEED, 500, z)).toBe(-1);
      expect(ground.padGroundInto(SEED, z, 12, 0, 60, 0, 0)).toBe(false);
      ground.padPavedDistance(SEED, 500, z);
    }
    expect(walks.n, "the walk was not run").toBe(0);
    expect(lookup.held(SEED), "no table is made by asking").toBe(false);
    expect(lookup.missed() - before, "each ask is counted").toBeGreaterThan(300);
    void missed;
  });
});
