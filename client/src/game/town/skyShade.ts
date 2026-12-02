/**
 * The sky a wall sees, carried in its corners. Under an overcast sky nothing casts a shadow, and what shows a building's form is that the
 * places which see less of the sky are darker: the foot of a wall, where it meets the ground, the strip under an eave, the inside of a window's
 * or a door's opening. The town has no pass for this, so the builders work out where each corner of a wall stands (how far over the ground, how
 * far under the roof) and the corner carries it in two floats of its surface record that a textured corner had no use for
 * (`MeshBuilder.poly`). The material turns the two into how much of the sky's light the pixel takes (`townMaterial.ts`, `SKY_CODE`): the
 * sky's light and its reflection are dimmed, the sun's is not, and the surface's own colour is left as it is.
 *
 * - **The foot**: the pixel takes `FOOT_SHADE` of the sky's light at the ground, rising to all of it `FOOT_REACH` m over the ground. The ground
 *   along a wall is taken as a straight line between its two ends, so the band follows a wall that stands on a slope. What stands at the foot
 *   carries it too: a house's foundation and corner boards, a shopfront's bulkheads and water table.
 * - **The eave**: `EAVE_SHADE` where the wall meets the roof over it, rising to all of it `EAVE_REACH` m under the roof. The roof is its planes
 *   (a gable's two slopes, a hip's four, a shed's one), so a gable end is shaded along its rakes and a shed's side walls along its slope.
 *
 * - **A nook** (`NOOK_CODE`): the inside of an opening, where the sun is shut out too. Its share of the light rides in place of the eave's.
 *
 * Both distances are straight along a wall, so the renderer's interpolation between a polygon's corners is exact and no wall is cut for them
 * (but along a gable end's ridge line, where the roof over it changes from one slope to the other).
 */
import type { Vec3 } from "./meshBuilder.js";
import type { Cut, Shade } from "./townSurface.js";

/** How much of the sky's light a wall takes at the ground, and how many metres up it that fades out; the same where the roof meets it, and how many metres down. */
export const FOOT_SHADE = 0.45;
export const FOOT_REACH = 0.8;
export const EAVE_SHADE = 0.45;
export const EAVE_REACH = 0.9;
/** The underside of a roof's overhang, which sees the ground and none of the sky. */
export const SOFFIT_SHADE = 0.3;
/**
 * How a corner carries the two distances (`Shade.at`): its height over the ground plus `FOOT_CODE`, and its depth under the roof plus
 * `EAVE_CODE`, so that neither is ever 0, which is a corner with no shade, nor under -0.5, which in the first of the two floats is a wire
 * (`townMaterial.ts`, `WIRE_VERTEX`).
 */
export const FOOT_CODE = 8;
export const EAVE_CODE = 1;
/**
 * The first of the two floats is also where a room's corner carries its hours (`hours.ts`), a whole number of 1 or more. So a foot's code is
 * kept under a half: a metre of it is `FOOT_UNIT`, and it stops at `FOOT_MOST` metres, far over any reach. A 16-bit float is as exact for small
 * numbers as for large ones, so nothing is lost by it.
 */
export const FOOT_UNIT = 1 / 256;
export const FOOT_MOST = 120;
/** The first float of a corner `over` metres over the ground. */
export function footCode(over: number): number {
  return Math.min(FOOT_MOST, Math.max(0.5, FOOT_CODE + over)) * FOOT_UNIT;
}
/**
 * The faces inside an opening (`reveal`, `buildingKit.ts`): its jambs, its sill (which looks up, and sees more) and its head (which looks down,
 * and sees none). Each is a colour (a face's own lie) and how much a nook takes away at its deepest (`NOOK_*` below): a face is as light as the
 * wall at the opening's mouth and darkens into it, so a deep entry is dark at its back and a window's reveal only a little.
 */
export const REVEAL_JAMB = 0.9;
export const REVEAL_SILL = 0.95;
export const REVEAL_HEAD = 0.75;
export const NOOK_JAMB = 0.75;
export const NOOK_SILL = 0.65;
export const NOOK_HEAD = 0.8;
/** What stands at the back of an opening (a door's leaf, its frame and glass, a boarded opening's board): the jamb's darkening at that depth. */
export const NOOK_BACK = 0.75;
/**
 * How deep into an opening a point must be to lose half its face's darkening, as a share of the opening's smaller side: a recess as deep as a
 * door is wide is dark at its back, a window's 8 cm reveal hardly so.
 */
export const NOOK_SPAN = 0.3;

/**
 * **A nook**: a place the sky and the sun both see less of, such as the inside of a recessed entry. It rides in the second float as a negative
 * number, `-(NOOK_CODE + k)`, `k` the share of the light the corner takes (0 to 1), which no other code is (an eave's is 0.5 or more, a rank and a
 * room's night ratio are positive). The material scales the sky's light and the sun's alike by `k` (`townMaterial.ts`): where an eave's code
 * dims the sky alone, a nook is in shadow on a sunny day as well. Linear in `k`, so the renderer's interpolation between corners is exact.
 */
