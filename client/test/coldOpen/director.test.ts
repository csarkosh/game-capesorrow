import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { crossingsAhead, directorTownOf } from "../../src/game/coldOpen/coldTown.js";
import { STREET } from "../../src/game/map/mapData.js";
import { buildGraph } from "../../src/game/map/mapRoute.js";
import {
  CARD_BEHIND, CARD_DIM, CARD_MARGIN, CARD_NEAREST, DIRECTOR, createDirector, emptyStage, figureShows, pinholeView, stateLine, type Beat, type Director, type DirectorTown, type DirectorTuning,
  type DirectorView,
} from "../../src/game/coldOpen/director.js";
import { sightBlocked, sightClear, skylineOf } from "../../src/game/coldOpen/skyline.js";
import { FLAT, blocks, fixtureTown, gridGraph, spotView } from "./fixtureTown.js";

/**
 * The director's rules, on a made town (`fixtureTown.ts`): the beats and their times, the ladder, "ahead", the far rungs out of the murk
 * (arriving in view, fading in, withdrawing when walked at), the near rungs never in view as they arrive, never moving while seen, the 2.5D
 * sight, the glow, the trigger by count and by time, the lull and the catch, and the escapes.
 */

const DT = 1 / 60;
/** The design's numbers, written out here so that a change to them fails: the cone ahead, degrees, and the nearest it is ever placed. */
const CONE = 40;
const NEAREST = 30;
const EYE = 1.6;
const ASPECT = 16 / 9;
/** Play's walk and sprint, m/s. */
const WALK = 5.25;

/**
 * The placing out of sight alone, with no rung out of the murk: the near rungs' rules always, and a far rung's where no spot ahead has a
 * clear line from the eye. The tests of the lookouts, the hold and the frame's edge are run under it, so that a far rung exercises them.
 */
const OUT_OF_VIEW: DirectorTuning = { ...DIRECTOR, farRungs: 0 };
/** The rules with withdrawal turned off: a far appearance walked at stands, to the "near" catch. */
const NO_WITHDRAW: DirectorTuning = { ...DIRECTOR, withdraw: false };

/** A player walked through a scene: their place, velocity and facing, stepped a frame at a time with the director. */
type Walk = { x: number; z: number; vx: number; vz: number; yaw: number };

type Run = {
  d: Director;
  walk: Walk;
  t: number;
  beats: (Beat & { at: number })[];
  /** Steps the director for `seconds` (played unless `playing` is false), calling `each` after every frame. */
  go(seconds: number, each?: (b: readonly Beat[]) => void, playing?: boolean): void;
  /** Steps until a beat of `kind` comes (or `limit` seconds pass): the beat, or null. */
  until(kind: Beat["kind"], limit?: number): (Beat & { at: number }) | null;
};

function run(town: DirectorTown, walk: Walk, viewOf: (w: Walk) => DirectorView, home: { x: number; z: number } | null = null, tuning: DirectorTuning = DIRECTOR): Run {
  const d = createDirector(town, tuning, emptyStage(), home);
  const r: Run = {
    d,
    walk,
    t: 0,
    beats: [],
    go(seconds, each, playing = true) {
      const frames = Math.round(seconds / DT);
      for (let i = 0; i < frames; i++) {
        walk.x += walk.vx * DT;
        walk.z += walk.vz * DT;
        const b = d.step({ dt: DT, playing, x: walk.x, z: walk.z, yaw: walk.yaw, view: viewOf(walk) });
        if (playing) r.t += DT;
        for (const beat of b) r.beats.push({ ...beat, at: r.t });
        each?.(b);
      }
    },
    until(kind, limit = 200) {
      const end = r.t + limit;
      while (r.t < end) {
        const before = r.beats.length;
        r.go(DT);
        const found = r.beats.slice(before).find((b) => b.kind === kind);
        if (found) return found;
      }
      return null;
    },
  };
  return r;
}

/** The open town (no buildings) seen through a view that sees only where it is pointed. */
function openRun(walk: Walk, tuning: DirectorTuning = DIRECTOR) {
  const town = fixtureTown(skylineOf([]));
  const eye = { x: walk.x, y: EYE, z: walk.z };
  const view = spotView(eye);
  const r = run(town, walk, (w) => {
    eye.x = w.x;
    eye.z = w.z;
    return view;
  }, null, tuning);
  return { ...r, town, view, eye, lookAtIt: () => (view.at = { x: r.d.stage.creature!.x, z: r.d.stage.creature!.z }), lookAway: () => (view.at = null) };
}

/** The built town (a 15 m building in every block) seen through a pinhole camera at the player's eye, facing their way. */
function builtRun(walk: Walk, tuning: DirectorTuning = DIRECTOR) {
  const sky = skylineOf(blocks(15));
  const town = fixtureTown(sky);
  return { ...run(town, walk, (w) => pinholeView({ x: w.x, y: EYE, z: w.z }, w.yaw, 0, GAME_FOV, ASPECT), null, tuning), town, sky };
}

/** The angle between a direction and the bearing from (x, z) to (px, pz), degrees. */
function off(x: number, z: number, px: number, pz: number, dx: number, dz: number): number {
  const bx = px - x;
  const bz = pz - z;
  return (Math.acos((bx * dx + bz * dz) / (Math.hypot(bx, bz) * Math.hypot(dx, dz))) * 180) / Math.PI;
}

const appearances = (r: Run) => r.beats.filter((b): b is Extract<Beat, { kind: "appearance" }> & { at: number } => b.kind === "appearance");

/** A town of the spots given and nothing else: no crossings, flat ground, and the buildings of `sky` (none by default). */
function spotTown(points: readonly (readonly [number, number])[], sky = skylineOf([])): DirectorTown {
  return {
    spots: { x: Float64Array.from(points.map((p) => p[0])), z: Float64Array.from(points.map((p) => p[1])), junction: new Uint8Array(points.length), count: points.length },
    groundAt: () => 0,
    blocked: (ex, ey, ez, px, py, pz) => sightBlocked(sky, ex, ey, ez, px, py, pz),
    clearTo: (ex, ey, ez, px, py, pz) => sightClear(sky, ex, ey, ez, px, py, pz),
    lookoutsAhead: () => [],
  };
}

/** The game's own frame at the player's eye, facing their way. */
const gameView = (w: Walk): DirectorView => pinholeView({ x: w.x, y: EYE, z: w.z }, w.yaw, 0, GAME_FOV, ASPECT);

/** Steps a run a frame at a time, writing down for each appearance where the player first saw it and last saw it (distances). */
function sightings(r: Run): { first: Map<number, number>; last: Map<number, number>; tooNear: number[]; step(seconds: number): void } {
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  const tooNear: number[] = [];
  return {
    first,
    last,
    tooNear,
    step(seconds) {
      r.go(seconds, () => {
        const s = r.d.state();
        if (!s.seen || s.distance === null) return;
        if (!first.has(s.appearances)) first.set(s.appearances, s.distance);
        last.set(s.appearances, s.distance);
        if (s.distance < NEAREST) tooNear.push(s.distance);
      });
    },
  };
}

describe("the director's beats in time", () => {
  it("counts only played time; gives the omen at 0:15 and the first appearance ten seconds on, at 110 m ahead", () => {
    const r = openRun({ x: 240, z: 0, vx: 0, vz: 1.4, yaw: 0 });
    // Under the opening's cover, or paused: nothing counts, nothing comes.
    r.go(100, undefined, false);
    expect(r.beats).toEqual([]);
    expect(r.d.state().played).toBe(0);
    r.walk.z = 0;
    r.go(DIRECTOR.omenAt - 0.1);
    expect(r.beats).toEqual([]);
    const omen = r.until("omen", 0.2);
    expect(omen).not.toBeNull();
    expect(omen!.at).toBeCloseTo(DIRECTOR.omenAt, 1);
    // The omen is heard from about where the creature will first stand: ahead, far.
    expect(off(r.walk.x, r.walk.z, omen!.kind === "omen" ? omen!.x : 0, omen!.kind === "omen" ? omen!.z : 0, 0, 1)).toBeLessThanOrEqual(40);
    const first = r.until("appearance", 12);
    expect(first).not.toBeNull();
    expect(first!.at - omen!.at).toBeCloseTo(DIRECTOR.firstAfterOmen, 1);
    if (first!.kind !== "appearance") throw new Error("not an appearance");
    expect(first!.n).toBe(1);
    expect(first!.distance).toBeGreaterThanOrEqual(110 * 0.85);
    expect(first!.distance).toBeLessThanOrEqual(110 * 1.15);
    expect(r.beats.filter((b) => b.kind === "omen")).toHaveLength(1);
  });

  it("keeps the timetable for play's pace: the omen at 15 s, the first appearance 10 s on, 28 s between, the cap at 110 s and the hard cap at 116 s", () => {
    expect([DIRECTOR.omenAt, DIRECTOR.firstAfterOmen, DIRECTOR.between, DIRECTOR.capAt, DIRECTOR.hardCapAt]).toEqual([15, 10, 28, 110, 116]);
    // Each far rung withdraws within its own distance (110 m within 60, 80 within 45, 60 within 40), never under 30 m.
    expect(DIRECTOR.withdrawWithin).toEqual([60, 45, 40]);
    for (const d of DIRECTOR.withdrawWithin) expect(d).toBeGreaterThanOrEqual(DIRECTOR.nearest);
    // The lull and the catch as they were; the far rungs, their cone and their fades.
    expect([DIRECTOR.lullAfterUnseen, DIRECTOR.catchWait, DIRECTOR.loseAfter]).toEqual([0.5, 4, 1.5]);
    expect([DIRECTOR.farRungs, DIRECTOR.murkCone, DIRECTOR.fadeIn, DIRECTOR.fadeOut, DIRECTOR.withdraw]).toEqual([3, 25, 2, 1, true]);
  });
});

