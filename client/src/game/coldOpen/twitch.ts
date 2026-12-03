/**
 * The creature's twitching, as pure numbers stepped by played time: each joint of its skeleton (`creatureSkeleton.ts`) on a clock of its
 * own, drawn from the scene's seed, so the same seed and the same frames twitch the same way on every machine and every run.
 *
 * - **A snap**: at an uneven moment a joint turns 10 to 60 degrees (`SNAP_LEAST` to `SNAP_MOST`, the size of its turn as the length of its
 *   yaw, pitch and roll together) within 30 to 80 ms, fast at first and settling (an ease out), then holds, and snaps back to rest or on
 *   to another angle. Each joint turns most about the axes its own part would (`AXES`), but none of it is a natural movement.
 * - **The visits**: the nearer it comes the more it twitches (`BY_VISIT`). At the first visit one joint moves at a time; from the fifth a
 *   snap draws others with it; by the sixth several move at once and the body never rests longer than `restMost` (under 0.5 s).
 * - **The head** snaps out and back within `HEAD_BACK` (0.3 s), never on: the pose turns it to face the eye (`poseSkeleton`), so its own
 *   angles at rest are the eye's.
 * - **A foot on the ground**: a leg's joint snaps out only while the other leg stands at rest.
 * - **Calm** (the calm choice, or the device's reduced motion): the same snaps, eased in and out at under `CALM_SPEED` (30 degrees a
 *   second at their fastest), and heard at `CALM_SNAP_LEVEL` of a snap's sound.
 * - **No visit** (`visit` 0): nothing new begins; what is under way finishes and goes back to rest.
 */

/** The joints, each turning the segment it names and everything that hangs from it. */
export const JOINTS = [
  "head", "neck", "chest", "arm.upper.left", "arm.upper.right", "arm.lower.left", "arm.lower.right", "hand.left", "hand.right",
  "thigh.left", "thigh.right", "shin.left", "shin.right",
] as const;
export type Joint = (typeof JOINTS)[number];

/** A joint's turn from rest, radians: about the creature's up (`yaw`), its right (`pitch`, forward and down) and its facing (`roll`). */
export type JointAngle = { yaw: number; pitch: number; roll: number };
export type JointAngles = Readonly<Record<Joint, JointAngle>>;

/** A step's twitching: every joint's angles (written in place each step: copy what is to be kept), and the joints that began a snap in it. */
export type TwitchStep = { readonly angles: JointAngles; readonly snapped: readonly Joint[] };
export type Twitch = { step(dt: number, visit: number, calm: boolean): TwitchStep };

const DEG = Math.PI / 180;
/** A snap's size, radians: drawn from a little inside 10 to 60 degrees, so a step's slice of time never carries it out of them. */
export const SNAP_LEAST = 10 * DEG, SNAP_MOST = 60 * DEG;
const DRAW_LEAST = 12 * DEG, DRAW_MOST = 58 * DEG;
/** How long a snap lasts, s: 30 to 80 ms, drawn from a little inside (the head's a little shorter, so it is back within `HEAD_BACK`). */
const SNAP_FASTEST = 0.032, SNAP_SLOWEST = 0.075, HEAD_SLOWEST = 0.055;
/** How long the head holds a snap before it snaps back, s; out, held and back within this. */
const HEAD_HOLD: readonly [number, number] = [0.04, 0.08];
export const HEAD_BACK = 0.3;
/** Under calm, the fastest a joint turns (25 degrees a second, under the 30 promised), and a snap's sound as a share of its own. */
export const CALM_SPEED = 25 * DEG;
export const CALM_SNAP_LEVEL = 0.12;

/**
 * By visit (1 to 7): how many joints may move at once; how long a joint rests before it snaps, and holds a snap, s (drawn evenly in
 * each range); the chance a snap goes on to another angle instead of back; the chance a snap draws each other resting joint with it;
 * and the longest the whole body may rest, s.
 */
type Temper = { at: number; rest: readonly [number, number]; hold: readonly [number, number]; on: number; pull: number; restMost: number };
const BY_VISIT: readonly Temper[] = [
  { at: 1, rest: [6, 16], hold: [0.4, 1.4], on: 0.2, pull: 0, restMost: Infinity },
  { at: 1, rest: [4, 11], hold: [0.3, 1.1], on: 0.25, pull: 0, restMost: Infinity },
  { at: 2, rest: [2.5, 7], hold: [0.25, 0.9], on: 0.3, pull: 0, restMost: Infinity },
  { at: 2, rest: [1.6, 4.5], hold: [0.2, 0.7], on: 0.35, pull: 0, restMost: 2 },
  { at: 3, rest: [1, 3], hold: [0.15, 0.5], on: 0.4, pull: 0.2, restMost: 1 },
  { at: 5, rest: [0.5, 1.6], hold: [0.1, 0.35], on: 0.45, pull: 0.4, restMost: 0.4 },
  { at: 7, rest: [0.3, 1], hold: [0.06, 0.25], on: 0.5, pull: 0.5, restMost: 0.3 },
];

