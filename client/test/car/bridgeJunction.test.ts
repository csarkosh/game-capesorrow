/**
 * Where the road inland meets the coast highway at the bridge's end (`sim/town/bridgeDeck.ts`): in every world the road leaves the highway exactly at one end of the span, so a car
 * from the town reaches the highway, and the bridge, only through that junction. The deck's parapet and the end's pylons open it: the car drives the map's driving route from the
 * road inland on to the bridge and across it, on to the highway away from the bridge, and back from beyond the bridge on to the road inland, arriving each time with no stop of more than
 * two seconds, on paving's ground within a kerb, with no wheel's ground more than 0.2 m under the deck's top while on the span, and no circle of its body within 1 m of a pylon's box in
 * the junction. A walker crosses the mouth from the road to the bridge's sidewalk, and the parapet still holds it everywhere it remains.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { PLAYER_HALF, SIM_TICK_HZ } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { inlandRoadAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, planRoute } from "../../src/game/map/mapRoute.js";
import { WALK_RULES, type WalkWorld, type Walker } from "../../src/sim.js";
import { CAR_CIRCLES, CAR_RADIUS, driveCar, wheelPoints } from "../../src/sim/car/body.js";
import { newCar } from "../../src/sim/car/start.js";
import type { CarControls } from "../../src/sim/car/types.js";
import { BRIDGE_PARAPET, constrainBridge, onSpan, pylonBoxes, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { CURB_OUT } from "../../src/sim/town/streetField.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { worldFor } from "../townWorld/world.js";

const SEEDS: readonly number[] = [20261121, 1, 7, 5, 11];
/** A kerb's height: how far the ground may stand off the paving's ground (the street field's window past the curb line), metres. */
const KERB = CURB_OUT;
/** The longest stop allowed, ticks. */
const STILL_MAX = 2 * SIM_TICK_HZ;

type Junction = {
  readonly seed: number;
  readonly bridge: Bridge;
  /** The span's end the road inland leaves the highway at, and +1 where the span lies toward +z of it (the end is `zA`) or -1 (the end is `zB`). */
  readonly endZ: number;
  readonly into: number;
  /** The span's far end. */
  readonly farZ: number;
  readonly world: WalkWorld;
};

function junctionOf(seed: number): Junction {
  const bridge = worldSpans(seed)[0] as Bridge;
  const road = siteFor(seed).estuary?.road;
  if (road === undefined) throw new Error(`seed ${seed} has no road inland`);
  const atB = road.side === 1;
  const world = worldFor(seed);
  world.ground = world.carGround;
  return { seed, bridge, endZ: atB ? bridge.zB : bridge.zA, into: atB ? -1 : 1, farZ: atB ? bridge.zA : bridge.zB, world };
}

/** The road inland's centre line, `along` metres from the highway's centre line (east of it), in the world. */
function roadPoint(j: Junction, along: number): { x: number; z: number } {
  const x = j.bridge.centreX(j.endZ) + along;
  const r = inlandRoadAt(j.seed, 0, x);
  if (r === null) throw new Error("no road inland there");
  return { x, z: r.centreZ };
}

/** A point on the highway's centre line at z. */
function highwayPoint(j: Junction, z: number): { x: number; z: number } {
  return { x: roadCenterX(j.seed, z), z };
}

type Drive = {
  arrived: boolean;
  ticks: number;
  /** The longest run of ticks with the car not moving. */
  stillMax: number;
  /** The widest a wheel's ground stood from the paving's ground: the ground at the nearest point of the route's line. */
  offPaving: number;
  /** How far under the deck's top a wheel's ground stood while the car was on the span (0 if never under). */
  underDeck: number;
  /** The least distance from any circle's surface to any pylon's box while the car was within 30 m of the end (Infinity if never). */
  pylonClear: number;
  where: string;
  /** Where the widest departure from the paving's ground was. */
  offAt: string;
};

const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };

