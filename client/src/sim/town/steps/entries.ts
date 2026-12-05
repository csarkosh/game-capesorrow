/**
 * The ways up to a building's doors, sized and placed: the flights of steps, a house's porch and its steps, the loading docks. The drawing
 * (`game/town/`: `buildingKit.ts`, `buildingParts.ts`, `openingsGeometry.ts`, `frontGeometry.ts`, `stairGeometry.ts`) lays what these answer,
 * and the walked ground (`field.ts`) stands on it, so a player walks on the steps that are seen.
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only.
 */
import { hash01 } from "../hash.js";
import { MUNICIPAL_DOOR_WIDTH } from "../port/places.js";
import type { Building, BuildingUse, LandmarkRole, Street } from "../types.js";
import type { BuildingLevels, FrontXf, StepGround, WallRef } from "./levels.js";
import type { Profile } from "./profile.js";

const { abs, floor, max, min, round, sqrt } = Math;

/** A step of the flight up to a door: how high one rises at most, how deep its tread is, the landing's depth at the top, and the most a flight has. */
export const STEP_RISE = 0.18;
export const STEP_TREAD = 0.3;
export const STEP_LANDING = 0.4;
export const STEP_MOST = 8;
/** How near the ground's own height the lowest step's top may stand over its footprint, metres. */
export const STEP_CLEAR = 0.03;
/** A sill this little over the ground before it is stepped over, as a kerb is: no flight. */
export const STEP_NONE = 0.22;
/** How far a flight runs past its door's jambs on either side. */
export const STEP_WIDER = 0.1;
/** How far inside its wall's ends a flight stops. */
export const STEP_END_CLEAR = 0.15;

/** The ground's height `off` metres out from a wall's face at station `s` of it. */
export type GroundOff = (s: number, off: number) => number;

/** A flight of steps on a wall: its stations along it, and each step from the lowest up, its top and how far out from the wall it reaches. `under` is where the lowest one's box starts. */
export type Flight = {
  readonly s0: number;
  readonly s1: number;
  readonly under: number;
  readonly steps: readonly { readonly top: number; readonly reach: number }[];
};

/**
 * The flight up to a door whose sill stands over the ground before it, or null where none is laid: the sill is within `STEP_NONE` of the
 * ground and `least` is 0, or the wall has no room. As many steps as the rise needs at `STEP_RISE` each (at least `least`, at most `STEP_MOST`).
 */
export function doorFlight(length: number, from: number, to: number, sill: number, groundAt: GroundOff, least = 0): Flight | null {
  // Inside the wall's ends, so that the flight's ends never lie in the plane of what stands at the corner: the side wall's own face, the next
  // building's, a fence run out from the corner along the lot line.
  const s0 = max(from, STEP_END_CLEAR);
  const s1 = min(to, length - STEP_END_CLEAR);
  if (s1 - s0 < 0.3) return null;
  const lowest = (off: number): number => min(sill, groundAt(s0, off), groundAt((s0 + s1) / 2, off), groundAt(s1, off));
  const reachOf = (n: number): number => STEP_LANDING + STEP_TREAD * (n - 1);
  if (sill - lowest(reachOf(1)) < STEP_NONE && least === 0) return null;
  // As many steps as the rise to the ground at the flight's outer edge needs: where the ground falls away from the wall, more steps reach
  // further out, to lower ground, so the count is found by stepping out until it holds.
  let n = max(1, least);
  for (let k = 0; k < STEP_MOST; k++) {
    const want = max(1, least, min(STEP_MOST, round((sill - lowest(reachOf(n))) / STEP_RISE)));
    if (want <= n) break;
    n = want;
  }
  const foot = lowest(reachOf(n));
  const each = max(sill - foot, 0.12 * n) / n;
  const reach = reachOf(n);
  // The lowest step's top is never within `STEP_CLEAR` of the ground's own plane over its footprint (a flat face of the walk at the same height as the
  // step's top is faces the depth buffer cannot tell apart): where the ground has come up to it, it is raised clear of the highest ground near it (not
  // past the step above, or the landing's own height less a hand).
  const tops: number[] = [];
  for (let k = 0; k < n; k++) tops.push(sill - (n - 1 - k) * each);
  if (n > 1 || sill - foot > 0.2) {
    const lowTop = tops[0] as number;
    let near = -Infinity;
    for (const s of [s0, (s0 + s1) / 2, s1]) for (const f of [0.05, reach / 3, (2 * reach) / 3, reach]) {
      const g2 = groundAt(s, f);
      if (abs(g2 - lowTop) < STEP_CLEAR) near = max(near, g2);
    }
    if (near > -Infinity) tops[0] = min(near + STEP_CLEAR + 0.01, (n > 1 ? (tops[1] as number) : sill) - 0.06);
  }
  // Nor is it under the ground at its outer edge (where the land climbs a kerb's height at the flight's foot, a step sunk under it would be walked down
  // into with a hop): it stands as high as that ground, not past the step above, or the landing's own height less a hand.
  const edge = (n > 1 ? (tops[1] as number) : sill) - 0.06;
  if ((tops[0] as number) < min(foot, edge)) tops[0] = min(foot, edge);
  const steps: { top: number; reach: number }[] = [];
  for (let k = 0; k < n; k++) steps.push({ top: tops[k] as number, reach: STEP_LANDING + STEP_TREAD * (n - 1 - k) });
  return { s0, s1, under: min(foot, lowest(0.05), lowest(reach / 2)) - 0.1, steps };
}

