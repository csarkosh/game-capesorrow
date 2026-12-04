/**
 * The creature's smoke: thin black streams that run down from its shoulders and its head to the ground, and the pool they make under it.
 * Both grow with each visit: the streams thicker, the pool from a metre across at the first visit to five at the seventh (`smokeSize`).
 * Near black, darker than the street, and never lit: it gives off its own dark colour alone, and the air (the fog, the rain's veil) lies over it.
 *
 * - **Two meshes, made once.** The three streams are one mesh of ribbons, each `SMOKE.streamRings` rings of two vertices (`streamGeometry`),
 *   and the pool a square grid over its disc (`poolGeometry`); the cold open's renderer part (`creatureParts.ts`) makes them when the scene
 *   is made, and nothing after. Both stand in the world as their vertices say, with no matrix of their own, so the renderer's normals
 *   (the vertices' own, turned by the mesh's matrix) are never stretched; and nothing the shader draws reads a normal.
 * - **The streams, written in place each frame** (`streamPositions`): each runs through points held on the posed body (`SMOKE_STREAMS`:
 *   from the shoulder's top or under the jaw, down the front of the chest, the pelvis and the legs, to its foot on the ground in the pool's
 *   solid part), so it bends with the chest and the legs as they twitch and stays clear of them; between its points a smooth curve, and at
 *   each ring a ribbon turned square to the eye, as wide as the visit's streams at its foot and narrower toward its source.
 * - **The pool, laid on the ground** (`drapePool`): its grid's heights read from the drawn ground under it, once at each of its points,
 *   in the frame after the figure stands somewhere new (never the frame it appears in), each vertex at the highest of the points about it,
 *   so no triangle goes under a slope or a curb; at a curb's face it rises against it over a cell or two.
 * - **Moved in its shader** (`shaders/smoke.wgsl`): the streams' pattern runs down them and the pool's edge drifts, by a clock the side
 *   runs by played time (`stepSmoke`: still in a pause, at `SMOKE.calmDrift` of its speed under calm), written to its materials' buffers
 *   with the pool's radius (`smokePlugin`). It is slightly see-through where a stream is thin and solid in the pool.
 * - Every triangle is wound by the engine's rule (the turn from its first edge to its second runs against the face's outward side): the
 *   pool's fronts face up and each ribbon's the eye.
 * - **Cost**: two draws, `SMOKE_TRIANGLES` triangles, the streams' 96 vertices sent each frame, the pool's grid sent and its ground read
 *   (its `poolGrid^2` points) once each place the figure stands at, and a clock written to two materials a frame.
 */
import type { MaterialPlugin } from "@babylonjs/lite";
import type { SmokeStage } from "./director.js";
import type { Rgb, Vec3 } from "../town/meshBuilder.js";
import type { SegmentPlace, Skeleton } from "./creatureSkeleton.js";
import smokeSource from "./shaders/smoke.wgsl?raw";

export type { SmokeStage };

/**
 * The smoke's numbers. `poolFirst` and `poolLast`: the pool's width across at the first visit and the last (m); `streamFirst` and
 * `streamLast`: a stream's half width at its thickest, its foot (m); `top`: its half width at its source, a share of that; `solid`: the
 * share of the pool's radius that is solid (its edge's noise begins past it); `lift`: how far the pool and the streams' feet stand off the
 * ground (m); `calmDrift`: its clock's speed under calm, a share of its full speed; `streamRings`: a stream's rings; `poolGrid`: the
 * pool's vertices along each side of its square.
 */
export const SMOKE = Object.freeze({
  poolFirst: 1,
  poolLast: 5,
  streamFirst: 0.025,
  streamLast: 0.16,
  top: 0.3,
  solid: 0.4,
  lift: 0.02,
  calmDrift: 0.15,
  streamRings: 16,
  poolGrid: 21,
});

/** The visits the smoke grows over. */
const VISITS = 7;

/** Its colour, linear: near black, a little colder than the creature's (`CREATURE_COLOUR`) and under a third of it, since nothing lights it. */
export const SMOKE_COLOUR: Rgb = [0.0045, 0.0042, 0.0055];

