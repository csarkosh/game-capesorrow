/**
 * The steps of the town as ground, and their sides as walls: the flights and porches at the buildings' doors, the loading docks and the public
 * stairs, as `entries.ts` sizes them and the town draws them. They are laid over the ground a person walks on (`withSteps`; `sim/footGround.ts`); the
 * car's wheels keep the ground without them.
 *
 * - **A stand** is a rectangle on a wall's frame (`s` along it, `o` out from it) whose top is a line in `o`. On a landing, a porch's deck and a
 *   dock it is level at the drawn top. Down a flight it is a slope along the treads' lips, sunk a quarter of a rise past the first one, so a walker
 *   neither hops nor catches at a riser and stands within a rise of the tread drawn under it. Past the lowest tread it runs on down into the
 *   ground (the apron), so there is no first step to meet. Public stairs have treads of any length: theirs is level on a tread and slopes at each
 *   riser, over `RISER_RUN` at most.
 * - **The ground** is the higher of a stand's top and the land. Beside a stand, where its top is within `LOW` of the land, a skirt `SKIRT` wide
 *   runs down to the land, so a low side is stepped on without a hop. The normal on either is straight up: no one slides down a flight.
 * - **The sides.** Where a stand's top is more than `LOW` over the land beside it, it is a wall to a hull whose feet are that far under it
 *   (`constrainSteps`). A hull over a stand is not held by it: it may walk off an edge, and falls. A push is at most `PUSH` a tick, so one
 *   that lands close beside an edge is eased out and not thrown. Rails, posts' lines, a closed porch, a steeple's tower are thin or whole walls.
 *
 * The stands of one building are worked out when a walker first comes near it and kept (a top-level cache of pure answers, as `solid.ts`'s).
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { GROUND_NORMAL_Y, PLAYER_HALF, ROCK_STAND_NORMAL_Y } from "@csarkosh/engine/sim/constants";
import type { Vec3 } from "@csarkosh/engine/sim/core";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { deckTopAt } from "../decks.js";
import { HULL_RADIUS } from "../hull.js";
import { planFor } from "../planFor.js";
import { siteFor } from "../siteFor.js";
import { streetLiftD } from "../streetField.js";
import type { Building, Street } from "../types.js";
import { STEP_TREAD, STEP_WIDER, doorFlight, frontDock, houseEntry, industrialDoors, plainDoor, publicStair, roleOf, sideOpenings, steepleOf, unitDoorSpans, type Dock, type Flight, type GroundOff, type PublicStair } from "./entries.js";
import { forestHooks } from "../forestHooks.js";
import { roadsideHooks } from "../roadsideHooks.js";
import { buildingLevels, roofHeights, wallBlocked, wallsOf, type StepGround, type WallRef } from "./levels.js";
import { PROFILE } from "./profile.js";

const { abs, floor, max, min, sqrt } = Math;

/** A stand's side this little over the land is stepped on, metres; higher, it is a wall. */
export const LOW = 0.25;
/** How far out from a low side the walked ground runs down to the land, metres. */
export const SKIRT = 0.25;
/** The most a side pushes a hull in a tick, metres: more than a sprint covers. */
export const PUSH = 0.13;
/** The apron's grade at least, and how far past the lowest tread it may run, metres. */
const APRON_GRADE = 0.7;
const APRON_MOST = 1.2;
/** How long a public stair's riser is walked over, at most, metres. */
const RISER_RUN = 0.6;
/** A rail or a post is held off by this, metres: a gap between two is passed without catching on either. */
const RAIL_RADIUS = 0.2;
/** How far from a building's walls its steps may reach, metres, and the side of a cell of the grid over them. */
const REACH = 6;
export const STEP_CELL = 8;
const CLEAR = 1e-6;

/** Which way in a stand is of, for a test and for a reader of one. */
export type StandKind = "door steps" | "house steps" | "porch" | "porch steps" | "church stoop" | "dock" | "public stair" | "beach crossing";

