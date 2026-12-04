/**
 * The creature's twitching, as pure numbers stepped by played time on a clock of fixed steps (`TICK`), so the same seed twitches alike
 * at any frame rate: each joint of its skeleton (`creatureSkeleton.ts`) on a clock of its own, drawn from the scene's seed and the visit.
 *
 * - **A visit** (`visit`, 1 to 7) twitches from its beat, when the view reaches its head (the side passes 0 until then, and again once the
 *   figure has left the stage). Each visit starts afresh: every joint at rest and its draws its own (the seed's and the visit's), whatever
 *   came before; with no visit every joint is put back to rest at once (unseen: the figure is off the stage) and nothing begins.
 * - **A snap**: a joint turns 10 to 60 degrees (`SNAP_LEAST` to `SNAP_MOST`, the size of its turn as the length of its yaw, pitch and
 *   roll together) within 30 to 80 ms, fast at first and settling (an ease out), then holds, and snaps back to rest or on to another angle.
 *   Each joint turns most about the axes its own part would (`AXES`), but none of it is a natural movement.
 * - **The visits**: the nearer it comes the more it twitches, and the more together (`BY_VISIT`). The first snap comes within `FIRST`
 *   of the beat at every visit. At the first visit one joint moves at a time, two of them at least while it stands; from the fifth a snap
 *   draws others with it; by the sixth several move at once and the body never rests longer than `restMost` (under 0.5 s).
 * - **The head** snaps out and back within `HEAD_BACK` (0.3 s), never on: the pose turns it to face the eye (`poseSkeleton`), so its own
 *   angles at rest are the eye's.
 * - **A foot on the ground**: a leg's joint snaps out only while the other leg stands at rest, and a leg turns only so that its sole
 *   lifts (`OUTWARD`): the pose never has to hold a leg at the ground.
 * - **Calm** (the calm choice, or the device's reduced motion): smaller snaps (`CALM_SIZE`), eased in and out at under `CALM_SPEED` (30
 *   degrees a second at their fastest, at any frame rate), heard at `CALM_SNAP_LEVEL` of a snap's sound; the head does not snap at all.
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
/**
 * Under calm: the fastest a joint turns (20 degrees a second: a frame that holds one more of the clock's steps than its time shows it no
 * faster than 25, under the 30 promised), how large a snap is (radians), and a snap's sound as a share of its own.
 */
export const CALM_SPEED = 20 * DEG;
const CALM_SIZE: readonly [number, number] = [12 * DEG, 24 * DEG];
export const CALM_SNAP_LEVEL = 0.12;
/** The clock's step, s: the twitch moves only in whole steps of it. */
export const TICK = 1 / 240;

/**
 * By visit (1 to 7), all of it from the visit's beat, when the view reaches its head (`visit` passed as 0 until then):
 * - `at`: how many joints may move at once;
 * - `lead`: how many joints snap first, the first `FIRST` after the beat and each next `leadGap` after the one before (drawn evenly);
 * - `rest`: how long every other joint rests before it snaps; `hold`: how long a snap is held, s;
 * - `on`: the chance a snap goes on to another angle instead of back; `pull`: the chance a snap draws each other resting joint with it;
 * - `restMost`: the longest the whole body may rest, s.
 * Each is set so the visit twitches in the little time it stands after its beat (from 2.3 s at the first to 0.3 s at the sixth, and
 * 3.6 s of the last's hold), more and more of it together as it comes nearer.
 */
