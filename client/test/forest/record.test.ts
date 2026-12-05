/**
 * The forest's record of a cell's place (`sim/forest/record.ts`): asked twice it is made once; evicted and made again it is the same to the bit; a thread that asks in another order agrees; far cells
 * call no valley function; no two neighbours share kind and variant; and the held ask allocates nothing (a source test and a heap test, proven able to fail).
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it, vi } from "vitest";
import { gladeIn } from "../../src/sim/forest/cells.js";
import { KIND_NONE, WHY_FAR, WHY_NO_GLADE, WHY_PLACE } from "../../src/sim/forest/kinds.js";
import * as rec from "../../src/sim/forest/record.js";
import { FOREST_MAX_X, POOL, forestPlace, placesMade } from "../../src/sim/forest/record.js";
import { FOREST_ORIGIN_X, FOREST_CELL } from "../../src/sim/forest/tunables.js";

const SEED = 20261121;

type Rec = { kind: number; variant: number; facing: number; why: number; x: number; z: number; h: number };
/** A slot's record, copied out (the slot is reused). */
function snap(m: typeof rec, s: number): Rec {
  return { kind: m.PLACE_KIND[s] as number, variant: m.PLACE_VARIANT[s] as number, facing: m.PLACE_FACING[s] as number, why: m.PLACE_WHY[s] as number, x: m.PLACE_X[s] as number, z: m.PLACE_Z[s] as number, h: m.PLACE_H[s] as number };
}
const same = (a: Rec, b: Rec): boolean => a.kind === b.kind && a.variant === b.variant && a.facing === b.facing && a.why === b.why && Object.is(a.x, b.x) && Object.is(a.z, b.z) && Object.is(a.h, b.h);

/** Forty distinct cells, in a spread that holds glades and places. */
function forty(): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < 8; i++) for (let j = -3; j < 2; j++) out.push([i + 2, j]);
  return out;
}

describe("the record", () => {
  it("asked twice, makes nothing the second time and gives the same slot", () => {
    const s = forestPlace(SEED, 5, 1);
    const made = placesMade();
    expect(forestPlace(SEED, 5, 1)).toBe(s);
    expect(placesMade()).toBe(made);
  });

  it("evicted by 40 other cells and asked again: the same record to the bit, made again", () => {
    const first = snap(rec, forestPlace(SEED, 4, -1));
    for (const [i, j] of forty()) forestPlace(SEED, i, j);
    const made = placesMade();
    const again = snap(rec, forestPlace(SEED, 4, -1));
    expect(placesMade()).toBe(made + 1);
    expect(same(first, again)).toBe(true);
  });

  it("40 cells asked in reverse order on a fresh module give equal records", async () => {
    const cells = forty();
    const fwd = cells.map(([i, j]) => snap(rec, forestPlace(SEED, i, j)));
    vi.resetModules();
    await import("../../src/terrain.js");
    const fresh = (await import("../../src/sim/forest/record.js")) as typeof rec;
    const back: Rec[] = [];
    for (let k = cells.length - 1; k >= 0; k--) {
      const [i, j] = cells[k] as [number, number];
      back.push(snap(fresh, fresh.forestPlace(SEED, i, j)));
    }
    back.reverse();
    for (let k = 0; k < cells.length; k++) expect(same(fwd[k] as Rec, back[k] as Rec), `cell ${String(cells[k])}`).toBe(true);
    expect(fresh.placesMade()).toBe(cells.length);
  });

  it("a glade past FOREST_MAX_X is WHY_FAR, and no valley function is asked", async () => {
    vi.resetModules();
    const calls = { n: 0 };
    vi.doMock("@csarkosh/engine/sim/olympic", async (original) => {
      const real = (await original()) as typeof import("@csarkosh/engine/sim/olympic");
      return {
        ...real,
        inlandRoadAt: (...a: Parameters<typeof real.inlandRoadAt>) => (calls.n++, real.inlandRoadAt(...a)),
        inlandRoadValley: (...a: Parameters<typeof real.inlandRoadValley>) => (calls.n++, real.inlandRoadValley(...a)),
      };
    });
    await import("../../src/terrain.js");
    const m = (await import("../../src/sim/forest/record.js")) as typeof rec;
    const iFar = Math.floor((FOREST_MAX_X - FOREST_ORIGIN_X) / FOREST_CELL) + 1;
    let n = 0;
    for (let i = iFar; i < iFar + 40; i++) for (let j = -10; j < 10; j++) {
      const s = m.forestPlace(SEED, i, j);
      if (gladeIn(SEED, i, j)) {
        expect(m.PLACE_WHY[s]).toBe(WHY_FAR);
        n++;
      } else expect(m.PLACE_WHY[s]).toBe(WHY_NO_GLADE);
      expect(m.PLACE_KIND[s]).toBe(KIND_NONE);
    }
    expect(n).toBeGreaterThan(300);
    expect(calls.n, "valley functions called").toBe(0);
    // The wrapper is in force: near cells do reach the valley functions.
    for (let i = 2; i < 30; i++) for (let j = -10; j < 10; j++) m.forestPlace(SEED, i, j);
    expect(calls.n, "valley functions called for near cells").toBeGreaterThan(0);
    vi.doUnmock("@csarkosh/engine/sim/olympic");
    vi.resetModules();
  });

  it("no place has a neighbour (the eight cells round it) that is a place of the same kind and variant", () => {
    const grid = new Map<string, Rec>();
    for (let i = 0; i <= 18; i++) for (let j = -11; j <= 10; j++) grid.set(`${i},${j}`, snap(rec, forestPlace(SEED, i, j)));
    let places = 0;
    for (let i = 0; i <= 17; i++) for (let j = -10; j <= 9; j++) {
      const a = grid.get(`${i},${j}`) as Rec;
      if (a.why !== WHY_PLACE) continue;
      places++;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const b = grid.get(`${i + di},${j + dj}`) as Rec | undefined;
        if (b === undefined || b.why !== WHY_PLACE) continue;
        expect(a.kind === b.kind && a.variant === b.variant, `cells ${i},${j} and ${i + di},${j + dj}`).toBe(false);
      }
    }
    expect(places).toBeGreaterThan(20);
  });
});

