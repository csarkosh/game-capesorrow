/**
 * What a gas station is to the car and the walker: the walls (the store, each island, the pole sign's post, the lamp posts, the curb with a gap at each mouth), the cans a car knocks down, the lanes between the islands
 * open from one mouth to the other (or out by the one mouth a station that has one keeps), and a walker held out of the store and the pumps with the engine's own movement. The layout over the 41 worlds is held to
 * its own rules (nothing in a drive, nothing out of the lot, the ids after the pull-offs').
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { PAD_ID_BASE, CODE_CAN, constrainPad, padKnock, padTouching, padsOf } from "../../src/sim/roadside/pad.js";
import { padX } from "../../src/sim/roadside/frame.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { stopStepsNear } from "../../src/sim/roadside/wayStops.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, CURB_U, GAS, ISLAND_HALF, LANE, LOT_INSET } from "../../src/sim/roadside/tunables.js";
import { STEP_TUNABLES } from "../../src/sim/town/steps/field.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { WORLDS, walked } from "./worlds.js";
import type { Car } from "../../src/sim/car/types.js";

const SEED = 20261121;
const ZERO = { x: 0, y: 0, z: 0 };

/** Whether a car's hull of the body's radius at (u, z) is pushed by a wall of a station of the world. */
function held(seed: number, t: ReturnType<typeof walked>["table"], u: number, z: number): boolean {
  return constrainPad(seed, { x: padX(t, u, z), y: 0, z }, { ...ZERO }, CAR_RADIUS);
}

/** The points of a polyline every 0.2 m. */
function along(path: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const [u0, z0] = path[k] as readonly [number, number];
    const [u1, z1] = path[k + 1] as readonly [number, number];
    const n = Math.max(1, Math.ceil(Math.hypot(u1 - u0, z1 - z0) / 0.2));
    for (let s = 0; s <= n; s++) out.push([u0 + ((u1 - u0) * s) / n, z0 + ((z1 - z0) * s) / n]);
  }
  return out;
}

describe("the layout of a gas station, in the 41 worlds", () => {
  it("has its mouths open, its lane from the first mouth to the last open to the car, and its curb, islands and store walls to it", () => {
    let stations = 0;
    let driven = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      const p = padsOf(seed);
      for (const st of p.stations) {
        stations++;
        const near = t.near[st.stop] as number;
        const first = st.mouths[0] as number;
        const last = st.mouths[st.mouths.length - 1] as number;
        // A mouth is open: from the road's lane over the curb's line to the lot.
        for (const m of st.mouths) for (let u = 3; u <= near + 3; u += 0.5) expect(held(seed, t, u, m), `world ${seed} stop ${st.stop}: a mouth is shut at u ${u}`).toBe(false);
        // The lane: on the road's side of the first island, from the first mouth, along the canopy and out by the last.
        const laneU = (st.islands[0]?.u as number) - ISLAND_HALF - LANE / 2;
        const path = along([[3, first], [near + 0.8, first], [laneU, st.canopy.z0 - 3], [laneU, st.canopy.z1 + 3], [near + 0.8, last], [3, last]]);
        for (const [u, z] of path) expect(held(seed, t, u, z), `world ${seed} stop ${st.stop}: the drive through is held at u ${u.toFixed(1)}, z ${(z - st.zc).toFixed(1)} from the centre`).toBe(false);
        driven++;
        // The curb is a wall between the mouths: a car cannot cross the frontage but by a mouth.
        if (st.mouths.length === 2) {
          const mid = ((st.mouths[0] as number) + (st.mouths[1] as number)) / 2;
          expect(held(seed, t, CURB_U, mid), `world ${seed} stop ${st.stop}: the curb is a wall`).toBe(true);
        }
        // The islands and the store are walls.
        for (const isle of st.islands) expect(held(seed, t, isle.u, isle.z), "an island").toBe(true);
        expect(held(seed, t, st.store.u, st.store.z), "the store").toBe(true);
        // Every wall piece stands in the lot, clear of every apron.
        const half = (t.length[st.stop] as number) / 2 - LOT_INSET;
        for (const b of [st.store, ...st.islands]) {
          expect(Math.abs(b.z - st.zc) + b.hz, "a box inside the lot's ends").toBeLessThanOrEqual(half + 1e-9);
          expect(b.u - b.hu, "a box inside the lot's near edge").toBeGreaterThan(near + LOT_INSET);
          expect(b.u + b.hu, "a box inside the lot's far edge").toBeLessThan(near + (t.depth[st.stop] as number) - LOT_INSET);
          for (const m of st.mouths) {
            const apron = (m - APRON_ROAD_HALF < b.z + b.hz) && (m + APRON_ROAD_HALF > b.z - b.hz);
            expect(apron && b.u - b.hu < near + LOT_INSET + 0.01, "no box in a mouth's way").toBe(false);
          }
        }
        // The ids: after the pull-offs' own (16 to a stop), the cans, the signs ahead.
        for (let k = 0; k < p.kn; k++) {
          if (Math.floor(((p.kId[k] as number) - PAD_ID_BASE) / 16) !== st.stop) continue;
          expect([CODE_CAN, CODE_CAN + 1, 2, 3]).toContain((p.kId[k] as number) - PAD_ID_BASE - 16 * st.stop);
        }
        void APRON_LOT_HALF;
      }
    }
    expect(stations).toBe(198);
    expect(driven).toBe(198);
  }, 600_000);
});

