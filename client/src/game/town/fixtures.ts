/**
 * The lamps that stand on the walls of the town's working buildings, and the lamps over a gas station's pumps: which there are, where each hangs, when it burns and what it throws. Pure: no engine, no DOM.
 *
 * Outside the downtown nobody lights the fronts but their owners: a garage, a big-box store, a self storage, a freight depot, a machine shop and a transit shed each keep a wall lamp over every working door burning
 * all night (a security light, from dusk to dawn, each on its own photocell step as the street's lamps are); a motel keeps one under its walkway's roof over every second door, all night; a restaurant's door lamp follows the
 * restaurant's hours; a gas station's canopy has its underside lit and throws a pool on the forecourt by the station's hours; the passenger depot's platform lamp burns until the railroad's last train (its own step, from
 * 21:00 to midnight where the depot is open and at 21:00 where it is shut), and its waiting-room window with it; the Coast Guard's station keeps a porch lamp, a lit watch room, the cupola's light, a lamp over the boat bay's doors
 * and one at the ramp's head all night. A shut, vacant or ruined building has none of these (the railroad's platform lamp aside).
 *
 * A fixture is a record of where (a wall, a station along it, a height and how far it stands out) and when; `fixturePoint` says where the lens is in the world from the building's levels, which the drawing (`fixtureGeometry.ts`)
 * and the lamp list (`props/lamps.ts`) both read, so that the lens drawn and the light thrown are in one place. The lamp it throws is a lamp of the list's `porch` kind: it reaches the eye as a porch light does, and
 * takes its slot by reach (`lampLight.ts`).
 */
import { bearingU, bearingV } from "../../sim/town/bearings.js";
import { buildingLevels, roofHeights, type BuildingLevels } from "../../sim/town/steps/levels.js";
import type { Building, Unit } from "../../sim/town/types.js";
import { OFF_FIRST_HOUR, OFF_STEPS, ON_STEPS, OFF_STEP_HOURS, UNTIL_DAWN, nightCode, unitHours, type Hours } from "./hours.js";
import type { Lamp } from "./lampLight.js";
import { hash01, type Rgb } from "./meshBuilder.js";
import type { TownGround } from "./townTypes.js";

/** What a fixture is: a lamp over a door, at the end of a long front, under a walkway's roof, over a gas station's pumps, under a platform's eave, on a post (the ramp's head), the cupola's light, a lit window. */
export type FixtureKind = "door" | "end" | "walk" | "canopy" | "eave" | "post" | "cupola" | "window";

export type Fixture = {
  readonly building: number;
  readonly kind: FixtureKind;
  /** The wall it hangs on (an index into the building's sides) and its station along that wall from the wall's start, metres. */
  readonly wall: number;
  readonly s: number;
  /** The lens's height over the floor (the front's floor for the front wall), and how far the housing stands out of the wall. */
  readonly y: number;
  readonly out: number;
  /** The code the lens glows by in the drawing: a night code (all night, until a last hour, or until a unit's closing: `hoursNightCode`). */
  readonly code: number;
  /** The lamp it throws: its own night code (the lens's), colour, range and strength; `hours` is always null (a lamp's hours are its code's). */
  readonly lampCode: number;
  readonly hours: Hours | null;
  readonly colour: Rgb;
  readonly range: number;
  readonly strength: number;
  /** For a post or a cupola: the lens's world place and the wall's frame are not a wall's, so the place is given. */
  readonly at?: { readonly x: number; readonly y: number; readonly z: number };
  /** For a canopy: the half sizes of the lit panel under it (along the wall, across it). */
  readonly panel?: readonly [number, number];
};

const SODIUM: Rgb = [1, 0.62, 0.26];
const WHITE: Rgb = [0.88, 0.94, 1];
/** A wall lamp's reach and strength: a porch light's is 5 m and 0.5; a work lamp is brighter and throws further. */
export const WALL_LAMP = { range: 8, strength: 0.8 };
export const WALK_LAMP = { range: 6.5, strength: 0.7 };
export const CANOPY_LAMP = { range: 13, strength: 0.8 };

