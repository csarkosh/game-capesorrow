/**
 * The car driving itself up the lane, through a host session of the scene on every named seed: the lane, the speed, the arrival and the
 * calm of it; and the hand-over, with keys and sticks held through the ride.
 */
import "../../src/terrain.js";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { createHostSession } from "@csarkosh/engine/net/host";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";
import { createForest, type Forest } from "@csarkosh/engine/sim/forest";
import { thudStrength } from "../../src/game/car/carSound.js";
import { createDriveWorld, driveWalk } from "../../src/game/driveIn/driveWorld.js";
import { CARRY_S, createSelfDrive, steerFor, type SelfDrive } from "../../src/game/driveIn/selfDrive.js";
import { driveCar } from "../../src/sim/car/body.js";
import { DRIVE_CLEAR_PAST_M, DRIVE_LEAST_SPEED, driveRun, runCar, type DriveRun } from "../../src/sim/car/driveRun.js";
import { touching } from "../../src/sim/car/knock.js";
import { walkGround } from "../../src/sim/car/start.js";
import { HORN_BIT, INTERACT_BIT, LAMP_BIT } from "../../src/sim/car/tuning.js";
import type { Car } from "../../src/sim/car/types.js";
import { startRolling } from "../../src/sim/driveIn.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { RURAL_HALF, roadCentreX } from "../../src/sim/town/roadCentre.js";
import type { WalkWorld } from "../../src/sim.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SEED = 20261121;
const SECONDS = 37;
const RIDE = SECONDS * 60;
const CARRY = CARRY_S * 60;
const ALL = 0xff;
const run = driveRun(SEED, SECONDS) as DriveRun;

const laneX = (seed: number, z: number): number => roadCentreX(seed, z) + RURAL_HALF / 2;
const cmd = (more: Partial<InputCommand> = {}): InputCommand => ({ seq: 7, moveX: 0, moveZ: 0, yaw: 0.3, pitch: 0.1, buttons: 0, ...more });

/** The lane's curvature at z (1/m, as it bends), over 4 m either way. */
function laneBend(seed: number, z: number): number {
  const a = laneX(seed, z - 4);
  const b = laneX(seed, z);
  const c = laneX(seed, z + 4);
  const slope = (c - a) / 8;
  return (a - 2 * b + c) / 16 / Math.pow(1 + slope * slope, 1.5);
}

/** Whether the lane is all but straight from 30 m behind z to 30 m ahead of it: a radius of 5 km or more. */
function straightAt(seed: number, z: number): boolean {
  for (let d = -30; d <= 30; d += 5) if (Math.abs(laneBend(seed, z + d)) > 1 / 5000) return false;
  return true;
}

type Session = { world: WalkWorld; car: Car; drive: SelfDrive; tick: (sample: InputCommand) => InputCommand };

/** A host session of the scene whose player's commands go through the self-drive, as the game's do, once for each tick. */
function session(seed = SEED, forest: Forest = createForest(seed)): Session {
  const world = createDriveWorld(forest, true, SECONDS);
  const host = createHostSession(driveWalk(SECONDS), world, () => 0, { levelId: forest.levelId });
  const car = world.state.cars[0] as Car;
  const drive = createSelfDrive(seed, driveRun(seed, SECONDS));
  let seq = 0;
  return {
    world, car, drive,
    tick: (sample) => {
      const shaped = drive.shape({ ...sample, seq: ++seq }, car, TICK_DT);
      host.tick(shaped);
      return shaped;
    },
  };
}

