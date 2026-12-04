/**
 * A scene's hand on the view: the script's shot for the script's time, the keys put away while it is set, the cinematic view's own cuts
 * silent, the cameras settled at the scene's first frame (the car goes from rest to its speed in one tick), and the ordinary view eased in.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { newChase, settleChase, stepChase } from "../../src/game/car/chaseCamera.js";
import { newCarPose, type CarPose } from "../../src/game/car/carPose.js";
import { HIGH, NO_SHOT, ROADSIDE, TAIL, WHEEL, blendPose, newCine, stepCine, stepScripted } from "../../src/game/car/cineCamera.js";
import { BEHIND_KEY, CHASE_EASE_S, CINE_KEY, VIEW_SCRIPT, VIEW_SEEN, createViewKeys, type KeyPress, type KeyTarget, type ScriptShot } from "../../src/game/car/viewKeys.js";

const SCRIPT: readonly ScriptShot[] = [{ at: 0, shot: HIGH }, { at: 2, shot: ROADSIDE }, { at: 8, shot: WHEEL }, { at: 12, shot: HIGH }, { at: 20, shot: "chase" }];
const DT_SEEK = 1 / 60;
const SPEED = 22;

afterEach(() => {
  VIEW_SCRIPT.set(null);
  VIEW_SCRIPT.pause(false);
  VIEW_SEEN.cine = false;
});

function keyboard(): KeyTarget & { fire(type: string, event?: KeyPress): void } {
  const listeners = new Map<string, ((event: KeyPress) => void)[]>();
  return {
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== listener));
    },
    fire(type, event = {}) {
      for (const l of listeners.get(type) ?? []) l(event);
    },
  };
}

/** The script's clock run to `t` seconds, and what is read there. */
function at(t: number): { shot: number | string; from: number; ease: number } {
  VIEW_SCRIPT.set(SCRIPT, SPEED);
  VIEW_SCRIPT.step(t);
  const r = VIEW_SCRIPT.read();
  expect(r).not.toBeNull();
  return { ...r! };
}

describe("a script on the view", () => {
  it("shows the script's shot at each time, cutting only at the script's times", () => {
    expect(at(0).shot).toBe(HIGH);
    expect(at(1.99).shot).toBe(HIGH);
    expect(at(2).shot).toBe(ROADSIDE);
    expect(at(7.99).shot).toBe(ROADSIDE);
    expect(at(8).shot).toBe(WHEEL);
    expect(at(12.5).shot).toBe(HIGH);
    expect(at(25).shot).toBe("chase");
    VIEW_SCRIPT.set(SCRIPT);
    VIEW_SCRIPT.step(1);
    VIEW_SCRIPT.step(0.5);
    VIEW_SCRIPT.step(-3);
    expect(VIEW_SCRIPT.read()?.shot).toBe(HIGH);
    VIEW_SCRIPT.step(0.5);
    expect(VIEW_SCRIPT.read()?.shot).toBe(ROADSIDE);
  });

  it("eases the ordinary view in over a second from the shot before it", () => {
    expect(at(20)).toMatchObject({ shot: "chase", from: HIGH, ease: 0 });
    expect(at(20 + CHASE_EASE_S / 2).ease).toBeCloseTo(0.5, 9);
    expect(at(20 + CHASE_EASE_S).ease).toBe(1);
    expect(at(30).ease).toBe(1);
  });

  it("is a view the keys cannot change, and gives the keys back at once", () => {
    const k = keyboard();
    const keys = createViewKeys(k, () => true);
    expect(keys.cine()).toBe(false);
    VIEW_SCRIPT.set(SCRIPT, SPEED);
    expect(VIEW_SCRIPT.active()).toBe(true);
    expect(keys.cine()).toBe(true);
    k.fire("keydown", { code: CINE_KEY });
    expect(keys.cine()).toBe(true);
    expect(VIEW_SCRIPT.read()?.shot).toBe(HIGH);
    k.fire("keydown", { code: BEHIND_KEY });
    expect(keys.behind()).toBe(false);
    k.fire("keyup", { code: BEHIND_KEY });
    VIEW_SCRIPT.step(40);
    expect(keys.cine()).toBe(false); // the ordinary view, once it has come in
    k.fire("keydown", { code: CINE_KEY });
    expect(keys.cine()).toBe(false);

    VIEW_SCRIPT.set(null);
    expect(VIEW_SCRIPT.active()).toBe(false);
    expect(VIEW_SCRIPT.read()).toBeNull();
    expect(keys.cine()).toBe(false);
    k.fire("keydown", { code: BEHIND_KEY });
    expect(keys.behind()).toBe(true);
    k.fire("keyup", { code: BEHIND_KEY });
    k.fire("keydown", { code: CINE_KEY });
    expect(keys.cine()).toBe(true);
    k.fire("keyup", { code: CINE_KEY });
    k.fire("keydown", { code: CINE_KEY });
    expect(keys.cine()).toBe(false);
  });

  it("does not bring back a view a key had on before the script", () => {
    const k = keyboard();
    const keys = createViewKeys(k, () => true);
    k.fire("keydown", { code: CINE_KEY });
    expect(keys.cine()).toBe(true);
    VIEW_SCRIPT.set(SCRIPT);
    keys.cine();
    VIEW_SCRIPT.set(null);
    expect(keys.cine()).toBe(false);
    expect(VIEW_SEEN.cine).toBe(false);
  });

  it("holds the script's time while paused", () => {
    VIEW_SCRIPT.set(SCRIPT);
    VIEW_SCRIPT.step(1.9);
    VIEW_SCRIPT.pause(true);
    VIEW_SCRIPT.step(5);
    expect(VIEW_SCRIPT.read()?.shot).toBe(HIGH);
    VIEW_SCRIPT.pause(false);
    VIEW_SCRIPT.step(0.2);
    expect(VIEW_SCRIPT.read()?.shot).toBe(ROADSIDE);
  });

  it("hands the settling speed over once, and none where none was given", () => {
    VIEW_SCRIPT.set(SCRIPT, SPEED);
    expect(VIEW_SCRIPT.takeSettle()).toBe(SPEED);
    expect(VIEW_SCRIPT.takeSettle()).toBe(0);
    VIEW_SCRIPT.set(SCRIPT);
    expect(VIEW_SCRIPT.takeSettle()).toBe(0);
  });
});

