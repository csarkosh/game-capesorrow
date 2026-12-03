/**
 * The cold open's director: where the creature stands, when it moves, its glow, and the scene's beats, as pure logic with no renderer. The
 * session's side steps it once a frame with the eye as the camera has it (`coldSide.ts`), and the renderer's part draws what it says
 * (`creatureParts.ts`).
 *
 * **The beats**, in time played (the controls engaged and the player standing; nothing counts under the opening's cover or paused):
 * - **The walk**, to `omenAt` (0:15): nothing. The scene walks at play's own pace (5.25 m/s, a sprint of 7).
 * - **The omen** at 0:15: a beat with the place the creature will first stand, as near as it can be chosen then (sound before sight).
 * - **The first sighting**, `firstAfterOmen` later (0:25): appearance 1, at the ladder's first rung ahead: out of the murk, in view, where
 *   a clear line allows (below), else out of sight where the player's own walk will show it.
 * - **Wherever you run**: once it has been seen and then unseen for `loseAfter` (1.5 s), it is gone: it leaves the stage at once, whether
 *   or not the next can be placed, and the second look finds nothing. The next appearance comes at the next rung, ahead, as soon as its
 *   rules allow and no sooner than `between` (28 s) after the last one came: about 0:25, 0:53 and 1:21 for the far rungs, and so,
 *   unless brought on by `coldnext`, the cap comes before a fifth. An appearance not yet seen that the player has turned or walked away
 *   from, or walked up on, is moved, unseen, to the same rung ahead (no beat: it was never seen), or leaves the stage until it can be.
 * - **Out of the murk** (the first `farRungs` rungs, 110, 80 and 60 m): where a spot ahead has a clear line from the eye, the appearance
 *   arrives there in view and fades in, the figure and its glow together, over `fadeIn` (2 s), as if the rain gave it up; it counts as
 *   seen only once in sight and at least half faded in. Walked at, it **withdraws**: when the player comes within its `withdrawWithin`
 *   (60, 45 and 40 m) of it, seen or in view, it fades back into the murk where it stands over `fadeOut` (1 s) and leaves the stage, as
 *   lost (`withdraw` turns this off). The near rungs (45 and 32 m) always arrive out of sight, at full, and never withdraw: walked at,
 *   they end in the "near" catch.
 * - **The ladder follows what is seen**: each appearance stands nearer than the last stood when it was last seen, so one walked up on in
 *   sight has the rungs it passed taken off the ladder (the next comes at the first rung still nearer), and where not even the last rung is
 *   nearer, the ladder is done. One that **withdrew** (walked at) is the exception: the next stands nearer only than it stood as it
 *   arrived (`nearerThan`), so after the 110 m one is watched down to 60 m the 80 m one still comes at its rung. A new appearance never
 *   stands within `SPOT_APART` of where the last stood.
 * - **The trigger**: the fifth appearance (or the ladder done, `"ladder"`), or `capAt` (1:50) whatever happened. Then, the next time it is unseen (once it has been seen,
 *   or at once past the cap), **the lull**; at the latest at `hardCapAt` (1:56, so a catch by 2:00), even under the player's eyes. As the lull begins it leaves
 *   the stage (one in sight at the hard cap stands until it is out of sight, and then leaves).
 * - **The catch**: in the lull, when the player turns toward where it last stood, having faced away (`catchTurn`), or after `catchWait`
 *   (4 s). A player who comes within `nearest` (30 m) of it while it is seen is caught at once.
 *
 * **Never seen nearer than `nearest`:** a creature unseen and nearer than that leaves the stage, in every phase, and comes back by the
 * placing's rules; at a catch, one nearer than that, or part faded in or out, is taken off the stage, so it is not drawn through the
 * strike. A fade goes on through the lull, so one in sight as the lull begins finishes its fade; one out of sight then leaves at once.
 *
 * **Its rules:**
 * - **Out of the murk, in view** (a far rung): a spot ahead at the rung **from the player** (its tolerance as below), within `murkCone`
 *   (25 degrees) of the way they move (or face, standing), in the frame or near it, whose middle and head have a clear line from the eye
 *   (the 2.5D test), and never nearer than its withdrawal distance, what a sprint covers while it fades to half and `MURK_MARGIN` (so
 *   it is seen before it can withdraw); among those, nearest the rung (and the walk to half its fade further, so a player walking on first sees it at its
 *   rung) and the way ahead, a junction rather than a street's middle, and near the line to home where home lies in the cone (so its light
 *   is behind it). Where none has a clear line, it is placed as a near rung is, below. It is tested within half the lines of sight.
 * - **Placement: where it will be seen from** (a near rung, or a far one with no clear line ahead). Each appearance is placed for a **lookout**, a place from which the player will come to see
 *   it: their own place (a look ahead from here), points every 10 m along the street ahead and the crossings ahead (`lookoutsAhead`),
 *   as far as they walk in `revealWithin` (30 s) at their speed and before the cap, at most `lookReach` (150 m); a player who stands has
 *   only their own place. A spot is shown from a lookout when it lies within `lookCone` (40°) of the way out of it and some point of its
 *   body is not hidden by the buildings from an eye there (the "seen" test, with the whole view as the frame); a spot down a crossing's
 *   side street, within `sideCone` (100°) of its way out, is a second rank, taken only where no spot ahead is (the player must look, which
 *   the creature's sound asks of them). The lookout it is placed for is the first of its rank along the way that shows it, and no lookout
 *   before that may show it within the frame's half width (`frameHalf`, 56°) of its way out (nor, down a side street, any crossing
 *   before), so it is found first where it was placed for.
 *   - **The rung is measured from that lookout**, within `tolerance` (15 %, `wideTolerance` 35 % where nothing has been free for 3 s; the
 *     last rung's only upward, to `lastWidest`, 40 m). From the player's place only two bounds apply: no nearer than the floor (below) and
 *     2 m, and nearer than the last sighting less 2 m, so each appearance is nearer than the last was last seen.
 *   - **From the player**, its bearing within `cone` (40°) of the way they move (or face, standing or just turned round), within
 *     `wideCone` (75°) where nothing has been free for `wideAfter` (6 s), never behind; out of sight as it arrives (`figureShows` with a
 *     margin: the frame widened and the figure fattened, however far); and, where no building hides it (the frame alone does), only
 *     within `cone`, where a look ahead finds it.
 *   - **Among those**, the nearest to the rung and to the way ahead, from the nearer lookout (`soon`), a junction rather than a street's
 *     middle, near the line from the player to home where home lies in the cone (so the porch light is behind it), and the last rung off
 *     the player's own line. One placing tests at most `tests` spots of each rank and `sights` lines of sight in all; where nothing
 *     qualifies it waits, as when nothing is free.
 * - **Held until revealed.** An appearance not yet seen placed for a lookout ahead is held for it: not moved for leaving the cone or its
 *   widest while it stands within `sideCone` of the player's way and either they walk on with the lookout ahead, or it is less than
 *   `holdAfter` (3 s) since they were within `holdNear` (14 m) of it, walking (from the last moment) or standing (from the first): a
 *   player who stops at a crossing, on its sidewalk's corner as in its middle, and turns to look down its side street finds it there. Once the hold ends (a player who stops short of the
 *   lookout is not coming), the rules below apply.
 * - **An appearance not yet seen** is kept no nearer than `max(nearest, rung × (1 − wideTolerance))` from the player and nearer than the
 *   last sighting (walked up on, it is moved before it can be first seen nearer), never behind (past `sideCone`: moved at once, or off
 *   the stage until it can be placed again); not held, past the frame's half width (`frameHalf`), where a straight walk cannot bring it
 *   into the frame, it is moved or leaves the stage, and past its rung's widest (`rung × (1 + wideTolerance)`, the last rung's
 *   `lastWidest`) it is moved back in where a spot is free.
 * - **Seen** is in the frame and not hidden by the buildings (the 2.5D test the town hands in, `blocked`), within `seenRange` of the eye:
 *   further, the fog takes it, and it counts as unseen. A handful of points over its body are tested (feet, legs, hips, shoulders, head,
 *   hands).
 * - **It never moves while seen**, nor while it shows faintly as it fades in; fading back into the murk where it stands is the one way a
 *   far appearance leaves in sight.
 * - **Its glow** stands behind it on the line from the eye through it, at the height the eye sees its middle against, facing the eye, and
 *   fades in over `cardFade` (1 s) at each appearance: `CARD_BEHIND` (35 m) behind where that line is clear, else `CARD_MARGIN` (1.5 m)
 *   short of the first building on it, never nearer than `CARD_NEAREST` (3 m); nearer, smaller in proportion to its distance from the eye
 *   (so it covers what it would at 35 m) and dimmer, to `CARD_DIM` (half) at its nearest. One line of sight a frame (`clearTo`). An
 *   appearance out of the murk brings its glow in with the figure over `fadeIn`, and one withdrawing takes it out with the figure.
 *
 * Escapes end the same way: with no spot ahead (out at sea, off the map) nothing is placed, and the cap still brings the lull and the catch.
 */

