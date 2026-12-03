/**
 * The cold open's seven visits: when the creature comes, how near, where it stands and how it goes, as pure logic with no renderer. Each
 * visit comes at its time of played time (`VISITS`: the controls engaged and the player standing; nothing counts paused or under the
 * opening's cover), nearer than the one before, and is on the stage for its `seen`; the first two fade into the rain as they leave, the
 * rest are gone between two frames. The seventh is the last: it holds for its `seen`, and then comes the catch.
 *
 * **Where each stands** (`VISIT_PLACE`):
 * - **In plain sight** from the eye: no building between the eye and its head or its chest (the 2.5D skyline, `blocked`), within the
 *   director's `seenRange`. The view is turned to it, so the frame does not count, but under the calm choice, where nothing turns the
 *   view: there its head is in the frame as the eye has it.
 * - **Its distance** from the player within `tolerance` of the visit's, on one of the town's spots (`DirectorTown.spots`, as the director
 *   has them), and nearer than the visit before. Visits 1 to `aheadUntil` stand within `aheadCone` of the way the player faces; the rest
 *   anywhere, so the turn can be a surprise. Among the spots that fit, the nearest to the distance and then the most nearly ahead. Where
 *   no spot fits, a place off the spots within the tolerance, on open ground no lower than the sea (by the bearing nearest
 *   the facing). Each search tests at most `SIGHTS` lines of sight on the spots and as many off them, and is tried every `RETRY`.
 * - **Where nothing fits** within `searchFor` seconds of played time, the nearest distance that fits is used: any spot nearer than the
 *   visit before and farther than the next visit's distance, then such a place off the spots, the cone kept; past twice that, the cone and the calm frame too are let go,
 *   so a player who stands in a dead end or out over the docks still has every visit.
 * - **The last** stands at `lastOpen` metres (within the tolerance) on open ground: no building's footprint within `OPEN_CLEAR` of its
 *   own, on ground within `STEP` of the player's, ahead if it can be (the nearest bearing to the facing that fits, each way in turn). Under
 *   the calm choice, the nearest distance from `lastOpen` out at which its head is in the frame, still nearer than the visit before. Where
 *   nothing fits within `searchFor`, the rules are let go one at a time (the ground's height, then the margin, then the sight), and at the
 *   last it stands `lastOpen` ahead: it always happens.
 *
 * **The stage** is the director's (`Stage`, read by the renderer's part): the creature facing the eye; `fade` 1 while it is shown, falling
 * to 0 over `FADE_OUT` as a `fade` visit leaves, and gone at once at a `cut`; its glow placed as the director places it (`placeGlow`),
 * fading in over the director's `cardFade` and out with the figure.
 *
 * Deterministic: no random number and no clock, only the steps it is handed.
 */
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { DIRECTOR, emptyStage, placeGlow, type DirectorTown, type DirectorView, type Stage } from "./director.js";

/** One visit: when it comes (seconds of played time), how far off (metres), how long the view needs to turn to it, how long it is on the stage, and how it leaves. */
export type Visit = { readonly at: number; readonly distance: number; readonly turn: number; readonly seen: number; readonly leave: "fade" | "cut" };

const visit = (at: number, distance: number, turn: number, seen: number, leave: "fade" | "cut"): Visit => Object.freeze({ at, distance, turn, seen, leave });

/** The seven visits, in order. The last's `seen` is its hold, to the catch. */
export const VISITS: readonly Visit[] = Object.freeze([
  visit(20, 110, 1.2, 2.5, "fade"),
  visit(38, 80, 1.0, 2.2, "fade"),
  visit(53, 55, 0.9, 1.8, "cut"),
  visit(64, 35, 0.7, 1.4, "cut"),
  visit(72, 20, 0.6, 1.0, "cut"),
  visit(77, 12, 0.5, 0.8, "cut"),
  visit(80, 6, 0.4, 1.4, "cut"),
]);

/**
 * Where the visits stand: within `tolerance` of the distance (a share of it); visits 1 to `aheadUntil` within `aheadCone` degrees of the
 * facing; the search's span before the nearest distance that fits is used, seconds of play; and the last's distance, metres.
 */
export const VISIT_PLACE = Object.freeze({ tolerance: 0.15, aheadCone: 70, aheadUntil: 3, searchFor: 2, lastOpen: 6 });

/**
 * The figure's points that must be in plain sight, metres over its soles: its head and its chest, as the director's sight test has them
 * (`figureShows`). Its head stands `headForward` toward the eye of its feet (the neck is pushed forward). Its footprint's radius, half its
 * shoulders.
 */
export const VISIT_BODY = Object.freeze({ head: 9.6, chest: 7.8, headForward: 1.15, footprint: 0.7 });

