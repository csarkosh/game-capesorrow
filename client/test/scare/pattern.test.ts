import { describe, expect, it } from "vitest";
import {
  BLOCKS, DARK, FRAME_H, FRAME_W, LIT_FLOOR, PATTERN_H, PATTERN_W, SHUT_SPAN, blockAt, createPatternPainter, flipped, litAt, shutBand, shutRows,
} from "../../src/game/scare/pattern.js";

/** The patterned static: white static, mirrored four ways, shown through two turning gratings, flipped on some frames, shut like a tube. */

const painter = createPatternPainter();
const paint = (t: number, turn: number, grain = 7): Uint8ClampedArray => {
  const out = new Uint8ClampedArray(PATTERN_W * PATTERN_H * 4);
  painter.paint(out, t, turn, grain);
  return out;
};
const at = (img: Uint8ClampedArray, i: number, j: number): number => img[(j * PATTERN_W + i) * 4] as number;
const DARK_BYTE = Math.round(255 * DARK), LIT_LEAST = Math.round(255 * LIT_FLOOR);

/** The measured target's own arithmetic, written out: the two gratings' product at a point of the 1280 by 720 frame, from its middle. */
function target(t: number, k: number, X: number, Y: number): number {
  const a1 = 0.5 + 0.11 * k, a2 = -0.5 - 0.07 * k;
  const p1 = 70 - 30 * t + 14 * Math.sin(k * 0.9), p2 = 55 - 20 * t;
  return Math.sin((2 * Math.PI * (X * Math.cos(a1) + Y * Math.sin(a1))) / p1) * Math.sin((2 * Math.PI * (X * Math.cos(a2) + Y * Math.sin(a2))) / p2);
}
/** A pixel's middle as distances (px of the frame) from the frame's middle. */
const fromMiddle = (i: number, j: number): [number, number] => [Math.abs((i + 0.5) * (FRAME_W / PATTERN_W) - FRAME_W / 2), Math.abs((j + 0.5) * (FRAME_H / PATTERN_H) - FRAME_H / 2)];

