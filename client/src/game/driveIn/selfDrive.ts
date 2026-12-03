/**
 * The car driving itself up the highway's northbound lane, and the hand-over to the player.
 *
 * It is written into the driver's command, where the game shapes a player's sample before a tick takes it (`SessionSide.command`, called
 * once for each tick of `TICK_DT`, however many ticks a frame has), so the simulation knows of nothing but a driver. `steerFor` is a
 * function of the car and the road alone and keeps nothing: what it does about a bend, a bump or a push is the same on every run.
 *
 * `createSelfDrive` is the scene's account of whose the wheel is. `waiting`: the car is held at its start, where the steering is live
 * and any throttle is the roll, so the command is nothing at all. `riding`: the command is the self-drive's. `carried`: the wheel is the
 * player's for the asking, and the car keeps its lane and its speed until they ask or `CARRY_S` is up. What the player already held as the
 * wheel was handed over is not asking: it counts once let go and pressed again, or, of a stick, pushed well further. Their other buttons (the lights, the horn) are theirs at
 * once, on the same terms. `over`: the sample goes through as it came.
 */
import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";
import type { DriveRun } from "../../sim/car/driveRun.js";
import { AIR_DRAG, ROLL, STEER_FADE, STEER_LOCK } from "../../sim/car/tuning.js";
import { PAVED, type Car } from "../../sim/car/types.js";
import { atRunStart } from "../../sim/driveIn.js";
import { roadCentreX, RURAL_HALF } from "../../sim/town/roadCentre.js";

/** How long the car keeps its lane and speed by itself after the hand-over, where the player does nothing, seconds. */
export const CARRY_S = 4;

/** How far ahead of the car the lane's centre is steered for, metres. */
export const LOOK_AHEAD = 12;
/**
 * The front wheels' tangent that holds a steady bend, for each unit of the bend's curvature (1/m): `TURN_STILL` at a crawl and
 * `TURN_FAST` more for each (m/s)². It is what `stepCar` needs, worked out for small slips: the wheelbase and the two axles' slips, less
 * the help its own steering gives.
 */
const TURN_STILL = 0.9, TURN_FAST = 0.0092;
/** How much more throttle for each m/s the car is under its speed. Over it by more than this can take off, the pedal is up: it never brakes. */
const THROTTLE_GAIN = 0.5;

/** A stick pushed less than this, or a throttle or a turn that small, is at rest: a stick's drift. It is the touch stick's own dead zone. */
export const REST_WITHIN = 0.15;
/** From here a throttle or a turn that was at rest is the player's. */
export const PRESS_FROM = 0.25;
/** The same, while the other of the two is still held from before the hand-over: a thumb holding a stick up wanders sideways by less. A key is 1, so it always counts. */
export const PRESS_BESIDE = 0.5;

/**
 * A stick held from before the hand-over is the player's once it is pushed this much further the same way than the least it has been since: a thumb resting
 * off its centre is no reason to keep the wheel from a player who pushes. Where that would be past the stop, the stop (`STOP_FROM`) is enough,
 * unless it was all but there already (`NEAR_STOP`), as a held key is: that one has to be let go.
 */
const PUSH_FURTHER = 0.4, STOP_FROM = 0.97, NEAR_STOP = 0.9;

const DRIVING = MoveButton.Jump | MoveButton.Sprint;

export type DrivePhase = "waiting" | "riding" | "carried" | "over";
type Axes = { moveX: number; moveZ: number };

/** `steerFor`, written to `out`. */
function steerInto(out: Axes, car: Car | null, seed: number, run: DriveRun | null): void {
  out.moveX = 0;
  out.moveZ = 0;
  if (car === null || run === null || !Number.isFinite(car.x + car.z + car.hx + car.hz + car.speed + seed + run.speed)) return;
  // At the start the car is at rest, and the tick this command goes to puts it at the run's speed first.
  const speed = atRunStart(car, run) ? run.speed : car.speed;
  const v2 = speed * speed;
  const z = car.z + car.hz * LOOK_AHEAD;
  const dx = roadCentreX(seed, z) + RURAL_HALF / 2 - car.x;
  const dz = z - car.z;
  const far = dx * dx + dz * dz;
  // The curvature of the arc from the car, along its heading, through the place ahead; then the wheels that hold it, as a share of the lock at this speed.
  const bend = far > 0 ? 2 * (dx * car.hz - dz * car.hx) / far : 0;
  const turn = bend * (TURN_STILL + TURN_FAST * v2) * (1 + v2 / (STEER_FADE * STEER_FADE)) / STEER_LOCK;
  out.moveX = Math.min(1, Math.max(-1, turn));
  // In top gear a throttle of 1 pulls by about 1 m/s², so the resistance is the throttle that holds the speed on the level.
  out.moveZ = Math.min(1, Math.max(0, (ROLL[PAVED] as number) + AIR_DRAG * v2 + THROTTLE_GAIN * (run.speed - speed)));
}

