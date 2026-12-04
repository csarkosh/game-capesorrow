/**
 * The cover answers at once for a cell some window holds whole, and asks no window that is nothing over the cell, and every answer is what the reference gives to
 * the bit. The reference is `coverIntoFull`, which asks every window of the cell's list; `coverInto` takes the cell's flag and its pruned list. Over a lattice at
 * 0.37 m across the whole cover grid and 30 m beyond it, over points on every cell boundary and a hair either side of it, and over the points the reach test walks,
 * for the seeds the reach test uses, with the lots and without, `v`, `dx` and `dz` are equal by `Object.is`. Counts show the flagged cells answered with no edge test
 * and how many edge tests the points cost before and after (counted here, by a copy of the windows' first pass, not in the code). Hand-made plans put a cell's
 * boundary a few millimetres either side of a window's hold line and of its far line, and the real seeds' flagged cells are tried at their binding corners, so that an
 * index whose tests are slack by millimetres is found out.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { COVER, COVER_FADE, COVER_HOLD, COVER_OUT_FADE, COVER_OUT_HOLD, coverExtentOf, coverInto, coverIntoFull, coverIndexOf } from "../../src/sim/town/cover.js";
import { STEP, smootherstepInto } from "../../src/sim/town/fill.js";
import type { TownPlan } from "../../src/sim/town/types.js";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** The game's own world first, then two more coasts (the reach test's). */
const SEEDS = [20261121, 1, 7];
const CELL = 24;

function stream(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);
/** The next double above (up) or below (down) a positive or negative finite one. */
function step(x: number, up: boolean): number {
  f64[0] = x;
  const bits = u64[0] as bigint;
  const grow = up === x > 0 || (x === 0 && up);
  if (x === 0) return up ? Number.MIN_VALUE : -Number.MIN_VALUE;
  u64[0] = grow ? bits + 1n : bits - 1n;
  return f64[0] as number;
}

/** A boundary coordinate and the places a hair either side of it. */
function around(b: number): number[] {
  const out = [b, step(b, true), step(b, false)];
  for (const d of [1e-9, 1e-6, 1e-3]) out.push(b + d, b - d);
  return out;
}

type Pt = [number, number];

/** Points in the plan's frame that the reach test walks: the highway, a grid across each side of the reach, random points across the coast and inside the town. */
function reachPoints(seed: number): Pt[] {
  const plan = planFor(seed);
  const reach = townReachOf(plan);
  const ax = siteFor(seed).anchor.x;
  const out: Pt[] = [];
  const r = stream(seed ^ 0x3d11);
  for (let d = -12; d <= 12; d += 0.5) {
    for (let zr = reach.z0 - 30; zr <= reach.z1 + 30; zr += 10) {
      out.push([reach.x0 + d, zr], [reach.x1 + d, zr]);
    }
    for (let xf = reach.x0 - 30; xf <= reach.x1 + 30; xf += 10) {
      out.push([xf, reach.z0 + d], [xf, reach.z1 + d]);
    }
  }
  for (let zr = reach.z0 - 3000; zr <= reach.z1 + 3000; zr += 2) {
    const z = COVE_Z + zr;
    const rc = roadCenterX(seed, z);
    for (const off of [-9, -1.5, 0, 4.5]) out.push([rc + off - ax, zr]);
  }
  for (let i = 0; i < 20000; i++) out.push([reach.x0 + r() * (reach.x1 - reach.x0), reach.z0 + r() * (reach.z1 - reach.z0)]);
  for (let i = 0; i < 5000; i++) {
    const z = COVE_Z + (r() - 0.5) * 40000;
    out.push([roadCenterX(seed, z) + (r() - 0.5) * 6000 - ax, z - COVE_Z]);
  }
  return out;
}

