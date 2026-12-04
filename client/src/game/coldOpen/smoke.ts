/**
 * The creature's smoke: thin black streams that run down from its shoulders and its head to the ground, and the pool they make under it.
 * Both grow with each visit: the streams thicker, the pool from a metre across at the first visit to five at the seventh (`smokeSize`).
 * Near black, darker than the street, and never lit: it gives off its own dark colour alone, and the air (the fog, the rain's veil) lies over it.
 *
 * - **Made once.** A stream is a unit tube a metre long from its foot, thin at its source and thickening toward the ground
 *   (`streamGeometry`), and the pool a unit dome on the ground, a metre across from its middle (`poolGeometry`); the cold open's renderer
 *   part (`creatureParts.ts`) makes one mesh of each stream and one of the pool when the scene is made, and nothing after.
 * - **Placed each frame** with the posed body (`streamPlaces`, from `posePlaces`' segment places): each stream from its source on the
 *   segment as posed (the shoulders' tops, under the jaw), so it follows the twitching, down to its foot on the ground under the figure
 *   (in the pool even at its smallest), turned and scaled to reach; the pool at
 *   the figure's feet (`poolPlace`). Into what it is handed, with nothing new made.
 * - **Moved in its shader** (`shaders/smoke.wgsl`): the streams' pattern runs down them and the pool's edge drifts, by a clock the side
 *   runs by played time (`stepSmoke`: still in a pause, at `SMOKE.calmDrift` of its speed under calm), written to its materials' buffers
 *   (`smokePlugin`). It is slightly see-through where a stream is thin and solid in the pool.
 * - **Cost**: four draws (three streams and the pool), `SMOKE_TRIANGLES` triangles, and a clock written to two materials a frame.
 */
import type { MaterialPlugin } from "@babylonjs/lite";
import type { Placed, SmokeStage } from "./director.js";
import type { Rgb, Vec3 } from "../town/meshBuilder.js";
import type { SegmentPlace, Skeleton } from "./creatureSkeleton.js";
import smokeSource from "./shaders/smoke.wgsl?raw";

export type { SmokeStage };

/**
 * The smoke's numbers. `poolFirst` and `poolLast`: the pool's width across at the first visit and the last (m); `streamFirst` and
 * `streamLast`: a stream's half width at its thickest, its foot (m); `top`: its half width at its source, a share of that; `moundFirst` and
 * `moundLast`: how high the pool stands at its middle (m); `lift`: how far its feet and the pool's rim stand off the ground (m); `calmDrift`: its clock's speed
 * under calm, a share of its full speed; the meshes' rings and sides.
 */
export const SMOKE = Object.freeze({
  poolFirst: 1,
  poolLast: 5,
  streamFirst: 0.025,
  streamLast: 0.16,
  top: 0.3,
  moundFirst: 0.04,
  moundLast: 0.22,
  lift: 0.02,
  calmDrift: 0.15,
  streamRings: 14,
  streamSides: 8,
  poolRings: 6,
  poolSides: 24,
});

/** The visits the smoke grows over. */
const VISITS = 7;

/** Its colour, linear: near black, a little colder than the creature's (`CREATURE_COLOUR`) and under a third of it, since nothing lights it. */
export const SMOKE_COLOUR: Rgb = [0.0045, 0.0042, 0.0055];

/** The smoke's size at visit `n` (1 to 7; others held to them): the pool across, a stream's half width at its foot, the pool's height. */
export type SmokeSize = { pool: number; stream: number; mound: number };
export function smokeSize(n: number): SmokeSize {
  return { pool: poolAcross(n), stream: streamWidth(n), mound: moundOf(n) };
}
/** How far through the visits `n` is, 0 at the first to 1 at the last. */
const shareOf = (n: number): number => (Math.min(Math.max(n, 1), VISITS) - 1) / (VISITS - 1);
/** `smokeSize`'s three, each alone, so a frame makes nothing to read them. */
const poolAcross = (n: number): number => SMOKE.poolFirst + (SMOKE.poolLast - SMOKE.poolFirst) * shareOf(n);
const streamWidth = (n: number): number => SMOKE.streamFirst + (SMOKE.streamLast - SMOKE.streamFirst) * shareOf(n);
const moundOf = (n: number): number => SMOKE.moundFirst + (SMOKE.moundLast - SMOKE.moundFirst) * shareOf(n);

/** The smoke on the stage stepped by `dt` of play at visit `n`: its size's visit, and its clock (slower under calm). In place. */
export function stepSmoke(s: SmokeStage, dt: number, n: number, calm: boolean): void {
  s.visit = n;
  s.clock += dt * (calm ? SMOKE.calmDrift : 1);
}

/**
 * A stream's source: its name, the segment it runs from and where on it, from the segment's pivot, in the creature's frame at rest (m);
 * and its foot, where it meets the ground (x and z in the creature's frame, under the figure, m: within the pool at its smallest).
 */
