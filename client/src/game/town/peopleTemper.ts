/**
 * What the town's people do when the player pushes them too far: the screen's own, as the other reactions are (`peopleReact.ts`), each player
 * seeing their own. It moves a person through that file's records (a move off their schedule, a turn, a clip played once as the dive is, a
 * line) and says what the player's own body is held and pushed by (`PlayerPush`, which the game applies to the commands it sends:
 * `playerPush.ts`).
 *
 * - **The player is held out of people.** A person is a body: within `HOLD_NEAR` of one, the player's own wish to go toward them is taken away,
 *   and nearer than `HOLD_HARD` they are pressed back out. Walking into someone (`peopleReact.ts`'s bump: they are knocked back a step) also
 *   throws the player back for `BUMP_PUSH` seconds.
 * - **A tackle.** Run into at a sprint (closing at `TACKLE_FROM` or more, within `TACKLE_NEAR`), a person is knocked off their feet the way the
 *   player was going: onto their back if they were hit from the front, onto their front from behind, onto their side from the side (`fallOf`),
 *   the body turned so that the clip's own way is the way they are thrown. The clip is played once and carries them along the ground as the
 *   dive does, as far as a wall lets them (`clearAlong`); where there is no room to fall at all they are thrown against the wall instead and
 *   stay there stunned (`SLAM_STUN`). The player is thrown back off them (`TACKLE_PUSH`).
 * - **Then they run, or they stand their ground.** Back on their feet, a person either runs from the player (`FLEE_FAR` metres, round what
 *   stands in the way, at the `run` clip's own stride) or stays where they are, turned to the player. Which is the person's own (a hash of their
 *   key: `STAND_SHARE` of them stand); one in a room always stands, and so does whoever works there.
 * - **One who stands their ground is angry**: they stay turned to the player, say so now and then, and shove the player off whenever they come
 *   within `SHOVE_NEAR`: the `shove` clip, and at its moment of contact the player is thrown back for `SHOVE_PUSH` seconds. They stay angry
 *   until the player has kept `CALM_FAR` away for `CALM_AFTER` seconds, or for `ANGRY_MOST` at the longest.
 * - **Whoever is with them is angry too**, whether the one who was hit runs or not: the one they stand or walk with, and, where it happens in a
 *   shop, whoever works there, who tells the player to leave.
 * - **Pushed once too often.** A person walked into for the third time (`FED_UP_AT`) within `COUNT_FORGET` seconds has, more likely than not
 *   (`FED_UP_CHANCE`), had enough: they are angry from then on and shove at once. `provoke` is the same for any other cause.
 *
 * Pure arithmetic over records; nothing is thrown or left not a number whatever `dt` is.
 */
import { FED_UP, FLEEING, FRIEND_ANGRY, SHOVING, STAFF_ANGRY, STANDING, TACKLED } from "../peopleWords.js";
import { BODY, LIE_REACH, actSpec, chance, clearAlong, lineOf, mindOf, move, nudgeOf, say, wrap, type ActId, type Mind, type Nudge, type ReactPlayer, type ReactSet, type Seen } from "./peopleReact.js";

