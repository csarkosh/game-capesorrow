/**
 * The soft dark where one thing meets another: a step's tread against the riser above it, the floor of a recessed entry along its returns and
 * its door, the ground round a pole's foot and at the foot of a flight of steps. With no shadows in the scene, it is what says a thing stands on
 * or against another and was not set down beside it.
 *
 * The same see-through sheet as the dark at a wall's foot (`footShade.ts`): one dark colour, covering most along the crease and nothing at
 * its outer edge, in the shade layer (`townGeometry.ts`), read by `townMaterial.ts` by its seed. Its seed is `CONTACT_SEED`, whose cover
 * falls off in two parts: a tight dark core at the crease and a long faint tail (where `FOOT_SEED`'s is the square of the distance), and whose
 * strips may fade out at their two ends (`Fx.dirt`, the share of the strip's length each end fades over), so a strip across a step that ends
 * in the open has no hard end.
 *
 * Whoever builds a thing does not hold the sheet: the building's drawing sets it for the time it builds (`withContact`), and a builder deep
 * in it lays a strip by `contactStrip` or a ring by `contactRing`, which lay nothing when there is no sheet. The low tier has none (as it has no
 * dark at the walls' feet).
 */
import type { MeshBuilder, Vec3 } from "./meshBuilder.js";
import { FOOT_COLOUR } from "./footShade.js";

/** What marks a contact's sheet in the float a pane keeps its seed in: a foot's (3) whose cover is the two-part fall-off. */
export const CONTACT_SEED = 3.25;
/** A sheet lies this far off the face it darkens, metres (the depth's own steps put it ahead besides). */
const LIFT = 0.012;

/** A sheet laid on the ground's height lies this far over it, metres: over the yards' patches, the marks (0.04) and a sidewalk laid a few centimetres over the ground, as the walls' feet do (`footShade.ts`). */
export const GROUND_LIFT = 0.06;

let current: MeshBuilder | null = null;

/** Runs `fn` with `sheet` as the sheet every contact it lays goes to (none: none is laid), and puts back the one before. */
export function withContact<T>(sheet: MeshBuilder | undefined, fn: () => T): T {
  const before = current;
  current = sheet ?? null;
  try {
    return fn();
  } finally {
    current = before;
  }
}

/** Whether contacts laid now go anywhere. */
export function contactOn(): boolean {
  return current !== null;
}

function fxOf(dark: number, ends: number) {
  return { clear: 0.5, seed: CONTACT_SEED, dirt: Math.min(0.5, Math.max(0, ends)), size: [FOOT_COLOUR[0], FOOT_COLOUR[1]] as const, tilt: [FOOT_COLOUR[2], dark] as const };
}

/**
 * A strip of dark along the crease from `a` to `b`, reaching `reach` metres along `away` (a unit direction in the face it lies on, from the
 * crease out), `dark` deep at the crease. `n` is the face's normal, which it lies off by a centimetre. `ends`: metres each end fades over (0, none).
 */
export function contactStrip(a: Vec3, b: Vec3, away: Vec3, n: Vec3, reach: number, dark: number, ends = 0): void {
  const sheet = current;
  if (sheet === null || reach <= 0 || dark <= 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (len < 0.05) return;
  const off = (p: Vec3, out: number): Vec3 => [p[0] + away[0] * out + n[0] * LIFT, p[1] + away[1] * out + n[1] * LIFT, p[2] + away[2] * out + n[2] * LIFT];
  sheet.poly([off(a, 0), off(b, 0), off(b, reach), off(a, reach)], n, FOOT_COLOUR, undefined, { ...fxOf(dark, ends / len), uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
}

/**
 * A quad of dark given by its corners: `a` and `b` on the crease (dark), `c` and `d` at the outer edge (none), `c` across from `b`. For a strip
 * that lies on uneven ground, whose corners the caller has stood on it. `n` is the face's normal.
 */
export function contactQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, dark: number, ends = 0): void {
  const sheet = current;
  if (sheet === null || dark <= 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (len < 0.05) return;
  const lift = (p: Vec3): Vec3 => [p[0] + n[0] * LIFT, p[1] + n[1] * LIFT, p[2] + n[2] * LIFT];
  sheet.poly([lift(a), lift(b), lift(c), lift(d)], n, FOOT_COLOUR, undefined, { ...fxOf(dark, ends / len), uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
}

/** Segments round a ring. */
const RING = 12;

/**
 * A ring of dark round the foot of something round (a pole) standing at `c` on level ground: dark at `radius` (its own), nothing `reach` further
 * out. `groundAt` gives the ground's height at a place, so the ring lies on a slope or a sidewalk's crown.
 */
export function contactRing(c: Vec3, radius: number, reach: number, dark: number, groundAt: (x: number, z: number) => number): void {
  const sheet = current;
  if (sheet === null || reach <= 0 || dark <= 0) return;
  const up: Vec3 = [0, 1, 0];
  const at = (k: number, r: number): Vec3 => {
    const a = (2 * Math.PI * k) / RING;
    const x = c[0] + Math.cos(a) * r;
    const z = c[2] + Math.sin(a) * r;
    return [x, groundAt(x, z) + GROUND_LIFT, z];
  };
  for (let k = 0; k < RING; k++) {
    sheet.poly([at(k, radius), at(k + 1, radius), at(k + 1, radius + reach), at(k, radius + reach)], up, FOOT_COLOUR, undefined, { ...fxOf(dark, 0), uvs: [[0, 1], [0, 1], [0, 0], [0, 0]] });
  }
}
