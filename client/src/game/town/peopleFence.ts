/**
 * What the town's people do when a car takes a fence down: the screen's own, as the other reactions are (`peopleReact.ts`, `peopleHorn.ts`), and each
 * player sees their own. Pure arithmetic over records; it reads the fence's panels and gate leaves that lie (`knocked.ts`: the entries of kind `fence`), the
 * cars as drawn, the people as drawn and the local player, and moves them through the reaction's own records (a turn, a move off their schedule, a line) and the
 * temper's (a knock down, a fright, anger). Nothing in the simulation changes and nobody's schedule changes: a walker who stops is held where they stand, as
 * the horn holds one (`fenceHolds`, for the walkers' clocks), and walks home to their path afterwards.
 *
 * - **It comes down on somebody.** A panel falls across its own line, to one side, as far as it is tall (`heightOf`: the fence's own drawn height, `FENCE_HEIGHT_DEFAULT`
 *   where none is held). At the moment it lands (`FALL_SECONDS` after it begins to fall, not before) anyone outside, on its level, who is standing in that ground
 *   (along its length and out from its line to its height, a body's `FENCE_HIT_SLACK` wider) and is not already down, diving, hopping or in the water is knocked down the way
 *   it falls (`peopleTemper.ts`'s `topple`), and gets up and runs, never standing their ground. Everyone about (`peopleTemper.ts`'s `terrify`: a start, a cry from the
 *   first few, `FENCE_TERROR`, then they run) is frightened, once for the fall and not once for each person it hit.
 * - **Those who see it go.** If it came down on nobody, everyone outside on the street within `FENCE_SEEN` metres of it, on its level, with no wall or thing that stands
 *   between (the reactions' own `blocked`, tried along the way), is shocked, angry or scared by a hash of their key and the event (`fenceMood`: `FENCE_SHARE_SHOCKED`
 *   and `FENCE_SHARE_ANGRY` of them the first two). A shocked person starts back a little, looks between the fence and whoever did it (some at one first, some at the other, and
 *   at the other after a moment), says a line if they are of those who do, and goes on with their day after 3 to 5 seconds. An angry one looks at the fence for a beat,
 *   then at the player with a line, and is angry through the temper's own `anger`; only where the local player's car did it and there is a player, else they are shocked.
 *   A scared one starts back, looks at the fence, then at the car, and hurries off from the player (the temper's own flight, `FENCE_HURRY` metres, shorter than the one
 *   a fall on someone gives); with no player to hurry from they stand there a while longer. Those who stand are turned; those who walk are held.
 * - **One event.** Panels that fall within `FENCE_EVENT_GAP` seconds of one another from the same car are one event: a person who has reacted to it does not start again
 *   or speak again for it, and after any reaction not again within `FENCE_AGAIN` seconds.
 * - **Those whose way it blocks.** While a panel lies, a walker whose walk brings them within `FENCE_BLOCK_NEAR` metres of its ground, heading toward it, and who has not
 *   reacted to its event, stops where they are and looks at it; then at the player, if the player's car did it and the player (or the car that did it) is within
 *   `FENCE_DRIVER_NEAR` metres, else back at the fence. They are shocked, angry or scared as above, except that an angry one is angry through the temper only where the
 *   player did it and is near (else a grumbled line at the fence: `FENCE_GRUMBLE`), and a scared one says a word, steps back and stays a wider while. Then they walk on.
 * - **Left alone.** The seated, the sheltered, `fixed` people, anyone diving, hopping, falling, running, scared, angry, held by another reaction or in the water. Nobody
 *   is stepped back into a wall or into the water.
 */
import { FENCE_ANGRY, FENCE_GRUMBLE, FENCE_SCARED, FENCE_SHOCKED, FENCE_TERROR } from "../peopleWords.js";
import type { CarPose } from "../car/carPose.js";
import { FALL_SECONDS, type Down } from "./knocked.js";
import { isWater } from "./peopleOverboard.js";
import { BODY, chance, clearAlong, lineOf, mindOf, move, say, smooth, wrap, type Mind, type ReactPlayer, type ReactSet, type Seen } from "./peopleReact.js";
import { anger, flee, temperState, terrify, topple, type TemperSet, type TemperWorld } from "./peopleTemper.js";