import { SPRINT_SPEED } from "@csarkosh/engine/sim/constants";
import { CARD } from "./glow.js";

/** The director's numbers. Distances in metres, times in seconds of play, angles in degrees. */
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

/** The director's numbers as a record of their kinds: `DIRECTOR`, or another set of them (a test's, with a rule turned off). */
export type DirectorTuning = { readonly [K in keyof typeof DIRECTOR]: (typeof DIRECTOR)[K] extends number ? number : (typeof DIRECTOR)[K] extends boolean ? boolean : (typeof DIRECTOR)[K] };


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

/** What the director reads of the town. */
export type DirectorTown = {
  readonly spots: Spots;
  groundAt(x: number, z: number): number;
  /** Whether the buildings hide the point from the eye (`sightBlocked`). */
  blocked(ex: number, ey: number, ez: number, px: number, py: number, pz: number): boolean;
  /** How far along the line from the eye to the point it is clear of the buildings, as a share of it (`sightClear`): 1 where it is clear. */
  clearTo(ex: number, ey: number, ez: number, px: number, py: number, pz: number): number;
  /** The lookouts within `reach` metres ahead of the player at (`x`, `z`) going along (`dx`, `dz`), in order along the way (`lookoutsAhead` in `coldTown.ts`). */
  lookoutsAhead(x: number, z: number, dx: number, dz: number, reach: number): readonly Lookout[];
  /** Whether no building's footprint comes within `r` metres of (`x`, `z`) (`groundOpen`); absent, the ground counts as open everywhere. The director reads none of it. */
  open?(x: number, z: number, r: number): boolean;
};

/** The lookout an appearance was placed for: where, how far along the way, whether a crossing and whether down its side street, and its distance from there. */
export type SeenFrom = { x: number; z: number; along: number; crossing: boolean; side: boolean; distance: number };

/** The eye as the camera has it this frame, and whether a point is in its frame (`margin`: the frame widened by that share each side). */
export type DirectorView = { readonly eye: { readonly x: number; readonly y: number; readonly z: number }; inFrame(x: number, y: number, z: number, margin: number): boolean };

export type DirectorInput = {
  readonly dt: number;
  /** Whether this frame is play: the controls engaged and the player standing. */
  readonly playing: boolean;
  readonly x: number;
  readonly z: number;
  /** The player's facing (0 is +z, a quarter turn +x). */
  readonly yaw: number;
  readonly view: DirectorView;
};

/** What a beat says, for the scene's sound and the catch. */
export type Beat =
  | { readonly kind: "omen"; readonly x: number; readonly z: number }
  | { readonly kind: "appearance"; readonly n: number; readonly x: number; readonly y: number; readonly z: number; readonly distance: number }
  | { readonly kind: "lull" }
  | { readonly kind: "catch"; readonly why: "turned" | "waited" | "near"; readonly x: number; readonly z: number };

export type Phase = "walk" | "omen" | "stalk" | "armed" | "lull" | "caught";

/** A thing stood in the world: its place and its facing (yaw, as the player's). */
export type Placed = { x: number; y: number; z: number; yaw: number };

/**
 * What the renderer's part draws: the creature; its glow, with how far it has faded in (`alpha`), its size as a share of its own (`scale`)
 * and its light as a share of its own (`light`); and the eye they were placed for.
 */