describe("where it stands", () => {
  it("is ahead along the way the player moves, even walking backwards looking behind them: never behind", () => {
    const r = openRun({ x: 240, z: 0, vx: 0, vz: 1.4, yaw: Math.PI });
    const first = r.until("appearance", 60);
    if (first?.kind !== "appearance") throw new Error("no appearance");
    expect(off(r.walk.x, r.walk.z, first.x, first.z, 0, 1)).toBeLessThanOrEqual(CONE);
    expect(r.d.state().ahead).toBe("moving");
  });

  it("takes the facing at once when a sprinting player turns round and runs back, before the smoothed movement has caught up", () => {
    // Standing until just before the first appearance is due, then a sprint up the street, and back, the frame before it comes.
    const due = DIRECTOR.omenAt + DIRECTOR.firstAfterOmen;
    const r = openRun({ x: 240, z: 400, vx: 0, vz: 0, yaw: 0 });
    r.go(due - 1.1);
    r.walk.vz = 6;
    r.go(1);
    expect(r.d.state().ahead).toBe("moving");
    r.walk.vz = -6;
    r.walk.yaw = Math.PI;
    const placed = r.until("appearance", 1);
    expect(r.d.state().ahead).toBe("facing");
    // The appearance due then is placed the way they now run, not behind them.
    if (placed?.kind !== "appearance") throw new Error("no appearance");
    expect(placed.at).toBeLessThan(due + 0.2);
    expect(off(r.walk.x, r.walk.z, placed.x, placed.z, 0, -1)).toBeLessThanOrEqual(CONE);
  });

  it("is ahead along the way the player faces when they stand, at each rung of the ladder, never nearer than 30 m", () => {
    const r = openRun({ x: 318, z: 320, vx: 0, vz: 0, yaw: Math.PI / 2 });
    r.until("appearance", 60);
    // Forced on, unseen (this view sees nothing): every rung in turn.
    for (let k = 1; k < DIRECTOR.ladder.length; k++) {
      r.d.force();
      r.go(DT);
    }
    const all = appearances(r);
    expect(all.map((a) => a.n)).toEqual([1, 2, 3, 4, 5]);
    all.forEach((a, i) => {
      const rung = DIRECTOR.ladder[i] as number;
      expect(a.distance, `rung ${rung}`).toBeGreaterThanOrEqual(Math.max(NEAREST, rung * 0.85));
      expect(a.distance, `rung ${rung}`).toBeLessThanOrEqual(rung * 1.15);
      expect(off(318, 320, a.x, a.z, 1, 0), `rung ${rung}`).toBeLessThanOrEqual(CONE);
    });
    expect(DIRECTOR.ladder).toEqual([110, 80, 60, 45, 32]);
    expect(DIRECTOR.nearest).toBe(30);
  });

  it("is never nearer than 30 m, and the fifth is 32 to 37 m off, never under its rung, even where a nearer spot is about as close to it", () => {
    // One street straight ahead: spots every 10 m, so from 4 m along it they lie at 6, 16, 26, 36 ... m ahead. The last rung (32 m)
    // takes only a spot from 32 to 37 m: 36 m, never the 26 m one.
    const g = buildGraph([{ x0: 0, z0: 0, x1: 0, z1: 200, w: 8, cls: STREET, name: "s", rw: 20 }]);
    const town = directorTownOf(g, skylineOf([]), FLAT);
    const eye = { x: 0, y: EYE, z: 4 };
    const r = run(town, { x: 0, z: 4, vx: 0, vz: 0, yaw: 0 }, () => spotView(eye));
    r.until("appearance", 60);
    for (let k = 1; k < 5; k++) {
      r.d.force();
      r.until("appearance", 10);
    }
    const all = appearances(r);
    expect(all.map((a) => a.n)).toEqual([1, 2, 3, 4, 5]);
    expect(all[4]!.distance).toBeGreaterThanOrEqual(NEAREST);
    expect(all[4]!.distance).toBeGreaterThanOrEqual(32);
    expect(all[4]!.distance).toBeLessThanOrEqual(37);
    expect(all[4]!.distance).toBeCloseTo(36, 6);
  });

  it("widens the fifth, where nothing 32 to 37 m off has been free for three seconds, upward to 40 m and no further", () => {
    // The first four rungs straight ahead; for the fifth only spots off the line, one 40.6 m off and, in the second town, one 39 m off.
    const fifthOf = (extra: readonly (readonly [number, number])[]) => {
      const eye = { x: 0, y: EYE, z: 0 };
      const r = run(spotTown([[0, 110], [0, 80], [0, 60], [0, 45], ...extra]), { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }, () => spotView(eye));
      r.until("appearance", 60);
      for (let k = 1; k < 4; k++) {
        r.d.force();
        r.until("appearance", 10);
      }
      expect(appearances(r).map((a) => a.n)).toEqual([1, 2, 3, 4]);
      r.d.force();
      const asked = r.t;
      return { fifth: r.until("appearance", 8), asked };
    };
    expect(fifthOf([[-25, 32]]).fifth).toBeNull();
    const { fifth, asked } = fifthOf([[-25, 32], [25, 30]]);
    if (fifth?.kind !== "appearance") throw new Error("no fifth");
    expect([fifth.n, fifth.x, fifth.z]).toEqual([5, 25, 30]);
    expect(fifth.distance).toBeLessThanOrEqual(40);
    expect(fifth.at - asked).toBeGreaterThanOrEqual(3);
  });

  it("keeps a fifth not yet seen within 40 m: a player who backs slowly away from it, facing it, finds it moved nearer, not first seen past 40 m", () => {
    // A street of spots every 2 m straight ahead; forced on to the fifth, then backing away at 0.7 m/s (standing pace: ahead is the facing).
    const spots: [number, number][] = [];
    for (let z = 2; z <= 200; z += 2) spots.push([0, z]);
    const walk = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
    const eye = { x: 0, y: EYE, z: 0 };
    const view = spotView(eye);
    const r = run(spotTown(spots), walk, (w) => {
      eye.x = w.x;
      eye.z = w.z;
      return view;
    });
    r.until("appearance", 60);
    for (let k = 1; k < 5; k++) {
      r.d.force();
      r.until("appearance", 10);
    }
    expect(appearances(r)).toHaveLength(5);
    walk.vz = -0.7;
    let most = 0;
    r.go(15, () => {
      const s = r.d.state();
      if (s.distance !== null && !s.sighted) most = Math.max(most, s.distance);
    });
    expect(Math.hypot(walk.x, walk.z)).toBeGreaterThan(10);
    expect(most).toBeGreaterThan(32);
    expect(most).toBeLessThanOrEqual(DIRECTOR.lastWidest + 0.5);
  });

  it("puts the fifth off the player's own line where a spot allows, down a side street, so it must be lost before it can be reached", () => {
    // A street straight ahead with a side street across it 32 m on: the crossing itself is on the player's line, at the last rung.
    const g = buildGraph([
      { x0: 0, z0: -50, x1: 0, z1: 400, w: 8, cls: STREET, name: "main", rw: 20 },
      { x0: -100, z0: 30, x1: 100, z1: 30, w: 8, cls: STREET, name: "side", rw: 20 },
    ]);
    const eye = { x: 0, y: EYE, z: -2 };
    const r = run(directorTownOf(g, skylineOf([]), FLAT), { x: 0, z: -2, vx: 0, vz: 0, yaw: 0 }, () => spotView(eye));
    r.until("appearance", 60);
    for (let k = 1; k < 5; k++) {
      r.d.force();
      r.until("appearance", 10);
    }
    const fifth = appearances(r)[4]!;
    expect(fifth.n).toBe(5);
    expect(Math.abs(fifth.x), "off the player's line").toBeGreaterThanOrEqual(8);
    expect(fifth.distance).toBeGreaterThanOrEqual(32);
    expect(fifth.distance).toBeLessThanOrEqual(37);
  });

  it("favours the line from the player to home where home lies in the cone, so the porch light is behind it; ahead stays the rule (out of sight)", () => {
    // Standing, facing +z: home 35 degrees to the right, far up the town.
    const home = { x: 320 + 200, z: 285 };
    const placedWith = (h: { x: number; z: number } | null, yaw: number, at: { x: number; z: number }) => {
      const eye = { x: at.x, y: EYE, z: at.z };
      const r = run(fixtureTown(skylineOf([])), { x: at.x, z: at.z, vx: 0, vz: 0, yaw }, () => spotView(eye), h, OUT_OF_VIEW);
      const a = r.until("appearance", 60);
      if (a?.kind !== "appearance") throw new Error("no appearance");
      return a;
    };
    const toward = placedWith(home, 0, { x: 320, z: 0 });
    const bearing = (a: { x: number; z: number }, from: { x: number; z: number }, to: { x: number; z: number }) => off(from.x, from.z, a.x, a.z, to.x - from.x, to.z - from.z);
    expect(bearing(toward, { x: 320, z: 0 }, home)).toBeLessThanOrEqual(8);
    expect(off(320, 0, toward.x, toward.z, 0, 1)).toBeLessThanOrEqual(CONE);
    // With no home, the same player has it straight ahead: the pull is home's.
    const plain = placedWith(null, 0, { x: 320, z: 0 });
    expect(off(320, 0, plain.x, plain.z, 0, 1)).toBeLessThanOrEqual(8);
    // Heading away from home (it lies behind them, to the right): placed ahead as with no home at all.
    const from = { x: 320, z: 400 };
    expect(off(from.x, from.z, home.x, home.z, 0, 1)).toBeGreaterThan(90);
    const away = placedWith(home, 0, from);
    const awayPlain = placedWith(null, 0, from);
    expect(off(from.x, from.z, away.x, away.z, 0, 1)).toBeLessThanOrEqual(CONE);
    expect([away.x, away.z]).toEqual([awayPlain.x, awayPlain.z]);
  });

  it("spends a bounded number of sight tests on one placing, however many spots show", () => {
    // Three thousand spots in a ring 110 m ahead, every one in sight: each costs a sight test, and none is free.
    const ring: [number, number][] = [];
    for (let i = 0; i < 3000; i++) {
      const a = ((i / 3000 - 0.5) * 80 * Math.PI) / 180;
      ring.push([Math.sin(a) * 110, Math.cos(a) * 110]);
    }
    const base = spotTown(ring);
    let calls = 0;
    const town: DirectorTown = { ...base, blocked: () => (calls++, false) };
    const seesAll: DirectorView = { eye: { x: 0, y: EYE, z: 0 }, inFrame: () => true };
    const r = run(town, { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }, () => seesAll, null, OUT_OF_VIEW);
    let most = 0;
    r.go(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + 2, () => {
      most = Math.max(most, calls);
      calls = 0;
    });
    expect(appearances(r)).toEqual([]);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(600);
    // Out of the murk first, then out of sight, in one placing: every line blocked, so no clear line and nothing shown from anywhere.
    calls = 0;
    const blind: DirectorTown = { ...base, blocked: () => (calls++, true) };
    const b = run(blind, { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }, () => seesAll);
    most = 0;
    b.go(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + 2, () => {
      most = Math.max(most, calls);
      calls = 0;
    });
    expect(appearances(b)).toEqual([]);
    expect(most).toBeGreaterThan(DIRECTOR.tests);
    expect(most).toBeLessThanOrEqual(600);
  });

  it("widens to 75 degrees, never behind, only where nothing within 40 degrees has been free for six seconds", () => {
    // A street through the player's place, ahead and behind, in sight all along; and a side street from a crossing 60 m ahead,
    // hidden from the player by a building, whose end stands 60 degrees off the way they face, 104 m down it. (An open street's
    // spot 60 degrees off, hidden by the frame alone, is never taken: "the frame alone", below.)
    const g = buildGraph([
      { x0: 0, z0: -200, x1: 0, z1: 400, w: 8, cls: STREET, name: "a", rw: 20 },
      { x0: 0, z0: 60, x1: 60 * Math.sqrt(3), z1: 60, w: 8, cls: STREET, name: "b", rw: 20 },
    ]);
    const sky = skylineOf([{ x: 40, z: 35, ux: 1, uz: 0, hu: 25, hv: 20, top: 15 }]);
    // Walking north at 3 m/s (a lookout is where a walk takes the player), to stand at the origin as the cone widens.
    const due = DIRECTOR.omenAt + DIRECTOR.firstAfterOmen;
    const walk = { x: 0, z: -3 * (due + DIRECTOR.wideAfter + DIRECTOR.retry), vx: 0, vz: 3, yaw: 0 };
    const r = run(directorTownOf(g, sky, FLAT), walk, gameView, null, OUT_OF_VIEW);
    r.go(due + 5.5);
    expect(appearances(r)).toEqual([]);
    const first = r.until("appearance", 1);
    if (first?.kind !== "appearance") throw new Error("no appearance");
    expect(first.at - due).toBeGreaterThanOrEqual(6);
    // The side street's end, 60 degrees off the way from where the player then is (the origin, within a frame's walk).
    expect([first.x, first.z]).toEqual([60 * Math.sqrt(3), 60]);
    expect(Math.abs(walk.z)).toBeLessThan(1);
    expect(off(walk.x, walk.z, first.x, first.z, 0, 1)).toBeCloseTo(60, 0);
    expect(DIRECTOR.wideCone).toBe(75);
  });

  it("is never in view as it arrives, and is placed where the next crossing will show it (out of sight, every rung)", () => {
    const r = builtRun({ x: 240, z: 10, vx: 0, vz: 1.4, yaw: 0 }, OUT_OF_VIEW);
    const g = gridGraph();
    let checked = 0;
    /** When the appearance to come was asked for: the first's due time, then each forcing after the last came. */
    let asked: number | null = DIRECTOR.omenAt + DIRECTOR.firstAfterOmen;
    /** The time played (the run's own `t` is not carried by the copy `builtRun` returns). */
    let now = 0;
    r.go(125, (b) => {
      now += DT;
      for (const beat of b) {
        if (beat.kind !== "appearance") continue;
        // Past the cone ahead only once nothing within it has been free for `wideAfter`.
        if (off(r.walk.x, r.walk.z, beat.x, beat.z, 0, 1) > CONE) expect(now - asked!, `appearance ${beat.n}`).toBeGreaterThanOrEqual(DIRECTOR.wideAfter);
        asked = null;
        const view = pinholeView({ x: r.walk.x, y: EYE, z: r.walk.z }, r.walk.yaw, 0, GAME_FOV, ASPECT);
        expect(figureShows(r.town, view, beat.x, beat.y, beat.z, false), `appearance ${beat.n}`).toBe(false);
        // Within the cone ahead; a side street's spot, placed for its crossing (the rung from there), within the wide cone, never behind.
        const look = r.d.state().lookout!;
        expect(off(r.walk.x, r.walk.z, beat.x, beat.z, 0, 1), `appearance ${beat.n}`).toBeLessThanOrEqual(look.side ? DIRECTOR.wideCone : CONE);
        if (off(r.walk.x, r.walk.z, beat.x, beat.z, 0, 1) > CONE) expect(look, `appearance ${beat.n}`).toMatchObject({ crossing: true, side: true });
        checked++;
        if (beat.n === 1) {
          // From a crossing on the player's way, its head or its middle is in sight down the side street.
          const ahead = crossingsAhead(g, r.walk.x, r.walk.z, 0, 1);
          expect(ahead.length).toBeGreaterThan(0);
          const clear = ahead.some((c) => [5.5, 9.6].some((h) => !sightBlocked(r.sky, c.x, EYE, c.z, beat.x, beat.y + h, beat.z)));
          expect(clear).toBe(true);
          // And not straight down the player's own street, where it would be seen as it arrived.
          expect(Math.abs(beat.x - 240)).toBeGreaterThan(10);
        }
      }
      // Each one is moved on as soon as it is out of sight.
      const s = r.d.state();
      if ((s.phase === "stalk") && !s.seen) {
        asked ??= now;
        r.d.force();
      }
    });
    expect(checked).toBeGreaterThanOrEqual(2);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(true);
  });

  it("never brings a near rung in view as it arrives: the fourth and fifth out of sight, at full, under the game's rules", () => {
    // Walking up the street at a stroll, looking back over the shoulder for 2.5 s in every 8 (the near rungs come while they look away).
    const r = builtRun({ x: 240, z: 10, vx: 0, vz: 1.4, yaw: 0 });
    let near = 0;
    let now = 0;
    r.go(125, (b) => {
      now += DT;
      r.walk.yaw = now % 8 > 5.5 ? Math.PI : 0;
      for (const beat of b) {
        if (beat.kind !== "appearance") continue;
        const s = r.d.state();
        if (beat.n <= DIRECTOR.farRungs) continue;
        const view = pinholeView({ x: r.walk.x, y: EYE, z: r.walk.z }, r.walk.yaw, 0, GAME_FOV, ASPECT);
        expect(figureShows(r.town, view, beat.x, beat.y, beat.z, true), `appearance ${beat.n}`).toBe(false);
        expect(s.inView, `appearance ${beat.n}`).toBe(false);
        expect(r.d.stage.fade, `appearance ${beat.n}`).toBe(1);
        near++;
      }
      const s = r.d.state();
      if (s.phase === "stalk" && !s.seen) r.d.force();
    });
    expect(near).toBeGreaterThanOrEqual(1);
  });
});

