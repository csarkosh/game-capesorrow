import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { figureShows, pinholeView, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { homeFor, pointAlong } from "../../src/game/coldOpen/home.js";
import { townSkyline } from "../../src/game/coldOpen/skyline.js";
import { VISITS, VISIT_BODY, VISIT_PLACE, createVisits, type VisitBeat } from "../../src/game/coldOpen/visits.js";
import { STRIDE } from "../../src/sim/town/solid.js";
import { walkGround } from "../../src/sim/car/start.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";
import { FLAT, fixtureTown } from "./fixtureTown.js";
import { skylineOf } from "../../src/game/coldOpen/skyline.js";

/**
 * The seven visits: their timetable in played time, where each stands (its distance within 15 %, in plain sight, the first three ahead, each
 * nearer than the last), how each leaves, the last at 6 m on open ground with its hold and the catch, and the calm choice's frame. The
 * placing is walked on the heavy seeds' own towns from the start and from three far points of the way home, the walker standing still.
 * `COLD_VISIT_TIMES=1` prints each walker's visits: when each came, how far off, how far off the facing and how it was placed.
 */

const EYE = 1.6;
const ASPECT = 16 / 9;
const DT = 1 / 20;
/** Long enough for the seven visits and the catch, seconds of play. */
const SCENE = 90;

type Logged = VisitBeat & { at: number; eye: { x: number; y: number; z: number }; by: string | null };

/** Steps visits for `seconds` of play from a walker standing at (`x`, `z`) facing `yaw`, seeing through `view`. */
function stand(town: DirectorTown, x: number, z: number, yaw: number, calm = false): { beats: Logged[]; view: DirectorView; yaw: number; x: number; z: number } {
  const eye = { x, y: town.groundAt(x, z) + EYE, z };
  const view = pinholeView(eye, yaw, 0, GAME_FOV, ASPECT);
  const v = createVisits(town, { calm });
  const beats: Logged[] = [];
  let t = 0;
  for (let i = 0; i < Math.round(SCENE / DT); i++) {
    const b = v.step({ dt: DT, playing: true, x, z, yaw, view });
    t += DT;
    for (const beat of b) beats.push({ ...beat, at: t, eye: { ...eye }, by: v.state().placedBy });
  }
  return { beats, view, yaw, x, z };
}

const visitsOf = (beats: readonly Logged[]) => beats.filter((b): b is Extract<Logged, { kind: "visit" }> => b.kind === "visit");

/** The bearing from `yaw` to the point, degrees off it. */
function offFacing(x: number, z: number, yaw: number, px: number, pz: number): number {
  const dx = px - x;
  const dz = pz - z;
  return (Math.acos(Math.min(1, (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.hypot(dx, dz))) * 180) / Math.PI;
}

/** Whether one point of the figure, `up` metres over its feet, shows to the eye (`figureShows` with a frame that holds that point alone). */
function pointShows(town: DirectorTown, eye: { x: number; y: number; z: number }, x: number, y: number, z: number, up: number): boolean {
  const only: DirectorView = { eye, inFrame: (_qx, qy) => Math.abs(qy - (y + up)) < 1e-9 };
  return figureShows(town, only, x, y, z, false);
}

/** The heavy seeds' towns, made once for the file, and where the walker stands on each: the start, 40 % and 80 % of the way home, the porch. */
const PLACES = ["start", "40 %", "80 %", "porch"] as const;
type Place = (typeof PLACES)[number];
const TOWNS = new Map<number, { town: DirectorTown; seed: number }>();
const RUNS = new Map<string, ReturnType<typeof stand>>();

function townOf(seed: number): DirectorTown {
  let t = TOWNS.get(seed);
  if (t === undefined) {
    t = { town: directorTown(seed, walkGround(seed)), seed };
    TOWNS.set(seed, t);
  }
  return t.town;
}

/** Where on the way home a walker stands, and the way they face (along the way there). */
function placeOf(seed: number, where: Place): { x: number; z: number; yaw: number } {
  const home = homeFor(seed)!;
  if (where === "start") return { x: home.start.x, z: home.start.z, yaw: home.start.yaw };
  const pts = home.route.pts;
  let length = 0;
  for (let i = 2; i < pts.length; i += 2) length += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number));
  const share = where === "40 %" ? 0.4 : where === "80 %" ? 0.8 : 1;
  const p = pointAlong(pts, share * length);
  const back = pointAlong(pts, Math.max(0, share * length - 5));
  const yaw = Math.atan2(p.x - back.x, p.z - back.z);
  return { x: p.x, z: p.z, yaw };
}

