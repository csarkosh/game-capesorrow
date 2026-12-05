/**
 * What a beach access is to a walker on foot: the boarded crossing over the railroad, the stair (or the gravel path) down the seaward bank, its handrails, and the toilet shed on the lot, as the steps of the town are
 * (`sim/town/steps/field.ts`): stands that are ground for a person (`withSteps`) and bars a hull is held out of (`constrainSteps`). The table holds the way (`stair.ts`, made with it); this reads it, once for a
 * world, from the table this thread holds (never making it), and answers `stepsNear` for the walked ground through the place's hooks.
 *
 * - **The crossing** is one stand: its top is the bench's height at the landward end, `CROSS_TOP` over it on the boards (a ramp of `CROSS_RAMP` at each end, so no step is taken that a foot cannot), and the bench's
 *   at the seaward end where the head is. Its sides are not walls (a board is under half a metre high, which a walker steps on).
 * - **The stair** is the town's public stair laid over the bank (`flightSteps`, the flight `stairOver` made when the table was): a stand over the treads, with the aprons before the first and after the last, and a
 *   handrail on each side as a run of walls. A path has no stand: the land is walked.
 * - **The shed** is a bar: a box a walker is held out of.
 * The handrails are walls to the car too (`pad.ts` adds them to the pads' walls). The sources are kept by seed and looked up by a box of the world, in typed arrays: a lookup makes nothing, and a thread that
 * holds no table answers null.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { HULL_RADIUS } from "../town/hull.js";
import { flightSteps, type Bar, type Stand, type Steps } from "../town/steps/field.js";
import type { PublicStair, Tread } from "../town/steps/entries.js";
import { padX, tangentOf } from "./frame.js";
import { ASK, onDrop, windowFor, type StopWindow } from "./windows.js";
import { layoutStation, STATE_LONG_DEAD } from "./station.js";
import type { StopTable } from "./stops.js";
import { WAY_NONE, WAY_STAIR, WAY_STRIDE, W_CX, W_CY, W_CZ, W_DX, W_DZ, W_FX, W_FZ, W_HX, W_HY, W_HZ, W_LEN, W_UX, W_UZ } from "./stair.js";
import { BEACH, GAS, LAMP_HALF, SIGN_POST_HALF, CROSS_HALF, CROSS_RAMP, CROSS_TOP, CROSS_WIDE, SHED_HALF_ACROSS, SHED_HALF_ALONG, SHED_U, WAY_HALF } from "./tunables.js";

const { max, min } = Math;

/** How far past a stop's way or shed a source's box reaches, metres: a hull's radius and the push of a side, and room. */
const ROOM = 4;

/** One source: the box of the world it lies in, and its steps. */
export type WaySource = { readonly stop: number; readonly kind: "way" | "shed" | "station"; readonly steps: Steps };

/** A world's beach accesses as the walked ground has them. */
export class Ways {
  seed = NaN;
  n = 0;
  x0 = new Float64Array(0);
  x1 = new Float64Array(0);
  z0 = new Float64Array(0);
  z1 = new Float64Array(0);
  sources: WaySource[] = [];
  /** The flight of stop `i`, for the drawing and the car's walls: by stop index; null where there is none. */
  flights: (PublicStair | null)[] = [];
}

const EMPTY = new Ways();

/** The flight of stop `i` of a table as `stairOver` made it: from the head along the line, its treads from the pool. */
export function flightOf(t: StopTable, i: number): PublicStair | null {
  if (t.wayForm[i] !== WAY_STAIR) return null;
  const o = i * WAY_STRIDE;
  const treads: Tread[] = [];
  const first = t.trFirst[i] as number;
  for (let k = 0; k < (t.trCount[i] as number); k++) treads.push({ from: t.trFrom[first + k] as number, to: t.trTo[first + k] as number, top: t.trTop[first + k] as number, under: t.trUnder[first + k] as number });
  return { ax: t.wayAt[o + W_HX] as number, az: t.wayAt[o + W_HZ] as number, ux: t.wayAt[o + W_UX] as number, uz: t.wayAt[o + W_UZ] as number, length: t.wayAt[o + W_LEN] as number, half: WAY_HALF, treads };
}

