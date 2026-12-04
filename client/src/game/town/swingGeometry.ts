/**
 * The swing span of the railroad's trestle over the estuary's channel: a through-truss of steel on a round pivot pier, closed (in line with the track), over the channel's middle, with the timber trestle going on either side of it as it
 * always did. The trestle's deck and its guard rails are the simulation's (`railDeck.ts`) and are not changed: the trusses stand just outside the deck's rails, the pier stands in the channel under the span's middle, and the span's floor is the
 * trestle's own deck. Only the timber bents under the span are left out (the span rests on the pivot pier and on a rest pier at each end).
 *
 * The truss is a Pratt of `PANELS` panels with a top chord that rises toward the middle (the hammerhead of a swing span), verticals, diagonals leaning toward the middle, floor beams, a lateral strut at each panel point of the top
 * and portal bracing at the ends; an operator's house sits on the top over the pivot and a lamp's housing (dark, red lens) on the top chord. A cell builds the members whose middles are in it, so a member is built once whichever cells are asked.
 * Members are `prism`s of a few sides: the near level has every member, the plain one the chords, verticals and the house, the far one the two top chords and the pier.
 *
 * Pure geometry from the seed's rail world: `RailWorld.swing`, the span's centre z and half length (null where the coast has none).
 */
import type { Frame } from "./railConstants.js";
import type { RailWorld, RailLod } from "./railGeometry.js";
import { withMat } from "./materials.js";
import { scaled, type MeshBuilder, type Rgb, type Vec3 } from "./meshBuilder.js";
import { QUAY_CONCRETE, STEEL } from "./palette.js";
import { TRESTLE_HALF } from "../../sim/town/railDeck.js";
import { UNTIL_DAWN, nightCode } from "./hours.js";
import { LENS_GLOW } from "./props/lamps.js";

/** The swing span of a world: its centre's z and its half length along the line, metres. */
export type Swing = { readonly zc: number; readonly half: number };

/** Every authored number of the span, metres. */
export const SWING = {
  /** The panels along the span. */
  PANELS: 10,
  /** The trusses stand this far from the line's centre (just outside the deck's guard rails). */
  OFF: TRESTLE_HALF + 0.42,
  /** The top chord's height over the bench at the ends and over the pivot, and the bottom chord's under it. */
  END_TOP: 6.2,
  MID_TOP: 9.4,
  BOTTOM: -0.35,
  /** The members' radii (a chord, a vertical, a diagonal, a strut). */
  CHORD: 0.2,
  POST: 0.14,
  DIAG: 0.11,
  STRUT: 0.1,
  /** The pivot pier: its radius at the top and at the foot, how far below the bench its top stands, and its sides. The rest piers stand at the span's ends. */
  PIER_TOP: 5.0,
  PIER_FOOT: 6.2,
  PIER_DROP: 0.75,
  PIER_SIDES: 24,
  REST_HALF_ALONG: 1.6,
  REST_HALF_ACROSS: 2.6,
  /** The least length of span worth a swing, and how much of the trestle's run the span leaves at each end. */
  LEAST: 28,
  END_ROOM: 8,
  /** The longest the span is made. */
  MOST: 64,
} as const;

const STEEL_PAINT: Rgb = scaled(STEEL, 0.62);
const STEEL_DARK: Rgb = scaled(STEEL, 0.42);
const HOUSE: Rgb = [0.34, 0.33, 0.3];
const ROOF: Rgb = [0.14, 0.14, 0.15];
const LENS_RED: Rgb = [0.65, 0.05, 0.05];

/** The span of a trestle that runs from `a` to `b` along z with the channel's axis at `axisZ`: centred on the axis (moved inboard where the trestle is short of room), or null where it is too short for one. */
export function swingFor(a: number, b: number, axisZ: number): Swing | null {
  const room = b - a - 2 * SWING.END_ROOM;
  if (room < SWING.LEAST) return null;
  const half = Math.min(SWING.MOST, room) / 2;
  const zc = Math.max(a + SWING.END_ROOM + half, Math.min(b - SWING.END_ROOM - half, axisZ));
  return { zc, half };
}

/** Whether a z is within the swing's reach (the span, its rest piers and a bent's width beyond), where the trestle's bents are left out. */
export function inSwing(sw: Swing | null | undefined, z: number): boolean {
  return sw !== null && sw !== undefined && z > sw.zc - sw.half - 1.5 && z < sw.zc + sw.half + 1.5;
}

