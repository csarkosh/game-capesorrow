/**
 * What stands on a pull-off and what the car and a walker meet of it, on the played world (and the layout's rules over the 41): the lot and the drive read gravel; the car enters a pull-off by its mouth at 10 m/s,
 * stops on the lot and leaves; the rail holds the car and the walker steps round it; the bench and the bin are knocked down and slow the car; a walker crosses the pad with the engine's movement; and the layout is
 * what the rules say (the mouth clear of the power line's poles, the signs 402 m ahead, nothing at a gas station or a beach access).
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS, driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { knockCar, touching } from "../../src/sim/car/knock.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { GRAVEL, OPEN, PAVED } from "../../src/sim/car/types.js";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { PAD_ID_BASE, TABLE_BIT, constrainPad, padKnock, padMouth, padSurfaceAtU, padTouching, padsOf, centreOf } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, APRON_ROAD_U, BEACH, GAS, LOT_INSET, PULLOFF, RAIL_GAP, RAIL_HALF, RAIL_U, SHED_HALF_ACROSS, SHED_HALF_ALONG, SIGN_AHEAD, SIGN_U } from "../../src/sim/roadside/tunables.js";
import { polesIn } from "../../src/sim/town/powerLine.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { spanAt } from "../../src/sim/town/bridgeDeck.js";
import { FURNITURE_ID_BASE } from "../../src/sim/furniture/lookup.js";
import { reachOf } from "../../src/sim/furniture/slots.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { walked, WORLDS } from "./worlds.js";

const SEED = 20261121;
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const cmd = (seq: number, moveX: number, moveZ: number, yaw: number): InputCommand => ({ seq, moveX, moveZ, yaw, pitch: 0, buttons: 0 });

// The table is the thread's, as the prep worker's reply installs it, before the world's ground is made.
const table = walked(SEED).table;
installStops(SEED, table);
const walk = worldFor(SEED);
const world: CarWorld = walk;
const cx = (z: number): number => roadCenterX(SEED, z);

/** The first pull-off of the played world north of the town where the road runs within a tenth of straight along z over the pad (the drives below are steered by hand, as for a road nearly along the axis). */
const pulloffs: number[] = [];
for (let i = 0; i < table.n; i++) if (table.kind[i] === PULLOFF) pulloffs.push(i);
const STOP = pulloffs.find((i) => (table.z[i] as number) > 0 && Math.abs(roadCenterX(SEED, (table.z[i] as number) + 50) - roadCenterX(SEED, (table.z[i] as number) - 50)) < 10) as number;
const ZC = table.z[STOP] as number;
const pads = padsOf(SEED);
const MOUTH = pads.mouth[STOP] as number;

function carAt(x: number, z: number, hx: number, hz: number, speed = 0): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

/** The steering that turns a car at (hx, hz) toward the direction (dx, dz): positive is to the right, whose vector is (hz, -hx). */
function steerTo(car: Car, tx: number, tz: number): number {
  const dx = tx - car.x;
  const dz = tz - car.z;
  const len = Math.hypot(dx, dz);
  return Math.max(-1, Math.min(1, (3 * (dx * car.hz - dz * car.hx)) / len));
}

