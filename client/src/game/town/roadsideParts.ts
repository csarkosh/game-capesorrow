/**
 * The highway's roadside furniture (`roadsideGeometry.ts`), streamed by the camera's place as the highway's cells and the bridges are (`streamedPart.ts`): the items are slots of 250 m of the road, named by the camera's z (`slotsNear`)
 * because the road runs on without end, each built as a job of the engine's scheduler when the camera comes within `BUILD_REACH` of it and let go past `RELEASE_REACH`, in the near level within `NEAR_REACH` and the far one beyond.
 * The standing layer, the railroad's material. Nothing is made for a frame that names no new slot: the list `slotsNear` leaves is one the caller owns and reuses, and the slots are kept by key.
 *
 * `__portAshtonRoadside.stats()` in the page's console gives what stands.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { SLOT_LENGTH } from "../../sim/furniture/slots.js";
import { speedUnit } from "../units.js";
import { furnitureSlices } from "./roadsideGeometry.js";
import type { RailDraw } from "./railParts.js";
import { createStreamedPart, type PartReach, type StreamedPart } from "./streamedPart.js";

/** The reaches, metres: built within 700 m of a slot (350 on the low tier), let go past 820 (470), the near level within 250 (125). */
export const FULL_REACH: PartReach = { build: 700, release: 820, near: 250 };
export const LOW_REACH: PartReach = { build: 350, release: 470, near: 125 };

/** A slot of the road: its index, its two ends in z and the centre line's x at each. */
export type Slot = { readonly slot: number; readonly z0: number; readonly z1: number; readonly x0: number; readonly x1: number };

/** The distance from (x, z) to the nearest point of a slot's centre line, metres: z clamped to the slot, the line's x between its ends. */
export function distanceToSlot(s: Slot, x: number, z: number): number {
  const zc = z < s.z0 ? s.z0 : z > s.z1 ? s.z1 : z;
  const xc = s.x0 + ((s.x1 - s.x0) * (zc - s.z0)) / (s.z1 - s.z0);
  const dx = x - xc;
  const dz = z - zc;
  return Math.sqrt(dx * dx + dz * dz);
}

export type RoadsideStream = StreamedPart;

export function createRoadsideStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): RoadsideStream {
  const imperial = speedUnit(typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language])) === "mph";
  const slots = new Map<number, Slot>();
  const out: Slot[] = [];
  const slotOf = (n: number): Slot => {
    let s = slots.get(n);
    if (s === undefined) {
      const z0 = n * SLOT_LENGTH;
      const z1 = z0 + SLOT_LENGTH;
      s = { slot: n, z0, z1, x0: roadCenterX(seed, z0), x1: roadCenterX(seed, z1) };
      slots.set(n, s);
    }
    return s;
  };
  const part = createStreamedPart<Slot>(host, draw, {
    name: "roadside",
    items: [],
    // The slots whose z range meets the camera's, within `reach`: the list is `out`, refilled.
    near: (_x, z, reach) => {
      out.length = 0;
      const lo = Math.floor((z - reach) / SLOT_LENGTH);
      const hi = Math.floor((z + reach) / SLOT_LENGTH);
      for (let n = lo; n <= hi; n++) out.push(slotOf(n));
      return out;
    },
    distance: distanceToSlot,
    *build(s, lod) {
      return yield* furnitureSlices(seed, s.slot, lod, imperial);
    },
    full: FULL_REACH,
    low: LOW_REACH,
  }, low);
  (globalThis as { __portAshtonRoadside?: RoadsideStream }).__portAshtonRoadside = part;
  return part;
}
