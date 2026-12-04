/**
 * The ground a street's end lays beyond its pavement (`plan.ends`), as the drawing lays it (`game/town/endsGeometry.ts`) and the
 * clearing shuts the grass on it (`clearing.ts`): one set of numbers, so that the two cannot disagree about where the gravel is.
 *
 * - **A turnaround**: a bulb of gravel of radius `END_BULB_EXTRA` more than the roadway's half width, its near edge on the pavement's end line.
 * - **A barricade**: a strip of gravel the roadway's width, `END_GRAVEL_LENGTH` long.
 * - **A landing** at the water: a strip `END_LANDING_LENGTH` long.
 * - **A bridge**: nothing (the town bridge's deck begins where the street ends: `sim/town/townBridgeDeck.ts`).
 *
 * (The drawing may cut a strip short where the spur's bed runs by the end: the bed is kept clear of ground cover by its own rules.)
 */
import type { EndKind } from "./types.js";

/** How far the gravel runs beyond the pavement's end, metres. */
export const END_GRAVEL_LENGTH = 6;
/** A landing's strip, metres. */
export const END_LANDING_LENGTH = 3;
/** A turnaround's bulb: its radius beyond the roadway's half width, metres. */
export const END_BULB_EXTRA = 3.5;

/** How far an end's strip runs beyond the pavement (a turnaround's bulb is not a strip). */
export function endStripLength(kind: EndKind): number {
  return kind === "landing" ? END_LANDING_LENGTH : kind === "bridge" ? 0 : END_GRAVEL_LENGTH;
}