/** How near the player's middle is to a person's when their wish to go nearer is taken (m), and nearer than which they are pressed back out. */
export const HOLD_NEAR = 0.92, HOLD_HARD = 0.78;
/** How long the player is thrown back for by walking into someone, by a tackle and by a shove (s). */
export const BUMP_PUSH = 0.1, TACKLE_PUSH = 0.16, SHOVE_PUSH = 0.3;
/** A tackle: how fast the player must be closing (m/s: a walk's top speed is 5.25, a sprint's 7) and how near (m). */
export const TACKLE_FROM = 6, TACKLE_NEAR = 0.95;
/** The least of a fall's own way there must be room for, or they are thrown against the wall instead; how far and how fast that is (m, s), how long they stay stunned (s), and how far they lean. */
export const FALL_LEAST = 0.45, SLAM_MOST = 1.1, SLAM_SECONDS = 0.2, SLAM_STUN = 1.1, SLAM_LEAN = 0.18;
/** How long a body takes to turn the way its fall wants it (s). */
export const FALL_TURN = 0.12;
/** The share of people who stand their ground. */
export const STAND_SHARE = 0.55;
/** A flight: how far in all (m), how far at one go (m), the least worth going (m), the speed where the models hold no `run` (m/s), and how long they stay where it left them (s). */
export const FLEE_FAR = 11, FLEE_LEG = 3.5, FLEE_LEAST = 1, RUN_SPEED = 3.2, FLEE_STAY = 5;
/** The ways a flight is tried, off straight away from the player (rad). */
const FLEE_WAYS: readonly number[] = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9];
/** A shove: how near the player must come (m), the seconds between two, how far its push reaches (m), and when in it the hands land where the models hold no `shove` (s). */
export const SHOVE_NEAR = 1.35, SHOVE_AGAIN = 1.7, SHOVE_REACH = 1.7, SHOVE_CONTACT = 0.25;
/** Anger: the seconds between two of an angry person's lines and how near the player must be for one (m); how far and how long the player must keep away to be let be, and the longest anyone stays angry (s). */
export const WARN_GAP: readonly [number, number] = [3.5, 6.5], WARN_NEAR = 7, CALM_FAR = 9, CALM_AFTER = 8, ANGRY_MOST = 45;
/** Walked into: how many times within how many seconds is once too often, and how likely they are to have had enough at that count and at each one after. */
export const FED_UP_AT = 3, COUNT_FORGET = 45, FED_UP_CHANCE: readonly [number, number] = [0.7, 0.95];

/** What holds and pushes the player's own body this frame. */
export type PlayerPush = {
  /** The people in the way: for each, the unit way from them to the player, and how hard they are pressed out along it (0 to 1). */
  readonly holds: { x: number; z: number; press: number }[];
  /** A throw: its unit way, and the seconds left of it. */
  tx: number; tz: number; left: number;
};

export function newPush(): PlayerPush {
  return { holds: [], tx: 0, tz: 0, left: 0 };
}

type Temper = {
  /** Calm; knocked down (the fall is playing); thrown against a wall; running; standing their ground. */
  state: "calm" | "down" | "slammed" | "fleeing" | "angry";
  /** When (the set's clock) the state began. */
  since: number;
  /** Whether they stand their ground once they are up, and why they are angry: for themselves, for the one they are with, or as the one who works there. */
  stand: boolean;
  why: "self" | "friend" | "staff";
  /** Where in the world they are held while they are angry or run (their schedule may walk on under them). */
  wx: number; wz: number; held: boolean;
  /** A flight: metres left of it, the leg in hand (its way, its metres left), and the yaw of it. */
  flee: number; lx: number; lz: number; leg: number;
  /** A shove: when it began, and whether its hands have landed. */
  shoved: number; landed: boolean;
  /** When they last said an angry line, and when the next is due after it. */
  warned: number; gap: number;
  /** How long the player has kept away (s). */
  away: number;
  /** The bumps of theirs that have been counted (`Mind.bumps`), how many count now, and when the last was. */
  bumps: number; count: number; countAt: number;
  stamp: number;
};

export type TemperSet = { readonly people: Map<number, Temper>; readonly push: PlayerPush; clock: number; stamp: number };

export function newTemper(): TemperSet {
  return { people: new Map(), push: newPush(), clock: 0, stamp: 0 };
}

/** What the world is to this: where nobody can stand, and what the models hold of the run and the shove (null where they hold none). */
export type TemperWorld = {
  readonly blocked: (x: number, z: number) => boolean;
  /** The run's ground speed at a body of scale 1 (m/s). */
  readonly run: number | null;
  /** When in the shove the hands land (s). */
  readonly contact: number | null;
};

function temperOf(set: TemperSet, key: number): Temper {
  let t = set.people.get(key);
  if (t === undefined) {
    t = { state: "calm", since: 0, stand: true, why: "self", wx: 0, wz: 0, held: false, flee: 0, lx: 0, lz: 1, leg: 0, shoved: -1e9, landed: true, warned: -1e9, gap: 0, away: 0, bumps: 0, count: 0, countAt: -1e9, stamp: set.stamp };
    set.people.set(key, t);
  }
  return t;
}

/** The state a person is in, for whoever asks (a test, the console): "calm" for one this has no record of. */
export function temperState(set: TemperSet, key: number): Temper["state"] {
  return set.people.get(key)?.state ?? "calm";
}

