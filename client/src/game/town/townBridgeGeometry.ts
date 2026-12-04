/**
 * The town bridge drawn (`sim/town/townBridgeDeck.ts`): a low concrete bridge of a harbour town across the river at its head, on bents of two round columns, with a single-leaf steel bascule drawn closed over the channel,
 * a concrete parapet with a rail over the sidewalks, a few lamp standards and, on the bascule's piers, the channel's red and green lights. A pure function of the world's seed, the span and a level of detail; it is not in the
 * town's batches and `bridgeParts.ts` streams it with the highway's bridge, by the camera's place.
 *
 * - **One source.** Every height and every offset is the simulation's: the grade line (`gradeAt`), the width (`half`, `roadHalf`), the parapets' inner faces (`parapet`), the piers (`townPiers`) and the lamp standards
 *   (`townLamps`). The paving is the flat layer, laid from the deck's first end to its second and nowhere else (the streets end at the landings: `kind: "bridge"` ends make nothing, so no pavement is laid twice); the standing layer
 *   holds the slab, its fascia beams, the bents, the parapet, the lamps and the bascule's house.
 * - **Under the deck.** The slab is `TB_SLAB` thick, its edges fascia beams that deepen over a support and, where the ground stands within `WALL_NEAR` metres under the slab, come down to it: a wall along the approach, so that the
 *   ramp's underside is closed where the ground is close and open where the water is.
 * - **Counts.** About 9,000 vertices at the near level and 3,000 at the far one (`townBridgeGeometry.test.ts`).
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { TB_BASCULE, TB_LAMP_OFF, TB_OPEN, TB_PIER_ACROSS, TB_PIER_ALONG, TB_POLE_HEIGHT, TB_SLAB, townLamps, townPiers, type TownLamp, type TownSpan } from "../../sim/town/townBridgeDeck.js";
import { hueOf } from "../../sim/town/port/estuary/jetties.js";
import { CURB_LIFT, CURB_STRIP, SIDEWALK_LIFT } from "./bridgeGeometry.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { LAMP_COLOUR, LENS_GLOW, lampCode } from "./props/lamps.js";
import { withMat } from "./materials.js";
import { MeshBuilder, scaled, type MeshArrays, type Rgb, type Vec3 } from "./meshBuilder.js";
import { ASPHALT, CURB, PAINT_YELLOW, SIDEWALK } from "./palette.js";
import { ROADWAY_LIFT } from "./streetGeometry.js";
import { Surface, type P2 } from "./surface.js";
import { townGround } from "./townGeometry.js";
import type { TownGround } from "./townTypes.js";

export type TownBridgeLod = 0 | 1;
/** The rows' length along the road at each level of detail, metres. */
export const TOWN_BRIDGE_ROW: Readonly<Record<TownBridgeLod, number>> = { 0: 3, 1: 10 };

/** Every authored number of the structure, metres. */
export const TB = {
  /** The slab's top under the paving, the fascia's width, its depth under the slab over a support and at the middle of a span, and the bascule's at the hinge and at the tip. */
  SLAB_TOP: -0.02,
  FASCIA: 0.5,
  DEPTH_END: 0.9,
  DEPTH_MID: 0.45,
  LEAF_END: 1.5,
  LEAF_TIP: 0.7,
  /** The slab's edge stands this far past the sidewalk's. */
  EDGE_OVER: 0.2,
  /** Where the ground stands this close under the slab at a fascia, the fascia is a wall down to it (and a little under). */
  WALL_NEAR: 2.3,
  /** A bent's columns: their offsets from the centre line, radius, and the cap beam's height and half length along the road. */
  COLUMNS: [-2.6, 2.6] as readonly number[],
  COLUMN_R: 0.5,
  CAP: 0.7,
  CAP_ALONG: 0.65,
  /** A bascule pier's block: how far under the slab it reaches, and how far into the ground. */
  PIER_BURY: 1.0,
  /** The parapet: the kerb's height and width, the posts' pitch, width and height over the paving, the top rail's and the middle rail's heights. */
  KERB: 0.38,
  POST_PITCH: 3,
  POST: 0.22,
  POST_HEIGHT: 1.05,
  RAIL: 0.12,
  RAILS: [1.0, 0.62] as readonly number[],
  /** The lamp standard: pole radius, the arm's reach toward the road and the head's length. */
  POLE_RADIUS: 0.07,
  ARM_REACH: 1.6,
  HEAD_LENGTH: 0.7,
  /** The bascule's house: half width across and along, wall height, its offset from the centre line (outside the parapet). */
  HOUSE_ACROSS: 1.2,
  HOUSE_ALONG: 1.1,
  HOUSE_HEIGHT: 2.3,
} as const;

