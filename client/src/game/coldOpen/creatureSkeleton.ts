/**
 * The creature as a skeleton: the body drawn near (`creatureNearParts`, in the creature's own frame) as segments, each turned by a joint
 * of the shake (`twitch.ts`) about its pivot and carrying what hangs from it, posed each frame into the world. Pure: the cold open's
 * renderer part (`creatureParts.ts`) draws a mesh per segment where `posePlaces` puts it, and the side (`coldSide.ts`) hears a joint's rattle
 * where `jointAt` stands it.
 *
 * - **The chain**: the pelvis is the root, placed as the whole figure was (its soles at the stage's place, turned by its yaw); the chest
 *   hangs from it at the waist, the neck from the chest, the head from the neck, the arms from the chest at the shoulders (upper arm,
 *   forearm at the elbow, hand at the wrist), the legs from the pelvis at the hips (thigh, and the shin with its foot at the knee).
 * - **A joint's angles** turn its segment about its pivot as the creature's frame stands at rest: by its yaw about up, its pitch about its
 *   right (forward and down) and its roll about its facing, in that order, after the turn of the segment it hangs from.
 * - **The head** is carried by the neck but turned by nothing else: it faces the eye (from its own pivot, by the shorter way, its turn
 *   held within `HEAD_TURN_MOST` of the body's facing and its tilt within `HEAD_TILT`), and only then by its own shake. So whatever the
 *   rest does, the head is on the eye whenever its own angles are at rest. Its shake moves its place too, by a few centimetres in the
 *   creature's own frame (`HeadShift`), and nothing else with it.
 * - **The ground**: nothing is posed under the soles' ground. A leg whose toe, or an arm whose hand, its angles would put under it is
 *   posed at the most of them that keeps it at the ground (the chest's too, where an arm at rest would still be under it).
 * - **Each frame** poses into what it was handed and into its own room, made once for the skeleton: nothing new per frame.
 * - **The shake's levers** (`shakeLevers`): each joint's part (its segment and all that hangs from it) as its corners from its pivot, at
 *   rest, so that the shake sizes a burst by how far its farthest-moving corner travels, not by its angle.
 * - **The mean pose** (`meanPose`): several poses' places averaged, each segment's place and turn, which the smoke is held on while the
 *   body shakes.
 */
import { creatureNearParts, type NearPart } from "./creature.js";
import type { Placed } from "./director.js";
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import { JOINTS, restAngles, type HeadShift, type Joint, type JointAngles } from "./joints.js";

export { restAngles };

/** A segment: its part's name, the joint that turns it (null for the root), the segment it hangs from (-1 for the root), its pivot and its mesh in the creature's frame. */
export type Segment = { readonly name: string; readonly joint: Joint | null; readonly parent: number; readonly pivot: Vec3; readonly sides: number; readonly geometry: MeshArrays };
export type Skeleton = { readonly segments: readonly Segment[] };
/** Where a segment stands in the world: its place and its turn (a unit quaternion), as a mesh is placed. */
export type SegmentPlace = { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number };
type Eye = { readonly x: number; readonly y: number; readonly z: number };

/** The head's turn from the body's facing toward the eye, at most (rad), and its tilt, up and down (rad; down positive). */
export const HEAD_TURN_MOST = 1.9;
export const HEAD_TILT: readonly [number, number] = [-0.6, 1.4];

/** Which segment each part hangs from. */
const HANGS: Readonly<Record<string, string | null>> = {
  pelvis: null, chest: "pelvis", neck: "chest", head: "neck",
  "arm.upper.right": "chest", "arm.lower.right": "arm.upper.right", "hand.right": "arm.lower.right",
  "arm.upper.left": "chest", "arm.lower.left": "arm.upper.left", "hand.left": "arm.lower.left",
  "thigh.right": "pelvis", "shin.right": "thigh.right", "thigh.left": "pelvis", "shin.left": "thigh.left",
};

let made: Skeleton | null = null;

