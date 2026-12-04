/**
 * The downtown's cross streets read as streets: the flank wall of a building that looks onto a street has a front of its own, as the front has.
 *
 * A **flank** is a wall of a building of the downtown, other than its front, that looks onto a street's right of way (`flankWalls`: the point a metre out from its middle is in a street's way, and no building
 * stands there). It is derived here from what the plan records (the building's walls, its front frame, its units, its signs and the streets), so the plan has no record of it. What each flank has:
 *
 * - **Where its corner unit is shown** (the unit at the end of the front that the flank starts from, `FlankWall.unit`): a **return display window** (the shopfront turning the corner, its glass over the unit's own room,
 *   seen through as the front's glass is, lit by the unit's hours and with a pool of light on the flank's sidewalk and a wash on the wall as the front has: `flankPoolSpecs`), a **side door** into that room, and a
 *   **corner blade** over the sidewalk with the unit's name (`flankBlades`). A corner unit that is shut for the day has its glass dark; a vacant one's is boarded or bare.
 * - **Windows in a regular rhythm** the length of the wall, at every storey: on the ground storey beyond the return window and the door, and above. The upper ones are full detail, and lit at night by the households
 *   above as the front's are (`windowNight.ts`).
 * - **No big repaint sheets and at most one ghost sign** (`flankTone`): `wallTone.ts` lays none over 6 square metres on a flank, and a ghost sign only where the plan has put none of its own on the wall.
 *
 * `flankLayout` is the pure part: the holes and what each is, from the numbers a building is drawn from; the drawing (`drawFlank`) and the test that pins the targets read the same list.
 * What is authored: the rhythm's pitch, the windows' sizes, the return window's reach and the door's width.
 */
import { bearingU, bearingV } from "../../sim/town/bearings.js";
import { segDist } from "../../sim/town/geom.js";
import type { Building, BuildingUse, Sign, Street, TownPlan, Trade, Unit, UpperUse, WindowTreatment } from "../../sim/town/types.js";
import { accentOf, blockOfLot } from "./accents.js";
import { doorSteps, frameBars, glazed, pickOf, reveal, STEP_WIDER, wbox, wquad, type Hole, type WallRef } from "./buildingKit.js";
import { unitHours, type Hours } from "./hours.js";
import { BACKDROP_AT } from "./roomLight.js";
import { hash01, scaled, type MeshBuilder, type Rgb } from "./meshBuilder.js";
import { NEVER_CODE, inDowntown, isHome, looseWindowCode, upperLit, windowCodes } from "./windowNight.js";
import { drawWindow, frameColour, isMasonry, litOpening, SILL_OUT, type LitOpening, type WinCtx } from "./windowGeometry.js";
import type { Surface } from "./townSurface.js";
import type { Detail, TownGround } from "./townTypes.js";

/** How far out from a wall's middle the street is looked for, and how far past its edge a street's way is taken to reach (the flanks stand a hand inside it). */
const OUT = 1.2;
const WAY_MORE = 0.05;
/** The shortest flank that is given a front of windows, and the shortest that is given a return window. */
export const FLANK_LEAST = 6;
const RETURN_LEAST = 8;

// ---- authored: the rhythm and the return window
/** Metres between the centres of the windows of a storey, as near as the wall's length allows. */
export const PITCH = 5;
/** The stretch of wall at each end that has no window of the rhythm. */
const END = 1.0;
const WIN_W = 1.0;
const WIN_W_OLD = 0.85;
/** The return window starts this far from the corner, reaches at most `RETURN_MOST`, and keeps `RETURN_BACK` clear of the room's back wall for the door. */
const RETURN_FROM = 0.6;
const RETURN_MOST = 5.6;
const RETURN_BACK = 1.5;
const RETURN_LEAST_LEN = 2.0;
/** The piers between the return's bays and the widest bay. */
const PIER = 0.25;
const BAY_MOST = 3.0;
/** The side door: its width, its head over the floor, and the gap of wall between it and the window. */
const DOOR_W = 1.0;
const DOOR_HEAD = 2.2;
const DOOR_GAP = 0.35;
/** The ground storey's windows beyond the return: sill and height over the floor. */
const GROUND_SILL = 0.95;
const GROUND_H = 1.35;
/** What a plan sign on the flank keeps clear around it along the wall, and over and under its height (a window is not laid over a painted sign). */
const SIGN_CLEAR_ALONG = 2.9;
const SIGN_CLEAR_UP = 1.5;
/** The corner blade: its station from the corner, its height over the floor, how far it reaches out. */
const BLADE_AT = 0.55;
const BLADE_H = 2.95;
const BLADE_OUT = 0.9;

