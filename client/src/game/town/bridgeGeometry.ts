/**
 * The coast highway's bridge over a river's mouth, drawn plainly: the deck as the simulation has it (`sim/town/bridgeDeck.ts`) with its paving, its slab, its parapets,
 * its piers and its abutments. A pure function of the world's seed, a bridge and a level of detail, as the highway's cells are (`highwayCells.ts`); it is not in the
 * town's batches and `bridgeParts.ts` streams it by the camera's place.
 *
 * - **Paving.** The highway's own (`highwayLook.ts`: stretches with their frames and tones, the asphalt in three bands across, the seams, the white edge lines, the yellow
 *   dashes and all the wear), laid on the deck's height over the span from `zA` to `zB` and nowhere else: the highway's strip and cells are cut at the span's ends, so
 *   the two meet along the end line with no gap and nothing twice. The asphalt is the bed's width (`ROAD_BED_HALF`), as it is in the town's strip.
 * - **Curbs and sidewalks.** A curb's strip (`CURB_STRIP` wide) and the sidewalk to the deck's edge, each side, a few centimetres over the asphalt (the ground a walker stands on
 *   is flat across the deck, so the rise is the tolerance of a foot and not a kerb's height).
 * - **The slab.** Concrete, `BRIDGE_SLAB` deep under the grade line, its top just under the paving and its sides and underside swept along the deck.
 * - **The parapets.** A post every 3 m, a top rail and a mid rail on each side; the simulation holds a hull a radius inboard of their inner faces (`BRIDGE_PARAPET`).
 * - **The piers** (`bridgePiers`): a plain rectangular pier from the slab's underside to the ground under it, and an abutment under each end where the ground falls away under the
 *   deck. A pier whose ground stands within a pier's least height of the deck is not drawn, and one that stands in the ground is drawn to a metre under it.
 *
 * What the landmark's architecture (pylons, bascule leaves, lamps) will add is another stage's. Nothing here decides where anything stands.
 */
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { BRIDGE_HALF, BRIDGE_SLAB, PIER_ACROSS, PIER_ALONG, bridgePiers, type Bridge } from "../../sim/town/bridgeDeck.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { SLOT, envParts, highwayKey, layDashes, layFeatures, layRows, type HighwayEnv } from "./highwayLook.js";
import { MeshBuilder, type MeshArrays, type Rgb, type Vec3 } from "./meshBuilder.js";
import { CURB, SIDEWALK } from "./palette.js";
import { sweep, type SweepLook } from "./railGeometry.js";
import type { Frame, Profile } from "./railConstants.js";
import { Surface, clipLine, type P2 } from "./surface.js";
import { texBox, type SurfaceSpec } from "./trackLook.js";
import { townGround } from "./townGeometry.js";
import type { TownGround } from "./townTypes.js";
import { withMat } from "./materials.js";

/** The rows' length along the road at each level of detail, metres. */
export const BRIDGE_ROW: Readonly<Record<BridgeLod, number>> = { 0: 2, 1: 8 };
export type BridgeLod = 0 | 1;
/** The width of a curb's strip beside the asphalt, and the lifts over the grade line of the sidewalk and its curb, metres (the asphalt's is the roadway's, 1.2 cm). */
export const CURB_STRIP = 0.18;
export const SIDEWALK_LIFT = 0.03;
export const CURB_LIFT = 0.035;
/** The slab's top stands this far under the grade line, so that the paving, a centimetre or three over it, is the surface. */
export const SLAB_TOP = -0.02;
/** The parapets: the posts' spacing and height, the rails' bounds across and heights, metres. */
export const POST_PITCH = 3;
export const POST_HEIGHT = 1.0;
export const RAIL_INNER = 6.82;
export const RAIL_OUTER = BRIDGE_HALF + 0.03;
export const POST_INNER = 6.85;
export const TOP_RAIL: readonly [number, number] = [1.0, 1.12];
export const MID_RAIL: readonly [number, number] = [0.5, 0.6];
/** The least height a pier is drawn at, and how far under the ground it goes, metres. */
export const PIER_LEAST = 0.8;
export const PIER_BURY = 1.0;

const CONCRETE: Rgb = [0.36, 0.36, 0.34];
const CONCRETE_UNDER: Rgb = [0.24, 0.24, 0.23];
const concrete = (wear: number): SurfaceSpec => ({ layer: "concrete_board", tint: [1.0, 1.0, 0.97], wear, wearKind: "grime", wear2: 0.14, wearKind2: "moss" });

