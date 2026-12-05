/**
 * The coast highway's bridge as a work of the 1930s coast road, drawn: what stands under, over and beside the deck the simulation has as ground (`sim/town/bridgeDeck.ts`) and the paving that
 * `bridgeGeometry.ts` lays over it. Pure functions of a bridge (its centre line, grade line and channel), the terrain under it and a level of detail.
 *
 * - **The spans** run between the supports `bridgePiers` gives (the abutments at the span's ends, the piers every 36 m or less, the two piers of the bascule at `BASCULE_HALF` each side of the channel's axis):
 *   over land and the water either side a concrete deck of a slab `SLAB` thick on five girders, **haunched** (deep over a support, shallow at the middle), the two outer ones the deck's fascia; over the
 *   channel between the bascule's piers a **double-leaf bascule drawn closed**: steel girders and a steel plate deck, deep at the trunnions on the piers and shallow where the leaves meet, with a dark seam across the roadway.
 * - **The piers** stand on the sea floor with a pointed **cutwater** at each end (the water runs along the axis, across the road), a cap beam under the girders, and over the water a coping.
 * - **The parapets** are concrete: a solid kerb, a top rail and **balustrade openings** between posts every 3 m, each fourth post a pilaster, every eighth post the foot of a lamp standard; over the bascule a steel rail. Their
 *   inner faces stand where the simulation's do (`BRIDGE_PARAPET`: within 5 cm), so that a walker at the rail has the drawn rail at his side and nothing of the structure within the deck's walkable width.
 * - **The pylons** are four Art Deco shafts, stepped and fluted, at the span's ends just outside the deck's edge (`pylonBoxes`, which the simulation holds out as boxes), each with a red light on its top.
 * - **The lamp standards** are a steel pole on a pilaster with a gooseneck arm over the sidewalk and a sodium head whose lens glows from dusk to dawn (the lens of a street lamp, `props/lamps.ts`), 24 m apart on both sides.
 * - **The operator's houses** stand on an outrigger tower beside each bascule pier (outside the deck, upstream), with a lantern on the roof that shows the channel light: red on the south and green on the north (`hueOf`).
 *
 * All surfaces are the town's layers (formed concrete, painted steel, stone) with the vertex colour: no new texture, layer or uniform. Authored, not researched.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import {
  BASCULE_HALF, BRIDGE_HALF, BRIDGE_PARAPET, PIER_ACROSS, PIER_ALONG, PYLON_HALF, bascule, bridgePiers, inMouth, mouthRange, pylonBoxes, type Bridge, type Pier,
} from "../../sim/town/bridgeDeck.js";
import { hueOf } from "../../sim/town/port/estuary/jetties.js";
import { RIB_IN, archAt, ribBounds } from "./archRule.js";
import { LAMP_COLOUR, LENS_GLOW, lampCode } from "./props/lamps.js";
import { withMat } from "./materials.js";
import { MeshBuilder, scaled, type Rgb, type Vec3 } from "./meshBuilder.js";
import { texBox, type SurfaceSpec } from "./trackLook.js";

export type StructLod = 0 | 1;

/** Every authored number of the structure, metres. */
export const STRUCT = {
  /** The concrete slab's thickness under the paving, and the deck's drawn half width (the parapets' footing runs a quarter metre past the ground's edge). */
  SLAB: 0.45,
  EDGE: BRIDGE_HALF + 0.25,
  /** The girders' offsets from the centre line (the outer two are the fascia, against the slab's edges), their widths, and their depths (from the paving) over a support and at the middle of a span. */
  GIRDERS: [-6.8, -3.4, 0, 3.4, 6.8] as readonly number[],
  FASCIA_W: 0.9,
  GIRDER_W: 0.8,
  DEPTH_END: 1.6,
  DEPTH_MID: 0.85,
  /** The bascule's steel girders: their depth at a trunnion and at the leaves' meeting, and the plates' widths. */
  LEAF_END: 2.3,
  LEAF_TIP: 0.95,
  STEEL_FASCIA: 0.5,
  STEEL_GIRDER: 0.4,
  /** The spacing of the stations a span is swept at (a level's), metres. */
  STEP: [2.4, 9] as readonly number[],
  /** The parapet: the footing across (inner and outer faces' offsets), the kerb's height, the coping's, the post pitch, and the baluster's side. */
  PARAPET_IN: BRIDGE_PARAPET + 0.01,
  /** The pilasters' and posts' inner face stands this far inside the kerb's (3 cm proud of it, so that no two faces lie in one plane): still within 5 cm of the simulation's parapet line. */
  POST_IN: BRIDGE_PARAPET - 0.02,
  PARAPET_OUT: BRIDGE_PARAPET + 0.37,
  /** The pilasters stand this far past the kerb's outer face, and the coping this far past it (so that the pilaster's face lies inside the coping's, and no two faces share a plane). */
  PILASTER_OVER: 0.03,
  COPING_OVER: 0.1,
  KERB: 0.42,
  COPING: 1.1,
  COPING_THICK: 0.18,
  POST_PITCH: 3,
  POST_ALONG: 0.5,
  BALUSTER: 0.13,
  BALUSTERS: 5,
  /** Every `PILASTER_EVERY` posts a taller post; every `LAMP_EVERY` a lamp standard (from post `LAMP_FIRST`). */
  PILASTER_EVERY: 4,
  LAMP_EVERY: 8,
  LAMP_FIRST: 4,
  PILASTER_HEIGHT: 1.55,
  /** The lamp standard: the pole's height over the paving, its radius, the arm's reach over the sidewalk toward the road, and the head's drop. */
  POLE_HEIGHT: 6.6,
  POLE_RADIUS: 0.07,
  ARM_REACH: 2.1,
  HEAD_LENGTH: 0.78,
  /** The pier: its half length along the road and across it, how far each cutwater reaches past the face, its cap's overhang and height. */
  CUTWATER: 1.5,
  CAP_OVER: 0.45,
  CAP_HEIGHT: 0.85,
  /** How low a pier is drawn at the least, how far under the ground it goes (metres) and the pier's top over the water a cutwater rises to. */
  PIER_LEAST: 0.8,
  PIER_BURY: 1.0,
  CUTWATER_TOP: 2.4,
  /** The pylon: its tiers' half sides and tops over the paving, the red lantern's height. */
  PYLON_TIERS: [[1.3, 2.4], [1.1, 6.5], [0.9, 9.5], [0.65, 11.2]] as readonly (readonly [number, number])[],
  /** The pier houses (four: one each side of each bascule pier): the half width across and along, the walls' height, the outrigger tower's offset from the centre line (outside the arches' ribs, which stand at 6.9 to 7.6 m). */
  HOUSE_ACROSS: 1.5,
  HOUSE_ALONG: 1.4,
  HOUSE_HEIGHT: 2.6,
  HOUSE_OFF: 10.2,
  /** A lamp on an arch's rib needs the rib to reach to within this far under the arm. */
  BRACKET_DROP: 1.2,
} as const;