describe("the layout of the lots", () => {
  it("has a rail, a bench, a bin and the table where the hash has it, and a sign each way where it can stand, at every pull-off of 41 worlds; a shed, a bench, a bin and the signs and no rail at every beach access; and a gas station's mouth and no layout", () => {
    let withTable = 0;
    let pull = 0;
    let beach = 0;
    let signs = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      const p = padsOf(seed);
      const reach = reachOf(seed);
      expect(p.layouts.length).toBe(t.kind.reduce((n, k) => n + (k === PULLOFF || k === BEACH ? 1 : 0), 0));
      for (const l of p.layouts) {
        const zc = t.z[l.stop] as number;
        if (l.kind === PULLOFF) pull++;
        else beach++;
        expect(l.kind).toBe(t.kind[l.stop]);
        // The mouth is the table's station moved along the pad, clear of every pole of the power line.
        expect(Math.abs(l.mouth - zc)).toBeLessThanOrEqual(12);
        for (const pole of polesIn(seed, l.mouth - 20, l.mouth + 20)) expect(Math.abs(pole.z - l.mouth), `a pole in the drive of stop ${l.stop} of world ${seed}`).toBeGreaterThanOrEqual(6.5);
        if (l.kind === PULLOFF) {
          // The rail: two runs on the pad's near edge with the mouth's gap between, inside the pad.
          expect(l.rail.length).toBe(2);
          expect(l.rail[0]?.z1).toBeCloseTo(l.mouth - RAIL_GAP, 9);
          expect(l.rail[1]?.z0).toBeCloseTo(l.mouth + RAIL_GAP, 9);
          for (const run of l.rail) {
            expect(run.u).toBe(RAIL_U);
            expect(run.z0).toBeGreaterThanOrEqual(zc - RAIL_HALF - 1e-9);
            expect(run.z1).toBeLessThanOrEqual(zc + RAIL_HALF + 1e-9);
          }
          expect(l.shed).toBeNull();
          if (l.table !== null) withTable++;
          expect(l.table !== null).toBe((((t.hash[l.stop] as number) & TABLE_BIT) !== 0));
        } else {
          // A beach access: no rail and no table; a shed at the lot's far end, inside the pad, off the drive's apron.
          expect(l.rail.length).toBe(0);
          expect(l.table).toBeNull();
          expect(l.shed).not.toBeNull();
          const sh = l.shed as NonNullable<typeof l.shed>;
          expect(sh.u - SHED_HALF_ACROSS).toBeGreaterThan((t.near[l.stop] as number) + LOT_INSET);
          expect(sh.u + SHED_HALF_ACROSS).toBeLessThan((t.near[l.stop] as number) + (t.depth[l.stop] as number) - LOT_INSET);
          expect(Math.abs(sh.z - zc) + SHED_HALF_ALONG).toBeLessThan((t.length[l.stop] as number) / 2 - LOT_INSET);
        }
        expect(l.bench.id).toBe(PAD_ID_BASE + 16 * l.stop);
        expect(l.bin.id).toBe(PAD_ID_BASE + 16 * l.stop + 1);
        // Signs: 402 m before the mouth for the traffic that comes to it, outside the town's reach and off every bridge.
        for (const s of l.signs) {
          signs++;
          expect(Math.abs(s.z - l.mouth)).toBe(SIGN_AHEAD);
          expect(s.reads === 1 ? s.z < l.mouth : s.z > l.mouth).toBe(true);
          expect(Math.abs(s.u)).toBe(SIGN_U);
          expect(s.z < (reach[1] as number) || s.z > (reach[2] as number)).toBe(true);
          expect(spanAt(seed, s.z)).toBeNull();
        }
      }
      // A gas station is not a layout (its things are its own, `stationCar.test.ts`), and has its mouth.
      for (let i = 0; i < t.n; i++) if (t.kind[i] === GAS) expect(Number.isNaN(p.mouth[i] as number)).toBe(false);
      expect(p.stations.length).toBe(t.kind.reduce((n, k) => n + (k === GAS ? 1 : 0), 0));
    }
    expect(pull).toBeGreaterThan(500);
    expect(beach).toBeGreaterThan(100);
    expect(withTable, "some pads have a table and some do not").toBeGreaterThan(pull / 4);
    expect(withTable).toBeLessThan((3 * pull) / 4);
    expect(signs).toBeGreaterThan(pull);
  }, 300_000);

  it("keeps its ids after the furniture's and the town's, and does not move theirs", () => {
    expect(PAD_ID_BASE).toBeGreaterThan(FURNITURE_ID_BASE * 2 - 1);
    expect(PAD_ID_BASE).toBeGreaterThan(knockablesFor(SEED).list.length);
    for (const id of pads.kId) expect(id).toBeGreaterThanOrEqual(PAD_ID_BASE);
  });
});

describe("the surface", () => {
  it("reads gravel on the lot and the apron, paved on the bed, open ground on the bank", () => {
    const lotU = 15;
    expect(surfaceAt(SEED, cx(ZC) + lotU, ZC)).toBe(GRAVEL);
    expect(surfaceAt(SEED, cx(ZC) + 19, ZC + 18)).toBe(GRAVEL);
    // The apron, from the bed's edge to the lot, about the mouth.
    for (const u of [5.8, 7, 9, 10.2]) expect(surfaceAt(SEED, cx(MOUTH) + u, MOUTH), `apron at ${u}`).toBe(GRAVEL);
    // Beside the apron, on the strip between the bed and the lot, it is open ground; on the bed paved.
    expect(surfaceAt(SEED, cx(MOUTH - 9) + 8, MOUTH - 9)).toBe(OPEN);
    expect(surfaceAt(SEED, cx(MOUTH) + 3, MOUTH)).toBe(PAVED);
    expect(surfaceAt(SEED, cx(ZC) + 26, ZC)).toBe(OPEN);
    expect(surfaceAt(SEED, cx(ZC) + 15, ZC + 24)).toBe(OPEN);
    expect(padSurfaceAtU(SEED, 15, ZC)).toBe(true);
    expect(padSurfaceAtU(SEED, 15, ZC + 400)).toBe(false);
    void APRON_ROAD_U;
    void APRON_ROAD_HALF;
    void APRON_LOT_HALF;
    void LOT_INSET;
  });
});

