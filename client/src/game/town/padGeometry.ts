/**
 * A pull-off drawn (`sim/roadside/pad.ts` is where its things stand and what the car meets): one stop at a time, a pure function of the world's seed, the stop and a level of detail, in two layers, as the highway's
 * cells are: the flat one (the gravel of the drive's apron and of the lot, laid in the town's flat ground on the pad's own plane) and the standing one (the rail, a bench, a bin, a picnic table), in the railroad's
 * materials; and each sign ahead as an item of its own (a post and a plate with a camera as its pictogram, no word).
 *
 * - **The gravel.** The apron is the trapezoid the simulation reads gravel from (`padSurfaceAtU`) and the lot the pad less its inset all round, in three pieces along the apron's far edge so that every corner meets a corner and no
 *   crack opens between them. The highway's cells leave the apron's trapezoid out of their paving (`highwayCells.ts`, `mouthsIn`): what is drawn there is this and nothing of the road's.
 * - **The rail** is two rails and posts on the pad's near edge in two runs round the drive's gap, the walls the car is held by (a panel's wall is the chord between its ends, its faces those of the box); the two runs are
 *   beams that follow the ground's slope. A bench and a bin are built under `withKnock`: they fall with a car's blow; the rail and the table are walls and stand.
 * - **The far level** (`lod` 1) is the gravel, a beam to each run of rail, and a box for the bench, the table and the bin; the near level the posts and the parts. A sign ahead's far level is its post and plate.
 *
 * Faces of one kind stand 2 cm or more apart (`depthSeparation.test.ts`'s rule). Built from the world's own ground (the engine's, with the pad in it), nothing of it kept once the arrays are made.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { KNOCK_BOX, KNOCK_RADIUS } from "../../sim/town/knockables.js";
import {
  BENCH_U, BIN_U, RAIL_HALF_DEPTH, RAIL_PANEL, TABLE_HALF_ACROSS, TABLE_HALF_ALONG, padX, padsOf, tangentOf,
  type PadLayout, type PadRun, type PadSign,
} from "../../sim/roadside/pad.js";
import { heldTable } from "../../sim/roadside/lookup.js";
import type { StopTable } from "../../sim/roadside/stops.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, APRON_ROAD_U, BEACH, LOT_INSET, SHED_HALF_ACROSS, SHED_HALF_ALONG, SHED_HEIGHT } from "../../sim/roadside/tunables.js";
import { withMat } from "./materials.js";
import { MeshBuilder, withKnock, withRetro, type MeshArrays, type Rgb, type Vec3 } from "./meshBuilder.js";
import { SHEETING } from "./roadsideGeometry.js";
import { GRAVEL } from "./palette.js";
import { ROADWAY_LIFT } from "./streetGeometry.js";
import { Surface, type P2 } from "./surface.js";
import { townGround } from "./townGeometry.js";
import type { TownGround } from "./townTypes.js";

export type PadLod = 0 | 1;
export type { MeshArrays };

/** The gravel's lift over the ground, as the highway's shoulders are laid (`highwayLook.ts`: a little under the roadway). */
const GRAVEL_LIFT = ROADWAY_LIFT - 0.004;

/** The rail: two beams and the posts, metres. */
const RAIL = { top: 1.0, mid: 0.52, beam: 0.09, depth: 0.08, post: 0.05, postTop: 1.06, below: 0.2, spacing: 2 } as const;
/** A sign: the post's radius, the plate's half size and its centre's height over the ground, and the two offsets of a plate's face and of what lies on it (2 cm and more apart). */
const SIGN = { post: 0.05, half: 0.375, centre: 1.875, top: 2.25 } as const;
/**
 * How much of a white face's return the sign's sheeting gives back to the lamp, by colour: the camera (white, and the lens's dark parts on it) returns `SHEETING`, the highway's signs' own share; the brown plate returns a third of
 * it, since brown sheeting returns far less than white (a plate and its camera at one share washed out to a pale pink rectangle at night).
 */