/** How far a person sees a fence come down (m), and how far off its level (m). */
export const FENCE_SEEN = 14, FENCE_LEVEL = 1.2;
/** How much wider than the ground a panel lies on a body is counted in it (m), and the height of a fence where the plan holds none (m: between a picket's 1.05 and a board's 1.8). */
export const FENCE_HIT_SLACK = 0.2, FENCE_HEIGHT_DEFAULT = 1.4;
/** The slowest car (m/s) that is counted as the one that felled a fence, and how far from the panel's middle it may be (m: its half length and a panel's). */
export const FENCE_CAR_SPEED = 1, FENCE_CAR_NEAR = 7;
/** Panels this close in time (s), from the same car, are one event; a person's reactions are no closer than this (s). */
export const FENCE_EVENT_GAP = 5, FENCE_AGAIN = 8;
/** The shares of people who are shocked and angry (the rest are scared), by a hash of their key and the event. */
export const FENCE_SHARE_SHOCKED = 0.45, FENCE_SHARE_ANGRY = 0.3;
/** How near a walker comes to a panel that lies (m), and the cosine of how far off their way it may be, before they stop; how near the player or car is for them to turn on it (m). */
export const FENCE_BLOCK_NEAR = 2, FENCE_BLOCK_COS = Math.cos((50 * Math.PI) / 180), FENCE_DRIVER_NEAR = 30;
/** A start back: how far (m) for a shocked person, a scared one and a walker who steps back from a panel in the way, and how long it takes (s). */
export const FENCE_BACK: readonly [number, number, number] = [0.2, 0.3, 0.4], FENCE_BACK_SECONDS = 0.25;
/** How long a shocked person stays (s: the least and the range), how long an angry one looks at the fence (s), how long a scared one does before the car (s), and the pauses of the rest (s). */
export const FENCE_SHOCK_FOR: readonly [number, number] = [3, 2], FENCE_ANGRY_LOOK: readonly [number, number] = [0.45, 0.35], FENCE_SCARED_LOOK: readonly [number, number] = [0.5, 0.3];
/** A scared person who is not sent running stays this long (s), a scared walker at a panel in the way this long (s: the least and the range), and an angry one who only grumbles this long. */
export const FENCE_SCARED_FOR = 4.5, FENCE_BLOCK_SCARED_FOR: readonly [number, number] = [5.5, 1.5], FENCE_GRUMBLE_FOR = 2.6;
/** How far a person scared by a fence hurries (m: a fall on someone sends them `SCARE_FLEE`), and how long they stay where it leaves them (s). */
export const FENCE_HURRY = 6, FENCE_REST = 6;
/** The share of the shocked and of the scared who say something. */
export const FENCE_SAY_SHOCKED = 0.55, FENCE_SAY_SCARED = 0.6;
/** How fast a person walks home to their path (m/s). */
export const FENCE_HOME_SPEED = 1.7;

export type FenceMood = "shocked" | "angry" | "scared";

/** What a person is, by a hash of their key and the event: the same every time. */
export function fenceMood(key: number, event: number): FenceMood {
  const u = chance(key, event * 17 + 1);
  return u < FENCE_SHARE_SHOCKED ? "shocked" : u < FENCE_SHARE_SHOCKED + FENCE_SHARE_ANGRY ? "angry" : "scared";
}

/** The part of a car this reads. `driver` is the key of the player in its first seat. */
export type FenceCar = Pick<CarPose, "id" | "x" | "z" | "speed" | "slip" | "driver">;

/** A panel or leaf, from its first frame down until it is gone. */
type Fall = {
  id: number;
  down: Down;
  event: number;
  /** The car that felled it (-1: none was moving near), whether the local player was driving it, and where it was last drawn. */
  carId: number; mine: boolean; cx: number; cz: number; known: boolean;
  /** Whether it has landed; and whether it was found already lying (nobody was there to see it go). */
  landed: boolean; old: boolean;
  /** How tall it stood (m). */
  tall: number;
  stamp: number;
};

