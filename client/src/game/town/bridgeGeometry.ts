/**
 * The coast highway's bridge over a river's mouth, drawn: the deck as the simulation has it (`sim/town/bridgeDeck.ts`) with its paving, curbs and sidewalks, and the structure of a coast road's concrete bridge of the
 * 1930s over, under and beside it (`bridgeStructure.ts`: haunched girders, piers with cutwaters, a bascule drawn closed, balustrades, Art Deco pylons, lamp standards, the operator's houses). A pure function of the
 * world's seed, a bridge and a level of detail, as the highway's cells are (`highwayCells.ts`); it is not in the town's batches and `bridgeParts.ts` streams it by the camera's place.
 *
 * - **Paving.** The highway's own (`highwayLook.ts`: stretches with their frames and tones, the asphalt in three bands across, the seams, the white edge lines, the yellow dashes and all the wear), laid on the deck's
 *   height over the span from `zA` to `zB` and nowhere else: the highway's strip and cells are cut at the span's ends, so the two meet along the end line with no gap and nothing twice. The asphalt is the bed's width.
 * - **Curbs and sidewalks.** A curb's strip (`CURB_STRIP` wide) and the sidewalk to the deck's edge, each side, a few centimetres over the asphalt (the ground a walker stands on is flat across the deck, so the rise is
 *   the tolerance of a foot and not a kerb's height).
 * - **The structure** (`bridgeStructure.ts`): everything that stands is the standing layer, the flat layer holds the paving, curbs and sidewalks alone. Nothing here decides where anything stands.
 */
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { BRIDGE_HALF, mouthRange, type Bridge } from "../../sim/town/bridgeDeck.js";
import { arches } from "./bridgeArches.js";
import { deck, houses, lampStandards, parapets, pylons, supports, type StructEnv } from "./bridgeStructure.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { SLOT, envParts, highwayKey, layDashes, layFeatures, layRows, type HighwayEnv } from "./highwayLook.js";
import { MeshBuilder, type MeshArrays } from "./meshBuilder.js";
import { ASPHALT, CURB, SIDEWALK } from "./palette.js";
import { ROADWAY_LIFT } from "./streetGeometry.js";
import type { Frame } from "./railConstants.js";
import { Surface, clipLine, type P2 } from "./surface.js";
import { townGround } from "./townGeometry.js";
import type { TownGround } from "./townTypes.js";

/** The rows' length along the road at each level of detail, metres. */
export const BRIDGE_ROW: Readonly<Record<BridgeLod, number>> = { 0: 2, 1: 8 };
export type BridgeLod = 0 | 1;
/** The width of a curb's strip beside the asphalt, and the lifts over the grade line of the sidewalk and its curb, metres (the asphalt's is the roadway's, 1.2 cm). */
export const CURB_STRIP = 0.18;
/** The open stretch's asphalt strip begins this far outside the bed's, metres. */
const OPEN_GAP = 0.02;
export const SIDEWALK_LIFT = 0.03;
export const CURB_LIFT = 0.035;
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
  // Where the road inland leaves the highway the road's side of the deck is open: no curb and no sidewalk there (the strip is the road's asphalt), as the parapet's run begins at the pylons.
  const open = mouthRange(b);
  const road: Over = { layer: "asphalt", wear: 0.1, wearKind: "grime", rank: RANK.base };
  for (let i = 0; i + 1 < frames.length; i++) {
    const f0 = frames[i] as Frame;
    const f1 = frames[i + 1] as Frame;
    for (const sg of [-1, 1]) {
      // The frame's pieces by what the strip is: [from, to] as fractions along the frame, and whether it lies in the open stretch.
      let pieces: readonly (readonly [number, number, boolean])[] = [[0, 1, false]];
      if (sg === 1 && open !== null) {
        const t = (z: number): number => Math.min(1, Math.max(0, (z - f0.z) / (f1.z - f0.z)));
        const a = t(open[0]);
        const c = t(open[1]);
        const list: (readonly [number, number, boolean])[] = [];
        if (a > 0) list.push([0, a, false]);
        if (c > a) list.push([a, c, true]);
        if (c < 1) list.push([c, 1, false]);
        pieces = list;
      }
      for (const [t0, t1, inOpen] of pieces) {
        const z0 = t0 === 0 ? f0.z : f0.z + (f1.z - f0.z) * t0;
        const z1 = t1 === 1 ? f1.z : f0.z + (f1.z - f0.z) * t1;
        const x0 = t0 === 0 ? f0.x : b.centreX(z0);
        const x1 = t1 === 1 ? f1.x : b.centreX(z1);
        const strip = (o0: number, o1: number): P2[] => [[x0 + sg * o0, z0], [x0 + sg * o1, z0], [x1 + sg * o1, z1], [x1 + sg * o0, z1]];
        if (inOpen) {
          // (Two centimetres off the bed's asphalt, whose rows' chords stand a millimetre off the curve the cut is on: no two faces overlap.)
          surf.pave(strip(ROAD_BED_HALF + OPEN_GAP, BRIDGE_HALF), ROADWAY_LIFT, ASPHALT, road);
          continue;
        }
        surf.pave(strip(ROAD_BED_HALF, ROAD_BED_HALF + CURB_STRIP), CURB_LIFT, CURB, curb);
        surf.pave(strip(ROAD_BED_HALF + CURB_STRIP, BRIDGE_HALF), SIDEWALK_LIFT, SIDEWALK, walk);
      }
    }
    if (i % 16 === 15 && sliceDue()) yield;
  }

  // The structure: the deck's slab and girders, the piers, the parapets, the lamp standards, the pylons and the operator's houses.
  const built: StructEnv = { b, lod, solid, terrain: w.terrain };
  yield* deck(built);
  yield* supports(built);
  yield* parapets(built);
  yield* arches(built);
  yield* lampStandards(built);
  yield* pylons(built);
  yield* houses(built);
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