/** The stations `[s0, s1]` of what stands before doors on one wall, joined where two meet or overlap, in order along it: one flight for two doors side by side. */
export function joinSpans(spans: readonly (readonly [number, number])[]): [number, number][] {
  const sorted = [...spans].sort((p, q) => p[0] - q[0]);
  const joined: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = joined[joined.length - 1];
    if (last !== undefined && a <= last[1] + 0.05) last[1] = max(last[1], b);
    else joined.push([a, b]);
  }
  return joined;
}

/** A station of the front's frame as a station of its wall, which may run the other way. */
export function stationOn(w: WallRef, xf: FrontXf, s: number): number {
  return (xf.ox + xf.tx * s - w.ax) * w.tx + (xf.oz + xf.tz * s - w.az) * w.tz;
}

/** The flights' stations before the doors of a front of units: each unit's street door and the stair door, as wall stations, `STEP_WIDER` past each jamb. */
export function unitDoorSpans(use: BuildingUse, w: WallRef, xf: FrontXf): [number, number][] {
  const spans: [number, number][] = [];
  const add = (s: number, width: number): void => {
    const a = stationOn(w, xf, s - width / 2);
    const c = stationOn(w, xf, s + width / 2);
    spans.push([min(a, c) - STEP_WIDER, max(a, c) + STEP_WIDER]);
  };
  for (const u of use.units) add(u.door.s, u.door.width);
  if (use.stair !== null) add(use.stair.s, use.stair.width);
  return joinSpans(spans);
}

/** The one street door of a front with no units and no dwelling's records: its centre and width, and its flight's stations and least steps. */
export function plainDoor(b: Building, w: WallRef, profile: Profile): { s: number; width: number; from: number; to: number; least: number } {
  const church = profile === "church";
  // The municipal building's door is a pair, centred under the portico (`landmarkTouch`), with a step or two, wide and a little out of true.
  const hall = b.kind === "municipal building";
  const width = hall ? MUNICIPAL_DOOR_WIDTH : church ? 1.8 : 1.1;
  const s = w.length / 2 + (hash01(b.id, 480) - 0.5) * (church || hall ? 0 : w.length * 0.3);
  const a = s - width / 2;
  const c = s + width / 2;
  if (!hall) return { s, width, from: a - STEP_WIDER, to: c + STEP_WIDER, least: 0 };
  return { s, width, from: a - 0.35 + (hash01(b.id, 490) - 0.5) * 0.3, to: c + 0.35 + (hash01(b.id, 491) - 0.5) * 0.3, least: 2 };
}

/** A warehouse's, shed's or fire hall's front: its big door (centre and width), and the man door's centre beside it or null where the wall has no room. */
export function industrialDoors(b: Building, w: WallRef): { s: number; width: number; man: number | null } {
  const width = min(b.kind === "fire hall" ? 3.4 : 3.6, w.length * 0.6);
  const s = w.length / 2 + (hash01(b.id, 485) - 0.5) * w.length * 0.35;
  const man = s + width / 2 + 1.2;
  return { s, width, man: man + 0.6 < w.length ? man : null };
}

