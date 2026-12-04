/**
 * The cold open's seven visits: when the creature comes, how near, where it stands and how it goes, as pure logic with no renderer. Each
 * visit comes at its time of played time (`VISITS`: the controls engaged and the player standing; nothing counts paused or under the
 * opening's cover), nearer than the one before. The seventh is the last: it holds for its `seen`, the old lull's length
 * (`DIRECTOR.catchWait`, under which the finale's build plays), and then comes the catch.
 *
 * **How each goes** (visits 1 to 6): on no timer. From its beat (its view's turn ended: the view is on its head then) it stays while its
 * figure is in the frame (any of it: its head, its chest, its pelvis or its feet, `inView`), and goes on the first frame all four are out
 * of it (a `leave` beat: `how` is its own, `fade` for the first two, `cut` after, which the scene's sound ticks for). The next comes at
 * its own time all the same: where the one before still stands, the next's beat comes (its turn begins) and the old figure is kept on the
 * stage until it leaves the frame; the new one is stood then where its own place is out of the frame, else at its own beat (never popped
 * in mid-turn). Where the old one is still in the frame at the new one's beat (at once under calm where the new one is in the frame, with
 * no turn), it goes then, with its own leaving, and the new one is stood. The stage holds one figure (`stage.figure` says which visit,
 * `stage.inView` whether it is in the frame).
 *
 * **Where each stands** (`VISIT_PLACE`), searched from the visit's time, step by step as the search ages (`VisitHow` records the step):
 * - **In plain sight** from the eye: no building between the eye and its head (where the view turns to, `headForward` toward the eye), its
 *   head over its feet or its chest (the 2.5D skyline, `blocked`), within the director's `seenRange`. The view is turned to it, so the
 *   frame does not count. Under the calm choice, which turns the view only where it must, each step wants its head in the frame as the
 *   eye has it, and only where none has it is the same step tried out of the frame: the view is then turned to it over `CALM_TURN` (2 s),
 *   and it is held, voiced and reacted to as any visit is.
 * - **`rule`**, to `searchFor` (2 s), the visit's own terms: within `tolerance` of the visit's distance and nearer than the visit before,
 *   on one of the town's spots (`DirectorTown.spots`) or off them on open ground (`OPEN_CLEAR` past its footprint, no lower than the sea);
 *   visits 1 to `aheadUntil` within `aheadCone` of the way the player faces, the rest at any bearing. The nearest to the distance first,
 *   then the most nearly ahead, a spot before a place off the spots alike.
 * - **`nearer`**, from 2 s: any distance nearer than the visit before (and no farther than the tolerance above its own), the cone kept,
 *   down to where the next visit can still stand within its tolerance nearer still (`floorOf`).
 * - **`anyBearing`**, from 4 s: visits 1 to 3 with the cone let go (the turn finds them).
 * - **`skipped`**: a visit 1 to 6 with no place `SKIP_AFTER` (6 s) past its time, in the frame or out of it, is not played; the next
 *   keeps its own time.
 * - **The last** is never skipped. `lastOpen`: 6 m (within the tolerance) on open ground, on ground within `STEP` of the player's, in
 *   sight, the bearing nearest the facing first; `lastNearest`: the same at the nearest distance to 6 m, `LAST_LEAST` (3 m) or more;
 *   `lastWalkable`: 6 m on the nearest walkable open ground at any bearing, in sight or not (and at the very last, 6 m ahead), in the first
 *   frame from `searchFor` (2 s) into its search that finds nothing (before that, the others weighed to their end are weighed again from
 *   their start, at the player's place then). Under the calm choice the first two want its head in the frame, and only where none has it
 *   are they tried out of the frame, the view then turned to it over `CALM_TURN` (2 s), as for visits 1 to 6, and the last held at least
 *   `CALM_HELD` (1 s) past the turn's end before the catch (and never less than its own `seen`, nor less than until her scream has
 *   sounded `SCREAM_HEARD` (1 s) after its spoken words end, `VOICE_DELAY` (0.15 s) after the turn); else it is held its own `seen`.
 * - **One attempt** tests at most `SIGHTS` (512) lines of sight and weighs at most `PLACES` (1,024) places, in a fixed order. For visits 1 to
 *   6, tried every `RETRY`, the next attempt goes on from where the last stopped while the player stands as they did. The last is tried
 *   every frame; its candidates are built and sorted once (laid about the player as they stand each frame), and its search goes on from
 *   where it stopped however the player moves.
 *
 * **The stage** is the director's (`Stage`, read by the renderer's part): the creature facing the eye, `fade` 1 while it is shown, gone at
 * once as it goes; its glow placed as the director places it (`placeGlow`), fading in over the director's `cardFade`, gone with the figure.
 *
 * Deterministic: no random number and no clock, only the steps it is handed.
 */
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { DIRECTOR, emptyStage, placeGlow, type DirectorTown, type DirectorView, type Stage } from "./director.js";