const kindOf = (id: number): Rgb => (hash01(id, 880) < 0.3 ? WHITE : SODIUM);
/** The codes of the Coast Guard's station's two lights that burn all night: the cupola's lamp (0) and the watch room's window (1). */
export const stationCode = (b: Building, k: 0 | 1): number => nightCode(6 + Math.floor(hash01(b.id * 13 + 20 + k, 881) * 8), UNTIL_DAWN);

/**
 * The night code of a lamp that follows a unit's hours: on from its own step at dusk, off at the quarter hour of the unit's closing (a night code's off-steps run from 20:00 to 02:30; a close by 20:00 is never lit, one after 02:30 or none, at dawn). The standing layer's material decodes
 * the night band and not the sign band (`signNightCode`), so a lens in that layer follows hours in the night band.
 */
export function hoursNightCode(hours: Hours, id: number, k: number): number {
  const on = 6 + Math.floor(hash01(id * 13 + k, 881) * 8);
  if (hours === "always") return nightCode(on, UNTIL_DAWN);
  const close = hours.close < 12 ? hours.close + 24 : hours.close;
  if (close - OFF_FIRST_HOUR > (OFF_STEPS - 2) * OFF_STEP_HOURS) return nightCode(on, UNTIL_DAWN);
  // (A unit that shuts before 20:00 has its lamp out all night: a pair whose off is before its on is never lit.)
  if (close <= OFF_FIRST_HOUR) return nightCode(ON_STEPS - 1, 0);
  return nightCode(on, Math.max(1, Math.round((close - OFF_FIRST_HOUR) / OFF_STEP_HOURS)));
}

/** The night code of a lamp that burns from its own step at dusk to dawn. */
const allNight = (id: number, k: number): number => nightCode(6 + Math.floor(hash01(id * 13 + k, 881) * 8), UNTIL_DAWN);

/** The buildings whose fronts keep a wall lamp over each unit's door all night. */
const DOOR_ALL_NIGHT: readonly Building["kind"][] = ["garage", "big-box store", "warehouse"];
/** The working port's buildings, each with a lamp (two on a long front) over its working door or doors. */
const WORKS: readonly Building["kind"][] = ["machine shop", "marine supply", "freight depot", "substation", "harbour office", "cannery", "ice house", "boat shed", "net shed"];

/** Where the transit shed's doors stand along its front (`buildingWorks.ts`): from 2.5 m, 5 m wide, every 7.5 m. */
export const SHED_DOOR = { first: 2.5, width: 5, step: 7.5 } as const;
/** How high a shed's canopy's underside is over the ground, and how far it stands out. */
export const SHED_CANOPY = { under: 5.0, out: 2.2 } as const;
/** The gas station's canopy: its underside's height over the front's floor and the greatest depth. */
export const CANOPY = { under: 4.4, depth: 6.5 } as const;
/** The depot's eave: the underside's height over the floor and how far out from the wall its middle is. */
export const EAVE = { under: 3.3, out: 1.7 } as const;
/** The hour the railroad's last train leaves a depot that is open, a step of `OFF_STEP_HOURS` from 21:00 to midnight (the depot's own), and the step of one that is shut. */
export function depotLastStep(b: Building): number {
  return b.state === "open" ? 4 + Math.floor(hash01(b.id, 890) * 13) : 4;
}

/** The lot's depth in front of a building's face, metres (0 where there is none). */
function lotDepthOut(g: TownGround, b: Building, lv: BuildingLevels): number {
  const xf = lv.xf;
  if (b.lot < 0 || xf === null) return 0;
  const lot = g.plan.lots[b.lot];
  if (lot === undefined) return 0;
  let best = 0;
  for (const v of lot.polygon) best = Math.max(best, (g.anchor.x + v.x - xf.ox) * xf.nx + (g.anchor.z + v.z - xf.oz) * xf.nz);
  return best;
}