function runOf(seed: number, where: Place, calm = false): ReturnType<typeof stand> {
  const key = `${seed} ${where} ${calm}`;
  let r = RUNS.get(key);
  if (r === undefined) {
    const p = placeOf(seed, where);
    r = stand(townOf(seed), p.x, p.z, p.yaw, calm);
    RUNS.set(key, r);
    if (process.env.COLD_VISIT_TIMES) {
      const run = r;
      const lines = visitsOf(run.beats).map((v) => `  ${v.n}: ${v.at.toFixed(2)} s, ${v.distance.toFixed(1)} m, ${offFacing(run.x, run.z, run.yaw, v.x, v.z).toFixed(0)} deg off, ${v.by}`);
      const caught = run.beats.find((b) => b.kind === "catch");
      console.log(`seed ${seed} from ${where}${calm ? " (calm)" : ""}\n${lines.join("\n")}\n  catch: ${caught === undefined ? "none" : `${caught.at.toFixed(2)} s`}`);
    }
  }
  return r;
}

/** How far the nearest building's footprint is from (`x`, `z`) on seed `seed`'s town, metres. */
function nearestBuilding(seed: number, x: number, z: number): number {
  const s = townSkyline(seed, walkGround(seed));
  let best = Infinity;
  for (let i = 0; i < s.count; i++) {
    const o = i * STRIDE;
    const ux = s.rects[o + 2] as number;
    const uz = s.rects[o + 3] as number;
    const dx = x - (s.rects[o] as number);
    const dz = z - (s.rects[o + 1] as number);
    const eu = Math.max(0, Math.abs(dx * ux + dz * uz) - (s.rects[o + 4] as number));
    const ev = Math.max(0, Math.abs(dx * uz - dz * ux) - (s.rects[o + 5] as number));
    best = Math.min(best, Math.hypot(eu, ev));
  }
  return best;
}

