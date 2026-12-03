/**
 * The two concrete tied arches of the highway's bridge, drawn (`archRule.ts` says where they stand and gives their form): over the span each side of the bascule two ribs, one each side of the deck on the parapet's line, a parabola
 * from the springing on the end pilaster to the crown, deeper at the springing, with vertical hangers at the parapet's posts, and three or five struts across overhead, the end two a shallow Art Deco portal each (a lintel with a stepped
 * crest and a knee under each end), nothing of them under `ARCH.CLEAR` over the roadway or inside the sidewalk's width. Everything is the standing layer in the formed concrete, at both levels of detail (the ribs and struts are the silhouette;
 * the hangers too); the near level sweeps the ribs every 2.4 m, the far one every 6.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { BRIDGE_PARAPET } from "../../sim/town/bridgeDeck.js";
import { ARCH, RIB_IN, RIB_OUT, archesOf, ribBounds, type Arch } from "./archRule.js";
import { CONCRETE, CONCRETE_UNDER, STRUCT, at, column, lampStands, postDetail, stations, type StructEnv } from "./bridgeStructure.js";
import { withMat } from "./materials.js";
import { scaled, type MeshBuilder, type Rgb } from "./meshBuilder.js";
import type { Bridge } from "../../sim/town/bridgeDeck.js";

/** The sweep's step along the span at each level, metres. */
const STEP: readonly number[] = [2.4, 6];
const RIB: Rgb = scaled(CONCRETE, 1.02);

/** One rib: its four long faces swept along the span in stations, and the two end caps. `sg` is the deck's side. */
function rib(m: MeshBuilder, b: Bridge, a: Arch, sg: -1 | 1, lod: 0 | 1): void {
  const zs = stations(a.z0 - ARCH.OVER, a.z1 + ARCH.OVER, STEP[lod] as number);
  const o0 = sg * RIB_IN;
  const o1 = sg * RIB_OUT;
  const lo = (z: number): number => ribBounds(a, z).lo;
  const hi = (z: number): number => ribBounds(a, z).hi;
  for (let i = 0; i + 1 < zs.length; i++) {
    const za = zs[i] as number;
    const zb = zs[i + 1] as number;
    m.poly([at(b, za, o0, lo(za)), at(b, zb, o0, lo(zb)), at(b, zb, o0, hi(zb)), at(b, za, o0, hi(za))], [-sg, 0, 0], RIB);
    m.poly([at(b, za, o1, lo(za)), at(b, zb, o1, lo(zb)), at(b, zb, o1, hi(zb)), at(b, za, o1, hi(za))], [sg, 0, 0], scaled(CONCRETE, 0.9));
    m.poly([at(b, za, o0, hi(za)), at(b, zb, o0, hi(zb)), at(b, zb, o1, hi(zb)), at(b, za, o1, hi(za))], [0, 1, 0], scaled(CONCRETE, 1.12));
    m.poly([at(b, za, o0, lo(za)), at(b, zb, o0, lo(zb)), at(b, zb, o1, lo(zb)), at(b, za, o1, lo(za))], [0, -1, 0], CONCRETE_UNDER);
  }
  for (const [z, hint] of [[zs[0] as number, [0, 0, -1]], [zs[zs.length - 1] as number, [0, 0, 1]]] as const) m.poly([at(b, z, o0, lo(z)), at(b, z, o1, lo(z)), at(b, z, o1, hi(z)), at(b, z, o0, hi(z))], hint, scaled(CONCRETE, 0.95));
}

/** The hangers: a column on each post inside the arch, from the parapet's coping (or the pilaster's cap) up into the rib's underside. */
function hangers(m: MeshBuilder, b: Bridge, a: Arch, sg: -1 | 1): void {
  for (const p of postDetail(b)) {
    if (p.z < a.z0 + 0.5 || p.z > a.z1 - 0.5) continue;
    const base = p.pilaster ? STRUCT.PILASTER_HEIGHT + 0.1 : STRUCT.COPING;
    const top = ribBounds(a, p.z).lo + 0.05;
    if (top - base < ARCH.HANGER_LEAST) continue;
    const h = ARCH.HANGER_ALONG / 2;
    const oa = sg * (BRIDGE_PARAPET + ARCH.HANGER_IN);
    const ob = sg * (BRIDGE_PARAPET + ARCH.HANGER_OUT);
    column(m, b, p.z - h, p.z + h, Math.min(oa, ob), Math.max(oa, ob), base, top, scaled(CONCRETE, 0.97), null);
  }
}

