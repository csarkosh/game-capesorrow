import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { MapDrawer, type Scene, type Tile } from "../../src/game/map/mapDraw.js";
import { mapDataFor, type MapData } from "../../src/game/map/mapData.js";
import { createMapReady } from "../../src/game/map/mapReady.js";
import { PAIRS_A_SLICE, buildGraph, graphFor, graphIfMade, graphSlices } from "../../src/game/map/mapRoute.js";
import { minimapView, newViewState } from "../../src/game/map/mapView.js";
import { RecordingCtx } from "./fakes.js";
import { MAP_SEEDS } from "./seeds.js";

/** The seed's data as a map that has been asked for nothing yet. */
const fresh = (seed: number): MapData => ({ ...mapDataFor(seed) });

describe("what the map makes before it is wanted", () => {
  for (const seed of MAP_SEEDS) {
    it(`makes the streets' graph in slices of bounded work, the same graph as at once (seed ${seed})`, () => {
      const data = fresh(seed);
      const n = data.segments.length;
      let most = 0;
      let slices = 0;
      const job = graphSlices(data.segments);
      let step = job.next();
      for (; step.done !== true; step = job.next()) {
        slices++;
        most = Math.max(most, step.value);
      }
      expect(slices).toBeGreaterThan(20);
      expect(most).toBeLessThanOrEqual(PAIRS_A_SLICE + 2 * n);
      expect(step.value).toEqual({ ...buildGraph(data.segments), buildMs: 0 });
    });
  }

  it("makes one thing a step: a slice, a tile or the phone, and then nothing", () => {
    const data = fresh(MAP_SEEDS[0] as number);
    const drawer = new MapDrawer(new RecordingCtx(), () => 0);
    const makePhone = vi.fn();
    const ready = createMapReady(data, drawer, makePhone);
    let steps = 0;
    for (; !ready.done(); steps++) {
      expect(steps).toBeLessThan(1000);
      const tiles = drawer.built;
      const phones = makePhone.mock.calls.length;
      const graph = graphIfMade(data) !== null;
      ready.step([]);
      expect(drawer.built - tiles).toBeLessThanOrEqual(1);
      expect(drawer.built - tiles + (makePhone.mock.calls.length - phones) + (graph !== (graphIfMade(data) !== null) ? 1 : 0)).toBeLessThanOrEqual(1);
    }
    expect(makePhone).toHaveBeenCalledTimes(1);
    expect(drawer.built).toBeGreaterThan(5);
    const made = graphIfMade(data);
    expect(graphFor(data)).toBe(made);
    ready.step([]);
    expect(makePhone).toHaveBeenCalledTimes(1);
  });

  it("makes no tile in a draw, and the view's own first, so a map shown early fills in a tile a frame", () => {
    const data = fresh(MAP_SEEDS[0] as number);
    const ctx = new RecordingCtx();
    const drawer = new MapDrawer(ctx, () => 0);
    drawer.onlyMade = true;
    const ready = createMapReady(data, drawer, () => undefined);
    const at = data.places[0] as { x: number; z: number };
    const scene = { data, view: minimapView(newViewState(), 220, 220, at.x, at.z, 0), e: 0, night: 0, dpr: 1, large: false, soft: false, player: { ...at, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null } as Scene;
    drawer.draw(scene);
    expect(drawer.built).toBe(0);
    expect(drawer.partial).toBe(true);
    const shown = drawer.tiles.length;
    expect(shown).toBeGreaterThan(0);
    const grid = ctx.rec.strokes;
    for (let i = 0; i < shown; i++) {
      expect(drawer.partial).toBe(true);
      expect(drawer.madeOf(drawer.tiles)).toBeCloseTo(i / shown, 9);
      ready.step(drawer.tiles);
      drawer.draw(scene);
    }
    expect(drawer.partial).toBe(false);
    expect(drawer.madeOf(drawer.tiles)).toBe(1);
    expect(grid).toBeGreaterThan(0);
    // Once all is made, the loading sheet is not drawn: as many operations as a drawer that makes its own.
    const plain = new MapDrawer(new RecordingCtx(), () => 0);
    plain.draw(scene);
    expect(drawer.ops).toBe(plain.ops);
  });

  it("makes the tile nearest the player first", () => {
    const tiles = [{ x0: 2000, z0: 0 }, { x0: 0, z0: 0 }, { x0: 500, z0: 0 }] as unknown as Tile[];
    const asked: Tile[][] = [];
    createMapReady(fresh(MAP_SEEDS[0] as number), { makeNext: (_d, first) => asked.push([...(first ?? [])]) > 0 }, () => undefined).step(tiles, 100, 100);
    expect(asked[0]?.map((t) => t.x0)).toEqual([0, 500, 2000]);
  });
});