type Temper = {
  at: number;
  lead: number;
  leadGap: readonly [number, number];
  rest: readonly [number, number];
  hold: readonly [number, number];
  on: number;
  pull: number;
  restMost: number;
};
const BY_VISIT: readonly Temper[] = [
  { at: 1, lead: 2, leadGap: [0.5, 0.9], rest: [2.5, 8], hold: [0.4, 1.2], on: 0.2, pull: 0, restMost: Infinity },
  { at: 1, lead: 2, leadGap: [0.35, 0.6], rest: [1.5, 5], hold: [0.3, 0.9], on: 0.25, pull: 0, restMost: Infinity },
  { at: 2, lead: 3, leadGap: [0.03, 0.1], rest: [0.6, 3], hold: [0.2, 0.6], on: 0.3, pull: 0, restMost: Infinity },
  { at: 3, lead: 3, leadGap: [0, 0.03], rest: [0.5, 2], hold: [0.15, 0.5], on: 0.35, pull: 0, restMost: 1 },
  { at: 4, lead: 4, leadGap: [0, 0.03], rest: [0.4, 1.5], hold: [0.1, 0.35], on: 0.4, pull: 0.2, restMost: 0.6 },
  { at: 5, lead: 5, leadGap: [0, 0.03], rest: [0.3, 1.2], hold: [0.08, 0.25], on: 0.45, pull: 0.4, restMost: 0.4 },
  { at: 7, lead: 6, leadGap: [0, 0.03], rest: [0.25, 0.9], hold: [0.06, 0.22], on: 0.5, pull: 0.5, restMost: 0.3 },
];
/** The first snap after a visit's beat, s (drawn evenly): within 0.3 s at any frame rate. */
const FIRST: readonly [number, number] = [0.02, 0.1];
/** Where one joint moves at a time, how long after one snap ends the next may begin, s: never two in one frame. */
const ONE_GAP = 0.05;
/** How long a joint stands still after a snap before another snap may draw it (or the body's rest begin it), s: a snap seen as one. */
const SETTLE = 0.05;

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
  "thigh.left": [0.5, 0, 1],
  "thigh.right": [0.5, 0, 1],
  "shin.left": [0, 0, 1],
  "shin.right": [0, 0, 1],
};

/**
 * Which way is outward for each joint of a leg, as a roll (the right leg's foot swings to +x with a roll above 0). A leg turns only by a
 * roll outward, and a thigh by a twist about up besides (`AXES`): every low corner of a sole stands outward of its hip and its knee, so
 * that roll lifts the whole sole from its first degree, and a twist about up moves nothing up or down. A pitch, or a roll inward,
 * would dip a toe, a heel or an edge into the ground first.
 */
const OUTWARD: Partial<Record<Joint, number>> = { "thigh.left": -1, "shin.left": -1, "thigh.right": 1, "shin.right": 1 };
/** A thigh's roll outward is at least this share of its turn. */
const LEG_ROLL_LEAST = 0.5;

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
  /** How long it has stood still since its last snap ended, s. */
  since: number;
  /** Whether it is the head snapping out (it holds, then snaps back, never on). */
  readonly head: boolean;
  rand: () => number;
};