export type FlankWall = {
  /** The wall's index in the building's walls. */
  readonly i: number;
  readonly street: Street;
  /** Which end of the wall is the building's front corner: 0 for the wall's `a`, 1 for its `b`; -1 where the wall does not meet the front. */
  readonly corner: -1 | 0 | 1;
  /** The wall as the plan's `left` or `right` (seen from the street) or `back`. */
  readonly side: "left" | "right" | "back";
  /** The unit at the front's end on this side, where the flank starts from the front's corner. */
  readonly unit: Unit | null;
  /** The plan's painted signs on this wall (kinds `wall` and `ghost`, which are ghost signs and murals), and its banners: the windows keep clear of them where they can, and at most one ghost sign or mural a wall is drawn. */
  readonly ghostSigns: readonly Sign[];
  /** Every sign of the plan on this wall, for the windows to keep clear of. */
  readonly signs: readonly Sign[];
};

/** What a flank is worked out from: the numbers a building is drawn from (`PlanCtx` has all of them). */
export type FlankIn = {
  readonly g: TownGround;
  readonly b: Building;
  readonly use: BuildingUse | undefined;
  readonly walls: readonly WallRef[];
  readonly frontAt: number;
  /** The floor at the front door, which the corner unit's room and the ground storey's windows stand on. */
  readonly frontFloorY: number;
  /** The wall's top, the lowest of its ends. */
  readonly top: number;
};

/** The ground a person walks on at a world point: the deck over the water where there is one, else the terrain. */
function walkHeight(g: TownGround, x: number, z: number): number {
  const d = g.deckAt(x, z);
  const h = g.heightAt(x, z);
  return Number.isFinite(d) ? Math.max(d, h) : h;
}

const near = (ax: number, az: number, bx: number, bz: number): boolean => (ax - bx) * (ax - bx) + (az - bz) * (az - bz) < 0.0025;

/** Whether a point of the plan's frame stands in some other building (a wall within the way is not a flank that looks out). */
function inAnother(plan: TownPlan, self: number, x: number, z: number): boolean {
  for (const o of plan.buildings) {
    if (o.id === self || o.kind === "pier") continue;
    const dx = x - o.centre.x;
    const dz = z - o.centre.z;
    if (Math.abs(dx) > o.halfAlong + o.halfAcross) continue;
    const u = bearingU(o.bearing);
    const v = bearingV(o.bearing);
    if (Math.abs(dx * u.x + dz * u.z) < o.halfAlong && Math.abs(dx * v.x + dz * v.z) < o.halfAcross) return true;
  }
  return false;
}

/** The street whose way the point of the plan's frame stands in, or null. */
function streetAt(plan: TownPlan, x: number, z: number): Street | null {
  for (const t of plan.streets) if (segDist({ x, z }, t.a, t.b) <= t.width / 2 + WAY_MORE) return t;
  return null;
}

const cache = new WeakMap<TownPlan, Map<number, readonly (FlankWall | null)[]>>();

