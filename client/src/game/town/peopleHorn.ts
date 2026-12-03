/**
 * What the town's people do when a car's horn sounds: the screen's own, as the other reactions are (`peopleReact.ts`, `peopleDazzle.ts`), and each
 * player sees their own. Pure arithmetic over records; it reads the cars as they are drawn (`CarPose.horn`) and the people as they are drawn, and
 * moves them through the reaction's own records (a turn, a move off their schedule) and the temper's (anger). Only people outside in the street
 * are moved: not one who is seated or in a room, and the town's part gives it no cars while the local player is in a room.
 *
 * - **Heard.** Everyone within `HORN_HEARD` metres of a car that sounds its horn, and within `HORN_LEVEL` of its level, stops and looks at it for as
 *   long as it sounds and `HORN_LOOK` seconds after. One who stands turns to face it; one who walks is held where they are, as the dazzle holds one
 *   (`m.ox`, `m.oz` kept so that the schedule's walk goes on under them, and the walkers' clocks stopped: `hornHolds`), faces it, and walks home to
 *   their path afterwards. A car that is parked and honks counts as one that moves.
 * - **In front and close.** One within `HORN_NEAR` metres of the car's nose, ahead of it, inside the cone `HORN_CONE` about its heading, puts a hand
 *   to their ear (`coverOf`: the weight of a second clip mixed into theirs, which `peopleParts.ts` reads, easing in over `HORN_COVER_IN` and out
 *   over `HORN_COVER_OUT`, kept up for `HORN_COVER_AFTER` seconds after the horn stops) and, is angry at the player, from the moment they are there and not only
 *   at the horn's start (one who steps into the cone while it sounds, or is brought into it by a car creeping forward, is angered then), with a word
 *   from `HONKED` (`peopleTemper.ts`'s `anger`), not again within `HORN_AGAIN` seconds and not while they are angry already, so that one blast held
 *   on a person angers them once. Those they are with, in the cone or not, are angered too, as the temper angers the companions of one it has
 *   provoked (`angerOthers`: they say what the temper has them say, not a word from `HONKED`, and a companion who is diving, down, scared or in the
 *   water is left as `anger` leaves them).
 * - **Left alone.** One who is diving, falling, moved by another reaction, running, scared or in the water is not touched, and one who is angry
 *   from something else is not made angry again. Nothing here sets a dive, a hop or a jump, so nothing of it frightens whoever is about
 *   (`peopleTemper.ts` scares the people near a dive).
 */
import { CAR_LENGTH } from "../../sim/car/tuning.js";
import type { CarPose } from "../car/carPose.js";
import { HONKED } from "../peopleWords.js";
import { mindOf, move, wrap, type Mind, type ReactPlayer, type ReactSet, type Seen } from "./peopleReact.js";
import { anger, angerOthers, temperState, type TemperSet } from "./peopleTemper.js";

/** How far a horn is heard by people on the street (m), and how far off its level (m). */
export const HORN_HEARD = 28, HORN_LEVEL = 4;
/** How long people look at the car after its horn stops (s). */
export const HORN_LOOK = 2.2;
/** How near the car's nose a person must be to put a hand to their ear (m), and the cosine of the half angle of the cone about the car's heading they must be in. */
export const HORN_NEAR = 9, HORN_CONE = Math.cos((35 * Math.PI) / 180);
/** How long the hand takes to come up and to go down (s), and how long it stays up after the horn stops (s). */
export const HORN_COVER_IN = 0.15, HORN_COVER_OUT = 0.4, HORN_COVER_AFTER = 0.5;
/** How soon a person can be angered by a horn again (s). */
export const HORN_AGAIN = 6;
/** How fast a walker walks home to their path (m/s). */
export const HORN_HOME_SPEED = 1.7;

type Person = {
  /** Seconds left of looking at the car, and the place of the car last heard. */
  look: number; lx: number; lz: number;
  /** Seconds left that the hand stays up, and the weight of the covering clip, 0 to 1. */
  cover: number; weight: number;
  /** When (the set's clock) they were last angered by a horn. */
  last: number;
  /** A walker's anchor: where they stood when they began to look. */
  ax: number; az: number; anchored: boolean;
  /** Whether they have been turned to the car, so the first turn is eased from what they were doing. */
  turned: boolean;
  /** The frame they were last seen. */
  stamp: number;
};

/** What this keeps of a car: whether its horn sounded at the last frame, and the frame it was last seen. */
type Voice = { on: boolean; stamp: number };

export type HornSet = { readonly people: Map<number, Person>; readonly cars: Map<number, Voice>; clock: number; stamp: number };

