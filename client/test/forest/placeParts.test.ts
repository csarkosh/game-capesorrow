/**
 * The forest's stream (`game/forest/placeParts.ts`), as pure parts: the cabins of the cells round a place, memoised by cell (the record pool is not asked again for a cell known, and the memo is held to 256 cells), in a fixed order
 * with a stable key, at the plan's distance to the cabin's centre, and the reaches.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { placesMade } from "../../src/sim/forest/record.js";
import { distanceToForestItem, FOREST_FULL, FOREST_LOW, forestItemsNear, forestMemoSize, MEMO_MOST, type ForestItem } from "../../src/game/forest/placeParts.js";

const SEED = 20261121;

/** The first cabin found in cells i 0..39, j -40..39. */
function aCabin(): { i: number; j: number; x: number; z: number } {
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = cabinPlan(SEED, i, j);
      if (p !== null) return { i, j, x: p.x, z: p.z };
    }
  }
  throw new Error("no cabin");
}

describe("the forest's items", () => {
  it("names the cabin at a known one, with a stable key, and the plan's distance to its centre", () => {
    const c = aCabin();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, c.x + 30, c.z - 20, 100, out);
    const it = out.find((o) => o.i === c.i && o.j === c.j);
    expect(it).toBeDefined();
    const again: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, 50, again);
    expect(again.find((o) => o.i === c.i && o.j === c.j)).toBe(it);
    expect((it as ForestItem).key).toBe(c.i * 8192 + (c.j + 4096));
    expect(distanceToForestItem(it as ForestItem, c.x + 30, c.z - 20)).toBeCloseTo(Math.hypot(30, 20), 9);
    // Beyond the reach it is not named.
    const far: ForestItem[] = [];
    forestItemsNear(SEED, c.x + 300, c.z, 100, far);
    expect(far.find((o) => o.i === c.i && o.j === c.j)).toBeUndefined();
  });

  it("does not ask the record pool again for a place asked 1,000 times", () => {
    const c = aCabin();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, FOREST_FULL.release, out);
    const made = placesMade();
    for (let k = 0; k < 1000; k++) forestItemsNear(SEED, c.x, c.z, FOREST_FULL.release, out);
    expect(placesMade()).toBe(made);
  });

  it("keeps the memo at 256 cells or fewer over a sweep of 400 places 300 m apart, and does not ask again for a cell it still holds", () => {
    const out: ForestItem[] = [];
    for (let k = 0; k < 400; k++) {
      forestItemsNear(SEED, 4000 + 300 * (k % 20), 300 * Math.floor(k / 20) - 3000, 400, out);
      expect(forestMemoSize()).toBeLessThanOrEqual(MEMO_MOST);
    }
    const made = placesMade();
    forestItemsNear(SEED, 4000 + 300 * 19, 300 * 19 - 3000, 400, out);
    expect(placesMade()).toBe(made);
    expect(forestMemoSize()).toBeLessThanOrEqual(MEMO_MOST);
  });

  it("comes in the same order for the same place, columns then rows upward", () => {
    const a: ForestItem[] = [];
    const b: ForestItem[] = [];
    forestItemsNear(SEED, 9000, 400, 3000, a);
    for (let k = 0; k < 600; k++) forestItemsNear(SEED, 20000 + 700 * k, 100000, 900, b);
    forestItemsNear(SEED, 9000, 400, 3000, b);
    expect(a.length).toBeGreaterThan(3);
    expect(b.map((o) => o.key)).toEqual(a.map((o) => o.key));
    for (let k = 1; k < a.length; k++) {
      const p = a[k - 1] as ForestItem;
      const q = a[k] as ForestItem;
      expect(q.i > p.i || (q.i === p.i && q.j > p.j)).toBe(true);
    }
  });

  it("has the low tier's reaches inside the full tier's and the near level inside the build", () => {
    for (const r of [FOREST_FULL, FOREST_LOW]) {
      expect(r.near).toBeLessThan(r.build);
      expect(r.release).toBeGreaterThan(r.build);
    }
    expect(FOREST_FULL).toEqual({ build: 700, release: 820, near: 160 });
    expect(FOREST_LOW).toEqual({ build: 450, release: 570, near: 110 });
  });
});
