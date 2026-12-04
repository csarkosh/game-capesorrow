/**
 * The session that starts seated on the highway: its first player at the car's wheel at the run's start, the car held until the first
 * throttle and then at the run's speed at once, and everything after that, and every other player, as ordinary play has it.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { createClientSession } from "@csarkosh/engine/net/client";
import { FakeNetwork } from "@csarkosh/engine/net/fakeNetwork";
import { createHostSession, type HostSession } from "@csarkosh/engine/net/host";
import { PERFECT_NETWORK } from "@csarkosh/engine/net/transport";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { createForest, type Forest } from "@csarkosh/engine/sim/forest";
import { addPlayer, removePlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { aimDirection } from "@csarkosh/engine/sim/view";
import { createDriveWorld, driveInStart, driveRules, driveWalk, endStart, holdCar, restCar } from "../../src/game/driveIn/driveWorld.js";
import { decodeWalkSnapshot, encodeWalkSnapshot, WALK } from "../../src/net.js";
import { createWalkWorld, WALK_RULES, type WalkWorld, type Walker } from "../../src/sim.js";
import { driveCar } from "../../src/sim/car/body.js";
import { driveRun, runCar, type DriveRun } from "../../src/sim/car/driveRun.js";
import { seatPlace } from "../../src/sim/car/seats.js";
import { newCar } from "../../src/sim/car/start.js";
import { ENTER_TICKS, HORN_BIT, INTERACT_BIT, LEAVE_TICKS } from "../../src/sim/car/tuning.js";
import { FOOT, LEAVING, SEATED, type Car } from "../../src/sim/car/types.js";
import { atRunStart, heldGear, startRolling } from "../../src/sim/driveIn.js";
import { townStart } from "../../src/sim/town/start.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SEED = 20261121;
const SECONDS = 37;
const forest = createForest(SEED);
const run = driveRun(SEED, SECONDS) as DriveRun;
const cmd = (seq: number, more: Partial<InputCommand> = {}): InputCommand => ({ seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, ...more });

type Session = { host: HostSession<WalkWorld, never>; world: WalkWorld; p: Walker; car: Car; tick: (n?: number, more?: Partial<InputCommand>) => void };

/** A host session of the scene, its first player and its car, and a way to step it by commands of its own player's. */
function session(on: Forest = forest, seconds = SECONDS): Session {
  const world = createDriveWorld(on, true, seconds);
  const host = createHostSession(driveWalk(seconds), world, () => 0, { levelId: on.levelId });
  let seq = 0;
  const tick = (n = 1, more: Partial<InputCommand> = {}): void => {
    for (let i = 0; i < n; i++) host.tick(cmd(++seq, more));
  };
  return { host, world, p: world.state.players.get(host.localEntityId) as Walker, car: world.state.cars[0] as Car, tick };
}

const pose = (car: Car): number[] => [car.x, car.y, car.z, car.hx, car.hz, car.speed, car.slip, car.yaw];
const START = pose(runCar(SEED, SECONDS) as Car);
const inTown = (p: Walker): number => Math.hypot(p.pos.x - townStart(SEED).x, p.pos.z - townStart(SEED).z);

describe("the first player of the scene's session", () => {
  it("is at the wheel from the start, with nothing of the run spent", () => {
    const { p, car, tick } = session();
    const ride = { car: 1, seat: 0, phase: SEATED, ticks: 0 };
    expect(p.ride).toEqual(ride);
    expect(car.seats).toEqual([p.id, 0, 0, 0]);
    const at = { x: 0, y: 0, z: 0 };
    seatPlace(car, 0, at);
    expect(p.pos).toEqual(at);
    expect(p.grounded).toBe(true);
    tick();
    expect(p.ride).toEqual(ride);
    expect(car.seats[0]).toBe(p.id);
    expect(car.speed).toBe(0);
    expect(car.z).toBeCloseTo(run.z, 6);
    expect(p.pos).toEqual(at);
  }, timeLimit(120_000));

  it("faces as the car does on every named seed, by the engine's own forward", () => {
    for (const seed of HEAVY_SEEDS) {
      const at = driveRun(seed, SECONDS) as DriveRun;
      const start = driveInStart(seed, SECONDS)!;
      expect([start.x, start.z]).toEqual([at.x, at.z]);
      const { p, car } = session(seed === SEED ? forest : createForest(seed));
      for (const yaw of [start.yaw, p.yaw]) {
        const f = aimDirection(yaw, 0);
        expect(f.x * car.hx + f.z * car.hz, `seed ${seed}`).toBeGreaterThan(0.9999);
      }
    }
  }, timeLimit(240_000));
});

