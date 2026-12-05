/** The forest's foot-path curves: where links exist, the ends, spacing, wobble, order independence, and no allocation. */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { LINK_EAST, LINK_NORTH, PATH_END, PATH_R, PATH_STEP, PATH_WOBBLE, linkIn, linkStationInto, linkStations } from "../../src/sim/forest/path.js";

const SEEDS = [20261121, 1, 7];
const KINDS = [LINK_EAST, LINK_NORTH];

type Link = { seed: number; i: number; j: number; kind: number };
function allLinks(seed: number): Link[] {
  const out: Link[] = [];
  for (let i = 0; i < 16; i++) for (let j = -16; j < 16; j++) for (const kind of KINDS) if (linkIn(seed, i, j, kind)) out.push({ seed, i, j, kind });
  return out;
}

function ends(l: Link): { ax: number; az: number; bx: number; bz: number } {
  gladeInto(l.seed, l.i, l.j);
  const ax = GLADE_R[0] as number, az = GLADE_R[1] as number;
  gladeInto(l.seed, l.kind === LINK_EAST ? l.i + 1 : l.i, l.kind === LINK_EAST ? l.j : l.j + 1);
  return { ax, az, bx: GLADE_R[0] as number, bz: GLADE_R[1] as number };
}

function at(l: Link, k: number): [number, number] {
  linkStationInto(l.seed, l.i, l.j, l.kind, k);
  return [PATH_R[0] as number, PATH_R[1] as number];
}

