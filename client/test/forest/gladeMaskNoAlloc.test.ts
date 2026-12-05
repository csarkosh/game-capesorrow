/**
 * The hard rule for the glade's mask: nothing is allocated where a point is in no glade's reach (the input mask itself is returned), and what a hit costs is measured. Held three ways:
 *
 * (a) a source test over `gladeFeatureMask`: no `new`, arrow function, `function`, array literal, spread or collection call, and no object literal in its body (a hit returns one module-level object) (the hit's return, which is a reused module-level object, so none);
 * (b) a heap test: 300,000 asks at integer places prepared beforehand, all outside every glade's reach, grow the heap by under 0.5 MB and make no minor collection; a mutant that returns `{ ...mask }`
 *     on a miss fails it;
 * (c) the same over places all inside glades, and again over places in a foot path's band and places in a glade and a band at once: the hit returns one reused object, so it too makes no minor collection (see the function's note for why that is safe).
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { LINK_EAST, LINK_NORTH, PATH_R, linkIn, linkStationInto, linkStations } from "../../src/sim/forest/path.js";
import { pathNear } from "../../src/sim/forest/pathMask.js";
import { gladeFeatureMask } from "../../src/sim/forest/gladeMask.js";
import { beyondTown } from "../../src/sim/town/clearing.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/gladeMask.ts", import.meta.url), "utf8");

function body(): string {
  const start = SOURCE.indexOf("export function gladeFeatureMask(");
  const open = SOURCE.indexOf("{\n", start);
  const close = SOURCE.indexOf("\n}\n", open);
  return SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("gladeFeatureMask's source", () => {
  it("makes no closure, array, spread or collection, and no object literal in its body (a hit returns one module-level object)", () => {
    const b = body();
    expect(b.length).toBeGreaterThan(50);
    for (const re of [/\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/]) expect(b, String(re)).not.toMatch(re);
    const literals = b.match(/(=|return|\(|,|:|\?)\s*\{/g) ?? [];
    expect(literals.length).toBe(0);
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
const INPUT: FeatureMask = { tree: 1, clutter: 1, meadow: 0, bare: 0 };

/** Integer places: `inside` are inside glades' reach beyond the town, `outside` are in no glade's reach. */
function places(): { ix: Int32Array; iz: Int32Array; ox: Int32Array; oz: Int32Array } {
  const ix: number[] = [];
  const iz: number[] = [];
  const ox: number[] = [];
  const oz: number[] = [];
  for (let i = 0; i < 60 && ix.length < 4000; i++) for (let j = -30; j < 30; j++) {
    if (gladeInto(SEED, i, j)) {
      const cx = Math.round(GLADE_R[0] as number);
      const cz = Math.round(GLADE_R[1] as number);
      if (!beyondTown(SEED, cx, cz)) continue;
      for (const [dx, dz] of [[0, 0], [5, 3], [-10, 10], [14, 0], [0, -17]] as const) {
        ix.push(cx + dx);
        iz.push(cz + dz);
      }
      ox.push(cx + 60);
      oz.push(cz - 70);
    } else {
      ox.push(128 + 512 * i + 256);
      oz.push(512 * j + 256);
    }
  }
  // A miss is a miss of the band too: a place that happens to lie on a foot path is left out.
  const keep = ox.map((_, q) => !pathNear(SEED, ox[q] as number, oz[q] as number));
  return { ix: Int32Array.from(ix), iz: Int32Array.from(iz), ox: Int32Array.from(ox.filter((_, q) => keep[q])), oz: Int32Array.from(oz.filter((_, q) => keep[q])) };
}

function ask(xs: Int32Array, zs: Int32Array, mutant: boolean): (n: number) => number {
  const m = xs.length;
  return (n) => {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      const j = i % m;
      const r = mutant ? { ...gladeFeatureMask(SEED, xs[j] as number, zs[j] as number, INPUT) } : gladeFeatureMask(SEED, xs[j] as number, zs[j] as number, INPUT);
      if (mutant) KEEP[i & 63] = r;
      sink += r.tree;
    }
    return sink;
  };
}