/** The creature's skeleton, made once and shared (its meshes are read, never written). */
export function creatureSkeleton(): Skeleton {
  if (made !== null) return made;
  const parts: NearPart[] = creatureNearParts();
  const names = parts.map((p) => p.name);
  const segments = parts.map((p): Segment => {
    const up = HANGS[p.name];
    if (up === undefined) throw new Error(`the skeleton has no place for ${p.name}`);
    // Every segment but the root is turned by the joint of its own name.
    if (up !== null && !(JOINTS as readonly string[]).includes(p.name)) throw new Error(`no joint turns ${p.name}`);
    const joint = up === null ? null : (p.name as Joint);
    return { name: p.name, joint, parent: up === null ? -1 : names.indexOf(up), pivot: p.pivot, sides: p.sides, geometry: p.geometry };
  });
  made = { segments };
  return made;
}

/** A product of two quaternions (each as its four numbers) written into `out` at `o`. */
function mulTo(out: Float64Array, o: number, ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number): void {
  out[o] = aw * bx + ax * bw + ay * bz - az * by;
  out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** A vector turned by the quaternion in `q` at `o`, written into `out` (three numbers). */
function turnTo(out: Float64Array, q: Float64Array, o: number, vx: number, vy: number, vz: number): void {
  const x = q[o] as number;
  const y = q[o + 1] as number;
  const z = q[o + 2] as number;
  const w = q[o + 3] as number;
  // v + 2 w (q × v) + 2 q × (q × v)
  const cx = y * vz - z * vy;
  const cy = z * vx - x * vz;
  const cz = x * vy - y * vx;
  out[0] = vx + 2 * (w * cx + y * cz - z * cy);
  out[1] = vy + 2 * (w * cy + z * cx - x * cz);
  out[2] = vz + 2 * (w * cz + x * cy - y * cx);
}
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * What posing a skeleton works in, made once for it: each segment's turn (four numbers) and posed pivot (three) in the creature's frame,
 * the share of its joint's angles it is posed at (1, or less where the ground holds it), its corners once each (`probes`) and how far
 * they reach from its pivot; the limbs as the ground checks them; and room for a turn and a vector.
 */
type Work = {
  q: Float64Array;
  p: Float64Array;
  share: Float64Array;
  probes: Float64Array[];
  reach: Float64Array;
  legs: number[][];
  arms: number[][];
  chest: number;
  /** The chest and every segment that hangs from it, in order; both arms' segments, in order. */
  upper: number[];
  armsAll: number[];
  chestOnly: number[];
  local: Float64Array;
  v: Float64Array;
  eye: Float64Array;
  /** The head's shift in the creature's frame, for the pose under way. */
  shift: Float64Array;
};
const WORK = new WeakMap<Skeleton, Work>();

function workOf(s: Skeleton): Work {
  const got = WORK.get(s);
  if (got !== undefined) return got;
  const n = s.segments.length;
  const index = (name: string): number => s.segments.findIndex((g) => g.name === name);
  const probes = s.segments.map((g) => {
    const seen = new Set<string>();
    const out: number[] = [];
    const ps = g.geometry.positions;
    for (let i = 0; i < ps.length; i += 3) {
      const key = `${ps[i]},${ps[i + 1]},${ps[i + 2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(ps[i] as number, ps[i + 1] as number, ps[i + 2] as number);
    }
    return new Float64Array(out);
  });
  const reach = new Float64Array(n);
  s.segments.forEach((g, i) => {
    const pr = probes[i] as Float64Array;
    for (let k = 0; k < pr.length; k += 3) {
      reach[i] = Math.max(reach[i] as number, Math.hypot((pr[k] as number) - g.pivot[0], (pr[k + 1] as number) - g.pivot[1], (pr[k + 2] as number) - g.pivot[2]));
    }
  });
  const chest = index("chest");
  const under = (i: number): boolean => {
    for (let j = i; j >= 0; j = s.segments[j]!.parent) if (j === chest) return true;
    return false;
  };
  const w: Work = {
    q: new Float64Array(4 * n),
    p: new Float64Array(3 * n),
    share: new Float64Array(n).fill(1),
    probes,
    reach,
    legs: ["left", "right"].map((side) => [index(`thigh.${side}`), index(`shin.${side}`)]),
    arms: ["left", "right"].map((side) => [index(`arm.upper.${side}`), index(`arm.lower.${side}`), index(`hand.${side}`)]),
    chest,
    upper: s.segments.map((_, i) => i).filter(under),
    chestOnly: [chest],
    armsAll: ["left", "right"].flatMap((side) => [index(`arm.upper.${side}`), index(`arm.lower.${side}`), index(`hand.${side}`)]),
    local: new Float64Array(4),
    v: new Float64Array(3),
    eye: new Float64Array(3),
    shift: new Float64Array(3),
  };
  WORK.set(s, w);
  return w;
}

/** Segment `i` posed in the creature's frame from the segment it hangs from (posed before it): its turn and its pivot. */
function poseSegment(s: Skeleton, w: Work, i: number, angles: JointAngles | null): void {
  const seg = s.segments[i]!;
  const { q, p } = w;
  if (seg.parent < 0) {
    q[4 * i] = 0;
    q[4 * i + 1] = 0;
    q[4 * i + 2] = 0;
    q[4 * i + 3] = 1;
    p[3 * i] = seg.pivot[0];
    p[3 * i + 1] = seg.pivot[1];
    p[3 * i + 2] = seg.pivot[2];
    return;
  }
  const j = seg.parent;
  const up = s.segments[j]!;
  turnTo(w.v, q, 4 * j, seg.pivot[0] - up.pivot[0], seg.pivot[1] - up.pivot[1], seg.pivot[2] - up.pivot[2]);
  p[3 * i] = (p[3 * j] as number) + (w.v[0] as number);
  p[3 * i + 1] = (p[3 * j + 1] as number) + (w.v[1] as number);
  p[3 * i + 2] = (p[3 * j + 2] as number) + (w.v[2] as number);
  if (seg.joint === "head") {
    // Moved by its shake, then on the eye from where it is now.
    p[3 * i] = (p[3 * i] as number) + (w.shift[0] as number);
    p[3 * i + 1] = (p[3 * i + 1] as number) + (w.shift[1] as number);
    p[3 * i + 2] = (p[3 * i + 2] as number) + (w.shift[2] as number);
    const dx = (w.eye[0] as number) - (p[3 * i] as number);
    const dy = (w.eye[1] as number) - (p[3 * i + 1] as number);
    const dz = (w.eye[2] as number) - (p[3 * i + 2] as number);
    const yaw = clamp(Math.atan2(dx, dz), -HEAD_TURN_MOST, HEAD_TURN_MOST) / 2;
    const tilt = clamp(Math.atan2(-dy, Math.hypot(dx, dz)), HEAD_TILT[0], HEAD_TILT[1]) / 2;
    mulTo(q, 4 * i, 0, Math.sin(yaw), 0, Math.cos(yaw), Math.sin(tilt), 0, 0, Math.cos(tilt));
  } else {
    q[4 * i] = q[4 * j] as number;
    q[4 * i + 1] = q[4 * j + 1] as number;
    q[4 * i + 2] = q[4 * j + 2] as number;
    q[4 * i + 3] = q[4 * j + 3] as number;
  }
  const a = seg.joint === null || angles === null ? null : angles[seg.joint];
  const f = w.share[i] as number;
  if (a === null || f === 0 || (a.yaw === 0 && a.pitch === 0 && a.roll === 0)) return;
  // The joint's own turn: its yaw, then its pitch, then its roll, at its share.
  const y = (a.yaw * f) / 2;
  const x = (a.pitch * f) / 2;
  const z = (a.roll * f) / 2;
  const L = w.local;
  mulTo(L, 0, 0, Math.sin(y), 0, Math.cos(y), Math.sin(x), 0, 0, Math.cos(x));
  mulTo(L, 0, L[0] as number, L[1] as number, L[2] as number, L[3] as number, 0, 0, Math.sin(z), Math.cos(z));
  mulTo(q, 4 * i, q[4 * i] as number, q[4 * i + 1] as number, q[4 * i + 2] as number, q[4 * i + 3] as number, L[0] as number, L[1] as number, L[2] as number, L[3] as number);
}

/** The lowest any corner of segment `i` stands as posed, in the creature's frame (its soles at 0); clear of the ground at a glance where its reach is. */
function lowestOf(s: Skeleton, w: Work, i: number): number {
  const py = w.p[3 * i + 1] as number;
  const r = w.reach[i] as number;
  if (py - r >= 0) return py - r;
  const pv = s.segments[i]!.pivot;
  const pr = w.probes[i] as Float64Array;
  const x = w.q[4 * i] as number;
  const y = w.q[4 * i + 1] as number;
  const z = w.q[4 * i + 2] as number;
  const qw = w.q[4 * i + 3] as number;
  let low = Infinity;
  for (let k = 0; k < pr.length; k += 3) {
    const vx = (pr[k] as number) - pv[0];
    const vy = (pr[k + 1] as number) - pv[1];
    const vz = (pr[k + 2] as number) - pv[2];
    // The up of the turned corner alone.
    const cx = y * vz - z * vy;
    const cy = z * vx - x * vz;
    const cz = x * vy - y * vx;
    const up = vy + 2 * (qw * cy + z * cx - x * cz) + py;
    if (up < low) low = up;
  }
  return low;
}

/** Whether every segment of `list` is posed clear of the ground. */
function clear(s: Skeleton, w: Work, list: readonly number[]): boolean {
  for (const i of list) if (lowestOf(s, w, i) < -1e-9) return false;
  return true;
}

/** `turned` at `f` of their joints' angles, `again` posed anew: whether `check` stands clear of the ground. */
function clearAt(s: Skeleton, w: Work, angles: JointAngles, turned: readonly number[], again: readonly number[], check: readonly number[], f: number): boolean {
  for (const i of turned) w.share[i] = f;
  for (const i of again) poseSegment(s, w, i, angles);
  return clear(s, w, check);
}

/**
 * The most of their joints' angles that `turned` may be posed at with `check` clear of the ground, `again` posed anew at each try: down
 * in eighths to the first that clears, then halved between it and the one above. Their shares are left at it. At none, they are as at
 * rest, which stands clear unless what they hang from does not; whether it cleared.
 */
function holdClear(s: Skeleton, w: Work, angles: JointAngles, turned: readonly number[], again: readonly number[], check: readonly number[]): boolean {
  let lo = -1;
  for (let k = 7; k >= 0; k--) {
    if (clearAt(s, w, angles, turned, again, check, k / 8)) {
      lo = k / 8;
      break;
    }
  }
  if (lo < 0) return false;
  let hi = lo + 1 / 8;
  for (let n = 0; n < 6; n++) {
    const mid = (lo + hi) / 2;
    if (clearAt(s, w, angles, turned, again, check, mid)) lo = mid;
    else hi = mid;
  }
  clearAt(s, w, angles, turned, again, check, lo);
  return true;
}

/**
 * The segments of `s` posed by `angles` (null: at rest), the figure at `at`, the head moved by `head` (absent or null: not at all) and on
 * `eye`: each segment's place, into `out` where given (with nothing new made). Nothing is posed under the ground the figure stands on: a
 * leg, or an arm, whose corners its angles would put under it is posed at the most of them that keeps it at the ground (the chest's too,
 * where the arm at rest is still under it).
 */
export function posePlaces(s: Skeleton, angles: JointAngles | null, at: Placed, eye: Eye, out?: SegmentPlace[], head?: Readonly<HeadShift> | null): SegmentPlace[] {
  const n = s.segments.length;
  const w = workOf(s);
  const places = out ?? [];
  const sy = Math.sin(at.yaw / 2);
  const cy = Math.cos(at.yaw / 2);
  const sin = Math.sin(at.yaw);
  const cos = Math.cos(at.yaw);
  // The eye in the creature's own frame.
  const ex = eye.x - at.x;
  const ez = eye.z - at.z;
  w.eye[0] = ex * cos - ez * sin;
  w.eye[1] = eye.y - at.y;
  w.eye[2] = ex * sin + ez * cos;
  w.shift[0] = head?.x ?? 0;
  w.shift[1] = head?.y ?? 0;
  w.shift[2] = head?.z ?? 0;
  w.share.fill(1);
  for (let i = 0; i < n; i++) poseSegment(s, w, i, angles);
  if (angles !== null) {
    for (const leg of w.legs) if (!clear(s, w, leg)) holdClear(s, w, angles, leg, leg, leg);
    let chest = false;
    for (const arm of w.arms) if (!clear(s, w, arm) && !holdClear(s, w, angles, arm, arm, arm)) chest = true;
    if (chest) {
      // The chest at less, the arms as they were left; at its rest, each arm held again under it.
      if (!holdClear(s, w, angles, w.chestOnly, w.upper, w.armsAll)) for (const arm of w.arms) holdClear(s, w, angles, arm, arm, arm);
    }
  }
  for (let i = 0; i < n; i++) {
    const seg = s.segments[i]!;
    let place = places[i];
    if (place === undefined) {
      place = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
      places[i] = place;
    }
    if (seg.parent < 0) {
      // The root stands as the whole figure did: exactly at its place, turned by its yaw.
      place.x = at.x;
      place.y = at.y;
      place.z = at.z;
      place.qx = 0;
      place.qy = sy;
      place.qz = 0;
      place.qw = cy;
      continue;
    }
    // x → body (q (x - pivot) + p) + at: its turn body q, its place body (p - q pivot) + at.
    turnTo(w.v, w.q, 4 * i, seg.pivot[0], seg.pivot[1], seg.pivot[2]);
    const vx = (w.p[3 * i] as number) - (w.v[0] as number);
    const vy = (w.p[3 * i + 1] as number) - (w.v[1] as number);
    const vz = (w.p[3 * i + 2] as number) - (w.v[2] as number);
    place.x = at.x + vx * cos + vz * sin;
    place.y = at.y + vy;
    place.z = at.z - vx * sin + vz * cos;
    const qx = w.q[4 * i] as number;
    const qy = w.q[4 * i + 1] as number;
    const qz = w.q[4 * i + 2] as number;
    const qw = w.q[4 * i + 3] as number;
    // body (0, sy, 0, cy) times q.
    place.qx = cy * qx + sy * qz;
    place.qy = cy * qy + sy * qw;
    place.qz = cy * qz - sy * qx;
    place.qw = cy * qw - sy * qy;
  }
  places.length = n;
  return places;
}

/** The places `poseSkeleton` poses into, kept for each skeleton. */
const PLACES = new WeakMap<Skeleton, SegmentPlace[]>();

/** As `posePlaces`, each segment's matrix as the renderer lays one out (a row vector times it: its first three rows its turned axes, its last its place). */
export function poseSkeleton(s: Skeleton, angles: JointAngles | null, at: Placed, eye: Eye, out?: Float32Array[], head?: Readonly<HeadShift> | null): Float32Array[] {
  let kept = PLACES.get(s);
  if (kept === undefined) {
    kept = [];
    PLACES.set(s, kept);
  }
  const places = posePlaces(s, angles, at, eye, kept, head);
  const ms = out ?? [];
  for (let i = 0; i < places.length; i++) {
    const p = places[i] as SegmentPlace;
    const m = ms[i] ?? new Float32Array(16);
    ms[i] = m;
    const { qx: x, qy: y, qz: z, qw: w } = p;
    m[0] = 1 - 2 * (y * y + z * z);
    m[1] = 2 * (x * y + z * w);
    m[2] = 2 * (x * z - y * w);
    m[3] = 0;
    m[4] = 2 * (x * y - z * w);
    m[5] = 1 - 2 * (x * x + z * z);
    m[6] = 2 * (y * z + x * w);
    m[7] = 0;
    m[8] = 2 * (x * z + y * w);
    m[9] = 2 * (y * z - x * w);
    m[10] = 1 - 2 * (x * x + y * y);
    m[11] = 0;
    m[12] = p.x;
    m[13] = p.y;
    m[14] = p.z;
    m[15] = 1;
  }
  ms.length = places.length;
  return ms;
}

/** Where a joint stands in the world with the figure at `at`, at rest: what the scene hears its rattle from. */
export function jointAt(joint: Joint, at: Placed): { x: number; y: number; z: number } {
  const seg = creatureSkeleton().segments.find((g) => g.joint === joint);
  if (seg === undefined) throw new Error(`the skeleton has no joint ${joint}`);
  const sin = Math.sin(at.yaw);
  const cos = Math.cos(at.yaw);
  return { x: at.x + seg.pivot[0] * cos + seg.pivot[2] * sin, y: at.y + seg.pivot[1], z: at.z - seg.pivot[0] * sin + seg.pivot[2] * cos };
}

/** Each joint's part as its corners from its pivot, at rest in the creature's frame (three numbers a corner), made once. */
let levers: Readonly<Record<Joint, Float64Array>> | null = null;

/** The shake's levers: each joint's segment and all that hangs from it, as its corners once each, from the joint's pivot, at rest. */
export function shakeLevers(): Readonly<Record<Joint, Float64Array>> {
  if (levers !== null) return levers;
  const s = creatureSkeleton();
  const out = {} as Record<Joint, Float64Array>;
  for (const j of JOINTS) {
    const top = s.segments.findIndex((g) => g.joint === j);
    const pivot = s.segments[top]!.pivot;
    const seen = new Set<string>();
    const corners: number[] = [];
    s.segments.forEach((g, i) => {
      let under = false;
      for (let k = i; k >= 0 && !under; k = s.segments[k]!.parent) under = k === top;
      if (!under) return;
      const ps = g.geometry.positions;
      for (let v = 0; v < ps.length; v += 3) {
        const key = `${ps[v]},${ps[v + 1]},${ps[v + 2]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        corners.push((ps[v] as number) - pivot[0], (ps[v + 1] as number) - pivot[1], (ps[v + 2] as number) - pivot[2]);
      }
    });
    out[j] = new Float64Array(corners);
  }
  levers = out;
  return levers;
}

/**
 * Several poses averaged into `out` (made by the caller, as many as `now`): each segment's place the mean of `now`'s and `kept`'s, and its
 * turn their quaternions' mean, each signed alike with `now`'s and made whole again. Nothing new made.
 */
export function meanPose(now: readonly SegmentPlace[], kept: readonly (readonly SegmentPlace[])[], out: SegmentPlace[]): SegmentPlace[] {
  const n = 1 + kept.length;
  for (let i = 0; i < now.length; i++) {
    const a = now[i] as SegmentPlace;
    let x = a.x, y = a.y, z = a.z, qx = a.qx, qy = a.qy, qz = a.qz, qw = a.qw;
    for (let k = 0; k < kept.length; k++) {
      const b = (kept[k] as readonly SegmentPlace[])[i] as SegmentPlace;
      x += b.x;
      y += b.y;
      z += b.z;
      const sign = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw < 0 ? -1 : 1;
      qx += sign * b.qx;
      qy += sign * b.qy;
      qz += sign * b.qz;
      qw += sign * b.qw;
    }
    const l = Math.hypot(qx, qy, qz, qw) || 1;
    const o = out[i] as SegmentPlace;
    o.x = x / n;
    o.y = y / n;
    o.z = z / n;
    o.qx = qx / l;
    o.qy = qy / l;
    o.qz = qz / l;
    o.qw = qw / l;
  }
  return out;
}
