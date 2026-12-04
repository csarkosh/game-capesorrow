/**
 * What the street builders draw with: flat polygons laid over the ground, each vertex at the ground's height plus a lift
 * (so a surface follows the ground's roll), cut off the highway's bed (which the highway's own paving covers: `highwayGeometry.ts`), left out where it lies under the
 * sea, and given to the cell its middle is in. A polygon of any simple outline is cut into triangles (ears) and each is split into
 * four, `depth` times, so no triangle is much longer than a tile whatever the polygon's size; a convex quad that needs no
 * splitting goes in as one polygon.
 */
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { BRIDGE_SIDEWALK } from "../../sim/town/bridgeDeck.js";
import { bedIndex, bedTile, deckTiles, nearDeck } from "./highwayBed.js";
import { type MeshBuilder, type Rgb, type Vec3 } from "./meshBuilder.js";
import type { Surface as Surface_ } from "./townSurface.js";
import { RANK, faceSurfaceFor, flatSurfaceFor, withOver, type Over } from "./groundSurfaces.js";
import { SEA, type Sink, type TownGround } from "./townTypes.js";

export type P2 = readonly [number, number];
/** A corner with its own lift over the ground: x, z, lift. */
export type P3 = readonly [number, number, number];

const UP: Vec3 = [0, 1, 0];

/** A polygon this far clear of the bed's edge (the most the tiles' chords stray from the centre line's curve, and more) is not looked at against the tiles, metres. */
const BED_CLEAR = 0.02;
/** The most a corner laid at a height of its own may stand under the ground at its place, metres. */
const UNDER_GROUND = 0.01;
/** ... and a corner laid at a lift over the ground (a slab's, from the height it was laid flat at) the same, but for a joint's groove: 2 cm. */
const UNDER_LIFT = 0.02;

/** A mark that has been laid, for the marks laid after it to find what lies under them: its outline (a convex polygon in x, z), its box and its rank. */
type Laid = { readonly pts: readonly P2[]; readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; stamp: number; /** The height of each corner as laid (set when the piece is drawn), for the pieces laid after it to meet its edge at the height it has there. */ ys?: readonly number[] };
/** The marks laid in a town's build, by cell of 8 m (one registry for every `Surface` of one `TownGround`, so a yard's patch and a street's crack stack alike). */
/** The count of looks at the marks laid, so that a mark in several cells is looked at once. */
let STAMP = 0;
const LAID = new WeakMap<object, Map<string | number, Map<number, Laid[]>>>();

/** The polygons claimed for `g` by `claimGround`, by cell of 8 m. */
const CLAIMED = new WeakMap<object, Map<number, Laid[]>>();

/** Forgets the marks laid for `g`: a build starts with none (a ground built twice must give the same ranks twice). */
export function forgetMarks(g: object): void {
  LAID.delete(g);
  CLAIMED.delete(g);
}

/**
 * Claims a convex polygon (x, z) of the ground for a mark that is drawn whole (a band whose corners carry their own tones, which cannot be cut): false, and nothing claimed, where it overlaps one
 * claimed before it, so that no two such marks of one rank lie over each other (the first laid keeps its ground).
 */
export function claimGround(g: object, poly: readonly P2[]): boolean {
  let cells = CLAIMED.get(g);
  if (cells === undefined) {
    cells = new Map();
    CLAIMED.set(g, cells);
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const q of poly) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    z0 = Math.min(z0, q[1]);
    z1 = Math.max(z1, q[1]);
  }
  for (let ix = Math.floor(x0 / 8); ix <= Math.floor(x1 / 8); ix++) {
    for (let iz = Math.floor(z0 / 8); iz <= Math.floor(z1 / 8); iz++) {
      for (const o of cells.get(ix * 65536 + iz) ?? []) if (!(o.x0 > x1 || o.x1 < x0 || o.z0 > z1 || o.z1 < z0) && shareArea(poly, o.pts, 1e-4)) return false;
    }
  }
  const laid: Laid = { pts: poly, x0, x1, z0, z1, stamp: 0 };
  for (let ix = Math.floor(x0 / 8); ix <= Math.floor(x1 / 8); ix++) {
    for (let iz = Math.floor(z0 / 8); iz <= Math.floor(z1 / 8); iz++) {
      const k = ix * 65536 + iz;
      const list = cells.get(k);
      if (list === undefined) cells.set(k, [laid]);
      else list.push(laid);
    }
  }
  return true;
}

type Corner = { x: number; z: number; u: number; lift: number; y?: number };

/**
 * A polygon's corners kept off the highway's bed: the polygon less every bed tile (`highwayBed.ts`) it reaches, in convex pieces whose
 * edges lie along the tiles' sides. A new corner takes its lift (and height) from the polygon's own at that place.
 */
