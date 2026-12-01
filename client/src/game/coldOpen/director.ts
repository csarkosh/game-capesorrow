/**
 * The cold open's director: where the creature stands, when it moves, its glow, and the scene's beats, as pure logic with no renderer. The
 * session's side steps it once a frame with the eye as the camera has it (`coldScene.ts`), and the renderer's part draws what it says
 * (`creatureParts.ts`).
 *
 * **The beats**, in time played (the controls engaged and the player standing; nothing counts under the opening's cover or paused):
 * - **The walk**, to `omenAt` (0:35): nothing.
 * - **The omen** at 0:35: a beat with the place the creature will first stand, as near as it can be chosen then (sound before sight).
 * - **The first sighting**, `firstAfterOmen` later (about 0:45): appearance 1, placed at the ladder's first rung, ahead and out of sight,
 *   chosen where it will be seen down a side street from a crossing on the player's way.
 * - **Wherever you run**: once it has been seen and then unseen for `loseAfter` (1.5 s), it is gone, and appears again at the next rung,
 *   ahead and out of sight. An appearance not yet seen that the player has turned or walked away from is moved, unseen, to the same rung
 *   ahead (no beat: it was never seen).
 * - **The trigger**: the fifth appearance, or `capAt` (1:50) whatever happened. Then, the next time it is unseen (once it has been seen,
 *   or at once past the cap), **the lull**; at the latest at `hardCapAt` (2:00), even under the player's eyes.
 * - **The catch**: in the lull, when the player turns toward where it stands, having faced away (`catchTurn`), or it is in sight again, or
 *   after `catchWait` (4 s).
 *   A player who comes within `nearest` (30 m) of it while it is seen is caught at once: it is never seen nearer.
 *
 * **Its rules:**
 * - **Placement** on a spot of the town's street graph (`spots`): its distance from the player within `tolerance` of the rung (never under
 *   `nearest`), its bearing within `cone` (40°) of the way the player moves, or faces when standing (so never behind), and out of sight as
 *   it arrives (`figureShows` with a margin: the frame widened and the figure fattened). Among those, the nearest to the rung and to the way
 *   ahead, a junction rather than a street's middle, and above all one in sight from one of the next crossings the player comes to. In a
 *   low town a ten-metre figure ahead is in sight from most of the street, so while nothing is free it waits for the player to look away;
 *   where nothing has been free for 3 s the distance may be `wideTolerance` off the rung, and for `wideAfter` (6 s) the bearing within
 *   `wideCone` (75°): to the side, down a side street, and still never behind and never in view.
 * - **Seen** is in the frame and not hidden by the buildings (the 2.5D test the town hands in, `blocked`), within `seenRange` of the eye:
 *   further, the fog takes it, and it counts as unseen. A handful of points over its body are tested (feet, legs, hips, shoulders, head,
 *   hands).
 * - **It never moves while seen.**
 * - **Its glow** stands `CARD_BEHIND` metres behind it on the line from the eye through it, at the height the eye sees its middle against,
 *   facing the eye, and fades in over `cardFade` (1 s) at each appearance.
 *
 * Escapes end the same way: with no spot ahead (out at sea, off the map) nothing is placed, and the cap still brings the lull and the catch.
 */

import { CARD } from "./glow.js";

/** The director's numbers. Distances in metres, times in seconds of play, angles in degrees. */
export const DIRECTOR = Object.freeze({
  omenAt: 35,
  firstAfterOmen: 10,
  /** The appearances' distances, in order: the fifth is the trigger. */
  ladder: Object.freeze([110, 80, 60, 45, 32]) as readonly number[],
  nearest: 30,
  cone: 40,
  /** Where nothing in the cone has been free for `wideAfter` seconds, the cone it widens to: still ahead, never behind, never in view. */
  wideCone: 75,
  wideAfter: 6,
  loseAfter: 1.5,
  cardFade: 1,
  capAt: 110,
  hardCapAt: 120,
  /** How long it is unseen before the lull is taken to begin: a turn away, not a flicker. */
  lullAfterUnseen: 0.5,
  catchWait: 4,
  catchTurn: 40,
  seenRange: 170,
  /** How far from a rung a spot may be, as a share of it; and as far as it may be when nothing nearer the rung is free. */
  tolerance: 0.15,
  wideTolerance: 0.35,
  /** A speed under this is standing: the facing decides "ahead". */
  moving: 0.8,
  /** The placing is tried again this often while no spot is free. */
  retry: 0.25,
  /** The eye's height over the ground, for the lookout's line of sight. */
  eye: 1.6,
});

