import { describe, expect, it } from "vitest";
import { restAxes } from "@csarkosh/engine/game/lite/cameraPose";
import { HAND_SCALE, aimAngles, lensWorld, newHandPose, newHandState, stepHand, torchBasis, type HandInput, type HandPose, type HandState } from "../../src/game/hand/handPose.js";
import { newWatchPose, newWatchState, stepWatch, watchQuad } from "../../src/game/hand/watchPose.js";
import { watchMeshBasis } from "../../src/game/hand/watchPose.js";

const input = (speed: number, over: Partial<HandInput> = {}): HandInput => ({ dt: 1 / 60, want: true, hidden: false, speed, sprinting: speed > 6.2, yaw: 0, pitch: 0, clear: 1, aspect: 1.6, ...over });

type Sample = { x: number; y: number; z: number; yaw: number; pitch: number };

/** Runs the hand (or the watch) at a ground speed for `seconds` after a settling time and returns its samples; the beam's yaw and pitch are read off its axis. */
function run(kind: "hand" | "watch", speed: number, seconds: number, over: Partial<HandInput> = {}, settle = 3): { samples: Sample[]; pose: HandPose; state: HandState } {
  const state = kind === "hand" ? newHandState() : newWatchState();
  const pose = kind === "hand" ? newHandPose() : newWatchPose();
  const samples: Sample[] = [];
  const step = kind === "hand" ? stepHand : stepWatch;
  const frames = Math.round((settle + seconds) * 60);
  for (let n = 0; n < frames; n++) {
    step(state, input(speed, over), pose);
    if (n >= settle * 60) samples.push({ x: pose.x, y: pose.y, z: pose.z, yaw: Math.atan2(pose.ax, pose.az), pitch: Math.asin(-pose.ay) });
  }
  return { samples, pose, state };
}
const peak = (a: number[]): number => (Math.max(...a) - Math.min(...a)) / 2;

describe("the arms' motion by speed: continuous from the walk to the sprint", () => {
  it("bobs about twice as high at a sprint as at a walk, in height", () => {
    const walk = peak(run("hand", 3.8, 4).samples.map((s) => s.y));
    const sprint = peak(run("hand", 7.5, 4).samples.map((s) => s.y));
    process.stdout.write(`the torch arm's bob: walk ${(walk * 1000).toFixed(1)} mm, sprint ${(sprint * 1000).toFixed(1)} mm\n`);
    expect(sprint / walk).toBeGreaterThan(1.8);
  });

  it("sways sideways with each stride at a sprint, a good deal more than at a walk, and pumps a little forward and back", () => {
    const walk = run("hand", 3.8, 4).samples;
    const sprint = run("hand", 7.5, 4).samples;
    expect(peak(sprint.map((s) => s.x))).toBeGreaterThan(2.5 * peak(walk.map((s) => s.x)));
    expect(peak(sprint.map((s) => s.z))).toBeGreaterThan(0.015);
    expect(peak(sprint.map((s) => s.z))).toBeGreaterThan(2 * peak(walk.map((s) => s.z)));
  });

  it("grows smoothly with speed: no step between a walk and a sprint", () => {
    let last = 0;
    for (let speed = 3.5; speed <= 8; speed += 0.5) {
      const a = peak(run("hand", speed, 4).samples.map((s) => s.x));
      expect(a).toBeGreaterThanOrEqual(last - 1e-4);
      if (last > 0) expect(a - last).toBeLessThan(0.016);
      last = a;
    }
  });

  it("carries the arms lower at a sprint than at a walk", () => {
    const meanY = (v: Sample[]): number => v.reduce((m, s) => m + s.y, 0) / v.length;
    expect(meanY(run("hand", 7.5, 4).samples)).toBeLessThan(meanY(run("hand", 3.8, 4).samples) - 0.015);
    expect(meanY(run("watch", 7.5, 4).samples)).toBeLessThan(meanY(run("watch", 3.8, 4).samples) - 0.012);
  });

  it("swings the two arms in counter-phase to the stride at a sprint", () => {
    const frames = 240;
    const h = newHandState(), w = newWatchState(), hp = newHandPose(), wp = newWatchPose();
    const hx: number[] = [], wx: number[] = [];
    for (let n = 0; n < frames + 180; n++) {
      stepHand(h, input(7.5), hp);
      stepWatch(w, input(7.5), wp);
      if (n >= 180) { hx.push(hp.x); wx.push(wp.x); }
    }
    const mean = (a: number[]): number => a.reduce((m, v) => m + v, 0) / a.length;
    const mh = mean(hx), mw = mean(wx);
    let cov = 0;
    for (let n = 0; n < frames; n++) cov += (hx[n]! - mh) * (wx[n]! - mw);
    expect(cov).toBeLessThan(0);
  });

  it("keeps the watch's map readable at a walk: the lit screen moves under 2 percent of the height a stride", () => {
    const state = newWatchState(), pose = newWatchPose();
    const lb = new Float64Array(9), unit = new Float64Array(9), quad = new Float32Array(8);
    const ys: number[] = [], xs: number[] = [];
    for (let n = 0; n < 600; n++) {
      stepWatch(state, input(3.8), pose);
      if (n < 180) continue;
      watchMeshBasis(unit, lb);
      watchQuad(pose, lb, 1.6, quad);
      ys.push((quad[1]! + quad[3]! + quad[5]! + quad[7]!) / 4);
      xs.push((quad[0]! + quad[2]! + quad[4]! + quad[6]!) / 4);
    }
    process.stdout.write(`the watch's screen at a walk moves ${(peak(ys) * 200).toFixed(2)} percent of the height up and down\n`);
    expect(peak(ys) * 2).toBeLessThan(0.02);
  });
});