/** The car driven along the map's driving route from a point to a point, by a pursuit driver that slows for turns; it starts on the route at rest. */
function drive(j: Junction, from: { x: number; z: number }, to: { x: number; z: number }): Drive {
  const { seed, world, bridge } = j;
  const g = graphFor(mapDataFor(seed));
  const route = planRoute(g, "drive", from.x, from.z, to.x, to.z);
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i < route.pts.length; i += 2) pts.push({ x: route.pts[i] as number, z: route.pts[i + 1] as number });
  const car = newCar(seed, 1);
  const a = pts[2] as { x: number; z: number };
  const n = pts[3] as { x: number; z: number };
  const l0 = Math.hypot(n.x - a.x, n.z - a.z);
  car.x = a.x;
  car.z = a.z;
  car.hx = (n.x - a.x) / l0;
  car.hz = (n.z - a.z) / l0;
  car.speed = 0;
  car.y = (world.ground as GroundField).heightAt(a.x, a.z);
  const out: Drive = { arrived: false, ticks: 0, stillMax: 0, offPaving: 0, underDeck: 0, pylonClear: Infinity, where: "", offAt: "" };
  const boxes = pylonBoxes(bridge);
  const w = new Float64Array(8);
  const field = world.ground as GroundField;
  let k = 3;
  let still = 0;
  for (let t = 0; t < 36000; t++) {
    while (k < pts.length - 1 && ((pts[k] as { x: number }).x - car.x) ** 2 + ((pts[k] as { z: number }).z - car.z) ** 2 < 36) k++;
    const p = pts[k] as { x: number; z: number };
    const tx = p.x - car.x;
    const tz = p.z - car.z;
    const len = Math.hypot(tx, tz);
    if (k === pts.length - 1 && len < 6) {
      out.arrived = true;
      break;
    }
    const cross = (tx * car.hz - tz * car.hx) / len;
    const dot = (tx * car.hx + tz * car.hz) / len;
    const turn = dot < 0 ? (cross >= 0 ? 1 : -1) : Math.max(-1, Math.min(1, cross * 2.5));
    const cap = Math.abs(turn) > 0.5 ? 4 : 9;
    const bx = car.x;
    const bz = car.z;
    driveCar(world, car, { ...none, throttle: car.speed < cap ? 1 : car.speed > cap + 2 ? -0.5 : 0, turn });
    out.ticks = t + 1;
    wheelPoints(car, w);
    const onSpanNow = onSpan(seed, car.x, car.z);
    for (let i = 0; i < 8; i += 2) {
      const wx = w[i] as number;
      const wz = w[i + 1] as number;
      const h = field.heightAt(wx, wz);
      // The paving's ground: where the route's line passes nearest this wheel (its segments about the point being aimed at).
      let nx = a.x;
      let nz = a.z;
      let nd = Infinity;
      for (let q = Math.max(0, k - 5); q < Math.min(pts.length - 1, k + 3); q++) {
        const p0 = pts[q] as { x: number; z: number };
        const p1 = pts[q + 1] as { x: number; z: number };
        const ex = p1.x - p0.x;
        const ez = p1.z - p0.z;
        const u = Math.max(0, Math.min(1, ((wx - p0.x) * ex + (wz - p0.z) * ez) / (ex * ex + ez * ez + 1e-12)));
        const d2 = (wx - p0.x - ex * u) ** 2 + (wz - p0.z - ez * u) ** 2;
        if (d2 < nd) {
          nd = d2;
          nx = p0.x + ex * u;
          nz = p0.z + ez * u;
        }
      }
      const off = Math.abs(h - field.heightAt(nx, nz));
      if (off > out.offPaving) {
        out.offPaving = off;
        out.offAt = `wheel (${wx.toFixed(1)}, ${wz.toFixed(1)}) ground ${h.toFixed(2)}, the route's ${field.heightAt(nx, nz).toFixed(2)} at (${nx.toFixed(1)}, ${nz.toFixed(1)})`;
      }
      if (onSpanNow) out.underDeck = Math.max(out.underDeck, bridge.gradeAt(wz) - h);
    }
    if (Math.abs(car.z - j.endZ) < 30) {
      for (const b of boxes) {
        for (const along of CAR_CIRCLES) {
          const cx = car.x + car.hx * along;
          const cz = car.z + car.hz * along;
          const dx = Math.max(0, Math.abs(cx - b.x) - b.half);
          const dz = Math.max(0, Math.abs(cz - b.z) - b.half);
          out.pylonClear = Math.min(out.pylonClear, Math.hypot(dx, dz) - CAR_RADIUS);
        }
      }
    }
    still = Math.abs(car.x - bx) + Math.abs(car.z - bz) < 1e-4 ? still + 1 : 0;
    out.stillMax = Math.max(out.stillMax, still);
    if (still >= STILL_MAX * 2) break;
  }
  out.where = `at (${car.x.toFixed(1)}, ${car.z.toFixed(1)}), aiming at point ${k} of ${pts.length}`;
  return out;
}

