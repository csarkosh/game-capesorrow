/**
 * The coast highway's bridge over a river's mouth, as ground a walker and a car cross: the deck is floor, by the same mechanism as a trestle's
 * (`railDeck.ts`) and the harbour's decks (`decks.ts`), asked for through functions of its own.
 *
 * The deck runs along the highway's centre line (which bends over the span: the engine measures the bed across in x, and so does this) from the span's
 * first end `zA` to its second `zB`, its top the highway's grade line there (exactly the deck height over the span, meeting the approaches with no step).
 * It is the bed's width (`ROAD_BED_HALF`) and a sidewalk of `BRIDGE_SIDEWALK` metres each side, `BRIDGE_HALF` in all, flat across; for `BRIDGE_END` metres
 * before `zA` and after `zB` it is the bed's width alone, at the grade line the engine's own bed stands on, so that a wheel crossing from the approach to the
 * deck meets the same height. The parapets stand at the deck's two sides (`BRIDGE_PARAPET`, the inner face), from `zA` to `zB`.
 *
 * - **`bridgeTopAt(seed, x, z)`** is the top of the deck over a world point, or null.
 * - **`withBridges(base, seed)`** wraps a ground field as `withTrestles` does: the deck's top where it stands higher than the ground, the field's own
 *   answers elsewhere. It is the outermost wrapper of the ground a game is walked and driven on (`sim/car/start.ts`, `walkGround`).
 * - **`constrainBridge(seed, pos, vel, spans, radius)`** holds a hull on the deck inboard of the parapets (a circle of any `radius`, so a car's circles stop at the
 *   rail and its wheels stay on the deck), and one below the deck's level outside the deck's sides. A heightfield cannot hold a walker beneath it: the
 *   field has no height to ask by, and the deck would lift a hull standing under it on to the deck, so a hull below the deck's level is kept out of its footprint
 *   (as the harbour's and the trestle's rails keep it), and the span is no passage under the road.
 * - **`bridgePiers`**: the z of each pier under the deck, from each abutment toward the channel at equal distances of 40 m or less (30 to 40 m where the run is long enough), none within the kept channel.
 *
 * The span source is a parameter (`SpanSource`: the bridges of a world, each with its ends, centre line and grade line as functions), so a test can lay a
 * bridge where the coast has none, straight or bending. The world's is read off the site's estuary record (`site.estuary.bridge`) and the engine's highway.
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { PLAYER_HALF, GROUND_NORMAL_Y } from "@csarkosh/engine/sim/constants";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { HULL_RADIUS } from "./hull.js";
import { siteFor } from "./siteFor.js";

const abs = Math.abs;
const min = Math.min;
const max = Math.max;
const sqrt = Math.sqrt;
const ceil = (v: number): number => -Math.floor(-v);

/** The sidewalk each side of the bed, metres, and the deck's half width over the span. */
export const BRIDGE_SIDEWALK = 1.5;
export const BRIDGE_HALF = ROAD_BED_HALF + BRIDGE_SIDEWALK;
/** The parapets' inner faces, measured across in x from the centre line: the deck's edge less a post's width. */
export const BRIDGE_PARAPET = BRIDGE_HALF - 0.15;
/** The bed's width continues this far past each end of the span, metres. */
export const BRIDGE_END = 8;
/** A hull whose feet are this near the deck's top or higher is on it, metres. */
export const BRIDGE_STAND = 0.5;
/** The slab's thickness under the grade line, metres (the deck's underside). */
export const BRIDGE_SLAB = 1.0;
/** A pier's half length along the road and its half width across it, metres. */
export const PIER_ALONG = 1.2;
export const PIER_ACROSS = 4.5;
/** The longest and shortest wanted distance between piers, metres, and the room a pier keeps from the kept channel, metres. */
export const PIER_MAX = 40;
export const PIER_MIN = 30;
export const PIER_ROOM = 2;