export const CONCRETE: Rgb = [0.5, 0.49, 0.46];
const CONCRETE_DARK: Rgb = [0.36, 0.36, 0.34];
export const CONCRETE_UNDER: Rgb = [0.3, 0.3, 0.29];
const STEEL_PAINT: Rgb = [0.2, 0.3, 0.27];
const STEEL_DARK: Rgb = scaled(STEEL_PAINT, 0.6);
const POLE: Rgb = [0.14, 0.15, 0.16];
const HOUSE_WALL: Rgb = [0.72, 0.7, 0.62];
const HOUSE_ROOF: Rgb = [0.16, 0.16, 0.17];
const RED: Rgb = [0.95, 0.07, 0.05];
const GREEN: Rgb = [0.08, 0.85, 0.3];

const concrete = (wear: number): SurfaceSpec => ({ layer: "concrete_board", tint: [1.0, 1.0, 0.97], wear, wearKind: "grime", wear2: 0.14, wearKind2: "moss" });

export type StructEnv = {
  readonly b: Bridge;
  readonly lod: StructLod;
  readonly solid: MeshBuilder;
  /** The terrain's height at a world point. */
  terrain(x: number, z: number): number;
};

/** A point of the structure in the deck's frame: `o` across from the centre line, `y` over the grade line, at `z` along. */
export const at = (b: Bridge, z: number, o: number, y: number): Vec3 => [b.centreX(z) + o, b.gradeAt(z) + y, z];

/** The z stations from `z0` to `z1`, `step` apart or a little less (the ends exact). */
export function stations(z0: number, z1: number, step: number): number[] {
  const n = Math.max(1, Math.ceil((z1 - z0) / step));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(i === n ? z1 : z0 + ((z1 - z0) * i) / n);
  return out;
}

/**
 * The stations of a stretch of the deck from `z0` to `z1` that is swept span by span between the supports, each span at `stations(a, c, step)`: every support inside the stretch is a station. The slab's sides, the fascia below them and the parapet's
 * faces above them lie in one plane at each edge, and on a bend each piece is a chord of it: pieces swept at different stations are chords of the bend that differ by millimetres, and where they cross, their slivers lie a hair apart (a depth buffer cannot
 * tell them) . Sweeping all of them at the same stations makes them one line. The town's bridge (`b.mouth` set, its road inland's side cut) is swept as it always was: its slab and parapets by the run.
 */
export function spanStations(supports: readonly number[], z0: number, z1: number, step: number): number[] {
  const cuts = [z0, ...supports.filter((z) => z > z0 + 1e-6 && z < z1 - 1e-6), z1];
  const out: number[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const zs = stations(cuts[k] as number, cuts[k + 1] as number, step);
    for (let i = k === 0 ? 0 : 1; i < zs.length; i++) out.push(zs[i] as number);
  }
  return out;
}

/** Whether a bridge is swept span by span (every bridge but the town's with its mouth: see `spanStations`). */
const bySpan = (b: Bridge): boolean => b.mouth === undefined || b.town !== true;

/** The runs of the bridge by what carries the deck: [zA..lo] and [hi..zB] concrete, [lo..hi] the bascule, or one concrete run where there is none. */
export type Run = { readonly z0: number; readonly z1: number; readonly kind: "concrete" | "bascule" };
export function runsOf(b: Bridge): readonly Run[] {
  const bs = bascule(b);
  if (bs === null) return [{ z0: b.zA, z1: b.zB, kind: "concrete" }];
  return [{ z0: b.zA, z1: bs.lo, kind: "concrete" }, { z0: bs.lo, z1: bs.hi, kind: "bascule" }, { z0: bs.hi, z1: b.zB, kind: "concrete" }];
}

/** The supports of a bridge in order of z: its two abutments and every pier. */
export function supportsOf(b: Bridge): readonly number[] {
  return [b.zA, ...bridgePiers(b).map((p) => p.z), b.zB].sort((p, q) => p - q);
}

/** A beam along z from `z0` to `z1`: faces on its two sides and underneath, between the offsets `o0` and `o1`, from the paving's `top` down to `bottom(z)` (a function of the station), swept at `step`. The top is the slab's underside. */
function beam(m: MeshBuilder, b: Bridge, z0: number, z1: number, o0: number, o1: number, top: number, bottom: (z: number) => number, step: number, colour: Rgb): void {
  const zs = stations(z0, z1, step);
  for (let i = 0; i + 1 < zs.length; i++) {
    const za = zs[i] as number;
    const zb = zs[i + 1] as number;
    const ya = bottom(za);
    const yb = bottom(zb);
    m.poly([at(b, za, o0, top), at(b, zb, o0, top), at(b, zb, o0, yb), at(b, za, o0, ya)], [-1, 0, 0], colour);
    m.poly([at(b, za, o1, top), at(b, za, o1, ya), at(b, zb, o1, yb), at(b, zb, o1, top)], [1, 0, 0], colour);
    m.poly([at(b, za, o0, ya), at(b, zb, o0, yb), at(b, zb, o1, yb), at(b, za, o1, ya)], [0, -1, 0], scaled(colour, 0.75));
  }
}

/** The end of a beam at `z`: a cap over its section (so a run's end is closed where it is seen: at an abutment). */
function beamEnd(m: MeshBuilder, b: Bridge, z: number, o0: number, o1: number, top: number, bottom: number, hint: Vec3, colour: Rgb): void {
  m.poly([at(b, z, o0, top), at(b, z, o0, bottom), at(b, z, o1, bottom), at(b, z, o1, top)], hint, colour);
}

/** A column standing on the deck's frame: from `z0` to `z1` along, `o0` to `o1` across (offsets in x from the centre line, so that its faces stand where the simulation measures the parapet), `y0` to `y1` over the paving; every face but the bottom, and the top where `top` is a colour. */
export function column(m: MeshBuilder, b: Bridge, z0: number, z1: number, o0: number, o1: number, y0: number, y1: number, side: Rgb, top: Rgb | null): void {
  m.poly([at(b, z0, o0, y0), at(b, z0, o1, y0), at(b, z0, o1, y1), at(b, z0, o0, y1)], [0, 0, -1], side);
  m.poly([at(b, z1, o0, y0), at(b, z1, o0, y1), at(b, z1, o1, y1), at(b, z1, o1, y0)], [0, 0, 1], side);
  m.poly([at(b, z0, o0, y0), at(b, z0, o0, y1), at(b, z1, o0, y1), at(b, z1, o0, y0)], [-1, 0, 0], side);
  m.poly([at(b, z0, o1, y0), at(b, z1, o1, y0), at(b, z1, o1, y1), at(b, z0, o1, y1)], [1, 0, 0], side);
  if (top !== null) m.poly([at(b, z0, o0, y1), at(b, z0, o1, y1), at(b, z1, o1, y1), at(b, z1, o0, y1)], [0, 1, 0], top);
}