/** The station on wall `k` (from its start) of the front's station `s`. */
export function wallStation(lv: BuildingLevels, k: number, s: number): number {
  const xf = lv.xf;
  if (xf === null) return s;
  const a = wallEnds(lv, k);
  return (xf.ox + xf.tx * s - a.ax) * a.tx + (xf.oz + xf.tz * s - a.az) * a.tz;
}

export type WallEnds = { readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number; readonly tx: number; readonly tz: number; readonly nx: number; readonly nz: number; readonly length: number };
/** The ends, tangent, outward normal and length of wall `k` of a building, in the world. */
export function wallEnds(lv: BuildingLevels, k: number): WallEnds {
  const s = lv.sides[k] as (typeof lv.sides)[number];
  const [ax, az] = lv.corner(s[0], s[1]);
  const [bx, bz] = lv.corner(s[2], s[3]);
  const length = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
  return { ax, az, bx, bz, tx: (bx - ax) / length, tz: (bz - az) / length, nx: s[4], nz: s[5], length };
}

/** Where a fixture's lens is in the world (x, y, z) and the way its wall faces. */
export function fixturePoint(lv: BuildingLevels, fx: Fixture): { x: number; y: number; z: number; nx: number; nz: number } {
  const w = wallEnds(lv, fx.wall);
  if (fx.at !== undefined) return { ...fx.at, nx: w.nx, nz: w.nz };
  const floor = fx.wall === lv.frontAt ? lv.frontFloorY : lv.floorY;
  return { x: w.ax + w.tx * fx.s + w.nx * fx.out, y: floor + fx.y, z: w.az + w.tz * fx.s + w.nz * fx.out, nx: w.nx, nz: w.nz };
}

const cache = new WeakMap<TownGround, Map<number, readonly Fixture[]>>();

/** The fixtures of a building (empty for most). */
export function fixturesOf(g: TownGround, b: Building): readonly Fixture[] {
  let m = cache.get(g);
  if (m === undefined) {
    m = new Map();
    cache.set(g, m);
  }
  const hit = m.get(b.id);
  if (hit !== undefined) return hit;
  const made = make(g, b);
  m.set(b.id, made);
  return made;
}

