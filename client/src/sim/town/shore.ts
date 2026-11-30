/**
 * What the plan may know of the ground: the shoreline and the highway as functions of z, read from
 * a `TownSite`'s samples, and the few facts the history is built on (the shore's own line).
 */
import { nearestBearing, type Bearing } from "./bearings.js";
import type { Vec, Poly } from "./geom.js";
import type { EstuarySite, Run, TownSite } from "./site.js";

function sampleAt(site: TownSite, arr: readonly number[], z: number): number {
  const f = (z - site.z0) / site.step;
  const last = arr.length - 1;
  if (f <= 0) return arr[0]!;
  if (f >= last) return arr[last]!;
  const i = Math.floor(f);
  const t = f - i;
  return arr[i]! + (arr[i + 1]! - arr[i]!) * t;
}

/** The shoreline's x at z (linear between samples). */
export function shoreAt(site: TownSite, z: number): number {
  return sampleAt(site, site.shoreX, z);
}

/** The highway's centre line's x at z. */
export function roadAt(site: TownSite, z: number): number {
  return sampleAt(site, site.roadX, z);
}

/** The highest z the site's samples reach. */
export function zEnd(site: TownSite): number {
  return site.z0 + (site.shoreX.length - 1) * site.step;
}

/** The shoreline as points no more than about 5 m apart, from south to north. */
export function shoreLine(site: TownSite): Vec[] {
  const out: Vec[] = [];
  const n = site.shoreX.length;
  const sub = Math.max(1, Math.floor(site.step / 5) + 1);
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < sub; k++) {
      const z = site.z0 + (i + k / sub) * site.step;
      out.push({ x: shoreAt(site, z), z });
    }
  }
  out.push({ x: site.shoreX[n - 1]!, z: zEnd(site) });
  return out;
}

/** Least-squares slope dx/dz of the shoreline over z in [zlo, zhi]. */
export function shoreSlope(site: TownSite, zlo: number, zhi: number): number {
  let n = 0;
  let sz = 0;
  let sx = 0;
  let szz = 0;
  let szx = 0;
  for (let i = 0; i < site.shoreX.length; i++) {
    const z = site.z0 + i * site.step;
    if (z < zlo || z > zhi) continue;
    const x = site.shoreX[i]!;
    n++;
    sz += z;
    sx += x;
    szz += z * z;
    szx += z * x;
  }
  const den = n * szz - sz * sz;
  return n < 2 || den === 0 ? 0 : (n * szx - sz * sx) / den;
}

export type ShoreFacts = {
  /** The highway's direction through the town at the anchor (z within 150 m), as the nearest grid bearing. */
  readonly roadBearing: Bearing;
  /** The z of the cove's middle: the middle of the stretch where the shore stands furthest inland near the anchor. */
  readonly coveZ: number;
};

/** The highway's slope dx/dz by least squares over z in [zlo, zhi]. */
export function roadSlope(site: TownSite, zlo: number, zhi: number): number {
  let n = 0;
  let sz = 0;
  let sx = 0;
  let szz = 0;
  let szx = 0;
  for (let i = 0; i < site.roadX.length; i++) {
    const z = site.z0 + i * site.step;
    if (z < zlo || z > zhi) continue;
    const x = site.roadX[i]!;
    n++;
    sz += z;
    sx += x;
    szz += z * z;
    szx += z * x;
  }
  const den = n * szz - sz * sz;
  return n < 2 || den === 0 ? 0 : (n * szx - sz * sx) / den;
}

/** On a coast with an estuary the old plat's cove is on one side of the mouth: its search starts this far from the axis (the mouth is kept clear to `MOUTH_CLEAR`) and reaches this much further, metres. */
export const ESTUARY_COVE_FROM = 105;
export const ESTUARY_COVE_REACH = 360;

/** The slope and height a grid node must stand within to count as room for the old plat (the land's own rule, `land.ts`: `LAND_SLOPE`, `LAND_MIN_HEIGHT`). */
const ROOM_SLOPE = 0.14;
const ROOM_HEIGHT = 0.5;

/** How much buildable ground a side of the river's mouth has to take the old plat: grid nodes (8 m) between the shore and the made ground's reach inland of the highway, within the cove's search band. */
function coveRoom(site: TownSite, sg: 1 | -1): number {
  const g = site.ground;
  const est = site.estuary;
  if (g === undefined || est === undefined) return 0;
  let n = 0;
  for (let iz = 1; iz < g.nz - 1; iz++) {
    const z = g.z0 + iz * g.step;
    const d = (z - est.axisZ) * sg;
    if (d < ESTUARY_COVE_FROM || d > ESTUARY_COVE_FROM + ESTUARY_COVE_REACH + 120) continue;
    const reach = roadAt(site, z) + site.inland;
    for (let ix = 1; ix < g.nx - 1; ix++) {
      const x = g.x0 + ix * g.step;
      if (x > reach) break;
      const h = g.h[ix * g.nz + iz] as number;
      if (h < ROOM_HEIGHT) continue;
      const dx = ((g.h[(ix + 1) * g.nz + iz] as number) - (g.h[(ix - 1) * g.nz + iz] as number)) / (2 * g.step);
      const dz = ((g.h[ix * g.nz + iz + 1] as number) - (g.h[ix * g.nz + iz - 1] as number)) / (2 * g.step);
      if (Math.sqrt(dx * dx + dz * dz) <= ROOM_SLOPE) n++;
    }
  }
  return n;
}

