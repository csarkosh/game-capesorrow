/**
 * The hard rule for the forest's cells: nothing is allocated by `cellHash`, `gladeIn`, `gladeInto` or `gladeNear`, which a terrain sample may ask. Held two ways.
 *
 * (a) A source test over the four hot functions: no object or array literal, no `new`, arrow function, `function`, spread, template, collection method, and no call but the ones listed.
 * (b) A heap test: 300,000 calls of `gladeNear` at integer places prepared beforehand (half inside glades, half outside) grow the heap by under 0.5 MB and make no minor collection; it is proven
 *     able to fail by a copy that returns a record (`gladeNearBoxed`).
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { GLADE_R, gladeInto, gladeNear } from "../../src/sim/forest/cells.js";
import { valleyZAt } from "@csarkosh/engine/sim/olympic";
import { GLADE_RADIUS } from "../../src/sim/forest/tunables.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/cells.ts", import.meta.url), "utf8");

const HOT = ["cellHash", "gladeIn", "gladeInto", "inValley", "gladeNear"];
// `fillAxis` is the cold fill of a valley axis, asked once for each (seed, valley): it is not hot and may allocate; the tests warm it before they measure.
const CALLABLE = new Set(["cellHash", "gladeInto", "inValley", "fillAxis", "floor", "Math.floor", "imul", "Math.imul", "round", "Math.round"]);

/** The body of `export function name(...)`, with its comments taken out: from its first brace to the closing brace in column 0. */
function bodyOf(name: string): string {
  const start = SOURCE.indexOf(`export function ${name}(`);
  expect(start, `${name} is in cells.ts`).toBeGreaterThanOrEqual(0);
  const open = SOURCE.indexOf("{\n", start);
  const close = SOURCE.indexOf("\n}\n", open);
  return SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/];

describe("the hot functions' source", () => {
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

  it("is sound about what it rejects: each of the offenders is found in a sample of source", () => {
    const samples = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.get(seed);", "const h = function () {};", "const s = `${u}`;"];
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

/** Integer places, half inside a glade's reach and half outside every glade, prepared beforehand. */
function places(): { xs: Int32Array; zs: Int32Array } {
  const xs: number[] = [];
  const zs: number[] = [];
  let inside = 0;
  let outside = 0;
  for (let i = 0; i < 60 && (inside < 4000 || outside < 4000); i++) for (let j = -30; j < 30; j++) {
    if (gladeInto(SEED, i, j)) {
      const cx = Math.round(GLADE_R[0] as number);
      const cz = Math.round(GLADE_R[1] as number);
      if (inside < 4000) {
        for (const [dx, dz] of [[0, 0], [5, 3], [-10, 10], [GLADE_RADIUS, 0], [0, -17]] as const) {
          xs.push(cx + dx);
          zs.push(cz + dz);
          inside++;
        }
      }
      if (outside < 4000) {
        xs.push(cx + 60);
        zs.push(cz - 70);
        outside++;
      }
    } else if (outside < 4000) {
      xs.push(128 + 512 * i + 256);
      zs.push(512 * j + 256);
      outside++;
    }
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs) };
}

/** `gladeNear` as a mutant: the same answer, as a record that is made anew at every call. */
function gladeNearBoxed(seed: number, x: number, z: number): { near: boolean; d2: number } {
  const near = gladeNear(seed, x, z);
  return { near, d2: GLADE_R[2] as number };
}

describe("the cells' heap", () => {
  it("has the place's valleys registered, so the table of axes is in the measure", () => {
    expect(valleyZAt(SEED, 0)).not.toBeNull();
  });

  it("answers, in the places measured: about half are near a glade", () => {
    const { xs, zs } = places();
    let near = 0;
    for (let i = 0; i < xs.length; i++) if (gladeNear(SEED, xs[i] as number, zs[i] as number)) near++;
    expect(xs.length).toBeGreaterThan(5000);
    expect(near).toBeGreaterThan(xs.length / 4);
    expect(near).toBeLessThan((xs.length * 3) / 4);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 calls of gladeNear", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    const stage = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (gladeNear(SEED, xs[j] as number, zs[j] as number)) sink += 1;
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
      await cost(stage, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const real = await cost(stage, 300_000);
    process.stderr.write(`gladeNear: grew ${(real.grew / 1e6).toFixed(3)} MB, ${real.minors} minors (the loop alone: ${(bare.grew / 1e6).toFixed(3)} MB, ${bare.minors} minors)` + "\n");
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(real.minors, `gladeNear: grew ${(real.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(real.grew, `gladeNear (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over gladeNearBoxed fails it", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const r = gladeNearBoxed(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = r;
        if (r.near) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    process.stderr.write(`gladeNearBoxed: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`+"\n");
    expect(o.grew >= 0.5e6 || o.minors > 0, `a record: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});