function make(g: TownGround, b: Building): readonly Fixture[] {
  const use = g.plan.uses[b.id];
  if (b.state === "ruin") return [];
  if (b.kind === "depot") return depotFixtures(g, b);
  if (b.state !== "open") return [];
  if (b.kind === "coast guard station") return stationFixtures(g, b);
  const out: Fixture[] = [];
  const lv = buildingLevels(g, b);
  const front = lv.frontAt;
  const fw = wallEnds(lv, front);
  const colour = kindOf(b.id);
  const base = { building: b.id, wall: front, colour, hours: null, out: 0.35 } as const;
  if (use !== undefined && use.units.length > 0 && lv.xf !== null) {
    const open = use.units.filter((u) => u.state === "open");
    if (b.kind === "motel") {
      // Under the walkway's roof (`buildingParts.ts`, `motelWalk`: a slab 2.7 m over the floor, 1.8 m deep) over every second door, all night.
      for (let s = 2.2 + 1.7, k = 0; s < fw.length - 1; s += 6.8, k++) out.push({ ...base, kind: "walk", s, y: 2.44, out: 0.9, code: allNight(b.id, k), lampCode: allNight(b.id, k), colour: WHITE, ...WALK_LAMP });
      return out;
    }
    if (b.kind === "gas station") return gasFixtures(g, b, lv, open[0]);
    if (b.kind === "restaurant") {
      for (const u of open) {
        const hours = unitHours(b, u);
        if (hours === null) continue;
        const s = wallStation(lv, front, u.door.s);
        const code = hoursNightCode(hours, b.id, u.id);
        out.push({ ...base, kind: "door", s, y: 2.55, code, lampCode: code, ...WALL_LAMP });
      }
      return out;
    }
    if (DOOR_ALL_NIGHT.includes(b.kind)) {
      open.forEach((u, k) => {
        const s = wallStation(lv, front, u.door.s);
        const code = allNight(b.id, k);
        out.push({ ...base, kind: "door", s, y: 2.55, code, lampCode: code, ...WALL_LAMP });
      });
      // A big front has a lamp at each end besides, higher.
      if (b.kind === "big-box store" && fw.length > 20) for (const [k, s] of [[1, 2.5], [2, fw.length - 2.5]] as const) out.push({ ...base, kind: "end", s, y: 4.2, code: allNight(b.id, k), lampCode: allNight(b.id, k), ...WALL_LAMP });
      return out;
    }
    return out;
  }
  if (b.kind === "port terminal shed") {
    // Under the canopy over the doors, over every second door.
    if (fw.length > 12) for (let s = SHED_DOOR.first + SHED_DOOR.width / 2, k = 0; s + SHED_DOOR.width / 2 + 0.2 < fw.length; s += 2 * SHED_DOOR.step, k++) out.push({ ...base, kind: "door", s, y: SHED_CANOPY.under - 0.26, out: SHED_CANOPY.out / 2, code: allNight(b.id, k), lampCode: allNight(b.id, k), ...WALL_LAMP, colour: WHITE });
    return out;
  }
  if (WORKS.includes(b.kind) || (b.kind === "warehouse" && b.lot >= 0)) {
    const n = fw.length > 18 ? 2 : 1;
    for (let k = 0; k < n; k++) out.push({ ...base, kind: "door", s: fw.length * (n === 1 ? 0.5 : k === 0 ? 0.28 : 0.72), y: 2.9, code: allNight(b.id, k), lampCode: allNight(b.id, k), ...WALL_LAMP });
    return out;
  }
  return out;
}

/** A gas station's canopy: four lit panels on its underside over the forecourt, by the station's hours, each with its lamp (a pool on the pavement under it). */
function gasFixtures(g: TownGround, b: Building, lv: BuildingLevels, unit: Unit | undefined): readonly Fixture[] {
  if (unit === undefined) return [];
  const hours = unitHours(b, unit);
  if (hours === null) return [];
  const depth = Math.min(CANOPY.depth, lotDepthOut(g, b, lv) - 1.2);
  if (depth < 3.2) return [];
  const W = (lv.xf as NonNullable<typeof lv.xf>).width;
  const s0 = W * 0.1 - 1;
  const s1 = W * 0.9 + 1;
  const out: Fixture[] = [];
  for (const [k, f] of [0.125, 0.375, 0.625, 0.875].entries()) {
    const s = s0 + (s1 - s0) * f;
    const lit = hoursNightCode(hours, b.id, k);
    out.push({
      building: b.id, kind: "canopy", wall: lv.frontAt, s, y: CANOPY.under - 0.03, out: depth * 0.5, code: lit, lampCode: lit, hours: null, colour: WHITE, ...CANOPY_LAMP,
      panel: [Math.min(1.5, (s1 - s0) / 10), Math.min(depth * 0.5 - 0.3, 2.2)],
    });
  }
  return out;
}

/** The passenger depot's platform lamps under the eave (two) and, where the depot is open, its waiting room's lit window: all until the railroad's last train. */
function depotFixtures(g: TownGround, b: Building): readonly Fixture[] {
  const lv = buildingLevels(g, b);
  const fw = wallEnds(lv, lv.frontAt);
  const last = depotLastStep(b);
  const out: Fixture[] = [];
  for (const [k, f] of [0.25, 0.75].entries()) {
    const code = nightCode(6 + Math.floor(hash01(b.id * 7 + k, 891) * 8), last);
    out.push({ building: b.id, kind: "eave", wall: lv.frontAt, s: fw.length * f, y: EAVE.under - 0.26, out: EAVE.out, code, lampCode: code, hours: null, colour: SODIUM, range: 9, strength: 0.9 });
  }
  if (b.state === "open") {
    const code = nightCode(6, last);
    out.push({ building: b.id, kind: "window", wall: lv.frontAt, s: fw.length * 0.5, y: 1.0, out: 0.06, code, lampCode: code, hours: null, colour: [1, 0.78, 0.45], range: 5, strength: 0.6 });
  }
  return out;
}

