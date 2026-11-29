/**
 * A walker's own time. Where a walker is on their path is a function of the hour alone (`walkers.ts`), which is what lets everyone agree on it with
 * nothing kept; but the player can stop one: knock them down, make them angry, put a torch in their face. The trip then went on without them: the
 * place their schedule had moved up the street while they stood, and at its door they were gone, in front of the player, mid-word. So each walker the
 * player has stopped is given an hour of their own, the screen's as the reactions are (`peopleReact.ts`): it stands still while they are held, and runs
 * again, late by as long as they were held, when they are let go. They walk on from where they stopped and go in at their door late.
 *
 * Pure records and arithmetic. `townParts.ts` asks `walkerHour` for the hour a walker is placed and drawn at, and steps this once a frame with who is held.
 */
import { wrapHour } from "./hours.js";

/** A walker's lateness: the hours they are behind the day's clock, and the hour their own clock stands at while they are held (null while it runs). */
type Late = { late: number; frozen: number | null };

export type WalkerTimes = {
  readonly late: Map<number, Late>;
  /** The walkers who stand now (held, and not being moved): they are drawn standing, not walking on the spot. */
  readonly still: Set<number>;
};

export function newWalkerTimes(): WalkerTimes {
  return { late: new Map(), still: new Set() };
}

/** The hour a walker is at, by their own clock: the day's, for one never stopped. */
export function walkerHour(set: WalkerTimes, id: number, hour: number): number {
  const r = set.late.get(id);
  if (r === undefined) return hour;
  return r.frozen ?? hour - r.late;
}

/** Whether a walker stands now (see `WalkerTimes.still`). */
export function walkerStill(set: WalkerTimes, id: number): boolean {
  return set.still.has(id);
}

/**
 * One frame, at the day's `hour`. `drawn`: the walkers drawn now, each with whether anything holds them off their path (`held`: moved, down, angry,
 * dazzled, or on their way back to it) and whether they stand while it does (`still`). A walker's clock stops the frame they are first held and
 * starts again, late by the time it stood, the frame they are not.
 */
export function stepWalkerTimes(set: WalkerTimes, drawn: readonly { readonly id: number; readonly held: boolean; readonly still: boolean }[], hour: number): void {
  set.still.clear();
  for (const w of drawn) {
    let r = set.late.get(w.id);
    if (w.held) {
      if (r === undefined) {
        r = { late: 0, frozen: null };
        set.late.set(w.id, r);
      }
      if (r.frozen === null) r.frozen = hour - r.late;
      if (w.still) set.still.add(w.id);
    } else if (r !== undefined && r.frozen !== null) {
      r.late = wrapHour(hour - r.frozen);
      r.frozen = null;
    }
  }
}

/** A walker whose trip, by their own clock, is over: their lateness is forgotten (the next day's trip is on time), unless they are held still. */
export function walkerDone(set: WalkerTimes, id: number): void {
  if (set.late.get(id)?.frozen === null) set.late.delete(id);
}
