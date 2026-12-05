/**
 * The forest cabin as walked ground and walls, in the field's own vocabulary (`sim/town/steps/field.ts`): the floor and the porch's deck as one level stand, the plank steps at the deck's front edge as a sloping stand (as the
 * town's flights are), the four walls as thin bars (the front's in two pieces where the door is ajar or gone, so a walker goes in at the doorway), and the porch's two posts as bars. The stovepipe, woodpile, chair and barrel are
 * not solid in this stage. Handed to the field through the forest's door (`sim/town/forestHooks.ts`, `stepsNear`).
 *
 * A cell's steps are made on the first ask that is near its glade and kept (a top-level cache of at most 32 cells, the oldest dropped, not tied to the record pool): the ask's miss, which is nearly every ask, is the glade's
 * hash and disc (`gladeNear`) and one lookup, and allocates nothing.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Stand, Steps } from "../town/steps/field.js";
import { cabinPlan, PORCH_DEPTH, type CabinPlan } from "./cabin.js";
import { campPlan } from "./camp.js";
import { campSteps } from "./campSteps.js";
import { gladeNear } from "./cells.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "./tunables.js";

const { floor, max, min } = Math;

/** Sizes the drawing (`game/forest/cabinGeometry.ts`) uses, metres. */
const WALL = 0.1;
const DECK_OUT = 0.05;
const RISE = 0.2;
const TREAD = 0.28;
const STEP_W = 1.0;
const POST = 0.07;
/** The drawn door is 0.85 wide, which a hull of 0.8 across could pass by 2 cm: the walls' gap is wider by this on each side so that a person walking in does not have to aim. */
const DOOR_GAP = 0.85 + 0.2;
/** The apron's grade and how far past the last tread it may run, as the field's. */
const APRON_GRADE = 0.7;
const APRON_MOST = 1.2;
/** How far beyond the steps' reach a hull is asked about. */
const MARGIN = 1;

type Entry = { readonly seed: number; readonly i: number; readonly j: number; readonly steps: Steps | null; readonly cx: number; readonly cz: number; readonly r2: number };

const ENTRIES = new Map<number, Entry>();
/** The cells held, oldest first from `HEAD`, and how many. */
const KEPT_MOST = 32;
const RING = new Float64Array(KEPT_MOST);
const RING_STATE = new Int32Array(2);

/** The cabin's frame, a point `f` along its front and `s` along its side from the centre. */
function frame(p: CabinPlan, f: number): { ax: number; az: number; tx: number; tz: number; nx: number; nz: number } {
  return { ax: p.x + p.fx * f, az: p.z + p.fz * f, tx: -p.fz, tz: p.fx, nx: p.fx, nz: p.fz };
}

/** A wall's bar: from `s0` to `s1` along the side at `f` along the front (the wall's outer face is `f + thickness`). */
function wallBar(p: CabinPlan, s0: number, s1: number, f: number): Bar {
  const s = (s0 + s1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: (s1 - s0) / 2, hv: WALL / 2, radius: HULL_RADIUS };
}

/** A side wall's bar: from `f0` to `f1` along the front at `s` along the side. */
function sideBar(p: CabinPlan, f0: number, f1: number, s: number): Bar {
  const f = (f0 + f1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: p.fx, uz: p.fz, hu: (f1 - f0) / 2, hv: WALL / 2, radius: HULL_RADIUS };
}

/** A post's bar. */
function postBar(p: CabinPlan, s: number, f: number): Bar {
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: POST, hv: POST, radius: HULL_RADIUS };
}

