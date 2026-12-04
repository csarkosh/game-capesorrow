/**
 * What the cold open's creature stands on and how it is seen, as pure logic with no renderer: the town as the visits read it
 * (`DirectorTown`: its spots, its ground, its lines of sight), the eye's view, the stage the renderer's part draws (`Stage`, written by the
 * visits, `visits.ts`, and read by `creatureParts.ts`), whether a figure shows to the eye (`figureShows`), and its glow placed behind it
 * on the line from the eye (`placeGlow`). The street film keeps its own stage; the measuring hook reads the stage's records.
 *
 * `DIRECTOR` holds the numbers the scene's earlier placement was tuned with, which still stand where they are read: the fog's reach for
 * a figure (`seenRange`), the glow's fade in (`cardFade`), the creaks' renders at their distances (`ladder`, `coldRenders.ts`) and the
 * swell's longest span (`catchWait`, `coldMix.ts`).
 *
 * **Its glow** stands behind it on the line from the eye through it, at the height the eye sees its middle against, facing the eye:
 * `CARD_BEHIND` (35 m) behind where that line is clear, else `CARD_MARGIN` (1.5 m) short of the first building on it, never nearer than
 * `CARD_NEAREST` (3 m); nearer, smaller in proportion to its distance from the eye (so it covers what it would at 35 m) and dimmer, to
 * `CARD_DIM` (half) at its nearest. One line of sight a frame (`clearTo`).
 */

import { CARD } from "./glow.js";
import type { JointAngles, ShakeView } from "./twitch.js";

/** The numbers the earlier placement was tuned with (see the header for those still read). Distances in metres, times in seconds of play, angles in degrees. */
export const DIRECTOR = Object.freeze({
  omenAt: 15,
  firstAfterOmen: 10,
  /** The appearances' distances, in order: the fifth is the trigger. */
  ladder: Object.freeze([110, 80, 60, 45, 32]) as readonly number[],
  nearest: 30,
  cone: 40,
  /** Where nothing in the cone has been free for `wideAfter` seconds, the cone it widens to: still ahead, never behind, never in view. */
  wideCone: 75,
  wideAfter: 6,
  loseAfter: 1.5,
  /** The least time from one appearance to the next: lost, it is gone at once, and back ahead when this is up. */
  between: 28,
  /** The far rungs: the first this many of the ladder may arrive in view out of the murk, and withdraw when walked at. */
  farRungs: 3,
  /** A far appearance arriving in view stands within this of the way ahead, degrees: in the frame, or near it. */
  murkCone: 25,
  /** How long a far appearance takes to fade in from nothing as it arrives in view, and to fade back into the murk as it withdraws, seconds. */
  fadeIn: 2,
  fadeOut: 1,
  /** Whether a far appearance withdraws when the player comes within its distance in `withdrawWithin` of it. */
  withdraw: true,
  /** How near the player may come to each far rung's appearance (110, 80 and 60 m) before it withdraws, metres: never under `nearest`. */
  withdrawWithin: Object.freeze([60, 45, 40]) as readonly number[],
  cardFade: 1,
  capAt: 110,
  /** The lull under the player's eyes at the latest: with `catchWait`, caught by 2:00. */
  hardCapAt: 116,
  /** How long it is unseen before the lull is taken to begin: a turn away, not a flicker. */
  lullAfterUnseen: 0.5,
  catchWait: 4,
  catchTurn: 40,
  seenRange: 170,
  /** How far from a rung a spot may be, as a share of it; and as far as it may be when nothing nearer the rung is free. */
  tolerance: 0.15,
  wideTolerance: 0.35,
  /** The furthest the last rung is placed where it widens (upward only), metres: clear of the rung before it. */
  lastWidest: 40,
  /** How much a spot is favoured for lying near the line from the player to home, where home lies in the cone: a score per cone's width off it. */
  homePull: 1,
  /** The last rung's spot is put back by `offLine` where it lies within `offLineBy` metres of the player's own line ahead. */
  offLine: 1,
  offLineBy: 8,
  /** A speed under this is standing: the facing decides "ahead". */
  moving: 0.8,
  /** The placing is tried again this often while no spot is free. */
  retry: 0.25,
  /** The most spots of each rank (ahead, a side street) one placing tests for sight, and the most lines of sight it tests (`blocked`) in all. */
  tests: 64,
  sights: 512,
  /** The eye's height over the ground, for the lookout's line of sight. */
  eye: 1.6,
  /** A spot shows from a lookout ahead when it lies within this of the way out of it (the player looking where they go). */
  lookCone: 40,
  /** Down a side street from a crossing ahead: within this of its way out (the player must look). Also how far off the way a held appearance may stand. */
  sideCone: 100,
  /**
   * An appearance not yet seen is held for its lookout while that lies ahead, and for `holdAfter` seconds after the player was last within
   * `holdNear` metres of it: a crossing's lookout is its middle, and a sidewalk's corner about 10 m from it.
   */
  holdNear: 14,
  holdAfter: 3,
  /** The frame's half width, degrees: an appearance not yet seen and not held that stands further off the way than this is moved. */
  frameHalf: 56,
  /**
   * The lookouts ahead reach as far as the player walks in this many seconds at their speed (and before the cap), no further than
   * `lookReach` metres; standing, none. Among spots alike, one shown from a nearer lookout is favoured by `soon` over the whole reach.
   */
  revealWithin: 30,
  lookReach: 150,
  soon: 0.5,
});

