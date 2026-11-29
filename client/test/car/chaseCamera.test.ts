import { describe, expect, it } from "vitest";
import { cameraAxes, restAxes, type CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { newCarPose, type CarPose } from "../../src/game/car/carPose.js";
import { ENTER_TICKS, LEAVE_TICKS } from "../../src/sim/car/tuning.js";
import { ENTERING, FOOT, LEAVING, SEATED } from "../../src/sim/car/types.js";
import { GROUND_BLOCK, underGround, SEAT_RATE, CHASE_RELEASE, BOX_MARGIN, PROP_THIN_HALF, PROP_TOP, boxBlocks, carBlocks, inBox, seatStep, seatTarget, CHASE_AIM, CHASE_LAG, CHASE_BACK, CHASE_FAST, CHASE_FOV, CHASE_MIN, CHASE_PULL, CHASE_UP, DRIFT_LOOK, REVERSE_AFTER, newChase, stepChase, type Chase } from "../../src/game/car/chaseCamera.js";

const open = (): boolean => false;
const flat = (): number => 0;
const pose = (): CameraPose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });

function carAt(x: number, z: number, hx: number, hz: number, speed = 0, y = 0): CarPose {
  const len = Math.hypot(hx, hz);
  const p = newCarPose();
  Object.assign(p, { id: 1, x, y, z, hx: hx / len, hz: hz / len, speed });
  return p;
}

/** Steps `seconds` of 60 Hz frames, the mouse still, and returns the pose and the last widening. */
function settle(c: Chase, car: CarPose, look: { yaw: number; pitch: number }, seconds: number, eye = pose(), blocked: (x: number, y: number, z: number) => boolean = open, ground: (x: number, z: number) => number = flat): { out: CameraPose; fov: number } {
  const out = pose();
  let fov = 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) fov = stepChase(c, car, look, 1, 1 / 60, blocked, ground, eye, out);
  return { out, fov };
}

const forward = (p: CameraPose): { x: number; y: number; z: number } => {
  const a = cameraAxes(p.yaw, p.pitch, p.roll, restAxes());
  return { x: a.fx, y: a.fy, z: a.fz };
};
const dist = (p: CameraPose, x: number, y: number, z: number): number => Math.hypot(p.x - x, p.y - y, p.z - z);

