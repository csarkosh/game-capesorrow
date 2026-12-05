/**
 * The stops' table made once per world, outside any terrain sample, in the engine's three hooks' shape: `prepareStops` makes it (on any thread, the walk reading the ground; the engine's prep
 * worker is where it belongs), `installStops` takes one made elsewhere (a structured clone of typed arrays, which is all a table is) into this thread, and `stopsPrepared` says whether this thread
 * holds the world's.
 *
 * The place hands the engine `prepareHeld`, `installStops` and `stopsPrepared` as its `prepare`, `install` and `isPrepared` (`place.ts`): the engine's prep worker makes the table and keeps it for its own samples
 * (`prepareHeld`), the page takes the clone it posts (`installStops`), and a world worker that was told the page held it already (so was not asked to prepare) makes it itself, outside any sample, when it is
 * asked for the spawn's cells (`world.worker.ts`: `ensureStops`). A terrain sample, a car's step or a frame never makes it: a thread that was not given the table sees no stop (`lookup.ts`, `padAtU`, `missed`).
 * The lookup's own `roadsideAt` and `roadsideAtU`, for a tool or a test, make the table where it is not held, with the same result, since it is a function of the seed.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { held, keep, stopsFor } from "./lookup.js";
import { buildStops, type StopTable } from "./stops.js";
import { WAY_STRIDE } from "./stair.js";
import { padsOf } from "./pad.js";
import { waysOf } from "./wayStops.js";
import { walkWorld } from "./walk.js";
import { SLOT_FIRST, SLOT_LAST } from "./tunables.js";

/** What `prepareStops` makes and `installStops` takes: the table itself (typed arrays and numbers only: it is cloned across a worker's boundary as it is). */
export type PreparedStops = StopTable;

/** Makes the table of a world, and keeps nothing: the walk's working is let go of when this returns. */
export function prepareStops(seed: number): PreparedStops {
  return buildStops(walkWorld(seed)).table;
}

/**
 * What the place's `prepare` hook is: the table of a world, made here where this thread does not hold it, **and held here** for this thread's own samples; the table handed back is the one held (the engine posts a
 * clone of it to the page). Where this thread holds the world's already, that one.
 */
export function prepareHeld(seed: number): PreparedStops {
  if (!held(seed)) installStops(seed, prepareStops(seed));
  return stopsFor(seed);
}

/** Makes sure this thread holds the world's table, outside any sample: made where it is not held (a world worker the page told that it held the table already). Answers whether it had to make it. */
export function ensureStops(seed: number): boolean {
  if (held(seed)) return false;
  prepareHeld(seed);
  return true;
}

/** Whether a value is a table made for `seed`, whole enough to be asked: its arrays all `n` long, its index the right length. */
function whole(seed: number, p: unknown): p is PreparedStops {
  if (typeof p !== "object" || p === null) return false;
  const t = p as Record<string, unknown>;
  if (t.seed !== seed || typeof t.n !== "number" || typeof t.cxFirst !== "number") return false;
  // Only the home table is installed through this door: its slots are the home slots.
  if (t.firstSlot !== SLOT_FIRST || t.slotCount !== SLOT_LAST - SLOT_FIRST + 1) return false;
  const n = t.n;
  const per: readonly [string, new (...a: never[]) => ArrayBufferView][] = [
    ["kind", Uint8Array], ["kinds", Uint8Array], ["slot", Int32Array], ["side", Int8Array], ["z", Float64Array], ["near", Float64Array], ["depth", Float64Array], ["length", Float64Array],
    ["h0", Float64Array], ["sa", Float64Array], ["sc", Float64Array], ["mouthIn", Float64Array], ["mouthOut", Float64Array], ["cut", Float64Array], ["tier", Uint8Array], ["terraced", Uint8Array],
    ["hash", Uint32Array], ["way", Uint8Array], ["wayForm", Uint8Array], ["trFirst", Int32Array], ["trCount", Int32Array],
  ];
  for (const [name, type] of per) {
    const a = t[name];
    if (!(a instanceof type) || (a as unknown as { length: number }).length !== n) return false;
  }
  if (!(t.wayAt instanceof Float64Array) || t.wayAt.length !== n * WAY_STRIDE) return false;
  const pool = t.trFrom;
  if (!(pool instanceof Float64Array)) return false;
  for (const name of ["trTo", "trTop", "trUnder"]) {
    const a = t[name];
    if (!(a instanceof Float64Array) || a.length !== pool.length) return false;
  }
  return t.index instanceof Int32Array && t.index.length === (t.slotCount as number) + 2 && t.cx instanceof Float64Array;
}

/** Takes a table made for `seed` elsewhere into this thread. Answers whether it was taken: not where it is not whole, or where this thread holds the world's already. */
export function installStops(seed: number, prepared: unknown): boolean {
  if (!whole(seed, prepared)) return false;
  if (!keep(seed, prepared)) return false;
  // The beach accesses' steps are made now, outside any sample, as the table is: a walker's first step near one makes nothing.
  waysOf(seed);
  // The pull-offs' and the gas stations' things (their walls, what a car knocks down, their mouths) are made now too, outside any sample: a car's first step makes nothing.
  padsOf(seed);
  return true;
}

/** Whether this thread holds the world's table, made here or installed. */
export function stopsPrepared(seed: number): boolean {
  return held(seed);
}