export function newHorn(): HornSet {
  return { people: new Map(), cars: new Map(), clock: 0, stamp: 0 };
}

/** The weight of the covering clip for a person now (0 for one with no hand up): `peopleParts.ts` mixes it into their clip. */
export function coverOf(set: HornSet, key: number): number {
  return set.people.get(key)?.weight ?? 0;
}

/** Whether a walker is held where they stand by a horn (for the walkers' own clocks: `walkerTime.ts`). */
export function hornHolds(set: HornSet, key: number): boolean {
  return set.people.get(key)?.anchored === true;
}

/** Whether a person is looking at a car that honked (while it sounds and for `HORN_LOOK` after). */
export function hornLooks(set: HornSet, key: number): boolean {
  return (set.people.get(key)?.look ?? 0) > 0;
}

/** The part of a car this reads: its place, its unit heading and whether its horn sounds. */
export type HornCar = Pick<CarPose, "id" | "x" | "y" | "z" | "hx" | "hz" | "horn">;

type Honk = { car: HornCar; hx: number; hz: number; start: boolean };
const honks: Honk[] = [];

function personOf(set: HornSet, key: number): Person {
  let p = set.people.get(key);
  if (p === undefined) {
    p = { look: 0, lx: 0, lz: 0, cover: 0, weight: 0, last: -1e9, ax: 0, az: 0, anchored: false, turned: false, stamp: set.stamp };
    set.people.set(key, p);
  }
  return p;
}

/** Whether the place (`x`, `z`) is within `HORN_NEAR` of a car's nose, ahead of it and inside the cone about its heading. */
export function inFront(car: HornCar, hx: number, hz: number, x: number, z: number): boolean {
  const nx = car.x + hx * (CAR_LENGTH / 2);
  const nz = car.z + hz * (CAR_LENGTH / 2);
  const vx = x - nx;
  const vz = z - nz;
  const d = Math.hypot(vx, vz);
  if (d > HORN_NEAR) return false;
  if (d < 0.05) return true;
  return (vx * hx + vz * hz) / d >= HORN_CONE;
}

/**
 * Makes those a person is with angry too, through the temper's own rule for it (`angerOthers`), and notes the moment against each one it changed,
 * so that a horn held on a companion who calms down is not sounded at them again within `HORN_AGAIN`.
 */
function angerCompanions(set: HornSet, temper: TemperSet, react: ReactSet, people: readonly Seen[], p: Seen): void {
  const calm: Seen[] = [];
  for (const q of people) if (q.key !== p.key && (q.key === p.partner || q.partner === p.key) && temperState(temper, q.key) === "calm") calm.push(q);
  angerOthers(temper, react, people, p);
  for (const q of calm) if (temperState(temper, q.key) === "angry") personOf(set, q.key).last = set.clock;
}

/** Whether another reaction has hold of a person's body, so that this leaves it be. */
function busyWith(m: Mind, mine: boolean): boolean {
  if (m.dive >= 0 || m.run || Number.isFinite(m.wy)) return true;
  // A move in hand that is not the walk home (a hop, a knock back), or a hold of another's (the dazzle's).
  if (m.dur > 0 && !m.home) return true;
  return !mine && m.stay >= 1e8;
}

/**
 * One frame, after `stepReact` and `stepDazzle`. `react` is the people's record (this moves them through it), `temper` the temper's (a person is
 * angered through it), `people` those drawn now, `cars` the cars as drawn (none while the local player is in a room), `player` the local player or
 * null (with none there is nobody to be angry at).
 */
