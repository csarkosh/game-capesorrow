/**
 * Whether a value received from another thread (a structured clone) is a stops' table made for a world, whole enough to be held and asked, whatever its slots: the home table's (`prepare.ts`) and a far window's (`farWalk.ts`).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { WAY_STRIDE } from "./stair.js";
import type { StopTable } from "./stops.js";

/** Whether a value is a table made for `seed` over `slotCount` slots from `firstSlot`, whole enough to be asked: its arrays all `n` long, its index the right length. */
export function wholeTable(seed: number, p: unknown, firstSlot: number, slotCount: number): p is StopTable {
  if (typeof p !== "object" || p === null) return false;
  const t = p as Record<string, unknown>;
  if (t.seed !== seed || typeof t.n !== "number" || typeof t.cxFirst !== "number") return false;
  if (t.firstSlot !== firstSlot || t.slotCount !== slotCount) return false;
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