describe("the visits' timetable", () => {
  it("the timetable is the spec's", () => {
    expect(VISITS.map((v) => [v.at, v.distance, v.turn, v.seen, v.leave])).toEqual([
      [20, 110, 1.2, 2.5, "fade"],
      [38, 80, 1, 2.2, "fade"],
      [53, 55, 0.9, 1.8, "cut"],
      [64, 35, 0.7, 1.4, "cut"],
      [72, 20, 0.6, 1, "cut"],
      [77, 12, 0.5, 0.8, "cut"],
      [80, 6, 0.4, 1.4, "cut"],
    ]);
    expect(VISIT_PLACE).toEqual({ tolerance: 0.15, aheadCone: 70, aheadUntil: 3, searchFor: 2, lastOpen: 6 });
  });

  it("visits begin at their times of played time, not wall time", () => {
    // The open grid: a street straight ahead for 400 m.
    const town = fixtureTown(skylineOf([]));
    const x = 320;
    const z = 80;
    const view = pinholeView({ x, y: FLAT.heightAt() + EYE, z }, 0, 0, GAME_FOV, ASPECT);
    const v = createVisits(town);
    let played = 0;
    let first: number | null = null;
    for (let i = 0; i < 300 && first === null; i++) {
      if (v.step({ dt: 0.1, playing: false, x, z, yaw: 0, view }).some((b) => b.kind === "visit")) first = -1;
    }
    expect(first).toBeNull();
    expect(v.state().played).toBe(0);
    for (let i = 0; i < 400 && first === null; i++) {
      const b = v.step({ dt: 0.1, playing: true, x, z, yaw: 0, view });
      played += 0.1;
      if (b.some((beat) => beat.kind === "visit")) first = played;
    }
    expect(first).not.toBeNull();
    expect(Math.abs((first as number) - 20)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it("leave: visits 1 and 2 leave `fade` after their `seen`, 3 to 6 `cut`", () => {
    const town = fixtureTown(skylineOf([]));
    const x = 320;
    const z = 80;
    const view = pinholeView({ x, y: EYE, z }, 0, 0, GAME_FOV, ASPECT);
    const v = createVisits(town);
    const came = new Map<number, number>();
    const left = new Map<number, { at: number; how: string }>();
    /** Each fade leave's figure, half a second on: half faded; and a second and a half on, gone. Each cut's, the frame it leaves: gone. */
    const fades: { n: number; half: number | null; gone: boolean }[] = [];
    let t = 0;
    let watching: { n: number; from: number } | null = null;
    for (let i = 0; i < Math.round(SCENE / DT); i++) {
      const b = v.step({ dt: DT, playing: true, x, z, yaw: 0, view });
      t += DT;
      for (const beat of b) {
        if (beat.kind === "visit") came.set(beat.n, t);
        if (beat.kind === "leave") {
          left.set(beat.n, { at: t, how: beat.how });
          if (beat.how === "cut") expect(v.stage.creature).toBeNull();
          else watching = { n: beat.n, from: t };
        }
      }
      if (watching !== null) {
        const since = t - watching.from;
        if (Math.abs(since - 0.5) < DT / 2) fades.push({ n: watching.n, half: v.stage.creature === null ? null : v.stage.fade, gone: false });
        if (Math.abs(since - 1.5) < DT / 2) {
          (fades[fades.length - 1] as (typeof fades)[number]).gone = v.stage.creature === null;
          watching = null;
        }
      }
    }
    for (let n = 1; n <= 6; n++) {
      const visit = VISITS[n - 1]!;
      const l = left.get(n)!;
      expect(l.how).toBe(n <= 2 ? "fade" : "cut");
      expect(Math.abs(l.at - came.get(n)! - visit.seen)).toBeLessThanOrEqual(DT + 1e-9);
    }
    expect(fades.map((f) => f.n)).toEqual([1, 2]);
    for (const f of fades) {
      expect(f.half).not.toBeNull();
      expect(Math.abs((f.half as number) - 0.5)).toBeLessThan(0.1);
      expect(f.gone).toBe(true);
    }
  });
});

describe("the console's next", () => {
  it("brings the next visit at once, the one on the stage cut, and from the last's hold the catch", () => {
    const town = fixtureTown(skylineOf([]));
    const view = pinholeView({ x: 320, y: EYE, z: 80 }, 0, 0, GAME_FOV, ASPECT);
    const v = createVisits(town);
    const step = () => v.step({ dt: DT, playing: true, x: 320, z: 80, yaw: 0, view }).map((b) => (b.kind === "visit" || b.kind === "leave" ? `${b.kind} ${b.n}${b.kind === "leave" ? ` ${b.how}` : ""}` : b.kind));
    expect(step()).toEqual([]);
    const seen: string[][] = [];
    for (let i = 0; i < 8; i++) {
      v.next();
      seen.push(step());
    }
    expect(seen).toEqual([["visit 1"], ["leave 1 cut", "visit 2"], ["leave 2 cut", "visit 3"], ["leave 3 cut", "visit 4"], ["leave 4 cut", "visit 5"], ["leave 5 cut", "visit 6"], ["leave 6 cut", "visit 7", "hold"], ["catch"]]);
    expect(v.state().phase).toBe("caught");
  });
});

describe("where the visits stand, on the heavy seeds' towns", () => {
  it("each stands within 15 % of its distance, in plain sight, for visits 1 to 3 within 70 degrees of the facing", () => {
    for (const seed of HEAVY_SEEDS) {
      const r = runOf(seed, "start");
      const town = townOf(seed);
      const visits = visitsOf(r.beats);
      expect(visits.length, `seed ${seed}`).toBe(7);
      for (const v of visits) {
        const want = VISITS[v.n - 1]!.distance;
        const label = `seed ${seed}, visit ${v.n} at ${v.distance.toFixed(1)} m`;
        expect(Math.abs(v.distance - want) / want, label).toBeLessThanOrEqual(0.15 + 1e-9);
        expect(Math.hypot(v.x - r.x, v.z - r.z), label).toBeCloseTo(v.distance, 6);
        expect(pointShows(town, v.eye, v.x, v.y, v.z, VISIT_BODY.head), `${label}: head`).toBe(true);
        expect(pointShows(town, v.eye, v.x, v.y, v.z, VISIT_BODY.chest), `${label}: chest`).toBe(true);
        if (v.n <= 3) expect(offFacing(r.x, r.z, r.yaw, v.x, v.z), label).toBeLessThanOrEqual(70 + 1e-9);
      }
    }
  }, timeLimit(240_000));

  it("never farther than the visit before", () => {
    for (const seed of HEAVY_SEEDS) {
      for (const where of PLACES) {
        const d = visitsOf(runOf(seed, where).beats).map((v) => v.distance);
        for (let i = 1; i < d.length; i++) expect(d[i] as number, `seed ${seed} from ${where}: ${d.map((x) => x.toFixed(1)).join(", ")}`).toBeLessThan(d[i - 1] as number);
      }
    }
  }, timeLimit(240_000));

  it("places all seven visits on HEAVY_SEEDS from the start and from three far corners of the route", () => {
    for (const seed of HEAVY_SEEDS) {
      for (const where of PLACES) {
        const r = runOf(seed, where);
        const label = `seed ${seed} from ${where}`;
        expect(visitsOf(r.beats).map((v) => v.n), label).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(r.beats.filter((b) => b.kind === "catch").length, label).toBe(1);
      }
    }
  }, timeLimit(240_000));

  it("the last stands at 6 m on open ground and is followed by `hold`, then `catch` 1.4 s of played time later", () => {
    for (const seed of HEAVY_SEEDS) {
      for (const where of PLACES) {
        const r = runOf(seed, where);
        const label = `seed ${seed} from ${where}`;
        const last = visitsOf(r.beats).find((v) => v.n === 7)!;
        expect(Math.abs(last.distance - 6) / 6, `${label}: ${last.distance.toFixed(2)} m`).toBeLessThanOrEqual(0.15 + 1e-9);
        // No building within 1 m of its footprint.
        expect(nearestBuilding(seed, last.x, last.z), label).toBeGreaterThanOrEqual(VISIT_BODY.footprint + 1);
        const i = r.beats.indexOf(last);
        const after = r.beats.slice(i + 1).map((b) => b.kind);
        expect(after, label).toEqual(["hold", "catch"]);
        const hold = r.beats[i + 1]!;
        const caught = r.beats[i + 2]!;
        expect(hold.at, label).toBe(last.at);
        expect(Math.abs(caught.at - hold.at - 1.4), label).toBeLessThanOrEqual(DT + 1e-9);
        expect(pointShows(townOf(seed), last.eye, last.x, last.y, last.z, VISIT_BODY.head), `${label}: head`).toBe(true);
      }
    }
  }, timeLimit(240_000));

  it("calm: each visit within the frame", () => {
    for (const seed of HEAVY_SEEDS) {
      const r = runOf(seed, "start", true);
      const visits = visitsOf(r.beats);
      expect(visits.map((v) => v.n), `seed ${seed}`).toEqual([1, 2, 3, 4, 5, 6, 7]);
      for (const v of visits) {
        expect(r.view.inFrame(v.head.x, v.head.y, v.head.z, 0), `seed ${seed}, visit ${v.n} at ${v.distance.toFixed(1)} m`).toBe(true);
      }
    }
  }, timeLimit(240_000));
});