/** The Coast Guard's station: a lamp over the front door and over the boat bay's doors (its seaward wall), the lit watch room and the cupola's light, and a lamp on a post at the ramp's head, all night. */
function stationFixtures(g: TownGround, b: Building): readonly Fixture[] {
  const lv = buildingLevels(g, b);
  const front = lv.frontAt;
  const fw = wallEnds(lv, front);
  const sea = lv.sides.findIndex((s) => s[4] * fw.nx + s[5] * fw.nz < -0.9);
  const out: Fixture[] = [];
  const base = { building: b.id, hours: null, colour: WHITE } as const;
  const c = (k: number): number => allNight(b.id, k);
  out.push({ ...base, kind: "door", wall: front, s: fw.length * 0.5 + 1.6, y: 2.45, out: 0.35, code: c(0), lampCode: c(0), colour: SODIUM, ...WALL_LAMP });
  out.push({ ...base, kind: "window", wall: front, s: fw.length * 0.5 - 2.6, y: 1.0, out: 0.06, code: c(1), lampCode: c(1), colour: [1, 0.78, 0.45], range: 5, strength: 0.6 });
  if (sea >= 0) {
    const sw = wallEnds(lv, sea);
    out.push({ ...base, kind: "door", wall: sea, s: sw.length * 0.5, y: 3.9, out: 0.35, code: c(2), lampCode: c(2), colour: SODIUM, range: 10, strength: 0.9 });
    // The ramp's head: a post 2.6 m seaward of the bay's doors and 4.4 m to one side of their middle, its lens 3.1 m over the ground.
    const x = sw.ax + sw.tx * (sw.length * 0.5 + 4.4) + sw.nx * 2.6;
    const z = sw.az + sw.tz * (sw.length * 0.5 + 4.4) + sw.nz * 2.6;
    out.push({ ...base, kind: "post", wall: sea, s: 0, y: 0, out: 0, code: c(3), lampCode: c(3), colour: SODIUM, range: 12, strength: 1, at: { x, y: g.heightAt(x, z) + 3.1, z } });
  }
  // The cupola stands on the ridge a little toward the front (`coastGuardTouch`): its light is a lens on the top of the vane's mast (3.35 m over the ridge), a white lamp seen from the sea and the highway; the watch room's window is its front face (`stationCode`).
  const u = bearingU(b.bearing);
  const v = bearingV(b.bearing);
  const halfD = Math.abs(fw.nx * u.x + fw.nz * u.z) * b.halfAlong + Math.abs(fw.nx * v.x + fw.nz * v.z) * b.halfAcross;
  const x = lv.f.cx + fw.nx * halfD * 0.15;
  const z = lv.f.cz + fw.nz * halfD * 0.15;
  out.push({ ...base, kind: "cupola", wall: front, s: 0, y: 0, out: 0, code: stationCode(b, 0), lampCode: stationCode(b, 0), colour: WHITE, range: 20, strength: 1, at: { x, y: roofHeights(b, lv).H + 3.5, z } });
  return out;
}

/** The lamp a fixture throws, for the town's list. */
export function fixtureLamp(lv: BuildingLevels, fx: Fixture): Lamp {
  const p = fixturePoint(lv, fx);
  return { x: p.x + p.nx * 0.2, y: p.y - 0.1, z: p.z + p.nz * 0.2, r: fx.colour[0], g: fx.colour[1], b: fx.colour[2], range: fx.range, strength: fx.strength, code: fx.lampCode, kind: "porch", ...(fx.hours === null ? {} : { hours: fx.hours }) };
}