/**
 * Which fall a body facing `yaw` takes, thrown the unit way (`ax`, `az`), and the yaw it is turned to so that the clip's own way is that way:
 * thrown backward they land on their back, forward on their front, to a side on that side.
 */
export function fallOf(yaw: number, ax: number, az: number): { act: ActId; yaw: number } {
  // The way they face, and their right (yaw 0 faces +z, growing toward +x).
  const along = ax * Math.sin(yaw) + az * Math.cos(yaw);
  const across = ax * Math.cos(yaw) - az * Math.sin(yaw);
  const way = Math.atan2(ax, az);
  if (Math.abs(along) >= Math.abs(across)) return along < 0 ? { act: "fall_back", yaw: way + Math.PI } : { act: "fall_front", yaw: way };
  return across > 0 ? { act: "fall_right", yaw: way - Math.PI / 2 } : { act: "fall_left", yaw: way + Math.PI / 2 };
}

const scratch: Nudge = { dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false };

/** The yaw a person has now: their schedule's, and whatever turn is on them. */
function yawNow(react: ReactSet, p: Seen): number {
  scratch.yaw = 0;
  return nudgeOf(react, p.key, p.yaw, scratch) ? p.yaw + scratch.yaw : p.yaw;
}

/** Turns a person to a yaw from now on (until something else turns them), for `seconds`: a turn of any size from one already made is eased, not jumped. */
function face(m: Mind, yaw: number, seconds: number): void {
  if (m.turned >= 1 && m.blend >= 1 && Math.abs(wrap(yaw - m.turnTo)) > 0.35) {
    m.turnFrom = m.turnTo;
    m.blend = 0;
  }
  m.turnTo = yaw;
  m.turnLeft = Math.max(m.turnLeft, seconds);
}

/** Throws the player the unit way (`x`, `z`) for `seconds`, unless a longer throw is in hand. */
function shoveOff(push: PlayerPush, x: number, z: number, seconds: number): void {
  if (push.left > seconds) return;
  push.tx = x;
  push.tz = z;
  push.left = seconds;
}

/** Makes a person angry at the player, to stand their ground: from now, held where they are. */
function anger(set: TemperSet, react: ReactSet, p: Seen, why: Temper["why"], table: readonly string[] | null): void {
  const t = temperOf(set, p.key);
  if (t.state === "down" || t.state === "slammed") {
    // (Down already: they get up angry.)
    t.stand = true;
    return;
  }
  const m = mindOf(react, p.key);
  const fresh = t.state !== "angry";
  t.state = "angry";
  t.why = fresh || why !== "friend" ? why : t.why;
  if (fresh) {
    t.since = set.clock;
    t.wx = p.x + m.ox;
    t.wz = p.z + m.oz;
    t.held = true;
    t.away = 0;
    m.dur = 0;
    m.hop = 0;
    m.lean = 0;
    m.home = false;
    m.run = false;
  }
  if (table !== null && set.clock - t.warned > 1.2) {
    say(react, p, lineOf(table, p.key, m.lines++), "angry");
    t.warned = set.clock;
    t.gap = WARN_GAP[0] + (WARN_GAP[1] - WARN_GAP[0]) * chance(p.key, m.lines + 23);
  }
}

/** What an angry person says, by why they are angry. */
const wordsOf = (t: Temper): readonly string[] => (t.why === "staff" ? STAFF_ANGRY : t.why === "friend" ? FRIEND_ANGRY : STANDING);

/** Whoever is with a person the player has gone for is angry too: the one they stand or walk with, and whoever works in the same shop. */
function angerOthers(set: TemperSet, react: ReactSet, people: readonly Seen[], p: Seen): void {
  for (const q of people) {
    if (q.key === p.key) continue;
    const friend = q.key === p.partner || q.partner === p.key;
    // (Whoever works there minds what happens in their shop, not what happens on the street outside its glass.)
    const staff = q.staff === true && q.place !== undefined && q.place >= 0 && q.place === p.place && q.sheltered && p.sheltered;
    if (!friend && !staff) continue;
    anger(set, react, q, staff ? "staff" : "friend", staff ? STAFF_ANGRY : FRIEND_ANGRY);
  }
}