/** The haunch: the girder's depth over the paving at station `z` of a span from `a` to `c`: `DEPTH_END` over a support, `DEPTH_MID` at the middle, the cube of the distance from the middle between. */
export function haunchDepth(a: number, c: number, z: number): number {
  const s = Math.abs(((z - a) / (c - a)) * 2 - 1);
  return STRUCT.DEPTH_MID + (STRUCT.DEPTH_END - STRUCT.DEPTH_MID) * s * s * s;
}

/** The bascule leaf's depth at `z`: `LEAF_END` at the trunnion on the pier, `LEAF_TIP` where the leaves meet at the axis, the square of the distance between. */
export function leafDepth(b: Bridge, z: number): number {
  const t = Math.min(1, Math.abs(z - b.axisZ) / BASCULE_HALF);
  return STRUCT.LEAF_TIP + (STRUCT.LEAF_END - STRUCT.LEAF_TIP) * t * t;
}

/** The deck under the paving: the slab, the girders, the diaphragms, and the bascule's steel. */
export function* deck(env: StructEnv): Slices<void> {
  const { b, solid: m, lod } = env;
  const step = STRUCT.STEP[lod] as number;
  const supports = supportsOf(b);
  const E = STRUCT.EDGE;
  const SLAB_TOP = -0.02;
  const SLAB_BOTTOM = SLAB_TOP - STRUCT.SLAB;
  for (const run of runsOf(b)) {
    const steel = run.kind === "bascule";
    // The slab: concrete over the land and the water, a steel plate over the channel. Swept at the stations of the girders under it (`spanStations`) on every bridge but the town's.
    withMat(steel ? "steel" : "formed", () => {
      const zs = bySpan(b) ? spanStations(supports, run.z0, run.z1, step) : stations(run.z0, run.z1, step);
      for (let i = 0; i + 1 < zs.length; i++) {
        const za = zs[i] as number;
        const zb = zs[i + 1] as number;
        const c = steel ? STEEL_PAINT : CONCRETE;
        m.poly([at(b, za, -E, SLAB_TOP), at(b, za, E, SLAB_TOP), at(b, zb, E, SLAB_TOP), at(b, zb, -E, SLAB_TOP)], [0, 1, 0], c);
        m.poly([at(b, za, -E, SLAB_TOP), at(b, za, -E, SLAB_BOTTOM), at(b, zb, -E, SLAB_BOTTOM), at(b, zb, -E, SLAB_TOP)], [-1, 0, 0], c);
        m.poly([at(b, za, E, SLAB_TOP), at(b, zb, E, SLAB_TOP), at(b, zb, E, SLAB_BOTTOM), at(b, za, E, SLAB_BOTTOM)], [1, 0, 0], c);
        m.poly([at(b, za, -E, SLAB_BOTTOM), at(b, zb, -E, SLAB_BOTTOM), at(b, zb, E, SLAB_BOTTOM), at(b, za, E, SLAB_BOTTOM)], [0, -1, 0], scaled(c, 0.7));
      }
    });
    if (sliceDue()) yield;
    // The girders, span by span between supports so that each is haunched over its own supports.
    const inside = supports.filter((z) => z >= run.z0 - 1e-6 && z <= run.z1 + 1e-6);
    for (let k = 0; k + 1 < inside.length; k++) {
      const a = inside[k] as number;
      const c = inside[k + 1] as number;
      for (let g = 0; g < STRUCT.GIRDERS.length; g++) {
        const o = STRUCT.GIRDERS[g] as number;
        const fascia = g === 0 || g === STRUCT.GIRDERS.length - 1;
        if (lod === 1 && !fascia) continue;
        const half = (steel ? (fascia ? STRUCT.STEEL_FASCIA : STRUCT.STEEL_GIRDER) : fascia ? STRUCT.FASCIA_W : STRUCT.GIRDER_W) / 2;
        // The fascia's outer face is flush with the slab's edge.
        const o0 = fascia ? (o < 0 ? -E : E - 2 * half) : o - half;
        const o1 = fascia ? (o < 0 ? -E + 2 * half : E) : o + half;
        const depthAt = steel ? (z: number): number => leafDepth(b, z) : (z: number): number => haunchDepth(a, c, z);
        withMat(steel ? "steel" : "formed", () => {
          beam(m, b, a, c, o0, o1, SLAB_BOTTOM, (z) => -depthAt(z), step, steel ? STEEL_PAINT : CONCRETE_UNDER);
        });
      }
      if (sliceDue()) yield;
    }
  }
  // The deck's two ends: closed where the slab and girders end at an abutment (the fascia's depth under it).
  withMat("formed", () => {
    for (const [z, hint] of [[b.zA, [0, 0, -1]], [b.zB, [0, 0, 1]]] as const) {
      beamEnd(m, b, z, -E, E, SLAB_TOP, SLAB_BOTTOM, hint, CONCRETE);
      for (const o of [-1, 1]) beamEnd(m, b, z, o < 0 ? -E : E - STRUCT.FASCIA_W, o < 0 ? -E + STRUCT.FASCIA_W : E, SLAB_BOTTOM, -STRUCT.DEPTH_END, hint, CONCRETE_UNDER);
    }
  });
  // The seam across the roadway where the leaves meet: a dark steel strip a few centimetres over the paving, and a dark plate over each trunnion.
  const bs = bascule(b);
  if (bs !== null) {
    withMat("steel", () => {
      for (const z of [b.axisZ]) {
        m.poly([at(b, z - 0.06, -5.4, 0.05), at(b, z - 0.06, 5.4, 0.05), at(b, z + 0.06, 5.4, 0.05), at(b, z + 0.06, -5.4, 0.05)], [0, 1, 0], STEEL_DARK);
      }
    });
    if (lod === 0) {
      withMat("steel", () => {
        for (const z of [bs.lo, bs.hi]) {
          for (const dz of [-1, 1]) {
            const zz = z + dz * 0.4;
            m.poly([at(b, zz - 0.05, -5.4, 0.05), at(b, zz - 0.05, 5.4, 0.05), at(b, zz + 0.05, 5.4, 0.05), at(b, zz + 0.05, -5.4, 0.05)], [0, 1, 0], STEEL_DARK);
          }
        }
      });
    }
  }
  // The diaphragms: a cross beam at each support under the girders, and at the middle of each concrete span at the near level.
  if (lod === 0) {
    withMat("formed", () => {
      const mid: number[] = [];
      for (let k = 0; k + 1 < supports.length; k++) {
        const a = supports[k] as number;
        const c = supports[k + 1] as number;
        const bz = bs;
        if (bz !== null && a >= bz.lo - 1e-6 && c <= bz.hi + 1e-6) continue;
        mid.push((a + c) / 2);
      }
      for (const z of [...supports, ...mid]) {
        const zz = Math.min(b.zB - 0.25, Math.max(b.zA + 0.25, z));
        const x = b.centreX(zz);
        const y0 = b.gradeAt(zz) - STRUCT.DEPTH_MID + 0.08;
        const top = b.gradeAt(zz) + SLAB_BOTTOM;
        if (top - y0 < 0.1) continue;
        m.box(x, zz, y0, 1, 0, STRUCT.EDGE - STRUCT.FASCIA_W, 0.16, top - y0, CONCRETE_UNDER, CONCRETE_UNDER, false, CONCRETE_UNDER);
      }
    });
  }
  if (sliceDue()) yield;
}