describe("the hold before the first throttle", () => {
  it("leaves the car exactly where it starts for ten seconds of no throttle, no command or reverse", () => {
    const { world, car, p, tick } = session();
    const places: number[][] = [];
    tick(600);
    places.push(pose(car));
    tick(120, { moveZ: -1, moveX: 1 });
    places.push(pose(car));
    expect(car.owed).toBe(0);
    for (let i = 0; i < 20; i++) tickPlayers(world, new Map(), driveRules(SECONDS));
    places.push(pose(car));
    expect(places).toEqual([START, START, START]);
    expect(car.owed).toBe(0);
    expect(p.ride.phase).toBe(SEATED);
  }, timeLimit(120_000));

  it("still sounds the horn, and is no handbrake", () => {
    const { car, tick } = session();
    tick(1, { buttons: HORN_BIT, moveZ: -1 });
    expect(car.controls).toEqual({ throttle: 0, turn: 0, handbrake: false, boost: false, horn: true });
  }, timeLimit(120_000));
});

describe("the rolling start", () => {
  it("has the car at the run's speed on the first throttle, stepped that tick, though ticks with no command came before", () => {
    const { world, car, tick } = session();
    tick(5);
    for (let i = 0; i < 4; i++) tickPlayers(world, new Map(), driveRules(SECONDS));
    tick(1, { moveZ: 1 });
    expect(Math.abs(car.speed - run.speed)).toBeLessThan(0.05);
    expect((car.x - run.x) * run.hx + (car.z - run.z) * run.hz).toBeCloseTo(run.speed * TICK_DT, 2);
  }, timeLimit(120_000));

  it("comes of any throttle, however light", () => {
    const { car, tick } = session();
    tick(1, { moveZ: 0.01 });
    expect(Math.abs(car.speed - run.speed)).toBeLessThan(0.05);
  }, timeLimit(120_000));

  it("comes once: a car later at rest on the very same place pulls away as any car does, and reverses", () => {
    const { car, tick } = session();
    // One tick of it: the next finds the car back at the start, where only the roll itself can say that it has been.
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(20);
    Object.assign(car, runCar(SEED, SECONDS), { seats: [...car.seats] });
    expect(atRunStart(car, run)).toBe(true);
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(1);
    Object.assign(car, runCar(SEED, SECONDS), { seats: [...car.seats] });
    tick(30, { moveZ: -1 });
    expect(car.speed).toBeLessThan(-1);
  }, timeLimit(120_000));

  it("is in a gear the gearbox keeps: no shift in the first second at 22 m/s or at 14 m/s", () => {
    const { world } = session();
    for (const speed of [22, 14]) {
      for (const throttle of [1, 0.3]) {
        const car = runCar(SEED, SECONDS) as Car;
        startRolling(car, speed);
        const { gear } = car;
        expect(car.speed).toBe(speed);
        for (let i = 0; i < 60; i++) {
          driveCar({ ...world, ground: world.carGround }, car, { throttle, turn: 0, handbrake: false, boost: false, horn: false });
          expect([car.gear, car.shift], `${speed} m/s, throttle ${throttle}, tick ${i}`).toEqual([gear, 0]);
        }
      }
    }
    expect([heldGear(22), heldGear(14), heldGear(0)]).toEqual([3, 2, 1]);
  }, timeLimit(120_000));
});

