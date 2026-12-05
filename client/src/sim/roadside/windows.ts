/**
 * The stops' windows: a `StopWindow` is a table of stops made over a run of the highway (`StopTable`: `firstSlot`, `slotCount`) and everything a thread derives from it, held until the window is let go, so that
 * letting a window go lets all of it go: the lookup's ready arrays, the lots' things (`pad.ts`), the beach accesses' steps (`wayStops.ts`), the furniture's spans (`mouth.ts`) and what the drawing keeps of it
 * (`game/town/padLamps.ts`). A world's windows are held in a small registry per seed, in the order they were added.
 *
 * For now the only window is the **home** one: the table the walk makes over the home slots (`SLOT_FIRST` to `SLOT_LAST`), key 0, whose stops are numbered from 0, so every number and id it gives is what it was
 * when the world had one table (`PAD_ID_BASE + 16 * i`, the drawing's item keys `i * 8 + k`).
 *
 * **Which window holds a place** is asked by z through a register: a caller that needs the answer writes z into `ASK` and calls `windowFor(seed)` (a fraction handed to a call that is not folded into its caller is
 * a new number on the heap; a store into a typed array makes none). `ASK[0]` NaN asks for the home window. Nothing here allocates once a window is held.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { Pads } from "./pad.js";
import type { Ready } from "./lookup.js";
import type { StopTable } from "./stops.js";
import type { Ways } from "./wayStops.js";
import { SLOT } from "./tunables.js";

/** The home window's key. */
export const HOME_KEY = 0;

/** One table and what is derived from it. The derived fields start null and are filled the first time something asks (outside any sample, once the table is held). */
export class StopWindow {
  readonly seed: number;
  readonly key: number;
  readonly table: StopTable;
  /** The number of this window's first stop: stop `i` of it is stop `firstNumber + i` of the world, the number its ids and its drawing's keys are made from. */
  readonly firstNumber: number;
  /** The z this window answers for: from `zLo` (included) to `zHi` (excluded), the slots its index covers. */
  readonly zLo: number;
  readonly zHi: number;
  ready: Ready | null = null;
  pads: Pads | null = null;
  ways: Ways | null = null;
  spans: Float64Array | null = null;
  /** What the drawing keeps of the window (the lamps of its stations): the drawing's own type, left to it. */
  drawn: unknown = null;

  constructor(seed: number, key: number, table: StopTable, firstNumber: number) {
    this.seed = seed;
    this.key = key;
    this.table = table;
    this.firstNumber = firstNumber;
    this.zLo = (table.firstSlot - 1) * SLOT;
    this.zHi = (table.firstSlot + table.slotCount + 1) * SLOT;
  }
}

/** The z a caller asks `windowFor` about: a register (NaN: the home window). */
export const ASK = new Float64Array(1);
ASK[0] = NaN;

/** The windows held, by seed: looked up by key and never walked (the list of one seed is). */
const BY_SEED = new Map<number, StopWindow[]>();

const NONE: readonly StopWindow[] = [];

/** The windows a thread holds for `seed`, the home one first, in a list that is the registry's own (read it, do not keep it). */
export function windowsOf(seed: number): readonly StopWindow[] {
  return BY_SEED.get(seed) ?? NONE;
}

/** Adds a window to the registry; false, and nothing added, where the seed holds a window with its key already. */
export function addWindow(w: StopWindow): boolean {
  let list = BY_SEED.get(w.seed);
  if (list === undefined) {
    list = [];
    BY_SEED.set(w.seed, list);
  }
  for (let i = 0; i < list.length; i++) if ((list[i] as StopWindow).key === w.key) return false;
  list.push(w);
  return true;
}

/** The home window of `seed`, or null where this thread holds none. */
export function homeWindow(seed: number): StopWindow | null {
  const list = BY_SEED.get(seed);
  if (list === undefined) return null;
  for (let i = 0; i < list.length; i++) if ((list[i] as StopWindow).key === HOME_KEY) return list[i] as StopWindow;
  return null;
}

/**
 * The window of `seed` that holds the z in `ASK[0]`, null where the seed holds none or none holds it; the home window where `ASK[0]` is NaN. Makes nothing.
 */
export function windowFor(seed: number): StopWindow | null {
  const list = BY_SEED.get(seed);
  if (list === undefined) return null;
  const z = ASK[0] as number;
  if (z !== z) return homeWindow(seed);
  for (let i = 0; i < list.length; i++) {
    const w = list[i] as StopWindow;
    if (z >= w.zLo && z < w.zHi) return w;
  }
  return null;
}

/** The number of stop `i` of a window: the world's own count of stops, stable whatever else is held. */
export function stopNumber(w: StopWindow, i: number): number {
  return w.firstNumber + i;
}

/** The window holding the stop numbered `num` and the stop's index in it, or null. For the drawing and the tools: it makes an object, so not for a sample. */
export function windowOfStop(seed: number, num: number): { readonly window: StopWindow; readonly index: number } | null {
  const list = windowsOf(seed);
  for (let k = 0; k < list.length; k++) {
    const w = list[k] as StopWindow;
    if (num >= w.firstNumber && num < w.firstNumber + w.table.n) return { window: w, index: num - w.firstNumber };
  }
  return null;
}
