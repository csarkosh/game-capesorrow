/**
 * The watch over the player from the drive in's hand-over, for the detective's two lines (`arrivalLines.ts`). Pure: it is told each
 * frame what is seen (`ArrivalSeen`) and answers the line due, if any.
 *
 * - **The arrival** is said once, as the player (in the car or on foot) first reaches the town's edge (`townZ`).
 * - **Heading away**, after it: the route to the lodging grows to `AWAY_M` more than the least it has been since the hand-over (measured
 *   in the route's own mode, driving or on foot, and measured afresh when the mode changes), or another place or a waypoint is made the
 *   destination. The wait is said for it once.
 * - **The end**: a party, the key (checked in), a wait said, or no destination once the lodging has been one (cleared, or reached: the
 *   map clears a destination within `ARRIVED` of it). Where another place is the destination at the town's edge, the arrival is said and
 *   nothing after it.
 */

/** How much the route to the lodging may grow over its least before the player is counted as heading away, metres. */
export const AWAY_M = 200;

export type Arrival = {
  phase: "toTown" | "watching" | "over";
  /** The lodging has been the destination: a destination gone after that ends the watch. */
  armed: boolean;
  /** The least the route to the lodging has been, in `profile`'s mode. */
  least: number;
  profile: "foot" | "drive" | null;
  /** The destination last seen. */
  last: "lodging" | "other" | null;
};

/** What is seen in a frame: where the player is, whether they hold the key or are in a party, the destination and the route to it. */
export type ArrivalSeen = {
  z: number;
  keyed: boolean;
  party: boolean;
  dest: "lodging" | "other" | null;
  route: { metres: number; profile: "foot" | "drive" } | null;
};

export function newArrival(): Arrival {
  return { phase: "toTown", armed: false, least: Infinity, profile: null, last: null };
}

/** Steps the watch by one frame: the line due (`"arrive"`, `"wait"`) or null. */
export function stepArrival(a: Arrival, seen: ArrivalSeen, townZ: number): "arrive" | "wait" | null {
  if (a.phase === "over") return null;
  if (seen.party || seen.keyed) {
    a.phase = "over";
    return null;
  }
  const was = a.last;
  a.last = seen.dest;
  if (seen.dest === "lodging") {
    a.armed = true;
    const route = seen.route;
    if (route !== null) {
      if (route.profile !== a.profile) {
        a.profile = route.profile;
        a.least = route.metres;
      } else if (route.metres < a.least) a.least = route.metres;
    }
  }
  if (a.phase === "toTown") {
    if (seen.z < townZ) return null;
    a.phase = seen.dest === "lodging" ? "watching" : "over";
    return "arrive";
  }
  if (was === "lodging" && seen.dest === "other") {
    a.phase = "over";
    return "wait";
  }
  if (seen.dest === null && a.armed) {
    a.phase = "over";
    return null;
  }
  if (seen.dest === "lodging" && seen.route !== null && seen.route.metres >= a.least + AWAY_M) {
    a.phase = "over";
    return "wait";
  }
  return null;
}