const flat = (): number => 0;
const open = (): boolean => false;
const pose = (): CameraPose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
function carAt(z: number, speed: number): CarPose {
  return Object.assign(newCarPose(), { id: 1, x: 0, y: 0, z, hx: 0, hz: 1, speed, slip: 0 });
}
const spread = (d: number[]): number => (Math.max(...d) - Math.min(...d)) / (d.reduce((a, b) => a + b, 0) / d.length);

describe("the cinematic view held by a scene", () => {
  it("keeps the shot it is given through its own timers, a stopped car and a lost sight of the car", () => {
    const c = newCine();
    c.forced = ROADSIDE;
    const out = pose();
    const seen = new Set<number>();
    let z = 0;
    for (let i = 0; i < 60 * 40; i++) {
      // Everything is in the way from 10 s on, and the car stands from 20 s on, and has gone 800 m by then.
      z += i < 60 * 20 ? SPEED / 60 : 0;
      stepCine(c, carAt(z, i < 60 * 20 ? SPEED : 0), 1 / 60, i < 60 * 10 ? open : () => true, flat, out);
      seen.add(c.shot);
    }
    expect([...seen]).toEqual([ROADSIDE]);
    expect(c.cuts).toBe(1);
  });

  it("cuts when the scene changes the shot, and takes a shot that finds no place at its first place all the same", () => {
    const c = newCine();
    const out = pose();
    c.forced = WHEEL;
    stepCine(c, carAt(0, SPEED), 1 / 60, () => true, flat, out);
    expect(c.shot).toBe(WHEEL);
    c.forced = ROADSIDE;
    stepCine(c, carAt(1, SPEED), 1 / 60, () => true, flat, out);
    expect(c.shot).toBe(ROADSIDE);
    expect(Number.isFinite(out.x + out.y + out.z + out.yaw + out.pitch)).toBe(true);
    expect(c.cuts).toBe(2);
    c.forced = NO_SHOT;
    stepCine(c, carAt(2, SPEED), 1 / 60, () => true, flat, out);
    expect(c.shot).not.toBe(NO_SHOT);
  });

  it("is the ordinary round when no scene holds it (the V key's own round is unchanged)", () => {
    const c = newCine();
    expect(c.forced).toBe(NO_SHOT);
    expect(c.assume).toBe(0);
    const out = pose();
    const seen = new Set<number>();
    let z = 0;
    for (let i = 0; i < 60 * 30; i++) {
      z += 10 / 60;
      stepCine(c, carAt(z, 10), 1 / 60, open, flat, out);
      seen.add(c.shot);
    }
    expect(seen.size).toBeGreaterThan(2);
    expect(seen.has(TAIL)).toBe(false);
  });
});

