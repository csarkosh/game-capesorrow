/**
 * One of the town's people knocked over the harbour's edge: the screen's own, as the rest of how they answer the player is (`peopleTemper.ts`
 * decides when, and moves the body through `peopleReact.ts`'s records). Pure arithmetic over numbers.
 *
 * - **Who goes in.** A body knocked down (a sprint into them) or diving out of a car's way needs open ground for the whole of its fall and a lying
 *   body's reach past it (`LIE_REACH`). Where that ground is water before it is a wall (`waterAhead`: the ground they would stand on, deck or
 *   made ground, at or under the sea's level), they go over the edge instead of lying on the deck.
 * - **The fall.** Carried along the way they were thrown at `overSpeed` (quick enough to be over the edge while the clip is still falling), level
 *   until the edge and then dropping as anything dropped does, carried on as they drop, until the water (`overboardAt`).
 * - **In the water.** The plunge takes them under (`PLUNGE_DEEP`), they come up and float, lying as the fall's clip left them, held still in
 *   it (`LIE_AT`), bobbing (`BOB_HIGH`, `BOB_PERIOD`), and after `BOB_SECONDS` they sink out of sight (`GONE_DEEP`). Whoever draws them lets them be
 *   until they are no longer drawn, and they are back where their day has them the next time they are.
 * - **The splash.** A large one where they go in, and a small ring at each bob and as they go under (`splashesBetween`): what is drawn of it is
 *   `splashParts.ts`.
 */
import { SEA_HEIGHT } from "../../sim/town/levels.js";
import { PATH_STEP } from "./peopleReact.js";

/** Ground this near the sea's level, or under it, is water (m). */
export const WET = 0.05;
/** How fast a body goes over the edge, the least of it (m/s), and how soon it must be over the edge however far that is (s). */
export const OVER_SPEED = 2.4, OVER_BY = 0.45;
/** Gravity (m/s²). */
export const GRAVITY = 9.81;
/** How far a body is carried on in the water once it is in (m), and how quickly that eases out (1/s). */
export const GLIDE = 0.5, GLIDE_RATE = 2.5;
/** Seconds into a fall's clip at which the body lies flat: it is held there in the water. */
export const LIE_AT = 1;
/**
 * In the water, the height of the feet against the sea's level: the plunge's depth (m) and how long it takes (s), how long they take to come up
 * (s), where they float (m: a lying body's chest at the surface), the bob's height (m) and its period (s), how long they keep afloat (s), how
 * fast they sink (m/s), and how deep they are when they are gone (m).
 */
export const PLUNGE_DEEP = 1, PLUNGE_SECONDS = 0.35, RISE_SECONDS = 0.95, FLOAT_AT = 0.06, BOB_HIGH = 0.08, BOB_PERIOD = 1.7, BOB_SECONDS = 7, SINK_SPEED = 0.45, GONE_DEEP = 4.5;
/** How large the splash is where a body goes in, and the ring of a bob and of going under (1 is the plunge's). */
export const SPLASH_IN = 1, SPLASH_BOB = 0.3, SPLASH_UNDER = 0.45;

/** Whether the ground there, as one stands on it (`surface`: the made ground or a deck over it), is water. */
export const isWater = (surface: (x: number, z: number) => number, x: number, z: number): boolean => !(surface(x, z) > SEA_HEIGHT + WET);

/**
 * How far from (`x`, `z`) the way (`ax`, `az`) (a unit vector) the water begins, within `reach` metres, or null: where a wall or a thing that
 * stands comes first, where there is no water that near, or where they are in the water already.
 */
export function waterAhead(blocked: (x: number, z: number) => boolean, surface: (x: number, z: number) => number, x: number, z: number, ax: number, az: number, reach: number): number | null {
  if (!(reach > 0) || isWater(surface, x, z)) return null;
  const steps = Math.ceil(reach / PATH_STEP);
  for (let i = 1; i <= steps; i++) {
    const d = Math.min(reach, i * PATH_STEP);
    const px = x + ax * d;
    const pz = z + az * d;
    if (blocked(px, pz)) return null;
    if (isWater(surface, px, pz)) return d;
  }
  return null;
}