/**
 * A street north through x = 0 and side streets across it at z = 60 and z = 160, with 15 m blocks between them, so a side street shows only
 * from its crossing; and `extra` buildings.
 */
function sideTown(extra: Parameters<typeof skylineOf>[0] = []): DirectorTown {
  const g = buildGraph([
    { x0: 0, z0: -50, x1: 0, z1: 400, w: 8, cls: STREET, name: "main", rw: 20 },
    { x0: -200, z0: 60, x1: 200, z1: 60, w: 8, cls: STREET, name: "first", rw: 20 },
    { x0: -200, z0: 160, x1: 200, z1: 160, w: 8, cls: STREET, name: "second", rw: 20 },
  ]);
  const boxes = [-1, 1].flatMap((side) => [
    { x: side * 105, z: 25, ux: 1, uz: 0, hu: 95, hv: 25, top: 15 },
    { x: side * 105, z: 110, ux: 1, uz: 0, hu: 95, hv: 40, top: 15 },
    { x: side * 105, z: 285, ux: 1, uz: 0, hu: 95, hv: 115, top: 15 },
  ]);
  return directorTownOf(g, skylineOf([...boxes, ...extra]), FLAT);
}

describe("where it will be seen from", () => {
  it("down a side street: placed for the crossing ahead, at the rung from there; one who looks down it at the crossing sights it at the rung, never moved", () => {
    // Walking north at 3 m/s, at the origin as the first appearance is due.
    const walk = { x: 0, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 };
    const r = run(sideTown(), walk, gameView, null, OUT_OF_VIEW);
    const seen = sightings(r);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    const s = r.d.state();
    expect(s.lookout).toMatchObject({ x: 0, z: 60, side: true });
    expect(s.lookout!.distance).toBeGreaterThanOrEqual(110 * 0.85);
    expect(s.lookout!.distance).toBeLessThanOrEqual(110 * 1.15);
    expect(a.z).toBeCloseTo(60, 6);
    // Walking on at a stroll, looking ahead, and at the crossing down the side street, the way it stands.
    expect(walk.z).toBeLessThan(60 - 30);
    walk.vz = 1.4;
    while (!seen.first.has(1) && r.t < 110) {
      if (walk.z >= 60) walk.yaw = Math.sign(a.x) * (Math.PI / 2);
      seen.step(DT);
      if (!seen.first.has(1)) expect(r.d.state().moved, `at ${walk.z.toFixed(1)} m`).toBe(0);
    }
    expect(seen.first.get(1)).toBeGreaterThanOrEqual(110 * 0.85);
    expect(seen.first.get(1)).toBeLessThanOrEqual(110 * 1.15);
    expect(walk.z).toBeLessThan(60 + 1);
    expect(r.d.state().moved).toBe(0);
    expect(seen.tooNear).toEqual([]);
  });

  it("down a side street, to one who walks straight on: held until three seconds after the crossing or until it would stand behind them, then moved ahead, never left behind", () => {
    const walk = { x: 0, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 };
    const r = run(sideTown(), walk, gameView, null, OUT_OF_VIEW);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    /** The last time the player was within `holdNear` of the crossing, and when it left the spot it was placed on. */
    let near = -1;
    let left = -1;
    let sightedThere = false;
    /** How far off the way it stood, degrees, the last frame it stood there. */
    let lastOff = 0;
    while (r.t < 110 && left < 0) {
      r.go(DT);
      if (Math.hypot(walk.x, walk.z - 60) < DIRECTOR.holdNear) near = r.t;
      const s = r.d.state();
      const c = r.d.stage.creature;
      if (c !== null && c.x === a.x && c.z === a.z) {
        if (s.sighted) sightedThere = true;
        lastOff = off(walk.x, walk.z, c.x, c.z, 0, 1);
        // Never behind: within 100 degrees of the way while it stands unsighted.
        if (!s.sighted) expect(lastOff, `at ${walk.z.toFixed(1)} m`).toBeLessThanOrEqual(100);
      } else {
        left = r.t;
      }
    }
    expect(sightedThere).toBe(false);
    expect(near).toBeGreaterThan(0);
    expect(walk.z).toBeGreaterThan(60 + DIRECTOR.holdNear);
    // Three seconds after the player was last within `holdNear` of the crossing; or sooner, where by then it would stand behind them
    // (at 3 m/s, past 100 degrees off the way about 20 m past the crossing).
    expect(left - near >= DIRECTOR.holdAfter - DT || lastOff >= DIRECTOR.sideCone - 1.5, `left ${(left - near).toFixed(2)} s on, ${lastOff.toFixed(1)} degrees off`).toBe(true);
    expect(left - near).toBeLessThanOrEqual(DIRECTOR.holdAfter + DIRECTOR.retry + 2 * DT);
    // Moved, unseen and without a beat, to a spot ahead of the player (off the stage until one is free: here, the next side street's,
    // once its crossing is within the walk's reach and the cone has widened).
    while (r.d.stage.creature === null && r.t < 110) r.go(DT);
    const s = r.d.state();
    expect(s.moved).toBe(1);
    expect(appearances(r)).toHaveLength(1);
    const c = r.d.stage.creature!;
    expect(off(walk.x, walk.z, c.x, c.z, 0, 1)).toBeLessThanOrEqual(DIRECTOR.wideCone);
    expect(c.z).toBeGreaterThan(walk.z);
  });

  it("down a side street, to one who stops at the crossing and then turns to look down it: held while they stand there, sighted at the rung, never moved", () => {
    const walk = { x: 0, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 };
    const r = run(sideTown(), walk, gameView, null, OUT_OF_VIEW);
    const seen = sightings(r);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    // On to the crossing at a stroll, looking ahead, and stopped there.
    walk.vz = 1.4;
    while (walk.z < 60 && r.t < 110) seen.step(DT);
    walk.vz = 0;
    seen.step(0.5);
    expect(r.d.state().ahead).toBe("facing");
    // Turned to the side street over a second.
    const to = Math.sign(a.x) * (Math.PI / 2);
    for (let k = 1; k <= 60 && !seen.first.has(1); k++) {
      walk.yaw = (to * k) / 60;
      seen.step(1 / 60);
    }
    seen.step(0.5);
    expect(r.d.state().moved).toBe(0);
    expect(r.d.stage.creature).toMatchObject({ x: a.x, z: a.z });
    expect(seen.first.get(1)).toBeGreaterThanOrEqual(110 * 0.85);
    expect(seen.first.get(1)).toBeLessThanOrEqual(110 * 1.15);
  });

  it("down a side street, to one on the sidewalk who stops at the corner, 10 m from the crossing's middle, and turns to look down it: held for them too", () => {
    // Walking north up the sidewalk 6 m left of the street's middle, at the origin's latitude as the first appearance is due.
    const walk = { x: -6, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 };
    const r = run(sideTown(), walk, gameView, null, OUT_OF_VIEW);
    const seen = sightings(r);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    expect(r.d.state().lookout).toMatchObject({ x: 0, z: 60, side: true });
    // On at a stroll, looking ahead, and stopped at the corner, 10 m from the crossing's middle (8 m short of it along the street).
    walk.vz = 1.4;
    while (walk.z < 52 && r.t < 110) seen.step(DT);
    walk.vz = 0;
    expect(Math.hypot(walk.x, walk.z - 60)).toBeCloseTo(10, 0);
    seen.step(0.5);
    // Turned to the side street over a second: it stands there, held, and is sighted at the rung.
    const to = Math.sign(a.x) * (Math.PI / 2);
    for (let k = 1; k <= 60 && !seen.first.has(1); k++) {
      walk.yaw = (to * k) / 60;
      seen.step(1 / 60);
    }
    seen.step(0.5);
    expect(r.d.state().moved).toBe(0);
    expect(r.d.stage.creature).toMatchObject({ x: a.x, z: a.z });
    expect(seen.first.get(1)).toBeGreaterThanOrEqual(110 * 0.85);
    expect(DIRECTOR.holdNear).toBe(14);
  });

  it("straight ahead from a lookout along the way: placed where a building hides it, and sighted from there at the rung by one who only looks ahead, never moved", () => {
    // A street north, and a branch off it 40 m on at 30 degrees; a building beside the street hides the branch's far end until the
    // player is about 30 m along.
    const g = buildGraph([
      { x0: 0, z0: -50, x1: 0, z1: 400, w: 8, cls: STREET, name: "main", rw: 20 },
      { x0: 0, z0: 40, x1: 100, z1: 40 + 100 * Math.sqrt(3), w: 8, cls: STREET, name: "branch", rw: 20 },
    ]);
    const sky = skylineOf([{ x: 18, z: 25.5, ux: 1, uz: 0, hu: 12, hv: 10.5, top: 15 }]);
    // Walking north at a stroll, at the origin as the first appearance is due.
    const walk = { x: 0, z: -1.4 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 1.4, yaw: 0 };
    const r = run(directorTownOf(g, sky, FLAT), walk, gameView, null, OUT_OF_VIEW);
    const seen = sightings(r);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    const look = r.d.state().lookout!;
    expect(look.side).toBe(false);
    expect(look.along).toBeGreaterThan(0);
    expect(look.distance).toBeGreaterThanOrEqual(110 * 0.85);
    expect(look.distance).toBeLessThanOrEqual(110 * 1.15);
    // In the lookout's cone ahead, and hidden from the player now by the building, not the frame.
    expect(off(look.x, look.z, a.x, a.z, 0, 1)).toBeLessThanOrEqual(40);
    expect(off(walk.x, walk.z, a.x, a.z, 0, 1)).toBeLessThanOrEqual(CONE);
    while (!seen.first.has(1) && r.t < 110) {
      seen.step(DT);
      if (!seen.first.has(1)) expect(r.d.state().moved).toBe(0);
    }
    const first = seen.first.get(1)!;
    expect(first).toBeGreaterThanOrEqual(110 * 0.85);
    expect(first).toBeLessThanOrEqual(110 * 1.15);
    expect(Math.abs(first - look.distance)).toBeLessThanOrEqual(12);
    expect(Math.hypot(walk.x - look.x, walk.z - look.z)).toBeLessThanOrEqual(10);
    expect(seen.tooNear).toEqual([]);
  });

  it("does not take a spot for a lookout it lies behind: a side street's spot 110 degrees off the crossing's way out is not one, at 95 degrees it is", () => {
    // A street north, and from a crossing 80 m on a street running back at `deg` degrees off north; a building hides it from the player.
    const placedFor = (deg: number) => {
      const ux = Math.sin((deg * Math.PI) / 180);
      const uz = Math.cos((deg * Math.PI) / 180);
      const g = buildGraph([
        { x0: 0, z0: -200, x1: 0, z1: 400, w: 8, cls: STREET, name: "main", rw: 20 },
        { x0: 0, z0: 80, x1: ux * 200, z1: 80 + uz * 200, w: 8, cls: STREET, name: "back", rw: 20 },
      ]);
      const sky = skylineOf([{ x: 50, z: 24, ux: 1, uz: 0, hu: 40, hv: 16, top: 15 }]);
      // Walking north at 3 m/s, at the origin as the first appearance is due.
      const r = run(directorTownOf(g, sky, FLAT), { x: 0, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 }, gameView, null, OUT_OF_VIEW);
      const a = r.until("appearance", DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + 15);
      return { a, lookout: r.d.state().lookout };
    };
    expect(placedFor(110).a).toBeNull();
    const { a, lookout } = placedFor(95);
    expect(a).not.toBeNull();
    expect(lookout).toMatchObject({ x: 0, z: 80, side: true });
    expect(lookout!.distance).toBeGreaterThanOrEqual(110 * 0.85);
  });
});

