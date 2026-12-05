/**
 * The hard rule for the cabin's steps' ask (`forestStepsNear` of `sim/forest/cabinSteps.ts`): nothing is allocated per walker step, per terrain sample or per frame by the ask, whether it misses (nearly every ask), finds a glade with no
 * cabin, or finds a cabin already made. Held two ways, as `test/roadside/wayNoAlloc.test.ts` holds the stops' ask:
 * (a) a source test over the function: no object or array literal, no `new`, arrow, spread, template, collection method or `Map`, and no call but the ones listed;
 * (b) a heap test: 300,000 asks (a third far from any glade, a third in glades without a cabin, a third at cabins already made) grow the heap by under 0.5 MB and make no minor collection, and a mutant that allocates per ask fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { forestPlace } from "../../src/sim/forest/record.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/cabinSteps.ts", import.meta.url), "utf8");

/** The body of `export function name(...)`, with its comments taken out. */
function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];
const CALLABLE = new Set(["gladeNear", "floor", "ENTRIES.get", "entryFor"]);

describe("the cabin steps' ask, in source", () => {
  it("makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = bodyOf(SOURCE, "forestStepsNear");
    expect(body.length).toBeGreaterThan(100);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(CALLABLE.has(callee), `forestStepsNear calls ${callee}`).toBe(true);
    }
  });

  it("is sound about what it rejects: each offender is found in a sample of source", () => {
    const samples = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.set(seed);", "const h = function () {};", "const s = `${u}`;"];
    const hits = samples.filter((src) => OFFENDERS.some((re) => re.test(`{\n  ${src}\n}\n`)));
    expect(hits).toEqual(samples);
  });
});

v8.setFlagsFromString("--expose_gc");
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

/** Integer places: far from any glade, in glades with no cabin (camps, empty glades), and at cabins (made on the first ask here). */
function places(): { xs: Int32Array; zs: Int32Array; far: number; empty: number; cabin: number } {
  const far: number[] = [];
  const none: number[] = [];
  const cabin: number[] = [];
  for (let i = 1; i < 8; i++) {
    for (let j = -6; j < 6; j++) {
      const plan = cabinPlan(SEED, i, j);
      if (plan !== null) {
        for (const [dx, dz] of [[0, 0], [2, 1], [-3, 2], [4, -4], [6, 0], [0, 7], [-5, -5]] as const) cabin.push(Math.round(plan.x + dx), Math.round(plan.z + dz));
        far.push(Math.round(plan.x + 80), Math.round(plan.z), Math.round(plan.x), Math.round(plan.z - 90));
        continue;
      }
      forestPlace(SEED, i, j);
      if (!gladeInto(SEED, i, j)) continue;
      const x = GLADE_R[0] as number;
      const z = GLADE_R[1] as number;
      for (const [dx, dz] of [[0, 0], [3, 3], [-6, 2], [9, -9], [12, 12]] as const) none.push(Math.round(x + dx), Math.round(z + dz));
    }
  }
  const take = (a: number[], n: number): number[] => {
    const out: number[] = [];
    for (let k = 0; k < n; k++) out.push(a[(k * 2) % a.length] as number, a[((k * 2) % a.length) + 1] as number);
    return out;
  };
  const m = Math.min(cabin.length, none.length, far.length) / 2 > 60 ? 300 : 60;
  const all = [...take(far, m), ...take(none, m), ...take(cabin, m)];
  const xs: number[] = [];
  const zs: number[] = [];
  for (let k = 0; k < all.length; k += 2) {
    xs.push(all[k] as number);
    zs.push(all[k + 1] as number);
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), far: m, empty: m, cabin: m };
}

describe("the cabin steps' heap", () => {
  it("answers in the places measured: some far (null), some in a glade with no cabin (null), some at a cabin made", () => {
    const p = places();
    let hit = 0;
    for (let i = 0; i < p.xs.length; i++) if (forestStepsNear(SEED, p.xs[i] as number, p.zs[i] as number) !== null) hit++;
    expect(p.xs.length).toBe(3 * p.far);
    expect(hit).toBeGreaterThan(p.cabin / 2);
    expect(hit).toBeLessThan(p.xs.length - p.far);
    for (let i = 0; i < p.far; i++) expect(forestStepsNear(SEED, p.xs[i] as number, p.zs[i] as number)).toBeNull();
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (forestStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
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
    console.log(`cabin steps heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors; loop alone ${(bare.grew / 1e6).toFixed(3)} MB, ${bare.minors} minors`);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, `the asks (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object or an array fails it", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = forestStepsNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { s, at: j * 1.5 };
        sink += s !== null ? 1 : 0;
      }
      return sink;
    };
    const arr = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = forestStepsNear(SEED, xs[j] as number, zs[j] as number);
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

/** Integer places inside the glades of camps (made on the first ask here): at the centre and out to 9 m, where the camp's steps answer, and 12 m, beyond its reach. */
function campPlaces(): { xs: Int32Array; zs: Int32Array; near: number } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 1; i < 8; i++) {
    for (let j = -6; j < 6; j++) {
      const plan = campPlan(SEED, i, j);
      if (plan === null) continue;
      for (const [dx, dz] of [[0, 0], [2, 1], [-3, 2], [4, -4], [6, 0], [0, 7], [-5, -5], [12, 12]] as const) {
        xs.push(Math.round(plan.x + dx));
        zs.push(Math.round(plan.z + dz));
      }
    }
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), near: xs.length };
}

describe("the camp steps' heap (the same ask, in a warmed camp's glade)", () => {
  it("answers with a camp's steps at the camp and null past its reach", () => {
    const { xs, zs } = campPlaces();
    expect(xs.length).toBeGreaterThan(40);
    let hit = 0;
    for (let i = 0; i < xs.length; i++) if (forestStepsNear(SEED, xs[i] as number, zs[i] as number) !== null) hit++;
    expect(hit).toBeGreaterThan(xs.length / 2);
    expect(hit).toBeLessThan(xs.length);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs } = campPlaces();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (forestStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    console.log(`camp steps heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors`);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, "the asks").toBeLessThan(0.5e6);
  }, 120_000);
});