describe("the link's existence", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a link exists exactly where both glades do`, () => {
      let n = 0;
      for (let i = 0; i < 16; i++) for (let j = -16; j < 16; j++) for (const kind of KINDS) {
        const a = gladeInto(seed, i, j);
        const b = gladeInto(seed, kind === LINK_EAST ? i + 1 : i, kind === LINK_EAST ? j : j + 1);
        expect(linkIn(seed, i, j, kind)).toBe(a && b);
        if (a && b) {
          n++;
          expect(linkStations(seed, i, j, kind)).toBeGreaterThan(2);
        } else expect(linkStations(seed, i, j, kind)).toBe(0);
      }
      expect(n).toBeGreaterThan(10);
    });
  }
});

describe("the curve", () => {
  for (const seed of SEEDS) {
    const links = allLinks(seed);
    it(`seed ${seed}: ends sit PATH_END from the centres on the straight line`, () => {
      for (const l of links) {
        const { ax, az, bx, bz } = ends(l);
        const n = linkStations(l.seed, l.i, l.j, l.kind);
        const [x0, z0] = at(l, 0);
        const [x1, z1] = at(l, n - 1);
        expect(Math.hypot(x0 - ax, z0 - az)).toBeCloseTo(PATH_END, 9);
        expect(Math.hypot(x1 - bx, z1 - bz)).toBeCloseTo(PATH_END, 9);
        const len = Math.hypot(bx - ax, bz - az);
        const cross = (x: number, z: number): number => ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / len;
        expect(Math.abs(cross(x0, z0))).toBeLessThan(1e-9);
        expect(Math.abs(cross(x1, z1))).toBeLessThan(1e-9);
      }
    });
    it(`seed ${seed}: spacing 1.6 to 2.6 m, within PATH_WOBBLE of the straight segment`, () => {
      let lo = 9, hi = 0;
      for (const l of links) {
        const { ax, az, bx, bz } = ends(l);
        const len = Math.hypot(bx - ax, bz - az);
        const n = linkStations(l.seed, l.i, l.j, l.kind);
        let [px, pz] = at(l, 0);
        for (let k = 0; k < n; k++) {
          const [x, z] = at(l, k);
          if (k > 0) {
            const d = Math.hypot(x - px, z - pz);
            lo = Math.min(lo, d);
            hi = Math.max(hi, d);
            expect(d).toBeGreaterThan(1.6);
            expect(d).toBeLessThan(2.6);
          }
          const side = Math.abs(((x - ax) * (bz - az) - (z - az) * (bx - ax)) / len);
          expect(side).toBeLessThanOrEqual(PATH_WOBBLE + 1e-9);
          px = x;
          pz = z;
        }
      }
      process.stderr.write(`seed ${seed}: ${links.length} links, spacing ${lo.toFixed(3)} to ${hi.toFixed(3)}\n`);
      expect(PATH_STEP).toBe(2);
    });
    it(`seed ${seed}: the same forwards, backwards and after other links; and it wobbles`, () => {
      const fwd: number[] = [];
      for (const l of links) {
        const n = linkStations(l.seed, l.i, l.j, l.kind);
        for (let k = 0; k < n; k++) fwd.push(...at(l, k));
      }
      const back: number[] = [];
      for (let q = links.length - 1; q >= 0; q--) {
        const l = links[q] as Link;
        const n = linkStations(l.seed, l.i, l.j, l.kind);
        const row: number[] = [];
        for (let k = n - 1; k >= 0; k--) row.unshift(...at(l, k));
        back.unshift(...row);
      }
      expect(back).toEqual(fwd);
      let sum = 0;
      for (const l of links) {
        const { ax, az, bx, bz } = ends(l);
        const len = Math.hypot(bx - ax, bz - az);
        const n = linkStations(l.seed, l.i, l.j, l.kind);
        let big = 0;
        for (let k = 0; k < n; k++) {
          const [x, z] = at(l, k);
          big = Math.max(big, Math.abs(((x - ax) * (bz - az) - (z - az) * (bx - ax)) / len));
        }
        sum += big;
      }
      const mean = sum / links.length;
      process.stderr.write(`seed ${seed}: mean largest offset ${mean.toFixed(2)} m\n`);
      expect(mean).toBeGreaterThan(3);
    });
  }
});

const SOURCE = readFileSync(new URL("../../src/sim/forest/path.ts", import.meta.url), "utf8");
describe("linkStationInto's source", () => {
  it("makes no object, array, closure, spread, template or collection", () => {
    const start = SOURCE.indexOf("export function linkStationInto(");
    const open = SOURCE.indexOf("{\n", start);
    const close = SOURCE.indexOf("\n}\n", open);
    const body = SOURCE.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    expect(body.length).toBeGreaterThan(100);
    for (const re of [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/]) expect(body, String(re)).not.toMatch(re);
  });
});

v8.setFlagsFromString("--expose_gc");
const gcNow = vm.runInNewContext("gc") as () => void;

async function cost(run: (n: number) => number, n: number): Promise<{ grew: number; minors: number }> {
  let minors = 0;
  const isMinor = (e: unknown): boolean => (e as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR;
  const watch = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (isMinor(e)) minors++;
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
  for (const e of watch.takeRecords()) if (isMinor(e)) minors++;
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

describe("the curve's heap", () => {
  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 calls", async () => {
    const links = allLinks(20261121);
    const m = links.length;
    expect(m).toBeGreaterThan(10);
    const stage = (n: number): number => {
      let sink = 0;
      for (let q = 0; q < n; q++) {
        const l = links[q % m] as Link;
        linkStationInto(l.seed, l.i, l.j, l.kind, q % 40);
        sink += PATH_R[0] as number > (PATH_R[1] as number) ? 1 : 0;
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let q = 0; q < n; q++) sink += (links[q % m] as Link).i > (q % 40) ? 1 : 0;
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(stage, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const real = await cost(stage, 300_000);
    process.stderr.write(`linkStationInto: grew ${(real.grew / 1e6).toFixed(3)} MB, ${real.minors} minors (loop alone ${(bare.grew / 1e6).toFixed(3)} MB, ${bare.minors})\n`);
    expect(bare.minors).toBe(0);
    expect(real.minors, `grew ${(real.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(real.grew).toBeLessThan(0.5e6);
  }, 120_000);
});