/** The flank walls of a building, one entry for each of its walls: null for a wall that is not one. Only buildings of the downtown that stand (a ruin's wall is broken) have any. */
export function flankWalls(i: FlankIn): readonly (FlankWall | null)[] {
  const { g, b, use, walls, frontAt } = i;
  const plan = g.plan;
  let byBuilding = cache.get(plan);
  if (byBuilding === undefined) {
    byBuilding = new Map();
    cache.set(plan, byBuilding);
  }
  const hit = byBuilding.get(b.id);
  if (hit !== undefined) return hit;
  const none = walls.map(() => null);
  let result: readonly (FlankWall | null)[] = none;
  if (b.lot >= 0 && b.state !== "ruin" && inDowntown(plan, b)) {
    const xf = use?.frame ?? null;
    const front = walls[frontAt] as WallRef;
    result = walls.map((w, k): FlankWall | null => {
      if (k === frontAt || w.length < FLANK_LEAST) return null;
      const x = w.ax + w.tx * (w.length / 2) + w.nx * OUT - g.anchor.x;
      const z = w.az + w.tz * (w.length / 2) + w.nz * OUT - g.anchor.z;
      const street = streetAt(plan, x, z);
      if (street === null || inAnother(plan, b.id, x, z)) return null;
      // Which end meets the front: the wall's `a` or its `b` is the front's own end.
      const fa = [front.ax, front.az] as const;
      const fb = [front.ax + front.tx * front.length, front.az + front.tz * front.length] as const;
      const ea = [w.ax, w.az] as const;
      const eb = [w.ax + w.tx * w.length, w.az + w.tz * w.length] as const;
      const corner = near(ea[0], ea[1], fa[0], fa[1]) || near(ea[0], ea[1], fb[0], fb[1]) ? 0 : near(eb[0], eb[1], fa[0], fa[1]) || near(eb[0], eb[1], fb[0], fb[1]) ? 1 : -1;
      let side: FlankWall["side"] = "back";
      let unit: Unit | null = null;
      if (xf !== null) {
        const d = w.nx * xf.t.x + w.nz * xf.t.z;
        if (d > 0.9) side = "right";
        else if (d < -0.9) side = "left";
        if (side !== "back" && corner >= 0 && use !== undefined && use.units.length > 0) unit = side === "left" ? (use.units[0] as Unit) : (use.units[use.units.length - 1] as Unit);
      }
      const signs = use === undefined ? [] : [...use.units.flatMap((u) => u.signs), ...use.signs].filter((s) => s.place.wall === side && side !== "back");
      const ghostSigns = signs.filter((s) => s.kind === "wall" || s.kind === "ghost");
      return { i: k, street, corner, side, unit, ghostSigns, signs };
    });
  }
  byBuilding.set(b.id, result);
  return result;
}

/** What a flank has, and how a repaint sheet on it is held. */
export type FlankTone = { /** Most area a sheet of tone lays on the wall, square metres. */ readonly most: number; /** How many ghost signs wall tone may add (the plan's own count taken from one). */ readonly ghosts: number };

/** The painted signs of the plan that a flank keeps: the first, unless the windows could not keep clear of it (`FlankLayout.signsDropped`), when none. */
export function flankKept(f: FlankWall, lay: FlankLayout): readonly Sign[] {
  return lay.signsDropped ? [] : f.ghostSigns.slice(0, 1);
}

/** The signs of a building's flanks that are not drawn: a second ghost sign or mural on a wall, and every one of them where they stand where the windows must be. */
export function flankDropped(i: FlankIn): ReadonlySet<Sign> {
  const out = new Set<Sign>();
  for (const f of flankWalls(i)) {
    if (f === null || f.ghostSigns.length === 0) continue;
    const kept = flankKept(f, flankLayout(i, f));
    for (const s of f.ghostSigns) if (!kept.includes(s)) out.add(s);
  }
  return out;
}

/** The tone limits of a flank: no sheet over `TONE_MOST` square metres, and at most one ghost sign or mural a wall in all. */
export const TONE_MOST = 6;
export function flankTone(f: FlankWall, lay: FlankLayout): FlankTone {
  return { most: TONE_MOST, ghosts: Math.max(0, 1 - flankKept(f, lay).length) };
}

export type FlankItem =
  | { readonly kind: "return"; readonly hole: Hole; readonly bay: number; readonly of: number }
  | { readonly kind: "door"; readonly hole: Hole }
  | { readonly kind: "window"; readonly hole: Hole; readonly storey: number; readonly pane: boolean };

export type FlankLayout = {
  readonly items: readonly FlankItem[];
  /** The height over the floor where the upper storeys start, and each upper storey's height. */
  readonly groundTop: number;
  readonly upperH: number;
  /** The storeys the building has above its ground one. */
  readonly upper: number;
  readonly length: number;
  /** The windows could not all keep clear of the plan's painted signs on this wall and still be one for every 40 m2 above the ground storey, so the signs are not drawn (the windows stand where they would). */
  readonly signsDropped: boolean;
};

/** Stations along the wall of a stretch measured from the corner (or, with no corner, from the wall's `a`). */
const stretch = (f: FlankWall, L: number, d0: number, d1: number, planes: readonly number[] = []): [number, number] => {
  const a = apart(d0, planes);
  const c = apart(d1, planes);
  return f.corner === 1 ? [L - c, L - a] : [a, c];
};

/**
 * A station along a flank, nudged off the planes of what a jamb of the flank's openings, which reaches 24 cm into the wall, would stand within centimetres of: the sheet a room not seen through its glass ends at (`BACKDROP_AT`, `roomLight.ts`) and the
 * faces of what stands in the room against the flank's party wall (a partition at the back, a counter's end): a face of the depth buffer cannot tell from the jamb's is a flicker (`depthSeparation.test.ts`).
 */
