/**
 * The highway's pull-offs (`padGeometry.ts`), streamed by the camera's place as the highway's cells and the bridges are (`streamedPart.ts`): the items are the pull-offs of the world's table (the stops that are pull-offs, and
 * a sign ahead of each, an item of its own so that a sign 400 m before a pad is built when the camera is near the sign and not only the pad), each built as a job of the engine's scheduler when the camera comes within
 * `FULL_REACH.build` of it and let go past `release`, the near level within `near` of it and the far one beyond. The flat layer (the gravel) and the standing one (the rail, the bench, the bin, the table, the signs), the
 * railroad's materials.
 *
 * The items (one reach for all: a sign is a few dozen vertices) are found from the table this thread holds, each frame it is asked (`near`): a list the stream owns and reuses, the items made once and kept by stop and by sign, so nothing is made for a frame that names no new
 * stop. Where the thread holds no table there are none. A gas station is one item (`padStation.ts`: its lot, store, canopy, pumps, sign and lamps) with its signs ahead as items of their own.
 *
 * `__portAshtonPads.stats()` in the page's console gives what stands.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { padX, padsOf } from "../../sim/roadside/pad.js";
import { heldTable } from "../../sim/roadside/lookup.js";
import { padSlices, signSlices } from "./padGeometry.js";
import { stationSlices } from "./padStation.js";
import type { RailDraw } from "./railParts.js";
import { createStreamedPart, type PartReach, type StreamedPart } from "./streamedPart.js";

/**
 * The reaches, metres. An item is built within 1,800 m of it in the near and far levels (the far one is the gravel and a beam to each run of rail: about 150 vertices, a speck at 1,800 m), let go past 1,920 m, and the near
 * level within 380 m, where its parts (the posts, the bench, the bin, a sign's pictogram) are over two pixels on a 1,080-pixel frame at the game's field of view (`padStream.test.ts` computes it). The low tier's are half.
 */
export const PAD_FULL: PartReach = { build: 1800, release: 1920, near: 380 };
export const PAD_LOW: PartReach = { build: 900, release: 1020, near: 250 };

/** An item of the stream: a pull-off, or one of its signs. */
export type PadItem = { readonly kind: "pad" | "sign" | "station"; readonly stop: number; readonly which: number; readonly x: number; readonly z: number };

/** The distance from (x, z) to an item, metres. */
export function distanceToPad(item: PadItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export type PadStream = StreamedPart;

export function createPadStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): PadStream {
  const made = new Map<number, PadItem>();
  const out: PadItem[] = [];
  const item = (key: number, make: () => PadItem): PadItem => {
    let it = made.get(key);
    if (it === undefined) {
      it = make();
      made.set(key, it);
    }
    return it;
  };
  const part = createStreamedPart<PadItem>(host, draw, {
    name: "pads",
    items: [],
    // The pull-offs and signs of the table, within `reach` of the camera: the list is `out`, refilled. The reach of a sign is its own, and a pad's the pad's: the stream asks with its largest.
    near: (x, z, reach) => {
      out.length = 0;
      const t = heldTable(seed);
      if (t === null) return out;
      const pads = padsOf(seed);
      for (const l of pads.layouts) {
        const pad = item(l.stop * 8, () => ({ kind: "pad", stop: l.stop, which: 0, x: padX(t, 15, l.zc), z: l.zc }));
        if (distanceToPad(pad, x, z) <= reach) out.push(pad);
        for (let k = 0; k < l.signs.length; k++) {
          const sg = l.signs[k];
          if (sg === undefined) continue;
          const sign = item(l.stop * 8 + 1 + k, () => ({ kind: "sign", stop: l.stop, which: k, x: padX(t, sg.u, sg.z), z: sg.z }));
          if (distanceToPad(sign, x, z) <= reach) out.push(sign);
        }
      }
      for (const st of pads.stations) {
        const station = item(st.stop * 8 + 7, () => ({ kind: "station", stop: st.stop, which: 0, x: padX(t, (t.near[st.stop] as number) + 20, st.zc), z: st.zc }));
        if (distanceToPad(station, x, z) <= reach) out.push(station);
        for (let k = 0; k < st.signs.length; k++) {
          const sg = st.signs[k];
          if (sg === undefined) continue;
          const sign = item(st.stop * 8 + 1 + k, () => ({ kind: "sign", stop: st.stop, which: k, x: padX(t, sg.u, sg.z), z: sg.z }));
          if (distanceToPad(sign, x, z) <= reach) out.push(sign);
        }
      }
      return out;
    },
    distance: distanceToPad,
    *build(it, lod) {
      if (it.kind === "pad") return yield* padSlices(seed, it.stop, lod);
      if (it.kind === "station") return yield* stationSlices(seed, it.stop, lod, low);
      return yield* signSlices(seed, it.stop, it.which, lod);
    },
    full: PAD_FULL,
    low: PAD_LOW,
  }, low);
  (globalThis as { __portAshtonPads?: PadStream }).__portAshtonPads = part;
  return part;
}