describe("the frame alone", () => {
  it("never takes a spot hidden by the frame alone past 40 degrees: an open side street 45 to 75 degrees off the way, out of the frame, is never used", () => {
    // A street north, in sight all along, and a side street east from a crossing 70 m on with nothing beside it: its spots are hidden from
    // a player walking north only by the frame, and the crossing ahead shows them down it at the rung.
    const g = buildGraph([
      { x0: 0, z0: -300, x1: 0, z1: 400, w: 8, cls: STREET, name: "a", rw: 20 },
      { x0: 0, z0: 70, x1: 200, z1: 70, w: 8, cls: STREET, name: "b", rw: 20 },
    ]);
    const walk = { x: 0, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 };
    const r = run(directorTownOf(g, skylineOf([]), FLAT), walk, gameView, null, OUT_OF_VIEW);
    r.go(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + 20);
    expect(appearances(r)).toEqual([]);
    expect(DIRECTOR.frameHalf).toBe(56);
  });

  it("moves, or takes off the stage, one not yet seen that a standing player has turned 61 degrees from: a straight walk could never bring it into the frame", () => {
    const r = openRun({ x: 320, z: 0, vx: 0, vz: 0, yaw: 0 });
    r.until("appearance", 60);
    const at = { ...r.d.stage.creature! };
    expect(off(320, 0, at.x, at.z, 0, 1)).toBeLessThanOrEqual(CONE);
    r.walk.yaw = Math.atan2(at.x - 320, at.z) - (61 * Math.PI) / 180;
    r.go(DIRECTOR.loseAfter + DIRECTOR.retry + 0.1);
    const c = r.d.stage.creature;
    expect(c === null || c.x !== at.x || c.z !== at.z).toBe(true);
    if (c !== null) expect(off(r.walk.x, r.walk.z, c.x, c.z, Math.sin(r.walk.yaw), Math.cos(r.walk.yaw))).toBeLessThanOrEqual(CONE);
  });
});