/** A block of concrete a door opens on: its stations, how far out it reaches, its top and where its box starts. */
export type Dock = { readonly s0: number; readonly s1: number; readonly reach: number; readonly top: number; readonly under: number };

/**
 * The loading dock at a front's big door, where the floor stands over the ground before it (a front on a slope keeps its floor level): a block of
 * concrete at the floor's height, down into the ground wherever its footprint is lowest. Null where the floor is within `STEP_NONE` of the ground.
 */
export function frontDock(w: WallRef, s0: number, s1: number, floorY: number, groundAt: GroundOff): Dock | null {
  const reach = min(1.8, max(1.2, w.length * 0.1));
  let lowest = Infinity;
  for (const s of [s0 - 0.3, (s0 + s1) / 2, s1 + 0.3]) for (const off of [0.05, reach / 2, reach]) lowest = min(lowest, groundAt(s, off));
  return floorY - lowest >= STEP_NONE ? { s0: s0 - 0.3, s1: s1 + 0.3, reach, top: floorY, under: lowest - 0.1 } : null;
}

/** Whether a fence of the plan runs within `reach` metres of a point of the world (a platform or a pad is not laid where a fence stands, whose posts would lie in its faces). */
export function fenceWithin(g: Pick<StepGround, "plan" | "anchor">, x: number, z: number, reach: number): boolean {
  const px = x - g.anchor.x;
  const pz = z - g.anchor.z;
  for (const f of g.plan.props.fences) {
    const ex = f.bx - f.ax;
    const ez = f.bz - f.az;
    const l2 = ex * ex + ez * ez;
    const t = l2 < 1e-9 ? 0 : max(0, min(1, ((px - f.ax) * ex + (pz - f.az) * ez) / l2));
    const dx = px - (f.ax + ex * t);
    const dz = pz - (f.az + ez * t);
    if (dx * dx + dz * dz < reach * reach) return true;
  }
  return false;
}

/** An opening of a wall: its stations and its heights. */
export type Opening = { readonly s0: number; readonly s1: number; readonly y0: number; readonly y1: number };

/**
 * The openings of a wall that is not the front (nor against a neighbour): a few windows, each with the seed and the number it was drawn with, and on
 * the back a door, and on a warehouse's, a shop's or a big store's back a loading door with its platform. The windows come first: a door is not laid over one.
 */
