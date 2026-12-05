/**
 * The town's builders keep what they have laid in a few module-level records while a build runs (`faceLedger.ts`'s faces and standing pieces, `houseSeam.ts`'s houses and spots, `buildingAttach.ts`'s boxes on walls,
 * `shopSigns.ts`'s boards), each cleared by the town's own build at its start and end (`townGeometry`), which yields between buildings. A stop's store is built by the same builders, at any frame, so it may run between two
 * slices of the town's build: `withTownScratchAside` runs one synchronous call on records of its own and puts the town's back as they were, so a stop never reads, adds to or clears what the town laid. The call must not
 * yield (every record is the module's, and a slice that yielded inside it would leave the town's put aside), and it keeps nothing: when it returns, its records are let go of.
 */
import { boxesAside, boxesRecord } from "./buildingAttach.js";
import { ledgerAside, ledgerDigest } from "./faceLedger.js";
import { seamAside, seamDigest } from "./houseSeam.js";
import { boardsAside, boardsRecord } from "./shopSigns.js";

/** Runs `fn` (synchronous) on empty records of the town's build, and leaves the town's as they were. */
export function withTownScratchAside<T>(fn: () => T): T {
  return ledgerAside(() => seamAside(() => boxesAside(() => boardsAside(fn))));
}

/** What the town's records are now: the text of the ledger and the seam, and the identity of the two records that hold their marks by object. For a test. */
export function townScratch(): { readonly text: string; readonly boxes: object; readonly boards: object } {
  return { text: `${ledgerDigest()}@@${seamDigest()}`, boxes: boxesRecord(), boards: boardsRecord() };
}