/** What the drawing is made from: a bridge, the highway's hashing key, the ground the paving's polygons lie on and the terrain the piers stand on. */
export type BridgeWorld = {
  readonly seed: number;
  readonly key: number;
  readonly bridge: Bridge;
  readonly ground: TownGround;
  /** The terrain's height at a world point (the engine's sample, with the town's hooks). */
  terrain(x: number, z: number): number;
};

/** What a bridge is drawn into: the flat ground layer (the paving, curbs and sidewalks) and the standing one (the slab, parapets, piers). */
export type BridgeArrays = { readonly flat: MeshArrays | null; readonly solid: MeshArrays | null };

/** The frames of the deck along the road, `step` m apart from `zA` to `zB` (the last at `zB` exactly): offsets are taken across in x, as the deck's width is. */
function framesOf(b: Bridge, step: number): Frame[] {
  const n = Math.max(1, Math.round((b.zB - b.zA) / step));
  const out: Frame[] = [];
  for (let i = 0; i <= n; i++) {
    const z = i === n ? b.zB : b.zA + ((b.zB - b.zA) * i) / n;
    out.push({ x: b.centreX(z), z, g: b.gradeAt(z), nx: 1, nz: 0 });
  }
  return out;
}

/** A bridge's world: its highway key and the town's ground, whose heights are replaced by the deck's where the paving is laid. */
export function bridgeWorld(seed: number, bridge: Bridge, ground: TownGround = townGround(seed), terrain?: (x: number, z: number) => number): BridgeWorld {
  return { seed, key: highwayKey(seed), bridge, ground, terrain: terrain ?? ((x, z) => ground.heightAt(x, z)) };
}