export function sideOpenings(
  g: StepGround,
  b: Building,
  o: { readonly w: WallRef; readonly at: number; readonly back: boolean; readonly units: boolean; readonly floorY: number; readonly wallTop: number; readonly profile: Profile },
): { windows: readonly { readonly k: number; readonly hole: Opening }[]; door: Opening | null; dock: Opening | null; platform: Dock | null } {
  const { w, back, floorY, wallTop, profile } = o;
  const seed = b.id * 7 + o.at;
  const storeys = max(1, b.storeys);
  const fh = (wallTop - floorY) / storeys;
  const taken: Opening[] = [];
  const windows: { k: number; hole: Opening }[] = [];
  const maxN = profile === "industrial" ? 2 : profile === "church" ? floor(w.length / 3) : min(4, floor(w.length / 4));
  let n = floor(hash01(seed, 461) * (maxN + 1));
  if (profile === "church") n = max(2, floor(w.length / 3.2));
  if (o.units && b.storeys > 1 && !back) n = max(n, 1);
  // Each at its own station, size and storey; a second storey has fewer.
  for (let k = 0; k < n; k++) {
    const s = profile === "church" ? (w.length * (k + 0.5)) / n : 1 + (w.length - 2) * ((k + hash01(seed * 3 + k, 462) * 0.7) / max(1, n));
    const storey = profile === "industrial" ? 0 : min(storeys - 1, floor(hash01(seed * 5 + k, 463) * storeys));
    const ww = profile === "church" ? 0.9 : 0.7 + hash01(seed * 7 + k, 464) * 0.5;
    const wh = profile === "church" ? 2.4 : profile === "industrial" ? 0.8 : 0.9 + hash01(seed * 11 + k, 465) * 0.5;
    const y0 = profile === "industrial" ? floorY + 2.6 : floorY + storey * fh + (profile === "church" ? 1.2 : 0.95 + hash01(seed * 13 + k, 466) * 0.3);
    if (y0 + wh > wallTop - 0.3) continue;
    if (g.heightAt(w.ax + w.tx * s, w.az + w.tz * s) > y0 - 0.2) continue;
    const hole = { s0: s - ww / 2, s1: s + ww / 2, y0, y1: y0 + wh };
    if (taken.some((h) => h.s0 < hole.s1 + 0.3 && h.s1 > hole.s0 - 0.3)) continue;
    taken.push(hole);
    windows.push({ k, hole });
  }
  if (!back || w.length <= 3) return { windows, door: null, dock: null, platform: null };
  const s = 1.2 + hash01(seed, 470) * (w.length - 2.4);
  const door = { s0: s - 0.5, s1: s + 0.5, y0: floorY, y1: floorY + 2.05 };
  if (taken.some((h) => h.s0 < door.s1 + 0.4 && h.s1 > door.s0 - 0.4)) return { windows, door: null, dock: null, platform: null };
  taken.push(door);
  if (b.kind !== "warehouse" && b.kind !== "storefront" && b.kind !== "big-box store") return { windows, door, dock: null, platform: null };
  const s2 = door.s1 + 1.6;
  // (The dock door's jamb stands 0.4 m or more in from the wall's end: not on the corner's plane, nor past it.)
  if (s2 + 2.8 >= w.length) return { windows, door, dock: null, platform: null };
  const dock = { s0: s2, s1: s2 + 2.4, y0: floorY + 0.9, y1: floorY + 3.0 };
  // The platform (1.8 m out, 3 m wide) is not laid where a bin or a pile of gear of the yard stands in its place: there is no dock door there.
  const mx = w.ax + w.tx * (s2 + 1.2) + w.nx * 0.9 - g.anchor.x;
  const mz = w.az + w.tz * (s2 + 1.2) + w.nz * 0.9 - g.anchor.z;
  const near = (x: number, z: number, r: number): boolean => (x - mx) * (x - mx) + (z - mz) * (z - mz) < r * r;
  if (g.plan.props.bins.some((q) => near(q.x, q.z, 2.6)) || g.plan.props.gear.some((q) => near(q.x, q.z, 2.3))) return { windows, door, dock: null, platform: null };
  // Nor where a fence stands within the platform's reach (its posts would lie against the platform's ends).
  if (fenceWithin(g, mx + g.anchor.x, mz + g.anchor.z, 2.4)) return { windows, door, dock: null, platform: null };
  if (taken.some((h) => h.s0 < dock.s1 + 0.3 && h.s1 > dock.s0 - 0.3)) return { windows, door, dock: null, platform: null };
  // The platform: a block of concrete at the dock door's sill.
  const under = g.heightAt(w.ax + w.tx * s2 + w.nx * 1.2, w.az + w.tz * s2 + w.nz * 1.2) - 0.1;
  return { windows, door, dock, platform: { s0: dock.s0 - 0.3, s1: dock.s1 + 0.3, reach: 1.8, top: dock.y0, under } };
}

/** Whether a home has a porch of its own (a deck, posts and a roof of its own at the door: `buildingParts.ts`), which a wall light by the door would stand inside. */
export function hasPorch(b: Building): boolean {
  return b.era >= 1900 && b.era < 1950 && hash01(b.id, 501) < 0.6;
}

/** A house's porch: its stations and depth, the deck's top, whether it was closed in, the way in (its centre and half width), and the steps up to the deck. */
export type Porch = {
  readonly s0: number;
  readonly s1: number;
  readonly depth: number;
  readonly deck: number;
  readonly closed: boolean;
  readonly gapAt: number;
  readonly gapHalf: number;
};

