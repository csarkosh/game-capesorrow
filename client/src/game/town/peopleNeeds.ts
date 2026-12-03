/**
 * How the town's people answer a detective who has let his needs go: the screen's own, worked out each frame from every player near each person
 * (the snapshot carries every player's needs), so that whoever stands in the street sees people react to whoever smells, as the local player does.
 * Pure arithmetic over records, in the way of `peopleReact.ts`, whose records it moves a person through (`move`, `say`, `mindOf`).
 *
 * - **Smell** (due): within `NOSE_NEAR` a person holds their nose (`noseOf`: the weight of a clip mixed into theirs, `peopleParts.ts`'s `setNose`)
 *   and leans a little away; now and then they say he needs a shower. Strong: they also step back a good way, and a greeting becomes a remark.
 * - **Drunk** (4 or more drinks): a step of room, and "you've had a few".
 * - **Hunger, thirst, sleep** (strong only): near people say so.
 *
 * Remarks share the greeting's limits: a person says one only within `REMARK_NEAR`, not twice within `GREET_AGAIN` seconds of any of their greetings or
 * remarks (`Mind.greeted`), not within `GREET_GAP` of any greeting, and never through a wall (`say`; and a player in another place than the one drawn
 * is not answered at all). Nobody who is diving, knocked back or already moved by another reaction is moved. With no player in need, nothing is done.
 */
import { DRUNK_REMARKS, HUNGER_REMARKS, SLEEP_REMARKS, SMELL_DUE_REMARKS, SMELL_STRONG_REMARKS, THIRST_REMARKS } from "../peopleWords.js";
import { GREET_AGAIN, GREET_GAP, GREET_NEAR, behindWall, chance, clearAlong, lineOf, mindOf, move, say as sayLine, type ReactSet, type Seen } from "./peopleReact.js";

/** What this reads of a player: where their feet are, and how pressing each need is (smell, hunger, thirst and sleep: 0 fine, 1 due, 2 strong; drunk: 1 at 4 drinks, 2 at 6), and the room they are in (0: the street). */
export type NeedsPlayer = {
  x: number; y: number; z: number;
  smell: 0 | 1 | 2; drunk: 0 | 1 | 2; hunger: 0 | 1 | 2; thirst: 0 | 1 | 2; sleep: 0 | 1 | 2;
  place: number;
};

/** How near a person holds their nose and steps away (m), and how near they say something (m). */
export const NOSE_NEAR = 2.2, REMARK_NEAR = GREET_NEAR;
/** How long the hand takes to come up and to go down (s), and how long it stays up once the player is gone (s). */
export const NOSE_IN = 0.3, NOSE_OUT = 0.5, NOSE_STAY = 0.8;
/** How far a person goes from a player (m): a lean at a smell that is due, a step at one that is strong, a step of room from one who is drunk (4, 6). */
export const AWAY_DUE = 0.3, AWAY_STRONG = 0.85, AWAY_DRUNK = 0.4, AWAY_DRUNKER = 0.6;
/** How long a step away takes (s), how far they lean in it (rad), how long they stay there (s), and the least time between two steps of one person (s). */
export const AWAY_SECONDS = 0.55, AWAY_LEAN = 0.2, AWAY_STAY = 2.5, AWAY_AGAIN = 6;
/** The share of those near who remark at all (the same ones each time). */
export const CHANCE_REMARK = 0.7;
/** The most height a person's feet and a player's may differ by and still be near (m). */
const SAME_FLOOR = 2.5;

type Entry = { w: number; hold: number; touched: number; moved: number };
type Store = { entries: Map<number, Entry>; frame: number };

const STORES = new WeakMap<ReactSet, Store>();
let current: Store | null = null;

function storeOf(set: ReactSet): Store {
  let s = STORES.get(set);
  if (s === undefined) {
    s = { entries: new Map(), frame: 0 };
    STORES.set(set, s);
  }
  return s;
}

/** How far a person has their nose held, 0 to 1: the weight of the nose clip (as of the last `stepNeeds`). */
export function noseOf(key: number): number {
  return current?.entries.get(key)?.w ?? 0;
}

/** Whether a player shows anything the town answers. */
const troubled = (q: NeedsPlayer): boolean => q.smell > 0 || q.drunk > 0 || q.hunger > 1 || q.thirst > 1 || q.sleep > 1;

/** The table a player's most pressing matter is remarked from, or null. */
function tableOf(q: NeedsPlayer): readonly string[] | null {
  if (q.smell === 2) return SMELL_STRONG_REMARKS;
  if (q.smell === 1) return SMELL_DUE_REMARKS;
  if (q.drunk > 0) return DRUNK_REMARKS;
  if (q.sleep === 2) return SLEEP_REMARKS;
  if (q.hunger === 2) return HUNGER_REMARKS;
  if (q.thirst === 2) return THIRST_REMARKS;
  return null;
}

/** How pressing a player's most pressing matter is, to pick whom a person answers: a strong smell first, then a due one, drunk, sleep, hunger, thirst; 0 for none. */
function rankOf(q: NeedsPlayer): number {
  return q.smell === 2 ? 6 : q.smell === 1 ? 5 : q.drunk > 0 ? 4 : q.sleep === 2 ? 3 : q.hunger === 2 ? 2 : q.thirst === 2 ? 1 : 0;
}

/** How far a person steps away from a player (m): 0 for none. */
function awayOf(q: NeedsPlayer): number {
  const smell = q.smell === 2 ? AWAY_STRONG : q.smell === 1 ? AWAY_DUE : 0;
  const drunk = q.drunk === 2 ? AWAY_DRUNKER : q.drunk === 1 ? AWAY_DRUNK : 0;
  return smell > drunk ? smell : drunk;
}

