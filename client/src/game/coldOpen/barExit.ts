/**
 * The cold open's first seconds, as a script with no engine: she steps out of the bar and looks about as she speaks. The session's side
 * (`coldSide.ts`) plays it, walking her by the commands it hands the engine and setting her look, and hands her the controls at its end.
 *
 * - **The steps**: from the bar's doorway (`START_OUT` out of the wall, facing out), `OUT` metres out onto the sidewalk over `STEPS`
 *   seconds, starting and stopping softly; the door swings shut behind her once she is clear of its sweep (`doorLeaves`, `doorClear`,
 *   `doorOpenAt`), so it never passes through her or her eye.
 * - **The looks**, each timed to her words (`marks`: when, in the scene's seconds, "What?", "And why" and "Something's" begin), each
 *   reaching its look on its mark after `TURN` seconds, starting and stopping softly, and held until the next begins:
 *   - to the nearest red window in sight across the street, at the first mark; where none is in sight, the nearest red window on the way
 *     home (the nearest that lies toward home from where she stops), and with no red window at all, the fronts across the street;
 *   - up to the sky (`SKY` radians over the level) at the second, then down along the empty street, the way away from home, `STREET`
 *     seconds later;
 *   - to home at the third, pitched to its height where one is given (where home is looked at: a flat's middle at half its height, a
 *     house's light; a building up a hill is looked up at). There she stands,
 *     facing home, and the script ends. Where home is out of sight, "home" is the end of the way's first stretch (`coldWorld.ts`).
 * - **The zoom on home** (`openingZoom`): from the turn to home's end at the third mark to her line's end, the lens narrows on it, a slow
 *   push in on a smoothstep in the picture's scale (`scaleEase`) from the game's lens to one that frames home (`ZOOM.frame` metres across at
 *   its distance, never narrower than `ZOOM.lens`: `zoomLens`), by the same clock as the looks (`zoomLensAt`); then, as the controls are hers,
 *   widened back to the game's lens over `ZOOM.widen` seconds of play (`widenLensAt`), eased the same way. The side writes it to the stage.
 *
 * Yaw and pitch are the engine's (`lookSteer.ts`): yaw 0 faces +z, a positive pitch looks down.
 */
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import type { LookTarget } from "./lookSteer.js";

/** One moment of the script: from when (seconds of the scene played), where she stands and where she looks. */
export type BarExitKey = { at: number; pos: { x: number; z: number }; look: LookTarget };

/** The doorway: its middle on the wall's line, the way out of the bar (a unit vector), and the street's ground there, where known. */
export type BarDoor = { x: number; z: number; nx: number; nz: number; y?: number };

/** A red window: where it is, and whether it is in sight from where she stops (absent: taken as in sight). */
export type RedWindow = { x: number; y: number; z: number; seen?: boolean };

/** How far out of the wall she stands in the doorway as the scene starts, and how far out onto the sidewalk she stops, metres. */
export const START_OUT = 0.45;
export const OUT = 2;
/** How long her steps out last, seconds. */
export const STEPS = 2.4;
/** When her line begins, seconds: she has stopped. */
export const LINE_AT = 3;
/** How long each look takes to reach its mark, seconds. */
export const TURN = 1.2;
/** How far up the sky is looked at, radians over the level (the engine's pitch: `-SKY`). */
export const SKY = 0.5;
/** How long after the sky the look comes down along the street, seconds; and how far under the level it rests there, radians. */
export const STREET = 1.6;
const STREET_DOWN = 0.06;
/** Her eye over the ground, metres. */
const EYE = 1.6;
/**
 * The red windows her first look turns to as a person looks, lifting and turning slowly: in sight, `LOOK_NEAR` to `LOOK_FAR` metres from
 * her (the circle the town keeps red, `coldWorld.ts`), and no more than `LOOK_LIFT` radians over or under the level from her eye.
 */
export const LOOK_NEAR = 12;
export const LOOK_FAR = 70;
export const LOOK_LIFT = 0.35;
/** The reach of the red windows her look falls back on where none is as above, metres, about her stop (`redWindows`, `sceneRedFor`). */
export const RED_REACH = 60;
/** With no red window to look at, the fronts across the street: this far out, and this far up. */
const ACROSS = 18;
const ACROSS_UP = 4;
/**
 * The door: open flat out over the sidewalk (its leaves' share of a quarter turn: their edge at the side of her view; 0 shut) until she is
 * clear of its sweep, then swung shut over `DOOR_SHUT` seconds. A doorway wider than `DOOR_PAIR_FROM` is a pair of leaves, hinged at its two jambs, each half its width; she is
 * clear once her middle stands farther from each hinge than its leaf's width and `DOOR_CLEAR` (her half-width and a margin).
 */