/** The crossing's stand: along its line from the railroad's centre less `CROSS_HALF` to its seaward end; the boards' top over the bench. */
function crossingStand(t: StopTable, i: number): Stand {
  const o = i * WAY_STRIDE;
  const dx = t.wayAt[o + W_DX] as number;
  const dz = t.wayAt[o + W_DZ] as number;
  const ax = (t.wayAt[o + W_CX] as number) - dx * CROSS_HALF;
  const az = (t.wayAt[o + W_CZ] as number) - dz * CROSS_HALF;
  const y0 = t.wayAt[o + W_CY] as number;
  const y1 = t.wayAt[o + W_HY] as number;
  const len = 2 * CROSS_HALF;
  const w = { ax, az, tx: dz, tz: -dx, nx: dx, nz: dz };
  const top: [number, number][] = [[0, y0], [CROSS_RAMP, y0 + CROSS_TOP], [len - CROSS_RAMP, y1 + CROSS_TOP], [len, y1]];
  return { kind: "beach crossing", building: -1, w, s0: -CROSS_WIDE, s1: CROSS_WIDE, top, drawn: [0, len], sides: false };
}

/** The lot's shed as a bar a walker is held out of. */
function shedBar(t: StopTable, i: number): Bar {
  const zc = t.z[i] as number;
  const tan = tangentOf(t, zc);
  return { cx: padX(t, SHED_U, zc), cz: zc, ux: tan[0], uz: tan[1], hu: SHED_HALF_ALONG, hv: SHED_HALF_ACROSS, radius: HULL_RADIUS };
}

/** The half width of a pump's box across and along, and a canopy column's half side, metres (`game/town/padStation.ts` draws the same). */
const PUMP_BAR = { along: 0.4, across: 0.28 } as const;
const COLUMN_HALF = 0.2;

/**
 * What a gas station is to a walker: the bars he is held out of (the store, each pump, a canopy column at each end of each island, the pole sign's post and each lamp post). An island is a step of 20 cm, which he walks
 * over; the curb is 20 cm too. Every bar is `HULL_RADIUS` wide.
 */
function stationBars(seed: number, t: StopTable, i: number): Bar[] {
  const st = layoutStation(seed, t, i);
  const bars: Bar[] = [];
  const bar = (u: number, z: number, hz: number, hu: number): void => {
    const tan = tangentOf(t, z);
    bars.push({ cx: padX(t, u, z), cz: z, ux: tan[0], uz: tan[1], hu: hz, hv: hu, radius: HULL_RADIUS });
  };
  bar(st.store.u, st.store.z, st.store.hz, st.store.hu);
  // (A dead station has no pump: its islands are bare, and no bar stands where nothing is drawn.)
  if (st.state !== STATE_LONG_DEAD) for (const p of st.pumps) bar(p.u, p.z, PUMP_BAR.along, PUMP_BAR.across);
  for (const isle of st.islands) for (const sg of [-1, 1]) bar(isle.u, isle.z + sg * (isle.hz - 0.45), COLUMN_HALF, COLUMN_HALF);
  if (st.sign !== null) bar(st.sign.u, st.sign.z, SIGN_POST_HALF, SIGN_POST_HALF);
  for (const p of st.posts) bar(p.u, p.z, LAMP_HALF, LAMP_HALF);
  return bars;
}

/** The ways of a held table. Makes ground samples (the aprons of the stair's ends): once, where the table is held. */
export function layoutWays(seed: number, t: StopTable): Ways {
  const w = new Ways();
  w.seed = seed;
  const heightAt = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const boxes: number[] = [];
  const sources: WaySource[] = [];
  w.flights = [];
  for (let i = 0; i < t.n; i++) {
    w.flights.push(null);
    if (t.kind[i] === GAS && (t.side[i] as number) > 0) {
      const bars = stationBars(seed, t, i);
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const b of bars) {
        const r = max(b.hu, b.hv) + ROOM;
        x0 = min(x0, b.cx - r);
        x1 = max(x1, b.cx + r);
        z0 = min(z0, b.cz - r);
        z1 = max(z1, b.cz + r);
      }
      boxes.push(x0, x1, z0, z1);
      sources.push({ stop: i, kind: "station", steps: { stands: [], bars } });
      continue;
    }
    if (t.kind[i] !== BEACH || (t.side[i] as number) < 0) continue;
    const bar = shedBar(t, i);
    const r = max(bar.hu, bar.hv) + ROOM;
    boxes.push(bar.cx - r, bar.cx + r, bar.cz - r, bar.cz + r);
    sources.push({ stop: i, kind: "shed", steps: { stands: [], bars: [bar] } });
    if ((t.wayForm[i] as number) === WAY_NONE) continue;
    const o = i * WAY_STRIDE;
    const stands: Stand[] = [crossingStand(t, i)];
    const bars: Bar[] = [];
    const flight = flightOf(t, i);
    w.flights[i] = flight;
    if (flight !== null) {
      const f = flightSteps(flight, heightAt, () => false);
      for (const s of f.stands) stands.push(s);
      for (const b of f.bars) bars.push(b);
    }
    const xs = [t.wayAt[o + W_CX] as number, t.wayAt[o + W_HX] as number, t.wayAt[o + W_FX] as number];
    const zs = [t.wayAt[o + W_CZ] as number, t.wayAt[o + W_HZ] as number, t.wayAt[o + W_FZ] as number];
    const pad = CROSS_HALF + WAY_HALF + ROOM + 2;
    boxes.push(min(...xs) - pad, max(...xs) + pad, min(...zs) - pad, max(...zs) + pad);
    sources.push({ stop: i, kind: "way", steps: { stands, bars } });
  }
  w.n = sources.length;
  w.sources = sources;
  w.x0 = Float64Array.from(sources, (_, k) => boxes[k * 4] as number);
  w.x1 = Float64Array.from(sources, (_, k) => boxes[k * 4 + 1] as number);
  w.z0 = Float64Array.from(sources, (_, k) => boxes[k * 4 + 2] as number);
  w.z1 = Float64Array.from(sources, (_, k) => boxes[k * 4 + 3] as number);
  return w;
}