type Person = {
  /** Whether a reaction is in hand; its kind (0 seen to fall, 1 a walk that met it) and mood (0 shocked, 1 angry, 2 scared); the fall; the seconds into it and in all. */
  active: boolean; kind: 0 | 1; mood: 0 | 1 | 2; fall: Fall | null; t: number; dur: number;
  /** The first thing looked at (0 the fence, 1 the driver), when the look changes, and which is looked at now; whether the body is turned yet, and what it was last turned to. */
  first: 0 | 1; switchAt: number; gaze: 0 | 1; turned: boolean; shown: number;
  /** A line: when, from which table, and whether it is said. */
  lineAt: number; words: readonly string[] | null; said: boolean;
  /** What is done at `actAt`: 0 nothing, 1 anger, 2 hurry, 3 a grumble at the fence. */
  act: 0 | 1 | 2 | 3; actAt: number;
  /** The place they are held at (m), and the start back they ease through: where from and to. */
  ax: number; az: number; anchored: boolean; sx: number; sz: number; ex: number; ez: number;
  /** The event they last reacted to, and the seconds (the set's clock) before which no new one begins. */
  event: number; again: number;
  stamp: number;
};

export type FenceSet = {
  readonly falls: Map<number, Fall>; readonly people: Map<number, Person>;
  clock: number; stamp: number;
  /** The event the last fall belongs to, when it began and by which car; how many reactions are in hand. */
  event: number; lastBegin: number; lastCar: number; live: number;
};

export function newFence(): FenceSet {
  return { falls: new Map(), people: new Map(), clock: 0, stamp: 0, event: 0, lastBegin: -1e9, lastCar: -2, live: 0 };
}

/** Whether a walker is held where they stand by a fence that came down (for the walkers' own clocks: `walkerTime.ts`). */
export function fenceHolds(set: FenceSet, key: number): boolean {
  return set.people.get(key)?.anchored === true;
}

/** Whether a person is in the middle of a reaction to a fence. */
export function fenceReacts(set: FenceSet, key: number): boolean {
  return set.people.get(key)?.active === true;
}

function personOf(set: FenceSet, key: number): Person {
  let q = set.people.get(key);
  if (q === undefined) {
    q = { active: false, kind: 0, mood: 0, fall: null, t: 0, dur: 0, first: 0, switchAt: 0, gaze: 0, turned: false, shown: -1, lineAt: -1, words: null, said: false, act: 0, actAt: 0, ax: 0, az: 0, anchored: false, sx: 0, sz: 0, ex: 0, ez: 0, event: -1, again: -1e9, stamp: set.stamp };
    set.people.set(key, q);
  }
  return q;
}

/** Where a panel's ground is, in its own frame: along its line and out the way it falls (m). */
function groundOf(d: Down, x: number, z: number): { s: number; t: number } {
  scratch.s = (x - d.x) * d.ux + (z - d.z) * d.uz;
  scratch.t = (x - d.x) * d.dx + (z - d.z) * d.dz;
  return scratch;
}
const scratch = { s: 0, t: 0 };
const pt = { x: 0, z: 0 };

/** Whether (x, z) stands in the ground a panel comes down on: along it, and out from its line to its height, `FENCE_HIT_SLACK` wider all round. */
export function underPanel(d: Down, tall: number, x: number, z: number): boolean {
  const g = groundOf(d, x, z);
  return Math.abs(g.s) <= d.hu + FENCE_HIT_SLACK && g.t >= -FENCE_HIT_SLACK && g.t <= d.edge + tall + FENCE_HIT_SLACK;
}

/** How far (x, z) is from the ground a panel lies on (m), and the unit way to its nearest point in (`pt`: x and z). */
function awayFrom(d: Down, tall: number, x: number, z: number): number {
  const g = groundOf(d, x, z);
  const s = Math.max(-d.hu, Math.min(d.hu, g.s));
  const t = Math.max(0, Math.min(d.edge + tall, g.t));
  const nx = d.x + d.ux * s + d.dx * t;
  const nz = d.z + d.uz * s + d.dz * t;
  const dist = Math.hypot(nx - x, nz - z);
  pt.x = dist > 1e-6 ? (nx - x) / dist : 0;
  pt.z = dist > 1e-6 ? (nz - z) / dist : 0;
  return dist;
}

/** Whether a person is as they must be to be reacted to a fence: outside on their feet, calm, and no other reaction has hold of their body. */
function free(p: Seen, m: Mind | undefined, state: string, mine: boolean): boolean {
  if (p.seated || p.sheltered || p.fixed === true || state !== "calm") return false;
  if (m === undefined) return true;
  if (m.dive >= 0 || m.run || Number.isFinite(m.wy)) return false;
  if (m.dur > 0 && !m.home) return false;
  return mine || m.stay < 1e8;
}

