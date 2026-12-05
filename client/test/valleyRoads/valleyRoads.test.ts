/**
 * The road inland of every valley, not the town's alone (`sim/town/valleyRoad.ts`, `bridgeMouth.ts`, `car/surface.ts`, `game/town/inlandRoadCells.ts`): the engine grades one for each valley of the coast, and the game paves it to the car, opens the bridge's
 * side where it leaves the highway and draws it, for the valleys the camera is near. Seed 20261121: its valleys' mouths are k=-2 at z -17051 (road on the +1 side, the span's end zB), k=-1 at -8383 (side -1, zA), k=1 at 9429 (+1) and k=2 at 17084 (-1).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { bridgeSpanFor, inlandRoadAt, inlandRoadFrameAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { INLAND_CELL, cellOffRoad, inlandCell, inlandWorld, inlandWorldOf } from "../../src/game/town/inlandRoadCells.js";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { PAVED } from "../../src/sim/car/types.js";
import { BRIDGE_PARAPET, bridgeOfValley, constrainBridge, constrainPylons, inMouth, mouthRange, pylonStations } from "../../src/sim/town/bridgeDeck.js";
import { MOUTH_CLEAR } from "../../src/sim/town/bridgeMouth.js";
import { CAR_SURFACE_TUNABLES } from "../../src/sim/town/carSurfaceVersion.js";
import { BRIDGE_TUNABLES } from "../../src/sim/town/bridgeVersion.js";
import { INLAND_FAR, onValleyRoad, roadStartOf, roadStartX } from "../../src/sim/town/valleyRoad.js";

const SEED = 20261121;
/** Each valley's road side as the seed gives it. */
const SIDES: Readonly<Record<number, number>> = { [-2]: 1, [-1]: -1, 1: 1, 2: -1 };
const VALLEYS: readonly number[] = [-2, -1, 1, 2];

/** The road's centre z and the factor that turns a perpendicular distance into a distance along z, at x. */
function at(k: number, x: number): { z: number; len: number } {
  const r = inlandRoadAt(SEED, k, x);
  if (r === null) throw new Error(`no road at ${x}`);
  return { z: r.centreZ, len: Math.sqrt(1 + r.centreDz * r.centreDz) };
}

describe("the versions that moved", () => {
  it("raises the car's surface rule to 4 and the set of spans to 3", () => {
    expect(CAR_SURFACE_TUNABLES.CAR_SURFACE_RULE).toBe(4);
    expect(BRIDGE_TUNABLES.BRIDGE_SPANS).toBe(3);
  });
});

describe("the road inland starts where the engine says", () => {
  for (const k of VALLEYS) {
    it(`valley ${k}: starts at the span's end on its bank`, () => {
      const s = roadStartOf(SEED, k);
      expect(s).not.toBeNull();
      expect((s as NonNullable<typeof s>).side).toBe(SIDES[k]);
      const span = bridgeSpanFor(SEED, k) as NonNullable<ReturnType<typeof bridgeSpanFor>>;
      expect((s as NonNullable<typeof s>).z).toBe(SIDES[k] === 1 ? span.zB : span.zA);
      expect(roadStartX(SEED, k)).toBe((s as NonNullable<typeof s>).x);
    });
  }
});

