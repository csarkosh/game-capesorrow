/**
 * The creature's shaking, as pure numbers stepped by played time on a clock of fixed steps (`TICK`), so the same seed shakes alike at any
 * frame rate: each joint of its skeleton (`creatureSkeleton.ts`) on a clock of its own, drawn from the scene's seed and the visit.
 *
 * - **A visit** (`visit`, 1 to 7) shakes from its beat, when the view reaches its head (the side passes 0 until then, and again once the
 *   figure has left the stage). Each visit starts afresh: every joint at rest and its draws its own (the seed's and the visit's), whatever
 *   came before; with no visit every joint is put back to rest at once (unseen: the figure is off the stage) and nothing begins.
 * - **A burst**: a joint vibrates violently, so fast that the part smears, then stops dead. Each burst draws its own rate, 12 to 20 swings
 *   a second (`SHAKE_HZ`), its length, and its way, about the axes its own part would turn most (`AXES`), kept only where that way moves
 *   its part well. Its size is set by how far its part's farthest-moving corner travels (`shakeLevers`: the part's corners from its
 *   pivot), not by its angle: the head's and the neck's 5 to 30 cm (`HEAD_TRAVEL`), a leg's (to its foot) 10 to 45 cm (`LIMB_TRAVEL`), an
 *   arm joint's (to its hand) 5 to 13 cm (`ARM_TRAVEL`) and the chest's 2 to 4 cm (`CHEST_TRAVEL`), from the first visit to the hold. An
 *   arm's and the chest's are held besides so that the smear's copies, 17 ms apart, stand no farther apart than `COPY_GAP` at the hand at
 *   the burst's fastest swing: a hand's copies, its arm's and the chest's shake together, always overlap into one blur (a hand is 20 cm
 *   across), and the hand goes at most 17 cm out. It is not a clean sine: every swing draws its own size and a little of its own rate, and a slower swing across
 *   the first is laid over it (`ACROSS_RATE`: 7 to 12 a second, far from any multiple of 30, so no frame rate shows it as a slow lean). It
 *   rises and dies within a few hundredths of a second (`ATTACK`, `RELEASE`); between bursts the joint is dead still, at rest. A fifth of
 *   the head's travel is a shift of its place (`HEAD_SHIFT_SHARE`).
 * - **The rattle**: a joint that begins a burst, and each swing of it after (where a whole swing is still to come), is `rattled` in that
 *   step, with how long before the step's end its step of the clock came (`rattleAge`) and whether it is heard (`rattleHeard`): at most
 *   `RATTLES_A_SPAN` in any `RATTLE_SPAN` of the clock's steps (33 ms), and never two within `RATTLE_GAP` steps (8 ms). What the scene plays as a dry snap, panned by the part, at its
 *   own time.
 * - **The smear**: the poses of the last 50 ms are kept, by the clock's steps (`SMEAR_LAGS`), with which joints have moved in them
 *   (`shaking`): the renderer draws a shaking part again, faded, at each of them.
 * - **The visits**: short and rare at the first (one or two bursts of 0.3 to 0.6 s, the head's first, one part at a time), longer, more
 *   often and more together each visit after, and by the sixth and the hold several parts at once most of the time (`BY_VISIT`). The
 *   first burst begins within `FIRST` of the beat at every visit.
 * - **One joint of an arm at a time**: an arm's joint begins a burst only while the rest of that arm is still, so sizes never add up
 *   along it.
 * - **A foot on the ground**: a leg's joint begins a burst only while the other leg is still, and a leg only lifts: its roll outward
 *   (`OUTWARD`) and never inward, its pitch never, and a thigh's twist about up besides, which moves nothing up or down.
 * - **Calm** (the calm choice, or the device's reduced motion): nothing at all. Every joint at rest, nothing kept moving, nothing rattled:
 *   the figure stands still, and the pose turns the head to face the eye.
 * - **Nothing new** is made as it steps: every record it hands back is written in place.
 */

import { shakeLevers } from "./creatureSkeleton.js";
import { JOINTS, restAngles, type HeadShift, type Joint, type JointAngle, type JointAngles } from "./joints.js";