describe("a walker's bars at a station, in the 41 worlds", () => {
  it("are the store, a column at each end of each island, the sign's post, the lamp posts and, unless the station is dead, each pump: every drawn thing is a bar and no bar stands where nothing is drawn", () => {
    let dead = 0;
    let open = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      for (const st of padsOf(seed).stations) {
        const steps = stopStepsNear(seed, padX(t, st.store.u, st.store.z), st.store.z);
        expect(steps, `world ${seed} stop ${st.stop}: steps at the store`).not.toBeNull();
        const expected = 1 + 2 * st.islands.length + (st.sign === null ? 0 : 1) + st.posts.length + (st.state === 2 ? 0 : st.pumps.length);
        expect((steps as NonNullable<typeof steps>).bars.length, `world ${seed} stop ${st.stop} state ${st.state}`).toBe(expected);
        if (st.state === 2) dead++;
        else open++;
      }
    }
    expect(dead).toBe(12);
    expect(open).toBe(186);
  }, 300_000);
});

describe("on the played world", () => {
  const table = walked(SEED).table;
  installStops(SEED, table);
  const pads = padsOf(SEED);
  const st = pads.stations.find((s) => s.large) as NonNullable<(typeof pads.stations)[number]>;

  it("knocks a can down: it slows the car in the tick its body comes to touch it, and `padTouching` names it", () => {
    const can = st.cans[0] as NonNullable<(typeof st.cans)[number]>;
    const x = padX(table, can.u, can.z);
    const car: Car = {
      id: 1, x, y: 0, z: can.z - 6, hx: 0, hz: 1, speed: 5, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
      controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0],
    };
    let hit = 0;
    let named = "";
    for (let i = 0; i < 60 && car.z < can.z + 6; i++) {
      const px = car.x;
      const pz = car.z;
      car.z += 0.25;
      car.speed = Math.max(car.speed, 4);
      hit += padKnock(SEED, car, px, pz, car.hx, car.hz);
      padTouching(SEED, car.x, car.z, car.hx, car.hz, (k) => {
        named = `${k.kind}:${k.id}`;
      });
      if (hit > 0) break;
    }
    expect(hit).toBeGreaterThan(0);
    expect(named).toBe(`trash can:${PAD_ID_BASE + 16 * st.stop + CODE_CAN}`);
  });

  it("holds a walker out of the store and the pumps, and lets him walk the lanes, with the engine's own movement", () => {
    expect(STEP_TUNABLES.STEPS).toBe(3);
    const walk = worldFor(SEED);
    const cmd = (seq: number, yaw: number): InputCommand => ({ seq, moveX: 0, moveZ: 1, yaw, pitch: 0, buttons: 0 });
    const near = table.near[st.stop] as number;
    const stand = (u: number, z: number): Walker => {
      walk.state.players.clear();
      const p = addPlayer(walk, WALK_RULES) as Walker;
      const x = padX(table, u, z);
      p.pos = { x, y: groundOf(walk).heightAt(x, z) + PLAYER_HALF.y + 0.01, z };
      p.vel = { x: 0, y: 0, z: 0 };
      p.grounded = false;
      return p;
    };
    const go = (p: Walker, to: { x: number; z: number }, ticks: number): number => {
      let nearest = Infinity;
      for (let t = 0; t < ticks; t++) {
        const dx = to.x - p.pos.x;
        const dz = to.z - p.pos.z;
        if (Math.hypot(dx, dz) < 0.3) break;
        tickPlayers(walk, new Map([[p.id, cmd(t + 1, Math.atan2(dx, dz))]]), WALK_RULES);
        nearest = Math.min(nearest, Math.hypot(to.x - p.pos.x, to.z - p.pos.z));
      }
      return nearest;
    };
    // The store holds him: walked straight at its middle from the lot, he comes no nearer than its front wall.
    const frontU = st.store.u - st.store.hu;
    const p = stand(frontU - 8, st.zc);
    go(p, { x: padX(table, st.store.u, st.store.z), z: st.store.z }, 600);
    const uNow = (p.pos.x - padX(table, 0, p.pos.z));
    expect(uNow, `he came to u ${uNow.toFixed(2)} (the wall's face at ${frontU.toFixed(2)})`).toBeLessThan(frontU + 0.3);
    expect(uNow).toBeGreaterThan(frontU - 2);
    expect(stopStepsNear(SEED, p.pos.x, p.pos.z)?.bars.length ?? 0).toBeGreaterThan(5);
    // A pump holds him: walked at the first pump from the lane.
    const pump = st.pumps[0] as NonNullable<(typeof st.pumps)[number]>;
    const q = stand(pump.u - 3, pump.z);
    go(q, { x: padX(table, pump.u, pump.z), z: pump.z }, 400);
    expect(Math.hypot(q.pos.x - padX(table, pump.u, pump.z), q.pos.z - pump.z), "held off the pump").toBeGreaterThan(0.5);
    // And the lane is walked: from the first mouth's apron to the last, along the canopy.
    const laneU = (st.islands[0]?.u as number) - ISLAND_HALF - LANE / 2;
    const w = stand(near + 1, st.mouths[0] as number);
    go(w, { x: padX(table, laneU, st.canopy.z0 - 3), z: st.canopy.z0 - 3 }, 600);
    go(w, { x: padX(table, laneU, st.canopy.z1 + 3), z: st.canopy.z1 + 3 }, 900);
    expect(Math.abs(w.pos.z - (st.canopy.z1 + 3)), "walked the lane along the canopy").toBeLessThan(0.6);
    void GAS;
  }, 120_000);
});