/**
 * The smoke's meshes' opacity at the figure's whole: never 1, so that the renderer makes their blended draws once, when the scene is made,
 * and no fade of the figure crossing 1 asks it for another while a visit is on the screen.
 */
export const SMOKE_OPACITY = 0.999;

/** The smoke's size at visit `n` (1 to 7; others held to them): the pool across, and a stream's half width at its foot. */
export type SmokeSize = { pool: number; stream: number };
export function smokeSize(n: number): SmokeSize {
  return { pool: poolAcross(n), stream: streamWidth(n) };
}
/** How far through the visits `n` is, 0 at the first to 1 at the last. */
const shareOf = (n: number): number => (Math.min(Math.max(n, 1), VISITS) - 1) / (VISITS - 1);
/** `smokeSize`'s two, each alone, so a frame makes nothing to read them. */
const poolAcross = (n: number): number => SMOKE.poolFirst + (SMOKE.poolLast - SMOKE.poolFirst) * shareOf(n);
const streamWidth = (n: number): number => SMOKE.streamFirst + (SMOKE.streamLast - SMOKE.streamFirst) * shareOf(n);

/** The smoke on the stage stepped by `dt` of play at visit `n`: its size's visit, and its clock (slower under calm). In place. */
export function stepSmoke(s: SmokeStage, dt: number, n: number, calm: boolean): void {
  s.visit = n;
  s.clock += dt * (calm ? SMOKE.calmDrift : 1);
}

/**
 * A stream: its name, and the points it runs through from its source down to its foot, each held on a segment of the body (the creature's
 * frame at rest, soles at 0, facing +z, its right +x; m). The foot is on the root at the ground (its height is `SMOKE.lift`), within the
 * pool's solid part at its smallest. The points stand clear of the body at rest by more than a stream's width, in front of it, so the
 * stream hangs down the front of the chest and the legs (the left shoulder carried lower than the right).
 */
export type SmokeStream = { readonly name: string; readonly points: readonly (readonly [string, Vec3])[] };
export const SMOKE_STREAMS: readonly SmokeStream[] = [
  {
    name: "shoulder.right",
    points: [
      ["chest", [0.62, 8.05, 0.72]], ["chest", [0.52, 7.3, 0.92]], ["chest", [0.46, 6.4, 0.66]], ["pelvis", [0.4, 5.4, 0.48]],
      ["thigh.right", [0.42, 3.95, 0.48]], ["shin.right", [0.4, 2.6, 0.52]], ["shin.right", [0.28, 1.2, 0.36]], ["pelvis", [0.12, 0, 0.14]],
    ],
  },
  {
    name: "shoulder.left",
    points: [
      ["chest", [-0.62, 7.8, 0.72]], ["chest", [-0.52, 7.05, 0.92]], ["chest", [-0.46, 6.3, 0.66]], ["pelvis", [-0.4, 5.4, 0.48]],
      ["thigh.left", [-0.42, 3.95, 0.48]], ["shin.left", [-0.4, 2.6, 0.52]], ["shin.left", [-0.28, 1.2, 0.36]], ["pelvis", [-0.12, 0, 0.14]],
    ],
  },
  {
    name: "head",
    points: [
      ["head", [-0.1, 9.07, 1.48]], ["neck", [-0.08, 8.4, 1.46]], ["chest", [-0.06, 7.6, 1.12]], ["chest", [-0.04, 6.6, 0.78]],
      ["pelvis", [-0.02, 5.3, 0.52]], ["pelvis", [0, 3.6, 0.5]], ["pelvis", [0, 1.6, 0.42]], ["pelvis", [-0.02, 0, 0.16]],
    ],
  },
];

/** A mesh's arrays as the smoke's meshes are made: no colours (its colour is its shader's), the uv its shader reads. */
export type SmokeArrays = { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array };

let ribbons: SmokeArrays | null = null;
let grid: SmokeArrays | null = null;