/** Turns a person to look at a place, easing a change from one thing looked at to another. */
function look(m: Mind, q: Person, yaw: number, left: number): void {
  if ((!q.turned || q.shown !== q.gaze) && m.turned >= 1 && m.blend >= 1 && Math.abs(wrap(yaw - m.turnTo)) > 0.35) {
    m.turnFrom = m.turnTo;
    m.blend = 0;
  }
  q.turned = true;
  q.shown = q.gaze;
  m.turnTo = yaw;
  m.turnLeft = Math.max(m.turnLeft, left);
}

/** Where who did it is for someone at (x, z): the local player, in the car or out of it, where the local player's car did it, else the car as last drawn. False where there is neither, or where `reach` is asked and they are past `FENCE_DRIVER_NEAR`. */
function driverAt(f: Fall, player: ReactPlayer | null, x: number, z: number, reach: boolean): boolean {
  if (f.mine && player !== null) {
    pt.x = player.x;
    pt.z = player.z;
  } else if (f.known) {
    pt.x = f.cx;
    pt.z = f.cz;
  } else return false;
  return !reach || Math.hypot(pt.x - x, pt.z - z) <= FENCE_DRIVER_NEAR;
}

/** Whether a start back of `want` metres the unit way (`ux`, `uz`) from (x, z) is open ground, not water: how far it may go (m). */
function room(world: TemperWorld, x: number, z: number, ux: number, uz: number, want: number): number {
  const surface = world.surface ?? null;
  const fenced = surface === null ? world.blocked : (px: number, pz: number): boolean => world.blocked(px, pz) || isWater(surface, px, pz);
  return Math.max(0, clearAlong(fenced, x, z, ux, uz, want + BODY) - BODY);
}

/** Begins a reaction of a person: held where they are, and stepping back from (`ux`, `uz`, away from the fence) by `back` metres where there is room. */
function begin(set: FenceSet, q: Person, m: Mind, world: TemperWorld, f: Fall, kind: 0 | 1, mood: 0 | 1 | 2, px: number, pz: number, ux: number, uz: number, back: number): void {
  if (!q.active) set.live++;
  q.active = true;
  q.kind = kind;
  q.mood = mood;
  q.fall = f;
  q.t = 0;
  q.said = false;
  q.turned = false;
  q.shown = -1;
  q.gaze = 0;
  q.lineAt = -1;
  q.words = null;
  q.act = 0;
  q.actAt = 0;
  q.event = f.event;
  q.again = set.clock + FENCE_AGAIN;
  q.ax = px;
  q.az = pz;
  q.sx = px;
  q.sz = pz;
  const by = back > 0 ? room(world, px, pz, ux, uz, back) : 0;
  q.ex = px + ux * by;
  q.ez = pz + uz * by;
  q.anchored = true;
  m.dur = 0;
  m.hop = 0;
  m.home = false;
  m.stay = 1e9;
}

/** Ends a reaction. `home`: the person walks home to their path (else whoever has them now brings them home). */
function release(set: FenceSet, q: Person, m: Mind | undefined, home: boolean): void {
  if (q.active) set.live--;
  q.active = false;
  q.fall = null;
  q.turned = false;
  if (q.anchored) {
    q.anchored = false;
    if (m !== undefined && home) {
      const dist = Math.hypot(m.ox, m.oz);
      move(m, 0, 0, Math.max(1.1, dist / FENCE_HOME_SPEED), 0, 0, 1, 0, 0);
      m.home = true;
    } else if (m !== undefined && m.stay >= 1e8) m.stay = 0;
  }
}