describe("out of the murk: the far rungs", () => {
  /** The open town through the game's own frame: a player standing on the street at x = 320, facing up it. */
  const standing = () => {
    const walk = { x: 320, z: 0, vx: 0, vz: 0, yaw: 0 };
    const town = fixtureTown(skylineOf([]));
    return { walk, town, r: run(town, walk, gameView) };
  };
  const clearLine = (town: DirectorTown, w: Walk, a: { x: number; y: number; z: number }) =>
    [5.5, 9.6].every((h) => !town.blocked(w.x, EYE, w.z, a.x, a.y + h, a.z));

  it("arrives in view on an open street: ahead, at its rung from the player, on a clear line, fading from 0 to 1 over 2 s with its glow, sighted only from half", () => {
    const { walk, town, r } = standing();
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    expect(a.n).toBe(1);
    // At the rung from the player, ahead within 25 degrees, on a clear line, and in the frame as it arrives.
    expect(a.distance).toBeGreaterThanOrEqual(110 * 0.85);
    expect(a.distance).toBeLessThanOrEqual(110 * 1.15);
    expect(off(walk.x, walk.z, a.x, a.z, 0, 1)).toBeLessThanOrEqual(DIRECTOR.murkCone);
    expect(clearLine(town, walk, a)).toBe(true);
    expect(figureShows(town, gameView(walk), a.x, a.y, a.z, false)).toBe(true);
    const s = r.d.state();
    expect(s).toMatchObject({ inView: true, withdrew: false, seen: false, sighted: false });
    expect(s.lookout).toMatchObject({ along: 0, side: false });
    // From nothing: under one frame's fade as it arrives.
    expect(r.d.stage.fade).toBeLessThanOrEqual(DT / DIRECTOR.fadeIn + 1e-9);
    // In sight all along, it is sighted only once half faded in, a second on; the glow comes with the figure.
    const came = r.t;
    let sightedAt = -1;
    while (r.t < came + DIRECTOR.fadeIn + 0.5) {
      r.go(DT);
      const now = r.d.state();
      expect(r.d.stage.card!.alpha).toBeCloseTo(r.d.stage.fade, 9);
      if (now.seen && sightedAt < 0) {
        sightedAt = r.t;
        expect(now.fade).toBeGreaterThanOrEqual(0.5 - 1e-9);
      }
      if (!now.seen) expect(now.fade).toBeLessThan(0.5 + DT / DIRECTOR.fadeIn);
    }
    expect(sightedAt - came).toBeCloseTo(DIRECTOR.fadeIn / 2, 1);
    expect(r.d.stage.fade).toBe(1);
    expect(r.d.stage.card!.alpha).toBe(1);
    // Where it arrived: never moved.
    expect(r.d.stage.creature).toMatchObject({ x: a.x, z: a.z });
    expect(r.d.state().moved).toBe(0);
  });

  it("falls back to the placing out of sight where no spot ahead has a clear line: down the side street, at full", () => {
    // The side streets' town with a wall across the street ahead, 68 to 110 m on: nothing within 25 degrees at the rung, even at its
    // widest, has a clear line.
    const walk = { x: 0, z: -3 * (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen), vx: 0, vz: 3, yaw: 0 };
    const r = run(sideTown([{ x: 0, z: 89, ux: 1, uz: 0, hu: 30, hv: 21, top: 15 }]), walk, gameView);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    const s = r.d.state();
    expect(s.inView).toBe(false);
    expect(s.lookout).toMatchObject({ x: 0, z: 60, side: true });
    expect(figureShows(sideTown(), gameView(walk), a.x, a.y, a.z, true)).toBe(false);
    expect(r.d.stage.fade).toBe(1);
  });

  it("withdraws when walked at: each far rung within its own distance (60, 45, 40 m), fading out where it stands over 1 s; then the stage is empty", () => {
    for (let k = 0; k < DIRECTOR.farRungs; k++) {
      // On the open street, unseen (the view sees only where it is pointed) until the rung asked for is on the stage.
      const r = openRun({ x: 320, z: 0, vx: 0, vz: 0, yaw: 0 });
      // The time played (the run's own `t` is not carried by the copy `openRun` returns).
      const played = () => r.d.state().played;
      r.until("appearance", 60);
      for (let f = 0; f < k; f++) {
        r.d.force();
        r.go(DT);
      }
      const a = appearances(r).at(-1)!;
      expect(a.n).toBe(k + 1);
      expect(r.d.state().inView, `rung ${k + 1}`).toBe(true);
      // Looked at, then walked at: it withdraws the frame the player comes within its distance, never sooner.
      r.lookAtIt();
      const at = { x: a.x, z: a.z };
      const within = DIRECTOR.withdrawWithin[k] as number;
      const d0 = Math.hypot(at.x - r.walk.x, at.z - r.walk.z);
      r.walk.vx = ((at.x - r.walk.x) / d0) * WALK;
      r.walk.vz = ((at.z - r.walk.z) / d0) * WALK;
      while (!r.d.state().withdrew && played() < 200) {
        r.go(DT);
        if (!r.d.state().withdrew) expect(Math.hypot(at.x - r.walk.x, at.z - r.walk.z), `rung ${k + 1}`).toBeGreaterThanOrEqual(within - WALK * DT - 1e-6);
      }
      expect(r.d.state().sighted, `rung ${k + 1}`).toBe(true);
      expect(Math.hypot(at.x - r.walk.x, at.z - r.walk.z), `rung ${k + 1}`).toBeLessThan(within);
      expect(within).toBeGreaterThanOrEqual(DIRECTOR.nearest);
      // Fading out where it stands, the glow with it, over a second from where its fade had come to; then the stage is empty.
      const from = played();
      let fade = r.d.stage.fade;
      const fadeFrom = fade + DT / DIRECTOR.fadeOut;
      while (r.d.stage.creature !== null && played() < from + 2) {
        expect(r.d.stage.creature, `rung ${k + 1}`).toMatchObject(at);
        r.go(DT);
        if (r.d.stage.creature !== null) {
          expect(r.d.stage.fade).toBeLessThan(fade);
          expect(r.d.stage.card!.alpha).toBeCloseTo(r.d.stage.fade, 9);
          fade = r.d.stage.fade;
        }
      }
      expect(played() - from, `rung ${k + 1}`).toBeCloseTo(DIRECTOR.fadeOut * Math.min(1, fadeFrom), 1);
      expect(r.d.stage.creature).toBeNull();
      expect(r.d.stage.card).toBeNull();
      expect(r.d.state()).toMatchObject({ withdrew: true, appearances: k + 1 });
      expect(r.d.state().lastSeen!).toBeLessThan(within);
    }
  });

  it("after a withdrawal, brings the next at its own rung once 28 s are up, nearer only than the withdrawn one stood as it arrived: walked at in turn, 110, then 80, then 60", () => {
    // Walking up the open street at play's walk, looking ahead: each one is watched down to its withdrawal distance.
    const walk = { x: 320, z: 0, vx: 0, vz: WALK, yaw: 0 };
    const r = run(fixtureTown(skylineOf([])), walk, gameView);
    let a = r.until("appearance", 40);
    for (let k = 0; k < DIRECTOR.farRungs; k++) {
      if (a?.kind !== "appearance") throw new Error(`no appearance ${k + 1}`);
      expect(a.n).toBe(k + 1);
      while (r.d.stage.creature !== null && r.t < 200) r.go(DT);
      const s = r.d.state();
      expect(s.withdrew, `appearance ${k + 1}`).toBe(true);
      expect(s.lastSeen!, `appearance ${k + 1}`).toBeLessThan(DIRECTOR.withdrawWithin[k]!);
      // The limit the next stands nearer than: where this one stood as it arrived, not where it was last seen.
      expect(s.nearerThan, `appearance ${k + 1}`).toBeCloseTo(a.distance, 6);
      if (k + 1 >= DIRECTOR.farRungs) break;
      const b = r.until("appearance", 40);
      if (b?.kind !== "appearance") throw new Error(`no appearance ${k + 2}`);
      // The next rung, at its own rung's tolerance: the 80 m one at 68 to 92 m, not squeezed under the 60 m the first was watched to.
      const rung = DIRECTOR.ladder[k + 1] as number;
      expect(b.n).toBe(k + 2);
      expect(b.at - a.at).toBeGreaterThanOrEqual(DIRECTOR.between - DT);
      expect(b.distance, `appearance ${k + 2}`).toBeGreaterThanOrEqual(rung * (1 - DIRECTOR.tolerance));
      expect(b.distance, `appearance ${k + 2}`).toBeLessThanOrEqual(rung * (1 + DIRECTOR.tolerance));
      expect(b.distance, `appearance ${k + 2}`).toBeLessThan(a.distance - 2);
      a = b;
    }
  });

  it("after one is lost any other way (looked away from), brings the next nearer than it was last seen", () => {
    for (const lostAt of [94, 75]) {
      // Standing on the open street looking at the first; walked toward it to `lostAt`, then turned away until it is lost.
      const walk = { x: 320, z: 0, vx: 0, vz: 0, yaw: 0 };
      const r = run(fixtureTown(skylineOf([])), walk, gameView);
      const a = r.until("appearance", 40);
      if (a?.kind !== "appearance") throw new Error("no appearance");
      r.go(1.5);
      expect(r.d.state().seen).toBe(true);
      walk.vz = WALK;
      while (Math.hypot(a.x - walk.x, a.z - walk.z) > lostAt) r.go(DT);
      walk.vz = 0;
      walk.yaw = Math.PI;
      r.go(DIRECTOR.loseAfter + 0.2);
      expect(r.d.stage.creature).toBeNull();
      const s = r.d.state();
      expect(s.withdrew).toBe(false);
      expect(s.lastSeen!).toBeCloseTo(lostAt, 0);
      expect(s.nearerThan).toBe(s.lastSeen);
      // Turned back up the street: the next, nearer than it was last seen.
      walk.yaw = 0;
      const b = r.until("appearance", 40);
      if (b?.kind !== "appearance") throw new Error("no second appearance");
      expect(b.n).toBe(2);
      expect(b.distance, `lost at ${lostAt} m`).toBeLessThan(s.lastSeen! - 2 + 1e-9);
    }
  });

  it("is sighted before it withdraws, even by one who sprints straight at it from a placing in the widened band, at each far rung", () => {
    const SPRINT = 7;
    for (let k = 0; k < DIRECTOR.farRungs; k++) {
      // The earlier rungs' spots straight ahead, and for this rung one spot only, a little outside its withdrawal distance: the
      // widened band's lowest reach (nothing in its own band, so it widens after 3 s).
      const near = (DIRECTOR.withdrawWithin[k] as number) + [14, 10, 5][k]!;
      const points: [number, number][] = [];
      for (let j = 0; j < k; j++) points.push([0, DIRECTOR.ladder[j] as number]);
      points.push([0, near]);
      const walk = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
      const eye = { x: 0, y: EYE, z: 0 };
      const view = spotView(eye);
      const r = run(spotTown(points), walk, (w) => {
        eye.x = w.x;
        eye.z = w.z;
        return view;
      });
      // Unseen (looking nowhere) to this rung.
      let a = r.until("appearance", 60);
      for (let f = 0; f < k; f++) {
        r.d.force();
        a = r.until("appearance", 10);
      }
      if (a?.kind !== "appearance") throw new Error(`no appearance ${k + 1}`);
      expect(a.n, `rung ${k + 1}`).toBe(k + 1);
      expect(a.z, `rung ${k + 1}`).toBeCloseTo(near, 6);
      // Turned to it at once and sprinted straight at it: sighted before it withdraws.
      view.at = { x: a.x, z: a.z };
      walk.vz = SPRINT;
      let sightedAt = -1;
      let withdrewAt = -1;
      for (let i = 0; i < 600 && withdrewAt < 0; i++) {
        r.go(DT);
        const s = r.d.state();
        if (s.sighted && sightedAt < 0) sightedAt = i;
        if (s.withdrew && withdrewAt < 0) withdrewAt = i;
      }
      expect(withdrewAt, `rung ${k + 1}`).toBeGreaterThanOrEqual(0);
      expect(sightedAt, `rung ${k + 1}`).toBeGreaterThanOrEqual(0);
      expect(sightedAt, `rung ${k + 1}`).toBeLessThan(withdrewAt);
    }
  });

  it("keeps fading in through the lull's beginning, and is taken off the stage at a catch that comes mid-fade: nothing half-faded through the strike", () => {
    // The caps brought to just after the first appearance, so the lull begins while it fades in under the player's eyes.
    const EARLY: DirectorTuning = { ...DIRECTOR, capAt: 25.4, hardCapAt: 25.5 };
    const walk = { x: 320, z: 0, vx: 0, vz: 0, yaw: 0 };
    const r = run(fixtureTown(skylineOf([])), walk, gameView, null, EARLY);
    r.until("appearance", 40);
    const lull = r.until("lull", 2);
    expect(lull).not.toBeNull();
    // In sight as the lull begins: it stands, and its fade goes on, not frozen.
    expect(r.d.stage.creature).not.toBeNull();
    const at = r.d.stage.fade;
    expect(at).toBeLessThan(1);
    r.go(0.2);
    expect(r.d.stage.fade).toBeGreaterThan(at);
    expect(r.d.stage.fade).toBeLessThan(1);
    // The catch comes mid-fade (coldnext in the lull): the figure and its glow leave the stage.
    r.d.force();
    r.go(DT);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(true);
    expect(r.d.stage.creature).toBeNull();
    expect(r.d.stage.card).toBeNull();
    // And the lull beginning mid-fade with the player turned away: off the stage at once.
    const away = { x: 320, z: 0, vx: 0, vz: 0, yaw: 0 };
    const q = run(fixtureTown(skylineOf([])), away, gameView, null, EARLY);
    q.until("appearance", 40);
    away.yaw = Math.PI;
    expect(q.until("lull", 2)).not.toBeNull();
    expect(q.d.stage.creature).toBeNull();
  });

  it("does not withdraw with the switch off: walked at, a far rung stands, to the near catch", () => {
    const walk = { x: 320, z: 0, vx: 0, vz: 0, yaw: 0 };
    const r = run(fixtureTown(skylineOf([])), walk, gameView, null, NO_WITHDRAW);
    const a = r.until("appearance", 60);
    if (a?.kind !== "appearance") throw new Error("no appearance");
    walk.vz = WALK;
    const caught = r.until("catch", 40);
    expect(caught).toMatchObject({ kind: "catch", why: "near" });
    expect(r.d.state().withdrew).toBe(false);
    expect(appearances(r)).toHaveLength(1);
  });

  it("never withdraws a near rung: walked at, the fourth ends in the near catch at 30 m", () => {
    const r = openRun({ x: 320, z: 45, vx: 0, vz: 0, yaw: 0 });
    r.until("appearance", 60);
    for (let k = 1; k < 4; k++) {
      r.d.force();
      r.go(DT);
    }
    expect(appearances(r).map((a) => a.n)).toEqual([1, 2, 3, 4]);
    expect(r.d.state().inView).toBe(false);
    expect(r.d.stage.fade).toBe(1);
    r.lookAtIt();
    const c = { ...r.d.stage.creature! };
    const d = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
    r.walk.vx = ((c.x - r.walk.x) / d) * WALK;
    r.walk.vz = ((c.z - r.walk.z) / d) * WALK;
    const caught = r.until("catch", 30);
    expect(caught).toMatchObject({ kind: "catch", why: "near" });
    expect(r.d.state().withdrew).toBe(false);
  });
});