export { JOINTS, restAngles };
export type { HeadShift, Joint, JointAngle, JointAngles };
/** A pose kept: every joint's angles and the head's shift as they were. */
export type PastPose = { readonly angles: JointAngles; readonly head: Readonly<HeadShift> };
/**
 * What the renderer draws the shake by: the head's shift now, which joints have moved within the smear's span (`shaking`), and the poses
 * `SMEAR_LAGS` of the clock's steps ago, the newest first.
 */
export type ShakeView = { readonly head: Readonly<HeadShift>; readonly shaking: Readonly<Record<Joint, boolean>>; readonly past: readonly PastPose[] };
/**
 * A step's shake (written in place each step: copy what is to be kept): every joint's angles, and the joints rattled in it, each with how
 * long before the step's end (its played time) its step of the clock came, s, and whether it is heard.
 */
export type TwitchStep = ShakeView & {
  readonly angles: JointAngles;
  readonly rattled: readonly Joint[];
  readonly rattleAge: readonly number[];
  readonly rattleHeard: readonly boolean[];
};
export type Twitch = { step(dt: number, visit: number, calm: boolean): TwitchStep };

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
/** The clock's step, s: the shake moves only in whole steps of it. */
export const TICK = 1 / 240;
/** A burst's rate, swings a second: each draws its own, and each swing's own stays within these. */
export const SHAKE_HZ: readonly [number, number] = [12, 20];
/** How far a burst moves its part's farthest-moving corner at the first visit and at the last, metres: the head's and the neck's, and every other part's. */
export const HEAD_TRAVEL: readonly [number, number] = [0.05, 0.3];
export const LIMB_TRAVEL: readonly [number, number] = [0.1, 0.45];
/** The same for an arm's joints (to its hand) and for the chest (to its farthest corner): together, a hand at most 17 cm out. */
export const ARM_TRAVEL: readonly [number, number] = [0.05, 0.13];
export const CHEST_TRAVEL: readonly [number, number] = [0.02, 0.04];
/**
 * The most an arm's joint, and the chest, may move their farthest corner between two of the smear's copies (17 ms apart), metres: their
 * sum stays under a hand's 20 cm width, so its copies overlap.
 */
const COPY_GAP: Partial<Record<Joint, number>> = {
  chest: 0.06,
  "arm.upper.left": 0.13, "arm.upper.right": 0.13, "arm.lower.left": 0.13, "arm.lower.right": 0.13, "hand.left": 0.13, "hand.right": 0.13,
};
/** The share of the head's travel that is a shift of its place (the rest its turn). */
const HEAD_SHIFT_SHARE = 0.2;
/** The most a burst turns a joint, radians, whatever its lever. */
const MAX_TURN = 40 * DEG;
/** A burst's way is kept only where it moves its part's corners at least this share of the farthest corner's distance from its pivot. */
const LEVER_LEAST = 0.5;
/**
 * At most this many rattles heard in any this many of the clock's steps (33 ms), each played at a third of a snap's level
 * (`RATTLE_GAIN`), so the heard rattle follows the bursts within the room reserved for it (`RATTLE_SUM`); and never two within this many
 * steps (8 ms).
 */
export const RATTLES_A_SPAN = 3;
export const RATTLE_SPAN = 8;
export const RATTLE_GAP = 2;
/** The poses kept for the smear, in the clock's steps ago: 17, 33 and 50 ms. */
export const SMEAR_LAGS: readonly number[] = Object.freeze([4, 8, 12]);
const LAG_MOST = 12;
const RING = LAG_MOST + 1;
/** How long a burst needs to rise and to die, s (each a smoothstep). */
const ATTACK = 0.02, RELEASE = 0.03;
/** A burst's size as a share of its visit's: drawn. Each swing's as a share of the burst's (the first whole), and its rate's jitter. */
const SIZE_DRAW: readonly [number, number] = [0.92, 1];
const SWING_SIZE: readonly [number, number] = [0.55, 1];
const SWING_JITTER = 0.15;
/** The second swing across the first: its rate as a share of the first's (7 to 12 a second), and its share of the size. */
export const ACROSS_RATE = 0.618;
const ACROSS = 0.15;
/** A thigh's twist as a share of its burst. */
const THIGH_TWIST = 0.35;

