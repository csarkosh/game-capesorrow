import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { crossingsAhead, directorTownOf } from "../../src/game/coldOpen/coldTown.js";
import { STREET } from "../../src/game/map/mapData.js";
import { buildGraph } from "../../src/game/map/mapRoute.js";
import {
  CARD_BEHIND, DIRECTOR, createDirector, figureShows, pinholeView, type Beat, type Director, type DirectorTown, type DirectorView,
} from "../../src/game/coldOpen/director.js";
import { sightBlocked, skylineOf } from "../../src/game/coldOpen/skyline.js";
import { FLAT, blocks, fixtureTown, gridGraph, spotView } from "./fixtureTown.js";

/**
 * The director's rules, on a made town (`fixtureTown.ts`): the beats and their times, the ladder, "ahead", never in view as it arrives,
 * never moving while seen, the 2.5D sight, the glow, the trigger by count and by time, the lull and the catch, and the escapes.
 */

const DT = 1 / 60;
/** The design's numbers, written out here so that a change to them fails: the cone ahead, degrees, and the nearest it is ever placed. */
const CONE = 40;
const NEAREST = 30;
const EYE = 1.6;
const ASPECT = 16 / 9;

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

function run(town: DirectorTown, walk: Walk, viewOf: (w: Walk) => DirectorView): Run {
  const d = createDirector(town);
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
function openRun(walk: Walk) {
  const town = fixtureTown(skylineOf([]));
  const eye = { x: walk.x, y: EYE, z: walk.z };
  const view = spotView(eye);
  const r = run(town, walk, (w) => {
    eye.x = w.x;
    eye.z = w.z;
    return view;
  });
  return { ...r, town, view, eye, lookAtIt: () => (view.at = { x: r.d.stage.creature!.x, z: r.d.stage.creature!.z }), lookAway: () => (view.at = null) };
}

/** The built town (a 15 m building in every block) seen through a pinhole camera at the player's eye, facing their way. */
function builtRun(walk: Walk) {
  const sky = skylineOf(blocks(15));
  const town = fixtureTown(sky);
  return { ...run(town, walk, (w) => pinholeView({ x: w.x, y: EYE, z: w.z }, w.yaw, 0, GAME_FOV, ASPECT)), town, sky };
}

/** The angle between a direction and the bearing from (x, z) to (px, pz), degrees. */
function off(x: number, z: number, px: number, pz: number, dx: number, dz: number): number {
  const bx = px - x;
  const bz = pz - z;
  return (Math.acos((bx * dx + bz * dz) / (Math.hypot(bx, bz) * Math.hypot(dx, dz))) * 180) / Math.PI;
}

const appearances = (r: Run) => r.beats.filter((b): b is Extract<Beat, { kind: "appearance" }> & { at: number } => b.kind === "appearance");

describe("the director's beats in time", () => {
  it("counts only played time; gives the omen at 0:35 and the first appearance ten seconds on, at 110 m ahead", () => {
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
});

describe("where it stands", () => {
  it("is ahead along the way the player moves, even walking backwards looking behind them: never behind", () => {
    const r = openRun({ x: 240, z: 0, vx: 0, vz: 1.4, yaw: Math.PI });
    const first = r.until("appearance", 60);
    if (first?.kind !== "appearance") throw new Error("no appearance");
    expect(off(r.walk.x, r.walk.z, first.x, first.z, 0, 1)).toBeLessThanOrEqual(CONE);
  });

  it("is ahead along the way the player faces when they stand, at each rung of the ladder, never nearer than 30 m", () => {
    const r = openRun({ x: 320, z: 320, vx: 0, vz: 0, yaw: Math.PI / 2 });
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
      expect(off(320, 320, a.x, a.z, 1, 0), `rung ${rung}`).toBeLessThanOrEqual(CONE);
    });
    expect(DIRECTOR.ladder).toEqual([110, 80, 60, 45, 32]);
    expect(DIRECTOR.nearest).toBe(30);
  });

  it("is never nearer than 30 m, even where a nearer spot is closer to the last rung than any other", () => {
    // One street straight ahead: spots every 10 m, so from 2 m along it they lie at 8, 18, 28, 38 ... m ahead. The last rung (32 m)
    // has none within its tolerance; 28 m is the nearest to it, and too near; 38 m is in the wider tolerance it falls back on.
    const g = buildGraph([{ x0: 0, z0: 0, x1: 0, z1: 200, w: 8, cls: STREET, name: "s", rw: 20 }]);
    const town = directorTownOf(g, skylineOf([]), FLAT);
    const eye = { x: 0, y: EYE, z: 2 };
    const r = run(town, { x: 0, z: 2, vx: 0, vz: 0, yaw: 0 }, () => spotView(eye));
    r.until("appearance", 60);
    for (let k = 1; k < 5; k++) {
      r.d.force();
      r.until("appearance", 10);
    }
    const all = appearances(r);
    expect(all.map((a) => a.n)).toEqual([1, 2, 3, 4, 5]);
    expect(all[4]!.distance).toBeGreaterThanOrEqual(NEAREST);
    expect(all[4]!.distance).toBeCloseTo(38, 6);
  });

  it("widens to 75 degrees, never behind, only where nothing within 40 degrees has been free for six seconds", () => {
    // Two streets from the player's corner: one 60 degrees off the way they face, one straight behind them.
    const g = buildGraph([
      { x0: 0, z0: 0, x1: Math.sin(Math.PI / 3) * 200, z1: Math.cos(Math.PI / 3) * 200, w: 8, cls: STREET, name: "a", rw: 20 },
      { x0: 0, z0: 0, x1: 0, z1: -200, w: 8, cls: STREET, name: "b", rw: 20 },
    ]);
    const eye = { x: 0, y: EYE, z: 0 };
    const r = run(directorTownOf(g, skylineOf([]), FLAT), { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }, () => spotView(eye));
    r.go(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + 5.5);
    expect(appearances(r)).toEqual([]);
    const first = r.until("appearance", 1);
    if (first?.kind !== "appearance") throw new Error("no appearance");
    expect(first.at - (DIRECTOR.omenAt + DIRECTOR.firstAfterOmen)).toBeGreaterThanOrEqual(6);
    expect(off(0, 0, first.x, first.z, 0, 1)).toBeCloseTo(60, 3);
    expect(DIRECTOR.wideCone).toBe(75);
  });

  it("is never in view as it arrives, and is placed where the next crossing will show it", () => {
    const r = builtRun({ x: 240, z: 10, vx: 0, vz: 1.4, yaw: 0 });
    const g = gridGraph();
    let checked = 0;
    r.go(125, (b) => {
      for (const beat of b) {
        if (beat.kind !== "appearance") continue;
        const view = pinholeView({ x: r.walk.x, y: EYE, z: r.walk.z }, r.walk.yaw, 0, GAME_FOV, ASPECT);
        expect(figureShows(r.town, view, beat.x, beat.y, beat.z, false), `appearance ${beat.n}`).toBe(false);
        expect(off(r.walk.x, r.walk.z, beat.x, beat.z, 0, 1), `appearance ${beat.n}`).toBeLessThanOrEqual(CONE);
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
      if ((s.phase === "stalk") && !s.seen) r.d.force();
    });
    expect(checked).toBeGreaterThanOrEqual(2);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(true);
  });
});

describe("when it moves", () => {
  it("never while it is seen, and only after 1.5 s unseen; each time nearer, to the fifth; then the lull when it is lost, and the catch when the player turns back", () => {
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 });
    r.until("appearance", 60);
    let at = { ...r.d.stage.creature! };
    // Seen for half a minute: it stands.
    r.lookAtIt();
    r.go(30);
    expect(r.d.stage.creature).toEqual(at);
    expect(appearances(r)).toHaveLength(1);
    for (let k = 1; k < DIRECTOR.ladder.length; k++) {
      // Lost: not yet at 1.4 s, gone by 1.55 s, to the next rung.
      r.lookAway();
      r.go(1.4);
      expect(r.d.stage.creature, `rung ${k}`).toEqual(at);
      r.go(0.15);
      const now = appearances(r);
      expect(now, `rung ${k}`).toHaveLength(k + 1);
      const a = now[k]!;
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

  it("catches at once a player who comes within 30 m of it while it is seen", () => {
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 });
    r.until("appearance", 60);
    r.lookAtIt();
    const c = r.d.stage.creature!;
    const d = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
    r.walk.vx = ((c.x - r.walk.x) / d) * 7;
    r.walk.vz = ((c.z - r.walk.z) / d) * 7;
    const caught = r.until("catch", 30);
    expect(caught).toMatchObject({ kind: "catch", why: "near" });
    const left = Math.hypot(c.x - r.walk.x, c.z - r.walk.z);
    expect(left).toBeLessThan(DIRECTOR.nearest);
    expect(left).toBeGreaterThan(DIRECTOR.nearest - 0.5);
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

  it("comes at 2:00 at the latest for a player who stares at it: the lull and the catch under their eyes", () => {
    const r = openRun({ x: 320, z: 40, vx: 0, vz: 0, yaw: 0 });
    r.until("appearance", 60);
    r.lookAtIt();
    const caught = r.until("catch", 200);
    expect(caught!.at).toBeGreaterThanOrEqual(DIRECTOR.hardCapAt);
    expect(caught!.at).toBeLessThan(DIRECTOR.hardCapAt + 0.1);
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

describe("its glow", () => {
  it("stands 35 m behind it on the line from the eye, faces the eye, and fades in over a second at each appearance", () => {
    const r = openRun({ x: 320, z: 320, vx: 0, vz: 0, yaw: Math.PI / 2 });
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
    const r = openRun({ x: 320, z: 320, vx: 0, vz: 0, yaw: Math.PI / 2 });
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