function cutBed(g: TownGround, corners: readonly Corner[]): Corner[][] {
  const poly: P2[] = corners.map((q): P2 => [q.x, q.z]);
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const q of poly) {
    z0 = Math.min(z0, q[1]);
    z1 = Math.max(z1, q[1]);
  }
  let pieces: P2[][] = [poly];
  for (let i = bedIndex(z0); i <= bedIndex(z1) && pieces.length > 0; i++) {
    const tile = bedTile(g, i);
    pieces = pieces.flatMap((p) => (shareArea(p, tile, 1e-4) ? subtractConvex(p, tile) : [p]));
  }
  // And a bridge's deck, the bed and its sidewalks, which the bridge's own paving covers (`bridgeGeometry.ts`).
  for (const tile of deckTiles(g, z0, z1)) {
    if (pieces.length === 0) break;
    pieces = pieces.flatMap((p) => (shareArea(p, tile, 1e-4) ? subtractConvex(p, tile) : [p]));
  }
  if (pieces.length === 1 && pieces[0] === poly) return [corners.slice()];
  // Two pieces the bed's tiles split that make one convex piece are one (a tile's nearly straight corner splits a piece along its line for nothing,
  // leaving a short edge at the far side), and each is fanned from the corner that leaves no sliver (a stop line's sliver reads as a stall's line).
  return mergedConvex(pieces).map((p) => fannedWell(withoutStraight(p)).map((q) => cornerAt(corners, q[0], q[1])));
}

/** The corner a convex polygon's own lifts (and heights) give at a point of it: the point's barycentric weights in the fan from its first corner, clamped to the polygon. */
function cornerAt(corners: readonly Corner[], x: number, z: number): Corner {
  const n = corners.length;
  const a = corners[0] as Corner;
  let best: { w: [number, number, number]; i: number } | undefined;
  let bestLeast = -Infinity;
  for (let i = 1; i + 1 < n; i++) {
    const b = corners[i] as Corner;
    const c = corners[i + 1] as Corner;
    const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
    if (Math.abs(det) < 1e-12) continue;
    const wa = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / det;
    const wb = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / det;
    const wc = 1 - wa - wb;
    const least = Math.min(wa, wb, wc);
    if (least > bestLeast) {
      bestLeast = least;
      best = { w: [wa, wb, wc], i };
    }
  }
  if (best === undefined) return { x, z, u: a.u, lift: a.lift, ...(a.y !== undefined ? { y: a.y } : {}) };
  const t = [a, corners[best.i] as Corner, corners[best.i + 1] as Corner];
  let [wa, wb, wc] = best.w;
  wa = Math.max(0, wa);
  wb = Math.max(0, wb);
  wc = Math.max(0, wc);
  const sum = wa + wb + wc;
  const w = [wa / sum, wb / sum, wc / sum];
  const mix = (f: (q: Corner) => number): number => f(t[0] as Corner) * (w[0] as number) + f(t[1] as Corner) * (w[1] as number) + f(t[2] as Corner) * (w[2] as number);
  const out: Corner = { x, z, u: mix((q) => q.u), lift: mix((q) => q.lift) };
  if (t.every((q) => q.y !== undefined)) out.y = mix((q) => q.y as number);
  return out;
}

/** Whether a polygon's corners turn one way all round in the plan (a convex polygon, with no corner flat or folded). */
function convexXZ(piece: readonly Corner[]): boolean {
  let sign = 0;
  const n = piece.length;
  for (let i = 0; i < n; i++) {
    const a = piece[i] as Corner;
    const b = piece[(i + 1) % n] as Corner;
    const c = piece[(i + 2) % n] as Corner;
    const cr = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
    if (Math.abs(cr) < 1e-7) return false;
    const s = cr > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * The ears of a simple polygon (any winding): triples of indices into `pts`. With `fat`, each ear clipped is the fattest of those that may be (the
 * least thin, by its area over its longest edge squared) rather than the first: a filled polygon's ears are split again, and a sliver of an ear
 * across a step of the ground (a curb's cut under a corner's edge) turns its pieces from the sky.
 */
export function triangulate(pts: readonly P2[], fat = false): [number, number, number][] {
  const n = pts.length;
  if (n < 3) return [];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i] as P2;
    const b = pts[(i + 1) % n] as P2;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const idx: number[] = pts.map((_, i) => i);
  if (area < 0) idx.reverse();
  const out: [number, number, number][] = [];
  const cross = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    let bestK = -1;
    let bestQ = -Infinity;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length] as number;
      const i1 = idx[k] as number;
      const i2 = idx[(k + 1) % idx.length] as number;
      const a = pts[i0] as P2;
      const b = pts[i1] as P2;
      const c = pts[i2] as P2;
      if (cross(a, b, c) <= 1e-9) continue;
      let hit = false;
      for (const m of idx) {
        if (m === i0 || m === i1 || m === i2) continue;
        const p = pts[m] as P2;
        if (cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9) {
          hit = true;
          break;
        }
      }
      if (hit) continue;
      if (fat) {
        const e = Math.max((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, (c[0] - b[0]) ** 2 + (c[1] - b[1]) ** 2, (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2);
        const q = cross(a, b, c) / e;
        if (q > bestQ) {
          bestQ = q;
          bestK = k;
        }
        continue;
      }
      out.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (fat && bestK >= 0) {
      out.push([idx[(bestK + idx.length - 1) % idx.length] as number, idx[bestK] as number, idx[(bestK + 1) % idx.length] as number]);
      idx.splice(bestK, 1);
      clipped = true;
    }
    if (!clipped) {
      // A degenerate corner (collinear points) blocks every ear: drop the flattest.
      let flat = 0;
      let best = Infinity;
      for (let k = 0; k < idx.length; k++) {
        const a = pts[idx[(k + idx.length - 1) % idx.length] as number] as P2;
        const b = pts[idx[k] as number] as P2;
        const c = pts[idx[(k + 1) % idx.length] as number] as P2;
        const v = Math.abs(cross(a, b, c));
        if (v < best) {
          best = v;
          flat = k;
        }
      }
      idx.splice(flat, 1);
    }
  }
  if (idx.length === 3) out.push([idx[0] as number, idx[1] as number, idx[2] as number]);
  return out;
}

/**
 * The height at (x, z) of the polygon `pts` (a convex one, as laid: its corners at their own heights), read off the fan of triangles from its first corner: a piece cut off a mark lies on the mark's own surface, not on the
 * ground's under its corners with the mark's mean lift (the two differ where the lifts of the corners do, and the pieces and what lies beside them would not meet). Undefined where the point lies off the polygon.
 */
function onPoly(pts: readonly Vec3[], q: P2): number | undefined {
  const a = pts[0] as Vec3;
  for (let i = 1; i + 1 < pts.length; i++) {
    const b = pts[i] as Vec3;
    const c = pts[i + 1] as Vec3;
    const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(det) < 1e-12) continue;
    const l1 = ((b[2] - c[2]) * (q[0] - c[0]) + (c[0] - b[0]) * (q[1] - c[2])) / det;
    const l2 = ((c[2] - a[2]) * (q[0] - c[0]) + (a[0] - c[0]) * (q[1] - c[2])) / det;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    return l1 * a[1] + l2 * b[1] + l3 * c[1];
  }
  return undefined;
}