/**
 * The streams' mesh, made once: for each stream `SMOKE.streamRings` rings from its foot to its source, each two vertices (its edges: uv.x
 * 0 and 1; uv.y 0 at the foot, 1 at the source), wound so the side turned to the eye is the front. Its positions are written in place
 * each frame (`streamPositions`); its normals face up and are read by nothing.
 */
export function streamGeometry(): SmokeArrays {
  if (ribbons !== null) return ribbons;
  const rings = SMOKE.streamRings;
  const count = SMOKE_STREAMS.length * rings * 2;
  const normals = new Float32Array(3 * count);
  const uvs = new Float32Array(2 * count);
  const indices: number[] = [];
  for (let k = 0; k < SMOKE_STREAMS.length; k++) {
    const base = k * rings * 2;
    for (let r = 0; r < rings; r++) {
      for (let e = 0; e < 2; e++) {
        const i = base + 2 * r + e;
        normals[3 * i + 1] = 1;
        uvs[2 * i] = e;
        uvs[2 * i + 1] = r / (rings - 1);
      }
      if (r === rings - 1) continue;
      // The ring's left (a) and right (b) as the eye sees them, and the ring over it (c, d): the turn of each runs away from the eye.
      const a = base + 2 * r;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  ribbons = { positions: new Float32Array(3 * count), normals, uvs, indices: new Uint32Array(indices) };
  return ribbons;
}

/**
 * The pool's mesh, made once: a square grid of `SMOKE.poolGrid` vertices a side, its uv from -1 to 1 across it (the disc drawn is where
 * the uv's length is under 1), its triangles only where they touch the disc, wound so their fronts face up. Its positions are written
 * when it is laid on the ground (`drapePool`).
 */
export function poolGeometry(): SmokeArrays {
  if (grid !== null) return grid;
  const g = SMOKE.poolGrid;
  const normals = new Float32Array(3 * g * g);
  const uvs = new Float32Array(2 * g * g);
  const unit = (i: number): number => -1 + (2 * i) / (g - 1);
  for (let j = 0; j < g; j++) {
    for (let i = 0; i < g; i++) {
      const v = j * g + i;
      normals[3 * v + 1] = 1;
      uvs[2 * v] = unit(i);
      uvs[2 * v + 1] = unit(j);
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < g - 1; j++) {
    for (let i = 0; i < g - 1; i++) {
      // A cell is laid where its nearest point to the middle is inside the disc.
      const nx = unit(i) * unit(i + 1) <= 0 ? 0 : Math.min(Math.abs(unit(i)), Math.abs(unit(i + 1)));
      const nz = unit(j) * unit(j + 1) <= 0 ? 0 : Math.min(Math.abs(unit(j)), Math.abs(unit(j + 1)));
      if (Math.hypot(nx, nz) >= 1) continue;
      const a = j * g + i;
      const b = a + 1;
      const c = a + g;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  grid = { positions: new Float32Array(3 * g * g), normals, uvs, indices: new Uint32Array(indices) };
  return grid;
}

/** The smoke's triangles: the three streams and the pool. */
export const SMOKE_TRIANGLES = (streamGeometry().indices.length + poolGeometry().indices.length) / 3;

/** Each stream point's segment's index in a skeleton, found once per skeleton; and room for the points as posed. */
type Work = { segment: Int32Array; posed: Float64Array; line: Float64Array };
const WORK = new WeakMap<Skeleton, Work>();
const POINTS = SMOKE_STREAMS[0]!.points.length;
function workOf(s: Skeleton): Work {
  const got = WORK.get(s);
  if (got !== undefined) return got;
  const segment = new Int32Array(SMOKE_STREAMS.length * POINTS);
  SMOKE_STREAMS.forEach((st, k) => {
    if (st.points.length !== POINTS) throw new Error(`the smoke's ${st.name} has ${st.points.length} points, not ${POINTS}`);
    st.points.forEach(([name], j) => {
      const i = s.segments.findIndex((g) => g.name === name);
      if (i < 0) throw new Error(`the skeleton has no ${name} for the smoke`);
      segment[k * POINTS + j] = i;
    });
  });
  const made = { segment, posed: new Float64Array(3 * POINTS), line: new Float64Array(3 * SMOKE.streamRings) };
  WORK.set(s, made);
  return made;
}

/** The point `v` of the creature's frame on a segment placed at `place`, into `out` at `o`. */
function onSegment(place: SegmentPlace, v: Vec3, out: Float64Array, o: number): void {
  const { qx: x, qy: y, qz: z, qw: w } = place;
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  out[o] = place.x + v[0] + 2 * (w * cx + y * cz - z * cy);
  out[o + 1] = place.y + v[1] + 2 * (w * cy + z * cx - x * cz);
  out[o + 2] = place.z + v[2] + 2 * (w * cz + x * cy - y * cx);
}

/** Axis `k` of point `j` of `p`'s `n` points (three numbers each), the ends held for points past them. */
function pointAt(p: Float64Array, n: number, j: number, k: number): number {
  return p[3 * Math.min(Math.max(j, 0), n - 1) + k] as number;
}

/** The Catmull-Rom curve through `p`'s points (three numbers each, `n` of them) at `s` (0 the first, n - 1 the last), axis `k`. */
function curve(p: Float64Array, n: number, s: number, k: number): number {
  const i = Math.min(Math.floor(s), n - 2);
  const u = s - i;
  const a = pointAt(p, n, i - 1, k);
  const b = pointAt(p, n, i, k);
  const c = pointAt(p, n, i + 1, k);
  const d = pointAt(p, n, i + 2, k);
  const u2 = u * u;
  return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u2 * u);
}

/**
 * The streams written for the skeleton `s` posed at `places` (`posePlaces`), seen from `eye`, at visit `n`'s width: each through its
 * points as posed, its rings from its foot (on the ground under the figure) to its source, each ring's two vertices across it square to
 * the eye, `SMOKE.top` as wide at its source as at its foot. Into `out` (the streams' mesh's positions), with nothing new made.
 */
export function streamPositions(s: Skeleton, places: readonly SegmentPlace[], eye: { readonly x: number; readonly y: number; readonly z: number }, n: number, out: Float32Array): Float32Array {
  const w = workOf(s);
  const rings = SMOKE.streamRings;
  const width = streamWidth(n);
  const line = w.line;
  for (let k = 0; k < SMOKE_STREAMS.length; k++) {
    const st = SMOKE_STREAMS[k]!;
    for (let j = 0; j < POINTS; j++) {
      onSegment(places[w.segment[k * POINTS + j] as number]!, st.points[j]![1], w.posed, 3 * j);
      // The foot on the ground the figure stands on.
      if (j === POINTS - 1) w.posed[3 * j + 1] = (places[0]!.y) + SMOKE.lift;
    }
    // The rings' middles, from the foot (ring 0, the last point) up to the source (the first).
    for (let r = 0; r < rings; r++) {
      const at = (POINTS - 1) * (1 - r / (rings - 1));
      for (let a = 0; a < 3; a++) line[3 * r + a] = curve(w.posed, POINTS, at, a);
    }
    let sx = 1;
    let sy = 0;
    let sz = 0;
    for (let r = 0; r < rings; r++) {
      const lo = Math.max(r - 1, 0);
      const hi = Math.min(r + 1, rings - 1);
      // Up the stream, and toward the eye: across is the one crossed with the other.
      const tx = (line[3 * hi] as number) - (line[3 * lo] as number);
      const ty = (line[3 * hi + 1] as number) - (line[3 * lo + 1] as number);
      const tz = (line[3 * hi + 2] as number) - (line[3 * lo + 2] as number);
      const px = line[3 * r] as number;
      const py = line[3 * r + 1] as number;
      const pz = line[3 * r + 2] as number;
      const ex = eye.x - px;
      const ey = eye.y - py;
      const ez = eye.z - pz;
      const cx = ty * ez - tz * ey;
      const cy = tz * ex - tx * ez;
      const cz = tx * ey - ty * ex;
      const m = Math.sqrt(cx * cx + cy * cy + cz * cz);
      // Seen straight along it (never at the eye's height), the ring before's way across.
      if (m > 1e-9) {
        sx = cx / m;
        sy = cy / m;
        sz = cz / m;
      }
      const half = width * (SMOKE.top + (1 - SMOKE.top) * (1 - r / (rings - 1)));
      const v = 3 * (k * rings * 2 + 2 * r);
      out[v] = px - sx * half;
      out[v + 1] = py - sy * half;
      out[v + 2] = pz - sz * half;
      out[v + 3] = px + sx * half;
      out[v + 4] = py + sy * half;
      out[v + 5] = pz + sz * half;
    }
  }
  return out;
}

/** The ground's heights the pool is laid by, at its grid's own points (made once). */
const heights = new Float64Array(SMOKE.poolGrid * SMOKE.poolGrid);

/**
 * The pool laid on `ground` under the figure at `at` for visit `n`: its grid across the visit's width about the figure's feet, the ground
 * read once at each of its points, and each vertex at the highest of them about it (its own and its eight neighbours': every corner of the
 * four cells it is a corner of) and `SMOKE.lift` over it. A step that cuts a cell leaves one of that cell's corners on its high side, and
 * every corner of the cell is raised to it, so no triangle lies under a curb, nor under a slope; into `out` (the pool's mesh's positions).
 */
export function drapePool(ground: (x: number, z: number) => number, at: { readonly x: number; readonly z: number }, n: number, out: Float32Array): Float32Array {
  const g = SMOKE.poolGrid;
  const reach = poolAcross(n) / 2;
  const step = (2 * reach) / (g - 1);
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) heights[j * g + i] = ground(at.x - reach + i * step, at.z - reach + j * step);
  for (let j = 0; j < g; j++) {
    for (let i = 0; i < g; i++) {
      let high = -Infinity;
      for (let b = Math.max(j - 1, 0); b <= Math.min(j + 1, g - 1); b++) {
        for (let a = Math.max(i - 1, 0); a <= Math.min(i + 1, g - 1); a++) high = Math.max(high, heights[b * g + a] as number);
      }
      const v = 3 * (j * g + i);
      out[v] = at.x - reach + i * step;
      out[v + 1] = high + SMOKE.lift;
      out[v + 2] = at.z - reach + j * step;
    }
  }
  return out;
}

/** The shader's two parts: what it defines, and its body before the lights. */
const [SMOKE_DEFINITIONS, SMOKE_BODY] = ((): [string, string] => {
  const bare = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, " ").trim();
  const cut = smokeSource.indexOf("/*@body*/");
  if (cut < 0) throw new Error("the smoke's shader has no body marker");
  const colour = SMOKE_COLOUR.map((c) => c.toFixed(5)).join(",");
  return [bare(smokeSource.slice(0, cut)), bare(smokeSource.slice(cut)).replace("__COLOUR__", colour).replace("__SOLID__", SMOKE.solid.toFixed(3))];
})();

/**
 * The smoke's own plugin on its material: its definitions, and its body before the lights for the streams or the pool (`kind`), reading
 * the clock and the pool's radius from the material's buffer (`smokeClock`, `smokeReach`, written from `held`), so its motion is the
 * shader's and nothing is made again. Its priority stands it before the air's (900), which fogs what it gives off.
 */
export function smokePlugin(kind: "stream" | "pool", held: { readonly clock: number; readonly reach: number }): MaterialPlugin {
  const body = SMOKE_BODY.replace("__POOL__", kind === "pool" ? "true" : "false");
  return {
    name: "ColdSmoke",
    priority: 100,
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: SMOKE_DEFINITIONS, CUSTOM_FRAGMENT_BEFORE_LIGHTS: body } : null),
    getUniforms: () => ({ ubo: [{ name: "smokeClock", type: "f32" }, { name: "smokeReach", type: "f32" }] }),
    writeUbo(data, offsets) {
      const clock = offsets.get("smokeClock");
      if (clock !== undefined) data[clock / 4] = held.clock;
      const reach = offsets.get("smokeReach");
      if (reach !== undefined) data[reach / 4] = held.reach;
    },
  };
}
