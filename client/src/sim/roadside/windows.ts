/**
 * The stops' windows: a `StopWindow` is a table of stops made over a run of the highway (`StopTable`: `firstSlot`, `slotCount`) and everything a thread derives from it, held until the window is let go, so that
 * letting a window go lets all of it go: the lookup's ready arrays, the lots' things (`pad.ts`), the beach accesses' steps (`wayStops.ts`), the furniture's spans (`mouth.ts`) and what the drawing keeps of it
 * (`game/town/padLamps.ts`). A world's windows are held in a small registry per seed, in the order they were added.
 *
 * The **home** window is the one made first: the table the walk makes over the home slots (`SLOT_FIRST` to `SLOT_LAST`), key 0, whose stops are numbered from 0, so every number and id it gives is what it was
 * when the world had one table (`PAD_ID_BASE + 16 * i`, the drawing's item keys `i * 8 + k`). A **far** window (`farWalk.ts`, keyed `farKey(w)`) holds the stops of 8,192 m of the highway on a fixed lattice; its stops' numbers
 * are `farFirstNumber(w) + q` for the lattice position `q` they stand at (`farLattice.ts`: not contiguous, and never the home window's), and it answers exactly for z in `[w * 8192, (w + 1) * 8192)`.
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
  /** The z this window answers for: from `zLo` (included) to `zHi` (excluded), the slots its index covers (a far window's own 8,192 m exactly). */
  readonly zLo: number;
  readonly zHi: number;
  /** A far window's stops' lattice positions, by stop (their numbers are `firstNumber + lattice[i]`); null for the home window, whose stops are numbered in the table's order. */
  readonly lattice: Uint8Array | null;
  ready: Ready | null = null;
  pads: Pads | null = null;
  ways: Ways | null = null;
  spans: Float64Array | null = null;
  /** What the drawing keeps of the window (the lamps of its stations): the drawing's own type, left to it. */
  drawn: unknown = null;

  constructor(seed: number, key: number, table: StopTable, firstNumber: number, range: { readonly zLo: number; readonly zHi: number; readonly lattice: Uint8Array } | null = null) {
    this.seed = seed;
    this.key = key;
    this.table = table;
    this.firstNumber = firstNumber;
    this.zLo = range === null ? (table.firstSlot - 1) * SLOT : range.zLo;
    this.zHi = range === null ? (table.firstSlot + table.slotCount + 1) * SLOT : range.zHi;
    this.lattice = range === null ? null : range.lattice;
  }
}

/** The z a caller asks `windowFor` about: a register (NaN: the home window). */
export const ASK = new Float64Array(1);
ASK[0] = NaN;

/** How many times a registry changed (a window added or let go), since the thread began: what the drawing compares to know that its keepsakes of windows may name one that is gone. */
const EPOCH = new Float64Array(1);
export function windowsEpoch(): number {
  return EPOCH[0] as number;
}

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
  EPOCH[0] = (EPOCH[0] as number) + 1;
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

/** The number of stop `i` of a window: the world's own count of stops, stable whatever else is held (a far window's is its lattice position's). */
export function stopNumber(w: StopWindow, i: number): number {
  return w.lattice === null ? w.firstNumber + i : w.firstNumber + (w.lattice[i] as number);
}

/** The window holding the stop numbered `num` and the stop's index in it, or null. For the drawing and the tools: it makes an object, so not for a sample. */
export function windowOfStop(seed: number, num: number): { readonly window: StopWindow; readonly index: number } | null {
  const list = windowsOf(seed);
  for (let k = 0; k < list.length; k++) {
    const w = list[k] as StopWindow;
    if (w.lattice !== null) {
      for (let i = 0; i < w.table.n; i++) if (w.firstNumber + (w.lattice[i] as number) === num) return { window: w, index: i };
      continue;
    }
    if (num >= w.firstNumber && num < w.firstNumber + w.table.n) return { window: w, index: num - w.firstNumber };
  }
  return null;
}

/** What is told when a window is let go (the lookups forget the window they hold in a register): registered once by each module that keeps one. */
const DROPPED: ((w: StopWindow) => void)[] = [];

/** Registers a function told of every window `dropWindow` lets go of. */
export function onDrop(f: (w: StopWindow) => void): void {
  DROPPED.push(f);
}

/**
 * Lets a window go: removes it from the seed's registry (so no lookup finds it) and tells whatever holds it in a register to forget it, so that the window, its table and everything derived from it can be collected. The home
 * window is not let go (false); nor is a key the seed does not hold. Outside any sample.
 */
export function dropWindow(seed: number, key: number): boolean {
  if (key === HOME_KEY) return false;
  const list = BY_SEED.get(seed);
  if (list === undefined) return false;
  for (let i = 0; i < list.length; i++) {
    const w = list[i] as StopWindow;
    if (w.key !== key) continue;
    list.splice(i, 1);
    EPOCH[0] = (EPOCH[0] as number) + 1;
    for (const f of DROPPED) f(w);
    return true;
  }
  return false;
}
