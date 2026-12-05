/**
 * The far windows' stops: the highway beyond the home stretch, made `FAR_LENGTH` (8,192 m) at a time. `walkWindow(seed, w)` is the table of window `w` (z from `w * 8192` to `(w + 1) * 8192`): a pure function of the world's seed,
 * `w` and the land, never of any other window or of the order windows are made in, and empty where the window meets the home stretch (the home table owns it).
 *
 * **The pacing is a lattice** (`farLattice.ts`): seven ranges of offsets from the window's low edge, one stop at most in each (a gas station in `[3072, 5120)`, a beach access in `[1536, 2560)` and in `[5632, 6656)`, a pull-off in
 * `[512, 1536)`, `[2560, 3072)`, `[5120, 5632)` and `[6656, 7680)`), nothing within 512 m of either edge. The land is read by the home walk itself (`walkSlots`, over the window's 32 slots: the same lot sizes, the cut limit
 * `MAX_CUT`, the face rule, the way down, the side of the road, bridges and the sea, `candidatesOf`), and in a range the stop is the candidate of its kind with the shallowest cut (ties to the lower slot, then a large lot to
 * a small), standing in the range and at least `FAR_PACE_FLOOR` (the home walk's floor between two stops, signs ahead included: a sign stands 402 m from its mouth) from every stop already chosen in the window. The ranges are
 * taken in this order: the gas station, the beach accesses, the pull-offs from the low edge up; so where two ranges touch the one taken first keeps its place and the other gives way to a candidate that clears it, or to none.
 * A gas station that finds no lot that passes in its own range may take the best candidate in `[2560, 5632)` instead (`FAR_GAS_WIDE_*`: the pull-off ranges beside it give way, and across a window's edge two gas stations are then still at least 5,121 m apart). A range may also be left out by a hash of `(seed, w, q)` (`FAR_SHARE_*`; the gas range is never left out), so that not every range is filled.
 *
 * The stop's record hash, which its state, its name and its picnic table are drawn from, is `farHash(seed, w, q)`.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { addWindow, dropWindow, StopWindow, windowsOf } from "./windows.js";
import { FAR_LENGTH, FAR_Q, FAR_SLOTS, LATTICE_HI, LATTICE_KIND, LATTICE_LO, farFirstNumber, farKey, farWindowEmpty } from "./farLattice.js";
import { ready } from "./lookup.js";
import { mouthSpansOfWindow } from "./mouth.js";
import { padsOfWindow } from "./pad.js";
import { wholeTable } from "./wholeTable.js";
import { allocate, candidatesOf, tableFromPicks, type StopTable } from "./stops.js";
import { walkSlots } from "./walk.js";
import { waysOfWindow } from "./wayStops.js";
import { FAR_GAS_WIDE_HI, FAR_GAS_WIDE_LO, FAR_PACE_FLOOR, FAR_SALT_FILL, FAR_SALT_STOP, FAR_SHARE_BEACH, FAR_SHARE_GAS, FAR_SHARE_PULL, GAS, MAX_CUT, SEA_STOPS } from "./tunables.js";

/**
 * The share of the pull-off ranges and of the beach ranges that are filled where a candidate passes (the rest are left out by the hash): measured so that a far window averages about four stops (`test/roadside/farWalk.test.ts`
 * prints the numbers). The gas range is always filled where a lot passes. They are the far windows' own tunables (`roadsideTuning.ts`, in the level id).
 */
export const SHARE_PULL = FAR_SHARE_PULL;
export const SHARE_BEACH = FAR_SHARE_BEACH;
export const SHARE_GAS = FAR_SHARE_GAS;

/** The order the lattice's ranges are taken in: the gas station's, the beach accesses', then the pull-offs' from the low edge up. */
const ORDER: readonly number[] = [3, 1, 5, 0, 2, 4, 6];

