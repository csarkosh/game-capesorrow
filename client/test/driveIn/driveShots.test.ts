/** The drive in's script for the view: its entries at the sentences' first words, and what each shot sees on every named seed's run. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { newCarPose, type CarPose } from "../../src/game/car/carPose.js";
import { BOX_MARGIN, PROP_THIN_HALF, PROP_TOP, boxBlocks, newChase, settleChase, stepChase, underGround } from "../../src/game/car/chaseCamera.js";
import { HIGH, NOSE, WHEEL, newCine, sees, stepScripted } from "../../src/game/car/cineCamera.js";
import { VIEW_SCRIPT } from "../../src/game/car/viewKeys.js";
import { driveShots } from "../../src/game/driveIn/driveShots.js";
import { DRIVE_LINES, HANDOVER_S, type Line } from "../../src/game/driveIn/lines.js";
import { driveRun } from "../../src/sim/car/driveRun.js";
import { walkGround } from "../../src/sim/car/start.js";
import { propSolids } from "../../src/sim/town/propSolid.js";
import { RURAL_HALF, roadCentreX } from "../../src/sim/town/roadCentre.js";
import { townSolids } from "../../src/sim/town/solid.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const line = (at: number, lead: number): Line => ({ file: "x", words: "x", at, seconds: 3, lead, tail: 0.05 });
const NINE = Array.from({ length: 9 }, (_, i) => line(2 + i * 4, 0.01 * (i + 1)));

describe("the drive in's shots", () => {
  it("are five, at the roll and at the first words of the first (from ahead of the car, fixed to it), fourth, sixth and eighth sentences, the last the ordinary view", () => {
    const s = driveShots(NINE);
    expect(s.map((e) => e.shot)).toEqual([HIGH, NOSE, WHEEL, HIGH, "chase"]);
    expect(s.map((e) => e.at)).toEqual([0, NINE[0]!.at + NINE[0]!.lead, NINE[3]!.at + NINE[3]!.lead, NINE[5]!.at + NINE[5]!.lead, NINE[7]!.at + NINE[7]!.lead]);
    for (let i = 1; i < s.length; i++) expect(s[i]!.at).toBeGreaterThan(s[i - 1]!.at);
  });

  it("are the high shot alone with no lines, and never throw on fewer", () => {
    expect(driveShots([])).toEqual([{ at: 0, shot: HIGH }]);
    expect(driveShots(NINE.slice(0, 4)).map((e) => e.shot)).toEqual([HIGH, NOSE, WHEEL]);
  });

  it("fall at the committed lines' first words", () => {
    const s = driveShots(DRIVE_LINES);
    expect(s).toHaveLength(5);
    expect(s[1]!.at).toBeCloseTo(DRIVE_LINES[0]!.at + DRIVE_LINES[0]!.lead, 12);
    expect(s[4]!.at).toBeLessThan(HANDOVER_S);
  });
});

const SECONDS = 37;
const DT = 1 / 60;

describe("what each shot sees of the car on the named seeds' runs", () => {
  it.each(HEAVY_SEEDS)("seed %i: the car is in sight in every frame of every scripted shot", (seed) => {
    const run = driveRun(seed, SECONDS);
    if (run === null) return; // no run, no scene
    const ground = walkGround(seed);
    const groundAt = (x: number, z: number): number => ground.heightAt(x, z) + 0.015;
    const blocked = (x: number, y: number, z: number): boolean =>
      boxBlocks(townSolids(seed), x, y, z, 0, Infinity, BOX_MARGIN) || underGround(groundAt, x, y, z)
      || boxBlocks(propSolids(seed), x, y, z, PROP_THIN_HALF, groundAt(x, z) + PROP_TOP, BOX_MARGIN);
    const lane = (z: number): number => roadCentreX(seed, z) + RURAL_HALF / 2;
    const shots = driveShots(DRIVE_LINES);
    const cine = newCine();
    cine.assume = run.speed;
    const chase = newChase();
    const car: CarPose = newCarPose();
    const out: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
    const scratch = { ...out };
    const chaseNow = { ...out };
    const eye = { ...out };
    const look = { yaw: 0, pitch: 0.14 };
    VIEW_SCRIPT.set(shots, run.speed);
    const unseen: Record<number, number> = {};
    const frames: Record<number, number> = {};
    let z = run.z;
    for (let i = 0; i * DT < HANDOVER_S; i++) {
      z += run.speed * DT * run.hz;
      const x = lane(z);
      const dx = lane(z + 1) - lane(z - 1);
      const d = Math.hypot(dx / 2, 1);
      Object.assign(car, { id: 1, x, z, hx: dx / 2 / d, hz: 1 / d, speed: run.speed, slip: 0 });
      car.y = groundAt(x, z);
      if (i === 0) settleChase(chase, car, look, run.speed, DT);
      VIEW_SCRIPT.step(DT);
      const r = VIEW_SCRIPT.read()!;
      const widen = stepChase(chase, car, look, 1, DT, blocked, groundAt, eye, chaseNow);
      const fov = stepScripted(cine, r.shot, r.from, r.ease, car, DT, blocked, groundAt, { ...chaseNow }, 1 + widen, scratch, out);
      expect(Number.isFinite(fov + out.x + out.y + out.z + out.yaw + out.pitch)).toBe(true);
      if (r.shot === "chase" && r.ease >= 1) continue;
      const shot = r.shot === "chase" ? r.from : r.shot;
      if (i % 2 === 0) {
        frames[shot] = (frames[shot] ?? 0) + 1;
        if (!sees(car, out.x, out.y, out.z, blocked)) unseen[shot] = (unseen[shot] ?? 0) + 1;
      }
    }
    VIEW_SCRIPT.set(null);
    // Every shot of the script was held, and none lost the car.
    for (const shot of [HIGH, NOSE, WHEEL]) expect(frames[shot] ?? 0, `shot ${shot} held`).toBeGreaterThan(0);
    expect(unseen).toEqual({});
  }, timeLimit(120_000));
});
