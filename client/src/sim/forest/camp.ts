/**
 * A forest camp's plan: what the cell's record says is a camp, turned into a fire ring, tents, a tarp or a line, and the things left about, each with the ground under it. An abandoned camp, walked away from years or days
 * ago: faded fabric, cold ash, leaf litter, and ordinary things left (a flap open, a chair on its side, a chair turned to face the trees). A pure function of the world's seed and the cell, exact arithmetic only (the camp's
 * frame is turned by the record's facing, every direction in it is a Pythagorean triple from `FACINGS`, composed with that facing by `+ - * /`). Allocates; made once per cell by its callers.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { cellHash } from "./cells.js";
import { FACINGS, KIND_CAMP } from "./kinds.js";
import { PLACE_FACING, PLACE_KIND, PLACE_VARIANT, PLACE_X, PLACE_Z, forestPlace } from "./record.js";

export type CampTent = {
  /** Centre in the camp's frame (s along the side direction (-fz, fx), f along the front (fx, fz)). */
  readonly s: number;
  readonly f: number;
  /** The tent's long axis, a unit world direction from a FACINGS triple; its door end is at +axis. */
  readonly ax: number;
  readonly az: number;
  readonly length: number;
  readonly width: number;
  readonly height: number;
  /** 0 standing and shut, 1 standing with the door flap open, 2 collapsed flat, 3 standing with one end pole down (the ridge runs from full height at the door end to 0.35 m at the other). */
  readonly state: 0 | 1 | 2 | 3;
  /** Ground heights under the four corners, in the order (-l,-w), (+l,-w), (+l,+w), (-l,+w) (l along the axis, w across it, both half sizes), and under the centre. */
  readonly ground: readonly [number, number, number, number, number];
  /** 0 olive, 1 faded orange, 2 grey blue. */
  readonly colour: 0 | 1 | 2;
  /** A flat, empty sleeping bag lying half out of the door end. */
  readonly bagOut: boolean;
};

export type CampThing = {
  /** 0 folding chair, 1 log seat (1.6 m long, 0.32 m thick), 2 cooler, 3 backpack, 4 lantern on a 1.3 m pole, 5 stump, 6 bedroll. */
  readonly kind: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  readonly s: number;
  readonly f: number;
  /** Its facing, a unit world direction from a FACINGS triple. */
  readonly ax: number;
  readonly az: number;
  readonly ground: number;
  /** A chair or a lantern pole lying on its side; a cooler with its lid open. */
  readonly tipped: boolean;
};

export type CampPlan = {
  readonly seed: number;
  readonly variant: number;
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
  readonly hash: number;
  /** The fire ring, 0.55 m radius to the stones' middle: where, the ground under it, how many stones (9 to 12), a pot on it, a grate over it. */
  readonly fire: { readonly s: number; readonly f: number; readonly ground: number; readonly stones: number; readonly pot: boolean; readonly grate: boolean };
  readonly tents: readonly CampTent[];
  /**
   * A tarp lean-to (variant 3 only) or null: a rectangle 3.0 x 2.4 whose high edge (3.0 long) is on two 1.7 m poles and whose low edge is pegged to the ground; centre, axis toward the high edge, ground under the four
   * corners in the order (-l,-w), (+l,-w), (+l,+w), (-l,+w) (l = 1.2 along the axis, w = 1.5 across it).
   */
  readonly tarp: { readonly s: number; readonly f: number; readonly ax: number; readonly az: number; readonly ground: readonly [number, number, number, number] } | null;
  /** A line between two 1.6 m poles with one cloth hung on it (variant 2 only) or null: the two poles' places and grounds. */
  readonly line: { readonly s0: number; readonly f0: number; readonly g0: number; readonly s1: number; readonly f1: number; readonly g1: number } | null;
  readonly things: readonly CampThing[];
};

/** The fire's place in the camp's frame, and the stones' radius to their middles. */
export const FIRE_S = 0;
export const FIRE_F = 0.6;
export const FIRE_RADIUS = 0.55;
/** The tarp's size: the high edge's length (across the axis) and the depth along it. */
export const TARP_WIDE = 3.0;
export const TARP_DEEP = 2.4;
/** A log seat's length and thickness; a tipped lantern pole's and a pole's heights. */
export const LOG_LENGTH = 1.6;
export const LOG_THICK = 0.32;
export const TARP_POLE = 1.7;
export const LINE_POLE = 1.6;