describe("when it moves", () => {
  it("never while it is seen, and only after 1.5 s unseen; each time nearer, to the fifth; then the lull when it is lost, and the catch when the player turns back", () => {
    // At 28 s between appearances the fifth would come after the cap (25 s and four times 28): this walk up the ladder has 20.
    const QUICK: DirectorTuning = { ...DIRECTOR, between: 20 };
    const r = openRun({ x: 320, z: 45, vx: 0, vz: 0, yaw: 0 }, QUICK);
    r.until("appearance", 60);
    let at = { ...r.d.stage.creature! };
    // Seen for longer than the time between appearances: it stands.
    r.lookAtIt();
    r.go(QUICK.between + 1);
    expect(r.d.stage.creature).toEqual(at);
    expect(appearances(r)).toHaveLength(1);
    for (let k = 1; k < DIRECTOR.ladder.length; k++) {
      // Lost: not yet at 1.4 s, gone by 1.55 s, and back at the next rung no sooner than `between` after it came: at once where that is
      // up (the first time, after half a minute in sight), else off the stage until it is.
      r.lookAway();
      r.go(1.4);
      expect(r.d.stage.creature, `rung ${k}`).toEqual(at);
      r.go(0.15);
      expect(r.d.stage.creature, `rung ${k}`).not.toEqual(at);
      if (k === 1) expect(appearances(r), "the first lost after more than the time between: the next at once").toHaveLength(2);
      if (appearances(r).length < k + 1) {
        expect(r.d.stage.creature, `rung ${k}`).toBeNull();
        expect(r.d.stage.card, `rung ${k}`).toBeNull();
        r.until("appearance", QUICK.between + 2);
      }
      const now = appearances(r);
      expect(now, `rung ${k}`).toHaveLength(k + 1);
      const a = now[k]!;
      expect(a.at - now[k - 1]!.at, `rung ${k}`).toBeGreaterThanOrEqual(QUICK.between - DT);
      expect(a.distance).toBeLessThanOrEqual((DIRECTOR.ladder[k] as number) * 1.15);
      expect(a.distance).toBeLessThan(now[k - 1]!.distance);
      at = { ...r.d.stage.creature! };
      // Seen again for three seconds.
      r.lookAtIt();
      r.go(3);
      expect(r.d.stage.creature).toEqual(at);
    }
    // The fifth is the trigger.
    expect(r.d.state()).toMatchObject({ phase: "armed", trigger: "fifth", appearances: 5 });
    // Turned away from: the lull, once it is lost, and silence until the player turns back.
    r.walk.yaw = Math.PI;
    r.lookAway();
    const lull = r.until("lull", 1);
    expect(lull).not.toBeNull();
    r.go(2);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(false);
    r.walk.yaw = 0.1;
    r.go(DT);
    const caught = r.beats.find((b) => b.kind === "catch");
    expect(caught).toMatchObject({ kind: "catch", why: "turned" });
    expect(r.d.state().phase).toBe("caught");
  });

  it("moves an appearance not yet seen, unseen and without a beat, to stay ahead of a player who turns back", () => {
    const r = openRun({ x: 240, z: 200, vx: 0, vz: 1.4, yaw: 0 });
    r.until("appearance", 60);
    r.walk.vz = -1.4;
    r.walk.yaw = Math.PI;
    r.go(4);
    const s = r.d.state();
    expect(s.moved).toBeGreaterThanOrEqual(1);
    expect(s.appearances).toBe(1);
    expect(appearances(r)).toHaveLength(1);
    const c = r.d.stage.creature!;
    expect(off(r.walk.x, r.walk.z, c.x, c.z, 0, -1)).toBeLessThanOrEqual(CONE);
  });

  it("catches at once a player who comes within 30 m of it while it is seen, and takes it off the stage for the strike (withdrawal off: a far rung stands)", () => {
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 }, NO_WITHDRAW);
    r.until("appearance", 60);
    r.lookAtIt();
    const c = { ...r.d.stage.creature! };
    const d = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
    r.walk.vx = ((c.x - r.walk.x) / d) * 7;
    r.walk.vz = ((c.z - r.walk.z) / d) * 7;
    const caught = r.until("catch", 30);
    expect(caught).toMatchObject({ kind: "catch", why: "near", x: c.x, z: c.z });
    const left = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
    expect(left).toBeLessThan(DIRECTOR.nearest);
    expect(left).toBeGreaterThan(DIRECTOR.nearest - 0.5);
    // Nearer than 30 m, it is not drawn through the strike.
    expect(r.d.stage.creature).toBeNull();
    expect(r.d.stage.card).toBeNull();
    // With the switch off, nothing withdrew.
    expect(r.d.state().withdrew).toBe(false);
  });

  it("is gone once it has been seen and then lost for 1.5 s, whether or not the next can be placed: looked back at, nothing stands there", () => {
    // The open town through the game's own frame: a player who walks north looking back has it placed ahead of them, where a look
    // ahead finds it (nothing hides anything here); then stands.
    const walk = { x: 320, z: 0, vx: 0, vz: 1.4, yaw: Math.PI };
    const r = run(fixtureTown(skylineOf([])), walk, gameView);
    r.until("appearance", 80);
    walk.vz = 0;
    const c = { ...r.d.stage.creature! };
    // Turned to it: seen.
    const toIt = Math.atan2(c.x - walk.x, c.z - walk.z);
    walk.yaw = toIt;
    r.go(1);
    expect(r.d.state().seen).toBe(true);
    // Turned the other way (its whole cone in the frame, so nothing ahead is free) for 1.6 s, then back.
    walk.yaw = toIt + Math.PI;
    r.go(1.6);
    expect(r.d.stage.creature).toBeNull();
    expect(r.d.stage.card).toBeNull();
    walk.yaw = toIt;
    r.go(2);
    expect(r.d.stage.creature).toBeNull();
    expect(r.d.state().seen).toBe(false);
    expect(appearances(r)).toHaveLength(1);
  });

  it("comes back no sooner than twenty-eight seconds after the last came, and as soon as that is up where it was lost before", () => {
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 });
    const first = r.until("appearance", 60)!;
    r.lookAtIt();
    r.go(2);
    r.lookAway();
    r.go(1.55);
    expect(r.d.stage.creature).toBeNull();
    const second = r.until("appearance", DIRECTOR.between + 2)!;
    expect(second.at - first.at).toBeGreaterThanOrEqual(DIRECTOR.between - DT);
    expect(second.at - first.at).toBeLessThanOrEqual(DIRECTOR.between + DIRECTOR.retry + DT);
    expect(DIRECTOR.between).toBe(28);
  });

  it("is first seen, walked up on round a corner, at 0.65 of its rung or more: moved unseen before it can be seen nearer", () => {
    // A street straight on, and a side street across it 100 m on; a tall block fills the corner, so the side street is hidden
    // until the player is almost at the crossing.
    const g = buildGraph([
      { x0: 0, z0: 0, x1: 0, z1: 400, w: 8, cls: STREET, name: "main", rw: 20 },
      { x0: 0, z0: 100, x1: 200, z1: 100, w: 8, cls: STREET, name: "side", rw: 20 },
    ]);
    const sky = skylineOf([{ x: 50, z: 50, ux: 1, uz: 0, hu: 45, hv: 45, top: 15 }]);
    // Walking north at 2 m/s from well back (a lookout is where a walk takes the player), looking ahead.
    const walk = { x: -1, z: -90, vx: 0, vz: 2, yaw: 0 };
    const r = run(directorTownOf(g, sky, FLAT), walk, gameView, null, OUT_OF_VIEW);
    const seen = sightings(r);
    r.until("appearance", 80);
    // Walking on, looking half right, toward where the side street opens.
    walk.yaw = Math.PI / 4;
    seen.step(50);
    expect(seen.first.has(1), "sighted").toBe(true);
    expect(seen.first.get(1)!).toBeGreaterThanOrEqual(110 * 0.65);
    expect(seen.tooNear).toEqual([]);
  });

  it("stands nearer each time than the last one stood when it was last seen: the wide tolerance never puts a later rung further", () => {
    // Two spots: one 100 m ahead for the first, and one 104 m off to the right, which only the wide tolerance lets the second take.
    const walk = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
    const eye = { x: 0, y: EYE, z: 0 };
    const view = spotView(eye);
    const r = run(spotTown([[0, 100], [100, 30]]), walk, () => view);
    const first = r.until("appearance", 60);
    if (first?.kind !== "appearance") throw new Error("no appearance");
    expect(first.distance).toBeCloseTo(100, 6);
    view.at = { x: 0, z: 100 };
    r.go(2);
    expect(r.d.state().seen).toBe(true);
    // Turned to face the other spot, and the first lost.
    walk.yaw = Math.PI / 2;
    view.at = null;
    r.go(20);
    for (const a of appearances(r).slice(1)) expect(a.distance, `appearance ${a.n}`).toBeLessThan(100);
  });

  it("is never seen nearer than 30 m when walked up to unseen: off the stage first, in the stalk and in the lull", () => {
    // In the stalk: seen at about 36 m, then lost round a corner while the player sprints at it, and looked for where it stood (withdrawal
    // off, so a far rung walked at stands).
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 }, NO_WITHDRAW);
    const seen = sightings(r);
    r.until("appearance", 60);
    r.lookAtIt();
    const c = { ...r.d.stage.creature! };
    const toward = (speed: number) => {
      const d = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
      r.walk.vx = ((c.x - r.walk.x) / d) * speed;
      r.walk.vz = ((c.z - r.walk.z) / d) * speed;
    };
    toward(7);
    while (Math.hypot(c.x - r.walk.x, c.z - r.walk.z) > 36) seen.step(DT);
    r.lookAway();
    seen.step(1.4);
    expect(Math.hypot(c.x - r.walk.x, c.z - r.walk.z)).toBeLessThan(NEAREST);
    expect(r.d.stage.creature === null || Math.hypot(r.d.stage.creature.x - c.x, r.d.stage.creature.z - c.z) > 1).toBe(true);
    r.view.at = { x: c.x, z: c.z };
    r.walk.vx = 0;
    r.walk.vz = 0;
    seen.step(1);
    expect(seen.tooNear).toEqual([]);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(false);
  });

  it("leaves the stage as the lull begins: a player who walks back to it unseen finds nothing, and is caught on turning to where it stood", () => {
    const r = openRun({ x: 320, z: 45, vx: 0, vz: 0, yaw: 0 });
    const seen = sightings(r);
    r.until("appearance", 60);
    for (let k = 1; k < DIRECTOR.ladder.length; k++) {
      r.d.force();
      r.go(DT);
    }
    expect(r.d.state()).toMatchObject({ phase: "armed", appearances: 5 });
    const c = { ...r.d.stage.creature! };
    r.lookAtIt();
    seen.step(1);
    // Turned away: the lull, and it is gone.
    r.walk.yaw = Math.PI;
    r.lookAway();
    expect(r.until("lull", 1)).not.toBeNull();
    expect(r.d.stage.creature).toBeNull();
    expect(r.d.stage.card).toBeNull();
    // Backing toward where it stood, unseen, to well inside 30 m.
    const d = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
    r.walk.vx = ((c.x - r.walk.x) / d) * 7;
    r.walk.vz = ((c.z - r.walk.z) / d) * 7;
    seen.step(2.5);
    expect(Math.hypot(c.x - r.walk.x, c.z - r.walk.z)).toBeLessThan(20);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(false);
    // Turned to where it stood, looking right at it: nothing there, and the catch.
    r.walk.vx = 0;
    r.walk.vz = 0;
    r.walk.yaw = Math.atan2(c.x - r.walk.x, c.z - r.walk.z);
    r.view.at = { x: c.x, z: c.z };
    seen.step(DT);
    expect(r.beats.find((b) => b.kind === "catch")).toMatchObject({ kind: "catch", why: "turned", x: c.x, z: c.z });
    expect(r.d.stage.creature).toBeNull();
    expect(seen.tooNear).toEqual([]);
  });
});