describe("the hold and the roll on every named seed", () => {
  it("leaves the car exactly at its start, and has it at the run's speed on the first throttle, on starts that are level and one that is not", () => {
    let steepest = 0;
    for (const seed of HEAVY_SEEDS) {
      const at = driveRun(seed, SECONDS) as DriveRun;
      const { world, car, tick } = session(seed === SEED ? forest : createForest(seed));
      const before = pose(car);
      tick(60);
      expect(pose(car), `seed ${seed}`).toEqual(before);
      const ground = world.carGround;
      const grade = (ground.heightAt(car.x + car.hx * 1.3, car.z + car.hz * 1.3) - ground.heightAt(car.x - car.hx * 1.3, car.z - car.hz * 1.3)) / 2.6;
      steepest = Math.max(steepest, Math.abs(grade));
      tick(1, { moveZ: 1 });
      expect(Math.abs(car.speed - at.speed), `seed ${seed}`).toBeLessThan(0.05);
    }
    expect(steepest).toBeCloseTo(0.0306, 3);
  }, timeLimit(240_000));

  it("rolls straight ahead though a turn was held all through the hold", () => {
    const { car, tick } = session();
    tick(60, { moveX: 1 });
    expect(car.steer).toBeGreaterThan(0.5);
    tick(1, { moveZ: 1 });
    expect([car.steer, car.yaw]).toEqual([0, 0]);
    expect(car.slip).toBeCloseTo(0, 12);
    expect(car.hx * run.hx + car.hz * run.hz).toBeCloseTo(1, 9);
    const turning = Object.assign(runCar(SEED, SECONDS) as Car, { steer: 0.6, yaw: 0.3, slip: 0.2 });
    startRolling(turning, 22);
    expect([turning.steer, turning.yaw, turning.slip]).toEqual([0, 0, 0]);
  }, timeLimit(120_000));

  it("goes by the world's own run, whatever the rules were asked for", () => {
    const world = createDriveWorld(forest, true, SECONDS);
    const p = addPlayer(world, driveRules(0));
    expect(p.ride.phase).toBe(SEATED);
    expect(p.yaw).toBe(driveInStart(SEED, SECONDS)!.yaw);
  }, timeLimit(120_000));
});

describe("what ends the hold and the rolling start before the first throttle", () => {
  it("the first player out of the seat: back in, the car pulls away from rest", () => {
    const { car, p, tick } = session();
    tick(2);
    tick(1, { buttons: INTERACT_BIT });
    expect(p.ride.phase).toBe(LEAVING);
    tick(LEAVE_TICKS + 1);
    expect(p.ride.phase).toBe(FOOT);
    tick(1, { buttons: INTERACT_BIT });
    tick(ENTER_TICKS + 1);
    expect(p.ride).toMatchObject({ car: 1, seat: 0, phase: SEATED });
    expect(atRunStart(car, run)).toBe(true);
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(1);
  }, timeLimit(120_000));

  it("a second player: on foot in town, the hold gone and no roll after", () => {
    const { world, car, p, tick } = session();
    tick(2);
    const q = addPlayer(world, driveRules(SECONDS));
    expect(q.ride.phase).toBe(FOOT);
    expect(inTown(q)).toBeLessThan(8);
    expect(car.seats).toEqual([p.id, 0, 0, 0]);
    expect(p.ride.phase).toBe(SEATED);
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(1);
    const other = session();
    addPlayer(other.world, driveRules(SECONDS));
    other.tick(30, { moveZ: -1 });
    expect(other.car.speed).toBeLessThan(-1);
  }, timeLimit(120_000));

  it("the first player gone from the game: the next is on foot in town, and nobody is seated", () => {
    for (const between of [0, 1]) {
      const { world, car, p, tick } = session();
      removePlayer(world, p.id);
      tick(between);
      const q = addPlayer(world, driveRules(SECONDS));
      expect(q.ride.phase).toBe(FOOT);
      expect(inTown(q)).toBeLessThan(8);
      tick(1);
      expect(car.seats).toEqual([0, 0, 0, 0]);
    }
  }, timeLimit(120_000));

  it("a player who joins after the roll is on foot in town too, and the drive goes on", () => {
    const { world, car, tick } = session();
    tick(30, { moveZ: 1 });
    const q = addPlayer(world, driveRules(SECONDS));
    expect([q.ride.phase, inTown(q) < 8]).toEqual([FOOT, true]);
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(20);
  }, timeLimit(120_000));
});