/** A strut across between the ribs' middles at `z` (its ends inside the ribs), its axis at `axis` over the paving. */
function strut(m: MeshBuilder, b: Bridge, z: number, axis: number): void {
  const half = RIB_IN + ARCH.RIB_WIDTH / 2;
  m.box(b.centreX(z), z, b.gradeAt(z) + axis - ARCH.STRUT_DEPTH / 2, 1, 0, half, ARCH.STRUT_ALONG / 2, ARCH.STRUT_DEPTH, scaled(CONCRETE, 0.98), scaled(CONCRETE, 1.1), true, CONCRETE_UNDER);
}

/** A portal: a lintel between the ribs with a stepped crest over it and a knee under each end (the knees' underside still over `ARCH.CLEAR`). */
function portal(m: MeshBuilder, b: Bridge, z: number, axis: number): void {
  const half = RIB_IN + ARCH.RIB_WIDTH / 2;
  const x = b.centreX(z);
  const g = b.gradeAt(z);
  const d = ARCH.PORTAL_DEPTH;
  const along = ARCH.PORTAL_ALONG / 2;
  const yb = g + axis - d / 2;
  m.box(x, z, yb, 1, 0, half, along, d, scaled(CONCRETE, 0.98), scaled(CONCRETE, 1.1), true, CONCRETE_UNDER);
  // The stepped crest: two narrower blocks over the lintel's middle.
  m.box(x, z, yb + d, 1, 0, 2.2, along - 0.1, 0.4, scaled(CONCRETE, 1.0), scaled(CONCRETE, 1.12), true, null);
  m.box(x, z, yb + d + 0.4, 1, 0, 1.1, along - 0.2, 0.35, scaled(CONCRETE, 1.02), scaled(CONCRETE, 1.14), true, null);
  // The knees: a triangle in the plane across the road under each end of the lintel, its outer corner inside the rib's body.
  for (const sg of [-1, 1] as const) {
    const xo = x + sg * (RIB_IN + 0.2);
    const xi = x + sg * (RIB_IN - 1.4);
    const y1 = yb - ARCH.PORTAL_KNEE;
    for (const dz of [-1, 1]) m.poly([[xo, yb, z + dz * along], [xi, yb, z + dz * along], [xo, y1, z + dz * along]], [0, 0, dz], scaled(CONCRETE, 0.96));
    m.poly([[xi, yb, z - along], [xo, y1, z - along], [xo, y1, z + along], [xi, yb, z + along]], [-sg * 0.3, -1, 0], CONCRETE_UNDER);
  }
}

/**
 * The struts' stations of an arch: `Arch.struts`, with each portal moved inward by up to 1.2 m where a lamp's arm and head (at 7 m over the paving, as high as a portal's lintel's top) would stand across it (a lamp stand within `LAMP_CLEAR` of its z).
 * The middle struts stand over 8 m up, clear of every lamp.
 */
export const LAMP_CLEAR = 0.9;
export function strutZs(b: Bridge, a: Arch): readonly number[] {
  const lamps = lampStands(b).map((s) => s.z);
  const last = a.struts.length - 1;
  return a.struts.map((z, k) => {
    if (k !== 0 && k !== last) return z;
    const inward = k === 0 ? 1 : -1;
    let at = z;
    for (let step = 0; step < 4 && lamps.some((l) => Math.abs(l - at) < LAMP_CLEAR); step++) at += inward * 0.6;
    return at;
  });
}

/** The arches of a bridge: both ribs of each, the hangers, the struts and the portals. */
export function* arches(env: StructEnv): Slices<void> {
  const { b, solid: m, lod } = env;
  for (const a of archesOf(b)) {
    withMat("formed", () => {
      for (const sg of [-1, 1] as const) {
        rib(m, b, a, sg, lod);
        hangers(m, b, a, sg);
      }
      strutZs(b, a).forEach((z, k) => {
        const axis = ribBounds(a, z).axis;
        if (k === 0 || k === a.struts.length - 1) portal(m, b, z, axis);
        else strut(m, b, z, axis);
      });
    });
    if (sliceDue()) yield;
  }
}