/** How far past its footprint the last stands from every building, metres. */
const OPEN_CLEAR = 1;
/** How far the last's ground may stand over or under the player's, metres: not off the dock into the water, not down a bank. */
const STEP = 1.5;
/** How much nearer than the visit before each stands at the least, metres. */
const GAP = 0.5;
/** How often a search that found nothing is tried again, seconds of play. */
const RETRY = 0.25;
/** The most lines of sight one try tests. */
const SIGHTS = 512;
/** How much a spot is favoured for lying ahead: a score per half turn off the facing, against its share off the distance. */
const AHEAD_PULL = 0.1;
/** How long a `fade` visit needs to fade into the rain, seconds of play. */
const FADE_OUT = 1;
/** The last's ring: its bearings off the facing, each way in turn, and the step between its distances, degrees and metres. */
const RING_STEP = 5;
const RADIUS_STEP = 0.25;

const DEG = Math.PI / 180;

export type VisitBeat =
  | { readonly kind: "visit"; readonly n: number; readonly x: number; readonly y: number; readonly z: number; readonly head: { readonly x: number; readonly y: number; readonly z: number }; readonly distance: number }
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

/** Where the visits stand in their course: before a visit, looking for its place, one on the stage, one fading out, the last's hold, the catch. */
export type VisitsPhase = "wait" | "search" | "shown" | "fading" | "hold" | "caught";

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
  placedBy: PlacedBy | null;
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
 * How the visit on the stage was placed: on a spot that fits; off the spots within the tolerance; at the nearest distance that fits; with
 * the cone and the calm frame let go; or, the last, put ahead with nothing let to stop it.
 */
export type PlacedBy = "fit" | "off the spots" | "nearest" | "anywhere" | "forced";

/**
 * The visits on `town`, writing a stage of their own. `calm`: nothing turns the view, so each stands in the frame. `startAt`: the played
 * time the scene starts from (the visits before it count as past).
 */