export type SmokeSource = { readonly name: string; readonly segment: string; readonly from: Vec3; readonly foot: readonly [number, number] };
/**
 * The shoulders' tops, a little behind the joint, their streams running down the front of the thighs to the ground between the feet; and
 * the head under the jaw, at its front, its stream hanging in front of the body.
 */
export const SMOKE_SOURCES: readonly SmokeSource[] = [
  { name: "shoulder.right", segment: "arm.upper.right", from: [-0.05, 0.22, -0.06], foot: [0.25, 0.4] },
  { name: "shoulder.left", segment: "arm.upper.left", from: [0.05, 0.22, -0.06], foot: [-0.25, 0.4] },
  { name: "head", segment: "head", from: [0, 0.08, 0.17], foot: [-0.05, 0.42] },
];

/** Where a unit stream or the unit pool is put: a segment's place and turn, and its scaling across, along and through. */
export type SmokePlace = SegmentPlace & { sx: number; sy: number; sz: number };

/** A mesh's arrays as the smoke's meshes are made: no colours (its colour is its shader's), the uv its shader reads. */
export type SmokeArrays = { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array };

let tube: SmokeArrays | null = null;
let dome: SmokeArrays | null = null;

/**
 * The unit stream, made once: a tube from its foot at the origin up +y to its source at 1, `SMOKE.top` as wide there as at its foot (1),
 * a little uneven along it, closed at its source in a point and open at its foot (which lies in the pool). Its uv: the way around (0 to 1,
 * the seam's corners twice), and the way up (0 at its foot, 1 at its source).
 */
