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
 * - **`bridgePiers`**: the piers under the deck: the bascule's two, 22 m each side of the channel's axis, and the plain spans' at equal distances of 36 m or less from each toward its abutment (the drawing only: no step reads them).
 * - **`pylonBoxes`, `constrainPylons`**: the four Art Deco pylons at the span's ends, just outside the deck, held out as boxes for a walker and a car alike (`BRIDGE_PARAPET` and the deck are untouched).
 *
 * The span source is a parameter (`SpanSource`: the bridges of a world, each with its ends, centre line and grade line as functions), so a test can lay a
 * bridge where the coast has none, straight or bending. The world's (`worldSpans`) has a bridge at every valley of the coast, the highway running on without end: the town's, valley 0's, is read off the
 * site's estuary record (`site.estuary.bridge`, with its road inland's mouth) and the engine's highway, and every other is the engine's own span (`bridgeSpanFor`) on the same highway, with the
 * deck the grade line gives it. They are found by arithmetic on z (`spanAt`: the valley whose cell holds it, one division and a rounding; its bridge made once and kept in a map by seed and valley), and a window of
 * z last found clear of every span answers a sample away from one by two comparisons, with no object made (`CLEAR`, a typed register). A hand-laid source is a function of the seed that lists its bridges.
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { PLAYER_HALF, GROUND_NORMAL_Y } from "@csarkosh/engine/sim/constants";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { bridgeSpanFor, estuaryProfileAt, inlandRoadValley, roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { HULL_RADIUS } from "./hull.js";
import { mouthOf, valleyCrossOf, valleyMouthOf, type Mouth } from "./bridgeMouth.js";
import { joinOf, joinTopAt, type Join } from "./roadJoin.js";
import { regs, type R3 } from "./regs.js";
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
export const PIER_ALONG = 1.1;
export const PIER_ACROSS = 4.1;
/** The longest wanted distance between piers, metres. */
export const PIER_MAX = 36;
/** The bascule: its piers stand this far each side of the channel's axis (the leaves meet at the axis), and it is drawn only where each side has this much span left to the abutments, metres. */
export const BASCULE_HALF = 22;
export const BASCULE_ROOM = 20;
/** The pylons: each stands this far from the centre line (just outside the parapet's footing), `PYLON_IN` from the end of the span along it, a square of this half side, metres. */
export const PYLON_OFF = BRIDGE_HALF + 1.6;
export const PYLON_IN = 1.4;
export const PYLON_HALF = 1.3;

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
  /** Where the road inland leaves the highway, at the end of the span the road's side of the deck is open for (`bridgeMouth.ts`): none for a bridge laid by hand. */
  readonly mouth?: Mouth;
  /** The stretch of z beside the span's end where the road inland crosses the highway's roadside, [low, high] with its margin (`valleyCrossOf`): the guardrail, its posts and the poles keep out of it. Valleys other than the town's. */
  readonly cross?: readonly [number, number];
  /** The road inland's deck where it leaves the highway (`roadJoin.ts`): its bed as ground at the engine's grade line over the bank beside the bridge's end. Valleys other than the town's. */
  readonly join?: Join;
  /** Set on the town's bridge (valley 0's): the drawing sweeps it as it always did. */
  readonly town?: true;
};

/**
 * Where the bridges of a world are asked for. A source is a function of the seed that lists the bridges it holds (a test lays one by hand: `() => [bridge]`), and may also
 * answer by z: `at`, the bridge a z is over (its span and `BRIDGE_END` each side), and `within`, those that meet a range of z. The world's source (`worldSpans`) answers by z for
 * every valley of the coast, the highway running on without end; the list it returns is the town's bridge alone (valley 0's).
 */
export interface SpanSource {
  (seed: number): readonly Bridge[];
  readonly at?: (seed: number, z: number) => Bridge | null;
  readonly within?: (seed: number, z0: number, z1: number) => readonly Bridge[];
}