export const PLATE_SHEETING = SHEETING / 3;
export const CAMERA_SHEETING = SHEETING;
/** The pictogram is drawn for a plate of half size 0.4 m and scaled to the plate's. */
const PICTO_SCALE = SIGN.half / 0.4;
/** The plate stands in front of its post (the post's radius and 2.5 cm): its back face at `PLATE_BACK`, its front at `PLATE_OFF`, and what lies on the front 2.3 cm and more apart. */
const PLATE_BACK = 0.065;
const PLATE_OFF = 0.077;
const BORDER_OFF = 0.1;
const LENS_OFF = 0.125;
const RING_OFF = 0.15;

const STEEL: Rgb = [0.34, 0.36, 0.38];
const GALVANISED: Rgb = [0.74, 0.76, 0.76];
const TIMBER: Rgb = [0.32, 0.22, 0.13];
const TIMBER_TOP: Rgb = [0.36, 0.25, 0.15];
const BIN_GREEN: Rgb = [0.1, 0.2, 0.13];
const SIGN_BROWN: Rgb = [0.24, 0.12, 0.06];
const SIGN_WHITE: Rgb = [0.82, 0.82, 0.8];
const SIGN_BACK: Rgb = [0.5, 0.5, 0.5];
const POST_GREY: Rgb = [0.5, 0.5, 0.5];

/** A prism between two points (x, z, y at each end), `half` each side across the horizontal direction between them and `height` tall: the top, the two sides and the ends. Follows a slope. */
function beam(m: MeshBuilder, a: Vec3, b: Vec3, half: number, height: number, side: Rgb, top: Rgb): void {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.sqrt(dx * dx + dz * dz);
  if (!(len > 1e-6)) return;
  const nx = dz / len;
  const nz = -dx / len;
  const at = (p: Vec3, s: number, h: number): Vec3 => [p[0] + nx * half * s, p[1] + h, p[2] + nz * half * s];
  // Top (toward +y), the right side, the left side, and the two ends.
  m.poly([at(a, -1, height), at(b, -1, height), at(b, 1, height), at(a, 1, height)], [0, 1, 0], top);
  m.poly([at(a, 1, 0), at(b, 1, 0), at(b, 1, height), at(a, 1, height)], [nx, 0, nz], side);
  m.poly([at(b, -1, 0), at(a, -1, 0), at(a, -1, height), at(b, -1, height)], [-nx, 0, -nz], side);
  m.poly([at(a, -1, 0), at(a, 1, 0), at(a, 1, height), at(a, -1, height)], [-dx / len, 0, -dz / len], side);
  m.poly([at(b, 1, 0), at(b, -1, 0), at(b, -1, height), at(b, 1, height)], [dx / len, 0, dz / len], side);
}

/** The world's stop `i` as the drawing has it: its table, its layout and the ground. */
function stopOf(seed: number, i: number): { t: StopTable; l: PadLayout } | null {
  const t = heldTable(seed);
  if (t === null) return null;
  const l = padsOf(seed).layouts.find((q) => q.stop === i);
  return l === undefined ? null : { t, l };
}

/** The apron's trapezoid for a stop, in the world (convex, counter-clockwise seen from above with +x east and +z north is the winding the paving takes): the road's end, then the lot's. */
export function apronQuad(t: StopTable, l: PadLayout): P2[] {
  const lotLo = (t.near[l.stop] as number) + LOT_INSET;
  const m = l.mouth;
  return [
    [padX(t, APRON_ROAD_U, m - APRON_ROAD_HALF), m - APRON_ROAD_HALF],
    [padX(t, lotLo, m - APRON_LOT_HALF), m - APRON_LOT_HALF],
    [padX(t, lotLo, m + APRON_LOT_HALF), m + APRON_LOT_HALF],
    [padX(t, APRON_ROAD_U, m + APRON_ROAD_HALF), m + APRON_ROAD_HALF],
  ];
}

/**
 * The apron quads of the pull-offs of a world whose z reaches into [z0, z1]: what the highway's cells leave out of their paving there. Empty where this thread holds no table (nothing is made).
 */
export function mouthsIn(seed: number, z0: number, z1: number): P2[][] {
  const t = heldTable(seed);
  if (t === null) return [];
  const out: P2[][] = [];
  for (const l of padsOf(seed).layouts) {
    if (l.mouth + APRON_ROAD_HALF < z0 || l.mouth - APRON_ROAD_HALF > z1) continue;
    out.push(apronQuad(t, l));
  }
  return out;
}

