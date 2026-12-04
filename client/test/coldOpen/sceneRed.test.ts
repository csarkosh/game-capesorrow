import { describe, expect, it } from "vitest";
import { glassBox, stretchEnd, upperBox, windowBox } from "../../src/game/coldOpen/coldWorld.js";
import { inForced } from "../../src/game/town/townMaterial.js";

/**
 * The windows and shop rooms the cold open lights red where no red window would be in sight of her first look: each a box in its front's own
 * frame, at the heights the drawing gives it (from the building's floor, not the street's ground), reaching no neighbour.
 */

/** A front facing -z (out), running along +x from (100, 50). */
const XF = { ox: 100, oz: 50, tx: 1, tz: 0, nx: 0, nz: -1 };
/** A point of the front's frame: `s` along, `inward` metres in, at height `y`. */
const at = (s: number, y: number, inward: number) => ({ x: XF.ox + XF.tx * s - XF.nx * inward, y, z: XF.oz + XF.tz * s - XF.nz * inward });
const inBox = (b: ReturnType<typeof windowBox>, p: { x: number; y: number; z: number }) => inForced(b, p.x, p.y, p.z);

describe("a window lit red for the scene", () => {
  /** A house of two storeys of 1990 on ground at 10 m, its walls 6 m over its floor. */
  const house = (floorY: number) => ({ floorY, wallTop: floorY + 6, storeys: 2, era: 1990 });
  /** Where the drawing puts a window of the first storey (`openingsGeometry.ts`): 0.85 m over the storey's floor, 1.3 m tall at most. */
  const drawn = (floorY: number, storey: number) => {
    const fh = 6 / 2;
    const wh = Math.min(1.3, fh * 0.52);
    return { y0: floorY + storey * fh + 0.85, y1: floorY + storey * fh + 0.85 + wh };
  };

  it("spans the window as drawn from the building's floor, and follows a raised floor up", () => {
    for (const floorY of [10.3, 11.5]) {
      const box = windowBox(XF, 4, 0, house(floorY));
      const w = drawn(floorY, 0);
      for (const y of [w.y0 + 0.02, (w.y0 + w.y1) / 2, w.y1 - 0.02]) expect(inBox(box, at(4, y, 0.1)), `${floorY}, ${y}`).toBe(true);
      // Its edges at the window's width (a replaced window's, the widest), its backing a little in, its glass a little out.
      expect(inBox(box, at(4 + 0.6, (w.y0 + w.y1) / 2, 0.1))).toBe(true);
      expect(inBox(box, at(4, (w.y0 + w.y1) / 2, -0.25))).toBe(true);
      // Not the wall under the window, nor the storey over it.
      expect(inBox(box, at(4, w.y0 - 0.3, 0.1))).toBe(false);
      expect(inBox(box, at(4, drawn(floorY, 1).y0 + 0.3, 0.1))).toBe(false);
    }
    // The floor 1.2 m up: the box 1.2 m up with it (where a box from the street's ground would light only the window's foot).
    expect(windowBox(XF, 4, 0, house(11.5)).y0 - windowBox(XF, 4, 0, house(10.3)).y0).toBeCloseTo(1.2, 9);
  });

  it("reaches no neighbouring window: one 1.4 m along the same wall is outside it", () => {
    const box = windowBox(XF, 4, 0, house(10.3));
    const mid = (drawn(10.3, 0).y0 + drawn(10.3, 0).y1) / 2;
    expect(inBox(box, at(4, mid, 0.1))).toBe(true);
    for (const s of [4 - 1.4, 4 + 1.4]) expect(inBox(box, at(s, mid, 0.1)), `${s}`).toBe(false);
    // Nor anything deep in the house behind it.
    expect(inBox(box, at(4, mid, 2))).toBe(false);
  });

  it("over a shop: the flat's window at its own storey's height, from the front's floor and the ground storey's top", () => {
    const lv = { frontFloorY: 10.3, wallTop: 10.3 + 7.5, storeys: 2, era: 1960, groundStoreyTop: 3.65 };
    const box = upperBox(XF, 6, 1, lv);
    // As `frontGeometry.ts` draws it.
    const upperH = (7.5 - 3.65) / 1;
    const wh = Math.min(1.7, upperH * 0.62);
    const y0 = 10.3 + 3.65 + (upperH - wh) * 0.42;
    expect(inBox(box, at(6, y0 + wh / 2, 0.1))).toBe(true);
    expect(inBox(box, at(6, y0 - 0.3, 0.1))).toBe(false);
    expect(inBox(box, at(6 + 1.2, y0 + wh / 2, 0.1))).toBe(false);
  });
});

describe("a shop's room lit red for the scene", () => {
  // Glass from 2 m to 5 m along, 0.45 m to 2.6 m over the front's floor at 10.3 m; the building 12 m deep.
  const box = glassBox(XF, 2, 5, 0.45, 2.6, 10.3, 12);

  it("is the glass's width, from its sill to its head over the front's floor, from the glass to the room's depth", () => {
    for (const inward of [0.5, 3, 11.5]) expect(inBox(box, at(3.5, 12, inward)), `${inward} m in`).toBe(true);
    expect(inBox(box, at(3.5, 12, 12.5))).toBe(false);
    expect(box.room).toBe(true);
  });

  it("reaches no neighbouring unit beside it, and no room over it", () => {
    // The next unit's room, 0.5 m past the glass's end, at the same height and depth.
    expect(inBox(box, at(5.5, 12, 3))).toBe(false);
    expect(inBox(box, at(1.5, 12, 3))).toBe(false);
    // The flat over it, 0.5 m over the head.
    expect(inBox(box, at(3.5, 10.3 + 2.6 + 0.5, 3))).toBe(false);
    // A raised front floor lifts it.
    const raised = glassBox(XF, 2, 5, 0.45, 2.6, 11.5, 12);
    expect(inBox(raised, at(3.5, 11.5 + 2.5, 3))).toBe(true);
    expect(inBox(box, at(3.5, 11.5 + 2.5, 3))).toBe(false);
  });
});

describe("the way's first stretch", () => {
  it("is none where even its first point is hidden from her: there is nothing to zoom on", () => {
    const pts = [0, 0, 200, 0];
    expect(stretchEnd(pts, 200, { x: 0, z: 0 }, (p) => p.x > 30)).toBeNull();
    expect(stretchEnd(pts, 200, { x: 0, z: 0 }, () => true)).not.toBeNull();
  });
});