/** One bridge: where its deck runs and the highway it carries. All in the world's coordinates. */
export type Bridge = {
  /** The span's ends along z (`zA` < `zB`). */
  readonly zA: number;
  readonly zB: number;
  /** The highway's centre line's x at a z, and the grade line's height there. */
  centreX(z: number): number;
  gradeAt(z: number): number;
  /** The z of the channel's axis, and the half width of the channel kept clear under the span. */
  readonly axisZ: number;
  readonly channelHalf: number;
};

/** The bridges a world has (none, or the cove's river's), as the deck's ground and its drawing read them. */
export type SpanSource = (seed: number) => readonly Bridge[];

const NONE: readonly Bridge[] = [];
const WORLD = new Map<number, readonly Bridge[]>();

/** The bridges of a world seed: the site's estuary record, on the engine's highway. Made once. */
export const worldSpans: SpanSource = (seed) => {
  let made = WORLD.get(seed);
  if (made === undefined) {
    const site = siteFor(seed);
    const e = site.estuary;
    made = e === undefined ? NONE : [{
      zA: site.anchor.z + e.bridge.zA,
      zB: site.anchor.z + e.bridge.zB,
      centreX: (z) => roadCenterX(seed, z),
      gradeAt: (z) => roadGradeAt(seed, z).h,
      axisZ: site.anchor.z + e.axisZ,
      channelHalf: e.channel.half,
    }];
    WORLD.set(seed, made);
  }
  return made;
};

/** The top of the deck over (x, z), or null where none stands. */
export function bridgeTopAt(seed: number, x: number, z: number, spans: SpanSource = worldSpans): number | null {
  const list = spans(seed);
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as Bridge;
    if (z < b.zA - BRIDGE_END || z > b.zB + BRIDGE_END) continue;
    const half = z >= b.zA && z <= b.zB ? BRIDGE_HALF : ROAD_BED_HALF;
    if (abs(x - b.centreX(z)) > half) continue;
    return b.gradeAt(z);
  }
  return null;
}

/** Whether (x, z) is over the span itself (`zA` to `zB`) within the deck's width: what is a deck and not the approach's bed. */
export function onSpan(seed: number, x: number, z: number, spans: SpanSource = worldSpans): boolean {
  const list = spans(seed);
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as Bridge;
    if (z < b.zA || z > b.zB) continue;
    if (abs(x - b.centreX(z)) <= BRIDGE_HALF) return true;
  }
  return false;
}

/** The ground field with the bridges' decks laid over it. */
export function withBridges(base: GroundField, seed: number, spans: SpanSource = worldSpans): GroundField {
  return {
    heightAt(x, z) {
      const h = base.heightAt(x, z);
      const top = bridgeTopAt(seed, x, z, spans);
      return top !== null && top > h ? top : h;
    },
    normalAt(x, z, out) {
      const top = bridgeTopAt(seed, x, z, spans);
      if (top !== null && top > base.heightAt(x, z)) {
        out.x = 0;
        out.y = 1;
        out.z = 0;
      } else base.normalAt(x, z, out);
    },
    standNormalY(x, z) {
      const top = bridgeTopAt(seed, x, z, spans);
      if (top !== null && top > base.heightAt(x, z)) return GROUND_NORMAL_Y;
      return base.standNormalY?.(x, z) ?? GROUND_NORMAL_Y;
    },
    above(x, y, z) {
      const top = bridgeTopAt(seed, x, z, spans);
      if (top !== null && !(y - top > 0)) return false;
      if (base.above !== undefined) return base.above(x, y, z);
      return y - base.heightAt(x, z) > 0;
    },
  };
}

type Point = { x: number; y: number; z: number };

/**
 * Holds a hull to the side of the parapets it belongs on. Returns whether it moved the hull. `radius` is the hull's: the walker's by default.
 * The distances are taken across in x, as the deck's width is, and a push along x puts the hull a `radius` from the rail's line however the road bends.
 */
