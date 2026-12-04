/**
 * The hard rule: nothing is allocated per terrain sample by the stops' lookup. Held two ways.
 *
 * (a) A source test over the named hot functions of `lookup.ts`: no object or array literal, no `new`, no arrow function or `function`, no spread, no `Map`, `Set`, array or object method,
 *     and no call but the ones listed (`use`, which is out of line and is the table's making, and `Math.floor`).
 * (b) A heap test: 300,000 calls of `roadsideAt` (and as many of `roadsideAtU`), at integer places in and around the pads prepared beforehand (an integer is passed with no box; a double passed
 *     to a function that is not inlined is boxed by its caller, and the engine's own ground makes about 30 bytes a sample on its own, so it is this layer that is measured), grow the heap by
 *     under 0.5 MB and make no minor collection. It is proven able to fail: the same harness over a lookup that makes an object, or an array, fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { roadsideAt, roadsideAtU, stopsFor } from "../../src/sim/roadside/lookup.js";
import { SLOT } from "../../src/sim/roadside/tunables.js";

const SOURCE = readFileSync(new URL("../../src/sim/roadside/lookup.ts", import.meta.url), "utf8");

/** The hot functions of the lookup: every function a terrain sample could call. */
const HOT = ["roadsideAt", "roadsideAtU", "stopKind", "stopSlot", "stopSide", "stopStation", "stopNear", "stopDepth", "stopLength", "stopCut", "stopHeight"];
const CALLABLE = new Set(["use", "floor", "Math.floor"]);

/** The body of `export function name(...)`, with its comments taken out: from its first brace to the closing brace in column 0. */
function bodyOf(name: string): string {
  const start = SOURCE.indexOf(`export function ${name}(`);
  expect(start, `${name} is in lookup.ts`).toBeGreaterThanOrEqual(0);
  const open = SOURCE.indexOf("{\n", start);
  const close = SOURCE.indexOf("\n}\n", open);
  return SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("the hot functions' source", () => {
  for (const name of HOT) {
    it(`${name} makes no object, array, closure, spread or collection`, () => {
      const body = bodyOf(name);
      expect(body.length).toBeGreaterThan(10);
      expect(body, "an object literal").not.toMatch(/(=|return|\(|,|:|\?)\s*\{/);
      expect(body, "an array literal").not.toMatch(/(=|return|\(|,|:|\?)\s*\[/);
      expect(body, "new").not.toMatch(/\bnew\b/);
      expect(body, "an arrow function").not.toMatch(/=>/);
      expect(body, "a function expression").not.toMatch(/\bfunction\b/);
      expect(body, "a spread").not.toMatch(/\.\.\./);
      expect(body, "a template string").not.toMatch(/`/);
      expect(body, "a Map, Set or object method").not.toMatch(/\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
        const callee = m[1] as string;
        if (callee === "if" || callee === "for" || callee === "while") continue;
        expect(CALLABLE.has(callee), `${name} calls ${callee}`).toBe(true);
      }
    });
  }

  it("is sound about what it rejects: each of the offenders is found in a sample of source", () => {
    const offenders = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.get(seed);", "const h = function () {};"];
    const hits = offenders.filter((src) => {
      const body = `{\n  ${src}\n}\n`;
      return (
        /(=|return|\(|,|:|\?)\s*\{/.test(body) ||
        /(=|return|\(|,|:|\?)\s*\[/.test(body) ||
        /\bnew\b/.test(body) ||
        /=>/.test(body) ||
        /\bfunction\b/.test(body) ||
        /\.\.\./.test(body) ||
        /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(/.test(body)
      );
    });
    expect(hits).toEqual(offenders);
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
  minors = 0;
  const before = v8.getHeapStatistics().used_heap_size;
  const sink = run(n);
  const grew = v8.getHeapStatistics().used_heap_size - before;
  await new Promise((r) => setImmediate(r));
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

const SEED = 20261121;

describe("the lookup's heap", () => {
  /** Integer places, prepared beforehand: in each pad and around it, on the road, and far from any stop. */
  function places(): { xs: Int32Array; zs: Int32Array; us: Int32Array } {
    const t = stopsFor(SEED);
    const xs: number[] = [];
    const zs: number[] = [];
    const us: number[] = [];
    for (let i = 0; i < t.n; i++) {
      const zc = t.z[i] as number;
      for (let dz = -70; dz <= 70; dz += 14) {
        for (const u of [-40, -10, 0, 12, 25, 40, 55, 70]) {
          const z = Math.round(zc + dz);
          const f = z / 10 - t.cxFirst;
          const k = Math.floor(f);
          const cx = (t.cx[k] as number) + ((t.cx[k + 1] as number) - (t.cx[k] as number)) * (f - k);
          xs.push(Math.round(cx) + u);
          zs.push(z);
          us.push(u);
        }
      }
    }
    for (let z = -19000; z < 19000; z += 331) {
      xs.push(500);
      zs.push(z);
      us.push(500);
    }
    return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), us: Int32Array.from(us) };
  }

  it("is told what stops there are: places in the pads", () => {
    const { xs, zs } = places();
    let hits = 0;
    for (let i = 0; i < xs.length; i++) if (roadsideAt(SEED, xs[i] as number, zs[i] as number) >= 0) hits++;
    expect(xs.length).toBeGreaterThan(1500);
    expect(hits, "places a stop's reach holds").toBeGreaterThan(xs.length / 4);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 calls of roadsideAt and of roadsideAtU, as the same loop over a lookup that makes nothing", async () => {
    const { xs, zs, us } = places();
    const m = xs.length;
    const viaX = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += roadsideAt(SEED, xs[j] as number, zs[j] as number);
      }
      return sink;
    };
    const viaU = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += roadsideAtU(SEED, us[j] as number, zs[j] as number);
      }
      return sink;
    };
    // The loop alone, over a function that reads the same arrays and makes nothing.
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += (xs[j] as number) > (zs[j] as number) ? -1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(viaX, 100_000);
      await cost(viaU, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const x = await cost(viaX, 300_000);
    const u = await cost(viaU, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(x.minors, `roadsideAt: grew ${(x.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(x.grew, `roadsideAt (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
    expect(u.minors, `roadsideAtU: grew ${(u.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(u.grew, `roadsideAtU`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over a lookup that makes an object or an array fails it", async () => {
    const { us, zs } = places();
    const m = us.length;
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const o = { u: (us[j] as number) * 1.5, z: zs[j] as number };
        sink += sink > 1e18 ? o.u : 0;
        KEEP[i & 63] = o;
      }
      return sink;
    };
    const arr = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const a = [(us[j] as number) * 1.5, zs[j] as number];
        sink += sink > 1e18 ? (a[0] as number) : 0;
        KEEP[i & 63] = a;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) {
      await cost(made, 100_000);
      await cost(arr, 100_000);
    }
    const o = await cost(made, 300_000);
    const a = await cost(arr, 300_000);
    // Either the heap grew by 0.5 MB or more, or a minor collection ran.
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
    expect(a.grew >= 0.5e6 || a.minors > 0, `an array: grew ${(a.grew / 1e6).toFixed(3)} MB, ${a.minors} minors`).toBe(true);
    void SLOT;
  }, 120_000);
});

const KEEP: unknown[] = new Array(64).fill(null);
