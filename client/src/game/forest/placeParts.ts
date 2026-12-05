/**
 * The forest's places drawn in the running game (the cabins of `sim/forest/cabin.ts`, built by `cabinGeometry.ts`), streamed by the camera's place as the highway's pull-offs are (`game/town/padParts.ts`, `streamedPart.ts`): the
 * items are the cabins of the cells round the camera, each built as a job of the engine's scheduler when the camera comes within `build` of it and let go past `release`, the near level within `near` of it and the far one beyond.
 *
 * The items are found from the cell grid (`forestItemsNear`), once a frame it is asked: the cells the reach covers, in a fixed order, each cell's cabin made once and kept in a memo of at most `MEMO_MOST` cells (the oldest
 * dropped; a cell with no cabin is kept as none), so a frame that names no new cell asks the record pool for nothing, and a camera flying across many cells keeps the memo where it is.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { cabinPlan, type CabinPlan } from "../../sim/forest/cabin.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "../../sim/forest/tunables.js";
import { cabinSlices } from "./cabinGeometry.js";
import type { RailDraw } from "../town/railParts.js";
import { createStreamedPart, type PartReach, type StreamedPart } from "../town/streamedPart.js";

/**
 * The reaches, metres: a cabin is built within 700 m (its far level is boxes: a few hundred vertices), let go past 820, and its near level within 160 m, where a board, a pane and a step are over two pixels on a 1,080-pixel
 * frame. The low tier's are smaller.
 */
export const FOREST_FULL: PartReach = { build: 700, release: 820, near: 160 };
export const FOREST_LOW: PartReach = { build: 450, release: 570, near: 110 };

/** An item of the stream: the cabin of one cell. */
export type ForestItem = { readonly key: number; readonly seed: number; readonly i: number; readonly j: number; readonly x: number; readonly z: number; readonly plan: CabinPlan };

/** The distance from (x, z) to the cabin's centre, metres. */
export function distanceToForestItem(item: ForestItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

type Memo = { readonly seed: number; readonly i: number; readonly j: number; readonly item: ForestItem | null };

/** The most cells the memo holds. */
export const MEMO_MOST = 256;
const MEMO = new Map<number, Memo>();
/** The keys held, oldest first from `head`. */
const RING: number[] = [];
let head = 0;

const keyOf = (i: number, j: number): number => i * 8192 + (j + 4096);

/** The cell's item, made on the first ask and kept. */
function memoFor(seed: number, i: number, j: number): ForestItem | null {
  const key = keyOf(i, j);
  const kept = MEMO.get(key);
  if (kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j) return kept.item;
  const plan = cabinPlan(seed, i, j);
  const item: ForestItem | null = plan === null ? null : { key, seed, i, j, x: plan.x, z: plan.z, plan };
  if (kept === undefined) {
    if (RING.length < MEMO_MOST) RING.push(key);
    else {
      MEMO.delete(RING[head] as number);
      RING[head] = key;
      head = (head + 1) % MEMO_MOST;
    }
  }
  MEMO.set(key, { seed, i, j, item });
  return item;
}

/** The cabins of every cell whose glade may lie within `reach` of (x, z) and that are within it, in a fixed order (columns, then rows, upward), written into `out`. */
export function forestItemsNear(seed: number, x: number, z: number, reach: number, out: ForestItem[]): void {
  out.length = 0;
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / FOREST_CELL));
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / FOREST_CELL);
  const j0 = Math.floor((z - reach) / FOREST_CELL);
  const j1 = Math.floor((z + reach) / FOREST_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const item = memoFor(seed, i, j);
      if (item !== null && distanceToForestItem(item, x, z) <= reach) out.push(item);
    }
  }
}

/** How many cells the memo holds now, for a test. */
export function forestMemoSize(): number {
  return MEMO.size;
}

export type ForestStream = StreamedPart;

export function createForestStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): ForestStream {
  const out: ForestItem[] = [];
  return createStreamedPart<ForestItem>(host, draw, {
    name: "forest",
    items: [],
    near: (x, z, reach) => {
      forestItemsNear(seed, x, z, reach, out);
      return out;
    },
    distance: distanceToForestItem,
    *build(it, lod) {
      return yield* cabinSlices(it.plan, lod);
    },
    full: FOREST_FULL,
    low: FOREST_LOW,
  }, low);
}
