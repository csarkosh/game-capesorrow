/**
 * Where a valley's road leaves the highway, as ground (`sim/town/roadJoin.ts`): the engine's ground beside the bridge's end falls up to a couple of metres under the road's grade line within 30 m of the road's start, and the bed there is a deck at the
 * grade line, so that the ground a car and a walker stand on is the smooth road the drawing lays. Seed 20261121, k = -2, -1, 1, 2.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { INLAND_CELL, inlandCell, inlandWorldOf } from "../../src/game/town/inlandRoadCells.js";
import { PYLON_HALF, PYLON_OFF, bridgeOfValley, pylonBoxes } from "../../src/sim/town/bridgeDeck.js";
import { JOIN_LEN, joinOf, joinTopAt } from "../../src/sim/town/roadJoin.js";
import { roadStartOf } from "../../src/sim/town/valleyRoad.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEED = 20261121;
const VALLEYS: readonly number[] = [-2, -1, 1, 2];

describe("the road's bed over the bank where it leaves the highway", () => {
  const ground = groundOf(worldFor(SEED));
  for (const k of VALLEYS) {
    it(`valley ${k}: the ground across the whole bed is the grade line, at the centre and 4 m either side, from the road's start to ${JOIN_LEN} m on`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      for (let dx = 0; dx <= JOIN_LEN; dx += 0.5) {
        const r = inlandRoadAt(SEED, k, s.x + dx) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        for (const off of [-4, 0, 4]) {
          const h = ground.heightAt(s.x + dx, r.centreZ + off);
          // Beside the highway the road lies on its fall along z (up to 0.14 m over 4 m at 3.5 percent); past the blend it is the grade line.
          const slack = dx >= 18 ? 0.02 : 0.2;
          expect(Math.abs(h - r.grade), `x +${dx}, ${off} m across`).toBeLessThan(slack);
        }
      }
    });
    it(`valley ${k}: the ground is smooth along the road's centre, no step over 5 cm in 25 cm`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      let last = NaN;
      for (let dx = -6; dx <= JOIN_LEN + 20; dx += 0.25) {
        const x = s.x + dx;
        const r = inlandRoadAt(SEED, k, Math.max(x, s.x)) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        const h = ground.heightAt(x, r.centreZ);
        if (!Number.isNaN(last)) expect(Math.abs(h - last), `at x +${dx}`).toBeLessThan(0.05);
        last = h;
      }
    });
    it(`valley ${k}: the road meets the highway's deck with no step over 3 cm, at the centre and 4 m either side`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      const b = bridgeOfValley(SEED, k) as NonNullable<ReturnType<typeof bridgeOfValley>>;
      for (const off of [-4, 0, 4]) {
        const z = s.z + off;
        const cx = b.centreX(z);
        let last = NaN;
        for (let x = cx + 4; x <= cx + 20; x += 0.1) {
          const h = ground.heightAt(x, z);
          if (!Number.isNaN(last)) expect(Math.abs(h - last), `${off} m across at ${(x - cx).toFixed(1)} m from the centre line`).toBeLessThan(0.03);
          last = h;
        }
      }
    });
    it(`valley ${k}: the deck stands only on the bed: ${ROAD_BED_HALF + 1.5} m to the side the ground is the engine's own, and past the join nothing is changed`, () => {
      const j = joinOf(SEED, k) as NonNullable<ReturnType<typeof joinOf>>;
      expect(joinTopAt(j, j.x0 + 10, (j.cz[10] as number) + ROAD_BED_HALF + 1.5)).toBe(-Infinity);
      expect(joinTopAt(j, j.x0 + JOIN_LEN + 1, j.cz[JOIN_LEN] as number)).toBe(-Infinity);
      expect(joinTopAt(j, j.x0 - 1, j.cz[0] as number)).toBe(-Infinity);
    });
  }
});

describe("what is drawn and what stands at the join", () => {
  for (const k of VALLEYS) {
    it(`valley ${k}: the cells lay a retaining face down each side of the deck where the bank falls, and none past the join`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      const w = inlandWorldOf(SEED, k) as NonNullable<ReturnType<typeof inlandWorldOf>>;
      let low = 0;
      let past = 0;
      for (let c = Math.floor(s.x / INLAND_CELL); c <= Math.floor((s.x + JOIN_LEN + 130) / INLAND_CELL); c++) {
        const a = inlandCell(w, c, 0);
        if (a === null) continue;
        const p = a.positions;
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i] as number;
          const r = inlandRoadAt(SEED, k, x);
          if (r === null) continue;
          // A face's foot: at the bed's edge, more than half a metre under the grade line.
          if (Math.abs(Math.abs((p[i + 2] as number) - r.centreZ) - ROAD_BED_HALF) < 0.1 && r.grade - (p[i + 1] as number) > 0.5) {
            low++;
            if (x > s.x + JOIN_LEN + 1) past++;
          }
        }
      }
      // (A valley whose bank holds the ground up to the grade has no face: k = -2's does not fall.)
      if (k !== -2) expect(low, "vertices at the foot of a retaining face").toBeGreaterThan(8);
      expect(past, "none past the join").toBe(0);
    });
    it(`valley ${k}: the end pylon stands clear of the road's bed by a metre at least`, () => {
      const b = bridgeOfValley(SEED, k) as NonNullable<ReturnType<typeof bridgeOfValley>>;
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      for (const p of pylonBoxes(b)) {
        if (p.x < b.centreX(p.z)) continue;
        // The pylon on the road's side: its nearest corner to the road's centre line, across the bed.
        for (const cx of [p.x - p.half, p.x + p.half]) {
          if (cx < s.x - 1) continue;
          const r = inlandRoadAt(SEED, k, Math.max(cx, s.x)) as NonNullable<ReturnType<typeof inlandRoadAt>>;
          const len = Math.sqrt(1 + r.centreDz * r.centreDz);
          for (const cz of [p.z - p.half, p.z + p.half]) expect(Math.abs(cz - r.centreZ) / len, `pylon ${p.index} at ${cx.toFixed(1)}, ${cz.toFixed(1)}`).toBeGreaterThan(ROAD_BED_HALF + 1);
        }
      }
      expect(PYLON_OFF).toBeGreaterThan(PYLON_HALF);
    });
  }
});