/** A rectangle that is walked on: a frame (`a`, along `t`, out `n`), its stations and its reach, and its top as points `[o, y]` with lines between. */
export type Stand = {
  readonly kind: StandKind;
  /** The building it is at, or -1 for a public stair's. */
  readonly building: number;
  readonly w: Omit<WallRef, "length">;
  readonly s0: number;
  readonly s1: number;
  readonly top: readonly (readonly [number, number])[];
  /** From where to where out from the wall something of it is drawn: the rest is the apron. */
  readonly drawn: readonly [number, number];
  /** Whether its sides are walls where they are high: a public stair's are its handrails. */
  readonly sides: boolean;
};

/** A thing beside the steps that is never walked through: an oriented rectangle, and what a hull is held off by. */
export type Bar = { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number; readonly hu: number; readonly hv: number; readonly radius: number };

export type Steps = { readonly stands: readonly Stand[]; readonly bars: readonly Bar[] };

/** A box on a wall's frame as a bar. */
function barOn(w: Stand["w"], s0: number, s1: number, o0: number, o1: number, radius: number): Bar {
  const s = (s0 + s1) / 2;
  const o = (o0 + o1) / 2;
  return { cx: w.ax + w.tx * s + w.nx * o, cz: w.az + w.tz * s + w.nz * o, ux: w.tx, uz: w.tz, hu: (s1 - s0) / 2, hv: (o1 - o0) / 2, radius };
}

/** A line of a top run on at `grade` from its last point until it is under the land along its width, or for `APRON_MOST`. */
function addApron(top: [number, number][], s0: number, s1: number, grade: number, groundAt: GroundOff): void {
  const [o, y] = top[top.length - 1] as [number, number];
  let reach = APRON_MOST;
  for (let k = 0; k <= 12; k++) {
    const d = (APRON_MOST * k) / 12;
    const at = y - grade * d;
    if (at <= groundAt(s0, o + d) && at <= groundAt((s0 + s1) / 2, o + d) && at <= groundAt(s1, o + d)) {
      reach = d;
      break;
    }
  }
  if (reach > 0) top.push([o + reach, y - grade * reach]);
}

/**
 * A flight's stand. `from` is where it starts out from the wall and `sill` its highest top: the landing's own, or the porch's deck the steps come up to
 * (then no step of the flight is level with it).
 */
function flightStand(kind: StandKind, building: number, w: WallRef, f: Flight, from: number, deck: number | null, groundAt: GroundOff): Stand {
  // The lips of the treads from the top down.
  const lips: [number, number][] = deck === null ? [] : [[from, deck]];
  for (let k = f.steps.length - 1; k >= 0; k--) {
    const st = f.steps[k] as Flight["steps"][number];
    lips.push([st.reach, st.top]);
  }
  const first = lips[0] as [number, number];
  const second = lips[1];
  const top: [number, number][] = [[from, first[1]]];
  if (first[0] > from) top.push(first);
  let grade = APRON_GRADE;
  if (second !== undefined) {
    const each = first[1] - second[1];
    const last = lips[lips.length - 1] as [number, number];
    top.push([second[0], second[1] - each / 4]);
    if (lips.length > 2) top.push([last[0], last[1] - each / 4]);
    grade = max(grade, each / STEP_TREAD);
  }
  addApron(top, f.s0, f.s1, grade, groundAt);
  return { kind, building, w, s0: f.s0, s1: f.s1, top, drawn: [from, (lips[lips.length - 1] as [number, number])[0]], sides: true };
}

/** A dock's stand: level, with no way up but a low side or a jump. */
function dockStand(building: number, w: WallRef, d: Dock): Stand {
  return { kind: "dock", building, w, s0: d.s0, s1: d.s1, top: [[0, d.top], [d.reach, d.top]], drawn: [0, d.reach], sides: true };
}