/** The lot's three convex pieces: along the pad's length, the middle one being as wide as the apron's far edge, so that its corners are the apron's. */
function lotPieces(t: StopTable, l: PadLayout): P2[][] {
  const i = l.stop;
  const zc = t.z[i] as number;
  const half = (t.length[i] as number) / 2 - LOT_INSET;
  const uLo = (t.near[i] as number) + LOT_INSET;
  const uHi = (t.near[i] as number) + (t.depth[i] as number) - LOT_INSET;
  const rect = (za: number, zb: number): P2[] => [[padX(t, uLo, za), za], [padX(t, uHi, za), za], [padX(t, uHi, zb), zb], [padX(t, uLo, zb), zb]];
  const m = l.mouth;
  const out: P2[][] = [];
  const cuts = [zc - half, m - APRON_LOT_HALF, m + APRON_LOT_HALF, zc + half];
  for (let k = 0; k < 3; k++) if ((cuts[k + 1] as number) - (cuts[k] as number) > 0.01) out.push(rect(cuts[k] as number, cuts[k + 1] as number));
  return out;
}

/** Wound as the paving's polygons are: seen from above, with the polygon's first corner at the south and west. The surface turns a polygon to face up, so the order matters not; the corners must be convex. */
function paveAll(surf: Surface, polys: readonly P2[][]): void {
  for (const poly of polys) surf.pave(poly, GRAVEL_LIFT, GRAVEL, { tint: [0.95, 0.9, 0.82], dirt: 0.3, wear: 0.12 });
}

/** A plane for a sign: where its middle is, and the horizontal unit vector it faces. The reader's right is (-nz, nx). */
type Plane = { x: number; y: number; z: number; nx: number; nz: number };

function corner(c: Plane, u: number, v: number, off: number): Vec3 {
  return [c.x - c.nz * u + c.nx * off, c.y + v, c.z + c.nx * u + c.nz * off];
}

/** A flat shape on a plane's front at `off` over the face. */
function shape(m: MeshBuilder, c: Plane, pts: readonly (readonly [number, number])[], colour: Rgb, off: number): void {
  m.poly(pts.map(([u, v]) => corner(c, u, v, off)), [c.nx, 0, c.nz], colour);
}

/** A regular polygon of `n` sides and radius `r` about (u0, v0). */
function ngon(r: number, u0: number, v0: number): [number, number][] {
  // The corners of a regular octagon, from the unit circle's points at every eighth: exact to the fourth decimal, which a pictogram does not show.
  const unit: [number, number][] = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]];
  return unit.map(([a, b]) => [u0 + a * r, v0 + b * r] as [number, number]);
}

