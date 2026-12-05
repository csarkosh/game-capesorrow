/**
 * The highway's roadside furniture as the simulation has it (`sim/furniture/`): a post on each side every 50 m, chevrons and curve signs at the bends, grade signs on the descents, markers, a guardrail on the sea side over a
 * drop and at the approaches of every bridge, none in the town's reach or on a deck; the posts and signs are things a car knocks down with ids after every id of the town's, the guardrail a wall; and the lookups make no object.
 * 41 worlds are built once for the file (20 km each way) and every assertion about all worlds reads that.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { WALK_PROTOCOL } from "../../src/net.js";
import { newCar } from "../../src/sim/car/start.js";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import type { Car } from "../../src/sim/car/types.js";
import { BRIDGE_END, bridgeOfValley, spanAt, spansWithin, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import {
  FURNITURE_APPROACH, FURNITURE_DROP, FURNITURE_PANEL, FURNITURE_POST_OFF, FURNITURE_RAIL_DEPTH, FURNITURE_RAIL_FRONT, FURNITURE_SLOT_STATIONS, FURNITURE_STATION, ROADSIDE_FURNITURE_TUNABLES,
} from "../../src/sim/town/furnitureTuning.js";
import { GROUND_TUNABLES } from "../../src/sim/town/ground.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { TOWN_GEN } from "../../src/sim/town/version.js";
import { VERGE_TUNABLES } from "../../src/sim/town/verge.js";
import {
  DELINEATOR, E0, LAND, NOTHING, P0, SEA, SLOT_LENGTH, SLOT_PANELS, SlotTable, buildSlot, reachOf, slotTable, tallySlot, terminalHigh, terminalLow, type SlotTally,
} from "../../src/sim/furniture/slots.js";
import { FURNITURE_ID_BASE, constrainFurniture, furnitureId, furnitureKnock, furnitureTouching, poolTable } from "../../src/sim/furniture/lookup.js";
import { SEEDS } from "../town/sites.js";

const WORLDS: readonly number[] = [-1611845083, ...SEEDS];
const PLAYED = 20261121;
/** 20 km each way, in slots. */
const SLOTS_20KM = 80;

type World = { seed: number; tally: SlotTally; blocked: number; crossed: number; bad: string[] };
const worlds = new Map<number, World>();
const zeros = (): SlotTally => ({ posts: 0, chevrons: 0, curves: 0, grades: 0, km: 0, miles: 0, rail: 0, knocks: 0 });

/** Whether nothing stands at z: in the town's reach, or on a deck and its ends. */
function blockedAt(seed: number, z: number): boolean {
  const r = reachOf(seed);
  return (z >= (r[1] as number) && z <= (r[2] as number)) || spanAt(seed, z) !== null;
}

/** Whether z, on the land side, is in the stretch where a valley's road inland crosses the highway's roadside (`Bridge.cross`). */
function crossedAt(seed: number, z: number): boolean {
  for (const b of spansWithin(seed, z - 30, z + 30)) if (b.cross !== undefined && z > b.cross[0] && z < b.cross[1]) return true;
  return false;
}

/** One world, built over 20 km each way once: the tally, how many stations were blocked, and every station that broke a rule. */
function worldOf(seed: number): World {
  let w = worlds.get(seed);
  if (w !== undefined) return w;
  const tally = zeros();
  let blocked = 0;
  let crossed = 0;
  const bad: string[] = [];
  for (let s = -SLOTS_20KM; s < SLOTS_20KM; s++) {
    const t = slotTable(seed, s);
    tallySlot(t, tally);
    for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
      const z = (s * FURNITURE_SLOT_STATIONS + e) * FURNITURE_STATION;
      const sea = t.sea[e] as number;
      const land = t.land[e] as number;
      if (blockedAt(seed, z)) {
        blocked++;
        if (sea !== NOTHING || land !== NOTHING) bad.push(`z ${z}: furniture where nothing may stand`);
      } else if (sea === NOTHING) bad.push(`z ${z}: a side with no post`);
      else if (land === NOTHING) {
        // The land side's none is the road inland's crossing, and nothing else.
        if (crossedAt(seed, z)) crossed++;
        else bad.push(`z ${z}: a side with no post`);
      }
    }
  }
  w = { seed, tally, blocked, crossed, bad };
  worlds.set(seed, w);
  return w;
}