describe("the first frames, with the car put at its speed as the scene begins", () => {
  const RATES = [30, 60, 120];

  /** The camera's distance to the car over the first second, the car at its speed from the first frame, the first frame a frame of no time or not. */
  function highDistances(rate: number, settled: boolean, firstFrameIsStill: boolean): number[] {
    const dt = 1 / rate;
    const c = newCine();
    c.forced = HIGH;
    c.assume = settled ? SPEED : 0;
    const out = pose();
    const d: number[] = [];
    let z = 0;
    for (let i = 0; i < rate; i++) {
      const first = i === 0 && firstFrameIsStill;
      if (!first) z += SPEED * dt;
      // The car's speed as the first frame draws it may still be the rest the tick before the roll left.
      stepCine(c, carAt(z, i === 0 ? 0 : SPEED), first ? 0 : dt, open, flat, out);
      d.push(Math.hypot(out.x, out.y - 0.9, out.z - z));
    }
    return d;
  }

  function chaseDistances(rate: number, settled: boolean, firstFrameIsStill: boolean): number[] {
    const dt = 1 / rate;
    const c = newChase();
    const look = { yaw: 0, pitch: 0.14 };
    const out = pose();
    const eye = pose();
    const d: number[] = [];
    let z = 0;
    for (let i = 0; i < rate; i++) {
      const first = i === 0 && firstFrameIsStill;
      if (!first) z += SPEED * dt;
      const car = carAt(z, i === 0 ? 0 : SPEED);
      if (i === 0 && settled) settleChase(c, car, look, SPEED, first ? 0 : dt);
      stepChase(c, car, look, 1, first ? 0 : dt, open, flat, eye, out);
      d.push(Math.hypot(out.x, out.y, out.z - z));
    }
    return d;
  }

  it.each(RATES)("keeps the high shot's distance to the car within 5 percent at %i frames a second", (rate) => {
    expect(spread(highDistances(rate, true, false))).toBeLessThan(0.05);
    expect(spread(highDistances(rate, true, true))).toBeLessThan(0.05);
  });

  it.each(RATES)("keeps the ordinary view's distance to the car within 5 percent at %i frames a second", (rate) => {
    expect(spread(chaseDistances(rate, true, false))).toBeLessThan(0.05);
    expect(spread(chaseDistances(rate, true, true))).toBeLessThan(0.05);
  });

  it("would not, unsettled (so the rule is measured on something)", () => {
    expect(spread(highDistances(60, false, false))).toBeGreaterThan(0.05);
    expect(spread(chaseDistances(60, false, false))).toBeGreaterThan(0.05);
  });

  it("stands the roadside camera as far ahead as the car's speed asks, from the first frame", () => {
    const c = newCine();
    c.forced = ROADSIDE;
    c.assume = SPEED;
    const out = pose();
    stepCine(c, carAt(0, 0), 0, open, flat, out);
    expect(out.z).toBeGreaterThan(12 + 1.5 * SPEED - 1);
  });
});

describe("the ordinary view coming in", () => {
  it("is the shot's pose at the start and the ordinary view's at the end, by the shorter way round", () => {
    const a: CameraPose = { x: 0, y: 5, z: -20, yaw: 3, pitch: 0.5, roll: 0 };
    const b: CameraPose = { x: 0, y: 2, z: -3, yaw: -3, pitch: 0.1, roll: 0 };
    const out = pose();
    expect(blendPose(a, 0.7, b, 1, 0, out)).toBeCloseTo(0.7, 12);
    expect(out).toEqual(a);
    expect(blendPose(a, 0.7, b, 1, 1, out)).toBeCloseTo(1, 12);
    expect(out.z).toBeCloseTo(-3, 12);
    expect(out.yaw).toBeCloseTo(3 + (2 * Math.PI - 6), 12);
  });

  it("does not jump or swing: the eased view moves by little more than the car does, every frame, and ends on the ordinary view", () => {
    const dt = 1 / 60;
    const car0 = 500;
    const cine = newCine();
    const chase = newChase();
    const look = { yaw: 0, pitch: 0.14 };
    const eye = pose();
    const chasePose = pose();
    const out = pose();
    const scratch = pose();
    const shown = pose();
    settleChase(chase, carAt(car0, SPEED), look, SPEED, dt);
    cine.assume = SPEED;
    let z = car0;
    let last: CameraPose | null = null;
    let biggest = 0;
    let lastYaw = 0;
    let swing = 0;
    for (let i = 0; i < 60 * 4; i++) {
      z += SPEED * dt;
      const car = carAt(z, SPEED);
      const widen = stepChase(chase, car, look, 1, dt, open, flat, eye, chasePose);
      // The scene's script: the high shot for 2 s, then the ordinary view comes in over it for a second.
      const t = i * dt;
      const fov = stepScripted(cine, t < 2 ? HIGH : "chase", HIGH, t < 2 ? 0 : Math.min(1, t - 2), 0, car, dt, open, flat, { ...chasePose }, 1 + widen, scratch, out);
      Object.assign(shown, out);
      if (last !== null) {
        biggest = Math.max(biggest, Math.hypot(shown.x - last.x, shown.y - last.y, shown.z - last.z) - SPEED * dt);
        swing = Math.max(swing, Math.abs(shown.yaw - lastYaw));
      }
      last = { ...shown };
      lastYaw = shown.yaw;
      expect(Number.isFinite(fov + shown.x + shown.yaw)).toBe(true);
    }
    // The shot's place and the ordinary view's are some 23 m apart along the road: crossed in a second, never at more than 1.5 times that pace in a frame.
    expect(biggest).toBeLessThan(0.6);
    expect(swing).toBeLessThan(0.05);
    expect(Math.hypot(shown.x - chasePose.x, shown.y - chasePose.y, shown.z - chasePose.z)).toBeLessThan(1e-9);
  });
});