/** The pier at `p`: footing to the cap, with cutwaters, from the lowest ground under it to the girders' seat. */
function pierAt(env: StructEnv, p: Pier): void {
  const { b, solid: m, terrain } = env;
  const bs = bascule(b);
  const inBascule = bs !== null && (Math.abs(p.z - bs.lo) < 1e-6 || Math.abs(p.z - bs.hi) < 1e-6);
  const slope = b.centreX(p.z + 0.5) - b.centreX(p.z - 0.5);
  const len = Math.sqrt(1 + slope * slope);
  const ux = 1 / len;
  const uz = -slope / len;
  const vx = uz;
  const vz = -ux;
  const W = PIER_ACROSS;
  const T = PIER_ALONG;
  const cap = STRUCT.CAP_HEIGHT;
  const depth = inBascule ? STRUCT.LEAF_END : STRUCT.DEPTH_END;
  const capTop = b.gradeAt(p.z) - depth - 0.02;
  const capBottom = capTop - cap;
  // The lowest ground under the pier's footprint and its cutwaters.
  let low = Infinity;
  for (const [su, sv] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1.4, 0], [-1.4, 0]] as const) low = Math.min(low, terrain(p.x + ux * W * su + vx * T * sv, p.z + uz * W * su + vz * T * sv));
  if (!(capBottom - low >= STRUCT.PIER_LEAST)) return;
  const y0 = low - STRUCT.PIER_BURY;
    const point = (a: number, c: number, y: number): Vec3 => [p.x + ux * a + vx * c, y, p.z + uz * a + vz * c];
  withMat("formed", () => {
    // The shaft: a hexagon in plan (the cutwaters are its two points), faces to the cap.
    const ring: readonly (readonly [number, number])[] = [[W + STRUCT.CUTWATER, 0], [W, T], [-W, T], [-W - STRUCT.CUTWATER, 0], [-W, -T], [W, -T]];
    const top = capBottom;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i] as readonly [number, number];
      const e = ring[(i + 1) % ring.length] as readonly [number, number];
      const mx = (a[0] + e[0]) / 2;
      const mz = (a[1] + e[1]) / 2;
      const hint: Vec3 = [ux * mx + vx * mz, 0, uz * mx + vz * mz];
      m.poly([point(a[0], a[1], y0), point(e[0], e[1], y0), point(e[0], e[1], top), point(a[0], a[1], top)], hint, CONCRETE_DARK);
    }
    // The pier's cap beam under the girders.
    m.box(p.x, p.z, capBottom, ux, uz, W + STRUCT.CAP_OVER, T + STRUCT.CAP_OVER * 0.6, cap, scaled(CONCRETE, 0.95), CONCRETE_DARK, false, CONCRETE_UNDER);
  });
}

/** The piers under the bridge, and an abutment at each end where the ground falls away from under the slab. */
export function* supports(env: StructEnv): Slices<void> {
  const { b, solid: m, terrain } = env;
  for (const p of bridgePiers(b)) {
    pierAt(env, p);
    if (sliceDue()) yield;
  }
  withMat("formed", () => {
    for (const [z, toward] of [[b.zA, 1], [b.zB, -1]] as const) {
      const zc = z + toward * 1.5;
      const m2 = b.centreX(zc + 0.5) - b.centreX(zc - 0.5);
      const len = Math.sqrt(1 + m2 * m2);
      const ux = 1 / len;
      const uz = -m2 / len;
      const top = b.gradeAt(zc) - STRUCT.DEPTH_END - 0.02;
      const halfU = STRUCT.EDGE - 0.1;
      const halfV = 1.5;
      const cx = b.centreX(zc);
      let low = Infinity;
      for (const [su, sv] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) low = Math.min(low, terrain(cx + ux * halfU * su + uz * halfV * sv, zc + uz * halfU * su - ux * halfV * sv));
      if (!(top - low >= STRUCT.PIER_LEAST)) continue;
      texBox(m, cx, zc, low - STRUCT.PIER_BURY, ux, uz, halfU, halfV, top - low + STRUCT.PIER_BURY, concrete(0.35), false, CONCRETE_DARK, false);
    }
  });
  if (sliceDue()) yield;
}

/**
 * The positions of the parapet's posts along z: in each concrete run (the whole span, or each side of the bascule) from its first end to its last every `POST_PITCH` metres, the pitch adjusted to fit exactly, so that a run
 * ends in a post (the bascule's end pilasters are the runs' end posts). `run` is the index of the run a post stands in.
 */
export type Post = { readonly z: number; readonly run: number };
export function postsOf(b: Bridge): readonly Post[] {
  const out: Post[] = [];
  runsOf(b).filter((r) => r.kind === "concrete").forEach((r, run) => {
    const n = Math.max(1, Math.round((r.z1 - r.z0) / STRUCT.POST_PITCH));
    for (let k = 0; k <= n; k++) out.push({ z: r.z0 + ((r.z1 - r.z0) * k) / n, run });
  });
  return out;
}
export function postStations(b: Bridge): readonly number[] {
  return postsOf(b).map((p) => p.z);
}
/** The posts with whether each is a pilaster (every `PILASTER_EVERY`th, and the ends of each run), as `parapets` draws them. */
export function postDetail(b: Bridge): readonly { readonly z: number; readonly run: number; readonly pilaster: boolean }[] {
  const posts = postsOf(b);
  return posts.map((p, k) => {
    const first = k === 0 || (posts[k - 1] as Post).run !== p.run;
    const last = k === posts.length - 1 || (posts[k + 1] as Post).run !== p.run;
    return { z: p.z, run: p.run, pilaster: k % STRUCT.PILASTER_EVERY === 0 || first || last };
  });
}

/**
 * The lamp standards: where each stands (the post's z, a pilaster's, as ever), the side, and how it is carried. Beside an arch a pole on the pilaster would stand inside the rib, so the lamp keeps its station and its height and is carried by the arch:
 * `pole` (no arch there: a pole on its pilaster), `hanger` (the rib's underside is over the arm: the arm comes from the hanger at that post), `rib` (the rib reaches the arm's height: a bracket from the rib's inner face) or `top` (the rib stands under
 * the arm: a pole from the rib's top).
 */