/** A fall over the edge: where from (the feet's place and height), the way, how far the edge is, the speed over it, and when it reaches the edge and the water (s). */
export type Overboard = {
  readonly x: number; readonly y: number; readonly z: number; readonly ax: number; readonly az: number;
  readonly edge: number; readonly speed: number; readonly atEdge: number; readonly atWater: number;
};

/** The fall over the edge of one standing at (`x`, `y`, `z`), thrown the unit way (`ax`, `az`), the edge `edge` metres off. */
export function planOverboard(x: number, y: number, z: number, ax: number, az: number, edge: number): Overboard {
  const e = Math.max(0, edge);
  const speed = Math.max(OVER_SPEED, e / OVER_BY);
  const atEdge = e / speed;
  const drop = Math.max(0, y - SEA_HEIGHT);
  return { x, y, z, ax, az, edge: e, speed, atEdge, atWater: atEdge + Math.sqrt((2 * drop) / GRAVITY) };
}

export type OverboardPhase = "falling" | "plunge" | "afloat" | "sinking" | "gone";

/** Where a body is `t` seconds into its fall over the edge: its feet's place and height in the world, and what it is doing. */
export function overboardAt(o: Overboard, t: number): { x: number; y: number; z: number; phase: OverboardPhase } {
  const at = Math.max(0, Number.isFinite(t) ? t : 0);
  let s: number;
  let y: number;
  let phase: OverboardPhase;
  if (at < o.atWater) {
    s = o.speed * at;
    const fell = Math.max(0, at - o.atEdge);
    y = at <= o.atEdge ? o.y : Math.max(SEA_HEIGHT, o.y - 0.5 * GRAVITY * fell * fell);
    phase = "falling";
  } else {
    const w = at - o.atWater;
    s = o.speed * o.atWater + GLIDE * (1 - Math.exp(-w * GLIDE_RATE));
    y = SEA_HEIGHT + waterDepth(w);
    const sinks = PLUNGE_SECONDS + RISE_SECONDS + BOB_SECONDS;
    phase = w < PLUNGE_SECONDS ? "plunge" : w < sinks ? "afloat" : y <= SEA_HEIGHT - GONE_DEEP ? "gone" : "sinking";
  }
  return { x: o.x + o.ax * s, y, z: o.z + o.az * s, phase };
}

/** The feet's height against the sea's level `w` seconds after they went in: under, up, afloat and bobbing, then sinking out of sight. */
export function waterDepth(w: number): number {
  if (w < PLUNGE_SECONDS) return -PLUNGE_DEEP * ease(w / PLUNGE_SECONDS);
  const up = w - PLUNGE_SECONDS;
  if (up < RISE_SECONDS) return -PLUNGE_DEEP + (PLUNGE_DEEP + FLOAT_AT) * smoothstep(up / RISE_SECONDS);
  const bob = up - RISE_SECONDS;
  if (bob < BOB_SECONDS) return FLOAT_AT + BOB_HIGH * Math.sin((2 * Math.PI * bob) / BOB_PERIOD);
  return Math.max(-GONE_DEEP, FLOAT_AT - SINK_SPEED * (bob - BOB_SECONDS));
}

const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) * (1 - t));
const smoothstep = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** A splash in the water: where, when (the temper set's clock), and how large (`SPLASH_IN` the plunge's). */
export type Splash = { readonly x: number; readonly z: number; readonly at: number; readonly size: number };

/**
 * The splashes a body in the water makes in the seconds (`from`, `to`] of its fall, with the clock at the fall's start `start`: the plunge's, one
 * small ring at the top of each bob, and one as it goes under for good.
 */
export function splashesBetween(o: Overboard, start: number, from: number, to: number): Splash[] {
  const out: Splash[] = [];
  const add = (t: number, size: number): void => {
    if (t > from && t <= to) {
      const p = overboardAt(o, t);
      out.push({ x: p.x, z: p.z, at: start + t, size });
    }
  };
  add(o.atWater, SPLASH_IN);
  const afloat = o.atWater + PLUNGE_SECONDS + RISE_SECONDS;
  for (let k = 0; (k + 0.25) * BOB_PERIOD < BOB_SECONDS; k++) add(afloat + (k + 0.25) * BOB_PERIOD, SPLASH_BOB);
  add(afloat + BOB_SECONDS + 0.4, SPLASH_UNDER);
  return out;
}