function expectGood(label: string, d: Drive): void {
  expect(d.arrived, `${label}: arrived (${d.where})`).toBe(true);
  expect(d.stillMax, `${label}: longest stop in ticks`).toBeLessThanOrEqual(STILL_MAX);
  expect(d.offPaving, `${label}: wheel off the paving's ground (${d.offAt})`).toBeLessThanOrEqual(KERB);
  expect(d.underDeck, `${label}: wheel under the deck's top on the span`).toBeLessThanOrEqual(0.2);
  expect(d.pylonClear, `${label}: nearest circle to a pylon in the junction`).toBeGreaterThanOrEqual(1);
}

describe("the car at the road inland's junction with the bridge", () => {
  for (const seed of SEEDS) {
    const j = junctionOf(seed);
    it(`goes from the road inland, 150 m out, on to the bridge and across it, to 60 m past the far end (seed ${seed})`, () => {
      expectGood(`seed ${seed} onto the bridge`, drive(j, roadPoint(j, 150), highwayPoint(j, j.farZ + j.into * 60)));
    });
    it(`goes from the road inland, 150 m out, on to the highway away from the bridge, 150 m along it (seed ${seed})`, () => {
      expectGood(`seed ${seed} away from the bridge`, drive(j, roadPoint(j, 150), highwayPoint(j, j.endZ - j.into * 150)));
    });
    it(`comes from the highway beyond the bridge, across it and off it on to the road inland, 150 m up it (seed ${seed})`, () => {
      expectGood(`seed ${seed} off the bridge`, drive(j, highwayPoint(j, j.farZ + j.into * 60), roadPoint(j, 150)));
    });
  }
});

describe("the ground across the road inland's mouth", () => {
  for (const seed of SEEDS) {
    it(`is one surface over the road's bed, from the highway's middle to 12 m out, on both sides of the old parapet line: no step over 15 cm (seed ${seed})`, () => {
      const j = junctionOf(seed);
      const field = j.world.ground as GroundField;
      let worst = 0;
      let at = "";
      const inBed = (e: number, d: number): boolean => {
        const z = j.endZ + j.into * d;
        const r = inlandRoadAt(seed, 0, j.bridge.centreX(z) + e);
        return r !== null && Math.abs(z - r.centreZ) <= ROAD_BED_HALF * Math.sqrt(1 + r.centreDz * r.centreDz);
      };
      const h = (e: number, d: number): number => {
        const z = j.endZ + j.into * d;
        return field.heightAt(j.bridge.centreX(z) + e, z);
      };
      for (let d = -6; d <= 8; d += 0.25) {
        for (let e = 0; e <= 12; e += 0.25) {
          if (!inBed(e, d) || !inBed(e + 0.25, d) || !inBed(e, d + 0.25)) continue;
          for (const step of [Math.abs(h(e + 0.25, d) - h(e, d)), Math.abs(h(e, d + 0.25) - h(e, d))]) {
            if (step > worst) {
              worst = step;
              at = `east ${e}, ${d} m in`;
            }
          }
        }
      }
      expect(worst, `seed ${seed}: the largest step is ${(worst * 100).toFixed(1)} cm at ${at}`).toBeLessThanOrEqual(0.15);
    });
  }
});