const draw = (rand: () => number, r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * rand();

/** The twitch seeded `seed`: for each visit, one stream per joint and one for the body, each drawn only by its own. */
export function createTwitch(seed: number): Twitch {
  const clocks: Clock[] = JOINTS.map((j) => ({
    phase: "rest", left: Infinity, from: [0, 0, 0], to: [0, 0, 0], t: 0, dur: 0, calm: false, since: Infinity, head: j === "head", rand: () => 0,
  }));
  let body: () => number = () => 0;
  const angles = Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, JointAngle>;
  const snapped: Joint[] = [];
  const out: TwitchStep = { angles, snapped };
  const due: number[] = [];
  /** The visit under way (0: none), its temper, whether calm; the time left over from the last step, less than a step of the clock. */
  let visitOn = 0;
  let temper: Temper | null = null;
  let calmOn = false;
  let carry = 0;
  /** How long since any joint moved, and since the last snap ended, s. */
  let still = 0;
  let sinceEnd = Infinity;

  const sizeRange = (): readonly [number, number] => (calmOn ? CALM_SIZE : [DRAW_LEAST, DRAW_MOST]);
  /** A direction for joint `k` by its axes, `length` long. */
  const aim = (k: number, length: number): Vec => {
    const c = clocks[k] as Clock;
    const w = AXES[JOINTS[k] as Joint];
    for (let tries = 0; ; tries++) {
      const v: Vec = [(c.rand() * 2 - 1) * w[0], (c.rand() * 2 - 1) * w[1], (c.rand() * 2 - 1) * w[2]];
      const out = OUTWARD[JOINTS[k] as Joint];
      // A leg's roll outward, and never less than its share of the turn.
      if (out !== undefined) v[2] = out * Math.max(Math.abs(v[2]), LEG_ROLL_LEAST * Math.abs(v[0]) + 0.3);
      const l = size(v);
      if (l > 0.2 || tries > 8) {
        const s = length / Math.max(l, 1e-6);
        return [v[0] * s, v[1] * s, v[2] * s];
      }
    }
  };
  /** Where joint `k` goes from its hold: on to another angle (both the angle and the turn to it a snap's size), or back to rest. */
  const nextTo = (k: number): Vec => {
    const c = clocks[k] as Clock;
    if (c.head || temper === null || c.rand() >= temper.on) return [0, 0, 0];
    const r = sizeRange();
    for (let tries = 0; tries < 8; tries++) {
      const v = aim(k, draw(c.rand, r));
      const d = size([v[0] - c.to[0], v[1] - c.to[1], v[2] - c.to[2]]);
      if (d >= r[0] && d <= r[1]) return v;
    }
    return [0, 0, 0];
  };
  /** Joint `k` begins a snap to `to`: fast, or under calm eased in and out at under `CALM_SPEED`. */
  const begin = (k: number, to: Vec): void => {
    const c = clocks[k] as Clock;
    const a = angles[JOINTS[k] as Joint];
    c.from = [a.yaw, a.pitch, a.roll];
    c.to = to;
    c.t = 0;
    c.calm = calmOn;
    const turn = size([to[0] - c.from[0], to[1] - c.from[1], to[2] - c.from[2]]);
    // A smoothstep's fastest is 1.5 times its mean.
    c.dur = calmOn ? (1.5 * turn) / CALM_SPEED : draw(c.rand, [SNAP_FASTEST, c.head ? HEAD_SLOWEST : SNAP_SLOWEST]);
    c.phase = "move";
    snapped.push(JOINTS[k] as Joint);
  };
  const leave = (k: number): void => begin(k, aim(k, draw((clocks[k] as Clock).rand, sizeRange())));
  /** Whether joint `k` may snap out from rest now: not the head under calm; a leg's joint only while the other leg stands, so one foot is always on the ground. */
  const mayLeave = (k: number): boolean => {
    if (calmOn && (clocks[k] as Clock).head) return false;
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
  /** Every joint at rest at once, waiting for nothing. */
  const settle = (): void => {
    for (let k = 0; k < clocks.length; k++) {
      const c = clocks[k] as Clock;
      c.phase = "rest";
      c.left = Infinity;
      c.to = [0, 0, 0];
      c.since = Infinity;
      const a = angles[JOINTS[k] as Joint];
      a.yaw = 0;
      a.pitch = 0;
      a.roll = 0;
    }
    still = 0;
    sinceEnd = Infinity;
  };
  /** Visit `v`'s beat: every joint at rest with the visit's own draws, its leads first and the rest waiting their rests. */
  const arrive = (v: number): void => {
    settle();
    const t = BY_VISIT[v - 1] as Temper;
    clocks.forEach((c, k) => {
      c.rand = stream(seedOf(seed, v * 64 + k));
      c.left = draw(c.rand, t.rest);
    });
    body = stream(seedOf(seed, v * 64 + JOINTS.length));
    // The leads, drawn in turn from those that may lead: never the head under calm, never both legs.
    let at = draw(body, FIRST);
    const leads: number[] = [];
    for (let n = 0; n < t.lead; n++) {
      const open: number[] = [];
      for (let k = 0; k < clocks.length; k++) {
        if (leads.includes(k) || (calmOn && (clocks[k] as Clock).head)) continue;
        const other = OTHER_LEG[JOINTS[k] as Joint];
        if (other !== undefined && leads.some((o) => other.includes(JOINTS[o] as Joint))) continue;
        open.push(k);
      }
      if (open.length === 0) break;
      const k = open[Math.min(open.length - 1, Math.floor(body() * open.length))] as number;
      leads.push(k);
      (clocks[k] as Clock).left = at;
      at += draw(body, t.leadGap);
    }
  };

  /** One step of the clock. */
  const tick = (): void => {
    const t = temper as Temper;
    let moving = false;
    for (let k = 0; k < clocks.length; k++) {
      const c = clocks[k] as Clock;
      const a = angles[JOINTS[k] as Joint];
      if (c.phase === "move") {
        moving = true;
        c.t += TICK;
        const u = Math.min(1, c.t / c.dur);
        const e = c.calm ? u * u * (3 - 2 * u) : 1 - (1 - u) * (1 - u) * (1 - u);
        a.yaw = c.from[0] + (c.to[0] - c.from[0]) * e;
        a.pitch = c.from[1] + (c.to[1] - c.from[1]) * e;
        a.roll = c.from[2] + (c.to[2] - c.from[2]) * e;
        if (u >= 1) {
          const back = c.to[0] === 0 && c.to[1] === 0 && c.to[2] === 0;
          c.phase = back ? "rest" : "hold";
          c.left = draw(c.rand, back ? t.rest : c.head ? HEAD_HOLD : t.hold);
          c.since = 0;
          sinceEnd = 0;
        }
      } else {
        c.left -= TICK;
        c.since += TICK;
      }
    }
    still = moving ? 0 : still + TICK;
    if (!moving) sinceEnd += TICK;
    // The snaps that begin now, the overdue first, as many as the visit lets move at once (and, one at a time, a moment apart).
    let free = t.at - busy();
    if (t.at === 1 && sinceEnd < ONE_GAP) free = 0;
    due.length = 0;
    for (let k = 0; k < clocks.length; k++) {
      const c = clocks[k] as Clock;
      if (c.left <= 0 && c.phase !== "move") due.push(k);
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
      if (fresh) leave(k);
      else begin(k, nextTo(k));
      if (!headBack) free--;
      if (fresh && t.pull > 0) {
        // A snap that draws others with it.
        for (let o = 0; o < clocks.length && free > 0; o++) {
          const d = clocks[o] as Clock;
          if (o === k || d.phase !== "rest" || d.since < SETTLE || !mayLeave(o) || body() >= t.pull) continue;
          leave(o);
          free--;
        }
      }
    }
    // Never resting longer than the visit allows: the joint nearest its snap snaps now.
    if (still >= t.restMost && busy() === 0) {
      let k = -1;
      for (let o = 0; o < clocks.length; o++) {
        const d = clocks[o] as Clock;
        if (d.phase === "move" || d.since < SETTLE || (d.phase === "rest" && !mayLeave(o))) continue;
        if (k < 0 || d.left < (clocks[k] as Clock).left) k = o;
      }
      if (k >= 0) {
        if ((clocks[k] as Clock).phase === "rest") leave(k);
        else begin(k, nextTo(k));
      }
    }
  };

  return {
    step(dt, visit, calm) {
      snapped.length = 0;
      const v = visit >= 1 ? Math.min(BY_VISIT.length, Math.floor(visit)) : 0;
      if (v !== visitOn || (v > 0 && calm !== calmOn)) {
        visitOn = v;
        calmOn = calm;
        carry = 0;
        temper = v === 0 ? null : (BY_VISIT[v - 1] as Temper);
        if (v === 0) settle();
        else arrive(v);
      }
      if (!(dt > 0) || temper === null) return out;
      // Whole steps of the clock: what is left is carried to the next frame (a hair under a step counts as one).
      carry += dt;
      while (carry >= TICK - 1e-9) {
        carry -= TICK;
        tick();
      }
      return out;
    },
  };
}

/** Every joint at rest. */
export function restAngles(): JointAngles {
  return Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, JointAngle>;
}