export class Surface {
  constructor(
    readonly g: TownGround,
    readonly sink: Sink,
  ) {}

  /**
   * The pieces of a mark of rank `rank` (convex, in x and z) that no mark of the same rank laid before it covers, the first laid keeping its
   * ground: two marks that overlap are never of one rank (a mark of another rank is told from it by the rank, `RANK`). The pieces are noted
   * for the marks after them. A mark that is not trimmed comes back as it was.
   */
  private trim(poly: readonly P2[], group: string | number): { readonly pieces: readonly (readonly P2[])[]; readonly laids: readonly Laid[]; readonly cells: ReadonlyMap<number, readonly Laid[]> } {
    let marks = LAID.get(this.g);
    if (marks === undefined) {
      marks = new Map();
      LAID.set(this.g, marks);
    }
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const q of poly) {
      if (q[0] < x0) x0 = q[0];
      if (q[0] > x1) x1 = q[0];
      if (q[1] < z0) z0 = q[1];
      if (q[1] > z1) z1 = q[1];
    }
    const ix0 = Math.floor(x0 / 8);
    const ix1 = Math.floor(x1 / 8);
    const iz0 = Math.floor(z0 / 8);
    const iz1 = Math.floor(z1 / 8);
    // Each group has its own cells, by number (a cell's x and z, 8 m): a mark is looked up against its own group's alone.
    let cells = marks.get(group);
    if (cells === undefined) {
      cells = new Map();
      marks.set(group, cells);
    }
    let pieces: (readonly P2[])[] = [poly];
    const stamp = ++STAMP;
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = cells.get(ix * 65536 + iz);
        if (list === undefined) continue;
        for (const o of list) {
          if (o.stamp === stamp || o.x0 > x1 || o.x1 < x0 || o.z0 > z1 || o.z1 < z0) continue;
          o.stamp = stamp;
          if (pieces.length === 1 && pieces[0] === poly) {
            if (shareArea(poly, o.pts, 1e-4)) pieces = subtractConvex(poly, o.pts);
          } else {
            pieces = pieces.flatMap((p) => (shareArea(p, o.pts, 1e-4) ? subtractConvex(p, o.pts) : [p]));
          }
          if (pieces.length === 0) break;
        }
      }
    }
    const laids: Laid[] = [];
    for (const piece of pieces) {
      let px0 = Infinity;
      let px1 = -Infinity;
      let pz0 = Infinity;
      let pz1 = -Infinity;
      for (const q of piece) {
        if (q[0] < px0) px0 = q[0];
        if (q[0] > px1) px1 = q[0];
        if (q[1] < pz0) pz0 = q[1];
        if (q[1] > pz1) pz1 = q[1];
      }
      const laid: Laid = { pts: piece, x0: px0, x1: px1, z0: pz0, z1: pz1, stamp: 0 };
      laids.push(laid);
      for (let ix = Math.floor(px0 / 8); ix <= Math.floor(px1 / 8); ix++) {
        for (let iz = Math.floor(pz0 / 8); iz <= Math.floor(pz1 / 8); iz++) {
          const k = ix * 65536 + iz;
          const list = cells.get(k);
          if (list === undefined) cells.set(k, [laid]);
          else list.push(laid);
        }
      }
    }
    return { pieces: pieces.length === 1 && pieces[0] === poly ? [poly] : pieces, laids, cells };
  }

  /**
   * Draws one convex polygon of the ground at its rank: a base surface (rank 0 or under) as it is, a mark (`RANK.mark` and over) in the pieces
   * of it that no mark of its rank covers. A piece cut off a mark takes the height of the ground at its corners and the mark's mean lift.
   */
  lay(builder: MeshBuilder, pts: readonly Vec3[], lifts: readonly number[], colour: Rgb, surface: Surface_ | undefined, rank: number, group: string | number | undefined = rank > 0 ? rank : undefined): void {
    // A colour that names no ground material and lies at the paint's rank is road paint: smooth paint over the road.
    const look = surface ?? (rank === RANK.paint ? "painted" : undefined);
    if (group === undefined) {
      builder.poly(pts, UP, colour, look, rank === 0 ? undefined : { rank });
      return;
    }
    const xz = pts.map((q): P2 => [q[0], q[2]]);
    const { pieces, laids, cells } = this.trim(xz, group);
    if (pieces.length === 1 && pieces[0] === xz) {
      const mine = laids[0];
      if (mine !== undefined) mine.ys = pts.map((q) => q[1]);
      builder.poly(pts, UP, colour, look, rank === 0 ? undefined : { rank });
      return;
    }
    const lift = lifts.reduce((t, l) => t + l, 0) / lifts.length;
    const own = new Set<Laid>(laids);
    for (const piece of pieces) {
      if (!thick(piece)) continue;
      // A piece of more than three corners goes in as its ears (one a cut leaves can have a corner on a line or folded), so no fan turns against its face.
      const parts: (readonly P2[])[] = piece.length > 3 ? triangulate(piece).map(([i, j, k]) => [piece[i] as P2, piece[j] as P2, piece[k] as P2]) : [piece];
      // A corner of the piece that lies on the edge of a mark laid before it (the cut's own edge) takes the height of that edge there, so that the two meet along it: the ground's own height there would stand a few millimetres off the other's chord, which on a bank is a sliver of overlap.
      const heightOf = (q: P2): number => this.meetEdge(cells, own, q) ?? onPoly(pts, q) ?? this.g.heightAt(q[0], q[1]) + lift;
      // (No corner of a piece stands more than `UNDER_LIFT` under the ground at its place, the height it took from the edge of the mark or the polygon it was cut from notwithstanding.)
      const ys = piece.map((q) => Math.max(heightOf(q), this.g.heightAt(q[0], q[1]) - UNDER_LIFT));
      const laidAs = laids.find((l) => l.pts === piece);
      if (laidAs !== undefined) laidAs.ys = ys;
      for (const part of parts) {
        // A triangle of less than 5 mm^2 is nothing to draw.
        if (part.length === 3 && Math.abs(((part[1] as P2)[0] - (part[0] as P2)[0]) * ((part[2] as P2)[1] - (part[0] as P2)[1]) - ((part[1] as P2)[1] - (part[0] as P2)[1]) * ((part[2] as P2)[0] - (part[0] as P2)[0])) < 1e-5) continue;
        builder.poly(part.map((q): Vec3 => [q[0], ys[piece.indexOf(q)] as number, q[1]]), UP, colour, look, rank === 0 ? undefined : { rank });
      }
    }
  }

  /** The height at (x, z) of the edge of a mark laid before (not one of `own`) that the point lies on, or undefined. */
  private meetEdge(cells: ReadonlyMap<number, readonly Laid[]>, own: ReadonlySet<Laid>, q: P2): number | undefined {
    const list = cells.get(Math.floor(q[0] / 8) * 65536 + Math.floor(q[1] / 8));
    if (list === undefined) return undefined;
    for (const o of list) {
      const ys = o.ys;
      if (ys === undefined || own.has(o) || q[0] < o.x0 - 1e-4 || q[0] > o.x1 + 1e-4 || q[1] < o.z0 - 1e-4 || q[1] > o.z1 + 1e-4) continue;
      for (let i = 0; i < o.pts.length; i++) {
        const a = o.pts[i] as P2;
        const b = o.pts[(i + 1) % o.pts.length] as P2;
        const ex = b[0] - a[0];
        const ez = b[1] - a[1];
        const l2 = ex * ex + ez * ez;
        if (!(l2 > 1e-12)) continue;
        const t = ((q[0] - a[0]) * ex + (q[1] - a[1]) * ez) / l2;
        if (t < -1e-6 || t > 1 + 1e-6) continue;
        const dx = q[0] - (a[0] + ex * t);
        const dz = q[1] - (a[1] + ez * t);
        if (dx * dx + dz * dz > 1e-8) continue;
        const ya = ys[i] as number;
        const yb = ys[(i + 1) % o.pts.length] as number;
        return ya + (yb - ya) * Math.min(1, Math.max(0, t));
      }
    }
    return undefined;
  }

  /** The convex pieces of a convex polygon (x, z) that lie off the highway's bed: for what lays its own faces (the made ends of streets). */
  offBed(poly: readonly P2[]): P2[][] {
    const zs = poly.map((q) => q[1]);
    const bed = ROAD_BED_HALF + (nearDeck(this.g, Math.min(...zs), Math.max(...zs)) ? BRIDGE_SIDEWALK : 0);
    const us = poly.map((q) => q[0] - this.g.roadX(q[1]));
    if (us.every((u) => u >= bed + BED_CLEAR) || us.every((u) => u <= -bed - BED_CLEAR)) return [poly.slice()];
    return cutBed(
      this.g,
      poly.map((q, i): Corner => ({ x: q[0], z: q[1], u: us[i] as number, lift: 0 })),
    ).map((c) => c.map((q): P2 => [q.x, q.z]));
  }

  /** The vertex's height: the ground's plus its lift. */
  y(x: number, z: number, lift: number): number {
    return this.g.heightAt(x, z) + lift;
  }

  /** Emits one convex polygon (a few corners, each with its lift), off the highway's bed and not under the sea. */
  private emit(corners: readonly Corner[], colour: Rgb, over?: Over): void {
    const zs = corners.map((q) => q.z);
    const bed = ROAD_BED_HALF + (nearDeck(this.g, Math.min(...zs), Math.max(...zs)) ? BRIDGE_SIDEWALK : 0);
    let pieces: Corner[][];
    const us = corners.map((q) => q.u);
    // A polygon clear of the bed by more than the tiles' chords stray from its edge is whole; any other is cut off the tiles.
    if (us.every((u) => u >= bed + BED_CLEAR) || us.every((u) => u <= -bed - BED_CLEAR)) pieces = [corners.slice()];
    else pieces = cutBed(this.g, corners);
    for (const raw of pieces) {
      // Corners that repeat make a triangle with no area: left out.
      const piece = raw.filter((q, i) => {
        for (let k = 0; k < i; k++) if (Math.abs(q.x - (raw[k] as Corner).x) <= 1e-4 && Math.abs(q.z - (raw[k] as Corner).z) <= 1e-4) return false;
        return true;
      });
      if (piece.length < 3) continue;
      // A polygon with no area is left out.
      let twice = 0;
      for (let i = 0; i < piece.length; i++) {
        const a = piece[i] as Corner;
        const b = piece[(i + 1) % piece.length] as Corner;
        twice += a.x * b.z - b.x * a.z;
      }
      if (Math.abs(twice) < 4e-4) continue;
      const ground = piece.map((q) => this.g.heightAt(q.x, q.z));
      // (A corner is no lower than a centimetre (a lift, 2 cm: a joint's groove) under the ground at its place: a slab laid flat at the lots' level and cut off the bed's tiles beside the highway's bank took its height from the polygon's others and stood up to 10 cm under the terrain there.)
      const pts: Vec3[] = piece.map((q, i) => [q.x, q.y === undefined ? (ground[i] as number) + Math.max(q.lift, -UNDER_LIFT) : Math.max(q.y, (ground[i] as number) - UNDER_GROUND), q.z]);
      if (ground.every((h) => h < SEA + 0.1)) continue;
      let cx = 0;
      let cz = 0;
      for (const q of piece) {
        cx += q.x;
        cz += q.z;
      }
      const surface = withOver(flatSurfaceFor(colour, this.g.anchor), colour, this.g.anchor, over);
      const builder = this.sink(cx / piece.length, cz / piece.length);
      const want = over?.rank ?? 0;
      const lifts = piece.map((q) => q.lift);
      if (piece.length > 3 && !convexXZ(piece)) {
        // Not convex (a jittered edge folded, a corner or two collinear): its ears, each a polygon of its own, so no fan turns against the face.
        const flatPts = piece.map((q): P2 => [q.x, q.z]);
        for (const [i, j, k] of triangulate(flatPts)) {
          const tri = [pts[i] as Vec3, pts[j] as Vec3, pts[k] as Vec3];
          const a2 = (tri[1]![0] - tri[0]![0]) * (tri[2]![2] - tri[0]![2]) - (tri[1]![2] - tri[0]![2]) * (tri[2]![0] - tri[0]![0]);
          if (Math.abs(a2) > 4e-4) this.lay(builder, tri, [lifts[i] as number, lifts[j] as number, lifts[k] as number], colour, surface, want, over?.group);
        }
        continue;
      }
      this.lay(builder, pts, lifts, colour, surface, want, over?.group);
    }
  }

  /**
   * A convex polygon laid on the highway's bed itself (the highway's paving and its markings, `highwayGeometry.ts`): not cut off the bed, at `lift`
   * over the ground, in the cell its middle is in, at the rank of `over` (a base surface when it has none).
   */
  pave(pts: readonly P2[], lift: number, colour: Rgb, over?: Over): void {
    const v: Vec3[] = pts.map((q) => [q[0], this.g.heightAt(q[0], q[1]) + lift, q[1]]);
    let cx = 0;
    let cz = 0;
    for (const q of pts) {
      cx += q[0];
      cz += q[1];
    }
    const surface = withOver(flatSurfaceFor(colour, this.g.anchor), colour, this.g.anchor, over);
    this.lay(this.sink(cx / pts.length, cz / pts.length), v, v.map(() => lift), colour, surface, over?.rank ?? 0, over?.group);
  }

  /** A convex polygon (kept as one polygon) at corners' own lifts. */
  poly(corners: readonly P3[], colour: Rgb, over?: Over): void {
    this.emit(
      corners.map((c) => ({ x: c[0], z: c[1], u: c[0] - this.g.roadX(c[1]), lift: c[2] })),
      colour,
      over,
    );
  }

  /** A convex polygon at corners' own absolute heights (x, z, y): for what does not follow the ground's own height (a curb's top, laid at the lots' level beside the roadway's cut). */
  polyY(corners: readonly P3[], colour: Rgb, over?: Over): void {
    this.emit(
      corners.map((c) => ({ x: c[0], z: c[1], u: c[0] - this.g.roadX(c[1]), lift: 0, y: c[2] })),
      colour,
      over,
    );
  }

  /** A convex polygon at one lift. */
  flat(pts: readonly P2[], lift: number, colour: Rgb, over?: Over): void {
    this.poly(
      pts.map((p) => [p[0], p[1], lift] as const),
      colour,
      over,
    );
  }

  /**
   * Any simple polygon at one lift, in triangles split `depth` times (4^depth each). The same depth for every triangle of
   * one polygon, so no two meet with a crack between.
   */
  fill(pts: readonly P2[], lift: number, colour: Rgb, depth: number, over?: Over): void {
    const tris = triangulate(pts, true);
    const sub = (a: P2, b: P2, c: P2, d: number): void => {
      if (d === 0) {
        this.flat([a, b, c], lift, colour, over);
        return;
      }
      const ab: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const bc: P2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
      const ca: P2 = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
      sub(a, ab, ca, d - 1);
      sub(ab, b, bc, d - 1);
      sub(ca, bc, c, d - 1);
      sub(ab, bc, ca, d - 1);
    };
    // An ear under 1 cm across (the corners that lie nearly on a line) is a sliver that a neighbour overlaps by its own width: left out.
    for (const [i, j, k] of tris) if (thick([pts[i] as P2, pts[j] as P2, pts[k] as P2])) sub(pts[i] as P2, pts[j] as P2, pts[k] as P2, depth);
  }

  /** The depth that splits a polygon's longest edge to about `tile` metres, at most `cap`. */
  depthFor(pts: readonly P2[], tile: number, cap: number): number {
    let longest = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as P2;
      const b = pts[(i + 1) % pts.length] as P2;
      longest = Math.max(longest, Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])));
    }
    // The triangles' own edges (chords across it) are longer than any side, up to the polygon's span.
    let span = 0;
    for (const a of pts) for (const b of pts) span = Math.max(span, Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])));
    const reach = Math.max(longest, span * 0.7);
    let d = 0;
    while (d < cap && reach / (1 << d) > tile) d++;
    return d;
  }

  /** A vertical face from `a` to `b`, from lift `y0` to `y1` over the ground, looking along `n` (a horizontal unit vector). */
  face(a: P2, b: P2, y0: number, y1: number, n: P2, colour: Rgb, over?: Over): void {
    const bed = ROAD_BED_HALF + (nearDeck(this.g, Math.min(a[1], b[1]), Math.max(a[1], b[1])) ? BRIDGE_SIDEWALK : 0);
    if (Math.abs(a[0] - this.g.roadX(a[1])) < bed + 0.3 || Math.abs(b[0] - this.g.roadX(b[1])) < bed + 0.3) return;
    const ga = this.g.heightAt(a[0], a[1]);
    const gb = this.g.heightAt(b[0], b[1]);
    if (ga + y1 < SEA + 0.1 && gb + y1 < SEA + 0.1) return;
    this.sink((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).poly([[a[0], ga + y0, a[1]], [b[0], gb + y0, b[1]], [b[0], gb + y1, b[1]], [a[0], ga + y1, a[1]]], [n[0], 0, n[1]], colour, withOver(faceSurfaceFor(colour, a[0], a[1], b[0], b[1]), colour, this.g.anchor, over, true, [a[0], a[1], b[0], b[1]]));
  }

  /** A vertical face with its own absolute heights at each end: from `ya0` up to `ya1` at `a`, `yb0` to `yb1` at `b`. */
  faceY(a: P2, b: P2, ya0_: number, ya1_: number, yb0_: number, yb1_: number, n: P2, colour: Rgb, over?: Over): void {
    const bed = ROAD_BED_HALF + (nearDeck(this.g, Math.min(a[1], b[1]), Math.max(a[1], b[1])) ? BRIDGE_SIDEWALK : 0);
    let ya0 = ya0_;
    let yb0 = yb0_;
    let ya1 = ya1_;
    let yb1 = yb1_;
    if (Math.abs(a[0] - this.g.roadX(a[1])) < bed + 0.3 || Math.abs(b[0] - this.g.roadX(b[1])) < bed + 0.3) return;
    if (this.g.heightAt(a[0], a[1]) < SEA + 0.1 && this.g.heightAt(b[0], b[1]) < SEA + 0.1) return;
    // A face's foot is no lower than a millimetre under the ground at its place (beside the highway's bank the ground falls away from the foot a face was given).
    ya0 = Math.max(ya0, this.g.heightAt(a[0], a[1]) - 0.001);
    yb0 = Math.max(yb0, this.g.heightAt(b[0], b[1]) - 0.001);
    // A face is never turned over (its top under its foot where the curb is buried to nothing) nor flat: at least 2 mm high at each end.
    ya1 = Math.max(ya1, ya0 + 0.002);
    yb1 = Math.max(yb1, yb0 + 0.002);
    // ... nor its top (the lots' level, read past the curb line) under the ground at its place, where the ground rises beside it.
    ya1 = Math.max(ya1, this.g.heightAt(a[0], a[1]) - 0.001);
    yb1 = Math.max(yb1, this.g.heightAt(b[0], b[1]) - 0.001);
    this.sink((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).poly([[a[0], ya0, a[1]], [b[0], yb0, b[1]], [b[0], yb1, b[1]], [a[0], ya1, a[1]]], [n[0], 0, n[1]], colour, withOver(faceSurfaceFor(colour, a[0], a[1], b[0], b[1]), colour, this.g.anchor, over, true, [a[0], a[1], b[0], b[1]]));
  }
}

// ---- Roadways that would overlap: the first laid keeps its ground.

/** Whether two convex polygons share more than a sliver of area (separating axes: the least overlap along any of them exceeds `eps`). */
export function shareArea(p: readonly P2[], q: readonly P2[], eps: number): boolean {
  for (const poly of [p, q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as P2;
      const b = poly[(i + 1) % poly.length] as P2;
      let nx = b[1] - a[1];
      let nz = a[0] - b[0];
      const len = Math.sqrt(nx * nx + nz * nz);
      if (len === 0) continue;
      nx /= len;
      nz /= len;
      let p0 = Infinity;
      let p1 = -Infinity;
      for (const c of p) {
        const t = c[0] * nx + c[1] * nz;
        p0 = Math.min(p0, t);
        p1 = Math.max(p1, t);
      }
      let q0 = Infinity;
      let q1 = -Infinity;
      for (const c of q) {
        const t = c[0] * nx + c[1] * nz;
        q0 = Math.min(q0, t);
        q1 = Math.max(q1, t);
      }
      if (Math.min(p1, q1) - Math.max(p0, q0) <= eps) return false;
    }
  }
  return true;
}

/** The part of a convex polygon on one side of the line through `a` and `b` (the left of a to b when `keepLeft`). */
export function clipLine(poly: readonly P2[], a: P2, b: P2, keepLeft: boolean): P2[] {
  const out: P2[] = [];
  const side = (p: P2): number => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * (keepLeft ? 1 : -1);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i] as P2;
    const q = poly[(i + 1) % poly.length] as P2;
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

const areaOfP2 = (p: readonly P2[]): number => {
  let t = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i] as P2;
    const b = p[(i + 1) % p.length] as P2;
    t += a[0] * b[1] - b[0] * a[1];
  }
  return t / 2;
};

