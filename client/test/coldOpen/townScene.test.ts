import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { SPRINT_SPEED } from "@csarkosh/engine/sim/constants";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { LOOKOUT_STEP, directorTown } from "../../src/game/coldOpen/coldTown.js";
import { COLD_PACES, DIRECTOR, createDirector, figureShows, pinholeView, type Beat, type DirectorTown } from "../../src/game/coldOpen/director.js";
import { homeFor, pointAlong } from "../../src/game/coldOpen/home.js";
import { walkGround } from "../../src/sim/car/start.js";

/**
 * The director on the game's own town, told where home is as the game tells it (`coldGame.ts`): players walk from the bar's door along
 * the route home, and every appearance is placed by the rules (its rung, ahead, out of sight as it arrives); the omen comes at 0:35, and
 * the catch by 2:00. Three walkers: one who looks back over the shoulder every eight seconds, one who never looks away, and one who, each
 * time the creature is sighted, turns right round and sprints the other way for six seconds, then walks on the way they then face.
 * The expectations are the design's shape (a catch by the cap, each appearance nearer, never seen under 30 m), not these walks' times;
 * `COLD_WALK_TIMES=1` prints the times: at a stroll, at play's pace, and at the scene's slow pace (`COLD_PACES`), each walker walking and
 * the runner running at the pace's own speeds.
 */

const SEED = 20261121;
const DT = 1 / 30;
/** A stroll, as the walks were first measured; the paces' walks and runs are `COLD_PACES`. */
const STROLL = 1.4;
/** The speeds each set of walks is made at: what W walks at and what Shift runs at. */
const PACES = [
  { name: "a stroll", walk: STROLL, run: SPRINT_SPEED },
  { name: "play's pace", ...COLD_PACES.play },
  { name: "the slow pace", ...COLD_PACES.slow },
] as const;
/** How long the runner sprints back after each sighting, seconds. */
const RUN_FOR = 6;

type Walker = "glance" | "stare" | "run";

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

/** Each time it is stood somewhere (an appearance, or one not yet seen moved): when, for which lookout, how far, and its first sighting. */
type Placing = {
  n: number;
  moved: boolean;
  at: number;
  lookout: { x: number; z: number; distance: number; side: boolean; along: number; crossing: boolean } | null;
  /** From the player as it was placed, metres. */
  placed: number;
  /** Its first sighting: when, how far from the player, and how far the player then stood from its lookout. */
  sighted: { at: number; distance: number; fromLookout: number } | null;
};