describe("what stands, over 20 km each way of every world", () => {
  it("is a post on each side every 50 m wherever the town's reach and the decks leave the road open, and nothing where they do not", () => {
    for (const seed of WORLDS) {
      const w = worldOf(seed);
      expect(w.bad.slice(0, 3), `world ${seed}`).toEqual([]);
      const stations = 2 * SLOTS_20KM * FURNITURE_SLOT_STATIONS;
      expect(w.tally.posts, `world ${seed}`).toBe(2 * (stations - w.blocked) - w.crossed);
      expect(w.blocked, `world ${seed}`).toBeGreaterThan(10);
      expect(w.blocked, `world ${seed}`).toBeLessThan(120);
    }
  }, 600_000);

  it("has chevrons, curve signs and markers in every world, the markers at every kilometre and 1.6 km of road, and a grade sign here and there", () => {
    let grades = 0;
    for (const seed of WORLDS) {
      const { tally } = worldOf(seed);
      expect(tally.chevrons, `world ${seed}`).toBeGreaterThan(100);
      expect(tally.chevrons, `world ${seed}`).toBeLessThan(400);
      expect(tally.curves, `world ${seed}`).toBeGreaterThan(60);
      // 40 km of road less the town's reach: a marker every km and a mile marker every 1.6 km, each inland post where it is a post.
      expect(tally.km, `world ${seed}`).toBeGreaterThan(18);
      expect(tally.km, `world ${seed}`).toBeLessThanOrEqual(40);
      expect(tally.miles, `world ${seed}`).toBeGreaterThan(10);
      expect(tally.miles, `world ${seed}`).toBeLessThanOrEqual(25);
      grades += tally.grades;
    }
    expect(grades, "grade signs over the 41 worlds").toBeGreaterThan(5);
  }, 600_000);

  it("guards the sea side over a drop of 10 m or more, and the metres of guardrail are some kilometres, not all the road, in every world", () => {
    for (const seed of WORLDS) {
      const { tally } = worldOf(seed);
      expect(tally.rail, `world ${seed}`).toBeGreaterThan(300);
      expect(tally.rail, `world ${seed}`).toBeLessThan(12_000);
    }
  }, 600_000);

  it("guards the sea side wherever the ground 30 m seaward stands 10 m or more under the grade line, and nowhere it does not (but at a bridge's approach)", () => {
    for (const seed of [PLAYED, 7, 123]) {
      let drops = 0;
      for (let s = -SLOTS_20KM; s < SLOTS_20KM; s++) {
        const t = slotTable(seed, s);
        for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
          const hi = t.drop[e + E0] as number;
          const next = t.drop[e + 1 + E0] as number;
          for (let q = 0; q < 4; q++) {
            const p = e * 4 + q;
            const flagged = (t.flags[SEA] as Uint8Array)[p + P0] !== 0;
            const z = (s * SLOT_LENGTH) + p * FURNITURE_PANEL;
            if (hi >= FURNITURE_DROP || next >= FURNITURE_DROP) {
              if (blockedAt(seed, z) || blockedAt(seed, z + FURNITURE_PANEL) || blockedAt(seed, z + FURNITURE_PANEL / 2)) continue;
              drops++;
              expect(flagged, `world ${seed} z ${z}: a drop of ${Math.max(hi, next).toFixed(1)} m with no guardrail`).toBe(true);
            }
          }
        }
      }
      expect(drops, `world ${seed}`).toBeGreaterThan(20);
    }
  }, 600_000);

  it("runs a guardrail at both approaches of every bridge outside the town's reach, on both sides, from the parapet's end back 37.5 m, and none on the deck", () => {
    let approaches = 0;
    for (const seed of WORLDS) {
      for (const k of [-2, -1, 1, 2]) {
        const b = bridgeOfValley(seed, k) as Bridge;
        const covered = (side: number, z: number): boolean => {
          const slot = Math.floor(z / SLOT_LENGTH);
          const t = slotTable(seed, slot);
          const p = Math.floor((z - slot * SLOT_LENGTH) / FURNITURE_PANEL);
          const i = p + P0;
          return (t.flags[side] as Uint8Array)[i] !== 0 && (t.za[side] as Float64Array)[i] as number <= z + 1e-6 && (t.zb[side] as Float64Array)[i] as number >= z - 1e-6;
        };
        for (const side of [SEA, LAND]) {
          // South approach: from zA - 37.5 to zA; north: from zB to zB + 37.5. Every metre but the last centimetre.
          for (let d = 0.2; d < FURNITURE_APPROACH; d += 1.7) {
            // (The land side beside the road inland's crossing has no rail: the road's bed and a margin.)
            const cr = side === LAND ? b.cross : undefined;
            if (cr !== undefined && (b.zA - d > cr[0] && b.zA - d < cr[1])) continue;
            if (cr !== undefined && (b.zB + d > cr[0] && b.zB + d < cr[1])) continue;
            expect(covered(side, b.zA - d), `world ${seed} valley ${k} side ${side}: south approach ${d.toFixed(1)} m before the span`).toBe(true);
            expect(covered(side, b.zB + d), `world ${seed} valley ${k} side ${side}: north approach ${d.toFixed(1)} m after the span`).toBe(true);
          }
          // On the deck: none, and none before the approach's length either (a drop's run may stand there: only the deck is held).
          for (let z = b.zA + 0.5; z < b.zB - 0.5; z += 7) expect(covered(side, z), `world ${seed} valley ${k} side ${side}: a rail on the deck at ${z.toFixed(0)}`).toBe(false);
          approaches += 2;
        }
        // The posts: none on the deck or within its ends.
        for (let z = Math.ceil((b.zA - BRIDGE_END) / FURNITURE_STATION) * FURNITURE_STATION; z <= b.zB + BRIDGE_END; z += FURNITURE_STATION) {
          const slot = Math.floor(z / SLOT_LENGTH);
          const t = slotTable(seed, slot);
          const e = Math.round(z / FURNITURE_STATION) - slot * FURNITURE_SLOT_STATIONS;
          expect(t.sea[e], `world ${seed} valley ${k}: a post on the deck at ${z}`).toBe(NOTHING);
          expect(t.land[e], `world ${seed} valley ${k}: a post on the deck at ${z}`).toBe(NOTHING);
        }
      }
    }
    expect(approaches).toBe(WORLDS.length * 16);
  }, 600_000);

  it("stands nothing inside the town's reach, rail or post, in any world, and nothing on the town's own bridge", () => {
    for (const seed of WORLDS) {
      const r = reachOf(seed);
      for (let z = Math.floor(r[1] as number); z <= (r[2] as number); z += 25) {
        const slot = Math.floor(z / SLOT_LENGTH);
        const t = slotTable(seed, slot);
        const p = Math.floor((z - slot * SLOT_LENGTH) / FURNITURE_PANEL);
        expect((t.flags[SEA] as Uint8Array)[p + P0], `world ${seed} z ${z}`).toBe(0);
        expect((t.flags[LAND] as Uint8Array)[p + P0], `world ${seed} z ${z}`).toBe(0);
      }
    }
  }, 600_000);

  it("gives the same table built twice, in any order of asking, and the pool's is the one built for the drawing", () => {
    const a = slotTable(PLAYED, 17);
    const mid = slotTable(PLAYED, 40);
    const b = new SlotTable();
    buildSlot(PLAYED, 17, b);
    expect(Array.from(b.cx)).toEqual(Array.from(a.cx));
    expect(Array.from(b.sea)).toEqual(Array.from(a.sea));
    expect(Array.from(b.land)).toEqual(Array.from(a.land));
    expect(Array.from(b.drop)).toEqual(Array.from(a.drop));
    void mid;
    // The pool, asked in another order (and with a slot 8 along evicting this one), gives the same.
    poolTable(PLAYED, 25);
    const pooled = poolTable(PLAYED, 17);
    expect(Array.from(pooled.cx)).toEqual(Array.from(a.cx));
    expect(Array.from(pooled.land)).toEqual(Array.from(a.land));
    poolTable(PLAYED, 9);
    expect(Array.from(poolTable(PLAYED, 17).cx)).toEqual(Array.from(a.cx));
  });
});