/** The creature's height, metres (its crown over its soles: `creatureGeometry`). */
export const CREATURE_HEIGHT = 9.9;
/** How far behind the creature its glow stands, metres, as the street film's card. */
export const CARD_BEHIND = CARD.behind;
/** The share of its height its glow's middle stands behind, as the eye sees it, as the street film's card. */
export const CARD_AIM = CARD.aim;
/**
 * The glow against what stands behind the creature. The street film's card stands `CARD_BEHIND` past it down an open street; in the town a
 * front often stands nearer than that on the eye's line, and a card inside or beyond it is hidden by it, leaving a dark figure on a dark
 * wall. So the cold open's card stands where the line is clear: `CARD_MARGIN` short of the first building on the eye's line past the
 * creature, never nearer than `CARD_NEAREST` and never further than `CARD_BEHIND`. Nearer, it is made smaller in proportion to its distance
 * from the eye (so it covers what it did at `CARD_BEHIND`) and dimmer, down to `CARD_DIM` of its light at its nearest, so it reads as mist
 * lit on the wall and not as a lamp. Moving further it eases out over `CARD_EASE` seconds; nearer it comes at once. Starting numbers, for
 * the rig's stills to settle.
 */
export const CARD_MARGIN = 1.5;
export const CARD_NEAREST = 3;
export const CARD_DIM = 0.5;
export const CARD_EASE = 0.5;

/** The spots it may stand on: points of the street graph, x and z, and whether each is a junction. */
export type Spots = { readonly x: Float64Array; readonly z: Float64Array; readonly junction: Uint8Array; readonly count: number };

/** A place ahead the player will see from: where, the way they will be going there (a unit vector), how far along the way, and whether it is a crossing. */
export type Lookout = { readonly x: number; readonly z: number; readonly dx: number; readonly dz: number; readonly along: number; readonly crossing: boolean };

/** What the visits read of the town. */
export type DirectorTown = {
  readonly spots: Spots;
  groundAt(x: number, z: number): number;
  /** Whether the buildings hide the point from the eye (`sightBlocked`). */
  blocked(ex: number, ey: number, ez: number, px: number, py: number, pz: number): boolean;
  /** How far along the line from the eye to the point it is clear of the buildings, as a share of it (`sightClear`): 1 where it is clear. */
  clearTo(ex: number, ey: number, ez: number, px: number, py: number, pz: number): number;
  /** The lookouts within `reach` metres ahead of the player at (`x`, `z`) going along (`dx`, `dz`), in order along the way (`lookoutsAhead` in `coldTown.ts`). */
  lookoutsAhead(x: number, z: number, dx: number, dz: number, reach: number): readonly Lookout[];
  /** Whether no building's footprint comes within `r` metres of (`x`, `z`) (`groundOpen`); absent, the ground counts as open everywhere. The visits read it for the last visit's open ground. */
  open?(x: number, z: number, r: number): boolean;
};