/** Points on every cell boundary and a hair either side, along the cells and across their corners. */
function boundaryPoints(seed: number): Pt[] {
  const index = coverIndexOf(planFor(seed));
  const out: Pt[] = [];
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = -1; i <= index.nx + 1; i++) xs.push(...around(index.x0 + i * CELL));
  for (let j = -1; j <= index.nz + 1; j++) zs.push(...around(index.z0 + j * CELL));
  const midX: number[] = [];
  const midZ: number[] = [];
  for (let i = 0; i <= index.nx; i++) midX.push(index.x0 + (i + 0.13) * CELL, index.x0 + (i + 0.5) * CELL, index.x0 + (i + 0.87) * CELL);
  for (let j = 0; j <= index.nz; j++) midZ.push(index.z0 + (j + 0.13) * CELL, index.z0 + (j + 0.5) * CELL, index.z0 + (j + 0.87) * CELL);
  for (const x of xs) {
    for (const z of zs) out.push([x, z]);
    for (const z of midZ) out.push([x, z]);
  }
  for (const z of zs) for (const x of midX) out.push([x, z]);
  return out;
}

type Triple = [number, number, number];
const ask = (f: typeof coverInto, plan: ReturnType<typeof planFor>, x: number, z: number, lots: boolean): Triple => {
  f(plan, x, z, lots);
  return [COVER.v, COVER.dx, COVER.dz];
};
const same = (a: Triple, b: Triple): boolean => Object.is(a[0], b[0]) && Object.is(a[1], b[1]) && Object.is(a[2], b[2]);

/** The points against the reference, with and without the lots: the first few that differ. */
function compare(seed: number, points: Iterable<Pt>, bad: string[]): number {
  const plan = planFor(seed);
  let n = 0;
  for (const [x, z] of points) {
    n++;
    for (const lots of [true, false]) {
      const want = ask(coverIntoFull, plan, x, z, lots);
      const got = ask(coverInto, plan, x, z, lots);
      if (!same(got, want) && bad.length < 12) bad.push(`seed ${seed} lots ${lots} (${x}, ${z}): ${got.join(", ")} against ${want.join(", ")}`);
    }
  }
  return n;
}

/** A lattice at `h` metres across the cover's grid and 30 m beyond it. */
function* lattice(seed: number, h: number): Generator<Pt> {
  const ext = coverExtentOf(planFor(seed));
  if (ext === null) return;
  for (let k = 0; ext.x0 - 30 + k * h <= ext.x1 + 30; k++) {
    const x = ext.x0 - 30 + k * h;
    for (let m = 0; ext.z0 - 30 + m * h <= ext.z1 + 30; m++) yield [x, ext.z0 - 30 + m * h];
  }
}