export type DirectorTuning = typeof DIRECTOR;

/** The creature's height, metres (its crown over its soles: `creatureGeometry`). */
export const CREATURE_HEIGHT = 9.9;
/** How far behind the creature its glow stands, metres, as the street film's card. */
export const CARD_BEHIND = CARD.behind;
/** The share of its height its glow's middle stands behind, as the eye sees it, as the street film's card. */
export const CARD_AIM = CARD.aim;

/** The spots it may stand on: points of the street graph, x and z, and whether each is a junction. */
export type Spots = { readonly x: Float64Array; readonly z: Float64Array; readonly junction: Uint8Array; readonly count: number };

/** What the director reads of the town. */
export type DirectorTown = {
  readonly spots: Spots;
  groundAt(x: number, z: number): number;
  /** Whether the buildings hide the point from the eye (`sightBlocked`). */
  blocked(ex: number, ey: number, ez: number, px: number, py: number, pz: number): boolean;
  /** The crossings the player at (`x`, `z`) comes to going along (`dx`, `dz`), nearest first (none off the streets). */
  crossingsAhead(x: number, z: number, dx: number, dz: number): readonly { x: number; z: number }[];
};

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

/** What the renderer's part draws: the creature, its glow (with how far it has faded in) and the eye they were placed for. */
export type Stage = { creature: Placed | null; card: (Placed & { alpha: number }) | null; eye: { x: number; y: number; z: number } };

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
  trigger: "fifth" | "time" | null;
  lullFor: number;
  creature: Placed | null;
  card: number;
  ahead: "moving" | "facing";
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

/** A stage with nothing on it. */
export function emptyStage(): Stage {
  return { creature: null, card: null, eye: { x: 0, y: 0, z: 0 } };
}