describe("the car's surface on the road inland of every valley", () => {
  for (const k of VALLEYS) {
    it(`valley ${k}: paved on its bed at many x, not 20 m to either side`, () => {
      const start = roadStartX(SEED, k);
      for (const dx of [8, 40, 150, 700, 2500, 9000, 30000]) {
        const x = Math.round(start + dx);
        const { z, len } = at(k, x);
        expect(surfaceAt(SEED, x, z), `centre at x ${x}`).toBe(PAVED);
        expect(surfaceAt(SEED, x, z + (ROAD_BED_HALF - 0.5) * len), `edge at x ${x}`).toBe(PAVED);
        // (Within a few metres of the highway, 20 m along z from the road is the highway's own bed.)
        if (dx < 60) continue;
        expect(surfaceAt(SEED, x, z + 20 * len), `20 m left at x ${x}`).not.toBe(PAVED);
        expect(surfaceAt(SEED, x, z - 20 * len), `20 m right at x ${x}`).not.toBe(PAVED);
      }
    });
    it(`valley ${k}: nothing is paved before the road starts, beside the highway's own bed`, () => {
      const start = roadStartX(SEED, k);
      const { z } = at(k, start + 100);
      // A point of the road's line carried back across the highway, in the sea: not the road's.
      expect(surfaceAt(SEED, Math.round(start - 400), z)).not.toBe(PAVED);
    });
    it(`valley ${k}: the bed is continuous from the highway's bed to the road`, () => {
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      // Along the road's centre from the highway's centre line out, every point is paved (deck, bed, or the road's own).
      for (let x = s.x - 3; x <= s.x + 40; x += 0.5) {
        const r = inlandRoadAt(SEED, k, Math.max(x, s.x));
        const z = x >= s.x ? (r as NonNullable<typeof r>).centreZ : s.z;
        expect(surfaceAt(SEED, x, z), `x ${x}`).toBe(PAVED);
      }
    });
  }
  it("is not asked of the engine past INLAND_FAR, and gives no throw there", () => {
    expect(() => surfaceAt(SEED, INLAND_FAR + 5000, 9429)).not.toThrow();
    expect(surfaceAt(SEED, INLAND_FAR + 5000, 9429)).not.toBe(PAVED);
  });
  it("leaves valley 0's road as it was: paved on its bed, not beside it", () => {
    const start = roadStartX(SEED, 0);
    for (const dx of [60, 400, 2000, 9000]) {
      const x = Math.round(start + dx);
      const { z, len } = at(0, x);
      expect(surfaceAt(SEED, x, z)).toBe(PAVED);
      expect(surfaceAt(SEED, x, z + 20 * len)).not.toBe(PAVED);
    }
  });
});

describe("the bounds that spare the engine a question", () => {
  it("answer as the engine's frame does at every place near a road inland, valley 0's and the others'", () => {
    let on = 0;
    for (const k of [-2, -1, 0, 1, 2]) {
      const start = roadStartX(SEED, k);
      for (let dx = -20; dx < 3000; dx += 13) {
        const x = Math.round(start + dx);
        const r = inlandRoadAt(SEED, k, Math.max(x, start));
        if (r === null) continue;
        for (let dz = -12; dz <= 12; dz += 1.5) {
          const z = Math.round(r.centreZ + dz);
          const f = inlandRoadFrameAt(SEED, x, z);
          const want = f !== null && Math.abs(f.u) <= ROAD_BED_HALF;
          expect(onValleyRoad(SEED, x, z), `valley ${k} at (${x}, ${z})`).toBe(want);
          if (want) on++;
        }
      }
    }
    expect(on).toBeGreaterThan(1000);
  });
});