describe("the chase camera", () => {
  it("settles 3.25 m from the aim and 1.95 m above a car at rest once the mouse has been still 2 s", () => {
    const car = carAt(10, 20, 0, 1, 0, 3);
    const { out } = settle(newChase(), car, { yaw: 1.3, pitch: 0.4 }, 10);
    expect(dist(out, 10, 3 + CHASE_AIM, 20)).toBeCloseTo(CHASE_BACK, 1);
    expect(out.y - car.y).toBeCloseTo(CHASE_UP, 1);
  });

  it("is behind the car, not in front, for headings along every axis and diagonal", () => {
    for (const [hx, hz] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [3, -4]] as const) {
      const car = carAt(5, -7, hx, hz);
      const { out } = settle(newChase(), car, { yaw: 2, pitch: 0 }, 10);
      expect((out.x - car.x) * car.hx + (out.z - car.z) * car.hz, `heading ${hx},${hz}`).toBeLessThan(-3);
      // And not off to a side.
      expect((out.x - car.x) * car.hz - (out.z - car.z) * car.hx, `heading ${hx},${hz}`).toBeCloseTo(0, 1);
    }
  });

  it("states the engine's yaw: a car heading +z has the camera at its -z, one heading +x at its -x", () => {
    const alongZ = settle(newChase(), carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 10).out;
    expect(alongZ.z).toBeLessThan(-3);
    expect(Math.abs(alongZ.x)).toBeLessThan(0.1);
    expect(Math.abs(alongZ.yaw)).toBeLessThan(0.01);
    const alongX = settle(newChase(), carAt(0, 0, 1, 0), { yaw: 0, pitch: 0 }, 10).out;
    expect(alongX.x).toBeLessThan(-3);
    expect(alongX.yaw).toBeCloseTo(Math.PI / 2, 2);
  });

  it("looks at the car: the forward vector, made as the engine makes it, passes near the aim point", () => {
    for (const [hx, hz, yaw, pitch] of [[0, 1, 0, 0], [-1, 1, 4, 0.7], [1, -1, -3, -0.05]] as const) {
      const car = carAt(3, 4, hx, hz, 0, 1);
      const { out } = settle(newChase(), car, { yaw, pitch }, 10);
      const f = forward(out);
      const to = { x: 3 - out.x, y: 1 + CHASE_AIM - out.y, z: 4 - out.z };
      const along = to.x * f.x + to.y * f.y + to.z * f.z;
      expect(along).toBeGreaterThan(3);
      expect(Math.hypot(to.x - f.x * along, to.y - f.y * along, to.z - f.z * along)).toBeLessThan(0.3);
    }
  });

  it("looks at the car even in the first frames, with the mouse turned away from it", () => {
    const car = carAt(0, 0, 0, 1);
    const out = pose();
    stepChase(newChase(), car, { yaw: 2.5, pitch: 0.3 }, 1, 1 / 60, open, flat, pose(), out);
    const f = forward(out);
    const to = { x: -out.x, y: CHASE_AIM - out.y, z: -out.z };
    const along = to.x * f.x + to.y * f.y + to.z * f.z;
    expect(Math.hypot(to.x - f.x * along, to.y - f.y * along, to.z - f.z * along)).toBeLessThan(0.3);
  });

  it("raises the camera when the mouse pitches down and lowers it when it pitches up, as the engine's pitch means", () => {
    const car = carAt(0, 0, 0, 1);
    // Positive pitch looks down: the camera is higher.
    const down = settle(newChase(), car, { yaw: 0, pitch: 0.5 }, 0.5).out;
    const level = settle(newChase(), car, { yaw: 0, pitch: 0 }, 0.5).out;
    const up = settle(newChase(), car, { yaw: 0, pitch: -0.1 }, 0.5).out;
    expect(down.y).toBeGreaterThan(level.y + 1);
    expect(up.y).toBeLessThan(level.y);
    expect(level.y).toBeCloseTo(CHASE_AIM, 1);
  });

  it("holds the pitch to -0.1 and 1.0", () => {
    const car = carAt(0, 0, 0, 1);
    const high = settle(newChase(), car, { yaw: 0, pitch: 1.5 }, 0.5).out;
    expect(high.y).toBeCloseTo(CHASE_AIM + CHASE_BACK * Math.sin(1.0), 1);
    const low = settle(newChase(), car, { yaw: 0, pitch: -1.5 }, 0.5, pose(), open, () => -50).out;
    expect(low.y).toBeCloseTo(CHASE_AIM - CHASE_BACK * Math.sin(0.1), 1);
  });

  it("swings round with the mouse by the same angle, with no jump on the first move", () => {
    const car = carAt(0, 0, 0, 1);
    const c = newChase();
    const before = settle(c, car, { yaw: 0, pitch: 0.14 }, 4).out;
    const out = pose();
    stepChase(c, car, { yaw: 0.6, pitch: 0.14 }, 1, 1 / 60, open, flat, pose(), out);
    // One frame of mouse: the camera has turned by the mouse's angle about the aim point, the biases (settled) are kept.
    expect(out.yaw - before.yaw).toBeCloseTo(0.6, 2);
    const turned = Math.atan2(Math.sin(Math.atan2(out.x, out.z) - Math.atan2(before.x, before.z)), Math.cos(Math.atan2(out.x, out.z) - Math.atan2(before.x, before.z)));
    expect(Math.abs(turned)).toBeCloseTo(0.6, 1);
    expect(Math.abs(Math.hypot(out.x, out.z) - Math.hypot(before.x, before.z))).toBeLessThan(0.05);
    // Still for a moment after: the camera stays where the mouse left it.
    const held = pose();
    stepChase(c, car, { yaw: 0.6, pitch: 0.14 }, 1, 1 / 60, open, flat, pose(), held);
    expect(Math.abs(held.yaw - out.yaw)).toBeLessThan(0.001);
  });

  it("comes round behind the car only after the mouse has been still for 2 s", () => {
    const car = carAt(0, 0, 0, 1);
    const c = newChase();
    const look = { yaw: 1.5, pitch: 0.14 };
    expect(settle(c, car, look, 1.5).out.yaw).toBeCloseTo(1.5, 2);
    expect(settle(c, car, look, 8).out.yaw).toBeCloseTo(0, 1);
  });

  it("turns the shorter way round to the car's yaw", () => {
    const car = carAt(0, 0, 0, 1);
    const out = settle(newChase(), car, { yaw: 3.0 + 2 * Math.PI, pitch: 0.14 }, 10).out;
    // Equal to the car's yaw, 0, modulo a turn.
    expect(Math.sin(out.yaw)).toBeCloseTo(0, 1);
    expect(Math.cos(out.yaw)).toBeCloseTo(1, 1);
  });

  it("is pulled in before a wall between it and the car, 0.3 m short of the first blocked sample", () => {
    const car = carAt(0, 0, 0, 1);
    const wall = (_x: number, _y: number, z: number): boolean => z < -2.2;
    const c = newChase();
    const { out } = settle(c, car, { yaw: 0, pitch: 0 }, 10, pose(), wall);
    const d = dist(out, 0, CHASE_AIM, 0);
    expect(d).toBeLessThan(CHASE_BACK - 1);
    expect(d).toBeGreaterThanOrEqual(CHASE_MIN);
    // The wall lies at z = -2.2; along the line (its pitch is the camera's) that is 2.2 / cos(pitch) from the aim, found to within the bisection's 0.5 / 32 m.
    expect(Math.abs(d + 0.3 - 2.2 / Math.cos(out.pitch))).toBeLessThan(0.03);
    expect(c.back).toBeCloseTo(d, 6);
  });

  it("meets a wall that stands between its last 0.5 m sample and the line's end", () => {
    // The line is 3.25 m long: samples 0.5 m apart end at 3.0, so a wall from 3.1 m on is met only by the sample at the line's end.
    const c = newChase();
    const out = pose();
    stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, (_x, _y, z) => z < -3.1, flat, pose(), out);
    expect(c.back).toBeLessThan(3.1 - 0.3 + 0.04);
    expect(c.back).toBeGreaterThan(3.1 - 0.3 - 0.04);
  });

  it("is never nearer than 1.5 m, even with a wall against the car", () => {
    const car = carAt(0, 0, 0, 1);
    const { out } = settle(newChase(), car, { yaw: 0, pitch: 0 }, 10, pose(), () => true);
    expect(dist(out, 0, CHASE_AIM, 0)).toBeCloseTo(CHASE_MIN, 3);
  });

  it("never goes under the ground", () => {
    const car = carAt(0, 0, 0, 1, 0, 0);
    // The ground rises behind the car to 4 m: the camera would be inside it.
    const hill = (_x: number, z: number): number => (z < -2 ? 4 : 0);
    const { out } = settle(newChase(), car, { yaw: 0, pitch: -0.1 }, 10, pose(), open, hill);
    expect(out.y).toBeGreaterThanOrEqual(4 + 0.4 - 1e-9);
    // And still looks at the car.
    const f = forward(out);
    expect(f.z).toBeGreaterThan(0.5);
    expect(f.y).toBeLessThan(0);
  });

  it("counts a sample under the drawn ground, with a margin, as blocked, and one over it as clear", () => {
    const hill = (_x: number, z: number): number => (z < 0 ? 4 : 1);
    expect(underGround(hill, 0, 3.9, -5)).toBe(true);
    expect(underGround(hill, 0, 4 + GROUND_BLOCK - 0.01, -5)).toBe(true);
    expect(underGround(hill, 0, 4 + GROUND_BLOCK + 0.01, -5)).toBe(false);
    expect(underGround(hill, 0, 2, 5)).toBe(false);
    expect(underGround(() => NaN, 0, 0, 0)).toBe(false);
  });

  it("is pulled in before a crest between it and the car, and not by ground that lies below the line", () => {
    const car = carAt(0, 0, 0, 1, 0, 0);
    // The ground rises to 4 m behind the car, over the camera's whole height there.
    const crest = (_x: number, z: number): number => (z < -2 ? 4 : 0);
    const c = newChase();
    const { out } = settle(c, car, { yaw: 0, pitch: 0 }, 10, pose(), (x, y, z) => underGround(crest, x, y, z), crest);
    expect(c.back).toBeLessThan(CHASE_BACK - 1);
    expect(out.z).toBeGreaterThan(-2);
    // Level ground leaves the full distance.
    const level = newChase();
    settle(level, car, { yaw: 0, pitch: 0 }, 10, pose(), (x, y, z) => underGround(flat, x, y, z), flat);
    expect(level.back).toBe(CHASE_BACK);
  });

  it("snaps to a car that is back from a place that was not a number, instead of following NaN for ever", () => {
    const c = newChase();
    const out = pose();
    const gone = carAt(0, 0, 0, 1);
    gone.x = NaN;
    gone.z = NaN;
    stepChase(c, gone, { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    stepChase(c, carAt(5, 6, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect([c.tx, c.tz]).toEqual([5, 6]);
    for (const v of [out.x, out.y, out.z, out.yaw, out.pitch]) expect(Number.isFinite(v)).toBe(true);
  });

  it("is the walker's eye at seated 0 and the chase at 1", () => {
    const car = carAt(0, 0, 0, 1);
    const eye: CameraPose = { x: 4, y: 1.6, z: -2, yaw: 5.5, pitch: 0.2, roll: 0.05 };
    const c = newChase();
    const out = pose();
    stepChase(c, car, { yaw: 0, pitch: 0.14 }, 0, 1 / 60, open, flat, eye, out);
    expect(out).toEqual(eye);
    const full = settle(newChase(), car, { yaw: 0, pitch: 0.14 }, 10, eye).out;
    expect(full.roll).toBe(0);
    expect(dist(full, 0, CHASE_AIM, 0)).toBeCloseTo(CHASE_BACK, 1);
  });

  it("eases from the eye without a jump: each step of seated moves the pose a little, from the first frame to the last", () => {
    const car = carAt(0, 0, 0, 1);
    const eye: CameraPose = { x: 3, y: 1.6, z: 3, yaw: 2, pitch: 0, roll: 0.02 };
    const c = newChase();
    const last = pose();
    let worst = 0;
    stepChase(c, car, { yaw: 2, pitch: 0 }, 0, 1 / 60, open, flat, eye, last);
    for (let tick = 1; tick <= 60; tick++) {
      const now = pose();
      stepChase(c, car, { yaw: 2, pitch: 0 }, tick / 60, 1 / 60, open, flat, eye, now);
      worst = Math.max(worst, Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z), Math.abs(now.yaw - last.yaw) * 3);
      Object.assign(last, now);
    }
    // The whole way is about 9 m over 60 steps; the steepest step of a smoothstep is 1.5 times the mean.
    expect(worst).toBeLessThan(0.35);
    expect(worst).toBeGreaterThan(0);
  });

  it("has no jump from ENTERING to SEATED: seated reaches 1 as the last tick of entering runs out, and 1 holds", () => {
    const car = carAt(0, 0, 0, 1);
    const eye = pose();
    const a = pose();
    const b = pose();
    const c = newChase();
    stepChase(c, car, { yaw: 0, pitch: 0.14 }, 59 / 60, 1 / 60, open, flat, eye, a);
    stepChase(c, car, { yaw: 0, pitch: 0.14 }, 1, 1 / 60, open, flat, eye, b);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.05);
  });

  it("widens the lens with the speed over the ground, to its widest at the fastest the car goes and no more, and eases to it", () => {
    const at = (speed: number, slip = 0, seconds = 4): number => settle(newChase(), Object.assign(carAt(0, 0, 0, 1, speed), { slip }), { yaw: 0, pitch: 0 }, seconds).fov;
    expect(at(0)).toBe(0);
    expect(at(CHASE_FAST / 2)).toBeCloseTo(CHASE_FOV / 2, 3);
    expect(at(CHASE_FAST)).toBeCloseTo(CHASE_FOV, 3);
    expect(at(CHASE_FAST * 3)).toBeCloseTo(CHASE_FOV, 3);
    expect(at(-CHASE_FAST)).toBeCloseTo(CHASE_FOV, 3);
    // A car going sideways is going as fast.
    expect(at(0, CHASE_FAST)).toBeCloseTo(CHASE_FOV, 3);
    // Eased: a tenth of a second in, the lens has not got half way.
    expect(at(CHASE_FAST, 0, 0.1)).toBeLessThan(CHASE_FOV / 2);
    expect(at(CHASE_FAST, 0, 0.1)).toBeGreaterThan(0);
  });

  it("stands further back at speed, by 0.7 m at the fastest the car goes", () => {
    const c = newChase();
    const car = carAt(0, 0, 0, 1, CHASE_FAST);
    const { out } = settle(c, car, { yaw: 0, pitch: 0.14 }, 8);
    expect(dist(out, 0, CHASE_AIM, 0)).toBeCloseTo(CHASE_BACK + CHASE_PULL, 1);
    expect(c.back).toBeCloseTo(CHASE_BACK + CHASE_PULL, 2);
  });

  it("comes round toward where a sliding car is going, by a share of the angle between its nose and its velocity", () => {
    // Heading +z at 8 m/s and sliding to its left at 8: its velocity is 45 degrees left of its nose, which is a yaw of -pi/4.
    const car = Object.assign(carAt(0, 0, 0, 1, 8), { slip: -8 });
    const { out } = settle(newChase(), car, { yaw: 0, pitch: 0.14 }, 8);
    expect(out.yaw).toBeCloseTo(-DRIFT_LOOK * Math.PI / 4, 2);
    // So the camera stands to the car's right of straight behind, and the car's left side is turned toward the travel.
    expect(out.x).toBeGreaterThan(0.5);
    // A car that grips is followed from straight behind.
    expect(settle(newChase(), carAt(0, 0, 0, 1, 8), { yaw: 0, pitch: 0.14 }, 8).out.yaw).toBeCloseTo(0, 3);
  });

  it("goes to the nose of a car that backs for a while, looking the way it goes, and comes back when it goes forward", () => {
    const c = newChase();
    const look = { yaw: 0, pitch: 0.14 };
    // Still behind after 2.5 s at rest (the mouse's 2 s are up), and after a short backing.
    expect(settle(c, carAt(0, 0, 0, 1, 0), look, 2.5).out.z).toBeLessThan(-2);
    expect(settle(c, carAt(0, 0, 0, 1, -3), look, REVERSE_AFTER - 0.2).out.z).toBeLessThan(-2);
    // Backing on: the camera comes round to the car's nose and looks back along it.
    const turned = settle(c, carAt(0, 0, 0, 1, -3), look, 5).out;
    expect(turned.z).toBeGreaterThan(2);
    expect(Math.cos(turned.yaw)).toBeLessThan(-0.95);
    // Going forward again: behind again.
    const back = settle(c, carAt(0, 0, 0, 1, 4), look, 5).out;
    expect(back.z).toBeLessThan(-2);
    expect(Math.cos(back.yaw)).toBeGreaterThan(0.95);
  });

  it("stays at the nose for a moment after the backing stops, so a car worked back and forth does not swing the view", () => {
    const c = newChase();
    const look = { yaw: 0, pitch: 0.14 };
    settle(c, carAt(0, 0, 0, 1, -3), look, 6);
    expect(settle(c, carAt(0, 0, 0, 1, 0), look, 0.4).out.z).toBeGreaterThan(2);
    expect(settle(c, carAt(0, 0, 0, 1, 0), look, 5).out.z).toBeLessThan(-2);
  });

  it("looks behind at once while the key is held, and ahead again at once when it is let go", () => {
    const c = newChase();
    const car = carAt(0, 0, 0, 1, 6);
    settle(c, car, { yaw: 0, pitch: 0.14 }, 6);
    const out = pose();
    stepChase(c, car, { yaw: 0, pitch: 0.14, behind: true }, 1, 1 / 60, open, flat, pose(), out);
    expect(out.z).toBeGreaterThan(2);
    expect(Math.cos(out.yaw)).toBeLessThan(-0.95);
    stepChase(c, car, { yaw: 0, pitch: 0.14, behind: false }, 1, 1 / 60, open, flat, pose(), out);
    expect(out.z).toBeLessThan(-2);
    expect(Math.cos(out.yaw)).toBeGreaterThan(0.95);
  });

  it("follows a car on round through the opposite of the mouse's yaw, never swinging back the long way", () => {
    const c = newChase();
    const out = pose();
    const look = { yaw: 0, pitch: 0.14 };
    settle(c, carAt(0, 0, 0, 1, 5), look, 4);
    // The car turns two full circles at 1 rad/s: the camera's yaw stays within its lag of the car's all the way.
    for (let i = 0; i < 60 * 4 * Math.PI; i++) {
      const a = i / 60;
      stepChase(c, carAt(0, 0, Math.sin(a), Math.cos(a), 5), look, 1, 1 / 60, open, flat, pose(), out);
      const off = Math.atan2(Math.sin(out.yaw - a), Math.cos(out.yaw - a));
      expect(Math.abs(off)).toBeLessThan(0.6);
    }
  });

  it("shakes the view when the car is stopped short, for about half a second, and not when it brakes", () => {
    const c = newChase();
    const out = pose();
    const look = { yaw: 0, pitch: 0.14 };
    settle(c, carAt(0, 0, 0, 1, 9), look, 4);
    // The hardest braking the car has (the brake, the handbrake and a slide together stay under 22 m/s²) shakes nothing.
    for (let v = 9; v > 3; v -= 20 / 60) {
      stepChase(c, carAt(0, 0, 0, 1, v), look, 1, 1 / 60, open, flat, pose(), out);
      expect(out.roll).toBe(0);
    }
    // 9 m/s lost in a frame: a wall.
    settle(c, carAt(0, 0, 0, 1, 9), look, 1);
    let most = 0;
    for (let i = 0; i < 20; i++) {
      stepChase(c, carAt(0, 0, 0, 1, 0), look, 1, 1 / 60, open, flat, pose(), out);
      most = Math.max(most, Math.abs(out.roll));
    }
    expect(most).toBeGreaterThan(0.005);
    expect(most).toBeLessThanOrEqual(0.022);
    settle(c, carAt(0, 0, 0, 1, 0), look, 1);
    stepChase(c, carAt(0, 0, 0, 1, 0), look, 1, 1 / 60, open, flat, pose(), out);
    expect(out.roll).toBe(0);
    expect(c.hit).toBe(0);
  });

  it("leaves roll 0 and every number finite for a frame time of 0, of 2 s, and of NaN", () => {
    for (const dt of [0, 2, -1, NaN, Infinity]) {
      const c = newChase();
      const out = pose();
      const fov = stepChase(c, carAt(1, 2, 0.6, 0.8, 12), { yaw: 1, pitch: 0.2 }, 1, dt, open, flat, pose(), out);
      for (const v of [out.x, out.y, out.z, out.yaw, out.pitch, fov, c.tx, c.yawBias, c.pitchBias, c.idle, c.fast, c.backing, c.hit, c.clock, c.ground]) expect(Number.isFinite(v), `dt ${dt}`).toBe(true);
      expect(out.roll).toBe(0);
    }
  });

  it("writes no NaN for a heading of zero length or a camera on the aim point", () => {
    const out = pose();
    stepChase(newChase(), carAt(0, 0, 0, 1), { yaw: 0.3, pitch: 0.1 }, 1, 1 / 60, open, flat, pose(), out);
    const dead = newCarPose();
    Object.assign(dead, { x: 2, y: 0, z: 2, hx: 0, hz: 0 });
    const c = newChase();
    stepChase(c, dead, { yaw: 0.3, pitch: 0.1 }, 1, 1 / 60, open, flat, pose(), out);
    for (let i = 0; i < 200; i++) stepChase(c, dead, { yaw: 0.3, pitch: 0.1 }, 1, 1 / 60, open, flat, pose(), out);
    for (const v of [out.x, out.y, out.z, out.yaw, out.pitch]) expect(Number.isFinite(v)).toBe(true);
    // Heading unknown: the camera keeps the mouse's own yaw.
    expect(out.yaw).toBeCloseTo(0.3, 1);
  });

  it("follows the car with a lag, and snaps to it where the car jumps by more than a few metres", () => {
    const c = newChase();
    const out = pose();
    stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    stepChase(c, carAt(1, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect(c.tx).toBeGreaterThan(0);
    expect(c.tx).toBeLessThan(0.5);
    stepChase(c, carAt(900, -400, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect(c.tx).toBe(900);
    expect(c.tz).toBe(-400);
    expect(Math.hypot(out.x - 900, out.z + 400)).toBeLessThan(10);
  });

  it("starts from the car when the chase is new, and again once started is cleared", () => {
    const c = newChase();
    const out = pose();
    stepChase(c, carAt(50, 60, 0, 1), { yaw: 0, pitch: 0 }, 0.5, 1 / 60, open, flat, pose(), out);
    expect([c.tx, c.tz, c.started]).toEqual([50, 60, true]);
    c.started = false;
    stepChase(c, carAt(51, 61, 0, 1), { yaw: 0, pitch: 0 }, 0.5, 1 / 60, open, flat, pose(), out);
    expect([c.tx, c.tz]).toEqual([51, 61]);
  });

  it("adds no field to the chase record as it steps", () => {
    const c = newChase();
    const keys = Object.keys(c).sort();
    stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), pose());
    expect(Object.keys(c).sort()).toEqual(keys);
  });
});

describe("how far into the seat the camera is", () => {
  it("maps the ride's phase and ticks (counting down) to the target", () => {
    expect(seatTarget(FOOT, 0)).toBe(0);
    expect(seatTarget(SEATED, 0)).toBe(1);
    expect(seatTarget(ENTERING, ENTER_TICKS)).toBe(0);
    expect(seatTarget(ENTERING, 1)).toBeCloseTo(1 - 1 / ENTER_TICKS, 9);
    expect(seatTarget(ENTERING, 0)).toBe(1);
    expect(seatTarget(LEAVING, LEAVE_TICKS)).toBe(1);
    expect(seatTarget(LEAVING, 1)).toBeCloseTo(1 / LEAVE_TICKS, 9);
    expect(seatTarget(LEAVING, 0)).toBe(0);
    let last = -1;
    for (let t = ENTER_TICKS; t >= 0; t--) { const v = seatTarget(ENTERING, t); expect(v).toBeGreaterThan(last); last = v; }
    last = 2;
    for (let t = LEAVE_TICKS; t >= 0; t--) { const v = seatTarget(LEAVING, t); expect(v).toBeLessThan(last); last = v; }
  });

  it("follows plain entering and leaving exactly, from exactly 0 to exactly 1 and back", () => {
    let shown = 0;
    for (let t = ENTER_TICKS; t >= 0; t--) {
      shown = seatStep(shown, seatTarget(ENTERING, t), 1 / 60);
      expect(shown).toBe(seatTarget(ENTERING, t));
    }
    shown = seatStep(shown, seatTarget(SEATED, 0), 1 / 60);
    expect(shown).toBe(1);
    for (let t = LEAVE_TICKS; t >= 0; t--) {
      shown = seatStep(shown, seatTarget(LEAVING, t), 1 / 60);
      expect(shown).toBe(seatTarget(LEAVING, t));
    }
    expect(shown).toBe(0);
  });

  it("eases back out when a leave is refused: no frame moves it far, and it arrives at 1", () => {
    let shown = 1;
    for (let t = LEAVE_TICKS; t >= 1; t--) shown = seatStep(shown, seatTarget(LEAVING, t), 1 / 60);
    expect(shown).toBeCloseTo(1 / LEAVE_TICKS, 9);
    let frames = 0;
    while (shown < 1 && frames < 100) {
      const next = seatStep(shown, seatTarget(SEATED, 0), 1 / 60);
      expect(next - shown).toBeLessThanOrEqual(SEAT_RATE / 60 + 1e-12);
      shown = next;
      frames++;
    }
    expect(shown).toBe(1);
    expect(frames).toBeGreaterThan(10);
  });

  it("lands on the target after a long frame, without passing it", () => {
    expect(seatStep(0, 1, 2)).toBe(1);
    expect(seatStep(1, 0, 2)).toBe(0);
    expect(seatStep(0.5, 0.5, 2)).toBe(0.5);
    expect(seatStep(0.3, 1, 0)).toBe(0.3);
    expect(seatStep(0.3, 1, NaN)).toBe(0.3);
  });
});

describe("what stops the camera besides walls", () => {
  // One box at (10, 10) turned to face +x: 2.4 long and 1 across (half 1.2 and 0.5), as a parked pickup's; one pole 0.1 across beside it.
  const rects = new Float64Array([10, 10, 1, 0, 1.2, 0.5, 20, 10, 1, 0, 0.05, 0.05]);
  const grid = { x0: 0, z0: 0, cols: 2, rows: 2, start: Int32Array.from([0, 1, 2, 2, 2]), list: Int32Array.from([0, 1]), rects };
  const over = 0 + PROP_TOP;

  it("blocks a sample inside a parked vehicle's box and not one beside it", () => {
    expect(boxBlocks(grid, 10.5, 1, 10.2, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(true);
    expect(boxBlocks(grid, 10, 1, 11.0, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(false);
    expect(boxBlocks(grid, 12, 1, 10, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(false);
  });

  it("turns the box: along its axis it is long, across it short", () => {
    expect(inBox(rects, 0, 11.1, 10, 0)).toBe(true);
    expect(inBox(rects, 0, 10, 10.6, 0)).toBe(false);
    const turned = new Float64Array([10, 10, 0, 1, 1.2, 0.5]);
    expect(inBox(turned, 0, 10, 11.1, 0)).toBe(true);
    expect(inBox(turned, 0, 11.1, 10, 0)).toBe(false);
  });

  it("lets a sample above the vehicle's top through", () => {
    expect(boxBlocks(grid, 10, PROP_TOP + 0.01, 10, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(false);
    expect(boxBlocks(grid, 10, CHASE_UP, 10, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(true);
    // The resting camera, 1.95 m over a car, with the ground 0.5 m lower there (a street climbing 15 percent), is well inside the column.
    expect(boxBlocks(grid, 10, CHASE_UP, 10, PROP_THIN_HALF, -0.5 + PROP_TOP, BOX_MARGIN)).toBe(true);
    expect(PROP_TOP - CHASE_UP - 0.5).toBeGreaterThanOrEqual(0.5);
  });

  it("lets the camera through a thin prop, a pole or a post, a smaller half-extent under 0.3 m", () => {
    expect(boxBlocks(grid, 20, 1, 10, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(false);
    // The same box counts for a building (thin 0).
    expect(boxBlocks(grid, 20, 1, 10, 0, Infinity, BOX_MARGIN)).toBe(true);
  });

  it("answers false outside the grid", () => {
    expect(boxBlocks(grid, -50, 1, 10, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(false);
    expect(boxBlocks(grid, 10, 1, 500, PROP_THIN_HALF, over, BOX_MARGIN)).toBe(false);
  });

  it("blocks inside another car's footprint up to its roof and not above it, and never the car it follows", () => {
    const cars = [{ id: 1, x: 0, y: 0, z: 0, hx: 0, hz: 1 }, { id: 2, x: 30, y: 2, z: 5, hx: 1, hz: 0 }];
    expect(carBlocks(cars, 1, 30 + 2, 2.5, 5)).toBe(true);
    expect(carBlocks(cars, 1, 30 + 3, 2.5, 5)).toBe(false);
    expect(carBlocks(cars, 1, 30, 2 + 1.4 + 0.3, 5)).toBe(false);
    expect(carBlocks(cars, 1, 30, 2.5, 5 + 1.2)).toBe(false);
    expect(carBlocks(cars, 1, 0, 0.5, 0)).toBe(false);
    expect(carBlocks(cars, 2, 0, 0.5, 0)).toBe(true);
  });

  it("pulls the chase in before a vehicle, and reports how far it stands", () => {
    const car = carAt(0, 0, 0, 1);
    const c = newChase();
    const truck = (x: number, y: number, z: number): boolean => boxBlocks({ ...grid, rects: new Float64Array([0, -3, 1, 0, 1.2, 0.5]), x0: -16, z0: -16, cols: 2, rows: 2, start: Int32Array.from([0, 0, 1, 1, 1]), list: Int32Array.from([0]) }, x, y, z, PROP_THIN_HALF, PROP_TOP, BOX_MARGIN);
    const { out } = settle(c, car, { yaw: 0, pitch: 0 }, 10, pose(), truck);
    expect(c.back).toBeLessThan(CHASE_BACK - 1);
    expect(dist(out, 0, CHASE_AIM, 0)).toBeCloseTo(c.back, 3);
    expect(settle(newChase(), car, { yaw: 0, pitch: 0 }, 10).out).toBeDefined();
    const clear = newChase();
    settle(clear, car, { yaw: 0, pitch: 0 }, 1);
    expect(clear.back).toBe(CHASE_BACK);
  });
});

describe("the pulled-in distance", () => {
  
  it("half-extent line: a 0.42 m pole passes, a 0.7 m bin blocks", () => {
    const mk = (half: number): Parameters<typeof boxBlocks>[0] => ({ x0: 0, z0: 0, cols: 1, rows: 1, start: Int32Array.from([0, 1]), list: Int32Array.from([0]), rects: new Float64Array([5, 5, 1, 0, half, half]) });
    expect(boxBlocks(mk(0.21), 5, 1, 5, PROP_THIN_HALF, 4, BOX_MARGIN)).toBe(false);
    expect(boxBlocks(mk(0.35), 5, 1, 5, PROP_THIN_HALF, 4, BOX_MARGIN)).toBe(true);
    expect(boxBlocks(mk(0.29), 5, 1, 5, PROP_THIN_HALF, 4, BOX_MARGIN)).toBe(false);
    expect(boxBlocks(mk(0.31), 5, 1, 5, PROP_THIN_HALF, 4, BOX_MARGIN)).toBe(true);
  });

  it("goes in by the swept distance at once, refined finer than the 0.5 m samples, and out at the release rate", () => {
    // A wall across the line at z = -2.3: the swept distance is within 0.04 m of 2.3 - 0.3 (five halvings of 0.5 m).
    const c = newChase();
    const car = carAt(0, 0, 0, 1);
    const out = pose();
    const wall = (_x: number, _y: number, z: number): boolean => z < -2.3;
    stepChase(c, car, { yaw: 0, pitch: 0 }, 1, 1 / 60, wall, flat, pose(), out);
    expect(c.back).toBeLessThan(2.1);
    expect(c.back).toBeGreaterThan(1.9);
    const taken = c.back;
    stepChase(c, car, { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect(c.back - taken).toBeCloseTo(CHASE_RELEASE / 60, 9);
  });

  it("backing toward a box: goes in by small steps as it comes into the line, never longer than the swept distance, out no faster than the release, full again after", () => {
    // The car reverses along +z (heading -z, so the camera is on its +z side) toward a box at z 30 to 35 and through it.
    const c = newChase();
    const out = pose();
    const look = { yaw: Math.PI, pitch: 0.14 };
    const inBox = (x: number, _y: number, z: number): boolean => Math.abs(x) < 0.5 && z > 30 && z < 35;
    let last = CHASE_BACK;
    let fastestIn = 0;
    let slowestOut = 0;
    let sawPulled = false;
    for (let f = 0; f < 700; f++) {
      const car = carAt(0, f * 0.1, 0, -1);
      stepChase(c, car, look, 1, 1 / 60, inBox, flat, pose(), out);
      const exact = Math.max(CHASE_MIN, (30 - c.tz) / Math.cos(0.14) - 0.3);
      if (c.tz < 30 && exact + 0.3 <= CHASE_BACK - 0.05) expect(c.back).toBeLessThanOrEqual(exact + 0.04);
      expect(c.back).toBeLessThanOrEqual(CHASE_BACK);
      expect(c.back - last).toBeLessThanOrEqual(CHASE_RELEASE / 60 + 1e-9);
      if (c.tz < 28) fastestIn = Math.min(fastestIn, c.back - last);
      slowestOut = Math.max(slowestOut, c.back - last);
      if (c.back < CHASE_BACK - 0.1) sawPulled = true;
      last = c.back;
    }
    expect(sawPulled).toBe(true);
    // The box enters the line at 0.1 m a frame; the first frame it is met the camera goes in by the 0.3 m it stops short and the 0.1 m it moved, and
    // after that by 0.1 a frame: not a jump of three metres.
    expect(fastestIn).toBeGreaterThan(-0.45);
    expect(slowestOut).toBeGreaterThan(0);
    expect(last).toBe(CHASE_BACK);
  });

  it("does not pump between two far values when a box is in the line on alternate frames", () => {
    const c = newChase();
    const out = pose();
    const seen: number[] = [];
    for (let f = 0; f < 120; f++) {
      const on = f % 2 === 0;
      stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, (_x, _y, z) => on && z < -2.3, flat, pose(), out);
      if (f > 2) seen.push(c.back);
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(0.2);
  });

  it("is finite and sane for dt 0 and 2 s", () => {
    for (const dt of [0, 2]) {
      const c = newChase();
      const out = pose();
      const wall = (_x: number, _y: number, z: number): boolean => z < -2.3;
      stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, dt, wall, flat, pose(), out);
      stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, dt, open, flat, pose(), out);
      expect(Number.isFinite(c.back)).toBe(true);
      expect(c.back).toBeGreaterThanOrEqual(CHASE_MIN);
      expect(c.back).toBeLessThanOrEqual(CHASE_BACK);
      expect(dt === 0 ? c.back < 2.1 : c.back === CHASE_BACK).toBe(true);
    }
  });

  it("starts at the full distance and again after the chase is started over or the car jumps", () => {
    const c = newChase();
    expect(c.back).toBe(CHASE_BACK);
    const out = pose();
    stepChase(c, carAt(0, 0, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, (_x, _y, z) => z < -2.3, flat, pose(), out);
    expect(c.back).toBeLessThan(2.1);
    stepChase(c, carAt(500, 500, 0, 1), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect(c.back).toBe(CHASE_BACK);
  });
});

describe("the chase camera behind a car at its fastest", () => {
  /** A car heading +z at `speed`, drawn at `fps` for `seconds`: the chase after each frame, with the car's z. */
  function chased(speed: number, fps: number, seconds: number, each: (c: Chase, z: number, i: number) => void): Chase {
    const c = newChase();
    const out = pose();
    const dt = 1 / fps;
    let z = 0;
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      z += speed * dt;
      stepChase(c, carAt(0, z, 0, 1, speed), { yaw: 0, pitch: 0 }, 1, dt, open, flat, pose(), out);
      each(c, z, i);
    }
    return c;
  }

  it("trails the car by its own lag at 26, 30 and 36 m/s, at 60, 52, 30 and 12 frames a second, and never takes that lag for a jump", () => {
    for (const speed of [26, 30, 36]) {
      for (const fps of [60, 52, 30, 12]) {
        const dt = 1 / fps;
        let fast = 0;
        let trail = 0;
        const c = chased(speed, fps, 6, (ch, z, i) => {
          const label = `${speed} m/s at ${fps} fps, frame ${i}`;
          // The followed point is behind the car and never returns to it; the speed's share only rises.
          if (i > 0) expect(z - ch.tz, label).toBeGreaterThan(trail - 1e-9);
          expect(ch.fast, label).toBeGreaterThanOrEqual(fast);
          trail = z - ch.tz;
          fast = ch.fast;
        });
        // Where it settles: each frame the car goes speed * dt and the point closes a share k of what is between them.
        const k = 1 - Math.exp(-CHASE_LAG * dt);
        expect(trail, `${speed} m/s at ${fps} fps`).toBeCloseTo((speed * dt * (1 - k)) / k, 6);
        expect(c.fast, `${speed} m/s at ${fps} fps`).toBeGreaterThan(0.99 * Math.min(1, speed / CHASE_FAST));
        expect(c.back, `${speed} m/s at ${fps} fps`).toBeGreaterThan(CHASE_BACK + 0.99 * CHASE_PULL * Math.min(1, speed / CHASE_FAST));
      }
    }
  });

  it("trails further than the engine's teleport distance at 36 m/s and still follows", () => {
    const c = chased(36, 60, 6, () => undefined);
    const out = pose();
    stepChase(c, carAt(0, 36 * 6 + 0.6, 0, 1, 36), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect(36 * 6 + 0.6 - c.tz).toBeGreaterThan(3);
    expect(c.fast).toBeGreaterThan(0.99);
  });

  it("still starts over at a car put somewhere while it goes 30 m/s", () => {
    const c = chased(30, 60, 3, () => undefined);
    expect(c.fast).toBeGreaterThan(0.9);
    const out = pose();
    stepChase(c, carAt(40, 30 * 3 + 0.5 + 50, 0, 1, 30), { yaw: 0, pitch: 0 }, 1, 1 / 60, open, flat, pose(), out);
    expect([c.tx, c.tz]).toEqual([40, 30 * 3 + 0.5 + 50]);
    // Started over: the speed's share is one frame's worth from nothing, and the camera a hair past its distance at rest.
    expect(c.fast).toBeLessThan(0.05);
    expect(c.back).toBeLessThan(CHASE_BACK + 0.05);
  });

  it("does not start over for a long frame at speed: a tenth of a second at 30 m/s is three metres driven, not a jump", () => {
    const c = chased(30, 60, 3, () => undefined);
    const fast = c.fast;
    const out = pose();
    stepChase(c, carAt(0, 30 * 3 + 30 * 0.12, 0, 1, 30), { yaw: 0, pitch: 0 }, 1, 0.12, open, flat, pose(), out);
    expect(c.fast).toBeGreaterThanOrEqual(fast);
    expect(c.tz).toBeLessThan(30 * 3 + 30 * 0.12);
  });
});