export function createVisits(town: DirectorTown, opts: { calm?: boolean; startAt?: number } = {}): Visits {
  const calm = opts.calm === true;
  const stage = emptyStage();
  const beats: VisitBeat[] = [];
  const last = VISITS.length - 1;
  let played = opts.startAt ?? 0;
  /** The next visit to come (an index of `VISITS`), and the one on the stage (-1 with none). */
  let k = 0;
  while (k < VISITS.length && (VISITS[k] as Visit).at < played) k++;
  let on = -1;
  let phase: VisitsPhase = k > last ? "caught" : "wait";
  /** How far off the visit before stood as it came: each stands nearer. */
  let before = k > 0 ? (VISITS[k - 1] as Visit).distance : Infinity;
  let searchFrom = 0;
  let nextTry = 0;
  let shownAt = 0;
  let cardBehind: number | null = null;
  let forced = false;
  let px = 0;
  let pz = 0;
  let yaw = 0;
  let lines = 0;
  let placedBy: PlacedBy | null = null;

  const sight = (e: Point, x: number, y: number, z: number, up: number): boolean => {
    lines++;
    return !town.blocked(e.x, e.y, e.z, x, y + up, z);
  };

  /** Whether a figure standing at (`x`, `y`, `z`) is in plain sight from the eye: its head and its chest, within the director's range. */
  const plain = (e: Point, x: number, y: number, z: number): boolean =>
    Math.hypot(x - e.x, z - e.z) <= DIRECTOR.seenRange && sight(e, x, y, z, VISIT_BODY.head) && sight(e, x, y, z, VISIT_BODY.chest);

  /** Its head as it stands at (`x`, `y`, `z`) facing the eye. */
  const headOf = (e: Point, x: number, y: number, z: number): Point => {
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.hypot(dx, dz);
    const f = d > 1e-6 ? VISIT_BODY.headForward / d : 0;
    return { x: x + dx * f, y: y + VISIT_BODY.head, z: z + dz * f };
  };

  /** Degrees off the player's facing of the bearing to (`x`, `z`), `d` metres off. */
  const offFacing = (x: number, z: number, d: number): number => (d > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, ((x - px) * Math.sin(yaw) + (z - pz) * Math.cos(yaw)) / d))) / DEG : 0);

  /**
   * A spot for visit `n` between `lo` and `hi` metres from the player: within the cone where `cone`, its head in the frame where `framed`,
   * in plain sight; the nearest to its distance and then the most nearly ahead. Null where none is found within `SIGHTS` lines of sight.
   */
  const fromSpots = (n: number, view: DirectorView, lo: number, hi: number, cone: boolean, framed: boolean): Point | null => {
    if (!(hi > lo)) return null;
    const want = (VISITS[n] as Visit).distance;
    const s = town.spots;
    const found: { i: number; key: number }[] = [];
    for (let i = 0; i < s.count; i++) {
      const x = s.x[i] as number;
      const z = s.z[i] as number;
      const d = Math.hypot(x - px, z - pz);
      if (d < lo || d > hi) continue;
      const off = offFacing(x, z, d);
      if (cone && off > VISIT_PLACE.aheadCone) continue;
      found.push({ i, key: Math.abs(d - want) / want + (AHEAD_PULL * off) / 180 });
    }
    found.sort((a, b) => a.key - b.key || a.i - b.i);
    const e = view.eye;
    lines = 0;
    for (const f of found) {
      if (lines >= SIGHTS) break;
      const x = s.x[f.i] as number;
      const z = s.z[f.i] as number;
      const y = town.groundAt(x, z);
      if (framed) {
        const h = headOf(e, x, y, z);
        if (!view.inFrame(h.x, h.y, h.z, 0)) continue;
      }
      if (plain(e, x, y, z)) return { x, y, z };
    }
    return null;
  };

  /**
   * A place on a ring about the player: the bearings nearest the facing first, each way in turn, out to `cone` degrees, and at each the
   * distances in `radii` in order; on open ground (`clear` past its footprint, where the town can say) no lower than the sea, on ground within
   * `STEP` of the player's where `level`, in plain sight where `seen`, its head in the frame where `framed`.
   */
  const ring = (view: DirectorView, radii: readonly number[], clear: number | null, level: boolean, seen: boolean, framed = calm, cone = 180): Point | null => {
    const e = view.eye;
    const g0 = town.groundAt(px, pz);
    lines = 0;
    for (let a = 0; a <= cone; a += RING_STEP) {
      if (lines >= SIGHTS) break;
      for (const side of a === 0 || a === 180 ? [1] : [1, -1]) {
        const bearing = yaw + side * a * DEG;
        const ux = Math.sin(bearing);
        const uz = Math.cos(bearing);
        for (const r of radii) {
          const x = px + ux * r;
          const z = pz + uz * r;
          if (clear !== null && town.open !== undefined && !town.open(x, z, VISIT_BODY.footprint + clear)) continue;
          const y = town.groundAt(x, z);
          if (clear !== null && !(y >= SEA_LEVEL)) continue;
          if (level && Math.abs(y - g0) > STEP) continue;
          if (framed) {
            const h = headOf(e, x, y, z);
            if (!view.inFrame(h.x, h.y, h.z, 0)) continue;
          }
          if (seen && !plain(e, x, y, z)) continue;
          return { x, y, z };
        }
      }
    }
    return null;
  };

  /** The distances the last is tried at, in order: `lastOpen` and out each way within the tolerance; under the calm choice, out to the visit before. */
  const lastRadii = (): number[] => {
    const want = VISIT_PLACE.lastOpen;
    const lo = want * (1 - VISIT_PLACE.tolerance);
    const hi = Math.min(calm ? before - GAP : want * (1 + VISIT_PLACE.tolerance), before - GAP);
    const out: number[] = [];
    if (want <= hi) out.push(want);
    for (let s = RADIUS_STEP; want + s <= hi || want - s >= lo; s += RADIUS_STEP) {
      if (calm) {
        if (want + s <= hi) out.push(want + s);
        continue;
      }
      if (want - s >= lo) out.push(want - s);
      if (want + s <= hi) out.push(want + s);
    }
    return out;
  };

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

  /** Where visit `n` stands now and how it was found, or null where nothing fits yet (see the header). */
  const find = (n: number, view: DirectorView): { p: Point; by: PlacedBy } | null => {
    const looked = played - searchFrom;
    const relaxed = looked >= VISIT_PLACE.searchFor - 1e-9;
    const by = (p: Point | null, how: PlacedBy): { p: Point; by: PlacedBy } | null => (p === null ? null : { p, by: how });
    if (n === last) {
      const radii = lastRadii();
      const strict = by(ring(view, radii, OPEN_CLEAR, true, true), "fit");
      if (strict !== null || !relaxed) return strict;
      const x = px + Math.sin(yaw) * VISIT_PLACE.lastOpen;
      const z = pz + Math.cos(yaw) * VISIT_PLACE.lastOpen;
      return (
        by(ring(view, radii, OPEN_CLEAR, false, true), "nearest") ??
        by(ring(view, radii, 0, false, true), "nearest") ??
        by(ring(view, radii, null, false, false), "anywhere") ?? { p: { x, y: town.groundAt(x, z), z }, by: "forced" }
      );
    }
    const v = VISITS[n] as Visit;
    const cone = n < VISIT_PLACE.aheadUntil;
    const hi = before - GAP;
    const low = v.distance * (1 - VISIT_PLACE.tolerance);
    const high = Math.min(v.distance * (1 + VISIT_PLACE.tolerance), hi);
    const step = Math.max(RADIUS_STEP, v.distance / 40);
    const coneOf = cone ? VISIT_PLACE.aheadCone : 180;
    // On a spot that fits, else off the spots within the tolerance, on open ground.
    const strict = by(fromSpots(n, view, low, high, cone, calm), "fit") ?? by(ring(view, radiiAbout(v.distance, low, high, step), OPEN_CLEAR, false, true, calm, coneOf), "off the spots");
    if (strict !== null || !relaxed) return strict;
    // The nearest distance that fits, nearer than the visit before and farther than the next.
    const lo = (VISITS[n + 1] as Visit).distance + GAP;
    const top = Math.min(hi, v.distance * (1 + VISIT_PLACE.tolerance));
    const near =
      by(fromSpots(n, view, lo, top, cone, calm), "nearest") ??
      by(ring(view, radiiAbout(v.distance, lo, top, step), OPEN_CLEAR, false, true, calm, coneOf), "nearest");
    if (near !== null || looked < 2 * VISIT_PLACE.searchFor - 1e-9) return near;
    return by(fromSpots(n, view, lo, top, false, false), "anywhere") ?? by(ring(view, radiiAbout(v.distance, lo, top, step), 0, false, true, false), "anywhere");
  };

  /** The creature stood at `p` for visit `n`, facing the eye, with its glow to fade in. */
  const stand = (n: number, p: Point, view: DirectorView): void => {
    const e = view.eye;
    stage.creature = { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(e.x - p.x, e.z - p.z) };
    stage.fade = 1;
    stage.card = { x: p.x, y: p.y, z: p.z, yaw: 0, alpha: 0, scale: 1, light: 1 };
    cardBehind = null;
    on = n;
    shownAt = played;
    const distance = Math.hypot(p.x - px, p.z - pz);
    before = distance;
    const head = headOf(e, p.x, p.y, p.z);
    beats.push({ kind: "visit", n: n + 1, x: p.x, y: p.y, z: p.z, head, distance });
    if (n === last) {
      phase = "hold";
      beats.push({ kind: "hold", head });
    } else {
      phase = "shown";
    }
  };

  /** Off the stage, the creature and its glow. */
  const clear = (): void => {
    stage.creature = null;
    stage.card = null;
    stage.fade = 1;
    on = -1;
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
      if (phase === "hold") {
        if (force || played >= shownAt + (VISITS[last] as Visit).seen - 1e-9) {
          phase = "caught";
          beats.push({ kind: "catch", x: c?.x ?? px, z: c?.z ?? pz });
        }
      } else if (phase === "shown") {
        const v = VISITS[on] as Visit;
        if (force || played >= shownAt + v.seen - 1e-9) {
          // Brought on by `next()`, it is gone at once.
          beats.push({ kind: "leave", n: on + 1, how: force ? "cut" : v.leave });
          if (v.leave === "cut" || force) {
            clear();
            phase = "wait";
          } else {
            phase = "fading";
          }
        }
      } else if (phase === "fading") {
        stage.fade = Math.max(0, stage.fade - dt / FADE_OUT);
        if (force || stage.fade <= 0) {
          clear();
          phase = "wait";
        }
      }
      if (phase === "wait" && k <= last && (force || played >= (VISITS[k] as Visit).at - 1e-9)) {
        phase = "search";
        searchFrom = played;
        nextTry = played;
      }
      if (phase === "search" && played >= nextTry - 1e-9) {
        nextTry = played + RETRY;
        const found = find(k, input.view);
        if (found !== null) {
          placedBy = found.by;
          stand(k, found.p, input.view);
          k++;
        }
      }
      cardBehind = placeGlow(town, stage, cardBehind, dt);
      const card = stage.card;
      if (card !== null) card.alpha = Math.min(1, card.alpha + dt / DIRECTOR.cardFade, stage.fade);
      return beats;
    },
    state() {
      const c = stage.creature;
      return {
        phase,
        played,
        visits: k,
        on: on < 0 ? null : on + 1,
        distance: c === null ? null : Math.hypot(c.x - px, c.z - pz),
        fade: c === null ? 0 : stage.fade,
        searching: phase === "search" ? played - searchFrom : null,
        placedBy: c === null ? null : placedBy,
        calm,
      };
    },
    next() {
      if (phase === "caught") return;
      forced = true;
      // The next visit is due now: the timetable moves up to it.
      if (phase === "wait" || phase === "shown" || phase === "fading") {
        if (k <= last) played = Math.max(played, (VISITS[k] as Visit).at - 1e-6);
      }
    },
  };
}