describe("the beam follows the hand's motion and settles", () => {
  const aim = aimAngles(1.6);
  const poolAt8 = (s: Sample): number => (s.yaw - aim.yaw) * 8;

  it("drifts a few centimetres at 8 m while the player stands still", () => {
    const { samples } = run("hand", 0, 10);
    const sway = peak(samples.map(poolAt8));
    process.stdout.write(`standing: the pool drifts ${(sway * 100).toFixed(1)} cm at 8 m\n`);
    expect(sway).toBeGreaterThan(0.005);
    expect(sway).toBeLessThan(0.06);
  });

  it("sways about 0.3 to 0.6 m at 8 m with the stride at a walk, and 1 to 1.5 m at a sprint", () => {
    const walk = peak(run("hand", 3.8, 4).samples.map(poolAt8));
    const sprint = peak(run("hand", 7.5, 4).samples.map(poolAt8));
    process.stdout.write(`the pool sways ${walk.toFixed(2)} m at a walk and ${sprint.toFixed(2)} m at a sprint, at 8 m\n`);
    expect(walk).toBeGreaterThan(0.3);
    expect(walk).toBeLessThan(0.6);
    expect(sprint).toBeGreaterThan(1.0);
    expect(sprint).toBeLessThan(1.5);
  });

  it("is the resting aim turned by the hand's own turns: the drawn torch and the beam carry the same swing", () => {
    const state = newHandState(), pose = newHandPose();
    for (let n = 0; n < 400; n++) {
      stepHand(state, input(7.5), pose);
      if (n < 200 || n % 17 !== 0) continue;
      const beamYaw = Math.atan2(pose.ax, pose.az) - aim.yaw;
      const drawnYaw = Math.atan2(pose.mx, pose.mz);
      // Both turn by the same amount from their own rest (the drawn axis rests at 0 here, the beam at the aim).
      expect(beamYaw).toBeCloseTo(drawnYaw, 1);
    }
  });

  it("settles back to the resting aim when the player stops", () => {
    const state = newHandState(), pose = newHandPose();
    for (let n = 0; n < 300; n++) stepHand(state, input(7.5), pose);
    for (let n = 0; n < 60 * 6; n++) stepHand(state, input(0), pose);
    const yaw = Math.atan2(pose.ax, pose.az), pitch = Math.asin(-pose.ay);
    expect(Math.abs(yaw - aim.yaw) * 8).toBeLessThan(0.06);
    expect(Math.abs(pitch - aim.pitch) * 8).toBeLessThan(0.06);
  });

  it("is the resting aim exactly when the bob setting is off, even at a sprint", () => {
    const { samples } = run("hand", 7.5, 3, { bob: 0 });
    for (const s of samples) {
      // (the legacy roll of the stride, about 0.03 radian about the torch's own axis, still turns the beam a little with it.)
      expect(Math.abs(s.yaw - aim.yaw)).toBeLessThan(0.012);
      expect(Math.abs(s.pitch - aim.pitch)).toBeLessThan(0.012);
    }
  });

  it("scales the added motion with the bob setting", () => {
    const full = peak(run("hand", 7.5, 4, { bob: 1 }).samples.map((s) => s.yaw));
    const half = peak(run("hand", 7.5, 4, { bob: 0.5 }).samples.map((s) => s.yaw));
    expect(half).toBeLessThan(0.65 * full);
    expect(half).toBeGreaterThan(0.35 * full);
  });
});