/** What a person walks on and into at a building's doors. */
export function buildingSteps(g: StepGround, b: Building): Steps {
  const stands: Stand[] = [];
  const bars: Bar[] = [];
  if (b.kind === "pier") return { stands, bars };
  const lv = buildingLevels(g, b);
  const walls = wallsOf(lv);
  const front = walls[lv.frontAt] as WallRef;
  const role = roleOf(g.plan, b.id);
  if (role === "tsunami refuge") {
    // Its stair is one steep slab against the side away from the front, from the ground to the platform's height, where a rail stands across: nothing is walked on, and nothing is walked through (`refugeGeometry`).
    const { f } = lv;
    const back = f.vx * front.nx + f.vz * front.nz > 0 ? -1 : 1;
    bars.push({ cx: f.cx + f.vx * back * (f.hv + 1), cz: f.cz + f.vz * back * (f.hv + 1), ux: f.ux, uz: f.uz, hu: f.hu, hv: 0.8, radius: HULL_RADIUS });
    return { stands, bars };
  }
  if (b.state !== "ruin") {
    // The ground before a door: the deck over the water where there is one (`walkHeight` of `openingsGeometry.ts`).
    const offOf = (w: WallRef): GroundOff => (s, off) => {
      const x = w.ax + w.tx * s + w.nx * off;
      const z = w.az + w.tz * s + w.nz * off;
      return max(g.heightAt(x, z), g.deckAt(x, z));
    };
    const groundAt = offOf(front);
    const door = (w: WallRef, from: number, to: number, sill: number, least: number): void => {
      const at = offOf(w);
      const f = doorFlight(w.length, from, to, sill, at, least);
      if (f !== null) stands.push(flightStand("door steps", b.id, w, f, 0, null, at));
    };
    const profile = PROFILE[b.kind];
    const use = g.plan.uses[b.id];
    const { xf, floorY, frontFloorY } = lv;
    const units = use !== undefined && use.units.length > 0 && xf !== null;
    const dwelling = profile === "house" && use !== undefined && xf !== null && use.windows.length + (use.door !== null ? 1 : 0) > 0;
    if (units) {
      for (const [a, c] of unitDoorSpans(use, front, xf)) door(front, a, c, frontFloorY, 0);
    } else if (dwelling) {
      // (Its door's steps or porch are below.)
    } else if (profile === "industrial") {
      const d = industrialDoors(b, front);
      const dock = frontDock(front, d.s - d.width / 2, d.s + d.width / 2, frontFloorY, groundAt);
      if (dock !== null) stands.push(dockStand(b.id, front, dock));
      if (d.man !== null) door(front, d.man - 0.5 - STEP_WIDER, d.man + 0.5 + STEP_WIDER, frontFloorY, 0);
    } else if (role !== "church") {
      const d = plainDoor(b, front, profile);
      door(front, d.from, d.to, frontFloorY, d.least);
    }
    if (role === "church") {
      const t = steepleOf(g, lv, front);
      const at = offOf(t.w);
      stands.push(flightStand("church stoop", b.id, t.w, t.flight, 0, null, at));
      bars.push({ cx: t.cx, cz: t.cz, ux: front.tx, uz: front.tz, hu: t.half, hv: t.half, radius: HULL_RADIUS });
    }
    // The back's door and dock.
    const { wallTop } = roofHeights(b, lv);
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i] as WallRef;
      if (i === lv.frontAt || front.nx * w.nx + front.nz * w.nz >= -0.9 || w.length < 2.4) continue;
      if (profile === "house" && use !== undefined && use.windows.length > 0) continue;
      if (wallBlocked(g, b, w)) continue;
      const open = sideOpenings(g, b, { w, at: i, back: true, units, floorY, wallTop, profile });
      if (open.door !== null) door(w, open.door.s0 - STEP_WIDER, open.door.s1 + STEP_WIDER, open.door.y0, 1);
      if (open.platform !== null) stands.push(dockStand(b.id, w, open.platform));
    }
    // A home's front door.
    const home = b.kind === "house" || b.kind === "apartment" || b.kind === "boarding house";
    if (home && !lv.onPiles && xf !== null && use !== undefined && use.door !== null) {
      const e = houseEntry(g, b, front, xf, use.door.s, frontFloorY);
      const p = e.porch;
      if (p === null) stands.push(flightStand("house steps", b.id, front, e.flight, 0, null, groundAt));
      else {
        if (p.closed) bars.push(barOn(front, p.s0, p.s1, 0, p.depth, HULL_RADIUS));
        else {
          stands.push({ kind: "porch", building: b.id, w: front, s0: p.s0, s1: p.s1, top: [[0, p.deck], [p.depth, p.deck]], drawn: [0, p.depth], sides: true });
          // The rail on either side of the way in, with the posts in its line.
          if (p.gapAt - p.gapHalf - p.s0 >= 0.25) bars.push(barOn(front, p.s0, p.gapAt - p.gapHalf, p.depth - 0.09, p.depth, RAIL_RADIUS));
          if (p.s1 - p.gapAt - p.gapHalf >= 0.25) bars.push(barOn(front, p.gapAt + p.gapHalf, p.s1, p.depth - 0.09, p.depth, RAIL_RADIUS));
        }
        stands.push(flightStand("porch steps", b.id, front, e.flight, p.depth, p.deck, groundAt));
      }
    }
  }
  return { stands, bars };
}

