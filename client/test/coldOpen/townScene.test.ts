import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { SPRINT_SPEED, WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { LOOKOUT_STEP, directorTown } from "../../src/game/coldOpen/coldTown.js";
import { DIRECTOR, createDirector, figureShows, pinholeView, type Beat, type DirectorTown } from "../../src/game/coldOpen/director.js";
import { homeFor, pointAlong } from "../../src/game/coldOpen/home.js";
import { walkGround } from "../../src/sim/car/start.js";

/**
 * The director on the game's own town, told where home is as the game tells it (`coldGame.ts`), at play's own pace (the engine's walk,
 * 5.25 m/s, and sprint, 7 m/s): five players from the bar's door. One walks home and never looks away; one walks home looking back over
 * the shoulder for 2.5 s in every 8; one, at each sighting, turns right round and sprints the other way for 6 s, then walks on the way
 * they then face; one stands at the start looking up the street; and one walks home but, whenever an appearance it has sighted stands,
 * walks straight at it without stopping. A walker who comes to the porch, whose door does not open, waits 3 s and then turns right round
 * to face the way they came, and stays there. Every appearance is placed by the rules (the far rungs in view out of the murk where a clear line
 * allows, the near ones out of sight), each nearer than the last was last seen, none seen under 30 m, none behind, and a catch by 2:00.
 * `COLD_WALK_TIMES=1` prints each walk's timetable: each appearance, when it came and how far off, in view or not, when it was first
 * sighted and how far, and when it withdrew or was lost; the catch's time and reason.
 */

const SEED = 20261121;
const DT = 1 / 30;
/** How long the runner sprints back after each sighting, seconds. */
const RUN_FOR = 6;
/** How long a walker who has come to the porch waits at the door before turning round to face the way they came, seconds. */
const PORCH_WAIT = 3;

type Walker = "stare" | "glance" | "run" | "stand" | "charge";

/**
 * A point `along` metres along a route, carried on straight past its start for a negative `along` (back up the bar's street). The line is
 * the route's first segment extended, not the street: past the bar's street's own end it may run through the buildings, which is near
 * enough for the director (it reads the player's place, not where they could walk).
 */
function along(pts: readonly number[], at: number): { x: number; z: number } {
  if (at >= 0) return pointAlong(pts, at);
  const dx = (pts[2] as number) - (pts[0] as number);
  const dz = (pts[3] as number) - (pts[1] as number);
  const l = Math.hypot(dx, dz) || 1;
  return { x: (pts[0] as number) + (dx / l) * at, z: (pts[1] as number) + (dz / l) * at };
}

/** How far along a route its nearest point to (`x`, `z`) lies, metres. */
function nearestAlong(pts: readonly number[], x: number, z: number): number {
  let best = Infinity;
  let at = 0;
  let walked = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2] as number;
    const az = pts[i - 1] as number;
    const bx = pts[i] as number;
    const bz = pts[i + 1] as number;
    const l = Math.hypot(bx - ax, bz - az);
    const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l))) : 0;
    const d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
    if (d < best) {
      best = d;
      at = walked + t * l;
    }
    walked += l;
  }
  return at;
}

/** One placing as a walk met it (an appearance, or one not yet seen moved): when it came, how far off, in view or not; its first sighting; and how it ended. */
type Met = {
  n: number;
  moved: boolean;
  at: number;
  distance: number;
  inView: boolean;
  /** Off the way the walker went as it came, degrees, and whether it showed (the frame widened, the figure fattened) as it arrived. */
  off: number;
  shown: boolean;
  sighted: { at: number; distance: number } | null;
  /** How long it was in sight (seen), seconds. */
  seenFor: number;
  /** How it ended, when, and how far from the player then: where it began to withdraw, or where it was last seen before it was lost. */
  ended: { at: number; how: "withdrew" | "lost" | "left unseen" | "the lull" | "the catch"; distance: number | null } | null;
};