/** A number in [0, 1) from the hash and a salt, by `imul`, xor and shifts only. */
function unit01(hash: number, salt: number): number {
  let h = Math.imul((hash | 0) ^ Math.imul(salt | 0, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The facing of `FACINGS` that the local direction `(ds, df)` is nearest (the greatest dot), as the local triple's direction. */
function nearest(ds: number, df: number): readonly [number, number] {
  let best = 0;
  let bestDot = -Infinity;
  for (let k = 0; k < FACINGS.length; k++) {
    const t = FACINGS[k] as readonly [number, number, number];
    const d = (t[0] * ds + t[1] * df) / t[2];
    if (d > bestDot) {
      bestDot = d;
      best = k;
    }
  }
  const t = FACINGS[best] as readonly [number, number, number];
  return [t[0] / t[2], t[1] / t[2]];
}

/** The camp of cell `(i, j)`, or null where the cell's place is not a camp. Allocates; made once per cell by its callers, never per frame or step. */
export function campPlan(seed: number, i: number, j: number): CampPlan | null {
  const slot = forestPlace(seed, i, j);
  if ((PLACE_KIND[slot] as number) !== KIND_CAMP) return null;
  const variant = PLACE_VARIANT[slot] as number;
  const facing = FACINGS[PLACE_FACING[slot] as number] as readonly [number, number, number];
  const x = PLACE_X[slot] as number;
  const z = PLACE_Z[slot] as number;
  const fx = facing[0] / facing[2];
  const fz = facing[1] / facing[2];
  const hash = cellHash(seed ^ 0x43414d50, i, j);
  const bit = (n: number): boolean => ((hash >>> n) & 1) === 1;
  /** A jitter in [-m, m]. */
  const jit = (salt: number, m: number): number => (unit01(hash, salt) * 2 - 1) * m;
  const wx = (s: number, f: number): number => x - fz * s + fx * f;
  const wz = (s: number, f: number): number => z + fx * s + fz * f;
  const groundAt = (s: number, f: number): number => elevationSampleAt(seed, wx(s, f), wz(s, f)).h;
  /** A world direction from a local one. */
  const dirOf = (ds: number, df: number): readonly [number, number] => [-fz * ds + fx * df, fx * ds + fz * df];
  /** The facing nearest the local direction from (s, f) to (s2, f2). */
  const toward = (s: number, f: number, s2: number, f2: number): readonly [number, number] => {
    const t = nearest(s2 - s, f2 - f);
    return dirOf(t[0], t[1]);
  };
  const away = (s: number, f: number, s2: number, f2: number): readonly [number, number] => {
    const t = nearest(s - s2, f - f2);
    return dirOf(t[0], t[1]);
  };

  const fireS = FIRE_S;
  const fireF = FIRE_F;
  const tents: CampTent[] = [];
  const things: CampThing[] = [];
  let tarp: CampPlan["tarp"] = null;
  let line: CampPlan["line"] = null;
  let pot = false;
  let grate = false;

  const tent = (s: number, f: number, dir: readonly [number, number], length: number, width: number, height: number, state: 0 | 1 | 2 | 3, colour: 0 | 1 | 2, bagOut: boolean): void => {
    const l = length / 2;
    const w = width / 2;
    const ux = dir[0];
    const uz = dir[1];
    // The corners in the camp's frame: the axis is the world direction turned back into (s, f); the across is the world direction (-az, ax) turned back (the frame is a mirror of the world's, so it is (uf, -us)).
    const us = -fz * ux + fx * uz;
    const uf = fx * ux + fz * uz;
    const at = (a: number, b: number): number => groundAt(s + us * a * l + uf * b * w, f + uf * a * l - us * b * w);
    tents.push({ s, f, ax: ux, az: uz, length, width, height, state, ground: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), groundAt(s, f)], colour, bagOut });
  };
  const thing = (kind: CampThing["kind"], s: number, f: number, dir: readonly [number, number], tipped: boolean): void => {
    things.push({ kind, s, f, ax: dir[0], az: dir[1], ground: groundAt(s, f), tipped });
  };

  if (variant === 0) {
    const ts = jit(1, 0.25);
    const tf = -3.2 + jit(2, 0.25);
    tent(ts, tf, toward(ts, tf, fireS, fireF), 2.2, 1.5, 1.2, 1, ((unit01(hash, 3) * 3) | 0) as 0 | 1 | 2, bit(4));
    const a = [-1.4 + jit(5, 0.4), 1.4 + jit(6, 0.4)] as const;
    const b = [1.5 + jit(7, 0.4), 1.1 + jit(8, 0.4)] as const;
    const tipFirst = bit(9);
    thing(0, a[0], a[1], toward(a[0], a[1], fireS, fireF), tipFirst);
    thing(0, b[0], b[1], toward(b[0], b[1], fireS, fireF), !tipFirst);
    const cs = 2.6 + jit(10, 0.3);
    const cf = -0.8 + jit(11, 0.3);
    thing(2, cs, cf, toward(cs, cf, fireS, fireF), bit(12));
    pot = true;
  } else if (variant === 1) {
    const ts = -2.8 + jit(1, 0.25);
    const tf = -1.6 + jit(2, 0.25);
    // The door end, and so the bag, points away from the fire, toward the trees.
    tent(ts, tf, away(ts, tf, fireS, fireF), 2.4, 2.4, 1.3, 2, ((unit01(hash, 3) * 3) | 0) as 0 | 1 | 2, true);
    const ls = 1.6 + jit(5, 0.3);
    const lf = 1.6 + jit(6, 0.3);
    // The log faces the fire: its long axis is across the direction to the fire.
    const face = toward(ls, lf, fireS, fireF);
    thing(1, ls, lf, face, false);
    // The backpack behind it (away from the fire), leaning on it by a triple (7, 24, 25), about 16 degrees.
    const back = away(ls, lf, fireS, fireF);
    const bs = ls + (-fz * back[0] + fx * back[1]) * 0.52;
    const bf = lf + (fx * back[0] + fz * back[1]) * 0.52;
    thing(3, bs, bf, toward(bs, bf, ls, lf), false);
    grate = bit(7);
  } else if (variant === 2) {
    const a = [-3.6 + jit(1, 0.25), -0.4 + jit(2, 0.25)] as const;
    const b = [3.4 + jit(3, 0.25), -1.0 + jit(4, 0.25)] as const;
    const c0 = ((unit01(hash, 5) * 3) | 0) as 0 | 1 | 2;
    const c1 = ((c0 + 1 + (bit(6) ? 1 : 0)) % 3) as 0 | 1 | 2;
    tent(a[0], a[1], toward(a[0], a[1], fireS, fireF), 2.2, 1.5, 1.2, 0, c0, false);
    tent(b[0], b[1], toward(b[0], b[1], fireS, fireF), 2.2, 1.5, 1.2, 3, c1, false);
    const s0 = -1.8 + jit(7, 0.2);
    const f0 = -4.6 + jit(8, 0.2);
    const s1 = 1.8 + jit(9, 0.2);
    const f1 = -4.9 + jit(10, 0.2);
    line = { s0, f0, g0: groundAt(s0, f0), s1, f1, g1: groundAt(s1, f1) };
    const seats: readonly (readonly [number, number])[] = [[-1.5 + jit(11, 0.3), 1.2 + jit(12, 0.3)], [1.5 + jit(13, 0.3), 1.4 + jit(14, 0.3)], [0.1 + jit(15, 0.3), -0.7 + jit(16, 0.2)]];
    const turned = (unit01(hash, 17) * 3) | 0;
    for (let k = 0; k < 3; k++) {
      const p = seats[k] as readonly [number, number];
      thing(0, p[0], p[1], k === turned ? away(p[0], p[1], fireS, fireF) : toward(p[0], p[1], fireS, fireF), false);
    }
    pot = bit(18);
  } else {
    const ts = jit(1, 0.25);
    const tf = -3.0 + jit(2, 0.25);
    const dir = toward(ts, tf, fireS, fireF);
    // The tarp's high edge is toward the fire. Its frame: along the axis `l` = 1.2, across `w` = 1.5.
    const l = TARP_DEEP / 2;
    const w = TARP_WIDE / 2;
    const us = -fz * dir[0] + fx * dir[1];
    const uf = fx * dir[0] + fz * dir[1];
    const at = (a: number, b: number): number => groundAt(ts + us * a * l + uf * b * w, tf + uf * a * l - us * b * w);
    tarp = { s: ts, f: tf, ax: dir[0], az: dir[1], ground: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] };
    // The bedroll under it, toward the low edge (0.5 m back of the middle along the axis, 0.2 m across), lying along the side.
    const rs = ts - us * 0.5 + uf * 0.2;
    const rf = tf - uf * 0.5 - us * 0.2;
    thing(6, rs, rf, dirOf(1, 0), false);
    const ls = -1.7 + jit(3, 0.3);
    const lf = 1.4 + jit(4, 0.3);
    thing(1, ls, lf, toward(ls, lf, fireS, fireF), false);
    const ns = 2.2 + jit(5, 0.3);
    const nf = 0.4 + jit(6, 0.3);
    thing(4, ns, nf, dirOf(0, 1), unit01(hash, 7) < 0.25);
    const ss = 2.6 + jit(8, 0.3);
    const sf = -2.2 + jit(9, 0.3);
    thing(5, ss, sf, dirOf(0, 1), false);
    grate = true;
    pot = true;
  }
  return {
    seed,
    variant,
    x,
    z,
    fx,
    fz,
    hash,
    fire: { s: fireS, f: fireF, ground: groundAt(fireS, fireF), stones: 9 + ((hash >>> 20) & 3), pot, grate },
    tents,
    tarp,
    line,
    things,
  };
}