/** Sets what a reaction does, by its kind and mood, from the person's hash `h(n)` of the event. */
function plan(q: Person, f: Fall, mood: 0 | 1 | 2, key: number, canAnger: boolean): void {
  const h = (n: number): number => chance(key, f.event * 17 + 2 + n);
  const blocked = q.kind === 1;
  if (mood === 0) {
    q.dur = FENCE_SHOCK_FOR[0] + FENCE_SHOCK_FOR[1] * h(1);
    // (One whose way is blocked looks at the fence first, then at the driver.)
    q.first = blocked || h(2) < 0.5 ? 0 : 1;
    q.switchAt = 0.9 + 0.5 * h(3);
    if (h(4) < FENCE_SAY_SHOCKED) {
      q.lineAt = 0.4 + 0.3 * h(5);
      q.words = FENCE_SHOCKED;
    }
  } else if (mood === 1) {
    q.first = 0;
    q.switchAt = FENCE_ANGRY_LOOK[0] + FENCE_ANGRY_LOOK[1] * h(6);
    q.actAt = q.switchAt;
    q.act = canAnger ? 1 : 3;
    q.dur = q.actAt + (canAnger ? 2 : FENCE_GRUMBLE_FOR);
  } else {
    q.first = 0;
    q.switchAt = FENCE_SCARED_LOOK[0] + FENCE_SCARED_LOOK[1] * h(7);
    if (h(8) < FENCE_SAY_SCARED) {
      q.lineAt = blocked ? 0 : 0.1;
      q.words = FENCE_SCARED;
    }
    if (blocked) q.dur = FENCE_BLOCK_SCARED_FOR[0] + FENCE_BLOCK_SCARED_FOR[1] * h(9);
    else {
      q.act = 2;
      q.actAt = q.switchAt + 0.5 + 0.2 * h(9);
      q.dur = Math.max(FENCE_SCARED_FOR, q.actAt + 1);
    }
  }
}

/**
 * One frame, after `stepTemper`, `stepReact` and `stepHorn`. `downs` are the things the cars have knocked down (the entries of kind `fence` are read), `heightOf` how tall the
 * fence of an id stands (m; not a number or not above 0: `FENCE_HEIGHT_DEFAULT`), `cars` the cars as drawn (none while the local player is in a room), `me` the local player's key,
 * `player` the local player or null (with none nobody is angry at, or runs from, anyone).
 */
export function stepFence(
  set: FenceSet, react: ReactSet, temper: TemperSet, people: readonly Seen[], downs: readonly Down[], heightOf: (id: number) => number, cars: readonly FenceCar[], me: number,
  player: ReactPlayer | null, dt: number, world: TemperWorld,
): void {
  const step = dt > 0 && dt < 0.25 ? dt : dt >= 0.25 ? 0.25 : 0;
  set.clock += step;
  set.stamp++;
  let any = false;
  for (let i = 0; i < downs.length; i++) if ((downs[i] as Down).kind === "fence") any = true;
  if (!any && set.falls.size === 0 && set.live === 0) {
    if (set.stamp % 120 === 0) clean(set, react);
    return;
  }

  // Where the cars that felled panels are now.
  for (const f of set.falls.values()) {
    if (f.carId < 0) continue;
    for (const c of cars) {
      if (c.id !== f.carId) continue;
      f.cx = c.x;
      f.cz = c.z;
      f.known = true;
    }
  }

  // The panels that are down: new ones begin (the nearest moving car did it), landed ones are found.
  for (const d of downs) {
    if (d.kind !== "fence") continue;
    let f = set.falls.get(d.id);
    // One pushed again as a new fall (its old one stood back up) is a new one.
    if (f !== undefined && f.landed && d.age < FALL_SECONDS && d.rising === 0 && f.down !== d) f = undefined;
    if (f === undefined) {
      const tall = heightOf(d.id);
      f = { id: d.id, down: d, event: 0, carId: -1, mine: false, cx: 0, cz: 0, known: false, landed: false, old: d.age >= FALL_SECONDS, tall: tall > 0 ? tall : FENCE_HEIGHT_DEFAULT, stamp: set.stamp };
      let near = FENCE_CAR_NEAR;
      for (const c of cars) {
        if (!(Math.hypot(c.speed, c.slip) >= FENCE_CAR_SPEED)) continue;
        const dist = Math.hypot(c.x - d.x, c.z - d.z);
        if (dist >= near) continue;
        near = dist;
        f.carId = c.id;
        f.mine = c.driver === me;
        f.cx = c.x;
        f.cz = c.z;
        f.known = true;
      }
      // One event: a panel that comes down soon after another, from the same car.
      if (set.clock - set.lastBegin > FENCE_EVENT_GAP || (set.lastCar >= 0 && f.carId >= 0 && set.lastCar !== f.carId)) set.event++;
      f.event = set.event;
      set.lastBegin = set.clock;
      if (f.carId >= 0) set.lastCar = f.carId;
      f.landed = f.old;
      set.falls.set(d.id, f);
    }
    f.down = d;
    f.stamp = set.stamp;
    if (!f.landed && d.age >= FALL_SECONDS) {
      f.landed = true;
      land(set, react, temper, people, f, player, world);
    }
  }
  if (set.falls.size > 0) for (const [id, f] of set.falls) if (f.stamp !== set.stamp) set.falls.delete(id);

  for (const p of people) {
    const q0 = set.people.get(p.key);
    if (q0 !== undefined) q0.stamp = set.stamp;
    const m0 = react.minds.get(p.key);
    if (q0 !== undefined && q0.active) {
      if (m0 === undefined) release(set, q0, undefined, false);
      else advance(set, react, temper, p, q0, m0, player, step);
      continue;
    }
    if (!p.walking || set.falls.size === 0) continue;
    // A walker's own way brings them to a panel that lies.
    const state = temperState(temper, p.key);
    const px = p.x + (m0?.ox ?? 0);
    const pz = p.z + (m0?.oz ?? 0);
    const hx = Math.sin(p.yaw);
    const hz = Math.cos(p.yaw);
    for (const f of set.falls.values()) {
      const d = f.down;
      if (!f.landed || d.rising > 0 || d.age < FALL_SECONDS || Math.abs(p.y - d.y) > FENCE_LEVEL) continue;
      if (q0 !== undefined && q0.event === f.event) continue;
      const dist = awayFrom(d, f.tall, px, pz);
      if (dist > FENCE_BLOCK_NEAR || (dist > 0.3 && pt.x * hx + pt.z * hz < FENCE_BLOCK_COS)) continue;
      if (!free(p, m0, state, q0?.anchored === true)) break;
      const q = q0 ?? personOf(set, p.key);
      q.stamp = set.stamp;
      startFor(set, react, p, q, f, 1, player, world, px, pz, -pt.x, -pt.z);
      break;
    }
  }
  if (set.stamp % 120 === 0) clean(set, react);
}

