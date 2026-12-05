/** The forest's kinds of place, the reasons a cell holds none, and the facings. */

export const KIND_NONE = 0;
export const KIND_CABIN = 1;
export const KIND_CAMP = 2;
export const KIND_LOOKOUT = 3;
/** Each kind's variants, drawn from the cell. */
export const VARIANTS = 4;

/** Why a cell holds no place (`WHY_PLACE` where it holds one), in the order the rules are tried. */
export const WHY_PLACE = 0;
export const WHY_NO_GLADE = 1;
export const WHY_STEEP = 2;
export const WHY_LOW = 3;
export const WHY_ROAD = 4;
export const WHY_VALLEY = 5;
export const WHY_TOWN = 6;
export const WHY_FAR = 7;

/** Sixteen facings, each a Pythagorean triple `(a, b, c)` with `a*a + b*b = c*c`: the direction is `(a/c, b/c)`. Four in each quarter of the circle, about 22 degrees apart, the axes among them. */
export const FACINGS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1], [12, 5, 13], [20, 21, 29], [5, 12, 13],
  [0, 1, 1], [-5, 12, 13], [-21, 20, 29], [-12, 5, 13],
  [-1, 0, 1], [-12, -5, 13], [-20, -21, 29], [-5, -12, 13],
  [0, -1, 1], [5, -12, 13], [21, -20, 29], [12, -5, 13],
];