const apart = (d: number, planes: readonly number[]): number => {
  let at = d;
  for (let k = 0; k < 3; k++) for (const p of [BACKDROP_AT, ...planes]) if (Math.abs(at - p) < BACKDROP_CLEAR) at = p + BACKDROP_CLEAR * (at < p ? -1 : 1);
  return at;
};
const BACKDROP_CLEAR = 0.06;

/** The planes (metres from the front) of the faces of what stands in the corner unit's room against the flank's wall, across the flank: where an opening's jamb must not stand. */
function roomPlanes(i: FlankIn, f: FlankWall): number[] {
  const u = f.unit;
  const frame = i.use?.frame ?? null;
  if (u === null || frame === null) return [];
  const out: number[] = [];
  for (const q of u.interior.furnishings) {
    const ex = (Math.abs(q.dir.x) * q.sx + Math.abs(q.dir.z) * q.sd) / 2;
    const ez = (Math.abs(q.dir.z) * q.sx + Math.abs(q.dir.x) * q.sd) / 2;
    const near = f.side === "left" ? q.s - ex < JAMB_REACH + 0.1 : q.s + ex > frame.width - JAMB_REACH - 0.1;
    if (near) out.push(q.d - ez, q.d + ez);
  }
  return out;
}
/** How far a jamb of an opening reaches into the wall (the masonry's reveal). */
const JAMB_REACH = 0.24;

/**
 * Where the building's iron fire escape stands, as `buildingParts.ts` places it: on the first wall square to the front that has no neighbour against it (or on the back wall), at a station `s0` and
 * 2.2 m long, with a landing a metre deep at every floor. The flank's windows keep their stone sills and lintels off its landings. Null where the building has none.
 */
export function escapeOf(i: FlankIn): { readonly wall: number; readonly s0: number } | null {
  const { b, walls, frontAt, g } = i;
  if (b.material !== "brick" || b.era >= 1940 || b.storeys < 2 || hash01(b.id, 565) < 0.4) return null;
  const front = walls[frontAt] as WallRef;
  const blocked = walls.map((w) => {
    let hit = 0;
    for (const t of [0.25, 0.5, 0.75]) if (inAnother(g.plan, b.id, w.ax + w.tx * w.length * t + w.nx * 0.7 - g.anchor.x, w.az + w.tz * w.length * t + w.nz * 0.7 - g.anchor.z)) hit++;
    return hit >= 2;
  });
  const k = walls.findIndex((w, j) => !blocked[j] && (hash01(b.id, 566) < 0.5 ? w.nx * front.nx + w.nz * front.nz < -0.9 : Math.abs(w.nx * front.nx + w.nz * front.nz) < 0.1));
  const w = k < 0 ? undefined : (walls[k] as WallRef);
  if (w === undefined || w.length < 6) return null;
  return { wall: k, s0: 1.5 + hash01(b.id, 567) * (w.length - 4.5) };
}
/** How much wall a fire escape's landings take along it, and the room a window keeps from its ends. */
const ESCAPE_LONG = 2.2;
const ESCAPE_CLEAR = 0.5;

/** Whether a unit's front has a window of the room to show (a unit with a room, not a shut office with its windows bricked). */
const hasRoom = (u: Unit): boolean => u.interior.type !== undefined;

/** The rhythm of a flank: the return window and the side door of its corner unit, the ground storey's windows beyond, and every upper storey's. Pure; no geometry. */
export function flankLayout(i: FlankIn, f: FlankWall): FlankLayout {
  const first = layout(i, f, true);
  if (f.ghostSigns.length === 0) return first;
  const need = (first.length * Math.max(0, i.top - (i.frontFloorY + first.groundTop))) / PER;
  const have = first.items.filter((q) => q.kind === "window" && q.hole.y0 >= i.frontFloorY + first.groundTop - 0.01).length;
  return have >= need ? first : { ...layout(i, f, false), signsDropped: true };
}

/** The most area of a flank above its ground storey that one window serves, square metres: the target, with a window to spare in the rhythm's own count. */
const PER = 40;