/** The turn and the throttle that keep the car to the lane's centre and at the run's speed. Nothing (0 and 0) for no car, no run, or a car whose numbers are not numbers. */
export function steerFor(car: Car | null, seed: number, run: DriveRun | null): { moveX: number; moveZ: number } {
  const out = { moveX: 0, moveZ: 0 };
  steerInto(out, car, seed, run);
  return out;
}

/** A throttle or a turn as it is held: its value, or 0 for at rest. */
function heldAt(v: number): number {
  return Math.abs(v) > REST_WITHIN ? v : 0;
}

/** What is left of a hold from before the hand-over: the least it has been since, so that a push is judged from where a thumb eased to, and 0 once the control is at rest or has gone the other way. */
function stillHeld(held: number, v: number): number {
  if (held * heldAt(v) <= 0) return 0;
  return Math.abs(v) < Math.abs(held) ? v : held;
}

/** Whether a throttle or a turn at `v` is the player's, with `held` left of its hold from before the hand-over, and of the other one's `beside`. */
function pressed(v: number, held: number, beside: number): boolean {
  const size = Math.abs(v);
  if (held === 0) return size >= (beside === 0 ? PRESS_FROM : PRESS_BESIDE);
  const was = Math.abs(held);
  // To a millionth: 0.7 is 0.4 more than 0.3.
  return was < NEAR_STOP && size >= Math.min(was + PUSH_FURTHER, STOP_FROM) - 1e-6;
}

export type SelfDrive = {
  phase(): DrivePhase;
  /** The car starts: from `waiting` alone. */
  begin(): void;
  /** The player is given the wheel: from `riding` alone. */
  handOver(): void;
  /** The end of it, whatever the phase. */
  end(): void;
  /**
   * The command a tick is given, from the player's own sample, the car they drive and the seconds since the last call (`TICK_DT` where it
   * is called for each tick). What it answers is one object, written over by the next call, or the sample itself once over.
   */
  shape<S extends InputCommand>(sample: S, car: Car | null, dt: number): S;
};

/** The scene's self-drive up `run`. With no run there is no scene, and it is over from the start. */
export function createSelfDrive(seed: number, run: DriveRun | null): SelfDrive {
  let phase: DrivePhase = run === null ? "over" : "waiting";
  let left = CARRY_S;
  // What the player held at the last sample of the ride: each axis's value (0 for at rest), and the buttons. Kept in `carried` until let go.
  let heldX = 0;
  let heldZ = 0;
  let heldButtons = 0;
  // Whether there was such a sample: where not, the first one after the hand-over is it.
  let seen = false;
  const out: InputCommand = { seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 };

  const note = (sample: InputCommand): void => {
    heldX = heldAt(sample.moveX);
    heldZ = heldAt(sample.moveZ);
    heldButtons = sample.buttons;
    seen = true;
  };

  /** Whether the sample asks for the wheel; what is let go is let go for good. */
  const asks = (sample: InputCommand): boolean => {
    heldX = stillHeld(heldX, sample.moveX);
    heldZ = stillHeld(heldZ, sample.moveZ);
    heldButtons &= sample.buttons;
    if ((sample.buttons & ~heldButtons & DRIVING) !== 0) return true;
    return pressed(sample.moveX, heldX, heldZ) || pressed(sample.moveZ, heldZ, heldX);
  };

  return {
    phase: () => phase,
    begin: () => {
      if (phase === "waiting") phase = "riding";
    },
    handOver: () => {
      if (phase === "riding") phase = "carried";
    },
    end: () => {
      phase = "over";
    },
    shape: <S extends InputCommand>(sample: S, car: Car | null, dt: number): S => {
      if (phase === "carried") {
        if (!seen) note(sample);
        // A player with no car, or whose time is up (to a millionth of a second: `dt` is summed), has ordinary play.
        if (car === null || left <= 1e-6 || asks(sample)) phase = "over";
        else if (dt > 0) left -= dt;
      }
      if (phase === "over") return sample;
      Object.assign(out, sample);
      out.buttons = 0;
      if (phase === "waiting") {
        out.moveX = 0;
        out.moveZ = 0;
        return out as S;
      }
      if (phase === "riding") note(sample);
      else out.buttons = sample.buttons & ~heldButtons;
      steerInto(out, car, seed, run);
      return out as S;
    },
  };
}
