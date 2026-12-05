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
import { padX, padsOfWindow } from "../../sim/roadside/pad.js";
import { heldWindows } from "../../sim/roadside/lookup.js";
import { stopNumber, windowsEpoch, windowsOf, type StopWindow } from "../../sim/roadside/windows.js";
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
export type PadItem = { readonly kind: "pad" | "sign" | "station"; readonly stop: number; readonly which: number; readonly x: number; readonly z: number; /** The window the stop is in (`stop` is its index in that window's table). */ readonly win: StopWindow };

/** The distance from (x, z) to an item, metres. */
export function distanceToPad(item: PadItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export type PadStream = StreamedPart;

/**
 * A gas station's reaches: built within 1,800 m like the pads, and its near level (the town's builders for the store: about 5,000 vertices) within 900 m, where what the far form leaves out (a vent on the roof, a meter at
 * the wall: at most 1.7 m from its surface) is under two pixels on a 1,080-pixel frame (`stationGeometry.test.ts` computes it). The low tier's frame is 720 pixels and its near level 640 m.
 */
export const STATION_FULL: PartReach = { build: 1800, release: 1920, near: 900 };
export const STATION_LOW: PartReach = { build: 900, release: 1020, near: 640 };

export function createPadStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): PadStream {
  const made = new Map<number, PadItem>();
  const out: PadItem[] = [];
  const stationsOut: PadItem[] = [];
  // The items name their window, which a far window's drop (`sim/roadside/windows.ts`) lets go: when the registry has changed, the items of a window no longer held are forgotten here, so the window, its table and its lots are
  // collected with it (the stream lets go of the meshes of items past its release distance by itself, which a window is let go far beyond).
  let epoch = windowsEpoch();
  const forgetGone = (): void => {
    const now = windowsEpoch();
    if (now === epoch) return;
    epoch = now;
    const held = windowsOf(seed);
    for (const [key, it] of made) if (!held.includes(it.win)) made.delete(key);
  };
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
    // The pull-offs and signs of the table (and the signs ahead of its gas stations), within `reach` of the camera: the list is `out`, refilled. The reach of a sign is its own, and a pad's the pad's: the stream asks with its largest.
    near: (x, z, reach) => {
      forgetGone();
      out.length = 0;
      for (const win of heldWindows(seed)) {
        const t = win.table;
        const pads = padsOfWindow(win);
        // Keyed by the stop's number in the world (`windows.ts`): the home window's are the table's indices, as they were.
        for (const l of pads.layouts) {
          const pad = item(stopNumber(win, l.stop) * 8, () => ({ kind: "pad", stop: l.stop, which: 0, x: padX(t, 15, l.zc), z: l.zc, win }));
          if (distanceToPad(pad, x, z) <= reach) out.push(pad);
          for (let k = 0; k < l.signs.length; k++) {
            const sg = l.signs[k];
            if (sg === undefined) continue;
            const sign = item(stopNumber(win, l.stop) * 8 + 1 + k, () => ({ kind: "sign", stop: l.stop, which: k, x: padX(t, sg.u, sg.z), z: sg.z, win }));
            if (distanceToPad(sign, x, z) <= reach) out.push(sign);
          }
        }
        for (const st of pads.stations) {
          for (let k = 0; k < st.signs.length; k++) {
            const sg = st.signs[k];
            if (sg === undefined) continue;
            const sign = item(stopNumber(win, st.stop) * 8 + 1 + k, () => ({ kind: "sign", stop: st.stop, which: k, x: padX(t, sg.u, sg.z), z: sg.z, win }));
            if (distanceToPad(sign, x, z) <= reach) out.push(sign);
          }
        }
      }
      return out;
    },
    distance: distanceToPad,
    *build(it, lod) {
      if (it.kind === "pad") return yield* padSlices(seed, it.stop, lod, it.win);
      return yield* signSlices(seed, it.stop, it.which, lod, it.win);
    },
    full: PAD_FULL,
    low: PAD_LOW,
  }, low);
  // The gas stations are a part of their own, with their own near reach.
  const stations = createStreamedPart<PadItem>(host, draw, {
    name: "stations",
    items: [],
    near: (x, z, reach) => {
      forgetGone();
      stationsOut.length = 0;
      for (const win of heldWindows(seed)) {
        const t = win.table;
        for (const st of padsOfWindow(win).stations) {
          const station = item(stopNumber(win, st.stop) * 8 + 7, () => ({ kind: "station", stop: st.stop, which: 0, x: padX(t, (t.near[st.stop] as number) + 20, st.zc), z: st.zc, win }));
          if (distanceToPad(station, x, z) <= reach) stationsOut.push(station);
        }
      }
      return stationsOut;
    },
    distance: distanceToPad,
    *build(it, lod) {
      return yield* stationSlices(seed, it.stop, lod, low, it.win);
    },
    full: STATION_FULL,
    low: STATION_LOW,
  }, low);
  const both: PadStream = {
    seen(planes) {
      part.seen(planes);
      stations.seen(planes);
    },
    stats() {
      const a = part.stats();
      const b = stations.stats();
      return { items: a.items + b.items, meshes: a.meshes + b.meshes, vertices: a.vertices + b.vertices, triangles: a.triangles + b.triangles, bytes: a.bytes + b.bytes, pending: a.pending + b.pending, byLod: [a.byLod[0] + b.byLod[0], a.byLod[1] + b.byLod[1]] };
    },
    dispose() {
      part.dispose();
      stations.dispose();
    },
  };
  (globalThis as { __portAshtonPads?: PadStream }).__portAshtonPads = both;
  return both;
}