function layout(i: FlankIn, f: FlankWall, keepClear: boolean): FlankLayout {
  const { b, use, walls, frontFloorY, g } = i;
  const w = walls[f.i] as WallRef;
  const L = w.length;
  const items: FlankItem[] = [];
  const old = b.era < 1950;
  const winW = old ? WIN_W_OLD : WIN_W;
  const ground = (s: number): number => walkHeight(g, w.ax + w.tx * s + w.nx * 0.4, w.az + w.tz * s + w.nz * 0.4);
  const planes = roomPlanes(i, f);
  const taken = (s0: number, s1: number, y0: number, y1: number): boolean =>
    items.some((q) => q.hole.s0 < s1 + 0.3 && q.hole.s1 > s0 - 0.3 && q.hole.y0 < y1 + 0.3 && q.hole.y1 > y0 - 0.3) ||
    (keepClear ? f.ghostSigns : []).some((sg) => {
      const q = sg.place;
      const at = f.corner === 1 ? L - q.s : q.s;
      const lo = frontFloorY + q.h - SIGN_CLEAR_UP;
      return Math.abs((s0 + s1) / 2 - at) < SIGN_CLEAR_ALONG + (s1 - s0) / 2 && y0 < lo + 2 * SIGN_CLEAR_UP && y1 > lo;
    });
  // The corner unit's glass and door.
  let groundFrom = END;
  const u = f.unit;
  if (u !== null && L >= RETURN_LEAST && hasRoom(u)) {
    const room = Math.min(u.interior.depth, L - 0.6);
    const reach = Math.max(RETURN_LEAST_LEN, Math.min(RETURN_MOST, room - RETURN_BACK - RETURN_FROM));
    const sill = u.openings.length > 0 ? Math.min(...u.openings.map((o) => o.sill)) : 0.5;
    const head = u.openings.length > 0 ? Math.max(...u.openings.map((o) => o.head)) : 2.6;
    const y0 = frontFloorY + Math.max(0.3, sill);
    const y1 = frontFloorY + Math.min(2.9, Math.max(head, 2.2));
    const bays = Math.max(1, Math.ceil((reach - PIER) / (BAY_MOST + PIER)));
    const bw = (reach - PIER * (bays - 1)) / bays;
    for (let k = 0; k < bays; k++) {
      const d0 = RETURN_FROM + k * (bw + PIER);
      const [s0, s1] = stretch(f, L, d0, d0 + bw, planes);
      items.push({ kind: "return", hole: { s0, s1, y0, y1 }, bay: k, of: bays });
    }
    const dd0 = RETURN_FROM + reach + DOOR_GAP;
    const [d0, d1] = stretch(f, L, dd0, dd0 + DOOR_W, planes);
    items.push({ kind: "door", hole: { s0: d0, s1: d1, y0: frontFloorY, y1: frontFloorY + DOOR_HEAD } });
    groundFrom = dd0 + DOOR_W + 0.8;
  }
  // The storeys: the front's ground storey top, and the height of each above it.
  const storeys = Math.max(1, b.storeys);
  const fh = (i.top - frontFloorY) / storeys;
  const tallest = use !== undefined && use.units.length > 0 ? use.units.reduce((m, q) => Math.max(m, q.fascia), 3.2) : 0;
  const groundTop = use !== undefined && use.units.length > 0 ? tallest + 0.45 : fh;
  const upper = storeys - 1;
  const upperH = upper > 0 ? (i.top - frontFloorY - groundTop) / upper : 0;
  const rhythm = (d0: number, d1: number): number[] => {
    const n = Math.floor((d1 - d0) / PITCH + 0.5);
    if (n < 1) return [];
    const pitch = (d1 - d0) / n;
    return Array.from({ length: n }, (_, k) => d0 + pitch * (k + 0.5));
  };
  // Windows of the ground storey beyond the corner unit's glass and door (or the whole wall's length where the corner has none).
  const gd0 = groundFrom;
  const gd1 = L - END;
  if (gd1 - gd0 >= winW + 0.6) {
    for (const d of rhythm(gd0, gd1)) {
      const [s0, s1] = stretch(f, L, d - winW / 2, d + winW / 2, planes);
      const y0 = frontFloorY + GROUND_SILL;
      const y1 = y0 + GROUND_H;
      if (ground((s0 + s1) / 2) > y0 - 0.2 || taken(s0, s1, y0, y1)) continue;
      items.push({ kind: "window", hole: { s0, s1, y0, y1 }, storey: 0, pane: true });
    }
  }
  // The upper storeys: a window at each station of the rhythm, over the whole length.
  if (upperH >= 1.5) {
    // (A flank's windows are a little lower in their storey than a front's, so that a short upper storey has them.)
    const wh = Math.min(1.7, upperH * 0.58);
    for (let k = 1; k <= upper; k++) {
      const base = frontFloorY + groundTop + (k - 1) * upperH;
      const y0 = base + (upperH - wh) * 0.4;
      const y1 = y0 + wh;
      if (y1 > i.top - 0.35) continue;
      for (const d of rhythm(END, L - END)) {
        const [s0, s1] = stretch(f, L, d - winW / 2, d + winW / 2, planes);
        if (taken(s0, s1, y0, y1)) continue;
        items.push({ kind: "window", hole: { s0, s1, y0, y1 }, storey: k, pane: true });
      }
    }
  }
  return { items, groundTop, upperH, upper, length: L, signsDropped: false };
}