/** What stands at a house's front door, at wall station `s`: a porch and the steps up to its deck (none where the ground is near it), or a flight from the wall. Every home has one or the other. */
export function houseEntry(g: StepGround, b: Building, front: WallRef, xf: FrontXf, doorS: number, frontFloorY: number): { s: number; porch: Porch | null; flight: Flight } {
  const s = stationOn(front, xf, doorS);
  const groundAt: GroundOff = (t, off) => g.heightAt(front.ax + front.tx * t + front.nx * off, front.az + front.tz * t + front.nz * off);
  if (hasPorch(b)) {
    const depth = 1.7;
    const width = min(front.length - 0.6, 3.6);
    const s0 = max(0.2, s - width / 2);
    const s1 = min(front.length - 0.2, s0 + width);
    // A porch is not built where a pile of the yard's gear stands in its place (a stack of pallets would stand through its deck): the house has steps only.
    const gear = g.plan.props.gear.some((o) => {
      const gx = o.x + g.anchor.x - front.ax;
      const gz = o.z + g.anchor.z - front.az;
      const gs = gx * front.tx + gz * front.tz;
      const go = gx * front.nx + gz * front.nz;
      return gs > s0 - 0.8 && gs < s1 + 0.8 && go > -0.8 && go < depth + 0.8;
    });
    if (!gear) {
      const deck = frontFloorY + 0.05;
      // The way in: a gap before the door, as near the door's station as the porch's posts leave room for.
      const gapAt = s1 - s0 > 1.7 ? max(s0 + 0.8, min(s1 - 0.8, s)) : (s0 + s1) / 2;
      const gapHalf = min(0.55, (s1 - s0) / 2 - 0.2);
      // The steps up to the deck, at the gap: as many as the ground before the porch needs (it may fall away from the house), each a slab on the one below.
      const up = max(0, deck - groundAt(gapAt, depth + 0.5));
      const n = max(0, min(6, round(up / 0.18) - 1));
      const each = up / (n + 1);
      const steps: { top: number; reach: number }[] = [];
      for (let k = 0; k < n; k++) steps.push({ top: deck - (n - k) * each, reach: depth + 0.3 * (n - k) });
      const under = n === 0 ? deck : min(deck - (n + 1) * each, groundAt(gapAt, depth), groundAt(gapAt, depth + 0.3 * n)) - 0.08;
      const flight = { s0: gapAt - gapHalf - 0.05, s1: gapAt + gapHalf + 0.05, under, steps };
      return { s, porch: { s0, s1, depth, deck, closed: hash01(b.id, 502) < 0.17, gapAt, gapHalf }, flight };
    }
  }
  // Steps: as many as the ground needs, in concrete or timber, with a stoop at the top.
  const rise = max(0, frontFloorY - groundAt(s, 1.0));
  const n = max(1, min(6, round((rise + 0.1) / 0.18)));
  const steps: { top: number; reach: number }[] = [];
  for (let k = 0; k < n; k++) steps.push({ top: frontFloorY - (n - k - 1) * (rise / n), reach: 0.3 * (n - k) + 0.1 });
  return { s, porch: null, flight: { s0: s - 0.6, s1: s + 0.6, under: frontFloorY - rise - 0.02, steps } };
}

/** The landmark church's steeple over its front, as a square tower `half` to a side about (cx, cz), its doors' sill, their half width, and the stoop before them. */
export function steepleOf(g: StepGround, lv: Pick<BuildingLevels, "baseY" | "floorY">, front: WallRef): { cx: number; cz: number; half: number; sill: number; doorHalf: number; w: WallRef; flight: Flight } {
  const half = min(1.7, front.length / 2 - 0.3);
  const { tx, tz, nx, nz } = front;
  const cx = front.ax + tx * front.length * 0.5 + nx * 0.2;
  const cz = front.az + tz * front.length * 0.5 + nz * 0.2;
  // The sill of the doors: a step over the ground before the tower, as the building's own street door is.
  let before = -Infinity;
  for (let k = 0; k <= 4; k++) before = max(before, g.heightAt(cx + tx * half * (k / 2 - 1) + nx * (half + 1), cz + tz * half * (k / 2 - 1) + nz * (half + 1)));
  const sill = max(lv.baseY + 0.3, min(lv.floorY, before + 0.12));
  const doorHalf = min(0.85, half - 0.35);
  const w: WallRef = { ax: cx - tx * half + nx * half, az: cz - tz * half + nz * half, tx, tz, nx, nz, length: 2 * half };
  // The stoop: a slab of concrete and, where the ground is lower, a step down from it.
  const ground = g.heightAt(cx + nx * (half + 0.6), cz + nz * (half + 0.6));
  const steps = sill - ground > 0.24 ? [{ top: sill - (sill - ground) / 2, reach: 1.35 }, { top: sill, reach: 1.0 }] : [{ top: sill, reach: 1.0 }];
  return { cx, cz, half, sill, doorHalf, w, flight: { s0: half - doorHalf - 0.35, s1: half + doorHalf + 0.35, under: min(ground, sill) - 0.15, steps } };
}