/**
 * One frame. `people` are those drawn now (where their schedule has them); `players` every player near enough to matter, with their needs; `hour` is the hour of
 * day; `here` is the place drawn now (the local player's room, 0 for the street): a player in another place is not answered. `blocked` (optional) says whether a
 * place is in a wall or a thing that stands, so that nobody steps into one. `leave` (optional) says whether a person is left alone (angry or standing their ground:
 * `peopleTemper.ts`, `temperState(...) !== "calm"`): they are not stepped from, do not hold their nose and say nothing new.
 */
export function stepNeeds(set: ReactSet, people: readonly Seen[], players: readonly NeedsPlayer[], dt: number, hour: number, here = 0, blocked?: (x: number, z: number) => boolean, leave?: (key: number) => boolean): void {
  const store = storeOf(set);
  current = store;
  const step = dt > 0 && dt < 0.25 ? dt : dt >= 0.25 ? 0.25 : 0;
  const now = set.clock;
  let any = false;
  for (let i = 0; i < players.length; i++) {
    const q = players[i] as NeedsPlayer;
    if (q.place === here && troubled(q)) {
      any = true;
      break;
    }
  }
  if (!any && store.entries.size === 0) return;
  const frame = ++store.frame;
  if (any) {
    for (let i = 0; i < people.length; i++) {
      const p = people[i] as Seen;
      if (behindWall(p) || (leave !== undefined && leave(p.key))) continue;
      const m0 = set.minds.get(p.key);
      const px = p.x + (m0?.ox ?? 0);
      const pz = p.z + (m0?.oz ?? 0);
      // The nearest player who smells (for the nose) and the nearest in any trouble (for the step and the word).
      let smellD = Infinity, nearD = Infinity, awayD = Infinity, wordD = Infinity;
      let smeller: NeedsPlayer | null = null, near: NeedsPlayer | null = null, stepper: NeedsPlayer | null = null, speaker: NeedsPlayer | null = null;
      let awayBy = 0, wordRank = 0;
      for (let j = 0; j < players.length; j++) {
        const q = players[j] as NeedsPlayer;
        if (q.place !== here || !troubled(q) || Math.abs(q.y - p.y) > SAME_FLOOR) continue;
        const dx = px - q.x, dz = pz - q.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (q.smell > 0 && d < smellD) { smellD = d; smeller = q; }
        if (d < nearD) { nearD = d; near = q; }
        // The step is from the one who sends them furthest, the word from the most pressing, each within its own reach; the nearer wins a tie.
        const a = awayOf(q);
        if (d < NOSE_NEAR && (a > awayBy || (a === awayBy && a > 0 && d < awayD))) { awayBy = a; awayD = d; stepper = q; }
        const r = rankOf(q);
        if (d < REMARK_NEAR && (r > wordRank || (r === wordRank && r > 0 && d < wordD))) { wordRank = r; wordD = d; speaker = q; }
      }
      if (near === null) continue;
      const diving = m0 !== undefined && m0.dive >= 0;
      // The nose.
      if (smeller !== null && smellD < NOSE_NEAR && !diving) {
        let e = store.entries.get(p.key);
        if (e === undefined) {
          e = { w: 0, hold: 0, touched: 0, moved: -1e9 };
          store.entries.set(p.key, e);
        }
        e.touched = frame;
        e.hold = NOSE_STAY;
        e.w = Math.min(1, e.w + step / NOSE_IN);
      }
      // A step away: from one who has not been moved by something else.
      if (stepper !== null && awayD > 1e-6 && !p.seated && p.fixed !== true) {
        const away = awayBy;
        const m = mindOf(set, p.key);
        const e = store.entries.get(p.key);
        const idle = m.dur === 0 && m.ox === 0 && m.oz === 0 && m.dive < 0;
        if (idle && now - (e?.moved ?? -1e9) >= AWAY_AGAIN && now - m.bumped > 2 && now - m.leapt > 2) {
          const ax = (px - stepper.x) / awayD, az = (pz - stepper.z) / awayD;
          const goes = blocked === undefined ? away : clearAlong(blocked, px, pz, ax, az, away);
          const ent = e ?? { w: 0, hold: 0, touched: 0, moved: -1e9 };
          ent.moved = now;
          if (e === undefined) store.entries.set(p.key, ent);
          if (goes > 0.05) move(m, ax * goes, az * goes, AWAY_SECONDS, 0, AWAY_LEAN, ax, az, AWAY_STAY);
        }
      }
      // A word, within the greeting's limits. A strong smell turns the greeting just said into a remark.
      if (speaker !== null) {
        const table = tableOf(speaker);
        if (table !== null) {
          const m = mindOf(set, p.key);
          const greetedNow = m.greeted === now && speaker.smell === 2;
          if ((now - m.greeted >= GREET_AGAIN && now - set.lastGreeting >= GREET_GAP) || greetedNow) {
            // Not everyone, and not at once: the same ones each time; the rest are asked again a few seconds later.
            if (chance(p.key, 41 + m.lines) < CHANCE_REMARK || greetedNow) {
              sayLine(set, p, lineOf(table, p.key, m.lines++), "greeting");
              m.greeted = now;
              set.lastGreeting = now;
            } else m.greeted = now - GREET_AGAIN + 6;
          }
        }
      }
    }
  }
  // Hands come down on those no smell is near.
  for (const [key, e] of store.entries) {
    if (e.touched !== frame) {
      if (e.hold > 0) e.hold -= step;
      else e.w = Math.max(0, e.w - step / NOSE_OUT);
    }
    if (e.w === 0 && e.hold <= 0 && now - e.moved > AWAY_AGAIN) store.entries.delete(key);
  }
}