// ---- the drawing

export type FlankDraw = {
  readonly out: MeshBuilder;
  readonly glass: MeshBuilder;
  readonly detail: Detail;
  readonly through: boolean;
  readonly wall: Rgb;
  readonly surfaceOf: (w: WallRef, band?: 0 | 1) => Surface;
};

const DOORS: readonly Rgb[] = [[0.16, 0.09, 0.05], [0.12, 0.2, 0.15], [0.3, 0.1, 0.08], [0.14, 0.14, 0.16], [0.4, 0.36, 0.3], [0.25, 0.3, 0.4]];

/** The treatment and the night code of an upper or ground window of a flank, from the household above and the building's keeping. */
function windowLooks(i: FlankIn, f: FlankWall, layout: FlankLayout): { state: WindowTreatment; night: number }[] {
  const { b, use } = i;
  const win = layout.items.filter((q): q is Extract<FlankItem, { kind: "window" }> => q.kind === "window");
  const vacant = b.state === "vacant";
  const out: { state: WindowTreatment; night: number }[] = win.map(() => ({ state: "dark", night: NEVER_CODE }));
  // Each storey's windows are one household's: its coverings, and which it lights by night.
  const storeys = [...new Set(win.map((q) => q.storey))];
  for (const k of storeys) {
    const idx = win.map((q, n) => (q.storey === k ? n : -1)).filter((n) => n >= 0);
    const up: UpperUse | undefined = use?.upper.find((q) => q.storey === k);
    const kinds: readonly WindowTreatment[] =
      up === undefined ? ["blinds", "curtained", "dark", "lit", "blinds"] : up.use === "apartments" || up.use === "hotel rooms" ? ["curtained", "blinds", "curtained", "lit", "blinds"] : up.use === "offices" ? ["blinds", "dark", "blinds"] : ["dark", "dark", "blinds"];
    const states: WindowTreatment[] = idx.map((n, m) => (vacant ? "boarded" : pickOf(kinds, b.id * 61 + f.i * 13 + k * 7 + m, 770 + n)));
    // The household's night codes: its own, where it has one (a home, or a floor of flats over an open shop); a loose window of a home by its own; none elsewhere.
    let codes: number[];
    const lit = up !== undefined ? use !== undefined && upperLit(b, use, up) : isHome(b);
    if (lit && up !== undefined) codes = windowCodes(b.id * 1000 + k * 10 + f.i, states.map((s) => ({ wall: "left" as const, state: s })), true);
    else if (lit) codes = states.map((s, m) => looseWindowCode(b, f.i * 97 + k * 31 + m, s));
    else codes = states.map(() => NEVER_CODE);
    idx.forEach((n, m) => {
      out[n] = { state: states[m] as WindowTreatment, night: codes[m] as number };
    });
  }
  return out;
}

/** The side door's paint: the block's accent on some, else one of the quiet colours. */
function doorColour(i: FlankIn, salt: number): Rgb {
  return accentOf(blockOfLot(i.g.plan.lots, i.b.lot, i.b.id), i.b.id * 7 + salt, 431) ?? pickOf(DOORS, i.b.id, salt);
}

/**
 * Draws a flank's front into the building's own builders: each item of the layout is a hole of the wall (`holes`, which `cutWall` cuts) and a drawer (`draws`, run after the wall is cut). The return window shows the
 * corner unit's own room (laid by the front; nothing of it is built twice), as the front's glass does, lit by the unit's hours.
 */