describe("the trigger and the catch, whatever the player does", () => {
  it("comes at 1:50 for a player who never looks at it: the lull, then the catch within four seconds", () => {
    const r = openRun({ x: 240, z: 0, vx: 0, vz: 1.4, yaw: 0 });
    const lull = r.until("lull", 200);
    const caught = r.until("catch", 10);
    expect(lull!.at).toBeGreaterThanOrEqual(DIRECTOR.capAt);
    expect(lull!.at).toBeLessThan(DIRECTOR.capAt + 0.1);
    expect(caught!.at - lull!.at).toBeLessThanOrEqual(DIRECTOR.catchWait + DT);
    expect(DIRECTOR.capAt).toBe(110);
    expect(DIRECTOR.catchWait).toBe(4);
  });

  it("comes for a player far out of town, with no street ahead: no appearance, and the catch by 1:54", () => {
    const r = openRun({ x: 5000, z: 5000, vx: 7, vz: 0, yaw: Math.PI / 2 });
    const caught = r.until("catch", 200);
    expect(caught).not.toBeNull();
    expect(caught!.at).toBeLessThanOrEqual(DIRECTOR.capAt + DIRECTOR.catchWait + 0.1);
    expect(r.beats.map((b) => b.kind)).toEqual(["omen", "lull", "catch"]);
  });

  it("comes at 2:00 at the latest for a player who stares at it: the lull at 1:56 under their eyes, where it stands until it is out of sight, and the catch four seconds on", () => {
    // The hard cap and the lull's wait together end by 2:00.
    expect(DIRECTOR.hardCapAt).toBe(116);
    expect(DIRECTOR.hardCapAt + DIRECTOR.catchWait).toBeLessThanOrEqual(120);
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 });
    r.until("appearance", 60);
    const c = { ...r.d.stage.creature! };
    r.lookAtIt();
    const lull = r.until("lull", 200)!;
    expect(lull.at).toBeGreaterThanOrEqual(DIRECTOR.hardCapAt);
    expect(lull.at).toBeLessThan(DIRECTOR.hardCapAt + 0.1);
    // Seen as the lull begins, it does not vanish under the player's eyes.
    expect(r.d.stage.creature).toEqual(c);
    const caught = r.until("catch", 10);
    expect(caught!.at).toBeGreaterThanOrEqual(DIRECTOR.hardCapAt + DIRECTOR.catchWait - 0.1);
    expect(caught!.at).toBeLessThan(DIRECTOR.hardCapAt + DIRECTOR.catchWait + 0.1);
    expect(caught!.at).toBeLessThan(120 + 0.1);
  });

  it("arms the trigger as the ladder's own, not the fifth's, where a player walked up on the fourth in sight and no rung is left nearer", () => {
    // One street of spots straight ahead, at the first four rungs: forced on to the fourth, which the player then walks up on to 33 m.
    const walk = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
    const eye = { x: 0, y: EYE, z: 0 };
    const view = spotView(eye);
    const r = run(spotTown([[0, 110], [0, 80], [0, 60], [0, 45]]), walk, (w) => {
      eye.x = w.x;
      eye.z = w.z;
      return view;
    });
    r.until("appearance", 60);
    for (let k = 1; k < 4; k++) {
      r.d.force();
      r.until("appearance", 10);
    }
    expect(appearances(r).map((a) => a.n)).toEqual([1, 2, 3, 4]);
    view.at = { x: 0, z: 45 };
    walk.vz = 3;
    while (45 - walk.z > 33) r.go(DT);
    walk.vz = 0;
    expect(r.d.state().seen).toBe(true);
    view.at = null;
    r.until("lull", DIRECTOR.between + 5);
    const s = r.d.state();
    expect(s).toMatchObject({ appearances: 4, trigger: "ladder" });
    expect(stateLine(s)).toContain("trigger: ladder");
    expect(appearances(r)).toHaveLength(4);
  });
});