const CONCRETE: Rgb = [0.5, 0.49, 0.46];
const CONCRETE_DARK: Rgb = [0.36, 0.36, 0.34];
const CONCRETE_UNDER: Rgb = [0.3, 0.3, 0.29];
const STEEL: Rgb = [0.2, 0.3, 0.27];
const STEEL_DARK: Rgb = scaled(STEEL, 0.6);
const POLE: Rgb = [0.14, 0.15, 0.16];
const HOUSE_WALL: Rgb = [0.7, 0.68, 0.6];
const HOUSE_ROOF: Rgb = [0.16, 0.16, 0.17];
const RED: Rgb = [0.95, 0.07, 0.05];
const GREEN: Rgb = [0.08, 0.85, 0.3];

/** What the drawing is made from: the world's seed, the span, the ground the paving's polygons lie on and the terrain the bents stand on. */
export type TownBridgeWorld = {
  readonly seed: number;
  readonly span: TownSpan;
  readonly ground: TownGround;
  /** The terrain's height at a world point (the engine's sample, with the town's hooks). */
  terrain(x: number, z: number): number;
};

export type TownBridgeArrays = { readonly flat: MeshArrays | null; readonly solid: MeshArrays | null };

export function townBridgeWorld(seed: number, span: TownSpan, terrain: (x: number, z: number) => number, ground: TownGround = townGround(seed)): TownBridgeWorld {
  return { seed, span, ground, terrain };
}

/** The night code of a lamp standard's lens, and of a channel light by the bank it marks (a street lamp's: on from dusk, off at dawn). */
export const townLampCode = (l: TownLamp): number => lampCode(0x6a00 + l.index * 977);
export const townChannelCode = (bank: 1 | -1): number => lampCode(0x6c10 + (bank < 0 ? 1 : 2) * 1019);

/** A point in the deck's frame: `o` across from the centre line, `y` over the grade line, at `z` along. */
const at = (s: TownSpan, z: number, o: number, y: number): Vec3 => [s.x + o, s.gradeAt(z) + y, z];

/** The z stations from `z0` to `z1`, `step` apart or a little less, with the grade line's two kinks among them where they fall inside. */
function stationsOf(s: TownSpan, z0: number, z1: number, step: number): number[] {
  const n = Math.max(1, Math.ceil((z1 - z0) / step));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(i === n ? z1 : z0 + ((z1 - z0) * i) / n);
  for (const k of [s.rampLo, s.rampHi]) if (k > z0 + 0.3 && k < z1 - 0.3) out.push(k);
  return out.sort((a, b) => a - b);
}

/** The bascule's two piers' z, the hinge's first. */
export function basculeOf(s: TownSpan): { readonly lo: number; readonly hi: number; readonly hinge: number; readonly tip: number } {
  const lo = s.axisZ - TB_BASCULE;
  const hi = s.axisZ + TB_BASCULE;
  // The leaf is hinged on the downtown's side.
  return { lo, hi, hinge: s.downtownLow ? lo : hi, tip: s.downtownLow ? hi : lo };
}

/** A lamp standard's lens in the world: the head's underside at the arm's end. */
export function townLampLens(s: TownSpan, l: TownLamp): { x: number; y: number; z: number } {
  return { x: s.x + l.side * (TB_LAMP_OFF - TB.ARM_REACH), y: s.gradeAt(l.z) + TB_POLE_HEIGHT + 0.3 - 0.12, z: l.z };
}