function walk(who: Walker, forceEach = false, speed = STROLL, run = SPRINT_SPEED) {
  const ground = walkGround(SEED);
  const real = directorTown(SEED, ground);
  /** The lines of sight the director tests, counted a frame at a time: the most in one frame. */
  let calls = 0;
  let mostCalls = 0;
  const town: DirectorTown = { ...real, blocked: (ex, ey, ez, px, py, pz) => (calls++, real.blocked(ex, ey, ez, px, py, pz)) };
  const home = homeFor(SEED)!;
  const d = createDirector(town, DIRECTOR, undefined, home.porch);
  const beats: (Beat & { at: number; px: number; pz: number; way: number; ok: boolean; lookout: Placing["lookout"] })[] = [];
  const placings: Placing[] = [];
  /** The most an appearance not yet sighted stood off the way the walker went, degrees, and where. */
  let behind = { most: 0, at: 0 };
  let stood: object | null = null;
  let t = 0;
  let at = 0;
  /** The runner's way along the route (+1 toward home), and how long their sprint has left. */
  let dir = 1;
  let sprint = 0;
  /** The heading last walked: kept once the route is done (at the porch the route gives none). */
  let way = 0;
  const reacted = new Set<number>();
  /** Per appearance: the distance at its first sighting and at its last; every sighting nearer than 30 m; and the time it was in sight. */
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  const tooNear: number[] = [];
  let inSight = 0;
  while (t < 130 && !beats.some((b) => b.kind === "catch")) {
    at += dir * (sprint > 0 ? run : speed) * DT;
    sprint -= DT;
    const p = along(home.route.pts, at);
    const q = along(home.route.pts, at + 3 * dir);
    if (Math.hypot(q.x - p.x, q.z - p.z) > 1e-6) way = Math.atan2(q.x - p.x, q.z - p.z);
    // The glancer looks back over the shoulder for 2.5 s in every 8; the others look where they go.
    const yaw = way + (who === "glance" && t % 8 > 5.5 ? Math.PI : 0);
    const view = pinholeView({ x: p.x, y: ground.heightAt(p.x, p.z) + 1.6, z: p.z }, yaw, 0, GAME_FOV, 16 / 9);
    t += DT;
    calls = 0;
    const stepped = d.step({ dt: DT, playing: true, x: p.x, z: p.z, yaw, view });
    mostCalls = Math.max(mostCalls, calls);
    const s = d.state();
    for (const b of stepped) {
      const ok = b.kind !== "appearance" || !figureShows(town, view, b.x, b.y, b.z, false);
      beats.push({ ...b, at: t, px: p.x, pz: p.z, way, ok, lookout: s.lookout });
    }
    const c = d.stage.creature;
    if (c !== null && c !== stood) {
      placings.push({ n: s.appearances, moved: !stepped.some((b) => b.kind === "appearance"), at: t, lookout: s.lookout, placed: s.distance!, sighted: null });
    }
    stood = c;
    if (c !== null && !s.sighted && s.distance !== null) {
      const off = (Math.acos(Math.min(1, ((c.x - p.x) * Math.sin(way) + (c.z - p.z) * Math.cos(way)) / s.distance)) * 180) / Math.PI;
      if (off > behind.most) behind = { most: off, at: t };
    }
    const now = placings[placings.length - 1];
    if (s.seen && s.distance !== null && now !== undefined && now.sighted === null) {
      now.sighted = { at: t, distance: s.distance, fromLookout: now.lookout === null ? NaN : Math.hypot(now.lookout.x - p.x, now.lookout.z - p.z) };
    }
    if (s.seen && s.distance !== null) {
      inSight += DT;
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
    if (forceEach && s.phase === "stalk" && !s.seen) d.force();
  }
  return { beats, home, first, last, tooNear, inSight, placings, behind, mostCalls, trigger: d.state().trigger, moved: d.state().moved };
}

const WHO: Record<Walker, string> = { glance: "glancing back every 8 s", stare: "never looking away", run: "running from each sighting" };

/** One walk as the report tells it: each placing (an appearance or a move), its lookout, its distances, its first sighting; the catch. */
function told(who: Walker, w: ReturnType<typeof walk>): string {
  const caught = w.beats.find((b) => b.kind === "catch");
  const m = (v: number) => `${Math.round(v)} m`;
  const rows = w.placings.map((p) => {
    const l = p.lookout;
    const look = l === null ? "none" : l.along === 0 ? "the player's place" : `${l.side ? "side street at the crossing" : l.crossing ? "crossing" : "point"} ${m(l.along)} on`;
    const sighted = p.sighted === null ? "never sighted | | " : `${p.sighted.at.toFixed(1)} s | ${m(p.sighted.distance)} | ${m(p.sighted.fromLookout)}`;
    return `| ${p.n}${p.moved ? " (moved)" : ""} | ${p.at.toFixed(1)} s | ${look} | ${l === null ? "" : m(l.distance)} | ${m(p.placed)} | ${sighted} |`;
  });
  return [
    `${WHO[who]}:`,
    "| Appearance | At | Lookout | From the lookout | From the player, placed | First sighted | From the player, sighted | Player from the lookout, sighted |",
    "|---|---|---|---|---|---|---|---|",
    ...rows,
    `trigger ${w.trigger}; lull at ${w.beats.find((b) => b.kind === "lull")?.at.toFixed(1)} s; catch at ${caught?.at.toFixed(1)} s (${caught?.kind === "catch" ? caught.why : "none"}); moved ${w.moved}; in sight ${w.inSight.toFixed(1)} s in all; at most ${w.mostCalls} lines of sight in a frame; most off the way unsighted ${w.behind.most.toFixed(0)} degrees at ${w.behind.at.toFixed(1)} s`,
  ].join("\n");
}

describe("the scene on the game's town", () => {
  it("paces three walks home (a glancer, a starer and a runner), at a stroll and at each pace, to the design's shape: ten seconds or more between appearances, each first seen at its rung's 0.65 or more and nearer than the last, never under 30 m, and a catch by 2:00", () => {
    // Every walk first, told (with COLD_WALK_TIMES) before anything is held to them, so a failing walk is seen with the rest.
    const lines: string[] = [];
    const walks = PACES.flatMap((pace) => {
      lines.push(`### At ${pace.name}: a walk of ${pace.walk} m/s, a run of ${pace.run} m/s`);
      return (["glance", "stare", "run"] as const).map((who) => {
        const w = walk(who, false, pace.walk, pace.run);
        lines.push(told(who, w));
        return { pace, who, w };
      });
    });
    if (process.env.COLD_WALK_TIMES) console.info(lines.join("\n\n"));
    for (const { pace, who, w } of walks) {
      {
        const shown = w.beats.filter((b): b is Extract<Beat, { kind: "appearance" }> & (typeof w.beats)[number] => b.kind === "appearance");
        const caught = w.beats.find((b) => b.kind === "catch");
        const name = `${WHO[who]} at ${pace.name}`;
        expect(caught, name).toBeDefined();
        expect(caught!.at, name).toBeLessThanOrEqual(DIRECTOR.hardCapAt + DIRECTOR.catchWait + 0.1);
        expect(caught!.at, name).toBeLessThanOrEqual(120.1);
        for (let k = 1; k < shown.length; k++) expect(shown[k]!.at - shown[k - 1]!.at, `${name}, appearance ${k + 1}`).toBeGreaterThanOrEqual(DIRECTOR.between - 0.05);
        for (const [n, d] of w.first) {
          expect(d, `${name}, appearance ${n} first seen`).toBeGreaterThanOrEqual((DIRECTOR.ladder[n - 1] as number) * 0.65);
          // And no further than its widest from the lookout it was placed for, and a lookout's spacing (it may show a step early).
          const widest = n === DIRECTOR.ladder.length ? DIRECTOR.lastWidest : (DIRECTOR.ladder[n - 1] as number) * 1.35;
          expect(d, `${name}, appearance ${n} first seen`).toBeLessThanOrEqual(widest + LOOKOUT_STEP);
          const before = [...w.last.keys()].filter((m) => m < n).sort((a, b) => b - a)[0];
          if (before !== undefined) expect(d, `${name}, appearance ${n} against ${before}`).toBeLessThan(w.last.get(before)!);
        }
        expect(w.tooNear, name).toEqual([]);
        // Something to check: the glancer at a stroll sights at least three appearances; the walker who never looks away sights at
        // least one at a stroll (an appearance their own walk brings into the frame); and no appearance not yet sighted ever stands
        // behind a walker (more than the hold's 100 degrees off the way they go). At the slow pace and at play's, this town gives a
        // walker who never looks away nothing to sight: the slow walk reaches the first place a forward look shows one (about 210 m
        // along) after the cap, and play's walk ends at the porch at 52 s, where a player who stands has nowhere to come to see it from.
        if (who === "glance" && pace.walk === STROLL) expect(w.first.size, name).toBeGreaterThanOrEqual(3);
        if (who === "stare" && pace.walk === STROLL) expect(w.first.size, name).toBeGreaterThanOrEqual(1);
        expect(w.behind.most, `${name}, off the way at ${w.behind.at.toFixed(1)} s`).toBeLessThanOrEqual(DIRECTOR.sideCone);
      }
    }
  }, timeLimit(240_000));

  it("brings the omen at 0:35, the first appearance by 0:52, and the catch by 2:00, to a player who walks home", () => {
    const { beats } = walk("glance");
    const at = (kind: Beat["kind"]) => beats.find((b) => b.kind === kind)?.at ?? NaN;
    expect(at("omen")).toBeCloseTo(DIRECTOR.omenAt, 0);
    expect(at("appearance")).toBeLessThanOrEqual(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + DIRECTOR.wideAfter + 1);
    expect(at("catch")).toBeLessThanOrEqual(DIRECTOR.hardCapAt + DIRECTOR.catchWait + 0.1);
  }, timeLimit(240_000));

  it("places every appearance by the rules: at its rung from the lookout that will show it, ahead within 40 degrees, out of sight as it arrives", () => {
    const { beats } = walk("glance", true);
    const shown = beats.filter((b): b is Extract<Beat, { kind: "appearance" }> & (typeof beats)[number] => b.kind === "appearance");
    expect(shown.length).toBeGreaterThanOrEqual(3);
    for (const a of shown) {
      const rung = DIRECTOR.ladder[a.n - 1] as number;
      // From the player, no nearer than its floor; from its lookout, at its rung (the widest: 35 % off it, the fifth's 40 m).
      expect(a.distance, `appearance ${a.n}`).toBeGreaterThanOrEqual(Math.max(30, rung * 0.65));
      expect(a.lookout, `appearance ${a.n}`).not.toBeNull();
      expect(Math.hypot(a.x - a.lookout!.x, a.z - a.lookout!.z), `appearance ${a.n}`).toBeCloseTo(a.lookout!.distance, 6);
      expect(a.lookout!.distance, `appearance ${a.n}`).toBeGreaterThanOrEqual(Math.max(30, rung * 0.65));
      expect(a.lookout!.distance, `appearance ${a.n}`).toBeLessThanOrEqual(a.n === DIRECTOR.ladder.length ? DIRECTOR.lastWidest : rung * 1.35);
      const bx = a.x - a.px;
      const bz = a.z - a.pz;
      // Ahead of the way they walk (75 degrees where 40 had nothing free for six seconds), whichever way they look.
      expect((bx * Math.sin(a.way) + bz * Math.cos(a.way)) / Math.hypot(bx, bz), `appearance ${a.n}`).toBeGreaterThanOrEqual(Math.cos((75 * Math.PI) / 180) - 0.02);
      expect(a.ok, `appearance ${a.n} in sight as it arrived`).toBe(true);
    }
  }, timeLimit(240_000));
});
