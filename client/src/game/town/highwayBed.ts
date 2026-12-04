/**
 * The highway's bed as the town sees it: the ground the engine shapes flat for the road, `ROAD_BED_HALF` either side of its centre line
 * (measured across, in x, as the engine measures it). The bed is cut into tiles of `BED_STEP` metres along z, each a convex quad between
 * two chords of the centre line (a chord of 2 m strays 0.5 mm from it). Every surface of the town is cut off these tiles (`Surface`), and
 * the highway's own paving (`highwayGeometry.ts`) is laid on them, so the two share their edges exactly, however the centre line bends.
 */
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { BRIDGE_HALF, spansWithin, type Bridge } from "../../sim/town/bridgeDeck.js";
import { clipLine } from "./surface.js";
import type { TownGround } from "./townTypes.js";

export type P2 = readonly [number, number];

/** The length of a bed tile along z, metres. */
export const BED_STEP = 2;

const TILES = new WeakMap<object, Map<number, readonly P2[]>>();

/** The corners of the bed's tile `i` (from z = i * BED_STEP): left edge at the near z, right edge at the near z, right at the far z, left at the far z. */
export function bedTile(g: TownGround, i: number): readonly P2[] {
  let tiles = TILES.get(g.roadX);
  if (tiles === undefined) {
    tiles = new Map();
    TILES.set(g.roadX, tiles);
  }
  let tile = tiles.get(i);
  if (tile === undefined) {
    const z0 = i * BED_STEP;
    const z1 = z0 + BED_STEP;
    const x0 = g.roadX(z0);
    const x1 = g.roadX(z1);
    tile = [
      [x0 - ROAD_BED_HALF, z0],
      [x0 + ROAD_BED_HALF, z0],
      [x1 + ROAD_BED_HALF, z1],
      [x1 - ROAD_BED_HALF, z1],
    ];
    tiles.set(i, tile);
  }
  return tile;
}

/** The index of the bed tile that z falls in. */
export function bedIndex(z: number): number {
  return Math.floor(z / BED_STEP);
}

/** The length of a deck tile along z, metres: the bed's. */
export const DECK_STEP = BED_STEP;

const DECKS = new WeakMap<Bridge, readonly (readonly P2[])[]>();

/** The tiles of a bridge's deck: from `zA` to `zB` in chords of `DECK_STEP` m (the last shorter), each a convex quad across the deck's whole width (`BRIDGE_HALF`, the bed and its sidewalks). */
function deckOf(b: Bridge): readonly (readonly P2[])[] {
  let tiles = DECKS.get(b);
  if (tiles === undefined) {
    const out: P2[][] = [];
    const n = Math.max(1, Math.ceil((b.zB - b.zA) / DECK_STEP - 1e-9));
    for (let i = 0; i < n; i++) {
      const z0 = b.zA + i * DECK_STEP;
      const z1 = Math.min(b.zB, z0 + DECK_STEP);
      const x0 = b.centreX(z0);
      const x1 = b.centreX(z1);
      out.push([[x0 - BRIDGE_HALF, z0], [x0 + BRIDGE_HALF, z0], [x1 + BRIDGE_HALF, z1], [x1 - BRIDGE_HALF, z1]]);
    }
    tiles = out;
    DECKS.set(b, tiles);
  }
  return tiles;
}

/** The deck tiles of a world's bridges that a polygon spanning z0 to z1 may touch (a metre's slack). None for a world with no bridge, the common answer. */
export function deckTiles(g: TownGround, z0: number, z1: number): readonly (readonly P2[])[] {
  const list = spansWithin(g.seed, z0 - 1, z1 + 1);
  if (list.length === 0) return [];
  const out: (readonly P2[])[] = [];
  for (const b of list) {
    if (z1 < b.zA - 1 || z0 > b.zB + 1) continue;
    const tiles = deckOf(b);
    const lo = Math.max(0, Math.floor((z0 - 1 - b.zA) / DECK_STEP));
    const hi = Math.min(tiles.length - 1, Math.floor((z1 + 1 - b.zA) / DECK_STEP));
    for (let i = lo; i <= hi; i++) out.push(tiles[i] as readonly P2[]);
  }
  return out;
}

/** Whether a polygon between z0 and z1 lies where a bridge's sidewalks may (so the bed's clearance is not enough). */
export function nearDeck(g: TownGround, z0: number, z1: number): boolean {
  const list = spansWithin(g.seed, z0 - 1, z1 + 1);
  for (const b of list) if (z1 >= b.zA - 1 && z0 <= b.zB + 1) return true;
  return false;
}

/**
 * The convex pieces of a convex polygon that lie off every bridge's span: cut at the span's two end lines (z = `zA` and z = `zB`), so the highway's paving ends where the bridge's own begins
 * (`bridgeGeometry.ts`) with neither a gap nor a face drawn twice. The polygon itself, as the only piece, for a world with no bridge or a polygon clear of the span.
 */
export function outsideSpans(seed: number, poly: readonly P2[]): P2[][] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const q of poly) {
    if (q[1] < lo) lo = q[1];
    if (q[1] > hi) hi = q[1];
  }
  const list = spansWithin(seed, lo, hi);
  if (list.length === 0) return [poly as P2[]];
  let pieces: P2[][] = [poly as P2[]];
  for (const b of list) {
    if (hi <= b.zA || lo >= b.zB) continue;
    pieces = pieces.flatMap((p) => {
      const out: P2[][] = [];
      const before = clipLine(p, [0, b.zA], [1, b.zA], false);
      if (before.length >= 3) out.push(before);
      const after = clipLine(p, [0, b.zB], [1, b.zB], true);
      if (after.length >= 3) out.push(after);
      return out;
    });
  }
  return pieces;
}

/** Whether none of the points lies over a bridge's span (its two end lines count as clear). */
export function clearOfSpans(seed: number, pts: readonly P2[]): boolean {
  let lo = Infinity;
  let hi = -Infinity;
  for (const q of pts) {
    if (q[1] < lo) lo = q[1];
    if (q[1] > hi) hi = q[1];
  }
  for (const b of spansWithin(seed, lo, hi)) for (const q of pts) if (q[1] > b.zA && q[1] < b.zB) return false;
  return true;
}