export function drawFlank(i: FlankIn, f: FlankWall, d: FlankDraw, layout: FlankLayout): { holes: Hole[]; draws: (() => void)[]; lit: LitOpening[] } {
  const { b, walls, g, frontFloorY } = i;
  const w = walls[f.i] as WallRef;
  const { out, glass } = d;
  const full = d.detail === "full";
  const holes: Hole[] = [];
  const draws: (() => void)[] = [];
  const lit: LitOpening[] = [];
  const masonry = isMasonry(b.material);
  const brick = b.material === "brick";
  const old = b.era < 1950;
  const winCtx: WinCtx = { out, glass, detail: d.detail, id: b.id * 3 + f.i, era: b.era, surface: d.surfaceOf, trim: old ? [0.55, 0.52, 0.46] : [0.68, 0.68, 0.65], wall: d.wall, stoneSill: full && brick, masonry };
  const looks = windowLooks(i, f, layout);
  // A window the building's iron fire escape stands before has no stone sill or lintel of its own: its landings are boxes at the floors, and a sill within centimetres of one would be a face the depth buffer cannot tell from it.
  const escape = escapeOf(i);
  const u = f.unit;
  const open = u !== null && u.state === "open";
  const boardedUnit = u !== null && u.state === "vacant boarded";
  const vacantUnit = u !== null && u.state.startsWith("vacant");
  const groundAt = (s: number, off: number): number => walkHeight(g, w.ax + w.tx * s + w.nx * off, w.az + w.tz * s + w.nz * off);
  let n = 0;
  for (const q of layout.items) {
    holes.push(q.hole);
    const h = q.hole;
    if (q.kind === "return" && u !== null) {
      draws.push(() => {
        const frameC = frameColour(b.id * 13 + u.id, b.era, false);
        const dirt = Math.min(0.95, (vacantUnit ? 0.75 : open ? 0.22 : 0.45) + 0.2 * Math.min(1, (2026 - b.era) / 130) + 0.15 * hash01(b.id * 5 + u.id * 3 + q.bay, 436));
        const look = { lit: open, dirt, vacant: vacantUnit, ...(d.through && !boardedUnit ? { through: true } : {}) };
        const salt = u.id * 5 + q.bay + 40;
        if (boardedUnit) drawWindow(winCtx, w, h.s0, h.s1, h.y0, h.y1, "boarded", "none", salt, false, "boarded", false, look);
        else drawWindow({ ...winCtx, trim: frameC, detail: full ? "full" : "low" }, w, h.s0, h.s1, h.y0, h.y1, "dark", "none", salt, false, "none", true, look);
        if (full && !boardedUnit) frameBars(out, w, h.s0, h.s1, h.y0, h.y1, 0.06, 0.11, frameC);
        // The bulkhead under the glass: a dark panel of the modern fronts.
        if (full && h.y0 - frontFloorY > 0.1) wquad(out, w, h.s0, frontFloorY, h.s1, h.y0, 0.03, [0.13, 0.13, 0.14], { layer: "metal_painted", frame: d.surfaceOf(w).frame, tint: [0.5, 0.5, 0.52] });
      });
    } else if (q.kind === "door" && u !== null) {
      draws.push(() => {
        const col = doorColour(i, 11);
        const depth = 0.1;
        const dHead = h.y1;
        const leafTop = frontFloorY + 2.05;
        const doorLook = d.through && !boardedUnit ? { through: true } : {};
        if (boardedUnit) {
          reveal(out, w, h.s0, h.s1, frontFloorY, dHead, depth, scaled(d.wall, 0.8), [0.35, 0.34, 0.32], undefined, undefined, true);
          wquad(out, w, h.s0, frontFloorY, h.s1, dHead, 0.03, [0.54, 0.4, 0.25], { layer: "plywood", frame: d.surfaceOf(w).frame, tint: [2.2, 2.2, 2.2], wear: 0.2, wearKind: "peel" });
          return;
        }
        const o = wquad(out, w, h.s0, frontFloorY, h.s1, frontFloorY + 0.8, -depth, scaled(col, 0.9), "boards");
        glazed(out, glass, w, h.s0, frontFloorY + 0.8, h.s1, leafTop, o, 0.1, col, "boards", doorLook);
        wquad(out, w, h.s0, leafTop, h.s1, dHead, o, col, "boards");
        wquad(out, w, h.s1 - 0.18, frontFloorY + 0.95, h.s1 - 0.14, frontFloorY + 1.1, o + 0.03, [0.6, 0.5, 0.2], "steel");
        reveal(out, w, h.s0, h.s1, frontFloorY, dHead, -o, scaled(d.wall, 0.8), [0.35, 0.34, 0.32], undefined, "concrete", true);
      });
      // The step or the steps the ground at the door needs, as any door of the town has them (`doorSteps`): no flight of its own.
      draws.push(() => doorSteps(out, w, h.s0 - STEP_WIDER, h.s1 + STEP_WIDER, frontFloorY, groundAt));
    } else if (q.kind === "window") {
      const k = n++;
      const look = looks[k] as { state: WindowTreatment; night: number };
      const on = litOpening(b.id, w, h.s0, h.s1, h.y0, h.y1, look.state, look.night, true);
      if (on !== null) lit.push(on);
      draws.push(() => {
        const replaced = hash01(b.id * 41 + k * 5 + f.i, 435) < (old ? 0.35 : 0.1);
        drawWindow({ ...winCtx, era: replaced ? 2005 : b.era }, w, h.s0, h.s1, h.y0, h.y1, look.state, "none", f.i * 50 + k, replaced, "none", false, { night: look.night });
        if (full && brick && !replaced && q.storey > 0 && !(escape !== null && escape.wall === f.i && h.s0 < escape.s0 + ESCAPE_LONG + ESCAPE_CLEAR && h.s1 > escape.s0 - ESCAPE_CLEAR)) {
          // A stone sill and a lintel course over each opening of an old brick block, as on the front: closed blocks of stone, not sheets hung off the wall.
          wbox(out, w, h.s0 - 0.08, h.s1 + 0.08, h.y0 - 0.1, h.y0 - 0.02, 0, SILL_OUT, [0.5, 0.48, 0.44], [0.55, 0.53, 0.5], true, "concrete");
          wbox(out, w, h.s0 - 0.1, h.s1 + 0.1, h.y1, h.y1 + 0.16, 0, 0.12, [0.45, 0.43, 0.4], [0.45, 0.43, 0.4], true, "concrete");
        }
      });
    }
  }
  return { holes, draws, lit };
}