describe("the cover's flags and pruned lists give what the full lists give", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a 0.37 m lattice across the grid and 30 m beyond, every answer to the bit`, () => {
      const bad: string[] = [];
      const n = compare(seed, lattice(seed, 0.37), bad);
      expect(bad).toEqual([]);
      expect(n).toBeGreaterThan(5_000_000);
    }, timeLimit(1_800_000));

    it(`seed ${seed}: on every cell boundary and a hair either side, and at the reach test's points`, () => {
      const bad: string[] = [];
      const nb = compare(seed, boundaryPoints(seed), bad);
      const nr = compare(seed, reachPoints(seed), bad);
      expect(bad).toEqual([]);
      expect(nb).toBeGreaterThan(100_000);
      expect(nr).toBeGreaterThan(50_000);
    }, timeLimit(1_800_000));
  }

  it("a cell a window holds whole answers with no edge test, and the points cost fewer edge tests", () => {
    const seed = SEEDS[0] as number;
    const plan = planFor(seed);
    const ext = coverExtentOf(plan);
    if (ext === null) throw new Error("no grid");
    const index = coverIndexOf(plan);
    const flagged = (flags: Uint8Array): number => flags.reduce((a, b) => a + b, 0);
    const out: Record<string, number> = {};
    for (const lots of [true, false]) {
      let before = 0;
      let after = 0;
      let wholeAnswers = 0;
      let points = 0;
      const bad: string[] = [];
      for (let x = ext.x0; x < ext.x1; x += 1) {
        for (let z = ext.z0; z < ext.z1; z += 1) {
          points++;
          const was = edgeTests(plan, x, z, lots, false);
          const now = edgeTests(plan, x, z, lots, true);
          before += was.tests;
          after += now.tests;
          if (now.whole) {
            wholeAnswers++;
            // The flagged cell's points ask no window at all, the reference asks at least one.
            if (now.tests !== 0 || was.tests === 0) bad.push(`(${x}, ${z})`);
          }
          // The two lists' counted answers are the one answer.
          if (!Object.is(was.v, now.v) || !Object.is(was.dx, now.dx) || !Object.is(was.dz, now.dz)) bad.push(`counted answers differ at (${x}, ${z})`);
          if (bad.length > 12) break;
        }
      }
      expect(bad).toEqual([]);
      const tag = lots ? "with" : "without";
      out[`${tag}.points`] = points;
      out[`${tag}.before`] = before;
      out[`${tag}.after`] = after;
      out[`${tag}.whole`] = wholeAnswers;
    }
    out["cells"] = index.nx * index.nz;
    out["flagged"] = flagged(index.whole);
    out["flaggedSolid"] = flagged(index.wholeSolid);
    // Mean edge tests a point costs: with the lots 30432106 / 937728 = 32.45 before and 19848934 / 937728 = 21.17 after; without them 32.33 before and 21.16 after (generator 28: the blocks laid on the river's banks, a plan over both banks, so a larger cell grid (3710 cells) and more points inside the town's reach: 14.32 before and 10.57 after with the lots, 14.22 and 10.47 without; at 27: the plan of the town beside the river's mouth, which is smaller in its grid; at 26 they were 29.40 and 20.38, and 29.02 and 20.28).
    // (Generator 29, the houses back and the plan grown: 4,189 cells, 547 flagged; the mean edge tests a point costs 42,226,564 / 2,412,864 = 17.5 before and 31,900,100 / 2,412,864 = 13.2 after, without the lots 17.4 and 13.1: still a drop of a quarter.)
    // (The figures above were taken at a generator 29 that stood on its own branch; at generator 30 here the working port's blocks (the terminal's, the mill's, the industrial ones behind the port road) and the quays laid anew moved the plan's extent and its blocks: 4,012 cells, 555 flagged; the mean edge tests a point costs
    // 45,023,099 / 2,310,912 = 19.5 before and 34,501,417 / 2,310,912 = 14.9 after, without the lots 19.4 and 14.8: a drop of nearly a quarter again, and every flagged cell's points still ask no window. The generators after it, 31 and 32, moved neither.)
    // (Generator 37, the highway strip's streets and blocks and the houses beside it: 4,366 cells, 540 flagged; the mean edge tests a point costs 46,648,555 / 2,514,816 = 18.5 before and 36,925,732 / 2,514,816 = 14.7 after.)
    // (Generator 39, the Coast Guard's block and the beach park's lawn: 4,680 cells, 562 flagged; the mean edge tests a point costs 55,171,576 / 2,695,680 = 20.5 before and 44,566,738 / 2,695,680 = 16.5 after.)
    // (Generator 38, the town's own track and the depot's block: 4,680 cells, 561 flagged; the mean edge tests a point costs 54,021,851 / 2,695,680 = 20.0 before and 43,419,317 / 2,695,680 = 16.1 after, without the lots 20.0 and 16.1: the spur's windows and the depot's block are cells the cover has to read.)
    expect(out).toEqual({
      cells: 4680,
      flagged: 562,
      flaggedSolid: 562,
      "with.points": 2695680,
      "with.before": 55171576,
      "with.after": 44566738,
      "with.whole": 319399,
      "without.points": 2695680,
      "without.before": 55171576,
      "without.after": 44566738,
      "without.whole": 319399,
    });
  }, timeLimit(900_000));

  it("a cell's boundary a few millimetres either side of a window's hold line, and its corner a few millimetres either side of a far line: hand-made plans, every answer to the bit", () => {
    const bad: string[] = [];
    let flaggedPlans = 0;
    let prunedPlans = 0;
    let points = 0;
    const nudges = [0, 1e-9, 1e-6, 1e-3, 5e-3, 1e-2];
    // Metres: negative puts the cell's whole side of the line, positive puts a corner of it past the line.
    const gaps = [-1.2e-2, -8e-3, -5e-3, -3e-3, -2e-3, -1.5e-3, -5e-4, -1e-4, 0, 1e-6, 1e-4, 5e-4, 1e-3, 2e-3, 3e-3, 5e-3, 8e-3, 1.2e-2];
    const check = (plan: TownPlan, x: number, z: number, what: string): void => {
      points++;
      for (const lots of [true, false]) {
        const want = ask(coverIntoFull, plan, x, z, lots);
        const got = ask(coverInto, plan, x, z, lots);
        if (!same(got, want) && bad.length < 12) bad.push(`${what} lots ${lots} (${x}, ${z}): ${got.join(", ")} against ${want.join(", ")}`);
      }
    };
    for (const outskirts of [false, true]) {
      const hold = outskirts ? COVER_OUT_HOLD : COVER_HOLD;
      const fade = outskirts ? COVER_OUT_FADE : COVER_FADE;
      const reach = hold + fade;
      // The hold line. The block's right edge is x = 0 and its inside is to the left, so the hold line is x = hold. A cell's boundary lies `gap` beyond it: the cell to its left has points
      // that far past the hold line (a negative gap puts the cell on the inside of it). A long thin block far off in z fixes the grid's origin in x so that the boundary falls there.
      for (const gap of gaps) {
        const k = 30;
        const boundary = hold + gap;
        const plan = stubPlan(outskirts, boundary - k * CELL, reach);
        const index = coverIndexOf(plan);
        const xs = [step(boundary, false), ...nudges.map((d) => boundary - d)];
        let flagged = false;
        for (const z of [0.5, 7.3, 301.7]) {
          const j = Math.floor((z - index.z0) / CELL);
          flagged ||= index.whole[(k - 1) * index.nz + j] === 1;
          for (const x of xs) check(plan, x, z, `hold gap ${gap} outskirts ${outskirts}`);
        }
        if (flagged) flaggedPlans++;
      }
      // The far line. A diamond block (its edges slant, so its far lines cut across the cells the bounding box reaches): its north-east edge is x + z = 500 + shift and its far line
      // x + z = 500 + shift + reach * sqrt(2). The grid's cells are fixed by a small block far to the south west, and a cell's lower corner (the least x + z in it) lies `gap` of x + z beyond the far line (a negative gap puts the corner short of it, a hair inside the fade).
      for (const gap of gaps) {
        const x0 = -2000 - reach;
        const cx = x0 + 100 * CELL;
        const shift = 2 * cx - 500 - reach * Math.SQRT2 - gap;
        const plan = {
          blocks: [
            { district: outskirts ? "outskirts" : "downtown", polygon: [{ x: shift, z: -500 }, { x: 500 + shift, z: 0 }, { x: shift, z: 500 }, { x: -500 + shift, z: 0 }] },
            { district: outskirts ? "outskirts" : "downtown", polygon: [{ x: -2000, z: -2000 }, { x: -1990, z: -2000 }, { x: -1990, z: -1990 }, { x: -2000, z: -1990 }] },
          ],
          rail: { spurs: [] },
          quay: { a: { x: 1e5, z: 1e5 }, b: { x: 1e5 + 10, z: 1e5 } },
        } as unknown as TownPlan;
        const index = coverIndexOf(plan);
        const cell = 100 * index.nz + 100;
        const pruned = (index.live[cell] as readonly number[]).length < (index.cells[cell] as readonly number[]).length;
        if (pruned) prunedPlans++;
        for (const d of nudges) {
          check(plan, cx + d, cx, `far gap ${gap} outskirts ${outskirts}`);
          check(plan, cx, cx + d, `far gap ${gap} outskirts ${outskirts}`);
          check(plan, cx + d, cx + d, `far gap ${gap} outskirts ${outskirts}`);
        }
        check(plan, step(cx, true), step(cx, true), `far gap ${gap} outskirts ${outskirts}`);
      }
    }
    expect(bad).toEqual([]);
    expect(points).toBeGreaterThan(1000);
    // Some of the plans flag the cell and some do not; some prune the window and some do not: the sweep crosses both thresholds.
    expect(flaggedPlans).toBeGreaterThan(0);
    expect(flaggedPlans).toBeLessThan(gaps.length * 2);
    expect(prunedPlans).toBeGreaterThan(0);
    expect(prunedPlans).toBeLessThan(gaps.length * 2);
  });

  for (const seed of SEEDS) {
    it(`seed ${seed}: at the binding corner of every flagged cell, for each edge of its flagging window, and a hair inward`, () => {
      const plan = planFor(seed);
      const index = coverIndexOf(plan);
      const wins = index.windows as unknown as Win[];
      const bad: string[] = [];
      let points = 0;
      let cells = 0;
      for (let i = 0; i < index.nx; i++) {
        for (let j = 0; j < index.nz; j++) {
          const cell = i * index.nz + j;
          if (index.whole[cell] !== 1) continue;
          cells++;
          const cx0 = index.x0 + i * CELL;
          const cz0 = index.z0 + j * CELL;
          for (const k of index.cells[cell] as readonly number[]) {
            const w = wins[k] as Win;
            // The windows that hold the cell whole by the index's own test.
            const px0 = cx0 - 1e-3;
            const px1 = cx0 + CELL + 1e-3;
            const pz0 = cz0 - 1e-3;
            const pz1 = cz0 + CELL + 1e-3;
            const holds = w.edges.every((e) => [e.nx * px0 + e.nz * pz0 - e.c, e.nx * px0 + e.nz * pz1 - e.c, e.nx * px1 + e.nz * pz0 - e.c, e.nx * px1 + e.nz * pz1 - e.c].every((d) => d >= -w.hold));
            if (!holds) continue;
            for (const e of w.edges) {
              // The nominal corner of the cell where this edge's `dist` is least, and the points a hair inward along each axis and between.
              let best: Pt = [cx0, cz0];
              let least = Infinity;
              for (const [cx, cz] of [[cx0, cz0], [cx0, cz0 + CELL], [cx0 + CELL, cz0], [cx0 + CELL, cz0 + CELL]] as Pt[]) {
                const d = e.nx * cx + e.nz * cz - e.c;
                if (d < least) {
                  least = d;
                  best = [cx, cz];
                }
              }
              const ix = best[0] === cx0 ? 1 : -1;
              const iz = best[1] === cz0 ? 1 : -1;
              for (const o of [0, 1e-9, 1e-6, 1e-3, 5e-3, 1e-2]) {
                for (const [ox, oz] of [[o, 0], [0, o], [o, o]]) {
                  points++;
                  const x = best[0] + ix * (ox as number);
                  const z = best[1] + iz * (oz as number);
                  for (const lots of [true, false]) {
                    const want = ask(coverIntoFull, plan, x, z, lots);
                    const got = ask(coverInto, plan, x, z, lots);
                    if (!same(got, want) && bad.length < 12) bad.push(`lots ${lots} (${x}, ${z}): ${got.join(", ")} against ${want.join(", ")}`);
                  }
                }
              }
            }
          }
        }
      }
      expect(bad).toEqual([]);
      expect(cells).toBeGreaterThan(100);
      expect(points).toBeGreaterThan(5000);
    }, timeLimit(900_000));
  }
});

