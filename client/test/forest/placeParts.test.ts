/**
 * The forest's stream (`game/forest/placeParts.ts`), as pure parts: the cabins of the cells round a place, memoised by cell (the record pool is not asked again for a cell known, and the memo is held to 256 cells), in a fixed order
 * with a stable key, at the plan's distance to the cabin's centre, and the reaches.
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { KIND_CABIN, KIND_CAMP } from "../../src/sim/forest/kinds.js";
import { placesMade } from "../../src/sim/forest/record.js";
import { distanceToForestItem, FOREST_FULL, FOREST_LOW, forestItemsNear, forestMemoSize, MEMO_MOST, type ForestItem } from "../../src/game/forest/placeParts.js";

import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../src/sim/forest/path.js";
import * as route from "../../src/game/forest/pathRoute.js";
import type { RailDraw } from "../../src/game/town/railParts.js";
import { PATH_FULL, PATH_LOW, PATH_MEMO_MOST, createForestStream, distanceToPathItem, forestPathItemsNear, forestPathMemoSize, type PathItem } from "../../src/game/forest/placeParts.js";

// The router is wrapped so that its calls can be counted; it still does its work.
vi.mock("../../src/game/forest/pathRoute.js", async (orig) => {
  const m = await orig<typeof import("../../src/game/forest/pathRoute.js")>();
  return { ...m, routeLink: vi.fn(m.routeLink) };
});

const SEED = 20261121;

/** The first camp found in cells i 0..39, j -40..39. */
function aCamp(): { i: number; j: number; x: number; z: number } {
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = campPlan(SEED, i, j);
      if (p !== null) return { i, j, x: p.x, z: p.z };
    }
  }
  throw new Error("no camp");
}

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

  it("names a known camp with kind camp and its plan, a cabin with kind cabin, and keys that differ", () => {
    const k = aCamp();
    const c = aCabin();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, k.x + 20, k.z, 100, out);
    const camp = out.find((o) => o.i === k.i && o.j === k.j) as ForestItem;
    expect(camp).toBeDefined();
    expect(camp.kind).toBe(KIND_CAMP);
    expect(camp.camp).toEqual(campPlan(SEED, k.i, k.j));
    expect(camp.cabin).toBeNull();
    expect(camp.key).toBe(k.i * 8192 + (k.j + 4096));
    const cabinOut: ForestItem[] = [];
    forestItemsNear(SEED, c.x + 20, c.z, 100, cabinOut);
    const cabin = cabinOut.find((o) => o.i === c.i && o.j === c.j) as ForestItem;
    expect(cabin.kind).toBe(KIND_CABIN);
    expect(cabin.cabin).toEqual(cabinPlan(SEED, c.i, c.j));
    expect(cabin.camp).toBeNull();
    expect(cabin.key).not.toBe(camp.key);
    // Over a wide sweep every key is unique, whatever the kind, and a cell with a lookout or nothing is not an item.
    const wide: ForestItem[] = [];
    forestItemsNear(SEED, 9000, 400, 3000, wide);
    expect(new Set(wide.map((o) => o.key)).size).toBe(wide.length);
    expect(wide.some((o) => o.kind === KIND_CABIN)).toBe(true);
    expect(wide.some((o) => o.kind === KIND_CAMP)).toBe(true);
    for (const o of wide) expect(o.kind === KIND_CABIN ? o.cabin !== null && o.camp === null : o.camp !== null && o.cabin === null).toBe(true);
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

describe("the forest's path items", () => {
  /** A place near the first link found. */
  function aLink(): { x: number; z: number } {
    for (let i = 0; i < 12; i++) for (let j = -12; j < 12; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
      if (!linkIn(SEED, i, j, kind)) continue;
      const out: PathItem[] = [];
      const piece = route.routeLink(SEED, i, j, kind).pieces[0];
      if (piece === undefined) continue;
      forestPathItemsNear(SEED, piece.xs[0] as number, piece.zs[0] as number, 100, out);
      if (out.length > 0) return { x: piece.xs[0] as number, z: piece.zs[0] as number };
    }
    throw new Error("no link");
  }

  it("names chunks of the links round a point, in a fixed order, the same objects each time, at their middle's distance", () => {
    const at = aLink();
    const a: PathItem[] = [];
    const b: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, a);
    expect(a.length).toBeGreaterThan(2);
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, b);
    expect(b.length).toBe(a.length);
    for (let k = 0; k < a.length; k++) {
      expect(b[k]).toBe(a[k]);
      expect(distanceToPathItem(a[k] as PathItem, at.x, at.z)).toBeLessThanOrEqual(PATH_FULL.release);
    }
    expect(new Set(a.map((o) => o.key)).size).toBe(a.length);
    const far: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, 30, far);
    expect(far.length).toBeLessThan(a.length);
  });

  it("routes a link once however often it is asked", () => {
    const at = aLink();
    const out: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, out);
    const calls = vi.mocked(route.routeLink).mock.calls.length;
    for (let k = 0; k < 200; k++) forestPathItemsNear(SEED, at.x + (k % 7), at.z, PATH_FULL.release, out);
    expect(vi.mocked(route.routeLink).mock.calls.length).toBe(calls);
  });

  it("keeps the memo at 128 links or fewer over a sweep of 300 places 400 m apart, and has the tiers' reaches", () => {
    const out: PathItem[] = [];
    for (let k = 0; k < 300; k++) {
      forestPathItemsNear(SEED, 3000 + 400 * (k % 20), 400 * Math.floor(k / 20) - 2400, PATH_FULL.release, out);
      expect(forestPathMemoSize()).toBeLessThanOrEqual(PATH_MEMO_MOST);
    }
    expect(forestPathMemoSize()).toBeGreaterThan(20);
    expect(PATH_FULL).toEqual({ build: 260, release: 320, near: 260 });
    expect(PATH_LOW).toEqual({ build: 160, release: 220, near: 160 });
  });

  it("drives both parts as one: its stats are the sum of the two", () => {
    const at = aLink();
    const begun: unknown[] = [];
    const host = {
      pose: { x: at.x, y: 0, z: at.z },
      jobs: { begin: (owner: unknown) => begun.push(owner), cancel: () => undefined },
      uploads: { dropped: () => undefined },
    } as unknown as RenderHost;
    const stream = createForestStream(host, {} as unknown as RailDraw, SEED, false);
    stream.seen([]);
    // Every item named within its build reach was begun, and the stream counts them pending: the paths' and the cabins' together.
    const st = stream.stats();
    expect(begun.length).toBeGreaterThan(0);
    expect(st.pending).toBe(begun.length);
    const near: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, near);
    const building = near.filter((o) => distanceToPathItem(o, at.x, at.z) <= PATH_FULL.build).length;
    expect(building).toBeGreaterThan(0);
    expect(st.pending).toBeGreaterThanOrEqual(building);
    stream.dispose();
  });
});