/** A channel light's lens: on the bascule's pier at the east face, one for each bank (red south, green north). */
export function townChannelLens(s: TownSpan, bank: 1 | -1): { x: number; y: number; z: number } {
  const b = basculeOf(s);
  const z = bank < 0 ? b.lo : b.hi;
  return { x: s.x + s.half + 0.9, y: s.gradeAt(z) + 1.45, z };
}

/** The deck's paving and structure, as a builder's polygons in the slice discipline of the scheduler. */
export function* townBridgeSlices(w: TownBridgeWorld, lod: TownBridgeLod): Slices<TownBridgeArrays> {
  const s = w.span;
  const flat = new MeshBuilder();
  const solid = new MeshBuilder();
  const g: TownGround = { ...w.ground, heightAt: (_x: number, z: number) => s.gradeAt(z), roadX: () => s.x };
  const surf = new Surface(g, () => flat);
  const step = TOWN_BRIDGE_ROW[lod];
  const zs = stationsOf(s, s.zA, s.zB, step);

  // The paving: asphalt between the curbs, the curb's strip, and the sidewalk to the deck's edge, from the first end to the second.
  const road: Over = { layer: "asphalt", wear: 0.15, wearKind: "grime", rank: RANK.base };
  const walk: Over = { layer: "sidewalk", wear: 0.2, wearKind: "grime", rank: RANK.base };
  const curb: Over = { layer: "sidewalk", tint: [1.3, 1.3, 1.25], wear: 0.15, wearKind: "grime", rank: RANK.base };
  const hw = s.roadHalf;
  for (let i = 0; i + 1 < zs.length; i++) {
    const z0 = zs[i] as number;
    const z1 = zs[i + 1] as number;
    const strip = (o0: number, o1: number): P2[] => [[s.x + o0, z0], [s.x + o1, z0], [s.x + o1, z1], [s.x + o0, z1]];
    surf.pave(strip(-hw, hw), ROADWAY_LIFT, ASPHALT, road);
    for (const sg of [-1, 1]) {
      const a = sg * hw;
      surf.pave(sg < 0 ? strip(a - CURB_STRIP, a) : strip(a, a + CURB_STRIP), CURB_LIFT, CURB, curb);
      surf.pave(sg < 0 ? strip(-s.half, a - CURB_STRIP) : strip(a + CURB_STRIP, s.half), SIDEWALK_LIFT, SIDEWALK, walk);
    }
    if (i % 16 === 15 && sliceDue()) yield;
  }
  // The yellow centre line, dashed (3 m of every 9), from 3 m in from each end.
  const mark: Over = { layer: "asphalt", wear: 0.3, wearKind: "grime", rank: RANK.paint };
  for (let z = s.zA + 3; z + 3 <= s.zB - 3; z += 9) {
    // Each dash is cut at the grade line's kinks, so that no flat quad lies a chord's sag under the slab's top.
    const cuts = [z, ...[s.rampLo, s.rampHi].filter((k) => k > z + 0.05 && k < z + 2.95), z + 3].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i] as number;
      const c = cuts[i + 1] as number;
      surf.pave([[s.x - 0.07, a], [s.x + 0.07, a], [s.x + 0.07, c], [s.x - 0.07, c]], ROADWAY_LIFT + 0.004, PAINT_YELLOW, mark);
    }
  }
  if (sliceDue()) yield;

  yield* structure(w, lod, solid);
  return { flat: flat.vertices > 0 ? flat.finish() : null, solid: solid.vertices > 0 ? solid.finish() : null };
}

