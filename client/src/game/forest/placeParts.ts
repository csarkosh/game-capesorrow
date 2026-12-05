/**
 * The forest's places drawn in the running game (the cabins of `sim/forest/cabin.ts`, built by `cabinGeometry.ts`, and the camps of `sim/forest/camp.ts`, built by `campGeometry.ts`), streamed by the camera's place as the highway's pull-offs are (`game/town/padParts.ts`, `streamedPart.ts`): the
 * items are the cabins of the cells round the camera, each built as a job of the engine's scheduler when the camera comes within `build` of it and let go past `release`, the near level within `near` of it and the far one beyond.
 *
 * The items are found from the cell grid (`forestItemsNear`), once a frame it is asked: the cells the reach covers, in a fixed order, each cell's cabin made once and kept in a memo of at most `MEMO_MOST` cells (the oldest
 * dropped; a cell with no cabin is kept as none), so a frame that names no new cell asks the record pool for nothing, and a camera flying across many cells keeps the memo where it is.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { cabinPlan, type CabinPlan } from "../../sim/forest/cabin.js";
import { campPlan, type CampPlan } from "../../sim/forest/camp.js";
import { KIND_CABIN, KIND_CAMP } from "../../sim/forest/kinds.js";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../sim/forest/path.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "../../sim/forest/tunables.js";
import { cabinSlices } from "./cabinGeometry.js";
import { campSlices } from "./campGeometry.js";
import { pathChunks, pathSlices } from "./pathGeometry.js";
import { routeLink, type PathPiece } from "./pathRoute.js";
import type { RailDraw } from "../town/railParts.js";
import { createStreamedPart, type PartReach, type PartStats, type StreamedPart } from "../town/streamedPart.js";

/**
 * The reaches, metres: a cabin is built within 700 m (its far level is boxes: a few hundred vertices), let go past 820, and its near level within 160 m, where a board, a pane and a step are over two pixels on a 1,080-pixel
 * frame. The low tier's are smaller.
 */
export const FOREST_FULL: PartReach = { build: 700, release: 820, near: 160 };
export const FOREST_LOW: PartReach = { build: 450, release: 570, near: 110 };

/** An item of the stream: the place of one cell, a cabin or a camp (a cell holds one, so its key is the cell's and a cabin's and a camp's never meet); the plan of the other kind is null. */
export type ForestItem = {
  readonly key: number;
  readonly seed: number;
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly z: number;
  readonly kind: typeof KIND_CABIN | typeof KIND_CAMP;
  readonly cabin: CabinPlan | null;
  readonly camp: CampPlan | null;
};

/** The distance from (x, z) to the place's centre, metres. */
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