const NONE: readonly Bridge[] = [];
/** The bridges made, by seed and valley (a key is `seed * 256 + k`): looked up by key, never walked. A valley with no span (a coast with no valleys) is null. */
const BRIDGES = new Map<number, Bridge | null>();
/** The open interval of z last found clear of every span, with its seed: seed, low, high. A z inside it has no bridge, by two comparisons. */
const CLEAR = regs<R3>(3);
CLEAR[0] = NaN;

/** The town's bridge, valley 0's, from the site's estuary record on the engine's highway: its road inland's mouth and the axis the town's plan keeps. Undefined where the site has no estuary. */
function townBridge(seed: number): Bridge | undefined {
  const site = siteFor(seed);
  const e = site.estuary;
  if (e === undefined) return undefined;
  const zA = site.anchor.z + e.bridge.zA;
  const zB = site.anchor.z + e.bridge.zB;
  const centreX = (z: number): number => roadCenterX(seed, z);
  const mouth = mouthOf(seed, zA, zB, centreX);
  return { zA, zB, centreX, gradeAt: (z) => roadGradeAt(seed, z).h, axisZ: site.anchor.z + e.axisZ, channelHalf: e.channel.half, ...(mouth === undefined ? {} : { mouth }), town: true };
}

/** The bridge over valley `k` of a world: the engine's span on its highway, with the deck the grade line gives it. Valley 0's is the town's (`townBridge`). */
function makeBridge(seed: number, k: number): Bridge | null {
  const s = bridgeSpanFor(seed, k);
  if (s === null) return null;
  if (k === 0) {
    const town = townBridge(seed);
    if (town !== undefined) return town;
  }
  const centreX = (z: number): number => roadCenterX(seed, z);
  const middle = (s.zA + s.zB) / 2;
  // The channel's axis where the highway crosses it: the estuary's record at the span's middle, or the span's middle where it names none inside the span.
  const e = estuaryProfileAt(seed, k, roadCenterX(seed, middle));
  const axisZ = e !== null && e.axisZ > s.zA && e.axisZ < s.zB ? e.axisZ : middle;
  // The road inland of this valley leaves the highway at one end of the span (the engine's), and the deck's side toward it is open there: the car turns off the highway on to it and back (`bridgeMouth.ts`).
  const mouth = k === 0 ? undefined : valleyMouthOf(seed, k, s.zA, s.zB, centreX);
  const cross = k === 0 ? undefined : valleyCrossOf(seed, k);
  const join = k === 0 ? undefined : joinOf(seed, k);
  return { zA: s.zA, zB: s.zB, centreX, gradeAt: (z) => roadGradeAt(seed, z).h, axisZ, channelHalf: s.channelHalf, ...(mouth === undefined ? {} : { mouth }), ...(cross === undefined ? {} : { cross }), ...(join === undefined ? {} : { join }) };
}

/** The bridge over valley `k` of a world seed: made on first asking and kept; null on a coast with no valleys. */
export function bridgeOfValley(seed: number, k: number): Bridge | null {
  const key = seed * 256 + k;
  let made = BRIDGES.get(key);
  if (made === undefined) {
    made = makeBridge(seed, k);
    BRIDGES.set(key, made);
  }
  return made;
}

/** Remembers that no span of `seed` lies between `lo` and `hi`. */
function keepClear(seed: number, lo: number, hi: number): void {
  CLEAR[0] = seed;
  CLEAR[1] = lo;
  CLEAR[2] = hi;
}

/** The bridge a z is over, found by the valley whose cell holds it (the engine's: one division and a rounding), and the window it learns of the stretch between two spans. */
function findSpan(seed: number, z: number): Bridge | null {
  const k = inlandRoadValley(seed, z);
  const b = bridgeOfValley(seed, k);
  if (b === null) {
    keepClear(seed, -Infinity, Infinity);
    return null;
  }
  if (z < b.zA - BRIDGE_END) {
    const before = bridgeOfValley(seed, k - 1) as Bridge;
    if (z <= before.zB + BRIDGE_END) return before;
    keepClear(seed, before.zB + BRIDGE_END, b.zA - BRIDGE_END);
    return null;
  }
  if (z > b.zB + BRIDGE_END) {
    const after = bridgeOfValley(seed, k + 1) as Bridge;
    if (z >= after.zA - BRIDGE_END) return after;
    keepClear(seed, b.zB + BRIDGE_END, after.zA - BRIDGE_END);
    return null;
  }
  return b;
}

