/**
 * The hard rule for a gas station's cliff keep (`groundStop.ts`, `stopKeepD`, which `place.ts` hands the engine's `cliffKeepD`): nothing is allocated per terrain sample. The record the engine reads is one object whose three
 * fields read a register, so that answering it makes no object and stores no double in a field. Held two ways, as `groundNoAlloc.test.ts` holds the ground stage: a source test over the function, and a heap test of 300,000
 * samples in and around the gas lots (the same loop over a function that makes an object fails it).
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { stopKeepD } from "../../src/sim/roadside/groundStop.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padAtU, stopsFor } from "../../src/sim/roadside/lookup.js";
import { GAS } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
installStops(SEED, walked(SEED).table);
const GROUND = readFileSync(new URL("../../src/sim/roadside/groundStop.ts", import.meta.url), "utf8");

/** The body of `export function name(...)`, with its comments taken out: from its first brace to the closing brace in column 0. */
function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(/];
const CALLABLE = new Set(["floor", "readingWithoutStops", "readingSite", "padAtU", "loadPad", "smootherstepInto", "sqrt"]);

describe("stopKeepD's source", () => {
  it("makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = bodyOf(GROUND, "stopKeepD");
    expect(body.length).toBeGreaterThan(200);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(CALLABLE.has(callee), `stopKeepD calls ${callee}`).toBe(true);
    }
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

const KEEP: unknown[] = new Array(64).fill(null);

/** Integer places in and around each gas station's pad, far side and bank, and far from any stop. */
function places(): { us: Int32Array; zs: Int32Array } {
  const t = stopsFor(SEED);
  const us: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < t.n; i++) {
    if (t.kind[i] !== GAS) continue;
    const zc = Math.round(t.z[i] as number);
    for (let dz = -60; dz <= 60; dz += 5) for (const u of [-20, 0, 12, 29, 31, 35, 42, 49, 51, 55, 60, 65, 70, 75, 85]) {
      us.push(u);
      zs.push(zc + dz);
    }
  }
  for (let z = -19000; z < 19000; z += 331) {
    us.push(40);
    zs.push(z);
  }
  return { us: Int32Array.from(us), zs: Int32Array.from(zs) };
}

describe("stopKeepD's heap", () => {
  it("answers in the places measured: some are kept entirely, some on the ramp, some leave the town's keep", () => {
    const { us, zs } = places();
    let on = 0;
    let ramp = 0;
    let none = 0;
    for (let i = 0; i < us.length; i++) {
      const k = stopKeepD(SEED, us[i] as number, 0, zs[i] as number);
      if (k === null) none++;
      else if (k.v === 0) on++;
      else ramp++;
    }
    expect(on, "on a flat").toBeGreaterThan(20);
    expect(ramp, "on the ramp").toBeGreaterThan(20);
    expect(none, "left to the town's").toBeGreaterThan(us.length / 3);
    void padAtU;
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 samples, reading all three fields", async () => {
    const { us, zs } = places();
    const m = us.length;
    const stage = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const k = stopKeepD(SEED, us[j] as number, 0.1, zs[j] as number);
        if (k !== null) sink += k.v + k.dx + k.dz;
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
    const kept = await cost(stage, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(kept.minors, `stopKeepD: grew ${(kept.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(kept.grew, `stopKeepD (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over a keep that makes a record fails it", async () => {
    const { us, zs } = places();
    const m = us.length;
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const k = stopKeepD(SEED, us[j] as number, 0.1, zs[j] as number);
        if (k !== null) {
          KEEP[i & 63] = { v: k.v * 1.5, dx: k.dx * 1.5, dz: k.dz * 1.5 };
          sink += 1;
        }
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `a record: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});