/** The camera on the plate, white on the brown: a border, the body, its viewfinder, a lens (a dark ring round a pale one) and a flash. */
function camera(m: MeshBuilder, c: Plane): void {
  const K = PICTO_SCALE;
  const h = SIGN.half;
  const w = 0.025 * K;
  const inset = 0.03 * K;
  const frame = (u0: number, v0: number, u1: number, v1: number): readonly (readonly [number, number])[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const put = (pts: readonly (readonly [number, number])[], colour: Rgb, off: number): void => shape(m, c, pts.map(([u, v]) => [u * K, v * K] as const), colour, off);
  const e = h - inset;
  for (const bar of [frame(-e, e - w, e, e), frame(-e, -e, e, -e + w), frame(-e, -e + w, -e + w, e - w), frame(e - w, -e + w, e, e - w)]) shape(m, c, bar, SIGN_WHITE, BORDER_OFF);
  // The body, and the viewfinder above it.
  put(frame(-0.27, -0.17, 0.27, 0.12), SIGN_WHITE, BORDER_OFF);
  put([[-0.15, 0.12], [-0.1, 0.19], [0.08, 0.19], [0.13, 0.12]], SIGN_WHITE, BORDER_OFF);
  // The lens: a dark ring and a pale glass, and the flash.
  put(ngon(0.14, 0, -0.03), SIGN_BROWN, LENS_OFF);
  put(ngon(0.085, 0, -0.03), SIGN_WHITE, RING_OFF);
  put(frame(0.16, 0.05, 0.23, 0.10), SIGN_BROWN, LENS_OFF);
}


/**
 * The wave on the plate, white on the brown: a border and three ribbons of a wave, each a run of parallelograms (a vertical band between consecutive points of the wave, so neighbours meet on a shared edge and
 * lie over nothing). The wave's points are the sine's at every eighth of its period, written out (no trigonometry in the file's rules, and a pictogram does not show the fourth decimal).
 */
const WAVE_Y: readonly number[] = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];
function wave(m: MeshBuilder, c: Plane): void {
  const K = PICTO_SCALE;
  const h = SIGN.half;
  const w = 0.025 * K;
  const inset = 0.03 * K;
  const frame = (u0: number, v0: number, u1: number, v1: number): readonly (readonly [number, number])[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const e = h - inset;
  for (const bar of [frame(-e, e - w, e, e), frame(-e, -e, e, -e + w), frame(-e, -e + w, -e + w, e - w), frame(e - w, -e + w, e, e - w)]) shape(m, c, bar, SIGN_WHITE, BORDER_OFF);
  // Three ribbons, one period and a half long each: 12 points a ribbon, 0.05 apart in the plate's own 0.8 m frame.
  const STEPS = 12;
  const du = 0.048;
  const amp = 0.05;
  const band = 0.032;
  for (const row of [0.15, 0, -0.15]) {
    const at = (i: number): readonly [number, number] => [(i - STEPS / 2) * du * K, (row + amp * (WAVE_Y[i % 8] as number)) * K];
    for (let i = 0; i < STEPS; i++) {
      const [u0, v0] = at(i);
      const [u1, v1] = at(i + 1);
      shape(m, c, [[u0, v0 - band * K], [u1, v1 - band * K], [u1, v1 + band * K], [u0, v0 + band * K]], SIGN_WHITE, BORDER_OFF);
    }
  }
}

/** A sign ahead: its post and plate, built under `withKnock` (a car knocks it down), the plate facing the traffic that reads it. */
function sign(m: MeshBuilder, t: StopTable, s: PadSign, kind: number, lod: PadLod, ground: (x: number, z: number) => number): void {
  const x = padX(t, s.u, s.z);
  const y0 = ground(x, s.z);
  const tan = tangentOf(t, s.z);
  // Faces toward -T for traffic that reads it going north (+z), toward +T for traffic going south.
  const c: Plane = { x, y: y0 + SIGN.centre, z: s.z, nx: -s.reads * tan[0], nz: -s.reads * tan[1] };
  withKnock(() => {
    withMat("steel", () => m.cylinder(x, s.z, y0 - 0.1, SIGN.post, SIGN.top + 0.1, lod === 0 ? 6 : 4, POST_GREY, POST_GREY));
    withMat("painted", () => {
      const h = SIGN.half;
      const pts: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
      // The plate's face and the camera on it are sheeted (retroreflective, as the highway's signs are: `withRetro`), the plate at a third of the camera's share; its back and its post are not.
      withRetro(PLATE_SHEETING, () => m.poly(pts.map(([u, v]) => corner(c, u, v, PLATE_OFF)), [c.nx, 0, c.nz], SIGN_BROWN));
      if (lod === 0) withRetro(CAMERA_SHEETING, () => (kind === BEACH ? wave(m, c) : camera(m, c)));
      m.poly(pts.map(([u, v]) => corner(c, -u, v, PLATE_BACK)).reverse(), [-c.nx, 0, -c.nz], SIGN_BACK);
    });
  });
}

/** One sign ahead as an item: the stop and which of its signs, in slices. */
export function* signSlices(seed: number, stop: number, which: number, lod: PadLod): Slices<{ solid: MeshArrays | null }> {
  const s = stopOf(seed, stop);
  const sg = s?.l.signs[which];
  if (s === null || sg === undefined) return { solid: null };
  const m = new MeshBuilder();
  sign(m, s.t, sg, s.l.kind, lod, (x, z) => elevationSampleAt(seed, x, z).h);
  if (sliceDue()) yield;
  return { solid: m.vertices > 0 ? m.take() : null };
}

/** A rail run's panel ends along z, from `z0` to `z1` in panels of at most `RAIL_PANEL`: n + 1 stations. */
function panelStations(run: PadRun): number[] {
  const n = Math.max(1, Math.ceil((run.z1 - run.z0) / RAIL_PANEL));
  const out: number[] = [];
  for (let k = 0; k <= n; k++) out.push(run.z0 + ((run.z1 - run.z0) * k) / n);
  return out;
}

function rail(m: MeshBuilder, t: StopTable, run: PadRun, lod: PadLod, ground: (x: number, z: number) => number): void {
  const at = (z: number, h: number): Vec3 => {
    const x = padX(t, run.u, z);
    return [x, ground(x, z) + h, z];
  };
  if (lod === 1) {
    beam(m, at(run.z0, RAIL.top - RAIL.beam), at(run.z1, RAIL.top - RAIL.beam), RAIL.depth / 2, RAIL.beam, GALVANISED, GALVANISED);
    return;
  }
  const stations = panelStations(run);
  for (let k = 0; k + 1 < stations.length; k++) {
    const za = stations[k] as number;
    const zb = stations[k + 1] as number;
    beam(m, at(za, RAIL.top - RAIL.beam), at(zb, RAIL.top - RAIL.beam), RAIL.depth / 2, RAIL.beam, GALVANISED, GALVANISED);
    beam(m, at(za, RAIL.mid), at(zb, RAIL.mid), RAIL.depth / 2, RAIL.beam, GALVANISED, GALVANISED);
  }
  // Posts at the panels' ends, standing behind the rails (toward +u): the wall's own depth.
  withMat("steel", () => {
    for (const z of stations) {
      const x = padX(t, run.u + RAIL_HALF_DEPTH + RAIL.post + 0.03, z);
      const tan = tangentOf(t, z);
      m.box(x, z, ground(x, z) - RAIL.below, tan[0], tan[1], RAIL.post, RAIL.post, RAIL.postTop + RAIL.below, STEEL, STEEL, true, null);
    }
  });
}

/** A bench: a seat on two legs and a back, facing the road (toward -u), built under `withKnock`. */
function bench(m: MeshBuilder, t: StopTable, z: number, lod: PadLod, ground: (x: number, z: number) => number): void {
  const x = padX(t, BENCH_U, z);
  const y0 = ground(x, z);
  const tan = tangentOf(t, z);
  const hu = (KNOCK_BOX.bench[0] as number) / 2 - 0.05;
  withKnock(() => {
    withMat("wood", () => {
      if (lod === 1) {
        m.box(x, z, y0, tan[0], tan[1], hu, 0.25, 0.5, TIMBER, TIMBER_TOP, true, null);
        return;
      }
      // The seat, the back (on the side away from the road: +u) and the two legs.
      m.box(x, z, y0 + 0.42, tan[0], tan[1], hu, 0.22, 0.05, TIMBER, TIMBER_TOP, true, null);
      const bx = x + 0.2;
      m.box(bx, z, y0 + 0.6, tan[0], tan[1], hu, 0.025, 0.4, TIMBER, TIMBER, true, null);
    });
    if (lod === 1) return;
    withMat("steel", () => {
      for (const s of [-1, 1]) m.box(x, z + s * (hu - 0.15) * tan[1], y0, tan[0], tan[1], 0.03, 0.2, 0.42, STEEL, STEEL, true, null);
    });
  });
}


const SHED_WALL: Rgb = [0.56, 0.55, 0.52];
const SHED_ROOF: Rgb = [0.3, 0.32, 0.34];
const SHED_DOOR: Rgb = [0.2, 0.34, 0.3];
const SHED_VENT: Rgb = [0.09, 0.09, 0.1];
/** The shed: block walls to `SHED_WALL_H`, a gable roof over them (the ridge along its length, eaves over the two long sides), its door and a vent drawn as faces on the wall toward the road. */
const SHED_WALL_H = SHED_HEIGHT - 0.3;
const SHED_RIDGE = SHED_HEIGHT + 0.35;
const SHED_EAVE = 0.2;
/** A thing on the door's wall stands this far off it, metres (more than the depth buffer's 2 cm). */
const DOOR_OFF = 0.03;

function shed(m: MeshBuilder, t: StopTable, sh: NonNullable<PadLayout["shed"]>, lod: PadLod, ground: (x: number, z: number) => number): void {
  const { ux, uz } = sh;
  // `v`, across the shed, is `(uz, -ux)`: inland, away from the road. The door's wall is the one at -v.
  const vx = uz;
  const vz = -ux;
  const y0 = ground(sh.x, sh.z);
  const hu = SHED_HALF_ALONG;
  const hv = SHED_HALF_ACROSS;
  const at = (a: number, b: number, y: number): Vec3 => [sh.x + ux * a + vx * b, y0 + y, sh.z + uz * a + vz * b];
  withMat("concrete", () => {
    if (lod === 1) {
      m.box(sh.x, sh.z, y0, ux, uz, hu, hv, SHED_WALL_H + 0.3, SHED_WALL, SHED_ROOF, true, null);
      return;
    }
    m.box(sh.x, sh.z, y0, ux, uz, hu, hv, SHED_WALL_H, SHED_WALL, SHED_WALL, false, null);
  });
  if (lod === 1) return;
  // The roof: two planes from the eaves to the ridge, each with a face under it, and the two ends closed under the planes.
  const ou = hu + SHED_EAVE;
  const ov = hv + SHED_EAVE;
  const eave = SHED_WALL_H - 0.02;
  const skin = 0.06;
  withMat("painted", () => {
    for (const side of [-1, 1]) {
      const e0 = at(-ou, side * ov, eave);
      const e1 = at(ou, side * ov, eave);
      const r1 = at(ou, 0, SHED_RIDGE);
      const r0 = at(-ou, 0, SHED_RIDGE);
      // The plane's normal leans away from the ridge: up and out over the eave.
      const slope = (SHED_RIDGE - eave) / ov;
      const n: Vec3 = [(vx * side * slope) / Math.sqrt(1 + slope * slope), 1 / Math.sqrt(1 + slope * slope), (vz * side * slope) / Math.sqrt(1 + slope * slope)];
      m.poly([e0, e1, r1, r0], n, SHED_ROOF);
      // Its underside, `skin` lower, facing down and in.
      const lower = (p: Vec3): Vec3 => [p[0], p[1] - skin, p[2]];
      m.poly([lower(e0), lower(r0), lower(r1), lower(e1)], [-n[0], -n[1], -n[2]], scaledRoof());
      // The edge of the plane at the eave: a strip `skin` high.
      m.poly([e0, lower(e0), lower(e1), e1], [vx * side, 0, vz * side], SHED_ROOF);
    }
    // The gable ends: a triangle under the roof's underside on each end wall, set in a hand from the end of the roof.
    for (const end of [-1, 1]) {
      const g0 = at(end * hu, -hv, SHED_WALL_H);
      const g1 = at(end * hu, hv, SHED_WALL_H);
      const g2 = at(end * hu, 0, SHED_RIDGE - skin - 0.02);
      m.poly([g0, g1, g2], [ux * end, 0, uz * end], SHED_WALL);
    }
  });
  // The door and the vent: faces on the road's wall (at -v), `DOOR_OFF` off it.
  withMat("painted", () => {
    const wallFace = -hv - DOOR_OFF;
    const door = [at(0.1, wallFace, 0.0), at(1.1, wallFace, 0.0), at(1.1, wallFace, 2.0), at(0.1, wallFace, 2.0)];
    // Facing the road: toward -v.
    m.poly(door, [-vx, 0, -vz], SHED_DOOR);
    const vent = [at(-1.1, wallFace, 1.85), at(-0.5, wallFace, 1.85), at(-0.5, wallFace, 2.1), at(-1.1, wallFace, 2.1)];
    m.poly(vent, [-vx, 0, -vz], SHED_VENT);
  });
  void t;
}
const scaledRoof = (): Rgb => [SHED_ROOF[0] * 0.6, SHED_ROOF[1] * 0.6, SHED_ROOF[2] * 0.6];

/** A bin: a round steel can with a lid, built under `withKnock`. */
function bin(m: MeshBuilder, t: StopTable, z: number, lod: PadLod, ground: (x: number, z: number) => number): void {
  const x = padX(t, BIN_U, z);
  const y0 = ground(x, z);
  const r = KNOCK_RADIUS["trash can"] - 0.02;
  withKnock(() => {
    withMat("steel", () => {
      m.cylinder(x, z, y0, r, 0.85, lod === 0 ? 8 : 5, BIN_GREEN, BIN_GREEN);
      if (lod === 0) m.cylinder(x, z, y0 + 0.85, r + 0.02, 0.06, 8, STEEL, STEEL);
    });
  });
}

/** A picnic table: its top and two benches on legs, a wall to the car. */
function table(m: MeshBuilder, t: StopTable, u: number, z: number, lod: PadLod, ground: (x: number, z: number) => number): void {
  const x = padX(t, u, z);
  const y0 = ground(x, z);
  const tan = tangentOf(t, z);
  withMat("wood", () => {
    if (lod === 1) {
      m.box(x, z, y0, tan[0], tan[1], TABLE_HALF_ALONG, TABLE_HALF_ACROSS, 0.75, TIMBER, TIMBER_TOP, true, null);
      return;
    }
    m.box(x, z, y0 + 0.72, tan[0], tan[1], TABLE_HALF_ALONG, 0.4, 0.05, TIMBER, TIMBER_TOP, true, null);
    for (const s of [-1, 1]) {
      const bx = x + s * 0.62 * tan[1];
      const bz = z - s * 0.62 * tan[0];
      m.box(bx, bz, y0 + 0.42, tan[0], tan[1], TABLE_HALF_ALONG, 0.14, 0.04, TIMBER, TIMBER_TOP, true, null);
    }
  });
  // At each end two timber posts (8 by 8 cm) under the top, joined by one low cross beam that carries the two seat planks: no steel, no slab.
  if (lod === 1) return;
  const across: readonly [number, number] = [tan[1], -tan[0]];
  withMat("wood", () => {
    for (const e of [-1, 1]) {
      const ex = x + e * (TABLE_HALF_ALONG - 0.25) * tan[0];
      const ez = z + e * (TABLE_HALF_ALONG - 0.25) * tan[1];
      for (const s of [-1, 1]) m.box(ex + s * 0.3 * across[0], ez + s * 0.3 * across[1], y0, tan[0], tan[1], 0.04, 0.04, 0.72, TIMBER, TIMBER, true, null);
      m.box(ex, ez, y0 + 0.34, across[0], across[1], 0.78, 0.035, 0.06, TIMBER, TIMBER_TOP, true, null);
    }
  });
}

/**
 * One pull-off's gravel and standing things at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). Null layers where it has nothing; nothing of a gas station or a beach access.
 */
export function* padSlices(seed: number, stop: number, lod: PadLod): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const s = stopOf(seed, stop);
  if (s === null) return { flat: null, solid: null };
  const { t, l } = s;
  const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  // ---- The gravel: the apron and the lot, laid on the pad's own ground.
  const flat = new MeshBuilder();
  const g: TownGround = { ...townGround(seed), heightAt: ground, roadX: (z: number): number => roadCenterX(seed, z) };
  const surf = new Surface(g, () => flat);
  paveAll(surf, [apronQuad(t, l), ...lotPieces(t, l)]);
  if (sliceDue()) yield;
  // ---- What stands.
  const solid = new MeshBuilder();
  for (const run of l.rail) {
    if (run.z1 - run.z0 > 0.5) rail(solid, t, run, lod, ground);
  }
  bench(solid, t, l.bench.z, lod, ground);
  bin(solid, t, l.bin.z, lod, ground);
  if (l.table !== null) table(solid, t, l.table.u, l.table.z, lod, ground);
  if (l.shed !== null) shed(solid, t, l.shed, lod, ground);
  if (sliceDue()) yield;
  return { flat: flat.vertices > 0 ? flat.take() : null, solid: solid.vertices > 0 ? solid.take() : null };
}

/** One stop's arrays, built at once. */
export function padArrays(seed: number, stop: number, lod: PadLod): { flat: MeshArrays | null; solid: MeshArrays | null } {
  const it = padSlices(seed, stop, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** One sign's arrays, built at once. */
export function signArrays(seed: number, stop: number, which: number, lod: PadLod): { solid: MeshArrays | null } {
  const it = signSlices(seed, stop, which, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