/**
 * One visit: when it comes (seconds of played time), how far off (metres), how long the view needs to turn to it, `seen` (the last's hold;
 * for visits 1 to 6, the least a player who keeps looking sees it, as they stay while in the frame), and how it leaves (`fade`: in
 * silence; `cut`: with a tick).
 */
export type Visit = { readonly at: number; readonly distance: number; readonly turn: number; readonly seen: number; readonly leave: "fade" | "cut" };

const visit = (at: number, distance: number, turn: number, seen: number, leave: "fade" | "cut"): Visit => Object.freeze({ at, distance, turn, seen, leave });

/** The seven visits, in order. The last's `seen` is its hold, to the catch: the old lull's length, as long as the finale's build runs before it. */
export const VISITS: readonly Visit[] = Object.freeze([
  visit(20, 110, 1.2, 2.5, "fade"),
  visit(38, 80, 1.0, 2.2, "fade"),
  visit(53, 55, 0.9, 1.8, "cut"),
  visit(64, 35, 0.7, 1.4, "cut"),
  visit(72, 20, 0.6, 1.0, "cut"),
  visit(77, 12, 0.5, 0.8, "cut"),
  visit(80, 6, 0.4, DIRECTOR.catchWait, "cut"),
]);

/**
 * Where the visits stand: within `tolerance` of the distance (a share of it); visits 1 to `aheadUntil` within `aheadCone` degrees of the
 * facing; the search's span before the nearest distance that fits is used, seconds of play; and the last's distance, metres.
 */
export const VISIT_PLACE = Object.freeze({ tolerance: 0.15, aheadCone: 70, aheadUntil: 3, searchFor: 2, lastOpen: 6 });

/**
 * The figure's points, metres over its soles: its head and its chest, which must be in plain sight, as the director's sight test has them
 * (`figureShows`); and with them its pelvis and its feet, any of the four in the frame keeping it in her view. Its head stands
 * `headForward` toward the eye of its feet (the neck is pushed forward). Its footprint's radius, half its shoulders.
 */
export const VISIT_BODY = Object.freeze({ head: 9.6, chest: 7.8, pelvis: 5.4, feet: 0.3, headForward: 1.15, footprint: 0.7 });

/** How far past its footprint the last stands from every building, metres. */
const OPEN_CLEAR = 1;
/** How far the last's ground may stand over or under the player's, metres: not off the dock into the water, not down a bank. */
const STEP = 1.5;
/** How much nearer than the visit before each stands at the least, metres. */
const GAP = 0.5;
/** How often a search for visits 1 to 6 that found nothing is tried again, seconds of play; the last's is tried every frame. */
const RETRY = 0.25;
/** The most lines of sight one attempt tests (the director's `sights`), the most one place needs, and the most places one weighs. */
const SIGHTS = 512;
const SIGHT_LINES = 3;
const PLACES = 1024;
/** The most places the last's walkable fallback weighs: the ring's bearings, twice. Kept out of the last's own attempt, so a frame weighs no more than `PLACES`. */
const WALKABLE_PLACES = 2 * (360 / 5);
/** Under the calm choice, how long a last placed out of the frame is held once its turn has ended, seconds of play. */
export const CALM_HELD = 1;
/** A visit 1 to 6 not placed this long past its time is skipped, seconds of play. */
const SKIP_AFTER = 6;
/** The last where 6 m has no place in sight: the nearest distance to 6 m from this out, these apart, metres. */
const LAST_LEAST = 3;
const LAST_STEP = 0.5;
/** How much a place off the spots weighs against a spot alike, as a share of the distance. */
const OFF_SPOTS = 0.05;
/** Under the calm choice, how long the view needs to turn to a visit that can only stand out of the frame, seconds. */
export const CALM_TURN = 2;
/** Under the calm choice, how long after the last's turn its voice can be late (her held breath and a frame), and how long of her scream must sound before the catch, seconds. */
export const VOICE_DELAY = 0.15;
export const SCREAM_HEARD = 1;
/** How much a spot is favoured for lying ahead: a score per half turn off the facing, against its share off the distance. */
const AHEAD_PULL = 0.1;
/** The rings off the spots: their bearings off the facing, each way in turn, and the least step between their distances, degrees and metres. */
const RING_STEP = 5;
const RADIUS_STEP = 0.25;