/**
 * Makes a person have had enough of the player, whatever the cause (walked into once too often; a light kept in their face): angry from now,
 * with a word, and those with them too. One who is on the ground already, or running, is left as they are.
 */
export function provoke(set: TemperSet, react: ReactSet, people: readonly Seen[], p: Seen): void {
  const t = temperOf(set, p.key);
  if (t.state === "fleeing" || t.state === "down" || t.state === "slammed") return;
  anger(set, react, p, p.staff === true ? "staff" : "self", p.staff === true ? STAFF_ANGRY : FED_UP);
  angerOthers(set, react, people, p);
}

/** Knocks a person down the unit way (`ax`, `az`) from where they are, or throws them against the wall where there is no room to fall. */
function knockDown(set: TemperSet, react: ReactSet, world: TemperWorld, p: Seen, ax: number, az: number): void {
  const m = mindOf(react, p.key);
  const t = temperOf(set, p.key);
  const px = p.x + m.ox;
  const pz = p.z + m.oz;
  const fall = fallOf(yawNow(react, p), ax, az);
  const spec = actSpec(react, fall.act);
  const total = spec === null ? 0 : (spec.travel[spec.travel.length - 1] as number);
  // As far as the fall goes with room for the body lying at its end.
  const room = clearAlong(world.blocked, px, pz, ax, az, total + LIE_REACH) - LIE_REACH;
  m.dur = 0;
  m.hop = 0;
  m.lean = 0;
  m.home = false;
  m.run = false;
  m.turnLeft = 0;
  t.held = false;
  t.since = set.clock;
  // One in a room always stands their ground (there is nowhere to run), and so does whoever works there.
  t.stand = p.sheltered || p.fixed === true || p.staff === true || chance(p.key, 71) < STAND_SHARE;
  t.why = p.staff === true ? "staff" : "self";
  if (spec !== null && room >= Math.min(total, FALL_LEAST)) {
    m.dive = 0;
    m.act = fall.act;
    m.afrom = yawNow(react, p);
    m.reach = Math.min(total, room);
    m.wx = px;
    m.wz = pz;
    m.dvx = ax;
    m.dvz = az;
    m.dyaw = fall.yaw;
    m.stay = 1e6;
    t.state = "down";
  } else {
    // Against the wall: thrown as far as it lets them, and stunned there.
    const goes = clearAlong(world.blocked, px, pz, ax, az, SLAM_MOST + BODY) - BODY;
    const by = Math.max(0, goes);
    move(m, m.ox + ax * by, m.oz + az * by, SLAM_SECONDS, 0, by > 0.3 ? SLAM_LEAN : 0, ax, az, 1e6);
    face(m, Math.atan2(-ax, -az), SLAM_STUN);
    t.state = "slammed";
  }
  m.bumped = set.clock;
  say(react, p, lineOf(TACKLED, p.key, m.lines++), "angry");
  t.warned = set.clock;
  t.gap = 1.5;
}

/** Back on their feet: to their flight, or to their ground. */
function rise(set: TemperSet, react: ReactSet, p: Seen, player: ReactPlayer | null): void {
  const t = temperOf(set, p.key);
  const m = mindOf(react, p.key);
  t.wx = p.x + m.ox;
  t.wz = p.z + m.oz;
  t.held = true;
  t.since = set.clock;
  t.away = 0;
  if (t.stand || player === null) {
    t.state = "angry";
    say(react, p, lineOf(wordsOf(t), p.key, m.lines++), "angry");
  } else {
    t.state = "fleeing";
    t.flee = FLEE_FAR;
    t.leg = 0;
    say(react, p, lineOf(FLEEING, p.key, m.lines++), "angry");
  }
  t.warned = set.clock;
  t.gap = WARN_GAP[0] + (WARN_GAP[1] - WARN_GAP[0]) * chance(p.key, m.lines + 23);
}

/** Lets a person be: they go back to where their schedule has them, at a walk, after `stay` seconds. */
function calm(t: Temper, m: Mind, stay: number): void {
  t.state = "calm";
  t.held = false;
  t.count = 0;
  m.run = false;
  m.stay = stay;
}

/**
 * One frame, before `stepReact`'s own: `people` are those drawn now, where their schedule has them; `player` the local player, or null. What the
 * player is held and pushed by is left in `set.push`.
 */
