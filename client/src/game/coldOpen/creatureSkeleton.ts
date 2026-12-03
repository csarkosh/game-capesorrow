/**
 * The creature as a skeleton: the body drawn near (`creatureNearParts`, in the creature's own frame) as segments, each turned by a joint
 * of the twitch (`twitch.ts`) about its pivot and carrying what hangs from it, posed each frame into the world. Pure: the cold open's
 * renderer part (`creatureParts.ts`) draws a mesh per segment where `posePlaces` puts it, and the side (`coldSide.ts`) hears a joint's snap
 * where `jointAt` stands it.
 *
 * - **The chain**: the pelvis is the root, placed as the whole figure was (its soles at the stage's place, turned by its yaw); the chest
 *   hangs from it at the waist, the neck from the chest, the head from the neck, the arms from the chest at the shoulders (upper arm,
 *   forearm at the elbow, hand at the wrist), the legs from the pelvis at the hips (thigh, and the shin with its foot at the knee).
 * - **A joint's angles** turn its segment about its pivot as the creature's frame stands at rest: by its yaw about up, its pitch about its
 *   right (forward and down) and its roll about its facing, in that order, after the turn of the segment it hangs from.
 * - **The head** is carried by the neck but turned by nothing else: it faces the eye (from its own pivot, by the shorter way, its turn
 *   held within `HEAD_TURN_MOST` of the body's facing and its tilt within `HEAD_TILT`), and only then by its own twitch. So whatever the
 *   rest does, the head is on the eye whenever its own angles are at rest.
 */
import { creatureNearParts, type NearPart } from "./creature.js";
import type { Placed } from "./director.js";
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import { JOINTS, restAngles, type Joint, type JointAngles } from "./twitch.js";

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

type Quat = [number, number, number, number];
const mul = (a: Readonly<Quat>, b: Readonly<Quat>): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const turn = (q: Readonly<Quat>, v: Readonly<Vec3>): Vec3 => {
  // v + 2 w (q × v) + 2 q × (q × v)
  const [x, y, z, w] = q;
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [v[0] + 2 * (w * cx + y * cz - z * cy), v[1] + 2 * (w * cy + z * cx - x * cz), v[2] + 2 * (w * cz + x * cy - y * cx)];
};
const aboutY = (a: number): Quat => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const aboutX = (a: number): Quat => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const aboutZ = (a: number): Quat => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The segments of `s` posed by `angles` (null: at rest), the figure at `at` and the head on `eye`: each segment's place, into `out` where given. */
export function posePlaces(s: Skeleton, angles: JointAngles | null, at: Placed, eye: Eye, out?: SegmentPlace[]): SegmentPlace[] {
  const n = s.segments.length;
  const places = out ?? [];
  const body = aboutY(at.yaw);
  // The eye in the creature's own frame.
  const eyeLocal = turn([0, -body[1], 0, body[3]], [eye.x - at.x, eye.y - at.y, eye.z - at.z]);
  /** Each segment's turn in the creature's frame, and where its pivot is posed. */
  const turns: Quat[] = [];
  const pivots: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const seg = s.segments[i]!;
    let q: Quat = [0, 0, 0, 1];
    let p: Vec3 = seg.pivot;
    if (seg.parent >= 0) {
      const up = s.segments[seg.parent]!;
      const uq = turns[seg.parent]!;
      const d = turn(uq, [seg.pivot[0] - up.pivot[0], seg.pivot[1] - up.pivot[1], seg.pivot[2] - up.pivot[2]]);
      const up0 = pivots[seg.parent]!;
      p = [up0[0] + d[0], up0[1] + d[1], up0[2] + d[2]];
      q = uq;
      if (seg.joint === "head") {
        // On the eye from where it is now.
        const dx = eyeLocal[0] - p[0];
        const dy = eyeLocal[1] - p[1];
        const dz = eyeLocal[2] - p[2];
        const yaw = clamp(Math.atan2(dx, dz), -HEAD_TURN_MOST, HEAD_TURN_MOST);
        const tilt = clamp(Math.atan2(-dy, Math.hypot(dx, dz)), HEAD_TILT[0], HEAD_TILT[1]);
        q = mul(aboutY(yaw), aboutX(tilt));
      }
      const a = seg.joint === null || angles === null ? null : angles[seg.joint];
      if (a !== null && (a.yaw !== 0 || a.pitch !== 0 || a.roll !== 0)) q = mul(q, mul(mul(aboutY(a.yaw), aboutX(a.pitch)), aboutZ(a.roll)));
    }
    turns.push(q);
    pivots.push(p);
    const place = places[i] ?? { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
    places[i] = place;
    if (seg.parent < 0) {
      // The root stands as the whole figure did: exactly at its place, turned by its yaw.
      place.x = at.x;
      place.y = at.y;
      place.z = at.z;
      [place.qx, place.qy, place.qz, place.qw] = body;
      continue;
    }
    // x → body (q (x - pivot) + p) + at: its turn body q, its place body (p - q pivot) + at.
    const qp = turn(q, seg.pivot);
    const t = turn(body, [p[0] - qp[0], p[1] - qp[1], p[2] - qp[2]]);
    place.x = at.x + t[0];
    place.y = at.y + t[1];
    place.z = at.z + t[2];
    [place.qx, place.qy, place.qz, place.qw] = mul(body, q);
  }
  places.length = n;
  return places;
}

/** As `posePlaces`, each segment's matrix as the renderer lays one out (a row vector times it: its first three rows its turned axes, its last its place). */
export function poseSkeleton(s: Skeleton, angles: JointAngles | null, at: Placed, eye: Eye, out?: Float32Array[]): Float32Array[] {
  const places = posePlaces(s, angles, at, eye);
  const ms = out ?? [];
  places.forEach((p, i) => {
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
  });
  ms.length = places.length;
  return ms;
}

/** Where a joint stands in the world with the figure at `at`, at rest: what the scene hears its snap from. */
export function jointAt(joint: Joint, at: Placed): { x: number; y: number; z: number } {
  const seg = creatureSkeleton().segments.find((g) => g.joint === joint);
  if (seg === undefined) throw new Error(`the skeleton has no joint ${joint}`);
  const p = turn(aboutY(at.yaw), seg.pivot);
  return { x: at.x + p[0], y: at.y + p[1], z: at.z + p[2] };
}