const SEED = new Float64Array(1);
SEED[0] = NaN;
let NOW: Ways = EMPTY;
/** The z the ways in `NOW` answer for: from `RANGE[0]` (included) to `RANGE[1]` (excluded), the window's. */
const RANGE = new Float64Array(2);

// A window let go (`windows.ts`) is forgotten here when it is the one held: the next ask finds the registry without it.
onDrop((w) => {
  if (w.ways !== NOW) return;
  NOW = EMPTY;
  SEED[0] = NaN;
  RANGE[0] = 0;
  RANGE[1] = 0;
});

/** The ways of a window, made once from its table (a window holds its own, and lets it go with itself): the ground samples of the stair's aprons are taken here, where the table is held. */
export function waysOfWindow(win: StopWindow): Ways {
  let w = win.ways;
  if (w === null) {
    w = layoutWays(win.seed, win.table);
    win.ways = w;
  }
  return w;
}

/** The ways of the world's home window, made once from the table this thread holds: empty, and nothing made, where it holds none. For what asks once (the drawing, a test, the pads' walls). */
export function waysOf(seed: number): Ways {
  ASK[0] = NaN;
  return waysSwitch(seed);
}

/** Out of line: the slow road of `waysOf` and `stopStepsNear`: the ways of the window of `seed` that holds the z in `ASK[0]` (the home window's where it is NaN), made once. Empty where this thread holds none. */
function waysSwitch(seed: number): Ways {
  const win = windowFor(seed);
  if (win === null) return EMPTY;
  const w = waysOfWindow(win);
  NOW = w;
  SEED[0] = seed;
  RANGE[0] = win.zLo;
  RANGE[1] = win.zHi;
  return w;
}

/**
 * The steps a walker meets near (x, z): a beach access's crossing and stair with their handrails, or its shed; null where none is within `ROOM` of the point or this thread holds no table. Makes nothing once the window's ways are made.
 */
export function stopStepsNear(seed: number, x: number, z: number): Steps | null {
  let w = NOW;
  if (seed !== SEED[0] || z < (RANGE[0] as number) || z >= (RANGE[1] as number)) {
    ASK[0] = z;
    w = waysSwitch(seed);
  }
  for (let k = 0; k < w.n; k++) {
    if (x >= (w.x0[k] as number) && x <= (w.x1[k] as number) && z >= (w.z0[k] as number) && z <= (w.z1[k] as number)) return (w.sources[k] as WaySource).steps;
  }
  return null;
}

/** The handrails of a window's stairs as boxes (centre x, z, unit along, half along, half across), for the car's walls: a stair's rails are walls to a car as the shed is. */
export function railBoxesOf(w: Ways): { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }[] {
  const out: { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }[] = [];
  for (const s of w.sources) {
    if (s.kind !== "way") continue;
    for (const b of s.steps.bars) out.push({ cx: b.cx, cz: b.cz, ux: b.ux, uz: b.uz, hu: b.hu, hv: b.hv });
  }
  return out;
}

/** The handrails of the world's home window's stairs. */
export function railBoxes(seed: number): { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }[] {
  return railBoxesOf(waysOf(seed));
}