/** The deck's pieces as a builder's polygons, in the slice discipline of the scheduler. */
export function* bridgeSlices(w: BridgeWorld, lod: BridgeLod): Slices<BridgeArrays> {
  const b = w.bridge;
  const flat = new MeshBuilder();
  const solid = new MeshBuilder();
  const heightAt = (_x: number, z: number): number => b.gradeAt(z);
  const g: TownGround = { ...w.ground, heightAt, roadX: b.centreX };
  const surf = new Surface(g, () => flat);

  // The paving: the highway's look over the span, cut at its two ends (and so at no other line).
  const region = (poly: readonly P2[]): P2[][] => {
    const a = clipLine(poly, [0, b.zA], [1, b.zA], true);
    if (a.length < 3) return [];
    const c = clipLine(a, [0, b.zB], [1, b.zB], false);
    return c.length < 3 ? [] : [c];
  };
  const accepts = (pts: readonly P2[]): boolean => pts.every((p) => p[1] >= b.zA && p[1] <= b.zB);
  const env: HighwayEnv = {
    seed: w.seed, key: w.key, near: false, height: heightAt, full: [b.zA - 1, b.zB + 1], manholes: false, marks: true, centre: b.centreX,
    stretches: new Map(), memo: { last: null, frames: new Map() }, ...envParts(surf, region, accepts),
  };
  layRows(env, b.zA, b.zB, BRIDGE_ROW[lod]);
  layDashes(env, b.zA, b.zB);
  if (sliceDue()) yield;
  for (let S = Math.floor(b.zA / SLOT); S * SLOT < b.zB; S++) {
    layFeatures(env, S, lod);
    if (sliceDue()) yield;
  }

  // Curbs and sidewalks: strips of the rows' length, each side.
  const step = BRIDGE_ROW[lod];
  const frames = framesOf(b, step);
  const walk: Over = { layer: "sidewalk", wear: 0.2, wearKind: "grime", rank: RANK.base };
  const curb: Over = { layer: "sidewalk", tint: [1.3, 1.3, 1.25], wear: 0.15, wearKind: "grime", rank: RANK.base };
  for (let i = 0; i + 1 < frames.length; i++) {
    const f0 = frames[i] as Frame;
    const f1 = frames[i + 1] as Frame;
    for (const sg of [-1, 1]) {
      const strip = (o0: number, o1: number): P2[] => [[f0.x + sg * o0, f0.z], [f0.x + sg * o1, f0.z], [f1.x + sg * o1, f1.z], [f1.x + sg * o0, f1.z]];
      const c = strip(ROAD_BED_HALF, ROAD_BED_HALF + CURB_STRIP);
      const s = strip(ROAD_BED_HALF + CURB_STRIP, BRIDGE_HALF);
      surf.pave(c, CURB_LIFT, CURB, curb);
      surf.pave(s, SIDEWALK_LIFT, SIDEWALK, walk);
    }
    if (i % 16 === 15 && sliceDue()) yield;
  }

  // The slab: concrete under the paving, its ends closed.
  const look: SweepLook = { top: concrete(0.2), side: concrete(0.3) };
  const SLAB: Profile = [[-BRIDGE_HALF, -BRIDGE_SLAB], [-BRIDGE_HALF, SLAB_TOP], [BRIDGE_HALF, SLAB_TOP], [BRIDGE_HALF, -BRIDGE_SLAB]];
  withMat("formed", () => {
    sweep(solid, frames, SLAB, 0, CONCRETE_UNDER, true, CONCRETE, look);
    for (const [f, hint] of [[frames[0] as Frame, [0, 0, -1]], [frames[frames.length - 1] as Frame, [0, 0, 1]]] as const) {
      const p = (o: number, dy: number): Vec3 => [f.x + o, f.g + dy, f.z];
      solid.poly([p(-BRIDGE_HALF, -BRIDGE_SLAB), p(-BRIDGE_HALF, SLAB_TOP), p(BRIDGE_HALF, SLAB_TOP), p(BRIDGE_HALF, -BRIDGE_SLAB)], hint, CONCRETE);
    }
  });
  if (sliceDue()) yield;

  // The parapets: rails along each side, and posts every `POST_PITCH` m.
  withMat("formed", () => {
    for (const sg of [-1, 1]) {
      for (const [lo, hi] of [TOP_RAIL, MID_RAIL]) {
        const o0 = sg * RAIL_INNER;
        const o1 = sg * RAIL_OUTER;
        const profile: Profile = sg > 0 ? [[o0, lo], [o0, hi], [o1, hi], [o1, lo]] : [[o1, lo], [o1, hi], [o0, hi], [o0, lo]];
        if (lod === 1 && lo === MID_RAIL[0]) continue;
        sweep(solid, frames, profile, 0, CONCRETE, true, CONCRETE, { top: concrete(0.25), side: concrete(0.3) });
      }
    }
    if (lod === 0) {
      const n = Math.max(1, Math.round((b.zB - b.zA) / POST_PITCH));
      for (let k = 0; k <= n; k++) {
        const z = b.zA + ((b.zB - b.zA) * k) / n;
        const x = b.centreX(z);
        for (const sg of [-1, 1]) {
          const across = (POST_INNER + BRIDGE_HALF) / 2;
          const half = (BRIDGE_HALF - POST_INNER) / 2;
          texBox(solid, x + sg * across, z, SLAB_TOP, 1, 0, half, 0.075, POST_HEIGHT - SLAB_TOP, concrete(0.3), false, CONCRETE, false);
        }
      }
    }
  });
  if (sliceDue()) yield;

  // The piers and the abutments: plain boxes from the slab's underside to the ground.
  withMat("formed", () => {
    const under = (z: number): number => b.gradeAt(z) - BRIDGE_SLAB;
    const stand = (cx: number, cz: number, ux: number, uz: number, halfU: number, halfV: number, top: number): void => {
      // The lowest ground under the footprint's corners and middle.
      let low = Infinity;
      for (const [su, sv] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        low = Math.min(low, w.terrain(cx + ux * halfU * su + uz * halfV * sv, cz + uz * halfU * su - ux * halfV * sv));
      }
      if (!(top - low >= PIER_LEAST)) return;
      texBox(solid, cx, cz, low - PIER_BURY, ux, uz, halfU, halfV, top - low + PIER_BURY, concrete(0.35), false, CONCRETE, false);
    };
    for (const p of bridgePiers(b)) {
      const m = b.centreX(p.z + 0.5) - b.centreX(p.z - 0.5);
      const len = Math.sqrt(1 + m * m);
      stand(p.x, p.z, 1 / len, -m / len, PIER_ACROSS, PIER_ALONG, under(p.z) + 0.1);
    }
    // The abutments: a block under each end, the deck's width and 3 m along it, where the ground falls away from under the slab.
    for (const [z, toward] of [[b.zA, 1], [b.zB, -1]] as const) {
      const zc = z + toward * 1.5;
      const m = b.centreX(zc + 0.5) - b.centreX(zc - 0.5);
      const len = Math.sqrt(1 + m * m);
      stand(b.centreX(zc), zc, 1 / len, -m / len, BRIDGE_HALF - 0.1, 1.5, under(zc) + 0.1);
    }
  });
  return { flat: flat.vertices > 0 ? flat.finish() : null, solid: solid.vertices > 0 ? solid.finish() : null };
}

/** The drawing's arrays, built at once. */
export function bridgeArrays(w: BridgeWorld, lod: BridgeLod): BridgeArrays {
  const it = bridgeSlices(w, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
