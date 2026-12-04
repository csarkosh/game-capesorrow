/**
 * The body on its springs: how far the car's body leans, dips and rides over its wheels this frame. The simulation's car is rigid and has no
 * suspension; this is what is drawn of one, and it changes nothing the rules read. The wheels and the dark patch stay on the ground as
 * `carPose.ts` stands them, and the body's meshes alone are moved by `swayMatrix`.
 *
 * **What moves it.** The car's velocity over the ground is its speed along the heading and its slip across it. How that velocity changed
 * since the last frame is the acceleration the body felt: its part along the heading pitches the body (the nose dips under the brake and
 * lifts under the engine), its part across rolls it (out of a turn, and out of a slide as the tyres bite), and the rise and fall of the
 * wheels' own height carries the body up and down after it. Each of the three is a spring with a damper, and the roll and the pitch are
 * underdamped, so the body goes a little past where it will rest and comes back: a car that stops short nods once.
 *
 * **Rough ground.** Off the pavement the ground under the wheels is rougher than the smooth field the car stands on. The body is
 * shaken by it: a nod, a rock and a ride that come from where the car is (so the same stretch shakes it the same way, and faster
 * driving shakes it quicker), as large as the ground is rough (`ROUGH`, by the surface) and the car is quick, up to `ROUGH_FULL` m/s.
 *
 * **A hit.** A change of velocity too sudden to be the tyres' (more than `ACC_MOST` would give in the frame) is a hit: the rest of it is
 * given to the springs at once as a turn rate, so the body lurches toward what it struck.
 *
 * **A car put at a speed.** A car that stood, going faster than any pull could have it (`putAtSpeed`), was set going and not hit: the body rests on its
 * springs at that speed, already riding the grade it is on. A hit takes speed away, and is never taken for this.
 *
 * Pure arithmetic over records; nothing is allocated, and nothing is thrown or left not a number whatever `dt` is.
 */
import { AXLE_FRONT, AXLE_REAR } from "../../sim/car/tuning.js";
import type { CarPose } from "./carPose.js";
import { putAtSpeed, putSomewhere } from "./putSomewhere.js";

/** The lean a steady acceleration holds, radians for each m/s²: about 4 degrees of roll at the pavement's grip, and 2.3 of dive under the brake. */
export const ROLL_PER = 0.009, PITCH_PER = 0.0045;
/** The most the body leans and dips (rad) and rides up or down (m). */
export const ROLL_MOST = 0.11, PITCH_MOST = 0.07, HEAVE_MOST = 0.07;
/** Each spring's own frequency (rad/s) and its damping as a share of what would stop it without passing its rest. */
const ROLL_W = 9.4, ROLL_Z = 0.38, PITCH_W = 8.2, PITCH_Z = 0.4, HEAVE_W = 11, HEAVE_Z = 0.3;
/** The body comes back up against a damper twice as stiff as the one it goes down against, as a road car's is. */
const REBOUND = 2;
/** The most acceleration the tyres give (m/s²): more than that in a frame is a hit, and what a hit's m/s gives the springs (rad/s). */
export const ACC_MOST = 22;
const ROLL_KICK = 0.12, PITCH_KICK = 0.1;
/** The height (m, over the wheels' plane) and the place along the car (m) the body turns about: the axles' height, midway between them. */
const PIVOT_UP = 0.32, PIVOT_ALONG = (AXLE_FRONT + AXLE_REAR) / 2;
/** The springs are stepped no coarser than this (s), and a frame counts for no more than `DT_MOST`. */
const STEP = 1 / 120, DT_MOST = 0.25;
/** The fastest the wheels' height is taken to move, m/s: a kerb climbed in a frame is not a launch. */
const RISE_MOST = 2.5;

/** How rough each surface is to ride over (pavement, gravel, wheel tracks, open ground), 0 to 1; the speed (m/s) at which it shakes the body its most; and that most: a nod and a rock (rad) and the rate of the ride (m/s). */
export const ROUGH: readonly number[] = [0, 0.3, 0.7, 1];
export const ROUGH_FULL = 8, ROUGH_PITCH = 0.016, ROUGH_ROLL = 0.02, ROUGH_RISE = 0.3;
/** The world seed the roughness under a car is read from (`surfaceAt`), set by the session's side while there is a world; null before. */
export const SWAY_GROUND: { seed: number | null } = { seed: null };

