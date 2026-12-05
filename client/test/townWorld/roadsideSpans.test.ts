/**
 * The coast highway's bridges at every valley (`bridgeDeck.ts`): the highway crosses each river's mouth on a deck, not only the town's. The engine takes the road's bed out across each valley
 * (the ground under its centre line is the channel's, -7 m, for 135 to 200 m), so the game lays a deck over every span, found by arithmetic on z and kept per seed and valley.
 *
 * What is held here: the walking ground follows the grade line over each span and its approaches (centre line and both lanes); the town's own bridge is the one it was; a span is found by z with
 * the engine's own numbers; away from a span the walking ground is the ground without bridges, bit for bit, and a sample there makes no object; the surface of the road is paved over each deck, and a
 * road inland that nothing draws is not paved.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { bridgeSpanFor, inlandRoadFrameAt, roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { walkGround } from "../../src/sim/car/start.js";
import { PAVED } from "../../src/sim/car/types.js";
import { BRIDGE_END, BRIDGE_HALF, bridgeOfValley, bridgeTopAt, spanAt, spansWithin, withBridges, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { baseGround } from "../../src/sim/town/decks.js";
import { nextPole, polesIn, poleAt } from "../../src/sim/town/powerLine.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { withStreets } from "../../src/sim/town/streetField.js";

const SEEDS: readonly number[] = [20261121, 1, 7, 5, 11];
const VALLEYS: readonly number[] = [-2, -1, 0, 1, 2];
/** How far the walking ground may stand from the grade line over a span and its approaches, metres. */
const NEAR = 0.05;
/** The lanes' centres, metres from the centre line: a lane is half the bed's width less a car's. */
const LANES: readonly number[] = [-2.75, 0, 2.75];

describe("the walking ground at every valley's span", () => {
  for (const seed of SEEDS) {
    for (const k of VALLEYS) {
      it(`follows the grade line across the span and its approaches, centre line and both lanes (seed ${seed}, valley ${k})`, () => {
        const s = bridgeSpanFor(seed, k);
        expect(s, "the coast has valleys").not.toBeNull();
        const { zA, zB } = s as NonNullable<typeof s>;
        const ground = walkGround(seed);
        let worst = 0;
        let at = "";
        for (let z = zA - BRIDGE_END; z <= zB + BRIDGE_END; z += 1) {
          for (const u of LANES) {
            const x = roadCenterX(seed, z) + u;
            const d = Math.abs(ground.heightAt(x, z) - roadGradeAt(seed, z).h);
            if (d > worst) {
              worst = d;
              at = `z ${z.toFixed(1)}, ${u} m off the centre line: ground ${ground.heightAt(x, z).toFixed(2)}, grade ${roadGradeAt(seed, z).h.toFixed(2)}`;
            }
          }
        }
        expect(worst, at).toBeLessThan(NEAR);
      });
    }
  }
});

describe("the spans, found by z", () => {
  it("are the engine's own at each valley, the town's at valley 0 and the same object each time", () => {
    for (const seed of SEEDS) {
      for (const k of VALLEYS) {
        const b = bridgeOfValley(seed, k) as Bridge;
        const s = bridgeSpanFor(seed, k) as NonNullable<ReturnType<typeof bridgeSpanFor>>;
        expect(b, `seed ${seed} valley ${k}`).not.toBeNull();
        expect(b.zA).toBe(s.zA);
        expect(b.zB).toBe(s.zB);
        expect(b.axisZ).toBeGreaterThan(b.zA);
        expect(b.axisZ).toBeLessThan(b.zB);
        expect(bridgeOfValley(seed, k)).toBe(b);
        expect(b.centreX(b.zA)).toBe(roadCenterX(seed, b.zA));
        expect(b.gradeAt(b.zB)).toBe(roadGradeAt(seed, b.zB).h);
      }
      // The town's own bridge is valley 0's record, with its road inland's mouth, and the list of the town's is that alone.
      expect(bridgeOfValley(seed, 0)).toBe(worldSpans(seed)[0]);
      expect(worldSpans(seed).length).toBe(1);
    }
  });

  it("answer a z with the one bridge it is over (a span and BRIDGE_END each side), and none between", () => {
    for (const seed of SEEDS) {
      for (const k of VALLEYS) {
        const b = bridgeOfValley(seed, k) as Bridge;
        expect(spanAt(seed, (b.zA + b.zB) / 2)).toBe(b);
        expect(spanAt(seed, b.zA - BRIDGE_END + 0.01)).toBe(b);
        expect(spanAt(seed, b.zB + BRIDGE_END - 0.01)).toBe(b);
        expect(spanAt(seed, b.zA - BRIDGE_END - 0.01)).toBeNull();
        expect(spanAt(seed, b.zB + BRIDGE_END + 0.01)).toBeNull();
        expect(spansWithin(seed, b.zA + 1, b.zB - 1)).toEqual([b]);
      }
      // Between two valleys: no span, whichever way the cache was warmed.
      const a = bridgeOfValley(seed, 1) as Bridge;
      const c = bridgeOfValley(seed, 2) as Bridge;
      expect(spanAt(seed, (a.zB + c.zA) / 2)).toBeNull();
      expect(spanAt(seed, (a.zB + c.zA) / 2 + 3000)).toBeNull();
      expect(spansWithin(seed, a.zB + 20, c.zA - 20)).toEqual([]);
      expect(spansWithin(seed, a.zA - 5, c.zB + 5)).toEqual([a, c]);
    }
  });

  it("find a bridge at valleys far down the coast (the highway runs on without end), each in its own place", () => {
    const seed = 20261121;
    for (const k of [-9, -5, 4, 6, 12]) {
      const b = bridgeOfValley(seed, k) as Bridge;
      expect(b, `valley ${k}`).not.toBeNull();
      expect(b.zB).toBeGreaterThan(b.zA);
      expect(spanAt(seed, (b.zA + b.zB) / 2)).toBe(b);
      expect(bridgeTopAt(seed, roadCenterX(seed, b.axisZ), b.axisZ)).toBe(roadGradeAt(seed, b.axisZ).h);
    }
  });
});