describe("a script that follows another clock", () => {
  it("seeks to an absolute time, back to an earlier shot too, and reports when the entry changed", () => {
    VIEW_SCRIPT.set(SCRIPT, SPEED);
    VIEW_SCRIPT.step(13);
    expect(VIEW_SCRIPT.read()?.shot).toBe(HIGH);
    expect(VIEW_SCRIPT.takeRewind()).toBe(false);
    VIEW_SCRIPT.seek(10);
    expect(VIEW_SCRIPT.read()?.shot).toBe(WHEEL);
    expect(VIEW_SCRIPT.takeRewind()).toBe(true);
    expect(VIEW_SCRIPT.takeRewind()).toBe(false);
    VIEW_SCRIPT.seek(9.5); // within the shot
    expect(VIEW_SCRIPT.read()?.shot).toBe(WHEEL);
    expect(VIEW_SCRIPT.takeRewind()).toBe(false);
    VIEW_SCRIPT.seek(Number.NaN);
    expect(VIEW_SCRIPT.read()?.shot).toBe(WHEEL);
  });

  it("is not stepped again on the frame it was sought, and goes on by steps after", () => {
    VIEW_SCRIPT.set(SCRIPT, SPEED);
    VIEW_SCRIPT.seek(1.99);
    VIEW_SCRIPT.step(0.5);
    expect(VIEW_SCRIPT.read()?.shot).toBe(HIGH);
    VIEW_SCRIPT.step(0.5);
    expect(VIEW_SCRIPT.read()?.shot).toBe(ROADSIDE);
  });

  /** The shown pictures over `frames` frames of a car at speed, the script's clock moved by `move` each frame. */
  function pictures(frames: number, move: (i: number) => void, each?: (i: number, out: CameraPose, car: CarPose) => void, cuts = 0): CameraPose[] {
    const cine = newCine();
    cine.cuts = cuts;
    cine.assume = SPEED;
    const chase = newChase();
    const look = { yaw: 0, pitch: 0.14 };
    const eye = pose();
    const chasePose = pose();
    const scratch = pose();
    const out = pose();
    const shown: CameraPose[] = [];
    VIEW_SCRIPT.set(SCRIPT, SPEED);
    VIEW_SCRIPT.takeSettle();
    settleChase(chase, carAt(500, SPEED), look, SPEED, DT_SEEK);
    let z = 500;
    for (let i = 0; i < frames; i++) {
      z += SPEED * DT_SEEK;
      const car = carAt(z, SPEED);
      move(i);
      if (VIEW_SCRIPT.takeRewind()) cine.shot = NO_SHOT;
      const r = VIEW_SCRIPT.read()!;
      const widen = stepChase(chase, car, look, 1, DT_SEEK, open, flat, eye, chasePose);
      stepScripted(cine, r.shot, r.from, r.ease, r.span, car, DT_SEEK, open, flat, { ...chasePose }, 1 + widen, scratch, out);
      shown.push({ ...out });
      each?.(i, out, car);
    }
    return shown;
  }

  it("shows the same pictures seeking the step's time every frame as stepping", () => {
    // Whatever the count of cuts so far, which draws each shot's side: the pictures are the same.
    for (const cuts of [0, 1, 2, 3]) {
      const frames = 60 * 22;
      const stepped = pictures(frames, () => VIEW_SCRIPT.step(DT_SEEK), undefined, cuts);
      let clock = 0;
      const sought = pictures(frames, () => {
        clock += DT_SEEK;
        VIEW_SCRIPT.seek(clock);
        VIEW_SCRIPT.step(DT_SEEK); // the frame's own step, which a seek replaces
      }, undefined, cuts);
      expect(sought, `cuts ${cuts}`).toEqual(stepped);
    }
  });

  it("jumps nowhere but at the script's own cuts, seeking every frame through the whole script", () => {
    for (const cuts of [0, 1, 2, 3]) {
      let clock = 0;
      let last: CameraPose | null = null;
      let lastShot: unknown = null;
      const cutFrames: number[] = [];
      let worst = 0;
      pictures(60 * 24, () => {
        clock += DT_SEEK;
        VIEW_SCRIPT.seek(clock);
      }, (i, out) => {
        const r = VIEW_SCRIPT.read()!;
        // A cut is a change to another shot that is not the ordinary view coming in.
        const cut = r.shot !== "chase" && r.shot !== lastShot && lastShot !== null;
        if (cut) cutFrames.push(i);
        if (last !== null && !cut) worst = Math.max(worst, Math.hypot(out.x - last.x, out.y - last.y, out.z - last.z) - SPEED * DT_SEEK);
        last = { ...out };
        lastShot = r.shot === "chase" ? lastShot : r.shot;
      }, cuts);
      expect(cutFrames.length, `cuts ${cuts}`).toBe(3);
      expect(worst, `cuts ${cuts}`).toBeLessThan(0.6);
    }
  });

  it("reports a rewind only when the entry goes down, never at a forward cut", () => {
    VIEW_SCRIPT.set(SCRIPT, SPEED);
    VIEW_SCRIPT.seek(1.9);
    VIEW_SCRIPT.seek(2.0);
    expect(VIEW_SCRIPT.takeRewind()).toBe(false);
    VIEW_SCRIPT.seek(20.5);
    expect(VIEW_SCRIPT.takeRewind()).toBe(false);
    VIEW_SCRIPT.seek(9);
    expect(VIEW_SCRIPT.takeRewind()).toBe(true);
  });

  it("does not jump when sought back 3 s within a shot", () => {
    let t = 0;
    let last: CameraPose | null = null;
    let worst = 0;
    const frames = 60 * 4;
    pictures(frames, (i) => {
      t = i < 120 ? 15 + i * DT_SEEK : t + DT_SEEK;
      if (i === 120) t = 14; // 17 s back to 14 s: the high shot (12 to 20) throughout
      VIEW_SCRIPT.seek(t);
    }, (i, out) => {
      if (last !== null) worst = Math.max(worst, Math.abs(Math.hypot(out.x - last.x, out.y - last.y, out.z - last.z) - SPEED * DT_SEEK));
      last = { ...out };
    });
    expect(worst).toBeLessThan(1e-6);
  });

  it("shows the high shot again across a cut, begun settled: its distance holds within 5 percent after", () => {
    let at = 0;
    const before: number[] = [];
    const after: number[] = [];
    pictures(60 * 4, (i) => {
      at = i < 120 ? 14 + i * DT_SEEK : i === 120 ? 1 : at + DT_SEEK; // the second high shot, then back into the first (0 to 2 s)
      VIEW_SCRIPT.seek(at);
    }, (i, out, car) => {
      const d = Math.hypot(out.x - car.x, out.y - car.y, out.z - car.z);
      if (i >= 60 && i < 120) before.push(d);
      if (i >= 120 && i < 120 + 60) after.push(d);
    });
    const mean = before.reduce((a, b) => a + b, 0) / before.length;
    for (const d of after) expect(Math.abs(d - mean) / mean).toBeLessThan(0.05);
  });

  it("shows the roadside shot again, ahead of the car, when sought back to it", () => {
    let atZ = Infinity;
    let carZ = 0;
    pictures(5, (i) => VIEW_SCRIPT.seek(i === 0 ? 13 : i === 1 ? 5 : 5 + i * DT_SEEK), (i, out, car) => {
      if (i === 2) {
        atZ = out.z;
        carZ = car.z;
      }
    });
    expect(VIEW_SCRIPT.read()?.shot).toBe(ROADSIDE);
    expect(atZ).toBeGreaterThan(carZ + 20);
  });
});