/** The lean to the right (rad, the right side down), the nose's lift (rad), the body's height over its rest (m), their rates, and the last frame's car. */
export type Sway = {
  roll: number; rollV: number; pitch: number; pitchV: number; heave: number; heaveV: number;
  x: number; y: number; z: number; vx: number; vz: number; started: boolean;
};

export function newSway(): Sway {
  return { roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, started: false };
}

function held(value: number, most: number): number {
  return value > most ? most : value < -most ? -most : value;
}

/** A number, or 0 for what is not one. */
function sane(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** One step of a spring toward `target`: semi-implicit, the rate first. */
function spring(at: number, rate: number, target: number, w: number, z: number, h: number, out: { at: number; rate: number }): void {
  const next = rate + (-w * w * (at - target) - 2 * z * w * rate) * h;
  out.rate = next;
  out.at = at + next * h;
}

const SPRUNG = { at: 0, rate: 0 };

/** Steps the body's springs by `dt` seconds from the car as this frame drew it, over ground of roughness `rough` (0 to 1: `ROUGH`). */
export function stepSway(s: Sway, pose: CarPose, dt: number, rough = 0): void {
  // The velocity over the ground: along the heading and across it (the right of the heading is (hz, -hx)).
  const vx = sane(pose.hx * pose.speed + pose.hz * pose.slip);
  const vz = sane(pose.hz * pose.speed - pose.hx * pose.slip);
  const step = dt > 0 ? (dt < DT_MOST ? dt : DT_MOST) : 0;
  // Further than the car's speed, this frame's or the last's, carries it in the frame: a long frame at speed is ground driven.
  const jumped = putSomewhere(Math.hypot(pose.x - s.x, pose.y - s.y, pose.z - s.z), Math.max(Math.hypot(vx, vz), Math.hypot(s.vx, s.vz)), step);
  const set = s.started && !jumped && putAtSpeed(Math.hypot(s.vx, s.vz), Math.hypot(vx, vz), step);
  if (!s.started || jumped || set || step === 0) {
    // A car new to the frame, put somewhere or put at a speed rests on its springs; a frame of no time only notes where the car is.
    if (!s.started || jumped || set) {
      s.roll = 0; s.rollV = 0; s.pitch = 0; s.pitchV = 0; s.heave = 0; s.heaveV = 0;
    }
    // Put at a speed on a grade, the body is already rising or falling with its wheels: the nose's own axis says how steep it is.
    if (set) {
      const plan = Math.hypot(pose.matrix[0] as number, pose.matrix[2] as number);
      if (plan > 0) s.heaveV = held(sane(pose.speed * (pose.matrix[1] as number) / plan), RISE_MOST);
    }
    s.x = sane(pose.x); s.y = sane(pose.y); s.z = sane(pose.z); s.vx = vx; s.vz = vz;
    s.started = true;
    return;
  }
  // What the body felt: the change of velocity, along the heading and to its right.
  const dvx = vx - s.vx;
  const dvz = vz - s.vz;
  let along = dvx * pose.hx + dvz * pose.hz;
  let across = dvx * pose.hz - dvz * pose.hx;
  // A hit: what the tyres could not have done in the frame goes to the springs at once.
  const most = ACC_MOST * step;
  if (along > most || along < -most) {
    s.pitchV += PITCH_KICK * (along - held(along, most));
    along = held(along, most);
  }
  if (across > most || across < -most) {
    s.rollV -= ROLL_KICK * (across - held(across, most));
    across = held(across, most);
  }
  // Rough ground: three waves over the place the car is at, which a moving car rides through.
  const shake = sane(rough) * Math.min(Math.hypot(vx, vz) / ROUGH_FULL, 1);
  const px = sane(pose.x);
  const pz = sane(pose.z);
  // Braking dips the nose; a pull to the right (a right turn) leans the body to the left.
  const pitchTo = held(PITCH_PER * along / step + shake * ROUGH_PITCH * Math.sin(px * 1.74 + pz * 2.75), PITCH_MOST);
  const rollTo = held(-ROLL_PER * across / step + shake * ROUGH_ROLL * Math.sin(px * 2.9 - pz * 2.3), ROLL_MOST);
  // The wheels' height moved: the body stays where it was and is carried after it.
  const rise = held((sane(pose.y) - s.y) / step + shake * ROUGH_RISE * Math.sin(px * 3.1 + pz * 4.3 + 1), RISE_MOST);
  const n = Math.max(1, Math.ceil(step / STEP));
  const h = step / n;
  for (let i = 0; i < n; i++) {
    spring(s.roll, s.rollV, rollTo, ROLL_W, ROLL_Z, h, SPRUNG);
    s.roll = SPRUNG.at;
    s.rollV = SPRUNG.rate;
    spring(s.pitch, s.pitchV, pitchTo, PITCH_W, PITCH_Z, h, SPRUNG);
    s.pitch = SPRUNG.at;
    s.pitchV = SPRUNG.rate;
    // The heave is held over the wheels: `heaveV` is the body's own rate, and the damper works on its rate against the wheels'.
    const against = s.heaveV - rise;
    const z = against * s.heave < 0 ? HEAVE_Z * REBOUND : HEAVE_Z;
    s.heaveV += (-HEAVE_W * HEAVE_W * s.heave - 2 * z * HEAVE_W * against) * h;
    s.heave += against * h;
  }
  // Held to what the body has room for: at a stop the rate that pushed against it is spent.
  if (s.roll > ROLL_MOST || s.roll < -ROLL_MOST) { s.roll = held(s.roll, ROLL_MOST); s.rollV = 0; }
  if (s.pitch > PITCH_MOST || s.pitch < -PITCH_MOST) { s.pitch = held(s.pitch, PITCH_MOST); s.pitchV = 0; }
  if (s.heave > HEAVE_MOST || s.heave < -HEAVE_MOST) { s.heave = held(s.heave, HEAVE_MOST); s.heaveV = rise; }
  s.roll = sane(s.roll); s.rollV = sane(s.rollV); s.pitch = sane(s.pitch); s.pitchV = sane(s.pitchV); s.heave = sane(s.heave); s.heaveV = sane(s.heaveV);
  s.x = sane(pose.x); s.y = sane(pose.y); s.z = sane(pose.z); s.vx = vx; s.vz = vz;
}

/**
 * Writes at `out[at]` the body's matrix as it is drawn: `body` (the car stood on its wheels, `carPose.ts`: the model's x the nose, y up, z
 * the left) with the body leaned, dipped and raised on it, about the axles' height midway between them.
 */
export function swayMatrix(body: ArrayLike<number>, s: Sway, out: Float32Array, at: number): void {
  const cp = Math.cos(s.pitch);
  const sp = Math.sin(s.pitch);
  const cr = Math.cos(s.roll);
  const sr = Math.sin(s.roll);
  // A lift of the nose is a turn about the model's z (the left); a lean to the right is a turn about its x (the nose) that lowers -z.
  const x0 = cp, x1 = sp, x2 = 0;
  const y0 = -sp * cr, y1 = cp * cr, y2 = -sr;
  const z0 = -sp * sr, z1 = cp * sr, z2 = cr;
  // The pivot stays where it is, and the heave lifts everything.
  const t0 = PIVOT_ALONG - (x0 * PIVOT_ALONG + y0 * PIVOT_UP);
  const t1 = PIVOT_UP - (x1 * PIVOT_ALONG + y1 * PIVOT_UP) + s.heave;
  const t2 = -(x2 * PIVOT_ALONG + y2 * PIVOT_UP);
  const b = body;
  for (let k = 0; k < 3; k++) {
    const bx = b[k] as number;
    const by = b[4 + k] as number;
    const bz = b[8 + k] as number;
    out[at + k] = bx * x0 + by * x1 + bz * x2;
    out[at + 4 + k] = bx * y0 + by * y1 + bz * y2;
    out[at + 8 + k] = bx * z0 + by * z1 + bz * z2;
    out[at + 12 + k] = bx * t0 + by * t1 + bz * t2 + (b[12 + k] as number);
  }
  out[at + 3] = 0;
  out[at + 7] = 0;
  out[at + 11] = 0;
  out[at + 15] = 1;
}
