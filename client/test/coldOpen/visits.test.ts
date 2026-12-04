import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { DIRECTOR, figureShows, pinholeView, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { homeFor, pointAlong } from "../../src/game/coldOpen/home.js";
import { groundOpen, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { CALM_TURN, SCREAM_HEARD, VISITS, VISIT_BODY, VISIT_PLACE, VOICE_DELAY, createVisits, type VisitBeat, type VisitRecord } from "../../src/game/coldOpen/visits.js";
import { creatureVoiced } from "../../src/game/coldOpen/herVoice.js";
import { RAIL, STAIR, WHARF, mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, type Graph } from "../../src/game/map/mapRoute.js";
import { deckTopAt } from "../../src/sim/town/decks.js";
import { STRIDE } from "../../src/sim/town/solid.js";
import { walkGround } from "../../src/sim/car/start.js";
import { ALL_SEEDS, HEAVY_SEEDS } from "../inside/seeds.js";
import { FLAT, fixtureTown } from "./fixtureTown.js";
import { skylineOf } from "../../src/game/coldOpen/skyline.js";

/**
 * The seven visits: their timetable in played time, where each stands (its distance within 15 %, in plain sight, the first three ahead, each
 * nearer than the last), how each leaves (when no part of the figure is in the frame), the last at 6 m on open ground with its hold and the
 * catch, and the calm choice's frame (a visit that can only stand out of it turned to, not skipped). The
 * placing is walked on the heavy seeds' own towns from the start and from three far points of the way home, standing still; and where the
 * search's later steps are reached: at a dead end found from the town's graph, on the docks, turned away from the way, walking the way home,
 * and under the calm choice at the porch. Every step's lines of sight are counted.
 * `COLD_VISIT_TIMES=1` prints each walker's visits: when each came, how far off, how far off the facing and how it was placed.
 */

const EYE = 1.6;
const ASPECT = 16 / 9;
const DT = 1 / 20;
/** Long enough for the seven visits and the catch, seconds of play. */
const SCENE = 90;

type Pose = { x: number; z: number; yaw: number };
type Logged = VisitBeat & { at: number; eye: { x: number; y: number; z: number }; by: string | null; from: Pose };
type Run = {
  beats: Logged[];
  view: DirectorView;
  yaw: number;
  x: number;
  z: number;
  record: readonly VisitRecord[];
  mostBlocked: number;
  /** The most places weighed (`open` asked) in one step while the last was searched for. */
  mostPlacesForLast: number;
  calm: boolean;
};

/**
 * Steps visits for `seconds` of play from a walker at `pose(t)` (played seconds), seeing through a level frame at their eye facing their way;
 * counts the lines of sight (`blocked`) each step tests.
 */
function walk(real: DirectorTown, pose: (t: number) => Pose, calm = false, lastWords?: number): Run {
  let calls = 0;
  let mostBlocked = 0;
  let places = 0;
  let mostPlacesForLast = 0;
  const open = real.open;
  const town: DirectorTown = {
    ...real,
    blocked: (ex, ey, ez, px, py, pz) => (calls++, real.blocked(ex, ey, ez, px, py, pz)),
    ...(open === undefined ? {} : { open: (x: number, z: number, r: number) => (places++, open(x, z, r)) }),
  };
  const v = createVisits(town, { calm, ...(lastWords === undefined ? {} : { lastWords }) });
  const beats: Logged[] = [];
  let t = 0;
  const p0 = pose(0);
  let view = pinholeView({ x: p0.x, y: town.groundAt(p0.x, p0.z) + EYE, z: p0.z }, p0.yaw, 0, GAME_FOV, ASPECT);
  for (let i = 0; i < Math.round(SCENE / DT); i++) {
    const p = pose(t);
    const eye = { x: p.x, y: town.groundAt(p.x, p.z) + EYE, z: p.z };
    view = pinholeView(eye, p.yaw, 0, GAME_FOV, ASPECT);
    calls = 0;
    places = 0;
    const forLast = v.state().visits === VISITS.length - 1;
    const b = v.step({ dt: DT, playing: true, x: p.x, z: p.z, yaw: p.yaw, view });
    mostBlocked = Math.max(mostBlocked, calls);
    if (forLast) mostPlacesForLast = Math.max(mostPlacesForLast, places);
    t += DT;
    for (const beat of b) beats.push({ ...beat, at: t, eye: { ...eye }, by: v.state().how, from: { ...p } });
  }
  return { beats, view, yaw: p0.yaw, x: p0.x, z: p0.z, record: v.state().record, mostBlocked, mostPlacesForLast, calm };
}

/** Steps visits from a walker standing at (`x`, `z`) facing `yaw`. */
function stand(town: DirectorTown, x: number, z: number, yaw: number, calm = false, lastWords?: number): Run {
  return walk(town, () => ({ x, z, yaw }), calm, lastWords);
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
/** The harder walkers: at a dead end, on the docks, at the start turned away from the way, and walking the way home. */
type Hard = "dead end" | "docks" | "turned away" | "walking";
const TOWNS = new Map<number, { town: DirectorTown; seed: number }>();
const RUNS = new Map<string, Run | null>();

function townOf(seed: number): DirectorTown {
  let t = TOWNS.get(seed);
  if (t === undefined) {
    t = { town: directorTown(seed, walkGround(seed)), seed };
    TOWNS.set(seed, t);
  }
  return t.town;
}

/** The way home's length, metres. */
function lengthOf(pts: readonly number[]): number {
  let length = 0;
  for (let i = 2; i < pts.length; i += 2) length += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number));
  return length;
}

/** Where `along` metres along the way home a walker is, facing along the way there. */
function alongWay(pts: readonly number[], along: number): Pose {
  const length = lengthOf(pts);
  const a = Math.min(length, Math.max(0, along));
  const p = pointAlong(pts, a);
  const back = pointAlong(pts, Math.max(0, a - 5));
  const ahead = a < 5 ? pointAlong(pts, 5) : p;
  const from = a < 5 ? p : back;
  return { x: p.x, z: p.z, yaw: Math.atan2(ahead.x - from.x, ahead.z - from.z) };
}

/** Where on the way home a walker stands, and the way they face (along the way there). */
function placeOf(seed: number, where: Place): Pose {
  const home = homeFor(seed)!;
  if (where === "start") return { x: home.start.x, z: home.start.z, yaw: home.start.yaw };
  const pts = home.route.pts;
  const share = where === "40 %" ? 0.4 : where === "80 %" ? 0.8 : 1;
  return alongWay(pts, share * lengthOf(pts));
}

/**
 * A dead end from the town's graph: a node with one way out (not a stair or the railroad), the most closed in of them: walls (a building's
 * footprint) within `REACH` metres on the most of its two hands and ahead, then the nearest. The walker stands at its end facing into it.
 * `walled`: whether it has walls within `WALLS` metres on both hands.
 */
const WALLS = 12;
const REACH = 30;
function deadEndOf(seed: number): (Pose & { walled: boolean }) | null {
  const g: Graph = graphFor(mapDataFor(seed));
  const sky = townSkyline(seed, walkGround(seed));
  let best: { pose: Pose & { walled: boolean }; width: number } | null = null;
  for (let n = 0; n < g.nodeX.length; n++) {
    const around = g.around[n] as readonly number[];
    if (around.length !== 1) continue;
    const e = g.edges[around[0] as number] as Graph["edges"][number];
    if (e.cls === STAIR || e.cls === RAIL) continue;
    const other = e.a === n ? e.b : e.a;
    const x = g.nodeX[n] as number;
    const z = g.nodeZ[n] as number;
    const l = Math.hypot(x - (g.nodeX[other] as number), z - (g.nodeZ[other] as number));
    if (l < 1e-6) continue;
    const ux = (x - (g.nodeX[other] as number)) / l;
    const uz = (z - (g.nodeZ[other] as number)) / l;
    const wall = (wx: number, wz: number): number => {
      for (let d = 0.5; d <= REACH; d += 0.5) if (!groundOpen(sky, x + wx * d, z + wz * d, 0.25)) return d;
      return Infinity;
    };
    const left = wall(uz, -ux);
    const right = wall(-uz, ux);
    const walls = [left, right, wall(ux, uz)];
    const closed = walls.filter(Number.isFinite).length;
    const near = walls.filter(Number.isFinite).reduce((a, b) => a + b, 0);
    if (closed === 0) continue;
    const width = closed * 1000 - near;
    if (best === null || width > best.width) best = { pose: { x, z, yaw: Math.atan2(ux, uz), walled: left <= WALLS && right <= WALLS }, width };
  }
  return best?.pose ?? null;
}

/** A place on the docks: the end of a wharf's way that stands on a deck, the first with no way on (a pier's end) if any; facing out along it. */
function docksOf(seed: number): Pose | null {
  const g: Graph = graphFor(mapDataFor(seed));
  let found: Pose | null = null;
  for (let ei = 0; ei < g.edges.length; ei++) {
    const e = g.edges[ei] as Graph["edges"][number];
    if (e.cls !== WHARF) continue;
    for (const [n, o] of [[e.a, e.b], [e.b, e.a]] as const) {
      const x = g.nodeX[n] as number;
      const z = g.nodeZ[n] as number;
      if (deckTopAt(seed, x, z) === null) continue;
      const pose = { x, z, yaw: Math.atan2(x - (g.nodeX[o] as number), z - (g.nodeZ[o] as number)) };
      if ((g.around[n] as readonly number[]).length === 1) return pose;
      found ??= pose;
    }
  }
  return found;
}

function printRun(label: string, run: Run): void {
  if (!process.env.COLD_VISIT_TIMES) return;
  const lines = run.record.map((r) => {
    const v = visitsOf(run.beats).find((b) => b.n === r.n);
    const off = v === undefined ? "" : `, ${offFacing(v.from.x, v.from.z, v.from.yaw, v.x, v.z).toFixed(0)} deg off`;
    return `  ${r.n}: ${r.at.toFixed(2)} s, ${r.distance === null ? "-" : `${r.distance.toFixed(1)} m`}${off}, ${r.how}`;
  });
  const caught = run.beats.find((b) => b.kind === "catch");
  console.log(`${label}${run.calm ? " (calm)" : ""}\n${lines.join("\n")}\n  catch: ${caught === undefined ? "none" : `${caught.at.toFixed(2)} s`}; most lines in a step: ${run.mostBlocked}`);
}

function runOf(seed: number, where: Place, calm = false): Run {
  const key = `${seed} ${where} ${calm}`;
  let r = RUNS.get(key);
  if (r === undefined || r === null) {
    const p = placeOf(seed, where);
    r = stand(townOf(seed), p.x, p.z, p.yaw, calm);
    RUNS.set(key, r);
    printRun(`seed ${seed} from ${where}`, r);
  }
  return r;
}

/** A harder walker's run on `seed`, or null where the town has no such place (no dead end with walls, no deck). */
function hardOf(seed: number, who: Hard): Run | null {
  const key = `${seed} ${who}`;
  if (RUNS.has(key)) return RUNS.get(key) ?? null;
  const town = townOf(seed);
  let r: Run | null = null;
  if (who === "dead end" || who === "docks") {
    const p = who === "dead end" ? deadEndOf(seed) : docksOf(seed);
    if (p !== null) r = stand(town, p.x, p.z, p.yaw);
  } else if (who === "turned away") {
    const p = placeOf(seed, "start");
    r = stand(town, p.x, p.z, p.yaw + Math.PI);
  } else {
    const pts = homeFor(seed)!.route.pts;
    r = walk(town, (t) => alongWay(pts, WALK_SPEED * t));
  }
  RUNS.set(key, r);
  if (r !== null) printRun(`seed ${seed} ${who}`, r);
  return r;
}

/**
 * The visits of a run as the ruled search must leave them: each of the seven placed or (1 to 6) skipped, once, in order, no later than its
 * time and 6 s (and a frame); the last never skipped, then the hold and the catch; every one placed nearer than the one placed before, in
 * plain sight from the eye of its frame (the head the view turns to, the head over its feet and the chest); and visits 1 to 3 placed by the
 * visit's own terms (`rule`) or the nearer distance within 70 degrees of the facing of their frame.
 */
function ruled(town: DirectorTown, run: Run, label: string): void {
  expect(run.record.map((r) => r.n), label).toEqual([1, 2, 3, 4, 5, 6, 7]);
  const placed = visitsOf(run.beats);
  for (const r of run.record) {
    const v = VISITS[r.n - 1]!;
    expect(r.at, `${label}: visit ${r.n} (${r.how})`).toBeLessThanOrEqual(v.at + 6 + DT + 1e-9);
    expect(r.how === "skipped", `${label}: visit ${r.n}`).toBe(r.distance === null);
    if (r.n === 7) expect(["lastOpen", "lastNearest", "lastWalkable"], label).toContain(r.how);
  }
  expect(placed.map((b) => b.n), label).toEqual(run.record.filter((r) => r.how !== "skipped").map((r) => r.n));
  const kinds = run.beats.map((b) => b.kind);
  // After the last: its hold and the catch, and at most the one before it going as it leaves the frame (it may still stand as the last comes).
  const tail = run.beats.slice(kinds.lastIndexOf("visit") + 1);
  expect(tail.filter((b) => b.kind !== "leave").map((b) => b.kind), label).toEqual(["hold", "catch"]);
  const before = placed.at(-2)?.n;
  for (const b of tail) if (b.kind === "leave") expect(b.n, label).toBe(before);
  expect(tail.filter((b) => b.kind === "leave").length, label).toBeLessThanOrEqual(1);
  for (let i = 1; i < placed.length; i++) expect(placed[i]!.distance, label).toBeLessThan(placed[i - 1]!.distance);
  for (const b of placed) {
    const how = run.record.find((r) => r.n === b.n)!.how;
    const at = `${label}: visit ${b.n} (${how}) at ${b.distance.toFixed(1)} m`;
    if (how === "lastWalkable") continue;
    expect(town.blocked(b.eye.x, b.eye.y, b.eye.z, b.head.x, b.head.y, b.head.z), `${at}: the head`).toBe(false);
    expect(pointShows(town, b.eye, b.x, b.y, b.z, VISIT_BODY.head), `${at}: the head over its feet`).toBe(true);
    expect(pointShows(town, b.eye, b.x, b.y, b.z, VISIT_BODY.chest), `${at}: the chest`).toBe(true);
    if (b.n <= 3 && (how === "rule" || how === "nearer")) expect(offFacing(b.from.x, b.from.z, b.from.yaw, b.x, b.z), at).toBeLessThanOrEqual(70 + 1e-9);
  }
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
  it("the timetable: each visit's time, distance, turn, stay and leaving", () => {
    expect(VISITS.map((v) => [v.at, v.distance, v.turn, v.seen, v.leave])).toEqual([
      [20, 110, 1.2, 2.5, "fade"],
      [38, 80, 1, 2.2, "fade"],
      [53, 55, 0.9, 1.8, "cut"],
      [64, 35, 0.7, 1.4, "cut"],
      [72, 20, 0.6, 1, "cut"],
      [77, 12, 0.5, 0.8, "cut"],
      // The last held the old lull's length, so the finale's build plays under it.
      [80, 6, 0.4, DIRECTOR.catchWait, "cut"],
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
});

describe("staying in her view", () => {
  /**
   * The open grid, a walker at (320, 80) facing +z, and a frame that holds only what lies within 4 m (across the ground) of the points the
   * test says she looks at: so a figure is in the frame or out of it as the test turns her.
   */
  function inView(o: { calm?: boolean } = {}) {
    const town = fixtureTown(skylineOf([]));
    const x = 320;
    const z = 80;
    const eye = { x, y: EYE, z };
    const looking: { x: number; z: number }[] = [];
    /** Everything in the frame (calm's search wants a head in it): `all.on`. */
    const all = { on: false };
    const view: DirectorView = { eye, inFrame: (qx, _qy, qz) => all.on || looking.some((p) => Math.hypot(qx - p.x, qz - p.z) < 4) };
    const v = createVisits(town, { calm: o.calm === true });
    let t = 0;
    const beats: (VisitBeat & { at: number })[] = [];
    const step = (): readonly VisitBeat[] => {
      const b = v.step({ dt: DT, playing: true, x, z, yaw: 0, view });
      t += DT;
      for (const beat of b) beats.push({ ...beat, at: t });
      return b;
    };
    /** Steps until visit `n` comes (its beat), and returns its beat. */
    const until = (n: number): Extract<VisitBeat, { kind: "visit" }> => {
      for (let i = 0; i < 200 / DT; i++) {
        const got = step().find((b) => b.kind === "visit" && b.n === n);
        if (got !== undefined) return got as Extract<VisitBeat, { kind: "visit" }>;
      }
      throw new Error(`visit ${n} never came`);
    };
    return { v, step, until, looking, beats, all, now: () => t };
  }

  it("stays while its figure is in the frame, long past the old timetable's `seen`, and goes on the first frame no part of it is in it", () => {
    const r = inView();
    // She looks where the first stands from the moment it comes.
    const first = r.until(1);
    r.looking.push({ x: first.x, z: first.z });
    const stood = r.v.stage.creature;
    expect(stood).not.toBeNull();
    for (let t = 0; t < 10; t += DT) {
      expect(r.step().filter((b) => b.kind === "leave")).toEqual([]);
      expect(r.v.stage.creature).toBe(stood);
      expect(r.v.stage.inView).toBe(true);
      expect(r.v.stage.figure).toBe(1);
    }
    // She looks away: gone in that frame.
    r.looking.length = 0;
    const gone = r.step();
    expect(gone.filter((b) => b.kind === "leave").map((b) => (b as { n: number }).n)).toEqual([1]);
    expect(r.v.stage.creature).toBeNull();
    expect(r.v.stage.inView).toBe(false);
    expect(r.v.stage.figure).toBeNull();
  });

  it("visit 6 looked at 20 degrees down: the figure, its smoke and its distortion stay while any of it is in the frame, its head and chest above the picture", () => {
    // The open grid, a walker at (320, 80) facing +z through the game's lens.
    const town = fixtureTown(skylineOf([]));
    const x = 320;
    const z = 80;
    const eye = { x, y: town.groundAt(x, z) + EYE, z };
    let yaw = 0;
    let pitch = 0;
    const v = createVisits(town);
    const step = (): readonly VisitBeat[] => v.step({ dt: DT, playing: true, x, z, yaw: 0, view: pinholeView(eye, yaw, pitch, GAME_FOV, ASPECT) });
    let six: Extract<VisitBeat, { kind: "visit" }> | null = null;
    for (let i = 0; i < SCENE / DT && six === null; i++) six = (step().find((b) => b.kind === "visit" && b.n === 6) as Extract<VisitBeat, { kind: "visit" }> | undefined) ?? null;
    expect(six).not.toBeNull();
    // Turned to it, level, until its turn has ended and it stands on the stage.
    yaw = Math.atan2(six!.x - x, six!.z - z);
    for (let t = 0; t < six!.turn + 2 * DT; t += DT) step();
    expect(v.stage.figure).toBe(6);
    // Then looked down 20 degrees, at its body and its pool: its head and its chest are out of the frame, its pelvis and its feet in it.
    pitch = (-20 * Math.PI) / 180;
    const low = pinholeView(eye, yaw, pitch, GAME_FOV, ASPECT);
    const c = v.stage.creature!;
    expect(low.inFrame(six!.head.x, six!.head.y, six!.head.z, 0), "the head").toBe(false);
    expect(low.inFrame(c.x, c.y + VISIT_BODY.chest, c.z, 0), "the chest").toBe(false);
    expect(low.inFrame(c.x, c.y + VISIT_BODY.pelvis, c.z, 0), "the pelvis").toBe(true);
    expect(low.inFrame(c.x, c.y + VISIT_BODY.feet, c.z, 0), "the feet").toBe(true);
    // For 2 s, before the last comes (3 s after it): no leaving, the same figure on the stage (its smoke drawn with it), and in the frame (the
    // distortion's gate held open by `stage.inView`).
    for (let t = 0; t < 2; t += DT) {
      expect(step().filter((b) => b.kind === "leave"), `${t.toFixed(2)} s`).toEqual([]);
      expect(v.stage.creature, `${t.toFixed(2)} s`).toBe(c);
      expect(v.stage.figure, `${t.toFixed(2)} s`).toBe(6);
      expect(v.stage.inView, `${t.toFixed(2)} s`).toBe(true);
    }
    // Looked away from it altogether: gone in that frame.
    yaw += Math.PI;
    pitch = 0;
    expect(step().filter((b) => b.kind === "leave").map((b) => (b as { n: number }).n)).toEqual([6]);
    expect(v.stage.figure).toBeNull();
  });

  it("is never gone before its view's turn reaches it: out of the frame as it comes, it stays its turn, then goes", () => {
    const r = inView();
    const first = r.until(1);
    const at = r.now();
    let left = -1;
    for (let i = 0; i < 3 / DT && left < 0; i++) if (r.step().some((b) => b.kind === "leave")) left = r.now();
    expect(left - at).toBeGreaterThanOrEqual(first.turn - 1e-9);
    expect(left - at).toBeLessThanOrEqual(first.turn + DT + 1e-9);
  });

  it("still in the frame when the next comes: the next's turn at its own time, the old kept on the stage until it leaves the frame, the new one stood then where its place is out of the frame", () => {
    const r = inView({ calm: false });
    const first = r.until(1);
    r.looking.push({ x: first.x, z: first.z });
    const old = r.v.stage.creature;
    const second = r.until(2);
    expect(Math.abs(r.now() - VISITS[1]!.at)).toBeLessThanOrEqual(DT + 1e-9);
    expect(second.turn).toBe(VISITS[1]!.turn);
    // Still the first on the stage, in the frame, as the turn begins.
    expect(r.v.stage.creature).toBe(old);
    expect(r.v.stage.figure).toBe(1);
    r.step();
    expect(r.v.stage.creature).toBe(old);
    // The turn carries the view off it, between the two: the first goes in silence (its own leaving), the second stands where it was placed.
    r.looking.length = 0;
    const b = r.step();
    expect(b.filter((x) => x.kind === "leave")).toEqual([{ kind: "leave", n: 1, how: "fade" }]);
    expect(r.v.stage.figure).toBe(2);
    expect([r.v.stage.creature!.x, r.v.stage.creature!.z]).toEqual([second.x, second.z]);
  });

  it("never pops the new one in: the old gone as the view comes onto the new one's place, it is stood only at its beat", () => {
    const r = inView({ calm: false });
    const first = r.until(1);
    r.looking.push({ x: first.x, z: first.z });
    const second = r.until(2);
    const at = r.now();
    // The view lands on the new one's place while the old is still turning out: the old out of the frame, the new one's place in it.
    r.looking.length = 0;
    r.looking.push({ x: second.x, z: second.z });
    let stood = -1;
    for (let i = 0; i < 3 / DT && stood < 0; i++) {
      r.step();
      if (r.v.stage.figure === 2) stood = r.now();
      else if (r.now() - at < second.turn - DT) expect(r.v.stage.creature, `${r.now()}`).toBeNull();
    }
    expect(stood - at).toBeGreaterThanOrEqual(second.turn - 1e-9);
    expect(stood - at).toBeLessThanOrEqual(second.turn + DT + 1e-9);
  });

  it("the old one still in the frame when the next one's turn ends: the old goes then, with its own leaving, and the new one is stood", () => {
    for (const [n, how] of [[2, "fade"], [4, "cut"]] as const) {
      const r = inView({ calm: false });
      // From the visit before n on, she keeps looking at the one before it.
      let prev: Extract<VisitBeat, { kind: "visit" }> | null = null;
      for (let k = 1; k < n; k++) {
        prev = r.until(k);
        r.looking.length = 0;
        r.looking.push({ x: prev.x, z: prev.z });
      }
      const next = r.until(n);
      const at = r.now();
      let swapped = -1;
      let left: VisitBeat | null = null;
      for (let i = 0; i < 3 / DT && swapped < 0; i++) {
        const b = r.step();
        left ??= b.find((x) => x.kind === "leave") ?? null;
        if (r.v.stage.figure === n) swapped = r.now();
      }
      expect(swapped - at, `visit ${n}`).toBeGreaterThanOrEqual(next.turn - 1e-9);
      expect(swapped - at, `visit ${n}`).toBeLessThanOrEqual(next.turn + DT + 1e-9);
      expect(left, `visit ${n}`).toEqual({ kind: "leave", n: n - 1, how });
    }
  });

  it("calm: the old one still in the frame when the next comes goes then, with its own leaving; the new one never stood in the frame while the old one is", () => {
    const r = inView({ calm: true });
    // Under calm a visit stands in the frame: she looks everywhere ahead.
    r.looking.push({ x: 320, z: 80 + 110 }, { x: 320, z: 80 + 80 });
    r.all.on = true;
    const first = r.until(1);
    expect(first.turn).toBe(0);
    const second = r.until(2);
    expect(r.beats.filter((b) => b.kind === "leave")).toEqual([{ kind: "leave", n: 1, how: "fade", at: r.now() }]);
    expect(r.v.stage.figure).toBe(2);
    expect([r.v.stage.creature!.x, r.v.stage.creature!.z]).toEqual([second.x, second.z]);
  });

  it("keeps the timetable's times whatever stays in view, and the last stays into the catch, in the frame or out of it", () => {
    const r = inView();
    const came = new Map<number, number>();
    let caught = -1;
    for (let i = 0; i < SCENE / DT && caught < 0; i++) {
      // From the last's beat on (the one before it, still in the frame as it came, gone as she turned from it; the last never popped in).
      const sevenBefore = came.has(7) && r.now() >= came.get(7)! + VISITS[6]!.turn + DT - 1e-9;
      for (const b of r.step()) {
        if (b.kind === "visit") {
          came.set(b.n, r.now());
          // She looks at each as it comes, and keeps looking.
          r.looking.length = 0;
          r.looking.push({ x: b.x, z: b.z });
        }
        if (b.kind === "catch") caught = r.now();
      }
      if (sevenBefore && caught < 0) expect(r.v.stage.figure, `${r.now()}`).toBe(7);
    }
    for (let n = 1; n <= 7; n++) expect(Math.abs(came.get(n)! - VISITS[n - 1]!.at), `visit ${n}`).toBeLessThanOrEqual(DT + 1e-9);
    expect(Math.abs(caught - came.get(7)! - VISITS[6]!.seen)).toBeLessThanOrEqual(DT + 1e-9);
    expect(r.beats.filter((b) => b.kind === "leave").map((b) => (b as { n: number }).n)).toEqual([1, 2, 3, 4, 5, 6]);
    // Looked away in the hold: it stays.
    const s = inView();
    for (let i = 0; i < SCENE / DT; i++) {
      const b = s.step();
      if (b.some((x) => x.kind === "catch")) break;
      if (s.v.state().phase === "hold") expect(s.v.stage.figure).toBe(7);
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

  it("the last stands at 6 m on open ground and is followed by `hold`, then `catch` the old lull's length (4 s) of played time later", () => {
    for (const seed of HEAVY_SEEDS) {
      for (const where of PLACES) {
        const r = runOf(seed, where);
        const label = `seed ${seed} from ${where}`;
        const last = visitsOf(r.beats).find((v) => v.n === 7)!;
        expect(Math.abs(last.distance - 6) / 6, `${label}: ${last.distance.toFixed(2)} m`).toBeLessThanOrEqual(0.15 + 1e-9);
        // No building within 1 m of its footprint.
        expect(nearestBuilding(seed, last.x, last.z), label).toBeGreaterThanOrEqual(VISIT_BODY.footprint + 1);
        const i = r.beats.indexOf(last);
        // The one before may still stand as the last comes, and go in its hold: nothing else between.
        const after = r.beats.slice(i + 1).filter((b) => !(b.kind === "leave" && b.n === 6));
        expect(after.map((b) => b.kind), label).toEqual(["hold", "catch"]);
        const hold = after[0]!;
        const caught = after[1]!;
        expect(hold.at, label).toBe(last.at);
        expect(Math.abs(caught.at - hold.at - DIRECTOR.catchWait), label).toBeLessThanOrEqual(DT + 1e-9);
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

describe("where the search's later steps are reached", () => {
  it("a dead end found from the town's graph, standing still: seven placed or skipped and the catch, each within its time and 6 s", () => {
    const found: number[] = [];
    const walled: number[] = [];
    for (const seed of HEAVY_SEEDS) {
      // Most of the towns' street ends are open; a town whose ends all are has none to stand at.
      const r = hardOf(seed, "dead end");
      if (r === null) continue;
      found.push(seed);
      if (deadEndOf(seed)!.walled) walled.push(seed);
      ruled(townOf(seed), r, `seed ${seed} at a dead end`);
    }
    expect(found.length).toBeGreaterThanOrEqual(HEAVY_SEEDS.length / 2);
    // At least one a street's end with walls close on both hands: the estuary towns of `HEAVY_SEEDS` have none, so the other worlds are looked through for the first that has.
    for (const seed of ALL_SEEDS) {
      if (walled.length > 0) break;
      if (HEAVY_SEEDS.includes(seed) || deadEndOf(seed)?.walled !== true) continue;
      const r = hardOf(seed, "dead end");
      if (r === null) continue;
      walled.push(seed);
      ruled(townOf(seed), r, `seed ${seed} at a walled dead end`);
    }
    expect(walled.length).toBeGreaterThan(0);
  }, timeLimit(240_000));

  it("a closed yard, nothing in sight past its walls: visits that cannot be placed are skipped and the last still comes, then the catch", () => {
    // A yard 20 m square on the open grid, closed on every side by buildings 40 m tall, and a cell 3 m square closed the same way.
    const tall = (x: number, z: number, hu: number, hv: number) => ({ x, z, ux: 1, uz: 0, hu, hv, top: 40 });
    const yard = (cx: number, cz: number, half: number) => [
      tall(cx, cz + half + 5, half + 10, 5),
      tall(cx, cz - half - 5, half + 10, 5),
      tall(cx + half + 5, cz, 5, half),
      tall(cx - half - 5, cz, 5, half),
    ];
    for (const [half, label] of [[10, "the yard"], [1.5, "the cell"]] as const) {
      const town = fixtureTown(skylineOf(yard(300, 300, half)));
      const r = stand(town, 300, 300, 0);
      printRun(label, r);
      ruled(town, r, label);
      expect(r.record.filter((x) => x.how === "skipped").length, label).toBeGreaterThan(0);
      expect(r.mostBlocked, label).toBeLessThanOrEqual(512);
    }
  }, timeLimit(240_000));

  it("a walker moving through the searches, walking the way home", () => {
    for (const seed of HEAVY_SEEDS) ruled(townOf(seed), hardOf(seed, "walking")!, `seed ${seed} walking`);
  }, timeLimit(240_000));

  it("a walker turned away from the way at the start", () => {
    for (const seed of HEAVY_SEEDS) ruled(townOf(seed), hardOf(seed, "turned away")!, `seed ${seed} turned away`);
  }, timeLimit(240_000));

  it("the docks: a wharf's end on a deck", () => {
    const found: number[] = [];
    for (const seed of HEAVY_SEEDS) {
      const r = hardOf(seed, "docks");
      if (r === null) continue;
      found.push(seed);
      ruled(townOf(seed), r, `seed ${seed} on the docks`);
    }
    expect(found.length).toBeGreaterThan(0);
  }, timeLimit(240_000));

  it("calm from the porch: none of the seven skipped; each placed visit's head in the frame with no turn, or, where it can only stand out of it, turned to over 2 s", () => {
    for (const seed of HEAVY_SEEDS) {
      const r = runOf(seed, "porch", true);
      const label = `seed ${seed} from the porch (calm)`;
      ruled(townOf(seed), r, label);
      expect(r.record.filter((x) => x.how === "skipped").map((x) => x.n), label).toEqual([]);
      for (const v of visitsOf(r.beats)) {
        const inFrame = r.view.inFrame(v.head.x, v.head.y, v.head.z, 0);
        expect(v.turn, `${label}: visit ${v.n}`).toBe(inFrame ? 0 : CALM_TURN);
      }
    }
  }, timeLimit(240_000));

  it("calm, facing a wall 3 m off: visits 1 to 6, which can only stand out of the frame, are not skipped but turned to over 2 s, those free at any bearing at their own time", () => {
    const town = fixtureTown(skylineOf([{ x: 320, z: 100 + 3 + 5, ux: 1, uz: 0, hu: 60, hv: 5, top: 60 }]));
    const r = stand(town, 320, 100, 0, true);
    printRun("the wall ahead", r);
    ruled(town, r, "the wall ahead");
    expect(r.record.map((x) => x.how === "skipped")).toEqual([false, false, false, false, false, false, false]);
    const placed = visitsOf(r.beats);
    expect(placed.map((v) => v.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const v of placed) {
      expect(r.view.inFrame(v.head.x, v.head.y, v.head.z, 0), `visit ${v.n}`).toBe(false);
      expect(v.turn, `visit ${v.n}`).toBe(CALM_TURN);
      // Visits 4 to 6 may stand at any bearing from their time: they come then.
      if (v.n >= 4 && v.n <= 6) expect(v.at - VISITS[v.n - 1]!.at, `visit ${v.n}`).toBeLessThanOrEqual(DT + 1e-9);
    }
  }, timeLimit(240_000));

  it("the sight budget: no step calls `blocked` more than 512 times", () => {
    for (const seed of HEAVY_SEEDS) {
      const runs: [string, Run | null][] = [
        ...PLACES.map((p): [string, Run | null] => [p, runOf(seed, p)]),
        ["start (calm)", runOf(seed, "start", true)],
        ["porch (calm)", runOf(seed, "porch", true)],
        ...(["dead end", "docks", "turned away", "walking"] as const).map((h): [string, Run | null] => [h, hardOf(seed, h)]),
      ];
      for (const [label, r] of runs) if (r !== null) expect(r.mostBlocked, `seed ${seed} ${label}`).toBeLessThanOrEqual(512);
    }
  }, timeLimit(240_000));

  it("the head's sight point is where the view turns to", () => {
    for (const seed of HEAVY_SEEDS) {
      const town = townOf(seed);
      const runs = [runOf(seed, "start"), runOf(seed, "porch"), runOf(seed, "porch", true), hardOf(seed, "walking")!, hardOf(seed, "turned away")!];
      for (const r of runs) {
        const placed = visitsOf(r.beats);
        for (const v of placed) {
          const d = Math.hypot(v.eye.x - v.x, v.eye.z - v.z);
          const label = `seed ${seed}, visit ${v.n}`;
          expect(v.head.x, label).toBeCloseTo(v.x + ((v.eye.x - v.x) / d) * VISIT_BODY.headForward, 9);
          expect(v.head.z, label).toBeCloseTo(v.z + ((v.eye.z - v.z) / d) * VISIT_BODY.headForward, 9);
          expect(v.head.y, label).toBeCloseTo(v.y + VISIT_BODY.head, 9);
          if (r.record.find((x) => x.n === v.n)!.how !== "lastWalkable") expect(town.blocked(v.eye.x, v.eye.y, v.eye.z, v.head.x, v.head.y, v.head.z), label).toBe(false);
        }
        const hold = r.beats.find((b) => b.kind === "hold");
        expect(hold !== undefined && hold.kind === "hold" ? hold.head : null).toEqual(placed[placed.length - 1]!.head);
      }
    }
  }, timeLimit(240_000));
});

describe("the last, held off by nothing", () => {
  /** An alley 3 m wide (under the 3.4 m an open place needs) down the open grid's street at x = 320, walled 40 m high from z = 40 to 360. */
  const alley = () => {
    const wall = (x: number) => ({ x, z: 200, ux: 1, uz: 0, hu: 5, hv: 160, top: 40 });
    return fixtureTown(skylineOf([wall(320 - 1.5 - 5), wall(320 + 1.5 + 5)]));
  };
  /** When the last's search begins: its time (whatever still stands on the stage), or later where visit 6 was skipped late. */
  const lastDue = (r: Run): number => {
    const six = r.record.find((x) => x.n === 6)!;
    return Math.max(VISITS[6]!.at, six.how === "skipped" ? six.at : VISITS[6]!.at);
  };

  it("in an alley narrower than 3.4 m at 1:20, a walker who keeps moving and one who only turns get the last on walkable ground by the 2 s rule, within 2 s and a frame of its due time, then the catch", () => {
    const walkers: [string, (t: number) => Pose][] = [
      // Up and down the alley at the walk's pace, facing the way.
      ["moving", (t) => {
        const phase = (t * WALK_SPEED) / 40;
        const z = 200 + 20 * Math.sin(phase);
        return { x: 320, z, yaw: Math.cos(phase) >= 0 ? 0 : Math.PI };
      }],
      // Standing, looking about a little every frame.
      ["turning", (t) => ({ x: 320, z: 200, yaw: 0.3 * Math.sin(t * 1.7) })],
    ];
    for (const [label, pose] of walkers) {
      const town = alley();
      const r = walk(town, pose);
      printRun(`the alley, ${label}`, r);
      const last = r.record.find((x) => x.n === 7)!;
      expect(last.how, label).not.toBe("skipped");
      // Nothing open is in reach in the alley: the last comes by the 2 s rule, not sooner.
      expect(last.how, label).toBe("lastWalkable");
      expect(last.at - lastDue(r), `${label}: the last`).toBeLessThanOrEqual(VISIT_PLACE.searchFor + DT + 1e-9);
      expect(last.at - lastDue(r), `${label}: the last`).toBeGreaterThanOrEqual(VISIT_PLACE.searchFor - 1e-9);
      const placed = visitsOf(r.beats).find((b) => b.n === 7)!;
      const caught = r.beats.find((b) => b.kind === "catch");
      expect(caught, label).toBeDefined();
      expect(Math.abs(caught!.at - placed.at - DIRECTOR.catchWait), `${label}: the catch`).toBeLessThanOrEqual(DT + 1e-9);
      expect(r.mostPlacesForLast, label).toBeLessThanOrEqual(1024);
    }
  }, timeLimit(240_000));

  it("a walker in a 3 m passage at 1:20 who comes out to its side street before 2 s gets the last in plain sight, not on walkable ground", () => {
    // A passage 3 m wide along z at x = 320, walled 40 m high, closed ahead at z = 300 by a building that also stands across a side street
    // 4 m wide opening to the left at z = 296 to 300. The walker walks up the passage at the walk's pace and, at 82.5 s, turns into the side
    // street. At 1:20 nothing open is near; the side street comes into reach about half a second later.
    const box = (x0: number, x1: number, z0: number, z1: number) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, ux: 1, uz: 0, hu: (x1 - x0) / 2, hv: (z1 - z0) / 2, top: 40 });
    const town = fixtureTown(skylineOf([box(310.5, 318.5, 150, 296), box(321.5, 331.5, 150, 320), box(250, 331.5, 300, 320)]));
    const turnAt = 82.5;
    const zTurn = 298;
    const r = walk(town, (t) => (t < turnAt ? { x: 320, z: zTurn - WALK_SPEED * (turnAt - t), yaw: 0 } : { x: 320 - WALK_SPEED * (t - turnAt), z: zTurn, yaw: -Math.PI / 2 }));
    printRun("the passage", r);
    const last = r.record.find((x) => x.n === 7)!;
    const placed = visitsOf(r.beats).find((b) => b.n === 7)!;
    expect(lastDue(r)).toBeCloseTo(VISITS[6]!.at, 6);
    expect(["lastOpen", "lastNearest"]).toContain(last.how);
    expect(last.at - lastDue(r)).toBeLessThan(VISIT_PLACE.searchFor);
    expect(town.blocked(placed.eye.x, placed.eye.y, placed.eye.z, placed.head.x, placed.head.y, placed.head.z)).toBe(false);
    expect(pointShows(town, placed.eye, placed.x, placed.y, placed.z, VISIT_BODY.head)).toBe(true);
    expect(pointShows(town, placed.eye, placed.x, placed.y, placed.z, VISIT_BODY.chest)).toBe(true);
    expect(r.beats.some((b) => b.kind === "catch")).toBe(true);
  }, timeLimit(240_000));

  it("no frame of the last's search weighs more than 1,024 places", () => {
    for (const seed of HEAVY_SEEDS) {
      for (const r of [runOf(seed, "start"), runOf(seed, "porch"), runOf(seed, "start", true), runOf(seed, "porch", true), hardOf(seed, "walking")!, hardOf(seed, "turned away")!]) {
        expect(r.mostPlacesForLast, `seed ${seed}`).toBeLessThanOrEqual(1024);
      }
    }
  }, timeLimit(240_000));

  it("calm: a last placed out of the frame holds until its 2 s turn, its spoken words and a second of her scream are over (and no less than the old lull's length), then the catch", () => {
    // Facing a tall wall 3 m off across the whole frame: nothing in sight in the frame, so the last stands out of it.
    const town = fixtureTown(skylineOf([{ x: 320, z: 100 + 3 + 5, ux: 1, uz: 0, hu: 60, hv: 5, top: 60 }]));
    const words = creatureVoiced()[6]!;
    const r = stand(town, 320, 100, 0, true, words);
    printRun("the wall ahead", r);
    const last = visitsOf(r.beats).find((b) => b.n === 7)!;
    expect(last.turn).toBe(CALM_TURN);
    const caught = r.beats.find((b) => b.kind === "catch")!;
    expect([VOICE_DELAY, SCREAM_HEARD]).toEqual([0.15, 1]);
    const want = Math.max(DIRECTOR.catchWait, CALM_TURN + 1, CALM_TURN + VOICE_DELAY + words + SCREAM_HEARD);
    expect(want).toBeGreaterThan(DIRECTOR.catchWait);
    expect(Math.abs(caught.at - last.at - want)).toBeLessThanOrEqual(DT + 1e-9);
    // And where the calm last is in the frame, the hold is the visit's own.
    for (const seed of HEAVY_SEEDS) {
      const s = runOf(seed, "start", true);
      const l = visitsOf(s.beats).find((b) => b.n === 7)!;
      expect(l.turn, `seed ${seed}`).toBe(0);
      expect(Math.abs(s.beats.find((b) => b.kind === "catch")!.at - l.at - DIRECTOR.catchWait), `seed ${seed}`).toBeLessThanOrEqual(DT + 1e-9);
    }
  }, timeLimit(240_000));
});