/** A 32-bit hash of a far window's lattice position: the world's seed, `w` and `q` mixed, a different one for each salt. */
export function farMix(seed: number, w: number, q: number, salt: number): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ salt;
  h = Math.imul(h ^ (w + 0x100000), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ (q + 0x51), 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** The record hash of the stop at lattice position `q` of far window `w`: what its station's state and name, and a pull-off's picnic table, are drawn from. */
export function farHash(seed: number, w: number, q: number): number {
  return farMix(seed, w, q, FAR_SALT_STOP);
}

/** Whether the range at `q` is filled where a candidate passes: a number in [0, 1) from the hash against the kind's share. */
function filled(seed: number, w: number, q: number): boolean {
  const share = (LATTICE_KIND[q] as number) === GAS ? SHARE_GAS : (LATTICE_KIND[q] as number) === 1 ? SHARE_BEACH : SHARE_PULL;
  return farMix(seed, w, q, FAR_SALT_FILL) / 4294967296 < share;
}

/** Whether far window `w` meets the home stretch: the slots the home walk reads, with the margin its index covers. */
export function farIsEmpty(w: number): boolean {
  return farWindowEmpty(w);
}

/** The slot the window's walk begins at. */
function firstSlotOf(w: number): number {
  return w * FAR_SLOTS;
}

/** A far window's table, with the lattice position of each of its stops. */
export type FarTable = { readonly table: StopTable; readonly lattice: Uint8Array };

/** The table of far window `w` of a world, and the lattice position of each stop. Makes the walk (reads the ground): outside any sample. */
export function walkWindowLattice(seed: number, w: number): FarTable {
  const first = firstSlotOf(w);
  if (farIsEmpty(w)) return { table: allocate(seed, 0, new Float64Array(0), 0, first, FAR_SLOTS), lattice: new Uint8Array(0) };
  const d = walkSlots(seed, first, FAR_SLOTS);
  const { cands } = candidatesOf(d, MAX_CUT, SEA_STOPS === 0 ? 1 : 2);
  const low = w * FAR_LENGTH;
  const chosenQ: number[] = [];
  const chosenAt: number[] = [];
  const chosenZ: number[] = [];
  for (let o = 0; o < FAR_Q; o++) {
    const q = ORDER[o] as number;
    if (!filled(seed, w, q)) continue;
    let pick = -1;
    // The range's own offsets first; a gas station that finds no lot there may stand anywhere in the wider range (the pull-off ranges beside it give way).
    const passes = (LATTICE_KIND[q] as number) === GAS ? 2 : 1;
    for (let pass = 0; pass < passes && pick < 0; pass++) {
      const lo = pass === 0 ? (LATTICE_LO[q] as number) : FAR_GAS_WIDE_LO;
      const hi = pass === 0 ? (LATTICE_HI[q] as number) : FAR_GAS_WIDE_HI;
      for (let i = 0; i < cands.n; i++) {
        if ((cands.kind[i] as number) !== (LATTICE_KIND[q] as number)) continue;
        const z = cands.z[i] as number;
        const off = z - low;
        if (off < lo || off >= hi) continue;
        let clear = true;
        for (const c of chosenZ) if (Math.abs(z - c) < FAR_PACE_FLOOR) clear = false;
        if (!clear) continue;
        if (pick >= 0) {
          const cut = cands.cut[i] as number;
          const best = cands.cut[pick] as number;
          if (cut > best) continue;
          if (cut === best) {
            const slot = cands.slot[i] as number;
            const bestSlot = cands.slot[pick] as number;
            if (slot > bestSlot) continue;
            // The same cut in the same slot: a large lot before a small (the variant is the larger).
            if (slot === bestSlot && (cands.variant[i] as number) < (cands.variant[pick] as number)) continue;
          }
        }
        pick = i;
      }
    }
    if (pick < 0) continue;
    chosenQ.push(q);
    chosenAt.push(pick);
    chosenZ.push(cands.z[pick] as number);
  }
  // In order of z: the ranges are in order of z, so in order of lattice position.
  const order: number[] = [];
  for (let q = 0; q < FAR_Q; q++) for (let k = 0; k < chosenQ.length; k++) if (chosenQ[k] === q) order.push(k);
  const picks: number[] = [];
  const hashes = new Uint32Array(order.length);
  const lattice = new Uint8Array(order.length);
  for (let j = 0; j < order.length; j++) {
    const k = order[j] as number;
    picks.push(chosenAt[k] as number);
    lattice[j] = chosenQ[k] as number;
    hashes[j] = farHash(seed, w, chosenQ[k] as number);
  }
  return { table: tableFromPicks(d, cands, picks, hashes), lattice };
}

/** The table of far window `w` of a world: empty where the window meets the home stretch. Makes the walk (reads the ground): outside any sample. */
export function walkWindow(seed: number, w: number): StopTable {
  return walkWindowLattice(seed, w).table;
}

/** Whether far window `w` of `seed` is held by this thread. */
export function farHeld(seed: number, w: number): boolean {
  const key = farKey(w);
  const list = windowsOf(seed);
  for (let i = 0; i < list.length; i++) if ((list[i] as StopWindow).key === key) return true;
  return false;
}

/**
 * Holds far window `w` of the world from a table made for it (by this thread's walk, or by another thread's and sent: a structured clone of typed arrays, which is all a table is), with everything derived from the table made now,
 * outside any sample (the lookup's ready arrays, the ways, the pads, the furniture's spans), so that a car's first step in it makes nothing. Answers the window, the one held already if this thread holds it, or null where the
 * window meets the home stretch or the table is not a whole table of this window.
 */
export function adoptFarWindow(seed: number, w: number, table: unknown, lattice: unknown): StopWindow | null {
  if (farIsEmpty(w)) return null;
  const key = farKey(w);
  for (const held of windowsOf(seed)) if (held.key === key) return held;
  if (!wholeTable(seed, table, firstSlotOf(w), FAR_SLOTS) || !(lattice instanceof Uint8Array) || lattice.length !== table.n) return null;
  for (let i = 0; i < lattice.length; i++) if ((lattice[i] as number) >= FAR_Q) return null;
  const win = new StopWindow(seed, key, table, farFirstNumber(w), { zLo: w * FAR_LENGTH, zHi: (w + 1) * FAR_LENGTH, lattice });
  win.ready = ready(table);
  if (!addWindow(win)) return null;
  waysOfWindow(win);
  padsOfWindow(win);
  mouthSpansOfWindow(win);
  return win;
}

/**
 * Makes far window `w` of the world and holds it in the registry (`windows.ts`), with everything derived from its table made now, outside any sample (the lookup's ready arrays, the pads, the ways, the furniture's spans), so that a car's
 * first step in it makes nothing. Answers the window, the one held already if this thread holds it, or null where the window meets the home stretch.
 */
export function holdFarWindow(seed: number, w: number): StopWindow | null {
  if (farIsEmpty(w)) return null;
  if (farHeld(seed, w)) return adoptFarWindow(seed, w, null, null);
  const { table, lattice } = walkWindowLattice(seed, w);
  return adoptFarWindow(seed, w, table, lattice);
}

/** Lets far window `w` of the world go: out of the registry, and everything derived from it with it. Answers whether the thread held it. */
export function dropFarWindow(seed: number, w: number): boolean {
  return dropWindow(seed, farKey(w));
}