describe("what a car knocks down and is held by", () => {
  const car = (seed: number, x: number, z: number, speed: number, hx = 0, hz = 1): Car => {
    const c = newCar(seed, 1);
    c.x = x;
    c.z = z;
    c.hx = hx;
    c.hz = hz;
    c.speed = speed;
    c.slip = 0;
    return c;
  };

  it("leaves the town's knockables and their ids as they were (counts and a digest pinned from before), and puts the furniture's ids after every one", () => {
    const pins: Record<number, [number, number]> = { 20261121: [2860, 574083064], 7: [2762, 1952152619], 1: [2519, 161945933], 424242: [2851, -364066801] };
    for (const seed of [20261121, 7, 1, 424242]) {
      const list = knockablesFor(seed).list;
      let h = 0;
      list.forEach((k, i) => {
        expect(k.id).toBe(i);
        h = (Math.imul(h, 31) + k.id + Math.round(k.x * 100) + Math.round(k.z * 100)) | 0;
      });
      expect([list.length, h], `world ${seed}`).toEqual(pins[seed]);
      expect(FURNITURE_ID_BASE, `world ${seed}`).toBeGreaterThan(list.length + 100_000);
    }
  });

  it("knocks down an inland post a car's body comes to touch, as a sign post: the car keeps its share of its speed, and carries on; a car past it, or one that began on it, is not slowed", () => {
    const seed = PLAYED;
    // The first post north of the town, inland side.
    const z = Math.ceil(((reachOf(seed)[2] as number) + 200) / 50) * 50;
    const t = poolTable(seed, Math.floor(z / SLOT_LENGTH));
    const e = Math.round(z / 50) - Math.floor(z / SLOT_LENGTH) * 5;
    expect(t.land[e]).toBe(DELINEATOR);
    const px = roadCenterX(seed, z) + FURNITURE_POST_OFF;
    // Heading north at 15 m/s: the tick began 1.5 m to the side, clear of the post, and ends with its body over it.
    const c = car(seed, px, z, 15);
    const hits = furnitureKnock(seed, c, px - 1.5, z - 0.5, 0, 1);
    expect(hits).toBe(1);
    expect(c.speed).toBeCloseTo(15 * (1 - 0.1) - 0.5, 9);
    expect(c.speed).toBeGreaterThan(12);
    // Began on it: no new hit.
    const d = car(seed, px, z, 15);
    expect(furnitureKnock(seed, d, px, z, 0, 1)).toBe(0);
    expect(d.speed).toBe(15);
    // Well clear of it (the lane's middle): none.
    const clear = car(seed, roadCenterX(seed, z) + 1.75, z, 15);
    expect(furnitureKnock(seed, clear, roadCenterX(seed, z) + 1.75, z - 0.5, 0, 1)).toBe(0);
    // Under the speed a car knocks from: none.
    const slow = car(seed, px, z, 0.2);
    expect(furnitureKnock(seed, slow, px - 1.5, z - 0.5, 0, 1)).toBe(0);
    // The screen's and the ear's way of asking: through one record, with the id after the town's.
    const seen: number[] = [];
    furnitureTouching(seed, px, z, 0, 1, (k) => {
      seen.push(k.id);
      expect(k.kind).toBe("sign post");
      expect(k.x).toBeCloseTo(px, 9);
      expect(k.z).toBe(z);
    });
    expect(seen).toEqual([furnitureId(Math.round(z / 50) * 4, 0)]);
    expect(seen[0]).toBeGreaterThan(knockablesFor(seed).list.length);
  });

  it("holds a hull out of a panel of guardrail, as a wall: from the road side it stops at the face, a hull on the road is not touched, and the velocity into the wall is taken away", () => {
    const seed = PLAYED;
    let tested = 0;
    for (let s = 20; s < 60 && tested < 12; s++) {
      const t = slotTable(seed, s);
      for (let p = 0; p < SLOT_PANELS && tested < 12; p++) {
        const i = p + P0;
        if ((t.flags[SEA] as Uint8Array)[i] === 0) continue;
        const xa = (t.xa[SEA] as Float64Array)[i] as number;
        const za = (t.za[SEA] as Float64Array)[i] as number;
        const xb = (t.xb[SEA] as Float64Array)[i] as number;
        const zb = (t.zb[SEA] as Float64Array)[i] as number;
        const mx = (xa + xb) / 2;
        const mz = (za + zb) / 2;
        const len = Math.hypot(xb - xa, zb - za);
        const nx = (zb - za) / len;
        const nz = -(xb - xa) / len;
        // The unit normal toward the road (+x for the sea side).
        const sgn = nx > 0 ? 1 : -1;
        const toRoad = [sgn * nx, sgn * nz];
        // A hull on the wall's centre line is pushed to the road side, a radius from the face.
        const pos = { x: mx, y: 0, z: mz };
        const vel = { x: -toRoad[0]! * 5, y: 0, z: -toRoad[1]! * 5 };
        expect(constrainFurniture(seed, pos, vel, CAR_RADIUS)).toBe(true);
        const off = (pos.x - mx) * toRoad[0]! + (pos.z - mz) * toRoad[1]!;
        expect(off, `slot ${s} panel ${p}`).toBeGreaterThanOrEqual(FURNITURE_RAIL_DEPTH / 2 + CAR_RADIUS - 1e-6);
        expect(vel.x * toRoad[0]! + vel.z * toRoad[1]!).toBeGreaterThanOrEqual(-1e-9);
        // On the road's own line, 7 m from the wall's: not touched.
        const free = { x: mx + toRoad[0]! * 3, y: 0, z: mz + toRoad[1]! * 3 };
        expect(constrainFurniture(seed, free, { x: 0, y: 0, z: 0 }, CAR_RADIUS)).toBe(false);
        tested++;
      }
    }
    expect(tested).toBe(12);
    // Away from any rail (the lane's middle, 3 km up the road in the open): nothing.
    expect(constrainFurniture(seed, { x: roadCenterX(seed, 2500), y: 0, z: 2500 }, { x: 0, y: 0, z: 0 }, CAR_RADIUS)).toBe(false);
    expect(FURNITURE_RAIL_FRONT).toBe(6.85);
  });

  it("puts a terminal post past each free end of a run (and none where it meets a parapet), a thing the car knocks down", () => {
    const seed = PLAYED;
    let ends = 0;
    let attached = 0;
    for (let s = -SLOTS_20KM; s < SLOTS_20KM; s++) {
      const t = slotTable(seed, s);
      for (let side = 0; side < 2; side++) {
        for (let p = 0; p < SLOT_PANELS; p++) {
          const i = p + P0;
          const fl = (t.flags[side] as Uint8Array)[i] as number;
          if (fl === 0) continue;
          if (terminalLow(t, side, i, fl)) ends++;
          if (terminalHigh(t, side, i, fl)) ends++;
          if ((fl & 6) !== 0) attached++;
        }
      }
    }
    expect(ends).toBeGreaterThan(8);
    // Four bridges in 20 km each way (valleys -2, -1, 1, 2), two ends, two sides.
    // (The land side's run at the end where the road inland leaves is not attached to the parapet: it stops short of the road. 16 less one at each of the four.)
    expect(attached).toBe(12);
  });
});