export type Stage = {
  creature: Placed | null;
  /** How far the figure has faded in, 0 to 1: 1 for one that arrived out of sight; rising over `fadeIn` out of the murk, falling as it withdraws. */
  fade: number;
  card: (Placed & { alpha: number; scale: number; light: number }) | null;
  eye: { x: number; y: number; z: number };
};

/** The director's state, as the console prints it. */
export type DirectorState = {
  phase: Phase;
  played: number;
  appearances: number;
  /** The rung the creature stands at, metres, or null before the first. */
  rung: number | null;
  distance: number | null;
  seen: boolean;
  sighted: boolean;
  unseenFor: number;
  moved: number;
  /** What armed the trigger: the fifth appearance, the ladder done with no rung left nearer than the last sighting, or the cap. */
  trigger: "fifth" | "ladder" | "time" | null;
  lullFor: number;
  creature: Placed | null;
  card: number;
  /** How far behind the creature its glow stands, metres (`CARD_MARGIN` short of the first building on the eye's line, 3 to 35 m), or null with none. */
  cardBehind: number | null;
  ahead: "moving" | "facing";
  /** How far off the last appearance seen stood when it was last seen, metres (the next stands nearer), or null before any is seen. */
  lastSeen: number | null;
  /**
   * The distance the next appearance must stand nearer than (less a 2 m margin), or null before any is seen: where the last was last
   * seen, but, after one withdrew, where that one stood as it arrived.
   */
  nearerThan: number | null;
  /** Off the stage with an appearance owed: the time played from which it may come (the same one again, unseen, at once), else null. */
  due: number | null;
  /** The lookout the creature on the stage was placed for (its rung is measured from there), and whether it is held for it; null off the stage. */
  lookout: (SeenFrom & { held: boolean }) | null;
  /** How far the figure on the stage has faded in, 0 to 1 (0 off the stage). */
  fade: number;
  /** Whether the latest appearance (or its latest placing) arrived in view, out of the murk; false before the first. */
  inView: boolean;
  /** Whether the latest appearance withdrew into the murk when walked at, or is withdrawing. */
  withdrew: boolean;
};

export type Director = {
  /** One frame: the beats it brings (the same array, refilled each step). */
  step(input: DirectorInput): readonly Beat[];
  readonly stage: Readonly<Stage>;
  state(): DirectorState;
  /** The console's `coldnext`: the next beat comes as soon as its rules let it (a move still waits for the creature to be out of sight, and a spot ahead out of sight). */
  force(): string;
};

const DEG = Math.PI / 180;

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
  return { creature: null, fade: 1, card: null, eye: { x: 0, y: 0, z: 0 } };
}

/** A figure counts as seen once it is at least this far faded in. */
const SIGHTED_FADE = 0.5;
/** How much further out than a sprinter closes while it fades to half an appearance out of the murk stands past its withdrawal, metres. */
const MURK_MARGIN = 5;

/** A margin on the distances an appearance not yet seen is kept between, metres: more than a frame's sprint. */
const KEEP_MARGIN = 1;
/** How many free spots a lookout ahead will show are weighed before the best of them is taken. */
const FROM_LOOKOUT = 6;
/** A spot a placing weighs: its index, how far off the way ahead (a cosine), its score but for its distance, and the key it is tested in order of. */
type Candidate = { i: number; cos: number; score: number; key: number };
/** How far from where it last stood a new place must be, metres: the second look finds nothing there. */
const SPOT_APART = 6;

/**
 * A director for `town`; it writes `stage` (emptied as it starts), which the renderer's part reads. `home` is where the walk heads (its
 * porch light), or null: where it lies in the cone, placing favours the line from the player to it.
 */