/** Integer places on and beside paths: `band` away from any glade's disc, `both` at the glades' ends of paths (inside a disc and a band). */
function pathPlaces(): { bx: Int32Array; bz: Int32Array; gx: Int32Array; gz: Int32Array } {
  const bx: number[] = [];
  const bz: number[] = [];
  const gx: number[] = [];
  const gz: number[] = [];
  for (let i = 0; i < 25; i++) for (let j = -12; j < 12; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
    if (!linkIn(SEED, i, j, kind)) continue;
    const n = linkStations(SEED, i, j, kind);
    for (let k = 0; k < n; k += 9) {
      linkStationInto(SEED, i, j, kind, k);
      const x = Math.round(PATH_R[0] as number);
      const z = Math.round(PATH_R[1] as number);
      if (!beyondTown(SEED, x, z)) continue;
      const both = k < 4 || k > n - 5;
      for (const [dx, dz] of [[0, 0], [1, 0], [0, -1]] as const) {
        (both ? gx : bx).push(x + dx);
        (both ? gz : bz).push(z + dz);
      }
    }
    linkStationInto(SEED, i, j, kind, 2);
    const x = Math.round(PATH_R[0] as number);
    const z = Math.round(PATH_R[1] as number);
    if (beyondTown(SEED, x, z)) for (const [dx, dz] of [[0, 0], [1, 1], [-1, 0]] as const) {
      gx.push(x + dx);
      gz.push(z + dz);
    }
  }
  return { bx: Int32Array.from(bx), bz: Int32Array.from(bz), gx: Int32Array.from(gx), gz: Int32Array.from(gz) };
}

describe("the glade mask's heap", () => {
  it("is open on a miss and shut on a hit, in the places measured", () => {
    const p = places();
    expect(p.ix.length).toBeGreaterThan(2000);
    for (let i = 0; i < p.ox.length; i++) expect(gladeFeatureMask(SEED, p.ox[i] as number, p.oz[i] as number, INPUT)).toBe(INPUT);
    let shut = 0;
    for (let i = 0; i < p.ix.length; i += 5) if (gladeFeatureMask(SEED, p.ix[i] as number, p.iz[i] as number, INPUT).tree === 0) shut++;
    expect(shut).toBe(p.ix.length / 5);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 misses", async () => {
    const p = places();
    const real = ask(p.ox, p.oz, false);
    // The miss's code is still being compiled for its first million or so asks (measured: 0.14 to 0.18 MB per 300,000 until the sixth run of 300,000, then 0.001 for forty runs): warmed past it.
    for (let r = 0; r < 50; r++) await cost(real, 100_000);
    const o = await cost(real, 300_000);
    process.stderr.write(`miss: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors` + "\n");
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.05e6);
  }, 120_000);

  it("would see an allocation: a mutant that copies the mask on a miss fails it", async () => {
    const p = places();
    const bad = ask(p.ox, p.oz, true);
    for (let r = 0; r < 4; r++) await cost(bad, 100_000);
    const o = await cost(bad, 300_000);
    process.stderr.write(`mutant: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors` + "\n");
    expect(o.grew >= 0.5e6 || o.minors > 0, `grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);

  it("makes no minor collection in 300,000 hits", async () => {
    const p = places();
    const hit = ask(p.ix, p.iz, false);
    for (let r = 0; r < 6; r++) await cost(hit, 100_000);
    const o = await cost(hit, 300_000);
    process.stderr.write(`hit: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors` + "\n");
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 120_000);

  it("makes no minor collection in 300,000 hits in a path's band", async () => {
    const p = pathPlaces();
    expect(p.bx.length).toBeGreaterThan(500);
    for (let i = 0; i < p.bx.length; i += 3) expect(gladeFeatureMask(SEED, p.bx[i] as number, p.bz[i] as number, INPUT)).not.toBe(INPUT);
    const hit = ask(p.bx, p.bz, false);
    for (let r = 0; r < 6; r++) await cost(hit, 100_000);
    const o = await cost(hit, 300_000);
    process.stderr.write(`band hit: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 120_000);

  it("makes no minor collection in 300,000 hits in a glade's disc and a band at once", async () => {
    const p = pathPlaces();
    expect(p.gx.length).toBeGreaterThan(100);
    for (let i = 0; i < p.gx.length; i++) expect(gladeFeatureMask(SEED, p.gx[i] as number, p.gz[i] as number, INPUT).tree).toBe(0);
    const hit = ask(p.gx, p.gz, false);
    for (let r = 0; r < 6; r++) await cost(hit, 100_000);
    const o = await cost(hit, 300_000);
    process.stderr.write(`both hit: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 120_000);
});