/** The bridge of a world a z is over (the span and `BRIDGE_END` each side), or null: a comparison or two away from every span, nothing made. */
export function spanAt(seed: number, z: number): Bridge | null {
  if (seed === CLEAR[0] && z > (CLEAR[1] as number) && z < (CLEAR[2] as number)) return null;
  return findSpan(seed, z);
}

/** The bridges of a world whose span (with `BRIDGE_END` each side) meets [z0, z1], in order of z. A narrow range: it reads the valleys that the range's ends are nearest, and the one between. */
export function spansWithin(seed: number, z0: number, z1: number): readonly Bridge[] {
  // The open road, the common answer: the stretch between two spans that z0 is in (learnt by asking) holds z1 too.
  if (!(seed === CLEAR[0] && z0 > (CLEAR[1] as number) && z0 < (CLEAR[2] as number))) spanAt(seed, z0);
  if (seed === CLEAR[0] && z0 > (CLEAR[1] as number) && z1 < (CLEAR[2] as number)) return NONE;
  const lo = inlandRoadValley(seed, z0) - 1;
  const hi = inlandRoadValley(seed, z1) + 1;
  let out: Bridge[] | null = null;
  for (let k = lo; k <= hi; k++) {
    const b = bridgeOfValley(seed, k);
    if (b === null || b.zB + BRIDGE_END < z0 || b.zA - BRIDGE_END > z1) continue;
    if (out === null) out = [];
    out.push(b);
  }
  return out === null ? NONE : out;
}

/** The town's bridge as a list (valley 0's), empty where the coast has none. */
function townList(seed: number): readonly Bridge[] {
  const b = bridgeOfValley(seed, 0);
  return b === null ? NONE : [b];
}

/**
 * The bridges of a world. Called with a seed it lists the town's alone (valley 0's); asked by z (`at`, `within`) it knows every valley, and finds each by arithmetic, so a car that drives the highway
 * for as long as it likes meets a deck at every river.
 */
export const worldSpans: SpanSource = Object.assign((seed: number): readonly Bridge[] => townList(seed), { at: spanAt, within: spansWithin });

/** What a bridge holds over (x, z), the deck's top, or null: the bed's width and 8 m beyond each end, the span's whole width between. */
function topOn(b: Bridge, x: number, z: number): number | null {
  if (z < b.zA - BRIDGE_END || z > b.zB + BRIDGE_END) return null;
  const half = z >= b.zA && z <= b.zB ? BRIDGE_HALF : ROAD_BED_HALF;
  // The deck's own width is the deck's (the grade line the approach stands on); the road inland's bed beside it, from the road's start on, is the join's (`roadJoin.ts`).
  if (abs(x - b.centreX(z)) <= half) return b.gradeAt(z);
  const j = b.join;
  if (j === undefined) return null;
  const t = joinTopAt(j, x, z);
  return t > -Infinity ? t : null;
}

/** The top of the deck over (x, z), or null where none stands. */
export function bridgeTopAt(seed: number, x: number, z: number, spans: SpanSource = worldSpans): number | null {
  const at = spans.at;
  if (at !== undefined) {
    const b = at(seed, z);
    return b === null ? null : topOn(b, x, z);
  }
  const list = spans(seed);
  for (let i = 0; i < list.length; i++) {
    const top = topOn(list[i] as Bridge, x, z);
    if (top !== null) return top;
  }
  return null;
}