function walk(who: Walker) {
  const ground = walkGround(SEED);
  const real = directorTown(SEED, ground);
  /** The lines of sight the director tests, counted a frame at a time: the most in one frame. */
  let calls = 0;
  let mostCalls = 0;
  const town: DirectorTown = { ...real, blocked: (ex, ey, ez, px, py, pz) => (calls++, real.blocked(ex, ey, ez, px, py, pz)) };
  const home = homeFor(SEED)!;
  const pts = home.route.pts;
  const length = nearestAlong(pts, pts[pts.length - 2] as number, pts[pts.length - 1] as number);
  const d = createDirector(town, DIRECTOR, undefined, home.porch);
  const beats: (Beat & { at: number })[] = [];
  const met: Met[] = [];
  /** The most an appearance not yet sighted stood off the way the walker went, degrees, and when. */
  let behind = { most: 0, at: 0 };
  let t = 0;
  /** Where the walker is along the route (the route's walkers), and their place (every walker). */
  let at = 0;
  let p = { x: pts[0] as number, z: pts[1] as number };
  /** The runner's way along the route (+1 toward home), and how long their sprint has left. */
  let dir = 1;
  let sprint = 0;
  /** The heading last walked: kept once the route is done (at the porch the route gives none). */
  let way = home.start.yaw;
  const reacted = new Set<number>();
  /** Per appearance: the distance at its first sighting and at its last; every sighting nearer than 30 m. */
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  const tooNear: number[] = [];
  let inSight = 0;
  let stood = false;
  /** When the walker came to the porch, and whether they have turned round there since. */
  let porchSince: number | null = null;
  let turnedRound = false;
  let standing: object | null = null;
  /** The latest placing's distance when last seen, and where it began to withdraw. */
  let lastSeenAt: number | null = null;
  let withdrewAt: number | null = null;
  while (t < 130 && !beats.some((b) => b.kind === "catch")) {
    const c = d.stage.creature;
    const s0 = d.state();
    if (who === "charge" && c !== null && s0.sighted) {
      // Straight at it, wherever the streets go.
      const dx = c.x - p.x;
      const dz = c.z - p.z;
      const l = Math.hypot(dx, dz);
      if (l > 1e-6) {
        way = Math.atan2(dx, dz);
        p = { x: p.x + (dx / l) * WALK_SPEED * DT, z: p.z + (dz / l) * WALK_SPEED * DT };
      }
    } else if (who === "charge") {
      // Back to the way home from wherever the last one left them: toward its point a few metres on from the nearest.
      const near = nearestAlong(pts, p.x, p.z);
      const q = pointAlong(pts, Math.min(length, near + 4));
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const l = Math.hypot(dx, dz);
      if (l > 0.2) {
        way = Math.atan2(dx, dz);
        p = { x: p.x + (dx / l) * Math.min(l, WALK_SPEED * DT), z: p.z + (dz / l) * Math.min(l, WALK_SPEED * DT) };
      }
    } else if (who !== "stand") {
      at = Math.min(length, at + dir * (sprint > 0 ? SPRINT_SPEED : WALK_SPEED) * DT);
      sprint -= DT;
      p = along(pts, at);
      const q = along(pts, at + 3 * dir);
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1e-6 && at < length) way = Math.atan2(q.x - p.x, q.z - p.z);
    }
    // At the porch, whose door will not open: 3 s, then right round to face the way they came, and there they stay.
    const atPorch = who !== "stand" && Math.hypot(p.x - (pts[pts.length - 2] as number), p.z - (pts[pts.length - 1] as number)) < 0.5;
    if (!atPorch) {
      porchSince = null;
      turnedRound = false;
    } else if (porchSince === null) {
      porchSince = t;
    } else if (!turnedRound && t - porchSince >= PORCH_WAIT) {
      // Toward where they came from up the street: the route's point 50 m back (its last metres cross the pavement to the door).
      const back = pointAlong(pts, Math.max(0, length - 50));
      way = Math.atan2(back.x - p.x, back.z - p.z);
      turnedRound = true;
    }
    // The glancer looks back over the shoulder for 2.5 s in every 8; the others look where they go.
    const yaw = way + (who === "glance" && t % 8 > 5.5 ? Math.PI : 0);
    const view = pinholeView({ x: p.x, y: ground.heightAt(p.x, p.z) + 1.6, z: p.z }, yaw, 0, GAME_FOV, 16 / 9);
    t += DT;
    calls = 0;
    const stepped = d.step({ dt: DT, playing: true, x: p.x, z: p.z, yaw, view });
    mostCalls = Math.max(mostCalls, calls);
    const s = d.state();
    const before = met[met.length - 1];
    for (const b of stepped) {
      beats.push({ ...b, at: t });
      if ((b.kind === "lull" || b.kind === "catch") && before !== undefined && before.ended === null && stood) before.ended = { at: t, how: b.kind === "lull" ? "the lull" : "the catch", distance: lastSeenAt };
    }
    // A new placing: an appearance, or one not yet seen moved (no beat).
    const cr = d.stage.creature;
    if (cr !== null && cr !== standing) {
      const prev = met[met.length - 1];
      if (prev !== undefined && prev.ended === null) prev.ended = { at: t, how: "left unseen", distance: null };
      const dist = Math.hypot(cr.x - p.x, cr.z - p.z);
      const off = (Math.acos(Math.max(-1, Math.min(1, ((cr.x - p.x) * Math.sin(way) + (cr.z - p.z) * Math.cos(way)) / dist))) * 180) / Math.PI;
      const moved = !stepped.some((b) => b.kind === "appearance");
      met.push({ n: s.appearances, moved, at: t, distance: dist, inView: s.inView, off, shown: moved || figureShows(town, view, cr.x, cr.y, cr.z, true), sighted: null, seenFor: 0, ended: null });
      lastSeenAt = null;
      withdrewAt = null;
    }
    standing = cr;
    const cur = met[met.length - 1];
    if (stood && d.stage.creature === null && cur !== undefined && cur.ended === null) {
      cur.ended = { at: t, how: s.withdrew ? "withdrew" : cur.sighted !== null ? "lost" : "left unseen", distance: s.withdrew ? withdrewAt : lastSeenAt };
    }
    stood = d.stage.creature !== null;
    if (cr !== null && !s.sighted && s.distance !== null) {
      const off = (Math.acos(Math.max(-1, Math.min(1, ((cr.x - p.x) * Math.sin(way) + (cr.z - p.z) * Math.cos(way)) / s.distance))) * 180) / Math.PI;
      if (off > behind.most) behind = { most: off, at: t };
    }
    if (s.withdrew && withdrewAt === null && s.distance !== null) withdrewAt = s.distance;
    if (s.seen && s.distance !== null) {
      inSight += DT;
      lastSeenAt = s.distance;
      if (cur !== undefined) cur.seenFor += DT;
      if (cur !== undefined && cur.sighted === null) cur.sighted = { at: t, distance: s.distance };
      if (!first.has(s.appearances)) first.set(s.appearances, s.distance);
      last.set(s.appearances, s.distance);
      if (s.distance < 30) tooNear.push(s.distance);
      // The runner: sighted, right round and away at a sprint.
      if (who === "run" && !reacted.has(s.appearances)) {
        reacted.add(s.appearances);
        dir = -dir;
        sprint = RUN_FOR;
      }
    }
  }
  const caught = beats.find((b) => b.kind === "catch");
  return { beats, met, first, last, tooNear, inSight, behind, mostCalls, caught, trigger: d.state().trigger, moved: d.state().moved, length };
}