const DEG = Math.PI / 180;

export type VisitBeat =
  | {
      readonly kind: "visit";
      readonly n: number;
      readonly x: number;
      readonly y: number;
      readonly z: number;
      readonly head: { readonly x: number; readonly y: number; readonly z: number };
      readonly distance: number;
      /** How long the view needs to turn to it, seconds: the visit's own; under the calm choice none, but `CALM_TURN` for one out of the frame. */
      readonly turn: number;
    }
  | { readonly kind: "leave"; readonly n: number; readonly how: "fade" | "cut" }
  | { readonly kind: "hold"; readonly head: { readonly x: number; readonly y: number; readonly z: number } }
  | { readonly kind: "catch"; readonly x: number; readonly z: number };

export type VisitsInput = {
  readonly dt: number;
  /** Whether this frame is play: the controls engaged and the player standing. */
  readonly playing: boolean;
  readonly x: number;
  readonly z: number;
  /** The player's facing (0 is +z, a quarter turn +x). */
  readonly yaw: number;
  readonly view: DirectorView;
};

/** Where the visits stand in their course: before a visit, looking for its place, one on the stage (or turned to), the last's hold, the catch. */
export type VisitsPhase = "wait" | "search" | "shown" | "hold" | "caught";

/** The visits' state, as the console prints it. */
export type VisitsState = {
  phase: VisitsPhase;
  played: number;
  /** How many visits have come. */
  visits: number;
  /** The visit on the stage (1 to 7), or null. */
  on: number | null;
  /** How far off the creature on the stage stands, metres, or null. */
  distance: number | null;
  /** How far the figure on the stage has faded in, 0 to 1 (0 off the stage). */
  fade: number;
  /** How long the visit due has been looked for, seconds of play, or null with none being looked for. */
  searching: number | null;
  /** How the visit on the stage was placed, or null with none. */
  how: VisitHow | null;
  /** How each visit so far was placed or skipped, in order. */
  record: readonly VisitRecord[];
  calm: boolean;
};

export type Visits = {
  /** One frame: the beats it brings (the same array, refilled each step). */
  step(input: VisitsInput): readonly VisitBeat[];
  readonly stage: Stage;
  state(): VisitsState;
  /** The console's `coldnext`: the visit on the stage goes, and the next comes at once (or, in the hold, the catch). */
  next(): void;
};

type Point = { x: number; y: number; z: number };

/**
 * Which step of the search placed a visit (see the header): `rule`, the visit's own terms; `nearer`, any distance not farther than the visit before;
 * `anyBearing`, visits 1 to 3 with the cone let go; `skipped`, a visit 1 to 6 with no place by `SKIP_AFTER`; the last's `lastOpen` (6 m, in
 * sight), `lastNearest` (the nearest distance to 6 m in sight, 3 m or more) and `lastWalkable` (6 m on walkable open ground, in sight or not).
 */
export type VisitHow = "rule" | "nearer" | "anyBearing" | "skipped" | "lastOpen" | "lastNearest" | "lastWalkable";

/** One visit as it went: which (1 to 7), how, when (seconds of play), and how far off it stood (null for one skipped). */
export type VisitRecord = { readonly n: number; readonly how: VisitHow; readonly at: number; readonly distance: number | null };

/**
 * The visits on `town`, writing `stage` (emptied as they start; one of their own where none is given: the game's, which every renderer made
 * for it reads, `coldGame.ts`). `calm`: each stands in the frame where it can, with no turn, and the view is turned over `CALM_TURN` only
 * to one that cannot. `startAt`: the played time the scene starts
 * from (the visits before it count as past).
 */
