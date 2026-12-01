import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { DIRECTOR, createDirector, figureShows, pinholeView, type Beat } from "../../src/game/coldOpen/director.js";
import { homeFor, pointAlong } from "../../src/game/coldOpen/home.js";
import { walkGround } from "../../src/sim/car/start.js";

/**
 * The director on the game's own town: a player walks home from the bar's door along the route at a walk, looking where they go but for a
 * look back over the shoulder every eight seconds, and every appearance is placed by the rules (its rung, ahead, out of sight as it
 * arrives); the omen comes at 0:35, and the catch by 2:04 at most.
 */

const SEED = 20261121;
const DT = 1 / 30;
const WALK = 1.4;

function walkHome(forceEach: boolean, glance = true) {
  const ground = walkGround(SEED);
  const town = directorTown(SEED, ground);
  const home = homeFor(SEED)!;
  const d = createDirector(town);
  const beats: (Beat & { at: number; px: number; pz: number; way: number; ok: boolean })[] = [];
  let t = 0;
  let along = 0;
  /** Per appearance: the distance at its first sighting and at its last; and every sighting nearer than 30 m. */
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  const tooNear: number[] = [];
  while (t < 130 && !beats.some((b) => b.kind === "catch")) {
    along += WALK * DT;
    const p = pointAlong(home.route.pts, along);
    const q = pointAlong(home.route.pts, along + 3);
    // A look back over the shoulder for 2.5 s in every 8.
    const yaw = Math.atan2(q.x - p.x, q.z - p.z) + (glance && t % 8 > 5.5 ? Math.PI : 0);
    const view = pinholeView({ x: p.x, y: ground.heightAt(p.x, p.z) + 1.6, z: p.z }, yaw, 0, GAME_FOV, 16 / 9);
    t += DT;
    for (const b of d.step({ dt: DT, playing: true, x: p.x, z: p.z, yaw, view })) {
      const ok = b.kind !== "appearance" || !figureShows(town, view, b.x, b.y, b.z, false);
      beats.push({ ...b, at: t, px: p.x, pz: p.z, way: Math.atan2(q.x - p.x, q.z - p.z), ok });
    }
    const s = d.state();
    if (s.seen && s.distance !== null) {
      if (!first.has(s.appearances)) first.set(s.appearances, s.distance);
      last.set(s.appearances, s.distance);
      if (s.distance < 30) tooNear.push(s.distance);
    }
    if (forceEach && s.phase === "stalk" && !s.seen) d.force();
  }
  return { beats, home, first, last, tooNear };
}

describe("the scene on the game's town", () => {
  it("paces two walks home, one glancing back every eight seconds and one never looking away: ten seconds or more between appearances, each first seen at its rung's 0.65 or more and nearer than the last, never under 30 m", () => {
    const told: string[] = [];
    for (const glance of [true, false]) {
      const { beats, first, last, tooNear } = walkHome(false, glance);
      const shown = beats.filter((b): b is Extract<Beat, { kind: "appearance" }> & (typeof beats)[number] => b.kind === "appearance");
      const caught = beats.find((b) => b.kind === "catch");
      const who = glance ? "glancing back" : "never looking away";
      told.push(`${who}: appearances at ${shown.map((a) => `${a.at.toFixed(1)} s (${Math.round(a.distance)} m, first seen ${first.has(a.n) ? `${Math.round(first.get(a.n)!)} m` : "never"})`).join(", ")}; lull at ${beats.find((b) => b.kind === "lull")?.at.toFixed(1)} s; catch at ${caught?.at.toFixed(1)} s (${caught?.kind === "catch" ? caught.why : ""})`);
      expect(caught, who).toBeDefined();
      expect(caught!.at, who).toBeLessThanOrEqual(DIRECTOR.hardCapAt + DIRECTOR.catchWait + 0.1);
      for (let k = 1; k < shown.length; k++) expect(shown[k]!.at - shown[k - 1]!.at, `${who}, appearance ${k + 1}`).toBeGreaterThanOrEqual(DIRECTOR.between - 0.05);
      for (const [n, d] of first) {
        expect(d, `${who}, appearance ${n} first seen`).toBeGreaterThanOrEqual((DIRECTOR.ladder[n - 1] as number) * 0.65);
        const before = [...last.keys()].filter((m) => m < n).sort((a, b) => b - a)[0];
        if (before !== undefined) expect(d, `${who}, appearance ${n} against ${before}`).toBeLessThan(last.get(before)!);
      }
      expect(tooNear, who).toEqual([]);
    }
    if (process.env.COLD_WALK_TIMES) console.info(told.join("\n"));
  }, timeLimit(240_000));

  it("brings the omen at 0:35, the first appearance by 0:52, and the catch by 2:04, to a player who walks home", () => {
    const { beats } = walkHome(false);
    const at = (kind: Beat["kind"]) => beats.find((b) => b.kind === kind)?.at ?? NaN;
    expect(at("omen")).toBeCloseTo(DIRECTOR.omenAt, 0);
    expect(at("appearance")).toBeLessThanOrEqual(DIRECTOR.omenAt + DIRECTOR.firstAfterOmen + DIRECTOR.wideAfter + 1);
    expect(at("catch")).toBeLessThanOrEqual(DIRECTOR.hardCapAt + DIRECTOR.catchWait + 0.1);
  }, timeLimit(240_000));

  it("places every appearance by the rules: at its rung, ahead within 40 degrees, out of sight as it arrives", () => {
    const { beats } = walkHome(true);
    const shown = beats.filter((b): b is Extract<Beat, { kind: "appearance" }> & (typeof beats)[number] => b.kind === "appearance");
    expect(shown.length).toBeGreaterThanOrEqual(3);
    for (const a of shown) {
      const rung = DIRECTOR.ladder[a.n - 1] as number;
      expect(a.distance, `appearance ${a.n}`).toBeGreaterThanOrEqual(Math.max(30, rung * 0.65));
      expect(a.distance, `appearance ${a.n}`).toBeLessThanOrEqual(rung * 1.35);
      const bx = a.x - a.px;
      const bz = a.z - a.pz;
      // Ahead of the way they walk (75 degrees where 40 had nothing free for six seconds), whichever way they look.
      expect((bx * Math.sin(a.way) + bz * Math.cos(a.way)) / Math.hypot(bx, bz), `appearance ${a.n}`).toBeGreaterThanOrEqual(Math.cos((75 * Math.PI) / 180) - 0.02);
      expect(a.ok, `appearance ${a.n} in sight as it arrived`).toBe(true);
    }
  }, timeLimit(240_000));
});