export type LampMount = "pole" | "hanger" | "rib" | "top";
export type LampStand = { readonly z: number; readonly side: -1 | 1; readonly index: number; readonly mount: LampMount };
const STANDS = new WeakMap<Bridge, readonly LampStand[]>();
/** The height of a lamp's arm over the paving where it ends over the sidewalk (the lens hangs under its end). */
export const ARM_Y = STRUCT.POLE_HEIGHT + 0.42;
export function mountAt(b: Bridge, z: number): LampMount {
  const a = archAt(b, z, 0.45);
  if (a === null) return "pole";
  const rb = ribBounds(a, z);
  if (rb.lo >= ARM_Y + 0.3) return "hanger";
  return rb.hi >= ARM_Y - STRUCT.BRACKET_DROP ? "rib" : "top";
}
export function lampStands(b: Bridge): readonly LampStand[] {
  const hit = STANDS.get(b);
  if (hit !== undefined) return hit;
  const out: LampStand[] = [];
  const zs = postStations(b);
  for (let k = STRUCT.LAMP_FIRST; k < zs.length - 1; k += STRUCT.LAMP_EVERY) for (const side of [-1, 1] as const) {
    // None stands in the junction's mouth, where the road's side of the deck is open: the road's side has its first where its parapet has begun.
    if (side === 1 && inMouth(b, zs[k] as number)) continue;
    out.push({ z: zs[k] as number, side, index: out.length, mount: mountAt(b, zs[k] as number) });
  }
  STANDS.set(b, out);
  return out;
}

/**
 * The standards that fill the gap the posts leave across the bascule (`lampStands` has none between the last of the south run and the first of the north: 65 m, with the south arch's last 21 m dark): one each side 6.5 m before the south pier, two each side on the
 * leaves (14 m in from each pier) and the north's first at the pier already stands, so that no stretch of the deck is over 21 m from a lamp and the pools of the lamps (9.6 m each) and their fall-off meet along the centre line. A stand off the concrete (on a leaf) is a pole from the deck itself.
 */
export function fillStands(b: Bridge): readonly LampStand[] {
  const bs = bascule(b);
  if (bs === null) return [];
  const hit = FILLS.get(b);
  if (hit !== undefined) return hit;
  const out: LampStand[] = [];
  let index = lampStands(b).length;
  for (const z of [bs.lo - 6.5, bs.lo + 14, bs.hi - 14]) for (const side of [-1, 1] as const) out.push({ z, side, index: index++, mount: mountAt(b, z) });
  FILLS.set(b, out);
  return out;
}
const FILLS = new WeakMap<Bridge, readonly LampStand[]>();
/** Whether a standard stands on the bascule's leaf (a pole from the deck) and not on the parapet's coping. */
export function onLeaf(b: Bridge, s: LampStand): boolean {
  const bs = bascule(b);
  return bs !== null && s.z > bs.lo + 1e-6 && s.z < bs.hi - 1e-6;
}

/** Where a lamp standard's lens is, in the world: the head's underside at the arm's end, over the sidewalk's inner edge. */
export function lensOf(b: Bridge, s: LampStand): { x: number; y: number; z: number } {
  const o = s.side * (BRIDGE_PARAPET + 0.2 - STRUCT.ARM_REACH - STRUCT.HEAD_LENGTH / 2 + 0.2);
  return { x: b.centreX(s.z) + o, y: b.gradeAt(s.z) + STRUCT.POLE_HEIGHT + 0.42 - 0.12, z: s.z };
}

/** The night code of a lamp standard's lens (a street lamp's: on at a step of its own from dusk, off at dawn). */
export function standCode(s: LampStand): number {
  return lampCode(0x5b00 + s.index * 977);
}

/** A run of the parapet [z0, z1] without the open stretch [open[0], open[1]]: what is left of it, as runs. */
function cutRun(z0: number, z1: number, open: readonly [number, number]): readonly (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  const a = Math.min(z1, open[0]);
  if (a > z0 + 1e-6) out.push([z0, a]);
  const c = Math.max(z0, open[1]);
  if (z1 > c + 1e-6) out.push([c, z1]);
  return out;
}

/** The posts of the road's side: those the open stretch leaves, and a post that is the end pilaster of the run where it is cut (its face on the cut), in the run of the nearest post left. */
function sidePosts(posts: readonly Post[], open: readonly [number, number]): readonly Post[] {
  const kept = posts.filter((p) => p.z <= open[0] - STRUCT.POST_ALONG + 1e-6 || p.z >= open[1] + STRUCT.POST_ALONG - 1e-6);
  const out: Post[] = [];
  const half = STRUCT.POST_ALONG / 2;
  // The cut at the open stretch's far end (the run's new start), or at its near end (the run's new end).
  let placed = false;
  for (const p of kept) {
    if (!placed && p.z >= open[1]) {
      out.push({ z: open[1] + half, run: p.run });
      placed = true;
    }
    out.push(p);
  }
  if (!placed && kept.length > 0) {
    // The open stretch is at the span's far end: the last post is at its cut.
    const last = kept[kept.length - 1] as Post;
    out.push({ z: open[0] - half, run: last.run });
  }
  return out.sort((p, q) => p.z - q.z);
}