/** Which way each joint turns most: the weight of its yaw, pitch and roll in a snap's direction. */
const AXES: Readonly<Record<Joint, readonly [number, number, number]>> = {
  head: [1, 0.6, 1],
  neck: [0.6, 1, 0.8],
  chest: [0.7, 0.6, 0.6],
  "arm.upper.left": [0.5, 1, 0.8],
  "arm.upper.right": [0.5, 1, 0.8],
  "arm.lower.left": [0.3, 1, 0.4],
  "arm.lower.right": [0.3, 1, 0.4],
  "hand.left": [0.6, 1, 0.8],
  "hand.right": [0.6, 1, 0.8],
  "thigh.left": [0.3, 1, 0.5],
  "thigh.right": [0.3, 1, 0.5],
  "shin.left": [0.2, 1, 0.3],
  "shin.right": [0.2, 1, 0.3],
};

/** The joints of the other leg, for each joint of a leg. */
const OTHER_LEG: Partial<Record<Joint, readonly Joint[]>> = {
  "thigh.left": ["thigh.right", "shin.right"],
  "shin.left": ["thigh.right", "shin.right"],
  "thigh.right": ["thigh.left", "shin.left"],
  "shin.right": ["thigh.left", "shin.left"],
};

/** A seeded stream of numbers in [0, 1) (mulberry32). */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The seed of stream `k` of the twitch seeded `seed`. */
function seedOf(seed: number, k: number): number {
  let h = Math.imul((seed ^ 0x7a1c3e5b) >>> 0, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  return (h ^ (h >>> 15)) >>> 0;
}

type Vec = [number, number, number];
const size = (v: Readonly<Vec>): number => Math.hypot(v[0], v[1], v[2]);

/** A joint's own clock: `rest` (at rest, `left` until it snaps), `move` (from `from` to `to`, `t` of `dur` along), `hold` (`left` to hold). */
type Clock = {
  phase: "rest" | "move" | "hold";
  left: number;
  from: Vec;
  to: Vec;
  t: number;
  dur: number;
  calm: boolean;
  /** Whether it is the head snapping out (it holds, then snaps back, never on). */
  readonly head: boolean;
  readonly rand: () => number;
};

const temperOf = (visit: number): Temper | null => (visit >= 1 ? (BY_VISIT[Math.min(BY_VISIT.length, Math.floor(visit)) - 1] as Temper) : null);
const draw = (rand: () => number, r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * rand();

/** The twitch seeded `seed`: one stream per joint and one for the body, each drawn only by its own. */
export function createTwitch(seed: number): Twitch {
  const body = stream(seedOf(seed, JOINTS.length));
  const clocks: Clock[] = JOINTS.map((j, k) => ({
    phase: "rest", left: 0, from: [0, 0, 0], to: [0, 0, 0], t: 0, dur: 0, calm: false, head: j === "head", rand: stream(seedOf(seed, k)),
  }));
  const angles = Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, JointAngle>;
  const snapped: Joint[] = [];
  const out: TwitchStep = { angles, snapped };
  /** The visit the rests were drawn for (a new visit draws them again; 0: none), and how long since any joint moved, s. */
  let drawnFor = 0;
  let still = 0;

  /** A direction for joint `k` by its axes, `length` long. */
  const aim = (k: number, length: number): Vec => {
    const c = clocks[k] as Clock;
    const w = AXES[JOINTS[k] as Joint];
    for (let tries = 0; ; tries++) {
      const v: Vec = [(c.rand() * 2 - 1) * w[0], (c.rand() * 2 - 1) * w[1], (c.rand() * 2 - 1) * w[2]];
      const l = size(v);
      if (l > 0.2 || tries > 8) {
        const s = length / Math.max(l, 1e-6);
        return [v[0] * s, v[1] * s, v[2] * s];
      }
    }
  };
  /** Where joint `k` goes from its hold: on to another angle (both the angle and the turn to it a snap's size), or back to rest. */
  const nextTo = (k: number, t: Temper | null): Vec => {
    const c = clocks[k] as Clock;
    if (c.head || t === null || c.rand() >= t.on) return [0, 0, 0];
    for (let tries = 0; tries < 8; tries++) {
      const v = aim(k, draw(c.rand, [DRAW_LEAST, DRAW_MOST]));
      const d = size([v[0] - c.to[0], v[1] - c.to[1], v[2] - c.to[2]]);
      if (d >= DRAW_LEAST && d <= DRAW_MOST) return v;
    }
    return [0, 0, 0];
  };
  /** Joint `k` begins a snap to `to`: fast, or under calm eased in and out at under `CALM_SPEED`. */
  const begin = (k: number, to: Vec, calm: boolean): void => {
    const c = clocks[k] as Clock;
    const a = angles[JOINTS[k] as Joint];
    c.from = [a.yaw, a.pitch, a.roll];
    c.to = to;
    c.t = 0;
    c.calm = calm;
    const turn = size([to[0] - c.from[0], to[1] - c.from[1], to[2] - c.from[2]]);
    // A smoothstep's fastest is 1.5 times its mean.
    c.dur = calm ? (1.5 * turn) / CALM_SPEED : draw(c.rand, [SNAP_FASTEST, c.head ? HEAD_SLOWEST : SNAP_SLOWEST]);
    c.phase = "move";
    snapped.push(JOINTS[k] as Joint);
  };
  /** Whether joint `k` may snap out from rest now: a leg's joint only while the other leg stands, so one foot is always on the ground. */
  const mayLeave = (k: number): boolean => {
    const other = OTHER_LEG[JOINTS[k] as Joint];
    if (other === undefined) return true;
    for (const j of other) if ((clocks[JOINTS.indexOf(j)] as Clock).phase !== "rest") return false;
    return true;
  };
  const busy = (): number => {
    let n = 0;
    for (const c of clocks) if (c.phase === "move" || (c.head && c.phase === "hold")) n++;
    return n;
  };

  return {
    step(dt, visit, calm) {
      snapped.length = 0;
      if (!(dt > 0)) return out;
      const t = temperOf(visit);
      // A new visit: every joint at rest waits as that visit's twitching has it.
      const v = t === null ? 0 : Math.min(BY_VISIT.length, Math.floor(visit));
      if (t !== null && drawnFor !== v) for (const c of clocks) if (c.phase === "rest") c.left = draw(c.rand, t.rest);
      drawnFor = v;
      // The snaps under way, and the clocks of those holding or at rest.
      let moving = false;
      for (let k = 0; k < clocks.length; k++) {
        const c = clocks[k] as Clock;
        const a = angles[JOINTS[k] as Joint];
        if (c.phase === "move") {
          moving = true;
          c.t += dt;
          const u = Math.min(1, c.t / c.dur);
          const e = c.calm ? u * u * (3 - 2 * u) : 1 - (1 - u) * (1 - u) * (1 - u);
          a.yaw = c.from[0] + (c.to[0] - c.from[0]) * e;
          a.pitch = c.from[1] + (c.to[1] - c.from[1]) * e;
          a.roll = c.from[2] + (c.to[2] - c.from[2]) * e;
          if (u >= 1) {
            const back = c.to[0] === 0 && c.to[1] === 0 && c.to[2] === 0;
            c.phase = back ? "rest" : "hold";
            c.left = back ? (t === null ? Infinity : draw(c.rand, t.rest)) : draw(c.rand, c.head ? HEAD_HOLD : t === null ? [0, 0] : t.hold);
          }
        } else c.left -= dt;
      }
      still = moving ? 0 : still + dt;
      // The snaps that begin now, the overdue first, as many as the visit lets move at once.
      const most = t === null ? clocks.length : t.at;
      let free = most - busy();
      const due: number[] = [];
      for (let k = 0; k < clocks.length; k++) {
        const c = clocks[k] as Clock;
        if (c.left > 0 || c.phase === "move") continue;
        if (c.phase === "rest" && t === null) continue;
        due.push(k);
      }
      due.sort((a, b) => (clocks[a] as Clock).left - (clocks[b] as Clock).left || a - b);
      for (const k of due) {
        const c = clocks[k] as Clock;
        // Drawn into a snap already this step.
        if (c.phase === "move") continue;
        // The head's way back is never kept waiting: its hold took its place among those moving.
        const headBack = c.head && c.phase === "hold";
        if (free <= 0 && !headBack) continue;
        const fresh = c.phase === "rest";
        if (fresh && !mayLeave(k)) continue;
        begin(k, fresh ? aim(k, draw(c.rand, [DRAW_LEAST, DRAW_MOST])) : nextTo(k, t), calm);
        if (!headBack) free--;
        if (fresh && t !== null && t.pull > 0) {
          // A snap that draws others with it.
          for (let o = 0; o < clocks.length && free > 0; o++) {
            const d = clocks[o] as Clock;
            if (o === k || d.phase !== "rest" || !mayLeave(o) || body() >= t.pull) continue;
            begin(o, aim(o, draw(d.rand, [DRAW_LEAST, DRAW_MOST])), calm);
            free--;
          }
        }
      }
      // Never resting longer than the visit allows: the joint nearest its snap snaps now.
      if (t !== null && still >= t.restMost && busy() === 0) {
        let k = -1;
        for (let o = 0; o < clocks.length; o++) {
          const d = clocks[o] as Clock;
          if (d.phase === "move" || (d.phase === "rest" && !mayLeave(o))) continue;
          if (k < 0 || d.left < (clocks[k] as Clock).left) k = o;
        }
        if (k >= 0) {
          const c = clocks[k] as Clock;
          begin(k, c.phase === "rest" ? aim(k, draw(c.rand, [DRAW_LEAST, DRAW_MOST])) : nextTo(k, t), calm);
        }
      }
      return out;
    },
  };
}

/** Every joint at rest. */
export function restAngles(): JointAngles {
  return Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, JointAngle>;
}