describe("the patterned static", () => {
  it("is drawn on a picture half the frame it is measured in, so its finest grain is still whole pixels", () => {
    expect([PATTERN_W, PATTERN_H]).toEqual([FRAME_W / 2, FRAME_H / 2]);
    expect([FRAME_W, FRAME_H]).toEqual([1280, 720]);
  });

  it("shows the static only where the two gratings' product is positive, dark elsewhere, as the measured target's arithmetic has it", () => {
    for (const [t, k] of [[0, 0], [0.2, 5], [0.42, 25], [0.6, 16], [0.7, 18]] as const) {
      expect(flipped(k)).toBe(false);
      const img = paint(t, k);
      let checked = 0;
      for (let j = 0; j < PATTERN_H; j += 7) {
        for (let i = 0; i < PATTERN_W; i += 5) {
          const [X, Y] = fromMiddle(i, j);
          const g = target(t, k, X, Y);
          // Away from a grating's own edge, where rounding may fall either way.
          if (Math.abs(g) < 1e-3) continue;
          checked++;
          expect(litAt(t, k, X, Y), `${t} ${k} ${i} ${j}`).toBe(g > 0);
          if (g > 0) expect(at(img, i, j), `${t} ${k} ${i} ${j}`).toBeGreaterThanOrEqual(LIT_LEAST);
          else expect(at(img, i, j), `${t} ${k} ${i} ${j}`).toBe(DARK_BYTE);
        }
      }
      expect(checked).toBeGreaterThan(5000);
    }
  });

  it("is mirrored four ways about the frame's middle", () => {
    for (const [t, k] of [[0.1, 2], [0.5, 13], [0.9, 23]] as const) {
      const img = paint(t, k);
      for (let j = 0; j < PATTERN_H; j += 3) {
        for (let i = 0; i < PATTERN_W; i += 3) {
          const v = at(img, i, j);
          expect(at(img, PATTERN_W - 1 - i, j)).toBe(v);
          expect(at(img, i, PATTERN_H - 1 - j)).toBe(v);
        }
      }
    }
  });

  it("is coarse at first and finer as it goes: blocks of 10, 8, 6, 5, 4 and 3 px of the frame by sixths", () => {
    expect(BLOCKS).toEqual([10, 8, 6, 5, 4, 3]);
    expect([0, 0.17, 0.34, 0.5, 0.67, 0.84, 1].map(blockAt)).toEqual([10, 8, 6, 5, 4, 3, 3]);
    // Its static is one value a block: two lit pixels in the same block of the quarter (from its corner) are the same.
    for (const t of [0, 0.5, 0.7]) {
      const block = blockAt(t);
      const img = paint(t, 0);
      let same = 0, differ = 0;
      for (let j = 0; j < PATTERN_H / 2 - 1; j++) {
        for (let i = 0; i < PATTERN_W / 2 - 1; i++) {
          const a = at(img, i, j), b = at(img, i + 1, j);
          if (a === DARK_BYTE || b === DARK_BYTE) continue;
          const inOne = Math.floor((2 * i + 1) / block) === Math.floor((2 * i + 3) / block);
          if (inOne) expect(a, `${t} ${i} ${j}`).toBe(b);
          else if (a !== b) differ++;
          else same++;
        }
      }
      // Next blocks differ nearly always.
      expect(differ).toBeGreaterThan(20 * same);
    }
  });

  it("is new static every frame: the same frame the same, another frame other", () => {
    const a = paint(0.3, 8, 1), b = paint(0.3, 8, 1), c = paint(0.3, 8, 2);
    expect(a).toEqual(b);
    let differ = 0;
    for (let p = 0; p < a.length; p += 4) if (a[p] !== c[p]) differ++;
    expect(differ).toBeGreaterThan(0.3 * PATTERN_W * PATTERN_H);
  });

  it("is flipped on every third pair of its turns: static where it was dark, dark where it was lit", () => {
    expect(Array.from({ length: 12 }, (_, k) => flipped(k))).toEqual([false, false, true, true, false, false, false, false, true, true, false, false]);
    for (const [t, k] of [[0.1, 2], [0.4, 3], [0.6, 26]] as const) {
      expect(flipped(k)).toBe(true);
      const img = paint(t, k);
      let checked = 0;
      for (let j = 0; j < PATTERN_H; j += 6) {
        for (let i = 0; i < PATTERN_W; i += 6) {
          const [X, Y] = fromMiddle(i, j);
          const g = target(t, k, X, Y);
          if (Math.abs(g) < 1e-3) continue;
          checked++;
          if (g > 0) expect(at(img, i, j)).toBe(DARK_BYTE);
          else expect(at(img, i, j)).toBeGreaterThanOrEqual(LIT_LEAST);
        }
      }
      expect(checked).toBeGreaterThan(3000);
    }
  });

  it("shuts over its last seven frames' worth, as a picture tube: a band across the middle, thinner each frame, black above and below", () => {
    expect(SHUT_SPAN).toBeCloseTo(7 / 26, 12);
    // Not before (a 27-frame pattern's frame 19), then each of its last seven frames.
    expect(shutRows(19 / 26)).toBe(-1);
    const keeps = [20, 21, 22, 23, 24, 25, 26].map((k) => shutRows(k / 26));
    for (let n = 1; n < keeps.length; n++) expect(keeps[n]!).toBeLessThan(keeps[n - 1]!);
    expect(keeps[0]).toBe(Math.floor(720 * Math.pow(6 / 7, 2.2)));
    expect(keeps.at(-1)).toBe(1);
    let lastLit = Number.POSITIVE_INFINITY;
    for (const k of [20, 22, 24, 26]) {
      const t = k / 26;
      const img = paint(t, k);
      const rowLit = (j: number): boolean => {
        for (let i = 0; i < PATTERN_W; i++) if (at(img, i, j) > 0) return true;
        return false;
      };
      let lit = 0;
      for (let j = 0; j < PATTERN_H; j++) if (rowLit(j)) lit++;
      const band = Math.max(1, Math.round(shutBand(shutRows(t)) / 4));
      // Only the band's rows (each half of it mirrored about the middle), and nothing else.
      expect(lit, `${k}`).toBe(2 * band);
      for (let j = 0; j < PATTERN_H / 2 - band; j++) expect(rowLit(j), `${k} ${j}`).toBe(false);
      expect(rowLit(PATTERN_H / 2 - 1)).toBe(true);
      expect(lit).toBeLessThanOrEqual(lastLit);
      lastLit = lit;
      // Brighter than the pattern's average: each column's mean of the kept rows, times 1.6.
      let sum = 0;
      for (let i = 0; i < PATTERN_W; i++) sum += at(img, i, PATTERN_H / 2);
      expect(sum / PATTERN_W).toBeGreaterThan(0.3 * 255);
    }
    // The last frame is a thin line: two of the picture's rows, four px of the frame.
    expect(shutBand(1)).toBe(2);
  });
});
