import { describe, expect, it } from "vitest";
import { aimDirection } from "@csarkosh/engine/sim/view";
import { FOLLOW_EASE, LOOK_PITCH_LIMIT, aimAt, createLookSteer, type LookTarget } from "../../src/game/coldOpen/lookSteer.js";

/**
 * The view turned and held: a turn by the shorter way that starts and stops softly and ends on its target at exactly its seconds, held
 * still through a pause, and a follow that eases after a moving head until it is let go. `aimAt` is checked against the engine's own eye
 * ray, the direction the camera looks along for a yaw and a pitch.
 */

const FRAME = 1 / 60;

/** The smallest signed angle from `a` to `b`, radians. */
const angleTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

const smooth = (u: number): number => u * u * (3 - 2 * u);

/** Every look a turn gives, stepped at `dt` until it hands the view back. */
function turnLooks(from: LookTarget, to: LookTarget, seconds: number, dt: number): LookTarget[] {
  const steer = createLookSteer();
  steer.turn(from, to, seconds);
  const out: LookTarget[] = [];
  for (let i = 0; i < 10_000; i++) {
    const look = steer.step(dt, true);
    if (look === null) break;
    out.push(look);
  }
  return out;
}

describe("aimAt", () => {
  const eye = { x: 3, y: 1.6, z: -2 };
  const points = [
    { x: 3, y: 1.6, z: 10 },
    { x: 13, y: 1.6, z: -2 },
    { x: -4, y: 9.6, z: -9 },
    { x: 8, y: -1, z: 5 },
    { x: 2.5, y: 30, z: -1.5 },
    { x: -20, y: 0, z: 1 },
  ];

  it("gives the yaw and pitch whose eye ray points at the point", () => {
    for (const at of points) {
      const look = aimAt(eye, at);
      const ray = aimDirection(look.yaw, look.pitch);
      const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      expect(ray.x).toBeCloseTo(dx / d, 9);
      expect(ray.y).toBeCloseTo(dy / d, 9);
      expect(ray.z).toBeCloseTo(dz / d, 9);
    }
  });

  it("looks up with a negative pitch, as the camera does, and faces +z at yaw 0", () => {
    expect(aimAt(eye, { x: 3, y: 5, z: 2 }).pitch).toBeLessThan(0);
    expect(aimAt(eye, { x: 3, y: 0, z: 2 }).pitch).toBeGreaterThan(0);
    expect(aimAt(eye, { x: 3, y: 1.6, z: 2 }).yaw).toBe(0);
    expect(aimAt(eye, { x: 9, y: 1.6, z: -2 }).yaw).toBeCloseTo(Math.PI / 2, 12);
  });

  it("keeps the pitch within the engine's limit straight up and down", () => {
    expect(LOOK_PITCH_LIMIT).toBe(Math.PI / 2 - 0.01);
    expect(aimAt(eye, { x: 3, y: 50, z: -2 }).pitch).toBe(-LOOK_PITCH_LIMIT);
    expect(aimAt(eye, { x: 3, y: -50, z: -2 }).pitch).toBe(LOOK_PITCH_LIMIT);
  });
});