describe("the ride up the lane on every named seed", () => {
  for (const seed of HEAVY_SEEDS) {
    it(`holds the lane and the speed, calmly, and is at the hand-over in time, then carries on: seed ${seed}`, () => {
      const at = driveRun(seed, SECONDS) as DriveRun;
      const { car, drive, tick } = session(seed);
      const grid = knockablesFor(seed);
      drive.begin();
      let maxLaneError = 0, minSpeed = Infinity, maxSpeed = -Infinity, hits = 0;
      let turnStep = 0, throttleStep = 0, sideways = 0, bend = 0, onStraight = 0, straight = 0, rise = 0, endZ = 0, wander = 0, laneWander = 0;
      let turn = 0, throttle = 0, vx = 0, vz = 0, push = 0, lanePush = 0, y1 = car.y, y2 = car.y;
      for (let i = 1; i <= RIDE + CARRY; i++) {
        const before = { tick: i - 1, x: car.x, z: car.z, speed: car.speed };
        const sent = tick(cmd());
        maxLaneError = Math.max(maxLaneError, Math.abs(car.x - laneX(seed, car.z)));
        if (thudStrength(before, { tick: i, x: car.x, z: car.z, speed: car.speed }) > 0) hits++;
        touching(grid, car.x, car.z, car.hx, car.hz, () => { hits++; });
        // The velocity over the ground, and how much of its change is across the car.
        const ux = car.hx * car.speed + car.hz * car.slip;
        const uz = car.hz * car.speed - car.hx * car.slip;
        const pushed = ((ux - vx) * car.hz - (uz - vz) * car.hx) / TICK_DT;
        const across = Math.abs(pushed);
        const lane = laneBend(seed, car.z);
        const laneNow = lane * at.speed * at.speed;
        bend = Math.max(bend, Math.abs(lane));
        if (i > 60) {
          minSpeed = Math.min(minSpeed, car.speed);
          maxSpeed = Math.max(maxSpeed, car.speed);
          turnStep = Math.max(turnStep, Math.abs(sent.moveX - turn));
          throttleStep = Math.max(throttleStep, Math.abs(sent.moveZ - throttle));
          sideways = Math.max(sideways, across);
          wander += Math.abs(pushed - push);
          laneWander += Math.abs(laneNow - lanePush);
          rise = Math.max(rise, Math.abs(car.y - 2 * y1 + y2));
          if (straightAt(seed, car.z)) {
            straight++;
            onStraight = Math.max(onStraight, across);
          }
        }
        turn = sent.moveX;
        throttle = sent.moveZ;
        push = pushed;
        lanePush = laneNow;
        vx = ux;
        vz = uz;
        y2 = y1;
        y1 = car.y;
        if (i === RIDE) {
          endZ = car.z;
          drive.handOver();
        }
      }
      const where = `seed ${seed}: lane ${maxLaneError.toFixed(3)} m, speed ${minSpeed.toFixed(2)} to ${maxSpeed.toFixed(2)}, turn a tick ${turnStep.toFixed(5)}, throttle a tick ${throttleStep.toFixed(4)}, `
        + `sideways ${sideways.toFixed(2)} (the lane's own ${(bend * at.speed * at.speed).toFixed(2)}), on ${straight} straight ticks ${onStraight.toFixed(3)}, in all ${wander.toFixed(2)} of sideways come and gone (the lane's own ${laneWander.toFixed(2)}), jolt ${rise.toFixed(5)} m, end ${(endZ - at.handoverZ).toFixed(2)} m`;
      expect.soft(maxLaneError, where).toBeLessThan(0.6);
      expect.soft(minSpeed, where).toBeGreaterThan(at.speed - 1.5);
      expect.soft(maxSpeed, where).toBeLessThan(at.speed + 1.5);
      expect.soft(Math.abs(endZ - at.handoverZ), where).toBeLessThan(at.speed * 1.0);
      expect.soft(hits, where).toBe(0);
      // Calm: the most measured on these seeds is 0.0005 of the turn and 0.002 of the throttle in a tick.
      expect.soft(turnStep, where).toBeLessThan(0.001);
      expect.soft(throttleStep, where).toBeLessThan(0.004);
      // No more sideways than the lane's own bends give at this speed, which are gentle ones; and next to nothing where it is straight.
      expect.soft(sideways, where).toBeLessThan(bend * at.speed * at.speed + 0.15);
      expect.soft(sideways, where).toBeLessThan(1.6);
      expect.soft(onStraight, where).toBeLessThan(0.15);
      // No hunting left and right: all the sideways push that comes and goes over the ride is the lane's own, and a little.
      expect.soft(wander, where).toBeLessThan(laneWander + 0.25);
      // The wheels' plane changes its way up or down by under a millimetre in a tick: no jolt.
      expect.soft(rise, where).toBeLessThan(0.001);
      expect(drive.phase()).toBe("carried");
    }, timeLimit(120_000));
  }

  it("meets no step in the ground: the only one by the lane is seed 7's, 3 m short of the town, past all the car drives by itself", () => {
    for (const seed of HEAVY_SEEDS) {
      const at = driveRun(seed, SECONDS) as DriveRun;
      const ground = walkGround(seed);
      const step = (from: number, to: number): number => {
        let most = 0;
        for (let z = from; z < to; z += 0.25) for (const u of [-1, 0, 1]) most = Math.max(most, Math.abs(ground.heightAt(laneX(seed, z) + u, z + 1) - ground.heightAt(laneX(seed, z) + u, z)));
        return most;
      };
      expect(step(at.z - 4, at.handoverZ + DRIVE_CLEAR_PAST_M), `seed ${seed}`).toBeLessThan(0.05);
      if (seed === 7) expect(step(at.townZ - 4, at.townZ - 2)).toBeGreaterThan(0.18);
    }
  }, timeLimit(120_000));

  it("holds the lane and the speed past the hand-over's place too, as far as the lane is clear: a hand-over may come late", () => {
    for (const seed of HEAVY_SEEDS) {
      const at = driveRun(seed, SECONDS) as DriveRun;
      const { car, drive, tick } = session(seed);
      const grid = knockablesFor(seed);
      drive.begin();
      let lane = 0, least = Infinity, most = -Infinity, hits = 0, i = 0;
      for (; i < RIDE + 1200 && car.z < at.handoverZ + DRIVE_CLEAR_PAST_M; i++) {
        const before = { tick: i, x: car.x, z: car.z, speed: car.speed };
        tick(cmd());
        if (i <= 60) continue;
        if (thudStrength(before, { tick: i + 1, x: car.x, z: car.z, speed: car.speed }) > 0) hits++;
        touching(grid, car.x, car.z, car.hx, car.hz, () => { hits++; });
        lane = Math.max(lane, Math.abs(car.x - laneX(seed, car.z)));
        least = Math.min(least, car.speed);
        most = Math.max(most, car.speed);
      }
      const where = `seed ${seed}: lane ${lane.toFixed(3)} m, speed ${least.toFixed(2)} to ${most.toFixed(2)}`;
      expect.soft(car.z, where).toBeGreaterThanOrEqual(at.handoverZ + 270);
      expect.soft(lane, where).toBeLessThan(0.6);
      expect.soft(least, where).toBeGreaterThan(at.speed - 1.5);
      expect.soft(most, where).toBeLessThan(at.speed + 1.5);
      expect.soft(hits, where).toBe(0);
    }
  }, timeLimit(120_000));

  it("is the same car tick for tick when it is run again", () => {
    const digest = (): string => {
      const { car, drive, tick } = session();
      const hash = createHash("sha256");
      drive.begin();
      for (let i = 0; i < RIDE; i++) {
        tick(cmd());
        hash.update(JSON.stringify(car));
      }
      return hash.digest("hex");
    };
    expect(digest()).toBe(digest());
  }, timeLimit(120_000));
});