/** The parapets, their pilasters and lamp standards, and the steel rail over the bascule. */
export function* parapets(env: StructEnv): Slices<void> {
  const { b, solid: m, lod } = env;
  const step = STRUCT.STEP[lod] as number;
  const bs = bascule(b);
  const I = STRUCT.PARAPET_IN;
  const O = STRUCT.PARAPET_OUT;
  const SLAB_TOP = -0.02;
  // The concrete runs: outside the bascule (its two ends are pilasters).
  const concreteRuns: readonly (readonly [number, number])[] = bs === null ? [[b.zA, b.zB]] : [[b.zA, bs.lo], [bs.hi, b.zB]];
  const allPosts = postsOf(b);
  for (const sg of [-1, 1] as const) {
    const lo = sg < 0 ? -O : I;
    const hi = sg < 0 ? -I : O;
    // The road inland's side begins at the pylons' near face (`mouthRange`): its runs and posts are cut there, and the cut's end is a pilaster.
    const open = sg === 1 ? mouthRange(b) : null;
    const runs = open === null ? concreteRuns : concreteRuns.flatMap(([z0, z1]) => cutRun(z0, z1, open));
    const posts = open === null ? allPosts : sidePosts(allPosts, open);
    withMat("formed", () => {
      const supports = supportsOf(b);
      for (const [z0, z1] of runs) {
        const zs = bySpan(b) ? spanStations(supports, z0, z1, step) : stations(z0, z1, step);
        // The kerb (solid) and the coping over it, one block at the far level.
        const frames = zs;
        const face = (o: number, y0: number, y1: number, hint: Vec3, c: Rgb): void => {
          for (let i = 0; i + 1 < frames.length; i++) {
            const za = frames[i] as number;
            const zb = frames[i + 1] as number;
            m.poly([at(b, za, o, y0), at(b, zb, o, y0), at(b, zb, o, y1), at(b, za, o, y1)], hint, c);
          }
        };
        const top = (o0: number, o1: number, y: number, c: Rgb): void => {
          for (let i = 0; i + 1 < frames.length; i++) {
            const za = frames[i] as number;
            const zb = frames[i + 1] as number;
            m.poly([at(b, za, o0, y), at(b, zb, o0, y), at(b, zb, o1, y), at(b, za, o1, y)], [0, 1, 0], c);
          }
        };
        if (lod === 1) {
          // One block: the inner face, the top, the outer face.
          face(sg < 0 ? -I : I, SLAB_TOP, STRUCT.COPING, [-sg, 0, 0], CONCRETE);
          top(lo, hi, STRUCT.COPING, scaled(CONCRETE, 1.1));
          face(sg < 0 ? -O : O, SLAB_TOP, STRUCT.COPING, [sg, 0, 0], CONCRETE_DARK);
        } else {
          // The kerb: inner face, top and outer face; the coping: a slab a little wider outside, its underside seen from below.
          face(sg < 0 ? -I : I, SLAB_TOP, STRUCT.KERB, [-sg, 0, 0], CONCRETE);
          top(lo, hi, STRUCT.KERB, scaled(CONCRETE, 1.05));
          face(sg < 0 ? -O : O, SLAB_TOP, STRUCT.KERB, [sg, 0, 0], CONCRETE_DARK);
          const cy0 = STRUCT.COPING - STRUCT.COPING_THICK;
          const cOut = sg * (Math.abs(sg < 0 ? lo : hi) + STRUCT.COPING_OVER);
          face(sg < 0 ? -I : I, cy0, STRUCT.COPING, [-sg, 0, 0], CONCRETE);
          top(sg < 0 ? cOut : I, sg < 0 ? -I : cOut, STRUCT.COPING, scaled(CONCRETE, 1.12));
          face(cOut, cy0, STRUCT.COPING, [sg, 0, 0], CONCRETE_DARK);
          for (let i = 0; i + 1 < frames.length; i++) {
            const za = frames[i] as number;
            const zb = frames[i + 1] as number;
            m.poly([at(b, za, sg < 0 ? cOut : I, cy0), at(b, zb, sg < 0 ? cOut : I, cy0), at(b, zb, sg < 0 ? -I : cOut, cy0), at(b, za, sg < 0 ? -I : cOut, cy0)], [0, -1, 0], CONCRETE_UNDER);
          }
        }
      }
      // The pilasters (a taller post every `PILASTER_EVERY`, and at each run's ends) and the balusters between the posts (the near level).
      if (lod === 0) {
        for (let k = 0; k < posts.length; k++) {
          const post = posts[k] as Post;
          const z = post.z;
          const first = k === 0 || (posts[k - 1] as Post).run !== post.run;
          const last = k === posts.length - 1 || (posts[k + 1] as Post).run !== post.run;
          const pilaster = k % STRUCT.PILASTER_EVERY === 0 || first || last;
          const plo = sg < 0 ? -(O + STRUCT.PILASTER_OVER) : STRUCT.POST_IN;
          const phi = sg < 0 ? -STRUCT.POST_IN : O + STRUCT.PILASTER_OVER;
          const h = pilaster ? STRUCT.PILASTER_HEIGHT : STRUCT.KERB + 0.02;
          // A post that is no pilaster stands in the kerb's height only (under the coping): a block the balusters' bays are between.
          const half2 = STRUCT.POST_ALONG / 2;
          column(m, b, z - half2, z + half2, Math.min(plo, phi), Math.max(plo, phi), SLAB_TOP, h, CONCRETE, pilaster ? null : CONCRETE);
          // (The cap is wider along the road and outward, never inward: its inner face is the pilaster's.)
          if (pilaster) column(m, b, z - half2 - 0.06, z + half2 + 0.06, sg < 0 ? plo - 0.06 : plo, sg < 0 ? phi : phi + 0.06, h, h + 0.1, scaled(CONCRETE, 1.05), scaled(CONCRETE, 1.15));
        }
        for (let k = 0; k + 1 < posts.length; k++) {
          const pa = posts[k] as Post;
          const pb = posts[k + 1] as Post;
          if (pa.run !== pb.run) continue;
          const clear0 = pa.z + STRUCT.POST_ALONG / 2;
          const clear1 = pb.z - STRUCT.POST_ALONG / 2;
          const n = STRUCT.BALUSTERS;
          const pitch = (clear1 - clear0) / n;
          for (let j = 0; j < n; j++) {
            const z = clear0 + pitch * (j + 0.5);
            column(m, b, z - STRUCT.BALUSTER / 2, z + STRUCT.BALUSTER / 2, sg < 0 ? -(BRIDGE_PARAPET + 0.27) : BRIDGE_PARAPET + 0.07, sg < 0 ? -(BRIDGE_PARAPET + 0.07) : BRIDGE_PARAPET + 0.27, STRUCT.KERB, STRUCT.COPING - STRUCT.COPING_THICK, CONCRETE, null);
          }
        }
      }
    });
    if (sliceDue()) yield;
  }
  // The bascule's steel rail between the runs' end pilasters.
  if (bs !== null) {
    withMat("steel", () => {
      for (const sg of [-1, 1] as const) {
        const o = sg * (BRIDGE_PARAPET + 0.05);
        const z0 = bs.lo + STRUCT.POST_ALONG / 2;
        const z1 = bs.hi - STRUCT.POST_ALONG / 2;
        for (const y of lod === 0 ? [0.3, 0.7, 1.1] : [1.1]) m.prism(at(b, z0, o, y), at(b, z1, o, y), 0.04, 4, STEEL_PAINT, STEEL_PAINT);
        if (lod === 0) {
          const n = Math.max(1, Math.round((z1 - z0) / 2));
          for (let k = 0; k <= n; k++) {
            const z = z0 + ((z1 - z0) * k) / n;
            m.prism(at(b, z, o, 0.0), at(b, z, o, 1.1), 0.045, 4, STEEL_PAINT, STEEL_PAINT);
          }
        }
      }
    });
  }
  if (sliceDue()) yield;
}

