/**
 * The town bridge over a river's estuary, as ground a walker and a car cross (`plan.townBridge`): a low second bridge across the river at the harbour's head, carrying the streets that run to its two landings (the
 * plan's `Bridge Street`, whose ends are `kind: "bridge"`: nothing is made there, the deck begins where the street ends).
 *
 * It is the highway bridge's mechanism (`bridgeDeck.ts`: the deck is floor, the field's own answers where it stands higher, a hull held inboard of the parapets and kept out of the footprint below the deck's level)
 * with a span geometry of its own: it runs along z at one x (the plan's station), straight from one landing to the other, the width of the street it carries (the roadway and a sidewalk each side, flat across), and
 * its grade is a line from each landing's street surface at `TB_SLOPE` up to a level stretch over the water: `min(level, hLo + slope (z - zA), hHi + slope (zB - z))`, so the deck meets each street with no step and
 * climbs by 6 percent. It is a `Bridge` of `bridgeDeck.ts` as far as the drawing's helpers read one (`zA`, `zB`, `centreX`, `gradeAt`, `axisZ`, `channelHalf`); the highway's `worldSpans` does not hold it.
 *
 * - **`townSpanOf(seed)`**: the span of a world, or null where the plan has no town bridge. Made once.
 * - **`townBridgeTopAt`, `withTownBridge(base, seed)`**: the deck's top over a world point, and the ground field with it laid over (the outermost wrapper of the ground a game is walked and driven on, with the highway's).
 * - **`onTownSpan`**: whether a point is over the deck (paved).
 * - **`constrainTownBridge(seed, pos, vel, radius)`**: a hull held inboard of the parapets on the deck, and one below the deck's level kept out of its footprint, from `TB_OPEN` metres in from each landing (the stretch
 *   between, over which the deck rises out of the ground, is open).
 * - **`townPiers`, `townLamps`**: the piers under the deck (the bascule's two at `TB_BASCULE` each side of the channel's axis, the others at equal distances of `TB_PIER_MAX` or less) and the lamp standards: the drawing's
 *   and the lamps' own source of where they stand. No step reads them: a pier stands under the deck, a lamp on the sidewalk, `TB_LAMP_FIRST` and more from a landing.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { PLAYER_HALF, GROUND_NORMAL_Y } from "@csarkosh/engine/sim/constants";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import type { Bridge } from "./bridgeDeck.js";
import { HULL_RADIUS } from "./hull.js";
import { planFor } from "./planFor.js";
import { siteFor } from "./siteFor.js";
import { streetLiftD } from "./streetField.js";

const abs = Math.abs;
const min = Math.min;
const max = Math.max;
const sqrt = Math.sqrt;
const ceil = (v: number): number => -Math.floor(-v);

/** The deck climbs from a landing at this grade (rise over run), and is at most this high over the sea, and level for at least this far over the water, metres. */
export const TB_SLOPE = 0.06;
export const TB_LEVEL = 6;
export const TB_FLAT = 14;
/** The parapets begin this far in from each landing, metres (the deck there is half a metre over the ground at the most), and a hull whose feet are this near the deck's top or higher is on it. */
export const TB_OPEN = 9;
export const TB_STAND = 0.5;
/** The parapets' inner faces stand this far inside the deck's edge. */
export const TB_PARAPET_IN = 0.15;
/** The slab's thickness under the paving, metres. */
export const TB_SLAB = 0.5;
/** A pier's half length along the road and half width across it, and the longest wanted distance between piers, metres. */
export const TB_PIER_ALONG = 0.9;
export const TB_PIER_ACROSS = 4.4;
export const TB_PIER_MAX = 20;
/** The bascule: its two piers stand this far each side of the channel's axis (one leaf, hinged on the downtown's side, reaches from one to the other), metres. */
export const TB_BASCULE = 9;
/** The lamp standards: the first stands this far from the span's end, each next this far on along the span, on alternate sides, and no nearer to the span's other end than the first is to its own. */
export const TB_LAMP_FIRST = 16;
export const TB_LAMP_PITCH = 27;
/** The lamp standard's offset from the centre line (inside the parapet) and the pole's height over the paving, metres. */
export const TB_LAMP_OFF = 4.65;
export const TB_POLE_HEIGHT = 6.2;

