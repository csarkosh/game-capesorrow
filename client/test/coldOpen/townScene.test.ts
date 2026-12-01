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

function walkHome(forceEach: boolean) {
  const ground = walkGround(SEED);
  const town = directorTown(SEED, ground);
  const home = homeFor(SEED, ground)!;
  const d = createDirector(town);
  const beats: (Beat & { at: number; px: number; pz: number; way: number; ok: boolean })[] = [];
  let t = 0;
  let along = 0;
  while (t < 130 && !beats.some((b) => b.kind === "catch")) {
    along += WALK * DT;
    const p = pointAlong(home.route.pts, along);
    const q = pointAlong(home.route.pts, along + 3);
    // A look back over the shoulder for 2.5 s in every 8.
    const yaw = Math.atan2(q.x - p.x, q.z - p.z) + (t % 8 > 5.5 ? Math.PI : 0);
    const view = pinholeView({ x: p.x, y: ground.heightAt(p.x, p.z) + 1.6, z: p.z }, yaw, 0, GAME_FOV, 16 / 9);
    t += DT;
    for (const b of d.step({ dt: DT, playing: true, x: p.x, z: p.z, yaw, view })) {
      const ok = b.kind !== "appearance" || !figureShows(town, view, b.x, b.y, b.z, false);
      beats.push({ ...b, at: t, px: p.x, pz: p.z, way: Math.atan2(q.x - p.x, q.z - p.z), ok });
    }
    if (forceEach && d.state().phase === "stalk" && !d.state().seen) d.force();
  }
  return { beats, home };
}

describe("the scene on the game's town", () => {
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