const SOURCE = readFileSync(new URL("../../src/sim/forest/record.ts", import.meta.url), "utf8");

function bodyOf(name: string): string {
  const start = SOURCE.indexOf(`export function ${name}(`);
  expect(start, `${name} is in record.ts`).toBeGreaterThanOrEqual(0);
  const open = SOURCE.indexOf("{\n", start);
  const close = SOURCE.indexOf("\n}\n", open);
  return SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/];

describe("the held ask's source", () => {
  for (const name of ["held", "forestPlace"]) {
    it(`${name} makes no object, array, closure, spread or collection`, () => {
      const body = bodyOf(name);
      expect(body.length).toBeGreaterThan(10);
      for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
        const callee = m[1] as string;
        if (callee === "if" || callee === "for" || callee === "while") continue;
        expect(["held", "make"].includes(callee), `${name} calls ${callee}`).toBe(true);
      }
    });
  }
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


/** Eight cells, held by the pool (fewer than its slots). */
const EIGHT: [number, number][] = [[2, 0], [3, 0], [4, 0], [2, 1], [3, 1], [4, 1], [2, -1], [3, -1]];

describe("the held ask's heap", () => {
  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks over 8 held cells", async () => {
    expect(EIGHT.length).toBeLessThan(POOL);
    const is = Int32Array.from(EIGHT.map((c) => c[0]));
    const js = Int32Array.from(EIGHT.map((c) => c[1]));
    for (let k = 0; k < 8; k++) forestPlace(SEED, is[k] as number, js[k] as number);
    const made = placesMade();
    const stage = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const k = i & 7;
        sink += forestPlace(SEED, is[k] as number, js[k] as number);
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const k = i & 7;
        sink += (is[k] as number) > (js[k] as number) ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(stage, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const real = await cost(stage, 300_000);
    process.stderr.write(`forestPlace: grew ${(real.grew / 1e6).toFixed(3)} MB, ${real.minors} minors (the loop alone: ${(bare.grew / 1e6).toFixed(3)} MB, ${bare.minors} minors)\n`);
    expect(placesMade(), "no record was made by the held asks").toBe(made);
    expect(bare.minors).toBe(0);
    expect(real.minors, `forestPlace: grew ${(real.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(real.grew, "forestPlace").toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes a record fails it", async () => {
    const KEEP: unknown[] = new Array(64).fill(null);
    const is = Int32Array.from(EIGHT.map((c) => c[0]));
    const js = Int32Array.from(EIGHT.map((c) => c[1]));
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const k = i & 7;
        const s = forestPlace(SEED, is[k] as number, js[k] as number);
        const r = { s, kind: rec.PLACE_KIND[s] as number };
        KEEP[i & 63] = r;
        sink += r.s;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    process.stderr.write(`forestPlace boxed: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.grew >= 0.5e6 || o.minors > 0, `a record: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});