export const DOOR_OPEN = 1;
export const DOOR_SHUT = 0.8;
export const DOOR_PAIR_FROM = 1.4;
export const DOOR_CLEAR = 0.5;

/** One leaf of the door: its hinge, the way it runs from the hinge as it stands now (a unit vector), and its width, metres. */
export type DoorLeafPose = { x: number; z: number; ux: number; uz: number; width: number };

/** The doorway's leaves at `open` (their share of a quarter turn out): one, or a pair for a wide doorway; each swung out of the wall's line. */
export function doorLeaves(door: BarDoor & { tx: number; tz: number; width: number }, open: number): DoorLeafPose[] {
  const a = (open * Math.PI) / 2;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const leaf = (side: 1 | -1, width: number): DoorLeafPose => {
    // Hinged at the jamb on `side` (-1: the left as the street sees it, toward -t), running toward the doorway's middle when shut.
    const hx = door.x + door.tx * side * (door.width / 2);
    const hz = door.z + door.tz * side * (door.width / 2);
    return { x: hx, z: hz, ux: -side * door.tx * c + door.nx * sn, uz: -side * door.tz * c + door.nz * sn, width };
  };
  return door.width > DOOR_PAIR_FROM ? [leaf(-1, door.width / 2), leaf(1, door.width / 2)] : [leaf(-1, door.width)];
}

/** Whether a place stands clear of the door's sweep: farther from each leaf's hinge than its width and `DOOR_CLEAR`. */
export function doorClear(leaves: readonly DoorLeafPose[], at: { x: number; z: number }): boolean {
  for (const l of leaves) if (Math.hypot(at.x - l.x, at.z - l.z) <= l.width + DOOR_CLEAR) return false;
  return true;
}

const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** The signed angle from `a` to `b`, the shorter way round. */
function shortWay(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** The look from `eye` at a point: the engine's yaw and pitch (a positive pitch looks down). */
function lookAt(eye: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }): LookTarget {
  const dx = at.x - eye.x;
  const dy = at.y - eye.y;
  const dz = at.z - eye.z;
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(-dy, Math.hypot(dx, dz)) };
}

/**
 * Where she stops on the sidewalk, and her look there toward home: level, or, where home's height is given (`y`), pitched to it from her eye
 * (`EYE` over the doorway's ground). The script's end, and the calm scene's whole of it.
 */
export function barExitStop(door: BarDoor, home: { x: number; z: number; y?: number }): { pos: { x: number; z: number }; look: LookTarget } {
  const pos = { x: door.x + door.nx * OUT, z: door.z + door.nz * OUT };
  const pitch = home.y === undefined ? 0 : Math.atan2(-(home.y - ((door.y ?? 0) + EYE)), Math.hypot(home.x - pos.x, home.z - pos.z));
  return { pos, look: { yaw: Math.atan2(home.x - pos.x, home.z - pos.z), pitch } };
}

/** Whether a red window is one a person at `stop`, her eye at `eyeY`, looks at: in sight, `LOOK_NEAR` to `LOOK_FAR` off, within `LOOK_LIFT` of the level. */
export function lookedAsAPerson(stop: { x: number; z: number }, eyeY: number, r: RedWindow): boolean {
  const d = Math.hypot(r.x - stop.x, r.z - stop.z);
  return r.seen !== false && d >= LOOK_NEAR && d <= LOOK_FAR && Math.abs(Math.atan2(r.y - eyeY, d)) <= LOOK_LIFT;
}

/**
 * The red window looked at from `stop`, her eye at `eyeY` (`EYE` over the doorway's ground): of those a person looks at (in sight,
 * `LOOK_NEAR` to `LOOK_FAR` off, within `LOOK_LIFT` of the level), the nearest across the street (out of the bar's door's way), else the
 * nearest on the way home (toward home from `stop`), else the nearest in any direction. Only where none is, of those within `RED_REACH`:
 * the nearest in sight across the street; else the nearest on the way home, one in sight before one that is not; else the nearest of all.
 */