export function createDirector(
  town: DirectorTown,
  tuning: DirectorTuning = DIRECTOR,
  stage: Stage = emptyStage(),
  home: { readonly x: number; readonly z: number } | null = null,
): Director {
  stage.creature = null;
  stage.card = null;
  stage.fade = 1;
  const beats: Beat[] = [];
  const last = tuning.ladder.length - 1;
  let phase: Phase = "walk";
  let played = 0;
  let omenAt = 0;
  /** The rung of the latest appearance (an index of the ladder), -1 before the first. */
  let rung = -1;
  let seen = false;
  /** Whether the figure shows to the eye at all this frame (in the frame, not hidden), however faint: it is never moved while it does. */
  let shows = false;
  /** Whether the latest placing arrived in view, out of the murk; whether the latest appearance is withdrawing, or withdrew. */
  let arrivedInView = false;
  let withdrawing = false;
  let withdrew = false;
  let sighted = false;
  let unseenFor = 0;
  let moved = 0;
  let trigger: "fifth" | "ladder" | "time" | null = null;
  let lullFor = 0;
  let turnedAway = false;
  let nextTry = 0;
  /** When the placing of the next appearance began to fail: past a few seconds, the wider tolerance. */
  let failingSince: number | null = null;
  let forced = false;
  /** When the latest appearance came. */
  let cameAt = 0;
  /** Off the stage with an appearance owed: the next, with its beat, or the same one again, unseen and without one. */
  let owed: "next" | "again" | null = null;
  /** How far off the latest appearance seen stood when it was last seen: each later one stands nearer. */
  let lastSeen = Infinity;
  /** What the next stands nearer than: `lastSeen`, or after a withdrawal, the withdrawn one's distance as it arrived (`arrivedFrom`). */
  let nearerThan = Infinity;
  /** How far from the player the creature on the stage stood as it was placed. */
  let arrivedFrom = Infinity;
  /** Where it last stood, on the stage or since gone from it. */
  let lastSpot: { x: number; z: number } | null = null;
  /** How far behind the creature its glow stands, metres (null until it is first placed for an appearance). */
  let cardBehind: number | null = null;
  /** The lookout the creature on the stage was placed for. */
  let seenFrom: SeenFrom | null = null;
  /**
   * The hold for that lookout, while the appearance is not yet seen (null where there is none, or it has ended): its place, and, once the
   * player has been within `holdNear` of it, the time the hold ends.
   */
  let hold: { x: number; z: number; until: number | null } | null = null;
  let lastX = NaN;
  let lastZ = NaN;
  let velX = 0;
  let velZ = 0;
  /** This frame's movement, unsmoothed (none for a put). */
  let nowX = 0;
  let nowZ = 0;
  let px = 0;
  let pz = 0;
  let yaw = 0;
  const way = { x: 0, z: 1, moving: false };

  /**
   * The way ahead: the way the player moves (smoothed), or faces when standing; and the facing where the smoothed way and the facing are
   * more than a quarter turn apart while this frame's movement goes the way they face (turned round, the smoothing still lags behind
   * them). One who walks on looking back over the shoulder is still ahead by the way they walk.
   */
  const ahead = (): Readonly<typeof way> => {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const s = Math.hypot(velX, velZ);
    const reversed = velX * fx + velZ * fz < 0 && Math.hypot(nowX, nowZ) >= tuning.moving && nowX * fx + nowZ * fz > 0;
    way.moving = s >= tuning.moving && !reversed;
    way.x = way.moving ? velX / s : fx;
    way.z = way.moving ? velZ / s : fz;
    return way;
  };

  /**
   * The distances rung `r` is placed between: its tolerance each side (the last rung's upward only), never under `nearest` or near its
   * floor, and nearer than the last sighting.
   */
  const band = (r: number, wide: boolean): readonly [number, number] => {
    const want = tuning.ladder[r] as number;
    const tol = wide ? tuning.wideTolerance : tuning.tolerance;
    const low = r === last ? want : Math.max(want * (1 - tol), floorOf(r) + 2 * KEEP_MARGIN);
    const high = Math.min(wide ? widestOf(r) : want * (1 + tol), nearerThan - 2 * KEEP_MARGIN);
    return [low, high];
  };

  /** The furthest rung `r` stands at its widest: its rung and the wide tolerance, the last rung's `lastWidest`. */
  const widestOf = (r: number): number => {
    const want = tuning.ladder[r] as number;
    return r === last ? Math.min(want * (1 + tuning.wideTolerance), Math.max(want * (1 + tuning.tolerance), tuning.lastWidest)) : want * (1 + tuning.wideTolerance);
  };

  /** Whether rung `r` is a far one, which may arrive in view and withdraws when walked at to its `withdrawWithin`. */
  const far = (r: number): boolean => r < tuning.farRungs && r < last;
  /** The distance within which a far appearance withdraws, never under `nearest` (0 where it does not). */
  const withdrawAt = (r: number): number => (tuning.withdraw && far(r) ? Math.max(tuning.nearest, tuning.withdrawWithin[r] ?? 0) : 0);

  /** The nearest an appearance at rung `r` not yet seen is let stand: for a far rung that withdraws, no nearer than where it withdraws. */
  const floorOf = (r: number): number => Math.max(tuning.nearest, (tuning.ladder[r] as number) * (1 - tuning.wideTolerance), withdrawAt(r));

  /**
   * Whether the appearance not yet seen, standing `cos` off the way `w`, is held for its lookout: while it stands within `sideCone` of the
   * way, both while the player moves toward the lookout (it lies ahead) and for `holdAfter` after they were within `holdNear` of it, walking
   * or standing there (so one who stops at a crossing and turns to look down its side street finds it). Walking, the grace counts from the
   * last moment within `holdNear`; standing, from the first. Once ended (a player who stops short of the lookout is not coming), it stays
   * ended.
   */
  const holding = (cos: number, w: Readonly<typeof way>): boolean => {
    if (hold === null) return false;
    const lx = hold.x - px;
    const lz = hold.z - pz;
    if (cos >= Math.cos(tuning.sideCone * DEG)) {
      if (Math.hypot(lx, lz) < tuning.holdNear && (w.moving || hold.until === null)) hold.until = played + tuning.holdAfter;
      if (hold.until !== null ? played < hold.until : w.moving && lx * w.x + lz * w.z > 0) return true;
    }
    hold = null;
    return false;
  };

  /**
   * Where an appearance not yet seen stands against its band: "out" where it may not be seen (nearer than its floor, or no nearer than
   * the last sighting) or stand (behind: past `sideCone` off the way); while held for its lookout, "in"; else "off" past the frame's half
   * width (`frameHalf`: a straight walk cannot bring it into the frame), to be moved or to leave the stage until it can be placed again;
   * "astray" past its rung's widest, to be moved but left standing if nothing is free; else "in".
   */
  const where = (c: Placed, d: number): "in" | "astray" | "off" | "out" => {
    if (d < floorOf(rung) + KEEP_MARGIN || d > nearerThan - KEEP_MARGIN) return "out";
    const w = ahead();
    const cos = ((c.x - px) * w.x + (c.z - pz) * w.z) / d;
    if (holding(cos, w)) return "in";
    if (cos < Math.cos(tuning.sideCone * DEG)) return "out";
    if (cos < Math.cos(tuning.frameHalf * DEG)) return "off";
    return d > widestOf(rung) ? "astray" : "in";
  };

  /** A view whose frame is everywhere, at a lookout's eye: whether the buildings alone hide a figure from there. */
  const everywhere = { eye: { x: 0, y: 0, z: 0 }, inFrame: (): boolean => true };
  const showsFrom = (sees: Pick<DirectorTown, "blocked">, ex: number, ey: number, ez: number, x: number, y: number, z: number, range: number): boolean => {
    everywhere.eye.x = ex;
    everywhere.eye.y = ey;
    everywhere.eye.z = ez;
    return figureShows(sees, everywhere, x, y, z, false, range);
  };

  /** The best free spot for rung `r` and the lookout that will show it (the player's own place for one out of the murk), or null: see the header. */
  const choose = (r: number, view: DirectorView, wide: boolean, wider = false): { placed: Placed; look: SeenFrom; inView: boolean } | null => {
    const want = tuning.ladder[r] as number;
    // The rung's band, from the lookout; from the player, only the floor and the last sighting bound it.
    const [low, high] = band(r, wide);
    if (!(high > low)) return null;
    const nearest = floorOf(r) + 2 * KEEP_MARGIN;
    const furthest = nearerThan - 2 * KEEP_MARGIN;
    const w = ahead();
    const wx = w.x;
    const wz = w.z;
    const cone = wider ? tuning.wideCone : tuning.cone;
    const cosCone = Math.cos(cone * DEG);
    const cosAhead = Math.cos(tuning.cone * DEG);
    const cosLook = Math.cos(tuning.lookCone * DEG);
    const cosSide = Math.cos(tuning.sideCone * DEG);
    // The lookouts: the player's own place (a look ahead from here), then those ahead along the way.
    const e = view.eye;
    const looks: (Lookout & { y: number })[] = [{ x: e.x, y: e.y, z: e.z, dx: wx, dz: wz, along: 0, crossing: false }];
    const reach = w.moving ? Math.min(tuning.lookReach, Math.hypot(velX, velZ) * Math.min(tuning.revealWithin, tuning.capAt - played)) : 0;
    const cosFrame = Math.cos(tuning.frameHalf * DEG);
    if (reach > 0) for (const l of town.lookoutsAhead(px, pz, wx, wz, reach)) looks.push({ ...l, y: town.groundAt(l.x, l.z) + tuning.eye });
    // Home, where it lies in the cone: the line to it is favoured, so its light stands behind the creature.
    let hx = 0;
    let hz = 0;
    let homeIn = false;
    if (home !== null) {
      const l = Math.hypot(home.x - px, home.z - pz);
      if (l > 1e-6) {
        hx = (home.x - px) / l;
        hz = (home.z - pz) / l;
        homeIn = hx * wx + hz * wz >= cosCone;
      }
    }
    const s = town.spots;
    /** The spots a lookout could make something of, before any sight is tested: ahead of one, and down a crossing's side street. */
    const forward: Candidate[] = [];
    const sides: Candidate[] = [];
    for (let i = 0; i < s.count; i++) {
      const sx = s.x[i] as number;
      const sz = s.z[i] as number;
      const dx = sx - px;
      const dz = sz - pz;
      const d = Math.hypot(dx, dz);
      if (d < nearest || d > furthest) continue;
      if (lastSpot !== null && Math.hypot(sx - lastSpot.x, sz - lastSpot.z) < SPOT_APART) continue;
      const cos = (dx * wx + dz * wz) / d;
      if (cos < cosCone) continue;
      // The best a lookout could make of it at the rung: one it lies ahead of, or a crossing it lies down a side street of.
      let fit = Infinity;
      let sideFit = Infinity;
      for (const l of looks) {
        const dl = Math.hypot(sx - l.x, sz - l.z);
        if (dl < low || dl > high || dl > tuning.seenRange) continue;
        const c = ((sx - l.x) * l.dx + (sz - l.z) * l.dz) / dl;
        if (c >= cosLook) fit = Math.min(fit, Math.abs(dl - want) / want);
        else if (l.crossing && c >= cosSide) sideFit = Math.min(sideFit, Math.abs(dl - want) / want);
      }
      if (fit === Infinity && sideFit === Infinity) continue;
      let score = (0.5 * Math.acos(Math.min(1, cos))) / DEG / cone - (s.junction[i] === 1 ? 0.15 : 0);
      if (homeIn) score += (tuning.homePull * Math.acos(Math.min(1, (dx * hx + dz * hz) / d))) / DEG / cone;
      if (r === last && Math.abs(dx * wz - dz * wx) < tuning.offLineBy) score += tuning.offLine;
      if (fit < Infinity) forward.push({ i, cos, score, key: score + fit });
      if (sideFit < Infinity) sides.push({ i, cos, score, key: score + sideFit });
    }
    const order = (a: Candidate, b: Candidate): number => a.key - b.key || a.i - b.i;
    forward.sort(order);
    sides.sort(order);
    // The lines of sight this placing tests, counted against `sights`.
    let spent = 0;
    const sees: Pick<DirectorTown, "blocked"> = {
      blocked: (ex, ey, ez, qx, qy, qz) => {
        spent++;
        return town.blocked(ex, ey, ez, qx, qy, qz);
      },
    };
    // Out of the murk: a far rung, in view ahead at the rung from the player, on a clear line from the eye (with half the lines of sight).
    if (far(r)) {
      const cosMurk = Math.cos(tuning.murkCone * DEG);
      // Aimed so that it stands at its rung when first seen: a player walking on closes on it while it fades to half.
      const aim = want + (w.moving ? Math.hypot(velX, velZ) * tuning.fadeIn * SIGHTED_FADE : 0);
      // Never so near its withdrawal that one sprinting at it could make it withdraw before it is half faded in, and so seen: its
      // withdrawal distance, what a sprint covers in the fade to half, and a margin (72, 57 and 52 m with the present numbers).
      const murkNearest = withdrawAt(r) > 0 ? withdrawAt(r) + Math.max(SPRINT_SPEED, Math.hypot(velX, velZ)) * tuning.fadeIn * SIGHTED_FADE + MURK_MARGIN : 0;
      const murk: Candidate[] = [];
      for (let i = 0; i < s.count; i++) {
        const sx = s.x[i] as number;
        const sz = s.z[i] as number;
        const dx = sx - px;
        const dz = sz - pz;
        const d = Math.hypot(dx, dz);
        if (d < Math.max(low, nearest, murkNearest) || d > Math.min(high, furthest) || d > tuning.seenRange) continue;
        if (lastSpot !== null && Math.hypot(sx - lastSpot.x, sz - lastSpot.z) < SPOT_APART) continue;
        const cos = (dx * wx + dz * wz) / d;
        if (cos < cosMurk) continue;
        let score = (0.5 * Math.acos(Math.min(1, cos))) / DEG / tuning.murkCone - (s.junction[i] === 1 ? 0.15 : 0);
        if (homeIn) score += (tuning.homePull * Math.acos(Math.min(1, (dx * hx + dz * hz) / d))) / DEG / tuning.murkCone;
        murk.push({ i, cos, score, key: score + Math.abs(d - aim) / want });
      }
      murk.sort(order);
      let tested = 0;
      for (const f of murk) {
        if (++tested > tuning.tests || spent >= tuning.sights / 2) break;
        const x = s.x[f.i] as number;
        const z = s.z[f.i] as number;
        const y = town.groundAt(x, z);
        // Its middle and its head on a clear line from the eye: a figure the rain can give up whole.
        if (sees.blocked(e.x, e.y, e.z, x, y + 5.5, z) || sees.blocked(e.x, e.y, e.z, x, y + 9.6, z)) continue;
        const d = Math.hypot(x - px, z - pz);
        return { placed: { x, y, z, yaw: Math.atan2(px - x, pz - z) }, look: { x: px, z: pz, along: 0, crossing: false, side: false, distance: d }, inView: true };
      }
    }
    const shows = (k: number, x: number, y: number, z: number): boolean => {
      const l = looks[k] as (typeof looks)[number];
      return showsFrom(sees, l.x, l.y, l.z, x, y, z, tuning.seenRange);
    };
    /** Where spot (`x`, `z`) lies from lookout `k`: its distance, and whether ahead of its way out, down a side street of it, or neither. */
    const from = (k: number, x: number, z: number): { dl: number; cone: "ahead" | "side" | null } => {
      const l = looks[k] as (typeof looks)[number];
      const dl = Math.hypot(x - l.x, z - l.z);
      if (dl > tuning.seenRange) return { dl, cone: null };
      const c = ((x - l.x) * l.dx + (z - l.z) * l.dz) / dl;
      return { dl, cone: c >= cosLook ? "ahead" : l.crossing && c >= cosSide ? "side" : null };
    };
    /**
     * One pass over the candidates of one rank, until `budget` lines of sight or `count` spots are spent: each out of sight as it arrives,
     * not hidden by the frame alone past the cone ahead, and shown first, from the lookout it is weighed for, at the rung.
     */
    const pass = (list: readonly Candidate[], bySide: boolean, budget: number, count: number): { placed: Placed; look: SeenFrom; inView: boolean } | null => {
      let best: { placed: Placed; look: SeenFrom; inView: boolean } | null = null;
      let bestScore = Infinity;
      let shown = 0;
      let tested = 0;
      for (const f of list) {
        if (++tested > count || spent >= budget) break;
        const x = s.x[f.i] as number;
        const z = s.z[f.i] as number;
        const y = town.groundAt(x, z);
        // The lookout it is weighed for: the first of its rank it lies at the rung from and shows from (tested first: it rules out most).
        let at = -1;
        for (let k = 0; k < looks.length && at < 0 && spent < budget; k++) {
          const p = from(k, x, z);
          if (p.cone === (bySide ? "side" : "ahead") && p.dl >= low && p.dl <= high && shows(k, x, y, z)) at = k;
        }
        if (at < 0) continue;
        // Out of sight as it arrives, however far (the fog is no hiding place for one the player walks toward).
        if (figureShows(sees, view, x, y, z, true, Infinity)) continue;
        // Hidden by the frame alone (no building hides it from the eye): taken only within the cone ahead, where a look ahead finds it.
        if (f.cos < cosAhead && showsFrom(sees, e.x, e.y, e.z, x, y, z, Infinity)) continue;
        // Shown first from there: from no lookout before it ahead (and, down a side street, from no crossing before it either), where
        // it would be found off its rung.
        let before = false;
        for (let k = 0; k < at && !before; k++) {
          const p = from(k, x, z);
          const l = looks[k] as (typeof looks)[number];
          // In the frame of a look ahead from there (its half width, wider than the lookout's own cone), or down a side street of it.
          const framed = p.dl <= tuning.seenRange && ((x - l.x) * l.dx + (z - l.z) * l.dz) / p.dl >= cosFrame;
          // Out of sight tests: not known to be shown first from there, so not taken.
          if (spent >= budget) before = true;
          else if (framed || (bySide && p.cone === "side")) before = shows(k, x, y, z);
        }
        if (before) continue;
        const l = looks[at] as (typeof looks)[number];
        const dl = Math.hypot(x - l.x, z - l.z);
        const score = f.score + Math.abs(dl - want) / want + (reach > 0 ? (tuning.soon * l.along) / reach : 0);
        if (score < bestScore) {
          bestScore = score;
          best = { placed: { x, y, z, yaw: Math.atan2(px - x, pz - z) }, look: { x: l.x, z: l.z, along: l.along, crossing: l.crossing, side: bySide, distance: dl }, inView: false };
        }
        if (++shown >= FROM_LOOKOUT) break;
      }
      return best;
    };
    // Ahead first, and only where none is, down a side street: each rank tests up to `tests` spots, and ahead has half the lines of sight
    // left while side streets wait for the rest.
    const both = forward.length > 0 && sides.length > 0;
    return pass(forward, false, both ? (spent + tuning.sights) / 2 : tuning.sights, tuning.tests) ?? pass(sides, true, tuning.sights, tuning.tests);
  };

  /** Stands the creature for rung `r` (tried no more often than `retry`, unless `now`); whether it was. */
  const place = (r: number, view: DirectorView, now = false): boolean => {
    if (!now && played < nextTry) return false;
    nextTry = played + tuning.retry;
    failingSince ??= played;
    const failing = played - failingSince;
    const chosen = choose(r, view, failing > 3, failing > tuning.wideAfter);
    if (chosen === null) return false;
    const c = chosen.placed;
    failingSince = null;
    stage.creature = c;
    arrivedFrom = Math.hypot(c.x - px, c.z - pz);
    // Out of the murk it fades in from nothing; out of sight it stands at full.
    stage.fade = chosen.inView ? 0 : 1;
    arrivedInView = chosen.inView;
    withdrawing = false;
    withdrew = false;
    stage.card = { x: c.x, y: c.y, z: c.z, yaw: 0, alpha: 0, scale: 1, light: 1 };
    cardBehind = null;
    rung = r;
    sighted = false;
    unseenFor = 0;
    owed = null;
    lastSpot = { x: c.x, z: c.z };
    seenFrom = chosen.look;
    // Held for a lookout ahead; one a look from where the player stands shows has no need of it.
    hold = chosen.look.along > 0 ? { x: chosen.look.x, z: chosen.look.z, until: null } : null;
    return true;
  };

  const appear = (r: number, view: DirectorView): boolean => {
    if (!place(r, view)) return false;
    cameAt = played;
    const c = stage.creature as Placed;
    beats.push({ kind: "appearance", n: r + 1, x: c.x, y: c.y, z: c.z, distance: Math.hypot(c.x - px, c.z - pz) });
    if (r === last) {
      phase = "armed";
      trigger = "fifth";
    }
    return true;
  };

  /** The creature and its glow leave the stage at once; `owe`: what is owed, the next appearance or the same one again. */
  const leave = (owe: "next" | "again" | null): void => {
    const c = stage.creature;
    if (c !== null) lastSpot = { x: c.x, z: c.z };
    stage.creature = null;
    stage.card = null;
    stage.fade = 1;
    owed = owe;
  };

  /**
   * The creature on the stage and unseen: lost (seen, then unseen for `loseAfter`), it leaves; not yet seen, walked up on to its floor (at
   * once) or out of where it may stand (after `loseAfter`), it is moved, or leaves until it can be. `lose`: whether losing it ends it here
   * (the stalk; in the trigger's wait, losing it brings the lull instead).
   */
  const tend = (view: DirectorView, force: boolean, lose: boolean): void => {
    const c = stage.creature;
    // Never moved while it shows, however faint; one withdrawing fades out where it stands.
    if (c === null || shows || withdrawing) return;
    if (lose && (force || (sighted && unseenFor >= tuning.loseAfter))) {
      leave("next");
      return;
    }
    if (sighted) return;
    const at = where(c, Math.hypot(c.x - px, c.z - pz));
    if (at === "out") {
      if (place(rung, view, true)) moved++;
      else leave("again");
    } else if (at !== "in" && unseenFor >= tuning.loseAfter && played >= nextTry) {
      if (place(rung, view)) moved++;
      else if (at === "off") leave("again");
    }
  };

  /**
   * Off the stage with an appearance owed: the same one again, unseen, as soon as a spot is free; the next once `between` is up, at the
   * first rung that can still stand nearer than the last sighting (a player who walked up on one in sight has had the rungs between);
   * where not even the last can, the ladder is done, and the trigger is armed.
   */
  const owe = (view: DirectorView, force: boolean): void => {
    if (stage.creature !== null || owed === null) return;
    if (owed === "again") {
      if (place(rung, view)) moved++;
      return;
    }
    if (rung >= last) return;
    if (force) nextTry = 0;
    else if (played < cameAt + tuning.between) return;
    let next = rung + 1;
    while (next <= last && !open(next)) next++;
    if (next > last) {
      phase = "armed";
      trigger = "ladder";
      return;
    }
    appear(next, view);
  };

  /** Whether rung `r` has any distance left to stand at, at its widest, nearer than the last sighting. */
  const open = (r: number): boolean => {
    const [low, high] = band(r, true);
    return high > low;
  };

  const caught = (why: "turned" | "waited" | "near"): void => {
    phase = "caught";
    const c = stage.creature;
    const at = c ?? lastSpot;
    beats.push({ kind: "catch", why, x: at?.x ?? px, z: at?.z ?? pz });
    // Nearer than it is ever seen, or part faded in or out (the scene stops at the catch, so a fade would stand frozen): not drawn
    // through the strike.
    if (c !== null && (Math.hypot(c.x - px, c.z - pz) < tuning.nearest || stage.fade < 1)) leave(null);
  };

  const startLull = (): void => {
    phase = "lull";
    lullFor = 0;
    // It leaves as the lull begins (one in sight, at the hard cap, as soon as it is out of sight).
    if (!shows) leave(null);
    turnedAway = !toward();
    beats.push({ kind: "lull" });
  };

  /** Whether the player faces within `catchTurn` of where it stands, or last stood. */
  const toward = (): boolean => {
    const c = stage.creature ?? lastSpot;
    if (c === null) return false;
    const dx = c.x - px;
    const dz = c.z - pz;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return true;
    return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d >= Math.cos(tuning.catchTurn * DEG);
  };

  /** The glow on the line from the eye through the creature, facing the eye, fading in. */
  const placeCard = (dt: number): void => {
    const card = stage.card;
    if (stage.creature === null || card === null) return;
    cardBehind = placeGlow(town, stage, cardBehind, dt);
    // Out of the murk, the glow comes and goes with the figure; out of sight it fades in over `cardFade`, and out with a withdrawal.
    if (dt > 0) card.alpha = arrivedInView ? stage.fade : Math.min(1, card.alpha + dt / tuning.cardFade, stage.fade);
  };

  /** The figure's fade: in over `fadeIn` out of the murk; out over `fadeOut` as it withdraws, after which it leaves the stage, lost. */
  const fadeStep = (dt: number): void => {
    if (stage.creature === null || !(dt > 0)) return;
    if (withdrawing) {
      stage.fade = Math.max(0, stage.fade - dt / tuning.fadeOut);
      if (stage.fade <= 0) {
        // Walked at and withdrawn, it does not hold the ladder to where it was last seen: the next stands nearer than it stood as it came.
        nearerThan = arrivedFrom;
        leave(phase === "stalk" || phase === "armed" ? "next" : null);
      }
    } else if (stage.fade < 1) {
      stage.fade = Math.min(1, stage.fade + dt / tuning.fadeIn);
    }
  };

  return {
    stage,
    step(input) {
      beats.length = 0;
      const e = input.view.eye;
      stage.eye.x = e.x;
      stage.eye.y = e.y;
      stage.eye.z = e.z;
      const dt = input.dt;
      if (phase === "caught" || !input.playing || !(dt > 0)) {
        placeCard(0);
        return beats;
      }
      played += dt;
      px = input.x;
      pz = input.z;
      yaw = input.yaw;
      // The way the player moves: their displacement, smoothed over about half a second (a put, a teleport, is not a movement).
      if (Number.isFinite(lastX)) {
        const vx = (px - lastX) / dt;
        const vz = (pz - lastZ) / dt;
        nowX = 0;
        nowZ = 0;
        if (Math.hypot(vx, vz) < 20) {
          nowX = vx;
          nowZ = vz;
          const k = 1 - Math.exp(-dt / 0.5);
          velX += (vx - velX) * k;
          velZ += (vz - velZ) * k;
        }
      }
      lastX = px;
      lastZ = pz;

      const c = stage.creature;
      shows = c !== null && stage.fade > 0 && figureShows(town, input.view, c.x, c.y, c.z, false, tuning.seenRange);
      // Seen once in sight and at least half faded in (to within a rounding of the frames' fade).
      seen = shows && stage.fade >= SIGHTED_FADE - 1e-9;
      const distance = c === null ? Infinity : Math.hypot(c.x - px, c.z - pz);
      if (c !== null) {
        if (seen) {
          sighted = true;
          unseenFor = 0;
          lastSeen = distance;
          nearerThan = distance;
        } else if (shows) {
          // In sight but faint: not yet seen, and not lost.
          unseenFor = 0;
        } else {
          unseenFor += dt;
        }
      }
      // A forced beat stands until it comes (a move still waits for a spot out of sight).
      const force = forced;
      const view = input.view;

      if (c !== null && seen && distance < tuning.nearest && (phase === "stalk" || phase === "armed" || phase === "lull")) {
        caught("near");
      } else {
        // Walked at, a far appearance seen or in view withdraws into the murk where it stands once the player is within its `withdrawWithin`.
        if (c !== null && !withdrawing && (phase === "stalk" || phase === "armed") && (sighted || shows) && distance < withdrawAt(rung)) {
          withdrawing = true;
          withdrew = true;
        }
        // Never seen nearer than `nearest`: unseen and that near, in any phase, it leaves the stage (and comes back by the placing's rules).
        if (c !== null && !seen && distance < tuning.nearest + KEEP_MARGIN) leave(sighted ? "next" : "again");
        if (phase === "walk") {
          if (played >= tuning.omenAt || force) {
            phase = "omen";
            omenAt = played;
            const probe = choose(0, view, true);
            const w = ahead();
            beats.push({ kind: "omen", x: probe?.placed.x ?? px + w.x * 90, z: probe?.placed.z ?? pz + w.z * 90 });
          }
        } else if (phase === "omen") {
          if (played >= tuning.capAt) {
            phase = "armed";
            trigger = "time";
          } else if (played >= omenAt + tuning.firstAfterOmen || force) {
            if (force) nextTry = 0;
            if (appear(0, view) && phase === "omen") phase = "stalk";
          }
        } else if (phase === "stalk") {
          if (played >= tuning.capAt) {
            phase = "armed";
            trigger = "time";
          } else {
            tend(view, force, true);
            owe(view, force);
          }
        } else if (phase === "armed") {
          const now = stage.creature;
          if (force || played >= tuning.hardCapAt) {
            startLull();
          } else if (now === null) {
            // The fifth not yet seen and walked up on: stood again until the cap; any other way off the stage, the lull.
            if (owed === "again" && !sighted && played < tuning.capAt) {
              if (place(rung, view)) moved++;
            } else {
              startLull();
            }
          } else if (!seen && unseenFor >= tuning.lullAfterUnseen && (sighted || played >= tuning.capAt)) {
            startLull();
          } else {
            tend(view, false, false);
          }
        } else if (phase === "lull") {
          lullFor += dt;
          if (stage.creature !== null && !shows) leave(null);
          const facing = toward();
          if (!facing) turnedAway = true;
          if (force) caught("waited");
          else if (facing && turnedAway) caught("turned");
          else if (lullFor >= tuning.catchWait) caught("waited");
        }
      }
      fadeStep(dt);
      placeCard(dt);
      if (beats.length > 0) forced = false;
      return beats;
    },
    state() {
      const c = stage.creature;
      return {
        phase,
        played,
        appearances: rung + 1,
        rung: rung < 0 ? null : (tuning.ladder[rung] as number),
        distance: c === null ? null : Math.hypot(c.x - px, c.z - pz),
        seen,
        sighted,
        unseenFor,
        moved,
        trigger,
        lullFor,
        creature: c === null ? null : { ...c },
        card: stage.card?.alpha ?? 0,
        cardBehind: stage.card === null ? null : cardBehind,
        ahead: ahead().moving ? "moving" : "facing",
        lastSeen: Number.isFinite(lastSeen) ? lastSeen : null,
        nearerThan: Number.isFinite(nearerThan) ? nearerThan : null,
        due: c !== null || owed === null || phase === "lull" || phase === "caught" ? null : owed === "again" ? played : cameAt + tuning.between,
        lookout: c === null || seenFrom === null ? null : { ...seenFrom, held: hold !== null && !sighted },
        fade: c === null ? 0 : stage.fade,
        inView: rung >= 0 && arrivedInView,
        withdrew,
      };
    },
    force() {
      forced = true;
      switch (phase) {
        case "walk":
          return "The omen, now.";
        case "omen":
          return "The first appearance, as soon as a spot ahead is out of sight.";
        case "stalk":
          return rung + 1 < tuning.ladder.length ? `Appearance ${rung + 2}, as soon as it is out of sight.` : "The lull.";
        case "armed":
          return "The lull, now.";
        case "lull":
          return "The catch, now.";
        default:
          forced = false;
          return "It has caught them already.";
      }
    },
  };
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

/** The director's state in one line, as `coldstate` shows it: the phase, the time played, the appearances, where it stands and how it is seen. */
export function stateLine(s: DirectorState | null): string {
  if (s === null) return "The opening has not begun: no player yet.";
  const parts = [`${s.phase} at ${s.played.toFixed(1)} s`, `${s.appearances}/5 appearances`];
  if (s.distance !== null) {
    parts.push(`${Math.round(s.distance)} m off (rung ${s.rung} m)`, s.seen ? "seen" : `unseen ${s.unseenFor.toFixed(1)} s${s.sighted ? "" : ", not yet sighted"}`);
    if (s.withdrew) parts.push(`withdrawing, ${Math.round(s.fade * 100)} %`);
    else if (s.fade < 1) parts.push(`fading in, ${Math.round(s.fade * 100)} %`);
  }
  else if (s.appearances > 0 && s.phase !== "caught") parts.push(s.due === null ? "off the stage" : `off the stage, back from ${s.due.toFixed(1)} s`);
  if (s.trigger !== null) parts.push(`trigger: ${s.trigger}`);
  if (s.phase === "lull") parts.push(`lull ${s.lullFor.toFixed(1)} s`);
  parts.push(`ahead by ${s.ahead}`);
  return parts.join(", ");
}