/** The town bridge of a world: a `Bridge` as the drawing's helpers read one, with its width and the grade line's own numbers. */
export type TownSpan = Bridge & {
  /** The world's x of the centre line. */
  readonly x: number;
  /** The deck's half width, the roadway's half width in it (a sidewalk each side beyond), and the parapets' inner faces' offset from the centre line. */
  readonly half: number;
  readonly roadHalf: number;
  readonly parapet: number;
  /** The grade line: its height at the two ends (the landings' street surface), and the level stretch's. */
  readonly hLo: number;
  readonly hHi: number;
  readonly level: number;
  /** Whether the downtown's landing (`plan.townBridge.a`) is the span's first end (`zA`): the bascule's leaf is hinged on the downtown's side. */
  readonly downtownLow: boolean;
  /** The z where the grade line's climb from each end meets the level stretch. */
  readonly rampLo: number;
  readonly rampHi: number;
};

const NONE = null;
const SPANS = new Map<number, TownSpan | null>();

/** The street surface's height at a world point: the engine's ground with the streets' trough filled (what a walker stands on there). */
function streetHeight(seed: number, x: number, z: number): number {
  return elevationSampleAt(seed, x, z).h + streetLiftD(seed, x, z).v;
}

/** The town bridge of a world seed, or null where the plan has none. Made once. */
export function townSpanOf(seed: number): TownSpan | null {
  const hit = SPANS.get(seed);
  if (hit !== undefined) return hit;
  const plan = planFor(seed);
  let made: TownSpan | null = NONE;
  const tb = plan.townBridge;
  const site = siteFor(seed);
  const est = site.estuary;
  if (tb !== null && est !== undefined) {
    const x = site.anchor.x + tb.x;
    const lo = tb.a.z < tb.b.z ? tb.a : tb.b;
    const hi = tb.a.z < tb.b.z ? tb.b : tb.a;
    const zA = site.anchor.z + lo.z;
    const zB = site.anchor.z + hi.z;
    const street = plan.streets.find((s) => s.name === "Bridge Street");
    const roadway = street === undefined ? 7.5 : street.roadway;
    const walk = street === undefined ? 1.7 : street.walk;
    const half = roadway / 2 + walk;
    const hLo = streetHeight(seed, x, zA);
    const hHi = streetHeight(seed, x, zB);
    const length = zB - zA;
    const reach = (TB_SLOPE * (length - TB_FLAT) + hLo + hHi) / 2;
    const level = max(max(hLo, hHi), min(TB_LEVEL, reach));
    made = {
      x,
      zA,
      zB,
      half,
      roadHalf: roadway / 2,
      parapet: half - TB_PARAPET_IN,
      hLo,
      hHi,
      level,
      downtownLow: tb.a.z < tb.b.z,
      rampLo: zA + (level - hLo) / TB_SLOPE,
      rampHi: zB - (level - hHi) / TB_SLOPE,
      centreX: () => x,
      gradeAt: (z) => min(level, min(hLo + TB_SLOPE * (z - zA), hHi + TB_SLOPE * (zB - z))),
      axisZ: site.anchor.z + est.axisZ,
      channelHalf: est.channel.half,
    };
  }
  SPANS.set(seed, made);
  return made;
}

/** The top of the deck over (x, z), or null where none stands. */
export function townBridgeTopAt(seed: number, x: number, z: number): number | null {
  const s = townSpanOf(seed);
  if (s === null || z < s.zA || z > s.zB || abs(x - s.x) > s.half) return null;
  return s.gradeAt(z);
}

/** Whether (x, z) is over the deck, within its width from landing to landing: paved. */
export function onTownSpan(seed: number, x: number, z: number): boolean {
  const s = townSpanOf(seed);
  return s !== null && z >= s.zA && z <= s.zB && abs(x - s.x) <= s.half;
}

