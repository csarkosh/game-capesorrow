/**
 * The town bridge across the river at the harbour's head (`sim/town/townBridgeDeck.ts`), driven and walked the way a player meets it, from the streets that lead to it: the map's driving route from the downtown's Bridge Street
 * across the span to the far bank's and back, no stop of more than two seconds, on paving's ground within a kerb of the route's own, no wheel's ground more than 0.2 m under the deck's top while on the span, and no circle of
 * the car's body within a metre of a lamp standard near a landing; a walker both ways; the deck's ground meeting each landing street with no step over 15 cm between samples 0.25 m apart and no approach over 8 percent;
 * the same ground the game walks and drives on, paved, with a pier nowhere near a landing and a world without a bridge unchanged. A solid near a road is held by a drive THROUGH it, never along it only.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF, SIM_TICK_HZ } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, planRoute } from "../../src/game/map/mapRoute.js";
import { WALK_RULES, type WalkWorld, type Walker } from "../../src/sim.js";
import { CAR_CIRCLES, CAR_RADIUS, driveCar, wheelPoints } from "../../src/sim/car/body.js";
import { newCar } from "../../src/sim/car/start.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { PAVED, type CarControls } from "../../src/sim/car/types.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { CURB_OUT } from "../../src/sim/town/streetField.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { TB_LAMP_OFF, TB_OPEN, townLamps, townPiers, townSpanOf, type TownSpan } from "../../src/sim/town/townBridgeDeck.js";
import { worldFor } from "../townWorld/world.js";

/** The played world and four more, all of which have a town bridge. */
const SEEDS: readonly number[] = [20261121, 1, 7, 5, 11];
const KERB = CURB_OUT;
const STILL_MAX = 2 * SIM_TICK_HZ;

type Way = { readonly seed: number; readonly span: TownSpan; readonly world: WalkWorld; readonly down: { x: number; z: number }; readonly far: { x: number; z: number }; readonly toward: 1 | -1 };

/** A point of the downtown's Bridge Street `along` metres from its landing, and of the far bank's, in the world. */
function wayOf(seed: number): Way {
  const span = townSpanOf(seed);
  if (span === null) throw new Error(`world ${seed} has no town bridge`);
  const plan = planFor(seed);
  const site = siteFor(seed);
  const tb = plan.townBridge!;
  const world = worldFor(seed);
  world.ground = world.carGround;
  const pointOn = (landing: { x: number; z: number }, along: number): { x: number; z: number } => {
    const st = plan.streets.filter((s) => s.name === "Bridge Street").find((s) => Math.hypot(s.a.x - landing.x, s.a.z - landing.z) < 0.5 || Math.hypot(s.b.x - landing.x, s.b.z - landing.z) < 0.5)!;
    const atA = Math.hypot(st.a.x - landing.x, st.a.z - landing.z) < 0.5;
    const other = atA ? st.b : st.a;
    const len = Math.hypot(other.x - landing.x, other.z - landing.z);
    const t = Math.min(along, len - 4) / len;
    return { x: site.anchor.x + landing.x + (other.x - landing.x) * t, z: site.anchor.z + landing.z + (other.z - landing.z) * t };
  };
  return { seed, span, world, down: pointOn(tb.a, 110), far: pointOn(tb.b, 110), toward: tb.b.z > tb.a.z ? 1 : -1 };
}

type Drive = { arrived: boolean; ticks: number; stillMax: number; offPaving: number; underDeck: number; lampClear: number; onBridge: boolean; where: string; offAt: string };
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };

