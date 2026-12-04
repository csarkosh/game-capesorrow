/**
 * A house's porch roof as it is drawn (`buildingParts.ts`), and the height of its underside at a place under it, for what hangs there
 * (the cold open's home light, `game/coldOpen/home.ts`). Pure: no engine, no mesh.
 *
 * The roof is one quad on the porch's front wall's frame (stations along the wall, heights, distance out from it): from the wall at `top`
 * to `out` past the deck's front, `PORCH_ROOF_FALL` lower there, running `PORCH_ROOF_PAST_ENDS` past the deck's ends, its `s1` end sagged
 * where a post has settled (by the house's id). Its underside is the same corners facing down.
 */
import { hash01 } from "../../sim/town/hash.js";

/** How far the roof runs past the deck's ends and past its front, and how much lower it is at its front than at the wall, metres. */
export const PORCH_ROOF_PAST_ENDS = 0.15;
export const PORCH_ROOF_PAST_FRONT = 0.2;
export const PORCH_ROOF_FALL = 0.35;

/** A porch roof on its front wall's frame: its ends' stations, how far out it reaches, its height at the wall and its sag. */
export type PorchRoof = { readonly s0: number; readonly s1: number; readonly out: number; readonly top: number; readonly sag: number };

/** The roof over a porch of stations `s0` to `s1` and `depth` out, on a house of that id and era, its floor at `floorY` and its walls' top at `wallTop`. */
export function porchRoof(b: { readonly id: number; readonly era: number }, porch: { readonly s0: number; readonly s1: number; readonly depth: number }, wallTop: number, floorY: number): PorchRoof {
  const top = Math.min(wallTop - 0.3, floorY + 2.5);
  // The roof of an old porch sags a few centimetres at one end, where the post has settled (a roll of the house's id).
  const sag = (hash01(b.id, 532) < 0.7 ? 0.02 + 0.04 * hash01(b.id, 533) : 0) * (b.era < 1920 ? 1.4 : 1);
  return { s0: porch.s0 - PORCH_ROOF_PAST_ENDS, s1: porch.s1 + PORCH_ROOF_PAST_ENDS, out: porch.depth + PORCH_ROOF_PAST_FRONT, top, sag };
}

/** A corner of the roof: `[s, y, out]`. */
export type Corner = readonly [number, number, number];

/** The roof's four corners in the order they are drawn, each `[s, y, out]`. */
export function porchRoofCorners(r: PorchRoof): readonly [Corner, Corner, Corner, Corner] {
  return [
    [r.s0, r.top, 0],
    [r.s1, r.top - r.sag * 0.4, 0],
    [r.s1, r.top - PORCH_ROOF_FALL - r.sag, r.out],
    [r.s0, r.top - PORCH_ROOF_FALL, r.out],
  ];
}

/** Whether station `s`, `o` out from the wall, is under the roof. */
export function underPorchRoof(r: PorchRoof, s: number, o: number): boolean {
  return s >= r.s0 && s <= r.s1 && o >= 0 && o <= r.out;
}

/** The height of a plane through three corners at (s, o). */
function planeAt(a: Corner, b: Corner, c: Corner, s: number, o: number): number {
  // y = y_a + p (s - s_a) + q (o - o_a), from the two edges a-b and a-c.
  const ds1 = b[0] - a[0];
  const do1 = b[2] - a[2];
  const dy1 = b[1] - a[1];
  const ds2 = c[0] - a[0];
  const do2 = c[2] - a[2];
  const dy2 = c[1] - a[1];
  const det = ds1 * do2 - ds2 * do1;
  const p = (dy1 * do2 - dy2 * do1) / det;
  const q = (ds1 * dy2 - ds2 * dy1) / det;
  return a[1] + p * (s - a[0]) + q * (o - a[2]);
}

/**
 * The underside's height at station `s`, `o` out from the wall (on its footprint): the lower of the quad's two ways of being cut into
 * triangles, so it is never over the drawn boards, whichever way the mesh cuts it (`MeshBuilder.poly` fans from its first corner).
 */
export function porchRoofUnderside(r: PorchRoof, s: number, o: number): number {
  const [a, b, c, d] = porchRoofCorners(r);
  const u = (s - r.s0) / (r.s1 - r.s0);
  const v = o / r.out;
  // Cut along a-c: the triangle a-b-c where the point is past the diagonal toward b, else a-c-d.
  const ac = u >= v ? planeAt(a, b, c, s, o) : planeAt(a, c, d, s, o);
  // Cut along b-d: a-b-d on a's side of it, else b-c-d.
  const bd = u + v <= 1 ? planeAt(a, b, d, s, o) : planeAt(b, c, d, s, o);
  return Math.min(ac, bd);
}