const CELL_SIDE = 24;

type Edge = { nx: number; nz: number; c: number };
type Win = { edges: Edge[]; hold: number; fade: number; lot: boolean };

/**
 * A plan of two blocks and a far quay: a big block whose right edge is x = 0 (its inside to the left, 500 m each way), and a long thin one far off in z whose box fixes the
 * grid's origin in x at `x0` and carries it well past the lines tried. Only what the cover reads of a plan is made.
 */
function stubPlan(outskirts: boolean, x0: number, reach: number): TownPlan {
  const district = outskirts ? "outskirts" : "downtown";
  const bx = x0 + reach;
  return {
    blocks: [
      { district, polygon: [{ x: -500, z: -500 }, { x: 0, z: -500 }, { x: 0, z: 500 }, { x: -500, z: 500 }] },
      { district, polygon: [{ x: bx, z: 5000 }, { x: bx + 1500, z: 5000 }, { x: bx + 1500, z: 5010 }, { x: bx, z: 5010 }] },
    ],
    rail: { spurs: [] },
    quay: { a: { x: 1e5, z: 1e5 }, b: { x: 1e5 + 10, z: 1e5 } },
  } as unknown as TownPlan;
}

/** What the quay's window answers at a point, as `quayWindowInto` has it: whether it holds the point whole (so the blocks are not asked). */
function quayHolds(plan: TownPlan, xf: number, zr: number): boolean {
  const { a, b } = plan.quay;
  const qx = b.x - a.x;
  const qz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((xf - a.x) * qx + (zr - a.z) * qz) / (qx * qx + qz * qz)));
  const ex = xf - (a.x + t * qx);
  const ez = zr - (a.z + t * qz);
  const d = Math.sqrt(ex * ex + ez * ez);
  if (d >= COVER_HOLD + COVER_FADE) return false;
  if (d <= COVER_HOLD) return true;
  smootherstepInto(COVER_HOLD, COVER_HOLD + COVER_FADE, d);
  return 1 - STEP.v === 1;
}

