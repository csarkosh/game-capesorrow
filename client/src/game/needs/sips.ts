/**
 * Drinking and eating what was served, on the screen only (no part of the simulation): the order's last `EAT_TICKS` (about 20 s) are taken in `SIPS` sips or bites, each the
 * glass (or a bite of the food) lifted to the mouth, held there and put back. What is left in the glass or on the plate goes down sip by sip. Pure: the time of the order in
 * (`sipAt`) and where the lifted thing is in the world (`liftPlace`); `insideParts.ts` moves the meshes, and the town's `shot` tips the head back while a glass is up.
 */
import { EAT_TICKS } from "../../sim/needs/rules.js";
import type { ItemId } from "../../sim/needs/needs.js";
import { basisQuaternion } from "../hand/handPose.js";

/** How many sips or bites a serving takes. */
export const SIPS = 5;
/** When each sip starts, seconds after the thing is on the table, and how long the lift, the hold and the putting back take. The last is done by 19.5 s of the 20. */
const STARTS = [1.2, 5.0, 8.8, 12.6, 16.6] as const;
const UP = 0.7, HOLD = 1.2, DOWN = 0.7;
/** The ticks of the simulation in a second. */
const RATE = 60;

/** What a serving is doing now: how far the thing is lifted (0 on the table, 1 at the mouth, eased), what is left of it (1 full to 0), and whether a bite is still in the hand. */
export type Sip = { lift: number; left: number; inHand: boolean };

const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** The sip at `ticksLeft` of the order (`EAT_TICKS` when it lands on the table, 0 when it is done); `out` is written and returned. */
export function sipAt(ticksLeft: number, out: Sip = { lift: 0, left: 1, inHand: false }): Sip {
  const t = (EAT_TICKS - ticksLeft) / RATE;
  let done = 0;
  out.lift = 0;
  out.inHand = false;
  for (let i = 0; i < STARTS.length; i++) {
    const s = STARTS[i] as number;
    if (t < s) break;
    const into = t - s;
    // Taken while it is held at the mouth: the level falls through the hold.
    done = i + clamp01((into - UP) / HOLD);
    if (into < UP) out.lift = ease(into / UP);
    else if (into < UP + HOLD) out.lift = 1;
    else if (into < UP + HOLD + DOWN) out.lift = ease(1 - (into - UP - HOLD) / DOWN);
    out.inHand = into < UP + HOLD * 0.5;
  }
  out.left = 1 - done / SIPS;
  return out;
}

/** Whether a served item is drunk (the glass or mug goes to the mouth) rather than eaten (a bite does). */
export function isDrink(item: ItemId): boolean {
  return item === "beer" || item === "whiskey" || item === "water" || item === "wine" || item === "coffee";
}

/** How far a drink's glass is tipped at the mouth, radians, toward the drinker: past level, its foot higher than its rim, as a glass is drunk from. */
export const TIP = 1.6;
/** Where the mouth is from the eye: ahead along the level way the player faces, and down (m). */
const MOUTH_AHEAD = 0.16, MOUTH_DOWN = 0.05;
/** How high over the table a bite is taken from (m). */
const BITE_RISE = 0.03;

/** A lifted thing's place in the world: its base (where its mesh's origin goes) and its turn as a quaternion (x, y, z, w). */
export type Lifted = { x: number; y: number; z: number; q: [number, number, number, number] };

/**
 * Where the lifted thing is: on the table at `rest` at `lift` 0, at the mouth at 1. The eye is at (ex, ey, ez) looking along the level way (fx, fz) (a unit vector).
 * A drink is tipped toward the drinker about the level right, by `TIP` at the mouth, so its rim (`rim` metres over its base) is at the mouth; a bite rises flat.
 */
export function liftPlace(
  rest: { x: number; y: number; z: number }, ex: number, ey: number, ez: number, fx: number, fz: number, lift: number, drink: boolean, rim: number, out: Lifted,
): Lifted {
  const mx = ex + fx * MOUTH_AHEAD, my = ey - MOUTH_DOWN, mz = ez + fz * MOUTH_AHEAD;
  if (!drink) {
    out.x = rest.x + (mx - rest.x) * lift;
    out.y = rest.y + BITE_RISE + (my - 0.015 - rest.y - BITE_RISE) * lift;
    out.z = rest.z + (mz - rest.z) * lift;
    out.q[0] = 0; out.q[1] = 0; out.q[2] = 0; out.q[3] = 1;
    return out;
  }
  // Tipped about the level right axis (k), so that the glass's up turns toward the drinker (-f): up' = up cos a - f sin a.
  const a = TIP * lift;
  const kx = fz, kz = -fx;
  const ca = Math.cos(a), sa = Math.sin(a);
  const ux = -fx * sa, uy = ca, uz = -fz * sa;
  // At the mouth the rim is there; on the way the base is between the table and that place.
  const bx = mx - ux * rim, by = my - uy * rim, bz = mz - uz * rim;
  out.x = rest.x + (bx - rest.x) * lift;
  out.y = rest.y + (by - rest.y) * lift;
  out.z = rest.z + (bz - rest.z) * lift;
  // The turn as its three axes (Rodrigues about k, by -a: k x up is f, so -a takes up toward -f), made a quaternion as the arms' are.
  tipBasis(kx, kz, ca, -sa, basis);
  basisQuaternion(basis, q);
  out.q[0] = q[0] as number; out.q[1] = q[1] as number; out.q[2] = q[2] as number; out.q[3] = q[3] as number;
  return out;
}

const basis = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const q = [0, 0, 0, 1];

/** The world's x, y and z axes turned about the level unit axis (kx, 0, kz) by the angle whose cosine and sine are c and s, as nine numbers (three columns). */
export function tipBasis(kx: number, kz: number, c: number, s: number, out: number[]): void {
  const one = 1 - c;
  // R v = v c + (k x v) s + k (k . v)(1 - c), for v = (1,0,0), (0,1,0), (0,0,1).
  out[0] = c + kx * kx * one; out[1] = kz * s; out[2] = kz * kx * one;
  out[3] = -kz * s; out[4] = c; out[5] = kx * s;
  out[6] = kx * kz * one; out[7] = -kx * s; out[8] = c + kz * kz * one;
}