describe("the versions and the level id", () => {
  it("move the level id (the furniture's tunables are the place's) and no version of the town's ground: TOWN_GEN 44, TOWN_GROUND 20, VERGE_GEN 5, WALK_PROTOCOL 9", () => {
    for (const key of Object.keys(ROADSIDE_FURNITURE_TUNABLES)) {
      expect(key.startsWith("ROADSIDE_FURNITURE_"), key).toBe(true);
      expect(PORTASHTON_PLACE.tunables?.[key], key).toBe(ROADSIDE_FURNITURE_TUNABLES[key]);
    }
    expect(TOWN_GEN).toBe(44);
    expect(GROUND_TUNABLES.TOWN_GROUND).toBe(20);
    expect(VERGE_TUNABLES.VERGE_GEN).toBe(5);
    expect(WALK_PROTOCOL).toBe(9);
  });
});

describe("the lookups make no object", () => {
  v8.setFlagsFromString("--expose_gc");
  // The hot lookups are held to allocate nothing wherever V8 does not fold a call into its caller (it does not always, and it varies from run to run), so the loops below are compiled with that folding off:
  // a function that hands back a fraction then allocates in every run, not in some. Set here, before any loop runs; the flag is this process's only (vitest runs each file in its own forked process).
  v8.setFlagsFromString("--max-inlined-bytecode-size=0");
  const gcNow = vm.runInNewContext("gc") as () => void;
  const seed = PLAYED;

  /** The road's x at each integer z of the sweep, rounded to a whole metre: places are small integers, which are stored in a record with no box (a double stored in a field is a number the engine makes anew, which is the harness's own cost and not the lookup's). */
  const XS = new Int32Array(1000);
  for (let i = 0; i < 1000; i++) XS[i] = Math.round(roadCenterX(seed, 2000 + i));

  /**
   * A sweep of the car-side lookups along 1 km of the road (4 slots, which the pool of 8 holds), a metre a call, over and over: the knock of a car in the lane's middle and the walls round it. The road is open there and most of the 4 km has nothing within reach
   * (a hit stores two doubles in the car's record and a push two in the hull's, as every hit of the town's does: that is the caller's store, and these cases are not in the sweep).
   */
  function sweep(n: number, c: Car, pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }, make = false): number {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      const k = i % 1000;
      const z = 2000 + k;
      // The control's mutant: the same sweep, and an object made in each call.
      if (make) KEPT[i & 63] = { a: k * 1.5, b: z };
      c.z = z;
      c.x = (XS[k] as number) + 2;
      pos.x = (XS[k] as number) + 2;
      pos.z = z;
      sink += furnitureKnock(seed, c, c.x, z - 1, 0, 1);
      if (constrainFurniture(seed, pos, vel, CAR_RADIUS)) sink++;
    }
    return sink;
  }

  const KEPT: unknown[] = new Array(64).fill(null);

  async function cost(n: number, make = false): Promise<{ grew: number; minors: number }> {
    const c = newCar(seed, 1);
    c.hx = 0;
    c.hz = 1;
    c.speed = 15;
    const pos = { x: 0, y: 0, z: 0 };
    const vel = { x: 0, y: 0, z: 0 };
    let minors = 0;
    const watch = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
    });
    watch.observe({ entryTypes: ["gc"] });
    gcNow();
    await new Promise((r) => setImmediate(r));
    // The collection just asked for is not this run's: its records are taken out before the count starts.
    watch.takeRecords();
    minors = 0;
    const before = v8.getHeapStatistics().used_heap_size;
    const sink = sweep(n, c, pos, vel, make);
    const grew = v8.getHeapStatistics().used_heap_size - before;
    await new Promise((r) => setImmediate(r));
    // An observer is told of its records a turn of the loop after they are queued, which is after this: the ones still queued are counted here, or a collection made by the run would never be.
    for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
    watch.disconnect();
    if (sink === 0.123) throw new Error("unreachable");
    return { grew, minors };
  }

  it("grow the heap by under 0.5 MB and make no minor collection over 300,000 calls (a knock and a wall each) along 1 km of road in the open", async () => {
    // Warm: the code optimised and the stretch's four slots built, so what is measured is the lookup's.
    for (let r = 0; r < 4; r++) await cost(100_000);
    const run = await cost(300_000);
    process.stderr.write(`furniture lookups: 300,000 calls grew the heap by ${run.grew} bytes, ${run.minors} minor collections\n`);
    expect(run.minors, `grew ${(run.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(run.grew, `grew ${(run.grew / 1e6).toFixed(3)} MB`).toBeLessThan(0.5e6);
  }, 600_000);

  it("would see an allocation: the same sweep with an object made in each call fails the bar", async () => {
    for (let r = 0; r < 4; r++) await cost(100_000, true);
    const run = await cost(300_000, true);
    expect(run.grew >= 0.5e6 || run.minors > 0, `the sweep that makes an object: grew ${(run.grew / 1e6).toFixed(3)} MB, ${run.minors} minors`).toBe(true);
  }, 600_000);

  it("make a slot's build the only thing that allocates: the engine's grade line and ground make some kilobytes of garbage a call, asked once for each station (a memo), so 250 m of road costs under 100 kB and a drive of 100 km under 40 MB in all", async () => {
    const t = new SlotTable();
    for (let s = 300; s < 340; s++) buildSlot(seed, s, t);
    gcNow();
    await new Promise((r) => setImmediate(r));
    const before = v8.getHeapStatistics().used_heap_size;
    for (let s = 400; s < 600; s++) buildSlot(seed, s, t);
    const per = (v8.getHeapStatistics().used_heap_size - before) / 200;
    process.stderr.write(`furniture slot build: ${per.toFixed(0)} bytes a slot\n`);
    expect(per).toBeLessThan(100_000);
  }, 600_000);
});
