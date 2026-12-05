/** The forest's cells and glades (`sim/forest/cells.ts`): edges, share, margins, seeds, the hash's spread, `gladeNear` against a direct computation, and order. */
import "../../src/terrain.js";
import { valleyZAt } from "@csarkosh/engine/sim/olympic";
import { describe, expect, it } from "vitest";
import { cellHash, cellI, cellJ, GLADE_R, gladeIn, gladeInto, gladeNear } from "../../src/sim/forest/cells.js";
import { FOREST_CELL, FOREST_ORIGIN_X, GLADE_MARGIN, GLADE_ODDS, GLADE_RADIUS, GLADE_RAMP, VALLEY_KEEP } from "../../src/sim/forest/tunables.js";

const SEED = 20261121;

/** The least distance, metres, from z to any valley's axis, from the engine's own function (valleys k0 - 2 to k0 + 2, a wider reach than the rule's). */
function axisGap(seed: number, z: number): number {
  const k0 = Math.round(z / 9000);
  let best = Infinity;
  for (let k = k0 - 2; k <= k0 + 2; k++) {
    const a = valleyZAt(seed, k);
    if (a !== null) best = Math.min(best, Math.abs(z - a));
  }
  return best;
}

describe("the cells", () => {
  it("a point on a cell's edge belongs to the cell it starts", () => {
    expect(cellI(128)).toBe(0);
    expect(cellI(127.999)).toBe(-1);
    expect(cellI(128 + 512)).toBe(1);
    expect(cellJ(-0.001)).toBe(-1);
    expect(cellJ(0)).toBe(0);
    expect(cellJ(512)).toBe(1);
  });

  it("holds no glade where i is negative", () => {
    let n = 0;
    for (let i = -50; i < 0; i++) for (let j = -20; j < 20; j++) {
      expect(gladeIn(SEED, i, j)).toBe(false);
      expect(gladeInto(SEED, i, j)).toBe(false);
      n++;
    }
    expect(n).toBe(2000);
  });

  const sets: string[][] = [];
  for (const seed of [SEED, 1, 7]) {
    it(`seed ${seed}: about 60 percent of 320,000 cells hold a glade, each centre finite, inside its cell and ${GLADE_MARGIN} m clear of its edges`, () => {
      let n = 0;
      let total = 0;
      let eligible = 0;
      const set: string[] = [];
      for (let i = 0; i < 400; i++) for (let j = -400; j < 400; j++) {
        total++;
        const has = gladeInto(seed, i, j);
        expect(gladeIn(seed, i, j)).toBe(has);
        // The cell's centre as the hash puts it, whether or not the cell holds a glade: the share is measured over the cells whose centre is outside every valley's keep.
        const h = cellHash(seed, i, j);
        const cz = FOREST_CELL * j + GLADE_MARGIN + (((h >>> 20) & 1023) / 1023) * (FOREST_CELL - 2 * GLADE_MARGIN);
        const outside = axisGap(seed, cz) >= VALLEY_KEEP;
        if (outside) {
          eligible++;
          expect(has).toBe((h & 1023) < GLADE_ODDS);
        } else expect(has).toBe(false);
        if (!has) continue;
        n++;
        if (i < 40 && j > -40 && j < 40) set.push(`${i},${j}`);
        const x = GLADE_R[0] as number;
        const z = GLADE_R[1] as number;
        const x0 = FOREST_ORIGIN_X + FOREST_CELL * i;
        const z0 = FOREST_CELL * j;
        if (!(Number.isFinite(x) && Number.isFinite(z) && x - x0 >= GLADE_MARGIN && x0 + FOREST_CELL - x >= GLADE_MARGIN && z - z0 >= GLADE_MARGIN && z0 + FOREST_CELL - z >= GLADE_MARGIN)) {
          throw new Error(`cell ${i},${j}: centre ${x}, ${z} is not clear of its edges`);
        }
        expect(cellI(x)).toBe(i);
        expect(cellJ(z)).toBe(j);
      }
      expect(total).toBe(320_000);
      expect(n / eligible).toBeGreaterThan(0.58);
      expect(n / eligible).toBeLessThan(0.62);
      process.stderr.write(`seed ${seed}: ${n} of ${total} cells hold a glade (${((100 * n) / total).toFixed(2)} percent); ${eligible} cells' centres are outside every keep, ${((100 * n) / eligible).toFixed(2)} percent of them\n`);
      sets.push(set);
    });
  }

  for (const seed of [SEED, 1, 7]) {
    it(`seed ${seed}: no glade's centre is within VALLEY_KEEP of a valley's axis over 200 by 800 cells, and glades stand just outside it`, () => {
      let nearest = Infinity;
      let justOutside = 0;
      let n = 0;
      let fromAxis = 0;
      for (let i = 0; i < 200; i++) for (let j = -400; j < 400; j++) {
        if (!gladeInto(seed, i, j)) continue;
        n++;
        const gap = axisGap(seed, GLADE_R[1] as number);
        nearest = Math.min(nearest, gap);
        if (gap < VALLEY_KEEP + 100) justOutside++;
        if (gap > fromAxis) fromAxis = gap;
      }
      process.stderr.write(`seed ${seed}: ${n} glades, the nearest to an axis ${nearest.toFixed(1)} m, ${justOutside} within 100 m of the keep's edge\n`);
      expect(nearest).toBeGreaterThanOrEqual(VALLEY_KEEP);
      expect(justOutside).toBeGreaterThan(100);
    });
  }

  it("the table of axes gives the same answers in reverse order and with another seed asked between", () => {
    const ask = (j: number, i: number): string => (gladeInto(SEED, i, j) ? `${GLADE_R[0]},${GLADE_R[1]}` : "-");
    const want = new Map<string, string>();
    for (let j = -120; j < 120; j++) for (let i = 0; i < 30; i++) want.set(`${i},${j}`, ask(j, i));
    for (let j = 119; j >= -120; j--) for (let i = 29; i >= 0; i--) {
      // another seed's axes asked in between, which may take the slots of this seed's
      if ((i + j) % 3 === 0) gladeInto(1234567, i, j);
      if ((i + j) % 7 === 0) gladeInto(7, i * 5, j * 11);
      expect(ask(j, i), `${i},${j}`).toBe(want.get(`${i},${j}`));
    }
    expect(want.size).toBe(7200);
  });

  it("the three seeds' glade cells differ", () => {
    expect(sets.length).toBe(3);
    expect(sets[0]).not.toEqual(sets[1]);
    expect(sets[0]).not.toEqual(sets[2]);
    expect(sets[1]).not.toEqual(sets[2]);
  });

  it("the hashes of (i, j) and (j, i) differ for at least 99 percent of pairs", () => {
    let pairs = 0;
    let differ = 0;
    const seen = new Set<number>();
    for (let i = -400; i < 400; i += 2) for (let j = -400; j < 400; j += 3) {
      if (i === j) continue;
      pairs++;
      const a = cellHash(SEED, i, j);
      if (a !== cellHash(SEED, j, i)) differ++;
      expect(Number.isInteger(a) && a >= 0 && a <= 0xffffffff).toBe(true);
      seen.add(a);
    }
    expect(differ / pairs).toBeGreaterThan(0.99);
    expect(seen.size / pairs).toBeGreaterThan(0.999);
  });

  it("gladeNear agrees with a direct computation from gladeInto at 20,000 points, the radius plus the ramp included", () => {
    let s = 12345;
    const next = (): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const reach = GLADE_RADIUS + GLADE_RAMP;
    let near = 0;
    let checked = 0;
    for (let k = 0; k < 20_000; k++) {
      let x: number;
      let z: number;
      if (k % 4 === 0) {
        // A point drawn about a glade: exactly at the reach on an axis, or a little inside or outside it.
        const i = Math.floor(next() * 30);
        const j = Math.floor(next() * 30) - 15;
        if (!gladeInto(SEED, i, j)) continue;
        const d = k % 8 === 0 ? reach : reach + (next() - 0.5) * 6;
        x = (GLADE_R[0] as number) + d;
        z = GLADE_R[1] as number;
      } else {
        x = -300 + next() * 20000;
        z = (next() - 0.5) * 20000;
      }
      const got = gladeNear(SEED, x, z);
      const i = cellI(x);
      const j = cellJ(z);
      let want = false;
      if (gladeInto(SEED, i, j)) {
        const dx = x - (GLADE_R[0] as number);
        const dz = z - (GLADE_R[1] as number);
        want = dx * dx + dz * dz <= reach * reach;
      }
      expect(got).toBe(want);
      if (got) {
        near++;
        const dx = x - (GLADE_R[0] as number);
        const dz = z - (GLADE_R[1] as number);
        expect(GLADE_R[2]).toBe(dx * dx + dz * dz);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(15_000);
    expect(near).toBeGreaterThan(1000);
    // The very radius plus ramp, on an axis, is near.
    for (let i = 0; i < 40; i++) if (gladeInto(SEED, i, 3)) {
      expect(gladeNear(SEED, (GLADE_R[0] as number) + reach, GLADE_R[1] as number)).toBe(true);
      expect(gladeNear(SEED, (GLADE_R[0] as number) + reach + 0.01, GLADE_R[1] as number)).toBe(false);
      break;
    }
  });

  it("calling in reverse order gives the same answers", () => {
    const fwd: number[] = [];
    for (let i = -5; i < 60; i++) for (let j = -30; j < 30; j++) fwd.push(gladeInto(SEED, i, j) ? cellHash(SEED, i, j) + (GLADE_R[0] as number) + (GLADE_R[1] as number) : -1);
    const back: number[] = [];
    for (let i = 59; i >= -5; i--) for (let j = 29; j >= -30; j--) back.push(gladeInto(SEED, i, j) ? cellHash(SEED, i, j) + (GLADE_R[0] as number) + (GLADE_R[1] as number) : -1);
    expect(back.reverse()).toEqual(fwd);
  });
});