/** The ground field with the town bridge's deck laid over it (as `withBridges` does the highway's): the deck's top where it stands higher than the ground, the field's own answers elsewhere. */
export function withTownBridge(base: GroundField, seed: number): GroundField {
  if (townSpanOf(seed) === null) return base;
  return {
    heightAt(x, z) {
      const h = base.heightAt(x, z);
      const top = townBridgeTopAt(seed, x, z);
      return top !== null && top > h ? top : h;
    },
    normalAt(x, z, out) {
      const top = townBridgeTopAt(seed, x, z);
      if (top !== null && top > base.heightAt(x, z)) {
        // The deck's own slope along z (the grade line is piecewise linear).
        const s = townSpanOf(seed) as TownSpan;
        const m = (s.gradeAt(z + 0.25 > s.zB ? s.zB : z + 0.25) - s.gradeAt(z - 0.25 < s.zA ? s.zA : z - 0.25)) / ((z + 0.25 > s.zB ? s.zB : z + 0.25) - (z - 0.25 < s.zA ? s.zA : z - 0.25));
        const inv = 1 / sqrt(1 + m * m);
        out.x = 0;
        out.y = inv;
        out.z = -m * inv;
      } else base.normalAt(x, z, out);
    },
    standNormalY(x, z) {
      const top = townBridgeTopAt(seed, x, z);
      if (top !== null && top > base.heightAt(x, z)) return GROUND_NORMAL_Y;
      return base.standNormalY?.(x, z) ?? GROUND_NORMAL_Y;
    },
    above(x, y, z) {
      const top = townBridgeTopAt(seed, x, z);
      if (top !== null && !(y - top > 0)) return false;
      if (base.above !== undefined) return base.above(x, y, z);
      return y - base.heightAt(x, z) > 0;
    },
  };
}

type Point = { x: number; y: number; z: number };

/**
 * Holds a hull to the side of the parapets it belongs on, from `TB_OPEN` in from each landing. Returns whether it moved the hull. `radius` is the hull's: the walker's by default. The deck runs straight along z, so
 * a hull is pushed along x and the rail's normal is ±x.
 */
export function constrainTownBridge(seed: number, pos: Point, vel: Point, radius: number = HULL_RADIUS): boolean {
  const s = townSpanOf(seed);
  if (s === null) return false;
  if (pos.z < s.zA + TB_OPEN || pos.z > s.zB - TB_OPEN) return false;
  const off = pos.x - s.x;
  const a = off < 0 ? -off : off;
  const inner = s.parapet - radius;
  const outer = s.half + radius;
  if (a >= outer) return false;
  const sign = off < 0 ? -1 : 1;
  const onDeck = pos.y - PLAYER_HALF.y >= s.gradeAt(pos.z) - TB_STAND;
  let inside = false;
  if (onDeck) {
    if (a <= inner) return false;
    inside = a - inner <= outer - a;
  }
  pos.x = s.x + sign * (inside ? inner : outer);
  const dot = vel.x * sign;
  if (inside ? dot > 0 : dot < 0) vel.x -= dot * sign;
  return true;
}

/** A pier: the z of its middle, and whether it is one of the bascule's two. */
export type TownPier = { readonly z: number; readonly bascule: boolean };

/** The piers under the town bridge in order of z: the bascule's two, `TB_BASCULE` each side of the channel's axis, and from each toward the landing equal distances of `TB_PIER_MAX` or less (the abutments are not piers). */
export function townPiers(s: TownSpan): readonly TownPier[] {
  const lo = s.axisZ - TB_BASCULE;
  const hi = s.axisZ + TB_BASCULE;
  const out: TownPier[] = [];
  for (const [from, to] of [[lo, s.zA], [hi, s.zB]] as const) {
    const n = max(1, ceil(abs(to - from) / TB_PIER_MAX));
    for (let k = 0; k < n; k++) out.push({ z: from + ((to - from) * k) / n, bascule: k === 0 });
  }
  return out.sort((p, q) => p.z - q.z);
}

/** A lamp standard: the z it stands at and its side (the centre line's -x or +x), and its index. */
export type TownLamp = { readonly z: number; readonly side: -1 | 1; readonly index: number };

/** The lamp standards of the town bridge: from `TB_LAMP_FIRST` in from the span's first end every `TB_LAMP_PITCH` m, on alternate sides, to the same distance from its last. */
export function townLamps(s: TownSpan): readonly TownLamp[] {
  const out: TownLamp[] = [];
  for (let z = s.zA + TB_LAMP_FIRST; z <= s.zB - TB_LAMP_FIRST + 1e-6; z += TB_LAMP_PITCH) out.push({ z, side: out.length % 2 === 0 ? -1 : 1, index: out.length });
  return out;
}

/** The distance from (x, z) to the nearest pier's footprint (zero inside): for the tests and the drawing. */
export function townPierDistance(s: TownSpan, x: number, z: number): number {
  let best = Infinity;
  for (const p of townPiers(s)) {
    const ex = max(0, abs(x - s.x) - TB_PIER_ACROSS);
    const ez = max(0, abs(z - p.z) - TB_PIER_ALONG);
    best = min(best, sqrt(ex * ex + ez * ez));
  }
  return best;
}