/** The slab and its fascia beams, the bents, the bascule, the parapets, the lamp standards and the house. */
function* structure(w: TownBridgeWorld, lod: TownBridgeLod, m: MeshBuilder): Slices<void> {
  const s = w.span;
  const bas = basculeOf(s);
  const E = s.half + TB.EDGE_OVER;
  const SLAB_BOTTOM = TB.SLAB_TOP - TB_SLAB;
  const step = lod === 0 ? 2.5 : 8;
  const piers = townPiers(s);
  const supports = [s.zA, ...piers.map((p) => p.z), s.zB].sort((a, b) => a - b);
  const steelRun = (z: number): boolean => z > bas.lo - 1e-6 && z < bas.hi + 1e-6;

  // The slab: concrete over the land and the water, a steel plate over the channel, the top under the paving's lift.
  const slabRuns: readonly [number, number, boolean][] = [[s.zA, bas.lo, false], [bas.lo, bas.hi, true], [bas.hi, s.zB, false]];
  for (const [z0, z1, steel] of slabRuns) {
    withMat(steel ? "steel" : "formed", () => {
      const c = steel ? STEEL : CONCRETE;
      const zs = stationsOf(s, z0, z1, step);
      for (let i = 0; i + 1 < zs.length; i++) {
        const za = zs[i] as number;
        const zb = zs[i + 1] as number;
        m.poly([at(s, za, -E, TB.SLAB_TOP), at(s, za, E, TB.SLAB_TOP), at(s, zb, E, TB.SLAB_TOP), at(s, zb, -E, TB.SLAB_TOP)], [0, 1, 0], c);
        m.poly([at(s, za, -E, TB.SLAB_TOP), at(s, za, -E, SLAB_BOTTOM), at(s, zb, -E, SLAB_BOTTOM), at(s, zb, -E, TB.SLAB_TOP)], [-1, 0, 0], c);
        m.poly([at(s, za, E, TB.SLAB_TOP), at(s, zb, E, TB.SLAB_TOP), at(s, zb, E, SLAB_BOTTOM), at(s, za, E, SLAB_BOTTOM)], [1, 0, 0], c);
        m.poly([at(s, za, -E, SLAB_BOTTOM), at(s, zb, -E, SLAB_BOTTOM), at(s, zb, E, SLAB_BOTTOM), at(s, za, E, SLAB_BOTTOM)], [0, -1, 0], scaled(c, 0.7));
      }
    });
    if (sliceDue()) yield;
  }
  // The slab's two ends, closed where it begins at a landing.
  withMat("formed", () => {
    for (const [z, hint] of [[s.zA, [0, 0, -1]], [s.zB, [0, 0, 1]]] as const) m.poly([at(s, z, -E, TB.SLAB_TOP), at(s, z, -E, SLAB_BOTTOM), at(s, z, E, SLAB_BOTTOM), at(s, z, E, TB.SLAB_TOP)], hint, CONCRETE);
  });

  // The fascia beams, span by span between supports so that each deepens over its own supports; where the ground stands close under the slab the beam is a wall down to it.
  for (let k = 0; k + 1 < supports.length; k++) {
    const a = supports[k] as number;
    const c = supports[k + 1] as number;
    const steel = steelRun((a + c) / 2);
    for (const side of [-1, 1]) {
      const o0 = side < 0 ? -E : E - TB.FASCIA;
      const o1 = side < 0 ? -E + TB.FASCIA : E;
      const edge = side * (E - TB.FASCIA / 2);
      const depthAt = (z: number): number => {
        if (steel) {
          const t = Math.min(1, Math.abs(z - bas.tip) / (bas.hi - bas.lo));
          return TB.LEAF_TIP + (TB.LEAF_END - TB.LEAF_TIP) * t * t;
        }
        const u = Math.abs(((z - a) / (c - a)) * 2 - 1);
        return TB.DEPTH_MID + (TB.DEPTH_END - TB.DEPTH_MID) * u * u * u;
      };
      const bottomAt = (z: number): number => {
        const beam = SLAB_BOTTOM - depthAt(z);
        // The ground's height under the fascia here, from the grade line: a wall down to it where it stands within `WALL_NEAR` under the slab.
        const ground = w.terrain(s.x + edge, z) - s.gradeAt(z);
        return ground > SLAB_BOTTOM - TB.WALL_NEAR ? Math.min(beam, ground - 0.3) : beam;
      };
      const zs = stationsOf(s, a, c, step);
      withMat(steel ? "steel" : "formed", () => {
        const col = steel ? STEEL : CONCRETE_UNDER;
        for (let i = 0; i + 1 < zs.length; i++) {
          const za = zs[i] as number;
          const zb = zs[i + 1] as number;
          const ya = bottomAt(za);
          const yb = bottomAt(zb);
          m.poly([at(s, za, o0, SLAB_BOTTOM), at(s, zb, o0, SLAB_BOTTOM), at(s, zb, o0, yb), at(s, za, o0, ya)], [-1, 0, 0], col);
          m.poly([at(s, za, o1, SLAB_BOTTOM), at(s, za, o1, ya), at(s, zb, o1, yb), at(s, zb, o1, SLAB_BOTTOM)], [1, 0, 0], col);
          m.poly([at(s, za, o0, ya), at(s, zb, o0, yb), at(s, zb, o1, yb), at(s, za, o1, ya)], [0, -1, 0], scaled(col, 0.75));
        }
      });
    }
    if (sliceDue()) yield;
  }

  // The bents: a cap beam under the slab on two round columns from the ground; the bascule's piers are blocks with a cutwater's point toward the water either side.
  for (const p of piers) {
    const isBascule = Math.abs(p.z - bas.lo) < 1e-6 || Math.abs(p.z - bas.hi) < 1e-6;
    const g = s.gradeAt(p.z);
    let low = Infinity;
    for (const o of [-TB_PIER_ACROSS, 0, TB_PIER_ACROSS]) for (const dz of [-1, 0, 1]) low = Math.min(low, w.terrain(s.x + o, p.z + dz));
    const capBottom = g + SLAB_BOTTOM - (isBascule ? TB.LEAF_END : TB.DEPTH_END) - TB.CAP;
    if (!(capBottom - low >= 0.8)) continue;
    withMat("formed", () => {
      if (isBascule) {
        // A block the width of the deck, from the sea floor to the slab's fascia.
        m.box(s.x, p.z, low - TB.PIER_BURY, 1, 0, TB_PIER_ACROSS, TB_PIER_ALONG + 0.4, capBottom + TB.CAP - low + TB.PIER_BURY, CONCRETE_DARK, scaled(CONCRETE, 0.95), true, CONCRETE_UNDER);
      } else {
        for (const o of TB.COLUMNS) {
          let floor = Infinity;
          for (const [du, dv] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) floor = Math.min(floor, w.terrain(s.x + o + du, p.z + dv));
          m.cylinder(s.x + o, p.z, floor - TB.PIER_BURY, TB.COLUMN_R, capBottom - floor + TB.PIER_BURY, lod === 0 ? 8 : 5, CONCRETE_DARK, CONCRETE_DARK);
        }
        m.box(s.x, p.z, capBottom, 1, 0, TB_PIER_ACROSS - 0.2, TB.CAP_ALONG, TB.CAP, scaled(CONCRETE, 0.95), CONCRETE_DARK, false, CONCRETE_UNDER);
      }
    });
    if (sliceDue()) yield;
  }

  // The bascule's counterweight: a concrete block under the slab behind the hinge (on the landing's side of it), and a dark seam across the roadway where the leaf meets the tip's pier.
  withMat("formed", () => {
    const back = bas.hinge < bas.tip ? -1 : 1;
    const zc = bas.hinge + back * (TB_PIER_ALONG + 1.7);
    const top = SLAB_BOTTOM + s.gradeAt(zc);
    m.box(s.x, zc, top - 2.5, 1, 0, s.half - 1.6, 1.5, 2.5 - 0.02, scaled(CONCRETE, 0.85), CONCRETE_DARK, false, CONCRETE_UNDER);
  });
  withMat("steel", () => {
    const z = bas.tip;
    m.poly([at(s, z - 0.06, -hwOf(s), 0.05), at(s, z - 0.06, hwOf(s), 0.05), at(s, z + 0.06, hwOf(s), 0.05), at(s, z + 0.06, -hwOf(s), 0.05)], [0, 1, 0], STEEL_DARK);
  });
  if (sliceDue()) yield;

  // The parapets: from `TB_OPEN` in from each landing, a kerb along the deck's edge, posts every `POST_PITCH` and two rails, whose inner faces stand on the simulation's line (steel rails over the leaf).
  const from = s.zA + TB_OPEN;
  const to = s.zB - TB_OPEN;
  const n = Math.max(1, Math.round((to - from) / TB.POST_PITCH));
  const oIn = s.parapet;
  const zk = stationsOf(s, from, to, lod === 0 ? 6 : 12);
  for (const side of [-1, 1]) {
    const inner = side * oIn;
    const outer = side * E;
    withMat("formed", () => {
      for (let i = 0; i + 1 < zk.length; i++) {
        const za = zk[i] as number;
        const zb = zk[i + 1] as number;
        m.poly([at(s, za, inner, 0), at(s, zb, inner, 0), at(s, zb, inner, TB.KERB), at(s, za, inner, TB.KERB)], [-side, 0, 0], CONCRETE);
        m.poly([at(s, za, outer, 0), at(s, za, outer, TB.KERB), at(s, zb, outer, TB.KERB), at(s, zb, outer, 0)], [side, 0, 0], CONCRETE);
        m.poly([at(s, za, inner, TB.KERB), at(s, zb, inner, TB.KERB), at(s, zb, outer, TB.KERB), at(s, za, outer, TB.KERB)], [0, 1, 0], scaled(CONCRETE, 1.1));
      }
    });
    if (lod === 0) {
      withMat("formed", () => {
        for (let i = 0; i <= n; i++) {
          const z = from + ((to - from) * i) / n;
          m.box(s.x + inner + side * TB.POST / 2, z, s.gradeAt(z) + TB.KERB, 1, 0, TB.POST / 2, TB.POST / 2, TB.POST_HEIGHT - TB.KERB, CONCRETE, scaled(CONCRETE, 1.1), true, null);
        }
      });
      withMat("steel", () => {
        const o = s.x + inner + side * (TB.POST / 2);
        for (const y of TB.RAILS) {
          for (let i = 0; i < n; i++) {
            const za = from + ((to - from) * i) / n;
            const zb = from + ((to - from) * (i + 1)) / n;
            m.prism([o, s.gradeAt(za) + y, za], [o, s.gradeAt(zb) + y, zb], 0.045, 4, STEEL, STEEL);
          }
        }
      });
    } else {
      // The far level: the parapet's height as one wall on the inner face.
      withMat("formed", () => {
        for (let i = 0; i + 1 < zk.length; i++) {
          const za = zk[i] as number;
          const zb = zk[i + 1] as number;
          m.poly([at(s, za, inner, TB.KERB), at(s, zb, inner, TB.KERB), at(s, zb, inner, TB.POST_HEIGHT), at(s, za, inner, TB.POST_HEIGHT)], [-side, 0, 0], scaled(CONCRETE, 0.9));
        }
      });
    }
  }
  if (sliceDue()) yield;

  // The lamp standards: a steel pole on the sidewalk, an arm toward the road and a sodium head whose lens glows from dusk to dawn.
  const R = TB.POLE_RADIUS;
  for (const l of townLamps(s)) {
    const x = s.x + l.side * TB_LAMP_OFF;
    const y0 = s.gradeAt(l.z);
    const arm1: Vec3 = [x - l.side * TB.ARM_REACH, y0 + TB_POLE_HEIGHT + 0.3, l.z];
    withMat("steel", () => {
      m.prism([x, y0, l.z], [x, y0 + TB_POLE_HEIGHT, l.z], R, lod === 0 ? 6 : 4, POLE, POLE);
      m.prism([x, y0 + TB_POLE_HEIGHT - 0.05, l.z], arm1, R * 0.7, 4, POLE, POLE);
    });
    const hx = arm1[0] + l.side * TB.HEAD_LENGTH * 0.3;
    const hy = arm1[1];
    withMat("steel", () => m.box(hx, l.z, hy - 0.1, 1, 0, TB.HEAD_LENGTH / 2, 0.16, 0.2, POLE, scaled(POLE, 1.3), true, null));
    withMat("painted", () => m.withHours(townLampCode(l), () => m.withGlow(LENS_GLOW, () => m.box(hx, l.z, hy - 0.125, 1, 0, TB.HEAD_LENGTH / 2 - 0.08, 0.12, 0.025, LAMP_COLOUR.sodium, LAMP_COLOUR.sodium, false, LAMP_COLOUR.sodium))));
    if (sliceDue()) yield;
  }

  // The bascule's house, on an outrigger from the hinge's pier on the east side (outside the deck), and the channel lights on both bascule piers: red on the south, green on the north.
  const hx = s.x + s.half + TB.EDGE_OVER + 0.3 + TB.HOUSE_ACROSS;
  const floor = s.gradeAt(bas.hinge) - 0.05;
  let low = Infinity;
  for (const [du, dv] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) low = Math.min(low, w.terrain(hx + du * 1.2, bas.hinge + dv * 1.2));
  withMat("formed", () => {
    const foot = Math.min(low, floor - 3) - 1;
    m.box(hx, bas.hinge, foot, 1, 0, 1.0, 1.0, floor - 0.5 - foot, CONCRETE_DARK, CONCRETE_DARK, false, null);
    m.box(hx, bas.hinge, floor - 0.5, 1, 0, TB.HOUSE_ACROSS + 0.2, TB.HOUSE_ALONG + 0.2, 0.5, CONCRETE, scaled(CONCRETE, 1.1), true, CONCRETE_UNDER);
    m.box(hx, bas.hinge, floor, 1, 0, TB.HOUSE_ACROSS, TB.HOUSE_ALONG, TB.HOUSE_HEIGHT, HOUSE_WALL, HOUSE_WALL, false, null);
    m.box(hx, bas.hinge, floor + TB.HOUSE_HEIGHT, 1, 0, TB.HOUSE_ACROSS + 0.2, TB.HOUSE_ALONG + 0.2, 0.2, scaled(HOUSE_WALL, 1.05), scaled(HOUSE_ROOF, 1.2), true, CONCRETE_UNDER);
  });
  if (lod === 0) {
    withMat("painted", () => {
      const xi = hx - (TB.HOUSE_ACROSS + 0.03);
      m.poly([[xi, floor, bas.hinge - 0.5], [xi, floor, bas.hinge + 0.5], [xi, floor + 2.0, bas.hinge + 0.5], [xi, floor + 2.0, bas.hinge - 0.5]], [-1, 0, 0], [0.16, 0.09, 0.05]);
      const zc = bas.hinge + (bas.tip > bas.hinge ? 1 : -1) * (TB.HOUSE_ALONG + 0.03);
      m.poly([[hx - 0.5, floor + 1.0, zc], [hx + 0.5, floor + 1.0, zc], [hx + 0.5, floor + 1.9, zc], [hx - 0.5, floor + 1.9, zc]], [0, 0, bas.tip > bas.hinge ? 1 : -1], [0.04, 0.06, 0.08]);
    });
  }
  for (const bank of [-1, 1] as const) {
    const at0 = townChannelLens(s, bank);
    const col = hueOf(bank) === "red" ? RED : GREEN;
    withMat("painted", () => {
      m.cylinder(s.x + s.half + 0.9, at0.z, at0.y - 1.45 + TB.KERB, 0.06, 1.0, 5, POLE, POLE);
      m.cylinder(s.x + s.half + 0.9, at0.z, at0.y - 0.45 + TB.KERB - 0.02, 0.3, 0.1, 8, POLE, POLE);
      m.withHours(townChannelCode(bank), () => m.withGlow(LENS_GLOW, () => m.cylinder(s.x + s.half + 0.9, at0.z, at0.y - 0.35 + TB.KERB - 0.02, 0.2, 0.3, 8, col, col)));
    });
  }
  if (sliceDue()) yield;
}

/** The roadway's half width at the seam: the leaf's seam runs between the curbs. */
function hwOf(s: TownSpan): number {
  return s.roadHalf;
}

/** The drawing's arrays, built at once. */
export function townBridgeArrays(w: TownBridgeWorld, lod: TownBridgeLod): TownBridgeArrays {
  const it = townBridgeSlices(w, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
