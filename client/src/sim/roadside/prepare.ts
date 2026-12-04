/**
 * The stops' table made once per world, outside any terrain sample, in the engine's three hooks' shape: `prepareStops` makes it (on any thread, the walk reading the ground; the engine's prep
 * worker is where it belongs), `installStops` takes one made elsewhere (a structured clone of typed arrays, which is all a table is) into this thread, and `stopsPrepared` says whether this thread
 * holds the world's.
 *
 * Nothing in the running game calls these yet: the world's start does not make the table, and no terrain sample asks for it. Where a thread asks the lookup (`roadsideAt`) for a world whose table it
 * does not hold, the lookup makes it there (the fallback: `lookup.ts`, `use`), with the same result, since the table is a function of the seed.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { held, keep } from "./lookup.js";
import { INDEX_COUNT, buildStops, type StopTable } from "./stops.js";
import { walkWorld } from "./walk.js";

/** What `prepareStops` makes and `installStops` takes: the table itself (typed arrays and numbers only: it is cloned across a worker's boundary as it is). */
export type PreparedStops = StopTable;

/** Makes the table of a world, and keeps nothing: the walk's working is let go of when this returns. */
export function prepareStops(seed: number): PreparedStops {
  return buildStops(walkWorld(seed)).table;
}

/** Whether a value is a table made for `seed`, whole enough to be asked: its arrays all `n` long, its index the right length. */
function whole(seed: number, p: unknown): p is PreparedStops {
  if (typeof p !== "object" || p === null) return false;
  const t = p as Record<string, unknown>;
  if (t.seed !== seed || typeof t.n !== "number" || typeof t.cxFirst !== "number") return false;
  const n = t.n;
  const per: readonly [string, new (...a: never[]) => ArrayBufferView][] = [
    ["kind", Uint8Array], ["kinds", Uint8Array], ["slot", Int32Array], ["side", Int8Array], ["z", Float64Array], ["near", Float64Array], ["depth", Float64Array], ["length", Float64Array],
    ["h0", Float64Array], ["sa", Float64Array], ["sc", Float64Array], ["mouthIn", Float64Array], ["mouthOut", Float64Array], ["cut", Float64Array], ["tier", Uint8Array], ["terraced", Uint8Array],
    ["hash", Uint32Array],
  ];
  for (const [name, type] of per) {
    const a = t[name];
    if (!(a instanceof type) || (a as unknown as { length: number }).length !== n) return false;
  }
  return t.index instanceof Int32Array && t.index.length === INDEX_COUNT && t.cx instanceof Float64Array;
}

/** Takes a table made for `seed` elsewhere into this thread. Answers whether it was taken: not where it is not whole, or where this thread holds the world's already. */
export function installStops(seed: number, prepared: unknown): boolean {
  if (!whole(seed, prepared)) return false;
  return keep(seed, prepared);
}

/** Whether this thread holds the world's table, made here or installed. */
export function stopsPrepared(seed: number): boolean {
  return held(seed);
}