describe("seen", () => {
  const eye = { x: 0, y: EYE, z: 0 };
  const view = pinholeView(eye, 0, 0, GAME_FOV, ASPECT);
  const town = (boxes: Parameters<typeof skylineOf>[0]) => ({ blocked: (ex: number, ey: number, ez: number, px: number, py: number, pz: number) => sightBlocked(skylineOf(boxes), ex, ey, ez, px, py, pz) });

  it("is in the frame and not hidden by the buildings, within the fog; its head over a low roof counts", () => {
    expect(figureShows(town([]), view, 0, 0, 100, false)).toBe(true);
    // Behind a tall building, in the frame: unseen.
    expect(figureShows(town([{ x: 0, z: 50, ux: 1, uz: 0, hu: 10, hv: 5, top: 15 }]), view, 0, 0, 100, false)).toBe(false);
    // Behind a one-storey building near it: its head shows.
    expect(figureShows(town([{ x: 0, z: 90, ux: 1, uz: 0, hu: 10, hv: 3, top: 5 }]), view, 0, 0, 100, false)).toBe(true);
    // Out of the frame, to the side and behind.
    expect(figureShows(town([]), view, 100, 0, 0, false)).toBe(false);
    expect(figureShows(town([]), view, 0, 0, -100, false)).toBe(false);
    // Beyond the fog.
    expect(figureShows(town([]), view, 0, 0, DIRECTOR.seenRange + 5, false)).toBe(false);
    expect(DIRECTOR.seenRange).toBeLessThanOrEqual(200);
  });

  it("as it arrives is taken wider: a figure just outside the frame's edge counts as seen", () => {
    // Just outside the right edge at 50 m (the frame's half width there is tan(fov/2) * aspect * 50).
    const half = Math.tan(GAME_FOV / 2) * ASPECT * 50;
    const x = half + 2.5;
    expect(figureShows(town([]), view, x, 0, 50, false)).toBe(false);
    expect(figureShows(town([]), view, x, 0, 50, true)).toBe(true);
  });
});

describe("its glow against what stands behind it", () => {
  /** A player at the origin facing north, the creature 110 m ahead, and a wall across its line `wall` metres behind it (none if null). */
  const glowWith = (wall: number | null) => {
    const sky = skylineOf(wall === null ? [] : [{ x: 0, z: 110 + wall + 1, ux: 1, uz: 0, hu: 30, hv: 1, top: 15 }]);
    const town = spotTown([[0, 110]], sky);
    let lines = 0;
    let most = 0;
    const counted: DirectorTown = { ...town, clearTo: (ex, ey, ez, px, py, pz) => (lines++, town.clearTo(ex, ey, ez, px, py, pz)) };
    const eye = { x: 0, y: EYE, z: 0 };
    const r = run(counted, { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }, () => spotView(eye));
    r.until("appearance", 60);
    lines = 0;
    r.go(2, () => {
      most = Math.max(most, lines);
      lines = 0;
    });
    const c = r.d.stage.creature!;
    const card = r.d.stage.card!;
    return { c, card, behind: Math.hypot(card.x - c.x, card.z - c.z), state: r.d.state(), most };
  };

  it("stands 35 m behind it where nothing stands nearer, at its full size and light", () => {
    const { behind, card, state, most } = glowWith(null);
    expect(behind).toBeCloseTo(CARD_BEHIND, 6);
    expect(state.cardBehind).toBeCloseTo(CARD_BEHIND, 6);
    expect(card.scale).toBeCloseTo(1, 9);
    expect(card.light).toBeCloseTo(1, 9);
    // One line of sight a frame.
    expect(most).toBe(1);
  });

  it("stands in front of a wall 12 m behind it, smaller as the eye sees it no larger, and dimmer: mist on the wall", () => {
    const { behind, card, state, c } = glowWith(12);
    expect(behind).toBeCloseTo(12 - CARD_MARGIN, 1);
    expect(behind).toBeLessThan(12);
    expect(state.cardBehind).toBeCloseTo(behind, 6);
    // As large to the eye as at 35 m: its size in proportion to its distance from the eye.
    const d = Math.hypot(c.x, c.z);
    expect(card.scale).toBeCloseTo((d + behind) / (d + CARD_BEHIND), 6);
    expect(card.light).toBeLessThan(1);
    expect(card.light).toBeGreaterThan(CARD_DIM);
  });

  it("stands at its nearest, 3 m behind it, before a wall 2 m behind it, at its dimmest", () => {
    const { behind, card } = glowWith(2);
    expect(CARD_NEAREST).toBe(3);
    expect(behind).toBeCloseTo(CARD_NEAREST, 6);
    expect(card.light).toBeCloseTo(CARD_DIM, 9);
  });
});

describe("its glow", () => {
  it("stands 35 m behind it on the line from the eye, faces the eye, and fades in over a second at each appearance out of sight", () => {
    const r = openRun({ x: 320, z: 320, vx: 0, vz: 0, yaw: Math.PI / 2 }, OUT_OF_VIEW);
    r.until("appearance", 60);
    const c = r.d.stage.creature!;
    const card = r.d.stage.card!;
    expect(card.alpha).toBeLessThan(0.05);
    r.go(0.5);
    expect(r.d.stage.card!.alpha).toBeCloseTo(0.5, 1);
    r.go(0.55);
    expect(r.d.stage.card!.alpha).toBe(1);
    // On the line from the eye through the creature, 35 m past it.
    const e = r.d.stage.eye;
    const ex = c.x - e.x;
    const ez = c.z - e.z;
    const l = Math.hypot(ex, ez);
    expect(r.d.stage.card!.x).toBeCloseTo(c.x + (ex / l) * CARD_BEHIND, 6);
    expect(r.d.stage.card!.z).toBeCloseTo(c.z + (ez / l) * CARD_BEHIND, 6);
    // Facing the eye.
    const yaw = r.d.stage.card!.yaw;
    const fx = e.x - r.d.stage.card!.x;
    const fz = e.z - r.d.stage.card!.z;
    expect((Math.sin(yaw) * fx + Math.cos(yaw) * fz) / Math.hypot(fx, fz)).toBeCloseTo(1, 9);
    // Higher than the creature's feet, as the eye sees its middle against it.
    expect(r.d.stage.card!.y).toBeGreaterThan(c.y + 4);
    // The player moves: it follows the line.
    r.walk.x += 10;
    r.go(DT);
    const e2 = r.d.stage.eye;
    const l2 = Math.hypot(c.x - e2.x, c.z - e2.z);
    expect(r.d.stage.card!.x).toBeCloseTo(c.x + ((c.x - e2.x) / l2) * CARD_BEHIND, 6);
    // The next appearance starts it again from nothing.
    r.d.force();
    r.go(DT);
    expect(appearances(r)).toHaveLength(2);
    expect(r.d.stage.card!.alpha).toBeLessThan(0.05);
  });
});

describe("the console's coldnext", () => {
  it("brings each beat in turn, and says what it brings", () => {
    const r = openRun({ x: 318, z: 320, vx: 0, vz: 0, yaw: Math.PI / 2 });
    const said: string[] = [];
    for (let i = 0; i < 9; i++) {
      said.push(r.d.force());
      r.go(DT);
    }
    expect(r.beats.map((b) => (b.kind === "appearance" ? `a${b.n}` : b.kind))).toEqual(["omen", "a1", "a2", "a3", "a4", "a5", "lull", "catch"]);
    expect(r.t).toBeLessThan(1);
    expect(said.every((s) => s.length > 0)).toBe(true);
    expect(r.d.state().phase).toBe("caught");
  });
});