describe("the bridge's side where the road inland leaves the highway", () => {
  for (const k of VALLEYS) {
    const end = SIDES[k] === 1 ? "B" : "A";
    it(`valley ${k}: the mouth is at the span's end ${end}, the rail stays solid elsewhere`, () => {
      const b = bridgeOfValley(SEED, k) as NonNullable<ReturnType<typeof bridgeOfValley>>;
      expect(b.mouth).toBeDefined();
      const m = b.mouth as NonNullable<typeof b.mouth>;
      expect(m.end).toBe(end);
      expect(m.open).toBeGreaterThan(MOUTH_CLEAR);
      const range = mouthRange(b) as NonNullable<ReturnType<typeof mouthRange>>;
      expect(end === "B" ? range[1] : range[0]).toBe(end === "B" ? b.zB : b.zA);
      const hull = (x: number, z: number): { x: number; y: number; z: number } => ({ x, y: b.gradeAt(z) + PLAYER_HALF.y + 0.1, z });
      const still = { x: 0, y: 0, z: 0 };
      // In the mouth the road's side is open; across the same span, the middle of it, the same place is held by the rail.
      const zIn = (range[0] + range[1]) / 2;
      expect(inMouth(b, zIn)).toBe(true);
      const open = hull(b.centreX(zIn) + BRIDGE_PARAPET, zIn);
      expect(constrainBridge(SEED, open, { ...still }, undefined, CAR_RADIUS)).toBe(false);
      const mid = (b.zA + b.zB) / 2;
      const shut = hull(b.centreX(mid) + BRIDGE_PARAPET, mid);
      expect(constrainBridge(SEED, shut, { ...still }, undefined, CAR_RADIUS)).toBe(true);
      // The other side of the deck is held in the mouth too.
      const left = hull(b.centreX(zIn) - BRIDGE_PARAPET, zIn);
      expect(constrainBridge(SEED, left, { ...still }, undefined, CAR_RADIUS)).toBe(true);
      // The pylons of that end stand past the mouth, the other end's where they always did.
      const [sa, sb] = pylonStations(b);
      if (end === "B") {
        expect(sb).toBeCloseTo(b.zB - m.open - 1.3, 6);
        expect(sa).toBeCloseTo(b.zA + 1.4, 6);
      } else {
        expect(sa).toBeCloseTo(b.zA + m.open + 1.3, 6);
        expect(sb).toBeCloseTo(b.zB - 1.4, 6);
      }
    });
    it(`valley ${k}: a car's circles go from the road on to the highway and back with neither rail nor pylon in the way`, () => {
      const b = bridgeOfValley(SEED, k) as NonNullable<ReturnType<typeof bridgeOfValley>>;
      const s = roadStartOf(SEED, k) as NonNullable<ReturnType<typeof roadStartOf>>;
      const still = { x: 0, y: 0, z: 0 };
      for (let x = s.x + 60; x >= s.x - 4; x -= 0.25) {
        const z = x >= s.x ? at(k, x).z : s.z;
        const p = { x, y: b.gradeAt(z) + PLAYER_HALF.y + 0.1, z };
        expect(constrainBridge(SEED, { ...p }, { ...still }, undefined, CAR_RADIUS), `rail at x ${x}`).toBe(false);
        expect(constrainPylons(SEED, { ...p }, { ...still }, undefined, CAR_RADIUS), `pylon at x ${x}`).toBe(false);
      }
      // (The deck's own centre line stays the highway's: a car on it is not held either.)
      expect(constrainBridge(SEED, { x: roadCenterX(SEED, s.z), y: b.gradeAt(s.z) + 1, z: s.z - 5 }, { ...still }, undefined, CAR_RADIUS)).toBe(false);
    });
  }
});

describe("the road's cells at every valley", () => {
  for (const k of [1, -1]) {
    it(`valley ${k}: cells are built and their vertices sit on the engine's road grade`, () => {
      const w = inlandWorldOf(SEED, k);
      expect(w).not.toBeNull();
      const world = w as NonNullable<typeof w>;
      const start = roadStartX(SEED, k);
      let checked = 0;
      for (const dx of [10, 300, 2000, 6000]) {
        const cell = Math.floor((start + dx) / INLAND_CELL);
        expect(cellOffRoad(world, cell)).toBe(false);
        const a = inlandCell(world, cell, 0);
        expect(a, `cell ${cell}`).not.toBeNull();
        const p = (a as NonNullable<typeof a>).positions;
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i] as number;
          const y = p[i + 1] as number;
          const z = p[i + 2] as number;
          expect(x).toBeGreaterThanOrEqual(world.stretches[0]!.x0 - 25);
          const r = inlandRoadAt(SEED, k, x);
          if (r === null) continue;
          const len = Math.sqrt(1 + r.centreDz * r.centreDz);
          if (Math.abs(z - r.centreZ) / len > ROAD_BED_HALF) continue;
          // The engine's ground within 30 m of the highway's edge is its own join of the road's grade to the highway's embankment, up to a couple of metres off the grade line there (the cells draw on the ground as it is); beyond it the cells' vertices are the grade and the paving's lift.
          const off = Math.abs(y - r.grade);
          if (x - start < 30) expect(off, `near the highway at x ${x.toFixed(1)}`).toBeLessThan(3);
          else {
            expect(off, `vertex at x ${x.toFixed(1)}`).toBeLessThan(0.1);
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(1000);
    });
    it(`valley ${k}: no cell before the road starts and none past the engine's reach`, () => {
      const w = inlandWorldOf(SEED, k) as NonNullable<ReturnType<typeof inlandWorldOf>>;
      expect(cellOffRoad(w, Math.floor((roadStartX(SEED, k) - 400) / INLAND_CELL))).toBe(true);
      expect(cellOffRoad(w, Math.floor(INLAND_FAR / INLAND_CELL) + 2)).toBe(true);
    });
  }
  it("keeps valley 0's world as the plan's and gives none for a valley without a road", () => {
    expect(inlandWorldOf(SEED, 0)).toBe(inlandWorld(SEED));
    expect(inlandWorld(SEED).valley).toBe(0);
    expect(inlandWorld(SEED).limit).toBe(Infinity);
  });
});