describe("the ground with bridges, away from every span", () => {
  /** The ground a game is walked on, less the bridges. */
  function without(seed: number): GroundField {
    return withStreets(baseGround(seed), seed);
  }

  it("is the ground without them, by Object.is, on a lattice along the highway (heights, normals, standing and above)", () => {
    for (const seed of [20261121, 1]) {
      const base = without(seed);
      const field = withBridges(base, seed);
      const n1 = { x: 0, y: 0, z: 0 };
      const n2 = { x: 0, y: 0, z: 0 };
      let checked = 0;
      for (const [z0, z1] of [[-6000, -2500], [900, 3500], [4000, 7000]] as const) {
        for (let z = z0; z <= z1; z += 61.7) {
          for (const u of [-40, -7, 0, 5.5, 6.9, 7.1, 40]) {
            const x = roadCenterX(seed, z) + u;
            expect(spanAt(seed, z), `z ${z}`).toBeNull();
            expect(Object.is(field.heightAt(x, z), base.heightAt(x, z)), `height at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
            base.normalAt(x, z, n1);
            field.normalAt(x, z, n2);
            expect(Object.is(n1.x, n2.x) && Object.is(n1.y, n2.y) && Object.is(n1.z, n2.z)).toBe(true);
            expect(Object.is(field.standNormalY?.(x, z), base.standNormalY?.(x, z))).toBe(true);
            const y = base.heightAt(x, z) + 1.3;
            expect(field.above?.(x, y, z)).toBe(base.above?.(x, y, z));
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(300);
    }
  });

  /** One loop for every ground (its code is shared, so warmed once): the four questions a walker and a car ask, at integer places. */
  function sweep(field: GroundField, out: { x: number; y: number; z: number }, n: number): number {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      const z = 2000 + (i % 3000);
      const x = 100 + (i % 7);
      sink += field.heightAt(x, z);
      field.normalAt(x, z, out);
      sink += out.y + (field.standNormalY?.(x, z) ?? 0) + (field.above?.(x, 3, z) === true ? 1 : 0);
    }
    return sink;
  }
  v8.setFlagsFromString("--expose_gc");
  const gcNow = vm.runInNewContext("gc") as () => void;

  /**
   * What a run of `n` samples of `field` costs the heap, exactly: the bytes it grew by from a collected heap, and the minor collections it made (a run that makes nothing makes none; one that makes enough to
   * collect shows in the count where its growth is cut back by the collection). The places are small integers, which are passed with no box; a double passed to a function that is not inlined is boxed by its caller,
   * and the engine's own ground makes about 30 bytes a sample on its own, so the whole walking ground is not what is measured: the wrapper over a ground that makes nothing is.
   */
  async function cost(field: GroundField, n: number): Promise<{ grew: number; minors: number }> {
    const out = { x: 0, y: 0, z: 0 };
    let minors = 0;
    const watch = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
    });
    watch.observe({ entryTypes: ["gc"] });
    gcNow();
    await new Promise((r) => setImmediate(r));
    minors = 0;
    const before = v8.getHeapStatistics().used_heap_size;
    const sink = sweep(field, out, n);
    const grew = v8.getHeapStatistics().used_heap_size - before;
    await new Promise((r) => setImmediate(r));
    watch.disconnect();
    if (sink === 0.123) throw new Error("unreachable");
    return { grew, minors };
  }

  it("makes no object for a sample: 300,000 samples (height, normal, standing, above) through the wrapper grow the heap by under 0.5 MB and make no minor collection, as the same loop over the bare ground", async () => {
    // A base that makes no object, so that what is measured is the wrapper's: its early exit and its lookup, and nothing else.
    const flat: GroundField = {
      heightAt: () => 2.5,
      normalAt(_x, _z, out) {
        out.x = 0;
        out.y = 1;
        out.z = 0;
      },
      standNormalY: () => 1,
      above: (_x, y) => y > 2.5,
    };
    const seed = 20261121;
    const wrapped = withBridges(flat, seed);
    // The 3,000 m of z the loop covers (2000 to 5000) holds no span of the world.
    expect(spanAt(seed, 2000)).toBeNull();
    expect((bridgeOfValley(seed, 1) as Bridge).zA).toBeGreaterThan(5000);
    expect(spansWithin(seed, 1990, 5010)).toEqual([]);
    // Warm: the loop's code optimised, the window learnt.
    for (let r = 0; r < 6; r++) {
      await cost(flat, 100_000);
      await cost(wrapped, 100_000);
    }
    const bare = await cost(flat, 300_000);
    const through = await cost(wrapped, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(through.minors, `through the wrapper: grew ${(through.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(through.grew, `through the wrapper (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);
});

describe("the road's surface at each valley", () => {
  it("is paved over each deck, the bed and the sidewalks", () => {
    for (const seed of SEEDS) {
      for (const k of VALLEYS) {
        const b = bridgeOfValley(seed, k) as Bridge;
        for (let z = b.zA; z <= b.zB; z += 7) {
          for (const u of [-BRIDGE_HALF + 0.05, -ROAD_BED_HALF, 0, ROAD_BED_HALF, BRIDGE_HALF - 0.05]) {
            expect(surfaceAt(seed, roadCenterX(seed, z) + u, z), `seed ${seed} valley ${k} z ${z.toFixed(0)} u ${u}`).toBe(PAVED);
          }
        }
      }
    }
  });

  it("calls the road inland of every valley paved on its bed (`CAR_SURFACE_RULE` 4: the streamed cells draw each valley's)", () => {
    for (const seed of SEEDS) {
      let drawn = 0;
      for (const k of [-2, -1, 1, 2]) {
        const b = bridgeOfValley(seed, k) as Bridge;
        let found = 0;
        // March inland of the span's far end, along the road inland's own centre line: where the engine has one, the car's surface is paved on its bed.
        for (let x = roadCenterX(seed, b.zB) + 12; x < roadCenterX(seed, b.zB) + 1500; x += 25) {
          for (let z = b.zA - 400; z <= b.zB + 400; z += 5) {
            const f = inlandRoadFrameAt(seed, x, z);
            if (f === null || f.k !== k || Math.abs(f.u) > ROAD_BED_HALF - 0.5) continue;
            expect(surfaceAt(seed, x, z), `seed ${seed}: the road inland of valley ${k} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(PAVED);
            found++;
          }
        }
        expect(found, `seed ${seed} valley ${k}: a road inland to look at`).toBeGreaterThan(20);
      }
      // Valley 0's is drawn by the plan and the streamed cells and stays paved.
      const b0 = bridgeOfValley(seed, 0) as Bridge;
      for (let x = roadCenterX(seed, b0.zB) + 60; x < roadCenterX(seed, b0.zB) + 700; x += 25) {
        for (let z = b0.zA - 800; z <= b0.zB + 800; z += 4) {
          const f = inlandRoadFrameAt(seed, x, z);
          if (f === null || f.k !== 0 || Math.abs(f.u) > ROAD_BED_HALF - 0.5) continue;
          expect(surfaceAt(seed, x, z)).toBe(PAVED);
          drawn++;
        }
      }
      expect(drawn, `seed ${seed}: valley 0's road inland`).toBeGreaterThan(50);
    }
  });
});

describe("the power line at each valley's span", () => {
  // (The town's own bridge, valley 0's, keeps the poles it has: the town's power line is held to a pole every 45 m by `townRail/crossings.test.ts`.)
  it("has no pole over a span or in the river beside it, and crosses it from the last pole before to the first after", () => {
    for (const seed of SEEDS) {
      for (const k of VALLEYS.filter((v) => v !== 0)) {
        const b = bridgeOfValley(seed, k) as Bridge;
        const poles = polesIn(seed, b.zA - 300, b.zB + 300);
        expect(poles.length, `seed ${seed} valley ${k}`).toBeGreaterThan(4);
        for (const p of poles) {
          expect(p.z < b.zA - BRIDGE_END || p.z > b.zB + BRIDGE_END, `seed ${seed} valley ${k}: a pole at z ${p.z.toFixed(1)} over the span ${b.zA.toFixed(1)} to ${b.zB.toFixed(1)}`).toBe(true);
          // Where a pole stands the ground is dry: well over the sea, not the channel's or the river's bed.
          expect(elevationSampleAt(seed, p.x, p.z).h, `seed ${seed} valley ${k}: a pole at z ${p.z.toFixed(1)}`).toBeGreaterThan(2);
        }
        const before = [...poles].reverse().find((p) => p.z < b.zA) as { k: number; z: number };
        const after = nextPole(seed, before.k);
        expect(after.z, `seed ${seed} valley ${k}`).toBeGreaterThan(b.zB + BRIDGE_END);
        // It is the first that stands after the span: its neighbour before is over the span or beside it (a pole nominally in the span stands nowhere).
        expect(after.k).toBeGreaterThan(before.k + 1);
        expect(poleAt(seed, after.k - 1).z).toBeLessThan(b.zB + BRIDGE_END + 1);
      }
    }
  });
});
