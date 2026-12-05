/**
 * The drive's mouth for a pad: the table's station moved along the pad by the least of 0, 2, ... 12 m that keeps 6.5 m of every pole of the power line (`powerLine.ts`: 9 m inland of the centre, every 45 m or so, and
 * not the stops' to move). Its own file, importing nothing of the table, so that the walk (which chooses a beach access's way down from the mouth) and `mouth.ts` (which reads the held table) both read it.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { polesIn } from "../town/powerLine.js";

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

