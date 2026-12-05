/**
 * The light a gas station throws, as records of the town's lamp list (`lampLight.ts`): a lamp over each lit panel of its canopy (white, as the town's gas stations' are) and a sodium lens on each lamp post, each by the night
 * code its geometry glows by (`padStation.ts`: the same `hoursNightCode` of the same hash and index). Only a station open round the clock has any; a shut or dead one has no lamp and no glow. They are not in the plan: the town's
 * list of 24 is the town's, so a station enters it as the bridge's lamps do (`bridgeLamps.ts`), by the nearest of them to the eye, at most four with the bridge's, and only in the dark; past `LAMP_REACH` of the eye a station
 * is its glow alone (canopy, sign, windows), at no lamp.
 *
 * Made from the station's own record when the eye is first near it, and kept for the world's stations in the list the table has (at most one per record). The list the lookup leaves is the module's own, read before the next call.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { padX } from "../../sim/roadside/frame.js";
import { heldWindows } from "../../sim/roadside/lookup.js";
import { padsOfWindow, type PadStation } from "../../sim/roadside/pad.js";
import { homeWindow, type StopWindow } from "../../sim/roadside/windows.js";
import { STATE_OPEN_ROUND_THE_CLOCK } from "../../sim/roadside/station.js";
import { hoursNightCode, CANOPY_LAMP } from "./fixtures.js";
import { LAMP_REACH, type Lamp } from "./lampLight.js";
import { LAMP_COLOUR, STREET_RANGE } from "./props/lamps.js";
import { CANOPY_LAMP_DROP, LAMP_LENS_HEIGHT } from "./padStation.js";

/** How far from the eye along z a station's lamps may lie and still be asked: the reach, and a station's half length and room. */
const ASK = LAMP_REACH + 60;

/** The lamps of one station: none unless it is open round the clock. */
export function stationLamps(seed: number, st: PadStation, win: StopWindow | null = null): readonly Lamp[] {
  const w = win ?? homeWindow(seed);
  if (w === null || st.state !== STATE_OPEN_ROUND_THE_CLOCK) return [];
  const t = w.table;
  const hash = t.hash[st.stop] as number;
  const out: Lamp[] = [];
  const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const canopyY = ground(padX(t, (st.canopy.u0 + st.canopy.u1) / 2, st.zc), st.zc) + CANOPY_LAMP_DROP;
  st.panels.forEach((p, k) => {
    out.push({ x: padX(t, p.u, p.z), y: canopyY, z: p.z, r: 0.88, g: 0.94, b: 1, range: CANOPY_LAMP.range, strength: CANOPY_LAMP.strength, code: hoursNightCode("always", hash, k), kind: "porch" });
  });
  st.posts.forEach((p, k) => {
    const x = padX(t, p.u, p.z);
    const c = LAMP_COLOUR.sodium;
    out.push({ x, y: ground(x, p.z) + LAMP_LENS_HEIGHT, z: p.z, r: c[0], g: c[1], b: c[2], range: STREET_RANGE, strength: 1, code: hoursNightCode("always", hash, 60 + k), kind: "street" });
  });
  return out;
}

const NEAR: Lamp[] = [];

/** The lamps of the stations of a window, by stop: what the window keeps of them (`StopWindow.drawn`), let go with it. */
function lampsOf(w: StopWindow): Map<number, readonly Lamp[]> {
  let made = w.drawn as Map<number, readonly Lamp[]> | null;
  if (made === null) {
    made = new Map();
    w.drawn = made;
  }
  return made;
}

/** The lamps of the stations of a world whose z is within reach of `ez`: the module's own list (empty at once for the common eye, far from every station), read before the next call. */
export function stationLampsNear(seed: number, ez: number): readonly Lamp[] {
  NEAR.length = 0;
  for (const w of heldWindows(seed)) {
    if (ez < w.zLo - ASK || ez >= w.zHi + ASK) continue;
    for (const st of padsOfWindow(w).stations) {
      if (st.zc < ez - ASK || st.zc > ez + ASK) continue;
      const made = lampsOf(w);
      let lamps = made.get(st.stop);
      if (lamps === undefined) {
        lamps = stationLamps(seed, st, w);
        made.set(st.stop, lamps);
      }
      for (const l of lamps) NEAR.push(l);
    }
  }
  return NEAR;
}