/** A director for `town`; it writes `stage` (emptied as it starts), which the renderer's part reads. */
export function createDirector(town: DirectorTown, tuning: DirectorTuning = DIRECTOR, stage: Stage = emptyStage()): Director {
  stage.creature = null;
  stage.card = null;
  const beats: Beat[] = [];
  let phase: Phase = "walk";
  let played = 0;
  let omenAt = 0;
  /** The rung the creature stands at (an index of the ladder), -1 before the first. */
  let rung = -1;
  let seen = false;
  let sighted = false;
  let unseenFor = 0;
  let moved = 0;
  let trigger: "fifth" | "time" | null = null;
  let lullFor = 0;
  let turnedAway = false;
  let nextTry = 0;
  /** When the placing of the next appearance began to fail: past a few seconds, the wider tolerance. */
  let failingSince: number | null = null;
  let forced = false;
  let lastX = NaN;
  let lastZ = NaN;
  let velX = 0;
  let velZ = 0;
  let px = 0;
  let pz = 0;
  let yaw = 0;

  const ahead = (): { x: number; z: number; moving: boolean } => {
    const s = Math.hypot(velX, velZ);
    if (s >= tuning.moving) return { x: velX / s, z: velZ / s, moving: true };
    return { x: Math.sin(yaw), z: Math.cos(yaw), moving: false };
  };

  /** Whether the creature where it stands is still somewhere it may be: ahead, and between the nearest and the rung's widest. */
  const stillAhead = (c: Placed): boolean => {
    const dx = c.x - px;
    const dz = c.z - pz;
    const d = Math.hypot(dx, dz);
    const way = ahead();
    if (d < tuning.nearest || d > (tuning.ladder[rung] ?? 0) * (1 + tuning.wideTolerance)) return false;
    return (dx * way.x + dz * way.z) / d >= Math.cos(tuning.cone * DEG);
  };

  /** The best free spot for rung `r`, or null: see the header. */
  const choose = (r: number, view: DirectorView, wide: boolean, wider = false): Placed | null => {
    const want = tuning.ladder[r] as number;
    const tol = wide ? tuning.wideTolerance : tuning.tolerance;
    const low = Math.max(tuning.nearest, want * (1 - tol));
    const high = want * (1 + tol);
    const way = ahead();
    const cone = wider ? tuning.wideCone : tuning.cone;
    const cosCone = Math.cos(cone * DEG);
    const s = town.spots;
    const found: { i: number; d: number; score: number }[] = [];
    for (let i = 0; i < s.count; i++) {
      const dx = (s.x[i] as number) - px;
      const dz = (s.z[i] as number) - pz;
      const d = Math.hypot(dx, dz);
      if (d < low || d > high) continue;
      const cos = (dx * way.x + dz * way.z) / d;
      if (cos < cosCone) continue;
      const angle = Math.acos(Math.min(1, cos)) / DEG;
      found.push({ i, d, score: Math.abs(d - want) / want + (0.5 * angle) / cone - (s.junction[i] === 1 ? 0.15 : 0) });
    }
    found.sort((a, b) => a.score - b.score || a.i - b.i);
    const looks = town.crossingsAhead(px, pz, way.x, way.z).map((c) => ({ x: c.x, y: town.groundAt(c.x, c.z) + tuning.eye, z: c.z }));
    let fallback: Placed | null = null;
    let tried = 0;
    for (const f of found) {
      const x = s.x[f.i] as number;
      const z = s.z[f.i] as number;
      const y = town.groundAt(x, z);
      if (figureShows(town, view, x, y, z, true, tuning.seenRange)) continue;
      const placed: Placed = { x, y, z, yaw: Math.atan2(px - x, pz - z) };
      // In sight from where the player will soon stand: it will be found.
      for (const l of looks) {
        if (Math.hypot(x - l.x, z - l.z) > tuning.seenRange) continue;
        if (!town.blocked(l.x, l.y, l.z, x, y + 5.5, z) || !town.blocked(l.x, l.y, l.z, x, y + 9.6, z)) return placed;
      }
      fallback ??= placed;
      if (++tried >= 24) break;
    }
    return fallback;
  };

  const place = (r: number, view: DirectorView): boolean => {
    if (played < nextTry) return false;
    nextTry = played + tuning.retry;
    failingSince ??= played;
    const failing = played - failingSince;
    const c = choose(r, view, failing > 3, failing > tuning.wideAfter);
    if (c === null) return false;
    failingSince = null;
    stage.creature = c;
    stage.card = { x: c.x, y: c.y, z: c.z, yaw: 0, alpha: 0 };
    rung = r;
    sighted = false;
    unseenFor = 0;
    return true;
  };

  const appear = (r: number, view: DirectorView): boolean => {
    if (!place(r, view)) return false;
    const c = stage.creature as Placed;
    beats.push({ kind: "appearance", n: r + 1, x: c.x, y: c.y, z: c.z, distance: Math.hypot(c.x - px, c.z - pz) });
    if (r === tuning.ladder.length - 1) {
      phase = "armed";
      trigger = "fifth";
    }
    return true;
  };

  const caught = (why: "turned" | "waited" | "near"): void => {
    phase = "caught";
    const c = stage.creature;
    beats.push({ kind: "catch", why, x: c?.x ?? px, z: c?.z ?? pz });
  };

  const startLull = (): void => {
    phase = "lull";
    lullFor = 0;
    turnedAway = !toward();
    beats.push({ kind: "lull" });
  };

  /** Whether the player faces within `catchTurn` of where it stands. */
  const toward = (): boolean => {
    const c = stage.creature;
    if (c === null) return false;
    const dx = c.x - px;
    const dz = c.z - pz;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return true;
    return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d >= Math.cos(tuning.catchTurn * DEG);
  };

  /** The glow on the line from the eye through the creature, facing the eye, fading in. */
  const placeCard = (dt: number): void => {
    const c = stage.creature;
    const card = stage.card;
    if (c === null || card === null) return;
    const e = stage.eye;
    const dx = c.x - e.x;
    const dz = c.z - e.z;
    const d = Math.hypot(dx, dz);
    const ux = d > 1e-6 ? dx / d : Math.sin(c.yaw + Math.PI);
    const uz = d > 1e-6 ? dz / d : Math.cos(c.yaw + Math.PI);
    card.x = c.x + ux * CARD_BEHIND;
    card.z = c.z + uz * CARD_BEHIND;
    const aimY = c.y + CARD_AIM * CREATURE_HEIGHT;
    card.y = d > 1e-6 ? e.y + ((aimY - e.y) * (d + CARD_BEHIND)) / d : aimY;
    card.yaw = Math.atan2(e.x - card.x, e.z - card.z);
    if (dt > 0) card.alpha = Math.min(1, card.alpha + dt / tuning.cardFade);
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
        if (Math.hypot(vx, vz) < 20) {
          const k = 1 - Math.exp(-dt / 0.5);
          velX += (vx - velX) * k;
          velZ += (vz - velZ) * k;
        }
      }
      lastX = px;
      lastZ = pz;

      const c = stage.creature;
      seen = c !== null && figureShows(town, input.view, c.x, c.y, c.z, false, tuning.seenRange);
      if (c !== null) {
        if (seen) {
          sighted = true;
          unseenFor = 0;
        } else {
          unseenFor += dt;
        }
      }
      const distance = c === null ? Infinity : Math.hypot(c.x - px, c.z - pz);
      // A forced beat stands until it comes (a move still waits for a spot out of sight).
      const force = forced;

      if (c !== null && seen && distance < tuning.nearest && (phase === "stalk" || phase === "armed" || phase === "lull")) {
        caught("near");
      } else if (phase === "walk") {
        if (played >= tuning.omenAt || force) {
          phase = "omen";
          omenAt = played;
          const probe = choose(0, input.view, true);
          const way = ahead();
          beats.push({ kind: "omen", x: probe?.x ?? px + way.x * 90, z: probe?.z ?? pz + way.z * 90 });
        }
      } else if (phase === "omen") {
        if (played >= tuning.capAt) {
          phase = "armed";
          trigger = "time";
        } else if (played >= omenAt + tuning.firstAfterOmen || force) {
          if (force) nextTry = 0;
          if (appear(0, input.view) && phase === "omen") phase = "stalk";
        }
      } else if (phase === "stalk") {
        if (played >= tuning.capAt) {
          phase = "armed";
          trigger = "time";
        } else if (!seen && c !== null && (unseenFor >= tuning.loseAfter || force)) {
          if (sighted || force) {
            if (force) nextTry = 0;
            appear(rung + 1, input.view);
          } else if (!stillAhead(c) && place(rung, input.view)) {
            moved++;
          }
        }
      } else if (phase === "armed") {
        const lost = !seen && unseenFor >= tuning.lullAfterUnseen;
        if (force || played >= tuning.hardCapAt || c === null || (lost && (sighted || played >= tuning.capAt))) {
          startLull();
        } else if (!seen && !sighted && unseenFor >= tuning.loseAfter && !stillAhead(c) && place(rung, input.view)) {
          moved++;
        }
      } else if (phase === "lull") {
        lullFor += dt;
        const facing = toward();
        if (!facing) turnedAway = true;
        if (force) caught("waited");
        else if (seen || (facing && turnedAway)) caught("turned");
        else if (lullFor >= tuning.catchWait) caught("waited");
      }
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
        ahead: ahead().moving ? "moving" : "facing",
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
  if (s.distance !== null) parts.push(`${Math.round(s.distance)} m off (rung ${s.rung} m)`, s.seen ? "seen" : `unseen ${s.unseenFor.toFixed(1)} s${s.sighted ? "" : ", not yet sighted"}`);
  if (s.trigger !== null) parts.push(`trigger: ${s.trigger}`);
  if (s.phase === "lull") parts.push(`lull ${s.lullFor.toFixed(1)} s`);
  parts.push(`ahead by ${s.ahead}`);
  return parts.join(", ");
}