describe("the car held by the scene", () => {
  const whole = (car: Car): string => JSON.stringify(car);

  it("keeps its whole record, its speed with it, whatever the commands, while the ticks go on; and goes on as if it had never been held", () => {
    const { world, car, p, tick } = session();
    const other = session();
    tick(60, { moveZ: 1 });
    other.tick(60, { moveZ: 1 });
    const before = whole(car);
    const place = JSON.stringify([p.pos, p.vel]);
    const was = world.state.tick;
    holdCar(world, true);
    tick(30);
    tick(30, { moveZ: 1, moveX: 1 });
    tick(30, { moveZ: -1 });
    for (let i = 0; i < 5; i++) tickPlayers(world, new Map(), driveRules(SECONDS));
    expect(whole(car)).toBe(before);
    expect(JSON.stringify([p.pos, p.vel])).toBe(place);
    expect(p.ride).toMatchObject({ seat: 0, phase: SEATED });
    expect(car.speed).toBeGreaterThan(20);
    expect(world.state.tick).toBe(was + 95);
    holdCar(world, false);
    tick(60, { moveZ: 1 });
    other.tick(60, { moveZ: 1 });
    expect(whole(car)).toBe(whole(other.car));
  }, timeLimit(120_000));

  it("does not roll while it is held at its start, and rolls at the first throttle after", () => {
    const { world, car, tick } = session();
    holdCar(world, true);
    tick(5, { moveZ: 1 });
    expect(pose(car)).toEqual(START);
    holdCar(world, false);
    tick(1, { moveZ: 1 });
    expect(Math.abs(car.speed - run.speed)).toBeLessThan(0.05);
  }, timeLimit(120_000));

  it("is brought to rest where it stands, stays there, and then pulls away as any car does", () => {
    const { world, car, tick } = session();
    tick(60, { moveZ: 1 });
    const at = [car.x, car.y, car.z, car.hx, car.hz];
    holdCar(world, true);
    tick(5);
    restCar(world);
    expect([car.speed, car.slip, car.yaw, car.steer, car.gear, car.shift, car.controls.throttle]).toEqual([0, 0, 0, 0, 1, 0, 0]);
    tick(5);
    holdCar(world, false);
    tick(60);
    expect([car.x, car.y, car.z, car.hx, car.hz]).toEqual(at);
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(1);
  }, timeLimit(120_000));

  it("has no roll left where the wait at the start was ended", () => {
    const { world, car, tick } = session();
    endStart(world);
    tick(1, { moveZ: 1 });
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(1);
  }, timeLimit(120_000));

  it("is nothing to a world with no opening", () => {
    const world = createWalkWorld(forest, true);
    (world.state.cars[0] as Car).speed = 5;
    const before = JSON.stringify(world.state.cars);
    holdCar(world, true);
    restCar(world);
    endStart(world);
    expect(JSON.stringify(world.state.cars)).toBe(before);
    expect("opening" in world).toBe(false);
  }, timeLimit(120_000));
});