/** The cell's item, made on the first ask and kept (a cell with no cabin or camp is kept as none). */
function memoFor(seed: number, i: number, j: number): ForestItem | null {
  const key = keyOf(i, j);
  const kept = MEMO.get(key);
  if (kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j) return kept.item;
  // A cabin, else a camp, else (a lookout, nothing) none, which the memo keeps as it keeps the rest.
  const cabin = cabinPlan(seed, i, j);
  const camp = cabin === null ? campPlan(seed, i, j) : null;
  const item: ForestItem | null = cabin !== null ? { key, seed, i, j, x: cabin.x, z: cabin.z, kind: KIND_CABIN, cabin, camp: null } : camp !== null ? { key, seed, i, j, x: camp.x, z: camp.z, kind: KIND_CAMP, cabin: null, camp } : null;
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

/** The places (cabins and camps) of every cell whose glade may lie within `reach` of (x, z) and that are within it, in a fixed order (columns, then rows, upward), written into `out`. */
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

/**
 * The foot paths: a second kind of item, one chunk of one piece of one link's route (`pathRoute.ts`, cut into chunks of `PATH_CHUNK` metres by `pathGeometry.ts`), built in the flat layer (one level of detail) within `build` of its middle.
 * A link is routed once, when a chunk of it is first named, and kept in a memo of at most `PATH_MEMO_MOST` links (the oldest dropped), so a camera flying across many cells routes each link once and the memo stays where it is.
 */
export const PATH_FULL: PartReach = { build: 260, release: 320, near: 260 };
export const PATH_LOW: PartReach = { build: 160, release: 220, near: 160 };

/** An item of the path stream: the stations `from` to `to` of piece `piece` of link (i, j, kind). */
export type PathItem = {
  readonly key: number;
  readonly seed: number;
  readonly i: number;
  readonly j: number;
  readonly kind: number;
  readonly piece: number;
  readonly from: number;
  readonly to: number;
  /** The chunk's middle, for the distance. */
  readonly x: number;
  readonly z: number;
  readonly path: PathPiece;
};

/** The distance from (x, z) to the chunk's middle, metres. */
export function distanceToPathItem(item: PathItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export const PATH_MEMO_MOST = 128;
type LinkMemo = { readonly seed: number; readonly i: number; readonly j: number; readonly kind: number; readonly items: readonly PathItem[] };
const PATH_MEMO = new Map<number, LinkMemo>();
const PATH_RING: number[] = [];
let pathHead = 0;

const linkKey = (i: number, j: number, kind: number): number => (i * 8192 + (j + 4096)) * 2 + kind;

/** The link's chunks, routed on the first ask and kept. */
function chunksOf(seed: number, i: number, j: number, kind: number): readonly PathItem[] {
  const key = linkKey(i, j, kind);
  const kept = PATH_MEMO.get(key);
  if (kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j && kept.kind === kind) return kept.items;
  const items: PathItem[] = [];
  const route = routeLink(seed, i, j, kind);
  route.pieces.forEach((path, piece) => {
    const at = pathChunks(path);
    for (let c = 0; c + 1 < at.length; c++) {
      const from = at[c] as number;
      const to = at[c + 1] as number;
      const mid = (from + to) >> 1;
      items.push({ key: key * 4096 + piece * 64 + c, seed, i, j, kind, piece, from, to, x: path.xs[mid] as number, z: path.zs[mid] as number, path });
    }
  });
  if (kept === undefined) {
    if (PATH_RING.length < PATH_MEMO_MOST) PATH_RING.push(key);
    else {
      PATH_MEMO.delete(PATH_RING[pathHead] as number);
      PATH_RING[pathHead] = key;
      pathHead = (pathHead + 1) % PATH_MEMO_MOST;
    }
  }
  PATH_MEMO.set(key, { seed, i, j, kind, items });
  return items;
}

/** The chunks of every link that may lie within `reach` of (x, z) and whose middle is within it, in a fixed order (columns, then rows, upward; east then north), written into `out`. */
export function forestPathItemsNear(seed: number, x: number, z: number, reach: number, out: PathItem[]): void {
  out.length = 0;
  // A link runs from its cell's glade into the next cell east or north: the cells one before the reach's may hold a link that comes into it.
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / FOREST_CELL) - 1);
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / FOREST_CELL);
  const j0 = Math.floor((z - reach) / FOREST_CELL) - 1;
  const j1 = Math.floor((z + reach) / FOREST_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (let kind = LINK_EAST; kind <= LINK_NORTH; kind++) {
        if (!linkIn(seed, i, j, kind)) continue;
        const items = chunksOf(seed, i, j, kind);
        for (let q = 0; q < items.length; q++) {
          const item = items[q] as PathItem;
          if (distanceToPathItem(item, x, z) <= reach) out.push(item);
        }
      }
    }
  }
}

/** How many links the path memo holds now, for a test. */
export function forestPathMemoSize(): number {
  return PATH_MEMO.size;
}

/** The forest's streams, the cabins' and the paths', driven as one. */
export type ForestStream = StreamedPart;

export function createForestStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): ForestStream {
  const out: ForestItem[] = [];
  const cabins = createStreamedPart<ForestItem>(host, draw, {
    name: "forest",
    items: [],
    near: (x, z, reach) => {
      forestItemsNear(seed, x, z, reach, out);
      return out;
    },
    distance: distanceToForestItem,
    *build(it, lod) {
      return it.kind === KIND_CABIN ? yield* cabinSlices(it.cabin as CabinPlan, lod) : yield* campSlices(it.camp as CampPlan, lod);
    },
    full: FOREST_FULL,
    low: FOREST_LOW,
  }, low);
  const near: PathItem[] = [];
  const paths = createStreamedPart<PathItem>(host, draw, {
    name: "forest_path",
    items: [],
    near: (x, z, reach) => {
      forestPathItemsNear(seed, x, z, reach, near);
      return near;
    },
    distance: distanceToPathItem,
    *build(it) {
      return yield* pathSlices(it.seed, it.path, it.from, it.to);
    },
    full: PATH_FULL,
    low: PATH_LOW,
  }, low);
  return {
    seen(planes) {
      cabins.seen(planes);
      paths.seen(planes);
    },
    stats() {
      const a = cabins.stats();
      const b = paths.stats();
      const sum: PartStats = {
        items: a.items + b.items, meshes: a.meshes + b.meshes, vertices: a.vertices + b.vertices, triangles: a.triangles + b.triangles,
        bytes: a.bytes + b.bytes, pending: a.pending + b.pending, byLod: [a.byLod[0] + b.byLod[0], a.byLod[1] + b.byLod[1]],
      };
      return sum;
    },
    dispose() {
      cabins.dispose();
      paths.dispose();
    },
  };
}
