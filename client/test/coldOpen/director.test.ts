import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import {
  CARD_BEHIND, CARD_DIM, CARD_MARGIN, CARD_NEAREST, DIRECTOR, emptyStage, figureShows, pinholeView, placeGlow, type DirectorTown,
} from "../../src/game/coldOpen/director.js";
import { sightBlocked, sightClear, skylineOf } from "../../src/game/coldOpen/skyline.js";

/**
 * What the visits share of the creature's placing (`director.ts`): whether a figure shows to the eye (in the frame, not hidden by the
 * buildings, within the fog; taken wider as it arrives), and its glow behind it on the line from the eye, before what stands behind it.
 */

const DT = 1 / 60;
const EYE = 1.6;
const ASPECT = 16 / 9;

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
  /** A player at the origin facing north, the creature 110 m ahead, and a wall across its line `wall` metres behind it (none if null): two seconds of frames. */
  const glowWith = (wall: number | null) => {
    const sky = skylineOf(wall === null ? [] : [{ x: 0, z: 110 + wall + 1, ux: 1, uz: 0, hu: 30, hv: 1, top: 15 }]);
    let lines = 0;
    let most = 0;
    const town: Pick<DirectorTown, "clearTo"> = { clearTo: (ex, ey, ez, px, py, pz) => (lines++, sightClear(sky, ex, ey, ez, px, py, pz)) };
    const stage = emptyStage();
    stage.eye = { x: 0, y: EYE, z: 0 };
    stage.creature = { x: 0, y: 0, z: 110, yaw: Math.PI };
    stage.card = { x: 0, y: 0, z: 110, yaw: 0, alpha: 0, scale: 1, light: 1 };
    let behind: number | null = null;
    for (let i = 0; i < 2 / DT; i++) {
      lines = 0;
      behind = placeGlow(town, stage, behind, DT);
      most = Math.max(most, lines);
    }
    const c = stage.creature;
    const card = stage.card;
    return { c, card, behind: Math.hypot(card.x - c.x, card.z - c.z), placed: behind, most };
  };

  it("stands 35 m behind it where nothing stands nearer, at its full size and light", () => {
    const { behind, card, placed, most } = glowWith(null);
    expect(behind).toBeCloseTo(CARD_BEHIND, 6);
    expect(placed).toBeCloseTo(CARD_BEHIND, 6);
    expect(card.scale).toBeCloseTo(1, 9);
    expect(card.light).toBeCloseTo(1, 9);
    // One line of sight a frame.
    expect(most).toBe(1);
  });

  it("stands in front of a wall 12 m behind it, smaller as the eye sees it no larger, and dimmer: mist on the wall", () => {
    const { behind, card, placed, c } = glowWith(12);
    expect(behind).toBeCloseTo(12 - CARD_MARGIN, 1);
    expect(behind).toBeLessThan(12);
    expect(placed).toBeCloseTo(behind, 6);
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