export function constrainBridge(seed: number, pos: Point, vel: Point, spans: SpanSource = worldSpans, radius: number = HULL_RADIUS): boolean {
  const list = spans(seed);
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as Bridge;
    if (pos.z < b.zA || pos.z > b.zB) continue;
    const centre = b.centreX(pos.z);
    const off = pos.x - centre;
    const a = off < 0 ? -off : off;
    // The road's slope across z and so the cosine between a step in x and the distance from the rail's line: c = 1 / sqrt(1 + m * m).
    const m = b.centreX(pos.z + 0.5) - b.centreX(pos.z - 0.5);
    const c = 1 / sqrt(1 + m * m);
    const sign = off < 0 ? -1 : 1;
    // The rail's two sides: a hull's centre stands `radius` from its line, inboard of the parapet or outside the deck's side (where the ground beside a deck on the land may stand as high as the deck).
    const inner = BRIDGE_PARAPET - radius / c;
    const outer = BRIDGE_HALF + radius / c;
    if (a >= outer) continue;
    // On the deck, a hull is held to the nearer side; below the deck's level the deck's field would lift it on to the deck, so it is held outside.
    const onDeck = pos.y - PLAYER_HALF.y >= b.gradeAt(pos.z) - BRIDGE_STAND;
    let inside = false;
    if (onDeck) {
      if (a <= inner) continue;
      inside = a - inner <= outer - a;
    }
    pos.x = centre + sign * (inside ? inner : outer);
    // The rail's normal pointing out, on the hull's side: (c, -m c) for +x. A hull held inboard loses what goes outward; one held outside loses what goes inward.
    const nx = sign * c;
    const nz = -sign * m * c;
    const dot = vel.x * nx + vel.z * nz;
    if (inside ? dot > 0 : dot < 0) {
      vel.x -= dot * nx;
      vel.z -= dot * nz;
    }
    return true;
  }
  return false;
}

/** A pier: where it stands (the z of its middle), and its middle's x on the centre line there. */
export type Pier = { readonly z: number; readonly x: number };

/**
 * The piers under a bridge: from each end toward the channel, every `PIER_MAX` metres or less (the same distance between them), the last of each side
 * `PIER_ROOM` metres outside the kept channel (it is never nearer than the channel's edge and the pier's half length).
 */
export function bridgePiers(b: Bridge): readonly Pier[] {
  const out: Pier[] = [];
  const reach = b.channelHalf + PIER_ROOM + PIER_ALONG;
  const sides: readonly (readonly [number, number])[] = [[b.zA, b.axisZ - reach], [b.zB, b.axisZ + reach]];
  for (const [from, to] of sides) {
    const length = abs(to - from);
    if (!(length > 1)) continue;
    const n = max(1, ceil(length / PIER_MAX));
    for (let k = 1; k <= n; k++) {
      const z = from + ((to - from) * k) / n;
      out.push({ z, x: b.centreX(z) });
    }
  }
  return out.sort((p, q) => p.z - q.z);
}

/** Where (x, z) is relative to a bridge's piers' footprints: the least distance to any of them (zero inside), for the tests and the drawing. Not used by a step. */
export function pierDistance(b: Bridge, x: number, z: number): number {
  let best = Infinity;
  for (const p of bridgePiers(b)) {
    const m = b.centreX(p.z + 0.5) - b.centreX(p.z - 0.5);
    const len = sqrt(1 + m * m);
    // The pier's own frame: across (nx, nz) = (1, -m) / len, along (m, 1) / len.
    const dx = x - p.x;
    const dz = z - p.z;
    const across = (dx - m * dz) / len;
    const along = (m * dx + dz) / len;
    const ex = max(0, abs(across) - PIER_ACROSS);
    const ez = max(0, abs(along) - PIER_ALONG);
    best = min(best, sqrt(ex * ex + ez * ez));
  }
  return best;
}