export function redLookedAt(door: BarDoor, stop: { x: number; z: number }, home: { x: number; z: number }, reds: readonly RedWindow[], eyeY: number = (door.y ?? 0) + EYE): RedWindow | null {
  let best: RedWindow | null = null;
  let bestD = Infinity;
  const off = (r: RedWindow): number => Math.hypot(r.x - stop.x, r.z - stop.z);
  const nearestOf = (ok: (r: RedWindow) => boolean): void => {
    for (const r of reds) {
      if (!ok(r)) continue;
      const d = off(r);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
  };
  const across = (r: RedWindow): boolean => (r.x - stop.x) * door.nx + (r.z - stop.z) * door.nz > 0;
  const homeward = (r: RedWindow): boolean => (r.x - stop.x) * (home.x - stop.x) + (r.z - stop.z) * (home.z - stop.z) > 0;
  const gentle = (r: RedWindow): boolean => lookedAsAPerson(stop, eyeY, r);
  nearestOf((r) => gentle(r) && across(r));
  if (best === null) nearestOf((r) => gentle(r) && homeward(r));
  if (best === null) nearestOf(gentle);
  if (best !== null) return best;
  const within = (r: RedWindow): boolean => off(r) <= RED_REACH;
  nearestOf((r) => within(r) && r.seen !== false && across(r));
  if (best === null) nearestOf((r) => within(r) && r.seen !== false && homeward(r));
  if (best === null) nearestOf((r) => within(r) && homeward(r));
  if (best === null) nearestOf(within);
  return best;
}

/**
 * The script: its moments in order, from the doorway facing out to the stop facing home. `marks` are the scene's seconds where her
 * line's three looks are to be reached ("What?", "And why", "Something's").
 */
export function barExitScript(door: BarDoor, home: { x: number; z: number; y?: number }, reds: readonly RedWindow[], marks: readonly number[]): BarExitKey[] {
  const start = { x: door.x + door.nx * START_OUT, z: door.z + door.nz * START_OUT };
  const end = barExitStop(door, home);
  const stop = end.pos;
  const eye = { x: stop.x, y: (door.y ?? 0) + EYE, z: stop.z };
  const out: LookTarget = { yaw: Math.atan2(door.nx, door.nz), pitch: 0 };
  const red = redLookedAt(door, stop, home, reds);
  const atRed = red === null ? lookAt(eye, { x: stop.x + door.nx * ACROSS, y: eye.y + ACROSS_UP, z: stop.z + door.nz * ACROSS }) : lookAt(eye, red);
  const sky: LookTarget = { yaw: atRed.yaw, pitch: -SKY };
  // Along the street, the way away from home: across the way out, on the side home is not.
  let sx = -door.nz;
  let sz = door.nx;
  if (sx * (home.x - stop.x) + sz * (home.z - stop.z) > 0) {
    sx = -sx;
    sz = -sz;
  }
  const street: LookTarget = { yaw: Math.atan2(sx, sz), pitch: STREET_DOWN };
  const [m0 = LINE_AT + 1, m1 = m0 + 4, m2 = m1 + 4] = marks;
  const keys: BarExitKey[] = [];
  const key = (at: number, pos: { x: number; z: number }, look: LookTarget): void => {
    const last = keys[keys.length - 1];
    keys.push({ at: Math.max(at, last?.at ?? 0), pos: { ...pos }, look: { ...look } });
  };
  key(0, start, out);
  key(STEPS, stop, out);
  key(m0 - TURN, stop, out);
  key(m0, stop, atRed);
  key(m1 - TURN, stop, atRed);
  key(m1, stop, sky);
  key(m1 + STREET, stop, street);
  key(m2 - TURN, stop, street);
  key(m2, stop, end.look);
  return keys;
}

/**
 * Where the script has her at `t` seconds: between two moments, her place and her look eased from the one to the next (starting and
 * stopping softly; the yaw by the shorter way round); before the first, the first; after the last, the last.
 */
export function barExitAt(keys: readonly BarExitKey[], t: number): { pos: { x: number; z: number }; look: LookTarget } {
  const first = keys[0];
  if (first === undefined) return { pos: { x: 0, z: 0 }, look: { yaw: 0, pitch: 0 } };
  let i = 0;
  while (i + 1 < keys.length && (keys[i + 1] as BarExitKey).at <= t) i++;
  const a = keys[i] as BarExitKey;
  const b = keys[i + 1];
  if (b === undefined || t <= a.at) return { pos: { ...a.pos }, look: { ...a.look } };
  const s = smooth((t - a.at) / (b.at - a.at));
  return {
    pos: { x: a.pos.x + (b.pos.x - a.pos.x) * s, z: a.pos.z + (b.pos.z - a.pos.z) * s },
    look: { yaw: a.look.yaw + shortWay(a.look.yaw, b.look.yaw) * s, pitch: a.look.pitch + (b.look.pitch - a.look.pitch) * s },
  };
}

/** When the script ends: the last moment's time. */
export function barExitEnd(keys: readonly BarExitKey[]): number {
  return keys[keys.length - 1]?.at ?? 0;
}

/** The door's leaves' share of a quarter turn open (0 shut), `since` seconds after they began to shut (null: not yet: open). */
export function doorOpenAt(since: number | null): number {
  return since === null ? DOOR_OPEN : DOOR_OPEN * (1 - smooth(since / DOOR_SHUT));
}

/**
 * The zoom on home: its narrowest lens (radians, vertical), the width it frames at home (metres), and how long the widening back lasts
 * (seconds). The narrowest is the frame's lens at the reach a home is seen within (`SIGHT_REACH` in `home.ts`, 260 m), so a flat 150 to
 * 260 m off is pushed in on to 0.27 to 0.15 rad, framed as one 90 m off is at 0.45. Both ways the lens is eased in the picture's scale
 * (`scaleEase`), which is what the eye reads. The widening back takes 2.8 s, so that from the narrowest (9.3 times the game's scale) its
 * fastest change of scale is no quicker than the 1.5 s from 0.45 rad (3.1 times) was: 1.29 against 1.32 in the scale's log a second.
 * The push in keeps her line's span (3.45 s from "Something's" to its end), so to the narrowest it comes 1.84 times as fast at its
 * fastest as the push to 0.45 did; to 0.45 it is no faster.
 */
export const ZOOM = Object.freeze({ lens: 0.15, frame: 40, widen: 2.8 });

/** The lens a share `u` (0 to 1, smoothed) of the way from lens `a` to lens `b`, eased in the picture's scale: its log, ln tan(lens / 2), moves on a smoothstep. */
export function scaleEase(a: number, b: number, u: number): number {
  const qa = Math.log(Math.tan(a / 2));
  const qb = Math.log(Math.tan(b / 2));
  return 2 * Math.atan(Math.exp(qa + (qb - qa) * smooth(u)));
}

/** The opening's zoom: when the push in begins and when it is full (the scene's seconds), and the lens it narrows to (radians). */
export type OpeningZoom = { readonly at: number; readonly full: number; readonly lens: number };

/**
 * The zoom on `home` (its light, or the end of the way's first stretch where it is out of sight) from `stop`, for her line's `marks` (as
 * `barExitScript` reads them) and its `end` (the scene's seconds): begun as the turn to home ends at the third mark, full at the line's end
 * (a second on at least), to the lens that frames `ZOOM.frame` metres at home's distance, never narrower than `ZOOM.lens` and never wider
 * than the game's own.
 */
export function openingZoom(marks: readonly number[], stop: { x: number; z: number }, home: { x: number; z: number }, end: number, normal: number = GAME_FOV): OpeningZoom {
  const [m0 = LINE_AT + 1, m1 = m0 + 4, m2 = m1 + 4] = marks;
  return { at: m2, full: Math.max(end, m2 + 1), lens: zoomLens(stop, home, normal) };
}

/** The lens the zoom narrows to on `home` from `stop` (radians): the one that frames `ZOOM.frame` metres at its distance, never narrower than `ZOOM.lens` and never wider than the game's own. */
export function zoomLens(stop: { x: number; z: number }, home: { x: number; z: number }, normal: number = GAME_FOV): number {
  const d = Math.hypot(home.x - stop.x, home.z - stop.z);
  const framed = 2 * Math.atan(ZOOM.frame / 2 / Math.max(d, 1e-6));
  return Math.min(normal, Math.max(ZOOM.lens, framed));
}

/** The lens at scene time `t` on the zoom: the game's own before it begins, eased in the picture's scale (starting and stopping softly) to its lens by its end, and held. */
export function zoomLensAt(z: OpeningZoom, t: number, normal: number = GAME_FOV): number {
  if (t <= z.at) return normal;
  if (t >= z.full) return z.lens;
  return scaleEase(normal, z.lens, (t - z.at) / (z.full - z.at));
}

/** The lens `s` seconds of play into widening back from `from` to the game's own: softly in the picture's scale over `ZOOM.widen`, and the game's own after. */
export function widenLensAt(from: number, s: number, normal: number = GAME_FOV): number {
  if (s <= 0) return from;
  if (s >= ZOOM.widen) return normal;
  return scaleEase(from, normal, s / ZOOM.widen);
}