/** Begins the reaction of one person to a fall, as their mood (by hash) has it. `ux`, `uz`: the unit way away from the fence. */
function startFor(set: FenceSet, react: ReactSet, p: Seen, q: Person, f: Fall, kind: 0 | 1, player: ReactPlayer | null, world: TemperWorld, px: number, pz: number, ux: number, uz: number): void {
  const mood = fenceMood(p.key, f.event);
  const m = mindOf(react, p.key);
  const canAnger = f.mine && player !== null && (kind === 0 || Math.hypot(player.x - px, player.z - pz) <= FENCE_DRIVER_NEAR);
  // (An angry person who sees it go is angry only at the player who did it.)
  const shown: 0 | 1 | 2 = mood === "shocked" ? 0 : mood === "angry" ? (kind === 0 && !canAnger ? 0 : 1) : 2;
  begin(set, q, m, world, f, kind, shown, px, pz, ux, uz, kind === 1 && shown === 0 ? 0 : FENCE_BACK[kind === 1 ? 2 : shown === 2 ? 1 : 0] as number);
  plan(q, f, shown, p.key, canAnger);
}

/** What happens as a panel lands: whoever is under it is knocked down, and everyone about is terrified; else those who see it go react. */
function land(set: FenceSet, react: ReactSet, temper: TemperSet, people: readonly Seen[], f: Fall, player: ReactPlayer | null, world: TemperWorld): void {
  const d = f.down;
  let hit = 0;
  for (const p of people) {
    if (p.seated || p.sheltered || p.fixed === true || Math.abs(p.y - d.y) > FENCE_LEVEL) continue;
    const m0 = react.minds.get(p.key);
    const px = p.x + (m0?.ox ?? 0);
    const pz = p.z + (m0?.oz ?? 0);
    if (!underPanel(d, f.tall, px, pz)) continue;
    const state = temperState(temper, p.key);
    if (state === "down" || state === "slammed" || state === "overboard" || state === "diving") continue;
    if (m0 !== undefined && (m0.dive >= 0 || (m0.dur > 0 && m0.hop > 0) || Number.isFinite(m0.wy))) continue;
    const q = set.people.get(p.key);
    if (q !== undefined) {
      release(set, q, m0, false);
      q.event = f.event;
    }
    topple(temper, react, world, p, d.dx, d.dz);
    hit++;
  }
  if (hit > 0) {
    // Everyone about is frightened: once for the fall. Those looking at a fence a moment ago are let go first, to be frightened with the rest.
    for (const [key, q] of set.people) if (q.active) release(set, q, react.minds.get(key), true);
    terrify(temper, react, people, d.x + d.dx * (d.edge + f.tall) * 0.5, d.y, d.z + d.dz * (d.edge + f.tall) * 0.5, FENCE_TERROR);
    return;
  }
  if (f.old) return;
  for (const p of people) {
    if (Math.abs(p.y - d.y) > FENCE_LEVEL) continue;
    const q0 = set.people.get(p.key);
    const m0 = react.minds.get(p.key);
    if (q0 !== undefined && (q0.event === f.event || set.clock < q0.again)) continue;
    const px = p.x + (m0?.ox ?? 0);
    const pz = p.z + (m0?.oz ?? 0);
    const dist = Math.hypot(px - d.x, pz - d.z);
    if (dist > FENCE_SEEN) continue;
    if (!free(p, m0, temperState(temper, p.key), q0?.anchored === true)) continue;
    // No wall or thing that stands between (stopped a metre short, so the fence itself is not one).
    const ux = dist > 1e-6 ? (px - d.x) / dist : 0;
    const uz = dist > 1e-6 ? (pz - d.z) / dist : 1;
    if (dist > 1.5 && clearAlong(world.blocked, px, pz, -ux, -uz, dist - 1) < dist - 1 - 1e-6) continue;
    const q = q0 ?? personOf(set, p.key);
    q.stamp = set.stamp;
    startFor(set, react, p, q, f, 0, player, world, px, pz, ux, uz);
  }
}