/** One tread of a public stair: from where to where along it, its top, and where its box starts. */
export type Tread = { readonly from: number; readonly to: number; readonly top: number; readonly under: number };
/** A public stair, from `a` to `b` of its street in the world: the unit direction, its half width, and its treads in order. */
export type PublicStair = { readonly ax: number; readonly az: number; readonly ux: number; readonly uz: number; readonly length: number; readonly half: number; readonly treads: readonly Tread[] };

/** A public stair's step: its rise, and the least run of a tread, metres. */
export const STAIR_RISE = 0.17;
export const STAIR_RUN = 0.3;
/** How far a tread's top stands over the highest ground under it, metres: clear of the flat ground laid 1 to 3 cm over the land (a junction's pavement, a sidewalk), whose faces it would fight. */
const STAIR_CLEAR = 0.08;
/** How deep a tread's box is at least, metres, and how far it stands in the lowest ground under it. */
const STAIR_FOOTING = 0.6;
const STAIR_SUNK = 0.1;

/**
 * The treads of a stair street, or null where it is too short to be one. They follow the land: each runs on until the ground under it has changed by
 * a step's rise, so a stair over a hump climbs it and comes down, and none is buried in the hill or stands off it.
 */
export function publicStair(g: { readonly anchor: StepGround["anchor"]; heightAt(x: number, z: number): number }, st: Street): PublicStair | null {
  return stairOver(g, g.anchor.x + st.a.x, g.anchor.z + st.a.z, g.anchor.x + st.b.x, g.anchor.z + st.b.z, st.roadway / 2);
}

/**
 * The treads of a stair from (ax, az) to (bx, bz) in the world, `half` wide each side of its line, that follow the ground as a public stair's do (the highway's beach stair is laid by the same rule): null where it is no longer than a metre.
 */
export function stairOver(g: { heightAt(x: number, z: number): number }, ax: number, az: number, bx: number, bz: number, half: number): PublicStair | null {
  const length = sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
  if (!(length > 1)) return null;
  const ux = (bx - ax) / length;
  const uz = (bz - az) / length;
  const n = floor(length / STAIR_RUN);
  // The highest and the lowest ground across the stair at each of the least treads' edges.
  const high: number[] = [];
  const low: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = (length * i) / n;
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of [-1, -0.5, 0, 0.5, 1]) {
      const h = g.heightAt(ax + ux * s - uz * half * c, az + uz * s + ux * half * c);
      hi = max(hi, h);
      lo = min(lo, h);
    }
    high.push(hi);
    low.push(lo);
  }
  const treads: Tread[] = [];
  let i = 0;
  while (i < n) {
    let hi = max(high[i] as number, high[i + 1] as number);
    let least = min(high[i] as number, high[i + 1] as number);
    let lo = min(low[i] as number, low[i + 1] as number);
    let j = i + 1;
    while (j < n) {
      const next = high[j + 1] as number;
      if (max(hi, next) - min(least, next) > STAIR_RISE) break;
      hi = max(hi, next);
      least = min(least, next);
      lo = min(lo, low[j + 1] as number);
      j++;
    }
    const top = hi + STAIR_CLEAR;
    treads.push({ from: (length * i) / n, to: (length * j) / n, top, under: min(top - STAIR_FOOTING, lo - STAIR_SUNK) });
    i = j;
  }
  return { ax, az, ux, uz, length, half, treads };
}

/** Which landmark a building is, or null. */
export function roleOf(plan: StepGround["plan"], building: number): LandmarkRole | null {
  for (const l of plan.landmarks) if (l.building === building) return l.role;
  return null;
}