/**
 * The swing span's lights, all night: a red lamp on the top of the operator's house over the pivot (seen from the quay and the bridge as the span's top chord's light), and the channel's lights on the pivot pier's rim, one each side of the line
 * (red to starboard, green to port entering from the sea), each on a short post just outside the trusses. The drawing (`swingSpan`) and the lamp list (`bridgeLamps.ts`) read the same records.
 */
export type SwingLight = { readonly x: number; readonly y: number; readonly z: number; readonly hue: "red" | "green"; readonly code: number; readonly top: boolean };
export function swingLights(w: RailWorld, frameAt: (w: RailWorld, z: number) => Frame): readonly SwingLight[] {
  const sw = w.swing;
  if (sw === null || sw === undefined) return [];
  const f0 = frameAt(w, sw.zc);
  const hy = f0.g + SWING.MID_TOP + 0.08;
  const out: SwingLight[] = [{ x: f0.x, y: hy + 2.98, z: f0.z, hue: "red", code: nightCode(7, UNTIL_DAWN), top: true }];
  for (const [k, side] of [-1, 1].entries()) out.push({ x: f0.x + f0.nx * side * (SWING.OFF + 1.6), y: f0.g - SWING.PIER_DROP + 1.35, z: f0.z + f0.nz * side * (SWING.OFF + 1.6), hue: side < 0 ? "green" : "red", code: nightCode(8 + k, UNTIL_DAWN), top: false });
  return out;
}