/** Whether (x, z) is over the span itself (`zA` to `zB`) within the deck's width: what is a deck and not the approach's bed. */
export function onSpan(seed: number, x: number, z: number, spans: SpanSource = worldSpans): boolean {
  const at = spans.at;
  if (at !== undefined) {
    const b = at(seed, z);
    return b !== null && z >= b.zA && z <= b.zB && abs(x - b.centreX(z)) <= BRIDGE_HALF;
  }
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
  const at = spans.at;
  if (at !== undefined) {
    const b = at(seed, pos.z);
    return b !== null && holdOn(b, pos, vel, radius);
  }
  const list = spans(seed);
  for (let i = 0; i < list.length; i++) if (holdOn(list[i] as Bridge, pos, vel, radius)) return true;
  return false;
}

/** The rails of one bridge: holds a hull to the side of them it belongs on. Returns whether it moved the hull. */
function holdOn(b: Bridge, pos: Point, vel: Point, radius: number): boolean {
  if (pos.z < b.zA || pos.z > b.zB) return false;
  const centre = b.centreX(pos.z);
  const off = pos.x - centre;
  const a = off < 0 ? -off : off;
  // The road's slope across z and so the cosine between a step in x and the distance from the rail's line: c = 1 / sqrt(1 + m * m).
  const m = b.centreX(pos.z + 0.5) - b.centreX(pos.z - 0.5);
  const c = 1 / sqrt(1 + m * m);
  const sign = off < 0 ? -1 : 1;
  // The road inland's side of the deck is open where the road meets the highway: no rail, and no rule that keeps a hull below the deck's level out of its footprint.
  if (sign > 0 && inMouth(b, pos.z)) return false;
  // The rail's two sides: a hull's centre stands `radius` from its line, inboard of the parapet or outside the deck's side (where the ground beside a deck on the land may stand as high as the deck).
  const inner = BRIDGE_PARAPET - radius / c;
  const outer = BRIDGE_HALF + radius / c;
  if (a >= outer) return false;
  // On the deck, a hull is held to the nearer side; below the deck's level the deck's field would lift it on to the deck, so it is held outside.
  const onDeck = pos.y - PLAYER_HALF.y >= b.gradeAt(pos.z) - BRIDGE_STAND;
  let inside = false;
  if (onDeck) {
    if (a <= inner) return false;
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

/** The bascule's piers' z, or null where the bridge has no room for one each side of the channel's axis. */
export function bascule(b: Bridge): { readonly lo: number; readonly hi: number } | null {
  const lo = b.axisZ - BASCULE_HALF;
  const hi = b.axisZ + BASCULE_HALF;
  return lo - b.zA >= BASCULE_ROOM && b.zB - hi >= BASCULE_ROOM ? { lo, hi } : null;
}

/** A pier: where it stands (the z of its middle), its middle's x on the centre line there, and whether it is one of the bascule's two. */
export type Pier = { readonly z: number; readonly x: number; readonly bascule: boolean };

/**
 * The piers under a bridge, in order of z: the bascule's two, `BASCULE_HALF` each side of the channel's axis, and from each of them toward the abutment the plain spans' piers at equal distances of `PIER_MAX` or less
 * (the abutments are not piers). Where there is no room for a bascule, equal spans from abutment to abutment.
 */
export function bridgePiers(b: Bridge): readonly Pier[] {
  const out: Pier[] = [];
  const bs = bascule(b);
  const runs: readonly (readonly [number, number])[] = bs === null ? [[b.zA, b.zB]] : [[bs.lo, b.zA], [bs.hi, b.zB]];
  for (const [from, to] of runs) {
    const length = abs(to - from);
    if (!(length > 1)) continue;
    const n = max(1, ceil(length / PIER_MAX));
    // `from` is itself a pier when it is a bascule's; a run with no bascule starts at an abutment, and so its first pier is the first step.
    for (let k = bs === null ? 1 : 0; k < n; k++) {
      const z = from + ((to - from) * k) / n;
      out.push({ z, x: b.centreX(z), bascule: bs !== null && k === 0 });
    }
  }
  return out.sort((p, q) => p.z - q.z);
}

/** A pylon's box: its middle in the world, its half side, and its index (the span's first end's west and east, then the second's). */
export type PylonBox = { readonly x: number; readonly z: number; readonly half: number; readonly index: number };

/** The z of a pylon pair's middle at each end of the span: `PYLON_IN` in from it, except at the end the road inland leaves the highway at, where the pair stands past the junction's mouth (`bridgeMouth.ts`). */
export function pylonStations(b: Bridge): readonly [number, number] {
  const m = b.mouth;
  return [b.zA + (m !== undefined && m.end === "A" ? m.open + PYLON_HALF : PYLON_IN), b.zB - (m !== undefined && m.end === "B" ? m.open + PYLON_HALF : PYLON_IN)];
}

/** The four pylons of a bridge: just outside the deck's two sides at each end of the span (the pair at the road inland's end further in: `pylonStations`). */
export function pylonBoxes(b: Bridge): readonly PylonBox[] {
  const out: PylonBox[] = [];
  for (const z of pylonStations(b)) for (const side of [-1, 1]) out.push({ x: b.centreX(z) + side * PYLON_OFF, z, half: PYLON_HALF, index: out.length });
  return out;
}

/** The stretch of the span's end where the road inland's side of the deck is open, as its z range [lo, hi] (the pylons' near face is the far end of it), or null where the bridge has no road inland. */
export function mouthRange(b: Bridge): readonly [number, number] | null {
  const m = b.mouth;
  if (m === undefined) return null;
  return m.end === "A" ? [b.zA, b.zA + m.open] : [b.zB - m.open, b.zB];
}

/** Whether z is in the open stretch: the road inland's side of the deck has no parapet, no sidewalk and no pylon there. */
export function inMouth(b: Bridge, z: number): boolean {
  const r = mouthRange(b);
  return r !== null && z >= r[0] && z < r[1];
}

/** Holds a hull or a car's circle (of `radius`) out of the pylons' boxes: they stand outside the deck, on the ground beside the approaches. Returns whether it moved. */
export function constrainPylons(seed: number, pos: Point, vel: Point, spans: SpanSource = worldSpans, radius: number = HULL_RADIUS): boolean {
  const at = spans.at;
  if (at !== undefined) {
    const b = at(seed, pos.z);
    return b !== null && holdOffPylons(b, pos, vel, radius);
  }
  const list = spans(seed);
  for (let i = 0; i < list.length; i++) if (holdOffPylons(list[i] as Bridge, pos, vel, radius)) return true;
  return false;
}

function holdOffPylons(b: Bridge, pos: Point, vel: Point, radius: number): boolean {
  if (pos.z < b.zA - 1 - radius || pos.z > b.zB + 1 + radius) return false;
  const [sa, sb] = pylonStations(b);
  if (pos.z > sa + PYLON_HALF + radius && pos.z < sb - PYLON_HALF - radius) return false;
  const boxes = pylonBoxes(b);
  for (let k = 0; k < boxes.length; k++) {
    const p = boxes[k] as PylonBox;
    const left = pos.x - (p.x - p.half - radius);
    const right = p.x + p.half + radius - pos.x;
    const near = pos.z - (p.z - p.half - radius);
    const far = p.z + p.half + radius - pos.z;
    if (left <= 0 || right <= 0 || near <= 0 || far <= 0) continue;
    const side = min(min(left, right), min(near, far));
    let nx = 0;
    let nz = 0;
    if (side === left) {
      pos.x -= left;
      nx = -1;
    } else if (side === right) {
      pos.x += right;
      nx = 1;
    } else if (side === near) {
      pos.z -= near;
      nz = -1;
    } else {
      pos.z += far;
      nz = 1;
    }
    const into = vel.x * nx + vel.z * nz;
    if (into < 0) {
      vel.x -= into * nx;
      vel.z -= into * nz;
    }
    return true;
  }
  return false;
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