export function streamGeometry(): SmokeArrays {
  if (tube !== null) return tube;
  const { streamRings: rings, streamSides: sides } = SMOKE;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const radius = (t: number): number => (1 + (SMOKE.top - 1) * t) * (1 + 0.12 * Math.sin(t * 19 + 0.7) * (1 - t));
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    const r = radius(t);
    // The slope of the side, so the normal leans up as the tube narrows.
    const dt = 1 / (rings - 1);
    const slope = (radius(Math.max(0, t - dt)) - radius(Math.min(1, t + dt))) / (t === 0 || t === 1 ? dt : 2 * dt);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      positions.push(r * c, t, r * s);
      const n = Math.hypot(1, slope);
      normals.push(c / n, slope / n, s / n);
      uvs.push(j / sides, t);
    }
  }
  const row = sides + 1;
  for (let k = 0; k < rings - 1; k++) {
    for (let j = 0; j < sides; j++) {
      const a = k * row + j;
      const b = a + row;
      // Wound outward, as the renderer's front faces are.
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // The point at its source.
  const tip = positions.length / 3;
  positions.push(0, 1, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 1);
  const last = (rings - 1) * row;
  for (let j = 0; j < sides; j++) indices.push(last + j, tip, last + j + 1);
  tube = { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
  return tube;
}

/**
 * The unit pool, made once: a low dome a metre from its middle to its rim, a metre high at its middle (scaled down to its height),
 * falling to nothing at its rim. Its uv: the way around (0 to 1), and the way out (0 at its middle, 1 at its rim).
 */
export function poolGeometry(): SmokeArrays {
  if (dome !== null) return dome;
  const { poolRings: rings, poolSides: sides } = SMOKE;
  const positions: number[] = [0, 1, 0];
  const normals: number[] = [0, 1, 0];
  const uvs: number[] = [0.5, 0];
  const indices: number[] = [];
  const row = sides + 1;
  for (let k = 1; k <= rings; k++) {
    const r = k / rings;
    const h = (1 - r * r) * (1 - r * r);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      positions.push(r * Math.cos(a), h, r * Math.sin(a));
      normals.push(0, 1, 0);
      uvs.push(j / sides, r);
    }
  }
  // The middle's fan, then the rings out to the rim, wound to face up.
  for (let j = 0; j < sides; j++) indices.push(0, 1 + j + 1, 1 + j);
  for (let k = 0; k < rings - 1; k++) {
    for (let j = 0; j < sides; j++) {
      const a = 1 + k * row + j;
      const b = a + row;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  dome = { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
  return dome;
}

/** The smoke's triangles: three streams and the pool. */
export const SMOKE_TRIANGLES = (3 * streamGeometry().indices.length + poolGeometry().indices.length) / 3;

/** Segment `i`'s place in `places` with the point `v` of the creature's frame (at rest) on it: where it stands in the world, into `out`. */
function onSegment(place: SegmentPlace, v: Vec3, out: number[]): void {
  const { qx: x, qy: y, qz: z, qw: w } = place;
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  out[0] = place.x + v[0] + 2 * (w * cx + y * cz - z * cy);
  out[1] = place.y + v[1] + 2 * (w * cy + z * cx - x * cz);
  out[2] = place.z + v[2] + 2 * (w * cz + x * cy - y * cx);
}

/** Each source's segment's index in a skeleton, and its point there and its foot's in the creature's frame, found once per skeleton. */
type Sources = { index: number[]; at: Vec3[]; foot: Vec3[] };
const SOURCES = new WeakMap<Skeleton, Sources>();
function sourcesOf(s: Skeleton): Sources {
  const got = SOURCES.get(s);
  if (got !== undefined) return got;
  const index: number[] = [];
  const at: Vec3[] = [];
  const foot: Vec3[] = [];
  for (const src of SMOKE_SOURCES) {
    const i = s.segments.findIndex((g) => g.name === src.segment);
    if (i < 0) throw new Error(`the skeleton has no ${src.segment} for the smoke`);
    const p = s.segments[i]!.pivot;
    const v: Vec3 = [p[0] + src.from[0], p[1] + src.from[1], p[2] + src.from[2]];
    index.push(i);
    at.push(v);
    foot.push([src.foot[0], SMOKE.lift, src.foot[1]]);
  }
  const made = { index, at, foot };
  SOURCES.set(s, made);
  return made;
}

const top = [0, 0, 0];
const foot = [0, 0, 0];

/**
 * The streams placed for the skeleton `s` posed at `places` (`posePlaces`; the root first), at visit `n`'s size: each from its foot on the
 * ground under the figure, turned so its +y runs to its source on its segment as posed, as long as that and as wide as the visit's
 * streams. Into `out` (nothing new made where it has them).
 */
export function streamPlaces(s: Skeleton, places: readonly SegmentPlace[], n: number, out: SmokePlace[]): SmokePlace[] {
  const src = sourcesOf(s);
  const root = places[0]!;
  const w = streamWidth(n);
  for (let k = 0; k < src.index.length; k++) {
    onSegment(places[src.index[k]!]!, src.at[k]!, top);
    onSegment(root, src.foot[k]!, foot);
    const dx = top[0]! - foot[0]!;
    const dy = top[1]! - foot[1]!;
    const dz = top[2]! - foot[2]!;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let p = out[k];
    if (p === undefined) {
      p = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy: 1, sz: 1 };
      out[k] = p;
    }
    p.x = foot[0]!;
    p.y = foot[1]!;
    p.z = foot[2]!;
    // The shortest turn of +y onto the stream's way up (which is always up: its source stands metres over its foot).
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    const qx = uz;
    const qz = -ux;
    const qw = 1 + uy;
    const m = Math.sqrt(qx * qx + qz * qz + qw * qw);
    p.qx = qx / m;
    p.qy = 0;
    p.qz = qz / m;
    p.qw = qw / m;
    p.sx = w;
    p.sy = len;
    p.sz = w;
  }
  out.length = src.index.length;
  return out;
}

/** The pool placed under the figure at `at` for visit `n`: at its feet, its rim just off the ground, as wide and as high as the visit's. Into `out`. */
export function poolPlace(at: Placed, n: number, out: SmokePlace): SmokePlace {
  const across = poolAcross(n);
  out.x = at.x;
  out.y = at.y + SMOKE.lift;
  out.z = at.z;
  out.qx = 0;
  out.qy = Math.sin(at.yaw / 2);
  out.qz = 0;
  out.qw = Math.cos(at.yaw / 2);
  out.sx = across / 2;
  out.sy = moundOf(n);
  out.sz = across / 2;
  return out;
}

/** The shader's two parts: what it defines, and its body before the lights. */
const [SMOKE_DEFINITIONS, SMOKE_BODY] = ((): [string, string] => {
  const bare = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, " ").trim();
  const cut = smokeSource.indexOf("/*@body*/");
  if (cut < 0) throw new Error("the smoke's shader has no body marker");
  const colour = SMOKE_COLOUR.map((c) => c.toFixed(5)).join(",");
  return [bare(smokeSource.slice(0, cut)), bare(smokeSource.slice(cut)).replace("__COLOUR__", colour)];
})();

/**
 * The smoke's own plugin on its material: its definitions, and its body before the lights for the streams or the pool (`kind`), reading
 * the clock from the material's buffer (`smokeClock`, written from `held.clock`), so its motion is the shader's and nothing is made again.
 * Its priority stands it before the air's (900), which fogs what it gives off.
 */
export function smokePlugin(kind: "stream" | "pool", held: { readonly clock: number }): MaterialPlugin {
  const body = SMOKE_BODY.replace("__POOL__", kind === "pool" ? "true" : "false");
  return {
    name: "ColdSmoke",
    priority: 100,
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: SMOKE_DEFINITIONS, CUSTOM_FRAGMENT_BEFORE_LIGHTS: body } : null),
    getUniforms: () => ({ ubo: [{ name: "smokeClock", type: "f32" }] }),
    writeUbo(data, offsets) {
      const at = offsets.get("smokeClock");
      if (at !== undefined) data[at / 4] = held.clock;
    },
  };
}