/** Whether a convex polygon is thicker than a sliver (its area over its half perimeter, more than 5 mm). */
function thick(p: readonly P2[]): boolean {
  let per = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i] as P2;
    const b = p[(i + 1) % p.length] as P2;
    per += Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
  }
  return per > 0 && (2 * Math.abs(areaOfP2(p))) / per > 0.005;
}

/** The corners of a polygon with a corner that repeats the one before it (or the first, at the end) left out: a zero-length edge has no side to cut by. */
function distinct(p: readonly P2[]): P2[] {
  const out: P2[] = [];
  for (const q of p) {
    const last = out[out.length - 1];
    if (last === undefined || Math.abs(last[0] - q[0]) > 1e-9 || Math.abs(last[1] - q[1]) > 1e-9) out.push(q);
  }
  while (out.length > 1 && Math.abs((out[0] as P2)[0] - (out[out.length - 1] as P2)[0]) <= 1e-9 && Math.abs((out[0] as P2)[1] - (out[out.length - 1] as P2)[1]) <= 1e-9) out.pop();
  return out;
}

/** Whether a polygon turns one way at every corner (or goes straight on, within 3 mm a metre), counter-clockwise or clockwise. */
function convexEnough(poly: readonly P2[]): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[(i + poly.length - 1) % poly.length] as P2;
    const b = poly[i] as P2;
    const c = poly[(i + 1) % poly.length] as P2;
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 3e-3 * Math.hypot(c[0] - a[0], c[1] - a[1])) continue;
    const s = cr > 0 ? 1 : -1;
    if (sign !== 0 && s !== sign) return false;
    sign = s;
  }
  return true;
}

