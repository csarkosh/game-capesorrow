/**
 * A forest cabin's plan: what the cell's record says is a cabin, turned into sizes, a floor height fitted to the ground, the piers that hold it up, the door's and window's state and the things left about. A pure function of the
 * world's seed and the cell, exact arithmetic only (a facing is a Pythagorean triple, the frame is turned by it). Nothing reads it yet.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { cellHash } from "./cells.js";
import { FACINGS, KIND_CABIN } from "./kinds.js";
import { PLACE_FACING, PLACE_KIND, PLACE_VARIANT, PLACE_X, PLACE_Z, forestPlace } from "./record.js";

export type CabinPier = { readonly s: number; readonly f: number; readonly ground: number };

export type CabinPlan = {
  /** The world's seed the plan was made in (the drawing reads the ground by it). */
  readonly seed: number;
  /** Which of the four. */
  readonly variant: number;
  readonly x: number;
  readonly z: number;
  /** The unit front direction, `(a/c, b/c)` of the facing's triple; the side direction is `(-fz, fx)`. */
  readonly fx: number;
  readonly fz: number;
  /** Along the side direction, along the front direction. */
  readonly width: number;
  readonly depth: number;
  /** The floor's top, world height. */
  readonly floor: number;
  /** Heights over the floor. */
  readonly eave: number;
  readonly ridge: number;
  /** In the cabin's frame (s along the side, f along the front, from the centre), the ground's height under each. */
  readonly piers: readonly CabinPier[];
  /** A porch 1.4 m deep across the front. */
  readonly porch: boolean;
  /** 0 shut, 1 ajar, 2 gone. */
  readonly door: 0 | 1 | 2;
  /** Which side wall has the window. */
  readonly windowSide: -1 | 1;
  /** Bits 0..3: which of the four panes are broken. */
  readonly panes: number;
  /** The window boarded over. */
  readonly boarded: boolean;
  /** 0 rusted metal, 1 shingle. */
  readonly roof: 0 | 1;
  /** The ridge's sag at mid-length, metres, 0 to 0.25. */
  readonly sag: number;
  readonly stovepipe: boolean;
  readonly woodpile: boolean;
  readonly chair: boolean;
  readonly barrel: boolean;
  readonly hash: number;
};

/** The footprints by variant: width (along the side direction), depth (along the front direction). */
export const CABIN_WIDTH: readonly number[] = [4.2, 3.6, 4.8, 4.2];
export const CABIN_DEPTH: readonly number[] = [5.4, 4.8, 6.0, 4.2];
/** The porch's depth, a pier's inset from the footprint's edge, the most between piers, and how far the floor stands over the highest pier's ground. */
export const PORCH_DEPTH = 1.4;
export const PIER_INSET = 0.3;
export const PIER_SPACING = 1.8;
export const PIER_LIFT = 0.35;
const DOORS: readonly (0 | 1 | 2)[] = [0, 1, 1, 2];

/** Stations from `a` to `b` no further apart than `PIER_SPACING`, evenly. */
function stations(a: number, b: number): number[] {
  const n = Math.max(1, -Math.floor(-((b - a) / PIER_SPACING - 1e-9)));
  const out: number[] = [];
  for (let k = 0; k <= n; k++) out.push(a + ((b - a) * k) / n);
  return out;
}

/** The cabin of cell `(i, j)`, or null where the cell's place is not a cabin. Allocates; made once per cell by its callers, never per frame or step. */
export function cabinPlan(seed: number, i: number, j: number): CabinPlan | null {
  const slot = forestPlace(seed, i, j);
  if ((PLACE_KIND[slot] as number) !== KIND_CABIN) return null;
  const variant = PLACE_VARIANT[slot] as number;
  const facing = FACINGS[PLACE_FACING[slot] as number] as readonly [number, number, number];
  const x = PLACE_X[slot] as number;
  const z = PLACE_Z[slot] as number;
  const fx = facing[0] / facing[2];
  const fz = facing[1] / facing[2];
  const hash = cellHash(seed ^ 0x43414249, i, j);
  const width = CABIN_WIDTH[variant] as number;
  const depth = CABIN_DEPTH[variant] as number;
  const porch = variant === 0 || variant === 2;
  const eave = variant === 1 ? 2.0 : 2.2;
  const ridge = eave + 0.3 * width;
  // The footprint of the deck, front included: s from -width/2 to width/2, f from -depth/2 to depth/2 (+ the porch).
  const f1 = depth / 2 + (porch ? PORCH_DEPTH : 0);
  const sx = -fz;
  const sz = fx;
  const sa = width / 2 - PIER_INSET;
  const fa = -depth / 2 + PIER_INSET;
  const fb = f1 - PIER_INSET;
  const at: { s: number; f: number }[] = [];
  const add = (s: number, f: number): void => {
    for (const p of at) if (Math.abs(p.s - s) < 1e-6 && Math.abs(p.f - f) < 1e-6) return;
    at.push({ s, f });
  };
  for (const s of stations(-sa, sa)) {
    add(s, fa);
    add(s, fb);
  }
  for (const f of stations(fa, fb)) {
    add(-sa, f);
    add(sa, f);
  }
  const piers: CabinPier[] = at.map((p) => ({ s: p.s, f: p.f, ground: elevationSampleAt(seed, x + sx * p.s + fx * p.f, z + sz * p.s + fz * p.f).h }));
  let high = -Infinity;
  for (const p of piers) high = Math.max(high, p.ground);
  return {
    seed,
    variant,
    x,
    z,
    fx,
    fz,
    width,
    depth,
    floor: high + PIER_LIFT,
    eave,
    ridge,
    piers,
    porch,
    door: DOORS[hash & 3] as 0 | 1 | 2,
    windowSide: (hash >>> 2) & 1 ? 1 : -1,
    panes: (hash >>> 3) & 15,
    boarded: ((hash >>> 7) & 3) === 0,
    roof: variant === 2 ? 1 : 0,
    sag: (((hash >>> 9) & 7) / 7) * 0.25,
    stovepipe: ((hash >>> 12) & 3) !== 0,
    woodpile: ((hash >>> 14) & 1) === 1,
    chair: ((hash >>> 15) & 1) === 1,
    barrel: ((hash >>> 16) & 1) === 1,
    hash,
  };
}