export function createVisits(town: DirectorTown, opts: { calm?: boolean; startAt?: number; stage?: Stage; lastWords?: number } = {}): Visits {
  const calm = opts.calm === true;
  /** How long the last's spoken words run from its voice's start (s): under calm its hold keeps them and a second of her scream. */
  const lastWords = Math.max(0, opts.lastWords ?? 0);
  const stage = opts.stage ?? emptyStage();
  stage.creature = null;
  stage.card = null;
  stage.fade = 1;
  stage.figure = null;
  stage.inView = false;
  const beats: VisitBeat[] = [];
  const last = VISITS.length - 1;
  let played = opts.startAt ?? 0;
  /** The next visit to come (an index of `VISITS`), and the one on the stage (-1 with none). */
  let k = 0;
  while (k < VISITS.length && (VISITS[k] as Visit).at < played) k++;
  let on = -1;
  /** From when (played time) the figure on the stage may go: its beat, its view's turn ended. */
  let onFrom = 0;
  /** A visit placed and turned to while the one before still stands: stood once that one goes, or at its own beat. */
  let pending: { n: number; p: Point; beatAt: number } | null = null;
  let searching = false;
  let holding = false;
  let caught = k > last;
  const phaseNow = (): VisitsPhase => (caught ? "caught" : holding ? "hold" : searching ? "search" : on >= 0 || pending !== null ? "shown" : "wait");
  /** How far off the visit before stood as it came: each stands nearer. */
  let before = k > 0 ? (VISITS[k - 1] as Visit).distance : Infinity;
  let nextTry = 0;
  let shownAt = 0;
  let cardBehind: number | null = null;
  let forced = false;
  let px = 0;
  let pz = 0;
  let yaw = 0;

  /** Lines of sight tested in this attempt, against `SIGHTS`. */
  let lines = 0;
  /** How each visit was placed or skipped, in order. */
  const record: VisitRecord[] = [];
  /** Where the search for the visit due has got to: the attempt's terms it was made under, and the next candidate to test. */
  let cursor: { n: number; step: VisitHow; px: number; pz: number; yaw: number; before: number; index: number } | null = null;
  /** The last's candidates, built once as its search begins; and when the search for the visit due began, seconds of play. */
  let lastList: Candidate[] | null = null;
  let searchFrom = 0;
  /** How long the visit on the stage is held, seconds of play: the last's `seen`, or under the calm choice, out of the frame, the longest of that, its turn and `CALM_HELD`, and its turn, its words and `SCREAM_HEARD`. */
  let holdFor = 0;

  /** Its head as it stands at (`x`, `y`, `z`) facing the eye: where the view is turned to, and the point its sight is tested at. */
  const headOf = (e: Point, x: number, y: number, z: number): Point => {
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.hypot(dx, dz);
    const f = d > 1e-6 ? VISIT_BODY.headForward / d : 0;
    return { x: x + dx * f, y: y + VISIT_BODY.head, z: z + dz * f };
  };

  const clearLine = (e: Point, x: number, y: number, z: number): boolean => {
    lines++;
    return !town.blocked(e.x, e.y, e.z, x, y, z);
  };

  /**
   * Whether a figure standing at (`x`, `y`, `z`) is in plain sight from the eye, within the director's range: its head where the view turns
   * to, its head over its feet (the sight test's own point, `figureShows`) and its chest. At most `SIGHT_LINES` lines.
   */
  const plain = (e: Point, x: number, y: number, z: number): boolean => {
    if (Math.hypot(x - e.x, z - e.z) > DIRECTOR.seenRange) return false;
    const h = headOf(e, x, y, z);
    return clearLine(e, h.x, h.y, h.z) && clearLine(e, x, y + VISIT_BODY.head, z) && clearLine(e, x, y + VISIT_BODY.chest, z);
  };

  /** Degrees off the player's facing of the bearing to (`x`, `z`), `d` metres off. */
  const offFacing = (x: number, z: number, d: number): number => (d > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, ((x - px) * Math.sin(yaw) + (z - pz) * Math.cos(yaw)) / d))) / DEG : 0);

  /** The distances from `lo` to `hi` nearest `want` first, `step` apart. */
  const radiiAbout = (want: number, lo: number, hi: number, step: number): number[] => {
    const out: number[] = [];
    if (want >= lo && want <= hi) out.push(want);
    for (let s = step; want + s <= hi || want - s >= lo; s += step) {
      if (want - s >= lo && want - s <= hi) out.push(want - s);
      if (want + s <= hi && want + s >= lo) out.push(want + s);
    }
    return out;
  };

  /**
   * The places one step of the search weighs, in the order they are tested (`key`, then their making): a spot (`spot` its index) or a place
   * on a ring about the player off the spots (`r` metres along `bearing` from the facing), with how it would be recorded, whether its head must be in the
   * frame and whether it must be in plain sight.
   */
  type Candidate = { key: number; spot: number; r: number; bearing: number; how: VisitHow; framed: boolean; seen: boolean; level: boolean };

  /**
   * The spots between `lo` and `hi` metres off, within `cone` degrees of the facing, scored by their distance from `want` and then ahead,
   * after `base`.
   */
  const spotCandidates = (out: Candidate[], want: number, lo: number, hi: number, cone: number, how: VisitHow, framed: boolean, base: number): void => {
    const s = town.spots;
    for (let i = 0; i < s.count; i++) {
      const x = s.x[i] as number;
      const z = s.z[i] as number;
      const d = Math.hypot(x - px, z - pz);
      if (d < lo || d > hi) continue;
      const off = offFacing(x, z, d);
      if (off > cone) continue;
      out.push({ key: base + Math.abs(d - want) / want + (AHEAD_PULL * off) / 180, spot: i, r: d, bearing: 0, how, framed, seen: true, level: false });
    }
  };

  /**
   * Places on a ring about the player off the spots: at the distances `radii`, at bearings `RING_STEP` apart within `cone` of the facing.
   * `key` scores one from its distance and its bearing off the facing (degrees).
   */
  const ringCandidates = (out: Candidate[], radii: readonly number[], cone: number, key: (r: number, off: number) => number, how: VisitHow, framed: boolean, seen: boolean, level: boolean): void => {
    for (let a = 0; a <= cone && a <= 180; a += RING_STEP) {
      for (let side = 1; side >= -1; side -= 2) {
        if (side < 0 && (a === 0 || a === 180)) continue;
        for (const r of radii) out.push({ key: key(r, a), spot: -1, r, bearing: side * a * DEG, how, framed, seen, level });
      }
    }
  };

  /**
   * Tests the candidates in order from the cursor, within the attempt's `SIGHTS` lines and `PLACES` places: a spot or a ring place on open
   * ground (`OPEN_CLEAR` past its footprint, where the town can say) no lower than the sea, within `STEP` of the player's ground where
   * `level`; its head in the frame where `framed`; in plain sight where `seen`. The first that passes, or null (the cursor kept where it
   * stopped).
   */
  const weigh = (list: readonly Candidate[], view: DirectorView, from: number, places: number): { p: Point; c: Candidate } | null => {
    const e = view.eye;
    const g0 = town.groundAt(px, pz);
    let i = from;
    for (let weighed = 0; i < list.length && weighed < places && lines + SIGHT_LINES <= SIGHTS; i++, weighed++) {
      const c = list[i] as Candidate;
      let x: number;
      let z: number;
      if (c.spot >= 0) {
        x = town.spots.x[c.spot] as number;
        z = town.spots.z[c.spot] as number;
      } else {
        x = px + Math.sin(yaw + c.bearing) * c.r;
        z = pz + Math.cos(yaw + c.bearing) * c.r;
        if (town.open !== undefined && !town.open(x, z, VISIT_BODY.footprint + OPEN_CLEAR)) continue;
      }
      const y = town.groundAt(x, z);
      if (c.spot < 0 && !(y >= SEA_LEVEL)) continue;
      if (c.level && Math.abs(y - g0) > STEP) continue;
      if (c.framed) {
        const h = headOf(e, x, y, z);
        if (!view.inFrame(h.x, h.y, h.z, 0)) continue;
      }
      if (c.seen && !plain(e, x, y, z)) continue;
      if (cursor !== null) cursor.index = i + 1;
      return { p: { x, y, z }, c };
    }
    if (cursor !== null) cursor.index = i;
    return null;
  };

  /** The step of the search visit `n` is at, `age` seconds of play past its time (see the header); null for a visit 1 to 6 past `skipAfter`. */
  const stepOf = (n: number, age: number): VisitHow | null => {
    if (n === last) return "lastOpen";
    if (age < VISIT_PLACE.searchFor - 1e-9) return "rule";
    if (age < 2 * VISIT_PLACE.searchFor - 1e-9 || n >= VISIT_PLACE.aheadUntil) return age < SKIP_AFTER - 1e-9 ? "nearer" : null;
    return age < SKIP_AFTER - 1e-9 ? "anyBearing" : null;
  };

  /**
   * The nearest visit `n` (1 to 6) stands once its distance is let go: where the next visit can still stand within its tolerance nearer
   * than it (its distance less the tolerance, and `GAP`), and for visit 6, where the last can still stand at its 6 m.
   */
  const floorOf = (n: number): number => {
    const next = (VISITS[n + 1] as Visit).distance;
    return n + 1 === last ? VISIT_PLACE.lastOpen + GAP : next * (1 - VISIT_PLACE.tolerance) + GAP;
  };

  /** The candidates of step `step` for visit `n`, in the order they are tested. */
  const candidates = (n: number, step: VisitHow): Candidate[] => {
    const out: Candidate[] = [];
    const v = VISITS[n] as Visit;
    const want = v.distance;
    // Nearer than the visit before; the last no farther out than the visit before it would stand.
    const hi = Math.min(before, n === last ? (VISITS[last - 1] as Visit).distance : Infinity) - GAP;
    if (n === last) {
      // At 6 m (within the tolerance) at any bearing, ahead first; else the nearest distance to it from `LAST_LEAST` out, in sight. Under
      // the calm choice its head in the frame, and only where none is, the same out of the frame (the view is turned to it).
      const lo = want * (1 - VISIT_PLACE.tolerance);
      const atSix = radiiAbout(want, lo, Math.min(want * (1 + VISIT_PLACE.tolerance), hi), RADIUS_STEP);
      const nearest = radiiAbout(want, LAST_LEAST, hi, LAST_STEP).filter((r) => r < lo || r > want * (1 + VISIT_PLACE.tolerance));
      const byBearing = (base: number) => (r: number, off: number): number => base + off + Math.abs(r - want) / 1000;
      const byDistance = (base: number) => (r: number, off: number): number => base + Math.abs(r - want) * 1000 + off;
      for (const framed of calm ? [true, false] : [false]) {
        const base = framed || !calm ? 0 : 1e9;
        ringCandidates(out, atSix, 180, byBearing(base), "lastOpen", framed, true, true);
        ringCandidates(out, nearest, 180, byDistance(base + 1e8), "lastNearest", framed, true, true);
      }
      return out.sort((a, b) => a.key - b.key);
    }
    const coneOf = (keep: boolean): number => (keep && n < VISIT_PLACE.aheadUntil ? VISIT_PLACE.aheadCone : 180);
    const step2 = Math.max(RADIUS_STEP, want / 40);
    const scoreFrom = (base: number) => (r: number, off: number): number => base + Math.abs(r - want) / want + (AHEAD_PULL * off) / 180 + OFF_SPOTS;
    // Under the calm choice its head in the frame, and only where none is, the same out of the frame (the view is turned to it, as to
    // the last): at every step, so the visit comes as it would have and is not skipped for the frame alone.
    for (const framed of calm ? [true, false] : [false]) {
      const base = framed || !calm ? 0 : 1e9;
      if (step === "rule") {
        const low = want * (1 - VISIT_PLACE.tolerance);
        const high = Math.min(want * (1 + VISIT_PLACE.tolerance), hi);
        spotCandidates(out, want, low, high, coneOf(true), "rule", framed, base);
        ringCandidates(out, radiiAbout(want, low, high, step2), coneOf(true), scoreFrom(base), "rule", framed, true, false);
      } else {
        // Any distance not farther than the visit before (and none farther than the tolerance above it), the cone kept for "nearer" and
        // let go for "anyBearing".
        // Never so near that the next visit cannot stand within its own tolerance nearer still (the last at its 6 m).
        const floor = floorOf(n);
        const top = Math.min(hi, want * (1 + VISIT_PLACE.tolerance));
        const cone = coneOf(step === "nearer");
        spotCandidates(out, want, floor, top, cone, step, framed, base);
        ringCandidates(out, radiiAbout(want, floor, top, Math.max(RADIUS_STEP, want / 20)), cone, scoreFrom(base), step, framed, true, false);
      }
    }
    // Ties broken by the order they were made in (the sort is stable).
    return out.sort((a, b) => a.key - b.key);
  };

  /**
   * The last, where nothing in sight is free: 6 m off (or as near as the visit before allows, no nearer than `LAST_LEAST`) on the nearest
   * walkable open ground at any bearing, ahead first: its footprint clear of the buildings, no lower than the sea, within `STEP` of the
   * player's ground; then without the ground's height; and at the very last, 6 m ahead.
   */
  const walkable = (): Point => {
    const r = Math.min(VISIT_PLACE.lastOpen, Math.max(LAST_LEAST, before - GAP));
    const g0 = town.groundAt(px, pz);
    for (const level of [true, false]) {
      for (let a = 0; a <= 180; a += RING_STEP) {
        for (let side = 1; side >= -1; side -= 2) {
          if (side < 0 && (a === 0 || a === 180)) continue;
          const b = yaw + side * a * DEG;
          const x = px + Math.sin(b) * r;
          const z = pz + Math.cos(b) * r;
          if (town.open !== undefined && !town.open(x, z, VISIT_BODY.footprint)) continue;
          const y = town.groundAt(x, z);
          if (!(y >= SEA_LEVEL) || (level && Math.abs(y - g0) > STEP)) continue;
          return { x, y, z };
        }
      }
    }
    const x = px + Math.sin(yaw) * r;
    const z = pz + Math.cos(yaw) * r;
    return { x, y: town.groundAt(x, z), z };
  };

  /**
   * One attempt at visit `n`'s place, `age` seconds of play past its time: where it stands, how, and whether its head is in the frame where
   * the calm choice asks it; "skip" for a visit 1 to 6 past `SKIP_AFTER`; or null where nothing is found yet (the search goes on from where
   * it stopped, while the player stands as they did).
   */
  const attempt = (n: number, age: number, view: DirectorView): { p: Point; how: VisitHow; framed: boolean } | "skip" | null => {
    const step = stepOf(n, age);
    if (step === null) return "skip";
    lines = 0;
    if (n === last) {
      // The last's ring depends on nothing of the pose but where it is laid (its bearings are off the facing): built and sorted once, and its
      // cursor kept however the player moves or looks about.
      if (lastList === null) {
        lastList = candidates(n, step);
        cursor = { n, step, px, pz, yaw, before, index: 0 };
      }
      const c = cursor as NonNullable<typeof cursor>;
      const found = weigh(lastList, view, c.index, PLACES - WALKABLE_PLACES);
      if (found !== null) return { p: found.p, how: found.c.how, framed: found.c.framed };
      // Weighed to its end at the poses it was weighed at: weighed again from the start where the player is now.
      if (c.index >= lastList.length) c.index = 0;
      // From `searchFor` into its search, a frame that finds nothing places it on walkable ground.
      if (played - searchFrom >= VISIT_PLACE.searchFor - 1e-9) return { p: walkable(), how: "lastWalkable", framed: false };
      return null;
    }
    if (cursor === null || cursor.n !== n || cursor.step !== step || cursor.px !== px || cursor.pz !== pz || cursor.yaw !== yaw || cursor.before !== before) {
      cursor = { n, step, px, pz, yaw, before, index: 0 };
    }
    const list = candidates(n, step);
    const found = weigh(list, view, cursor.index, PLACES);
    if (found !== null) return { p: found.p, how: found.c.how, framed: found.c.framed };
    return null;
  };

  /** Visit `n`'s figure stood on the stage at `p`, facing the eye, with its glow to fade in, from its beat at `beatAt` on. */
  const show = (n: number, p: Point, beatAt: number, e: Point): void => {
    stage.creature = { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(e.x - p.x, e.z - p.z) };
    stage.fade = 1;
    stage.card = { x: p.x, y: p.y, z: p.z, yaw: 0, alpha: 0, scale: 1, light: 1 };
    stage.figure = n + 1;
    cardBehind = null;
    on = n;
    onFrom = beatAt;
  };

  /**
   * Visit `n` placed at `p`: its beat (the view's turn to it begins) and, for the last, its hold; stood on the stage now where the stage is
   * free, else once the one on it goes (`pending`). `how` it was placed, and whether in the calm frame.
   */
  const place = (n: number, p: Point, view: DirectorView, how: VisitHow, framed: boolean): void => {
    const e = view.eye;
    shownAt = played;
    const distance = Math.hypot(p.x - px, p.z - pz);
    before = distance;
    record.push({ n: n + 1, how, at: played, distance });
    const head = headOf(e, p.x, p.y, p.z);
    const turn = calm ? (framed ? 0 : CALM_TURN) : (VISITS[n] as Visit).turn;
    beats.push({ kind: "visit", n: n + 1, x: p.x, y: p.y, z: p.z, head, distance, turn });
    if (n === last) {
      holding = true;
      // Under calm, a last out of the frame holds past its 2 s turn (a second more), and until its words and a second of her scream are
      // over, never less than its own `seen`.
      holdFor = calm && !framed ? Math.max((VISITS[last] as Visit).seen, CALM_TURN + CALM_HELD, CALM_TURN + VOICE_DELAY + lastWords + SCREAM_HEARD) : (VISITS[last] as Visit).seen;
      beats.push({ kind: "hold", head });
    }
    if (stage.creature !== null && !(turn > 0) && on >= 0 && on !== last) {
      // No turn (calm, in the frame): its beat is now, so the one still standing goes now, with its own leaving.
      beats.push({ kind: "leave", n: on + 1, how: (VISITS[on] as Visit).leave });
      clear();
    }
    if (stage.creature === null) show(n, p, played + turn, e);
    else pending = { n, p, beatAt: played + turn };
  };

  /** Off the stage, the creature and its glow. */
  const clear = (): void => {
    stage.creature = null;
    stage.card = null;
    stage.fade = 1;
    stage.figure = null;
    stage.inView = false;
    on = -1;
  };

  /**
   * Whether a figure standing at `p` would be in the frame, any of it: its head (as the view turns to it), its chest, its pelvis or its
   * feet, so one looked at low, its body and its pool in the picture, is in it.
   */
  const placeInView = (p: Point, view: DirectorView): boolean => {
    const h = headOf(view.eye, p.x, p.y, p.z);
    return (
      view.inFrame(h.x, h.y, h.z, 0) ||
      view.inFrame(p.x, p.y + VISIT_BODY.chest, p.z, 0) ||
      view.inFrame(p.x, p.y + VISIT_BODY.pelvis, p.z, 0) ||
      view.inFrame(p.x, p.y + VISIT_BODY.feet, p.z, 0)
    );
  };
  /** Whether the figure on the stage is in the frame. */
  const inView = (view: DirectorView): boolean => stage.creature !== null && placeInView(stage.creature, view);

  return {
    stage,
    step(input) {
      beats.length = 0;
      const e = input.view.eye;
      stage.eye.x = e.x;
      stage.eye.y = e.y;
      stage.eye.z = e.z;
      const dt = input.dt;
      if (caught || !input.playing || !(dt > 0)) {
        cardBehind = placeGlow(town, stage, cardBehind, 0);
        return beats;
      }
      played += dt;
      px = input.x;
      pz = input.z;
      yaw = input.yaw;
      const force = forced;
      forced = false;
      const c = stage.creature;
      if (c !== null) c.yaw = Math.atan2(e.x - c.x, e.z - c.z);
      if (holding && (force || played >= shownAt + holdFor - 1e-9)) {
        holding = false;
        caught = true;
        beats.push({ kind: "catch", x: c?.x ?? px, z: c?.z ?? pz });
      }
      // The figure on the stage (not the last, which stays into the catch) goes once out of the frame, from its beat on; brought on by
      // `next()`, it is gone at once.
      if (!caught && on >= 0 && on !== last && (force || (played >= onFrom - 1e-9 && !inView(input.view)))) {
        beats.push({ kind: "leave", n: on + 1, how: force ? "cut" : (VISITS[on] as Visit).leave });
        clear();
      }
      // One turned to while the one before still stood: stood once that one has gone where its own place is out of the frame (never popped
      // in), else at its own beat; where the one before is still in the frame at that beat, it goes then, with its own leaving.
      if (!caught && pending !== null && (force || played >= pending.beatAt - 1e-9 || (stage.creature === null && !placeInView(pending.p, input.view)))) {
        if (on >= 0) {
          beats.push({ kind: "leave", n: on + 1, how: force ? "cut" : (VISITS[on] as Visit).leave });
          clear();
        }
        show(pending.n, pending.p, pending.beatAt, e);
        pending = null;
      }
      // A visit is searched for from its time on, whatever stands on the stage (none while one is still turned to); a skipped one goes on
      // to the next, whose time is its own.
      for (let guard = 0; guard <= last && !caught && !searching && !holding && pending === null && k <= last && (force || played >= (VISITS[k] as Visit).at - 1e-9); guard++) {
        searching = true;
        nextTry = played;
        cursor = null;
        lastList = null;
        searchFrom = played;
        if (played - (VISITS[k] as Visit).at < SKIP_AFTER - 1e-9 || k === last || force) break;
        record.push({ n: k + 1, how: "skipped", at: played, distance: null });
        k++;
        searching = false;
      }
      if (searching && played >= nextTry - 1e-9) {
        nextTry = played + (k === last ? 0 : RETRY);
        const age = force ? 0 : played - (VISITS[k] as Visit).at;
        const found = attempt(k, age, input.view);
        if (found === "skip") {
          record.push({ n: k + 1, how: "skipped", at: played, distance: null });
          k++;
          searching = false;
        } else if (found !== null) {
          searching = false;
          place(k, found.p, input.view, found.how, found.framed);
          k++;
        }
      }
      stage.inView = inView(input.view);
      cardBehind = placeGlow(town, stage, cardBehind, dt);
      const card = stage.card;
      if (card !== null) card.alpha = Math.min(1, card.alpha + dt / DIRECTOR.cardFade, stage.fade);
      return beats;
    },
    state() {
      const c = stage.creature;
      return {
        phase: phaseNow(),
        played,
        visits: k,
        on: on < 0 ? null : on + 1,
        distance: c === null ? null : Math.hypot(c.x - px, c.z - pz),
        fade: c === null ? 0 : stage.fade,
        searching: searching && k <= last ? played - (VISITS[k] as Visit).at : null,
        how: c === null ? null : (record[record.length - 1]?.how ?? null),
        record: record.map((r) => ({ ...r })),
        calm,
      };
    },
    next() {
      if (caught) return;
      forced = true;
      // The next visit is due now: the timetable moves up to it.
      if (!searching && !holding && k <= last) played = Math.max(played, (VISITS[k] as Visit).at - 1e-6);
    },
  };
}