describe("turn", () => {
  it("turns by the shorter way", () => {
    const looks = turnLooks({ yaw: 3.0, pitch: 0 }, { yaw: -3.0, pitch: 0 }, 1, FRAME);
    // From 3.0 to -3.0 the short way is 0.28 rad through pi; the long way, 6 rad, would pass through 0.
    for (const look of looks) expect(Math.cos(look.yaw)).toBeLessThan(-0.98);
    expect(looks.length).toBe(60);
    const mid = looks[29]!;
    expect(Math.abs(angleTo(mid.yaw, Math.PI))).toBeLessThan(0.01);
    const back = turnLooks({ yaw: -3.0, pitch: 0 }, { yaw: 3.0, pitch: 0 }, 1, FRAME);
    for (const look of back) expect(Math.cos(look.yaw)).toBeLessThan(-0.98);
  });

  it("starts and stops softly", () => {
    const from = { yaw: 0.4, pitch: 0.1 };
    const to = { yaw: 1.6, pitch: -0.3 };
    const seconds = 1.2;
    const looks = turnLooks(from, to, seconds, FRAME);
    // Each frame on the smoothstep's curve, in yaw and pitch alike.
    looks.forEach((look, i) => {
      const u = Math.min(1, ((i + 1) * FRAME) / seconds);
      expect(look.yaw).toBeCloseTo(from.yaw + (to.yaw - from.yaw) * smooth(u), 9);
      expect(look.pitch).toBeCloseTo(from.pitch + (to.pitch - from.pitch) * smooth(u), 9);
    });
    // Speed near nothing at both ends, and 1.5 times the even pace at the middle.
    const even = (to.yaw - from.yaw) / seconds;
    expect(looks.length).toBe(72);
    const first = (looks[0]!.yaw - from.yaw) / FRAME;
    const last = (looks[71]!.yaw - looks[70]!.yaw) / FRAME;
    expect(first).toBeLessThan(even * 0.05);
    expect(last).toBeLessThan(even * 0.05);
    expect((looks[36]!.yaw - looks[35]!.yaw) / FRAME).toBeCloseTo(even * 1.5, 2);
  });

  it("reaches the target at exactly its seconds", () => {
    const from = { yaw: -1, pitch: 0.2 };
    const to = { yaw: 2, pitch: -0.4 };
    for (const [seconds, dt] of [[0.5, 0.1], [0.5, 0.125], [2, FRAME], [0.9, 0.03]] as const) {
      const steer = createLookSteer();
      steer.turn(from, to, seconds);
      const steps = Math.round(seconds / dt);
      for (let i = 1; i <= steps; i++) {
        const look = steer.step(dt, true);
        expect(look).not.toBeNull();
        if (i < steps) {
          expect(Math.abs(angleTo(look!.yaw, to.yaw))).toBeGreaterThan(1e-6);
          expect(steer.busy()).toBe(true);
        } else {
          expect(angleTo(look!.yaw, to.yaw)).toBeCloseTo(0, 12);
          expect(look!.pitch).toBeCloseTo(to.pitch, 12);
        }
      }
      // The view is the player's from the next frame.
      expect(steer.busy()).toBe(false);
      expect(steer.step(dt, true)).toBeNull();
    }
  });

  it("takes a turn of no time as the target at the next step", () => {
    const steer = createLookSteer();
    steer.turn({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0.2 }, 0);
    expect(steer.busy()).toBe(true);
    expect(steer.step(FRAME, true)).toEqual({ yaw: 1, pitch: 0.2 });
    expect(steer.step(FRAME, true)).toBeNull();
  });

  it("a pause mid-turn resumes the same curve", () => {
    const from = { yaw: 2.5, pitch: 0.3 };
    const to = { yaw: -2.2, pitch: -0.5 };
    const straight = turnLooks(from, to, 1.5, FRAME);
    expect(straight.length).toBe(90);
    const steer = createLookSteer();
    steer.turn(from, to, 1.5);
    const paused: LookTarget[] = [];
    let held: LookTarget | null = null;
    for (let i = 0; paused.length < straight.length; i++) {
      if (i >= 30 && i < 90) {
        // A pause or a hidden tab: frames that are not played, some of them long. The look stays where it was, and the view is not handed back.
        const look = steer.step(i % 7 === 0 ? 3 : FRAME, false);
        expect(look).toEqual(held);
        expect(steer.busy()).toBe(true);
        continue;
      }
      const look = steer.step(FRAME, true);
      expect(look).not.toBeNull();
      paused.push(look!);
      held = look;
    }
    expect(paused).toEqual(straight);
    expect(steer.step(FRAME, true)).toBeNull();
  });

  it("holds the start through a pause before its first played frame", () => {
    const steer = createLookSteer();
    steer.turn({ yaw: 1, pitch: 0 }, { yaw: 2, pitch: 0 }, 1);
    expect(steer.step(FRAME, false)).toEqual({ yaw: 1, pitch: 0 });
  });

  it("mouse movement during a turn is dropped, not banked", () => {
    // The side drops the player's look while the steerer is busy and writes the steered look over it; here, busy holds from the turn's
    // call to its last frame, a pause included, so no frame of the turn is left to the mouse.
    const steer = createLookSteer();
    expect(steer.busy()).toBe(false);
    steer.turn({ yaw: 0, pitch: 0 }, { yaw: 1.2, pitch: -0.2 }, 0.8);
    expect(steer.busy()).toBe(true);
    let frames = 0;
    for (;;) {
      expect(steer.busy()).toBe(true);
      const look = steer.step(FRAME, frames % 10 !== 5);
      expect(look).not.toBeNull();
      frames++;
      if (!steer.busy()) break;
    }
    expect(frames).toBeGreaterThan(48);
    expect(steer.step(FRAME, true)).toBeNull();
  });
});