const same = (p: P2, q: P2): boolean => Math.abs(p[0] - q[0]) < 1e-4 && Math.abs(p[1] - q[1]) < 1e-4;

/**
 * The pieces a cut left, with two that share an edge joined where they make one convex piece: a cut by a polygon with a corner that is nearly
 * straight splits a piece along that corner's line for nothing, and leaves a sliver's edge at the far side.
 */
function mergedConvex(pieces: readonly P2[][]): P2[][] {
  const out = pieces.map((q) => [...q]);
  for (let joined = true; joined; ) {
    joined = false;
    for (let i = 0; i < out.length && !joined; i++) {
      for (let j = i + 1; j < out.length && !joined; j++) {
        const a = out[i] as P2[];
        const b = out[j] as P2[];
        // An edge of a (from k to k + 1) that is an edge of b the other way round (from m + 1 to m).
        for (let k = 0; k < a.length && !joined; k++) {
          const a0 = a[k] as P2;
          const a1 = a[(k + 1) % a.length] as P2;
          const m = b.findIndex((q, mm) => same(q, a1) && same(b[(mm + 1) % b.length] as P2, a0));
          if (m < 0) continue;
          // a up to k, then b from m + 2 round to m - 1 (the shared corners once each), then a from k + 1 on.
          const tail: P2[] = [];
          for (let t = 2; t < b.length; t++) tail.push(b[(m + t) % b.length] as P2);
          const merged: P2[] = [...a.slice(0, k + 1), ...tail, ...a.slice(k + 1)];
          if (!convexEnough(merged)) continue;
          out[i] = merged;
          out.splice(j, 1);
          joined = true;
        }
      }
    }
  }
  return out;
}

