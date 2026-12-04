/**
 * The water from the shower's head while a player washes, on the screen only: thin streaks in a spray that widens from the head to the tray, made once and slid down each frame
 * (`waterDrop`), so that the streaks run without the mesh being made again. Each column's streaks repeat every `PERIOD`, so a slide of one period looks the same as none.
 * Pure: the arrays and the slide; `insideParts.ts` places a mesh at each running head.
 */
import { MeshBuilder, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";

/** How far the water falls from the head to the tray (m): the head is at 1.9 m, the tray's top at 0.08. */
export const FALL = 1.82;
/** Where the head is from the middle of the stall, along the way a washing player faces (m), and how high over the floor. */
export const HEAD_AHEAD = 0.25, HEAD_HEIGHT = 1.9;
/** Each column's streaks repeat every PERIOD metres down; a streak is STREAK long. */
export const PERIOD = 0.22;
const STREAK = 0.11;
/** How fast the water falls (m/s). */
export const SPEED = 3.2;
/** How many columns, and how wide the spray is at the head and at the tray (m). */
const COLUMNS = 72;
const AT_HEAD = 0.06, AT_TRAY = 0.24;
const WATER: Rgb = [0.86, 0.93, 1.0];

/** A small hash in [0, 1) of an integer, for where each column falls (the same every time). */
function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The spray's arrays, the head at the origin and the water falling down -y. */
export function waterArrays(): MeshArrays {
  const b = new MeshBuilder();
  for (let i = 0; i < COLUMNS; i++) {
    const turn = (i + hash(i) * 0.6) * 2.399963; // the golden angle: columns spread evenly round the head
    const spread = Math.sqrt((i + 0.5) / COLUMNS);
    const r0 = AT_HEAD * spread, r1 = AT_TRAY * spread * (0.8 + 0.4 * hash(i + 999));
    const cx = Math.cos(turn), cz = Math.sin(turn);
    const phase = hash(i + 77) * PERIOD;
    // From a little above the head (so a slide never leaves the head bare for long) to below the tray (hidden under it).
    for (let top = -phase + PERIOD * 0.5; top > -FALL - PERIOD; top -= PERIOD) {
      const y0 = Math.min(0, top), y1 = top - STREAK;
      if (y0 <= y1) continue;
      const at = (y: number): Vec3 => {
        const k = Math.min(1, Math.max(0, -y / FALL));
        const r = r0 + (r1 - r0) * k;
        return [cx * r, y, cz * r];
      };
      b.prism(at(y0), at(y1), 0.0028, 3, WATER, null);
    }
  }
  return b.take();
}

/** How far the spray is slid down at `seconds` (m): in [0, PERIOD). */
export function waterDrop(seconds: number): number {
  const d = (seconds * SPEED) % PERIOD;
  return d < 0 ? d + PERIOD : d;
}