/**
 * By visit (1 to 7), all of it from the visit's beat, when the view reaches its head (`visit` passed as 0 until then):
 * - `at`: how many joints may shake at once;
 * - `lead`: how many joints begin first (the head the first of them), the first `FIRST` after the beat and each next `leadGap` after the
 *   one before (drawn evenly);
 * - `len`: how long a burst lasts, s; `rest`: how long a joint rests before it, and after each, s;
 * - `pull`: the chance a burst draws each other resting joint into one of its own;
 * - `restMost`: the longest the whole body may rest, s.
 * Each is set so the visit shakes in the little time it stands after its beat (from 2.3 s at the first to 0.3 s at the sixth, and 3.6 s
 * of the last's hold), more and more of it together as it comes nearer.
 */
type Temper = {
  at: number;
  lead: number;
  leadGap: readonly [number, number];
  len: readonly [number, number];
  rest: readonly [number, number];
  pull: number;
  restMost: number;
};
const BY_VISIT: readonly Temper[] = [
  { at: 1, lead: 2, leadGap: [0.55, 0.85], len: [0.3, 0.6], rest: [3, 8], pull: 0, restMost: Infinity },
  { at: 1, lead: 2, leadGap: [0.45, 0.75], len: [0.35, 0.7], rest: [1.5, 4], pull: 0, restMost: Infinity },
  { at: 2, lead: 2, leadGap: [0.1, 0.3], len: [0.35, 0.7], rest: [0.8, 2.5], pull: 0, restMost: Infinity },
  { at: 3, lead: 3, leadGap: [0, 0.1], len: [0.4, 0.8], rest: [0.4, 1.5], pull: 0.15, restMost: 0.5 },
  { at: 4, lead: 4, leadGap: [0, 0.05], len: [0.5, 1], rest: [0.25, 1], pull: 0.3, restMost: 0.3 },
  { at: 6, lead: 5, leadGap: [0, 0.03], len: [0.6, 1.2], rest: [0.1, 0.5], pull: 0.5, restMost: 0.15 },
  { at: 7, lead: 6, leadGap: [0, 0.03], len: [0.7, 1.4], rest: [0.1, 0.4], pull: 0.5, restMost: 0.1 },
];
/** The first burst after a visit's beat, s (drawn evenly): within 0.3 s at any frame rate. */
const FIRST: readonly [number, number] = [0.02, 0.1];
/** Where one joint shakes at a time, how long after one burst ends the next may begin, s. */
const ONE_GAP = 0.05;
/** How long a joint stands still after a burst before another burst may draw it (or the body's rest begin it), s. */
const SETTLE = 0.05;

/** Which way each joint turns most: the weight of its yaw, pitch and roll in a burst's way (a leg's are its own: `OUTWARD`). */
const AXES: Readonly<Record<Joint, readonly [number, number, number]>> = {
  head: [0.8, 0.45, 1],
  neck: [0.6, 1, 0.8],
  chest: [0.7, 0.6, 0.6],
  "arm.upper.left": [0.5, 1, 0.8],
  "arm.upper.right": [0.5, 1, 0.8],
  "arm.lower.left": [0.3, 1, 0.4],
  "arm.lower.right": [0.3, 1, 0.4],
  "hand.left": [0.6, 1, 0.8],
  "hand.right": [0.6, 1, 0.8],
  "thigh.left": [0, 0, 1],
  "thigh.right": [0, 0, 1],
  "shin.left": [0, 0, 1],
  "shin.right": [0, 0, 1],
};

/**
 * Which way is outward for each joint of a leg, as a roll (the right leg's foot swings to +x with a roll above 0). A leg turns only by a
 * roll outward, and a thigh by a twist about up besides: every low corner of a sole stands outward of its hip and its knee, so that roll
 * lifts the whole sole from its first degree, and a twist about up moves nothing up or down. A pitch, or a roll inward, would dip a toe,
 * a heel or an edge into the ground first.
 */
const OUTWARD: Partial<Record<Joint, number>> = { "thigh.left": -1, "shin.left": -1, "thigh.right": 1, "shin.right": 1 };