/** The lamp standards: a pole on its pilaster, a gooseneck arm over the sidewalk, a sodium head, its lens glowing by its own night code. */
export function* lampStandards(env: StructEnv): Slices<void> {
  const { b, solid: m, lod } = env;
  const R = STRUCT.POLE_RADIUS;
  for (const s of [...lampStands(b), ...fillStands(b)]) {
    const x = b.centreX(s.z);
    const o = s.side * (BRIDGE_PARAPET + 0.2);
    const y0 = b.gradeAt(s.z);
    // (A standard of `lampStands` stands on a post's pilaster; one that fills the bascule's gap on the coping, or on the leaf itself.)
    const baseTop = s.index < lampStands(b).length ? STRUCT.PILASTER_HEIGHT + 0.1 : onLeaf(b, s) ? 0.05 : STRUCT.COPING;
    const o1 = o - s.side * STRUCT.ARM_REACH;
    const arm1: Vec3 = [x + o1, y0 + STRUCT.POLE_HEIGHT + 0.42, s.z];
    const arch = s.mount === "pole" ? null : (archAt(b, s.z) as NonNullable<ReturnType<typeof archAt>>);
    const rb = arch === null ? null : ribBounds(arch, s.z);
    if (s.mount === "rib") {
      // The arm comes from the rib's inner face at the pole's own height where the rib covers it, and from the rib's underside or top where it does not.
      const r = rb as NonNullable<typeof rb>;
      const yAtt = Math.min(Math.max(ARM_Y - 0.3, r.lo + 0.2), r.hi - 0.2);
      withMat("steel", () => m.prism([x + s.side * (RIB_IN + 0.1), y0 + yAtt, s.z], arm1, R * 0.9, 4, POLE, POLE));
    } else {
      // A pole on its pilaster, or from the rib's top (`top`), or none (`hanger`: the arm comes from the hanger over the post).
      if (s.mount === "pole") withMat("steel", () => m.prism([x + o, y0 + baseTop, s.z], [x + o, y0 + STRUCT.POLE_HEIGHT, s.z], R, lod === 0 ? 6 : 4, POLE, POLE));
      else if (s.mount === "top") withMat("steel", () => m.prism([x + o, y0 + (rb as NonNullable<typeof rb>).hi - 0.25, s.z], [x + o, y0 + STRUCT.POLE_HEIGHT, s.z], R, lod === 0 ? 6 : 4, POLE, POLE));
      const arm0: Vec3 = [x + o, y0 + STRUCT.POLE_HEIGHT - 0.05, s.z];
      withMat("steel", () => m.prism(arm0, arm1, R * 0.7, 4, POLE, POLE));
    }
    // The head: a housing and under it the lens (a glow in the colour of sodium).
    const hx = x + o1 - s.side * STRUCT.HEAD_LENGTH / 2 + s.side * 0.2;
    const hy = y0 + STRUCT.POLE_HEIGHT + 0.42;
    withMat("steel", () => m.box(hx, s.z, hy - 0.1, 1, 0, STRUCT.HEAD_LENGTH / 2, 0.17, 0.2, POLE, scaled(POLE, 1.3), true, null));
    withMat("painted", () => m.withHours(standCode(s), () => m.withGlow(LENS_GLOW, () => m.box(hx, s.z, hy - 0.125, 1, 0, STRUCT.HEAD_LENGTH / 2 - 0.08, 0.13, 0.025, LAMP_COLOUR.sodium, LAMP_COLOUR.sodium, false, LAMP_COLOUR.sodium))));
    if (sliceDue()) yield;
  }
}

/** The pylons: stepped and fluted shafts just outside the deck at the span's ends, each with a red lantern on its top. */
export function* pylons(env: StructEnv): Slices<void> {
  const { b, solid: m, lod, terrain } = env;
  for (const p of pylonBoxes(b)) {
    const g = b.gradeAt(p.z);
    // The foot: from the lowest ground under the pylon (a metre under it) up the first tier.
    let low = Infinity;
    for (const [su, sv] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) low = Math.min(low, terrain(p.x + su * PYLON_HALF, p.z + sv * PYLON_HALF));
    const foot = Math.min(low, g - 1) - 1;
    withMat("formed", () => {
      let y = foot;
      STRUCT.PYLON_TIERS.forEach(([half, top], t) => {
        const topY = g + top;
        const c = scaled(CONCRETE, 1 - 0.05 * t);
        m.box(p.x, p.z, y, 1, 0, half, half, topY - y, c, scaled(c, 1.15), true, null);
        // A tier's shoulder: a thin step where the tier above is narrower.
        if (t > 0 && lod === 0) {
          const prev = STRUCT.PYLON_TIERS[t - 1] as readonly [number, number];
          void prev;
        }
        // The flutes: ribs standing proud of each face, between the corners.
        if (lod === 0 && t >= 1 && t <= 2) {
          const n = t === 1 ? 4 : 3;
          for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            for (let k = 0; k < n; k++) {
              const s = (-half + (2 * half * (k + 0.5)) / n) * 0.84;
              const rx = p.x + fx * (half + 0.05) + (fz !== 0 ? s : 0);
              const rz = p.z + fz * (half + 0.05) + (fx !== 0 ? s : 0);
              const lo = t === 1 ? g + STRUCT.PYLON_TIERS[0]![1] + 0.35 : g + STRUCT.PYLON_TIERS[1]![1] + 0.3;
              m.box(rx, rz, lo, 1, 0, fx !== 0 ? 0.04 : 0.065, fz !== 0 ? 0.04 : 0.065, topY - 0.35 - lo, c, scaled(c, 1.12), true, null);
            }
          }
        }
        y = topY;
      });
      // The cap: a slab wider than the shaft, and over it a lantern's base.
      const capY = g + (STRUCT.PYLON_TIERS[STRUCT.PYLON_TIERS.length - 1] as readonly [number, number])[1];
      m.box(p.x, p.z, capY, 1, 0, 0.85, 0.85, 0.22, CONCRETE, scaled(CONCRETE, 1.12), true, scaled(CONCRETE, 0.6));
      m.box(p.x, p.z, capY + 0.22, 1, 0, 0.42, 0.42, 0.4, CONCRETE, scaled(CONCRETE, 1.1), true, null);
    });
    // The red lantern: glass that glows by the night code, a roof.
    const capY = g + (STRUCT.PYLON_TIERS[STRUCT.PYLON_TIERS.length - 1] as readonly [number, number])[1] + 0.62;
    withMat("painted", () => {
      m.withHours(pylonCode(p.index), () => m.withGlow(LENS_GLOW, () => m.cylinder(p.x, p.z, capY, 0.26, 0.5, 8, RED, RED)));
      m.cylinder(p.x, p.z, capY + 0.5, 0.34, 0.2, 8, HOUSE_ROOF, HOUSE_ROOF, 0.03);
    });
    if (sliceDue()) yield;
  }
}

/** The night code of a pylon's red light, and the world position of its lens (for a lamp record of the list). */
export function pylonCode(index: number): number {
  return lampCode(0x7a10 + index * 1013);
}
export function pylonLens(b: Bridge, index: number): { x: number; y: number; z: number } {
  const p = pylonBoxes(b)[index] as { x: number; z: number };
  return { x: p.x, y: b.gradeAt(p.z) + (STRUCT.PYLON_TIERS[STRUCT.PYLON_TIERS.length - 1] as readonly [number, number])[1] + 0.62 + 0.25, z: p.z };
}