/** The handrails' line outside a public stair's treads, and half their thickness (`stairGeometry.ts` draws them). */
export const RAIL_OUT = 0.12;
export const RAIL_THICK = 0.04;
/** A handrail is cut into pieces this long at most, metres: one that lies over another street's roadway or sidewalk is no wall. */
const RAIL_PIECE = 2;

/** A public stair's stand and its handrails. */
export function stairSteps(g: StepGround, st: Street): Steps {
  const f = publicStair(g, st);
  if (f === null) return { stands: [], bars: [] };
  return flightSteps(f, (x, z) => g.heightAt(x, z), (px, pz) => onStreet(g.plan.streets, st.id, px - g.anchor.x, pz - g.anchor.z));
}

/**
 * The stand and the handrails of a flight over the land (`heightAt`): the stand's top runs from an apron before the first tread, over the treads and their risers (walked over `RISER_RUN` at most), to an apron after the last; a
 * handrail on each side in pieces of `RAIL_PIECE`, each a wall unless `skipRail` says its middle lies where none stands (the town's stair over another street's roadway). The beach stair of the highway's stops
 * (`sim/roadside/wayStops.ts`) is laid by it, its flight made by `stairOver`.
 */
export function flightSteps(f: PublicStair, heightAt: (x: number, z: number) => number, skipRail: (x: number, z: number) => boolean): Steps {
  // Out is down the street from `a`, along is across it.
  const w = { ax: f.ax, az: f.az, tx: f.uz, tz: -f.ux, nx: f.ux, nz: f.uz };
  const groundAt: GroundOff = (s, off) => heightAt(w.ax + w.tx * s + w.nx * off, w.az + w.tz * s + w.nz * off);
  const { treads } = f;
  const first = treads[0] as (typeof treads)[number];
  const last = treads[treads.length - 1] as (typeof treads)[number];
  const top: [number, number][] = [];
  // Before the first tread, the apron down to the ground, as the far end's is.
  const before: [number, number][] = [[0, first.top]];
  addApron(before, -f.half, f.half, APRON_GRADE, (s, off) => groundAt(s, -off));
  const foot = before[1];
  if (foot !== undefined) top.push([-foot[0], foot[1]]);
  top.push([0, first.top]);
  for (let i = 1; i < treads.length; i++) {
    const a = treads[i - 1] as (typeof treads)[number];
    const b = treads[i] as (typeof treads)[number];
    // The riser, walked over as much of either tread as the shorter has to give.
    const r = min(RISER_RUN, a.to - a.from, b.to - b.from) / 2;
    top.push([b.from - r, a.top]);
    top.push([b.from + r, b.top]);
  }
  top.push([f.length, last.top]);
  addApron(top, -f.half, f.half, APRON_GRADE, groundAt);
  const bars: Bar[] = [];
  const pieces = floor(f.length / RAIL_PIECE) + 1;
  for (const side of [-1, 1]) {
    const s = side * (f.half + RAIL_OUT);
    for (let k = 0; k < pieces; k++) {
      const o0 = (f.length * k) / pieces;
      const o1 = (f.length * (k + 1)) / pieces;
      const px = w.ax + w.tx * s + (w.nx * (o0 + o1)) / 2;
      const pz = w.az + w.tz * s + (w.nz * (o0 + o1)) / 2;
      if (!skipRail(px, pz)) bars.push(barOn(w, s - RAIL_THICK, s + RAIL_THICK, o0, o1, RAIL_RADIUS));
    }
  }
  return { stands: [{ kind: "public stair", building: -1, w, s0: -f.half, s1: f.half, top, drawn: [0, f.length], sides: false }], bars };
}