export function stepTemper(set: TemperSet, react: ReactSet, people: readonly Seen[], player: ReactPlayer | null, dt: number, world: TemperWorld): void {
  const step = dt > 0 && dt < 0.25 ? dt : dt >= 0.25 ? 0.25 : 0;
  set.clock += step;
  set.stamp++;
  const now = set.clock;
  const push = set.push;
  push.holds.length = 0;
  push.left = Math.max(0, push.left - step);
  const onFoot = player !== null && player.onFoot;
  const speed = player === null ? 0 : Math.hypot(player.vx, player.vz);

  for (const p of people) {
    const m0 = react.minds.get(p.key);
    let t = set.people.get(p.key);
    if (t !== undefined) t.stamp = set.stamp;
    const px = p.x + (m0?.ox ?? 0);
    const pz = p.z + (m0?.oz ?? 0);
    const rx = player === null ? 0 : px - player.x;
    const rz = player === null ? 0 : pz - player.z;
    const d = Math.hypot(rx, rz);
    const near = onFoot && player !== null && Math.abs(p.y - player.y) <= 1.6;
    // On the ground (a fall or a dive is playing): nobody is held out of them, shoved by them or runs into them again.
    const lying = m0 !== undefined && m0.dive >= 0 && m0.act !== "shove";

    // Run into at a sprint: knocked down.
    if (near && !lying && !p.seated && d < TACKLE_NEAR && speed >= TACKLE_FROM && (t === undefined || (t.state !== "down" && t.state !== "slammed"))) {
      const closing = d > 1e-6 ? ((player as ReactPlayer).vx * rx + (player as ReactPlayer).vz * rz) / d : speed;
      if (closing >= TACKLE_FROM) {
        const ax = (player as ReactPlayer).vx / speed;
        const az = (player as ReactPlayer).vz / speed;
        knockDown(set, react, world, p, ax, az);
        angerOthers(set, react, people, p);
        shoveOff(push, -ax, -az, TACKLE_PUSH);
        continue;
      }
    }

    // Walked into: the player is thrown back a little; and once too often is once too often.
    if (m0 !== undefined) {
      if (t === undefined && m0.bumps > 0) t = temperOf(set, p.key);
      if (t !== undefined && m0.bumps > t.bumps) {
        t.count = now - t.countAt > COUNT_FORGET ? 1 : t.count + 1;
        t.countAt = now;
        t.bumps = m0.bumps;
        if (near && d > 1e-6) shoveOff(push, -rx / d, -rz / d, BUMP_PUSH);
        if (t.state === "calm" && t.count >= FED_UP_AT && chance(p.key, t.count * 13 + 5) < (t.count === FED_UP_AT ? FED_UP_CHANCE[0] : FED_UP_CHANCE[1])) {
          provoke(set, react, people, p);
          // (And they shove at once.)
          t.shoved = -1e9;
        }
      }
    }

    if (t !== undefined && t.state !== "calm") {
      const m = mindOf(react, p.key);
      // Nobody who is angry, down or running greets the detective or chats, or says the word of one walked into.
      m.bumped = now;
      // Out of a car's way (a dive, a hop): that is let run, and where it leaves them is where they are held.
      const dodging = (m.dive >= 0 && m.act === "dive") || (m.dur > 0 && m.hop > 0);
      if (dodging && (t.state === "fleeing" || t.state === "angry")) {
        t.wx = p.x + m.ox;
        t.wz = p.z + m.oz;
        t.leg = 0;
      } else if (t.state === "down") {
        if (m.dive < 0) rise(set, react, p, player);
      } else if (t.state === "slammed") {
        if (now - t.since >= SLAM_STUN) rise(set, react, p, player);
      } else if (t.state === "fleeing") {
        // Held to the world: their schedule may walk on under them.
        m.dur = 0;
        m.stay = 1e6;
        if (t.leg <= 0 && t.flee > 0 && player !== null) {
          // The next leg: straight away from the player, or as near that as the walls let them.
          const away = Math.atan2(t.wx - player.x, t.wz - player.z);
          let best = 0;
          for (const off of FLEE_WAYS) {
            const wx = Math.sin(away + off);
            const wz = Math.cos(away + off);
            const goes = clearAlong(world.blocked, t.wx, t.wz, wx, wz, Math.min(FLEE_LEG, t.flee) + BODY) - BODY;
            if (goes > best + 1e-6) {
              best = goes;
              t.lx = wx;
              t.lz = wz;
            }
            if (goes >= Math.min(FLEE_LEG, t.flee)) break;
          }
          if (best >= FLEE_LEAST) t.leg = best;
          else t.flee = 0;
        }
        if (t.leg > 0) {
          const go = Math.min(t.leg, (world.run ?? RUN_SPEED) * p.scale * step);
          t.wx += t.lx * go;
          t.wz += t.lz * go;
          t.leg -= go;
          t.flee -= go;
          if (t.leg <= 1e-6) t.leg = 0;
          m.run = true;
          face(m, Math.atan2(t.lx, t.lz), 0.4);
        } else if (t.flee <= 0) {
          // Far enough (or cornered): they stop, look back, and in a while go about their day.
          m.run = false;
          if (player !== null) face(m, Math.atan2(player.x - t.wx, player.z - t.wz), FLEE_STAY);
          calm(t, m, FLEE_STAY);
        }
        m.ox = t.wx - p.x;
        m.oz = t.wz - p.z;
      } else {
        // Angry: where they are, turned to the player.
        if (t.held && m.dive < 0) {
          m.dur = 0;
          m.ox = t.wx - p.x;
          m.oz = t.wz - p.z;
        }
        m.stay = 1e6;
        if (player !== null) {
          const toYaw = Math.atan2(player.x - px, player.z - pz);
          if (m.dive < 0) face(m, toYaw, 0.5);
          if (near && now - t.warned >= t.gap && d <= WARN_NEAR && m.dive < 0) {
            say(react, p, lineOf(wordsOf(t), p.key, m.lines++), "angry");
            t.warned = now;
            t.gap = WARN_GAP[0] + (WARN_GAP[1] - WARN_GAP[0]) * chance(p.key, m.lines + 23);
          }
          // Too near: shoved off.
          if (near && !p.seated && m.dive < 0 && d <= SHOVE_NEAR && now - t.shoved >= SHOVE_AGAIN) {
            t.shoved = now;
            t.landed = false;
            if (actSpec(react, "shove") !== null) {
              m.afrom = yawNow(react, p);
              m.dive = 0;
              m.act = "shove";
              m.reach = 0;
              m.wx = px;
              m.wz = pz;
              m.dvx = Math.sin(toYaw);
              m.dvz = Math.cos(toYaw);
              m.dyaw = toYaw;
            }
            // (With the word of the shove, unless they have only just said why they are angry.)
            if (now - t.warned > 1) {
              say(react, p, lineOf(SHOVING, p.key, m.lines++), "angry");
              t.warned = now;
            }
          }
          // The hands land: the player goes back, if they are still there.
          if (!t.landed && now - t.shoved >= (world.contact ?? SHOVE_CONTACT)) {
            t.landed = true;
            if (near && d <= SHOVE_REACH && d > 1e-6) shoveOff(push, -rx / d, -rz / d, SHOVE_PUSH);
          }
          // Let be once the player has kept away, or after long enough.
          t.away = d >= CALM_FAR || !near ? t.away + step : 0;
          if (t.away >= CALM_AFTER || (now - t.since >= ANGRY_MOST && d > SHOVE_REACH * 2)) calm(t, m, 1.5);
        } else if (now - t.since >= CALM_AFTER) calm(t, m, 1.5);
      }
    }

    // A body in the way: the player's wish to go into it is taken, and deeper they are pressed out.
    // (One of a designed room's people has a block of their own there, made with the furniture.)
    if (near && !lying && p.fixed !== true && d < HOLD_NEAR && push.holds.length < 4) {
      const nx = d > 1e-6 ? -rx / d : 0;
      const nz = d > 1e-6 ? -rz / d : 1;
      push.holds.push({ x: nx, z: nz, press: Math.min(1, Math.max(0, (HOLD_HARD - d) / 0.2)) });
    }
  }

  // One who has been out of sight a while and is calm is forgotten.
  if (set.stamp % 240 === 0) {
    for (const [key, t] of set.people) if (t.stamp < set.stamp - 3600 && t.state === "calm") set.people.delete(key);
  }
}