export function stepHorn(set: HornSet, react: ReactSet, temper: TemperSet, people: readonly Seen[], cars: readonly HornCar[], player: ReactPlayer | null, dt: number): void {
  const step = dt > 0 && dt < 0.25 ? dt : dt >= 0.25 ? 0.25 : 0;
  set.clock += step;
  set.stamp++;
  const now = set.clock;
  honks.length = 0;
  for (const c of cars) {
    let v = set.cars.get(c.id);
    if (v === undefined) {
      v = { on: false, stamp: set.stamp };
      set.cars.set(c.id, v);
    }
    v.stamp = set.stamp;
    if (c.horn) {
      const len = Math.hypot(c.hx, c.hz);
      if (len > 1e-6) honks.push({ car: c, hx: c.hx / len, hz: c.hz / len, start: !v.on });
    }
    v.on = c.horn;
  }
  if (honks.length === 0 && set.people.size === 0) {
    if (set.stamp % 120 === 0) for (const [id, v] of set.cars) if (v.stamp < set.stamp - 600) set.cars.delete(id);
    return;
  }
  for (const p of people) {
    const m0 = react.minds.get(p.key);
    const outside = !p.seated && !p.sheltered;
    const px = p.x + (m0?.ox ?? 0);
    const pz = p.z + (m0?.oz ?? 0);
    // The nearest honking car this person hears, and whether one is pointed at them.
    let heard: Honk | null = null;
    let nearest = Infinity;
    let front = false;
    if (outside) {
      for (const h of honks) {
        if (Math.abs(p.y - h.car.y) > HORN_LEVEL) continue;
        const d = Math.hypot(px - h.car.x, pz - h.car.z);
        if (d > HORN_HEARD) continue;
        if (d < nearest) {
          nearest = d;
          heard = h;
        }
        if (inFront(h.car, h.hx, h.hz, px, pz)) front = true;
      }
    }
    let q = set.people.get(p.key);
    if (q === undefined && heard === null) continue;
    if (q === undefined) q = personOf(set, p.key);
    q.stamp = set.stamp;
    const m = mindOf(react, p.key);
    const state = temperState(temper, p.key);
    const free = outside && state === "calm" && !busyWith(m, q.anchored);
    // One angry from this horn keeps their hand up while it sounds; one angry from anything else, or any other state, has none.
    const keeps = outside && state === "angry" && (q.cover > 0 || q.weight > 0) && m.dive < 0;
    if (!free) {
      // Not looking: a hold of this is let go, and whoever has them now (the temper, another reaction) brings them home themselves.
      q.look = 0;
      q.turned = false;
      q.anchored = false;
    }
    // The hand.
    if ((free || keeps) && front) q.cover = HORN_COVER_AFTER;
    else if (free || keeps) q.cover = Math.max(0, q.cover - step);
    else q.cover = 0;
    if ((free || keeps) && q.cover > 0) q.weight = Math.min(1, q.weight + step / HORN_COVER_IN);
    else q.weight = Math.max(0, q.weight - step / HORN_COVER_OUT);
    if (free) {
      if (heard !== null) {
        q.look = HORN_LOOK;
        q.lx = heard.car.x;
        q.lz = heard.car.z;
      } else q.look = Math.max(0, q.look - step);
      // Angry at the player, the moment they are in front of a horn that sounds (not only at its first tick): once in a while, and not at one who
      // is angry already, so a blast held on them angers them once; and whoever they are with is angry too, as the temper makes them for its own causes.
      if (front && player !== null && now - q.last >= HORN_AGAIN) {
        q.last = now;
        anger(temper, react, p, "self", HONKED);
        angerCompanions(set, temper, react, people, p);
        // The temper holds them now, and turns them on the player.
        q.look = 0;
        q.turned = false;
        q.anchored = false;
      }
    }
    if (free && q.look > 0 && temperState(temper, p.key) === "calm") {
      // Turned to the car (one already turned a way is eased round), and a walker held where they stood.
      const to = Math.atan2(q.lx - px, q.lz - pz);
      if (!q.turned && m.turned >= 1 && m.blend >= 1 && Math.abs(wrap(to - m.turnTo)) > 0.35) {
        m.turnFrom = m.turnTo;
        m.blend = 0;
      }
      q.turned = true;
      m.turnTo = to;
      m.turnLeft = Math.max(m.turnLeft, q.look);
      if (p.walking && !q.anchored) {
        q.ax = px;
        q.az = pz;
        q.anchored = true;
        m.dur = 0;
        m.home = false;
      }
    } else if (free && q.anchored) {
      // The look is over: a walker walks home to their path, at a walk.
      q.anchored = false;
      const dist = Math.hypot(m.ox, m.oz);
      move(m, 0, 0, Math.max(1.1, dist / HORN_HOME_SPEED), 0, 0, 1, 0, 0);
      m.home = true;
    }
    if (q.anchored) {
      m.ox = q.ax - p.x;
      m.oz = q.az - p.z;
      m.dur = 0;
      m.stay = 1e9;
    }
    if (q.look <= 0 && q.cover <= 0 && q.weight <= 0 && !q.anchored) set.people.delete(p.key);
  }
  // One no longer drawn is let go; so is a car.
  if (set.stamp % 120 === 0) {
    for (const [key, q] of set.people) {
      if (q.stamp >= set.stamp - 600) continue;
      // (One held when last seen is not left held.)
      const m = react.minds.get(key);
      if (q.anchored && m !== undefined) m.stay = 0;
      set.people.delete(key);
    }
    for (const [id, v] of set.cars) if (v.stamp < set.stamp - 600) set.cars.delete(id);
  }
}