/**
 * What the history is built on: the highway's own line at the cove, and where the cove's middle is. The cove is where the shore stands furthest inland near the anchor; on a coast with an estuary
 * the anchor is the river's mouth, which the old plat keeps clear of, so the cove is looked for on the side of it (north or south) with the more buildable ground between the shore and the made ground's reach, from
 * `ESTUARY_COVE_FROM` to `ESTUARY_COVE_FROM + ESTUARY_COVE_REACH` metres from the axis, and the highway's line is its own there.
 */
export function analyseShore(site: TownSite): ShoreFacts {
  let zLo = -220;
  let zHi = 220;
  if (site.estuary !== undefined) {
    // The side with the more buildable land between the shore and a little past the highway.
    const sg: 1 | -1 = coveRoom(site, -1) > coveRoom(site, 1) ? -1 : 1;
    const a = site.estuary.axisZ + sg * ESTUARY_COVE_FROM;
    const b = site.estuary.axisZ + sg * (ESTUARY_COVE_FROM + ESTUARY_COVE_REACH);
    zLo = Math.min(a, b);
    zHi = Math.max(a, b);
  }
  let best = -Infinity;
  for (let i = 0; i < site.shoreX.length; i++) {
    const z = site.z0 + i * site.step;
    if (z >= zLo && z <= zHi && site.shoreX[i]! > best) best = site.shoreX[i]!;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < site.shoreX.length; i++) {
    const z = site.z0 + i * site.step;
    if (z >= zLo && z <= zHi && site.shoreX[i]! >= best - 25) {
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
  }
  const coveZ = (lo + hi) / 2;
  const roadZ = site.estuary === undefined ? 0 : coveZ;
  return { roadBearing: nearestBearing(roadSlope(site, roadZ - 150, roadZ + 150), 1), coveZ };
}

/** Does a point stand on land, at least `margin` m inland of the shoreline? */
export function onLand(site: TownSite, p: Vec, margin = 0): boolean {
  return p.x >= shoreAt(site, p.z) + margin;
}

/** Does a whole polygon stand on land (corners, and points along the edges every 2.5 m)? */
export function polyOnLand(site: TownSite, poly: Poly, margin = 0): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    const steps = Math.max(1, Math.floor(len / 2.5));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (!onLand(site, { x: a.x + dx * t, z: a.z + dz * t }, margin)) return false;
    }
  }
  return true;
}

/** Seaward of the narrows the channel through the beach eases from the water's width under the bridge to the channel's, over this many metres. */
export const ESTUARY_MOUTH_EASE = 60;

/** The x of the estuary's last station (the head of tide plus 200 m). */
export function estuaryEnd(est: EstuarySite): number {
  return est.x0 + (est.waterN.length - 1) * est.step;
}

/** A line of the estuary's stations at x (linear between stations); undefined seaward of the narrows and inland of the last station. */
export function estuaryLineAt(est: EstuarySite, line: readonly number[], x: number): number | undefined {
  const f = (x - est.x0) / est.step;
  const last = line.length - 1;
  if (f < 0 || f > last) return undefined;
  const i = Math.min(last - 1, Math.floor(f));
  const t = f - i;
  return line[i]! + (line[i + 1]! - line[i]!) * t;
}

/** Is x within the estuary's stations (the narrows to the last station)? A site with no estuary has none. */
export function inEstuaryReach(site: TownSite, x: number): boolean {
  const est = site.estuary;
  return est !== undefined && x >= est.x0 && x <= estuaryEnd(est);
}

/** The z of a bank's waterline at x (+1 north, -1 south), or undefined outside the stations. */
export function waterlineAt(site: TownSite, bank: 1 | -1, x: number): number | undefined {
  const est = site.estuary;
  return est === undefined ? undefined : estuaryLineAt(est, bank === 1 ? est.waterN : est.waterS, x);
}

/** The z of a bank's top at x. */
export function bankTopAt(site: TownSite, bank: 1 | -1, x: number): number | undefined {
  const est = site.estuary;
  return est === undefined ? undefined : estuaryLineAt(est, bank === 1 ? est.topN : est.topS, x);
}

/** The z of the floor's foot on a bank at x. */
export function footAt(site: TownSite, bank: 1 | -1, x: number): number | undefined {
  const est = site.estuary;
  return est === undefined ? undefined : estuaryLineAt(est, bank === 1 ? est.footN : est.footS, x);
}

/** A bank's longest straight run (within 2 m of a line), or undefined on a coast with no estuary. */
export function straightRunOf(site: TownSite, bank: 1 | -1): Run | undefined {
  const est = site.estuary;
  return est === undefined ? undefined : bank === 1 ? est.straight.N : est.straight.S;
}

/** The half width of the channel through the beach at x seaward of the narrows (the water's under the bridge at the narrows, the channel's from `ESTUARY_MOUTH_EASE` out), by a smooth ease. */
export function mouthHalfAt(est: EstuarySite, x: number): number {
  const t = Math.max(0, Math.min(1, (est.x0 - x) / ESTUARY_MOUTH_EASE));
  return est.bridge.waterHalf + (est.channel.half - est.bridge.waterHalf) * (t * t * (3 - 2 * t));
}
