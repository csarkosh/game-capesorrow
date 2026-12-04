/**
 * The page thread's table where the prep worker did not deliver it (no Worker, it failed, it ran out of time): `holdStops` (`worldStops.ts`) makes it, outside any sample, at the head of each page-side entry that receives the forest
 * (`game.ts`: the renderer's function, `host` and `join`), and is nothing where the table is held. The lookup a sample asks stays held-only.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const SEED = 20261121;

describe("holdStops", () => {
  it("makes the table on a thread that holds none, so that a pad is found and no ask is missed; and is nothing where it is held", async () => {
    vi.resetModules();
    const walks = { n: 0 };
    vi.doMock("../../src/sim/roadside/walk.js", async (original) => {
      const real = (await original()) as typeof import("../../src/sim/roadside/walk.js");
      return { ...real, walkWorld: (seed: number) => (walks.n++, real.walkWorld(seed)) };
    });
    await import("../../src/terrain.js");
    const lookup = await import("../../src/sim/roadside/lookup.js");
    const { holdStops } = await import("../../src/worldStops.js");
    expect(lookup.held(SEED)).toBe(false);
    // Before: a sample sees no pad and the ask is counted.
    const before = lookup.missed();
    expect(lookup.padAtU(SEED, 14, 2470)).toBe(-1);
    expect(lookup.missed()).toBe(before + 1);
    expect(holdStops({ seed: SEED })).toBe(true);
    expect(walks.n).toBe(1);
    const asked = lookup.missed();
    expect(lookup.padAtU(SEED, 14, 2470), "the pad of the played world's stop at z 2,470").toBeGreaterThanOrEqual(0);
    expect(lookup.missed(), "no ask missed after").toBe(asked);
    expect(holdStops({ seed: SEED }), "a no-op where it is held").toBe(false);
    expect(walks.n).toBe(1);
  }, 120_000);

  it("is called at the head of each page-side entry that receives the forest, before the renderer or the world reads the ground", () => {
    const src = readFileSync(new URL("../../src/game.ts", import.meta.url), "utf8");
    const renderer = src.slice(src.indexOf("export function walkRenderer"), src.indexOf("type EmptyGame"));
    expect(renderer.indexOf("holdStops(forest)")).toBeGreaterThan(0);
    expect(renderer.indexOf("holdStops(forest)")).toBeLessThan(renderer.indexOf("createLiteRenderer"));
    for (const entry of ["host:", "join:"]) {
      const line = src.split("\n").find((l) => l.trimStart().startsWith(entry) && l.includes("createWalkWorld")) as string;
      expect(line, entry).toBeDefined();
      expect(line.indexOf("holdStops(o.forest)"), entry).toBeGreaterThan(0);
      expect(line.indexOf("holdStops(o.forest)"), entry).toBeLessThan(line.indexOf("createWalkWorld"));
    }
  });
});