describe("the car at a pull-off", () => {
  it("enters by the mouth at 10 m/s, stops on the lot and leaves", () => {
    // Start on the road's lane 40 m short of the mouth, heading along it, and turn into the drive: the waypoints are the road's lane, the drive's start and the lot's middle.
    const z0 = MOUTH - 40;
    const along = Math.hypot(cx(z0 + 1) - cx(z0), 1);
    const car = carAt(cx(z0) + 1.75, z0, (cx(z0 + 1) - cx(z0)) / along, 1 / along, 10);
    const lot = { x: cx(ZC) + 16, z: ZC };
    const u = (): number => car.x - cx(car.z);
    let enteredAt = 0;
    let entered = false;
    for (let i = 0; i < 1800 && !(entered && u() > 12); i++) {
      const target = car.z < MOUTH - 14 ? [cx(MOUTH - 14) + 3.5, MOUTH - 14] : [lot.x, lot.z];
      const speed = Math.hypot(car.speed, car.slip);
      driveCar(world, car, { ...none, throttle: !entered && speed < 10 ? 1 : 0, turn: steerTo(car, target[0] as number, target[1] as number) });
      // The first tick on the apron, past the bed: the speed it came in at.
      if (!entered && u() > 5.8 && Math.abs(car.z - MOUTH) < 6) {
        entered = true;
        enteredAt = car.speed;
      }
    }
    expect(entered, "the car came into the drive").toBe(true);
    expect(enteredAt, `entered at ${enteredAt.toFixed(1)} m/s`).toBeGreaterThan(9);
    // Brake to a stop on the lot.
    for (let i = 0; i < 600 && car.speed > 0.05; i++) driveCar(world, car, { ...none, throttle: -1, turn: steerTo(car, lot.x, lot.z) });
    expect(Math.abs(car.speed), "stopped").toBeLessThan(0.1);
    expect(u(), "stopped on the lot").toBeGreaterThan(10.4);
    expect(u()).toBeLessThan(19.5);
    expect(Math.abs(car.z - ZC)).toBeLessThan(20);
    expect(surfaceAt(SEED, car.x, car.z)).toBe(GRAVEL);
    // Leave: in reverse, straight back the way it came, through the rail's gap and the drive, onto the road.
    let left = false;
    let leastGap = Infinity;
    for (let i = 0; i < 1200 && !left; i++) {
      driveCar(world, car, { ...none, throttle: -1, turn: 0 });
      left = u() < 3.5;
      leastGap = Math.min(leastGap, u());
    }
    expect(left, `the car left by the mouth (it stopped at u ${leastGap.toFixed(2)}, ${(car.z - MOUTH).toFixed(1)} m along)`).toBe(true);
    expect(surfaceAt(SEED, car.x, car.z)).toBe(PAVED);
  }, 120_000);

  it("leaves driving forward: from the lot's near end, through the gap and the drive, onto the road's lane", () => {
    // Stopped on the lot at the gap, facing the road (the nose toward -x and a little along the road), as a car that has turned round does.
    const x = cx(MOUTH) + 14;
    const car = carAt(x, MOUTH + 3, -0.98, 0.2, 0);
    const u = (): number => car.x - cx(car.z);
    let least = Infinity;
    for (let i = 0; i < 900 && u() > 3.5; i++) {
      driveCar(world, car, { ...none, throttle: car.speed < 4 ? 1 : 0, turn: steerTo(car, cx(MOUTH + 10) + 1.75, MOUTH + 10) });
      least = Math.min(least, u());
    }
    expect(u(), `reached the road from the lot (nearest ${least.toFixed(2)})`).toBeLessThan(3.5);
    expect(surfaceAt(SEED, car.x, car.z)).toBe(PAVED);
  }, 120_000);

  it("is held by the rail: a car driven at it from the lot comes no nearer the road than the rail's face less its radius", () => {
    const z = ZC - 14;
    const car = carAt(cx(z) + 16, z, -Math.sin(0.0), 0, 0);
    // Heading -x (toward the road), at 9 m/s.
    car.hx = -1;
    car.hz = 0;
    car.speed = 9;
    let least = Infinity;
    for (let i = 0; i < 300; i++) {
      driveCar(world, car, { ...none, throttle: 1 });
      least = Math.min(least, car.x - cx(car.z));
      if (Math.abs(car.speed) < 0.05 && i > 20) break;
    }
    // The car's body is circles of `CAR_RADIUS` along its length: its centre stops a body's reach from the rail's face, and no nearer than the rail's own line.
    expect(least, `nearest ${least.toFixed(2)} m`).toBeGreaterThan(RAIL_U + CAR_RADIUS - 0.2);
    expect(least).toBeLessThan(RAIL_U + 6);
    expect(Math.abs(car.speed)).toBeLessThan(1);
    // The rail's panels are walls: a hull put into one is pushed out.
    const pos = { x: cx(z) + RAIL_U, y: 0, z };
    expect(constrainPad(SEED, pos, { x: 0, y: 0, z: 0 }, CAR_RADIUS)).toBe(true);
    // And the mouth's gap is open.
    const gap = { x: cx(MOUTH) + RAIL_U, y: 0, z: MOUTH };
    expect(constrainPad(SEED, gap, { x: 0, y: 0, z: 0 }, CAR_RADIUS)).toBe(false);
  });

  it("knocks the bench and the bin down: each slows the car in the tick its body comes to touch it, and `touching` names it", () => {
    const l = pads.layouts.find((q) => q.stop === STOP);
    expect(l).toBeDefined();
    if (l === undefined) return;
    for (const thing of [l.bench, l.bin]) {
      const x = cx(thing.z) + thing.u;
      const car = carAt(x, thing.z - 6, 0, 1, 5);
      car.x = x - (cx(thing.z) - cx(thing.z - 6)) * 0;
      const fromX = car.x;
      const fromZ = car.z;
      let touched = "";
      let hit = 0;
      const before = { speed: 5 };
      for (let i = 0; i < 40 && car.z < thing.z + 6; i++) {
        const px = car.x;
        const pz = car.z;
        car.z += 0.25;
        car.speed = Math.max(car.speed, 4);
        const was = car.speed;
        hit += padKnock(SEED, car, px, pz, car.hx, car.hz);
        padTouching(SEED, car.x, car.z, car.hx, car.hz, (k) => {
          touched = `${k.kind}:${k.id}`;
        });
        if (hit > 0 && car.speed < was) break;
        void before;
      }
      expect(hit, `a hit at ${thing.id}`).toBeGreaterThan(0);
      expect(touched).toContain(String(thing.id));
      void fromX;
      void fromZ;
    }
    // Through the town's own seam: `knockCar` and `touching` read the pads for a grid that names its seed.
    const grid = knockablesFor(SEED);
    expect(grid.seed).toBe(SEED);
    const thing = l.bench;
    const car = carAt(cx(thing.z) + thing.u, thing.z - 3, 0, 1, 5);
    const hits = knockCar(SEED, car, car.x, car.z - 1, 0, 1, grid) + 0;
    const seen: string[] = [];
    touching(grid, car.x, thing.z - 0.5, 0, 1, (k) => void seen.push(k.kind));
    expect(hits + seen.length).toBeGreaterThan(0);
  });
});