/** The other joints of the same arm, for each joint of an arm. */
const SAME_ARM: Partial<Record<Joint, readonly Joint[]>> = {
  "arm.upper.left": ["arm.lower.left", "hand.left"],
  "arm.lower.left": ["arm.upper.left", "hand.left"],
  "hand.left": ["arm.upper.left", "arm.lower.left"],
  "arm.upper.right": ["arm.lower.right", "hand.right"],
  "arm.lower.right": ["arm.upper.right", "hand.right"],
  "hand.right": ["arm.upper.right", "arm.lower.right"],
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
/** The seed of stream `k` of the shake seeded `seed`. */
function seedOf(seed: number, k: number): number {
  let h = Math.imul((seed ^ 0x7a1c3e5b) >>> 0, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  return (h ^ (h >>> 15)) >>> 0;
}

const draw = (rand: () => number, r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * rand();
const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (r: readonly [number, number], s: number): number => r[0] + (r[1] - r[0]) * s;

/**
 * A joint's own clock: at rest (`on` false, `left` until it begins, `since` it last ended), or in a burst (`t` of `len` along, at its
 * rate `hz`, its swing's phase `ph` and size `swing`, the swing across it `ph2`, its size `size` (radians), its way `way` and the way across
 * `across` (unit, at right angles), and the head's shift `shift`, metres).
 */
type Clock = {
  on: boolean;
  left: number;
  since: number;
  t: number;
  len: number;
  hz: number;
  jit: number;
  ph: number;
  ph2: number;
  swing: number;
  size: number;
  shift: number;
  /** The part's corners from its pivot (`shakeLevers`), and the farthest of them. */
  readonly corners: Float64Array;
  readonly reach: number;
  readonly way: Float64Array;
  readonly across: Float64Array;
  /** Steps since it was last in a burst (its smear's span). */
  quiet: number;
  readonly head: boolean;
  readonly out: number;
  readonly thigh: boolean;
  rand: () => number;
};

/** The shake seeded `seed`: for each visit, one stream per joint and one for the body, each drawn only by its own. */
export function createTwitch(seed: number): Twitch {
  const n = JOINTS.length;
  const levers = shakeLevers();
  const clocks: Clock[] = JOINTS.map((j) => {
    const corners = levers[j];
    let reach = 0;
    for (let v = 0; v < corners.length; v += 3) reach = Math.max(reach, Math.hypot(corners[v] as number, corners[v + 1] as number, corners[v + 2] as number));
    return {
      on: false, left: Infinity, since: Infinity, t: 0, len: 0, hz: 0, jit: 0, ph: 0, ph2: 0, swing: 0, size: 0, shift: 0, corners, reach,
      way: new Float64Array(3), across: new Float64Array(3), quiet: Infinity, head: j === "head", out: OUTWARD[j] ?? 0, thigh: j.startsWith("thigh"),
      rand: () => 0,
    };
  });
  const fresh = (): Record<Joint, JointAngle> => Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, JointAngle>;
  const angles = fresh();
  const head: HeadShift = { x: 0, y: 0, z: 0 };
  const shaking = Object.fromEntries(JOINTS.map((j) => [j, false])) as Record<Joint, boolean>;
  const past: { angles: Record<Joint, JointAngle>; head: HeadShift }[] = SMEAR_LAGS.map(() => ({ angles: fresh(), head: { x: 0, y: 0, z: 0 } }));
  const rattled: Joint[] = [];
  const rattleAge: number[] = [];
  const rattleHeard: boolean[] = [];
  /** Each rattle's step of the clock (counted from the visit's beat), for its age; the last heard rattles' steps, the oldest next. */
  const rattleTick: number[] = [];
  const heardTicks = new Float64Array(RATTLES_A_SPAN).fill(-Infinity);
  let heardNext = 0;
  let lastHeard = -Infinity;
  /** The clock's steps since the visit's beat. */
  let ticks = 0;
  const out: TwitchStep = { angles, head, shaking, past, rattled, rattleAge, rattleHeard };
  /** The overdue first, then in the joints' order. */
  const byLeft = (a: number, b: number): number => (clocks[a] as Clock).left - (clocks[b] as Clock).left || a - b;
  /** Every step's pose of the last `RING`: each joint's three angles, then the head's shift; `cur` the latest. */
  const WIDE = 3 * n + 3;
  const ring = new Float64Array(RING * WIDE);
  let cur = 0;
  const due: number[] = [];
  let body: () => number = () => 0;
  /** The visit under way (0: none), its temper, whether calm; the time left over from the last step, less than a step of the clock. */
  let visitOn = 0;
  let temper: Temper | null = null;
  let calmOn = false;
  let carry = 0;
  /** The visit's share of the way from the first to the last (0 to 1), as its sizes are drawn. */
  let near = 0;
  /** How long since any joint shook, and since the last burst ended, s. */
  let still = 0;
  let sinceEnd = Infinity;

  /** How far a turn of one radian about `(ax, ay, az)` moves joint `k`'s farthest-moving corner (the turn's axis in the creature's frame). */
  const moves = (k: number, ax: number, ay: number, az: number): number => {
    const c = (clocks[k] as Clock).corners;
    let most = 0;
    for (let v = 0; v < c.length; v += 3) {
      const x = c[v] as number, y = c[v + 1] as number, z = c[v + 2] as number;
      most = Math.max(most, Math.hypot(ay * z - az * y, az * x - ax * z, ax * y - ay * x));
    }
    return most;
  };
  /**
   * Joint `k`'s way and the way across it, unit and at right angles, by its axes, kept where the way moves its part well (`LEVER_LEAST`
   * of its reach), else the best of its tries. A way's yaw, pitch and roll turn about the creature's up, right and facing.
   */
  const aim = (k: number): void => {
    const c = clocks[k] as Clock;
    const w = AXES[JOINTS[k] as Joint];
    let best = -1;
    for (let tries = 0; tries < 12; tries++) {
      const a0 = (c.rand() * 2 - 1) * w[0], a1 = (c.rand() * 2 - 1) * w[1], a2 = (c.rand() * 2 - 1) * w[2];
      const b0 = (c.rand() * 2 - 1) * w[0], b1 = (c.rand() * 2 - 1) * w[1], b2 = (c.rand() * 2 - 1) * w[2];
      const la = Math.hypot(a0, a1, a2);
      if (la < 0.2) continue;
      const u0 = a0 / la, u1 = a1 / la, u2 = a2 / la;
      // The way across: the second draw less its part along the first.
      const d = b0 * u0 + b1 * u1 + b2 * u2;
      const c0 = b0 - d * u0, c1 = b1 - d * u1, c2 = b2 - d * u2;
      const lc = Math.hypot(c0, c1, c2);
      if (lc < 0.1) continue;
      const m = moves(k, u1, u0, u2);
      if (m <= best) continue;
      best = m;
      c.way[0] = u0;
      c.way[1] = u1;
      c.way[2] = u2;
      c.across[0] = c0 / lc;
      c.across[1] = c1 / lc;
      c.across[2] = c2 / lc;
      if (m >= LEVER_LEAST * c.reach) return;
    }
    if (best < 0) {
      // Nothing drawn would do (never in practice): a pitch, and a roll across it.
      c.way[0] = 0;
      c.way[1] = 1;
      c.way[2] = 0;
      c.across[0] = 0;
      c.across[1] = 0;
      c.across[2] = 1;
    }
  };
  /**
   * How far a turn of one radian of joint `k`'s burst moves its part's farthest-moving corner, at most: its swing along its way and the
   * swing across it, as their shares of the size (a leg's: its roll, and a thigh's twist).
   */
  const lever = (k: number): number => {
    const c = clocks[k] as Clock;
    const p = c.corners;
    let most = 0;
    for (let v = 0; v < p.length; v += 3) {
      const x = p[v] as number, y = p[v + 1] as number, z = p[v + 2] as number;
      let m: number;
      if (c.out !== 0) {
        // A roll about the facing, and a thigh's twist about up.
        m = Math.hypot(x, y) + (c.thigh ? THIGH_TWIST * Math.hypot(x, z) : 0);
      } else {
        // The axis of a way: its pitch about x, its yaw about y, its roll about z.
        const ax = c.way[1] as number, ay = c.way[0] as number, az = c.way[2] as number;
        const bx = c.across[1] as number, by = c.across[0] as number, bz = c.across[2] as number;
        m = (1 - ACROSS) * Math.hypot(ay * z - az * y, az * x - ax * z, ax * y - ay * x) + ACROSS * Math.hypot(by * z - bz * y, bz * x - bx * z, bx * y - by * x);
      }
      if (m > most) most = m;
    }
    return most;
  };
  /** Joint `k` begins a burst: its own length, rate, size and way; still this step, moving from the next; rattled. */
  const begin = (k: number): void => {
    const c = clocks[k] as Clock;
    const t = temper as Temper;
    c.on = true;
    c.t = 0;
    c.len = draw(c.rand, t.len);
    c.hz = draw(c.rand, SHAKE_HZ);
    c.jit = 0;
    c.ph = 0;
    c.ph2 = c.rand() * TAU;
    c.swing = 1;
    if (c.out === 0) aim(k);
    // Its size by how far its part travels: the turn that moves its farthest-moving corner that far, a fifth of the head's a shift.
    const j = JOINTS[k] as Joint;
    let travel = lerp(c.head || j === "neck" ? HEAD_TRAVEL : j === "chest" ? CHEST_TRAVEL : SAME_ARM[j] !== undefined ? ARM_TRAVEL : LIMB_TRAVEL, near) * draw(c.rand, SIZE_DRAW);
    // Its copies no farther apart than its gap at its fastest swing: a swing moves a corner at most 2 sin(pi f t) of its travel in t.
    const gap = COPY_GAP[j];
    if (gap !== undefined) travel = Math.min(travel, gap / (2 * Math.sin(Math.PI * Math.min(SHAKE_HZ[1], c.hz * (1 + SWING_JITTER)) * (SMEAR_LAGS[0] as number) * TICK)));
    const turned = c.head ? travel * (1 - HEAD_SHIFT_SHARE) : travel;
    c.size = Math.min(MAX_TURN, turned / Math.max(lever(k), 1e-6));
    c.shift = c.head ? travel * HEAD_SHIFT_SHARE : 0;
    rattle(k);
  };
  /** Joint `k` rattles in this step of the clock: heard unless `RATTLES_A_SPAN` were heard within the last `RATTLE_SPAN` steps. */
  const rattle = (k: number): void => {
    rattled.push(JOINTS[k] as Joint);
    rattleTick.push(ticks);
    const heard = ticks - (heardTicks[heardNext] as number) >= RATTLE_SPAN && ticks - lastHeard >= RATTLE_GAP;
    rattleHeard.push(heard);
    if (heard) {
      lastHeard = ticks;
      heardTicks[heardNext] = ticks;
      heardNext = (heardNext + 1) % RATTLES_A_SPAN;
    }
  };
  /**
   * Whether joint `k` may begin a burst now: an arm's joint only while the rest of its arm is still, and a leg's joint only while the other
   * leg is still, so one foot is always on the ground.
   */
  const mayBegin = (k: number): boolean => {
    const arm = SAME_ARM[JOINTS[k] as Joint];
    if (arm !== undefined) for (const j of arm) if ((clocks[JOINTS.indexOf(j)] as Clock).on) return false;
    const other = OTHER_LEG[JOINTS[k] as Joint];
    if (other === undefined) return true;
    for (const j of other) if ((clocks[JOINTS.indexOf(j)] as Clock).on) return false;
    return true;
  };
  const busy = (): number => {
    let b = 0;
    for (const c of clocks) if (c.on) b++;
    return b;
  };
  const zero = (a: JointAngle): void => {
    a.yaw = 0;
    a.pitch = 0;
    a.roll = 0;
  };
  /** Every joint at rest at once, waiting for nothing, and nothing kept moving. */
  const settle = (): void => {
    for (let k = 0; k < n; k++) {
      const c = clocks[k] as Clock;
      c.on = false;
      c.left = Infinity;
      c.since = Infinity;
      c.quiet = Infinity;
      zero(angles[JOINTS[k] as Joint]);
    }
    head.x = head.y = head.z = 0;
    ring.fill(0);
    still = 0;
    sinceEnd = Infinity;
    ticks = 0;
    heardTicks.fill(-Infinity);
    heardNext = 0;
    lastHeard = -Infinity;
  };
  /** Visit `v`'s beat: every joint at rest with the visit's own draws, its leads first (the head the first) and the rest waiting their rests; under calm, nothing waits. */
  const arrive = (v: number): void => {
    settle();
    if (calmOn) return;
    const t = BY_VISIT[v - 1] as Temper;
    near = (v - 1) / (BY_VISIT.length - 1);
    clocks.forEach((c, k) => {
      c.rand = stream(seedOf(seed, v * 64 + k));
      c.left = draw(c.rand, t.rest);
    });
    body = stream(seedOf(seed, v * 64 + n));
    // The leads: the head, then those drawn in turn from those that may lead (never both legs).
    let at = draw(body, FIRST);
    const leads: number[] = [];
    for (let m = 0; m < t.lead; m++) {
      let k = 0;
      if (m > 0) {
        const open: number[] = [];
        for (let o = 0; o < n; o++) {
          if (leads.includes(o)) continue;
          const other = OTHER_LEG[JOINTS[o] as Joint] ?? SAME_ARM[JOINTS[o] as Joint];
          if (other !== undefined && leads.some((l) => other.includes(JOINTS[l] as Joint))) continue;
          open.push(o);
        }
        if (open.length === 0) break;
        k = open[Math.min(open.length - 1, Math.floor(body() * open.length))] as number;
      }
      leads.push(k);
      (clocks[k] as Clock).left = at;
      at += draw(body, t.leadGap);
    }
  };

  /** Joint `k`'s pose this step of its burst, written into its angles (and the head's shift). */
  const pose = (k: number): void => {
    const c = clocks[k] as Clock;
    const a = angles[JOINTS[k] as Joint];
    const e = Math.min(smooth(c.t / ATTACK), smooth((c.len - c.t) / RELEASE));
    const s1 = c.swing * Math.sin(c.ph);
    const s2 = Math.sin(c.ph2);
    const big = c.size * e;
    if (c.out !== 0) {
      // A leg only lifts: its roll outward, from rest to the burst's size and back each swing.
      const lift = (1 - ACROSS) * c.swing * 0.5 * (1 - Math.cos(c.ph)) + ACROSS * 0.5 * (1 - Math.cos(c.ph2));
      let roll = big * lift;
      let yaw = c.thigh ? big * THIGH_TWIST * s1 : 0;
      const l = Math.hypot(roll, yaw);
      if (l > big && l > 0) {
        roll *= big / l;
        yaw *= big / l;
      }
      a.yaw = yaw;
      a.pitch = 0;
      a.roll = c.out * roll;
      return;
    }
    const m1 = big * (1 - ACROSS) * s1;
    const m2 = big * ACROSS * s2;
    a.yaw = m1 * (c.way[0] as number) + m2 * (c.across[0] as number);
    a.pitch = m1 * (c.way[1] as number) + m2 * (c.across[1] as number);
    a.roll = m1 * (c.way[2] as number) + m2 * (c.across[2] as number);
    if (c.head) {
      // Sideways with its crown: a roll above 0 carries the crown to -x.
      head.x = (c.way[2] as number) >= 0 ? -c.shift * e * 0.95 * s1 : c.shift * e * 0.95 * s1;
      head.y = c.shift * e * 0.3 * s2;
      head.z = 0;
    }
  };

  /** One step of the clock. */
  const tick = (): void => {
    const t = temper as Temper;
    let moving = false;
    for (let k = 0; k < n; k++) {
      const c = clocks[k] as Clock;
      if (c.on) {
        c.t += TICK;
        if (c.t >= c.len - 1e-12) {
          // Dead still at once.
          c.on = false;
          zero(angles[JOINTS[k] as Joint]);
          if (c.head) head.x = head.y = head.z = 0;
          c.left = draw(c.rand, t.rest);
          c.since = 0;
          sinceEnd = 0;
          continue;
        }
        moving = true;
        const hz = Math.min(SHAKE_HZ[1], Math.max(SHAKE_HZ[0], c.hz * (1 + c.jit)));
        const before = c.ph;
        c.ph += TAU * hz * TICK;
        c.ph2 += TAU * hz * ACROSS_RATE * TICK;
        if (Math.floor(c.ph / TAU) !== Math.floor(before / TAU)) {
          // A new swing: its own size and rate; heard where a whole swing is still to come.
          c.swing = draw(c.rand, SWING_SIZE);
          c.jit = (c.rand() * 2 - 1) * SWING_JITTER;
          if (c.len - c.t >= 1 / hz) rattle(k);
        }
        pose(k);
      } else {
        c.left -= TICK;
        c.since += TICK;
      }
    }
    still = moving ? 0 : still + TICK;
    if (!moving) sinceEnd += TICK;
    // The bursts that begin now, the overdue first, as many as the visit lets shake at once (and, one at a time, a moment apart).
    let free = t.at - busy();
    if (t.at === 1 && sinceEnd < ONE_GAP) free = 0;
    due.length = 0;
    for (let k = 0; k < n; k++) {
      const c = clocks[k] as Clock;
      if (!c.on && c.left <= 0) due.push(k);
    }
    due.sort(byLeft);
    for (const k of due) {
      if (free <= 0) break;
      const c = clocks[k] as Clock;
      // Drawn into a burst already this step.
      if (c.on || !mayBegin(k)) continue;
      begin(k);
      free--;
      if (t.pull > 0) {
        for (let o = 0; o < n && free > 0; o++) {
          const d = clocks[o] as Clock;
          if (o === k || d.on || d.since < SETTLE || !mayBegin(o) || body() >= t.pull) continue;
          begin(o);
          free--;
        }
      }
    }
    // Never resting longer than the visit allows: the joint nearest its burst begins it now.
    if (still >= t.restMost && busy() === 0) {
      let k = -1;
      for (let o = 0; o < n; o++) {
        const d = clocks[o] as Clock;
        if (d.since < SETTLE || !mayBegin(o)) continue;
        if (k < 0 || d.left < (clocks[k] as Clock).left) k = o;
      }
      if (k >= 0) begin(k);
    }
    // This step's pose kept, and each joint's span since it last shook.
    cur = (cur + 1) % RING;
    const base = cur * WIDE;
    for (let k = 0; k < n; k++) {
      const c = clocks[k] as Clock;
      const a = angles[JOINTS[k] as Joint];
      ring[base + 3 * k] = a.yaw;
      ring[base + 3 * k + 1] = a.pitch;
      ring[base + 3 * k + 2] = a.roll;
      c.quiet = c.on ? 0 : c.quiet + 1;
    }
    ring[base + 3 * n] = head.x;
    ring[base + 3 * n + 1] = head.y;
    ring[base + 3 * n + 2] = head.z;
    ticks++;
  };

  /** The kept poses and the smear's span written out. */
  const report = (): void => {
    for (let i = 0; i < SMEAR_LAGS.length; i++) {
      const base = ((cur - (SMEAR_LAGS[i] as number) + RING * 2) % RING) * WIDE;
      const p = past[i] as { angles: Record<Joint, JointAngle>; head: HeadShift };
      for (let k = 0; k < n; k++) {
        const a = p.angles[JOINTS[k] as Joint];
        a.yaw = ring[base + 3 * k] as number;
        a.pitch = ring[base + 3 * k + 1] as number;
        a.roll = ring[base + 3 * k + 2] as number;
      }
      p.head.x = ring[base + 3 * n] as number;
      p.head.y = ring[base + 3 * n + 1] as number;
      p.head.z = ring[base + 3 * n + 2] as number;
    }
    for (let k = 0; k < n; k++) shaking[JOINTS[k] as Joint] = (clocks[k] as Clock).quiet <= LAG_MOST;
    // Each rattle's age: from the end of its step of the clock to the end of the step's played time.
    rattleAge.length = 0;
    for (let i = 0; i < rattleTick.length; i++) rattleAge.push((ticks - ((rattleTick[i] as number) + 1)) * TICK + carry);
  };

  return {
    step(dt, visit, calm) {
      rattled.length = 0;
      rattleTick.length = 0;
      rattleHeard.length = 0;
      const v = visit >= 1 ? Math.min(BY_VISIT.length, Math.floor(visit)) : 0;
      if (v !== visitOn || (v > 0 && calm !== calmOn)) {
        visitOn = v;
        calmOn = calm;
        carry = 0;
        temper = v === 0 || calm ? null : (BY_VISIT[v - 1] as Temper);
        if (v === 0) settle();
        else arrive(v);
      }
      if (dt > 0 && temper !== null) {
        // Whole steps of the clock: what is left is carried to the next frame (a hair under a step counts as one).
        carry += dt;
        while (carry >= TICK - 1e-9) {
          carry -= TICK;
          tick();
        }
      }
      report();
      return out;
    },
  };
}

