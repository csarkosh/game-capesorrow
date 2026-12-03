/**
 * The creature, as plain arrays: an original figure that stands still far down the street, a shape against lit fog and never a thing seen
 * in detail. Only the street film and the cold open draw it: the film's `streetParts.ts` adds it to the film's town, and the cold open's
 * `creatureParts.ts` to the cold open's; the detective's play reaches neither (`client/test/film/streetFilm.test.ts` holds it).
 *
 * The design, about 10 m tall: long legs a little bent at the knee on narrow feet, a short narrow torso pinched at the waist that stoops forward
 * from the hips, the left shoulder carried lower than the right, arms so long the hands hang to the middle of the shins, and a small head on a
 * thin neck pushed forward of the chest and cocked toward the low shoulder. Two blunt shoulder blades stand up behind the neck, one each side
 * of the head, so the outline has three points at its top where a man's has one.
 *
 * Its breadth is set for the distance, not for a man: at the film's lens (0.9 rad over 640 px, about 660 px a radian at the frame's centre)
 * a 10 m figure 100 to 150 m off is 66 to 44 px tall, its body (1.3 m at the shoulders, 1 m at the waist) 9 to 6 px across, and its limbs
 * (0.35 to 0.56 m) 2 to 4 px. Thinner, and the fog takes it; the arms hang 0.3 m and more clear of the body so they read apart from it.
 *
 * Built as tubes lofted through rings (`MeshBuilder.grid`, smooth shaded, like the vehicles' bodies), each closed at both ends by a flat cap:
 * a few hundred triangles, since it is a silhouette in fog. The frame is the creature's own: y up from its soles at 0, +z the way it faces,
 * +x its right; `placeCreature` stands it in the world. That one mesh is the street film's (`creatureGeometry`). The cold open draws the
 * same tubes near (`creatureNearParts`: more sides and rings, cut at the joints), about 3,300 triangles in all, posed by its skeleton.
 */