export const NOOK_CODE = 1;
/** The second float of a corner that takes `k` of the light. */
export function nookCode(k: number): number {
  return -(NOOK_CODE + Math.min(1, Math.max(0, k)));
}
/** The share of the sky an eave's code gives, as the material eases it (`SKY_CODE`): a nook under an eave takes both. */
function eaveSky(code: number): number {
  if (!(code > 0.25)) return 1;
  const t = Math.min(1, Math.max(0, (code - EAVE_CODE) / EAVE_REACH));
  return EAVE_SHADE + (1 - EAVE_SHADE) * t * t * (3 - 2 * t);
}
/** The height over the ground a foot's code says (`footCode`), or none. */
function footOver(code: number): number | null {
  return code > 0.25 * FOOT_UNIT && code < 0.5 ? code / FOOT_UNIT - FOOT_CODE : null;
}
/**
 * The shade of a nook: each corner takes `k(p)` of the light, and keeps what `base` says of it (a wall's foot, and its eave, which the nook takes
 * over). `floorY`: the nook has a floor at that height (a door's threshold), and a corner is as dark as its height over the floor makes it, or the
 * wall's ground, whichever is nearer.
 */
export function nookShade(k: (p: Vec3) => number, base?: Shade, floorY?: number): Shade {
  return {
    at: (p) => {
      const [foot0, second] = base?.at(p) ?? [0, 0];
      const over0 = footOver(foot0);
      const overFloor = floorY === undefined ? null : p[1] - floorY;
      const over = over0 === null ? overFloor : overFloor === null ? over0 : Math.min(over0, overFloor);
      return [over === null ? 0 : footCode(over), nookCode(k(p) * eaveSky(second))];
    },
    cuts: base?.cuts ?? [],
  };
}
/** The shade of what takes a fixed share `k` of the light wherever it is. */
export function flatNook(k: number): Shade {
  const code: readonly [number, number] = [0, nookCode(k)];
  return { at: () => code, cuts: [] };
}
/** How much of the light a place `depth` metres into an opening whose smaller side is `side` metres takes, on a face that loses `most` at the deepest. */
export function nookAt(depth: number, side: number, most: number): number {
  const d = Math.max(0, depth);
  return 1 - most * (d / (d + NOOK_SPAN * Math.max(0.1, side)));
}

/** The ground along a wall, as a line: its height where the wall starts (`ax`, `az`), and its rise per metre along the wall's direction (`tx`, `tz`). */
export type GroundLine = { readonly ax: number; readonly az: number; readonly tx: number; readonly tz: number; readonly y: number; readonly rise: number };

/** A plane of a roof: its height over (`x`, `z`) and its rise per metre along the world's x and z. */
export type RoofPlane = { readonly x: number; readonly z: number; readonly y: number; readonly gx: number; readonly gz: number };

/**
 * The shade of a wall that stands on `ground` under the roof `roof` (none for a flat roof, whose wall stands over it, and for a ruin). `creases` are
 * planes where two of the roof's planes meet over the wall (a gable end's ridge line), which the wall is cut along.
 */
export function wallShade(ground: GroundLine, roof: readonly RoofPlane[], creases: readonly Cut[] = []): Shade {
  const over = (p: Vec3): number => p[1] - ground.y - ground.rise * ((p[0] - ground.ax) * ground.tx + (p[2] - ground.az) * ground.tz);
  const under = (r: RoofPlane, p: Vec3): number => r.y + r.gx * (p[0] - r.x) + r.gz * (p[2] - r.z) - p[1];
  const at = (p: Vec3): readonly [number, number] => {
    const foot = footCode(over(p));
    if (roof.length === 0) return [foot, 0];
    let depth = Infinity;
    for (const r of roof) depth = Math.min(depth, under(r, p));
    return [foot, Math.max(0.5, EAVE_CODE + depth)];
  };
  return { at, cuts: roof.length < 2 ? [] : creases };
}

/** The shade of a face that sees a fixed share `sky` of the sky wherever it is (a soffit): the eave's code that gives it. */
export function flatShade(sky: number): Shade {
  // The material eases the eave's ramp (`SKY_CODE`): t * t * (3 - 2 * t). Its inverse by bisection, once.
  const want = Math.min(1, Math.max(0, (sky - EAVE_SHADE) / (1 - EAVE_SHADE)));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (t * t * (3 - 2 * t) < want) lo = t;
    else hi = t;
  }
  const code: readonly [number, number] = [0, EAVE_CODE + ((lo + hi) / 2) * EAVE_REACH];
  return { at: () => code, cuts: [] };
}