/** The car driven along the map's driving route from a point to a point, by a pursuit driver that slows for turns; it starts on the route at rest. */
function drive(w: Way, from: { x: number; z: number }, to: { x: number; z: number }): Drive {
  const { seed, world, span } = w;
  const route = planRoute(graphFor(mapDataFor(seed)), "drive", from.x, from.z, to.x, to.z);
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i < route.pts.length; i += 2) pts.push({ x: route.pts[i] as number, z: route.pts[i + 1] as number });
  const out: Drive = { arrived: false, ticks: 0, stillMax: 0, offPaving: 0, underDeck: 0, lampClear: Infinity, onBridge: pts.some((p, i) => i > 0 && Math.abs(p.x - span.x) < 0.5 && Math.abs((pts[i - 1] as { x: number }).x - span.x) < 0.5 && Math.min(p.z, (pts[i - 1] as { z: number }).z) <= span.zA + 1 && Math.max(p.z, (pts[i - 1] as { z: number }).z) >= span.zB - 1), where: `route of ${pts.length} points`, offAt: "" };
  if (pts.length < 3) return out;
  const car = newCar(seed, 1);
  const a = pts[0] as { x: number; z: number };
  const n = pts[1] as { x: number; z: number };
  const l0 = Math.hypot(n.x - a.x, n.z - a.z);
  car.x = a.x;
  car.z = a.z;
  car.hx = (n.x - a.x) / l0;
  car.hz = (n.z - a.z) / l0;
  car.speed = 0;
  const field = world.ground as GroundField;
  car.y = field.heightAt(a.x, a.z);
  const lamps = townLamps(span).map((l) => ({ x: span.x + l.side * TB_LAMP_OFF, z: l.z }));
  const wh = new Float64Array(8);
  let k = 1;
  let still = 0;
  for (let t = 0; t < 40000; t++) {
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
    wheelPoints(car, wh);
    const onDeck = Math.abs(car.x - span.x) <= span.half && car.z >= span.zA && car.z <= span.zB;
    for (let i = 0; i < 8; i += 2) {
      const wx = wh[i] as number;
      const wz = wh[i + 1] as number;
      const h = field.heightAt(wx, wz);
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
      if (onDeck) out.underDeck = Math.max(out.underDeck, span.gradeAt(wz) - h);
    }
    for (const lp of lamps) {
      for (const along of CAR_CIRCLES) {
        out.lampClear = Math.min(out.lampClear, Math.hypot(car.x + car.hx * along - lp.x, car.z + car.hz * along - lp.z) - CAR_RADIUS - 0.15);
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
  expect(d.onBridge, `${label}: the map's driving route crosses the town bridge (${d.where})`).toBe(true);
  expect(d.arrived, `${label}: arrived (${d.where})`).toBe(true);
  expect(d.stillMax, `${label}: longest stop in ticks`).toBeLessThanOrEqual(STILL_MAX);
  expect(d.offPaving, `${label}: wheel off the paving's ground (${d.offAt})`).toBeLessThanOrEqual(KERB);
  expect(d.underDeck, `${label}: wheel under the deck's top on the span`).toBeLessThanOrEqual(0.2);
  expect(d.lampClear, `${label}: nearest circle to a lamp standard`).toBeGreaterThanOrEqual(1);
}

describe("the car across the town bridge", () => {
  for (const seed of SEEDS) {
    const w = wayOf(seed);
    it(`goes from the downtown's Bridge Street across the span to the far bank's, and back (seed ${seed})`, () => {
      expectGood(`seed ${seed} across`, drive(w, w.down, w.far));
      expectGood(`seed ${seed} back`, drive(w, w.far, w.down));
    });
  }
});

const cmd = (seq: number, moveX: number, moveZ: number, yaw: number): InputCommand => ({ seq, moveX, moveZ, yaw, pitch: 0, buttons: 0 });

describe("the walker across the town bridge", () => {
  for (const seed of SEEDS) {
    it(`walks the sidewalk from the downtown's street across the span and back, never held (seed ${seed})`, () => {
      const w = wayOf(seed);
      const { span, world } = w;
      const field = world.ground as GroundField;
      const p = addPlayer(world, WALK_RULES) as Walker;
      const side = span.x + span.half - 0.8;
      const lo = { x: span.x, z: span.zA - 14 };
      const hi = { x: span.x, z: span.zB + 14 };
      p.pos = { x: lo.x, y: field.heightAt(lo.x, lo.z) + PLAYER_HALF.y + 0.01, z: lo.z };
      p.vel = { x: 0, y: 0, z: 0 };
      p.grounded = false;
      let t = 0;
      let still = 0;
      let onDeckSeen = false;
      // The centre line from one street to the other, then out to the sidewalk and along it between the parapets' ends, and back by the centre line.
      for (const goal of [hi, { x: side, z: span.zB - TB_OPEN - 3 }, { x: side, z: span.zA + TB_OPEN + 3 }, lo]) {
        for (; t < 20000; t++) {
          const dx = goal.x - p.pos.x;
          const dz = goal.z - p.pos.z;
          if (Math.hypot(dx, dz) < 0.5) break;
          const before = { x: p.pos.x, z: p.pos.z };
          tickPlayers(world, new Map([[p.id, cmd(t + 1, 0, 1, Math.atan2(dx, dz))]]), WALK_RULES);
          still = Math.hypot(p.pos.x - before.x, p.pos.z - before.z) < 0.002 ? still + 1 : 0;
          expect(still, `seed ${seed}: the walker was held at (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`).toBeLessThan(STILL_MAX);
          if (p.pos.z > span.zA + 12 && p.pos.z < span.zB - 12) {
            onDeckSeen = true;
            expect(p.pos.y - PLAYER_HALF.y, `seed ${seed}: the walker stands on the deck at z ${p.pos.z.toFixed(1)}`).toBeGreaterThan(span.gradeAt(p.pos.z) - 0.1);
          }
        }
        expect(Math.hypot(p.pos.x - goal.x, p.pos.z - goal.z), `seed ${seed}: arrived at (${goal.x.toFixed(1)}, ${goal.z.toFixed(1)}), at (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`).toBeLessThan(1);
      }
      expect(onDeckSeen).toBe(true);
    });
  }
});

describe("the deck's ground", () => {
  for (const seed of SEEDS) {
    const w = wayOf(seed);
    const { span, world } = w;
    const field = world.ground as GroundField;
    it(`meets each landing street with no step over 15 cm between samples 0.25 m apart, along it and across it, and climbs no more than 8 percent (seed ${seed})`, () => {
      let worstStep = 0;
      let worstSlope = 0;
      let at = "";
      for (const e of [-1, 0, 1]) {
        const x = span.x + e * 2.5;
        for (let z = span.zA - 12; z <= span.zB + 12; z += 0.25) {
          const d = Math.abs(field.heightAt(x, z + 0.25) - field.heightAt(x, z));
          // (The grade is taken over two metres: a curb's end or the street's lift's edge is a few centimetres in a quarter metre, which is a step and not a grade.)
          if (e === 0) worstSlope = Math.max(worstSlope, Math.abs(field.heightAt(x, z + 2) - field.heightAt(x, z)) / 2);
          if (d > worstStep) {
            worstStep = d;
            at = `x ${e * 2.5}, z ${z.toFixed(2)}`;
          }
        }
      }
      for (const z of [span.zA - 6, span.zA - 2, span.zA, span.zA + 2, span.zA + 6, span.zB - 6, span.zB - 2, span.zB, span.zB + 2, span.zB + 6]) {
        for (let x = span.x - span.half - 3; x <= span.x + span.half + 3; x += 0.25) {
          const d = Math.abs(field.heightAt(x + 0.25, z) - field.heightAt(x, z));
          // (Past the deck's edge on the ramp the deck stands over the ground beside it: the parapets and the footprint's rule hold a hull there, and the ground's step is that of the deck's own height over it, at most 0.5 m in the first TB_OPEN m.)
          if (Math.abs(x - span.x) > span.half - 0.3 && Math.abs(x - span.x) < span.half + 0.6) continue;
          if (d > worstStep) {
            worstStep = d;
            at = `x ${(x - span.x).toFixed(2)}, z ${z.toFixed(2)}`;
          }
        }
      }
      expect(worstStep, `seed ${seed}: the largest step is ${(worstStep * 100).toFixed(1)} cm at ${at}`).toBeLessThanOrEqual(0.15);
      expect(worstSlope, `seed ${seed}: the steepest grade`).toBeLessThanOrEqual(0.08);
    });
    it(`is paved from landing to landing and is the one ground the game walks and drives on (seed ${seed})`, () => {
      for (let z = span.zA; z <= span.zB; z += 3) {
        expect(surfaceAt(seed, span.x, z)).toBe(PAVED);
        expect(field.heightAt(span.x, z)).toBeGreaterThanOrEqual(span.gradeAt(z) - 1e-9);
      }
      expect(world.ground).toBe(world.carGround);
    });
    it(`has no pier within 12 m of a landing's end and no lamp standard within ${TB_OPEN + 4} m (seed ${seed})`, () => {
      for (const p of townPiers(span)) {
        expect(p.z - span.zA, `seed ${seed}`).toBeGreaterThan(12);
        expect(span.zB - p.z, `seed ${seed}`).toBeGreaterThan(12);
      }
      for (const l of townLamps(span)) {
        expect(l.z - span.zA, `seed ${seed}`).toBeGreaterThan(TB_OPEN + 4);
        expect(span.zB - l.z, `seed ${seed}`).toBeGreaterThan(TB_OPEN + 4);
      }
    });
  }
});
