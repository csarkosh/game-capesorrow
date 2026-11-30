/**
 * The road inland's cells (`inlandRoadCells.ts`): what the streamed cells draw of the engine's road where the town does not, and the town's batches leave to them. Over three worlds: every polygon of a cell lies on the road's bed
 * (the engine's, `inlandRoadFrameAt`) and on its ground, off every segment the town draws, the cells are the same whenever and in whatever order they are made, and every stretch of the road the cells own is covered.
 */
import { describe, expect, it } from "vitest";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { inlandRoadAt, inlandRoadFrameAt } from "@csarkosh/engine/sim/olympic";
import "../../src/terrain.js";
import { streamedRouteOf } from "../../src/sim/town/inlandRoad.js";
import { INLAND_CELL, INLAND_ROW_STEP, cellOffRoad, inlandCell, inlandCentreZ, inlandWorld } from "../../src/game/town/inlandRoadCells.js";
import { inlandKey, stretchPours } from "../../src/game/town/highwayLook.js";
import { asphaltOf, routeEdge, type StretchPaving } from "../../src/game/town/streetGeometry.js";
import { WORLD_SEEDS, planFor } from "./world.js";

describe("the road inland as cells", () => {
  it("is one road: the town's own segments of it are paved in the very stretches the cells lay (the same layer, tone and wear at every x), whatever the street's history gave them", () => {
    let pieces = 0;
    let seams = 0;
    for (const seed of WORLD_SEEDS) {
      const plan = planFor(seed);
      const streamed = streamedRouteOf(plan);
      const anchor = inlandWorld(seed).ground.anchor;
      const key = inlandKey(seed);
      for (const st of plan.streets) {
        if (st.kind !== "route" || streamed[st.id] === true) continue;
        const edge = plan.edges[st.id];
        if (edge === undefined) continue;
        const length = Math.sqrt((st.b.x - st.a.x) ** 2 + (st.b.z - st.a.z) ** 2);
        const tx = (st.b.x - st.a.x) / length;
        const ax = anchor.x + st.a.x;
        const e = routeEdge(seed, edge, ax, tx, length);
        expect(e.paving[0]!.s0).toBe(0);
        expect(e.paving[e.paving.length - 1]!.s1).toBe(length);
        seams += e.paving.length - 1;
        for (const pv of e.paving as readonly StretchPaving[]) {
          const x = ax + ((pv.s0 + pv.s1) / 2) * tx;
          const q = stretchPours(key, x, x + 0.01)[0]!;
          expect({ decade: pv.decade, wear: pv.wear, sf: pv.sf }, `seed ${seed} segment ${st.id} at x ${x.toFixed(1)}`).toEqual({ decade: q.decade, wear: q.wear, sf: q.sf });
          expect(asphaltOf(pv, pv.sf)).toEqual(asphaltOf({ ...pv, decade: q.decade, wear: q.wear }, q.sf));
          pieces++;
        }
      }
    }
    expect(pieces).toBeGreaterThan(40);
    expect(seams).toBeGreaterThan(5);
  });

  it("leaves the town's own segments to the town: a segment has a sidewalk or a junction near it, or is the cells'", () => {
    for (const seed of WORLD_SEEDS) {
      const plan = planFor(seed);
      const streamed = streamedRouteOf(plan);
      const route = plan.streets.filter((s) => s.kind === "route");
      expect(route.length).toBeGreaterThan(50);
      let cells = 0;
      for (const st of route) {
        if (st.walk > 0) expect(streamed[st.id], `seed ${seed} segment ${st.id} has a sidewalk`).toBe(false);
        if (plan.junctions.some((j) => j.streets.includes(st.id))) expect(streamed[st.id], `seed ${seed} segment ${st.id} is in a junction`).toBe(false);
        if (streamed[st.id] === true) cells++;
      }
      // The cells have a good share of it: the stretches no shop fronts and no street meets.
      expect(cells, `seed ${seed}`).toBeGreaterThan(route.length / 4);
    }
  });

  it("lays its paving on the road's bed and on the ground: every triangle's middle within the bed (the engine's perpendicular offset) and its height a lift over the walked ground", () => {
    for (const seed of WORLD_SEEDS) {
      const w = inlandWorld(seed);
      const g = w.ground;
      let triangles = 0;
      const x0 = Math.floor((g.anchor.x - 40) / INLAND_CELL);
      for (let k = x0; k < x0 + 40; k++) {
        if (cellOffRoad(w, k)) continue;
        const a = inlandCell(w, k, 0);
        if (a === null) continue;
        const p = a.positions;
        const ix = a.indices;
        for (let t = 0; t < ix.length; t += 3) {
          const i0 = (ix[t] as number) * 3;
          const i1 = (ix[t + 1] as number) * 3;
          const i2 = (ix[t + 2] as number) * 3;
          const x = ((p[i0] as number) + (p[i1] as number) + (p[i2] as number)) / 3;
          const y = ((p[i0 + 1] as number) + (p[i1 + 1] as number) + (p[i2 + 1] as number)) / 3;
          const z = ((p[i0 + 2] as number) + (p[i1 + 2] as number) + (p[i2 + 2] as number)) / 3;
          const f = inlandRoadFrameAt(seed, x, z);
          expect(f, `seed ${seed} cell ${k}`).not.toBeNull();
          expect(Math.abs((f as { u: number }).u), `seed ${seed} cell ${k} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThanOrEqual(ROAD_BED_HALF + 0.35);
          const lift = y - g.heightAt(x, z);
          expect(lift, `seed ${seed} cell ${k}`).toBeGreaterThan(-0.05);
          expect(lift, `seed ${seed} cell ${k}`).toBeLessThan(0.1);
          triangles++;
        }
      }
      expect(triangles, `seed ${seed}`).toBeGreaterThan(500);
    }
  });

  it("is the same cell whenever it is made, whatever was made before it, and a far level has fewer triangles than the near", () => {
    const seed = WORLD_SEEDS[0] as number;
    const w = inlandWorld(seed);
    const k = Math.floor((w.ground.anchor.x + 1800) / INLAND_CELL);
    const a = inlandCell(w, k, 0);
    inlandCell(w, k + 3, 1);
    inlandCell(w, k - 1, 0);
    const b = inlandCell(w, k, 0);
    expect(a).not.toBeNull();
    expect(Array.from((a as NonNullable<typeof a>).positions)).toEqual(Array.from((b as NonNullable<typeof b>).positions));
    const far = inlandCell(w, k, 1);
    expect((far as NonNullable<typeof far>).indices.length).toBeLessThan((a as NonNullable<typeof a>).indices.length);
    expect(INLAND_ROW_STEP[1]).toBeGreaterThan(INLAND_ROW_STEP[0]);
  });

  it("goes on as far as the engine's road does: cells are built 5 km up the valley, on the road's centre", () => {
    const seed = WORLD_SEEDS[0] as number;
    const w = inlandWorld(seed);
    for (const dx of [2000, 3500, 5000]) {
      const x = w.ground.anchor.x + dx;
      expect(inlandRoadAt(seed, 0, x)).not.toBeNull();
      const k = Math.floor(x / INLAND_CELL);
      expect(cellOffRoad(w, k)).toBe(false);
      const a = inlandCell(w, k, 0);
      expect(a).not.toBeNull();
      // Some vertex of the cell is on the centre line's side of the road: within the bed of its z at the cell's own x.
      const z = inlandCentreZ(seed, x);
      let near = 0;
      const p = (a as NonNullable<typeof a>).positions;
      for (let i = 0; i < p.length; i += 3) if (Math.abs((p[i + 2] as number) - inlandCentreZ(seed, p[i] as number)) < ROAD_BED_HALF + 1) near++;
      expect(near).toBeGreaterThan(100);
      void z;
    }
  });
});