/** The eye as the camera has it this frame, and whether a point is in its frame (`margin`: the frame widened by that share each side). */
export type DirectorView = { readonly eye: { readonly x: number; readonly y: number; readonly z: number }; inFrame(x: number, y: number, z: number, margin: number): boolean };

/** A thing stood in the world: its place and its facing (yaw, as the player's). */
export type Placed = { x: number; y: number; z: number; yaw: number };

/**
 * What the renderer's part draws: the creature; its glow, with how far it has faded in (`alpha`), its size as a share of its own (`scale`)
 * and its light as a share of its own (`light`); and the eye they were placed for.
 */
export type Stage = {
  creature: Placed | null;
  /** How far the figure has faded in, 0 to 1: 1 while it is shown, falling as it fades into the rain. */
  fade: number;
  card: (Placed & { alpha: number; scale: number; light: number }) | null;
  eye: { x: number; y: number; z: number };
  /** The bar's door's leaves (one, or a pair) while the opening draws them, else null (absent: none). */
  doors?: readonly DoorLeaf[] | null;
  /** The creature's joints as the shake has them this frame (`twitch.ts`, written by the side), else null (absent: at rest). */
  joints?: JointAngles | null;
  /** The shake's head shift, the parts shaking and the poses kept for the smear this frame (written by the side), else null (absent: none). */
  shake?: ShakeView | null;
  /** The creature's smoke as the side has it (`smoke.ts`), else null (absent: the first visit's, its clock at 0). */
  smoke?: SmokeStage | null;
  /** The lens the shot is drawn through, radians (vertical), while the opening narrows it on home (written by the side), else null (absent: the game's own). */
  lens?: number | null;
  /** Which visit the figure on the stage is (1 to 7), else null (absent: none said). */
  figure?: number | null;
  /** Whether the figure on the stage is in the frame (any of its head, chest, pelvis or feet), as the visits saw it this frame (absent: not). */
  inView?: boolean;
};

/** The smoke on the stage: the visit whose size it is drawn at (1 to 7), and its clock, seconds of drift (played time, slower under calm). */
export type SmokeStage = { visit: number; clock: number };

/**
 * The bar's door as the opening draws it (`creatureParts.ts`): its hinge at the foot of a jamb, the way its leaf runs from the hinge as it
 * stands now (`yaw`, as a thing's facing: the leaf runs along (cos yaw, -sin yaw)), and its width and height, metres.
 */
export type DoorLeaf = { x: number; y: number; z: number; yaw: number; width: number; height: number };

/** The points of the figure that are tested for being seen: across it (metres to its side as the eye sees it) and up it. */
const BODY: readonly (readonly [number, number])[] = [[0, 0.5], [0, 3], [0, 5.5], [0, 7.8], [0, 9.6], [-1.1, 2.5], [1.1, 2.5]];
/** The same, fattened, for "out of sight" as it arrives: a figure that only just shows is taken as seen. */
const BODY_WIDE: readonly (readonly [number, number])[] = [[0, 0.3], [0, 3], [0, 5.5], [0, 7.8], [0, 10.4], [-2.4, 2.5], [2.4, 2.5], [-1.6, 8], [1.6, 8]];
/** How far the frame is widened each side for a spot as it arrives. */
const ARRIVE_MARGIN = 0.15;

/**
 * Whether a figure standing at (`x`, `y`, `z`) shows to the eye: some point of its body in the frame and not hidden by the buildings, within
 * `range` of the eye (further, the fog takes it). `arriving`: the test for a spot it arrives at, with the frame widened and the figure
 * fattened, so one that would only just show is taken as seen.
 */
export function figureShows(town: Pick<DirectorTown, "blocked">, view: DirectorView, x: number, y: number, z: number, arriving: boolean, range: number = DIRECTOR.seenRange): boolean {
  const e = view.eye;
  const dx = x - e.x;
  const dz = z - e.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  // Across the line of sight, as the eye sees the figure's breadth.
  const ax = d > 1e-6 ? dz / d : 1;
  const az = d > 1e-6 ? -dx / d : 0;
  const margin = arriving ? ARRIVE_MARGIN : 0;
  for (const [side, up] of arriving ? BODY_WIDE : BODY) {
    const qx = x + ax * side;
    const qy = y + up;
    const qz = z + az * side;
    if (!view.inFrame(qx, qy, qz, margin)) continue;
    if (town.blocked(e.x, e.y, e.z, qx, qy, qz)) continue;
    return true;
  }
  return false;
}