describe("a joined machine", () => {
  it("runs the ordinary rules: its own player on foot in town, and the host's car where the host has it", () => {
    const net = new FakeNetwork(PERFECT_NETWORK, 7);
    const [hostSide, clientSide] = net.createPair();
    const game = driveWalk(SECONDS);
    const hostWorld = createDriveWorld(forest, true, SECONDS);
    const host = createHostSession(game, hostWorld, () => net.now, { levelId: forest.levelId });
    const predicted = createDriveWorld(forest, false, SECONDS);
    expect(Object.keys(predicted).sort()).toEqual(Object.keys(createWalkWorld(forest, false)).sort());
    expect(pose(predicted.state.cars[0] as Car)).toEqual(START);
    const client = createClientSession(game, predicted, clientSide, () => net.now, { expectedLevelId: forest.levelId });
    for (let t = 1; t <= 20; t++) host.tick(cmd(t, { moveZ: 1 }));
    const id = host.addPeer("p1", hostSide);
    net.advance(500);
    expect(client.ready).toBe(true);
    const welcomed = predicted.state.players.get(id) as Walker;
    expect([welcomed.ride.phase, inTown(welcomed) < 8]).toEqual([FOOT, true]);
    expect((predicted.state.cars[0] as Car).seats).toEqual([0, 0, 0, 0]);
    for (let t = 1; t <= 60; t++) {
      client.tick(cmd(t));
      host.tick(cmd(20 + t, { moveZ: 1 }));
      net.advance(TICK_DT * 1000);
    }
    const me = client.localPlayer() as Walker;
    expect([me.ride.phase, inTown(me) < 8]).toEqual([FOOT, true]);
    const theirs = hostWorld.state.cars[0] as Car;
    const seen = predicted.state.cars[0] as Car;
    expect(seen.seats).toEqual([host.localEntityId, 0, 0, 0]);
    // The last snapshot is a few ticks old at the most.
    expect(Math.hypot(seen.x - theirs.x, seen.z - theirs.z)).toBeLessThan(3);
    expect(seen.speed).toBeGreaterThan(20);
  }, timeLimit(120_000));
});

describe("everything else of the session", () => {
  it("leaves an ordinary world as it was, and the level's identity the same", () => {
    const drive = createDriveWorld(forest, true, SECONDS);
    expect(pose(drive.state.cars[0] as Car)).toEqual(START);
    expect(drive.state.cars).toHaveLength(1);
    const walk = createWalkWorld(forest, true);
    expect(walk.state.cars[0]).toEqual(newCar(SEED, 1));
    expect(drive.forest.levelId).toBe(walk.forest.levelId);
    expect(WALK.rules).toBe(WALK_RULES);
    expect(driveWalk(SECONDS).protocolVersion).toBe(WALK.protocolVersion);
  }, timeLimit(120_000));

  it("sends the same snapshot as the walk's, and it survives the wire", () => {
    const { world, p } = session();
    const walk = createWalkWorld(forest, true);
    addPlayer(walk, WALK_RULES);
    const game = driveWalk(SECONDS);
    const shot = game.snapshot(world, 0);
    const plain = WALK.snapshot(walk, 0);
    const bytes = encodeWalkSnapshot(shot);
    expect(bytes.byteLength).toBe(encodeWalkSnapshot(plain).byteLength);
    expect([Object.keys(shot), Object.keys(shot.players[0]!), Object.keys(shot.cars[0]!)]).toEqual([Object.keys(plain), Object.keys(plain.players[0]!), Object.keys(plain.cars[0]!)]);
    const back = decodeWalkSnapshot(bytes);
    expect(back.players[0]!.ride).toEqual({ car: 1, seat: 0, phase: SEATED, ticks: 0 });
    expect(back.cars[0]!.seats).toEqual([p.id, 0, 0, 0]);
    expect(Math.abs(back.cars[0]!.x - run.x)).toBeLessThan(0.01);
    expect(Math.abs(back.cars[0]!.z - run.z)).toBeLessThan(0.01);
    expect(Object.keys(back).sort()).toEqual(Object.keys(shot).sort());
  }, timeLimit(120_000));

  it("is ordinary play in a world with no run, tick for tick", () => {
    expect(driveRun(SEED, 0)).toBeNull();
    expect(driveInStart(SEED, 0)).toBeNull();
    const drive = createDriveWorld(forest, true, 0);
    const walk = createWalkWorld(forest, true);
    expect(Object.keys(drive).sort()).toEqual(Object.keys(walk).sort());
    expect(drive.state).toEqual(walk.state);
    const rules = driveRules(0);
    for (let i = 0; i < 2; i++) expect(addPlayer(drive, rules)).toEqual(addPlayer(walk, WALK_RULES));
    for (let t = 1; t <= 120; t++) {
      const c = cmd(t, { moveZ: 1, moveX: t % 40 < 20 ? 1 : 0 });
      tickPlayers(drive, new Map([[1, c]]), rules);
      tickPlayers(walk, new Map([[1, c]]), WALK_RULES);
    }
    expect(drive.state).toEqual(walk.state);
  }, timeLimit(120_000));
});