import { withMat } from "../town/materials.js";
import { MeshBuilder, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";

/** Its colour: near black, a little cold. Its material is rough and not metal (`streetParts.ts`, `creatureParts.ts`), so the air makes it a darker shape of the fog. */
export const CREATURE_COLOUR: Rgb = [0.02, 0.019, 0.023];

/** A ring of a tube: its centre, its half widths across (`rx`, along the creature's right) and through (`rz`), a tilt that lifts its right side over its left (metres of rise a metre right), and a name for a joint. */
export type Ring = { readonly at: Vec3; readonly rx: number; readonly rz: number; readonly tilt?: number; readonly joint?: string };
/** A tube: its rings from one end to the other, and how many sides each ring has. */
export type Tube = { readonly name: string; readonly rings: readonly Ring[]; readonly sides: number };

/** How much lower the left shoulder is carried than the right, m: the asymmetry the shape is read by. */
const SHOULDER_DROP = 0.3;

const leg = (s: 1 | -1): Tube => ({
  name: s > 0 ? "leg.right" : "leg.left",
  sides: 7,
  rings: [
    { at: [s * 0.45, 0.22, -0.06], rx: 0.13, rz: 0.13, joint: "ankle" },
    { at: [s * 0.45, 1.35, 0.03], rx: 0.2, rz: 0.22 },
    { at: [s * 0.44, 2.75, 0.2], rx: 0.18, rz: 0.2, joint: "knee" },
    { at: [s * 0.4, 3.95, 0.08], rx: 0.26, rz: 0.28 },
    { at: [s * 0.34, 5.15, -0.02], rx: 0.28, rz: 0.29, joint: "hip" },
  ],
});

const foot = (s: 1 | -1): Tube => ({
  name: s > 0 ? "foot.right" : "foot.left",
  sides: 6,
  rings: [
    { at: [s * 0.45, 0.11, -0.3], rx: 0.12, rz: 0.1, joint: "heel" },
    { at: [s * 0.47, 0.12, 0.25], rx: 0.15, rz: 0.11 },
    { at: [s * 0.5, 0.08, 0.82], rx: 0.1, rz: 0.07, joint: "toe" },
  ],
});

/** An arm from its shoulder, which the left carries `SHOULDER_DROP` lower, down past the knee: upper arm, forearm, and a long flat hand. */
const arm = (s: 1 | -1): Tube => {
  const y = 7.8 + (s * SHOULDER_DROP) / 2;
  return {
    name: s > 0 ? "arm.right" : "arm.left",
    sides: 7,
    rings: [
      { at: [s * 0.7, y + 0.3, 0.5], rx: 0.18, rz: 0.19 },
      { at: [s * 0.8, y, 0.52], rx: 0.23, rz: 0.23, joint: "shoulder" },
      { at: [s * 0.92, y - 1.4, 0.6], rx: 0.2, rz: 0.21 },
      { at: [s * 1.02, y - 2.75, 0.7], rx: 0.16, rz: 0.17, joint: "elbow" },
      { at: [s * 1.08, y - 4.0, 0.78], rx: 0.18, rz: 0.18 },
      { at: [s * 1.12, y - 5.2, 0.82], rx: 0.1, rz: 0.09, joint: "wrist" },
      // The hand is flat across its palm, which faces the thigh: thin to the side, broad front to back.
      { at: [s * 1.14, y - 5.75, 0.86], rx: 0.06, rz: 0.15 },
      { at: [s * 1.14, y - 6.5, 0.9], rx: 0.03, rz: 0.05, joint: "tip" },
    ],
  };
};

/** The torso: from the pelvis, pinched at the waist, leaning forward to the shoulders, its shoulder line tilted down to the left. */
const TORSO: Tube = {
  name: "torso",
  sides: 10,
  rings: [
    { at: [0, 4.95, -0.02], rx: 0.62, rz: 0.36, joint: "hips" },
    { at: [0, 5.6, 0.0], rx: 0.48, rz: 0.31, joint: "waist" },
    { at: [0, 6.4, 0.12], rx: 0.58, rz: 0.37 },
    { at: [0, 7.2, 0.32], rx: 0.55, rz: 0.42, tilt: 0.12 },
    { at: [0, 7.82, 0.5], rx: 0.66, rz: 0.4, tilt: SHOULDER_DROP / 1.3, joint: "shoulders" },
    { at: [0, 8.12, 0.6], rx: 0.42, rz: 0.3, tilt: SHOULDER_DROP / 1.3 },
  ],
};

/** The shoulder blades, standing up behind the neck as two blunt points, the left lower with its shoulder. */
const blade = (s: 1 | -1): Tube => {
  const dy = (s * SHOULDER_DROP) / 3;
  return {
    name: s > 0 ? "blade.right" : "blade.left",
    sides: 5,
    rings: [
      { at: [s * 0.36, 7.5 + dy, 0.22], rx: 0.24, rz: 0.18 },
      { at: [s * 0.4, 8.3 + dy, 0.25], rx: 0.17, rz: 0.12 },
      { at: [s * 0.43, 8.72 + dy, 0.26], rx: 0.08, rz: 0.06, joint: "point" },
    ],
  };
};

/** The neck, thin and pushed forward of the chest. */
const NECK: Tube = {
  name: "neck",
  sides: 6,
  rings: [
    { at: [-0.02, 7.95, 0.7], rx: 0.17, rz: 0.17 },
    { at: [-0.06, 8.6, 1.0], rx: 0.14, rz: 0.14 },
    { at: [-0.1, 9.0, 1.12], rx: 0.13, rz: 0.13 },
  ],
};

/** The head: small (under a metre, a thirteenth of the height), long and narrow, cocked toward the low shoulder. */
const HEAD: Tube = {
  name: "head",
  sides: 8,
  rings: [
    { at: [-0.1, 8.95, 1.15], rx: 0.15, rz: 0.17, joint: "jaw" },
    { at: [-0.13, 9.2, 1.2], rx: 0.21, rz: 0.25 },
    { at: [-0.17, 9.5, 1.2], rx: 0.2, rz: 0.24 },
    { at: [-0.2, 9.75, 1.17], rx: 0.13, rz: 0.15 },
    { at: [-0.22, 9.88, 1.14], rx: 0.05, rz: 0.06, joint: "crown" },
  ],
};

/** Every tube of the creature, in the order they are laid. */
export const CREATURE_TUBES: readonly Tube[] = [foot(1), foot(-1), leg(1), leg(-1), TORSO, blade(1), blade(-1), arm(1), arm(-1), NECK, HEAD];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A tube's corners: each ring an ellipse in the plane across the tube there (its direction the mean of the segments either side), `rx` along
 * the creature's right as it is laid in that plane and `rz` across it; a ring's `tilt` lifts its corners by their distance to its right.
 */
function ringsOf(t: Tube): Vec3[][] {
  const out: Vec3[][] = [];
  const n = t.rings.length;
  for (let i = 0; i < n; i++) {
    const r = t.rings[i]!;
    const along = unit(sub(t.rings[Math.min(n - 1, i + 1)]!.at, t.rings[Math.max(0, i - 1)]!.at));
    const right = unit(sub([1, 0, 0], [along[0] * along[0], along[0] * along[1], along[0] * along[2]]));
    const across = cross(right, along);
    const ring: Vec3[] = [];
    for (let k = 0; k < t.sides; k++) {
      const a = (k / t.sides) * Math.PI * 2;
      const u = Math.cos(a) * r.rx;
      const v = Math.sin(a) * r.rz;
      const lift = (r.tilt ?? 0) * u * right[0];
      ring.push([r.at[0] + right[0] * u + across[0] * v, r.at[1] + right[1] * u + across[1] * v + lift, r.at[2] + right[2] * u + across[2] * v]);
    }
    out.push(ring);
  }
  return out;
}

/** Lays one tube: its sides as one smooth grid, the seam closed on its first corner, and a flat cap at each end. */
function layTube(b: MeshBuilder, t: Tube): void {
  const rings = ringsOf(t);
  const rows = rings.map((ring) => [...ring, ring[0]!]);
  b.grid(rows, t.rings.map((r) => r.at), { colour: CREATURE_COLOUR });
  const first = rings[0]!;
  const last = rings[rings.length - 1]!;
  b.poly(first, sub(t.rings[0]!.at, t.rings[1]!.at), CREATURE_COLOUR);
  b.poly(last, sub(t.rings[t.rings.length - 1]!.at, t.rings[t.rings.length - 2]!.at), CREATURE_COLOUR);
}

/** The creature in its own frame (soles at y = 0, facing +z, its right +x): one mesh of every tube. */
export function creatureGeometry(): MeshArrays {
  const b = new MeshBuilder();
  withMat("painted", () => {
    for (const t of CREATURE_TUBES) layTube(b, t);
  });
  const g = b.finish();
  // The soles to the ground: the lowest corner at exactly 0.
  let low = Infinity;
  for (let i = 1; i < g.positions.length; i += 3) low = Math.min(low, g.positions[i] as number);
  for (let i = 1; i < g.positions.length; i += 3) g.positions[i] = (g.positions[i] as number) - low;
  return g;
}

/**
 * The creature stood at `at` (its soles' height there), facing `facing` (a direction in the ground's plane, any length): its own frame turned
 * so +z is the facing and +x its right, which is the facing turned a quarter toward the world's +x from +z (a turn, so the winding holds).
 */
export function placeCreature(g: MeshArrays, at: { x: number; y: number; z: number }, facing: { x: number; z: number }): MeshArrays {
  const l = Math.hypot(facing.x, facing.z);
  const f: Vec3 = [facing.x / l, 0, facing.z / l];
  // The right is up crossed with the facing: (fz, 0, -fx). Facing +z it is +x; the frame (right, up, facing) is a turn of the world's.
  const r: Vec3 = cross([0, 1, 0], f);
  if (dot(cross(r, [0, 1, 0]), f) < 0.999) throw new Error("the creature's frame is not a turn");
  const positions = new Float32Array(g.positions.length);
  const normals = new Float32Array(g.normals.length);
  for (let i = 0; i < g.positions.length; i += 3) {
    const x = g.positions[i] as number;
    const y = g.positions[i + 1] as number;
    const z = g.positions[i + 2] as number;
    positions[i] = at.x + r[0] * x + f[0] * z;
    positions[i + 1] = at.y + y;
    positions[i + 2] = at.z + r[2] * x + f[2] * z;
    const nx = g.normals[i] as number;
    const ny = g.normals[i + 1] as number;
    const nz = g.normals[i + 2] as number;
    normals[i] = r[0] * nx + f[0] * nz;
    normals[i + 1] = ny;
    normals[i + 2] = r[2] * nx + f[2] * nz;
  }
  return { ...g, positions, normals };
}

/**
 * The body drawn near (the cold open's, which comes to 6 m in rain and near dark; the street film's is `creatureGeometry`, untouched):
 * the same tubes with more sides (`NEAR_SIDES`: 12 about the limbs, neck and shoulder blades, 16 about the torso and head) and a ring
 * between each two of theirs (on a Catmull-Rom curve through their centres, widths and tilt between), cut at the joints into the parts
 * the skeleton turns (`creatureSkeleton.ts`). Where a cut lies inside the body, each part is domed past it by two shrinking rings
 * (`DOME`) that lie inside its neighbour at rest, so a joint turned shows a knuckle and never a hole.
 */
export const NEAR_SIDES = Object.freeze({ limb: 12, body: 16 });

/** The dome past a cut: each ring as (its distance past the cut, its width), as shares of the cut ring's mean half width. */
const DOME: readonly (readonly [number, number])[] = [[0.35, 0.85], [0.62, 0.5]];

/** A ring of a tube by its joint's name, or by its number among the tube's own rings (negative from the last). */
type RingAt = string | number;
/** A run of a tube's rings, from one to another, domed past either end (`dome`) where that end is a cut inside the body. */
type Cut = { readonly tube: string; readonly from: RingAt; readonly to: RingAt; readonly dome?: readonly [boolean, boolean] };
/** A part of the body drawn near: its name, its runs of tubes (the first its own, whose sides it has), and the ring its joint turns it about (none for the root). */
type PartPlan = { readonly name: string; readonly cuts: readonly Cut[]; readonly pivot: { readonly tube: string; readonly at: RingAt } | null };

const sideName = (s: 1 | -1): "right" | "left" => (s > 0 ? "right" : "left");
const armParts = (s: 1 | -1): PartPlan[] => {
  const tube = `arm.${sideName(s)}`;
  return [
    { name: `arm.upper.${sideName(s)}`, cuts: [{ tube, from: 0, to: "elbow", dome: [false, true] }], pivot: { tube, at: "shoulder" } },
    { name: `arm.lower.${sideName(s)}`, cuts: [{ tube, from: "elbow", to: "wrist", dome: [true, true] }], pivot: { tube, at: "elbow" } },
    { name: `hand.${sideName(s)}`, cuts: [{ tube, from: "wrist", to: -1, dome: [true, false] }], pivot: { tube, at: "wrist" } },
  ];
};
const legParts = (s: 1 | -1): PartPlan[] => {
  const tube = `leg.${sideName(s)}`;
  return [
    // The thigh domed at the hip too: it turns there inside the pelvis.
    { name: `thigh.${sideName(s)}`, cuts: [{ tube, from: "knee", to: -1, dome: [true, true] }], pivot: { tube, at: "hip" } },
    { name: `shin.${sideName(s)}`, cuts: [{ tube, from: 0, to: "knee", dome: [false, true] }, { tube: `foot.${sideName(s)}`, from: 0, to: -1 }], pivot: { tube, at: "knee" } },
  ];
};

/** The parts, the root first and each after the part it hangs from. */
const PARTS: readonly PartPlan[] = [
  { name: "pelvis", cuts: [{ tube: "torso", from: 0, to: "waist", dome: [false, true] }], pivot: null },
  {
    name: "chest",
    cuts: [{ tube: "torso", from: "waist", to: -1, dome: [true, false] }, { tube: "blade.right", from: 0, to: -1 }, { tube: "blade.left", from: 0, to: -1 }],
    pivot: { tube: "torso", at: "waist" },
  },
  { name: "neck", cuts: [{ tube: "neck", from: 0, to: -1 }], pivot: { tube: "neck", at: 0 } },
  { name: "head", cuts: [{ tube: "head", from: 0, to: -1 }], pivot: { tube: "head", at: "jaw" } },
  ...armParts(1),
  ...armParts(-1),
  ...legParts(1),
  ...legParts(-1),
];

/** A part of the body drawn near: its name, the sides of its own tube, the point its joint turns it about (the origin for the root), and its mesh, all in the creature's frame. */
export type NearPart = { readonly name: string; readonly sides: number; readonly pivot: Vec3; readonly geometry: MeshArrays };

const tubeNamed = (name: string): Tube => {
  const t = CREATURE_TUBES.find((c) => c.name === name);
  if (t === undefined) throw new Error(`the creature has no tube ${name}`);
  return t;
};
/** The number among a tube's own rings of `at`. */
const ringIndex = (t: Tube, at: RingAt): number => {
  const i = typeof at === "number" ? (at < 0 ? t.rings.length + at : at) : t.rings.findIndex((r) => r.joint === at);
  if (i < 0 || i >= t.rings.length) throw new Error(`the creature's ${t.name} has no ring ${String(at)}`);
  return i;
};
const nearSides = (t: Tube): number => (t.name === "torso" || t.name === "head" ? NEAR_SIDES.body : NEAR_SIDES.limb);
/** A Catmull-Rom point between `b` and `c` at `u`, with `a` before and `d` after. */
const catmull = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, u: number): Vec3 => {
  const u2 = u * u;
  const u3 = u2 * u;
  const at = (k: 0 | 1 | 2): number => 0.5 * (2 * b[k] + (-a[k] + c[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * u3);
  return [at(0), at(1), at(2)];
};
/** A tube with its near sides and a ring between each two of its own: its own ring `i` is the refined tube's `2 i`. */
function refined(t: Tube): Tube {
  const rings: Ring[] = [];
  const n = t.rings.length;
  for (let i = 0; i < n; i++) {
    const r = t.rings[i]!;
    rings.push(r);
    if (i === n - 1) break;
    const next = t.rings[i + 1]!;
    const at = catmull(t.rings[Math.max(0, i - 1)]!.at, r.at, next.at, t.rings[Math.min(n - 1, i + 2)]!.at, 0.5);
    rings.push({ at, rx: (r.rx + next.rx) / 2, rz: (r.rz + next.rz) / 2, tilt: ((r.tilt ?? 0) + (next.tilt ?? 0)) / 2 });
  }
  return { name: t.name, sides: nearSides(t), rings };
}

/** Rings past a cut ring: its corners drawn in toward a centre that moves on along `axis` (unit), by `DOME`. */
function domeRings(ring: readonly Vec3[], centre: Vec3, axis: Vec3, r: number): { rings: Vec3[][]; centres: Vec3[] } {
  const rings: Vec3[][] = [];
  const centres: Vec3[] = [];
  for (const [out, width] of DOME) {
    const c: Vec3 = [centre[0] + axis[0] * out * r, centre[1] + axis[1] * out * r, centre[2] + axis[2] * out * r];
    rings.push(ring.map((p): Vec3 => [c[0] + (p[0] - centre[0]) * width, c[1] + (p[1] - centre[1]) * width, c[2] + (p[2] - centre[2]) * width]));
    centres.push(c);
  }
  return { rings, centres };
}

/** Lays one run of a refined tube: its rings from `i0` to `i1` (with the domes asked for) as one smooth grid, a flat cap at each end. */
function layRun(b: MeshBuilder, t: Tube, all: Vec3[][], i0: number, i1: number, domed: readonly [boolean, boolean]): void {
  const rings: Vec3[][] = all.slice(i0, i1 + 1);
  const centres: Vec3[] = t.rings.slice(i0, i1 + 1).map((r) => r.at);
  const meanR = (i: number): number => (t.rings[i]!.rx + t.rings[i]!.rz) / 2;
  if (domed[0]) {
    const d = domeRings(all[i0]!, t.rings[i0]!.at, unit(sub(t.rings[i0]!.at, t.rings[i0 + 1]!.at)), meanR(i0));
    rings.unshift(...d.rings.reverse());
    centres.unshift(...d.centres.reverse());
  }
  if (domed[1]) {
    const d = domeRings(all[i1]!, t.rings[i1]!.at, unit(sub(t.rings[i1]!.at, t.rings[i1 - 1]!.at)), meanR(i1));
    rings.push(...d.rings);
    centres.push(...d.centres);
  }
  b.grid(rings.map((ring) => [...ring, ring[0]!]), centres, { colour: CREATURE_COLOUR });
  b.poly(rings[0]!, sub(centres[0]!, centres[1]!), CREATURE_COLOUR);
  b.poly(rings[rings.length - 1]!, sub(centres[centres.length - 1]!, centres[centres.length - 2]!), CREATURE_COLOUR);
}

/** The body drawn near, as its parts (`PARTS`), soles at y = 0. */
export function creatureNearParts(): NearPart[] {
  const tubes = new Map<string, { t: Tube; corners: Vec3[][] }>();
  const near = (name: string): { t: Tube; corners: Vec3[][] } => {
    let got = tubes.get(name);
    if (got === undefined) {
      const t = refined(tubeNamed(name));
      got = { t, corners: ringsOf(t) };
      tubes.set(name, got);
    }
    return got;
  };
  const parts = PARTS.map((plan) => {
    const b = new MeshBuilder();
    withMat("painted", () => {
      for (const cut of plan.cuts) {
        const own = tubeNamed(cut.tube);
        const { t, corners } = near(cut.tube);
        layRun(b, t, corners, 2 * ringIndex(own, cut.from), 2 * ringIndex(own, cut.to), cut.dome ?? [false, false]);
      }
    });
    const pivot: Vec3 = plan.pivot === null ? [0, 0, 0] : tubeNamed(plan.pivot.tube).rings[ringIndex(tubeNamed(plan.pivot.tube), plan.pivot.at)]!.at;
    return { name: plan.name, sides: nearSides(tubeNamed(plan.cuts[0]!.tube)), pivot, geometry: b.finish() };
  });
  // The soles to the ground: the lowest corner of them all at exactly 0, the joints' pivots with them.
  let low = Infinity;
  for (const p of parts) for (let i = 1; i < p.geometry.positions.length; i += 3) low = Math.min(low, p.geometry.positions[i] as number);
  return parts.map((p) => {
    for (let i = 1; i < p.geometry.positions.length; i += 3) p.geometry.positions[i] = (p.geometry.positions[i] as number) - low;
    return { ...p, pivot: p.name === "pelvis" ? p.pivot : [p.pivot[0], p.pivot[1] - low, p.pivot[2]] };
  });
}

/** A short stable hash (FNV-1a, 8 hex digits) of a creature's corners to the millimetre and its triangles: what the film's digest folds in. */
export function creatureDigest(g: MeshArrays = creatureGeometry()): string {
  let h = 0x811c9dc5;
  const mix = (n: number): void => {
    h ^= n & 0xffff;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= (n >>> 16) & 0xffff;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  for (const v of g.positions) mix(Math.round(v * 1000));
  for (const v of g.indices) mix(v);
  for (const v of g.colors) mix(Math.round(v * 1000));
  return h.toString(16).padStart(8, "0");
}