describe("follow", () => {
  it("follow tracks a moving target each frame and never returns null until release", () => {
    const steer = createLookSteer();
    let t = 0;
    const head = (): LookTarget => ({ yaw: 1 + 0.3 * t, pitch: -0.2 + 0.05 * Math.sin(t) });
    steer.turn({ yaw: 0, pitch: 0 }, head(), 2);
    steer.follow(head);
    const turnEnd = { yaw: 1, pitch: -0.2 };
    let last: LookTarget | null = null;
    for (let i = 0; i < 1200; i++) {
      const playing = i < 600 || i >= 700;
      if (playing) t += FRAME;
      const look = steer.step(FRAME, playing);
      expect(look).not.toBeNull();
      expect(steer.busy()).toBe(true);
      if (i === 119) {
        // The turn runs its course first, to where it was aimed.
        expect(look!.yaw).toBeCloseTo(turnEnd.yaw, 9);
        expect(look!.pitch).toBeCloseTo(turnEnd.pitch, 9);
      }
      if (!playing) expect(look).toEqual(last);
      if (i > 300 && playing) {
        // Behind a target turning at 0.3 rad/s by about its rate times the ease's time constant, never by more than a few hundredths.
        expect(Math.abs(angleTo(look!.yaw, head().yaw))).toBeLessThan(0.3 * FOLLOW_EASE + 0.01);
        expect(Math.abs(look!.pitch - head().pitch)).toBeLessThan(0.02);
      }
      last = look;
    }
    steer.release();
    expect(steer.busy()).toBe(false);
    expect(steer.step(FRAME, true)).toBeNull();
  });

  it("eases toward a target that jumps, with a time constant of 0.12 s", () => {
    expect(FOLLOW_EASE).toBe(0.12);
    const steer = createLookSteer();
    let target = { yaw: 0.5, pitch: 0 };
    steer.follow(() => target);
    // With no look of its own yet, it starts on the target.
    const dt = FOLLOW_EASE / 6;
    expect(steer.step(dt, true)).toEqual(target);
    target = { yaw: 0.9, pitch: -0.1 };
    const one = steer.step(dt, true)!;
    const share = 1 - Math.exp(-dt / FOLLOW_EASE);
    expect(one.yaw).toBeCloseTo(0.5 + 0.4 * share, 12);
    expect(one.pitch).toBeCloseTo(-0.1 * share, 12);
    // After one time constant, about 63 % of the way, not there in a frame; after six, within 1 %.
    let look = one;
    for (let i = 1; i < 6; i++) look = steer.step(dt, true)!;
    expect((look.yaw - 0.5) / 0.4).toBeCloseTo(1 - Math.exp(-1), 6);
    for (let i = 0; i < 30; i++) look = steer.step(dt, true)!;
    expect(Math.abs(look.yaw - 0.9)).toBeLessThan(0.004);
  });

  it("follows across +-pi by the shorter way", () => {
    const steer = createLookSteer();
    let target = { yaw: 3.1, pitch: 0 };
    steer.follow(() => target);
    steer.step(FRAME, true);
    target = { yaw: -3.1, pitch: 0 };
    for (let i = 0; i < 120; i++) {
      const look = steer.step(FRAME, true)!;
      expect(Math.cos(look.yaw)).toBeLessThan(-0.99);
    }
  });

  it("a turn given while following takes the view, and release lets it go", () => {
    const steer = createLookSteer();
    steer.follow(() => ({ yaw: 0, pitch: 0 }));
    steer.step(FRAME, true);
    steer.turn({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0 }, 0.5);
    let look: LookTarget | null = null;
    for (let i = 0; i < 30; i++) look = steer.step(FRAME, true);
    expect(look!.yaw).toBeCloseTo(1, 9);
    expect(steer.step(FRAME, true)).toBeNull();
    steer.turn({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0 }, 0.5);
    steer.step(FRAME, true);
    steer.release();
    expect(steer.busy()).toBe(false);
    expect(steer.step(FRAME, true)).toBeNull();
  });

  it("never locks the view: a turn of no number of seconds, or an endless one, is the target at the next step", () => {
    for (const seconds of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const steer = createLookSteer();
      steer.turn({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0.2 }, seconds);
      expect(steer.step(FRAME, true), String(seconds)).toEqual({ yaw: 1, pitch: 0.2 });
      expect(steer.step(FRAME, true), String(seconds)).toBeNull();
    }
  });

  it("holds the look where a followed target reads no number, and goes on once it does", () => {
    const steer = createLookSteer();
    let at: LookTarget = { yaw: 0.5, pitch: 0.1 };
    steer.turn(at, at, 0);
    steer.follow(() => at);
    expect(steer.step(FRAME, true)).toEqual({ yaw: 0.5, pitch: 0.1 });
    at = { yaw: Number.NaN, pitch: 0.2 };
    for (let i = 0; i < 10; i++) expect(steer.step(FRAME, true)).toEqual({ yaw: 0.5, pitch: 0.1 });
    at = { yaw: 0.6, pitch: 0.1 };
    expect(steer.step(FRAME, true)!.yaw).toBeGreaterThan(0.5);
  });
});
