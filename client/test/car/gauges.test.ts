import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import {
  DIAL_R, DIAL_Y, HOOD, SPEED_X, WELL, outlineCorners, outlineIn, dashBox, dialPoint, eased, gaugeLayout, gearShown, LEFT_HELD, SELECTOR, needleAngle, PANEL_H, PANEL_W, RED_SHARE, rpmShare, shownSpeed, speedMarks, speedShare, STICK_TOP, TACH_X,
} from "../../src/game/car/gauges.js";

/** The screens the panel must fit: a phone upright and on its side, a small and a large window. */
const SCREENS: readonly (readonly [number, number])[] = [[390, 844], [360, 640], [667, 375], [844, 390], [932, 430], [800, 600], [1280, 720], [1920, 1080], [2560, 1440]];

describe("the gauges", () => {
  it("shows 30 m/s as 67 mph and as 108 km/h, each within its dial", () => {
    expect(Math.round(shownSpeed(30, "mph"))).toBe(67);
    expect(Math.round(shownSpeed(30, "kmh"))).toBe(108);
    expect(speedShare(30, "mph")).toBeCloseTo(67.1 / 85, 2);
    expect(speedShare(30, "kmh")).toBeCloseTo(108 / 140, 6);
    expect(speedShare(0, "mph")).toBe(0);
    expect(speedShare(100, "mph")).toBe(1);
    expect(speedShare(100, "kmh")).toBe(1);
    // Backing reads as a speed, not as less than nothing.
    expect(shownSpeed(-6, "kmh")).toBeCloseTo(21.6, 6);
  }, timeLimit(30_000));

  it("shows the revs on a dial to 6,000 with the red zone from 4,500", () => {
    expect(rpmShare(0)).toBe(0);
    expect(rpmShare(3000)).toBe(0.5);
    expect(rpmShare(9000)).toBe(1);
    expect(rpmShare(-10)).toBe(0);
    expect(RED_SHARE).toBe(0.75);
  }, timeLimit(30_000));

  it("sweeps each needle from the lower left, over the top, to the lower right", () => {
    expect(needleAngle(0) * 180 / Math.PI).toBeCloseTo(225, 9);
    expect(needleAngle(0.5) * 180 / Math.PI).toBeCloseTo(90, 9);
    expect(needleAngle(1) * 180 / Math.PI).toBeCloseTo(-45, 9);
    expect(needleAngle(2)).toBe(needleAngle(1));
    const start = dialPoint(TACH_X, 0, 50);
    const top = dialPoint(TACH_X, 0.5, 50);
    const end = dialPoint(TACH_X, 1, 50);
    expect(start.x).toBeLessThan(TACH_X);
    expect(start.y).toBeGreaterThan(DIAL_Y);
    expect(top.x).toBeCloseTo(TACH_X, 9);
    expect(top.y).toBeCloseTo(DIAL_Y - 50, 9);
    expect(end.x).toBeGreaterThan(TACH_X);
    expect(end.y).toBeGreaterThan(DIAL_Y);
  }, timeLimit(30_000));

  it("numbers the dial in miles to 80 with the mark at 55, and in kilometres to 140 with none", () => {
    const miles = speedMarks("mph");
    expect(miles.numbers).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
    expect(miles.mark).toBe(55);
    expect(miles.most).toBe(85);
    const km = speedMarks("kmh");
    expect(km.numbers).toEqual([20, 40, 60, 80, 100, 120, 140]);
    expect(km.mark).toBeNull();
    expect(km.ticks[0]).toBe(0);
    expect(km.ticks[km.ticks.length - 1]).toBe(140);
  }, timeLimit(30_000));

  it("lights R in reverse, D with the gear's number going forward, and S in Sport", () => {
    expect(gearShown(0)).toEqual({ letter: "R", number: "" });
    expect(gearShown(1)).toEqual({ letter: "D", number: "1" });
    expect(gearShown(3)).toEqual({ letter: "D", number: "3" });
    // Sport is S, going forward only.
    expect(gearShown(1, true)).toEqual({ letter: "S", number: "1" });
    expect(gearShown(2, true)).toEqual({ letter: "S", number: "2" });
    expect(gearShown(0, true)).toEqual({ letter: "R", number: "" });
    expect(SELECTOR).toEqual(["P", "R", "N", "D", "S"]);
  }, timeLimit(30_000));

  it("is the car's instrument hood: wide and flat on top, its sides leaning in to the foot, the well inside the padding and the dials inside the well", () => {
    for (const o of [HOOD, WELL]) {
      const [tl, tr, fr, fl] = outlineCorners(o) as [[number, number], [number, number], [number, number], [number, number]];
      expect(tl[1]).toBe(tr[1]);
      expect(fl[1]).toBe(fr[1]);
      expect(tr[0] - tl[0]).toBeGreaterThan(fr[0] - fl[0] + 40);
      expect(tl[0] + tr[0]).toBe(PANEL_W);
      expect(fl[0] + fr[0]).toBe(PANEL_W);
      expect(tl[0]).toBeGreaterThanOrEqual(0);
      expect(fl[1]).toBeLessThanOrEqual(PANEL_H);
    }
    expect(WELL.top).toBeGreaterThan(HOOD.top);
    expect(WELL.foot).toBeLessThan(HOOD.foot);
    for (let y = WELL.top; y <= WELL.foot; y += 4) {
      expect(outlineIn(WELL, y), String(y)).toBeGreaterThan(outlineIn(HOOD, y) + 5);
      // The dials' light stays in the well at every height it reaches.
      const half = Math.sqrt(Math.max(DIAL_R * DIAL_R - (y - DIAL_Y) * (y - DIAL_Y), 0));
      if (half > 0) {
        expect(TACH_X - half, String(y)).toBeGreaterThan(outlineIn(WELL, y));
        expect(SPEED_X + half, String(y)).toBeLessThan(PANEL_W - outlineIn(WELL, y));
      }
    }
    expect(DIAL_Y - DIAL_R).toBeGreaterThan(WELL.top);
    expect(DIAL_Y + DIAL_R).toBeLessThan(WELL.foot);
  }, timeLimit(30_000));

  it("stands inside every screen, clear of the stick and of the dash unit, shown or not", () => {
    for (const [w, h] of SCREENS) {
      for (const dashShown of [false, true]) {
        const at = gaugeLayout(w, h, dashShown);
        const where = `${w}x${h} dash ${dashShown}`;
        expect(at.h / at.w, where).toBeCloseTo(PANEL_H / PANEL_W, 9);
        expect(at.left, where).toBeGreaterThanOrEqual(0);
        expect(at.left + at.w, where).toBeLessThanOrEqual(w);
        expect(at.bottom + at.h, where).toBeLessThan(h * 0.6);
        // The stick and the buttons over it: the panel is to their right, or above them.
        expect(at.left >= LEFT_HELD || at.bottom >= STICK_TOP, where).toBe(true);
        if (dashShown) {
          const dash = dashBox(w);
          expect(at.left + at.w <= w - dash.w || at.bottom >= dash.h, where).toBe(true);
        }
      }
    }
  }, timeLimit(30_000));

  it("is 300 px wide in a window, 240 on a phone on its side and 200 on one upright, in the middle where the foot has room", () => {
    expect(gaugeLayout(1920, 1080, true)).toEqual({ w: 300, h: 300 * PANEL_H / PANEL_W, left: 810, bottom: 12 });
    expect(gaugeLayout(844, 390, false).w).toBe(240);
    expect(gaugeLayout(844, 390, false).left).toBe(302);
    expect(gaugeLayout(390, 844, false).w).toBe(200);
    // With the dash unit up a phone upright has no room at the foot: the panel is raised over the stick and the map.
    const raised = gaugeLayout(390, 844, true);
    expect(raised.bottom).toBeGreaterThan(dashBox(390).h);
    expect(raised.left).toBe(95);
  }, timeLimit(30_000));

  it("eases a needle toward where it should be", () => {
    expect(eased(0, 1, 0.08, 0.08)).toBeCloseTo(1 - 1 / Math.E, 9);
    expect(eased(1, 1, 0.5, 0.08)).toBe(1);
    expect(eased(0, 1, 10, 0.08)).toBeCloseTo(1, 9);
  }, timeLimit(30_000));
});