/**
 * The glow on the stage placed for this frame (see the header, "Its glow"): on the line from the eye through the creature, facing the eye,
 * `behind` metres past it as last placed (null for a new appearance), moved by this frame's one line of sight (`clearTo`), and sized and
 * dimmed for its distance. Its alpha is the caller's. Returns how far behind it now stands, or `behind` unchanged with nothing on the stage.
 */
export function placeGlow(town: Pick<DirectorTown, "clearTo">, stage: Stage, behind: number | null, dt: number): number | null {
  const c = stage.creature;
  const card = stage.card;
  if (c === null || card === null) return behind;
  const e = stage.eye;
  const dx = c.x - e.x;
  const dz = c.z - e.z;
  const d = Math.hypot(dx, dz);
  const ux = d > 1e-6 ? dx / d : Math.sin(c.yaw + Math.PI);
  const uz = d > 1e-6 ? dz / d : Math.cos(c.yaw + Math.PI);
  const aimY = c.y + CARD_AIM * CREATURE_HEIGHT;
  /** The height of the eye's line through its aim, `b` metres past the creature. */
  const lineY = (b: number): number => (d > 1e-6 ? e.y + ((aimY - e.y) * (d + b)) / d : aimY);
  // The one line of sight a frame: how far past the creature the eye's line is clear of the buildings, out to `CARD_BEHIND`.
  const clear = town.clearTo(c.x, aimY, c.z, c.x + ux * CARD_BEHIND, lineY(CARD_BEHIND), c.z + uz * CARD_BEHIND);
  const want = clear >= 1 ? CARD_BEHIND : Math.min(CARD_BEHIND, Math.max(CARD_NEAREST, clear * CARD_BEHIND - CARD_MARGIN));
  let b = behind;
  if (b === null || want < b) b = want;
  else if (dt > 0) b += (want - b) * (1 - Math.exp(-dt / CARD_EASE));
  card.x = c.x + ux * b;
  card.z = c.z + uz * b;
  card.y = lineY(b);
  card.yaw = Math.atan2(e.x - card.x, e.z - card.z);
  // As large to the eye as at `CARD_BEHIND`, and dimmer as it comes nearer.
  card.scale = d > 1e-6 ? (d + b) / (d + CARD_BEHIND) : 1;
  card.light = CARD_DIM + ((1 - CARD_DIM) * (b - CARD_NEAREST)) / (CARD_BEHIND - CARD_NEAREST);
  return b;
}

/** A stage with nothing on it. */
export function emptyStage(): Stage {
  return { creature: null, fade: 1, card: null, eye: { x: 0, y: 0, z: 0 }, doors: null };
}

/** A pinhole camera's frame: the eye, its facing (`yaw`) and its tilt (`pitch`, up positive), its vertical field of view and its shape. */
export function pinholeView(eye: { x: number; y: number; z: number }, yaw: number, pitch: number, fov: number, aspect: number): DirectorView {
  const cp = Math.cos(pitch);
  const f = { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
  const r = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  // Up is the facing crossed with the right, in the engine's frame (y up, the right a quarter turn from the facing toward +x).
  const u = { x: f.y * r.z - f.z * r.y, y: f.z * r.x - f.x * r.z, z: f.x * r.y - f.y * r.x };
  const up = u.y < 0 ? { x: -u.x, y: -u.y, z: -u.z } : u;
  const tanV = Math.tan(fov / 2);
  const tanH = tanV * aspect;
  return {
    eye,
    inFrame(x, y, z, margin) {
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      const depth = dx * f.x + dy * f.y + dz * f.z;
      if (depth <= 0.05) return false;
      const sx = (dx * r.x + dy * r.y + dz * r.z) / (depth * tanH);
      const sy = (dx * up.x + dy * up.y + dz * up.z) / (depth * tanV);
      const edge = 1 + 2 * margin;
      return Math.abs(sx) <= edge && Math.abs(sy) <= edge;
    },
  };
}