/**
 * The edge tests a point costs in the blocks' loop, counted by a copy of `windowAt`'s passes (the first pass, which stops at the first edge beyond the far line; the
 * second, which tests every edge again), over the cell's full list (`fast` false) or its flag and pruned list (`fast` true), and the answer the loop gives. A point the quay
 * holds whole asks no block.
 */
function edgeTests(plan: TownPlan, xf: number, zr: number, withLots: boolean, fast: boolean): { tests: number; whole: boolean; v: number; dx: number; dz: number } {
  const none = { tests: 0, whole: false, v: 0, dx: 0, dz: 0 };
  if (quayHolds(plan, xf, zr)) return none;
  const index = coverIndexOf(plan);
  const i = Math.floor((xf - index.x0) / CELL_SIDE);
  const j = Math.floor((zr - index.z0) / CELL_SIDE);
  if (i < 0 || j < 0 || i >= index.nx || j >= index.nz) return none;
  const cell = i * index.nz + j;
  if (fast && (withLots ? index.whole : index.wholeSolid)[cell] === 1) return { tests: 0, whole: true, v: 1, dx: 0, dz: 0 };
  const wins = index.windows as unknown as Win[];
  const list = (fast ? index.live : index.cells)[cell] as readonly number[];
  let tests = 0;
  let rest = 1;
  let restDx = 0;
  let restDz = 0;
  for (const k of list) {
    const w = wins[k] as Win;
    if (w.lot && !withLots) continue;
    const near = -w.hold;
    const far = -(w.hold + w.fade);
    const n = w.edges.length;
    let v = 1;
    let beyond = false;
    for (let m = 0; m < n; m++) {
      const e = w.edges[m] as Edge;
      const dist = e.nx * xf + e.nz * zr - e.c;
      tests++;
      if (dist <= far) {
        beyond = true;
        break;
      }
      if (dist < near) {
        smootherstepInto(far, near, dist);
        v *= STEP.v;
      }
    }
    if (beyond) continue;
    if (v === 1) return { tests, whole: false, v: 1, dx: 0, dz: 0 };
    let dx = 0;
    let dz = 0;
    for (let m = 0; m < n; m++) {
      const e = w.edges[m] as Edge;
      const dist = e.nx * xf + e.nz * zr - e.c;
      tests++;
      if (dist >= near) continue;
      smootherstepInto(far, near, dist);
      const others = v / STEP.v;
      dx += STEP.d * e.nx * others;
      dz += STEP.d * e.nz * others;
    }
    restDx = (1 - v) * restDx - rest * dx;
    restDz = (1 - v) * restDz - rest * dz;
    rest *= 1 - v;
  }
  return { tests, whole: false, v: 1 - rest, dx: 0 - restDx, dz: 0 - restDz };
}
