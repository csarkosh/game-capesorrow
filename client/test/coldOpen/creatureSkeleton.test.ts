import { describe, expect, it } from "vitest";
import { composeMat4 } from "@babylonjs/lite";
import { creatureGeometry, NEAR_SIDES } from "../../src/game/coldOpen/creature.js";
import { creatureSkeleton, jointAt, posePlaces, poseSkeleton, restAngles } from "../../src/game/coldOpen/creatureSkeleton.js";
import { JOINTS, createTwitch, type Joint, type JointAngles } from "../../src/game/coldOpen/twitch.js";
import type { SegmentPlace } from "../../src/game/coldOpen/creatureSkeleton.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";

/**
 * The creature as a skeleton of segments: at rest it is the outline the street film's figure has, built with enough sides for 6 m; each
 * joint turns its segment and what hangs from it about its pivot; and whatever the other joints do, its head faces the eye.
 */

const DEG = Math.PI / 180;
const skeleton = creatureSkeleton();
const ORIGIN = { x: 0, y: 0, z: 0, yaw: 0 };
/** An eye straight ahead of the head, far off, at its height: nothing to turn the head for. */
const AHEAD = { x: -0.15, y: 9.3, z: 1e5 };

/** A point through a matrix laid out as the renderer's (a row vector times it). */
function apply(m: ArrayLike<number>, x: number, y: number, z: number): [number, number, number] {
  return [
    x * (m[0] as number) + y * (m[4] as number) + z * (m[8] as number) + (m[12] as number),
    x * (m[1] as number) + y * (m[5] as number) + z * (m[9] as number) + (m[13] as number),
    x * (m[2] as number) + y * (m[6] as number) + z * (m[10] as number) + (m[14] as number),
  ];
}

function box(points: Iterable<[number, number, number]>): { lo: number[]; hi: number[] } {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let a = 0; a < 3; a++) {
    lo[a] = Math.min(lo[a]!, p[a]!);
    hi[a] = Math.max(hi[a]!, p[a]!);
  }
  return { lo, hi };
}

function* corners(g: MeshArrays, m?: ArrayLike<number>): Generator<[number, number, number]> {
  for (let i = 0; i < g.positions.length; i += 3) {
    const x = g.positions[i] as number;
    const y = g.positions[i + 1] as number;
    const z = g.positions[i + 2] as number;
    yield m === undefined ? [x, y, z] : apply(m, x, y, z);
  }
}

function* posedCorners(angles: JointAngles | null, at = ORIGIN, eye = AHEAD): Generator<[number, number, number]> {
  const ms = poseSkeleton(skeleton, angles, at, eye);
  for (let s = 0; s < skeleton.segments.length; s++) yield* corners(skeleton.segments[s]!.geometry, ms[s]);
}

/** Angles with every joint but those named turned at random (a seeded stream), up to 60 degrees each way. */
function randomAngles(seed: number, still: readonly Joint[] = []): JointAngles {
  let s = seed >>> 0;
  const r = (): number => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    return (s / 2 ** 32) * 2 - 1;
  };
  const out = {} as Record<Joint, { yaw: number; pitch: number; roll: number }>;
  for (const j of JOINTS) out[j] = still.includes(j) ? { yaw: 0, pitch: 0, roll: 0 } : { yaw: r() * 60 * DEG, pitch: r() * 60 * DEG, roll: r() * 60 * DEG };
  return out;
}