describe("the steering and the throttle", () => {
  /** A car of its own on the lane, driven by `steerFor` alone for `ticks`. */
  function alone(seed: number, on: DriveRun, car: Car, ticks: number, each: (i: number, sent: { moveX: number; moveZ: number }) => void): void {
    const world = createDriveWorld(createForest(seed), true, SECONDS);
    for (let i = 0; i < ticks; i++) {
      const sent = steerFor(car, seed, on);
      driveCar({ ...world, ground: world.carGround }, car, { throttle: sent.moveZ, turn: sent.moveX, handbrake: false, boost: false, horn: false });
      each(i, sent);
    }
  }

  it("hold the lane on the slowest run's speed too", () => {
    const slow = { ...run, speed: DRIVE_LEAST_SPEED };
    const car = runCar(SEED, SECONDS) as Car;
    startRolling(car, slow.speed);
    let error = 0, off = 0, step = 0, last = 0;
    alone(SEED, slow, car, RIDE, (i, sent) => {
      error = Math.max(error, Math.abs(car.x - laneX(SEED, car.z)));
      if (i >= 60) {
        off = Math.max(off, Math.abs(car.speed - slow.speed));
        step = Math.max(step, Math.abs(sent.moveX - last));
      }
      last = sent.moveX;
    });
    expect(error).toBeLessThan(0.6);
    expect(off).toBeLessThan(1.5);
    expect(step).toBeLessThan(0.001);
  }, timeLimit(120_000));

  it("bring a car put a metre off the lane back to it once, with no swinging past and back", () => {
    /** The car's place east of the lane's centre, a tick at a time, from `off` m east of it. */
    const path = (off: number): number[] => {
      const car = runCar(SEED, SECONDS) as Car;
      startRolling(car, run.speed);
      car.x += off;
      const places: number[] = [];
      alone(SEED, run, car, 300, () => places.push(car.x - laneX(SEED, car.z)));
      return places;
    };
    const plain = path(0);
    for (const side of [-1, 1]) {
      // What is left of the metre, against the car that was never put off.
      const left = path(side).map((x, i) => (x - (plain[i] as number)) * side);
      expect(Math.min(...left)).toBeGreaterThan(-0.12);
      expect(Math.max(...left.slice(200).map(Math.abs))).toBeLessThan(0.02);
    }
  }, timeLimit(120_000));

  it("give at the start the throttle that keeps the speed, not the whole of it: the car is rolled before that tick is driven", () => {
    const { moveX, moveZ } = steerFor(runCar(SEED, SECONDS) as Car, SEED, run);
    expect(moveZ).toBeGreaterThan(0.1);
    expect(moveZ).toBeLessThan(0.5);
    expect(Math.abs(moveX)).toBeLessThan(0.1);
  });

  it("change nothing of the car, and give nothing for what is no car, no run or no number", () => {
    const car = Object.freeze({ ...runCar(SEED, SECONDS) as Car, speed: 20 });
    expect(steerFor(car, SEED, run)).toEqual(steerFor({ ...car }, SEED, run));
    const nothing = { moveX: 0, moveZ: 0 };
    expect(steerFor(null, SEED, run)).toEqual(nothing);
    expect(steerFor(car, SEED, null)).toEqual(nothing);
    for (const bad of [{ x: NaN }, { z: Infinity }, { hx: NaN }, { speed: NaN }]) expect(steerFor({ ...car, ...bad }, SEED, run)).toEqual(nothing);
    for (const odd of [{ hx: 0, hz: 0 }, { hx: 0, hz: -1 }, { speed: -5 }, { x: car.x + 1e6 }]) {
      const got = steerFor({ ...car, ...odd }, SEED, run);
      expect(Math.abs(got.moveX)).toBeLessThanOrEqual(1);
      expect(got.moveZ >= 0 && got.moveZ <= 1).toBe(true);
    }
  });
});