const WHO: Record<Walker, string> = {
  stare: "walking home, never looking away",
  glance: "walking home, looking back 2.5 s in every 8",
  run: "turning and sprinting the other way for 6 s at each sighting",
  stand: "standing at the start, looking up the street",
  charge: "walking straight at each appearance",
};

/** One walk's timetable, as the report tells it. */
function told(who: Walker, w: ReturnType<typeof walk>): string {
  const m = (v: number) => `${Math.round(v)} m`;
  const s = (v: number) => `${v.toFixed(1)} s`;
  const rows = w.met.map(
    (a) =>
      `| ${a.n}${a.moved ? " (moved)" : ""} | ${s(a.at)} | ${m(a.distance)} | ${a.inView ? "in view" : "out of sight"} | ${a.sighted === null ? "never" : `${s(a.sighted.at)} at ${m(a.sighted.distance)}`} | ${s(a.seenFor)} | ${a.ended === null ? "" : `${a.ended.how} at ${s(a.ended.at)}${a.ended.distance === null ? "" : `, ${m(a.ended.distance)}`}`} |`,
  );
  const c = w.caught;
  return [
    `${WHO[who]}:`,
    "| Appearance | Came | From the player | Arrived | First sighted | In sight | Ended |",
    "|---|---|---|---|---|---|---|",
    ...rows,
    `trigger ${w.trigger}; lull at ${w.beats.find((b) => b.kind === "lull")?.at.toFixed(1)} s; catch at ${c?.at.toFixed(1)} s (${c?.kind === "catch" ? c.why : "none"}); sighted ${w.first.size}; moved ${w.moved}; in sight ${w.inSight.toFixed(1)} s in all; at most ${w.mostCalls} lines of sight in a frame; most off the way unsighted ${w.behind.most.toFixed(0)} degrees at ${w.behind.at.toFixed(1)} s`,
  ].join("\n");
}

const WALKERS: readonly Walker[] = ["stare", "glance", "run", "stand", "charge"];

