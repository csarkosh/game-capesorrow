/**
 * The world and the rules of the one session that starts with the detective at the wheel, on the highway south of town
 * (`sim/car/driveRun.ts`). They are the walk's but for the host's first player, who starts seated in the car at the run's start:
 * the car is held there until that player's first throttle, and is then at the run's speed at once (`sim/driveIn.ts`).
 *
 * Both are the first player's alone, and only while they have kept the driver's seat with nobody else in the game: the player getting
 * out or a second one arriving ends them for good, and the car is then as any other. What is kept of this (`Opening`) is on the host's
 * world and never on the wire. A joined machine's world has none and runs the walk's rules: no joined player can be there while the hold
 * lasts. The scene may also hold that car at any later time (`holdCar`), which is how a pause stops it. A world with no run (`driveRun` is null) is the walk's world, with the walk's rules.
 */
import type { Forest } from "@csarkosh/engine/sim/forest";
import type { Rules } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../net.js";
import { driveRun, runCar, type DriveRun } from "../../sim/car/driveRun.js";
import { seatPlace } from "../../sim/car/seats.js";
import { LEAVING, SEATED, type Car } from "../../sim/car/types.js";
import { atRunStart, startRolling, stopCar } from "../../sim/driveIn.js";
import { createWalkWorld, WALK_RULES, type WalkWorld, type Walker } from "../../sim.js";

/** The host's account of the start: the player seated at it (0 before anyone is), whether the car still waits there for their first throttle, whether the scene holds the car (`holdCar`), and the run. */
type Opening = { readonly run: DriveRun; first: number; waiting: boolean; held: boolean };
type DriveWorld = WalkWorld & { opening?: Opening };
/** Where the first player arrives: a place and a look, as every spawn is, and the car to be seated in. */
type Seat = ReturnType<typeof WALK_RULES.spawn> & { car?: Car; opening?: Opening };

/** The yaw that looks along the run's heading at its start: a yaw of 0 is +z, and a quarter turn +x. */
function yawAlong(run: DriveRun): number {
  return Math.atan2(run.hx, run.hz);
}

/**
 * The run's start as the session's: where the first player and the world around them begin, with the yaw that looks along the car's
 * heading. The engine starts the player's look from it, and every command carries that look.
 * Null where the world has no run.
 */
export function driveInStart(seed: number, seconds: number): { x: number; z: number; yaw: number } | null {
  const run = driveRun(seed, seconds);
  return run === null ? null : { x: run.x, z: run.z, yaw: yawAlong(run) };
}

/** The walk's world with its one car at the start of the run of `seconds`; the walk's own where the world has no run. */
export function createDriveWorld(forest: Forest, authoritative: boolean, seconds: number): WalkWorld {
  const world: DriveWorld = createWalkWorld(forest, authoritative);
  const run = driveRun(forest.seed, seconds);
  const car = runCar(forest.seed, seconds);
  if (run === null || car === null) return world;
  world.state.cars = [car];
  if (authoritative) world.opening = { run, first: 0, waiting: true, held: false };
  return world;
}

/** The opening while the car still waits for its first throttle, else undefined. */
function waitingIn(world: DriveWorld): Opening | undefined {
  return world.opening?.waiting === true ? world.opening : undefined;
}

/** The walk's rules, with the first player seated at the run's start, the car held there, and the rolling start. The run is the world's own (`createDriveWorld`), so `seconds`, the scene's length, is not read: there is one run, not two to agree. */
export function driveRules(seconds: number): Rules<WalkWorld, Walker> {
  void seconds;
  return {
    ...WALK_RULES,
    spawn: (world): Seat => {
      const opening = waitingIn(world);
      if (opening === undefined) return WALK_RULES.spawn(world);
      const car = world.state.cars[0];
      if (opening.first !== 0 || car === undefined || car.seats[0] !== 0 || !atRunStart(car, opening.run)) {
        // Anyone after the first ends the wait, whether or not the first is still here.
        opening.waiting = false;
        return WALK_RULES.spawn(world);
      }
      const pos = { x: 0, y: 0, z: 0 };
      seatPlace(car, 0, pos);
      return { pos, yaw: yawAlong(opening.run), car, opening };
    },
    newPlayer: (id, at: Seat) => {
      const p = WALK_RULES.newPlayer(id, at);
      if (at.car === undefined || at.opening === undefined) return p;
      at.car.seats[0] = id;
      at.opening.first = id;
      p.ride = { car: at.car.id, seat: 0, phase: SEATED, ticks: 0 };
      p.grounded = true;
      return p;
    },
    move: (world, p, cmd) => {
      const walk = WALK_RULES.move as NonNullable<typeof WALK_RULES.move>;
      const held = openingOf(world);
      // Held: neither the car nor its driver is moved, and a tick with no command owes nothing.
      if (held?.held === true && p.id === held.first && p.ride.phase === SEATED) return true;
      const opening = waitingIn(world);
      if (opening === undefined || p.id !== opening.first || p.ride.phase !== SEATED) return walk(world, p, cmd);
      const car = world.state.cars[0] as Car;
      if (!atRunStart(car, opening.run)) {
        // Something else has moved the car (a developer's command): it is not at the start to be held or rolled.
        opening.waiting = false;
        return walk(world, p, cmd);
      }
      if (cmd.moveZ > 0) {
        startRolling(car, opening.run.speed);
        opening.waiting = false;
        return walk(world, p, cmd);
      }
      // Held: with no throttle either way a car at rest stays exactly where it is, whatever the grade. A tick with no command owes nothing, so the first throttle is stepped.
      const moved = walk(world, p, cmd.moveZ < 0 ? { ...cmd, moveZ: 0 } : cmd);
      car.owed = 0;
      return moved;
    },
    hostStep: (world, inputs) => {
      WALK_RULES.hostStep(world, inputs);
      const opening = waitingIn(world);
      if (opening === undefined || opening.first === 0) return;
      // A player getting out has the seat until they are out of it: with nowhere to stand they stay in it.
      const ride = world.state.players.get(opening.first)?.ride;
      if (ride === undefined || (ride.phase !== SEATED && ride.phase !== LEAVING)) opening.waiting = false;
    },
  };
}

/** The walk as the network's sessions see it, with the scene's rules: the same protocol and the same snapshot. */
export function driveWalk(seconds: number): typeof WALK {
  return { ...WALK, rules: driveRules(seconds) };
}

/** The host's account of the start, or undefined in a world with none. */
function openingOf(world: WalkWorld): Opening | undefined {
  return (world as DriveWorld).opening;
}

/**
 * Holds the first player's car exactly as it is, its speed included, or lets it go on from there: the engine has no pause of its own, and
 * the session's ticks go on while the player is away. Nothing in a world with no opening.
 */
export function holdCar(world: WalkWorld, on: boolean): void {
  const opening = openingOf(world);
  if (opening !== undefined) opening.held = on;
}

/** The first player's car brought to rest where it stands, with no roll to come. */
export function restCar(world: WalkWorld): void {
  const opening = openingOf(world);
  const car = world.state.cars[0];
  if (opening === undefined || car === undefined) return;
  opening.waiting = false;
  stopCar(car);
}

/** Ends the wait at the start, so that the first throttle is any other. */
export function endStart(world: WalkWorld): void {
  const opening = openingOf(world);
  if (opening !== undefined) opening.waiting = false;
}
