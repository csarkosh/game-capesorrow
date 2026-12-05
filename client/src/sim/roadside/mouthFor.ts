/**
 * The drive's mouth for a pad: the table's station moved along the pad by the least of 0, 2, ... 12 m that keeps 6.5 m of every pole of the power line (`powerLine.ts`: 9 m inland of the centre, every 45 m or so, and
 * not the stops' to move). Its own file, importing nothing of the table, so that the walk (which chooses a beach access's way down from the mouth) and `mouth.ts` (which reads the held table) both read it.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { polesIn } from "../town/powerLine.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, GAS_MOUTH_POLE_CLEAR, LOT_INSET } from "./tunables.js";

/** How far the drive's mouth may be moved along the pad to clear a pole, and the clearance it keeps of one, metres. */
export const MOUTH_SHIFT_MOST = 12;
export const MOUTH_POLE_CLEAR = 6.5;
/** The furniture keeps this far clear of the apron's edge along the road, metres. */
export const MOUTH_MARGIN = 2;

/** The drive's mouth for a pad centred on station `zc`: moved along the pad by the least of 0, +-2, ... that keeps `MOUTH_POLE_CLEAR` of every pole of the power line. */
export function mouthFor(seed: number, zc: number): number {
  const poles = polesIn(seed, zc - MOUTH_SHIFT_MOST - MOUTH_POLE_CLEAR - 2, zc + MOUTH_SHIFT_MOST + MOUTH_POLE_CLEAR + 2);
  for (let shift = 0; shift <= MOUTH_SHIFT_MOST; shift += 2) {
    for (const sign of shift === 0 ? [1] : [1, -1]) {
      const m = zc + sign * shift;
      let clear = true;
      for (const p of poles) if (Math.abs(p.z - m) < MOUTH_POLE_CLEAR) clear = false;
      if (clear) return m;
    }
  }
  return zc;
}


/** The least distance between a gas station's two mouths, metres: two aprons at the road with a metre of curb between. */
export const GAS_MOUTHS_APART = 2 * APRON_ROAD_HALF + 2;

/**
 * The drive mouths of a gas station centred on station `zc`, `gap` apart in the table and `length` long: one at each end (the table's, brought in so that its apron lies within the lot's ends), each moved inward by the
 * least of 0, 2, ... `MOUTH_SHIFT_MOST` m that keeps `GAS_MOUTH_POLE_CLEAR` of every pole of the power line (the line is never moved), the two keeping `GAS_MOUTHS_APART` between them. The pair that moves the two least wins.
 * Where no pair is clean, the station has one mouth (the first clean of 0, 2, ... either way from the centre, within the lot, else the centre): one entry and exit. Answers one number or two, the first the one a car going
 * toward +z meets.
 */
export function gasMouths(seed: number, zc: number, gap: number, length: number): readonly number[] {
  const room = length / 2 - LOT_INSET - APRON_LOT_HALF;
  const half = Math.min(gap / 2, room);
  const poles = polesIn(seed, zc - length / 2 - GAS_MOUTH_POLE_CLEAR, zc + length / 2 + GAS_MOUTH_POLE_CLEAR);
  const clear = (m: number): boolean => {
    for (const p of poles) if (Math.abs(p.z - m) < GAS_MOUTH_POLE_CLEAR) return false;
    return true;
  };
  let best = -1;
  let bestA = 0;
  let bestB = 0;
  for (let sa = 0; sa <= MOUTH_SHIFT_MOST; sa += 2) {
    const a = zc - half + sa;
    if (!clear(a)) continue;
    for (let sb = 0; sb <= MOUTH_SHIFT_MOST; sb += 2) {
      const b = zc + half - sb;
      if (b - a < GAS_MOUTHS_APART || !clear(b)) continue;
      if (best < 0 || sa + sb < best) {
        best = sa + sb;
        bestA = a;
        bestB = b;
      }
    }
  }
  if (best >= 0) return [bestA, bestB];
  for (let shift = 0; shift <= MOUTH_SHIFT_MOST; shift += 2) {
    for (const sign of shift === 0 ? [1] : [1, -1]) {
      const m = zc + sign * shift;
      if (Math.abs(m - zc) <= room && clear(m)) return [m];
    }
  }
  return [zc];
}