/**
 * A polygon without the corners a cut left on a straight side within a hand's breadth of another corner (on the line between their neighbours, to a
 * millimetre, with a side under 12 cm): such a corner adds a sliver's edge and nothing of the ground's shape. Every other corner is kept, for the
 * height it reads.
 */
function withoutStraight(poly: readonly P2[]): P2[] {
  const out = poly.filter((q, i) => {
    const a = poly[(i + poly.length - 1) % poly.length] as P2;
    const c = poly[(i + 1) % poly.length] as P2;
    const short = Math.min(Math.hypot(q[0] - a[0], q[1] - a[1]), Math.hypot(c[0] - q[0], c[1] - q[1])) < 0.12;
    return !short || Math.abs((q[0] - a[0]) * (c[1] - q[1]) - (q[1] - a[1]) * (c[0] - q[0])) >= 1e-3 * Math.hypot(c[0] - a[0], c[1] - a[1]);
  });
  return out.length >= 3 ? out : [...poly];
}

/**
 * A convex piece turned to start at the corner its fan is cut from best: the one whose thinnest triangle is the least thin (a fan from the end of a
 * short edge the cut left makes a sliver: a thin white mark that reads as a stall's line).
 */
function fannedWell(piece: P2[]): P2[] {
  if (piece.length <= 3) return piece;
  const n = piece.length;
  let best = 0;
  let bestScore = -1;
  for (let o = 0; o < n; o++) {
    let worst = Infinity;
    const a = piece[o] as P2;
    for (let k = 1; k < n - 1; k++) {
      const b = piece[(o + k) % n] as P2;
      const c = piece[(o + k + 1) % n] as P2;
      const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      const e = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
      worst = Math.min(worst, area2 / (e * e));
    }
    if (worst > bestScore) {
      bestScore = worst;
      best = o;
    }
  }
  return [...piece.slice(best), ...piece.slice(0, best)];
}