describe("the creature's skeleton", () => {
  it("has one root and a segment turned by each joint, each after the segment it hangs from", () => {
    const segs = skeleton.segments;
    expect(segs.filter((s) => s.joint === null)).toHaveLength(1);
    expect(segs[0]!.joint).toBeNull();
    expect(segs.map((s) => s.joint).filter((j) => j !== null).sort()).toEqual([...JOINTS].sort());
    segs.forEach((s, i) => {
      if (i === 0) expect(s.parent).toBe(-1);
      else expect(s.parent, s.name).toBeGreaterThanOrEqual(0);
      expect(s.parent, s.name).toBeLessThan(i);
    });
    expect(segs.length).toBeLessThanOrEqual(16);
  });

  it("at rest stands as the street film's figure: its bounding box within 2 % of the old one's, 9.9 m tall", () => {
    const old = box(corners(creatureGeometry()));
    for (const angles of [null, restAngles()]) {
      const now = box(posedCorners(angles));
      for (let a = 0; a < 3; a++) {
        const span = old.hi[a]! - old.lo[a]!;
        expect(Math.abs(now.lo[a]! - old.lo[a]!), `axis ${a} low`).toBeLessThanOrEqual(0.02 * span);
        expect(Math.abs(now.hi[a]! - old.hi[a]!), `axis ${a} high`).toBeLessThanOrEqual(0.02 * span);
      }
      expect(now.lo[1]).toBeCloseTo(0, 6);
      expect(now.hi[1]! - now.lo[1]!).toBeCloseTo(9.9, 1);
    }
  });

  it("is built for 6 m: 12 sides on the limbs and 16 on the torso and head, closed, a few thousand triangles in all", () => {
    expect(NEAR_SIDES).toEqual({ limb: 12, body: 16 });
    let triangles = 0;
    for (const s of skeleton.segments) {
      const g = s.geometry;
      triangles += g.indices.length / 3;
      for (const v of g.positions) expect(Number.isFinite(v)).toBe(true);
      for (let i = 0; i < g.colors.length; i += 4) expect(Math.max(g.colors[i]!, g.colors[i + 1]!, g.colors[i + 2]!)).toBeLessThan(0.05);
      // Welded by place, every edge used once each way: closed shells, one winding.
      const id = new Map<string, number>();
      const key = (v: number): number => {
        const k = `${Math.round(g.positions[v * 3]! * 1e4)},${Math.round(g.positions[v * 3 + 1]! * 1e4)},${Math.round(g.positions[v * 3 + 2]! * 1e4)}`;
        let n = id.get(k);
        if (n === undefined) {
          n = id.size;
          id.set(k, n);
        }
        return n;
      };
      const edges = new Map<string, number>();
      for (let t = 0; t < g.indices.length; t += 3) {
        const tri = [key(g.indices[t]!), key(g.indices[t + 1]!), key(g.indices[t + 2]!)];
        for (let e = 0; e < 3; e++) edges.set(`${tri[e]}>${tri[(e + 1) % 3]}`, (edges.get(`${tri[e]}>${tri[(e + 1) % 3]}`) ?? 0) + 1);
      }
      for (const [k, n] of edges) {
        const [a, b] = k.split(">");
        expect(n, `${s.name} edge ${k}`).toBe(1);
        expect(edges.get(`${b}>${a}`), `${s.name} edge ${k} has no twin`).toBe(1);
      }
      // Its sides: 16 about the torso and head, 12 about the rest.
      const body = s.name === "pelvis" || s.name === "chest" || s.name === "head";
      expect(s.sides, s.name).toBe(body ? 16 : 12);
    }
    expect(triangles).toBeGreaterThan(2000);
    expect(triangles).toBeLessThan(5000);
  });

  it("turns a segment and what hangs from it about its joint's pivot, and leaves the rest", () => {
    const at = { x: 3, y: 1, z: -4, yaw: 0.6 };
    const rest = poseSkeleton(skeleton, null, at, AHEAD);
    const bent = restAngles() as Record<Joint, { yaw: number; pitch: number; roll: number }>;
    bent["arm.lower.right"] = { yaw: 0, pitch: 40 * DEG, roll: 0 };
    const posed = poseSkeleton(skeleton, bent, at, AHEAD);
    const index = (name: string): number => skeleton.segments.findIndex((s) => s.name === name);
    for (const name of ["pelvis", "chest", "arm.upper.right", "arm.lower.left", "hand.left", "thigh.right"]) {
      expect(Array.from(posed[index(name)]!), name).toEqual(Array.from(rest[index(name)]!));
    }
    for (const name of ["arm.lower.right", "hand.right"]) expect(Array.from(posed[index(name)]!), name).not.toEqual(Array.from(rest[index(name)]!));
    // The elbow's pivot stays where it was.
    const lower = skeleton.segments[index("arm.lower.right")]!;
    const p = lower.pivot;
    const a = apply(rest[index("arm.lower.right")]!, p[0], p[1], p[2]);
    const b = apply(posed[index("arm.lower.right")]!, p[0], p[1], p[2]);
    for (let k = 0; k < 3; k++) expect(b[k]).toBeCloseTo(a[k]!, 6);
    // And it is the joint's place the scene hears it at.
    const heard = jointAt("arm.lower.right", at);
    expect([heard.x, heard.y, heard.z].map((v, k) => v - a[k]!).every((d) => Math.abs(d) < 1e-6)).toBe(true);
  });

  it("faces the eye with its head whatever the other joints do, the head's own twitch aside", () => {
    const at = { x: 10, y: 2, z: 30, yaw: 1.2 };
    const head = skeleton.segments.findIndex((s) => s.joint === "head");
    for (let k = 0; k < 40; k++) {
      // An eye 6 to 30 m off, up to 60 degrees to either side of the way the creature faces, at a person's height.
      const off = ((k % 9) - 4) * 15 * DEG;
      const far = 6 + (k % 5) * 6;
      const eye = { x: at.x + Math.sin(at.yaw + off) * far, y: at.y + 1.6, z: at.z + Math.cos(at.yaw + off) * far };
      const m = poseSkeleton(skeleton, randomAngles(k + 1, ["head"]), at, eye)[head]!;
      const pivot = skeleton.segments[head]!.pivot;
      const from = apply(m, pivot[0], pivot[1], pivot[2]);
      const to = [eye.x - from[0], eye.y - from[1], eye.z - from[2]];
      const l = Math.hypot(to[0]!, to[1]!, to[2]!);
      // Its facing is its own +z, through the matrix's turn.
      const f = [m[8] as number, m[9] as number, m[10] as number];
      expect((f[0]! * to[0]! + f[1]! * to[1]! + f[2]! * to[2]!) / l, `eye ${k}`).toBeGreaterThan(0.999);
    }
  });

  it("gives the renderer each segment's place and turn, which compose to its matrix", () => {
    const at = { x: -7, y: 0.4, z: 12, yaw: -2.1 };
    const eye = { x: 0, y: 1.6, z: 0 };
    const angles = randomAngles(9);
    const ms = poseSkeleton(skeleton, angles, at, eye);
    const places = posePlaces(skeleton, angles, at, eye);
    expect(places).toHaveLength(ms.length);
    places.forEach((p, s) => {
      const m = composeMat4(p.x, p.y, p.z, p.qx, p.qy, p.qz, p.qw, 1, 1, 1) as unknown as ArrayLike<number>;
      for (let i = 0; i < 16; i++) expect(m[i] as number, `segment ${s}, element ${i}`).toBeCloseTo(ms[s]![i]!, 6);
    });
    // The root at rest is placed exactly as the creature: its own place, a turn about y.
    const root = posePlaces(skeleton, null, at, eye)[0]!;
    expect([root.x, root.y, root.z]).toEqual([at.x, at.y, at.z]);
    expect([root.qx, root.qy, root.qz, root.qw]).toEqual([0, Math.sin(at.yaw / 2), 0, Math.cos(at.yaw / 2)]);
  });

  it("never poses anything under the ground: a toe or a hand that would go into it is held at it, in the worst poses and in any", () => {
    const at = { x: 4, y: 2.5, z: -6, yaw: 0.9 };
    const eye = { x: at.x + Math.sin(at.yaw) * 6, y: at.y + 1.6, z: at.z + Math.cos(at.yaw) * 6 };
    const lowest = (angles: JointAngles): number => {
      let low = Infinity;
      for (const p of posedCorners(angles, at, eye)) low = Math.min(low, p[1]);
      return low;
    };
    const pose = (set: Partial<Record<Joint, [number, number, number]>>): JointAngles => {
      const a = restAngles() as Record<Joint, { yaw: number; pitch: number; roll: number }>;
      for (const j of JOINTS) {
        const v = set[j];
        if (v !== undefined) a[j] = { yaw: v[0] * DEG, pitch: v[1] * DEG, roll: v[2] * DEG };
      }
      return a;
    };
    // The worst: a thigh or a shin swung so its toe sweeps lowest, either way; the chest pitched forward and an upper arm back.
    const worst: JointAngles[] = [];
    for (const deg of [-60, -30, -19, -9.4, -5, 5, 9.4, 19, 30, 60]) {
      worst.push(pose({ "thigh.left": [0, deg, 0] }), pose({ "shin.right": [0, deg, 0] }), pose({ "thigh.right": [0, deg, 0], "shin.right": [0, -deg, 0] }));
    }
    for (const chest of [40, 60, -60]) {
      for (const arm of [-60, -40, 40, 60]) {
        worst.push(pose({ chest: [0, chest, 0], "arm.upper.left": [0, arm, 0], "arm.lower.left": [0, arm / 2, 0], "hand.left": [0, arm, 0] }));
        worst.push(pose({ chest: [0, chest, 0], "arm.upper.right": [0, arm, 0], "arm.upper.left": [0, arm, 0], neck: [0, 60, 0] }));
      }
    }
    for (const a of worst) expect(lowest(a) - at.y).toBeGreaterThanOrEqual(-1e-6);
    // Any pose of the twitch's sizes: up to 60 degrees at every joint.
    for (let k = 0; k < 300; k++) {
      const a = randomAngles(1000 + k) as Record<Joint, { yaw: number; pitch: number; roll: number }>;
      for (const j of JOINTS) {
        const l = Math.hypot(a[j].yaw, a[j].pitch, a[j].roll);
        if (l > 60 * DEG) a[j] = { yaw: (a[j].yaw * 60 * DEG) / l, pitch: (a[j].pitch * 60 * DEG) / l, roll: (a[j].roll * 60 * DEG) / l };
      }
      expect(lowest(a) - at.y, `pose ${k}`).toBeGreaterThanOrEqual(-1e-6);
    }
    // A pose clear of the ground is drawn as asked: a chest twisted 40 degrees about up turns its segment by exactly that.
    const chest = skeleton.segments.findIndex((g) => g.joint === "chest");
    const m = poseSkeleton(skeleton, pose({ chest: [40, 0, 0] }), { x: 0, y: 0, z: 0, yaw: 0 }, AHEAD)[chest]!;
    expect(m[8]).toBeCloseTo(Math.sin(40 * DEG), 6);
    expect(m[10]).toBeCloseTo(Math.cos(40 * DEG), 6);
  });

  it("poses into the places it is handed, frame after frame, with no new ones", () => {
    const out = posePlaces(skeleton, null, ORIGIN, AHEAD);
    const kept = [...out];
    for (let k = 0; k < 20; k++) {
      const again = posePlaces(skeleton, randomAngles(k), { x: k, y: 0, z: -k, yaw: k / 7 }, { x: 0, y: 1.6, z: 0 }, out);
      expect(again).toBe(out);
      again.forEach((p, i) => expect(p).toBe(kept[i]));
    }
    const ms = poseSkeleton(skeleton, null, ORIGIN, AHEAD);
    const mk = [...ms];
    expect(poseSkeleton(skeleton, randomAngles(3), ORIGIN, AHEAD, ms)).toBe(ms);
    ms.forEach((m, i) => expect(m).toBe(mk[i]));
  });

  it("moves the head by its shake's shift, in the creature's own frame, and nothing else", () => {
    const at = { x: 3, y: 1, z: -4, yaw: 0.6 };
    const eye = { x: at.x + Math.sin(at.yaw) * 8, y: 1.6, z: at.z + Math.cos(at.yaw) * 8 };
    const angles = randomAngles(5);
    const still = posePlaces(skeleton, angles, at, eye).map((p) => ({ ...p }));
    const shift = { x: 0.04, y: -0.01, z: 0.02 };
    const moved = posePlaces(skeleton, angles, at, eye, undefined, shift).map((p) => ({ ...p }));
    const head = skeleton.segments.findIndex((s) => s.joint === "head");
    skeleton.segments.forEach((s, i) => {
      if (i === head) return;
      expect(moved[i], s.name).toEqual(still[i]);
    });
    // The pivot moved by the shift turned by the figure's yaw (its facing still on the eye, which is far against a few centimetres).
    const pivot = skeleton.segments[head]!.pivot;
    const a = apply(poseSkeleton(skeleton, angles, at, eye)[head]!, pivot[0], pivot[1], pivot[2]);
    const b = apply(poseSkeleton(skeleton, angles, at, eye, undefined, shift)[head]!, pivot[0], pivot[1], pivot[2]);
    const want = [shift.x * Math.cos(at.yaw) + shift.z * Math.sin(at.yaw), shift.y, -shift.x * Math.sin(at.yaw) + shift.z * Math.cos(at.yaw)];
    // The renderer's matrices are single precision.
    for (let k = 0; k < 3; k++) expect(b[k]! - a[k]!, `axis ${k}`).toBeCloseTo(want[k]!, 5);
    // No shift, or a shift of nothing: as before.
    expect(posePlaces(skeleton, angles, at, eye, undefined, { x: 0, y: 0, z: 0 }).map((p) => ({ ...p }))).toEqual(still);
  });

  it("draws every leg's shake as the shake turns it: the ground never holds a leg, and every shin rattle heard is seen moving", () => {
    type Q = [number, number, number, number];
    const mul = (a: Q, b: Q): Q => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
    const conj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
    const of = (p: SegmentPlace): Q => [p.qx, p.qy, p.qz, p.qw];
    /** The angle between two turns, radians. */
    const apart = (a: Q, b: Q): number => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
    /** A joint's own turn as the shake gives it: its yaw, then its pitch, then its roll. */
    const own = (a: { yaw: number; pitch: number; roll: number }): Q =>
      mul(mul([0, Math.sin(a.yaw / 2), 0, Math.cos(a.yaw / 2)], [Math.sin(a.pitch / 2), 0, 0, Math.cos(a.pitch / 2)]), [0, 0, Math.sin(a.roll / 2), Math.cos(a.roll / 2)]);
    const legs = (["thigh.left", "thigh.right", "shin.left", "shin.right"] as const).map((j) => ({ j, i: skeleton.segments.findIndex((g) => g.joint === j) }));
    const at = { x: 3, y: 1.2, z: -2, yaw: 0.4 };
    const eye = { x: at.x + Math.sin(at.yaw) * 6, y: at.y + 1.6, z: at.z + Math.cos(at.yaw) * 6 };
    const dt = 1 / 60;
    let heardAll = 0;
    /** The farthest a shin's corner stands from its knee. */
    const shin = skeleton.segments.find((g) => g.joint === "shin.left")!;
    let shinReach = 0;
    for (let i = 0; i < shin.geometry.positions.length; i += 3) {
      shinReach = Math.max(shinReach, Math.hypot(shin.geometry.positions[i]! - shin.pivot[0], shin.geometry.positions[i + 1]! - shin.pivot[1], shin.geometry.positions[i + 2]! - shin.pivot[2]));
    }
    for (let visit = 1; visit <= 7; visit++) {
      const t = createTwitch(60 + visit);
      const out: SegmentPlace[] = [];
      const drawn: Record<string, Q[]> = {};
      const heard: { j: string; k: number }[] = [];
      for (const { j } of legs) drawn[j] = [];
      for (let k = 0; k < 20 / dt; k++) {
        const s = t.step(dt, visit, false);
        posePlaces(skeleton, s.angles, at, eye, out, s.head);
        for (const j of s.rattled) if (j.startsWith("shin")) heard.push({ j, k });
        for (const { j, i } of legs) {
          const rel = mul(conj(of(out[skeleton.segments[i]!.parent]!)), of(out[i]!));
          // Drawn as the shake turns it: the ground holds no leg.
          expect(apart(rel, own(s.angles[j])), `${j}, visit ${visit}, frame ${k}`).toBeLessThan(1e-6);
          drawn[j]!.push(rel);
        }
      }
      // Each shin rattle heard is seen: its foot moves 2 cm or more within the next tenth of a second (a swing follows every rattle), its
      // drawn turn times the shin's reach from its knee.
      for (const { j, k } of heard) {
        if (k === 0 || k + 0.1 / dt > drawn[j]!.length) continue;
        const from = drawn[j]![k]!;
        let most = 0;
        for (let m = k; m < k + 0.1 / dt; m++) most = Math.max(most, apart(drawn[j]![m]!, from));
        expect(most * shinReach, `${j} heard at frame ${k}, visit ${visit}`).toBeGreaterThanOrEqual(0.02);
        heardAll++;
      }
    }
    expect(heardAll).toBeGreaterThan(10);
  });
});