describe("the scene on the game's town, at play's pace", () => {
  it("brings five walkers (a starer, a glancer, a runner, one who stands and one who walks at it) to the design's shape: sightings each nearer, never under 30 m, never behind, and a catch by 2:00", () => {
    // Every walk first, told (with COLD_WALK_TIMES) before anything is held to them, so a failing walk is seen with the rest.
    const walks = WALKERS.map((who) => ({ who, w: walk(who) }));
    if (process.env.COLD_WALK_TIMES) console.info(`route home ${Math.round(walks[0]!.w.length)} m\n\n${walks.map(({ who, w }) => told(who, w)).join("\n\n")}`);
    for (const { who, w } of walks) {
      const name = WHO[who];
      // The catch, by 2:00; one who walks must have met the scene first, so not before 1:20.
      expect(w.caught, name).toBeDefined();
      expect(w.caught!.at, name).toBeLessThanOrEqual(120.1);
      if (who !== "stand") expect(w.caught!.at, name).toBeGreaterThanOrEqual(80);
      // The timetable: the first at 0:25, then no sooner than 28 s apart.
      const shown = w.met.filter((a) => !a.moved);
      expect(shown[0]?.at, name).toBeCloseTo(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen, 0);
      for (let k = 1; k < shown.length; k++) expect(shown[k]!.at - shown[k - 1]!.at, `${name}, appearance ${shown[k]!.n}`).toBeGreaterThanOrEqual(DIRECTOR.between - 0.05);
      // Each first sighting at its rung's 0.65 or more; no further than its widest and a lookout's spacing (out of sight, it may show a
      // step early); and nearer than the last sighting of the one before, or, where that one withdrew, than it stood as it arrived;
      // never under 30 m.
      for (const [n, dist] of w.first) {
        const rung = DIRECTOR.ladder[n - 1] as number;
        expect(dist, `${name}, appearance ${n} first seen`).toBeGreaterThanOrEqual(rung * (1 - DIRECTOR.wideTolerance));
        expect(dist, `${name}, appearance ${n} first seen`).toBeLessThanOrEqual((n === DIRECTOR.ladder.length ? DIRECTOR.lastWidest : rung * (1 + DIRECTOR.wideTolerance)) + LOOKOUT_STEP);
        const before = [...w.last.keys()].filter((k) => k < n).sort((a, b) => b - a)[0];
        if (before !== undefined) {
          const placing = w.met.filter((a) => a.n === before).at(-1)!;
          const bound = placing.ended?.how === "withdrew" ? placing.distance : w.last.get(before)!;
          expect(dist, `${name}, appearance ${n} against ${before}`).toBeLessThan(bound);
        }
      }
      expect(w.tooNear, name).toEqual([]);
      // Never behind: none not yet sighted stood more than the hold's 100 degrees off the way the walker went.
      expect(w.behind.most, `${name}, off the way at ${w.behind.at.toFixed(1)} s`).toBeLessThanOrEqual(DIRECTOR.sideCone);
      for (const a of w.met) {
        if (a.n > DIRECTOR.farRungs) {
          // A near rung arrives out of sight, always.
          expect(a.inView, `${name}, appearance ${a.n}`).toBe(false);
          expect(a.shown, `${name}, appearance ${a.n}`).toBe(false);
        } else if (a.inView) {
          // A far one out of the murk: ahead within its cone, at its rung from the player.
          expect(a.off, `${name}, appearance ${a.n}`).toBeLessThanOrEqual(DIRECTOR.murkCone + 1);
          expect(a.distance, `${name}, appearance ${a.n}`).toBeLessThanOrEqual((DIRECTOR.ladder[a.n - 1] as number) * (1 + DIRECTOR.wideTolerance));
          expect(a.distance, `${name}, appearance ${a.n}`).toBeGreaterThanOrEqual((DIRECTOR.ladder[a.n - 1] as number) * (1 - DIRECTOR.wideTolerance));
        } else if (!a.moved) {
          expect(a.shown, `${name}, appearance ${a.n}`).toBe(false);
        }
      }
      // One placing's lines of sight stay bounded.
      expect(w.mostCalls, name).toBeLessThanOrEqual(DIRECTOR.sights + 2 * 9);
    }
    // Sightings, as this town gives them, home 273 m off along the streets (under a minute at the walk): three to the glancer, the
    // runner and the one who walks at it (the third, at about 1:23, sighted up the street by those who have turned round at the porch,
    // or by the runner on his way back). Two to the one who walks home never looking away: at the porch by 0:52, they turn round at
    // 0:55 as the second arrives up the street in front of them, and, never looking away, never lose it, so it stands to the lull as the
    // first does for one who stands. One who stands at the start looking up the street sights the first, out of the murk, and never
    // loses it: it never moves while seen, and is gone only once lost (unseen 1.5 s), so it stands under their eyes to the hard cap.
    const floor: Record<Walker, number> = { stare: 2, glance: 3, run: 3, stand: 1, charge: 3 };
    for (const { who, w } of walks) expect(w.first.size, `${WHO[who]} sights`).toBeGreaterThanOrEqual(floor[who]);
  }, timeLimit(240_000));
});