/** The pool of light a corner unit's return window throws on the flank's sidewalk, as the front's does (`poolLight.ts`): the numbers its sheets are laid from. */
export type FlankPoolSpec = {
  readonly building: number;
  readonly unit: number;
  /** The middle of the glass at the wall: x and z in the world. */
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly halfGlass: number;
  readonly floorY: number;
  readonly hours: Hours;
  readonly trade: Trade | null;
};

export function flankPoolSpecs(i: FlankIn): FlankPoolSpec[] {
  const out: FlankPoolSpec[] = [];
  for (const f of flankWalls(i)) {
    if (f === null || f.unit === null || f.unit.state !== "open") continue;
    const hours = unitHours(i.b, f.unit);
    if (hours === null) continue;
    const bays = flankLayout(i, f).items.filter((q): q is Extract<FlankItem, { kind: "return" }> => q.kind === "return");
    if (bays.length === 0) continue;
    const w = i.walls[f.i] as WallRef;
    const lo = Math.min(...bays.map((q) => q.hole.s0));
    const hi = Math.max(...bays.map((q) => q.hole.s1));
    const s = (lo + hi) / 2;
    out.push({ building: i.b.id, unit: f.unit.id, x: w.ax + w.tx * s, z: w.az + w.tz * s, tx: w.tx, tz: w.tz, nx: w.nx, nz: w.nz, halfGlass: (hi - lo) / 2, floorY: i.frontFloorY, hours, trade: f.unit.tenant?.trade ?? null });
  }
  return out;
}

/** The corner blades of a building's flanks, as signs the sign pass draws: the corner unit's own name on a blade over the flank's sidewalk. */
export function flankBlades(i: FlankIn): { readonly unit: Unit; readonly sign: Sign }[] {
  const out: { unit: Unit; sign: Sign }[] = [];
  for (const f of flankWalls(i)) {
    if (f === null || f.unit === null || f.corner < 0 || f.side === "back" || f.unit.state !== "open" || f.unit.tenant === null) continue;
    const w = i.walls[f.i] as WallRef;
    if (w.length < RETURN_LEAST) continue;
    const u = f.unit;
    // The unit's own board's words and style, hung as a blade; or its tenant's name where it has no board of words.
    const src = u.signs.find((s) => (s.kind === "fascia" || s.kind === "blade" || s.kind === "banner") && s.lines.length > 0);
    const lines = src !== undefined ? src.lines.slice(0, 2) : [u.tenant!.name];
    const sign: Sign = {
      kind: "blade", lines, style: src?.style ?? (i.b.era < 1950 ? "hand-painted" : "vinyl"), decade: src?.decade ?? i.b.era, condition: Math.max(0.6, src?.condition ?? 0.8), lit: false, trade: u.tenant!.trade, mismatch: false,
      place: { wall: f.side, s: BLADE_AT, h: BLADE_H, out: BLADE_OUT, door: "none" },
    };
    out.push({ unit: u, sign });
  }
  return out;
}