const cmd = (seq: number, moveX: number, moveZ: number, yaw: number): InputCommand => ({ seq, moveX, moveZ, yaw, pitch: 0, buttons: 0 });

describe("the walker at the road inland's junction with the bridge", () => {
  for (const seed of SEEDS) {
    const j = junctionOf(seed);
    const { bridge, endZ, into } = j;
    // The end's pylons stand as a pair: metres into the span of their nearer face.
    const atEnd = pylonBoxes(bridge).filter((p) => Math.abs(p.z - endZ) < Math.abs(p.z - j.farZ));
    const pylonIn = Math.min(...atEnd.map((p) => into * (p.z - endZ) - p.half));

    function place(w: WalkWorld, x: number, z: number): Walker {
      const p = addPlayer(w, WALK_RULES) as Walker;
      p.pos = { x, y: (w.ground as GroundField).heightAt(x, z) + PLAYER_HALF.y + 0.01, z };
      p.vel = { x: 0, y: 0, z: 0 };
      p.grounded = false;
      return p;
    }

    it(`walks from the road inland across the mouth on to the bridge's sidewalk without being held (seed ${seed})`, () => {
      const w = j.world;
      const start = roadPoint(j, 14);
      const p = place(w, start.x, start.z + into * 4);
      // Toward the highway along the road's span-side half, then up the span's sidewalk past the pylon.
      const goals = [
        () => ({ x: bridge.centreX(endZ) + 6.2, z: endZ + into * 4 }),
        () => ({ x: bridge.centreX(p.pos.z) + 6.2, z: endZ + into * (pylonIn + 8) }),
      ];
      let t = 0;
      let still = 0;
      for (const goal of goals) {
        for (; t < 6000; t++) {
          const g = goal();
          const dx = g.x - p.pos.x;
          const dz = g.z - p.pos.z;
          if (Math.hypot(dx, dz) < 0.5) break;
          const before = { x: p.pos.x, z: p.pos.z };
          tickPlayers(w, new Map([[p.id, cmd(t + 1, 0, 1, Math.atan2(dx, dz))]]), WALK_RULES);
          still = Math.hypot(p.pos.x - before.x, p.pos.z - before.z) < 0.002 ? still + 1 : 0;
          expect(still, `seed ${seed}: the walker was held at (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`).toBeLessThan(STILL_MAX);
        }
      }
      expect(Math.hypot(p.pos.x - (bridge.centreX(p.pos.z) + 6.2), p.pos.z - (endZ + into * (pylonIn + 8))), `seed ${seed}: arrived`).toBeLessThan(1);
      expect(p.pos.y - PLAYER_HALF.y).toBeGreaterThan(bridge.gradeAt(p.pos.z) - 0.1);
    });

    it(`is still held by the parapet wherever it stands: both sides from the pylon on, the sea side from the span's end (seed ${seed})`, () => {
      const span = Math.abs(bridge.zB - bridge.zA);
      for (let m = 0.5; m < span - 0.5; m += 3.5) {
        const z = endZ + into * m;
        for (const side of [-1, 1]) {
          // A hull on the deck pushed toward the side, as far as the rail lets it.
          const hull = { x: bridge.centreX(z) + side * 3, y: bridge.gradeAt(z) + PLAYER_HALF.y, z };
          const vel = { x: 0, y: 0, z: 0 };
          for (let s = 0; s < 60; s++) {
            hull.x += side * 0.25;
            constrainBridge(seed, hull, vel, undefined, HULL_RADIUS);
          }
          const reach = Math.abs(hull.x - bridge.centreX(z));
          // The road's side is open before the pylon's near face, and nowhere else.
          if (side === 1 && m < pylonIn) expect(reach, `seed ${seed} ${m.toFixed(1)} m in: open`).toBeGreaterThan(BRIDGE_PARAPET);
          else if (side === 1 && m < pylonIn + 3.5) continue;
          else expect(reach, `seed ${seed} ${m.toFixed(1)} m in, side ${side}`).toBeLessThanOrEqual(BRIDGE_PARAPET - HULL_RADIUS + 1e-6);
        }
      }
    });
  }
});