/** Whether a place of the plan lies on the roadway or sidewalk of a street other than `self` (another stair's treads are its roadway). */
function onStreet(streets: readonly Street[], self: number, x: number, z: number): boolean {
  for (const st of streets) {
    if (st.id === self || st.kind === "rail") continue;
    const ex = st.b.x - st.a.x;
    const ez = st.b.z - st.a.z;
    const l2 = ex * ex + ez * ez;
    if (l2 < 1e-9) continue;
    const t = max(0, min(1, ((x - st.a.x) * ex + (z - st.a.z) * ez) / l2));
    const dx = x - st.a.x - ex * t;
    const dz = z - st.a.z - ez * t;
    const r = st.roadway / 2 + st.walk + 0.5;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

// ---- the grid over a world's steps, made as it is asked for

/** A building's or a stair's place: the box its steps lie in, and the steps once they have been asked for. */
type Source = { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly make: () => Steps; made: Steps | null };
type Grid = { readonly x0: number; readonly z0: number; readonly cols: number; readonly rows: number; readonly cells: (Steps | null)[]; readonly sources: readonly Source[] };
const GRIDS = new Map<number, Grid>();
const NONE: Steps = { stands: [], bars: [] };

/** The ground a seed's buildings are stood on: what the town is drawn on (`game/town/townGeometry.ts`, `townGround`). */
export function stepGround(seed: number): StepGround {
  return {
    plan: planFor(seed),
    anchor: siteFor(seed).anchor,
    heightAt: (x, z) => elevationSampleAt(seed, x, z).h + streetLiftD(seed, x, z).v,
    deckAt: (x, z) => deckTopAt(seed, x, z) ?? -Infinity,
  };
}

function gridFor(seed: number): Grid {
  const kept = GRIDS.get(seed);
  if (kept !== undefined) return kept;
  const g = stepGround(seed);
  const sources: Source[] = [];
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  const add = (cx: number, cz: number, ex: number, ez: number, make: () => Steps): void => {
    const s: Source = { x0: g.anchor.x + cx - ex, x1: g.anchor.x + cx + ex, z0: g.anchor.z + cz - ez, z1: g.anchor.z + cz + ez, make, made: null };
    sources.push(s);
    x0 = min(x0, s.x0);
    x1 = max(x1, s.x1);
    z0 = min(z0, s.z0);
    z1 = max(z1, s.z1);
  };
  for (const b of g.plan.buildings) {
    if (b.kind === "pier") continue;
    // The turned rectangle lies in a circle of its half diagonal.
    const r = sqrt(b.halfAlong * b.halfAlong + b.halfAcross * b.halfAcross) + REACH;
    add(b.centre.x, b.centre.z, r, r, () => buildingSteps(g, b));
  }
  for (const st of g.plan.streets) {
    if (st.kind !== "stair") continue;
    const pad = st.roadway / 2 + APRON_MOST + 2;
    add((st.a.x + st.b.x) / 2, (st.a.z + st.b.z) / 2, abs(st.b.x - st.a.x) / 2 + pad, abs(st.b.z - st.a.z) / 2 + pad, () => stairSteps(g, st));
  }
  const cols = sources.length === 0 ? 0 : floor((x1 - x0) / STEP_CELL) + 1;
  const rows = sources.length === 0 ? 0 : floor((z1 - z0) / STEP_CELL) + 1;
  const cells: (Steps | null)[] = [];
  for (let i = 0; i < cols * rows; i++) cells.push(null);
  const made = { x0, z0, cols, rows, cells, sources };
  GRIDS.set(seed, made);
  return made;
}

/** How near a cell a rectangle must come to be listed for it, metres: more than a hull's radius and a push. */
const NEAR = 1;

/** Whether the frame's rectangle comes within `NEAR` of the cell's box, by the box that holds it. */
function touches(cx: number, cz: number, ex: number, ez: number, x: number, z: number): boolean {
  const h = STEP_CELL / 2 + NEAR;
  return abs(cx - x) < ex + h && abs(cz - z) < ez + h;
}

/** The steps near a place of the world. */
export function stepsNear(seed: number, x: number, z: number): Steps {
  // The highway's stops' own (a beach access's crossing and stair, its shed): far from the town's grid, held by the stops' code per thread (`sim/roadside/wayStops.ts`). Nothing is made here.
  const stops = roadsideHooks();
  if (stops !== null) {
    const own = stops.stepsNear(seed, x, z);
    if (own !== null) return own;
  }
  // The forest's cabins: far from the town's grid, held by the forest's code (`sim/forest/cabinSteps.ts`).
  const forest = forestHooks();
  if (forest !== null) {
    const cabin = forest.stepsNear(seed, x, z);
    if (cabin !== null) return cabin;
  }
  const g = gridFor(seed);
  const c = floor((x - g.x0) / STEP_CELL);
  const r = floor((z - g.z0) / STEP_CELL);
  if (!(c >= 0 && r >= 0 && c < g.cols && r < g.rows)) return NONE;
  const i = r * g.cols + c;
  const kept = g.cells[i];
  if (kept !== null && kept !== undefined) return kept;
  const mx = g.x0 + (c + 0.5) * STEP_CELL;
  const mz = g.z0 + (r + 0.5) * STEP_CELL;
  const stands: Stand[] = [];
  const bars: Bar[] = [];
  for (const src of g.sources) {
    if (!touches((src.x0 + src.x1) / 2, (src.z0 + src.z1) / 2, (src.x1 - src.x0) / 2, (src.z1 - src.z0) / 2, mx, mz)) continue;
    const steps = (src.made ??= src.make());
    for (const st of steps.stands) {
      const o0 = (st.top[0] as readonly [number, number])[0];
      const o1 = (st.top[st.top.length - 1] as readonly [number, number])[0];
      const b = barOn(st.w, st.s0, st.s1, o0, o1, 0);
      if (touches(b.cx, b.cz, abs(b.ux) * b.hu + abs(b.uz) * b.hv, abs(b.uz) * b.hu + abs(b.ux) * b.hv, mx, mz)) stands.push(st);
    }
    for (const b of steps.bars) if (touches(b.cx, b.cz, abs(b.ux) * b.hu + abs(b.uz) * b.hv, abs(b.uz) * b.hu + abs(b.ux) * b.hv, mx, mz)) bars.push(b);
  }
  const made = stands.length === 0 && bars.length === 0 ? NONE : { stands, bars };
  g.cells[i] = made;
  return made;
}

// ---- walking

/** A stand's top `o` out from its wall. */
export function topOf(st: Stand, o: number): number {
  const p = st.top;
  let prev = p[0] as readonly [number, number];
  if (o <= prev[0]) return prev[1];
  for (let i = 1; i < p.length; i++) {
    const q = p[i] as readonly [number, number];
    if (o <= q[0]) return prev[1] + ((q[1] - prev[1]) * (o - prev[0])) / (q[0] - prev[0]);
    prev = q;
  }
  return prev[1];
}

/** The height of the steps over the land at (x, z), whose own height is `land`: `-Infinity` where none is over it. */
function stepsOver(steps: Steps, x: number, z: number, land: number): number {
  let best = -Infinity;
  for (const st of steps.stands) {
    const { w } = st;
    const dx = x - w.ax;
    const dz = z - w.az;
    const s = dx * w.tx + dz * w.tz;
    const o = dx * w.nx + dz * w.nz;
    const o0 = (st.top[0] as readonly [number, number])[0];
    const o1 = (st.top[st.top.length - 1] as readonly [number, number])[0];
    const qs = max(st.s0, min(st.s1, s));
    const qo = max(o0, min(o1, o));
    const d2 = (s - qs) * (s - qs) + (o - qo) * (o - qo);
    if (d2 >= SKIRT * SKIRT) continue;
    const top = topOf(st, qo);
    if (d2 === 0) best = max(best, top);
    else {
      const rise = top - land;
      if (rise > 0 && rise <= LOW) best = max(best, land + rise * (1 - sqrt(d2) / SKIRT));
    }
  }
  return best;
}

/** A ground field with the town's steps laid over it, for people on foot. Away from every step it is the field's own answers. */
export function withSteps(base: GroundField, seed: number): GroundField {
  /** The steps' height at a point, or `-Infinity` where the land is what is walked on. */
  const over = (x: number, z: number): number => {
    const steps = stepsNear(seed, x, z);
    if (steps.stands.length === 0) return -Infinity;
    const land = base.heightAt(x, z);
    const top = stepsOver(steps, x, z, land);
    return top > land ? top : -Infinity;
  };
  return {
    heightAt(x, z) {
      const top = over(x, z);
      return top > -Infinity ? top : base.heightAt(x, z);
    },
    normalAt(x, z, out: Vec3) {
      if (over(x, z) > -Infinity) {
        out.x = 0;
        out.y = 1;
        out.z = 0;
      } else base.normalAt(x, z, out);
    },
    // A flight is as steep as its steps: the walker keeps to it all the way down.
    standNormalY: (x, z) => (over(x, z) > -Infinity ? ROCK_STAND_NORMAL_Y : base.standNormalY?.(x, z) ?? GROUND_NORMAL_Y),
    above(x, y, z) {
      const top = over(x, z);
      if (top > -Infinity && y - top <= 0) return false;
      return base.above !== undefined ? base.above(x, y, z) : y - base.heightAt(x, z) > 0;
    },
  };
}

/**
 * The steps' version, part of the place's tunables and so of the level id: two machines that walk on different steps must not meet. Raise it when a
 * flight's, a porch's, a dock's or a stair's place or size changes with the plan and the ground as they were, or the way it is walked.
 */
export const STEP_TUNABLES: Readonly<Record<string, number>> = { STEPS: 3, STEP_SIDE: LOW, STEP_SKIRT: SKIRT, STEP_PUSH: PUSH };

type Point = { x: number; y: number; z: number };

/** Moves a hull off a rectangle, `most` metres at most, and takes the velocity's part into it away. `lu`, `lv` are its centre in the rectangle's axes, `(ux, uz)` and its turn `(uz, -ux)`. */
function pushOff(pos: Point, vel: Point, ux: number, uz: number, lu: number, lv: number, qu: number, qv: number, radius: number, most: number): boolean {
  const eu = lu - qu;
  const ev = lv - qv;
  const d2 = eu * eu + ev * ev;
  if (d2 >= radius * radius || d2 === 0) return false;
  const d = sqrt(d2);
  const push = min(most, radius - d + CLEAR);
  const nx = (eu / d) * ux + (ev / d) * uz;
  const nz = (eu / d) * uz - (ev / d) * ux;
  pos.x += nx * push;
  pos.z += nz * push;
  const into = vel.x * nx + vel.z * nz;
  if (into < 0) {
    vel.x -= into * nx;
    vel.z -= into * nz;
  }
  return true;
}

/** Holds a hull out of the steps' sides and of what stands beside them. Called once a tick after a player's move, before the town's walls (`townConstrain`), which have the last word. */
export function constrainSteps(seed: number, ground: GroundField | null, pos: Point, vel: Point): void {
  const steps = stepsNear(seed, pos.x, pos.z);
  if (steps === NONE) return;
  for (const b of steps.bars) {
    const dx = pos.x - b.cx;
    const dz = pos.z - b.cz;
    let lu = dx * b.ux + dz * b.uz;
    let lv = dx * b.uz - dz * b.ux;
    // A centre inside is taken out by the nearer side of the thickness.
    if (abs(lu) < b.hu && abs(lv) < b.hv) {
      const pu = b.hu - abs(lu);
      const pv = b.hv - abs(lv);
      const su = lu < 0 ? -1 : 1;
      const sv = lv < 0 ? -1 : 1;
      const du = pu < pv ? su * (pu + CLEAR) : 0;
      const dv = pu < pv ? 0 : sv * (pv + CLEAR);
      pos.x += du * b.ux + dv * b.uz;
      pos.z += du * b.uz - dv * b.ux;
      lu += du;
      lv += dv;
    }
    pushOff(pos, vel, b.ux, b.uz, lu, lv, max(-b.hu, min(b.hu, lu)), max(-b.hv, min(b.hv, lv)), b.radius, b.radius + CLEAR);
  }
  if (ground === null) return;
  // Over a porch or its steps: neither holds a hull that is on the other.
  let porch = -1;
  for (const st of steps.stands) if ((st.kind === "porch" || st.kind === "porch steps") && over(st, pos.x, pos.z)) porch = st.building;
  const feet = pos.y - PLAYER_HALF.y;
  for (const st of steps.stands) {
    // Over it, on it or coming down to it: its own sides do not hold it.
    if (!st.sides || over(st, pos.x, pos.z) || (st.building === porch && (st.kind === "porch" || st.kind === "porch steps"))) continue;
    const { w } = st;
    const s = (pos.x - w.ax) * w.tx + (pos.z - w.az) * w.tz;
    const o = (pos.x - w.ax) * w.nx + (pos.z - w.az) * w.nz;
    const o0 = (st.top[0] as readonly [number, number])[0];
    const o1 = (st.top[st.top.length - 1] as readonly [number, number])[0];
    if (s < st.s0 - HULL_RADIUS || s > st.s1 + HULL_RADIUS || o < o0 - HULL_RADIUS || o > o1 + HULL_RADIUS) continue;
    // The part of it that is a wall here: from the top down to where it is `LOW` over the land.
    const land = ground.heightAt(pos.x, pos.z);
    const high = reachOver(st, land + LOW);
    if (high === null) continue;
    // Straight before a flight that comes down to the land: it is walked up, however steep it is.
    if (s >= st.s0 && s <= st.s1 && o > o1 && high < o1) continue;
    const qs = max(st.s0, min(st.s1, s));
    const qo = max(o0, min(high, o));
    if (topOf(st, qo) - feet <= LOW) continue;
    // `pushOff` is in (u, its turn): along the wall, and out or in as the wall's frame is handed.
    const hand = w.tz * w.nx - w.tx * w.nz < 0 ? -1 : 1;
    pushOff(pos, vel, w.tx, w.tz, s, o * hand, qs, qo * hand, HULL_RADIUS, PUSH);
  }
}

/** Whether a place of the world is over a stand. */
function over(st: Stand, x: number, z: number): boolean {
  const { w } = st;
  const s = (x - w.ax) * w.tx + (z - w.az) * w.tz;
  const o = (x - w.ax) * w.nx + (z - w.az) * w.nz;
  return s >= st.s0 && s <= st.s1 && o >= (st.top[0] as readonly [number, number])[0] && o <= (st.top[st.top.length - 1] as readonly [number, number])[0];
}

/** How far out a stand's top is over `y`, or null where none of it is (a top falls from the wall outward). */
function reachOver(st: Stand, y: number): number | null {
  const p = st.top;
  let prev = p[0] as readonly [number, number];
  if (prev[1] <= y) return null;
  for (let i = 1; i < p.length; i++) {
    const q = p[i] as readonly [number, number];
    if (q[1] <= y) return prev[0] + ((q[0] - prev[0]) * (prev[1] - y)) / (prev[1] - q[1]);
    prev = q;
  }
  return prev[0];
}