/** A square frustum from half side `h0` at `y0` to `h1` at `y0 + h` (axes along x and z), and over it a pyramid `tip` tall: an obelisk. */
function obelisk(m: MeshBuilder, x: number, z: number, y0: number, h: number, h0: number, h1: number, tip: number, c: Rgb): void {
  const y1 = y0 + h;
  const corner = (sx: number, sz: number, hh: number, y: number): Vec3 => [x + sx * hh, y, z + sz * hh];
  const sides: readonly (readonly [number, number, number, number])[] = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]];
  for (const [ax, az, bx, bz] of sides) {
    const hint: Vec3 = [(ax + bx) / 2, 0, (az + bz) / 2];
    m.poly([corner(ax, az, h0, y0), corner(bx, bz, h0, y0), corner(bx, bz, h1, y1), corner(ax, az, h1, y1)], hint, c);
    m.poly([corner(ax, az, h1, y1), corner(bx, bz, h1, y1), [x, y1 + tip, z]], [hint[0], 0.6, hint[2]], scaled(c, 1.08));
  }
}

/** Where a pier house stands: the pier's z, the side of the deck (the sign of x from the centre line) and the pier's bank (-1 the south pier, 1 the north: the channel lies the other way along z). */
export type PierHouse = { readonly x: number; readonly z: number; readonly side: -1 | 1; readonly bank: -1 | 1 };
export function pierHouses(b: Bridge): readonly PierHouse[] {
  const bs = bascule(b);
  if (bs === null) return [];
  const out: PierHouse[] = [];
  for (const [z, bank] of [[bs.lo, -1], [bs.hi, 1]] as const) for (const side of [-1, 1] as const) out.push({ x: b.centreX(z) + side * STRUCT.HOUSE_OFF, z, side, bank });
  return out;
}

/**
 * The pier houses: four, one at each corner of the bascule's two piers (outside the deck's edge and the arches' ribs, on an outrigger tower from the sea floor), each a small concrete house with a door on the wall toward the deck, a window on the wall toward
 * the channel and one on the outer wall, a stepped top (a cornice and a smaller tier) and a short obelisk; on the east (up-harbour) houses the channel light stands on the cornice's channel-side corner, red on the south pier and green on the north (`hueOf`).
 */
export function* houses(env: StructEnv): Slices<void> {
  const { b, solid: m, lod, terrain } = env;
  for (const h of pierHouses(b)) {
    const { x, z, side, bank } = h;
    const g = b.gradeAt(z);
    const toChannel = -bank;
    let low = Infinity;
    for (const [su, sv] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) low = Math.min(low, terrain(x + su * 1.4, z + sv * 1.4));
    const floor = g - 0.05;
    const foot = Math.min(low, floor - 3) - 1;
    const HA = STRUCT.HOUSE_ACROSS;
    const HL = STRUCT.HOUSE_ALONG;
    const HH = STRUCT.HOUSE_HEIGHT;
    withMat("formed", () => {
      // The outrigger tower from the sea floor to the house's floor, and the floor's slab a little wider.
      m.box(x, z, foot, 1, 0, 1.3, 1.3, floor - 0.6 - foot, CONCRETE_DARK, CONCRETE_DARK, false, null);
      m.box(x, z, floor - 0.6, 1, 0, HA + 0.25, HL + 0.25, 0.6, CONCRETE, scaled(CONCRETE, 1.1), true, CONCRETE_UNDER);
      // The walls, the cornice, the second tier, a pedestal and the obelisk.
      m.box(x, z, floor, 1, 0, HA, HL, HH, HOUSE_WALL, HOUSE_WALL, false, null);
      m.box(x, z, floor + HH, 1, 0, HA + 0.2, HL + 0.2, 0.25, scaled(HOUSE_WALL, 1.05), scaled(HOUSE_WALL, 1.12), true, CONCRETE_UNDER);
      m.box(x, z, floor + HH + 0.25, 1, 0, HA - 0.3, HL - 0.3, 0.3, scaled(HOUSE_WALL, 1.02), scaled(HOUSE_WALL, 1.1), true, null);
      m.box(x, z, floor + HH + 0.55, 1, 0, 0.55, 0.55, 0.3, scaled(HOUSE_WALL, 1.0), scaled(HOUSE_WALL, 1.1), true, null);
      obelisk(m, x, z, floor + HH + 0.85, lod === 0 ? 1.6 : 1.4, 0.42, 0.17, 0.35, scaled(HOUSE_WALL, 0.98));
    });
    if (lod === 0) {
      withMat("painted", () => {
        const out = (dx: number, dz: number): Vec3 => [dx, 0, dz];
        // The door, on the wall toward the deck (and so toward the sidewalk), with a hood over it; the window toward the channel and one on the outer wall.
        const xi = x - side * (HA + 0.03);
        m.poly([[xi, floor, z - 0.5], [xi, floor, z + 0.5], [xi, floor + 2.0, z + 0.5], [xi, floor + 2.0, z - 0.5]], out(-side, 0), [0.16, 0.09, 0.05]);
        m.box(x - side * (HA + 0.12), z, floor + 2.05, 1, 0, 0.12, 0.62, 0.1, scaled(HOUSE_WALL, 0.9), scaled(HOUSE_WALL, 1.1), true, null);
        const zc = z + toChannel * (HL + 0.03);
        m.poly([[x - 0.55, floor + 1.0, zc], [x + 0.55, floor + 1.0, zc], [x + 0.55, floor + 2.0, zc], [x - 0.55, floor + 2.0, zc]], out(0, toChannel), [0.04, 0.06, 0.08]);
        const xo = x + side * (HA + 0.03);
        m.poly([[xo, floor + 1.1, z - 0.5], [xo, floor + 1.1, z + 0.5], [xo, floor + 1.9, z + 0.5], [xo, floor + 1.9, z - 0.5]], out(side, 0), [0.04, 0.06, 0.08]);
      });
    }
    // The channel light: red on the south pier, green on the north, on the east houses' cornice at the channel's corner.
    if (side === 1) {
      const hue = hueOf(bank);
      const col = hue === "red" ? RED : GREEN;
      const lz = z + toChannel * (HL - 0.2);
      const top = floor + HH + 0.25;
      withMat("painted", () => {
        m.cylinder(x + 0.9, lz, top, 0.3, 0.12, 8, HOUSE_ROOF, HOUSE_ROOF);
        m.withHours(channelCode(bank), () => m.withGlow(LENS_GLOW, () => m.cylinder(x + 0.9, lz, top + 0.12, 0.24, 0.5, 8, col, col)));
        m.cylinder(x + 0.9, lz, top + 0.62, 0.32, 0.18, 8, HOUSE_ROOF, HOUSE_ROOF, 0.03);
      });
    }
    if (sliceDue()) yield;
  }
}

export function channelCode(bank: 1 | -1): number {
  return lampCode(0x3c10 + (bank < 0 ? 1 : 2) * 1019);
}
export function channelLens(b: Bridge, bank: 1 | -1): { x: number; y: number; z: number } | null {
  const bs = bascule(b);
  if (bs === null) return null;
  const z = bank < 0 ? bs.lo : bs.hi;
  return { x: b.centreX(z) + STRUCT.HOUSE_OFF + 0.9, y: b.gradeAt(z) - 0.05 + STRUCT.HOUSE_HEIGHT + 0.25 + 0.12 + 0.25, z: z - bank * (STRUCT.HOUSE_ALONG - 0.2) };
}