/** `p` without `q`: convex pieces (none when `q` covers it). Both convex. */
export function subtractConvex(p: readonly P2[], q: readonly P2[]): P2[][] {
  const ring = distinct(areaOfP2(q) < 0 ? q.slice().reverse() : q);
  const out: P2[][] = [];
  let rest: P2[] = p.slice();
  for (let i = 0; i < ring.length && rest.length >= 3; i++) {
    const a = ring[i] as P2;
    const b = ring[(i + 1) % ring.length] as P2;
    const outside = clipLine(rest, a, b, false);
    if (outside.length >= 3 && thick(outside)) out.push(distinct(outside));
    rest = clipLine(rest, a, b, true);
  }
  return out;
}

/**
 * The roadway surfaces laid so far, in 8 m cells: a new one that would overlap one laid before is laid without that part, so no
 * two roadway surfaces share ground anywhere. The pavements of the junctions are laid first and keep theirs.
 */
export class RoadSet {
  private readonly cells = new Map<string, (readonly P2[])[]>();

  constructor(private readonly surf: Surface) {}

  private keys(poly: readonly P2[]): string[] {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const p of poly) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[1]);
      z1 = Math.max(z1, p[1]);
    }
    const out: string[] = [];
    for (let ix = Math.floor(x0 / 8); ix <= Math.floor(x1 / 8); ix++) for (let iz = Math.floor(z0 / 8); iz <= Math.floor(z1 / 8); iz++) out.push(`${ix},${iz}`);
    return out;
  }

  /** Notes a convex surface as laid (without drawing it). */
  note(poly: readonly P2[]): void {
    for (const k of this.keys(poly)) {
      const list = this.cells.get(k);
      if (list === undefined) this.cells.set(k, [poly]);
      else list.push(poly);
    }
  }

  /** The convex pieces of `poly` that no surface laid before covers. */
  free(poly: readonly P2[]): P2[][] {
    let pieces: P2[][] = [poly.slice()];
    const seen: (readonly P2[])[] = [];
    for (const k of this.keys(poly)) {
      for (const other of this.cells.get(k) ?? []) {
        if (seen.includes(other)) continue;
        seen.push(other);
        pieces = pieces.flatMap((p) => (shareArea(p, other, 1e-4) ? subtractConvex(p, other) : [p]));
        if (pieces.length === 0) return pieces;
      }
    }
    return pieces;
  }

  /** Lays a convex roadway tile at one lift, without the ground already laid. */
  tile(poly: readonly P2[], lift: number, colour: Rgb, over?: Over): void {
    for (const piece of this.free(poly)) {
      this.surf.flat(piece, lift, colour, over?.rank === undefined && over?.group === undefined ? { ...over, group: "base" } : over);
      this.note(piece);
    }
  }
}