describe("the phases", () => {
  it("waiting: nothing at all goes through but the look, and the car stays at its start", () => {
    const { car, drive, tick } = session();
    expect(drive.phase()).toBe("waiting");
    const full = cmd({ moveZ: 1, moveX: 1, buttons: ALL });
    for (let i = 0; i < 60; i++) {
      const sent = tick(full);
      expect([Object.is(sent.moveX, 0), Object.is(sent.moveZ, 0), Object.is(sent.buttons, 0), sent.yaw, sent.pitch, sent.seq]).toEqual([true, true, true, 0.3, 0.1, i + 1]);
    }
    expect([car.x, car.z, car.speed, car.steer, car.controls.horn]).toEqual([run.x, run.z, 0, 0, false]);
    drive.handOver();
    expect(drive.phase()).toBe("waiting");
  });

  it("riding: the player's throttle, turn and buttons do nothing, from the roll's own tick on", () => {
    const held = session();
    const free = session();
    held.drive.begin();
    free.drive.begin();
    for (let i = 0; i < 120; i++) {
      const sent = held.tick(cmd({ moveZ: i % 40 < 20 ? -1 : 1, moveX: 1, buttons: ALL }));
      free.tick(cmd());
      expect(sent.buttons).toBe(0);
    }
    expect(held.car).toEqual(free.car);
    expect(held.car.gear).toBe(3);
    expect(held.car.speed).toBeGreaterThan(21);
    expect(held.drive.phase()).toBe("riding");
  });

  it("writes one object and leaves the player's own sample as it was", () => {
    const drive = createSelfDrive(SEED, run);
    const car = runCar(SEED, SECONDS);
    const sample = Object.freeze(cmd({ moveZ: 1, buttons: ALL }));
    const first = drive.shape(sample, car, TICK_DT);
    drive.begin();
    expect(drive.shape(sample, car, TICK_DT)).toBe(first);
    expect(first).not.toBe(sample);
    expect(Object.keys(first).sort()).toEqual(Object.keys(sample).sort());
  });

  it("end() from any phase is over, for good, and the sample is untouched", () => {
    for (const steps of [0, 1, 2, 3]) {
      const drive = createSelfDrive(SEED, run);
      if (steps > 0) drive.begin();
      if (steps > 1) drive.handOver();
      expect(drive.phase()).toBe(["waiting", "riding", "carried", "carried"][steps]);
      if (steps > 2) drive.shape(cmd(), runCar(SEED, SECONDS), TICK_DT);
      drive.end();
      drive.begin();
      drive.handOver();
      expect(drive.phase()).toBe("over");
      const sample = Object.freeze(cmd({ moveZ: -1, moveX: 0.2, buttons: ALL }));
      expect(drive.shape(sample, null, TICK_DT)).toBe(sample);
    }
  });

  it("is over from the start in a world with no run, and has nothing to drive where the player has no car", () => {
    const sample = Object.freeze(cmd({ moveZ: 1, buttons: ALL }));
    const none = createSelfDrive(SEED, null);
    none.begin();
    expect(none.phase()).toBe("over");
    expect(none.shape(sample, null, TICK_DT)).toBe(sample);
    const drive = createSelfDrive(SEED, run);
    drive.begin();
    expect(drive.shape(sample, null, TICK_DT)).toMatchObject({ moveX: 0, moveZ: 0, buttons: 0 });
    expect(drive.phase()).toBe("riding");
    drive.handOver();
    expect(drive.shape(sample, null, TICK_DT)).toBe(sample);
    expect(drive.phase()).toBe("over");
  });
});