/** The steps of one cabin. */
export function cabinSteps(p: CabinPlan): Steps {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const porch = p.porch ? PORCH_DEPTH : 0;
  const so = hw + DECK_OUT;
  const fb = hd + porch + DECK_OUT;
  const bars: Bar[] = [];
  bars.push(wallBar(p, -hw, hw, -hd + WALL / 2));
  if (p.door === 0) bars.push(wallBar(p, -hw, hw, hd - WALL / 2));
  else {
    bars.push(wallBar(p, -hw, -DOOR_GAP / 2, hd - WALL / 2));
    bars.push(wallBar(p, DOOR_GAP / 2, hw, hd - WALL / 2));
  }
  bars.push(sideBar(p, -hd, hd, -hw + WALL / 2));
  bars.push(sideBar(p, -hd, hd, hw - WALL / 2));
  if (p.porch) {
    bars.push(postBar(p, -(hw - 0.2), hd + porch - 0.15));
    bars.push(postBar(p, hw - 0.2, hd + porch - 0.15));
  }
  // The frame of both stands: on the front wall's line, `o` out from it (negative inside the cabin), `s` along it.
  const w = frame(p, hd);
  const stands: Stand[] = [];
  // The floor and the deck: one level stand over the footprint, the porch and the deck's rim.
  stands.push({ kind: "porch", building: -2, w, s0: -so, s1: so, top: [[-2 * hd - DECK_OUT, p.floor], [fb - hd, p.floor]], drawn: [-2 * hd, fb - hd], sides: true });
  // The plank steps: a slope along the treads' lips, sunk a quarter of a rise past the first, then the apron on to the land.
  const groundAt = (s: number, o: number): number => elevationSampleAt(p.seed, w.ax + w.tx * s + w.nx * o, w.az + w.tz * s + w.nz * o).h;
  const o0 = fb - hd;
  let low = Infinity;
  for (const s of [-STEP_W / 2, 0, STEP_W / 2]) for (const o of [o0, o0 + TREAD / 2, o0 + TREAD]) low = min(low, groundAt(s, o));
  const drop = max(0.05, p.floor - low);
  let n = floor(drop / RISE);
  if (n * RISE < drop - 1e-9) n += 1;
  n = min(12, max(2, n));
  const rise = drop / n;
  const top: [number, number][] = [[o0, p.floor], [o0 + TREAD, p.floor - rise - rise / 4], [o0 + n * TREAD, p.floor - n * rise - rise / 4]];
  const [lastO, lastY] = top[2] as [number, number];
  let reach = APRON_MOST;
  for (let k = 0; k <= 12; k++) {
    const d = (APRON_MOST * k) / 12;
    const at = lastY - APRON_GRADE * d;
    if (at <= groundAt(-STEP_W / 2, lastO + d) && at <= groundAt(0, lastO + d) && at <= groundAt(STEP_W / 2, lastO + d)) {
      reach = d;
      break;
    }
  }
  top.push([lastO + reach, lastY - APRON_GRADE * reach]);
  stands.push({ kind: "porch steps", building: -2, w, s0: -STEP_W / 2, s1: STEP_W / 2, top, drawn: [o0, lastO], sides: true });
  return { stands, bars };
}

/** Out of line: the entry of cell `(i, j)`, made and kept. */
function entryFor(seed: number, i: number, j: number, key: number): Entry {
  const plan = cabinPlan(seed, i, j);
  let made: Entry;
  if (plan === null) {
    // Not a cabin: a camp (everything of it within 7.5 m of the centre, the ask's margin as the cabin's), or nothing.
    const camp = campPlan(seed, i, j);
    if (camp === null) made = { seed, i, j, steps: null, cx: 0, cz: 0, r2: 0 };
    else made = { seed, i, j, steps: campSteps(camp), cx: camp.x, cz: camp.z, r2: (8 + MARGIN + 1) * (8 + MARGIN + 1) };
  } else {
    const hw = plan.width / 2;
    const hd = plan.depth / 2;
    const run = (plan.porch ? PORCH_DEPTH : 0) + hd + DECK_OUT + 12 * TREAD + APRON_MOST + MARGIN + 1;
    const side = hw + DECK_OUT + MARGIN + 1;
    made = { seed, i, j, steps: cabinSteps(plan), cx: plan.x, cz: plan.z, r2: run * run + side * side };
  }
  if (ENTRIES.has(key)) {
    ENTRIES.set(key, made);
    return made;
  }
  let count = RING_STATE[1] as number;
  if (count >= KEPT_MOST) {
    const head = RING_STATE[0] as number;
    ENTRIES.delete(RING[head] as number);
    RING[head] = key;
    RING_STATE[0] = (head + 1) % KEPT_MOST;
  } else {
    RING[((RING_STATE[0] as number) + count) % KEPT_MOST] = key;
    count += 1;
    RING_STATE[1] = count;
  }
  ENTRIES.set(key, made);
  return made;
}

/** The steps of the cabin whose glade holds (x, z), or null: no glade near, no cabin in it, or the point beyond the cabin's reach. Made on the first ask per cell and kept. */
export function forestStepsNear(seed: number, x: number, z: number): Steps | null {
  if (!gladeNear(seed, x, z)) return null;
  const i = floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
  const j = floor(z / FOREST_CELL);
  // A key a small integer (never boxed): a column is never negative, and two rows 2,048 apart (a million metres) share a key, which the entry's own cell tells apart.
  const key = i * 2048 + (j + 1024);
  let e = ENTRIES.get(key);
  if (e === undefined || e.seed !== seed || e.i !== i || e.j !== j) e = entryFor(seed, i, j, key);
  if (e.steps === null) return null;
  const dx = x - e.cx;
  const dz = z - e.cz;
  if (dx * dx + dz * dz > e.r2) return null;
  return e.steps;
}