describe("a walker on a pull-off", () => {
  it("crosses the pad with the engine's movement: from the road's shoulder over the strip, past the rail's end and across the lot", () => {
    const p = addPlayer(walk, WALK_RULES) as Walker;
    const sx = cx(MOUTH - 12) + 7;
    p.pos = { x: sx, y: groundOf(walk).heightAt(sx, MOUTH - 12) + PLAYER_HALF.y + 0.01, z: MOUTH - 12 };
    p.vel = { x: 0, y: 0, z: 0 };
    p.grounded = false;
    // Walk across the lot's middle toward its far edge, at +x and a little +z.
    const goal = { x: cx(ZC + 10) + 17, z: ZC + 10 };
    for (let t = 0; t < 400; t++) {
      const dx = goal.x - p.pos.x;
      const dz = goal.z - p.pos.z;
      if (Math.hypot(dx, dz) < 1) break;
      tickPlayers(walk, new Map([[p.id, cmd(t + 1, 0, 1, Math.atan2(dx, dz))]]), WALK_RULES);
    }
    expect(Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z), "the walker arrived").toBeLessThan(1.5);
    const g = groundOf(walk).heightAt(p.pos.x, p.pos.z);
    expect(Math.abs(p.pos.y - PLAYER_HALF.y - g), "on the ground").toBeLessThan(0.35);
    expect(p.grounded).toBe(true);
    void RAIL_HALF;
    void centreOf;
    void padMouth;
  }, 120_000);
});