/** One frame of a reaction in hand. */
function advance(set: FenceSet, react: ReactSet, temper: TemperSet, p: Seen, q: Person, m: Mind, player: ReactPlayer | null, step: number): void {
  const f = q.fall as Fall;
  // Another reaction has them (tackled, scared, angry from something else): this lets go and does not touch them again.
  if (temperState(temper, p.key) !== "calm" || m.dive >= 0 || m.run || Number.isFinite(m.wy)) {
    release(set, q, m, false);
    return;
  }
  q.t += step;
  const t = q.t;
  // Held where they are, eased back from the fence first.
  const k = smooth(t / FENCE_BACK_SECONDS);
  q.ax = q.sx + (q.ex - q.sx) * k;
  q.az = q.sz + (q.ez - q.sz) * k;
  m.ox = q.ax - p.x;
  m.oz = q.az - p.z;
  m.dur = 0;
  m.stay = 1e9;
  // What they look at.
  q.gaze = t < q.switchAt ? q.first : q.first === 0 ? 1 : 0;
  if (q.act === 3 && t >= q.actAt) q.gaze = 0;
  let yaw = 0;
  let aimed = false;
  if (q.gaze === 1) aimed = driverAt(f, player, q.ax, q.az, q.kind === 1);
  if (aimed) yaw = Math.atan2(pt.x - q.ax, pt.z - q.az);
  else yaw = Math.atan2(f.down.x + f.down.dx * (f.down.edge + f.tall) * 0.5 - q.ax, f.down.z + f.down.dz * (f.down.edge + f.tall) * 0.5 - q.az);
  look(m, q, yaw, q.dur - t + 0.3);
  // A word.
  if (!q.said && q.words !== null && q.lineAt >= 0 && t >= q.lineAt) {
    q.said = true;
    say(react, p, lineOf(q.words, p.key, m.lines++), q.mood === 0 ? "bumped" : "angry");
  }
  // What they do at the moment.
  if (q.act !== 0 && t >= q.actAt) {
    const act = q.act;
    q.act = 0;
    if (act === 1 && player !== null) {
      // Angry at the player: the temper has them from here, held where they are and turned on the player.
      release(set, q, m, false);
      anger(temper, react, p, "self", FENCE_ANGRY);
      return;
    }
    if (act === 2 && player !== null) {
      release(set, q, m, false);
      flee(temper, react, p, FENCE_HURRY, false, FENCE_REST);
      return;
    }
    if (act === 3) {
      say(react, p, lineOf(FENCE_GRUMBLE, p.key, m.lines++), "angry");
    }
  }
  if (t >= q.dur) release(set, q, m, true);
}

/** Lets go of whoever was held when last seen and is not seen now, and forgets a car's fall that has stood up. */
function clean(set: FenceSet, react: ReactSet): void {
  for (const [key, q] of set.people) {
    if (q.stamp >= set.stamp - 600) continue;
    const m = react.minds.get(key);
    release(set, q, m, false);
    set.people.delete(key);
  }
}
