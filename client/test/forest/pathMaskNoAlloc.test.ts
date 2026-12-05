/**
 * The hard rule for the path band's distance: `pathDistance` allocates nothing, hit or miss. Held two ways: (a) a source test over `pathDistance` and the helper under it (no object or array literal, no `new`,
 * closure, spread, template or collection call); (b) a heap test: 300,000 asks at integer places prepared beforehand, half far from any path and half within the band, grow the heap by under 0.5 MB and
 * make no minor collection; a mutant that boxes a record on each ask fails it.
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { LINK_EAST, LINK_NORTH, PATH_R, linkIn, linkStationInto, linkStations } from "../../src/sim/forest/path.js";
import { PATH_D, pathNear } from "../../src/sim/forest/pathMask.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/pathMask.ts", import.meta.url), "utf8");

function body(name: string): string {
  const start = SOURCE.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const open = SOURCE.indexOf("{\n", start);
  const close = SOURCE.indexOf("\n}\n", open);
  return SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("pathNear's source", () => {
  it("makes no closure, array, object, spread, template or collection", () => {
    for (const name of ["pathNear", "linkInto"]) {
      const b = body(name);
      expect(b.length).toBeGreaterThan(50);
      for (const re of [/\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /(=|return|\(|,|:|\?)\s*\{/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/]) expect(b, `${name} ${re}`).not.toMatch(re);
    }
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

/** Integer places: `near` on and beside paths (within the band), `far` well away from every path. */
function places(): { nx: Int32Array; nz: Int32Array; fx: Int32Array; fz: Int32Array } {
  const nx: number[] = [];
  const nz: number[] = [];
  const fx: number[] = [];
  const fz: number[] = [];
  for (let i = 0; i < 20; i++) for (let j = -10; j < 10; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
    if (!linkIn(SEED, i, j, kind)) continue;
    const n = linkStations(SEED, i, j, kind);
    for (let k = 0; k < n; k += 7) {
      linkStationInto(SEED, i, j, kind, k);
      const x = Math.round(PATH_R[0] as number);
      const z = Math.round(PATH_R[1] as number);
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [-1, 1]] as const) {
        nx.push(x + dx);
        nz.push(z + dz);
      }
      fx.push(x + 40);
      fz.push(z + 47);
    }
  }
  for (let q = 0; q < 2000; q++) {
    fx.push(128 + 512 * (q % 30) + 7 + (q % 13));
    fz.push(512 * ((q * 7) % 40) - 5000 + 3 * q);
  }
  return { nx: Int32Array.from(nx), nz: Int32Array.from(nz), fx: Int32Array.from(fx), fz: Int32Array.from(fz) };
}

function ask(xs: Int32Array, zs: Int32Array, mutant: boolean): (n: number) => number {
  const m = xs.length;
  return (n) => {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      const j = i % m;
      const near = pathNear(SEED, xs[j] as number, zs[j] as number);
      if (mutant) KEEP[i & 63] = { d: PATH_D[0], i };
      sink += near ? 1 : 0;
    }
    return sink;
  };
}

describe("the path distance's heap", () => {
  it("finds the band where it is measured and nothing far away", () => {
    const p = places();
    expect(p.nx.length).toBeGreaterThan(1000);
    let hit = 0;
    for (let i = 0; i < p.nx.length; i++) if (pathNear(SEED, p.nx[i] as number, p.nz[i] as number)) hit++;
    expect(hit).toBeGreaterThan(p.nx.length * 0.99);
    let far = 0;
    for (let i = 0; i < p.fx.length; i++) if (!pathNear(SEED, p.fx[i] as number, p.fz[i] as number)) far++;
    expect(far).toBeGreaterThan(p.fx.length * 0.9);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks, half far and half in the band", async () => {
    const p = places();
    const xs = new Int32Array(p.nx.length + p.fx.length);
    const zs = new Int32Array(xs.length);
    for (let i = 0; i < xs.length; i++) {
      const near = i % 2 === 0;
      const k = i >> 1;
      xs[i] = near ? (p.nx[k % p.nx.length] as number) : (p.fx[k % p.fx.length] as number);
      zs[i] = near ? (p.nz[k % p.nz.length] as number) : (p.fz[k % p.fz.length] as number);
    }
    const real = ask(xs, zs, false);
    for (let r = 0; r < 6; r++) await cost(real, 100_000);
    const o = await cost(real, 300_000);
    process.stderr.write(`pathNear: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: a mutant that keeps a record of each answer fails it", async () => {
    const p = places();
    const bad = ask(p.nx, p.nz, true);
    for (let r = 0; r < 4; r++) await cost(bad, 100_000);
    const o = await cost(bad, 300_000);
    process.stderr.write(`mutant: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.grew >= 0.5e6 || o.minors > 0).toBe(true);
  }, 120_000);
});