describe("the hand-over", () => {
  const car = Object.assign(runCar(SEED, SECONDS) as Car, { speed: 22, gear: 3 });

  /** A self-drive handed over after a second of `ride`, and what `then` does to it, a sample a tick: the tick (from 1) it is over on, or 0. */
  function overOn(ride: InputCommand, then: (tick: number) => InputCommand, ticks: number = CARRY): number {
    const drive = createSelfDrive(SEED, run);
    drive.begin();
    for (let i = 0; i < 60; i++) drive.shape(ride, car, TICK_DT);
    drive.handOver();
    for (let i = 1; i <= ticks; i++) {
      const sample = Object.freeze(then(i));
      const sent = drive.shape(sample, car, TICK_DT);
      if (drive.phase() === "over") {
        expect(sent).toBe(sample);
        return i;
      }
      const own = steerFor(car, SEED, run);
      expect([sent.moveX, sent.moveZ, sent.buttons & (MoveButton.Jump | MoveButton.Sprint)]).toEqual([own.moveX, own.moveZ, 0]);
    }
    return 0;
  }

  it("with the throttle held through the ride: the car keeps its speed for the whole carry, and then is the player's", () => {
    const { car: driven, drive, tick } = session();
    const held = cmd({ moveZ: 1, buttons: MoveButton.Sprint });
    drive.begin();
    for (let i = 0; i < 300; i++) tick(held);
    drive.handOver();
    for (let i = 0; i < CARRY; i++) {
      const sent = tick(held);
      expect(drive.phase()).toBe("carried");
      expect([sent.moveZ < 0.6, sent.buttons]).toEqual([true, 0]);
      expect(Math.abs(driven.speed - run.speed)).toBeLessThan(1.5);
    }
    expect(tick(held)).toMatchObject({ moveZ: 1, buttons: MoveButton.Sprint });
    expect(drive.phase()).toBe("over");
  }, timeLimit(120_000));

  it("counts what is newly pressed, on that very sample", () => {
    const rest = cmd();
    for (const more of [{ moveZ: 1 }, { moveZ: -1 }, { moveX: 1 }, { moveX: -1 }, { buttons: MoveButton.Jump }, { buttons: MoveButton.Sprint }]) {
      expect(overOn(rest, (i) => (i < 10 ? rest : cmd(more))), JSON.stringify(more)).toBe(10);
      // On the hand-over's first tick as on any other: nothing was held.
      expect(overOn(rest, () => cmd(more)), JSON.stringify(more)).toBe(1);
    }
  });

  it("does not count a key held from before until it is let go and pressed again", () => {
    for (const more of [{ moveZ: 1 }, { moveZ: -1 }, { moveX: 1 }, { moveX: -1 }, { buttons: MoveButton.Jump }, { buttons: MoveButton.Sprint }]) {
      const held = cmd(more);
      expect(overOn(held, () => held), JSON.stringify(more)).toBe(0);
      expect(overOn(held, (i) => (i >= 20 && i < 30 ? cmd() : held)), JSON.stringify(more)).toBe(30);
      // Let go and left: the whole carry.
      expect(overOn(held, (i) => (i < 20 ? held : cmd())), JSON.stringify(more)).toBe(0);
    }
  });

  it("counts another control pressed beside a held one, and the other way of the same one", () => {
    const w = cmd({ moveZ: 1 });
    expect(overOn(w, (i) => (i < 20 ? w : cmd({ moveZ: 1, moveX: -1 })))).toBe(20);
    expect(overOn(w, (i) => (i < 20 ? w : cmd({ moveZ: 1, buttons: MoveButton.Jump })))).toBe(20);
    expect(overOn(w, (i) => (i < 20 ? w : cmd({ moveZ: -1 })))).toBe(20);
  });

  it("does not count a stick's resting drift, which is no hold either", () => {
    for (const drift of [0.02, 0.08, 0.149]) {
      const rest = cmd({ moveX: -drift, moveZ: drift });
      expect(overOn(rest, () => rest)).toBe(0);
      // Nor one that comes and goes, or that begins with the hand-over.
      expect(overOn(cmd(), (i) => (i % 2 === 0 ? rest : cmd()))).toBe(0);
      // And a push from it is the first input.
      expect(overOn(rest, (i) => (i < 20 ? rest : cmd({ moveX: -drift, moveZ: 0.3 })))).toBe(20);
      expect(overOn(rest, (i) => (i < 20 ? rest : cmd({ moveX: -0.3, moveZ: drift })))).toBe(20);
    }
  });

  it("does not count a thumb that holds a stick through the ride, however it wavers, until it lifts and pushes again", () => {
    const thumb = (i: number): InputCommand => cmd({ moveZ: 0.8 + 0.15 * Math.sin(i / 5), moveX: 0.4 * Math.sin(i / 7) });
    expect(overOn(thumb(0), thumb)).toBe(0);
    const light = (i: number): InputCommand => cmd({ moveZ: 0.3 + 0.1 * Math.sin(i / 5) });
    expect(overOn(light(0), light)).toBe(0);
    expect(overOn(thumb(0), (i) => (i >= 20 && i < 30 ? cmd() : i < 20 ? thumb(i) : cmd({ moveZ: 0.4 })))).toBe(30);
    // A steer meant as one is.
    expect(overOn(thumb(0), (i) => (i < 20 ? cmd({ moveZ: 0.8 }) : cmd({ moveZ: 0.7, moveX: 0.6 })))).toBe(20);
  });

  for (const axis of ["moveZ", "moveX"] as const) {
    for (const way of [1, -1]) {
      const at = (v: number): InputCommand => cmd({ [axis]: v * way });

      it(`counts a resting thumb's push further the same way, and no drift of it: ${axis}, ${way}`, () => {
        expect(overOn(at(0.3), (i) => at(i < 60 ? 0.3 : 1))).toBe(60);
        expect(overOn(at(0.2), (i) => at(i < 60 ? 0.2 : 1))).toBe(60);
        // 0.4 further than at the hand-over is the push, however slowly it comes; less is not.
        expect(overOn(at(0.3), (i) => at(i < 60 ? 0.3 : 0.7))).toBe(60);
        expect(overOn(at(0.3), (i) => at(Math.min(0.6, 0.3 + i / 200)))).toBe(0);
      });

      it(`judges a push from where the thumb eased to, and no wavering about where it was: ${axis}, ${way}`, () => {
        expect(overOn(at(0.7), (i) => at(i >= 30 && i < 60 ? 0.3 : 0.7))).toBe(60);
        // Between 0.35 and 0.6, from 0.5, for the whole carry.
        expect(overOn(at(0.5), (i) => at(0.475 + 0.125 * Math.sin(i / 9)))).toBe(0);
      });

      it(`counts a push to the stop where there is no 0.4 left, but not a thumb or a key already there: ${axis}, ${way}`, () => {
        expect(overOn(at(0.7), (i) => at(i < 60 ? 0.7 : 1))).toBe(60);
        expect(overOn(at(0.7), (i) => at(i < 60 ? 0.7 : 0.9))).toBe(0);
        expect(overOn(at(0.95), (i) => at(i % 2 === 0 ? 0.95 : 1))).toBe(0);
        expect(overOn(at(1), () => at(1))).toBe(0);
      });
    }
  }

  it("takes the first sample after it for what was held, where the ride had none", () => {
    const drive = createSelfDrive(SEED, run);
    drive.begin();
    drive.handOver();
    const held = cmd({ moveZ: 1 });
    drive.shape(held, car, TICK_DT);
    expect(drive.phase()).toBe("carried");
    drive.shape(cmd(), car, TICK_DT);
    expect(drive.shape(held, car, TICK_DT)).toBe(held);
  });

  it("gives the horn, the lights and the door's key at once, but not as held from before", () => {
    for (const bit of [HORN_BIT, LAMP_BIT, INTERACT_BIT]) {
      const drive = createSelfDrive(SEED, run);
      const pressed = cmd({ buttons: bit });
      drive.begin();
      expect(drive.shape(pressed, car, TICK_DT).buttons).toBe(0);
      drive.handOver();
      expect(drive.shape(pressed, car, TICK_DT).buttons).toBe(0);
      expect(drive.shape(cmd(), car, TICK_DT).buttons).toBe(0);
      expect(drive.shape(pressed, car, TICK_DT).buttons).toBe(bit);
      expect(drive.phase()).toBe("carried");
    }
  });

  it("carries for four real seconds, whatever each call's share of them is", () => {
    for (const rate of [15, 30, 60, 144, 240]) {
      const drive = createSelfDrive(SEED, run);
      drive.begin();
      drive.shape(cmd(), car, 1 / rate);
      drive.handOver();
      let calls = 0;
      while (drive.phase() !== "over" && calls < 5000) {
        drive.shape(cmd(), car, 1 / rate);
        calls++;
      }
      // The call that is over is the first past the carry.
      expect(calls - 1, `${rate} a second`).toBe(CARRY_S * rate);
    }
    // A frame with no time, or a wrong one, spends none and stops nothing.
    const drive = createSelfDrive(SEED, run);
    drive.begin();
    drive.handOver();
    for (const dt of [0, -1, NaN]) for (let i = 0; i < 300; i++) drive.shape(cmd(), car, dt);
    expect(drive.phase()).toBe("carried");
  });
});