describe("one rigid arm: the torch, its beam, the hand and the sleeve move as one body", () => {
  // Fixed points of the right file: a torch vertex and a hand vertex (file frame, metres). Over a walk and a run they must stay the same distance and direction from each other in the torch's own frame.
  const A = [0.01, 0.02, -0.05], B = [-0.03, 0.04, -0.14];
  const frame = (p: HandPose): { b: Float64Array; at: (v: number[]) => number[] } => {
    const b = new Float64Array(9);
    torchBasis(restAxes(), p, b, HAND_SCALE);
    const at = (v: number[]): number[] => [p.x + b[0]! * -v[0]! + b[3]! * v[1]! + b[6]! * v[2]!, p.y + b[1]! * -v[0]! + b[4]! * v[1]! + b[7]! * v[2]!, p.z + b[2]! * -v[0]! + b[5]! * v[1]! + b[8]! * v[2]!];
    return { b, at };
  };

  for (const speed of [0, 3.8, 7.5]) {
    it(`keeps the torch's points fixed to the hand's to 0.1 mm and the beam fixed to the torch's axis to 0.1 degree over ${speed === 0 ? "standing" : speed < 5 ? "a walk" : "a run"}`, () => {
      const state = newHandState(), pose = newHandPose();
      let local0: number[] | null = null, diff0: number[] | null = null;
      const beam0 = { dot: 0 };
      for (let n = 0; n < 600; n++) {
        stepHand(state, input(speed, { yaw: n * 0.002, pitch: Math.sin(n * 0.01) * 0.1 }), pose);
        if (n < 200) continue;
        const { b, at } = frame(pose);
        // The torch's point relative to the hand's, in the torch's own frame: the camera-frame difference taken back through the basis.
        const a = at(A), c = at(B);
        const d = [a[0]! - c[0]!, a[1]! - c[1]!, a[2]! - c[2]!];
        const s2 = HAND_SCALE * HAND_SCALE;
        const local = [(b[0]! * d[0]! + b[1]! * d[1]! + b[2]! * d[2]!) / s2, (b[3]! * d[0]! + b[4]! * d[1]! + b[5]! * d[2]!) / s2, (b[6]! * d[0]! + b[7]! * d[1]! + b[8]! * d[2]!) / s2];
        if (local0 === null) local0 = local;
        for (let k = 0; k < 3; k++) expect(Math.abs((local[k] as number) - (local0[k] as number)), `point ${k}`).toBeLessThan(1e-4);
        // The beam's axis in the torch's frame: its three components along the basis's columns (unit columns once the scale is taken out).
        const bl = [(b[0]! * pose.ax + b[1]! * pose.ay + b[2]! * pose.az) / HAND_SCALE, (b[3]! * pose.ax + b[4]! * pose.ay + b[5]! * pose.az) / HAND_SCALE, (b[6]! * pose.ax + b[7]! * pose.ay + b[8]! * pose.az) / HAND_SCALE];
        if (diff0 === null) diff0 = bl;
        const cosAngle = bl[0]! * diff0[0]! + bl[1]! * diff0[1]! + bl[2]! * diff0[2]!;
        beam0.dot = Math.max(beam0.dot, (Math.acos(Math.min(1, cosAngle)) * 180) / Math.PI);
      }
      expect(beam0.dot).toBeLessThan(0.1);
    });
  }

  it("has the beam leave the lens: the lens's place and the beam's axis are both carried by the one basis", () => {
    const state = newHandState(), pose = newHandPose();
    for (let n = 0; n < 400; n++) stepHand(state, input(7.5), pose);
    const lens = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
    lensWorld(0, 0, 0, restAxes(), pose, lens);
    expect(Math.hypot(lens.dx - pose.ax, lens.dy - pose.ay, lens.dz - pose.az)).toBeLessThan(1e-9);
  });
});