/** The swing's members whose middles lie in [z0, z1), at a level of detail. `frameAt` is the line's frame at a z. */
export function swingSpan(w: RailWorld, frameAt: (w: RailWorld, z: number) => Frame, solid: MeshBuilder, z0: number, z1: number, lod: RailLod): void {
  const sw = w.swing;
  if (sw === null || sw === undefined) return;
  if (sw.zc + sw.half + 6 < z0 || sw.zc - sw.half - 6 >= z1) return;
  const N = SWING.PANELS;
  const P = (2 * sw.half) / N;
  const own = (zm: number): boolean => zm >= z0 && zm < z1;
  /** A point on the truss: station `s` metres from the span's middle along the line, `side` -1 or 1 (0 for the line's centre), `dy` over the bench. */
  const pt = (s: number, side: number, dy: number): Vec3 => {
    const f = frameAt(w, sw.zc + s);
    const off = side * SWING.OFF;
    return [f.x + f.nx * off, f.g + dy, f.z + f.nz * off];
  };
  const topAt = (s: number): number => {
    const u = s / sw.half;
    return SWING.END_TOP + (SWING.MID_TOP - SWING.END_TOP) * (1 - u * u);
  };
  const beam = (p: Vec3, q: Vec3, r: number, sides: number, colour: Rgb): void => {
    if (!own((p[2] + q[2]) / 2)) return;
    withMat("steel", () => solid.prism(p, q, r, sides, colour, colour));
  };
  const f0 = frameAt(w, sw.zc);
  for (const side of [-1, 1]) {
    // The top chord, panel by panel; the bottom chord, in one run a panel at a time too (a cell owns what its middle is in).
    for (let k = 0; k < N; k++) {
      const s0 = -sw.half + k * P;
      const s1 = s0 + P;
      beam(pt(s0, side, topAt(s0)), pt(s1, side, topAt(s1)), SWING.CHORD, 6, STEEL_PAINT);
      beam(pt(s0, side, SWING.BOTTOM), pt(s1, side, SWING.BOTTOM), SWING.CHORD * 0.9, 6, STEEL_PAINT);
    }
    if (lod === 2) continue;
    for (let k = 0; k <= N; k++) {
      const s = -sw.half + k * P;
      beam(pt(s, side, SWING.BOTTOM), pt(s, side, topAt(s)), SWING.POST, 4, STEEL_PAINT);
    }
    if (lod === 1) continue;
    // The diagonals lean toward the middle: from the top at the outer panel point down to the bottom at the inner one.
    for (let k = 0; k < N; k++) {
      const s0 = -sw.half + k * P;
      const s1 = s0 + P;
      if (k < N / 2) beam(pt(s0, side, topAt(s0)), pt(s1, side, SWING.BOTTOM), SWING.DIAG, 4, STEEL_DARK);
      else beam(pt(s1, side, topAt(s1)), pt(s0, side, SWING.BOTTOM), SWING.DIAG, 4, STEEL_DARK);
    }
  }
  if (lod < 2) {
    // The floor beams, across at each panel point under the deck, and the struts across the top.
    for (let k = 0; k <= N; k++) {
      const s = -sw.half + k * P;
      beam(pt(s, -1, SWING.BOTTOM), pt(s, 1, SWING.BOTTOM), SWING.STRUT * 1.3, 4, STEEL_DARK);
      if (lod === 0 || k % 2 === 0) beam(pt(s, -1, topAt(s)), pt(s, 1, topAt(s)), SWING.STRUT, 4, STEEL_DARK);
    }
    if (lod === 0) {
      // Portal bracing at each end: a pair of diagonals across under the top strut.
      for (const e of [-1, 1]) {
        const s = e * sw.half;
        const h = topAt(s);
        beam(pt(s, -1, h - 0.4), pt(s, 1, h - 2.6), SWING.STRUT, 4, STEEL_DARK);
        beam(pt(s, 1, h - 0.4), pt(s, -1, h - 2.6), SWING.STRUT, 4, STEEL_DARK);
      }
    }
  }
  // The pivot pier: a drum in the channel under the middle, from under the bed's grade to just under the trestle's caps; and a rest pier at each end of the span.
  if (own(sw.zc)) {
    const bottom = Math.min(w.heightAt(f0.x, f0.z), f0.g - 6) - 1.2;
    withMat("concrete", () => solid.cylinder(f0.x, f0.z, bottom, SWING.PIER_FOOT, f0.g - SWING.PIER_DROP - bottom, SWING.PIER_SIDES, QUAY_CONCRETE, scaled(QUAY_CONCRETE, 1.1), SWING.PIER_TOP));
    if (lod < 2) {
      // The operator's house over the pivot, on the top struts: a box with a flat roof, and the lamp on the top chord beside it.
      const hy = f0.g + topAt(0) + 0.08;
      withMat("painted", () => solid.box(f0.x, f0.z, hy, f0.nx, f0.nz, 1.9, 1.6, 2.5, HOUSE, scaled(HOUSE, 0.85)));
      withMat("painted", () => solid.box(f0.x, f0.z, hy + 2.5, f0.nx, f0.nz, 2.15, 1.85, 0.16, ROOF, ROOF));
      const lx = f0.x;
      const lz = f0.z;
      withMat("steel", () => solid.box(lx, lz, hy + 2.66, 1, 0, 0.12, 0.12, 0.3, STEEL_DARK, STEEL_DARK));
      // The lamp on the roof: a small steel housing and a red lens that glows all night (the lens of a street lamp's glow), dull red glass by day.
      const tops = swingLights(w, frameAt)[0] as SwingLight;
      withMat("painted", () => {
        solid.cylinder(lx, lz, hy + 2.66, 0.26, 0.2, 8, STEEL_DARK, STEEL_DARK);
        solid.withHours(tops.code, () => solid.withGlow(LENS_GLOW, () => solid.cylinder(lx, lz, hy + 2.86, 0.22, 0.26, 8, [1, 0.12, 0.08], [1, 0.12, 0.08])));
        solid.cylinder(lx, lz, hy + 3.12, 0.28, 0.06, 8, STEEL_DARK, STEEL_DARK, 0.04);
      });
      void LENS_RED;
      // The channel's lights on the pivot pier's rim: a post and a glowing lens each.
      for (const l of swingLights(w, frameAt).slice(1)) {
        const col: Rgb = l.hue === "red" ? [1, 0.12, 0.08] : [0.1, 1, 0.3];
        withMat("steel", () => solid.prism([l.x, l.y - 1.35, l.z], [l.x, l.y - 0.25, l.z], 0.06, 6, STEEL_DARK, STEEL_DARK));
        withMat("painted", () => solid.withHours(l.code, () => solid.withGlow(LENS_GLOW, () => solid.cylinder(l.x, l.z, l.y - 0.25, 0.2, 0.3, 8, col, col))));
      }
    }
  }
  for (const e of [-1, 1]) {
    const fr = frameAt(w, sw.zc + e * (sw.half + 0.2));
    if (!own(fr.z)) continue;
    const bottom = Math.min(w.heightAt(fr.x, fr.z), fr.g - 5) - 1.2;
    withMat("concrete", () => solid.box(fr.x, fr.z, bottom, fr.nx, fr.nz, SWING.REST_HALF_ACROSS, SWING.REST_HALF_ALONG, fr.g - 0.62 - bottom, QUAY_CONCRETE, scaled(QUAY_CONCRETE, 1.1)));
  }
}
